"""Synthetic catalog benchmark. No media decoding in the timing."""
import tempfile,time,threading
from pathlib import Path
from vision import duplicates,connect,np,search,Image,feature
def bench(home):
    c=connect(home)
    rng=np.random.default_rng(137)
    q=home/'q.png'
    img=rng.integers(0,256,(72,96,3),dtype=np.uint8)
    Image.fromarray(img).save(q)
    def synth():
        for i in range(100000):
            v=rng.normal(size=80)
            blob=np.round(v*120/np.linalg.norm(v)).astype(np.int8).tobytes()
            if i in (72,99,411):
                blob=feature(img).tobytes()
            yield (str(i),1000,i,str(i if i!=99 else 72),'图',96,72,0,blob,blob,'')
    c.executemany("insert into files(path,size,mtime,sha,kind,w,h,duration,sig,frames,error) values(?,?,?,?,?,?,?,?,?,?,?)",synth())
    c.commit()
    c.close()
    stop=threading.Event()
    progress=lambda *a:None
    t=time.time()
    exact,near=duplicates(home,.93,stop,progress)
    print('100k records duplicate comparison',time.time()-t,len(exact),len(near))
    t=time.time()
    hits=search(home,q,stop,progress)
    print('100k picture search',time.time()-t,len(hits))
    assert len(exact)==len(near)==1 and len(hits)>=3
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:bench(Path(tmp))
