const {chromium}=require('playwright');
const {pathToFileURL}=require('url');
const path=require('path'), assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',args:['--disable-background-networking','--no-first-run']});
 try{
 const p=await browser.newPage({reducedMotion:'reduce'});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(path.resolve('FrameLensUI/index.html')).href);
 for(const [width,height] of [[1440,900],[1280,800],[1024,768],[390,844]]){
   await p.setViewportSize({width,height});
   for(const v of ['review','search','queue','trash','settings']){
     await p.evaluate(v=>navigate(v),v);
     const dims=await p.evaluate(()=>[document.documentElement.scrollWidth,document.querySelector('.detail-foot').getBoundingClientRect().bottom,document.querySelector('.detail-scroll').scrollHeight-document.querySelector('.detail-scroll').clientHeight]);
     if(v==='review'){console.log(width,dims);await p.screenshot({path:'测试数据/demo'+width+'.png'})}
     assert.ok(dims[0]<=width,'overflow '+v+width);
   }
 }
 await p.setViewportSize({width:1440,height:900});
 await p.evaluate(()=>navigate('review'));
 console.log(await p.locator('#review-metrics').innerText());
 const read=()=>p.evaluate(()=>[pendingGroups().length,state.queue.length,state.trash.length]);
 const initial=await read();assert.equal(initial[0],10);
 await p.locator('.gcheck').first().click();await p.locator('.gcheck').nth(1).click();
 await p.click('[data-action=confirm-batch]');await p.click('[data-action=confirm-cleanup]');
 await p.waitForTimeout(900);
 assert.equal((await read())[0],8);
 await p.click('.toast-undo');assert.deepEqual(await read(),initial);
 await p.click('[data-view=search]');await p.click('[data-mode=photo]');
 await p.waitForTimeout(900);
 assert.equal(await p.evaluate(()=>state.search.scope==='image'&&computeSearch().all.every(r=>r.type==='image')),true);
 await p.click('[data-mode=clip]');
 await p.waitForTimeout(880);
 assert.equal(await p.evaluate(()=>computeSearch().all.length),5);
 await p.evaluate(()=>{let r=document.querySelector('#threshold-range');r.value=90;r.dispatchEvent(new Event('input'))});
 assert.equal(await p.evaluate(()=>computeSearch().all.length),2);
 await p.evaluate(()=>resetSearchFilters(false));await p.click('[data-scope=video]');
 assert.equal(await p.evaluate(()=>computeSearch().all.length),4);
 await p.click('.tm-play');await p.click('.pm-play');await p.keyboard.press('Escape');
 await p.keyboard.press('Control+k');await p.keyboard.type('queue');await p.keyboard.press('Enter');
 assert.equal(await p.evaluate(()=>state.view),'queue');
 assert.deepEqual(errors,[]);console.log('WEB PASS')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
