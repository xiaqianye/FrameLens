"""Bounded in-scan reuse and lookup of previously verified media features."""
import os
import sqlite3
import threading
from collections import Counter, OrderedDict
from pathlib import Path


def options(raw):
    raw=raw if isinstance(raw,dict) else {}
    decoder=raw.get('decoder','auto')
    workers=raw.get('workers',0)
    if type(workers)!=int or workers not in (0,1,2,3,4) or decoder not in ('auto','cpu','gpu','nvidia','hybrid'):
        raise ValueError('请选择有效的并行数和解码方式')
    return dict(workers=workers,decoder=decoder)


class IndexEngine:
    limit=32*1024**2

    def __init__(self,home,config,known,work):
        cfg=options(config)
        cores=os.cpu_count() or 4
        self.workers=cfg['workers'] or min(4,max(1,cores//4))
        self.threads=min(6,max(1,cores//self.workers))
        self.decoder=cfg['decoder']
        self.nvidia=(self.decoder=='nvidia' or (self.decoder in ('auto','hybrid') and
                     (Path(os.environ.get('SystemRoot','C:/Windows'))/'System32/nvcuda.dll').is_file()))
        self.stats=dict(nvidia=0,gpu=0,cpu=0,fallback=0,shared=0,workers=self.workers)
        self.gpu_slots=threading.BoundedSemaphore(max(1,self.workers-1))
        self.guard=threading.Lock()
        self.locks=[threading.Lock() for _ in range(257)]
        self.sizes=Counter(info.st_size for _,info in work)
        self.locations={}
        for table,entries in known:
            for path,(size,mtime,sha,kind) in entries.items():
                if size in self.sizes and sha:
                    self.locations[(size,sha,kind)]=(table,path)
        self.cache=OrderedDict()
        self.used=0
        # Worker reads are serialized here. The writer remains on the coordinator thread.
        self.reader=sqlite3.connect(Path(home)/'library.db',check_same_thread=False)

    def report(self,key):
        with self.guard:self.stats[key]+=1

    def close(self):
        self.reader.close()

    def lookup(self,key):
        if key in self.cache:
            self.cache.move_to_end(key)
            return self.cache[key]
        location=self.locations.get(key)
        if location:
            table,path=location
            row=self.reader.execute(
                f"select w,h,duration,sig,frames from {table} where path=? and size=? and sha=? and kind=? and error=''",
                (path,*key)).fetchone()
            if row and row[3] and row[4]:return row

    def describe(self,path,size,sha,kind,stop,tick):
        import vision
        from catalog import check
        key=(size,sha,kind)
        if self.sizes[size]==1 and key not in self.locations:
            return vision.describe(path,kind,stop,tick,engine=self)
        # Followers never wait on a not-yet-scheduled job. Failed leaders release the lock.
        with self.locks[hash(key)%len(self.locks)]:
            check(stop)
            with self.guard:
                desc=self.lookup(key)
                if desc:
                    self.stats['shared']+=1
                    return desc
            desc=vision.describe(path,kind,stop,tick,engine=self)
            with self.guard:
                self.cache[key]=desc
                self.used+=len(desc[4])+len(desc[3])+512
                while self.used>self.limit:
                    _,old=self.cache.popitem(last=False)
                    self.used-=len(old[4])+len(old[3])+512
            return desc


def changes(previous,active,updated):
    # A vanished path can explain at most one new path. Extra copies count as additions.
    lost=Counter((size,sha,kind) for p,(size,mtime,sha,kind) in previous.items()
                 if p not in active and sha)
    removed=sum(p not in active for p in previous)
    added=modified=moved=0
    for path,(size,mtime,sha,kind) in updated.items():
        key=(size,sha,kind)
        if path in previous:modified+=1
        elif sha and lost[key]:
            moved+=1
            lost[key]-=1
        else:added+=1
    return dict(added=added,modified=modified,moved=moved,removed=removed-moved)
