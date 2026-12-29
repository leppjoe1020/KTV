/* 手機點歌連線。
   手機和點歌台都各自往外連到「公用訊息轉運站」，所以同不同 Wi-Fi 都一樣。兩種線路同時開：
   - MQTT over WebSocket 三家（埠號 8084／8884／8081，家用網路通常沒問題）
   - Nostr 公用轉運站六家（全部走 443，和一般網頁同一個埠，公司、社區、旅館網路多半會放行）。用「短暫事件」，協定規定轉運站不留存。
   內容先用 AES-GCM 加密再送，鑰匙只寫在 QR 網址的 # 後面（瀏覽器不會把 # 後面送給任何伺服器）。
   任何一條活著就能用；重複收到的訊息用編號去掉。 */
(function(root,make){const m=make();if(typeof module==='object'&&module.exports)module.exports=m;else Object.assign(root,m)})(typeof self!=='undefined'?self:globalThis,function(){
const BROKERS=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt','wss://test.mosquitto.org:8081/mqtt',
  'wss://relay.primal.net','wss://relay.snort.social','wss://nostr-01.yakihonne.com','wss://nostr.data.haus','wss://relay.mostro.network','wss://bucket.coracle.social'];
const isMq=u=>/\/mqtt$/.test(u);
const S=()=>typeof KtvSchnorr!=='undefined'?KtvSchnorr.schnorr:typeof require==='function'?require('./vendor/schnorr.js').schnorr:null;
const enc=new TextEncoder(),dec=new TextDecoder();
const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
const b64u=u=>btoa(String.fromCharCode(...u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const hex=u=>[...u].map(x=>x.toString(16).padStart(2,'0')).join('');
const cat=(...a)=>{const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let p=0;a.forEach(x=>{o.set(x,p);p+=x.length});return o};
const str=s=>{const b=enc.encode(s);return cat([b.length>>8,b.length&255],b)};
const newSecret=()=>b64u(rnd(16));

/* 一條線路：連線、斷線重連、醒來檢查。協定細節交給 hello／data／ping */
class Line{
  constructor(url,topic,onmsg,onstate){Object.assign(this,{url,topic,onmsg,onstate});this.name=url.replace(/^wss?:\/\//,'').replace(/\/.*$/,'');this.up=false;this.try=0;this.dead=false;this.open()}
  open(){
    if(this.dead)return;clearTimeout(this.rt);clearInterval(this.pt);let ws;this.reset();
    try{ws=this.proto?new WebSocket(this.url,this.proto):new WebSocket(this.url)}catch{return this.retry()}
    this.ws=ws;ws.binaryType='arraybuffer';this.last=Date.now();
    this.guard=setTimeout(()=>{if(!this.up&&this.ws===ws)this.drop()},9000);
    ws.onopen=()=>{if(this.ws===ws)this.hello()};ws.onmessage=e=>{if(this.ws!==ws)return;this.last=Date.now();this.data(e.data)};
    ws.onclose=()=>this.lost(ws);ws.onerror=()=>{};
  }
  ready(){if(this.up)return;clearTimeout(this.guard);this.up=true;this.try=0;this.onstate?.();clearInterval(this.pt);
    this.pt=setInterval(()=>{if(Date.now()-this.last>60000)this.drop();else this.ping()},25000)}
  drop(){const w=this.ws;try{w?.close()}catch{}this.lost(w)}
  lost(ws){if(!ws||this.ws!==ws)return;this.ws=null;clearTimeout(this.guard);clearInterval(this.pt);if(this.up){this.up=false;this.onstate?.()}this.retry()}
  retry(){if(this.dead)return;clearTimeout(this.rt);this.rt=setTimeout(()=>this.open(),Math.min(20000,800*1.7**this.try++)*(.7+Math.random()*.6))}
  /* 手機解鎖、網路恢復、電腦醒來：2.5 秒內沒回應就當作斷了，馬上重連 */
  kick(){if(this.dead)return;if(!this.ws){this.try=0;this.open();return}if(!this.up)return;const t=Date.now(),ws=this.ws;this.ping();
    setTimeout(()=>{if(this.ws!==ws||this.last>=t)return;this.ws=null;try{ws.close()}catch{}clearInterval(this.pt);this.up=false;this.onstate?.();this.try=0;this.open()},2500)}
  raw(x){const ws=this.ws;if(!ws||ws.readyState!==1)return false;try{ws.send(x);return true}catch{return false}}
  end(){this.dead=true;clearTimeout(this.rt);clearTimeout(this.guard);clearInterval(this.pt);const w=this.ws;this.ws=null;this.up=false;try{this.bye(w)}catch{}try{w?.close()}catch{}}
  reset(){}bye(){}
}
/* 最小可用的 MQTT 3.1.1 客戶端（QoS 0） */
class Mqtt extends Line{
  get proto(){return'mqtt'}
  reset(){this.buf=new Uint8Array(0)}
  hello(){this.send(0x10,cat(str('MQTT'),[4,2,0,60],str('jk'+hex(rnd(10)))))}
  data(d){this.buf=cat(this.buf,new Uint8Array(d));this.parse()}
  ping(){this.send(0xC0,new Uint8Array(0))}
  bye(w){w?.send(new Uint8Array([0xE0,0]))}
  send(h,body){let n=body.length;const l=[];do{let d=n%128;n=n>>7;if(n)d|=128;l.push(d)}while(n);return this.raw(cat([h],l,body))}
  pub(topic,data){return this.up&&this.send(0x30,cat(str(topic),data))}
  parse(){
    for(;;){const b=this.buf;if(b.length<2)return;let i=1,m=1,n=0,d;do{if(i>=b.length)return;if(i>4){this.drop();return}d=b[i++];n+=(d&127)*m;m*=128}while(d&128);
      if(b.length<i+n)return;const t=b[0]>>4,q=(b[0]>>1)&3,p=b.slice(i,i+n);this.buf=b.slice(i+n);
      if(t===2){if(p[1]!==0){this.drop();return}this.send(0x82,cat([0,1],str(this.topic),[0]))}
      else if(t===9){if(p[2]===0x80){this.drop();return}this.ready()}
      else if(t===3){const tl=p[0]<<8|p[1];let o=2+tl;if(q)o+=2;try{this.onmsg(p.slice(o),this)}catch{}}
    }
  }
}
/* Nostr（NIP-01）：訂閱一個標籤、發「短暫事件」。發送有節流：同一種狀態只送最新的，免得被公用站嫌太吵 */
const kindOf=t=>{let h=2166136261;for(let i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),16777619);return(h>>>0)%1e4+2e4};
const b64=u=>{let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)};
class Nostr extends Line{
  get proto(){return''}
  reset(){this.sid='j'+hex(rnd(6));this.kid='k'+this.sid;this.q=[];this.tk=10;this.tt=Date.now();clearTimeout(this.qt);this.qt=0;this.rej=0}
  hello(){this.sub(this.sid,this.topic)}
  // 不用 since 篩時間：電腦時鐘差幾分鐘時，會把手機的訊息全部篩掉
  sub(id,t){this.raw(JSON.stringify(['REQ',id,{kinds:[kindOf(t)],'#x':[t],limit:1}]))}
  ping(){this.sub(this.kid,this.topic+'/k')}
  bye(){this.raw(JSON.stringify(['CLOSE',this.sid]));clearTimeout(this.qt)}
  data(d){let m;try{m=JSON.parse(typeof d==='string'?d:dec.decode(d))}catch{return}if(!Array.isArray(m))return;
    if(m[0]==='EVENT'&&m[1]===this.sid){try{this.onmsg(Uint8Array.from(atob(m[2].content),c=>c.charCodeAt(0)),this)}catch{}}
    else if(m[0]==='EOSE'){if(m[1]===this.sid)this.ready();else this.raw(JSON.stringify(['CLOSE',m[1]]))}
    else if(m[0]==='CLOSED'&&m[1]===this.sid){this.why=String(m[2]||'').slice(0,80);this.try=Math.max(this.try,5);this.drop()}        // 這家不收，過一陣子再試
    else if(m[0]==='OK'){if(m[2])this.rej=0;else{this.why=String(m[3]||'').slice(0,80);if(++this.rej>=3){this.try=Math.max(this.try,5);this.drop()}}}}
  pub(ev,slot){if(!this.up)return false;const o=slot&&this.q.find(x=>x.slot===slot);if(o)o.ev=ev;else{if(this.q.length>60)return false;this.q.push({ev,slot})}this.flush();return true}
  flush(){const n=Date.now();this.tk=Math.min(10,this.tk+(n-this.tt)/500);this.tt=n;while(this.q.length&&this.tk>=1){this.tk--;this.raw(this.q.shift().ev)}if(this.q.length&&!this.qt)this.qt=setTimeout(()=>{this.qt=0;this.flush()},520)}
}

const pipe=async(u,T)=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new T('deflate'))).arrayBuffer());

/* role：'host'（點歌台）或 'guest'（手機） */
class KtvLink{
  constructor({secret,role,brokers=BROKERS,onmsg,onstate}){Object.assign(this,{secret,role,brokers,onmsg,onstate});this.seen=new Set();this.seenQ=[];this.parts=new Map();this.conns=[];this.canZip=true;this.wide=true;this.clockOff=0;this.loop=new Map();this.stats={rx:0,tx:0,bad:0,dup:0}}
  async start(){
    const h=async t=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('joe-ktv|'+t+'|'+this.secret)));
    this.k=await crypto.subtle.importKey('raw',(await h('key')).slice(0,16),'AES-GCM',false,['encrypt','decrypt']);
    this.room='jkv1/'+hex((await h('room')).slice(0,12));const me=this.role==='host'?'h':'g';this.to=this.room+'/'+(me==='h'?'g':'h');
    this.me=this.room+'/'+me;this.conns=this.brokers.filter(u=>isMq(u)||S()).map(u=>new(isMq(u)?Mqtt:Nostr)(u,this.me,(d,c)=>this.rx(d,c),null));this.conns.forEach(c=>{c.onstate=()=>this.change(c)});
    let lt=Date.now();this._t=setInterval(()=>{const n=Date.now();if(n-lt>15000)this._k();lt=n},4000);
    this._k=()=>{if(typeof document==='undefined'||!document.hidden)this.conns.forEach(c=>c.kick())};
    if(typeof addEventListener!=='undefined'){addEventListener('online',this._k);document?.addEventListener('visibilitychange',this._k);addEventListener('pageshow',this._k)}
    return this;
  }
  /* 點歌台這邊「通」的意思是：自己寄一封、真的收回來過。連得上但不肯轉送的公用站不算 */
  live(c){return c.up&&(this.role!=='host'||c.good)}
  get up(){return this.conns.filter(c=>this.live(c)).length}
  get upMq(){return this.conns.filter(c=>this.live(c)&&c instanceof Mqtt).length}
  /* 現在通的 MQTT 是哪幾家：手機報給點歌台聽，沒有共同的那一家時才改走 443 送狀態 */
  get mqNames(){return this.conns.filter(c=>this.live(c)&&c instanceof Mqtt).map(c=>c.name)}
  get up443(){return this.conns.filter(c=>this.live(c)&&c instanceof Nostr).length}
  change(c){if(!c.up)c.good=false;else if(this.role==='host'&&!c.good)this.prove(c);this.onstate?.(this.up)}
  async prove(c,n=0){const id=hex(rnd(6)),ws=c.ws,t=setTimeout(()=>{this.loop.delete(id);if(c.ws===ws&&c.up&&!c.good&&!this.ended)this.pt=setTimeout(()=>this.prove(c,n+1),Math.min(60000,4000*2**n))},6000);
    this.loop.set(id,()=>{clearTimeout(t);this.loop.delete(id);if(c.ws===ws&&!c.good){c.good=true;this.onstate?.(this.up)}});await this.send({loop:id},{to:this.me,only:c})}
  /* Nostr 事件：每次開頁面隨機產生一把簽章鑰匙，和房間、暱稱都無關。同一個事件送給每一家，只簽一次 */
  async event(topic,data){const s=S();this.sk=this.sk||s.keygen();const e={kind:kindOf(topic),tags:[['x',topic]],created_at:Math.floor((Date.now()+this.clockOff)/1000),content:b64(data),pubkey:hex(this.sk.publicKey)};
    const id=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify([0,e.pubkey,e.created_at,e.kind,e.tags,e.content]))));return JSON.stringify(['EVENT',{...e,id:hex(id),sig:hex(await s.signAsync(id,this.sk.secretKey))}])}
  mark(id){if(this.seen.has(id))return false;this.seen.add(id);this.seenQ.push(id);if(this.seenQ.length>3000)this.seen.delete(this.seenQ.shift());return true}
  /* 封包：[版本1][旗標][編號8][第幾塊][共幾塊][iv 12][密文]，前 12 位元組一併驗證 */
  async send(obj,{slot,to=this.to,only}={}){
    let u=enc.encode(JSON.stringify(obj)),z=0;if(u.length>1500&&this.canZip&&typeof CompressionStream!=='undefined'){try{const c=await pipe(u,CompressionStream);if(c.length<u.length){u=c;z=1}}catch{}}
    const id=rnd(8),CH=12000,n=Math.max(1,Math.ceil(u.length/CH));if(n>200)return false;let ok=false;
    for(let i=0;i<n;i++){const hd=cat([1,z],id,[i,n]),iv=rnd(12),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:hd},this.k,u.slice(i*CH,i*CH+CH))),pk=cat(hd,iv,ct);this.stats.tx+=pk.length;
      const L=only?[only]:this.conns,ns=L.filter(c=>c.up&&c instanceof Nostr);let ev=null;
      L.forEach(c=>{if(c instanceof Mqtt&&c.pub(to,pk))ok=true});
      if(ns.length&&(only||!slot||this.wide||!this.upMq)){try{ev=await this.event(to,pk)}catch(e){this.stats.sign=String(e)}if(ev)ns.forEach(c=>{if(c.pub(ev,slot&&n===1?slot:null))ok=true})}}
    return ok;
  }
  async rx(d,c){
    if(d.length<41||d[0]!==1)return;const hd=d.slice(0,12),i=d[10],n=d[11],mid=hex(d.slice(2,10)),pid=mid+'.'+i;
    if(this.seen.has(pid)){this.stats.dup++;return}let pt;
    try{pt=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:d.slice(12,24),additionalData:hd},this.k,d.slice(24)))}catch{this.stats.bad++;return}
    if(!this.mark(pid)){this.stats.dup++;return}this.stats.rx+=d.length;
    if(n>1){let g=this.parts.get(mid);if(!g){g={a:[],c:0};this.parts.set(mid,g);setTimeout(()=>this.parts.delete(mid),20000)}g.a[i]=pt;if(++g.c<n)return;this.parts.delete(mid);pt=cat(...g.a)}
    if(d[1]&1){try{pt=await pipe(pt,DecompressionStream)}catch{this.stats.bad++;return}}
    let o;try{o=JSON.parse(dec.decode(pt))}catch{return}
    if(o.loop){this.loop.get(o.loop)?.(c);return}
    this.onmsg?.(o);
  }
  /* 逐條測試：對自己的信箱送一封、真的收回來才算通。回傳 [{name,p443,ok,ms,why}] */
  async test(ms=7000){return Promise.all(this.conns.map(async c=>{const r={name:c.name,p443:c instanceof Nostr,ok:false,ms:0},t=Date.now();while(!c.up&&Date.now()-t<ms*.6)await new Promise(f=>setTimeout(f,100));
    if(!c.up){r.why=c.why||'連不上';return r}const id=hex(rnd(6)),t1=performance.now();
    return new Promise(f=>{const x=setTimeout(()=>{this.loop.delete(id);r.why=c.why||'送出去沒有回來';f(r)},Math.max(1500,ms-(Date.now()-t)));this.loop.set(id,()=>{clearTimeout(x);this.loop.delete(id);r.ok=true;r.ms=Math.round(performance.now()-t1);f(r)});this.send({loop:id},{to:this.me,only:c})})}))}
  end(){this.ended=true;clearInterval(this._t);this.conns.forEach(c=>c.end());if(typeof removeEventListener!=='undefined'){removeEventListener('online',this._k);removeEventListener('pageshow',this._k);document?.removeEventListener('visibilitychange',this._k)}}
}
return{KtvLink,KtvMqtt:Mqtt,KtvNostr:Nostr,ktvNewSecret:newSecret,KTV_BROKERS:BROKERS};
});
