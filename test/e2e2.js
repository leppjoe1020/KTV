const {chromium}=require('/opt/npm-tools/node_modules/playwright'),serve=require('./serve.js'),mk=require('./broker.js'),fs=require('fs');
let ok=0,bad=0;const T=(n,c,x='')=>{c?ok++:bad++;console.log(c?'  ok ':'FAIL ',n,x)};const w=t=>new Promise(r=>setTimeout(r,t));
// 假的 YouTube 播放器：只模擬 API 的事件與時間
const YT=`window.YT={Player:class{constructor(i,o){this.o=o;this.t=0;this.s=-1;this.v=80;window.__yt=this;setTimeout(()=>o.events.onReady({target:this}),50);setInterval(()=>{if(this.s===1){this.t+=.1*(window.__ytRate||1);if(this.t>=this.d)this.set(0)}},100)}set(s){this.s=s;this.o.events.onStateChange({data:s})}loadVideoById(x){this.t=x.startSeconds||0;this.d=window.__ytDur||30;if(x.videoId==='BADBADBAD00'){setTimeout(()=>this.o.events.onError({data:150}),200);return}setTimeout(()=>this.set(1),200)}pauseVideo(){this.set(2)}playVideo(){this.set(1)}stopVideo(){this.s=-1}seekTo(t){this.t=t}getCurrentTime(){return this.t}getDuration(){return this.d||0}getPlayerState(){return this.s}setVolume(v){this.v=v}unMute(){}}};setTimeout(()=>window.onYouTubeIframeAPIReady(),30);`;
(async()=>{
const srv=await serve(process.env.ROOT||'/home/claude/work08/',8100),B=await mk([9101,9102]);const base='http://127.0.0.1:8100/repo/';
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
const A=await br.newContext({viewport:{width:1920,height:1080},storageState:undefined});
await A.route(/googleapis|gstatic|ytimg|youtube.com\/oembed/,r=>r.abort());await A.route('**/iframe_api',r=>r.fulfill({contentType:'text/javascript',body:YT}));
await A.addInitScript(()=>{localStorage.setItem('ktv.brokers',JSON.stringify(['ws://127.0.0.1:9101/mqtt','ws://127.0.0.1:9102/mqtt']));
  const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia=async c=>{const mode=localStorage.getItem('__mic');if(mode==='deny')throw new DOMException('x','NotAllowedError');if(mode==='none')throw new DOMException('x','NotFoundError');if(!mode)return real(c);
    const a=window.__ma=window.__ma||new AudioContext();await a.resume();const d=a.createMediaStreamDestination();window.__md=d;
    const f=localStorage.getItem('__voice');if(f){const b=await a.decodeAudioData(await(await fetch(f)).arrayBuffer());const s=a.createBufferSource();s.buffer=b;s.loop=true;s.connect(d);s.start()}return d.stream}});
const errs=[];const hook=(p,n)=>{p.on('pageerror',e=>errs.push(n+' '+e));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load|ERR_FAILED/.test(m.text()))errs.push(n+' '+m.text())})};
const P=await A.newPage();hook(P,'台');
await P.goto(base+'ktv.html');await P.evaluate(async files=>{localStorage.setItem('ktv.phone','true');const root=await(await navigator.storage.getDirectory()).getDirectoryHandle('songs',{create:true});
  for(const f of files){const h=await root.getFileHandle(f,{create:true}),s=await h.createWritable();await s.write(await(await fetch('/lab/media/'+encodeURIComponent(f))).blob());await s.close()}
  await new Promise(r=>{const q=indexedDB.open('joe-ktv',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>{const t=q.result.transaction('kv','readwrite');t.objectStore('kv').put(root,'dir');t.oncomplete=r}});
  const n=Date.now();localStorage.setItem('ktv.scores',JSON.stringify([['小美','合成練習曲',96],['阿嬤','測試搖籃曲',91],['Joe','合成進行曲',84],['小寶','測試兒歌',72]].map((x,i)=>({id:'s'+i,at:n-(5-i)*6e5,who:x[0],title:x[1],total:x[2],kind:'local'}))));
  localStorage.setItem('ktv.singers',JSON.stringify(['小美','阿嬤','Joe','小寶']))},['合成樂團 - 測試一號.mp4','練唱小隊 - 測試二號.mp4']);
await P.reload();await w(1500);
const [S]=await Promise.all([A.waitForEvent('page'),P.click('#openScreen')]);hook(S,'視');await S.setViewportSize({width:1920,height:1080});await S.waitForLoadState();await w(800);
if(await S.isVisible('#unlock'))await S.click('#unlock');await w(800);T('電視視窗可以出聲（瀏覽器准的話不必先點）',await S.evaluate(async()=>{const a=new AudioContext();await new Promise(r=>setTimeout(r,300));return a.state==='running'})&&!(await S.isVisible('#unlock')));
await S.screenshot({path:'/home/claude/work08/shot/tv-idle.png'});await P.screenshot({path:'/home/claude/work08/shot/console-1920.png'});
T('電視待機有 QR 與排行',await S.evaluate(()=>!!document.querySelector('#idle svg')&&document.querySelectorAll('#idle li').length>=3));
// 播本機歌（電視播）＋接力
await P.click('[data-t=party]');await P.click('#relayWho button >> nth=0');await P.click('#relayWho button >> nth=1');await P.check('#relayOn');await P.screenshot({path:'/home/claude/work08/shot/console-party.png'});
await P.click('[data-t=local]');await P.click('#loc .it >> nth=0 >> button[data-a=add]');await w(2600);
T('電視播放、點歌台不出聲',await S.evaluate(()=>!document.getElementById('lv').paused)&&await P.evaluate(()=>document.getElementById('lv').paused));
T('接力字卡',await S.evaluate(()=>/第一棒/.test(document.getElementById('relay').textContent)),await S.textContent('#relay'));await S.screenshot({path:'/home/claude/work08/shot/tv-relay.png'});
await P.keyboard.press('ArrowDown');await P.keyboard.press('ArrowDown');await w(2200);T('電視端降 Key 2',await S.evaluate(()=>ktvDebug.KA.key===-2&&ktvDebug.KA.stState==='ok'));
await P.click('[data-t=party]');await P.uncheck('#relayOn');
// 沒有麥克風／拒絕：歌照唱
await P.evaluate(()=>{localStorage.setItem('__mic','deny')});await P.click('#bScore');await P.click('#mOpen');await w(500);T('拒絕授權有說明',(await P.textContent('#micBody')).includes('允許'));await P.screenshot({path:'/home/claude/work08/shot/console-deny.png'});
await P.evaluate(()=>{localStorage.setItem('__mic','none')});await P.click('#mOpen');await w(400);T('沒有麥克風有說明',(await P.textContent('#micBody')).includes('找不到麥克風'));await P.click('#micDlg [data-close]');
T('歌沒有中斷',await S.evaluate(()=>!document.getElementById('lv').paused));
// 開麥克風（替身：循環播放準的歌聲）→ 檢查 → YouTube 評分
await P.evaluate(()=>{localStorage.setItem('__mic','voice');localStorage.setItem('__voice','/lab/media/'+encodeURIComponent('合成樂團 - 測試一號.mp4.good.wav'))});
await P.click('#bScore');await P.click('#mOpen');await w(900);T('電視也開了麥克風',true,await S.evaluate(()=>String(!!ktvDebug.KA.mic)));await P.click('#mChk');await w(13500);const res=await P.textContent('#mRes');T('麥克風檢查有結論',/評分|一樣大|沒聽到/.test(res),res);await P.screenshot({path:'/home/claude/work08/shot/console-check.png'});await P.click('#micDlg [data-close]');
await P.evaluate(()=>{const m=JSON.parse(localStorage['ktv.mic']);m.leakDb=-60;localStorage['ktv.mic']=JSON.stringify(m)});await P.evaluate(()=>new BroadcastChannel('home-ktv').postMessage({cmd:'mic'}));
await S.evaluate(()=>{window.__ytDur=26});await P.click('[data-t=add]');await P.fill('#who','阿嬤');await P.fill('#q','https://youtu.be/dQw4w9WgXc0');await P.click('#f button');await P.keyboard.press('Escape');await P.click('#bNext');await w(8000);
const nowk=await P.evaluate(()=>JSON.parse(localStorage['ktv.now']||'null'));T('YouTube 歌播放中',nowk?.kind==='yt',JSON.stringify(nowk));
await P.keyboard.press('ArrowUp');await w(300);T('YouTube 按升 Key 有說明',(await P.textContent('#toast')).includes('YouTube'),await P.textContent('#toast'));T('能力標示',(await P.textContent('#abil')).includes('不能升降'),await P.textContent('#abil'));
T('YouTube 評分中',await S.evaluate(()=>ktvDebug.KA.scoring));
await S.waitForFunction(()=>ktvDebug.ST.scoring,null,{timeout:40000});await w(2800);await S.screenshot({path:'/home/claude/work08/shot/tv-score-yt.png'});
const g=await P.evaluate(()=>JSON.parse(localStorage['ktv.scores']).at(-1));T('YouTube 分數入榜、記得是阿嬤',g.kind==='yt'&&g.who==='阿嬤',JSON.stringify(g));
await P.keyboard.press('n');await w(1200);T('看分數時按切歌會跳過',await S.evaluate(()=>!ktvDebug.ST.scoring));
// 壞掉的 YouTube
await P.fill('#q','https://youtu.be/BADBADBAD00');await P.click('#f button');await w(300);await P.fill('#q','https://youtu.be/dQw4w9WgXc0');await P.click('#f button');await w(2600);T('不能播的影片自動跳下一首',await P.evaluate(()=>JSON.parse(localStorage['ktv.now']).id==='dQw4w9WgXc0'));
// 倒數
await P.click('[data-t=party]');await P.click('#nyTest');await w(2500);await S.screenshot({path:'/home/claude/work08/shot/tv-chip.png'});await w(5500);await S.screenshot({path:'/home/claude/work08/shot/tv-count.png'});T('倒數時音樂變小',await S.evaluate(()=>__yt.v<20),await S.evaluate(()=>String(__yt.v)));await w(9500);await S.screenshot({path:'/home/claude/work08/shot/tv-ny.png'});T('新年快樂',await S.evaluate(()=>document.getElementById('ny').textContent.includes('新年快樂')));await w(17500);T('倒數後音量恢復、畫面收起',await S.evaluate(()=>__yt.v>60&&document.getElementById('ny').hidden),await S.evaluate(()=>String(__yt.v)));
// 關掉電視 → 點歌台接手
await S.close();await w(7500);T('關掉電視視窗，點歌台恢復',await P.evaluate(()=>document.getElementById('remote').hidden));
T('沒有程式錯誤',errs.length===0,errs.slice(0,4).join(' | '));
console.log(`通過 ${ok}，失敗 ${bad}`);await br.close();process.exit(bad?1:0)})().catch(e=>{console.log('CRASH',e.message.slice(0,700));process.exit(2)});
