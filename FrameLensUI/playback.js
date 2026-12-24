/* Playback history has independent navigation, filtering and pagination. */
VIEW_TITLES.playback='播放记录';
$('.nav-item[data-view="discover"]').insertAdjacentHTML('afterend',`<button class="nav-item" data-view="playback" title="播放记录">${ic('clock')}<span class="nav-text">播放记录</span></button>`);
$('#view-discover').insertAdjacentHTML('afterend',`
<section class="view" id="view-playback" aria-label="播放记录">
  <div class="page-head">
    <div><div class="eyebrow">观看足迹</div><h1>播放记录</h1>
    <p class="page-sub">按最近播放时间排列。相同内容合并显示，悬停和静音预览不计入次数。</p></div>
    <div class="head-actions"><button class="btn btn-outline" id="history-clear">${ic('trash')}清空播放记录</button></div>
  </div>
  <div class="library-line panel playback-tools">
    <strong id="playback-count" role="status"></strong>
    <form id="playback-search"><label class="search-field">${ic('search')}<input type="search" id="playback-query" placeholder="搜索片名或标签" maxlength="255" aria-label="搜索播放记录"></label><button class="btn btn-dark btn-sm">搜索</button></form>
  </div>
  <div id="playback-grid"></div><div id="playback-pages"></div>
</section>`);
let playbackPage=null,playbackQuery='';
function resetPlayback(){
  playbackPage=null;playbackQuery='';
  $('#playback-query').value='';
  $$('#playback-grid .scene').forEach(el=>watcher.unobserve(el));
  $('#playback-grid').replaceChildren()
}
function playbackRow(a,i){
  const stamp=new Date(a.played*1000);
  const time=stamp.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
  return `<article class="playback-row" data-position="${i}">
    <div class="played-time">${esc(time)}<small>共 ${a.plays} 次</small></div>
    <button class="pick-cover" data-preview="${i}" data-key-id="${a.id}" data-duration="${a.seconds}" aria-label="预览 ${esc(a.title)}">
      <span class="scene" data-scene="${a.id}:cover"></span><span class="pick-time">${a.duration}</span>
    </button>
    <div class="played-title">
      <button class="pick-title" data-preview="${i}" title="${esc(a.title)}">${esc(a.base||a.title)}</button>
      <button class="pick-folder" data-folder="${i}" title="${esc(a.folder)}">${ic('folder')}<span>${esc(a.folder)}</span></button>
      <div class="file-tags">${a.rating?`<strong>★ ${a.rating}</strong>`:''}${a.tags.map(t=>`<span style="${tagStyle(t)}">${esc(t)}</span>`).join('')}</div>
    </div>
    <div class="played-actions">
      <button class="video-fav icon-btn" data-video="favorite" aria-label="${a.favorite?'取消收藏':'收藏'}" aria-pressed="${a.favorite}">${heartIcon}</button>
      <button class="btn btn-outline btn-sm" data-watch="${i}">${ic('play')}再播放</button>
    </div>
  </article>`
}
async function loadPlayback(number=playbackPage?.page||1){
  if(!current||busy)return;
  const page=await job('videoPage',{scope:'history',query:playbackQuery,page:number,sort:'played'},'正在读取播放记录…');
  if(state.view!=='playback')return;
  playbackPage=page;
  const grid=$('#playback-grid');
  $$('.scene',grid).forEach(el=>watcher.unobserve(el));
  setText('#playback-count',`${playbackQuery?'匹配':'最近播放'} ${page.total.toLocaleString()} 部`);
  $('#history-clear').disabled=!page.total&&!playbackQuery;
  const now=new Date(),yesterday=new Date();
  yesterday.setDate(now.getDate()-1);
  let last='',html='';
  page.items.forEach((item,i)=>{
    const day=new Date(item.played*1000),key=day.toDateString();
    if(last!==key){
      const date=day.toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric'});
      const label=key===now.toDateString()?'今天':key===yesterday.toDateString()?'昨天':date;
      if(last)html+='</div>';
      html+=`<h2>${esc(label)}${label!==date?`<small>${esc(date)}</small>`:''}</h2><div class="panel">`;
      last=key
    }
    html+=playbackRow(item,i)
  });
  grid.innerHTML=html?html+'</div>':playbackQuery?
    empty('没有匹配的播放记录','试试其他片名或标签。',primary('清空搜索','searchPlayback()','outline')):
    empty('还没有播放记录','在视频库或随机看中点击「播放」，就能在这里找回视频。','<button class="btn btn-accent btn-sm" data-view="library">浏览视频库</button>');
  hydrateScenes(grid);
  $('#playback-pages').innerHTML=page.pages<2?'':`<button class="btn btn-outline btn-sm" data-turn="-1" ${page.page===1?'disabled':''}>上一页</button><span>第 ${page.page} / ${page.pages} 页</span><button class="btn btn-outline btn-sm" data-turn="1" ${page.page===page.pages?'disabled':''}>下一页</button>`
}
function searchPlayback(query=''){
  playbackQuery=query.trim();$('#playback-query').value=playbackQuery;loadPlayback(1)
}
$('#playback-search').onsubmit=e=>{e.preventDefault();searchPlayback($('#playback-query').value)};
$('#playback-query').onsearch=e=>{if(!e.target.value&&playbackQuery)searchPlayback()};
$('#playback-pages').onclick=e=>{
  const turn=e.target.closest('[data-turn]');
  if(turn){loadPlayback(playbackPage.page+Number(turn.dataset.turn));window.scrollTo(0,0)}
};
cardEvents($('#playback-grid'),()=>playbackPage?.items);