"""Offline image-only queries against generated assets and an isolated catalog."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import shutil
from verify_core import gen, Image, produce
from verify_workspaces import bridge
import vision

def test(base):
    root=base/'图片与视频'
    root.mkdir()
    ref=root/'原图.png'
    frame=Image.fromarray(gen(21))
    frame.save(ref)
    shutil.copyfile(ref,root/'副本.png')
    frame.resize((240,135)).save(root/'压缩.jpg',quality=75)
    frame.transpose(Image.Transpose.FLIP_LEFT_RIGHT).save(root/'镜像.png')
    produce(root/'同画面.mp4',0,4,False)
    with bridge(base/'data') as b:
        snap=b.handle('scan',dict(roots=[str(root)],vault=''))
        assert snap['images']==4 and snap['videos']==1
        q=b.handle('source',dict(path=str(ref)))
        with patch.object(vision,'best_match',side_effect=AssertionError('video comparison in image-only mode')):
            hits=b.handle('query',dict(mode='photo',ref=q['id']))['hits']
        assert len(hits)==4 and all(h['type']=='image' for h in hits)
        assert sum(r['isSelf'] for r in hits)==1
        assert {r['title'] for r in hits[:2]}=={'原图.png','副本.png'}
        assert all(r['exact'] and r['score']==100 for r in hits[:2])
        assert all(not r['exact'] and 93<r['score']<100 for r in hits[2:])
        again=b.handle('source',dict(fileId=hits[-1]['id']))
        assert b.handle('query',dict(mode='photo',ref=again['id']))['hits'][0]['isSelf']
        assert any(r['type']=='video' for r in b.handle('query',dict(mode='image',ref=q['id']))['hits'])
        clip=b.handle('source',dict(path=str(root/'同画面.mp4')))
        try:b.handle('query',dict(mode='photo',ref=clip['id']))
        except ValueError:pass
        else:raise AssertionError('video accepted in image-only mode')
        b.handle('createSpace',dict(name='空库'))
        q=b.handle('source',dict(path=str(ref)))
        assert not b.handle('query',dict(mode='photo',ref=q['id']))['hits']
        print('PHOTO PASS',[(r['title'],r['score']) for r in hits])

if __name__=='__main__':
    with TemporaryDirectory() as d:test(Path(d))
