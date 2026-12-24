from pathlib import Path
import tempfile, threading, shutil, os
from catalog import *
from vision import *
import numpy as np, cv2, av

def gen(i):
    img=np.zeros((270,480,3),np.uint8)
    img[:]=[48,87,125]
    rng=np.random.default_rng(5+i//20)
    for j in range(15):
        x,y=rng.integers(0,480),rng.integers(0,270)
        cv2.circle(img,(x,y),int(rng.integers(10,60)),tuple(map(int,rng.integers(20,250,3))),-1)
    cv2.rectangle(img,(i%400,120),(i%400+75,190),(255,210,10),-1)
    return img

def produce(path,start,duration,edited):
    with av.open(str(path),'w') as out:
        st=out.add_stream('mpeg4',rate=20)
        st.cctx.width,st.cctx.height=(320,220) if edited else (480,270)
        st.cctx.pix_fmt='yuv420p'
        for i in range(start*20,(start+duration)*20):
            a=gen(i)
            if edited:
                a=cv2.resize(a,(320,180))
                cv2.putText(a,'test subtitle',(60,169),0,.6,(240,240,240),2)
                cv2.putText(a,'logo',(262,20),0,.5,(240,240,240),1)
                a=cv2.copyMakeBorder(a,20,20,0,0,cv2.BORDER_CONSTANT)
            f=av.VideoFrame.from_ndarray(a,format='rgb24')
            out.mux(st.encode(f))
        out.mux(st.encode())

def check_case(base):
    root=base/'库';root.mkdir()
    home=base/'data'
    stop=threading.Event()
    def progress(*args):pass
    produce(root/'orig.mp4',0,22,False)
    produce(root/'small.mp4',0,22,True)
    produce(base/'clip.mp4',8,5,True)
    shot=Image.fromarray(gen(205))
    shot.save(base/'shot.png')
    shot.save(root/'a.png')
    shot.resize((240,135)).save(root/'b.jpg')
    Image.fromarray(gen(10)).save(root/'other.jpg')
    shutil.copyfile(root/'a.png',root/'old.png')
    os.utime(root/'old.png',(1600000000,1600000000))
    print(scan(home,[root],stop,progress))
    print(scan(home,[root],stop,progress))
    print((home/'扫描记录.txt').read_text('utf-8-sig'))
    exact,near=duplicates(home,.93,stop,progress)
    for g in exact+near:print([(Path(r['path']).name,r.get('score')) for r in g])
    for name,ts in [('clip.mp4',8),('shot.png',10)]:
        result=search(home,base/name,stop,progress)
        print(name,[(Path(r['path']).name,r['score'],r['time']) for r in result])
        for file in ['orig.mp4','small.mp4']:
            assert abs(next(r['time'] for r in result if Path(r['path']).name==file)-ts)<=1
    assert len(exact)==1 and exact[0][0]['path'].endswith('old.png')
    assert len(near)==2
    k,r=exact[0]
    print(quarantine(home,root,[(r,k)],stop,progress))
    assert not Path(r['path']).exists()
    print(scan(home,[root],stop,progress))
    c=connect(home)
    moves=c.execute('select * from moves').fetchall()
    c.close()
    Path(r['path']).write_bytes(b'conflict')
    print(restore(home,moves,stop,progress))
    assert Path(r['path']).read_bytes()==b'conflict'
    Path(r['path']).unlink()
    print(restore(home,moves,stop,progress))
    assert digest(r['path'])==k['sha']
    Path(r['path']).write_bytes(b'changed')
    print(quarantine(home,root,[(r,k)],stop,progress))
    assert Path(r['path']).read_bytes()==b'changed'
    print('PASS')

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        check_case(Path(tmp))
