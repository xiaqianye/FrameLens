"""Exercise the native desktop entry point with an isolated, empty video library."""
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
from PySide6.QtCore import QTimer
import framelens as fl

SCRIPT="""(async()=>{
  const sleep=t=>new Promise(resolve=>setTimeout(resolve,t));
  const wait=async fn=>{for(let i=0;i<140;i++){if(fn())return;await sleep(20)}throw Error(String(fn))};
  const issues=[];
  try{
    navigate('library');
    await wait(()=>!busy&&videoPage);
    $('#tag-center').click();
    await wait(()=>!busy&&$('#tag-create'));
    const input=$('#tag-create');
    input.value='科幻';$('#tag-add').click();
    await wait(()=>!busy&&$('[data-retag]'));
    const root=$('.lens-dialog');
    const field=$('#tag-create');
    field.value='保留草稿';
    const color=$('[data-color]');
    if(color?.tagName==='SELECT'){
      color.value='blue';color.dispatchEvent(new Event('change',{bubbles:true}))
    }else $('[data-color="blue"]').click();
    await wait(()=>!busy&&current.preferences.colors['科幻']==='blue');
    await sleep(150);
    if(!root.isConnected||$('.lens-dialog')!==root)issues.push('tag dialog remounted');
    if($('#tag-create')?.value!=='保留草稿')issues.push('draft lost');
    if(input!==$('#tag-create'))issues.push('input replaced');
    if(!issues.length){
      for(let i=0;i<12;i++){
        const shade=['green','rose','default','blue'][i%4];
        $('[data-color="'+shade+'"]').click();
        await wait(()=>!busy&&current.preferences.colors['科幻']===shade);
        if(!root.isConnected||field.value!=='保留草稿')throw Error('unstable color changes')
      }
      $('[data-color="rose"]').click();
      closeModal();await wait(()=>!busy);await sleep(100);
      if(state.modal||$('.tag-dialog'))issues.push('closed dialog reopened');
    }else closeModal();
    navigate('discover');await wait(()=>!busy&&picks.pages.length);
    if(!$('[data-choice="pick-group"]')?.disabled)issues.push('empty group popup active');
    if(!issues.length){
      for(const name of ['短片','收藏分组名称很长'.repeat(4)])await updateProfile({action:'createGroup',name})
    }
    for(const name of ['pick-group','pick-rating','pick-limit','library-group','library-rating','recent-days','result-sort']){
      if(name==='library-group'){navigate('library');await wait(()=>!busy)}
      if(name==='recent-days')navigate('settings');
      if(name==='result-sort')navigate('search');
      await sleep(50);
      const el=$('#'+name);
      if(el.tagName==='SELECT'&&el.getClientRects().length){issues.push(name+' native popup');continue}
      const button=$('[data-choice="'+name+'"]');
      if(!button){issues.push(name+' missing');continue}
      if(button.disabled)continue;
      button.scrollIntoView({block:'center',behavior:'instant'});await sleep(100);
      const before=$('.pick-controls').offsetHeight;
      button.click();await sleep(40);
      const list=$('.choice-menu');
      if(!list){issues.push(name+' cannot open');continue}
      const r=list.getBoundingClientRect();
      const opts=$$('[role=option]',list);
      const height=opts.reduce((n,e)=>n+e.offsetHeight,0);
      if(!opts.length||r.height>height+16||r.right>innerWidth||r.bottom>innerHeight||r.top<0||r.left<0||
         $('.pick-controls').offsetHeight!==before)issues.push(name+' popup overflow or excess space');
      list.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
      if($('.choice-menu'))issues.push(name+' Escape did not close');
      if(document.documentElement.scrollWidth>innerWidth+1)issues.push(name+' overflow');
      for(let i=0;i<6;i++){
        button.click();await sleep(10);
        const again=$('.choice-menu');
        if(!again||Math.abs(again.getBoundingClientRect().height-r.height)>1)throw Error(name+' reopen '+i+' expected height '+r.height+' actual '+again?.getBoundingClientRect()?.height+' trigger top '+button.getBoundingClientRect().top+' viewport '+innerHeight+' scroll '+scrollY);
        button.click()
      }
    }
    window.result=issues.length?'FAIL '+issues.join(', '):'OK '+innerWidth+' @'+devicePixelRatio
  }catch(e){window.result='FAIL '+e.stack}
})()"""

def run(temp):
    app=fl.QApplication([])
    fl.HOME=temp/'test'
    fl.HOME.mkdir()
    w=fl.Window()
    w.resize(int(sys.argv[1]) if len(sys.argv)>1 else 1200,740)
    def receive(value):
        if not value:
            QTimer.singleShot(60,poll)
            return
        print(value,flush=True)
        w.close()
        app.exit(0 if value.startswith('OK') else 1)
    def poll():w.page().runJavaScript('window.result',receive)
    def begin():
        w.page().runJavaScript(SCRIPT)
        QTimer.singleShot(150,poll)
    def ready():w.page().runJavaScript('!!window.ready',lambda ok:begin() if ok else QTimer.singleShot(60,ready))
    QTimer.singleShot(17000,lambda:app.exit(2))
    w.show()
    QTimer.singleShot(150,ready)
    return app.exec()

if __name__=='__main__':
    with TemporaryDirectory() as tmp:sys.exit(run(Path(tmp)))