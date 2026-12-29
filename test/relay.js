// 自架替身：Nostr 轉運站（NIP-01，會真的用 nostr-tools 驗事件編號與簽章；短暫事件不留存）
const http=require('http'),{WebSocketServer}=require('ws');
module.exports=async(ports,opt={})=>{const{verifyEvent}=await import('/home/claude/work13/npm/node_modules/nostr-tools/lib/esm/pure.js'),{matchFilters}=await import('/home/claude/work13/npm/node_modules/nostr-tools/lib/esm/filter.js');const out=[];
for(const p of ports){const s=http.createServer(),w=new WebSocketServer({server:s,maxPayload:131072}),st={n:0,ev:0,bad:0,bytes:0,limited:0,samples:[],types:{}},subs=new Map();
 w.on('connection',c=>{st.n++;const my=new Map();subs.set(c,my);let win=[];c.on('close',()=>subs.delete(c));c.on('message',d=>{let m;try{m=JSON.parse(d)}catch{return}const say=x=>c.readyState===1&&c.send(JSON.stringify(x));
  if(m[0]==='REQ'){if(opt.reject){say(['CLOSED',m[1],'auth-required: no']);return}my.set(m[1],m.slice(2));say(['EOSE',m[1]])}
  else if(m[0]==='CLOSE')my.delete(m[1]);
  else if(m[0]==='EVENT'){const e=m[1];const now=Date.now();win=win.filter(t=>now-t<60000);win.push(now);
    if(opt.perMin&&win.length>opt.perMin){st.limited++;say(['OK',e.id,false,'rate-limited: slow down']);return}
    if(!verifyEvent(e)){st.bad++;say(['OK',e.id,false,'invalid: bad signature']);return}
    if(Math.abs(e.created_at-now/1000)>900){st.bad++;say(['OK',e.id,false,'invalid: created_at']);return}
    st.ev++;st.bytes+=d.length;st.types[e.kind]=(st.types[e.kind]||0)+1;if(st.samples.length<400)st.samples.push(String(d));say(['OK',e.id,true,'']);if(opt.drop)return;
    for(const[k,v]of subs)for(const[id,f]of v)if(matchFilters(f,e)&&k.readyState===1)k.send(JSON.stringify(['EVENT',id,e]))}})});
 await new Promise(r=>s.listen(p,'127.0.0.1',r));out.push({p,s,st,stop(){w.clients.forEach(c=>c.terminate());s.close()},start(){return new Promise(r=>s.listen(p,'127.0.0.1',r))}})}return out};
