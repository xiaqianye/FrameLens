"""Combined random filters, duplicate representatives, live updates and workspace isolation."""
from tempfile import TemporaryDirectory
from pathlib import Path
from verify_core import produce
from verify_workspaces import bridge
import shutil


def test(base):
    media=base/'media'
    media.mkdir()
    home=base/'home'
    def clip(name,i):
        p=media/(name+'.mp4')
        produce(p,30*i,1,False)
        return p
    untagged=clip('科幻片名',0)
    tagged=media/'其他名字【FL#科幻#悬疑】.mp4'
    shutil.copyfile(untagged,tagged)
    clip('科幻小说【FL#科幻小说】',18)
    for i in range(8):clip('片名'+str(i)+'【FL#科幻】',i+1)
    # Same content, different paths. Their tags must never combine to match ALL.
    only_mystery=clip('夜晚【FL#悬疑】',20)
    shutil.copyfile(only_mystery,media/'夜晚【FL#冒险】.mp4')
    choice=dict(roots=[str(media)],vault=str(base))
    with bridge(home) as app:
        app.handle('init',{})
        app.handle('scan',choice)
        def draw(tag='',fav=False,scope='all',limit=24,reset=False):
            return app.handle('discover',dict(scope=scope,limit=limit,tag=tag,favoritesOnly=fav,reset=reset))
        def star(key,value=True):
            return app.handle('favorite',dict(id=key,enabled=value))
        def multi(tags,match='any',fav=False,scope='all',limit=24):
            return app.handle('discover',dict(scope=scope,limit=limit,selectedTags=tags,
                                               tagMatch=match,favoritesOnly=fav))
        assert draw()['total']==11
        pair=['科幻','悬疑']
        first=multi(pair,limit=6)
        tail=multi(pair[::-1]+['科幻'],limit=6)
        assert first['total']==10 and len(tail['items'])==4
        assert len({i['content'] for i in first['items']+tail['items']})==10
        assert all(set(pair).intersection(i['tags']) for i in first['items']+tail['items'])
        both=multi(pair,'all')
        assert both['total']==1 and both['items'][0]['title']==tagged.name
        assert multi(['悬疑','冒险'],'all')['total']==0
        assert multi(['悬疑','科幻','冒险'],'all')['total']==0
        assert multi(['科幻','不存在'],'any')['total']==9
        assert multi(['科幻','不存在'],'all')['total']==0
        assert multi([],'all')['total']==11
        for tags,mode in [('科幻','any'),([1],'any'),(pair,'invalid')]:
            try:multi(tags,mode)
            except ValueError:pass
            else:raise AssertionError('bad filters accepted')
        assert draw('科幻',True)['total']==0
        page=draw('科幻',limit=6)
        tail=draw('科幻',limit=6)
        all_items=page['items']+tail['items']
        assert page['total']==9 and len(page['items'])==6 and len(tail['items'])==3
        assert len({a['content'] for a in all_items})==9 and all('科幻' in a['tags'] for a in all_items)
        assert any(a['title']==tagged.name for a in all_items)
        for item in all_items:star(item['id'])
        assert multi(pair,'all',True,'short')['total']==1
        assert multi(pair,'any',True,'short')['total']==9
        assert multi(pair,'all',True,'long')['total']==0
        assert draw('科幻',True,'long')['total']==0
        first=draw('科幻',True,'short',6)
        removed=first['items'][0]
        assert star(removed['id'],False)['deck']['total']==8
        assert star(removed['id'])['deck']['remaining']==3
        rest=draw('科幻',True,'short',6)
        assert len(rest['items'])==3 and all(a['favorite'] and a['content']!=removed['content'] for a in rest['items'])
        assert draw('',True)['total']==9
        hit=multi(pair,'all',True)['items'][0]
        assert hit['title']==tagged.name
        edited=app.handle('editVideo',dict(id=hit['id'],title='仍然有悬疑两个字',tags=['自定义']))
        assert edited['videoChange']['deck']['total']==0 and not edited['videoChange']['item']
        assert draw('自定义',True)['total']==1
        assert draw('悬疑',True)['total']==0
        app.handle('scan',choice)
        assert draw('科幻',True)['total']==8
        app.handle('createSpace',dict(name='新工作区'))
        empty=draw('科幻',True)
        assert not empty['tags'] and not empty['total']
        app.handle('switchSpace',dict(id='default'))
        assert draw('科幻',True)['total']==8
    print('PASS any/all tags, exact tag, pre-dedup filters, favorites, duration, changes, history, rescan and independent workspaces')


if __name__=='__main__':
    with TemporaryDirectory() as d:test(Path(d))
