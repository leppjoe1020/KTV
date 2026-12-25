/* 評分測試矩陣：node test/score-cases.js [md]。全部是合成聲音。 */
const S=require('./synth.js'),{Engine}=require('../js/score.js');const sr=48000;
function score({mic,L,R,O,leakDb,shift=0}){const e=new Engine({sr,hasRef:!!L,leakDb});e.setShift(shift);const B=1024;for(let i=0;i+B<=mic.length;i+=B)e.push([mic.subarray(i,i+B),L&&L.subarray(i,i+B),R&&R.subarray(i,i+B),O&&O.subarray(i,i+B)]);const r=e.result();r.lag=e.lag;r.corr=e.corr;return r}
const female=[[900,120,1],[1500,150,.6],[2900,200,.35],[3900,260,.2]];
const voices=(sg,k=0,seed=3)=>({
  '準':S.sing(sg,{sr,shift:k,seed}),
  '普通人':S.sing(sg,{sr,shift:k,seed,wander:35,lagJitter:.05,vib:15}),
  '低八度':S.sing(sg,{sr,shift:k,seed,octave:-1}),
  '偏高半音':S.sing(sg,{sr,shift:k,seed,cents:100}),
  '走音':S.singOff(sg,{sr,shift:k,seed}),
  '只講話':S.speak(sg.dur,{sr,seed}),
  '亂吼':S.shout(sg.dur,{sr,seed}),
  '只唱兩句':S.sing(sg,{sr,shift:k,skip:.88,seed}),
  '只有漏音':new Float32Array(Math.ceil(sg.dur*sr))});
/* files：三種本機檔＋YouTube */
function scene(sg,kind,{shift=0,gain=.5,delay=.09,seed=77}={}){
  const n=Math.ceil(sg.dur*sr),bk=S.backing(sg,{sr}),og=S.sing(sg,{sr,seed});const mono=bk.L.map((x,i)=>(x+bk.R[i])/2);
  const heard=S.backing(sg,{sr,shift});const hm=heard.L.map((x,i)=>(x+heard.R[i])/2),ogs=shift?S.sing(sg,{sr,seed,shift}):og;
  let L,R,O;
  if(kind==='KTV雙聲道'){L=S.mix(mono,S.scale(og,.35));R=mono;O=hm}
  else if(kind==='一般MV'){L=S.mix(bk.L,S.scale(og,.4));R=S.mix(bk.R,S.scale(og,.4));O=S.mix(hm,S.scale(ogs,.4))}
  else if(kind==='純伴奏'){L=bk.L;R=bk.R;O=hm}
  else O=S.mix(hm,S.scale(ogs,.4));                              // YouTube：喇叭有聲音，但程式拿不到
  const room=S.noise(n,.0012),lk=S.leak(O,O,{sr,delay,gain});
  // YouTube：模擬「麥克風檢查」：用同一個喇叭與房間放一段已知音量的測試音，量出漏音量
  let leakDb;if(kind==='YouTube'){const m=sr*3,ref=S.scale(S.noise(m,1,5),1);const g=S.rms(O)/S.rms(ref);const t=S.leak(S.scale(ref,g),S.scale(ref,g),{sr,delay,gain});const e=new Engine({sr});for(let i=0;i+1024<=m;i+=1024)e.push([t.subarray(i,i+1024)]);const l=e.fr.slice(60).map(f=>f.raw).sort((a,b)=>a-b);leakDb=l[l.length>>1]}
  return{L,R,O:kind==='YouTube'?null:O,lk,room,leakDb};
}
module.exports={S,sr,score,voices,scene,female};
if(require.main===module){
  const out=[],kinds=(process.argv[3]||'KTV雙聲道,一般MV,純伴奏,YouTube').split(',');
  for(const kind of kinds)for(const[sd,o]of[[4,{nm:'近',gain:.12}],[11,{nm:'吵',shift:-3,gain:.5,delay:.22}],[21,{nm:'新1',gain:.15,delay:.12,shift:2}],[33,{nm:'新2',gain:.2,delay:.06}]]){
    const sg=S.song({seed:sd,bars:20,key:{11:57,21:64,33:55}[sd]||60,bpm:{21:118,33:74}[sd]||92}),sc=scene(sg,kind,o),vs=voices(sg,o.shift||0,sd);
    for(const k in vs){const r=score({mic:S.mix(S.scale(vs[k],.5),sc.lk,sc.room),L:sc.L,R:sc.R,O:sc.O,leakDb:sc.leakDb,shift:o.shift||0});const d=r.detail;
      out.push({kind,sc:o.nm,k,r});console.log(kind.padEnd(8),o.nm,k.padEnd(6),r.status.padEnd(6),String(r.total).padStart(3),'|準',r.pitch,'穩',r.stable,'拍',r.rhythm,'投',r.spirit,'| sec',r.sec.toFixed(1),'stab',(d.stableFrac||0).toFixed(2),'grid',(d.gridR||0).toFixed(2),'dia',(d.diatonic||0).toFixed(2),'harm',d.harm,d.harmBest,JSON.stringify(d.ref||''),'con',(d.contrast||0).toFixed(1),'lag',r.lag,r.corr.toFixed(2))}}
  if(process.argv[2]==='json')require('fs').writeFileSync(process.argv[4]||'/tmp/score.json',JSON.stringify(out));
}
