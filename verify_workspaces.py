"""Workspace and scan configuration regression tests. All files are temporary."""
import tempfile
from pathlib import Path
import framelens as fl
from contextlib import contextmanager

@contextmanager
def bridge(home):
    fl.HOME=home
    home.mkdir(exist_ok=True)
    b=fl.Bridge(None)
    try:yield b
    finally:
        b.decoder.leaving=True
        b.decoder.go.set()
        b.decoder.wait()
        b.pool.shutdown()
        b.thumbs.shutdown()

def persistence(base):
    home=base/'data'
    source=base/'移动硬盘'
    vault=base/'隔离'
    vault.mkdir()
    draft=dict(roots=[str(source)],vault=str(vault),protected=[str(source)])
    with bridge(home) as b:
        b.handle('init',{})
        try:b.handle('scan',draft)
        except ValueError as e:print('scan:',str(e).splitlines()[0])
        else:raise AssertionError('unavailable root accepted')
    with bridge(home) as b:
        state=b.handle('init',{})
        config=state.get('selection',state['config'])
        print('reopened:',len(config['roots']),'roots, vault selected:',bool(config['vault']))
        assert config['roots']==draft['roots'] and config['vault']==draft['vault'],'lost folder and vault'
        assert config['protected']==draft['protected']
        assert not state['config']['roots'],'failed scan replaced the active catalog'
    print('SELECTION PASS')

def roundtrip(base):
    from verify_core import produce
    from PIL import Image
    import shutil, json
    home=base/'data'
    source=base/'移动硬盘'
    source.mkdir()
    vault=base/'隔离'
    Image.new('RGB',(100,50),'green').save(source/'1.png')
    shutil.copy(source/'1.png',source/'2.png')
    produce(source/'剪辑.mp4',0,4,False)
    archive=base/'假期.flindex'
    with bridge(home) as b:
        first=b.handle('init',{})
        assert first['workspace']['active']=='default'
        first=b.handle('scan',first['selection'])
        assert first['count']==3 and first['videos']==1
        assert all(i['protected'] for i in first['groups'][0]['items'])
        before={k:r['sha'] for k,r in b.files.items()}
        b.remember('{"x":1}')
        b.index_dialog=('exportIndex',str(archive))
        assert b.handle('exportIndex',{})==3
        b.index_dialog=('exportIndex',str(archive))
        try:b.handle('exportIndex',{})
        except FileExistsError:pass
        else:raise AssertionError('index overwritten')
        fresh=b.handle('createSpace',{'name':'日常'})
        assert not fresh['count'] and not fresh['selection']['roots'] and not fresh.get('review')
        second=fresh['workspace']['active']
        b.handle('renameSpace',{'name':'随拍'})
        for name in ('随拍','本地工作区','   '):
            try:b.handle('createSpace',dict(name=name))
            except ValueError:pass
            else:raise AssertionError('invalid name')
        empty=base/'empty'
        empty.mkdir()
        try:b.handle('scan',dict(roots=[str(empty)],vault=''))
        except ValueError:pass
        else:raise AssertionError('empty scan')
        b.handle('selection',dict(roots=[str(empty)],vault=str(vault)))
    with bridge(home) as b:
        state=b.handle('init',{})
        assert state['workspace']['active']==second and state['workspace']['names'][second]=='随拍'
        assert state['selection']['roots']==[str(empty)]
        damaged=base/'bad.flindex'
        damaged.write_bytes(archive.read_bytes()[:100])
        b.index_dialog=('importIndex',str(damaged))
        try:b.handle('importIndex',dict(name='损坏'))
        except ValueError:pass
        else:raise AssertionError('damaged index')
        assert b.spaces.active==second and len(b.spaces.names)==2
        b.index_dialog=('importIndex',str(archive))
        b.stop.set()
        try:b.handle('importIndex',dict(name='取消'))
        except fl.db.Cancelled:pass
        else:raise AssertionError('cancel failed')
        b.stop.clear()
        assert b.spaces.active==second and len(b.spaces.names)==2
        b.index_dialog=('importIndex',str(archive))
        imported=b.handle('importIndex',dict(name='还原测试'))
        assert imported['count']==3 and imported['selection']==first['selection']
        assert not imported.get('review') and not imported['trash']
        assert {k:r['sha'] for k,r in b.files.items()}==before
        q=b.handle('source',dict(path=str(source/'剪辑.mp4')))
        hits=b.handle('query',dict(ref=q['id']))['hits']
        assert hits[0]['type']=='video' and hits[0]['score']>99
        original=b.handle('switchSpace',dict(id='default'))
        assert original['review']==dict(x=1) and not b.refs
        assert original['count']==3
        assert not b.handle('switchSpace',dict(id=second))['count']
    print('WORKSPACES PASS: persistence, restart, separate review, rename, export, corruption, cancellation, import, video search')

def similarity():
    import vision as v
    from unittest.mock import patch
    from threading import Event
    def row(i):
        return dict(path=str(i),mtime=i,size=100,duration=0,w=64,h=64,sig=bytes([1])*80,kind='图')
    with patch.object(v.cv2,'flann_Index') as mock:
        mock.return_value.knnSearch.side_effect=v.cv2.error('result.full()')
        for n in (2,13,64,128,129):
            groups=v.near_groups([row(i) for i in range(n)],.93,Event(),lambda *a:None)
            assert groups and (n>128 or len(groups[0])==n)
    print('SMALL INDEX + FALLBACK PASS')

if __name__=='__main__':
    similarity()
    with tempfile.TemporaryDirectory() as d:
        persistence(Path(d))
        roundtrip(Path(d))
