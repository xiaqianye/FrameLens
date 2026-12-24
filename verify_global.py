"""Global preferences migration, per-workspace isolation and scan boundaries."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from verify_workspaces import bridge
import workspaces as ws
from verify_core import Image


def verify(home):
    root=home/'library'
    root.mkdir()
    media=home/'media'
    media.mkdir()
    Image.new('RGB',(45,30),'orange').save(media/'sample.png')
    default=dict(decoder='gpu',workers=2)
    active=dict(decoder='nvidia',workers=3)
    updated=dict(decoder='hybrid',workers=4)
    with bridge(root) as app:
        app.handle('init',{})
        key=app.handle('createSpace',dict(name='旅行'))['workspace']['active']
        travel=app.home
    # Simulate a user with conflicting 1.6 settings, last using the second workspace.
    (root/'全局扫描设置.json').unlink()
    for path,settings in [(root,default),(travel,active)]:
        ws.write_json(path/'设置.json',dict(performance=settings))
    with bridge(root) as app:
        snap=app.handle('init',{})
        assert snap['workspace']['active']==key and snap['performance']==active
        assert 'performance' not in snap['config']
        assert app.handle('switchSpace',dict(id='default'))['performance']==active
        assert app.savePerformance('{"workers":9,"decoder":"cpu"}')
        with patch.object(ws,'write_json',side_effect=OSError('simulated disk error')):
            assert app.savePerformance(json.dumps(updated))
        assert app.performance==active
        assert not app.savePerformance(json.dumps(updated))
        app.handle('save',dict(rules=dict(ws.RULES,visualThreshold=86)))
        sample=dict(roots=[str(media)],vault='',performance=default)
        assert app.handle('scan',sample)['config']['scanStats']['workers']==4
        archive=home/'sample.flindex'
        app.index_dialog=('exportIndex',str(archive))
        assert app.handle('exportIndex',{})==1
        assert app.handle('createSpace',dict(name='新建'))['performance']==updated
        app.index_dialog=('importIndex',str(archive))
        assert app.handle('importIndex',dict(name='导入'))['performance']==updated
    with bridge(root) as app:
        assert app.handle('init',{})['performance']==updated
        snap=app.handle('switchSpace',dict(id=key))
        assert snap['performance']==updated and snap['config']['rules']['visualThreshold']==93
        assert not snap['selection']['roots']
        assert app.handle('switchSpace',dict(id='default'))['config']['rules']['visualThreshold']==86
        def change(text,i,n):
            if app.performance==updated:
                assert not app.savePerformance(json.dumps(default))
        app.progress=change
        assert app.handle('scan',sample)['config']['scanStats']['workers']==4
        assert app.handle('scan',sample)['config']['scanStats']['workers']==2
        assert 'performance' not in ws.settings(root)
    print('GLOBAL PASS migration, invalid input, write failure, separate rules, create/import/switch/restart, in-flight scan')


if __name__=='__main__':
    with TemporaryDirectory() as d:verify(Path(d))
