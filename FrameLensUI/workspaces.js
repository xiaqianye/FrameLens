/* The pending directory selection is separate from the last complete catalog. */
function workspaceLabel(){
  const {active,names}=current.workspace;
  return names[active]
}
function updateWorkspaceName(){
  const name=workspaceLabel();
  setText('.ws-text strong',name);
  setText('.ws-avatar',Array.from(name)[0]);
  setText('.crumbs span',name);
  $('#workspace-btn').title=name+' · 切换或管理工作区';
  $('#workspace-btn').setAttribute('aria-label','管理工作区 '+name);
  document.title='帧析 · '+name
}
function clearWorkspaceState(){
  $('#toast-root').replaceChildren();
  for(const key of Object.keys(assets))delete assets[key];
  paletteAssets=[];paletteSeq++;
  source=null;historyList=[];hits=[];
  Object.assign(state.search,{mode:'image',scope:'all',hideSelf:false,searched:false,loading:false,history:[],duration:0});
  Object.assign(state.review,{filter:'all',query:'',activeGroupId:null,groupChecks:new Set()});
  state.view='review';
  decisions={};
  ++frameId
}
async function activateSpace(op,args){
  const labels={switchSpace:'正在切换工作区…',createSpace:'正在创建工作区…',importIndex:'正在验证索引包…'};
  const data=await job(op,args,labels[op]);
  closeModal();
  applySnapshot(data);
  if(op==='createSpace')foldersDialog()
}
function workspacesDialog(){
  if(scanBlocked())return;
  const {active,names}=current.workspace;
  modal('本地工作区',`<p>每个工作区单独保存扫描目录、隔离位置、索引、审核进度和处理记录。</p>
    <div class="space-list">${Object.entries(names).map(([id,name])=>`
      <div class="space-row ${id===active?'chosen':''}">
        ${ic('folder')}<strong title="${esc(name)}">${esc(name)}</strong>
        ${id===active?'<span>当前使用</span><button class="link-btn" id="rename-space">改名</button>':
        `<button class="btn btn-outline btn-sm" data-space="${esc(id)}">切换</button>`}
      </div>`).join('')}</div>
    <div class="space-tools"><button class="btn btn-accent btn-sm" id="create-space">${ic('plus')}新建工作区</button>
    <button class="btn btn-outline btn-sm" id="manage-folders">${ic('folder')}扫描目录与隔离位置</button></div>
    <div class="index-tools"><strong>索引迁移</strong>
      <p>导出当前工作区上次成功建立的索引、目录和规则。索引包含原始路径，不含媒体原件、审核选择或隔离记录。导入时自动新建工作区。</p>
      <label class="portable-option"><input id="include-personal" type="checkbox" checked> 同时迁移收藏及分组、评分、播放记录、标签颜色和观看设置</label>
      <div class="space-tools"><button class="btn btn-outline btn-sm" id="load-index">导入索引</button>
      <button class="btn btn-outline btn-sm" id="save-index" ${current.count?'':'disabled'}>导出索引 · ${current.count.toLocaleString()} 项</button></div>
    </div>`,primary('打开数据目录',"bridge.reveal('')",'ghost'));
  $('#manage-folders').onclick=()=>foldersDialog();
  $('#create-space').onclick=()=>nameDialog('createSpace');
  $('#rename-space').onclick=()=>nameDialog('renameSpace',workspaceLabel());
  $$('[data-space]').forEach(btn=>btn.onclick=()=>activateSpace('switchSpace',{id:btn.dataset.space}));
  $('#load-index').onclick=async()=>{
    const path=await bridge.dialog('importIndex');
    if(path)nameDialog('importIndex',path.split(/[\\/]/).pop().replace(/\.flindex$/i,'').slice(0,40),path)
  };
  $('#save-index').onclick=async()=>{
    const path=await bridge.dialog('exportIndex');
    if(!path)return;
    const n=await job('exportIndex',{includePersonal:$('#include-personal').checked},'正在导出索引…');
    showToast('已导出 '+n.toLocaleString()+' 项到 '+esc(path),{duration:8000})
  }
}
function nameDialog(op,value='',path=''){
  const title={createSpace:'新建工作区',renameSpace:'重命名工作区',importIndex:'导入索引到新工作区'}[op];
  modal(title,`<p>${path?'请确认索引来自可信来源。导入后沿用原文件路径，换盘符时请重新设置扫描目录。':'工作区名称仅在本机显示，原始文件和目录不会改名。'}</p>
    ${path?`<div class="archive-name">${esc(path)}</div>`:''}
    <label class="workspace-field">工作区名称<input id="space-name" autocomplete="off" maxlength="40" placeholder="例如 旅行视频" value="${esc(value)}"></label>`,
    primary('返回','workspacesDialog()','outline')+`<button class="btn btn-accent btn-sm" id="space-confirm">${op==='importIndex'?'确认导入':op==='renameSpace'?'保存名称':'创建并切换'}</button>`);
  const input=$('#space-name'),submit=$('#space-confirm');
  input.focus();input.select();
  input.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'){e.preventDefault();submit.click()}};
  submit.onclick=async()=>{
    if(busy)return;
    const name=input.value.trim();
    if(!name){input.focus();return showToast('请输入工作区名称')}
    if(op==='renameSpace'){
      current.workspace=await job(op,{name},'正在保存名称…');
      updateWorkspaceName();workspacesDialog()
    }else await activateSpace(op,{name})
  }
}

function foldersDialog(extra=[],error=''){
  if(scanBlocked())return;
  const draft=current.selection;
  const roots=[...new Set([...draft.roots,...extra])];
  let vault=draft.vault;
  const safe=new Set(draft.protected||[]),relink=new Set();
  let hints=current.driveHints||{};
  function replaceRoot(i,path){
    if(!path)return;
    const prev=roots[i];
    if(roots.some((r,k)=>i!==k&&r.toLowerCase().replaceAll('/','\\')===path.toLowerCase().replaceAll('/','\\'))){
      return showToast('目录已在扫描列表中')
    }
    if(safe.delete(prev))safe.add(path);
    relink.delete(prev);relink.add(path);
    roots[i]=path;error='';draw()
  }
  function rootRow(r,i){
    const h=hints[r];
    const note=relink.has(r)?'<small>待关联 · 更新时将核对文件内容</small>':h?
      '<small class="drive-warn">'+(h.changed?'原盘符已被其他磁盘占用':'目录暂不可用')+
      (h.paths.length?(h.known?' · 找到原磁盘':' · 请核对同名目录'):'')+'</small>'+
      h.paths.map((p,j)=>`<button class="link-btn drive-match" data-match="${i}" data-index="${j}">关联到 ${esc(p)}</button>`).join(''):'';
    return `<div title="${esc(r)}">${ic('folder')}<span>${esc(r)}${note}</span><button class="link-btn" data-relink="${i}">重新关联</button><button class="link-btn" data-safe="${i}">${safe.has(r)?"🔒 已保护":"设为保护"}</button><button class="icon-btn" data-remove="${i}" aria-label="移出列表">${ic('x')}</button></div>`
  }
  function draw(){
    modal('扫描目录与隔离位置',`<div class="folder-space"><strong>${esc(workspaceLabel())}</strong><button class="link-btn" id="manage-spaces">管理工作区</button></div>
      ${error?`<div class="scan-error" role="alert">${esc(error)}</div>`:''}
      <p>扫描包含子文件夹，自动跳过隔离区。受保护目录只参与比对，不能隔离。</p>
      <div class="roots">${roots.map(rootRow).join('')||'还没有扫描目录'}</div>
      <div class="space-tools"><button class="btn btn-outline btn-sm" id="add-root">${ic('plus')}添加文件夹</button>
      ${roots.length?'<button class="link-btn" id="drive-refresh">检测盘符变化</button>':''}</div>
      <p>统一隔离位置</p><div class="roots"><div><span title="${esc(vault)}">${esc(vault||'首次隔离前选择')}</span><button class="link-btn" id="pick-vault">选择目录</button></div></div>
      <p>更新后仅保留列表内的索引。移动或改名的文件会先核对内容，再复用画面特征。重新关联不会移动原件或更改隔离记录。</p>`,
      (state.review.ignored.size?primary('取消全部忽略','resetIgnored()','outline'):'')+primary('打开数据目录',"bridge.reveal('')",'outline')+
      '<button class="btn btn-outline btn-sm" id="save-folders">仅保存</button><button class="btn btn-accent btn-sm" id="scan-now">更新索引</button>');
    if($('#drive-refresh'))$('#drive-refresh').onclick=async()=>{
      hints=await job('findRoots',{roots},'正在核对磁盘和目录…');
      draw();if(!Object.keys(hints).length)showToast('扫描目录均可访问')
    };
    $$('[data-relink]').forEach(b=>b.onclick=async()=>replaceRoot(+b.dataset.relink,await bridge.dialog('dir')));
    $$('.drive-match[data-match]').forEach(b=>b.onclick=()=>replaceRoot(+b.dataset.match,hints[roots[+b.dataset.match]].paths[+b.dataset.index]));
    $('#add-root').onclick=async()=>{const p=await bridge.dialog('dir');if(p&&!roots.includes(p)){roots.push(p);error=''}draw()};
    $('#pick-vault').onclick=async()=>{vault=await bridge.dialog('dir')||vault;draw()};
    $$('[data-safe]').forEach(b=>b.onclick=()=>{const r=roots[+b.dataset.safe];if(safe.has(r))safe.delete(r);else safe.add(r);draw()});
    $$('[data-remove]').forEach(b=>b.onclick=()=>{safe.delete(roots[+b.dataset.remove]);roots.splice(+b.dataset.remove,1);error='';draw()});
    $('#manage-spaces').onclick=()=>workspacesDialog();
    $('#save-folders').onclick=async()=>{
      const previous=current.selection;
      current.selection=await job('selection',{roots,vault,protected:[...safe],relink:[...relink]},'正在保存目录…');
      current.driveHints={};
      if(JSON.stringify(previous.roots)!==JSON.stringify(current.selection.roots)){current.resume=null;paintScan()}
      closeModal();showToast('已保存选择，更新索引后应用扫描范围和保护设置')
    };
    $('#scan-now').onclick=()=>{closeModal();scanNow(roots,vault,[...safe],[...relink])}
  }
  draw()
}
async function scanNow(roots,vault,safe=current.selection.protected||[],relink=[]){
  return beginScan({roots,vault,protected:safe,relink})
}
rescan=scanOrResume;
