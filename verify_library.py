"""Operate only on a disposable catalog of generated clips."""
import os,shutil
from pathlib import Path
from tempfile import TemporaryDirectory
from contextlib import closing
from unittest.mock import patch
import catalog as db
import video_library as vl
from verify_workspaces import bridge
from verify_core import produce

def rejected(fn):
    try:fn()
    except (OSError,ValueError):return
    raise AssertionError('unsafe operation accepted')

def verify(root):
    home=root/'home'
    media=root/'films'
    vault=root/'vault'
    media.mkdir()
    vault.mkdir()
    original=media/'科幻 悬疑.mp4'
    produce(original,1,4,False)
    sha=db.digest(original)
    for i in range(26):shutil.copyfile(original,media/f'副本{i:02d}.mp4')
    choice=dict(roots=[str(media)],vault=str(vault))
    assert vl.split_title('科幻#恐怖【FL#悬疑】片段')[1]==[]
    with bridge(home) as b:
        b.handle('init',{})
        b.handle('scan',choice)
        page=b.handle('videoPage',{})
        assert page['count']==27 and len(page['items'])==24 and page['pages']==2
        assert len(b.handle('videoPage',dict(page=2))['items'])==3 and page['tags']==[]
        item=b.handle('videoPage',dict(query='科幻'))['items'][0]
        key=item['id']
        assert not item['tags'] and not item['favorite']
        b.handle('favorite',dict(id=key,enabled=True))
        assert b.handle('videoPage',dict(scope='favorites'))['total']==27
        b.handle('createSpace',dict(name='另一个'))
        b.handle('scan',choice)
        assert b.handle('videoPage',dict(scope='favorites'))['total']==0
        b.handle('switchSpace',dict(id='default'))
    with bridge(home) as b:
        b.handle('init',{})
        assert b.handle('videoPage',dict(scope='favorites'))['total']==27
        def edit(title,tags=[]):
            return b.handle('editVideo',dict(id=key,title=title,tags=tags))
        def trash(confirmed=True):
            return b.handle('trashVideo',dict(id=key,confirmed=confirmed,vault=str(vault)))
        for name in ['','..','..\\目录','D:\\test','CON','bad.','NUL.foo','非法:名','副本01','x【FL#y】','好'*260]:
            rejected(lambda:edit(name))
        for tag in ['#恐怖','/','..\\outside','|','组】','a,b']:
            rejected(lambda:edit('合法标题',[tag]))
        rejected(lambda:trash(False))
        assert db.digest(original)==sha
        b.handle('scan',dict(**choice,protected=[str(media)]))
        rejected(lambda:edit('禁止改名'))
        rejected(trash)
        assert b.handle('videoPage',dict(query='科幻'))['items'][0]['protected']
        b.handle('scan',choice)
        b.scan_control=db.ScanControl()
        rejected(lambda:edit('禁止改名'))
        rejected(trash)
        assert b.handle('videoPage',{})['total']==27
        b.scan_control=None
        with patch.object(db.wf,'publish',side_effect=OSError('file busy')):
            rejected(lambda:edit('占用'))
        with patch.object(db,'index_one',side_effect=AssertionError('redecoded')):
            outcome=edit('恐怖夜',['科幻','悬疑','科幻'])
        item=outcome['videoChange']['item']
        key=item['id']
        changed=media/'恐怖夜【FL#科幻#悬疑】.mp4'
        assert db.digest(changed)==sha and not original.exists() and item['favorite']
        assert b.handle('videoPage',dict(tag='恐怖'))['total']==0
        assert b.handle('videoPage',dict(tag='悬疑'))['total']==1
        assert b.handle('videoPage',dict(scope='untagged'))['total']==26
        assert b.handle('scan',choice)['config']['scanStats']['reused']==27
        outcome=trash()
        assert not changed.exists() and len(outcome['undo'])==1 and outcome['count']==26
        restored=b.handle('restore',dict(ids=outcome['undo']))
        assert db.digest(changed)==sha and restored['count']==27
        new=edit('新片')['videoChange']['item']
        assert not new['tags'] and new['favorite'] and (media/'新片.mp4').is_file()
        key=new['id']
        b.handle('favorite',dict(id=key,enabled=False))
        assert not b.handle('videoPage',dict(scope='favorites'))['total']
        (media/'新片.mp4').write_bytes(b'replacement')
        rejected(trash)
        rejected(lambda:edit('changed'))
        assert (media/'新片.mp4').read_bytes()==b'replacement'
        print('PASS paging, labels, favorites, isolation, write guards, collisions, deletion, recovery, stale contents')
    with closing(db.connect(home)) as c:
        src=media/'副本11.mp4'
        dst=media/'中断恢复.mp4'
        c.execute('insert into video_rename values(?,?,?)',(str(src),str(dst),sha))
        c.commit()
        src.rename(dst)
    with bridge(home) as b:
        b.handle('init',{})
        assert b.handle('videoPage',dict(query='中断恢复'))['total']==1
    print('PASS interrupted rename recovery')

if __name__=='__main__':
    with TemporaryDirectory() as temp:verify(Path(temp))
