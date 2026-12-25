/* 手機點歌連線。
   手機和點歌台都各自往外連到「公用訊息轉運站」（MQTT over WebSocket），所以同不同 Wi-Fi 都一樣。
   內容先用 AES-GCM 加密再送，鑰匙只寫在 QR 網址的 # 後面（瀏覽器不會把 # 後面送給任何伺服器）。
   同時連三家，任何一家活著就能用；重複收到的訊息用編號去掉。不留存（retain）任何訊息。 */
(function(root,make){const m=make();if(typeof module==='object'&&module.exports)module.exports=m;else Object.assign(root,m)})(typeof self!=='undefined'?self:globalThis,function(){
const BROKERS=['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt','wss://test.mosquitto.org:8081/mqtt'];
const enc=new TextEncoder(),dec=new TextDecoder();
const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
const b64u=u=>btoa(String.fromCharCode(...u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const hex=u=>[...u].map(x=>x.toString(16).padStart(2,'0')).join('');
const cat=(...a)=>{const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let p=0;a.forEach(x=>{o.set(x,p);p+=x.length});return o};
const str=s=>{const b=enc.encode(s);return cat([b.length>>8,b.length&255],b)};
const newSecret=()=>b64u(rnd(16));

/* 最小可用的 MQTT 3.1.1 客戶端（QoS 0） */
class Mqtt{
  constructor(url,topic,onmsg,onstate){Object.assign(this,{url,topic,onmsg,onstate});this.up=false;this.try=0;this.dead=false;this.open()}
  open(){
    if(this.dead)return;clearTimeout(this.rt);clearInterval(this.pt);this.buf=new Uint8Array(0);let ws;
    try{ws=new WebSocket(this.url,'mqtt')}catch{return this.retry()}
    this.ws=ws;ws.binaryType='arraybuffer';this.last=Date.now();
    const guard=setTimeout(()=>{if(!this.up&&this.ws===ws){try{ws.close()}catch{}this.lost(ws)}},9000);
    ws.onopen=()=>{const id='jk'+hex(rnd(10));this.send(0x10,cat(str('MQTT'),[4,2,0,60],str(id)))};
    ws.onmessage=e=>{this.last=Date.now();this.buf=cat(this.buf,new Uint8Array(e.data));this.parse(guard)};
    ws.onclose=()=>{clearTimeout(guard);this.lost(ws)};ws.onerror=()=>{};
  }
  lost(ws){if(this.ws!==ws)return;this.ws=null;clearInterval(this.pt);if(this.up){this.up=false;this.onstate?.()}this.retry()}
  retry(){if(this.dead)return;clearTimeout(this.rt);this.rt=setTimeout(()=>this.open(),Math.min(20000,800*1.7**this.try++)*(.7+Math.random()*.6))}
  kick(){if(this.dead)return;if(!this.ws){this.try=0;this.open()}else if(this.up){this.send(0xC0,new Uint8Array(0));const t=Date.now(),ws=this.ws;setTimeout(()=>{if(this.ws===ws&&this.last<t){try{ws.close()}catch{}this.lost(ws)}},4000)}}
  send(h,body){const ws=this.ws;if(!ws||ws.readyState!==1)return false;let n=body.length;const l=[];do{let d=n%128;n=n>>7;if(n)d|=128;l.push(d)}while(n);try{ws.send(cat([h],l,body));return true}catch{return false}}
  pub(topic,data){return this.up&&this.send(0x30,cat(str(topic),data))}
  parse(guard){
    for(;;){const b=this.buf;if(b.length<2)return;let i=1,m=1,n=0,d;do{if(i>=b.length)return;if(i>4){try{this.ws?.close()}catch{}return}d=b[i++];n+=(d&127)*m;m*=128}while(d&128);
      if(b.length<i+n)return;const t=b[0]>>4,q=(b[0]>>1)&3,p=b.slice(i,i+n);this.buf=b.slice(i+n);
      if(t===2){if(p[1]!==0){try{this.ws?.close()}catch{}return}this.send(0x82,cat([0,1],str(this.topic),[0]))}
      else if(t===9){clearTimeout(guard);if(p[2]===0x80){try{this.ws?.close()}catch{}return}this.up=true;this.try=0;this.onstate?.();clearInterval(this.pt);
        this.pt=setInterval(()=>{if(Date.now()-this.last>75000){const w=this.ws;try{w?.close()}catch{}this.lost(w);return}this.send(0xC0,new Uint8Array(0))},25000)}
      else if(t===3){const tl=p[0]<<8|p[1];let o=2+tl;if(q)o+=2;try{this.onmsg(p.slice(o))}catch{}}
    }
  }
  end(){this.dead=true;clearTimeout(this.rt);clearInterval(this.pt);const w=this.ws;this.ws=null;this.up=false;try{w?.send(new Uint8Array([0xE0,0]));w?.close()}catch{}}
}

const pipe=async(u,T)=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new T('deflate'))).arrayBuffer());

/* role：'host'（點歌台）或 'guest'（手機） */
class KtvLink{
  constructor({secret,role,brokers=BROKERS,onmsg,onstate}){Object.assign(this,{secret,role,brokers,onmsg,onstate});this.seen=new Set();this.seenQ=[];this.parts=new Map();this.conns=[];this.canZip=true;this.stats={rx:0,tx:0,bad:0,dup:0}}
  async start(){
    const h=async t=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('joe-ktv|'+t+'|'+this.secret)));
    this.k=await crypto.subtle.importKey('raw',(await h('key')).slice(0,16),'AES-GCM',false,['encrypt','decrypt']);
    this.room='jkv1/'+hex((await h('room')).slice(0,12));const me=this.role==='host'?'h':'g';this.to=this.room+'/'+(me==='h'?'g':'h');
    this.conns=this.brokers.map(u=>new Mqtt(u,this.room+'/'+me,d=>this.rx(d),()=>this.onstate?.(this.up)));
    this._k=()=>{if(typeof document==='undefined'||!document.hidden)this.conns.forEach(c=>c.kick())};
    if(typeof addEventListener!=='undefined'){addEventListener('online',this._k);document?.addEventListener('visibilitychange',this._k);addEventListener('pageshow',this._k)}
    return this;
  }
  get up(){return this.conns.filter(c=>c.up).length}
  mark(id){if(this.seen.has(id))return false;this.seen.add(id);this.seenQ.push(id);if(this.seenQ.length>3000)this.seen.delete(this.seenQ.shift());return true}
  /* 封包：[版本1][旗標][編號8][第幾塊][共幾塊][iv 12][密文]，前 12 位元組一併驗證 */
  async send(obj){
    let u=enc.encode(JSON.stringify(obj)),z=0;if(u.length>1500&&this.canZip&&typeof CompressionStream!=='undefined'){try{const c=await pipe(u,CompressionStream);if(c.length<u.length){u=c;z=1}}catch{}}
    const id=rnd(8),S=12000,n=Math.max(1,Math.ceil(u.length/S));if(n>200)return false;let ok=false;
    for(let i=0;i<n;i++){const hd=cat([1,z],id,[i,n]),iv=rnd(12),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:hd},this.k,u.slice(i*S,i*S+S))),pk=cat(hd,iv,ct);this.stats.tx+=pk.length;this.conns.forEach(c=>{if(c.pub(this.to,pk))ok=true})}
    return ok;
  }
  async rx(d){
    if(d.length<41||d[0]!==1)return;const hd=d.slice(0,12),i=d[10],n=d[11],mid=hex(d.slice(2,10)),pid=mid+'.'+i;
    if(this.seen.has(pid)){this.stats.dup++;return}let pt;
    try{pt=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:d.slice(12,24),additionalData:hd},this.k,d.slice(24)))}catch{this.stats.bad++;return}
    if(!this.mark(pid)){this.stats.dup++;return}this.stats.rx+=d.length;
    if(n>1){let g=this.parts.get(mid);if(!g){g={a:[],c:0};this.parts.set(mid,g);setTimeout(()=>this.parts.delete(mid),20000)}g.a[i]=pt;if(++g.c<n)return;this.parts.delete(mid);pt=cat(...g.a)}
    if(d[1]&1){try{pt=await pipe(pt,DecompressionStream)}catch{this.stats.bad++;return}}
    let o;try{o=JSON.parse(dec.decode(pt))}catch{return}
    this.onmsg?.(o);
  }
  end(){this.conns.forEach(c=>c.end());if(typeof removeEventListener!=='undefined'){removeEventListener('online',this._k);removeEventListener('pageshow',this._k);document?.removeEventListener('visibilitychange',this._k)}}
}
return{KtvLink,KtvMqtt:Mqtt,ktvNewSecret:newSecret,KTV_BROKERS:BROKERS};
});
