"""Offline tests for video-only selection, fallback and player delegation."""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from unittest.mock import patch
from types import SimpleNamespace
import framelens as app
from discovery import Deck
from catalog import Cancelled

def verify(root):
    rows={}
    stop=Event()
    def add(key,seconds=30,sha=None,kind='视频',error=''):
        path=root/(key+'.mp4')
        path.write_bytes((sha or key).encode())
        info=path.stat()
        rows[key]=dict(path=str(path),sha=sha or key,kind=kind,duration=seconds,
                       error=error,size=info.st_size,mtime=info.st_mtime_ns)
        return path
    assert Deck(rows,'all',stop).draw(rows,12,stop)['ids']==[]
    for i in range(15):add(str(i))
    add('10 min',600)
    add('30 min',1800)
    add('cover',kind='图')
    add('corrupt',error='decode failed')
    add('missing').rename(root/'offline')
    add('stale').write_bytes(b'changed content')
    add('no duration',0)
    add('copy',sha='2')
    add('fallback',sha='missing')
    deck=Deck(rows,'all',stop)
    stop.set()
    try:deck.draw(rows,6,stop)
    except Cancelled:pass
    else:raise AssertionError('cancel ignored')
    assert deck.pos==0
    stop.clear()
    found=[]
    while True:
        result=deck.draw(rows,6,stop)
        assert len(result['ids'])==6 or (not result['remaining'] and not result['ids'])
        found.extend(result['ids'])
        if not result['remaining']:break
    assert len({rows[k]['sha'] for k in found})==len(found)==18 and result['skipped']==1
    assert 'fallback' in found and not {'missing','cover','stale','corrupt'}&set(found)
    assert Deck(rows,'medium',stop).draw(rows,12,stop)['ids']==['10 min']
    assert Deck(rows,'long',stop).draw(rows,12,stop)['ids']==['30 min']
    assert len(Deck(rows,'short',stop).draw(rows,24,stop)['ids'])==16
    fake=SimpleNamespace(files=rows)
    with patch.object(app,'QDesktopServices') as service:
        for key in ('cover','missing','stale','corrupt','untrusted'):
            assert app.Bridge.watch(fake,key)
        service.openUrl.assert_not_called()
        service.openUrl.return_value=True
        assert not app.Bridge.watch(fake,'10 min')
        assert Path(service.openUrl.call_args.args[0].toLocalFile())==Path(rows['10 min']['path'])
        service.openUrl.return_value=False
        assert app.Bridge.watch(fake,'10 min')
    frames=[app.Image.new('RGB',(64,36),'black'),app.Image.linear_gradient('L').convert('RGB')]
    with patch.object(app,'thumb_image',side_effect=frames) as thumb:
        assert app.poster('fake',100)==app.jpeg(frames[1]) and thumb.call_count==2
    print('DISCOVERY PASS: filters, distinct batches, offline copy, cancellation, stale file, player dispatch, cover fallback')

if __name__=='__main__':
    with TemporaryDirectory() as temp:verify(Path(temp))
