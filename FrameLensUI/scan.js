/* A scan has its own event stream. Foreground requests retain their own cancel button. */
let scanTask=null;
const scanLockMessage='请先点「保存并停止」，完成后可继续扫描。';
function scanBlocked(){
  if(!scanTask)return false;
  showToast(scanLockMessage);
  return true
}
function paintScan(){
  const task=scanTask, saved=current?.resume;
  const bar=$('#scan-bar');
  if(!bar||!current)return;
  bar.hidden=!task&&!saved;
  document.body.classList.toggle('scan-visible',!bar.hidden);
  const paused=task?.phase==='paused',ending=['ending','publishing'].includes(task?.phase);
  const button=task?(paused?'继续扫描':'暂停扫描'):(saved?'继续扫描':'重新扫描');
  setText('#rescan-btn span',ending?'正在保存…':button);
  $('#rescan-btn').disabled=!!ending;
  if(bar.hidden)return;
  bar.classList.toggle('on-hold',!task||paused);
  const status=task?({paused:'扫描已暂停',ending:'正在保存进度',publishing:'正在更新素材库'}[task.phase]||'后台扫描'):'扫描未完成';
  const subtitle=task?(paused?(task.text||'准备扫描').replace(/^正在/,'').replace(/…$/,''):(task.text||'正在准备扫描…')):(saved.cached?'已缓存 '+saved.cached.toLocaleString()+' 项，将重新核对未变化的文件':'继续时将重新核对目录并复用已保存的索引');
  const progress=$('#scan-meter');
  if(task?.total){
    progress.max=task.total;progress.value=task.done;
    setText('#scan-numbers',task.done.toLocaleString()+' / '+task.total.toLocaleString())
  }else{
    progress.removeAttribute('value');setText('#scan-numbers','')
  }
  progress.hidden=!task;
  setText('#scan-label',status);
  setText('#scan-detail',subtitle);
  $('#scan-detail').title=subtitle;
  setText('#scan-hint',current.count?'当前使用上次完整索引':'首次建库完成后可检索和随机播放');
  $('#scan-toggle').textContent=button;
  $('#scan-toggle').hidden=!!ending;
  $('#scan-stop').hidden=!task||!!ending;
  $('#scan-folders').hidden=!!task;
}
async function controlScan(action){
  const task=scanTask;
  if(!task||task.phase==='ending'||task.phase==='publishing'||task.command)return;
  task.command=true;
  try{
    const ok=await bridge.scanCommand(action);
    if(ok&&task===scanTask&&task.phase!=='publishing'){
      task.phase=action==='pause'?'paused':action==='resume'?'running':'ending';
      paintScan()
    }
  }finally{task.command=false}
}
function beginScan(args){
  if(busy||scanTask){showToast('已有任务在进行中');return Promise.resolve(false)}
  return new Promise(resolve=>{
    scanTask={resolve,phase:'running',done:0,total:0};
    paintScan();
    if(!current.count)renderDetail();
    bridge.startScan(JSON.stringify(args))
  })
}
function scanOrResume(){
  if(scanTask)return controlScan(scanTask.phase==='paused'?'resume':'pause');
  return current.selection.roots.length?scanNow(current.selection.roots,current.selection.vault):foldersDialog()
}
function finishScan(result){
  if(!scanTask)return;
  if(busy){setTimeout(()=>finishScan(result),60);return}
  const task=scanTask;
  scanTask=null;
  try{
    if(result.value){
      applySnapshot(result.value,null,true);
    }else{
      if(result.selection)current.selection=result.selection;
      current.resume=result.resume||null;
      current.driveHints=result.driveHints||{};
      if(!current.count)renderDetail();
      if(result.stopped)showToast('扫描进度已保存，点击「继续扫描」即可接着处理。');
      else if(!state.modal&&state.view==='review')foldersDialog([],result.error);
      else fail(result.error)
    }
  }finally{
    paintScan();
    task.resolve(!!result.value)
  }
}
function bindScan(){
  $('.topbar').insertAdjacentHTML('afterend',`<section id="scan-bar" hidden aria-label="后台扫描进度">
    <div class="scan-caption"><strong id="scan-label" role="status"></strong><span id="scan-hint"></span></div>
    <div class="scan-data"><div><span id="scan-detail"></span><span id="scan-numbers"></span></div><progress id="scan-meter" aria-label="当前扫描进度"></progress></div>
    <div class="scan-actions">
      <button class="btn btn-sm btn-outline" id="scan-folders">修改目录</button>
      <button class="btn btn-sm btn-dark" id="scan-toggle">暂停扫描</button>
      <button class="btn btn-sm btn-ghost" id="scan-stop" title="保存已完成的文件，稍后可继续扫描">保存并停止</button>
    </div></section>`);
  $('#scan-toggle').onclick=scanOrResume;
  $('#scan-stop').onclick=()=>controlScan('stop');
  $('#scan-folders').onclick=()=>foldersDialog();
  bridge.scanProgress.connect((text,i,n)=>{
    if(!scanTask)return;
    if(text==='正在同步操作结果…')scanTask.phase='publishing';
    Object.assign(scanTask,{text,done:i,total:n});
    paintScan()
  });
  bridge.scanReply.connect(raw=>finishScan(JSON.parse(raw)))
}

function scanReport(){
  const t=current.config.scanStats;
  if(!t)return;
  modal('上次扫描统计',`<p>${esc(current.config.lastScan)} · 共 ${t.total.toLocaleString()} 项 · ${t.workers} 路并行</p>
    <div class="scan-grid">${[['新增',t.added],['修改',t.modified],['移动或改名',t.moved],['移出索引',t.removed],['复用特征',t.reused],['异常',t.errors]].map(([key,value])=>`<div>${key}<strong>${value.toLocaleString()}</strong></div>`).join('')}</div>
    <p>视频解码 · GPU ${t.gpu} 个（含 NVDEC ${t.nvidia} 个） · CPU ${t.cpu} 个<br>硬解回退 ${t.fallback} 个 · 扫描与提取用时 ${t.seconds.toLocaleString()} 秒</p>
    <p>复用包含已完成的缓存和 ${t.shared} 个内容一致的文件，可能与新增或移动数量重叠。移出索引指已删除或不在扫描范围内的记录。原件不会被删除。</p>`,
    primary('打开数据目录',"bridge.reveal('')",'outline'))
}
