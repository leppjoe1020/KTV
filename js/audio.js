/* 播放音訊：聲道、去人聲、升降 Key、麥克風與評分。只處理 <video id=lv>（本機檔）；YouTube 的聲音網頁拿不到。
   原則：任何一段壞掉都要退回「原本的聲音照常播」。 */
class KtvAudio{
  constructor(video){this.V=video;this.key=0;this.chan=0;this.st=null;this.stState='none';this.mic=null;this.onlive=()=>{};this.scoring=false;this.reqs=new Map();this.rid=0}
  ctx(){if(this.a){if(this.a.state!=='running')this.a.resume?.().catch(()=>{});return this.a}
    const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;try{this.a=new C()}catch{return null}this.a.resume?.().catch(()=>{});return this.a}
  /* 影片接進 Web Audio。src → 聲道矩陣 → (原音 | 升降 Key) → out → 喇叭 */
  graph(){
    if(this.g)return this.g;const a=this.ctx();if(!a)return null;
    const src=a.createMediaElementSource(this.V),raw=a.createGain(),sp=a.createChannelSplitter(2),mg=a.createChannelMerger(2),g={src,raw};
    raw.channelCount=2;raw.channelCountMode='explicit';src.connect(raw);raw.connect(sp);
    ['LL','LR','RL','RR'].forEach(k=>{g[k]=a.createGain()});
    sp.connect(g.LL,0);g.LL.connect(mg,0,0);sp.connect(g.LR,0);g.LR.connect(mg,0,1);
    sp.connect(g.RL,1);g.RL.connect(mg,0,0);sp.connect(g.RR,1);g.RR.connect(mg,0,1);
    // 去人聲：左減右（去掉中央的人聲），低音另外補回來
    g.side=a.createGain();g.side.gain.value=0;const inv=a.createGain();inv.gain.value=-1;sp.connect(g.side,0);sp.connect(inv,1);inv.connect(g.side);
    g.low=a.createBiquadFilter();g.low.type='lowpass';g.low.frequency.value=140;g.lowG=a.createGain();g.lowG.gain.value=0;raw.connect(g.low);g.low.connect(g.lowG);
    g.mix=a.createGain();g.mix.channelCount=2;g.mix.channelCountMode='explicit';mg.connect(g.mix);g.side.connect(g.mix);g.lowG.connect(g.mix);
    g.dry=a.createGain();g.wet=a.createGain();g.wet.gain.value=0;g.out=a.createGain();g.mix.connect(g.dry);g.dry.connect(g.out);g.wet.connect(g.out);g.out.connect(a.destination);
    this.g=g;return g;
  }
  setChan(c){this.chan=c;if(!this.g&&c===0)return;const g=this.graph();if(!g)return;
    const m=[[1,0,0,1],[1,1,0,0],[0,0,1,1],[0,0,0,0]][c]||[1,0,0,1],t=this.a.currentTime;['LL','LR','RL','RR'].forEach((k,i)=>g[k].gain.setTargetAtTime(m[i],t,.012));
    g.side.gain.setTargetAtTime(c===3?.85:0,t,.012);g.lowG.gain.setTargetAtTime(c===3?.8:0,t,.012)}
  /* 升降 Key 引擎。6 秒內沒準備好就放棄，回報失敗，音樂不受影響 */
  stretch(){
    if(this.stP)return this.stP;const g=this.graph();if(!g||!this.a.audioWorklet||typeof SignalsmithStretch==='undefined'){this.stState='fail';return this.stP=Promise.resolve(null)}
    this.stState='load';
    const go=(async()=>{const n=await SignalsmithStretch(this.a,{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});await n.configure({blockMs:80,intervalMs:20});this.lat=await n.latency();await n.schedule({active:true,semitones:0});return n})();
    return this.stP=Promise.race([go,new Promise((_,j)=>setTimeout(()=>j(new Error('timeout')),6000))]).then(n=>{g.mix.connect(n);n.connect(g.wet);this.st=n;this.stState='ok';return n}).catch(e=>{this.stState='fail';this.stP=null;console.warn('升降 Key 無法啟動',e);return null});   // 失敗不記住，下次按還會再試
  }
  async setKey(k){
    k=Math.max(-7,Math.min(7,Math.round(k)));const was=this.key;this.key=k;this.worker?.postMessage({cmd:'semi',v:k});
    if(k===0&&!this.st)return true;
    const n=await this.stretch();if(!n){this.key=0;this.worker?.postMessage({cmd:'semi',v:0});return false}
    k=this.key;const t=this.a.currentTime,g=this.g;
    // 新的 Key 先送進引擎，再把原音淡出、變調淡入；回到 0 就走原音（零延遲）
    if(k!==0)n.schedule({active:true,semitones:k});
    const d=was===0&&k!==0?this.lat+.03:.0;
    g.dry.gain.cancelScheduledValues(t);g.wet.gain.cancelScheduledValues(t);
    g.dry.gain.setTargetAtTime(k===0?1:0,t+d,.015);g.wet.gain.setTargetAtTime(k===0?0:1,t+d,.015);
    return true;
  }
  /* 麥克風：只在這台電腦的記憶體裡分析，不錄音、不上傳、也不會從喇叭放出來 */
  async openMic({deviceId,aec=true}={}){
    if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error('nomedia'),{name:'NotSupportedError'});
    const a=this.ctx();if(!a)throw new Error('noaudio');
    this.closeMic();
    const base={echoCancellation:aec,noiseSuppression:false,autoGainControl:false,channelCount:1};let s;
    try{s=await navigator.mediaDevices.getUserMedia({audio:{...base,...(deviceId?{deviceId:{exact:deviceId}}:{})}})}
    catch(e){if(deviceId&&(e.name==='OverconstrainedError'||e.name==='NotFoundError'))s=await navigator.mediaDevices.getUserMedia({audio:base});else throw e}
    if(!this.tapReady)this.tapReady=a.audioWorklet.addModule(new URL('js/tap.js?v=1',document.baseURI).href);
    await this.tapReady;
    if(!this.worker){this.worker=new Worker(new URL('js/score-worker.js?v=1',document.baseURI).href);this.worker.onmessage=({data:m})=>{if(m.live)this.onlive(m.live,m.ref);if(m.id!=null&&this.reqs.has(m.id)){this.reqs.get(m.id)(m);this.reqs.delete(m.id)}};this.worker.onerror=e=>{console.warn('評分 Worker 錯誤',e.message);for(const f of this.reqs.values())f({result:{status:'error'}});this.reqs.clear()}}
    const node=new AudioWorkletNode(a,'ktv-tap',{numberOfInputs:3,numberOfOutputs:0}),ch=new MessageChannel();
    node.port.postMessage({port:ch.port1},[ch.port1]);this.worker.postMessage({port:ch.port2},[ch.port2]);
    const src=a.createMediaStreamSource(s);src.connect(node,0,0);
    const tr=s.getAudioTracks()[0];this.mic={s,src,node,label:tr?.label||'',tr};
    tr&&(tr.onended=()=>{this.closeMic();this.onmiclost?.()});
    if(this.g)this.tapSong();
    return this.mic;
  }
  tapSong(){if(!this.mic||this.mic.tapped||!this.g)return;this.g.raw.connect(this.mic.node,0,1);this.g.out.connect(this.mic.node,0,2);this.mic.tapped=true}
  closeMic(){const m=this.mic;if(!m)return;this.mic=null;try{if(m.tapped){this.g.raw.disconnect(m.node);this.g.out.disconnect(m.node)}m.src.disconnect();m.node.port.postMessage({stop:1});m.s.getTracks().forEach(t=>{t.onended=null;t.stop()})}catch{}this.scoring=false}
  startScore({local,leakDb}){
    if(!this.mic)return false;if(local){this.graph();this.tapSong()}
    this.worker.postMessage({cmd:'start',semi:this.key,cfg:{sr:this.a.sampleRate,hasRef:!!local,leakDb:local?null:leakDb}});this.scoring=true;return true}
  pauseScore(v){this.scoring&&this.worker.postMessage({cmd:'pause',v})}
  mark(who){this.scoring&&this.worker.postMessage({cmd:'mark',who})}
  ask(m,ms=5000){return new Promise(r=>{const id=++this.rid;this.reqs.set(id,r);this.worker.postMessage({...m,id});setTimeout(()=>{if(this.reqs.delete(id))r({result:{status:'error',msg:'timeout'}})},ms)})}
  async finishScore(){if(!this.scoring)return null;this.scoring=false;return await this.ask({cmd:'finish'})}
  abortScore(){this.scoring=false;this.worker?.postMessage({cmd:'stop'})}
  meter(){if(this.mic)this.worker.postMessage({cmd:'meter',cfg:{sr:this.a.sampleRate,hasRef:false,leakDb:null}})}
  /* 麥克風檢查：先聽環境，再用目前音量放 3 秒測試音，量漏音有多大 */
  async checkLeak(vol=.8,say=()=>{}){
    const a=this.ctx(),wait=t=>new Promise(r=>setTimeout(r,t)),lev=async()=>{const m=await this.ask({cmd:'levels'});return m.levels||[]},md=x=>{const s=[...x].sort((p,q)=>p-q);return s.length?s[s.length>>1]:-99};
    this.meter();say('quiet');await wait(1300);const amb=md((await lev()).slice(-45));
    say('tone');const n=a.sampleRate*4,b=a.createBuffer(1,n,a.sampleRate),d=b.getChannelData(0);let p0=0,p1=0,p2=0,ss=0;
    for(let i=0;i<n;i++){const w=Math.random()*2-1;p0=.99765*p0+w*.099;p1=.963*p1+w*.2965;p2=.57*p2+w*1.0527;const t=i/a.sampleRate,ch=.35*(Math.sin(6.2832*261.6*t)+Math.sin(6.2832*329.6*t)+Math.sin(6.2832*392*t)+Math.sin(6.2832*523.3*t));d[i]=(p0+p1+p2+w*.18)*.22+ch*(.6+.4*Math.sin(6.2832*2*t));ss+=d[i]*d[i]}
    const rm=Math.sqrt(ss/n),tg=10**(-20/20);for(let i=0;i<n;i++)d[i]*=tg/rm*Math.min(1,i/4000,(n-i)/4000);
    const s=a.createBufferSource(),g=a.createGain();g.gain.value=vol;s.buffer=b;s.connect(g).connect(a.destination);s.start();
    await wait(3700);const L=await lev(),leak=md(L.slice(-90,-12));await wait(500);
    // YouTube 會把響度統一到約 -14 LUFS，比測試音大約 6 dB；另外加 1 dB 餘裕
    return{amb,leak,leakDb:Math.max(leak>amb+3?leak+7:amb+3,-75),vol};
  }
  async checkVoice(ms=4000){this.meter();await new Promise(r=>setTimeout(r,ms));const m=await this.ask({cmd:'levels'});const L=m.levels||[],c=m.clar||[];const v=L.filter((_,i)=>c[i]>.6).sort((a,b)=>a-b);return{voice:v.length>12?v[Math.floor(v.length*.6)]:-99,n:v.length}}
}
