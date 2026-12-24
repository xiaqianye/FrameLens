"""Versioned, workspace-local video metadata. No media paths or executable payloads."""
import json,re,time
from pathlib import Path

NAME='视频资料.json'
MAX_BYTES=64*1024*1024
DAYS=(0,1,3,7,14,30,90,365)
COLORS=('default','orange','blue','green','violet','rose','slate')

def label(value):
    if not isinstance(value,str) or not 1<=len(value.strip())<=32 or any(ord(c)<32 for c in value):
        raise ValueError('名称应为 1 到 32 个可见字符')
    return value.strip()

def tag_name(value):
    text=label(value)
    if any(c in text for c in '#【】,，<>:"/\\|?*'):raise ValueError('标签含有文件名禁用字符')
    return text

def validate(data):
    def require(ok):
        if not ok:raise ValueError('视频资料格式无效或版本过新，请检查备份')
    require(isinstance(data,dict) and data.get('version')==1)
    days=data.get('days')
    require(type(days)==int and days in DAYS and type(data.get('hover'))==bool)
    for name in ('colors','items'):require(isinstance(data.get(name),dict))
    groups=data.get('groups')
    require(isinstance(groups,list) and all(label(g)==g for g in groups))
    require(len(set(g.casefold() for g in groups))==len(groups))
    known=set(groups)
    for t,color in data['colors'].items():require(tag_name(t)==t and color in COLORS)
    for sha,it in data['items'].items():
        require(isinstance(sha,str) and re.fullmatch('[a-f0-9]{64}',sha) and isinstance(it,dict))
        require(type(it.get('favorite',False))==bool)
        for key,maximum in [('rating',5),('played',253402300799),('plays',2**53-1)]:
            require(type(it.get(key,0))==int and 0<=it.get(key,0)<=maximum)
        names=it.get('groups',[])
        require(isinstance(names,list) and all(isinstance(g,str) and g in known for g in names)
                and len(set(names))==len(names) and (not names or it.get('favorite')))
    return data

def load(home):
    path=home/NAME
    if path.exists():return validate(json.loads(path.read_text('utf8')))
    legacy=home/'视频收藏.json'
    old=json.loads(legacy.read_text('utf8')) if legacy.exists() else []
    return validate(dict(version=1,days=0,hover=True,groups=[],colors={},items={sha:dict(favorite=True) for sha in old}))

def encoded(data):
    raw=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
    if len(raw)>MAX_BYTES:raise ValueError('视频资料超过 64 MB，无法安全导出')
    return raw

def settings(data):
    return {k:data[k] for k in ('days','hover','groups','colors')}

def change(home,data,a,sha=None):
    # Copy on write. A failed save must never leave the live session ahead of disk.
    from workspaces import write_json
    op=a['action']
    items=data['items'].copy()
    groups=data['groups'].copy()
    colors=data['colors'].copy()
    result=dict(data,items=items,groups=groups,colors=colors)
    if op=='preferences':
        result.update(days=a['days'],hover=a['hover'])
    elif op=='clearHistory':
        if a.get('confirmed') is not True:raise ValueError('请确认清空播放记录')
        for key,row in list(items.items()):
            if row.get('played'):
                row={k:v for k,v in row.items() if k not in ('played','plays')}
                if row:items[key]=row
                else:items.pop(key)
    elif op=='tagColor':
        tag=tag_name(a['tag'])
        prior=next((t for t in colors if t.casefold()==tag.casefold()),None)
        if prior:colors.pop(prior)
        if a['color']:colors[tag]=a['color']
    elif op in ('createGroup','renameGroup','deleteGroup'):
        old=a.get('old')
        if op!='createGroup' and old not in groups:raise ValueError('未找到这个收藏分组')
        new=label(a['name']) if op!='deleteGroup' else None
        if op=='createGroup':groups.append(new)
        else:
            if new:groups[groups.index(old)]=new
            else:groups.remove(old)
            for key,row in items.items():
                if old in row.get('groups',[]):
                    items[key]=dict(row,groups=[new if x==old else x for x in row['groups'] if x!=old or new])
        if len(groups)!=len({g.casefold() for g in groups}):raise ValueError('已有同名分组')
    else:
        if not sha:raise ValueError('请先选择视频')
        row=items.get(sha,{}).copy()
        if op=='played':
            row.update(played=int(time.time()),plays=row.get('plays',0)+1)
        elif op=='rate':
            if type(a['rating'])!=int or not 0<=a['rating']<=5:raise ValueError('请使用 1 至 5 星评分')
            if a['rating']:row['rating']=a['rating']
            else:row.pop('rating',None)
        elif op=='membership':
            row.update(favorite=True,groups=a['groups'])
        elif op=='favorite':
            if type(a['enabled'])!=bool:raise ValueError('收藏参数无效')
            if a['enabled']:row['favorite']=True
            else:
                row.pop('favorite',None)
                row.pop('groups',None)
        else:raise ValueError('无效的视频资料操作')
        if row:items[sha]=row
        else:items.pop(sha,None)
    validate(result)
    write_json(home/NAME,result)
    return result
