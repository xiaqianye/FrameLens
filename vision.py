"""Visual fingerprints at 2 Hz. Search compares frames at a common offset."""
import os,heapq
os.environ["OPENBLAS_NUM_THREADS"]="1"
import numpy as np
import cv2, av
from PIL import Image,ImageOps
from pathlib import Path
from catalog import Cancelled, connect, check, digest, PICTURES, VIDEOS
from collections import defaultdict
cv2.setNumThreads(1)
HZ=2
DIM=80
SCALE=120

def picture(path):
    with Image.open(path) as im:
        return np.asarray(ImageOps.exif_transpose(im).convert('RGB'))

def feature(rgb):
    # Remove black letterboxes on the two opposing edges only.
    small=cv2.resize(rgb,(96,72),interpolation=cv2.INTER_AREA)
    gray=cv2.cvtColor(small,cv2.COLOR_RGB2GRAY)
    crop=[]
    for axis in (1,0):
        mask=(gray>24).mean(axis=axis)>.09
        n=len(mask)
        trim=min(int(mask.argmax()),int(mask[::-1].argmax()))
        if trim>n*.26: trim=0
        crop.append(slice(trim,n-trim))
    small=small[tuple(crop)]
    h,w=small.shape[:2]
    # De-emphasize subtitles and corner logos.
    center=small[int(.045*h):int(.86*h),int(.06*w):int(.94*w)]
    grid=cv2.resize(center,(8,8),interpolation=cv2.INTER_AREA)
    ycc=cv2.cvtColor(grid,cv2.COLOR_RGB2YCrCb).astype(np.float32)
    y=ycc[:,:,0].flatten()
    color=cv2.resize(ycc,(4,2),interpolation=cv2.INTER_AREA)[:,:,1:].flatten()
    v=np.concatenate([y-y.mean(),(color-128)*.52])
    # Retain a brightness signal for flat frames.
    v[:64]+=max(4,22-y.std())*(y.mean()/125-.7)
    return np.rint(v*(SCALE/max(1,np.linalg.norm(v)))).astype(np.int8)

def rotate(im,frame):
    angle=int(getattr(frame,'rotation',0) or 0)
    return np.ascontiguousarray(np.rot90(im,round(angle/90))) if angle else im

def extract(path,stop,frame_progress=None,interval=None,mirror_frames=None,*,engine=None):
    # Only index generation may use the GPU. Download just the selected frames.
    if engine and engine.decoder!='cpu' and os.name=='nt':
        with av.open(str(path),options={'protocol_whitelist':'file'}) as probe:
            if not probe.streams.video:raise ValueError('没有视频轨道')
            codec=probe.streams.video[0].codec_context
            supported=codec.name in ('h264','hevc','vp9','av1','mpeg2video')
            large=codec.width*codec.height>=1280*720
        if supported and (large or engine.decoder!='auto'):
            hybrid=engine.decoder=='hybrid'
            if hybrid and not engine.gpu_slots.acquire(False):
                return _decode(path,stop,frame_progress,interval,mirror_frames,engine,None)
            try:
                devices=['cuda'] if engine.nvidia else []
                if engine.decoder!='nvidia':devices.append('d3d11va')
                for device in devices:
                    check(stop)
                    try:
                        from av.codec.hwaccel import HWAccel
                        hw=HWAccel(device,allow_software_fallback=False,is_hw_owned=True)
                        return _decode(path,stop,frame_progress,interval,mirror_frames,engine,hw)
                    except Cancelled:raise
                    except Exception:pass
                engine.report('fallback')
            finally:
                if hybrid:engine.gpu_slots.release()
    return _decode(path,stop,frame_progress,interval,mirror_frames,engine,None)

def _decode(path,stop,frame_progress,interval,mirror_frames,engine,hw):
    with av.open(str(path),options={'protocol_whitelist':'file'},hwaccel=hw) as container:
        if not container.streams.video:
            raise ValueError("没有视频轨道")
        s=container.streams.video[0]
        if hw:s.codec_context.thread_count=1
        else:
            s.codec_context.thread_type='AUTO'
            s.codec_context.thread_count=engine.threads if engine else 4
        start=float((s.start_time or 0)*s.time_base)
        left,right=interval or (0,None)
        if left:
            container.seek(int((start+left)/s.time_base),stream=s,backward=True)
        rate=float(s.average_rate or 25)
        frames=[]
        target=0
        for i,f in enumerate(container.decode(s)):
            check(stop)
            if hw and (f.is_corrupt or f.format.name not in ('d3d11','cuda')):
                raise ValueError('需要软件解码')
            t=(f.time-start if f.time is not None else i/rate)-left
            if right is not None and t+left>=right:break
            if t+0.001<target/HZ: continue
            if frame_progress and target%20==0:
                d=float((s.duration or 0)*s.time_base)
                if engine:frame_progress(t,d,('NVDEC' if f.format.name=='cuda' else 'GPU') if hw else 'CPU')
                else:frame_progress(t,d)
            if target==0:
                w,h=f.width,f.height
                if int(getattr(f,'rotation',0) or 0)%180: w,h=h,w
            if t-target/HZ>60:
                raise ValueError("不连续的视频时间戳")
            rgb=f.reformat(width=128,height=96,format='rgb24').to_ndarray()
            oriented=rotate(rgb,f)
            v=feature(oriented).tobytes()
            if mirror_frames is not None:flip=feature(oriented[:,::-1]).tobytes()
            while target/HZ<=t+.001:
                frames.append(v)
                if mirror_frames is not None:mirror_frames.append(flip)
                target+=1
        if not frames: raise ValueError("未读取到画面")
        if engine:
            engine.report('gpu' if hw else 'cpu')
            if hw and f.format.name=='cuda':engine.report('nvidia')
        return w,h,max(.01,t+1/rate),b''.join(frames)

def matrix(blob):
    return np.frombuffer(blob,np.int8).reshape(-1,DIM)

def describe(path,kind,stop,frame_progress=None,*,engine=None):
    if kind=='图':
        img=picture(path)
        h,w=img.shape[:2]
        blob=feature(img).tobytes()
        return w,h,0,blob,blob
    w,h,d,blob=extract(path,stop,frame_progress,engine=engine)
    frames=matrix(blob)
    sample=frames[np.linspace(0,len(frames)-1,32).round().astype(int)]
    return w,h,d,sample.tobytes(),blob

def keyfile(r,exact):
    if exact:
        return (r['mtime'],len(r['path']),r['path'])
    return (-r['w']*r['h'],-round(r['duration'],1),-r['size']/max(1,r['duration']),r['mtime'])

def rows(c):
    return [dict(r) for r in c.execute("select id,path,size,mtime,sha,kind,w,h,duration,sig,error from files where sha<>'' order by id")]

def normalize(values):
    vectors=values.astype(np.float32)
    vectors/=np.maximum(1,np.linalg.norm(vectors,axis=-1,keepdims=True))
    return vectors

def near_groups(items,threshold,stop,progress):
    if len(items)<2: return []
    items.sort(key=lambda r:keyfile(r,False))
    # KD tree proposes neighbors. Confirm each against the group representative.
    sigs=normalize(np.stack([matrix(r['sig']) for r in items]))
    keys=np.ascontiguousarray(sigs.mean(axis=1))
    n=len(items)
    used=set()
    groups=[]
    # FLANN may fail to fill a full-size neighbor set on a small catalog.
    index=cv2.flann_Index(keys,dict(algorithm=1,trees=5)) if n>128 else None
    def closest(batch):
        norms=np.einsum('ij,ij->i',keys,keys)
        for vector in batch:
            check(stop)
            distances=norms-2*(keys@vector)
            yield np.argpartition(distances,63)[:64]
    for start in range(0,n,512):
        check(stop)
        progress(f"比对近似{items[0]['kind']} · {start:,} / {n:,}",start,n)
        batch=keys[start:start+512]
        if index is None:
            ids=[range(n)]*len(batch)
        else:
            try:ids,_=index.knnSearch(batch,64,params=dict(checks=160))
            except cv2.error:ids=closest(batch)
        for i,match in enumerate(ids,start):
            if i in used: continue
            a=items[i]
            cand=[int(j) for j in match if j>i and j not in used and
                  abs(items[j]['duration']-a['duration'])<=max(.65,a['duration']*.025)]
            if not cand: continue
            scores=np.einsum('nkd,kd->nk',sigs[cand],sigs[i]).mean(axis=1)
            group=[a]
            for j,score in zip(cand,scores):
                if score>=threshold:
                    group.append(dict(items[j],score=min(1,float(score))))
                    used.add(j)
            if len(group)>1:
                groups.append(group)
    return groups

def duplicates(home,threshold,stop,progress,items=None,visual=True):
    if items is None:
        c=connect(home)
        try: items=rows(c)
        finally: c.close()
    by_sha=defaultdict(list)
    for r in items: by_sha[r['sha']].append(r)
    exact=[]
    unique=defaultdict(list)
    for group in by_sha.values():
        group.sort(key=lambda r:keyfile(r,True))
        if len(group)>1: exact.append(group)
        if visual and group[0]['sig']: unique[group[0]['kind']].append(group[0])
    near=[]
    for group in unique.values():
        near.extend(near_groups(group,threshold,stop,progress))
    return exact,near

def best_match(db,q,times):
    # Evaluate the diagonal of the query-to-library similarity matrix at each offset.
    if db.dtype!=np.float32:db=normalize(db)
    if len(q)==1 or len(db)==1:
        scores=(db @ q.T).reshape(-1)
        k=int(scores.argmax())
        return float(scores[k]),k if len(q)==1 else 0
    count=len(db)-times[-1]
    if count<1: return -1,0
    scores=np.zeros(count,np.float32)
    for idx,v in zip(times,q):
        scores+=np.einsum('ij,j->i',db[idx:idx+count],v)
    k=int(scores.argmax())
    return float(scores[k]/len(q)),k

def search(home,path,stop,progress,with_ref=False,interval=None,per_kind=False,images_only=False):
    ext=Path(path).suffix.lower()
    if ext not in PICTURES|VIDEOS: raise ValueError("请选择支持的图片或视频")
    progress("提取查询画面…",0,0)
    kind='图' if ext in PICTURES else '视频'
    if images_only and kind!='图':raise ValueError('以图搜图需要一张参考图片')
    ref_sha=digest(path,stop) if images_only else None
    ref_path=Path(path)
    flipped_frames=[]
    if kind=='视频':
        w,h,d,blob=extract(path,stop,interval=interval,mirror_frames=flipped_frames)
    else:
        rgb=picture(path)
        d=0
        blob=feature(rgb).tobytes()
        flipped_frames.append(feature(rgb[:,::-1]).tobytes())
    q=matrix(blob)
    times=np.linspace(0,len(q)-1,min(20,len(q))).round().astype(int)
    query=normalize(q[times])
    c=connect(home)
    heaps=defaultdict(list)
    flipped=normalize(matrix(b''.join(flipped_frames))[times])
    queries=np.vstack((query,flipped))
    def add(row,score,k):
        exact=images_only and row['sha']==ref_sha
        if exact:score=1.
        elif score<.55:return
        elif images_only:score=min(float(score),.999)
        r=dict(row)
        del r['frames'],r['sha']
        if images_only:
            r.update(exact=exact,isSelf=Path(row['path'])==ref_path)
        entry=(min(1,float(score)),-r.pop('id'),dict(r,score=min(1,float(score)),time=k/HZ))
        heap=heaps[r['kind']]
        if len(heap)<200:heapq.heappush(heap,entry)
        else:heapq.heappushpop(heap,entry)
    try:
        count=c.execute("select count(*) from files where kind='图' and frames is not null" if images_only else "select count(*) from files").fetchone()[0]
        i=0
        def advance():
            check(stop)
            progress(f"检索中 · {i:,} / {count:,}",i,count)
        sql="select id,path,w,h,kind,duration,size,frames,sha from files where kind=? and frames is not null"
        cursor=c.execute(sql,('图',))
        while batch:=cursor.fetchmany(512):
            advance()
            db=normalize(matrix(b''.join(r['frames'] for r in batch)))
            scores=(db @ queries.T).max(axis=1)
            # Flat images can have a zero feature, so check byte identity independently.
            if images_only:
                for j,row in enumerate(batch):
                    if scores[j]>=.55 or row['sha']==ref_sha:add(row,scores[j],0)
            else:
                for j in np.flatnonzero(scores>=.55):add(batch[j],scores[j],0)
            i+=len(batch)
        for row in (() if images_only else c.execute(sql,('视频',))):
            advance()
            data=normalize(matrix(row['frames']))
            # Keep one orientation across the whole clip.
            score,k=max((best_match(data,q,times) for q in (query,flipped)),key=lambda hit:hit[0])
            add(row,score,k)
            i+=1
    finally:c.close()
    results=[r for _,_,r in sorted((entry for heap in heaps.values() for entry in heap),reverse=True)]
    if with_ref:return results[:200],dict(path=path,kind=kind,duration=d)
    return results if per_kind else results[:200]
