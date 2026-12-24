"""Workspace registry and portable FrameLens indexes. No media or move journal in archives."""
from pathlib import Path
from contextlib import closing
import json, os, uuid, re, math, zipfile
import catalog as db
import personal

DEFAULT='default'
RULES=dict(exact=True,visual=True,visualThreshold=93,clip=False,minClip=5,keepPolicy='quality')

def data_folder(base,source=False):
    # Prefer an explicitly copied library. Otherwise reuse the latest local release
    # with an actual database, not simply the latest empty program directory.
    own=base/'拾帧数据'
    if (own/'library.db').is_file():return own
    parent=base if source else base.parent
    try:
        versions=[]
        for path in parent.glob('帧析-FrameLens-*'):
            m=re.fullmatch(r'帧析-FrameLens-([0-9]{1,6}(?:[.][0-9]{1,6}){1,3})',path.name)
            if m:versions.append((tuple(map(int,m[1].split('.'))),path))
        choices=[p for _,p in sorted(versions,reverse=True)]+[parent/'帧析-FrameLens',parent/'拾帧-Windows-x64']
        for directory in choices:
            candidate=directory/'拾帧数据'
            if (candidate/'library.db').is_file():return candidate
    except OSError:pass
    return own

def write_json(path,value):
    tmp=path.with_suffix('.new')
    with tmp.open('w',encoding='utf8') as f:
        json.dump(value,f,ensure_ascii=False)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)

def settings(home):
    cfg=dict(roots=[],protected=[],vault='',rules=RULES.copy())
    p=home/'设置.json'
    if p.exists():cfg.update(json.loads(p.read_text('utf8')))
    return cfg

def selection(config):
    return dict(roots=config['roots'],protected=config.get('protected',[]),vault=config['vault'])

def folder_choice(a):
    def normalize(p):
        if not isinstance(p,str) or not p or '\0' in p or not Path(p).is_absolute():
            raise ValueError('请选择完整的本地目录路径')
        return os.path.normpath(p)
    roots=list(dict.fromkeys(Path(normalize(r)) for r in a['roots']))
    protected={Path(normalize(r)) for r in a.get('protected',[])}
    return dict(roots=list(map(str,roots)),protected=[str(r) for r in roots if r in protected],
                vault=normalize(a['vault']) if a.get('vault') else '')

def scan_check(choice,base):
    if not choice['roots']:raise ValueError('请添加至少一个扫描目录。')
    for path in choice['roots']:
        p=Path(path)
        if not p.is_dir():raise ValueError(f'无法访问扫描目录 {path}。请确认目录存在、磁盘已连接且有读取权限。')
        if p==base or base in p.parents or db.VAULT.casefold() in map(str.casefold,p.parts):
            raise ValueError(f'请勿选择数据目录或隔离区作为扫描目录 {path}')
        if any(db.special(x) for x in (p,*p.parents)):
            raise ValueError(f'该路径包含链接或重解析点，请选择实际目录 {path}')

class Spaces:
    def __init__(self,base):
        self.base=base
        self.path=base/'工作区.json'
        state=json.loads(self.path.read_text('utf8')) if self.path.exists() else dict(active=DEFAULT,names={DEFAULT:'本地工作区'})
        self.names=state['names']
        self.active=state['active']
        if self.active not in self.names:raise ValueError('当前工作区记录无效')
    def folder(self,key):
        if key==DEFAULT:return self.base
        if not re.fullmatch('[0-9a-f]{32}',key):raise ValueError('工作区标识无效')
        return self.base/'工作区'/key
    def name(self,value,except_id=None):
        value=value.strip()
        if not 1<=len(value)<=40 or any(ord(c)<32 for c in value):raise ValueError('请输入 1 到 40 个字符的工作区名称')
        if any(n.casefold()==value.casefold() and k!=except_id for k,n in self.names.items()):
            raise ValueError('该工作区名称已存在，请换一个名称')
        return value
    def commit(self,key,names):
        write_json(self.path,dict(active=key,names=names))
        self.names,self.active=names,key
    def describe(self):
        return dict(active=self.active,names=self.names)

def export_index(home,config,path,stop,progress,include_personal=True):
    path=Path(path)
    if path.suffix.lower()!='.flindex':raise ValueError('导出文件应使用 .flindex 扩展名')
    if path.exists():raise FileExistsError('该文件已存在，请换一个文件名，以保留原索引包。')
    tmp=path.with_name(uuid.uuid4().hex+'.part')
    output=tmp.open('xb')
    try:
        with output,closing(db.connect(home)) as c,zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED,compresslevel=2) as z:
            n=c.execute("select count(*) from files where sha<>''").fetchone()[0]
            if not n:raise ValueError('当前没有可导出的索引，请先更新索引')
            meta=dict(version=1,count=n,config={k:v for k,v in config.items() if k in ('roots','vault','protected','lastScan','rules')})
            if include_personal:
                meta['profileVersion']=1
                z.writestr('profile.json',personal.encoded(personal.load(home)))
            z.writestr('manifest.json',json.dumps(meta,ensure_ascii=False).encode())
            with z.open('records','w',force_zip64=True) as f:
                for i,row in enumerate(c.execute("select "+db.FIELDS+" from files where sha<>'' order by id")):
                    db.check(stop)
                    if i%100==0:progress('正在导出索引',i,n)
                    sig,frames=row['sig'] or b'',row['frames'] or b''
                    info=[*tuple(row)[:8],sig.hex(),len(frames),row['error']]
                    f.write(json.dumps(info,ensure_ascii=False).encode()+b'\n')
                    f.write(frames)
        db.check(stop)
        os.rename(tmp,path)
        return n
    finally:tmp.unlink(missing_ok=True)

def decode_config(raw):
    cfg=folder_choice(raw)
    rules=raw['rules']
    if (rules.get('keepPolicy') not in ('earliest','quality','shallow') or
        type(rules.get('visualThreshold')) not in (int,float) or not 0<=rules['visualThreshold']<=100 or
        any(type(rules.get(k))!=bool for k in ('exact','visual'))):
        raise ValueError('索引规则不完整')
    cfg['rules']={**RULES,**{k:rules[k] for k in ('exact','visual','visualThreshold','keepPolicy')}}
    if isinstance(raw.get('lastScan'),str):cfg['lastScan']=raw['lastScan'][:32]
    return cfg

def record(f,roots):
    data=f.readline(1024*1024)
    if not data.endswith(b'\n'):raise ValueError('索引记录不完整')
    path,size,mtime,sha,kind,w,h,d,sig,length,error=json.loads(data)
    p=Path(path)
    valid=(p.is_absolute() and '..' not in p.parts and '\0' not in path and ':' not in path[len(p.drive):]
           and any(parent in roots for parent in p.parents)
           and db.VAULT.casefold() not in map(str.casefold,p.parts)
           and ((kind=='图' and p.suffix.lower() in db.PICTURES) or (kind=='视频' and p.suffix.lower() in db.VIDEOS))
           and re.fullmatch('[a-f0-9]{64}',sha)
           and all(type(x)==int and 0<=x<2**63 for x in (size,w,h,length))
           and type(mtime)==int and type(d) in (int,float) and math.isfinite(d) and 0<=d<=1e9
           and isinstance(error,str) and length<=256*1024*1024)
    if not valid:raise ValueError('文件记录无效')
    sig=bytes.fromhex(sig)
    if not (error and not sig and length==0):
        if kind=='图' and (len(sig)!=80 or length!=80):raise ValueError('图片特征无效')
        if kind=='视频' and (len(sig)!=2560 or not length or length%80):raise ValueError('视频特征无效')
    frames=f.read(length)
    if len(frames)!=length:raise ValueError('索引数据不完整')
    return (str(p),size,mtime,sha,kind,w,h,d,sig or None,frames or None,error)

def import_index(home,path,stop,progress):
    # Only copy validated rows to a fresh database. Never extract archive paths or load SQL.
    try:
        with zipfile.ZipFile(path) as z,closing(db.connect(home)) as c:
            if z.getinfo('manifest.json').file_size>4*1024*1024:raise ValueError('索引配置过大')
            meta=json.loads(z.read('manifest.json'))
            n=meta['count']
            if meta['version']!=1 or type(n)!=int or n<1:raise ValueError('索引版本或条目数无效')
            cfg=decode_config(meta['config'])
            if 'profileVersion' in meta:
                if (meta['profileVersion']!=1 or z.getinfo('profile.json').file_size>personal.MAX_BYTES):
                    raise ValueError('视频资料大小或版本无效')
                profile=personal.validate(json.loads(z.read('profile.json')))
                write_json(home/personal.NAME,profile)
            roots=set(map(Path,cfg['roots']))
            with z.open('records') as f:
                for i in range(n):
                    db.check(stop)
                    if i%100==0:progress('正在校验并导入索引',i,n)
                    c.execute(db.INSERT.replace('insert or replace','insert'),record(f,roots))
                if f.read(1):raise ValueError('索引条目数不匹配')
            db.check(stop)
            c.commit()
            write_json(home/'设置.json',cfg)
    except (ValueError,TypeError,KeyError,AttributeError,OverflowError,zipfile.BadZipFile,EOFError) as e:
        raise ValueError('索引包无效或损坏，请重新选择帧析导出的 .flindex 文件。') from e


def volume(path):
    try:return str(Path(path).stat().st_dev)
    except OSError:return None

def local_drives():
    if os.name!='nt':return []
    import ctypes
    return [p for p in os.listdrives() if ctypes.windll.kernel32.GetDriveTypeW(p) in (2,3)]

def drive_hints(roots,volumes):
    # Do not scan alternative drives. Check only the same relative directory.
    result={}
    drives=None
    for path in roots:
        root=Path(path)
        if not root.is_absolute() or len(root.drive)!=2:continue
        expected=volumes.get(path)
        current=volume(root)
        if current and (not expected or current==expected):continue
        if drives is None:drives=local_drives()
        choices=[]
        for drive in drives:
            if Path(drive).drive.lower()==root.drive.lower():continue
            candidate=Path(drive).joinpath(*root.parts[1:])
            if expected and volume(drive)!=expected:continue
            if not expected and not root.parts[1:]:continue
            if candidate.is_dir():choices.append(str(candidate))
        result[path]=dict(paths=choices,known=bool(expected),changed=bool(current))
    return result
