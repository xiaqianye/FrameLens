"""Local catalog and recoverable moves. One writer, one transaction per file."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
from contextlib import contextmanager,suppress,nullcontext,ExitStack
import winfiles as wf
from scan_engine import IndexEngine,changes
from datetime import datetime
import threading
import os, sqlite3, hashlib, shutil, json, uuid, stat, time

PICTURES = set(".jpg .jpeg .jfif .png .webp .bmp .gif .tif .tiff".split())
VIDEOS = set(".mp4 .mov .mkv .avi .webm .m4v .flv .ts .mts .m2ts .mpg .mpeg .wmv .3gp".split())
VAULT = "拾帧隔离区"
BLOCK = 2**20

class Cancelled(Exception): pass

class ScanControl:
    # Every existing checkpoint (including hashing and frame decode) can wait here.
    def __init__(self):
        self.cancelled=threading.Event()
        self.gate=threading.Event()
        self.gate.set()
        self.lock=threading.Lock()
        self.publishing=False

    def command(self,action):
        with self.lock:
            if self.publishing or self.cancelled.is_set():return False
            if action=='pause':self.gate.clear()
            elif action=='resume':self.gate.set()
            elif action=='stop':
                self.cancelled.set()
                self.gate.set()
            else:return False
            return True

    def is_set(self):
        self.gate.wait()
        return self.cancelled.is_set()

    def begin_publish(self):
        while True:
            check(self)
            with self.lock:
                if self.cancelled.is_set():raise Cancelled()
                if self.gate.is_set():
                    self.publishing=True
                    return

def check(stop):
    if stop and stop.is_set():
        raise Cancelled()

def connect(home):
    home = Path(home)
    home.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(home / "library.db", timeout=20)
    c.row_factory = sqlite3.Row
    c.executescript("""
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS files(
      id INTEGER PRIMARY KEY, path TEXT UNIQUE, size INTEGER, mtime INTEGER, sha TEXT,
      kind TEXT, w INTEGER, h INTEGER, duration REAL, sig BLOB, frames BLOB, error TEXT);
    CREATE TABLE IF NOT EXISTS moves(
      id INTEGER PRIMARY KEY, batch TEXT, src TEXT, dst TEXT, sha TEXT, status TEXT);
    """)
    return c

def digest(p,stop=None):
    h=hashlib.sha256()
    with open(p,'rb') as f:
        while b:=f.read(BLOCK):
            check(stop)
            h.update(b)
    return h.hexdigest()

def special(p):
    return bool(os.lstat(p).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT) if os.name=='nt' else os.path.islink(p)

def in_scope(p,roots,home):
    p=Path(p).absolute()
    if not any(Path(r).absolute() in p.parents for r in roots):return False
    if Path(home).absolute() in p.parents or VAULT.casefold() in map(str.casefold,p.parts):return False
    return not any(special(part) for part in (p,*p.parents))

def walk(roots,home,stop,errors):
    seen=set()
    for r in roots:
        root=Path(r).absolute()
        if VAULT.casefold() in map(str.casefold,root.parts) or not root.is_dir() or any(special(x) for x in (root,*root.parents)):
            errors.append(f"无法访问或已跳过目录 {root}")
            continue
        for folder,dirs,files in os.walk(root,onerror=lambda e:errors.append(str(e))):
            check(stop)
            base=Path(folder)
            if base==home or home in base.parents:
                dirs.clear()
                continue
            for name in dirs.copy():
                try:
                    if name.casefold()==VAULT.casefold() or special(base/name):
                        dirs.remove(name)
                except OSError as e:
                    dirs.remove(name)
                    errors.append(str(e))
            for name in files:
                check(stop)
                p=base/name
                if p.suffix.lower() not in PICTURES|VIDEOS or p in seen:
                    continue
                try:
                    if not special(p):
                        seen.add(p)
                        yield str(p),p.stat()
                except OSError as e:
                    errors.append(str(e))

FIELDS="path,size,mtime,sha,kind,w,h,duration,sig,frames,error"
INSERT="insert or replace into files("+FIELDS+") values(?,?,?,?,?,?,?,?,?,?,?)"

def index_one(p,info,stop,frame_progress=None,engine=None):
    from vision import describe
    kind='图' if Path(p).suffix.lower() in PICTURES else '视频'
    sha=error=''
    desc=(0,0,0,None,None)
    try:
        sha=digest(p,stop)
        desc=(engine.describe(p,info.st_size,sha,kind,stop,frame_progress) if engine
              else describe(p,kind,stop,frame_progress))
    except Cancelled:raise
    except Exception as e:error=str(e) or type(e).__name__
    try:
        st=os.stat(p)
        if (st.st_size,st.st_mtime_ns,st.st_ino)!=(info.st_size,info.st_mtime_ns,info.st_ino) or special(p):
            raise ValueError("建库时文件发生变化")
    except (OSError,ValueError) as e:
        sha,error='',str(e)
        desc=(0,0,0,None,None)
    return (str(p),info.st_size,info.st_mtime_ns,sha,kind,*desc,error)

def scan(home,roots,stop,progress,data_root=None,publish=None,performance=None,stats=None,verify_roots=()):
    started=time.monotonic()
    if stats is None:stats={}
    engine=None
    errors=[]
    c=connect(home)
    try:
        progress("正在枚举文件…",0,0)
        todo=[]
        for entry in walk(roots,Path(data_root or home),stop,errors):
            todo.append(entry)
            if len(todo)%128==0:progress(f"正在枚举文件 · 已发现 {len(todo):,} 项",0,0)
        check(stop)
        if not todo:
            raise ValueError("没有找到可索引的文件，原索引保持不变。请检查路径和移动硬盘。\n"+"\n".join(errors[:3]))
        # Keep partial work separate so a cancelled scan never publishes a mixed catalog.
        c.execute("create table if not exists staging as select "+FIELDS+" from files where 0")
        c.execute("create unique index if not exists staged_paths on staging(path)")
        previous={}
        cached={}
        for path,size,mtime,sha,kind,error in c.execute("select path,size,mtime,sha,kind,error from files"):
            previous[path]=(size,mtime,sha,kind)
            if not error:cached[path]=previous[path]
        staged={r[0]:tuple(r[1:]) for r in c.execute("select path,size,mtime,sha,kind from staging where error=''")}
        reused=0
        changed=[]
        work=[]
        updated={}
        verify=tuple(map(Path,verify_roots))
        c.execute('create table if not exists staged_devices(path text primary key,dev text)')
        stage_devices=dict(c.execute('select path,dev from staged_devices')) if verify else {}
        for p,info in todo:
            check(stop)
            signature=(info.st_size,info.st_mtime_ns)
            force=verify and any(root in Path(p).parents for root in verify)
            if not force and cached.get(p,())[:2]==signature:reused+=1
            else:
                changed.append((p,))
                if (not force or stage_devices.get(p)==str(info.st_dev)) and staged.get(p,())[:2]==signature:
                    reused+=1
                    updated[p]=staged[p]
                else:work.append((p,info))
        total=len(todo)
        devices={p:str(info.st_dev) for p,info in work}
        engine=IndexEngine(home,performance,(('staging',staged),('files',cached)),work)
        def analyze(p,info):
            check(stop)
            def tick(t,d,decoder='CPU'):
                duration=f' / {d/60:.1f}' if d else ''
                progress(f"{decoder} · {engine.workers} 路 · {Path(p).name} · {t/60:.1f}{duration} 分钟",completed,total)
            if info.st_size>=128*2**20:
                progress(f"核对内容 · {info.st_size/2**20:,.0f} MB · {Path(p).name}",completed,total)
            return index_one(p,info,stop,tick,engine)
        completed=reused
        pending=set()
        jobs=iter(work)
        last_commit=time.monotonic()
        def store_result(future):
            nonlocal completed,last_commit
            if future.cancelled():return
            try:result=future.result()
            except Cancelled:return
            if result[-1]:errors.append(f"{result[0]}  {result[-1]}")
            c.execute(INSERT.replace('into files','into staging'),result)
            c.execute('insert or replace into staged_devices values(?,?)',(result[0],devices[result[0]]))
            updated[result[0]]=result[1:5]
            completed+=1
            if completed%32==0 or result[4]=='视频' or time.monotonic()-last_commit>=1.5:
                c.commit()
                last_commit=time.monotonic()
        try:
            with ThreadPoolExecutor(max_workers=engine.workers) as pool:
                while True:
                    check(stop)
                    while len(pending)<engine.workers*2:
                        task=next(jobs,None)
                        if not task:break
                        pending.add(pool.submit(analyze,*task))
                    if not pending:break
                    progress(f"{engine.workers} 路并行 · 已复用 {reused+engine.stats['shared']:,} 项",completed,total)
                    done,_=wait(pending,return_when=FIRST_COMPLETED)
                    for future in done:
                        pending.remove(future)
                        store_result(future)
        finally:
            # The pool has joined. Keep all fully finished files, even a short final batch.
            for future in pending:store_result(future)
            c.commit()
        reused+=engine.stats['shared']
        stats.update(changes(previous,{p for p,_ in todo},updated),**engine.stats,
                     total=total,reused=reused,errors=len(errors),seconds=round(time.monotonic()-started,1))
        progress(f"正在整理索引 · 已复用 {reused:,} 项",completed,total)
        if any(not Path(root).is_dir() for root in roots):
            raise ValueError("扫描目录已断开，已保留上次完整索引。重新连接后可继续。")
        check(stop)
        c.execute("create temp table active(path text primary key)")
        c.executemany("insert into active values(?)",((p,) for p,_ in todo))
        c.execute("create temp table updated(path text primary key)")
        c.executemany("insert into updated values(?)",changed)
        c.execute("delete from files where path not in (select path from active)")
        c.execute("insert or replace into files("+FIELDS+") select "+FIELDS+" from staging where path in (select path from updated)")
        c.execute("delete from staging")
        c.execute("delete from staged_devices")
        check(stop)
        msg=f"共 {total:,} 个文件，复用 {reused:,} 个，异常 {len(errors):,} 项" + ("，详见扫描记录" if errors else "")
        msg+=f" · 新增 {stats['added']:,} · 修改 {stats['modified']:,} · 移动 {stats['moved']:,} · 移出 {stats['removed']:,}"
        if publish is not None:result=publish(c,msg)
        else:
            c.commit()
            result=msg
        with suppress(OSError):(Path(home)/'扫描记录.txt').write_text('\n'.join(errors),encoding='utf-8-sig')
        return result
    finally:
        if engine:engine.close()
        c.close()

def verify_handle(f,sha,stop=None):
    h=hashlib.sha256()
    f.seek(0)
    while b:=f.read(BLOCK):
        check(stop)
        h.update(b)
    if not sha or h.hexdigest()!=sha:
        raise ValueError("文件已改变，已跳过")

@contextmanager
def verified(path,sha,stop=None,moving=False):
    # A thumbnail can still hold a read handle when the user clicks restore.
    # Retry only acquisition, never verification, publication or removal.
    with ExitStack() as stack:
        for attempt in range(7):
            check(stop)
            try:
                f=stack.enter_context(wf.held(path,moving=moving))
                break
            except OSError as e:
                if not moving or getattr(e,'winerror',None)!=32 or attempt==6:
                    raise
                time.sleep(min(.02*2**attempt,.16))
        verify_handle(f,sha,stop)
        yield f

def discard_owned(p,info):
    sha,dev,ino=info
    with suppress(OSError,ValueError):
        with verified(p,sha,moving=True) as f:
            st=os.fstat(f.fileno())
            if ino and (st.st_dev,st.st_ino)==(dev,ino):wf.remove_held(f)

def transfer(src,dst,sha,stop=None):
    src,dst=Path(src),Path(dst)
    if os.path.lexists(dst):raise FileExistsError(f"目标已存在，跳过 {dst}")
    dst.parent.mkdir(parents=True,exist_ok=True)
    with verified(src,sha,stop,moving=True) as source:
        check(stop)
        st=os.fstat(source.fileno())
        if st.st_dev==dst.parent.stat().st_dev:
            wf.publish(source,dst)
            return
        stage=dst.with_name(uuid.uuid4().hex+'.part')
        with wf.held(stage,new=True) as out:
            try:
                source.seek(0)
                while b:=source.read(BLOCK):
                    check(stop)
                    if out.write(b)!=len(b):raise OSError("目标写入不完整")
                os.fsync(out.fileno())
                verify_handle(out,sha,stop)
                wf.set_modified(out,st.st_mtime_ns)
                check(stop)
                wf.publish(out,dst)
            except BaseException:
                with suppress(OSError):wf.remove_held(out)
                raise
            wf.remove_held(source)

def reconcile(home):
    """Resolve interrupted operations by content. Never change files on disk."""
    c=connect(home)
    try:
        for r in c.execute("select * from moves where status in ('待核对','恢复中')").fetchall():
            src,dst=Path(r['src']),Path(r['dst'])
            try:
                if not all(Path(p.anchor).is_dir() for p in (src,dst)):continue
                def present(p):
                    try:p.lstat()
                    except FileNotFoundError:return False
                    return True
                a,b=present(src),present(dst)
                if a==b:continue
                with verified(src if a else dst,r['sha']):
                    if b:
                        state='已隔离'
                        c.execute("delete from files where path=? and sha=?",(r['src'],r['sha']))
                    else:state='已恢复' if r['status']=='恢复中' else '未执行'
                    c.execute('update moves set status=? where id=?',(state,r['id']))
            except (OSError,ValueError):continue
        c.commit()
    finally:c.close()

def quarantine(home,folder,pairs,stop,progress):
    if any(k is None for _,k in pairs):raise ValueError('请指定保留项')
    return _quarantine(home,folder,pairs,stop,progress)

def trash_video(home,folder,row,stop,progress):
    if row['kind']!='视频':raise ValueError('只支持单个视频')
    return _quarantine(home,folder,[(row,None)],stop,progress,single=True)

def _quarantine(home,folder,pairs,stop,progress,single=False):
    if not folder or not Path(folder).is_dir() or VAULT.casefold() in map(str.casefold,Path(folder).parts):
        raise ValueError("请重新选择可用的隔离目录（不要选已有的拾帧隔离区内部）")
    if not single and any(Path(r['path'])==Path(k['path']) for r,k in pairs):
        raise ValueError("保留文件与隔离文件路径相同，请更新索引")
    batch=datetime.now().strftime('%Y-%m-%d %H%M%S')+'-'+uuid.uuid4().hex[:6]
    if single:batch+='-video'
    base=Path(folder)/VAULT/batch
    if any(special(p) for p in (Path(folder),*Path(folder).parents)) or (os.path.lexists(base.parent) and special(base.parent)):
        raise ValueError('隔离位置包含链接，请选择实际目录')
    base.mkdir(parents=True)
    errors=[]
    done=0
    selected={Path(r['path']) for r,k in pairs}
    if not single and any(Path(k['path']) in selected for r,k in pairs):
        raise ValueError("保留文件也被勾选，请检查分组")
    c=connect(home)
    try:
        with (base/'原路径.jsonl').open('x',encoding='utf8') as manifest:
            for i,(r,k) in enumerate(pairs):
                if stop.is_set(): break
                src=r['path']
                progress("隔离 "+Path(src).name,i,len(pairs))
                try:
                    if not single and os.path.samefile(src,k['path']):
                        raise ValueError("与保留项指向同一文件或硬链接")
                    with nullcontext() if single else verified(k['path'],k['sha'],stop):
                        dst=str(base/f'{i+1:06d}'/Path(src).name)
                        manifest.write(json.dumps(dict(src=src,dst=dst,sha=r['sha']),ensure_ascii=False)+'\n')
                        manifest.flush()
                        os.fsync(manifest.fileno())
                        mid=c.execute("insert into moves(batch,src,dst,sha,status) values(?,?,?,?,'待核对')",
                                      (batch,src,dst,r['sha'])).lastrowid
                        c.commit()
                        transfer(src,dst,r['sha'],stop)
                        c.execute("delete from files where path=?",(src,))
                        c.execute("update moves set status='已隔离' where id=?",(mid,))
                        c.commit()
                        done+=1
                except Cancelled:
                    break
                except Exception as e:
                    errors.append(f"{src}  {e}")
    finally: c.close()
    return report(home,'隔离',done,errors,len(pairs))

def report(home,action,done,errors,total):
    msg=f"{action}成功 {done}/{total}，跳过或未执行 {total-done} 项。"
    if errors:
        with suppress(OSError):(Path(home)/'操作异常.txt').write_text('\n'.join(errors),encoding='utf-8-sig')
        msg+='\n详情见数据目录的操作异常.txt\n'+'\n'.join(errors[:3])
    return msg

def restore(home,rows,stop,progress):
    c=connect(home)
    errors=[]
    done=0
    try:
        for i,r in enumerate(rows):
            if stop.is_set(): break
            progress("恢复 "+Path(r['src']).name,i,len(rows))
            try:
                if not c.execute("update moves set status='恢复中' where id=? and status='已隔离'",(r['id'],)).rowcount:
                    raise ValueError('状态异常，请核对文件位置')
                c.commit()
                try:
                    transfer(r['dst'],r['src'],r['sha'],stop)
                except Exception:
                    if Path(r['dst']).is_file():
                        c.execute("update moves set status='已隔离' where id=?",(r['id'],))
                        c.commit()
                    raise
                c.execute("update moves set status='已恢复' where id=?",(r['id'],))
                c.commit()
                done+=1
            except Cancelled: break
            except Exception as e:
                errors.append(f"{r['src']}  {e}")
    finally: c.close()
    return report(home,'恢复',done,errors,len(rows))+" 恢复后请更新索引。"
