"""Workspace favorites, paginated browsing and recoverable on-disk video edits."""
from pathlib import Path
from contextlib import closing
import re, os, time
import personal
import catalog as db
import workspaces as ws

BAD=re.compile(r'[<>:"/\\|?*\x00-\x1f]')
SUFFIX=re.compile(r'(.+)【FL#([^【】]+)】')
PAGE=24

def clean_tags(values):
    if not isinstance(values,list):raise ValueError('标签格式错误')
    result={}
    for value in values:
        if not isinstance(value,str):raise ValueError('标签需要文本')
        tag=value.strip()
        if not tag or len(tag)>32 or BAD.search(tag) or any(c in tag for c in '#【】,，'):
            raise ValueError('每个标签限 1–32 字，不能包含 #、【】、逗号或文件名禁用字符')
        result.setdefault(tag.casefold(),tag)
    if len(result)>12:raise ValueError('一个文件最多设置 12 个标签')
    return list(result.values())

def split_title(stem):
    match=SUFFIX.fullmatch(stem)
    if match:
        try:
            tags=clean_tags(match[2].split('#'))
            if '#'.join(tags)==match[2]:return match[1],tags
        except ValueError:pass
    return stem,[]

def target_name(src,title,tags):
    if not isinstance(title,str) or not title.strip() or BAD.search(title) or '【FL#' in title:
        raise ValueError('请输入有效片名，不能包含路径、特殊标记【FL# 或文件名禁用字符')
    title=title.strip()
    if title.endswith('.') or Path(title).is_reserved():
        raise ValueError('片名不能是 Windows 保留名称或以句点结尾')
    suffix='【FL#'+'#'.join(tags)+'】' if tags else ''
    name=title+suffix+src.suffix
    if len(name.encode('utf-16-le'))>510:raise ValueError('文件名过长，请缩短片名或标签')
    return src.with_name(name)

class Library:
    def __init__(self,home,files,config):
        self.files=files
        self.home=home
        self.protected=tuple(Path(r) for r in config.get('protected',[]))
        self.install(personal.load(home))
        self.vectors=None
        self.entries=None
        self.tags={}

    def protect(self,path):
        return any(root in path.parents for root in self.protected)

    def video(self,key):
        row=self.files.get(key)
        if not row or row['kind']!='视频' or not row['sha'] or Path(row['path']).suffix.lower() not in db.VIDEOS:
            raise ValueError('视频已不在当前索引中，请刷新视频库')
        return row

    def install(self,data):
        self.profile=data
        self.records=data['items']
        self.favorites={k for k,v in self.records.items() if v.get('favorite')}

    def update(self,a):
        sha=self.video(a['id'])['sha'] if 'id' in a else None
        self.install(personal.change(self.home,self.profile,a,sha))
        return dict(content=sha,preferences=personal.settings(self.profile),**self.info(sha))

    def info(self,sha):
        record=self.records.get(sha,{})
        return dict(favorite=sha in self.favorites,groups=record.get('groups',[]),rating=record.get('rating',0),
                    plays=record.get('plays',0),played=record.get('played',0))

    def item(self,key,asset):
        row=self.video(key)
        p=Path(row['path'])
        title,tags=split_title(p.stem)
        return dict(asset(row,key),base=title,tags=tags,ext=p.suffix,content=row['sha'],
                    protected=self.protect(p),unreadable=bool(row['error']),**self.info(row['sha']))

    def ensure_index(self,stop):
        if self.entries is None:
            entries=[]
            tags={}
            for key,row in self.files.items():
                db.check(stop)
                if row['kind']!='视频':continue
                name=Path(row['path'])
                original=split_title(name.stem)[1]
                labels=tuple(t.casefold() for t in original)
                for t in original:tags.setdefault(t.casefold(),t)
                entries.append((key,name.name.casefold(),labels,row))
            entries.sort(key=lambda e:e[1])
            self.entries=entries
            self.tags=tags

    def pick_candidates(self,tags,match,favorites_only,group,rating,stop):
        self.ensure_index(stop)
        days=self.profile['days']
        cutoff=time.time()-days*86400
        for key,_,labels,row in self.entries:
            db.check(stop)
            if favorites_only and row['sha'] not in self.favorites:continue
            record=self.records.get(row['sha'],{})
            if days and record.get('played',0)>cutoff:continue
            if group and group not in record.get('groups',[]):continue
            if rating and record.get('rating',0)<rating:continue
            if tags:
                if match=='all':
                    if len(labels)<len(tags) or not tags.issubset(labels):continue
                elif tags.isdisjoint(labels):continue
            yield key,row

    def page(self,a,asset,stop):
        self.ensure_index(stop)
        query=a.get('query','').strip().casefold()
        tag=a.get('tag','').casefold()
        scope=a.get('scope','all')
        group=a.get('group','')
        rating=int(a.get('minRating',0))
        found=[]
        favorites=0
        seen=set()
        for key,name,labels,row in self.entries:
            db.check(stop)
            starred=row['sha'] in self.favorites
            favorites+=starred
            if scope=='favorites' and not starred or scope=='untagged' and labels:continue
            if tag and tag not in labels or query and query not in name:continue
            record=self.records.get(row['sha'],{})
            if group and group not in record.get('groups',[]):continue
            if record.get('rating',0)<rating:continue
            if scope=='history':
                if not record.get('played') or row['sha'] in seen:continue
                seen.add(row['sha'])
            found.append(key)
        sort=a.get('sort','name')
        if sort in ('mtime','size','duration'):found.sort(key=lambda k:self.files[k][sort],reverse=True)
        if sort in ('played','rating'):
            found.sort(key=lambda k:self.records.get(self.files[k]['sha'],{}).get(sort,0),reverse=True)
        total=len(found)
        pages=max(1,(total+PAGE-1)//PAGE)
        number=min(pages,max(1,int(a.get('page',1))))
        items=[self.item(k,asset) for k in found[(number-1)*PAGE:number*PAGE]]
        return dict(items=items,total=total,pages=pages,page=number,count=len(self.entries),
                    favorites=favorites,preferences=personal.settings(self.profile),tags=sorted(self.tags.values(),key=str.casefold))

    def editable(self,key,config,data_root):
        row=self.video(key)
        src=Path(row['path'])
        if self.protect(src):raise ValueError('受保护目录内的视频不能改名、写标签或删除')
        if not db.in_scope(src,config['roots'],data_root):
            raise ValueError('文件已离开当前扫描范围，请更新索引')
        if any(Path(r) in src.parents and ws.volume(r)!=v for r,v in config.get('volumes',{}).items() if v):
            raise ValueError('磁盘已变化，请先重新关联目录')
        return row

def reconcile(home):
    # A crash between the Windows rename and SQLite commit leaves a single intent.
    with closing(db.connect(home)) as c:
        c.execute('create table if not exists video_rename(src text primary key,dst text,sha text)')
        for src,dst,sha in c.execute('select src,dst,sha from video_rename').fetchall():
            try:
                if Path(src).parent!=Path(dst).parent or not Path(src).parent.is_dir():continue
                if not os.path.lexists(src) and Path(dst).is_file():
                    with db.verified(dst,sha):
                        c.execute('update files set path=? where path=? and sha=?',(dst,src,sha))
                elif not Path(src).is_file():continue
                c.execute('delete from video_rename where src=?',(src,))
                c.commit()
            except (ValueError,OSError,db.sqlite3.IntegrityError):c.rollback()

def rename(home,row,title,tags,stop):
    src=Path(row['path'])
    dst=target_name(src,title,clean_tags(tags))
    if str(src)==str(dst):return src
    if src!=dst and os.path.lexists(dst):raise ValueError('已有同名文件，请修改片名或标签')
    with closing(db.connect(home)) as c, db.verified(src,row['sha'],stop,moving=True) as held:
        if c.execute('select 1 from files where path=?',(str(dst),)).fetchone():
            raise ValueError('目标名称已在索引中，请换一个名称或更新索引')
        db.check(stop)
        c.execute('insert into video_rename values(?,?,?)',(str(src),str(dst),row['sha']))
        c.commit()
        try:
            if not c.execute('update files set path=? where path=? and sha=?',(str(dst),str(src),row['sha'])).rowcount:
                raise ValueError('索引已变化，请刷新视频库')
            db.check(stop)
            db.wf.publish(held,dst)
        except BaseException:
            c.rollback()
            c.execute('delete from video_rename where src=?',(str(src),))
            c.commit()
            raise
        c.execute('delete from video_rename where src=?',(str(src),))
        c.commit()
    return dst
