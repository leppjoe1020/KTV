// 四小時、60 首、8 支手機。瀏覽器時鐘用 Playwright 快轉（4 小時壓成幾分鐘），YouTube 是替身，連線走自架替身
const {chromium}=require('/opt/npm-tools/node_modules/playwright'),serve=require('./serve.js'),mk=require('./broker.js'),mr=require('./relay.js'),fs=require('fs');
const w=t=>new Promise(r=>setTimeout(r,t)),PORT=8300,BASE=`http://127.0.0.1:${PORT}/repo/`,HOURS=+(process.argv[2]||4),STEP=5000;
const YT=fs.readFileSync(__dirname+'/faults.js','utf8').match(/const YT=`([\s\S]*?)`;\n/)[1].replace('this.t+=.1','this.t+=.5').replace('},100)}set(s)','},500)}set(s)');if(!YT.includes('},500)}set'))throw 1;
let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff,vid=n=>('SOAK'+String(n).padStart(7,'0'));
(async()=>{await serve('/home/claude/work13/',PORT);const B=await mk([9501,9502]),R=await mr([9601]);const brokers=['ws://127.0.0.1:9501/mqtt','ws://127.0.0.1:9502/mqtt','ws://127.0.0.1:9601'];
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--js-flags=--expose-gc']});
const T0=new Date('2026-12-31T20:20:00').getTime(),errs=[];const mkc=async o=>{const c=await br.newContext({serviceWorkers:'block',...o});await c.route(/googleapis|gstatic|ytimg|accounts\.google/,r=>r.abort());await c.route('**/iframe_api',r=>r.fulfill({contentType:'text/javascript',body:YT}));await c.route('**/generate_204*',r=>r.fulfill({status:204,body:''}));
  await c.route('**/oembed*',r=>r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify({title:'測試影片 '+decodeURIComponent(r.request().url()).slice(-7)})}));
  await c.addInitScript(b=>{localStorage.setItem('ktv.brokers',JSON.stringify(b));window.__ytDur=240},brokers);await c.clock.install({time:T0});return c};
const A=await mkc({viewport:{width:1280,height:800}}),P=await A.newPage();P.on('pageerror',e=>errs.push('台 '+e));await P.goto(BASE+'ktv.html');await P.evaluate(()=>localStorage.setItem('ktv.phone','true'));await P.reload();
const C=[A],run=async ms=>{for(let t=0;t<ms;t+=1000){await Promise.all(C.map(c=>c.clock.runFor(1000)));await w(12)}};await run(3000);
const[V]=await Promise.all([A.waitForEvent('page'),P.click('#openScreen')]);V.on('pageerror',e=>errs.push('視 '+e));await V.waitForLoadState();await run(2000);if(await V.isVisible('#unlock'))await V.click('#unlock');await run(2000);
const key=await P.evaluate(()=>JSON.parse(localStorage['ktv.room'])),M=[];for(let i=0;i<8;i++){const c=await mkc({viewport:{width:390,height:800}});C.push(c);const m=await c.newPage();m.on('pageerror',e=>errs.push('手機 '+e));await m.goto(BASE+'m.html#'+key);await m.fill('#nm','家人'+(i+1));await m.click('#ask button');M.push(m)}await run(5000);
const cdp=async p=>{const s=await p.context().newCDPSession(p);await s.send('Performance.enable');await s.send('HeapProfiler.enable');return async()=>{await s.send('HeapProfiler.collectGarbage');await s.send('HeapProfiler.collectGarbage');const m=Object.fromEntries((await s.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));return{mb:+(m.JSHeapUsedSize/1048576).toFixed(2),nodes:m.Nodes,lis:m.JSEventListeners,task:m.TaskDuration}}};
const mP=await cdp(P),mV=await cdp(V),mM=await cdp(M[0]);let n=0,adds=0,other=0,last='',played=new Set(),nye=0,stuck=0,maxStuck=0;const rows=[],add=async i=>{const m=M[i%8],id=vid(++n);adds++;await m.evaluate(id=>{document.querySelector('[data-p=add]').click();const q=document.getElementById('q');q.value='https://youtu.be/'+id;q.dispatchEvent(new Event('input'));document.querySelector('#songs [data-y]').click()},id)};
for(let i=0;i<4;i++){await add(i);await run(2000)}
const total=HOURS*3600e3,t0=Date.now();let fake=0,next=0,pt=-1;
while(fake<total){await Promise.all(C.map(c=>c.clock.runFor(STEP)));fake+=STEP;await w(8);
  if(rnd()<.05){const m=M[rnd()*8|0];other++;await m.evaluate(k=>{const b=document.querySelector(k);b&&b.click()},rnd()<.6?'[data-e="🎉"]':'[data-x=clap]')}
  if(fake%15000===0){const s=await V.evaluate(()=>({id:__yt.id,t:__yt.t,s:__yt.s,sc:ktvDebug.ST.scoring,ny:document.getElementById('ny').textContent}));if(s.id!==last){last=s.id;played.add(s.id)}if(/新年快樂/.test(s.ny))nye=1;if(s.t===pt){stuck+=15}else stuck=0;maxStuck=Math.max(maxStuck,stuck);pt=s.t;
    const q=await P.evaluate(()=>ktvDebug.con.queue.length);if(q<4&&n<400)await add(rnd()*8|0)}
  if(fake>=next){next+=20*60e3;const a=await mP(),v=await mV(),m=await mM();
    const lat=[];for(let i=0;i<5;i++){const x=M[i],t=performance.now();await x.evaluate(()=>{const o=document.getElementById('toast');o.textContent='';document.querySelector('[data-c=vol][data-d="1"]').click()});for(let k=0;k<200;k++){if(await x.evaluate(()=>/音量/.test(document.getElementById('toast').textContent)))break;await w(2)}lat.push(performance.now()-t)}
    lat.sort((a,b)=>a-b);const ls=await P.evaluate(()=>Object.keys(localStorage).reduce((s,k)=>s+localStorage[k].length,0));
    rows.push({h:+(fake/3600e3).toFixed(2),console:a,tv:v,phone:m,lat:Math.round(lat[2]),songs:played.size,ls});console.log(`${(fake/3600e3).toFixed(2)}h 點歌台 ${a.mb}MB/${a.nodes}節點/${a.lis}監聽 電視 ${v.mb}MB/${v.nodes} 手機 ${m.mb}MB/${m.nodes} 指令來回 ${Math.round(lat[2])}ms 已唱 ${played.size} 存檔 ${(ls/1024).toFixed(0)}KB  (${((Date.now()-t0)/1000).toFixed(0)}s)`)}
}
const s=await P.evaluate(()=>({now:!!ktvDebug.con.now,q:ktvDebug.con.queue.length,h:JSON.parse(localStorage['ktv.hist']).length}));
console.log(JSON.stringify({hours:HOURS,played:played.size,adds,other,maxStuck,nye,errs:errs.slice(0,5),end:s}));fs.writeFileSync(__dirname+'/soak.json',JSON.stringify({rows,played:played.size,adds,other,maxStuck,nye,errs},null,1));
const f=rows[1]||rows[0],l=rows.at(-1),ok=played.size>=Math.floor(HOURS*14.5)&&errs.length===0&&l.console.mb<f.console.mb*1.6+2&&l.tv.mb<f.tv.mb*1.6+2&&l.phone.mb<f.phone.mb*1.6+2&&l.tv.nodes<f.tv.nodes*1.5+200&&maxStuck<=30;console.log(ok?'通過':'失敗');await br.close();process.exit(ok?0:1)})().catch(e=>{console.log('CRASH',e);process.exit(2)});
