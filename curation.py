"""Tag operations and on-device recommendations from existing visual signatures."""
from collections import Counter
from contextlib import closing
from pathlib import Path
import hashlib,os
import numpy as np
import catalog as db
import personal
import video_library as videos
from vision import matrix,normalize

def tag_list(lib,stop):
    lib.ensure_index(stop)
    counts=Counter(t for _,_,labels,_ in lib.entries for t in labels)
    names={t.casefold():t for t in lib.profile['colors']}
    names.update(lib.tags)
    return [dict(name=names[t],count=counts[t]) for t in sorted(names)]

def tag_plan(lib,config,root,a,stop):
    lib.ensure_index(stop)
    old=personal.tag_name(a['old'])
    new=personal.tag_name(a['name']) if a['name'] else ''
    if old==new:raise ValueError('请修改标签名称')
    plan=[]
    skips=[]
    targets=set()
    token=hashlib.sha256()
    token.update(repr((lib.home,old,new)).encode())
    for key,_,labels,row in lib.entries:
        db.check(stop)
        if old.casefold() not in labels:continue
        src=Path(row['path'])
        try:
            lib.editable(key,config,root)
            title,tags=videos.split_title(src.stem)
            tags=videos.clean_tags([new if t.casefold()==old.casefold() else t for t in tags
                                    if new or t.casefold()!=old.casefold()])
            dst=videos.target_name(src,title,tags)
            if dst in targets or (dst!=src and os.path.lexists(dst)):raise ValueError('目标重名')
            targets.add(dst)
            token.update(repr((key,row['sha'],str(dst))).encode())
            plan.append((row,title,tags,dst))
        except (OSError,ValueError) as e:skips.append(f'{src.name} · {e}')
    return old,new,plan,skips,token.hexdigest()

def tags(bridge,a):
    lib=bridge.video_library()
    stop=bridge.stop
    if a['action']=='list':return dict(tags=tag_list(lib,stop))
    old,new,plan,skips,token=tag_plan(lib,bridge.config,bridge.spaces.base,a,stop)
    if a['action']=='check':
        return dict(count=len(plan),skipped=len(skips),errors=skips[:5],token=token)
    if a['action']!='apply' or token!=a.get('token') or a.get('confirmed') is not True:
        raise ValueError('变更范围已变化，请取消并重新确认')
    done=0
    for row,title,labels,dst in plan:
        try:
            db.check(stop)
            bridge.progress('正在验证文件并修改标签',done,len(plan))
            videos.rename(lib.home,row,title,labels,stop)
            done+=1
            for ref,path in bridge.refs.items():
                if path==row['path']:bridge.refs[ref]=str(dst)
        except db.Cancelled:break
        except (OSError,ValueError,db.sqlite3.Error) as e:skips.append(f"{row['path']} · {e}")
    note=''
    if done==len(plan) and not skips:
        colors=lib.profile['colors']
        prior=next((t for t in colors if t.casefold()==old.casefold()),None)
        try:
            if prior:
                if new and not any(t.casefold()==new.casefold() and t!=prior for t in colors):
                    lib.update(dict(action='tagColor',tag=new,color=colors[prior]))
                if prior.casefold()!=new.casefold():lib.update(dict(action='tagColor',tag=old,color=''))
        except (OSError,ValueError):note='颜色保存失败，请在标签中心重新设置。'
    msg=f'已修改 {done} 个文件，跳过 {len(skips)} 个。'
    if stop.is_set():msg+='已停止，已完成的改名保留。'
    if skips:msg+=' '+skips[0]
    return bridge.catalog(msg+note,committed=True)

def recommend(lib,key,asset,stop,progress):
    # Compact per-content descriptors are derived on demand, never decode full movies.
    src=lib.video(key)
    lib.ensure_index(stop)
    if lib.vectors is None:
        vectors={}
        with closing(db.connect(lib.home)) as c:
            for i,row in enumerate(c.execute("select sha,sig from files where kind='视频' and error='' and sig is not null")):
                db.check(stop)
                if i%500==0:progress('正在读取本地画面特征',i,len(lib.entries))
                if row['sha'] not in vectors and len(row['sig'])==2560:
                    vectors[row['sha']]=normalize(normalize(matrix(row['sig'])).mean(axis=0))
        lib.vectors=vectors
    ref=lib.vectors.get(src['sha'])
    tags={t.casefold() for t in videos.split_title(Path(src['path']).stem)[1]}
    if ref is None and not tags:raise ValueError('没有可用画面特征或标签')
    best={}
    for k,_,labels,row in lib.entries:
        db.check(stop)
        sha=row['sha']
        if not sha or sha==src['sha'] or row['error']:continue
        common=tags.intersection(labels)
        vector=lib.vectors.get(sha)
        visual=float(ref@vector) if ref is not None and vector is not None else 0.
        if not common and visual<.35:continue
        score=.65*max(0.,visual)+.35*len(common)/max(1,len(tags.union(labels)))
        if sha not in best or score>best[sha][0]:
            best[sha]=(score,k,[lib.tags[t] for t in sorted(common)],visual)
    items=[]
    for _,k,shared,sim in sorted(best.values(),reverse=True)[:24]:
        item=lib.item(k,asset)
        item['reason']=('共同标签 · '+'、'.join(shared)) if shared else '画面构图与色彩接近'
        items.append(item)
    return dict(items=items,title=Path(src['path']).name,total=len(items),pages=1,page=1,
                count=len(lib.entries),favorites=len(lib.favorites),tags=[],preferences=personal.settings(lib.profile))
