/* Workspace-local viewing controls; no file edits outside the explicit tag plan. */
const tagPalette={orange:['橙','#a13d16','#fce8dc'],blue:['蓝','#265f99','#e6effa'],green:['绿','#146653','#dff2e9'],violet:['紫','#705298','#f1eafa'],rose:['粉','#983961','#fae7ee'],slate:['灰','#4c5764','#e8ecef']};
function tagStyle(t){
  const color=current?.preferences?.colors?.[t];
  const swatch=tagPalette[color];
  return swatch?`color:${swatch[1]};background:${swatch[2]}`:''
}
function personalLine(a){
  const date=a.played?new Date(a.played*1000).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
  return `<div class="personal-line">
    <div class="video-stars" role="group" aria-label="视频评分">${[1,2,3,4,5].map(i=>`<button data-star="${i}" aria-pressed="${i===a.rating}" class="${i<=a.rating?'lit':''}" title="${i===a.rating?'取消评分':i+' 星'}" aria-label="${i} 星">★</button>`).join('')}</div>
    <button class="link-btn" data-video="groups" title="${esc(a.groups.join('、')||'加入收藏分组')}">分组${a.groups.length?' '+a.groups.length:''}</button>
    <button class="link-btn" data-video="recommend">找相似</button></div>
    ${date?`<div class="video-note">${esc(date)} · 已播放 ${a.plays} 次</div>`:''}`
}
function paintCriteria(prefix,f){
  const prefs=current.preferences;
  if(!prefs)return;
  const group=$('#'+prefix+'-group'),rating=$('#'+prefix+'-rating');
  group.innerHTML='<option value="">不限分组</option>'+prefs.groups.map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join('');
  group.value=f.group;
  rating.innerHTML=[0,1,2,3,4,5].map(v=>`<option value="${v}">${v?v+' 星及以上':'不限评分'}</option>`).join('');
  rating.value=f.minRating;
  syncChoice(group);syncChoice(rating);
  const random=prefix==='pick';
  group.onchange=()=>random?drawPicks(true,{group:group.value,favoritesOnly:true}):refreshVideos({group:group.value,scope:'favorites'});
  rating.onchange=()=>random?drawPicks(true,{minRating:+rating.value}):refreshVideos({minRating:+rating.value});
  if(random)setText('#pick-days',prefs.days?`排除近 ${prefs.days} 天播放 ›`:'不排除已播放 ›')
}
function relatedVideos(a){
  libraryFilter={...freshLibrary(),related:a.id};
  navigate('library')
}
async function updateProfile(args){
  const result=await job('profile',args,'正在保存观看资料…');
  current.preferences=result.preferences;
  const {content,preferences,deck,...meta}=result;
  const items=[...picks.pages.flatMap(p=>p.items),...(videoPage?.items||[]),...(playbackPage?.items||[])];
  const rename=args.action==='renameGroup'||args.action==='deleteGroup';
  const newGroup=args.name?.trim()||'';
  if(rename)for(const f of [libraryFilter,picks])if(f.group===args.old)f.group=newGroup;
  for(const item of items){
    if(content===item.content)Object.assign(item,meta);
    if(rename)item.groups=item.groups.map(g=>g===args.old?newGroup:g).filter(Boolean);
    if(args.action==='clearHistory')Object.assign(item,{played:0,plays:0});
  }
  if(viewing?.content===content&&content)Object.assign(viewing,meta);
  if(content)for(const item of items.filter(i=>i.content===content)){
    for(const btn of $$(`[data-file="${item.id}"] .video-fav`)){
      btn.setAttribute('aria-pressed',meta.favorite);
      btn.title=meta.favorite?'取消收藏':'收藏';
      $('span',btn).textContent=meta.favorite?'已收藏':'收藏'
    }
  }
  if(args.action==='preferences'||args.action==='clearHistory')resetPicks();
  else if(deck)syncPicks(deck,item=>{
    if(picks.favoritesOnly&&!item.favorite||picks.group&&!item.groups.includes(picks.group)||item.rating<picks.minRating)return null;
    if(preferences.days&&item.played>Date.now()/1000-preferences.days*86400)return null;
    return item
  });
  if(state.view==='discover')await renderPicks();
  if(state.view==='library')await loadVideos();
  if(state.view==='playback')await loadPlayback(args.action==='played'?1:undefined);
  return result
}
function renderViewingSettings(){
  const prefs=current?.preferences;
  if(!prefs)return;
  $('#global-scan').insertAdjacentHTML('afterend',`<section class="panel setting-card" id="viewing-settings">
    <div class="setting-head"><h2>观看与随机筛选</h2><span>当前工作区</span><p>自动保存 · 随索引迁移</p></div>
    <div class="viewing-options"><label>随机看排除最近播放 <select id="recent-days">${[0,1,3,7,14,30,90,365].map(n=>`<option value="${n}" ${n===prefs.days?'selected':''}>${n?'近 '+n+' 天':'不排除'}</option>`).join('')}</select></label>
    <label><input type="checkbox" id="hover-on" ${prefs.hover?'checked':''}> 悬停封面时轮播视频画面</label></div>
    <p class="video-note">成功调用系统播放器时记录一次。预览不计入播放记录，同一视频的副本共享记录。</p>
    </section>`);
  syncChoice($('#recent-days'));
  $('#viewing-settings').onchange=async()=>{
    try{
      await updateProfile({action:'preferences',days:+$('#recent-days').value,hover:$('#hover-on').checked});
      showToast('观看设置已保存')
    }catch(e){renderSettings();fail(e)}
  }
}
$('#history-clear').onclick=()=>{
  modal('清空播放记录？','<p>将清除当前工作区所有视频的播放时间和次数，保留收藏和评分。</p>','<button id="history-confirm" class="btn btn-accent btn-sm">确认清空</button>');
  $('#history-confirm').onclick=async()=>{await updateProfile({action:'clearHistory',confirmed:true});closeModal()}
};
$('#manage-groups').onclick=()=>groupsDialog();
function groupsDialog(a=null,chosen=a?.groups||[]){
  const names=current.preferences.groups;
  modal(a?'加入收藏分组':'收藏分组',`<p>${a?esc(a.base)+' · 可多选，保存时自动收藏。':'分组可在视频库和随机看中筛选。删除分组仍会保留收藏。'}</p>
    <div class="curate-list">${names.map((g,i)=>a?
      `<label class="folder-choice"><input type="checkbox" data-member="${i}" ${chosen.includes(g)?'checked':''}> ${esc(g)}</label>`:
      `<div><strong>${esc(g)}</strong><button class="link-btn" data-rename="${i}">改名</button><button class="link-btn" data-remove="${i}">删除分组</button></div>`).join('')||'<p>还没有分组，请先新建。</p>'}</div>
    <div class="tag-entry"><input id="new-group" maxlength="32" placeholder="例如 周末重看"><button class="btn btn-outline btn-sm" id="add-group">新建分组</button></div>`,
    a?'<button class="btn btn-accent btn-sm" id="save-members">保存分组</button>':'');
  const selection=()=>$$('[data-member]:checked').map(b=>names[+b.dataset.member]);
  $('#add-group').onclick=async()=>{
    const name=$('#new-group').value.trim(),list=selection();
    await updateProfile({action:'createGroup',name});
    groupsDialog(a,[...list,name])
  };
  if(a)$('#save-members').onclick=async()=>{
    await updateProfile({action:'membership',id:a.id,groups:selection()});closeModal();showToast('已保存收藏分组')
  };
  for(const b of $$('[data-rename],[data-remove]'))b.onclick=()=>{
    const remove=b.hasAttribute('data-remove'),old=names[+(b.dataset.remove??b.dataset.rename)];
    modal(remove?'删除分组？':'修改分组名称',remove?`<p>删除「${esc(old)}」分组，保留全部收藏。</p>`:`<label class="workspace-field">分组名<input id="group-title" maxlength="32" value="${esc(old)}"></label>`,
      '<button class="btn btn-accent btn-sm" id="group-confirm">确认</button>');
    $('#group-confirm').onclick=async()=>{
      await updateProfile({action:remove?'deleteGroup':'renameGroup',old,name:$('#group-title')?.value});
      groupsDialog()
    }
  }
}
$('#tag-center').onclick=()=>tagCenter();
async function tagCenter(){
  if(scanBlocked()||busy)return;
  const {tags}=await job('tags',{action:'list'},'正在汇总标签…');
  modal('标签管理',`<div id="tag-home">
      <p>点击标签查看视频，选择色点即可保存颜色。</p>
      <form class="tag-entry" id="tag-form"><input id="tag-create" aria-label="新标签名称" placeholder="新标签名称" maxlength="32" autocomplete="off"><button class="btn btn-dark btn-sm" id="tag-add">${ic('plus')}新建标签</button></form>
      <div class="curate-list" id="tag-list"></div>
    </div><div id="tag-step" hidden></div><div id="tag-error" role="alert"></div>`);
  const root=$('#tag-home').closest('.lens-dialog');
  root.classList.add('tag-dialog');
  const title=$('h3',root),home=$('#tag-home'),step=$('#tag-step'),actions=$('.cm-actions',root);
  const list=$('#tag-list'),field=$('#tag-create'),error=$('#tag-error');
  const colors={default:['默认色','#80796e','#e7e2db'],...tagPalette};
  const colorOf=name=>current.preferences.colors[name]||'default';
  function row({name,count},i){
    return `<div class="tag-row">
      <button class="v-tag" style="${tagStyle(name)}" data-browse="${i}" title="${esc(name)}">${esc(name)}</button>
      <small>${count} 部</small>
      <div class="tag-swatches" role="group" aria-label="${esc(name)}的颜色">
        ${Object.entries(colors).map(([key,[label,value]])=>`<button style="--swatch:${value}" aria-pressed="${key===colorOf(name)}" data-color="${key}" title="${label}" aria-label="${label}">${ic('check')}</button>`).join('')}
      </div><button class="link-btn" data-retag="${i}">管理</button></div>`
  }
  list.innerHTML=tags.map(row).join('');
  function screen(heading,content='',buttons=''){
    error.textContent='';title.textContent=heading;
    home.hidden=!!content;step.hidden=!content;
    step.innerHTML=content;
    actions.innerHTML=buttons||'<button class="btn btn-ghost btn-sm" data-action="close-modal">关闭</button>';
    root.classList.toggle('tag-detail',!!content);
  }
  async function saveColor(tag,color){
    const result=await job('profile',{action:'tagColor',tag,color},'',true);
    current.preferences=result.preferences;
    for(const chip of $$('#video-tags [data-filter-tag]:not(.chosen),#library-grid .file-tags span')){
      if(chip.textContent===tag)chip.style.cssText=tagStyle(tag)
    }
  }
  $('#tag-form').onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    const tag=field.value.trim();
    if(!tag){error.textContent='请输入标签名称';return}
    if(tags.some(t=>t.name.toLowerCase()===tag.toLowerCase())){error.textContent='该标签已存在';return}
    try{
      await saveColor(tag,'orange');
      if(!root.isConnected)return;
      const item={name:tag,count:0};
      list.insertAdjacentHTML('afterbegin',row(item,tags.length));tags.push(item);
      list.scrollTop=0;field.value='';field.focus();error.textContent=''
    }catch(e){error.textContent=e.message}
  };
  list.onclick=async e=>{
    const b=e.target.closest('button');
    if(!b||busy)return;
    const container=b.closest('.tag-row');
    const item=tags[+$('[data-retag]',container).dataset.retag];
    if(b.hasAttribute('data-browse')){
      if(!item.count){error.textContent='请先在视频的「编辑」中添加此标签';return}
      closeModal();return refreshVideos({...freshLibrary(),tag:item.name})
    }
    if(b.hasAttribute('data-retag'))return edit(item.name,item.name);
    if(!b.dataset.color||b.getAttribute('aria-pressed')==='true')return;
    try{
      const y=list.scrollTop;
      await saveColor(item.name,b.dataset.color);
      if(!root.isConnected)return;
      for(const opt of $$('[data-color]',container))opt.setAttribute('aria-pressed',opt===b);
      $('[data-browse]',container).style.cssText=tagStyle(item.name);
      list.scrollTop=y;error.textContent='';b.focus({preventScroll:true})
    }catch(e){error.textContent=e.message}
  };
  function edit(old,value){
    screen('修改标签',`<p>将「${esc(old)}」改为已有标签会合并。留空可移除此标签。</p>
      <label class="workspace-field">新名称<input id="tag-target" value="${esc(value)}" maxlength="32" autocomplete="off"></label>`,
      '<button class="btn btn-ghost btn-sm" id="tag-back">返回</button><button class="btn btn-accent btn-sm" id="tag-modify">修改</button>');
    const input=$('#tag-target');
    input.focus();input.select();
    $('#tag-back').onclick=()=>screen('标签管理');
    $('#tag-modify').onclick=async()=>{
      if(busy)return;
      const name=input.value.trim();
      if(name===old){error.textContent='请修改标签名称后再保存';return}
      try{
        const plan=await job('tags',{action:'check',old,name},'正在核对影响范围…');
        if(!root.isConnected||!input.isConnected)return;
        if(!plan.count&&plan.skipped){error.textContent='没有可以修改的文件。'+plan.errors[0];return}
        const verb=!name?'移除':tags.some(t=>t.name!==old&&t.name.toLowerCase()===name.toLowerCase())?'合并':'修改';
        screen('确认'+verb+'标签？',`<div class="tag-confirm">
          <div class="tag-transition"><strong>${esc(old)}</strong>${ic('chevron-right')}<strong>${esc(name||'移除标签')}</strong></div>
          <p>${plan.count?'将修改 '+plan.count+' 个视频的实际文件名，保留视频内容。':'仅更新当前工作区的标签，不改动视频文件。'}${plan.skipped?'另有 '+plan.skipped+' 个文件将跳过。':''}</p></div>`,
          `<button class="btn btn-outline btn-sm" id="tag-cancel">取消</button><button class="btn btn-accent btn-sm" id="tag-apply">确认${verb}</button>`);
        $('#tag-cancel').onclick=()=>edit(old,name);
        $('#tag-cancel').focus();
        $('#tag-apply').onclick=async()=>{
          if(busy)return;
          try{
            const data=await job('tags',{action:'apply',old,name,token:plan.token,confirmed:true},'正在修改标签…');
            if(root.isConnected)closeModal();
            hits=[];state.search.searched=false;libraryFilter=freshLibrary();
            picks.selectedTags=[];picks.tagMatch='any';
            applySnapshot(data,null,true)
          }catch(e){if(root.isConnected)error.textContent=e.message;else fail(e)}
        }
      }catch(e){if(root.isConnected)error.textContent=e.message;else fail(e)}
    }
  }
}
// Request one preview frame at a time. Ignore replies for cards already left.
let hoverSession=null, hoverSeq=0;
function stopHover(){
  if(!hoverSession)return;
  clearTimeout(hoverSession.timer);
  hoverSession.layer.remove();
  hoverSession=null
}
function hoverReply(token,data){
  if(!token.startsWith('hover/'))return false;
  const h=hoverSession;
  if(h&&h.token===token){
    if(data){
      h.layer.style.backgroundColor='#23221f';
      paint(h.layer,data)
    }
    h.timer=setTimeout(h.next,780)
  }
  return true
}
for(const grid of [$('#library-grid'),$('#pick-grid'),$('#playback-grid')]){
  grid.addEventListener('mouseover',e=>{
    const cover=e.target.closest('.pick-cover');
    if(!cover||cover===hoverSession?.cover||!current?.preferences?.hover||state.modal||busy)return;
    stopHover();
    const duration=+cover.dataset.duration;
    if(!duration)return;
    const layer=document.createElement('span');
    layer.className='hover-layer';
    const h=hoverSession={cover,layer,index:0};
    h.next=()=>{
      if(hoverSession!==h)return;
      if(document.hidden||!cover.isConnected||!cover.closest('.view.active')||state.modal||busy||!current.preferences.hover)return stopHover();
      if(!layer.isConnected)cover.append(layer);
      h.token='hover/'+(++hoverSeq);
      bridge.fetch(h.token,cover.dataset.keyId,duration*[.12,.26,.42,.58,.72,.86][h.index++%6])
    };
    h.timer=setTimeout(h.next,420)
  });
  grid.addEventListener('mouseout',e=>{
    if(hoverSession&&!hoverSession.cover.contains(e.relatedTarget))stopHover()
  });
  grid.addEventListener('click',stopHover,true)
}
window.addEventListener('blur',stopHover);