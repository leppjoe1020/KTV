const mk=require('./broker.js'),{KtvLink,ktvNewSecret}=require('../repo/js/link.js');global.WebSocket=require('ws').WebSocket;
(async()=>{const B=await mk([9101,9102]),brokers=['ws://127.0.0.1:9101/mqtt','ws://127.0.0.1:9102/mqtt'];const secret=ktvNewSecret(),got=[],back=[];
const h=await new KtvLink({secret,role:'host',brokers,onmsg:m=>got.push(m)}).start(),g=await new KtvLink({secret,role:'guest',brokers,onmsg:m=>back.push(m)}).start(),x=await new KtvLink({secret:ktvNewSecret(),role:'guest',brokers,onmsg:m=>console.log('LEAK',m)}).start();
const w=t=>new Promise(r=>setTimeout(r,t));await w(600);console.log('up',h.up,g.up);
await g.send({c:'add',id:'測試歌名'});await w(200);console.log('host got',got.length,JSON.stringify(got[0]),'dup',h.stats.dup);
const L=[...Array(3000)].map((_,i)=>['合成歌名'+i,'歌手'+i%90,0,'id'+(i*7919).toString(36)]);const t=Date.now();await h.send({t:'lib',L});while(!back.length&&Date.now()-t<5000)await w(10);console.log('3000 首歌單',back[0]?.L.length,'首',Date.now()-t,'ms，送出',h.stats.tx,'bytes（含兩條線路各一份前的單份量）');
const raw=Buffer.concat(B[0].st.samples);console.log('轉運站看得到歌名嗎',raw.includes(Buffer.from('測試歌名')),raw.includes(Buffer.from('合成歌名')));console.log('主題',[...B[0].st.topics].filter(t=>!t.startsWith('$')));
B[0].stop();await w(300);console.log('一條斷線後 up',h.up,g.up);await g.send({c:'cut'});await w(200);console.log('仍收到',got.length);
await B[0].start();await w(6000);console.log('恢復後 up',h.up,g.up);process.exit(0)})();
