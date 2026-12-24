/* Render choices inside the WebEngine page, outside clipped panels and modal scroll areas.
   The hidden select remains the data source for existing form handlers. */
let openChoice=null;
function closeChoice(refocus=false){
  if(!openChoice)return;
  const {menu,button}=openChoice;
  openChoice=null;
  menu.remove();
  button.setAttribute('aria-expanded','false');
  button.removeAttribute('aria-controls');
  if(refocus&&button.isConnected)button.focus({preventScroll:true})
}
function syncChoice(select){
  if(!select)return;
  if(!select.id)select.id='pair-version';
  let button=select.nextElementSibling;
  if(!button?.classList.contains('choice-trigger')){
    button=document.createElement('button');
    button.type='button';button.className='choice-trigger';
    button.dataset.choice=select.id;
    button.setAttribute('aria-haspopup','listbox');
    button.setAttribute('aria-expanded','false');
    button.innerHTML=`<span></span>${ic('chevron-down')}`;
    select.hidden=true;
    select.after(button);
    button.onclick=()=>openChoice?.button===button?closeChoice(true):showChoice(select,button);
    button.onkeydown=e=>{
      if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();showChoice(select,button)}
    };
    select.addEventListener('change',()=>syncChoice(select))
  }
  const label=select.selectedOptions[0]?.textContent||'暂无选项';
  const title=select.getAttribute('aria-label')||'选择';
  button.firstElementChild.textContent=label;
  button.disabled=select.disabled||select.options.length<=1;
  button.title=button.disabled&&select.id.endsWith('-group')?'尚未创建收藏分组':label;
  button.setAttribute('aria-label',title+'，'+label);
  if(openChoice?.button===button)closeChoice()
}
function showChoice(select,button){
  closeChoice();
  if(button.disabled||busy)return;
  const menu=document.createElement('div');
  menu.className='choice-menu';menu.id='active-choice';menu.setAttribute('role','listbox');
  menu.setAttribute('aria-label',select.getAttribute('aria-label')||'选项');
  menu.innerHTML=Array.from(select.options,(opt,i)=>`<button type="button" tabindex="-1" role="option" aria-selected="${opt.selected}" data-index="${i}" ${opt.disabled?'disabled':''}><span>${esc(opt.textContent)}</span>${ic('check')}</button>`).join('');
  document.body.append(menu);
  openChoice={button,menu,anchor:button.getBoundingClientRect()};
  button.setAttribute('aria-expanded','true');button.setAttribute('aria-controls',menu.id);
  const box=openChoice.anchor,margin=8,gap=5;
  const below=innerHeight-box.bottom-gap-margin,above=box.top-gap-margin;
  menu.style.minWidth=Math.min(box.width,innerWidth-2*margin)+'px';
  const up=menu.offsetHeight>below&&above>below;
  menu.style.maxHeight=Math.min(288,up?above:below)+'px';
  menu.style.left=Math.max(margin,Math.min(box.left,innerWidth-menu.offsetWidth-margin))+'px';
  menu.style.top=(up?box.top-gap-menu.offsetHeight:box.bottom+gap)+'px';
  const rows=$$('[role=option]:enabled',menu);
  const focus=row=>{
    if(!row)return;
    row.focus({preventScroll:true});
    if(row.offsetTop<menu.scrollTop)menu.scrollTop=row.offsetTop-4;
    if(row.offsetTop+row.offsetHeight>menu.scrollTop+menu.clientHeight)
      menu.scrollTop=row.offsetTop+row.offsetHeight-menu.clientHeight+4
  };
  focus(rows.find(row=>row.getAttribute('aria-selected')==='true')||rows[0]);
  menu.onclick=e=>{
    const row=e.target.closest('[role=option]');
    if(!row||row.disabled)return;
    closeChoice(true);
    if(select.selectedIndex!==+row.dataset.index){
      select.selectedIndex=+row.dataset.index;
      select.dispatchEvent(new Event('change',{bubbles:true}))
    }
  };
  menu.onkeydown=e=>{
    const i=rows.indexOf(document.activeElement);
    if(e.key==='Tab'){closeChoice(true);return}
    const next={ArrowDown:(i+1)%rows.length,ArrowUp:(i+rows.length-1)%rows.length,Home:0,End:rows.length-1}[e.key];
    if(next!==undefined){e.preventDefault();focus(rows[next])}
  }
}
document.addEventListener('pointerdown',e=>{
  if(openChoice&&!openChoice.menu.contains(e.target)&&!openChoice.button.contains(e.target))closeChoice()
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&openChoice){e.preventDefault();e.stopImmediatePropagation();closeChoice(true)}
},true);
document.addEventListener('scroll',e=>{
  if(!openChoice||e.target===openChoice.menu)return;
  // Qt may deliver a prior scroll event after opening. Only dismiss when the anchor moved.
  const {anchor,button}=openChoice;
  const box=button.getBoundingClientRect();
  if(!button.isConnected||Math.abs(box.top-anchor.top)>.5||Math.abs(box.left-anchor.left)>.5)closeChoice()
},true);
window.addEventListener('resize',()=>closeChoice());
window.addEventListener('blur',()=>closeChoice());