"""Temporary media, live codec checks and drive reassociation regression."""
from pathlib import Path
from unittest.mock import patch
from tempfile import TemporaryDirectory
from threading import Event
import shutil, time, os
import av
import numpy as np
import catalog as db
import vision
import workspaces as ws
from verify_core import Image, gen, produce


def sample(dst):
    with av.open(str(dst),'w') as out:
        stream=out.add_stream('libx264',rate=30)
        c=stream.codec_context
        c.width,c.height,c.pix_fmt=1280,720,'yuv420p'
        c.options={'preset':'veryfast','crf':'22'}
        for i in range(120):
            if i%30==0:bg=vision.cv2.resize(gen(i),(1280,720))
            out.mux(stream.encode(av.VideoFrame.from_ndarray(np.roll(bg,i*3,axis=1),format='rgb24')))
        out.mux(stream.encode())


def hardware(base):
    root=base/'decode'
    root.mkdir()
    sample(root/'test.mp4')
    for mode in ['cpu','gpu','nvidia']:
        home=base/mode
        stats={}
        db.scan(home,[root],Event(),lambda *a:None,stats=stats,performance=dict(decoder=mode))
        assert stats['gpu']+stats['cpu']==1 and not stats['errors'],stats
        c=db.connect(home)
        data=c.execute('select frames from files').fetchone()[0]
        c.close()
        frames=vision.normalize(vision.matrix(data))
        if mode=='cpu':ref=frames
        assert len(frames)==8 and np.min((frames*ref).sum(axis=1))>.99
        print('DECODE',mode,stats,flush=True)


def relocation(base):
    from verify_workspaces import bridge
    old=base/'old'
    old.mkdir()
    produce(old/'clip.mp4',0,4,False)
    Image.fromarray(gen(72)).save(old/'photo.bmp')
    shutil.copyfile(old/'clip.mp4',old/'copy.mp4')
    new=base/'new'
    cfg=lambda r:dict(roots=[str(r)],protected=[str(r)])
    home=base/'home'
    with bridge(home) as b:
        b.handle('init',{})
        assert not b.savePerformance('{"decoder":"cpu","workers":3}')
        with patch.object(vision,'describe',wraps=vision.describe) as spy:
            first=b.handle('scan',cfg(old))
            assert spy.call_count==2 and first['config']['scanStats']['shared']==1
        old.rename(new)
        (new/'clip.mp4').rename(new/'renamed.mp4')
        with patch.object(vision,'describe',side_effect=AssertionError('unnecessary decode')) as spy:
            b.handle('selection',dict(**cfg(new),relink=[str(new)]))
            result=b.handle('scan',b.selection())
            stats=result['config']['scanStats']
            assert (stats['moved'],stats['reused'],stats['removed'],stats['errors'])==(3,3,0,0),stats
            assert not spy.called and all(item['protected'] for item in result['groups'][0]['items'])
            assert all(Path(r['path']).parent==new for r in b.files.values())
            ref=b.handle('source',dict(path=str(new/'renamed.mp4')))
            assert b.handle('query',dict(ref=ref['id']))['hits'][0]['score']>99
        print('PASS folder + rename + protected + search',stats)
        (new/'photo.bmp').rename(new/'other.bmp')
        info=(new/'other.bmp').stat()
        Image.fromarray(gen(401)).save(new/'other.bmp')
        os.utime(new/'other.bmp',ns=(info.st_atime_ns,info.st_mtime_ns))
        assert info.st_size==(new/'other.bmp').stat().st_size
        shutil.copyfile(new/'renamed.mp4',new/'newcopy.mp4')
        with patch.object(vision,'describe',wraps=vision.describe) as spy:
            stats=b.handle('scan',cfg(new))['config']['scanStats']
            assert spy.call_count==1 and stats['added']==2 and stats['removed']==1 and not stats['moved'],stats
            assert stats['reused']==3 and stats['shared']==1
        print('PASS identical size and timestamp at new path, added duplicate',stats)
        b.config['volumes'][str(new)]='unrelated-volume'
        try:b.handle('scan',cfg(new))
        except ValueError as e:assert '磁盘已变化' in str(e)
        else:raise AssertionError('wrong volume accepted')
        with patch.object(db,'digest',wraps=db.digest) as dig:
            result=b.handle('scan',dict(**cfg(new),relink=[str(new)]))
            assert dig.call_count==4 and not result['config']['scanStats']['errors']
    with bridge(home) as b:
        state=b.handle('init',{})
        assert state['performance']==dict(decoder='cpu',workers=3) and 'performance' not in state['config']
        assert state['config']['scanStats']['reused']==4
        with patch.object(db,'digest',side_effect=AssertionError('unnecessary read')) as dig:
            stats=b.handle('scan',cfg(new))['config']['scanStats']
            assert not dig.called and stats['reused']==4
    drive=str(new.drive)
    offline=next(letter+':' for letter in 'ZYXWVUT' if letter+':'!=drive and not Path(letter+'/').exists())+str(new)[2:]
    with patch.object(ws,'local_drives',return_value=[new.anchor]):
        assert ws.drive_hints([offline],{offline:ws.volume(new)})[offline]['paths']==[str(new)]
        assert not ws.drive_hints([offline],{offline:'unrelated-volume'})[offline]['paths']
    print('PASS drive suggestions, volume replacement guard, restart and zero rereads')


if __name__=='__main__':
    with TemporaryDirectory() as d:
        relocation(Path(d))
        hardware(Path(d))
