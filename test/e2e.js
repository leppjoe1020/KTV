const {chromium}=require('/opt/npm-tools/node_modules/playwright'),serve=require('./serve.js'),mk=require('./broker.js'),fs=require('fs');
let ok=0,bad=0;const T=(n,c,x='')=>{c?ok++:bad++;console.log(c?'  ok ':'FAIL ',n,x)};const w=t=>new Promise(r=>setTimeout(r,t));
(async()=>{
const srv=await serve('/home/claude/work08/',8100),B=await mk([9101,9102]);const base='http://127.0.0.1:8100/repo/';
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
const A=await br.newContext({viewport:{width:1280,height:800},permissions:['microphone','clipboard-read','clipboard-write']});
await A.route(/youtube|googleapis|gstatic|ytimg/,r=>r.abort());
await A.addInitScript(()=>{
  localStorage.setItem('ktv.brokers',JSON.stringify(['ws://127.0.0.1:9101/mqtt','ws://127.0.0.1:9102/mqtt']));
  // 替身麥克風：影片開始播時才放對應的合成歌聲＋從喇叭漏進來的一點音樂
  const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.__gum=[];
  navigator.mediaDevices.getUserMedia=async c=>{window.__gum.push(JSON.stringify(c));if(window.__micMode==='deny')throw new DOMException('x','NotAllowedError');if(!window.__micMode)return real(c);
    const a=window.__ma=window.__ma||new AudioContext(),d=a.createMediaStreamDestination();window.__md=d;const n=a.createConstantSource();n.offset.value=0;n.connect(d);n.start();
    if(window.__micMode==='tone'){const o=a.createOscillator(),g=a.createGain();g.gain.value=.25;o.frequency.value=220;o.connect(g).connect(d);o.start()}
    return d.stream};
  addEventListener('DOMContentLoaded',()=>{const v=document.getElementById('lv');v&&v.addEventListener('playing',async()=>{const u=window.__voice;if(!u||!window.__md)return;window.__voice=null;const a=window.__ma;const t0=performance.now(),p0=v.currentTime;const b=await a.decodeAudioData(await(await fetch(u)).arrayBuffer());const s=a.createBufferSource();s.buffer=b;s.connect(window.__md);s.start(0,p0+(performance.now()-t0)/1000)})})});
const errs=[];const P=await A.newPage();P.on('pageerror',e=>errs.push(String(e)));P.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED|Failed to load|WebSocket connection/.test(m.text()))errs.push(m.text())});
// 舊版資料：升級後要讀得到
await P.goto(base+'ktv-classic.html');
await P.evaluate(async files=>{
  localStorage.setItem('ktv.lib',JSON.stringify([{kind:'yt',id:'abcdefghijk',title:'舊歌本裡的歌',artist:'某人',added:1}]));
  localStorage.setItem('ktv.queue',JSON.stringify([{uid:'old1',kind:'yt',id:'ABCDEFGHIJK',title:'舊排隊歌',artist:''}]));
  localStorage.setItem('ktv.hist',JSON.stringify([{kind:'yt',id:'abcdefghijk',title:'舊歌本裡的歌',artist:'某人',at:Date.now()-864e5}]));
  localStorage.setItem('ktv.now','null');localStorage.setItem('ktv.key',JSON.stringify(''));localStorage.setItem('ktv.vol','70');
  const root=await(await navigator.storage.getDirectory()).getDirectoryHandle('songs',{create:true});
  for(const f of files){const h=await root.getFileHandle(f,{create:true}),s=await h.createWritable();await s.write(await(await fetch('/lab/media/'+encodeURIComponent(f))).blob());await s.close()}
  await new Promise(r=>{const q=indexedDB.open('joe-ktv',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>{const t=q.result.transaction('kv','readwrite');t.objectStore('kv').put(root,'dir');t.oncomplete=r}})
},['合成樂團 - 測試一號.mp4','練唱小隊 - 測試二號.mp4']);
await P.goto(base+'ktv.html');await w(1500);
T('舊排隊、歌本、紀錄、音量讀得到',await P.evaluate(()=>document.getElementById('qn').textContent==='1'&&document.getElementById('lib').textContent.includes('舊歌本裡的歌')&&document.getElementById('hist').textContent.includes('舊歌本')&&document.getElementById('vol').value==='70'));
await P.screenshot({path:'shot/console-start.png'});
await P.click('[data-t=queue]');await P.click('#queue button[data-a=del]');
await P.click('[data-t=local]');await w(300);
T('歌庫掃描到 2 首',(await P.locator('#loc .it').count())===2);
// 播本機歌、升 Key
await P.click('#loc .it >> nth=0 >> button[data-a=add]');await w(2500);
T('本機歌播放中',await P.evaluate(()=>{const v=document.getElementById('lv');return !v.paused&&v.currentTime>1}));
await P.keyboard.press('ArrowUp');await P.keyboard.press('ArrowUp');await w(1800);
T('升 Key 引擎啟動',await P.evaluate(()=>ktvDebug.KA.stState==='ok'&&ktvDebug.KA.key===2),await P.evaluate(()=>ktvDebug.KA.stState+' lat='+ktvDebug.KA.lat));
T('畫面顯示升 2',(await P.textContent('#kNow'))==='升 2');
// 變調後真的有聲音、原音已淡出
const lev=await P.evaluate(async()=>{const K=ktvDebug.KA,a=K.a,m=n=>{const x=a.createAnalyser();x.fftSize=8192;n.connect(x);return x},w1=m(K.g.wet),d1=m(K.g.dry);await new Promise(r=>setTimeout(r,700));const e=x=>{const b=new Float32Array(8192);x.getFloatTimeDomainData(b);return Math.sqrt(b.reduce((s,v)=>s+v*v,0)/8192)};return[e(w1),e(d1),a.state]});
T('變調聲有輸出、原音關閉',lev[0]>.005&&lev[1]<.0005,JSON.stringify(lev));
await P.keyboard.press('0');await w(500);T('回原 Key',await P.evaluate(()=>ktvDebug.KA.g.dry.gain.value>.95&&ktvDebug.KA.g.wet.gain.value<.05));
for(const n of['左','右','去人聲','原始']){await P.keyboard.press('v');await w(120)}T('聲道四段循環',(await P.textContent('#bChan')).includes('原始'));
await P.screenshot({path:'shot/console-play.png'});
// 手機
await P.click('#openPhone');await w(1500);const url=await P.evaluate(()=>{navigator.clipboard.writeText('');document.getElementById('phoneCopy').click();return new Promise(r=>setTimeout(async()=>r(await navigator.clipboard.readText()),300))});
T('QR 連結',/m\.html#[\w-]{22}$/.test(url),url.replace(/#.*/,'#…'));
await P.screenshot({path:'shot/console-qr.png'});await P.click('#phoneDlg [data-close]');
const PC=await br.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'zh-TW'});await PC.addInitScript(()=>localStorage.setItem('ktv.brokers',JSON.stringify(['ws://127.0.0.1:9101/mqtt','ws://127.0.0.1:9102/mqtt'])));
const M=await PC.newPage();M.on('pageerror',e=>errs.push('phone '+e));await M.goto(url);await M.screenshot({path:'shot/phone-name.png'});await M.fill('#nm','小美');await M.click('#ask button');await w(1500);
T('手機連上並拿到歌單',(await M.textContent('#songs')).includes('測試二號'),await M.textContent('#st'));
await M.fill('#q','二號');await w(200);const t1=Date.now();await M.click('#songs button[data-id]');await M.waitForFunction(()=>document.getElementById('toast').textContent.includes('點好了'),null,{timeout:5000});T('手機點歌有回覆',true,(Date.now()-t1)+'ms '+await M.textContent('#toast'));
T('電腦收到、記得是小美點的',await P.evaluate(()=>JSON.parse(localStorage['ktv.queue']).some(q=>q.title==='測試二號'&&q.by==='小美')));
await M.screenshot({path:'shot/phone-songs.png'});await M.fill('#q','');await M.click('[data-p=ctl]');await M.click('[data-c=key][data-d="-1"]');await w(700);T('手機降 Key',(await P.textContent('#kNow'))==='降 1',await M.textContent('#key'));
await M.click('[data-e="🎉"]');await M.click('[data-x=clap]');await w(500);T('表情飛上畫面',await P.evaluate(()=>document.querySelectorAll('#fly span').length>0));
await M.screenshot({path:'shot/phone-ctl.png'});await M.click('[data-p=q]');await w(300);await M.screenshot({path:'shot/phone-queue.png'});
// 一家轉運站掛掉
B[0].stop();await w(400);await M.click('[data-p=ctl]');await M.click('[data-c=key][data-d="1"]');await w(900);T('一條線路斷掉仍可用',(await P.textContent('#kNow'))==='原 Key');await B[0].start();
await M.click('#bCut');await M.click('#bCut');await w(1500);T('手機切歌',await P.evaluate(()=>JSON.parse(localStorage['ktv.now']).title==='測試二號'));
// 評分：唱得準
await P.evaluate(()=>{window.__micMode='voice';window.__voice='/lab/media/'+encodeURIComponent('合成樂團 - 測試一號.mp4.good.wav');localStorage.setItem('ktv.mic',JSON.stringify({on:false}))});
await P.click('#bScore');await P.click('#mOpen');await w(800);T('麥克風開啟、設定正確',await P.evaluate(()=>{const c=JSON.parse(__gum.at(-1)).audio;return c.noiseSuppression===false&&c.autoGainControl===false&&c.echoCancellation===true}));
await P.screenshot({path:'shot/console-mic.png'});await P.click('#micDlg [data-close]');
await P.click('[data-t=local]');await P.fill('#locq','一號');await w(200);await P.click('#loc button[data-a=top]');await P.keyboard.press('n');await w(6000);
await P.screenshot({path:'shot/console-scoring.png'});T('評分進行中',await P.evaluate(()=>ktvDebug.KA.scoring));
await P.waitForFunction(()=>ktvDebug.ST.scoring,null,{timeout:40000});await w(2600);await P.screenshot({path:'shot/console-score.png'});
const g=await P.evaluate(()=>JSON.parse(localStorage['ktv.scores']).at(-1));T('唱得準 → 高分',g.total>=88,JSON.stringify(g));
await M.click('[data-p=rk]');await w(600);await M.screenshot({path:'shot/phone-rank.png'});
await P.waitForFunction(()=>!ktvDebug.ST.scoring,null,{timeout:20000});T('看完分數後結束或接下一首',true);
fs.writeFileSync('e2e-state.json',JSON.stringify(await A.storageState()));
T('沒有程式錯誤',errs.length===0,errs.slice(0,4).join(' | '));
console.log(`通過 ${ok}，失敗 ${bad}`);await br.close();process.exit(bad?1:0)})().catch(e=>{console.log('CRASH',e.message.slice(0,600));process.exit(2)});
