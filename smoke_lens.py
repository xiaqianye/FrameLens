"""Headless smoke test against generated media in a temporary library."""
from pathlib import Path
from PySide6.QtCore import QTimer
import threading,json,shutil
from verify_core import produce,gen,Image
from catalog import scan

def prepare(home):
    from verify_speed import hardware
    hardware(home.parent)
    root=home.parent/'sample'
    root.mkdir()
    extra=home.parent/'extra'
    extra.mkdir()
    produce(extra/'scan.mp4',80,15,False)
    produce(root/'sample.mp4',0,14,False)
    shutil.copy(root/'sample.mp4',root/'copy.mp4')
    shutil.copy(root/'sample.mp4',root/'third.mp4')
    for i in range(12):
        tags='科幻#悬疑' if i<4 else '科幻' if i<9 else '悬疑'
        produce(root/f'日常剪辑 {i+1:02d}【FL#{tags}】.mp4',25+i*4,2,False)
    Image.fromarray(gen(61)).save(root/'test.png')
    Image.fromarray(gen(61)).resize((240,135)).save(root/'small.jpg')
    scan(home,[root],threading.Event(),lambda *args:None)
    (home/'设置.json').write_text(json.dumps({'roots':[str(root)],'vault':str(home.parent)}))
def exercise(app,w,home):
    import sys
    class TestDialogs:
        directories=iter([home.parent/'offline',home.parent,home.parent/'sample'])
        @classmethod
        def getExistingDirectory(cls,*a):return next(cls.directories).as_posix()
        @staticmethod
        def getSaveFileName(*a):return str(home.parent/'演示.flindex'),''
        @staticmethod
        def getOpenFileName(parent,title,start,filters):
            if 'flindex' in filters:return str(home.parent/'演示.flindex'),''
            if '*.png' not in filters:raise AssertionError('wrong image picker')
            return str(home.parent/'sample'/'test.png'),''
    sys.modules[type(w.bridge).__module__].QFileDialog=TestDialogs
    # Exercise actual playback dispatch without launching an external application.
    class TestPlayer:
        @staticmethod
        def openUrl(url):
            return Path(url.toLocalFile()).is_relative_to(home.parent/'sample')
    sys.modules[type(w.bridge).__module__].QDesktopServices=TestPlayer
    # Keep the first temporary video in progress long enough to exercise navigation.
    import catalog,time
    index_file=catalog.index_one
    def test_index(path,info,stop,tick=None,engine=None):
        if Path(path).name=='scan.mp4':
            for _ in range(40):
                catalog.check(stop)
                time.sleep(.05)
        return index_file(path,info,stop,tick,engine)
    catalog.index_one=test_index
    out=Path.cwd()/'测试数据'
    out.mkdir(exist_ok=True)
    log=out/'FrameLens-test.txt'
    log.write_text('starting · workspace upgrade checks passed\n',encoding='utf8')
    def end(ok):
        if (home/'界面.log').exists():
            with log.open('a',encoding='utf8') as f:f.write((home/'界面.log').read_text('utf8'))
        if not ok:
            for err in home.rglob('错误记录.txt'):
                with log.open('a',encoding='utf8') as f:f.write(err.read_text('utf8')[-1800:])
        w.close()
        app.exit(0 if ok else 1)
    QTimer.singleShot(85000,lambda:end(False))
    code=r"""(async()=>{
      const errors=[];
      window.addEventListener('error',e=>errors.push(e.message));
      window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
      const sleep=t=>new Promise(r=>setTimeout(r,t));
      const wait=async fn=>{for(let i=0;i<100;i++){if(fn())return;await sleep(80)}throw Error(String(fn))};
      try{
        await wait(()=>window.ready);
        console.log('ready',groups.length,current.count);
        await wait(()=>document.querySelector('.file-card .scene').style.backgroundImage);
        await sleep(1350);window.shot='review';await sleep(630);
        $('.nav-item[data-view="discover"]').click();
        await wait(()=>!busy&&$$('.pick-card').length===12);
        const first=picks.pages[0].items.map(a=>a.id);
        if(picks.pages[0].total!==13||new Set(first).size!==12)throw Error('random duplicate handling');
        await wait(()=>$$('.pick-cover .scene').filter(el=>el.style.backgroundImage).length>=8);
        await sleep(550);window.shot='discover';await sleep(620);
        $('#picks-next').click();
        await wait(()=>!busy&&$$('.pick-card').length===1);
        if(first.includes(picks.pages[1].items[0].id))throw Error('repeated pick');
        $('#picks-prev').click();
        if(picks.index!==0||$$('.pick-card').length!==12)throw Error('previous batch');
        $('.pick-cover').click();
        await wait(()=>$('.lens-screen img')?.src&&+$('#seek').value>0);
        closeModal();
        $('[data-length="long"]').click();
        await wait(()=>!busy&&$('#pick-grid .empty-state'));
        $('[data-length="all"]').click();
        await wait(()=>!busy&&$$('.pick-card').length===12);
        $('#pick-limit').value='6';$('#pick-limit').dispatchEvent(new Event('change'));
        await wait(()=>!busy&&$$('.pick-card').length===6);
        navigate('review');
        console.log('discover + covers + filters + playback OK');
        const scanRoots=current.selection.roots,scanVault=current.selection.vault;
        const pauseTest=scanNow([...scanRoots,'EXTRA'],scanVault);
        await wait(()=>scanTask?.phase==='running'&&scanTask.text);
        if($('.app').inert||$('#scan-bar').hidden||busy)throw Error('blocked background');
        for(const tab of ['queue','trash','settings','discover','search']){
          $('.nav-item[data-view="'+tab+'"]').click();
          if(state.view!==tab||!$('#view-'+tab).classList.contains('active'))throw Error('blocked '+tab);
          await wait(()=>!busy)
        }
        await usePath('IMAGE');await runSearch();
        if(!hits.length||scanTask?.phase!=='running')throw Error('foreground query while running');
        $('.nav-item[data-view="queue"]').click();
        await controlScan('pause');
        await wait(()=>scanTask?.phase==='paused');
        await sleep(1450);window.shot='scan';await sleep(620);
        $('#scan-stop').click();
        await pauseTest;
        if(!current.resume||$('#scan-bar').hidden||state.view!=='queue')throw Error('missing resume');
        $('#scan-toggle').click();
        await wait(()=>scanTask?.phase==='running'&&scanTask.text);
        await controlScan('pause');
        await wait(()=>scanTask?.phase==='paused');
        $('.nav-item[data-view="settings"]').click();
        $('#scan-toggle').click();
        await wait(()=>!scanTask&&current.count===18);
        if(state.view!=='settings'||!$('#scan-bar').hidden)throw Error('forced navigation');
        await scanNow(scanRoots,scanVault);
        if(state.view!=='settings'||current.count!==17)throw Error('resume in session');
        historyList=[];navigate('review');
        console.log('scan navigation, search, pause, stop and resume OK');
        const original=groups[0];
        toggleGroupCheck(original.id);
        toggleClean(original.items[1].id);
        if(!$('#batch-bar').innerText.includes('1 个文件'))throw Error('batch count');
        toggleClean(original.items[1].id);
        setKeep(original.items[1].id);
        if(state.review.cleanup[original.id].has(original.items[1].id))throw Error('keep check');
        const before=state.review.keepChoice[original.id];
        const near=groups[1];
        selectGroup(near.id);setKeep(near.items[1].id);
        if(getCleanupIds(near).length)throw Error('near auto check');
        if(uniqueStats([original,original]).files!==3||uniqueStats([original,original]).count!==2)throw Error('unique stats');
        ignoreGroup(near.id);
        const reopened=await job('init');
        if(!reopened.review?.[near.id]?.ignored||reopened.review?.[original.id]?.keep!==before)throw Error('save review');
        resetIgnored();
        await scanNow(current.config.roots,current.config.vault);
        if(state.review.keepChoice[original.id]!==before||state.review.ignored.size)throw Error('reload review');
        selectGroup(original.id);
        console.log('review + selection + persistence OK');
        comparePair();
        const scrub=$('.scrub input');
        scrub.value=3;scrub.onchange();
        await wait(()=>[...document.querySelectorAll('.pair .scene')].filter(el=>el.style.backgroundImage&&el.dataset.scene.endsWith(':3')).length===2);
        closeModal();console.log('side by side OK');
        previewActiveItem(groups[0].items[0].id);
        await wait(()=>$('.lens-screen img').src);
        closeModal();
        await usePath('FILE');
        adjustClip(Object.assign($('.clip-track input'),{value:3}),true);
        await runSearch();if(!hits.length)throw Error('no matches');
        if(Math.abs(hits[0].time-3)>1)throw Error('wrong offset');
        const previous=historyList[0],saved=previous.segment.start;
        adjustClip(Object.assign($('.clip-track input'),{value:4}),true);
        if(previous.segment.start!==saved)throw Error('history mutation');
        await runSearch();
        if(historyList.length!==2)throw Error('history key');
        console.log('search',hits[0].time);
        await sleep(1400);window.shot='search';await sleep(620);
        openResultModal(hits[0].id);
        await wait(()=>$('.lens-screen img').src);
        previewAt(3,true);await wait(()=>+$('#seek').value>3.1);closeModal();
        console.log('playback OK');
        navigate('review');
        const id=groups[0].id;
        openConfirmModal([id]);await confirmCleanup();
        if(state.trash.length!==2)throw Error('no move');
        const afterMove=await job('discover',{scope:'all',limit:24,reset:true});
        if(afterMove.total!==13||afterMove.items.some(a=>a.id!==before&&original.items.some(i=>i.id===a.id)))throw Error('quarantined pick');
        navigate('queue');openTaskModal(state.queue[0].id);closeModal();
        navigate('trash');await recover(state.trash.map(i=>i.id));
        if(state.trash.length)throw Error('restore');
        navigate('settings');await saveRules();
        const perfHeight=$('#global-scan').offsetHeight;
        if(!perfHeight||$('#global-scan select'))throw Error('performance controls');
        for(const key of ['cpu','gpu','auto','hybrid','nvidia']){
          $('#scan-decoder input[value="'+key+'"]').click();
          await wait(()=>confirmedPerformance.decoder===key);
          if($('#global-scan').offsetHeight!==perfHeight)throw Error('decoder resized')
        }
        for(const n of [1,2,4,0,3]){
          $('#scan-workers input[value="'+n+'"]').click();
          await wait(()=>confirmedPerformance.workers===n);
          if($('#global-scan').offsetHeight!==perfHeight)throw Error('workers resized')
        }
        $('#toast-root').replaceChildren();
        await sleep(1400);window.shot='speed';await sleep(850);
        console.log('inline options + autosave + stable height OK');
        navigate('review');openPalette();await wait(()=>$('#palette-list .palette-item'));closePalette();
        await scanNow(current.config.roots,current.config.vault);
        if(!groups.some(g=>g.match==='exact')||!groups.some(g=>g.match==='similar'))throw Error('rescan');
        await usePath('IMAGE');await runSearch();
        if(!hits.some(a=>a.type==='video'))throw Error('picture search');
        $('#toast-root').replaceChildren();
        const photoRef=source.id;
        $('[data-mode="photo"]').click();
        if(source.id!==photoRef||state.search.scope!=='image')throw Error('reusing reference');
        $('#run-search-btn').click();
        await wait(()=>!busy&&hits.length===2&&$('.tm-rank'));
        if(hits.some(h=>h.type!=='image')||!hits[0].exact||!hits[0].isSelf)throw Error('image-only filtering');
        $('#hide-self').click();
        if(computeSearch().all.length!==1||computeSearch().top.title!=='small.jpg')throw Error('hide reference');
        await wait(()=>$('.tm-media .scene').style.backgroundImage);
        if(!$('.tm-body .tm-actions'))throw Error('image result layout');
        await sleep(1400);window.shot='photo';await sleep(650);
        $('.tm-actions [data-action="open-result"]').click();
        await wait(()=>$('.lens-screen img')?.src);
        $('.preview-actions .btn-accent').click();
        await wait(()=>!busy&&source?.title==='small.jpg'&&state.search.searched);
        if(hits.length!==2||source.mode!=='photo')throw Error('search by result');
        $('#clear-query-btn').click();
        if(state.search.scope!=='image'||$('#hide-self').checked)throw Error('reset photo filters');
        $('[data-mode="image"]').click();
        if(state.search.scope!=='all'||source.title!=='small.jpg')throw Error('return to mixed mode');
        loadHistoryQuery(historyList[1].historyId);
        await wait(()=>!busy&&state.search.mode==='photo'&&source.id===photoRef&&hits.length===2);
        $('[data-mode="clip"]').click();$('[data-mode="photo"]').click();
        await cycleQuery();
        if(source.mode!=='photo'||source.type!=='image')throw Error('photo picker');
        console.log('image-only + self filter + result reuse + history OK');
        navigate('review');
        $('#workspace-btn').click();
        $('#save-index').click();
        await wait(()=>!busy&&$('#toast-root').innerText.includes('已导出'));
        $('#create-space').click();$('#space-name').value='视频 · 旅行';$('#space-confirm').click();
        await wait(()=>!busy&&$('#scan-now'));
        if(current.count||historyList.length||source||$('.toast-undo')||current.selection.roots.length)throw Error('workspace leakage');
        $('#add-root').click();
        await wait(()=>$('.roots').innerText.includes('offline'));
        $('#pick-vault').click();
        await wait(()=>!$('#modal-root').innerText.includes('首次隔离前选择'));
        $('#scan-now').click();
        await wait(()=>!busy&&$('.scan-error'));
        closeModal();$('#top-import-btn').click();
        if(!$('.roots').innerText.includes('offline')||$('#modal-root').innerText.includes('首次隔离前选择'))throw Error('selection lost after failure');
        $('[data-safe]').click();$('[data-relink]').click();
        await wait(()=>$('.roots').innerText.includes('sample'));
        if(!$('[data-safe]').innerText.includes('已保护'))throw Error('protection lost');
        if($('#modal-root select')||$('#modal-root').innerText.includes('视频解码'))throw Error('folder options');
        $('#toast-root').replaceChildren();
        await sleep(1400);window.shot='folders';await sleep(850);
        $('#scan-now').click();await wait(()=>!busy&&current.count===17);
        $('#top-import-btn').click();
        if(current.config.scanStats.workers!==3||current.config.scanStats.shared!==2)throw Error('index sharing or performance setting');
        if(!$('.roots').innerText.includes('sample')||$('#modal-root').innerText.includes('首次隔离前选择'))throw Error('selection lost after scan');
        closeModal();$('#scan-report').click();
        if(!$('.scan-grid')||current.config.scanStats.added!==17)throw Error('statistics');
        console.log('relink + protection + decoder settings + duplicate feature reuse + report OK');
        closeModal();$('#workspace-btn').click();
        $('#load-index').click();
        await wait(()=>$('#space-name'));
        $('#space-name').value='导入的索引';$('#space-confirm').click();
        await wait(()=>!busy&&workspaceLabel()==='导入的索引');
        if(current.count!==17||state.queue.length||Object.keys(decisions).length)throw Error('import mismatch');
        navigate('settings');
        if($('#scan-workers :checked').value!=='3'||$('#scan-decoder :checked').value!=='nvidia')throw Error('global settings lost');
        navigate('review');
        $('#workspace-btn').click();
        await sleep(450);window.shot='spaces';await sleep(620);
        $('[data-space="default"]').click();
        await wait(()=>!busy&&current.workspace.active==='default');
        if(!state.queue.length||current.count!==17||!Object.keys(decisions).length)throw Error('origin mismatch');
        console.log('folder persistence + workspace switch + index transfer OK');
        navigate('discover');
        await wait(()=>!busy&&$$('#pick-grid .pick-card').length);
        const pos=picks.pages[picks.index].items.findIndex(a=>a.title.includes('日常剪辑'));
        const pick=()=>$('#pick-grid [data-position="'+pos+'"]');
        const videoId=picks.pages[picks.index].items[pos].id;
        const left=picks.pages[picks.index].remaining;
        pick().querySelector('.video-fav').click();
        await wait(()=>!busy&&pick().querySelector('.video-fav').getAttribute('aria-pressed')==='true');
        pick().querySelector('[data-video=edit]').click();
        await wait(()=>!busy&&$('#video-name'));
        while($('#edit-tags .chosen'))$('#edit-tags .chosen').click();
        $('#video-name').value='恐怖片预告';
        $('#new-tag').value='科幻，独立电影';
        $('#add-tag').click();
        if($('#video-path').textContent!=='恐怖片预告【FL#科幻#独立电影】.mp4')throw Error('name preview');
        await sleep(2400);window.shot='tag';await sleep(920);
        $('#video-save').click();
        await wait(()=>!busy&&!state.modal&&pick()?.querySelector('.pick-title')?.innerText==='恐怖片预告');
        if(picks.pages[picks.index].remaining!==left)throw Error('lost shuffle');
        if(picks.pages[picks.index].items[pos].id===videoId)throw Error('old id');
        $('#my-stars').click();
        await wait(()=>!busy&&videoPage?.total===1);
        if(videoPage.items[0].tags.includes('恐怖')||!videoPage.items[0].favorite)throw Error('false tag or lost favorite');
        $('#view-library [data-scope="all"]').click();
        await wait(()=>!busy&&videoPage.total===15);
        await wait(()=>$$('#library-grid .scene').filter(el=>el.style.backgroundImage).length>=6);
        $('#toast-root').replaceChildren();
        await sleep(1450);window.shot='library';await sleep(700);
        $$('#video-tags button').find(b=>b.textContent==='独立电影').click();
        await wait(()=>!busy&&videoPage.total===1);
        navigate('discover');
        pick().querySelector('.pick-cover').click();
        await wait(()=>$('.lens-screen img')?.src);
        $('.lens-preview [data-video=delete]').click();
        await wait(()=>$('#video-delete'));
        closeModal();
        if(current.count!==17)throw Error('delete on cancel');
        pick().querySelector('[data-video=delete]').click();
        $('#video-delete').click();
        await wait(()=>!busy&&current.count===16&&state.trash.length===1);
        if(picks.pages[picks.index].items.some(a=>a.base==='恐怖片预告'))throw Error('removed video remains');
        navigate('trash');await recover([state.trash[0].id]);
        openFavorites();await wait(()=>!busy&&videoPage.total===1);
        if(videoPage.items[0].base!=='恐怖片预告'||current.count!==17)throw Error('restore favorite');
        console.log('video library + random favorites + tags + rename + cancel + trash + restore OK');
        navigate('discover');
        const pickPage=()=>picks.pages[picks.index];
        const pickReady=()=>!busy&&!!pickPage();
        await wait(pickReady);
        $('[data-pick-tag="科幻"]').click();
        await wait(()=>pickReady()&&picks.selectedTags.includes('科幻'));
        const toggleMystery=()=>$('[data-pick-tag="悬疑"]').click();
        toggleMystery();
        await wait(()=>pickReady()&&picks.selectedTags.length===2);
        const unionTotal=pickPage().total;
        if($('#pick-match').hidden||picks.tagMatch!=='any'||unionTotal<12||
           pickPage().items.some(i=>!i.tags.includes('科幻')&&!i.tags.includes('悬疑')))throw Error('any tag');
        $('#pick-match [data-pick-match=all]').click();
        await wait(()=>pickReady()&&picks.tagMatch==='all');
        const both=pickPage().total;
        if(both<3||both>4||pickPage().items.some(i=>!i.tags.includes('科幻')||!i.tags.includes('悬疑')))throw Error('all tags');
        await wait(()=>$$('#pick-grid .scene').filter(el=>el.style.backgroundImage).length===both);
        $('#toast-root').replaceChildren();
        await sleep(2500);window.shot='multitags';await sleep(950);
        $('#pick-match [data-pick-match=any]').click();
        await wait(()=>pickReady()&&pickPage().total===unionTotal);
        toggleMystery();
        await wait(()=>pickReady()&&picks.selectedTags.length===1);
        if(!$('#pick-match').hidden||picks.selectedTags[0]!=='科幻')throw Error('tag deselect');
        console.log('multiple tags any + all + deselect OK');
        const firstSci=pickPage().items.map(i=>i.content);
        if(firstSci.length!==6||pickPage().total<9||pickPage().items.some(i=>!i.tags.includes('科幻')))throw Error('tag filter');
        $('#picks-next').click();
        await wait(()=>pickReady()&&picks.index===1);
        if(pickPage().items.some(i=>!i.tags.includes('科幻')||firstSci.includes(i.content)))throw Error('repeat in filtered round');
        $('#picks-prev').click();
        if(picks.index!==0||pickPage().items.some(i=>!firstSci.includes(i.content)))throw Error('filtered previous batch');
        for(let i=0;i<4;i++){
          if(!pickPage().items[i].favorite){
            $$('#pick-grid .video-fav')[i].click();
            await wait(()=>!busy&&pickPage().items[i].favorite)
          }
        }
        $('#pick-source [data-favorites=true]').click();
        await wait(()=>pickReady()&&picks.favoritesOnly);
        if(pickPage().total<4||pickPage().items.some(i=>!i.favorite||!i.tags.includes('科幻')))throw Error('combined filter');
        $('#toast-root').replaceChildren();
        await wait(()=>$$('#pick-grid .scene').filter(el=>el.style.backgroundImage).length>=4);
        await sleep(1850);window.shot='filters';await sleep(850);
        const removedStar=pickPage().items[0].content;
        $('#pick-grid .video-fav').click();
        await wait(()=>pickReady()&&!pickPage().items.some(i=>i.content===removedStar));
        $('[data-length="long"]').click();
        await wait(()=>pickReady()&&!pickPage().total&&$('#pick-grid .empty-state'));
        if(!picks.favoritesOnly||picks.selectedTags[0]!=='科幻')throw Error('empty result lost filters');
        toggleMystery();await wait(()=>pickReady()&&picks.selectedTags.length===2);
        $('#pick-match [data-pick-match=all]').click();
        await wait(()=>pickReady()&&picks.tagMatch==='all');
        if(!picks.favoritesOnly||pickPage().total||picks.scope!=='long')throw Error('lost empty AND filters');
        $('[data-pick-tag=""]').click();await wait(()=>pickReady()&&!picks.selectedTags.length);
        if(!picks.favoritesOnly||picks.scope!=='long'||picks.tagMatch!=='any')throw Error('clear tags only');
        $('#pick-clear').click();await wait(()=>pickReady()&&pickPage().total===13);
        $('#pick-source [data-favorites=true]').click();
        await wait(()=>pickReady()&&picks.favoritesOnly);
        if(picks.selectedTags.length||pickPage().items.some(i=>!i.favorite))throw Error('favorites only');
        console.log('tag and favorites filtering + duration + pagination + unstar + empty and reset OK');
        const selectValue=(el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))};
        navigate('library');await wait(()=>!busy&&videoPage?.items.length);
        $('#view-library [data-scope=all]').click();await wait(()=>!busy&&videoPage.total===15);
        $('#library-grid [data-video=recommend]').click();
        await wait(()=>!busy&&videoPage?.title);
        if(!videoPage.total&&!$('#library-grid .empty-state'))throw Error('missing recommendation placeholder');
        $('#back-related').click();await wait(()=>!busy&&videoPage.total===15);
        $$('#video-tags button').find(b=>b.textContent==='科幻').click();
        await wait(()=>!busy&&videoPage.total>=9&&videoPage.total<15);
        const gridButton=s=>$('#library-grid '+s);
        const cover=gridButton('.pick-cover');
        cover.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
        await wait(()=>$('.hover-layer')?.style.backgroundImage);
        const token=hoverSession.token;
        await wait(()=>hoverSession?.token!==token);
        cover.dispatchEvent(new MouseEvent('mouseout',{bubbles:true}));
        if(hoverSession||$('.hover-layer'))throw Error('hover leaked');
        const currentSha=videoPage.items[0].content;
        gridButton('[data-star="5"]').click();
        await wait(()=>!busy&&videoPage.items[0].rating===5);
        gridButton('[data-video=groups]').click();
        $('#new-group').value='周末影院';$('#add-group').click();
        await wait(()=>!busy&&$('[data-member]:checked'));
        $('#save-members').click();await wait(()=>!busy&&!state.modal&&videoPage.items[0].groups.includes('周末影院'));
        gridButton('[data-watch]').click();
        await wait(()=>!busy&&videoPage.items[0].plays===1);
        $('.nav-item[data-view=playback]').click();
        await wait(()=>!busy&&playbackPage?.total===1);
        if(playbackPage.items[0].content!==currentSha||!$('#view-playback.active')||$('#view-library [data-scope=history]'))throw Error('wrong history');
        $('#playback-grid .pick-cover').click();
        await wait(()=>$('.lens-preview .video-fav'));
        $('.lens-preview .video-fav').click();
        await wait(()=>!busy&&$('.lens-preview .video-fav').getAttribute('aria-pressed')==='false');
        closeModal();
        $('#playback-grid [data-video=favorite]').click();await wait(()=>!busy&&playbackPage.items[0].favorite);
        await updateProfile({action:'membership',id:playbackPage.items[0].id,groups:['周末影院']});
        $('#playback-grid [data-watch]').click();
        await wait(()=>!busy&&playbackPage?.items[0].plays===2);
        $('#toast-root').replaceChildren();await sleep(1350);window.shot='playback';await sleep(650);
        searchPlayback('没有这个名字');await wait(()=>!busy&&!playbackPage.total);
        searchPlayback();await wait(()=>!busy&&playbackPage.total===1);
        $('#history-clear').click();await wait(()=>$('#history-confirm'));closeModal();
        if(!playbackPage.total)throw Error('cleared history on cancel');
        navigate('settings');
        selectValue($('#recent-days'),'7');await wait(()=>!busy&&current.preferences.days===7);
        $('#toast-root').replaceChildren();await sleep(900);window.shot='viewing';await sleep(600);
        navigate('discover');await wait(pickReady);
        selectValue($('#pick-group'),'周末影院');await wait(()=>pickReady()&&picks.group==='周末影院');
        if(pickPage().total)throw Error('played video reappeared');
        $('#pick-days').click();await wait(()=>state.view==='settings');
        selectValue($('#recent-days'),'0');await wait(()=>!busy&&!current.preferences.days);
        navigate('discover');await wait(()=>pickReady()&&pickPage().total===1);
        selectValue($('#pick-rating'),'5');await wait(()=>pickReady()&&picks.minRating===5);
        if(pickPage().items[0].content!==currentSha)throw Error('wrong group');
        $('#pick-grid [data-video=recommend]').click();
        await wait(()=>!busy&&videoPage?.title&&videoPage.items.length);
        if(videoPage.items.some(i=>i.content===currentSha||!i.reason))throw Error('related self');
        $('#toast-root').replaceChildren();
        await sleep(1600);window.shot='related';await sleep(650);
        $('#back-related').click();await wait(()=>!busy&&videoPage.total===15);
        $('#tag-center').click();await wait(()=>!busy&&$('#tag-create'));
        const tagRoot=$('.tag-dialog');
        const tint=$$('.tag-row').find(el=>el.innerText.includes('科幻')).querySelector('[data-color=blue]');
        tint.click();await wait(()=>!busy&&current.preferences.colors['科幻']==='blue');
        if(!tagRoot.isConnected||!tint.isConnected)throw Error('remounted tag dialog');
        await sleep(1200);window.shot='tagcenter';await sleep(620);
        $$('[data-retag]').find(el=>el.parentNode.innerText.includes('独立电影')).click();
        $('#tag-target').value='长片';$('#tag-modify').click();
        await wait(()=>!busy&&$('#tag-apply'));
        if($('#tag-preview')||!videoPage.tags.includes('独立电影'))throw Error('premature tag edit');
        await sleep(800);window.shot='tagconfirm';await sleep(620);
        $('#tag-cancel').click();
        if($('#tag-target').value!=='长片'||!videoPage.tags.includes('独立电影'))throw Error('cancel changed tags');
        $('#tag-modify').click();await wait(()=>!busy&&$('#tag-apply'));
        $('#tag-apply').click();await wait(()=>!busy&&!state.modal&&videoPage.tags.includes('长片'));
        $('#toast-root').replaceChildren();
        await sleep(1600);window.shot='curated';await sleep(650);
        navigate('discover');await wait(pickReady);
        $('[data-choice="pick-rating"]').click();await wait(()=>$('.choice-menu'));
        await sleep(850);window.shot='choices';await sleep(650);
        $('.choice-menu [data-index="3"]').click();await wait(()=>!busy&&picks.minRating===3);
        navigate('playback');await wait(()=>!busy&&playbackPage?.total===1);
        $('#history-clear').click();$('#history-confirm').click();
        await wait(()=>!busy&&!state.modal&&!playbackPage.total);
        if(!$('#playback-grid .empty-state'))throw Error('missing empty playback');
        console.log('playback module + replay + clear + inline choices + tag cancel and confirm OK');
        console.log('hover, rating, groups, player dispatch stub, recent exclusion, recommendations, tag center OK');
        navigate('review');applySnapshot({...current,count:0,groups:[]});
        await wait(()=>$('.welcome svg'));foldersDialog();if(!$('#scan-now'))throw Error('import dialog');closeModal();
        await sleep(1500);window.shot='empty';await sleep(610);
        if(errors.length)throw Error(errors.join(' / '));
        console.log('PASS');window.done='pass';
      }catch(e){console.error(e.stack,document.querySelector('#toast-root')?.innerText);window.done='fail'}
    })()""".replace("'EXTRA'",json.dumps(str(home.parent/'extra'))).replace("'FILE'",json.dumps(str(home.parent/'sample'/'sample.mp4'))).replace("'IMAGE'",json.dumps(str(home.parent/'sample'/'test.png')))
    def begin(ok):
        if not ok:end(False);return
        w.page().runJavaScript(code)
    w.loadFinished.connect(begin)
    captured=set()
    def receive(value):
        if value in ('pass','fail'):end(value=='pass');return
        if value in ('review','search','empty','discover','spaces','photo','scan','speed','folders','library','tag','filters','multitags','curated','tagcenter','related','viewing','playback','tagconfirm','choices') and value not in captured:
            w.grab().save(str(out/f'FrameLens-{value}.png'))
            captured.add(value)
    timer=QTimer(w)
    timer.timeout.connect(lambda:w.page().runJavaScript("window.done || window.shot",receive))
    timer.start(300)
