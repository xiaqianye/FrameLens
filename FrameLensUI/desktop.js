/* Offline bridge. Native operations exclusively use catalog IDs, never paths from displayed HTML. */
let bridge, current, pending, pageLimit=160, paletteAssets=[], paletteSeq=0, frameId=0;
let source=null, historyList=[], hits=[], busy=false, thumbCache=new Map(), requests=new Map();
const baseMetrics=renderReviewMetrics,baseDetail=renderDetail,baseSettings=renderSettings,baseQueryPreview=renderQueryPreview,
      baseSearchControls=renderSearchControls,baseSearchResults=renderSearchResults,basePalette=renderPaletteList,
      baseConfirm=openConfirmModal,baseClose=closeModal,baseTask=openTaskModal;
const drawSize=formatSize,drawMetric=formatMetric;
formatMetric=n=>n>0&&n<1/1024?{value:String(Math.max(1,Math.round(n*1048576))),unit:'KB'}:drawMetric(n);
formatSize=n=>n>0 && n<1/1024?Math.max(1,Math.round(n*1048576))+' KB':drawSize(n);
const setText=(s,t)=>{const el=$(s);if(el)el.textContent=t};
const primary=(title,fn,kind='dark')=>`<button class="btn btn-${kind} btn-sm" onclick="${fn}">${title}</button>`;
const empty=(title,desc,action='')=>`<div class="empty-state"><div class="empty-icon">${ic('folder')}</div><h3>${title}</h3><p>${desc}</p>${action}</div>`;
const clock=t=>fmtClock(Math.floor(t))+(t%1>=.5?'.5':'');
function job(op,args={},label='正在整理本地索引…',quiet=false){
  closeChoice();
  if(scanTask&&!['discover','query','source','save','export','videoPage','favorite','profile','recommend'].includes(op))return Promise.reject(new Error(scanLockMessage));
  if(busy)return Promise.reject(new Error('请等待当前任务结束'));
  busy=true;
  const p=$('#work');p.hidden=quiet;$('#work button').disabled=false;
  setText('#work span',label);
  $('#work progress').removeAttribute('value');
  $('.app').inert=true;$('#modal-root').inert=true;$('#toast-root').inert=true;
  return new Promise((resolve,reject)=>{
    pending={resolve,reject};
    bridge.request(JSON.stringify({op,...args}));
  })
}
function fail(err){showToast(esc(err.message||err),{duration:9000})}
window.addEventListener('unhandledrejection',e=>{e.preventDefault();fail(e.reason)});
const watcher=new IntersectionObserver(entries=>{
  for(const entry of entries){
    const el=entry.target;
    if(!entry.isIntersecting)continue;
    watcher.unobserve(el);
    const key=el.dataset.scene, [ref,t]=key.split(':');
    if(thumbCache.has(key))paint(el,thumbCache.get(key));
    else if(requests.has(key))requests.get(key).push(el);
    else{
      requests.set(key,[el]);
      bridge.fetch(key,ref,t==='cover'?-1:Number(t||0));
    }
  }
},{rootMargin:'60px'});
function paint(el,data){
  if(data)el.style.backgroundImage=`url("data:image/jpeg;base64,${data}")`;
  else el.innerHTML=ic('image')+(el.closest('.pick-cover')?' 封面不可用':'');
}
function hydrateScenes(root=document){
  for(const el of root.querySelectorAll('.scene[data-scene]:not([data-ready])')){
    el.dataset.ready='1';watcher.observe(el);
  }
}
function moreGroups(){const n=$('#group-list');let y=n.scrollTop;pageLimit+=160;renderGroupList();n.scrollTop=y}
groupFreed=g=>g.items.reduce((sum,it)=>sum+(it.id!==state.review.keepChoice[g.id]&&state.review.cleanup[g.id].has(it.id)?it.size:0),0);
const groupById=new Map();
let decisions={};
function uniqueStats(list){
  const all=new Set(),picked=new Set();
  let size=0;
  for(const g of list){
    const r=state.review;
    for(const i of g.items){
      all.add(i.id);
      if(!i.protected&&i.id!==r.keepChoice[g.id]&&r.cleanup[g.id].has(i.id)&&!picked.has(i.id)){
        picked.add(i.id);size+=i.size;
      }
    }
  }
  return {files:all.size,count:picked.size,size}
}
const signature=g=>g.items.map(i=>i.id+(i.protected?'!':'')).sort().join(',');
function saveReview(){
  bridge.remember(JSON.stringify(decisions)).then(ok=>{if(!ok)showToast('审核进度保存失败，请检查数据目录权限')})
}
function recordReview(g){
  if(!g)return;
  const r=state.review;
  decisions[g.id]={sig:signature(g),keep:r.keepChoice[g.id],ids:[...r.cleanup[g.id]],ignored:r.ignored.has(g.id)};
  saveReview()
}
const originalToggle=toggleClean,originalKeep=setKeep,originalIgnore=ignoreGroup;
toggleClean=id=>{
  const g=activePendingGroup();
  if(!g||g.items.find(i=>i.id===id)?.protected)return;
  originalToggle(id);recordReview(g)
};
setKeep=id=>{const g=activePendingGroup();originalKeep(id);recordReview(g)};
ignoreGroup=id=>{originalIgnore(id);recordReview(getGroup(id))};
function resetIgnored(){
  for(const d of Object.values(decisions))d.ignored=false;
  state.review.ignored.clear();saveReview();closeModal();clearGroupFilter();renderReview();navigate('review')
}
function applySnapshot(data,prior=null,background=false){
  const changed=current&&data.workspace.active!==current.workspace.active;
  if(changed){clearWorkspaceState();resetLibrary();Object.assign(picks,defaultFilters,{tags:[]})}
  const edit=data.videoChange;
  if(edit){
    hits=hits.filter(h=>h.id!==edit.old);
    if(edit.deck)syncPicks(edit.deck,item=>item.id===edit.old?edit.item:item);
    delete data.videoChange
  }
  if(!current||changed)decisions=data.review||{};
  data.preferences??=current?.preferences;
  current=data;
  updateWorkspaceName();
  const removed=new Set(data.removed||[]);
  delete data.removed;
  if(background&&removed.size){
    hits=hits.filter(h=>!removed.has(h.id));
    if(viewing&&removed.has(viewing.id)){closeModal();showToast('预览文件已不在新索引中')}
  }
  if(data.pickSummary)syncPicks(data.pickSummary,item=>removed.has(item.id)?null:item);
  const preservePicks=background&&(edit?.deck||data.pickSummary)&&picks.pages[picks.index]?.items.length;
  if(!preservePicks)resetPicks();
  else if(state.view==='discover')renderPicks();
  thumbCache.clear();
  requests.clear();
  groups.length=0;groupById.clear();
  for(const g of data.groups){groups.push(g);groupById.set(g.id,g)}
  const old=prior||state.review;
  const r=state.review={...old,keepChoice:{},cleanup:{},resolved:new Set(),ignored:new Set(),groupChecks:new Set(),lastScan:data.config.lastScan||'尚未扫描'};
  for(const g of groups){
    const saved=decisions[g.id];
    const same=saved&&saved.sig===signature(g);
    const keep=same&&g.items.some(i=>i.id===saved.keep)?saved.keep:g.items[0].id;
    r.keepChoice[g.id]=keep;
    const picks=same?new Set(saved.ids):null;
    r.cleanup[g.id]=new Set(g.items.filter(i=>!i.protected&&i.id!==keep&&(picks?picks.has(i.id):g.match==='exact')).map(i=>i.id));
    if(same&&saved.ignored)r.ignored.add(g.id);
  }
  state.trash=data.trash;state.queue=data.queue;
  if(!background||state.view!=='settings')state.settings={...data.config.rules};
  if(!background||state.view!=='search'){
    hits=[];state.search.searched=false
  }
  pageLimit=160;
  setText('.ws-text small',`素材库 · ${data.count.toLocaleString()} 项`);
  setText('.user-text strong',data.user);
  setText('.avatar',data.user.slice(0,1));
  setText('.storage-head span','索引所在磁盘');
  const [used,total]=data.disk,pct=Math.round(100*used/total);
  setText('.storage-head strong',pct+'%');$('.storage-bar i').style.width=pct+'%';
  setText('.storage-meta span',Math.round(used)+' / '+Math.round(total)+' GB');
  setText('#scan-status','最近扫描 · '+r.lastScan);
  if(data.config.scanStats){
    const link=document.createElement('button');
    link.className='link-btn';link.id='scan-report';link.textContent='查看统计';
    link.onclick=scanReport;$('#scan-status').append('  ',link)
  }
  if(Object.keys(data.driveHints||{}).length)showToast('扫描目录或盘符有变化，请在「导入素材」中核对并重新关联。',{duration:8000});
  $('#group-search').value=r.query;
  renderReview();renderTrash();renderQueue();
  if(!background){
    renderSearch();renderSettings();navigate(state.view)
  }else if(state.view==='library')loadVideos();
  else if(state.view==='playback')loadPlayback();
  else if(state.view==='search'){
    if(state.search.searched){
      const membership=new Map(groups.flatMap(g=>g.items.map(i=>[i.id,g.id])));
      for(const hit of hits)hit.groupId=membership.get(hit.id);
    }
    renderSearch();
    if(state.search.searched)setText('#results-summary','索引已更新，当前保留上次检索结果。再次检索可包含新增素材。')
  }else if(state.view==='discover'&&!preservePicks)renderPicks();
  paintScan();
  if(data.msg)showToast(esc(data.msg),data.undo?.length?{undo:()=>recover(data.undo,prior),duration:8500}:{});
}
renderReviewMetrics=()=>{
  baseMetrics();
  const tasks=state.queue.filter(t=>t.week),count=tasks.reduce((n,t)=>n+t.files,0);
  setText('#review-metrics .metric:last-child .metric-value',formatSize(tasks.reduce((n,t)=>n+t.freed,0)));
  setText('#review-metrics .metric:last-child .metric-foot',count+' 个文件 · 全部可回溯');

};
renderDetail=(reset=true)=>{
  baseDetail(reset);
  const header=$('.detail-kicker');
  if(header)header.insertAdjacentHTML('beforeend','<button class="link-btn" style="margin-left:auto" onclick="comparePair()">并排对比</button>');
  $('.review-layout').classList.toggle('first-use',!current.count);
  if(!current.count&&scanTask){
    $('#detail-panel').innerHTML=empty('首次建库尚未完成','可以切换到其他模块。首次扫描完成后，这里会显示审核结果。')
  }else if(!current.count){
    $('#detail-panel').innerHTML='<div class="detail-empty welcome"><div class="covers">'+['forest','sunset','lake'].map(s=>'<div>'+sceneSVG(s)+'</div>').join('')+'</div><h3>从一个素材文件夹开始</h3><p>在本机比对图片和视频，逐组选择保留版本。<br>扫描不会移动文件，确认后才会隔离。</p>'+primary(ic('plus')+' 添加素材目录','foldersDialog()','accent')+'<p class="hint">也可以拖入文件夹 · 支持多个本地磁盘</p></div>';
  }else if(!visibleGroups().length && pendingGroups().length){
    $('#detail-panel').innerHTML=empty('没有匹配的分组','调整关键词或切换素材类型。',primary('清除筛选','clearGroupFilter()'));
  }
};
function comparePair(){
  const g=activePendingGroup();
  if(!g||g.items.length<2)return;
  const left=g.items.find(i=>i.id===state.review.keepChoice[g.id]);
  const others=g.items.filter(i=>i!==left);
  const video=g.kind==='video';
  modal('并排对比',`<div class="pair"><section><strong>保留项 · ${esc(left.name)}</strong><div class="pane"></div><small></small></section>
    <section><select aria-label="选择对比版本">${others.map((item,i)=>`<option value="${i}">${esc(item.name)} · ${esc(item.folder)}</option>`).join('')}</select><div class="pane"></div><small></small></section></div>
    ${video?'<div class="scrub"><input type="range" aria-label="同步定位" step="0.5" min="0" value="0"><output></output></div>':''}`);
  const pair=$('.pair'),select=pair.querySelector('select'),slider=$('.scrub input');
  pair.closest('.lens-dialog').classList.add('wide-pair');
  function refresh(){
    const right=others[+select.value];
    if(video)slider.max=Math.max(0,Math.floor((Math.min(left.seconds,right.seconds)-.01)*2)/2);
    const pos=video?+slider.value:0;
    if(video)setText('.scrub output',clock(pos)+' / '+clock(+slider.max));
    [left,right].forEach((item,i)=>{
      const col=pair.children[i];
      col.querySelector('.pane').innerHTML=`<div class="scene" data-scene="${item.id}:${pos}"></div>`;
      col.querySelector('small').textContent=`${item.dims} · ${formatSize(item.size)} · ${item.folder}`;
    });
    hydrateScenes(pair)
  }
  select.onchange=refresh;syncChoice(select);
  if(slider){
    slider.oninput=()=>setText('.scrub output',clock(+slider.value)+' / '+clock(+slider.max));
    slider.onchange=refresh;
  }
  refresh()
}
function modal(head,content,actions=''){
  state.modal={type:'native'};
  openModalRoot(`<div class="modal-backdrop" data-close="modal"><div class="confirm-modal lens-dialog" role="dialog" aria-modal="true"><h3>${head}</h3>${content}<div class="cm-actions"><button class="btn btn-ghost btn-sm" data-action="close-modal">关闭</button>${actions}</div></div></div>`)
}
openConfirmModal=ids=>{
  if(scanBlocked())return;
  const chosen=ids.map(getGroup).filter(Boolean);
  const keeps=new Set(chosen.map(g=>state.review.keepChoice[g.id]));
  const moves=chosen.flatMap(getCleanupIds);
  if(moves.some(id=>keeps.has(id))||new Set(moves).size!==moves.length)return showToast('不同分组对同一文件的选择冲突，请分开处理。');
  baseConfirm(ids);
  const note=$('.cm-notice span');
  if(note)note.textContent='仅移入自选隔离区，不会自动删除。恢复时遇到同名文件将跳过。位置：'+(current.selection.vault||'确认后选择文件夹')
};
confirmCleanup=async btn=>{
  if(busy||!state.modal?.groupIds)return;
  const choices=state.modal.groupIds.map(group=>({group,keep:state.review.keepChoice[group],ids:getCleanupIds(getGroup(group))}));
  const vault=current.selection.vault||await bridge.dialog('dir');
  if(!vault)return;
  const prior=state.review;
  closeModal();
  const data=await job('move',{choices,vault},'正在校验文件并移入隔离区…');
  applySnapshot(data,prior)
};
async function recover(ids,prior=null){
  if(scanBlocked())return;
  closeModal();
  const data=await job('restore',{ids},'正在核对内容并恢复原路径…');
  applySnapshot(data,prior)
}
restoreTrash=id=>recover([id]);
restoreAllTrash=()=>modal('确认全部恢复？',`<p>将恢复 ${state.trash.length} 个文件。目标位置已有文件时会跳过。</p>`,primary('恢复到原目录','recover(state.trash.map(i=>i.id))'));
openTaskModal=id=>{
  baseTask(id);
  const task=state.queue.find(t=>t.id===id);
  if(!task)return;
  $$('.cm-file-info span').forEach((s,i)=>{s.title=s.textContent;s.textContent=task.items[i].status+' · '+s.textContent});
  if(task.status==='pending'){
    const info=document.createElement('p');info.textContent='待核对项未计入完成数量。请对照原路径和隔离区的原路径.jsonl，核查两端文件。';
    $('.cm-actions').before(info)
  }
  const ids=state.trash.filter(t=>t.batch===id).map(t=>t.id);
  if(ids.length){
    const b=document.createElement('button');b.className='btn btn-outline btn-sm';b.textContent='恢复本批次';b.onclick=()=>recover(ids);$('.cm-actions').prepend(b)
  }
};
async function exportLog(){const path=await bridge.dialog('export');if(path){await job('export',{path});showToast('已导出处理记录')}}
// Global preferences outlive workspace snapshots and unsaved rule edits.
let scanPerformance,confirmedPerformance,perfRevision=0;
const decoderOptions=[
  ['auto','自动','高清视频优先使用硬件解码，不支持时使用 CPU。'],
  ['nvidia','NVIDIA NVDEC','优先使用 NVIDIA 独显，不支持时使用 CPU。'],
  ['gpu','Windows GPU','使用系统默认显卡进行 D3D11 硬解，不支持时使用 CPU。'],
  ['hybrid','CPU + GPU','处理器和显卡可同时解码不同视频，建议选择 2–3 路。'],
  ['cpu','仅 CPU','适用于显卡繁忙或硬件解码异常的情况。']
];
function refreshPerformance(){
  for(const input of $$('#global-scan input')){
    input.checked=String(scanPerformance[input.name])===input.value
  }
  setText('#decoder-tip',decoderOptions.find(([key])=>key===scanPerformance.decoder)[2]);
  setText('#workers-tip',scanPerformance.decoder==='hybrid'&&scanPerformance.workers===1?
    '1 路只能处理一个文件，混合解码建议至少 2 路。':'机械硬盘建议 1 路，固态硬盘可尝试 2–4 路。')
}
function renderPerformance(){
  function group(key,title,choices){
    return `<fieldset id="scan-${key}"><legend>${title}</legend>
      <div class="perf-options">${choices.map(([value,label])=>`<label><input type="radio" name="${key}" value="${value}" aria-describedby="${key}-tip"><span>${label}</span></label>`).join('')}</div>
      <small id="${key}-tip"></small></fieldset>`
  }
  $('#settings-root').insertAdjacentHTML('afterbegin',`<section class="panel setting-card" id="global-scan">
    <div class="setting-head"><h2>扫描性能</h2><span>全部工作区</span><p id="perf-status" role="status">自动保存 · 下次扫描生效</p></div>
    <div class="perf-controls">${group('decoder','视频解码',decoderOptions)}
      ${group('workers','并行文件数',[[0,'自动'],...[1,2,3,4].map(n=>[n,n+' 路'])])}</div>
  </section>`);
  refreshPerformance();
  $('#global-scan').onchange=async({target})=>{
    const revision=++perfRevision;
    const next={...scanPerformance,[target.name]:target.name==='workers'?+target.value:target.value};
    scanPerformance=next;
    refreshPerformance();
    setText('#perf-status','正在保存…');
    const error=await bridge.savePerformance(JSON.stringify(next));
    if(!error)confirmedPerformance=next;
    if(revision!==perfRevision)return;
    if(error){
      scanPerformance=confirmedPerformance;
      refreshPerformance();fail(error)
    }
    setText('#perf-status',error?'未保存 · 已还原':'已保存 · 下次扫描生效')
  }
}
async function saveRules(){
  await job('save',{rules:state.settings});
  current.config.rules={...state.settings};
  showToast('规则已保存，下次扫描时生效')
}
renderSettings=()=>{
  baseSettings();
  renderPerformance();
  renderViewingSettings();
  syncChoice($("#setting-min-clip"));
  setText('#view-settings .page-sub','扫描性能适用于全部工作区。判定规则与保留策略仅在当前工作区生效。');
  const clip=$('[data-key="clip"]');
  if(clip){
    clip.disabled=true;
    clip.closest('.setting-row').querySelector('.setting-info').innerHTML='<strong>片段溯源</strong><span>在「相似检索」中选取片段查找来源，片段不会自动归入重复组。</span>';
  }
  const slider=$('#setting-visual-threshold');
  slider.oninput=()=>{const el=$('.rule-preview p');el.innerHTML=el.innerHTML.replace(/相似阈值 \d+%/,'相似阈值 '+slider.value+'%')};
};

/* Search uses indexed frame scores only. Never synthesize confidence or audio results. */
currentQuery=()=>source;
renderQueryPreview=()=>{
  if(!source&&state.search.mode==='photo')return empty('选择参考图片','拖入图片、从本机选择，或按 Ctrl + V 粘贴截图。',primary('选择图片','cycleQuery()'));
  if(!source)return empty('选择'+(state.search.mode==='clip'?'视频片段':'参考图片'),'可拖入本地文件，也可使用 Ctrl + V 粘贴图片。',primary('选择文件','cycleQuery()'));
  const tmp=document.createElement('div');tmp.innerHTML=baseQueryPreview();
  if(source.segment){
    const s=source.segment;
    tmp.querySelectorAll('.clip-frames .scene').forEach((el,i)=>el.dataset.scene=source.id+':'+(s.total*i/6));
    tmp.querySelector('.clip-track').insertAdjacentHTML('beforeend',`<input aria-label="片段起点" type="range" step="0.5" min="0" max="${s.total}" value="${s.start}" oninput="adjustClip(this,true)"><input aria-label="片段终点" type="range" step="0.5" min="0" max="${s.total}" value="${s.end}" oninput="adjustClip(this,false)">`);
  }
  return tmp.innerHTML
};
function adjustClip(el,left){
  const s=source.segment;
  if(left)s.start=Math.max(0,Math.min(s.end-.5,+el.value));else s.end=Math.min(s.total,Math.max(s.start+.5,+el.value));
  el.value=left?s.start:s.end;
  $('.clip-labels strong').innerHTML=clock(s.start)+' — '+clock(s.end)+'<em>'+(s.end-s.start)+' 秒</em>';
  Object.assign($('.clip-range').style,{left:s.start/s.total*100+'%',width:(s.end-s.start)/s.total*100+'%'});
  setText('.clip-note span','拖动两端选择范围。点击开始检索，按画面顺序比对。');
  if(hits.length){hits=[];renderSearchResults()}
}
renderHistoryChips=()=>historyList.slice(0,3).map(q=>`<button class="history-chip" data-action="load-history" data-query="${q.historyId}" title="${q.mode==='photo'?'以图搜图':q.mode==='clip'?'片段搜片':'以图搜片'} · ${esc(q.title)}">${ic(q.mode==='photo'?'image':q.mode==='clip'?'film':'scan')}<span>${esc(q.title)}${q.segment?' · '+clock(q.segment.start):''}</span></button>`).join('')||'暂无记录';
renderSearchControls=()=>{
  baseSearchControls();syncChoice($("#result-sort"));
  const photo=state.search.mode==='photo';
  $('#view-search').classList.toggle('photo-mode',photo);
  $('#scope-chips .photo-options')?.remove();
  if(photo){
    $('#scope-chips').insertAdjacentHTML('beforeend',`<label class="photo-options"><input id="hide-self" type="checkbox" ${state.search.hideSelf?'checked':''}>隐藏参考图本身</label>`);
    $('#hide-self').onchange=e=>{state.search.hideSelf=e.target.checked;renderSearchResults()};
  }
  $('#dimension-chips').innerHTML='<span class="badge exact">明暗构图</span> <span class="badge clip">色彩分布</span>'+(state.search.mode==='clip'?' <span class="badge similar">时序对齐</span>':'');
  if(photo){
    $('#clip-extra').hidden=false;
    $('#clip-extra').innerHTML=`<div class="clip-extra-head"><span>${ic('image')}当前工作区 · ${current.images.toLocaleString()} 张图片</span></div><p>按画面构图和色彩查找相似图片，支持缩放、压缩和水平镜像。完全一致的图片优先显示。</p>`;
    if(!state.search.loading)setText('#run-search-btn span','以图搜图');
    return
  }
  $('#clip-extra').innerHTML=`<div class="clip-extra-head">本地视频索引 · ${current.videos} 个视频</div><p>每秒采样约 2 帧，按画面顺序比对，支持水平镜像，不分析音频。</p>`;
};
function choose(q){
  const s=state.search;
  if(s.mode!==q.mode)s.scope=q.mode==='photo'?'image':'all';
  source=q;s.mode=q.mode;hits=[];s.searched=false;renderSearch()
}
async function usePath(path,fileId=null){
  if(!path&&!fileId)return;
  const r=await job('source',fileId?{fileId}:{path},'正在读取查询素材…');
  const total=Math.max(.5,Math.ceil(r.seconds*2)/2);
  const mode=r.type==='video'?'clip':(fileId||state.search.mode==='photo'?'photo':'image');
  choose({...r,mode,segment:r.type==='video'?{total,start:0,end:Math.min(15,total)}:null,file:r.title,meta:r.dims,desc:formatSize(r.size)});
  navigate('search')
}
async function searchFromImage(id){
  closeModal();await usePath(null,id);await runSearch()
}
cycleQuery=async()=>usePath(await bridge.dialog(state.search.mode==='clip'?'clip':'image'));
setQueryMode=mode=>{
  if(state.search.mode===mode)return;
  if(source?.type==='image'&&mode!=='clip'){choose({...source,mode});return}
  hits=[];source=null;state.search.mode=mode;state.search.scope=mode==='photo'?'image':'all';state.search.searched=false;renderSearch()
};
loadHistoryQuery=id=>{const q=historyList.find(q=>q.historyId===id);if(q){choose(structuredClone(q));runSearch()}};
computeSearch=()=>{
  const {threshold,scope,sort}=state.search;
  const photo=state.search.mode==='photo';
  const all=hits.filter(r=>r.score>=threshold&&(photo?r.type==='image'&&!(state.search.hideSelf&&r.isSelf):scope==='all'||scope===r.type)).slice(0,200);
  const rest=all.slice(1);
  if(sort==='size')rest.sort((a,b)=>b.size-a.size);
  if(sort==='new')rest.sort((a,b)=>b.date.localeCompare(a.date));
  return {all,top:all[0],rest}
};
renderSearchResults=()=>{
  if(!state.search.loading&&!hits.length&&!state.search.searched){
    setText('#results-summary',state.search.mode==='photo'?'选择一张参考图片后开始检索':'选择图片或视频后开始检索');
    $('#search-results').innerHTML='';return
  }
  baseSearchResults();
  if(state.search.loading)return;
  if(state.search.mode==='photo'){
    const {all,top}=computeSearch();
    const elapsed=Number(state.search.duration)<.01?'少于 0.01 秒':state.search.duration+' 秒';
    setText('#results-summary',`找到 ${all.length} 张图片 · 用时${elapsed} · 检索 ${current.images.toLocaleString()} 张 · 最多返回 200 张`);
    if(!current.images)$('#search-results').innerHTML=empty('当前工作区还没有可检索的图片','请添加图片目录并更新索引。',primary('添加目录','foldersDialog()','accent'));
    if(top){
      const reason=top.isSelf?'与参考图路径相同':top.exact?'文件摘要相同':'构图与色彩相似';
      setText('#search-results .reason-chip',reason);
      $('#search-results .tm-actions').insertAdjacentHTML('beforeend',primary('所在目录',"bridge.reveal('"+top.id+"')",'outline'));
    }
  }else setText('#results-summary',`找到 ${computeSearch().all.length} 项候选 · 用时 ${state.search.duration}s · 索引 ${current.count} 项 · 最多返回 200 项`)
};
runSearch=async()=>{
  if(busy)return;
  if(scanTask&&!current.count)return showToast('首个索引尚未完成，完成后即可检索。');
  if(!source){await cycleQuery();if(!source)return}
  const s=state.search,q=source,seg=q.segment;
  s.loading=true;renderSearch();
  try{
    const result=await job('query',{ref:q.id,mode:q.mode,interval:seg?[seg.start,seg.end]:null},'正在比对本地素材…');
    const ids=new Map(groups.flatMap(g=>g.items.map(i=>[i.id,g.id])));
    hits=result.hits.map(r=>({...r,assetId:r.id,scene:r.id+':'+r.time,groupId:ids.get(r.id),
      hit:r.type==='video'?clock(r.time)+'–'+clock(Math.min(r.seconds,r.time+(seg?seg.end-seg.start:.5))):null}));
    s.duration=result.duration;s.searched=true;
    const historyId=q.id+'-'+q.mode+'-'+(seg?[seg.start,seg.end].join('-'):'image');
    historyList=[structuredClone({...q,historyId}),...historyList.filter(i=>i.historyId!==historyId)].slice(0,3);
  }finally{s.loading=false;renderSearch()}
};
openResultModal=id=>{const a=hits.find(i=>i.id===id);if(a)openAssetModal(a)};
openQueryPreview=()=>{if(source)openAssetModal({...source,time:source.segment?.start||0},{isQuery:true})};
let viewing=null, playing=false;
closeModal=()=>{closeChoice();if(viewing){bridge.play(++frameId,'',0,false);viewing=null}baseClose()};
function previewAt(t,on){
  playing=on;
  const b=$('#pp');
  if(b)b.innerHTML=ic(on?'pause':'play');
  bridge.play(++frameId,viewing.id,+t,on)
}
openAssetModal=(a,opts={})=>{
  viewing=a;state.modal={type:'asset'};
  const start=a.time||0;
  const video=a.type==='video';
  const group=a.groupId||groups.find(g=>g.items.some(i=>i.id===a.id))?.id;
  openModalRoot(`<div class="modal-backdrop" data-close="modal"><div class="lens-preview panel" role="dialog" aria-modal="true">
    <div class="lens-screen"><img alt="正在载入预览">${video?`<div class="transport"><button class="icon-btn" id="pp" title="播放或暂停" onclick="previewAt($('#seek').value,!playing)">${ic('play')}</button><input type="range" aria-label="播放位置" id="seek" min="0" max="${a.seconds}" value="${start}" step=".01" onchange="previewAt(this.value,false)"><span id="tc">${clock(start)}</span></div>`:''}</div>
    <section><button class="icon-btn" style="float:right" data-action="close-modal" aria-label="关闭">${ic('x')}</button><div class="eyebrow">素材预览 · ${video?'静音视频':'图片'}</div><h2>${esc(a.title)}</h2><p>${esc(a.folder)}</p><p>${a.dims} · ${formatSize(a.size)} · ${a.fmt} ${a.duration||''}</p>
    ${a.score?`<h2 style="color:var(--accent)">${a.score}% 相似</h2>${a.hit?'命中 '+a.hit:a.isSelf?'参考图本身':a.exact?'文件内容与参考图一致':'静态画面匹配'}`:''}
    <div class="preview-actions">${!video&&!opts.isQuery&&a.id.startsWith('f')?primary('以此图搜图','searchFromImage(viewing.id)','accent'):''}${opts.discover?primary('用系统播放器观看','watchLocal(viewing.id)','accent'):''}${opts.isQuery?primary('用此素材检索','closeModal();runSearch()'):group?primary('打开同源审核组',"gotoGroup('"+group+"')"):''}${primary('所在目录',"bridge.reveal(viewing.id)",'outline')}${primary('关闭预览','closeModal()','ghost')}</div>
    </section></div></div>`);
  if(opts.discover){
    $('.lens-preview section').insertAdjacentHTML('beforeend',videoButtons(a,true));
    $('.lens-preview .video-actions').onclick=e=>{
      const b=e.target.closest('[data-video]');if(b)videoAction(a,b.dataset.video)
    }
  }
  previewAt(start,!!opts.discover)
};
renderPaletteList=async query=>{
  const token=++paletteSeq;
  const list=JSON.parse(await bridge.lookup(query.trim()));
  if(token!==paletteSeq||!$('#palette-list'))return;
  paletteAssets=list;
  for(const r of list)assets[r.id]=r;
  basePalette(query)
};
function wire(){
  bindScan();
  document.body.insertAdjacentHTML('beforeend','<div id="work" hidden><span></span><progress></progress><button class="btn btn-sm btn-outline" onclick="bridge.cancel()">停止</button></div>');
  bridge.reply.connect(raw=>{
    const r=JSON.parse(raw);
    busy=false;
    $('#work').hidden=true;$('.app').inert=false;$('#modal-root').inert=false;$('#toast-root').inert=false;
    if(r.error&&r.selection&&current)current.selection=r.selection;
    if(r.error)pending.reject(new Error(r.error));else pending.resolve(r.value)
  });
  bridge.status.connect((text,i,n)=>{if(text==='正在同步操作结果…'){$('#work button').disabled=true;$('#work progress').removeAttribute('value')}setText('#work span',text);if(n){$('#work progress').max=n;$('#work progress').value=i}});
  bridge.thumb.connect((k,data)=>{
    if(hoverReply(k,data))return;
    for(const el of requests.get(k)||[])if(el.isConnected)paint(el,data);
    requests.delete(k);thumbCache.set(k,data);
    if(thumbCache.size>180)thumbCache.delete(thumbCache.keys().next().value)
  });
  bridge.frame.connect((key,data,t)=>{
    if(key!==frameId||!viewing)return;
    $('.lens-screen img').src='data:image/jpeg;base64,'+data;
    if($('#seek')&&!$('#seek').matches(':active')){$('#seek').value=t;setText('#tc',clock(t))}
  });
  bridge.finished.connect((key,error)=>{
    if(key!==frameId||!viewing)return;
    playing=false;if($('#pp'))$('#pp').innerHTML=ic('play');
    if(error)showToast(esc(error))
  });
  bridge.dropped.connect(raw=>{
    if(busy)return;
    const paths=JSON.parse(raw);
    if(/\.(jpe?g|jfif|png|gif|webp|bmp|tiff?|mp4|webm|avi|mkv|mov|flv|wmv|m4v|mts|m2ts|ts|3gp|mpg|mpeg)$/i.test(paths[0]))usePath(paths[0]);
    else foldersDialog(paths)
  });
  document.addEventListener('keydown',async e=>{
    if(busy){e.stopImmediatePropagation();return}
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.matches('input,textarea,select,[contenteditable]')){
      if(viewing&&$('#seek')&&e.code==='Space'){e.preventDefault();previewAt($('#seek').value,!playing);return}
      if(!state.modal&&state.view==='review'&&['j','k'].includes(e.key.toLowerCase())){
        const list=visibleGroups(),index=list.findIndex(g=>g.id===state.review.activeGroupId);
        const next=index+(e.key.toLowerCase()==='j'?1:-1);
        if(!list[next])return;
        if(next>=pageLimit)moreGroups();
        selectGroup(list[next].id);$('#group-list .group-item.selected')?.scrollIntoView({block:'nearest'});return
      }
    }
    if(e.ctrlKey&&e.key.toLowerCase()==='v'&&!e.target.matches('input,textarea')){
      const path=await bridge.dialog('paste');if(path)usePath(path);else showToast('请先复制一张图片')
    }
  },true);
  $('#group-search').addEventListener('input',()=>{
    pageLimit=160;
    const list=visibleGroups();
    if(!list.some(g=>g.id===state.review.activeGroupId))state.review.activeGroupId=list[0]?.id||null;
    renderDetail()
  });
  bindEvents();
  job('init',{},'正在打开本地素材库…').then(data=>{
    state.review.cleanup={};state.review.keepChoice={};state.search.history=[];
    scanPerformance=confirmedPerformance=data.performance;
    applySnapshot(data);
    document.body.classList.remove('starting');
    window.ready=true;
  }).catch(e=>{document.body.classList.remove('starting');fail(e)})
}
new QWebChannel(qt.webChannelTransport,channel=>{bridge=channel.objects.local;wire()});
