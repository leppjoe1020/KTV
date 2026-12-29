const mk=require('./broker.js'),mr=require('./relay.js'),{KtvLink,ktvNewSecret}=require('../repo/js/link.js');global.WebSocket=require('ws').WebSocket;
let ok=0,bad=0;const T=(n,c,x='')=>{c?ok++:bad++;console.log(c?'  ok ':'FAIL ',n,x)},w=t=>new Promise(r=>setTimeout(r,t));
(async()=>{const B=await mk([9101,9102]),R=await mr([9201,9202]),RX=await mr([9203],{reject:true}),RL=await mr([9204],{perMin:12});
const mq=['ws://127.0.0.1:9101/mqtt','ws://127.0.0.1:9102/mqtt'],ns=['ws://127.0.0.1:9201','ws://127.0.0.1:9202'];
const secret=ktvNewSecret(),got=[],back=[],b443=[],stranger=[];
const h=await new KtvLink({secret,role:'host',brokers:[...mq,...ns,'ws://127.0.0.1:9203','ws://127.0.0.1:9999'],onmsg:m=>got.push(m)}).start();
const g=await new KtvLink({secret,role:'guest',brokers:[...mq,...ns],onmsg:m=>back.push(m)}).start();
const g4=await new KtvLink({secret,role:'guest',brokers:ns,onmsg:m=>b443.push(m)}).start();
const x=await new KtvLink({secret:ktvNewSecret(),role:'guest',brokers:[...mq,...ns],onmsg:m=>stranger.push(m)}).start();
await w(700);T('點歌台 4 條通（拒收的、不存在的不算）',h.up===4&&h.upMq===2&&h.up443===2,h.up);
await g4.send({c:'add',id:'測試歌名'});await w(250);T('只有 443 的手機點歌送得到，且只算一次',got.length===1&&got[0].id==='測試歌名','重複收到被去掉 '+h.stats.dup);
await h.send({t:'st',q:[1]},{slot:'st'});await w(250);T('只有 443 的手機收得到狀態',b443.some(m=>m.t==='st'));T('一般手機只收一次',back.filter(m=>m.t==='st').length===1);
const L=[...Array(3000)].map((_,i)=>['合成歌名'+i,'歌手'+i%90,0,'id'+(i*7919).toString(36),i+1]);let t=Date.now();await h.send({t:'lib',L});while(!b443.some(m=>m.t==='lib')&&Date.now()-t<15000)await w(10);T('3000 首歌單走 443 送得完',b443.find(m=>m.t==='lib')?.L.length===3000,(Date.now()-t)+'ms');
const all=Buffer.concat([...B[0].st.samples,...R[0].st.samples.map(s=>Buffer.from(s))]).toString('utf8')+R[0].st.samples.map(s=>Buffer.from(JSON.parse(s)[1].content,'base64').toString('utf8')).join('');
T('轉運站看不到歌名',!all.includes('測試歌名')&&!all.includes('合成歌名'));T('陌生房間收不到',stranger.length===0);T('簽章全部有效',R[0].st.bad===0&&R[0].st.ev>0,R[0].st.ev+' 個事件');
const r=await h.test(4000);T('逐條測試分得出好壞',r.filter(x=>x.ok).length===4&&r.filter(x=>!x.ok).length===2,JSON.stringify(r));
// MQTT 全擋：只剩 443
B.forEach(b=>b.stop());await w(400);T('MQTT 全斷後剩 443',h.upMq===0&&h.up443===2);b443.length=back.length=0;await h.send({t:'st',q:[2]},{slot:'st'});await g.send({c:'cut'});await w(300);T('MQTT 全斷仍能雙向',back.some(m=>m.q?.[0]===2)&&got.some(m=>m.c==='cut'));
// 狀態洪水：只留最新
R[0].st.ev=0;b443.length=0;for(let i=0;i<60;i++)await h.send({t:'st',i},{slot:'st'});await w(2600);T('洪水時節流、最後一則一定到',R[0].st.ev<25&&b443.filter(m=>m.t==='st').at(-1)?.i===59,'60 則只送 '+R[0].st.ev);
await Promise.all(B.map(b=>b.start()));await w(9000);T('MQTT 回來會自動接上',h.upMq===2);
// 限流的轉運站
const lh=await new KtvLink({secret,role:'host',brokers:['ws://127.0.0.1:9204'],onmsg(){}}).start();await w(300);for(let i=0;i<16;i++)await lh.send({n:i});await w(5500);T('被限流會退下、不狂打',RL[0].st.limited<=4,'被拒 '+RL[0].st.limited+' 次，原因 '+lh.conns[0].why);
// 說「收到了」卻不轉送的公用站：不能算通
const RD=await mr([9205],{drop:true}),dh=await new KtvLink({secret,role:'host',brokers:['ws://127.0.0.1:9205'],onmsg(){}}).start();await w(900);const dr=await dh.test(2500);T('收了不轉送的不算通',dh.conns[0].up&&dh.up===0&&!dr[0].ok,dr[0].why);dh.end();
// 時鐘差兩分鐘
h.clockOff=0;const D=Date.now;const g2=await new KtvLink({secret,role:'guest',brokers:ns,onmsg(){}}).start();await w(300);g2.clockOff=-120000;got.length=0;await g2.send({c:'late'});await w(300);T('時鐘慢兩分鐘的訊息照收',got.some(m=>m.c==='late'));
console.log(`通過 ${ok}，失敗 ${bad}`);process.exit(bad?1:0)})().catch(e=>{console.log('CRASH',e);process.exit(2)});
