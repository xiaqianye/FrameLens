"""Regression tests with isolated Windows files, no user library."""
import os, threading, tempfile, shutil
from pathlib import Path
from unittest.mock import patch
from PySide6.QtGui import QImage
import catalog as db
import framelens as fl
import vision as v

stop=threading.Event()
def quiet(*args):pass

def transactions(base,other):
    src,keep,last=[base/x for x in ('a.png','keep.png','last.png')]
    data=os.urandom(70000)
    for p in [src,keep,last]:p.write_bytes(data)
    def row(p):return dict(path=str(p),sha=db.digest(p))
    publish=db.wf.publish
    denied=[]
    def race(f,dst):
        for p in (src,keep):
            try:p.write_bytes(b'concurrent update')
            except PermissionError:denied.append(p)
            else:raise AssertionError('write allowed')
        publish(f,dst)
    def tick(msg,i,n):
        if i==1:keep.write_bytes(b'replaced')
    with patch.object(db.wf,'publish',race):
        msg=db.quarantine(base,other,[(row(src),row(keep)),(row(last),row(keep))],stop,tick)
    assert denied==[src,keep] and '1/2' in msg and last.read_bytes()==data,msg
    c=db.connect(base)
    try:
        r=c.execute('select * from moves').fetchone()
        dst=Path(r['dst'])
        assert dst.read_bytes()==data
        c.execute("update moves set status='待核对'")
        c.commit()
        db.reconcile(base)
        state=lambda:c.execute('select status from moves').fetchone()[0]
        assert state()=='已隔离'
        c.execute("update moves set status='恢复中'")
        c.commit()
        src.write_bytes(b'different')
        db.reconcile(base)
        assert state()=='恢复中' and src.read_bytes()==b'different' and dst.read_bytes()==data
        src.rename(base/'conflict')
        db.transfer(dst,src,r['sha'])
        db.reconcile(base)
        assert state()=='已恢复' and src.read_bytes()==data
    finally:c.close()
    print('PASS write denial, keeper change, interrupted transfer reconciliation')

def bridge(base):
    home=base/'home'
    home.mkdir()
    fl.HOME=home
    b=fl.Bridge(None)
    try:
        img=QImage(16,16,QImage.Format_RGB32)
        img.fill(0xff0000)
        pasted=Path(b.store_paste(img))
        changed=Path(b.store_paste(img))
        changed.write_bytes(b'new')
        manual=home/'临时查询-user.png'
        shutil.copy(pasted,manual)
        b.refs['user']=str(manual)
        b.clear_pastes()
        assert manual.is_file() and changed.read_bytes()==b'new' and not pasted.exists()
        print('PASS clipboard ownership')
        library=base/'library'
        library.mkdir()
        rgb=v.np.random.default_rng(735).integers(0,256,(72,96,3),dtype=v.np.uint8)
        original=library/'a.png'
        v.Image.fromarray(rgb).save(original)
        for name in ('b.png','c.png'):shutil.copy(original,library/name)
        v.Image.fromarray(rgb).save(library/'near.jpg',quality=96)
        scan=dict(roots=[str(library)],vault=str(base))
        result=b.handle('scan',dict(**scan,protected=scan['roots']))
        group=result['groups'][0]
        ids=[i['id'] for i in group['items']]
        arg=dict(choices=[dict(group=group['id'],keep=ids[0],ids=[ids[1]])],vault=str(base))
        try:b.handle('move',arg)
        except ValueError as e:assert '保护' in str(e)
        else:raise AssertionError('protected selection')
        b.handle('scan',scan)
        with patch.object(fl.ws,'volume',return_value='replacement'):
            try:b.handle('move',arg)
            except ValueError as e:assert '磁盘' in str(e)
            else:raise AssertionError('did not detect a different disk')
        assert len(list(library.iterdir()))==4
        real=fl.duplicates
        def cancel_on_refresh(*args,**kw):
            b.stop.set()
            assert args[2] is not b.stop
            return real(*args,**kw)
        with patch.object(fl,'duplicates',cancel_on_refresh):
            out=b.handle('move',arg)
        assert len(out['undo'])==1 and b.members and out['count']==3
        b.stop.clear()
        other=base/'other'
        other.mkdir()
        shutil.copy(original if original.exists() else library/'c.png',other/'other.png')
        b.handle('scan',dict(roots=[str(other)],vault=str(base)))
        restored=b.handle('restore',dict(ids=out['undo']))
        assert restored['count']==1 and '库外' in restored['msg'] and len(list(library.iterdir()))==4
        def cancel(*a):b.stop.set()
        b.progress=cancel
        try:b.handle('scan',scan)
        except db.Cancelled:pass
        else:raise AssertionError('interruption ignored')
        assert b.config['roots']==[str(other)] and b.catalog()['count']==1
        b.stop.clear()
        print('PASS protected folders, cancellation during refresh and scan, out-of-scope restore')
        c=db.connect(home)
        blob=v.feature(rgb).tobytes()
        c.executemany(db.INSERT,[(str(i),1,1,'same','图',96,72,0,blob,blob,'') for i in range(210)])
        c.execute(db.INSERT,('hit.mp4',1,1,'video','视频',96,72,5,blob,blob*10,''))
        c.commit()
        c.close()
        q=base/'mirror.png'
        v.Image.fromarray(rgb[:,::-1]).save(q)
        hits=v.search(home,q,stop,quiet,per_kind=True)
        print('quota',len(hits),hits[:1],hits[-1:])
        assert len(hits)==201 and any(h['kind']=='视频' and h['score']>.99 for h in hits)
        print('PASS mirrored image and independent video quota')
    finally:
        b.decoder.leaving=True
        b.decoder.go.set()
        b.decoder.wait()
        b.pool.shutdown()
        b.thumbs.shutdown()

if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=Path.cwd()) as d,tempfile.TemporaryDirectory() as t:
        transactions(Path(d),Path(t))
        bridge(Path(d))
