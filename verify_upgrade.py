"""Real SQLite workspaces, old favorites and unfinished scans. No user media."""
from pathlib import Path
from tempfile import TemporaryDirectory
from contextlib import closing
from PySide6.QtCore import QLockFile
import sqlite3, json, hashlib
import upgrade, catalog as db, workspaces as ws, personal

def exercise(parent):
    old=parent/'拾帧-Windows-x64'/'拾帧数据'
    new=parent/'帧析-FrameLens-2.0'
    new.mkdir(parents=True)
    dest=new/'拾帧数据'
    ws_id='a'*32
    active=old/'工作区'/ws_id
    active.mkdir(parents=True)
    ws.Spaces(old).commit(ws_id,{'default':'素材',ws_id:'第二个库'})
    key='f'*64
    ws.write_json(old/'全局扫描设置.json',dict(workers=3,decoder='cpu'))
    ws.write_json(old/'视频收藏.json',[key])
    ws.write_json(active/'设置.json',dict(scanPending=True,roots=[str(parent/'media')]))
    ws.write_json(active/'审核进度.json',dict(example='keep'))
    ws.write_json(active/personal.NAME,dict(version=1,days=7,hover=False,colors={'科幻':'blue'},
        groups=['周末'],items={key:dict(plays=2,played=100,rating=4,favorite=True,groups=['周末'])}))
    db.connect(old).close()
    (old/'sample.mp4').write_bytes(b'not library data')
    (new.parent/'帧析-FrameLens-1.9').mkdir()
    assert ws.data_folder(new)==old
    lock=QLockFile(str(old/'app.lock'))
    assert lock.tryLock(10)
    try:
        try:upgrade.migrate(old,dest)
        except ValueError:pass
        else:raise AssertionError('open library touched')
    finally:lock.unlock()
    with closing(db.connect(active)) as c:
        c.execute('create table staging(path text)')
        c.execute("insert into staging values('cached')")
        c.execute("insert into moves(batch,status) values('batch','已隔离')")
        c.commit()
        def fingerprint():
            return [(f.name,hashlib.sha256(f.read_bytes()).digest()) for f in sorted(old.rglob('*')) if f.is_file()]
        before=fingerprint()
        def cancel(*args):raise db.Cancelled()
        try:upgrade.migrate(old,dest,cancel)
        except db.Cancelled:pass
        else:raise AssertionError('cancel ignored')
        assert not dest.exists() and fingerprint()==before
        assert upgrade.migrate(old,dest) and fingerprint()==before
        assert not upgrade.migrate(old,dest)
    assert ws.data_folder(new)==dest and not (dest/'sample.mp4').exists()
    assert personal.load(dest)['items'][key]['favorite']
    spaces=ws.Spaces(dest)
    assert spaces.active==ws_id and len(spaces.names)==2
    copy=spaces.folder(ws_id)
    assert ws.settings(copy)['scanPending']
    assert personal.load(copy)==personal.load(active)
    for file in ['全局扫描设置.json','工作区.json','视频收藏.json']:
        assert (dest/file).read_bytes()==(old/file).read_bytes()
    assert (copy/'审核进度.json').read_bytes()==(active/'审核进度.json').read_bytes()
    with closing(db.connect(copy)) as c:
        assert c.execute('select path from staging').fetchone()[0]=='cached'
        assert c.execute('select status from moves').fetchone()[0]=='已隔离'
    print('PASS lock, cancel, WAL, legacy + profile, workspaces, review, progress, quarantine, no overwrite')

if __name__=='__main__':
    with TemporaryDirectory() as t:exercise(Path(t))