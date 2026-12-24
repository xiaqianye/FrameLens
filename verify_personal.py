"""Portable video preferences tested against isolated generated media."""
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch
import json,shutil,zipfile
import catalog as db
import personal
from verify_core import produce
from verify_workspaces import bridge
from verify_library import rejected

def run(root):
    import workspaces as ws
    for version in ['1.9','1.10','2.0']:
        folder=root/('帧析-FrameLens-'+version)/'拾帧数据'
        folder.mkdir(parents=True)
        if version!='2.0':(folder/'library.db').touch()
    assert ws.data_folder(folder.parent).parent.name=='帧析-FrameLens-1.10'
    assert ws.data_folder(root,source=True)==ws.data_folder(folder.parent)
    (folder/'library.db').touch()
    assert ws.data_folder(folder.parent)==folder
    media=root/'clips'
    media.mkdir()
    home=root/'data'
    home.mkdir()
    first=media/'A【FL#科幻#悬疑】.mp4'
    second=media/'B【FL#科幻】.mp4'
    produce(first,0,2,False)
    produce(second,27,2,False)
    shutil.copyfile(first,media/'副本.mp4')
    sha=db.digest(first)
    (home/'视频收藏.json').write_text(json.dumps([sha]),encoding='utf8')
    cfg=dict(roots=[str(media)],vault=str(root/'vault'))
    with bridge(home) as b:
        call=b.handle
        call('init',{})
        call('scan',cfg)
        def page(**kw):return call('videoPage',kw)
        def edit(action,**kw):return call('profile',dict(action=action,**kw))
        def pick(**kw):return call('discover',dict(scope='all',limit=24,reset=True,**kw))
        def plan(old,name):return call('tags',dict(action='check',old=old,name=name))
        def apply(old,name,token):return call('tags',dict(action='apply',old=old,name=name,token=token,confirmed=True))
        assert page(scope='favorites')['total']==2
        key=page(query='A【')['items'][0]['id']
        edit('createGroup',name='周末')
        edit('createGroup',name='重看')
        rejected(lambda:edit('createGroup',name='重看'))
        edit('membership',id=key,groups=['周末','重看'])
        edit('renameGroup',old='重看',name='精品')
        rejected(lambda:edit('membership',id=key,groups=['不存在']))
        edit('rate',id=key,rating=5)
        rejected(lambda:edit('rate',id=key,rating=6))
        assert page(group='精品',minRating=5)['total']==2
        assert pick(group='周末',minRating=4)['total']==1
        edit('played',id=key)
        edit('played',id=key)
        assert page(scope='history')['total']==1 and page(scope='history')['items'][0]['plays']==2
        assert pick()['total']==2
        edit('preferences',days=7,hover=False)
        assert pick()['total']==1 and pick(group='周末')['total']==0
        with patch('video_library.time.time',return_value=page(scope='history')['items'][0]['played']+7*86400+1):
            assert pick()['total']==2
        edit('tagColor',tag='科幻',color='blue')
        rec=call('recommend',dict(id=key))
        assert rec['total']==1 and rec['items'][0]['content']!=sha and '科幻' in rec['items'][0]['reason']
        edit('tagColor',tag='空标签',color='default')
        unused=plan('空标签','新标签')
        assert unused['count']==0 and not unused['skipped']
        rejected(lambda:call('tags',dict(action='apply',old='空标签',name='新标签',token=unused['token'])))
        assert '空标签' in page()['preferences']['colors']
        apply('空标签','新标签',unused['token'])
        assert page()['preferences']['colors']['新标签']=='default'
        apply('新标签','',plan('新标签','')['token'])
        rename=plan('科幻','科幻电影')
        assert rename['count']==2 and first.exists()
        rejected(lambda:apply('科幻','其他',rename['token']))
        apply('科幻','科幻电影',rename['token'])
        assert not first.exists() and page(tag='科幻电影')['total']==2
        assert page(scope='history')['items'][0]['rating']==5
        assert page()['preferences']['colors']=={'科幻电影':'blue'}
        merge=plan('悬疑','科幻电影')
        apply('悬疑','科幻电影',merge['token'])
        assert (media/'A【FL#科幻电影】.mp4').exists()
        assert page()['tags']==['科幻电影']
        for share in (True,False):
            b.index_dialog=('exportIndex',str(root/f'{share}.flindex'))
            call('exportIndex',dict(includePersonal=share))
        with zipfile.ZipFile(root/'False.flindex') as z:assert 'profile.json' not in z.namelist()
    with bridge(home) as b:
        call=b.handle
        call('init',{})
        assert page(scope='history')['items'][0]['plays']==2
        for share in (False,True):
            b.index_dialog=('importIndex',str(root/f'{share}.flindex'))
            call('importIndex',dict(name='导入'+str(share)))
            assert page()['count']==3 and page(scope='history')['total']==int(share)
            assert len(page()['preferences']['groups'])==2*int(share)
        assert page()['preferences']==dict(hover=False,days=7,groups=['周末','精品'],colors={'科幻电影':'blue'})
        assert pick(group='周末')['total']==0
        edit('clearHistory',confirmed=True)
        assert pick(group='精品',minRating=5)['total']==1
        edit('deleteGroup',old='周末')
        assert page(scope='favorites')['total']==2
        key=page(scope='favorites')['items'][0]['id']
        edit('favorite',id=key,enabled=False)
        assert page(group='精品')['total']==0 and page(minRating=5)['total']==2
        call('switchSpace',dict(id='default'))
        assert page(group='周末')['total']==2 and page(scope='history')['total']==1
        with zipfile.ZipFile(root/'True.flindex') as old,zipfile.ZipFile(root/'bad.flindex','w') as out:
            for name in old.namelist():out.writestr(name,old.read(name) if name!='profile.json' else '{}')
        b.index_dialog=('importIndex',str(root/'bad.flindex'))
        rejected(lambda:call('importIndex',dict(name='损坏')))
        assert b.spaces.active=='default' and page(scope='history')['total']==1
        call('scan',dict(cfg,protected=cfg['roots']))
        blocked=plan('科幻电影','')
        assert blocked['count']==0 and blocked['skipped']==2
    print('PASS legacy favorites, multi-groups, playback expiry, ratings, related, tag plan/merge, protected paths, restart, private/full migration, corrupt archive')

if __name__=='__main__':
    with TemporaryDirectory() as temp:run(Path(temp))
