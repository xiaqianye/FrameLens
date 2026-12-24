import tempfile,threading
from pathlib import Path
from catalog import digest,quarantine,connect,restore
import os
import catalog as db
from contextlib import ExitStack
from unittest.mock import patch
with tempfile.TemporaryDirectory(dir=Path.cwd()) as first,tempfile.TemporaryDirectory() as second:
    a,b=Path(first),Path(second)
    print("Volumes",a.drive,b.drive)
    keep=a/'keep.mp4'
    orig=a/'测试.mp4'
    data=os.urandom(3200000)
    keep.write_bytes(data)
    orig.write_bytes(data)
    def row(p):return {'path':str(p),'sha':digest(p)}
    args=threading.Event(),lambda *a:None
    print(quarantine(a,b,[(row(orig),row(keep))],*args))
    assert not orig.exists() and keep.read_bytes()==data
    c=connect(a)
    moved=c.execute('select * from moves').fetchall()
    c.close()
    assert Path(moved[0]['dst']).read_bytes()==data
    # Simulate a thumbnail still reading the quarantined video on first open.
    locked=Path(moved[0]['dst'])
    with ExitStack() as reader:
        reader.enter_context(db.wf.held(locked))
        with patch.object(db.time,'sleep',side_effect=lambda _:reader.close()) as retry:
            print(restore(a,moved,*args))
            retry.assert_called_once()
    assert orig.read_bytes()==data and not Path(moved[0]['dst']).exists()
    with db.wf.held(orig):
        sha=digest(orig)
        with patch.object(db.time,'sleep') as retry:
            try:db.transfer(orig,locked,sha)
            except OSError as e:assert e.winerror==32
            else:raise AssertionError('persistent lock ignored')
            assert retry.call_count==6
        stop=threading.Event()
        with patch.object(db.time,'sleep',side_effect=lambda _:stop.set()):
            try:db.transfer(orig,locked,sha,stop)
            except db.Cancelled:pass
            else:raise AssertionError('cancellation ignored')
    assert orig.read_bytes()==data and not locked.exists()
    print("TRANSFER + TRANSIENT LOCK + BUSY + CANCEL PASS")
