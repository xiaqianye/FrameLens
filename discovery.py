"""Session-only random browsing of the current catalog. No catalog writes."""
from pathlib import Path
from typing import NamedTuple
import random
from catalog import VIDEOS, check, special, VAULT

RANGES={'all':(0,float('inf')),'short':(0,600),'medium':(600,1800),'long':(1800,float('inf'))}

def available(row):
    if not row or row['kind']!='视频' or row['error']:return False
    path=Path(row['path'])
    if path.suffix.lower() not in VIDEOS or VAULT.casefold() in map(str.casefold,path.parts):return False
    try:
        if not path.is_file() or special(path):return False
        info=path.stat()
        return (info.st_size,info.st_mtime_ns)==(row['size'],row['mtime'])
    except OSError:return False

class PickFilters(NamedTuple):
    scope:str
    tags:frozenset[str]=frozenset()
    match:str='any'
    favorites_only:bool=False
    group:str=""
    rating:int=0

    @classmethod
    def from_request(cls,a):
        scope=a.get('scope','all')
        match=a.get('tagMatch','any')
        favorites=a.get('favoritesOnly',False)
        # Older clients send a single tag.
        tag=a.get('tag','')
        values=a.get('selectedTags',[] if tag=='' else [tag])
        group=a.get('group','')
        rating=a.get('minRating',0)
        if (not isinstance(group,str) or type(rating)!=int or not 0<=rating<=5
                or scope not in tuple(RANGES) or match not in ('any','all') or type(favorites)!=bool
                or not isinstance(values,list) or any(not isinstance(t,str) or not t.strip() for t in values)):
            raise ValueError('无效的随机筛选条件')
        return cls(scope,frozenset(t.strip().casefold() for t in values),match,favorites,group,rating)

class Deck:
    def __init__(self,files,scope,stop,*,library=None):
        self.filters=PickFilters(scope) if isinstance(scope,str) else scope
        self.pos=self.skipped=0
        self.order=[]
        self.seen=set()
        self.refresh(files,library,stop)

    def refresh(self,files,library,stop):
        # Filter individual paths before grouping identical copies by content.
        scope,tags,match,favorites_only,group,rating=self.filters
        low,high=RANGES[scope]
        buckets={}
        if library is None:
            if tags or favorites_only or group or rating:raise ValueError('请先打开视频库')
            candidates=files.items()
        else:
            candidates=library.pick_candidates(tags,match,favorites_only,group,rating,stop)
        for key,row in candidates:
            check(stop)
            if row['kind']=='视频' and row['sha'] and not row['error'] and row['duration']>0 and low<=row['duration']<high:
                buckets.setdefault(row['sha'],[]).append(key)
        # Editing a file or a favorite must not repeat previously drawn content.
        drawn=[sha for sha in buckets if sha in self.seen]
        remaining=[sha for sha in self.order[self.pos:] if sha in buckets]
        queued=set(remaining)
        added=[sha for sha in buckets if sha not in self.seen and sha not in queued]
        random.shuffle(added)
        self.buckets=buckets
        self.order=drawn+remaining+added
        self.pos=len(drawn)
        self.tags=sorted(library.tags.values(),key=str.casefold) if library else []

    def summary(self):
        return dict(total=len(self.order),remaining=len(self.order)-self.pos,skipped=self.skipped,tags=self.tags)

    def draw(self,files,limit,stop):
        if limit not in (6,12,24):raise ValueError('不支持的每批数量')
        pos,skipped=self.pos,self.skipped
        selected=[]
        while pos<len(self.order) and len(selected)<limit:
            check(stop)
            for key in self.buckets[self.order[pos]]:
                check(stop)
                if available(files.get(key)):
                    selected.append(key)
                    break
            else:skipped+=1
            pos+=1
        check(stop)
        self.seen.update(self.order[self.pos:pos])
        self.pos,self.skipped=pos,skipped
        return dict(ids=selected,**self.summary())
