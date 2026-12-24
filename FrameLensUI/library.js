/* The full catalog stays in Python. Only one page of display records is held here. */
VIEW_TITLES.library='视频库';
const editIcon='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16 17 3l4 4-13 13-5 1zM14 6l4 4"/></svg>';
$('.nav-item[data-view="discover"]').insertAdjacentHTML('beforebegin',`<button class="nav-item" data-view="library" title="视频库">${ic('film')}<span class="nav-text">视频库</span></button>`);
$('#view-discover .head-actions').insertAdjacentHTML('afterbegin',`<button class="btn btn-outline" id="my-stars">${heartIcon}查看收藏</button>`);
$('#view-discover').insertAdjacentHTML('beforebegin',`
<section class="view" id="view-library" aria-label="视频库">
 <div class="page-head">
   <div><div class="eyebrow">本地视频</div><h1>视频库</h1>
   <p class="page-sub">查看当前工作区的全部视频文件。点封面预览，点爱心收藏，同一内容的副本共享收藏状态。</p></div>
   <div class="head-actions"><button class="btn btn-outline" id="tag-center">标签管理</button><button class="btn btn-outline" id="manage-groups">收藏分组</button><button class="btn btn-outline" data-view="discover">${ic('shuffle')}随机看</button></div>
 </div>
 <div class="panel video-tools">
   <div class="library-line">
     <div class="video-scopes"><button class="chip" data-scope="all">全部视频</button><button class="chip" data-scope="favorites">${heartIcon}我的收藏</button><button class="chip" data-scope="untagged">未标记</button></div>
     <form id="video-search"><label class="search-field">${ic('search')}<input type="search" placeholder="搜索文件名或标签" aria-label="搜索文件名或标签" maxlength="255" id="video-query"></label><button class="btn btn-dark btn-sm">搜索</button></form>
   </div>
   <div class="video-criteria"><select id="library-group" aria-label="收藏分组"></select><select id="library-rating" aria-label="最低评分"></select></div>
   <div id="recommend-note" hidden></div>
   <div class="video-tags" id="video-tags"></div>
 </div>
 <div class="library-line video-info"><span id="video-count" role="status"></span>
   <div class="video-scopes" id="video-sort"><button class="link-btn" data-sort="rating">评分</button><button class="link-btn" data-sort="played">最近播放</button><button class="link-btn" data-sort="name">名称</button><button class="link-btn" data-sort="mtime">最近修改</button><button class="link-btn" data-sort="duration">时长</button><button class="link-btn" data-sort="size">大小</button></div>
 </div>
 <div id="library-grid"></div><div id="video-pages"></div>
</section>`);
const freshLibrary=()=>({scope:'all',query:'',tag:'',sort:'name',page:1,group:'',minRating:0,related:''});
let libraryFilter=freshLibrary(),videoPage=null;
function resetLibrary(){
  resetPlayback();
  libraryFilter=freshLibrary();videoPage=null;
  $$('#library-grid .scene').forEach(el=>watcher.unobserve(el));
  $('#library-grid').replaceChildren();
  $('#video-query').value=''
}
function openFavorites(){
  libraryFilter={...freshLibrary(),scope:'favorites'};navigate('library')
}
$('#my-stars').onclick=openFavorites;
function refreshVideos(update={}){
  if(busy)return;
  libraryFilter={...libraryFilter,page:1,related:'',...update};
  return loadVideos()
}
async function loadVideos(){
  if(!current||busy)return;
  let page;
  try{
    page=libraryFilter.related?await job('recommend',{id:libraryFilter.related},'正在比较画面和标签…'):
      await job('videoPage',libraryFilter,'正在打开视频库…')
  }catch(e){
    if(!libraryFilter.related)throw e;
    fail(e);return refreshVideos(freshLibrary())
  }
  if(state.view!=='library')return;
  videoPage=page;libraryFilter.page=page.page;
  if(libraryFilter.tag&&!page.tags.includes(libraryFilter.tag))return refreshVideos({tag:''});
  const f=libraryFilter;
  current.preferences=page.preferences;
  paintCriteria('library',f);
  $('#recommend-note').hidden=!f.related;
  $('#video-sort').hidden=!!f.related;
  if(f.related)$('#recommend-note').innerHTML=`<strong>相似推荐</strong> · ${esc(page.title)} · 按画面与标签排序，最多 24 部 <button class="link-btn" id="back-related">返回视频库</button>`;
  if(f.related)$('#back-related').onclick=()=>refreshVideos(freshLibrary());
  $('#video-query').value=f.query;
  $$('#view-library [data-scope]').forEach(b=>{
    const active=f.scope===b.dataset.scope;
    b.classList.toggle('active',active);b.setAttribute('aria-pressed',active)
  });
  $$('#video-sort button').forEach(b=>b.classList.toggle('chosen',f.sort===b.dataset.sort));
  const tags=$('#video-tags');
  tags.hidden=!page.tags.length||f.scope==='untagged';
  tags.innerHTML=['',...page.tags].map((t,i)=>`<button class="v-tag ${t===f.tag?'chosen':''}" style="${t!==f.tag?tagStyle(t):''}" data-filter-tag="${i}">${esc(t||'全部标签')}</button>`).join('');
  setText('#video-count',`共 ${page.total.toLocaleString()} 个文件　·　已收藏 ${page.favorites.toLocaleString()} 个　·　第 ${page.page} / ${page.pages} 页`);
  const grid=$('#library-grid');
  $$('.scene',grid).forEach(el=>watcher.unobserve(el));
  grid.innerHTML=page.items.length?page.items.map(pickCard).join(''):f.related?
    empty('暂无相似视频','没有其他视频共享标签或画面足够接近，已排除相同内容的副本。',primary('返回视频库','refreshVideos(freshLibrary())','outline')):page.count?
    empty(f.scope==='favorites'&&!page.favorites?'还没有收藏视频':'没有符合条件的视频','可以在「随机看」或视频库点爱心收藏，也可以更换筛选条件。',primary('查看全部视频','refreshVideos(freshLibrary())','outline')):
    empty(scanTask?'正在建立视频索引':'视频库还是空的',scanTask?'完成后将自动显示视频。':'先添加视频文件夹并更新索引。',scanTask?'':primary('添加素材目录','foldersDialog()','accent'));
  hydrateScenes(grid);
  $('#video-pages').innerHTML=page.pages<2?'':`<button class="btn btn-outline btn-sm" data-page="${page.page-1}" ${page.page===1?'disabled':''}>上一页</button><label>第 <input aria-label="跳至页码" type="number" min="1" max="${page.pages}" value="${page.page}"> / ${page.pages} 页</label><button class="btn btn-outline btn-sm" data-page="${page.page+1}" ${page.page===page.pages?'disabled':''}>下一页</button>`
}
$('#video-search').onsubmit=e=>{e.preventDefault();refreshVideos({query:$('#video-query').value.trim()})};
$('#video-query').onsearch=e=>{if(!e.target.value&&libraryFilter.query)refreshVideos({query:''})};
$('#view-library').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const {scope,filterTag,sort,page}=b.dataset;
  if(scope)refreshVideos({scope,tag:'',group:'',sort:'name'});
  if(sort)refreshVideos({sort});
  if(filterTag!==undefined)refreshVideos({tag:videoPage.tags[+filterTag-1]||''});
  if(page)jumpTo(+page)
});
function jumpTo(page){
  if(Number.isInteger(page)&&page>0){refreshVideos({page});window.scrollTo(0,0)}
}
$('#video-pages').onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')jumpTo(+e.target.value)};

function videoButtons(a,preview=false){
  const disabled=a.protected?'disabled':'';
  return `<div class="video-actions" data-file="${a.id}">
   <button data-video="favorite" class="video-fav" aria-pressed="${a.favorite}" title="${a.favorite?'取消收藏':'收藏'}">${heartIcon}<span>${a.favorite?'已收藏':'收藏'}</span></button>
   <button data-video="edit" ${disabled} title="${a.protected?'受保护目录':'修改文件名和标签'}">${editIcon}${preview?'改名与标签':'编辑'}</button>
   <button data-video="delete" ${disabled} title="${a.protected?'受保护目录':'移入回收站'}">${ic(a.protected?'lock':'trash')}${a.protected?'已保护':'删除'}</button>
  </div>`
}
async function favoriteVideo(a){
  const result=await updateProfile({action:'favorite',id:a.id,enabled:!a.favorite});
  showToast(result.favorite?'已加入「我的收藏」':'已取消收藏')
}
function videoAction(a,action){
  if(busy)return;
  if(action==='favorite')return favoriteVideo(a);
  if(action==='groups'){if(viewing)closeModal();return groupsDialog(a)}
  if(action==='recommend'){if(viewing)closeModal();return relatedVideos(a)}
  if(a.protected||scanBlocked())return;
  if(viewing)closeModal();
  if(action==='delete')trashDialog(a);
  else editDialog(a)
}
function cardEvents(grid,items){
  grid.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const a=items()?.[Number(b.closest('article')?.dataset.position)];
    if(!a)return;
    if(b.hasAttribute('data-star'))updateProfile({action:'rate',id:a.id,rating:a.rating===+b.dataset.star?0:+b.dataset.star});
    else if(b.dataset.video)videoAction(a,b.dataset.video);
    else if(b.hasAttribute('data-watch'))watchLocal(a.id);
    else if(b.hasAttribute('data-folder'))bridge.reveal(a.id);
    else openAssetModal(a,{discover:true})
  }
}
cardEvents($('#pick-grid'),()=>picks.pages[picks.index]?.items);
cardEvents($('#library-grid'),()=>videoPage?.items);
async function updateVideo(op,args){
  if(busy||scanBlocked())return;
  try{
    const data=await job(op,args,op==='editVideo'?'正在核对内容并保存文件名…':'正在核对内容并移入回收站…');
    closeModal();applySnapshot(data,null,true)
  }catch(e){setText('#video-error',e.message);if(!$('#video-error'))fail(e)}
}
function trashDialog(a){
  let vault=current.selection.vault||'';
  modal('移入回收站？',`<p>只移动下面这个文件，即使它是唯一副本。可在「回收站」恢复到原位置。</p>
    <div class="video-path"><strong>${esc(a.title)}</strong><div>${esc(a.folder)} · ${formatSize(a.size)}</div></div>
    <p>隔离位置</p><div class="roots"><div><span id="video-vault">${esc(vault||'请先选择隔离目录')}</span><button class="link-btn" id="video-choose">选择目录</button></div></div><div id="video-error" role="alert"></div>`,
    '<button class="btn btn-accent btn-sm" id="video-delete">确认移入回收站</button>');
  async function choose(){
    const path=await bridge.dialog('dir');if(path){vault=path;setText('#video-vault',path)}
  }
  $('#video-choose').onclick=choose;
  $('#video-delete').onclick=async()=>{
    if(!vault){await choose();return}
    return updateVideo('trashVideo',{id:a.id,vault,confirmed:true})
  }
}
async function editDialog(a){
  const page=state.view==='library'&&!libraryFilter.related?videoPage:await job('videoPage',{page:1},'正在读取已有标签…');
  const options=[...new Set([...a.tags,...page.tags,...Object.keys(current.preferences.colors),'恐怖','科幻','悬疑'])];
  let tags=[...a.tags];
  modal('编辑视频',`<label class="workspace-field">片名（无需输入扩展名）<input id="video-name" maxlength="255" autocomplete="off" value="${esc(a.base)}"></label>
    <div class="tag-heading">标签 <small>可多选，点已选标签移除</small></div>
    <div id="edit-tags" class="video-tags"></div>
    <div class="tag-entry"><input id="new-tag" placeholder="输入自定义标签，按回车添加" aria-label="自定义标签" autocomplete="off"><button class="btn btn-outline btn-sm" id="add-tag">${ic('plus')}添加</button></div>
    <p>保存后将修改本地文件名，保留扩展名。仅末尾的专用标记会被识别为标签。</p>
    <div class="video-path" id="video-path"></div><div id="video-error" role="alert"></div>`,
    '<button class="btn btn-accent btn-sm" id="video-save">保存修改</button>');
  const name=$('#video-name'),input=$('#new-tag');
  function title(){
    const value=name.value.trim();
    return value!==a.base&&value.toLowerCase().endsWith(a.ext.toLowerCase())?value.slice(0,-a.ext.length):value
  }
  function preview(){
    setText('#video-path',title()+(tags.length?'【FL#'+tags.join('#')+'】':'')+a.ext)
  }
  function draw(){
    $('#edit-tags').innerHTML=options.map((t,i)=>`<button class="v-tag ${tags.includes(t)?'chosen':''}" data-tag="${i}" aria-pressed="${tags.includes(t)}">${tags.includes(t)?ic('check'):''}${esc(t)}</button>`).join('');
    preview()
  }
  function add(){
    const values=input.value.split(/[,，]/).map(t=>t.trim()).filter(Boolean);
    for(const tag of values){
      if(tag.length>32||/[#【】<>:"/\\|?*]/.test(tag)){setText('#video-error','标签限 32 字，不能包含 #、【】及文件名禁用符号。');return false}
      const normalized=options.find(t=>t.toLowerCase()===tag.toLowerCase())||tag;
      if(!options.includes(normalized))options.unshift(normalized);
      if(!tags.includes(normalized))tags.push(normalized)
    }
    input.value='';setText('#video-error','');draw();return true
  }
  $('#edit-tags').onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const t=options[+b.dataset.tag];
    if(tags.includes(t))tags=tags.filter(x=>x!==t);else tags.push(t);
    draw()
  };
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();add()}};
  name.oninput=preview;
  $('#add-tag').onclick=add;
  $('#video-save').onclick=()=>{
    if(!add())return;
    if(title()===a.base&&JSON.stringify(tags)===JSON.stringify(a.tags))return closeModal();
    updateVideo('editVideo',{id:a.id,title:title(),tags})
  };
  draw();name.focus();name.select()
}
