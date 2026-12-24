const heartIcon='<svg class="ic heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.7 5.6a5.5 5.5 0 0 0-7.8 0l-.9.9-.9-.9a5.5 5.5 0 0 0-7.8 7.8L12 22l8.7-8.6a5.5 5.5 0 0 0 0-7.8Z"/></svg>';
/* Local, session-only video browsing. Only a batch of catalog IDs crosses the bridge. */
VIEW_TITLES.discover='随机看';
document.querySelector('.nav-item[data-view="queue"]').insertAdjacentHTML('beforebegin',
  `<button class="nav-item" data-view="discover">${ic('shuffle')}<span class="nav-text">随机看</span></button>`);
document.querySelector('#view-queue').insertAdjacentHTML('beforebegin',`
  <section id="view-discover" class="view" aria-label="随机看">
    <div class="page-head">
      <div><div class="eyebrow">本地视频</div><h1>随机看</h1>
        <p class="page-sub">按来源、标签和时长随机挑选，标签可多选。每轮相同内容只出现一次。</p></div>
      <div class="head-actions">
        <button class="btn btn-outline" id="picks-prev" disabled>${ic('undo')}上一批</button>
        <button class="btn btn-accent" id="picks-next">${ic('shuffle')}换一批</button>
      </div>
    </div>
    <div class="pick-controls panel">
      <div class="pick-row">
        <span class="pick-label">来源</span>
        <div id="pick-source" role="group" aria-label="随机来源">
          <button class="chip active" data-favorites="false" aria-pressed="true">全部视频</button>
          <button class="chip" data-favorites="true" aria-pressed="false">${heartIcon}仅收藏</button>
        </div>
        <label>每批 <select id="pick-limit" aria-label="每批视频数量"><option>6</option><option selected>12</option><option>24</option></select> 部</label>
        <button class="link-btn" id="pick-clear">清空筛选</button>
      </div>
      <div class="pick-row pick-criteria">
        <span class="pick-label">偏好</span><select id="pick-group" aria-label="随机收藏分组"></select>
        <select id="pick-rating" aria-label="随机最低评分"></select>
        <button class="link-btn" id="pick-days" data-view="settings"></button>
      </div>
      <div class="pick-row pick-tag-row">
        <span class="pick-label">标签</span>
        <div id="pick-tags" role="group" aria-label="按视频标签筛选，可多选"></div>
        <div id="pick-match" role="group" aria-label="多标签匹配方式" hidden>
          <small id="pick-selected"></small>
          <button class="chip" data-pick-match="any" title="至少有一个选中的标签">满足任一</button>
          <button class="chip" data-pick-match="all" title="同一视频必须拥有所有选中的标签">同时满足</button>
        </div>
      </div>
      <div class="pick-row"><span class="pick-label">时长</span><div id="pick-length" role="group" aria-label="按视频时长筛选">
        <button class="chip active" data-length="all" aria-pressed="true">全部时长</button>
        <button class="chip" data-length="short">不足 10 分钟</button>
        <button class="chip" data-length="medium">10 至不足 30 分钟</button>
        <button class="chip" data-length="long">30 分钟及以上</button>
      </div>
      </div>
    </div>
    <p id="pick-status" role="status"></p>
    <div id="pick-grid"></div>
  </section>`);

const defaultFilters={scope:'all',selectedTags:[],tagMatch:'any',favoritesOnly:false,group:'',minRating:0};
const picks={pages:[],index:-1,...defaultFilters,limit:12,tags:[]};
function syncPicks(summary,update){
  const old=picks.index;
  const {tags,...stats}=summary;
  picks.tags=tags;
  let removed=0;
  picks.pages=picks.pages.filter((page,index)=>{
    page.items=page.items.map(update).filter(Boolean);
    Object.assign(page,stats);
    if(!page.items.length&&index<old)removed++;
    return page.items.length>0
  });
  picks.index=Math.min(old-removed,picks.pages.length-1)
}
function paintPickFilters(){
  paintCriteria('pick',picks);
  const active=picks.group||picks.minRating||picks.favoritesOnly||picks.selectedTags.length||picks.scope!=='all';
  $('#pick-clear').disabled=!active;
  $('#pick-limit').value=picks.limit;syncChoice($('#pick-limit'));
  for(const b of $$('#pick-source button, #pick-length button')){
    const on=b.dataset.length?b.dataset.length===picks.scope:b.dataset.favorites===String(picks.favoritesOnly);
    b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))
  }
  const selected=new Set(picks.selectedTags);
  const match=$('#pick-match');
  match.hidden=selected.size<2;
  setText('#pick-selected',`已选 ${selected.size} 项`);
  for(const b of $$('[data-pick-match]',match)){
    const on=b.dataset.pickMatch===picks.tagMatch;
    b.classList.toggle('active',on);
    b.setAttribute('aria-pressed',String(on))
  }
  // Keep a missing tag removable even after its last video was edited.
  const options=new Set(['',...picks.tags,...selected]);
  const list=$('#pick-tags');
  const scroll=list.scrollTop;
  list.innerHTML=[...options].map(tag=>{
    const on=tag?selected.has(tag):!selected.size;
    return `<button class="v-tag ${on?'chosen':''}" style="${on?'':tagStyle(tag)}" data-pick-tag="${esc(tag)}" aria-pressed="${on}">${esc(tag||'不限标签')}</button>`
  }).join('');
  if(options.size===1)list.insertAdjacentHTML('beforeend','<small>在视频卡片上点「编辑」添加标签</small>');
  list.scrollTop=selected.size?scroll:0;
}
function clearPickFilters(){return drawPicks(true,defaultFilters)}
$('#pick-clear').onclick=clearPickFilters;
$('#pick-source').onclick=e=>{
  const b=e.target.closest('[data-favorites]');
  if(b&&b.dataset.favorites!==String(picks.favoritesOnly))drawPicks(true,{favoritesOnly:b.dataset.favorites==='true',group:''})
};
$('#pick-tags').onclick=e=>{
  const b=e.target.closest('[data-pick-tag]');
  if(!b)return;
  const tag=b.dataset.pickTag;
  const selected=new Set(picks.selectedTags);
  if(!tag)selected.clear();
  else if(selected.has(tag))selected.delete(tag);
  else selected.add(tag);
  const selectedTags=[...selected];
  drawPicks(true,{selectedTags,tagMatch:selected.size>=2?picks.tagMatch:'any'})
};
$('#pick-match').onclick=e=>{
  const tagMatch=e.target.closest('[data-pick-match]')?.dataset.pickMatch;
  if(tagMatch&&tagMatch!==picks.tagMatch)drawPicks(true,{tagMatch})
};
function resetPicks(){
  picks.pages=[];picks.index=-1;
  $$('#pick-grid .scene').forEach(el=>watcher.unobserve(el));
  $('#pick-grid').replaceChildren();
}
async function watchLocal(id){
  const error=await bridge.watch(id);
  if(error)showToast(esc(error));
  else{
    if(viewing?.id===id)closeModal();
    try{await updateProfile({action:'played',id})}
    catch(e){showToast('已启动播放器，记录保存失败 · '+esc(e.message))}
  }
}
function pickCard(a,i){
  const duration=a.seconds>=3600?
    [Math.floor(a.seconds/3600),Math.floor(a.seconds/60)%60,Math.floor(a.seconds)%60].map(x=>String(x).padStart(2,'0')).join(':'):a.duration;
  return `<article class="pick-card panel" data-position="${i}">
    <button class="pick-cover" data-duration="${a.seconds}" data-key-id="${a.id}" data-preview="${i}" aria-label="静音预览 ${esc(a.title)}">
      <span class="scene" data-scene="${a.id}:cover"></span>
      <span class="pick-eye">${ic('eye')}预览</span><span class="pick-time">${duration}</span>
    </button>
    <div class="pick-body">
      <button class="pick-title" data-preview="${i}" title="${esc(a.title)}">${esc(a.base||a.title)}</button>
      <div class="pick-meta">${a.unreadable?'解码异常':a.dims} · ${a.fmt} · ${formatSize(a.size)}</div>
      ${a.tags?.length?`<div class="file-tags">${a.tags.map(t=>`<span style="${tagStyle(t)}">${esc(t)}</span>`).join('')}</div>`:''}
      ${a.reason?`<div class="video-note">${esc(a.reason)}</div>`:''}
      ${personalLine(a)}
      <div class="pick-foot">
        <button class="pick-folder" data-folder="${i}" title="打开 ${esc(a.folder)}">${ic('folder')}<span>${esc(a.folder.split(/[\\/]/).filter(Boolean).pop()||a.folder)}</span></button>
        <button class="btn btn-sm btn-outline" data-watch="${i}" title="使用系统默认播放器">${ic('play')}播放</button>
      </div>
      ${videoButtons(a)}
    </div></article>`
}
function renderPicks(){
  if(scanTask&&!current.count){
    paintPickFilters();
    setText('#pick-status','首个索引尚未完成');
    $('#pick-grid').innerHTML=empty('正在建立视频索引','扫描完成后会自动加载随机视频。');
    return
  }
  const page=picks.pages[picks.index];
  if(!page)return drawPicks(true);
  const grid=$('#pick-grid');
  const hasNext=picks.index<picks.pages.length-1;
  $('#picks-prev').disabled=picks.index===0;
  const next=$('#picks-next');
  next.disabled=!page.total&&!hasNext;
  next.innerHTML=ic('shuffle')+(hasNext?'下一批':!page.total||page.remaining?'换一批':'再来一轮');
  paintPickFilters();
  setText('#pick-status',`本批 ${page.items.length} 部　·　符合条件 ${page.total.toLocaleString()} 部　·　${page.remaining?'本轮剩余 '+page.remaining.toLocaleString()+' 部':page.total?'本轮已抽完':'暂无候选'}${page.skipped?'　·　跳过 '+page.skipped+' 部不可用或已变化的视频':''}`);
  $$('#pick-grid .scene').forEach(el=>watcher.unobserve(el));
  if(!page.items.length){
    const filtered=(picks.group||picks.minRating||current.preferences?.days||picks.scope!=='all'||picks.selectedTags.length||picks.favoritesOnly)&&!page.total;
    grid.innerHTML=filtered?empty('没有符合条件的视频',picks.tagMatch==='all'?'试试「满足任一」，或取消部分标签。':picks.favoritesOnly?'可在视频库里收藏更多视频，或切换来源、标签和时长。':current.preferences?.days?'已排除最近播放的视频，可在「规则与设置」里修改。':'试试其他标签、评分或时长。',primary('清空筛选','clearPickFilters()')):
      empty(page.total?'没有更多可用视频':'还没有可观看的视频','请确认硬盘已连接，添加视频文件夹并更新索引。',primary('管理素材目录','foldersDialog()','accent'));
  }else{
    grid.innerHTML=page.items.map(pickCard).join('');
    hydrateScenes(grid)
  }
}
async function drawPicks(reset=false,changes={}){
  if(busy)return;
  const {scope,limit,selectedTags,tagMatch,favoritesOnly,group,minRating}={...picks,...changes};
  try{
    const result=await job('discover',{reset,scope,limit,selectedTags,tagMatch,favoritesOnly,group,minRating},'正在从本地视频中随机挑选…');
    if(!reset&&!result.items.length&&picks.index>=0){
      Object.assign(picks.pages[picks.index],{remaining:0,skipped:result.skipped});
      renderPicks();
      showToast('剩余视频无法访问，已保留当前批次。');
      return
    }
    if(reset)resetPicks();
    Object.assign(picks,{scope,limit,selectedTags,tagMatch,favoritesOnly,group,minRating,tags:result.tags});
    delete result.tags;
    picks.pages.push(result);
    if(picks.pages.length>25)picks.pages.shift();
    picks.index=picks.pages.length-1;
    renderPicks()
  }catch(err){
    $('#pick-limit').value=picks.limit;syncChoice($('#pick-limit'));
    paintPickFilters();
    $('#picks-next').disabled=false;
    fail(err)
  }
}
$('#picks-prev').onclick=()=>{if(picks.index>0){picks.index--;renderPicks()}};
$('#picks-next').onclick=()=>{
  if(picks.index<picks.pages.length-1){picks.index++;renderPicks()}
  else drawPicks(!picks.pages[picks.index]?.remaining)
};
$('#pick-length').onclick=e=>{
  const scope=e.target.closest('[data-length]')?.dataset.length;
  if(scope&&scope!==picks.scope)drawPicks(true,{scope})
};
$('#pick-limit').onchange=e=>drawPicks(true,{limit:+e.target.value});
