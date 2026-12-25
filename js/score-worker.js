/* 評分 Worker：在背景執行緒算，不影響音樂播放 */
importScripts('score.js');
let E=null,on=false,semi=0,cfg={},cnt=0,lvS=0,lvN=0;
const feed=({data:b})=>{
  if(!E)return;
  if(on||cfg.meter)E.push(cfg.hasRef?b:[b[0],null,null,null]);
  if(++cnt%4===0&&E.now)postMessage({live:E.now,ref:refNow()});
  if(cfg.meter&&E.fr.length>3000)E=mk();                                     // 只是看音量時不累積
};
function refNow(){const f=E.fr[Math.max(0,E.fr.length-1-(E.lag||0))];return cfg.hasRef&&f&&f.dc>.6&&f.dl>-50&&f.dl<f.ml+3?f.d+f.s:0}
const mk=()=>{const e=new KtvScore.Engine({sr:cfg.sr,hasRef:cfg.hasRef,leakDb:cfg.leakDb});e.setShift(semi);return e};
onmessage=({data:m})=>{
  if(m.port){m.port.onmessage=feed}
  if(m.cmd==='start'){cfg=m.cfg;semi=m.semi||0;on=true;E=mk()}
  if(m.cmd==='meter'){cfg={...m.cfg,meter:true};on=true;E=mk()}
  if(m.cmd==='semi'){semi=m.v;E&&E.setShift(m.v)}
  if(m.cmd==='pause')on=!m.v;
  if(m.cmd==='mark'){marks.push({f:E?E.fr.length:0,who:m.who})}
  if(m.cmd==='levels'){const f=E?E.fr.slice(m.from||0):[];postMessage({levels:f.map(x=>x.raw),clar:f.map(x=>x.c),id:m.id})}
  if(m.cmd==='finish'){let r=null;try{r=E&&E.fr.length?E.result():{status:'silent',total:0,sec:0}}catch(e){r={status:'error',msg:String(e)}}
    if(r&&r.detail)delete r.detail.th;
    let parts=null;if(E&&marks.length>1){try{parts=marks.map((k,i)=>{const b=marks[i+1]?marks[i+1].f:E.fr.length;if(b-k.f<150)return{who:k.who,status:'short'};const x=KtvScore.evaluate(E,[k.f,b]);return{who:k.who,status:x.status,total:x.total,sec:x.sec}})}catch{}}
    E=null;on=false;marks=[];postMessage({result:r,parts,id:m.id})}
  if(m.cmd==='stop'){E=null;on=false;marks=[]}
};
let marks=[];
