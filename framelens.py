"""FrameLens local Windows shell. Only IDs from the current catalog cross the move boundary."""
import os, sys, tempfile, getpass, json, threading, time, traceback, shutil, base64, io, uuid, hashlib
from pathlib import Path
from contextlib import suppress
from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
from PySide6.QtCore import QObject, QUrl, Signal, Slot, QTimer, QLockFile, Qt, QBuffer, QIODevice
from PySide6.QtGui import QDesktopServices, QIcon
from PySide6.QtWidgets import QApplication, QFileDialog, QMessageBox, QProgressDialog
from PySide6.QtWebEngineCore import QWebEnginePage,QWebEngineSettings,QWebEngineUrlRequestInterceptor
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWebChannel import QWebChannel
import catalog as db
import workspaces as ws
import scan_engine
import video_library as videos
import personal,curation,upgrade
from discovery import Deck, PickFilters, available
from vision import search, duplicates, rows, av, picture, rotate, Image
from preview import Decoder
UI=Path(__file__).resolve().parent/'FrameLensUI'
BASE=Path(sys.executable if getattr(sys,'frozen',False) else __file__).resolve().parent
HOME=BASE/'拾帧数据'
TEST='--smoke' in sys.argv
if TEST:
    stage=tempfile.TemporaryDirectory()
    HOME=Path(stage.name)/'data'
else:
    HOME=ws.data_folder(BASE,source=not getattr(sys,'frozen',False))
GB=1024**3
USER='FrameLens' if TEST else getpass.getuser()
def pack(o):
    return json.dumps(o,ensure_ascii=False,separators=(',',':'))

def clock(t):
    m,s=divmod(round(t),60)
    return f'{m:02d}:{s:02d}'

def file_id(r):
    return 'f'+hashlib.sha256((r['path']+'|'+r['sha']).encode()).hexdigest()[:28]

def modified_date(ns):
    try:return datetime.fromtimestamp(ns/1e9).strftime('%Y-%m-%d')
    except (OverflowError,OSError,ValueError):return '日期未知'

def asset(r,key=None):
    p=Path(r['path'])
    v=r['kind']=='视频'
    key=key or file_id(r)
    fmt=p.suffix[1:].upper()
    if not fmt.isalnum():fmt='—'
    return dict(id=key,scene=key,title=p.name,name=p.name,path=str(p.parent),folder=str(p.parent),
        date=modified_date(r['mtime']),type='video' if v else 'image',
        fmt=fmt,dims=f"{r['w']}×{r['h']}",duration=clock(r['duration']) if v else '',
        seconds=r['duration'],size=r['size']/GB,codec=fmt,bitrate=f"{r['size']*8/max(.01,r['duration'])/1e6:.1f} Mbps")

def probe(path):
    p=Path(path)
    kind='图' if p.suffix.lower() in db.PICTURES else '视频'
    if kind=='图':
        with Image.open(p) as im:w,h=im.size
        length=0
    else:
        with av.open(str(p),options={'protocol_whitelist':'file'}) as c:
            s=c.streams.video[0]
            w,h=s.codec_context.width,s.codec_context.height
            length=float((s.duration or 0)*s.time_base) or (c.duration or 0)/1e6
    return dict(path=str(p),kind=kind,w=w,h=h,duration=length,mtime=p.stat().st_mtime_ns,size=p.stat().st_size)

def poster(path,duration):
    # Try a few positions away from the opening titles. Avoid blank frames.
    best=None
    for fraction in (.28,.57,.76,0):
        try:
            image=thumb_image(path,duration*fraction)
            lo,hi=image.convert('L').resize((48,27)).getextrema()
            if best is None or hi-lo>best[0]:best=(hi-lo,image)
            if hi-lo>=36:break
        except Exception:continue
    return jpeg(best[1]) if best else ''

def thumb_image(path,t):
    if Path(path).suffix.lower() in db.PICTURES:
        im=Image.fromarray(picture(path))
    else:
        with av.open(str(path),options={'protocol_whitelist':'file'}) as c:
            s=c.streams.video[0]
            start=float((s.start_time or 0)*s.time_base)
            if t>0:c.seek(int((start+t)/s.time_base),stream=s,backward=True)
            for f in c.decode(s):
                if (f.time or 0)-start>=t-.05:break
            im=Image.fromarray(rotate(f.to_ndarray(format='rgb24'),f))
    im.thumbnail((680,440))
    return im

def thumbnail(path,t):
    return jpeg(thumb_image(path,t))

def jpeg(im):
    out=io.BytesIO()
    im.save(out,format='JPEG',quality=83)
    return base64.b64encode(out.getvalue()).decode()

class LocalOnly(QWebEngineUrlRequestInterceptor):
    def interceptRequest(self,req):
        url=req.requestUrl()
        if url.scheme() in ('data','qrc','about'):return
        if not url.isLocalFile() or Path(url.toLocalFile()).resolve().parent!=UI:
            req.block(True)

class Bridge(QObject):
    reply=Signal(str)
    scanReply=Signal(str)
    scanProgress=Signal(str,int,int)
    status=Signal(str,int,int)
    thumb=Signal(str,str)
    frame=Signal(int,str,float)
    finished=Signal(int,str)
    dropped=Signal(str)
    def __init__(self,window):
        super().__init__(window)
        self.window=window
        self.spaces=ws.Spaces(HOME)
        self.performance_path=self.spaces.base/'全局扫描设置.json'
        legacy=self.load_settings(self.spaces.folder(self.spaces.active))
        # Migrate only the workspace active at the first launch of this version.
        exists=self.performance_path.exists()
        try:
            data=json.loads(self.performance_path.read_text('utf8')) if exists else legacy
            self.performance=scan_engine.options(data)
        except (OSError,ValueError):
            self.performance=scan_engine.options({})
        if not exists:ws.write_json(self.performance_path,self.performance)
        self.index_dialog=None
        self.pool=ThreadPoolExecutor(1)
        self.thumbs=ThreadPoolExecutor(3)
        self.stop=threading.Event()
        self.busy=False
        self.state_lock=threading.RLock()
        self.scan_control=None
        self.scan_thread=None
        self.paths={}
        self.refs={}
        self.owned_temp={}
        self.files={}
        self.members={}
        self.deck=None
        self.decoder=Decoder(self)
        self.decoder.frame.connect(self.on_frame)
        self.decoder.failed.connect(self.finished.emit)
        self.decoder.start()
        self.last=0
        self.reply.connect(self.done)
    @Slot(str)
    def done(self,_):
        self.busy=False
    def load_settings(self,home):
        self.home=home
        self.settings=home/'设置.json'
        self.review_path=home/'审核进度.json'
        self.config=ws.settings(home)
        return self.config.pop('performance',None)

    @Slot(str,result=str)
    def savePerformance(self,raw):
        # Serialized by the UI thread. Existing scans retain the previous immutable snapshot.
        try:
            data=json.loads(raw)
            if not isinstance(data,dict) or not {'workers','decoder'}<=data.keys():
                raise ValueError('扫描设置不完整')
            perf=scan_engine.options(data)
            ws.write_json(self.performance_path,perf)
            self.performance=perf
            return ''
        except (OSError,ValueError) as e:
            return f'全局扫描设置保存失败。{e}'

    def save(self):
        ws.write_json(self.settings,self.config)

    def selection(self):
        return self.config.get('selection') or ws.selection(self.config)

    def save_selection(self,a):
        choice=ws.folder_choice(a)
        cfg=dict(self.config,selection=choice)
        confirmed={Path(p) for p in a.get('relink',[])}
        pending=set(cfg.get('verifyRoots',[]))
        approved=dict(cfg.get('approvedVolumes',{}))
        for path in choice['roots']:
            if Path(path) in confirmed:
                pending.add(path)
                approved[path]=ws.volume(path)
        cfg['approvedVolumes']={r:approved.get(r) for r in choice['roots'] if r in pending}
        cfg['verifyRoots']=sorted(pending.intersection(choice['roots']))
        if self.selection()['roots']!=choice['roots']:cfg.pop('scanPending',None)
        ws.write_json(self.settings,cfg)
        self.config=cfg
        return choice

    def index_path(self,op):
        selected=self.index_dialog
        self.index_dialog=None
        if not selected or selected[0]!=op:raise ValueError('请重新选择索引文件')
        return selected[1]

    def change_space(self,op,a):
        spaces=self.spaces
        names=spaces.names.copy()
        if op=='renameSpace':
            names[spaces.active]=spaces.name(a['name'],spaces.active)
            spaces.commit(spaces.active,names)
            return spaces.describe()
        new=op in ('createSpace','importIndex')
        if new:
            key=uuid.uuid4().hex
            names[key]=spaces.name(a['name'])
        else:
            key=a['id']
            if key not in names:raise ValueError('未找到工作区')
        target=spaces.folder(key)
        if not new and not (target/'library.db').is_file():
            raise ValueError('工作区数据库暂时不可用，请检查数据目录')
        previous={k:getattr(self,k) for k in ('home','settings','config','review_path','files','members','paths','refs','deck')}
        try:
            self.refs={}
            if new:
                target.parent.mkdir(parents=True,exist_ok=True)
                with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
                    staged=Path(tmp)/'new'
                    db.connect(staged).close()
                    if op=='importIndex':ws.import_index(staged,self.index_path(op),self.stop,self.progress)
                    self.load_settings(staged)
                    result=self.handle('init',{})
                    db.check(self.stop)
                    staged.rename(target)
                self.load_settings(target)
            else:
                self.load_settings(target)
                result=self.handle('init',{})
                db.check(self.stop)
            spaces.commit(key,names)
        except Exception:
            for k,v in previous.items():setattr(self,k,v)
            raise
        self.export_path=self.index_dialog=None
        result['workspace']=spaces.describe()
        if op=='importIndex':
            result['msg']='索引已导入新工作区。请核对原始目录、保护设置与隔离位置。'
        return result

    def progress(self,msg,i,n):
        if time.monotonic()-self.last>.15:
            self.last=time.monotonic()
            self.status.emit(msg,i,n)
    @Slot(int,object,float)
    def on_frame(self,key,img,t):
        buf=QBuffer()
        buf.open(QIODevice.WriteOnly)
        img.save(buf,'JPG',84)
        self.frame.emit(key,base64.b64encode(bytes(buf.data())).decode(),t)
    @Slot(int,str,float,bool)
    def play(self,key,ref,t,on):
        p=self.paths.get(ref)
        self.decoder.request((key,p,Path(p).suffix.lower() in db.VIDEOS,t,on) if p else None)
    @Slot(str,str,float)
    def fetch(self,token,ref,t):
        p=self.paths.get(ref)
        duration=self.files.get(ref,{}).get('duration',0)
        def run():
            try:data=poster(p,duration) if t<0 else thumbnail(p,t)
            except Exception:data=''
            self.thumb.emit(token,data)
        if p:self.thumbs.submit(run)
        else:self.thumb.emit(token,'')
    @Slot(str,result=str)
    def watch(self,key):
        row=self.files.get(key)
        if not available(row):return '文件不可用或已变化，请检查硬盘并更新索引'
        if not QDesktopServices.openUrl(QUrl.fromLocalFile(row['path'])):
            return '无法启动系统播放器，请检查默认视频应用'
        return ''
    @Slot(str)
    def reveal(self,key):
        if key and key not in self.paths:return
        path=Path(self.paths[key]).parent if key else self.home
        if path.is_dir():QDesktopServices.openUrl(QUrl.fromLocalFile(str(path)))
    @Slot()
    def cancel(self):self.stop.set()
    @Slot(str,result=bool)
    def remember(self,data):
        try:
            tmp=self.review_path.with_suffix('.new')
            tmp.write_text(data,encoding='utf8')
            tmp.replace(self.review_path)
            return True
        except OSError:return False
    def store_paste(self,img):
        if img.isNull():return ''
        buf=QBuffer()
        buf.open(QIODevice.WriteOnly)
        if not img.save(buf,'PNG'):return ''
        data=bytes(buf.data())
        p=self.home/('临时查询-'+uuid.uuid4().hex+'.png')
        try:
            with p.open('xb') as f:
                f.write(data)
                st=os.fstat(f.fileno())
                self.owned_temp[p]=(hashlib.sha256(data).hexdigest(),st.st_dev,st.st_ino)
            return str(p)
        except OSError:return ''
    def clear_pastes(self):
        for p,info in self.owned_temp.items():db.discard_owned(p,info)
        self.owned_temp.clear()
    @Slot(str,result=str)
    def dialog(self,what):
        if what=='dir':return QFileDialog.getExistingDirectory(self.window,'选择文件夹')
        if what in ('importIndex','exportIndex'):
            spec='帧析索引 (*.flindex)'
            if what=='importIndex':
                path=QFileDialog.getOpenFileName(self.window,'导入到新工作区','',spec)[0]
            else:
                path=QFileDialog.getSaveFileName(self.window,'导出当前索引','帧析索引-'+datetime.now().strftime('%Y%m%d-%H%M%S')+'.flindex',spec)[0]
                if path and not path.lower().endswith('.flindex'):path+='.flindex'
            self.index_dialog=(what,path) if path else None
            return path
        if what=='export':
            self.export_path=QFileDialog.getSaveFileName(self.window,'导出记录','帧析处理记录.json','JSON (*.json)')[0]
            return self.export_path
        if what=='paste':
            return self.store_paste(QApplication.clipboard().image())
        exts=db.PICTURES if what=='image' else db.VIDEOS
        return QFileDialog.getOpenFileName(self.window,'选择查询素材','','素材 ('+' '.join('*'+s for s in exts)+')')[0]
    @Slot(str,result=str)
    def lookup(self,query):
        q=query.lower()
        result=[]
        for key,r in self.files.items():
            if q in r['path'].lower() or q in r['sha']:
                result.append(asset(r))
                if len(result)>=8:break
        return pack(result)
    def resume_info(self,c=None):
        cfg=self.config
        if not cfg.get('selection') or not cfg['selection']['roots']:return None
        cached=0
        if c is None:
            c=db.connect(self.home)
            try:return self.resume_info(c)
            finally:c.close()
        if c.execute("select 1 from sqlite_master where type='table' and name='staging'").fetchone():
            cached=c.execute("select count(*) from staging where error=''").fetchone()[0]
        if cfg.get('scanPending') or cached:return dict(cached=cached)
        return None

    def run_scan(self,args,control,progress):
        with self.state_lock:
            performance=self.performance
            choice=self.save_selection(args)
            home=self.home
        ws.scan_check(choice,self.spaces.base)
        volumes={r:ws.volume(r) for r in choice['roots']}
        verify=self.config.get('verifyRoots',[])
        for r,current in volumes.items():
            expected=self.config.get('volumes',{}).get(r)
            approved=self.config.get('approvedVolumes',{}).get(r) if r in verify else None
            if (approved or expected) and current!=(approved or expected):
                raise ValueError(f'目录 {r} 对应的磁盘已变化。请核对磁盘，并点击「重新关联」选择正确目录。')
        stats={}
        with self.state_lock:
            self.config['scanPending']=True
            self.config['volumes']={**self.config.get('volumes',{}),**{r:v for r,v in volumes.items() if r not in verify}}
            self.save()
            cfg=dict(self.config,**choice)
        cfg.pop('selection',None)
        cfg.pop('scanPending',None)
        cfg.pop('verifyRoots',None)
        cfg.pop('approvedVolumes',None)
        cfg.update(volumes=volumes,scanStats=stats)
        def publish(c,msg):
            if any(ws.volume(r)!=v for r,v in volumes.items()):
                raise ValueError('扫描期间磁盘已变化，保留原索引。请核对目录。')
            # WAL readers still see the last complete library until this transaction commits.
            progress('正在比对重复文件…',0,0)
            prepared=self.catalog(msg,building=(c,cfg,control,progress))
            if isinstance(control,db.ScanControl):control.begin_publish()
            else:db.check(control)
            progress('正在同步操作结果…',0,0)
            with self.state_lock:
                snapshot,files,paths,members=prepared
                cfg['rules']=self.config['rules']
                cfg['lastScan']=datetime.now().strftime('%m-%d %H:%M')
                paths.update(self.refs)
                snapshot['removed']=[key for key in self.files if key not in files]
                library=None
                snapshot['preferences']=personal.settings(self.video_library().profile)
                if self.deck:
                    library=videos.Library(home,files,cfg)
                    library.ensure_index(None)
                c.commit()
                self.config=cfg
                self.files,self.paths,self.members,self._library=files,paths,members,library
                if self.deck:
                    self.deck.refresh(files,library,None)
                    snapshot['pickSummary']=self.deck.summary()
                try:self.save()
                except OSError as e:snapshot['msg']+=f' 目录设置写入失败，请检查磁盘。{e}'
                return snapshot
        return db.scan(home,choice['roots'],control,progress,data_root=self.spaces.base,publish=publish,
                       performance=performance,stats=stats,verify_roots=verify)

    @Slot(str)
    def startScan(self,raw):
        if self.scan_control or self.busy:
            self.scanReply.emit(pack(dict(error='请等待当前任务结束')))
            return
        control=self.scan_control=db.ScanControl()
        def run():
            last=0
            last_total=-1
            def update(text,i,n):
                nonlocal last,last_total
                now=time.monotonic()
                if n!=last_total or now-last>.18 or (n and i==n) or text in ('正在同步操作结果…','正在比对重复文件…'):
                    last,last_total=now,n
                    self.scanProgress.emit(text,i,n)
            try:
                result=self.run_scan(json.loads(raw),control,update)
                payload=pack(dict(value=result))
            except Exception as e:
                cancelled=isinstance(e,db.Cancelled)
                if not cancelled:
                    with suppress(OSError):(self.home/'错误记录.txt').write_text(traceback.format_exc(),encoding='utf8')
                info=dict(cached=0) if self.config.get('scanPending') else None
                with suppress(Exception):info=self.resume_info()
                hints={} if cancelled else ws.drive_hints(self.selection()['roots'],self.config.get('volumes',{}))
                payload=pack(dict(stopped=cancelled,error=str(e) or type(e).__name__,selection=self.selection(),resume=info,
                                  driveHints=hints))
            self.scan_control=None
            self.scanReply.emit(payload)
        self.scan_thread=threading.Thread(target=run,name='FrameLensScan')
        self.scan_thread.start()

    @Slot(str,result=bool)
    def scanCommand(self,action):
        control=self.scan_control
        return bool(control and control.command(action))

    @Slot(str)
    def request(self,request):
        if self.busy:return
        self.busy=True
        self.stop.clear()
        def run():
            try:
                args=json.loads(request)
                with self.state_lock:
                    result=self.handle(args.pop('op'),args)
                self.reply.emit(pack({'value':result}))
            except Exception as e:
                with suppress(OSError):(self.home/'错误记录.txt').write_text(traceback.format_exc(),encoding='utf8')
                self.reply.emit(pack({'selection':self.selection(),'error':'操作已停止，可重新扫描' if isinstance(e,db.Cancelled) else str(e) or type(e).__name__}))
        self.pool.submit(run)
    def history(self,paths=None,connection=None):
        if paths is None:paths=self.paths
        c=connection if connection is not None else db.connect(self.home)
        try:
            c.execute('create table if not exists move_info (id integer primary key, bytes integer, dims text, operator text)')
            log=c.execute("select m.*,bytes,dims,operator from moves m left join move_info i on m.id=i.id order by m.id desc").fetchall()
        finally:
            if connection is None:c.close()
        tasks={}
        trash=[]
        week=datetime.now()-timedelta(days=7)
        for r in log:
            batch=r['batch']
            k='t'+str(r['id'])
            dst=Path(r['dst'])
            if r['status']=='未执行':continue
            size=r['bytes']
            if size is None:
                try:size=dst.stat().st_size
                except OSError:size=0
            paths[k]=r['src'] if r['status']=='已恢复' else str(dst)
            dt=datetime.strptime(batch[:17],'%Y-%m-%d %H%M%S')
            item=dict(id=k,name=dst.name,type='video' if dst.suffix.lower() in db.VIDEOS else 'image',
                path=r['src'],scene=k,size=size/GB,dims=r['dims'] or '原文件',deletedAt=dt.strftime('%m-%d %H:%M'),
                status=r['status'],batch=batch)
            item['from']=str(Path(r['src']).parent)
            if r['status']=='已隔离':trash.append(item)
            task=tasks.setdefault(batch,dict(id=batch,title='视频移入回收站' if batch.endswith('-video') else '重复文件隔离',note='本机操作',time=dt.strftime('%Y-%m-%d %H:%M'),
                   files=0,freed=0,operator=r['operator'] or '本机用户',items=[],status='done',week=dt>week))
            if r['status'] in ('已隔离','已恢复'):
                task['files']+=1
                task['freed']+=item['size']
            task['items'].append(item)
        for task in tasks.values():
            task['note']=f"已恢复 {sum(i['status']=='已恢复' for i in task['items'])} 项"
            waiting=sum(i['status'] in ('待核对','恢复中') for i in task['items'])
            if waiting:
                task['status']='pending'
                task['note']+=f' · 待核对 {waiting} 项'
        return dict(queue=list(tasks.values()),trash=trash)
    def catalog(self,msg='',committed=False,building=None):
        if building:
            c,cfg,stop,progress=building
            items=rows(c)
            resume=None
        else:
            cfg=self.config
            stop=threading.Event() if committed else self.stop
            progress=self.progress
            if committed:self.status.emit('正在同步操作结果…',0,0)
            c=db.connect(self.home)
            try:
                items=rows(c)
                resume=self.resume_info(c)
            finally:c.close()
        rules=cfg['rules']
        files={file_id(r):r for r in items}
        paths={k:r['path'] for k,r in files.items()}
        if not building:paths.update(self.refs)
        members={}
        try:
            exact,similar=duplicates(self.home,rules['visualThreshold']/100,stop,progress,items=items,visual=rules['visual'])
        except Exception as e:
            if not committed:raise
            msg+=f'\n刷新分组失败，请重新扫描。{e}'
            exact,similar=[],[]
        for r in items:r.pop('sig',None)
        protected=[Path(p) for p in cfg.get('protected',[])]
        groups=[]
        for index,collection in enumerate([exact,similar]):
            match=['exact','similar'][index]
            if not rules['exact' if not index else 'visual']:continue
            for group in collection:
                db.check(stop)
                # A byte-identical set is represented by its oldest copy in the visual index.
                policy=rules['keepPolicy']
                score=min(99.9,round(min(r.get('score',1) for r in group)*100,1))
                if policy=='earliest':group.sort(key=lambda r:r['mtime'])
                if policy=='shallow':group.sort(key=lambda r:(len(Path(r['path']).parts),r['mtime']))
                parts=[asset(r) for r in group]
                for it,r in zip(parts,group):it['protected']=any(root in Path(r['path']).parents for root in protected)
                a=parts[0]
                a['rec']=True
                gid=match+'-'+min(i['id'] for i in parts)
                members[gid]={i['id'] for i in parts}
                keep={'quality':'优先画质' if index else '修改时间最早','earliest':'修改时间最早','shallow':'目录层级最浅'}[policy]
                groups.append(dict(id=gid,items=parts,kind=a['type'],scene=a['scene'],match=match,hash=group[0]['sha'],
                    similarity=score,title=a['name'],desc='文件摘要相同' if not index else '画面相似，请核对版本及音轨',
                    keepShort=keep,keepReason='手动选择可覆盖建议',diffValue=' / '.join(dict.fromkeys(i['dims'] for i in parts[:3])),
                    diffNote='比较分辨率、体积与画面细节'))
        disk=shutil.disk_usage(self.home)
        snapshot=dict(images=sum(r['kind']=='图' and bool(r['w']) and not r['error'] for r in items),config=cfg,workspace=self.spaces.describe(),selection=ws.selection(cfg) if building else self.selection(),resume=resume,count=len(items),videos=sum(r['kind']=='视频' for r in items),groups=groups,
            user=USER,msg=msg,disk=[128,512] if TEST else [(disk.total-disk.free)/GB,disk.total/GB],**self.history(paths,c if building else None))
        if building:return snapshot,files,paths,members
        self.files,self.paths,self.members,self._library=files,paths,members,None
        self.deck=None
        snapshot['preferences']=personal.settings(self.video_library().profile)
        return snapshot

    def video_library(self):
        library=getattr(self,'_library',None)
        if library is None or library.files is not self.files or library.home!=self.home:
            self._library=videos.Library(self.home,self.files,self.config)
        return self._library

    def modify_video(self,op,a):
        library=self.video_library()
        key=a['id']
        deck=self.deck
        row=library.editable(key,self.config,self.spaces.base)
        if op=='editVideo':
            self.progress('正在核对视频并更新文件名…',0,0)
            dst=videos.rename(self.home,row,a['title'],a['tags'],self.stop)
            new_key=file_id(dict(row,path=str(dst)))
            for ref,p in self.refs.items():
                if p==row['path']:self.refs[ref]=str(dst)
            result=self.catalog('文件名和标签已保存',committed=True)
            replacement=self.video_library().item(new_key,asset)
        else:
            if a.get('confirmed') is not True:raise ValueError('请先确认要移入回收站的视频')
            result=self.move_files(a,[(row,None)],single=True)
            if key in self.files:raise ValueError(result['msg'])
            if result.get('undo'):result['msg']='已移入回收站，可恢复到原位置。'
            replacement=None
        self.deck=deck
        change=dict(old=key,item=replacement)
        if deck:
            deck.refresh(self.files,self.video_library(),None)
            change['deck']=deck.summary()
            if replacement and replacement['id'] not in deck.buckets.get(row['sha'],()):
                change['item']=None
        result['videoChange']=change
        return result

    def handle(self,op,a):
        if self.scan_control and op not in ('discover','query','source','export','save','videoPage','favorite','profile','recommend'):
            raise ValueError('请先结束并保存扫描，再执行此操作。')
        if op in ('switchSpace','createSpace','renameSpace','importIndex'):return self.change_space(op,a)
        if op=='exportIndex':
            return ws.export_index(self.home,self.config,self.index_path(op),self.stop,self.progress,a.get('includePersonal',True) is True)
        if op=='findRoots':return ws.drive_hints(a['roots'],self.config.get('volumes',{}))
        if op=='selection':return self.save_selection(a)
        if op=='init':
            db.reconcile(self.home)
            videos.reconcile(self.home)
            result=self.catalog()
            if getattr(self,'migration_notice',False):
                result['msg']='已将旧工作区复制到新版的拾帧数据目录，旧版数据已保留。'
                self.migration_notice=False
            result['performance']=self.performance
            result['driveHints']=ws.drive_hints(result['selection']['roots'],self.config.get('volumes',{}))
            with suppress(OSError,ValueError):
                result['review']=json.loads(self.review_path.read_text('utf8'))
            if any(t['status']=='pending' for t in result['queue']):
                result['msg']='部分操作尚待核对，请连接相关磁盘后重启，并查看处理记录。'
            return result
        if op=='save':
            self.config['rules']=a['rules']
            self.save()
            return True
        if op=='scan':return self.run_scan(a,self.stop,self.progress)
        if op=='videoPage':return self.video_library().page(a,asset,self.stop)
        if op=='tags':return curation.tags(self,a)
        if op=='recommend':return curation.recommend(self.video_library(),a['id'],asset,self.stop,self.progress)
        if op in ('favorite','profile'):
            library=self.video_library()
            if op=='favorite':a=dict(a,action='favorite')
            result=library.update(a)
            if self.deck:
                filters=self.deck.filters
                if a['action']=='renameGroup' and filters.group==a['old']:
                    self.deck.filters=filters._replace(group=a['name'].strip())
                if a['action']=='deleteGroup' and filters.group==a['old']:
                    self.deck.filters=filters._replace(group='')
                if (a['action'] in ('preferences','clearHistory','renameGroup','deleteGroup')
                    or a['action']=='played' and library.profile['days']
                    or a['action']=='rate' and filters.rating
                    or a['action'] in ('membership','favorite') and (filters.group or filters.favorites_only)):
                    self.deck.refresh(self.files,library,None)
                    result['deck']=self.deck.summary()
            return result
        if op in ('editVideo','trashVideo'):return self.modify_video(op,a)
        if op=='discover':
            filters=PickFilters.from_request(a)
            deck=self.deck
            library=self.video_library()
            if a.get('reset') or deck is None or deck.filters!=filters:
                deck=Deck(self.files,filters,self.stop,library=library)
            result=deck.draw(self.files,a['limit'],self.stop)
            result['items']=[library.item(k,asset) for k in result.pop('ids')]
            self.deck=deck
            return result
        if op=='source':
            path=self.files[a['fileId']]['path'] if 'fileId' in a else a['path']
            if Path(path).suffix.lower() not in db.VIDEOS|db.PICTURES:raise ValueError('请选择支持的媒体文件')
            r=probe(path)
            key='q'+uuid.uuid4().hex
            self.paths[key]=self.refs[key]=path
            return asset(r,key)
        if op=='query':
            path=self.refs[a['ref']]
            start=time.monotonic()
            hits=search(self.home,path,self.stop,self.progress,interval=a.get('interval'),per_kind=True,images_only=a.get('mode')=='photo')
            keys={os.path.normcase(r['path']):k for k,r in self.files.items()}
            result=[]
            for hit in hits:
                k=keys.get(os.path.normcase(hit['path']))
                if k:
                    result.append(dict(**asset(self.files[k],k),score=round(hit['score']*100,1),time=hit['time'],
                                       exact=hit.get('exact',False),isSelf=hit.get('isSelf',False)))
            return dict(hits=result,duration=round(time.monotonic()-start,2))
        if op=='export':
            if not a['path'] or a['path']!=getattr(self,'export_path',None):raise ValueError('请先选择导出位置')
            self.export_path=None
            with open(a['path'],'w',encoding='utf8') as f:json.dump(self.history()['queue'],f,ensure_ascii=False,indent=2)
            return True
        if op=='move':
            pairs=[]
            seen=set()
            keeps=set()
            for g in a['choices']:
                keeps.add(g['keep'])
                members=self.members.get(g['group'],set())
                if g['keep'] not in members or not set(g['ids'])<=members:raise ValueError('分组已变化，请重新扫描')
                for key in g['ids']:
                    if any(Path(p) in Path(self.files[key]['path']).parents for p in self.config.get('protected',[])):
                        raise ValueError('受保护目录内的文件不可隔离')
                    if key in seen:raise ValueError('同一文件在多个组被勾选，请分批处理')
                    pairs.append((self.files[key],self.files[g['keep']]))
                    seen.add(key)
            if not pairs:raise ValueError('尚未选择隔离项')
            for key in seen|keeps:
                db.check(self.stop)
                file=Path(self.files[key]['path'])
                if not db.in_scope(file,self.config['roots'],self.spaces.base):
                    raise ValueError('文件已离开扫描范围或路径包含链接，请重新扫描')
                if any(Path(r) in file.parents and ws.volume(r)!=v for r,v in self.config.get('volumes',{}).items() if v):
                    raise ValueError('素材所在磁盘已变化，请重新关联并更新索引')
            if keeps & seen:
                raise ValueError('部分文件同时被其他组保留，请分别处理。')
            return self.move_files(a,pairs)
        if op=='restore':
            ids=set(a['ids'])
            c=db.connect(self.home)
            try:
                moves=[r for r in c.execute("select * from moves where status='已隔离'") if 't'+str(r['id']) in ids]
            finally:c.close()
            msg=db.restore(self.home,moves,self.stop,self.progress)
            db.reconcile(self.home)
            c=db.connect(self.home)
            skipped=outside=0
            try:
                for r in moves:
                    if c.execute('select status from moves where id=?',(r['id'],)).fetchone()[0]!='已恢复':continue
                    p=Path(r['src'])
                    try:
                        if not db.in_scope(p,self.config['roots'],self.spaces.base):
                            outside+=1
                            continue
                        db.check(self.stop)
                        row=db.index_one(p,p.stat(),self.stop)
                        if row[3]!=r['sha'] or row[-1]:raise ValueError('内容变更或不可读')
                        c.execute(db.INSERT,row)
                        c.commit()
                    except (OSError,ValueError,db.Cancelled,db.sqlite3.Error):
                        skipped+=1
            finally:c.close()
            msg=msg.removesuffix(' 恢复后请更新索引。')
            if skipped:msg+=f' {skipped} 项未能更新，请重新扫描。'
            if outside:msg+=f' {outside} 项位于当前素材库外，仅恢复文件。'
            return self.catalog(msg,committed=True)
        raise ValueError('未知操作')

    def move_files(self,a,pairs,single=False):
        self.config['vault']=a['vault']
        if 'selection' in self.config:self.config['selection']['vault']=a['vault']
        self.save()
        c=db.connect(self.home)
        before=c.execute('select coalesce(max(id),0) from moves').fetchone()[0]
        try:
            if single:msg=db.trash_video(self.home,a['vault'],pairs[0][0],self.stop,self.progress)
            else:msg=db.quarantine(self.home,a['vault'],pairs,self.stop,self.progress)
            meta={r['path']:r for r,_ in pairs}
            mids=[]
            for row in c.execute('select * from moves where id>?',(before,)).fetchall():
                r=meta[row['src']]
                c.execute('insert or replace into move_info values(?,?,?,?)',(row['id'],r['size'],asset(r)['dims'],USER))
                if row['status']=='已隔离':mids.append('t'+str(row['id']))
            c.commit()
        finally:c.close()
        self.stop.clear()
        db.reconcile(self.home)
        return dict(**self.catalog(msg,committed=True),undo=mids)

class Page(QWebEnginePage):
    def acceptNavigationRequest(self,url,kind,main):
        return url.isLocalFile() and Path(url.toLocalFile())==UI/'desktop.html'
    def javaScriptConsoleMessage(self,level,msg,line,source):
        if TEST or level==QWebEnginePage.JavaScriptConsoleMessageLevel.ErrorMessageLevel:
            with open(HOME/'界面.log','a',encoding='utf8') as f:f.write(f'{line} {msg}\n')

class Window(QWebEngineView):
    def __init__(self):
        super().__init__()
        self.setWindowTitle('帧析 FrameLens 2.0   ·   本地媒资工作台')
        self.setWindowIcon(QIcon(str(UI.parent/'framelens.ico')))
        self.resize(1440,900)
        self.setMinimumSize(720,540)
        self.setPage(Page(self))
        self.renderProcessTerminated.connect(self.renderer_status)
        self.guard=LocalOnly(self)
        self.page().setUrlRequestInterceptor(self.guard)
        self.settings().setAttribute(QWebEngineSettings.WebAttribute.LocalContentCanAccessRemoteUrls,False)
        self.settings().setAttribute(QWebEngineSettings.WebAttribute.JavascriptCanOpenWindows,False)
        self.setContextMenuPolicy(Qt.NoContextMenu)
        self.channel=QWebChannel(self)
        self.bridge=Bridge(self)
        self.channel.registerObject('local',self.bridge)
        self.page().setWebChannel(self.channel)
        self.setAcceptDrops(True)
        self.load(QUrl.fromLocalFile(str(UI/'desktop.html')))
    def renderer_status(self,status,code):
        if code and not TEST:
            QMessageBox.warning(self,'帧析',f'页面进程退出（{code}）。请确认程序完整解压后，在本地 Windows 桌面重新打开。')
    def dragEnterEvent(self,e):
        if e.mimeData().hasUrls():e.acceptProposedAction()
    def dragMoveEvent(self,e):
        if e.mimeData().hasUrls():e.acceptProposedAction()
    def dropEvent(self,e):
        paths=[u.toLocalFile() for u in e.mimeData().urls() if u.isLocalFile()]
        if paths:self.bridge.dropped.emit(pack(paths))
        e.acceptProposedAction()
    def closeEvent(self,e):
        b=self.bridge
        if b.scan_thread and b.scan_thread.is_alive():
            b.scanCommand('stop')
            if b.busy:b.stop.set()
            self.closing_scan=True
            self.setWindowTitle('帧析 · 正在保存扫描进度，完成后自动关闭')
            QTimer.singleShot(150,self.close)
            e.ignore()
            return
        if b.busy:
            b.stop.set()
            self.setWindowTitle('帧析 · 等待当前操作安全结束…')
            QTimer.singleShot(150,self.close)
            e.ignore()
            return
        b.decoder.leaving=True
        b.decoder.go.set()
        b.decoder.wait()
        b.pool.shutdown(wait=False,cancel_futures=True)
        b.thumbs.shutdown(wait=False,cancel_futures=True)
        b.clear_pastes()
        super().closeEvent(e)

def main():
    global HOME
    app=QApplication(sys.argv)
    app.setApplicationVersion('2.0.0')
    app.setApplicationName('FrameLens')
    migrated=False
    if not TEST and getattr(sys,'frozen',False) and HOME!=BASE/'拾帧数据':
        progress=QProgressDialog('正在迁移并校验工作区，旧版数据将保留。','取消',0,101)
        progress.setWindowTitle('帧析 2.0 · 首次启动')
        progress.setMinimumDuration(300)
        def advance(done,total):
            progress.setValue(int(done*100/max(total,1)))
            app.processEvents()
            if progress.wasCanceled():raise db.Cancelled()
        try:
            progress.setValue(0)
            migrated=upgrade.migrate(HOME,BASE/'拾帧数据',advance)
            HOME=BASE/'拾帧数据'
        except db.Cancelled:return 0
        except Exception as e:
            QMessageBox.warning(None,'帧析 · 未完成迁移',f'旧库已保留，没有覆盖现有数据。\n{e}')
            return 1
        finally:progress.close()
    HOME.mkdir(parents=True,exist_ok=True)
    lock=QLockFile(str(HOME/'app.lock'))
    if not lock.tryLock(100):
        QMessageBox.warning(None,'帧析','请先退出正在使用同一素材库的拾帧或帧析，或检查目录权限。')
        return 1
    db.connect(HOME).close()
    if TEST:
        from smoke_lens import prepare
        from verify_upgrade import exercise as check_migration
        check_migration(HOME.parent/'upgrade-test')
        prepare(HOME)
    try:
        window=Window()
    except Exception as e:
        if TEST:raise
        QMessageBox.warning(None,'帧析 · 工作区无法打开',str(e))
        return 1
    if migrated:
        window.bridge.migration_notice=True
    if TEST:
        from smoke_lens import exercise
        exercise(app,window,HOME)
    window.show()
    return app.exec()
if __name__=='__main__':sys.exit(main())

