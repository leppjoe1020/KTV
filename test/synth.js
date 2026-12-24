/* 測試用合成素材：伴奏、旋律、各種歌聲、喇叭漏音。全部用亂數種子現場產生，不含任何真實歌曲。
   Node 與瀏覽器都能用。 */
(function(root,make){const m=make();if(typeof module==='object'&&module.exports)module.exports=m;else root.KtvSynth=m})(typeof self!=='undefined'?self:globalThis,function(){
const TAU=Math.PI*2;
function rng(seed){let s=seed>>>0||1;return()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const gauss=r=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(TAU*r());
const hz=m=>440*2**((m-69)/12);

/* 一首「歌」：和弦進行＋旋律（音符清單）。前奏、主歌副歌、間奏、尾奏 */
function song({seed=1,bpm=92,key=60,bars=24,introBars=3,breakBars=2,center=null}={}){
  const r=rng(seed),spb=60/bpm,scale=[0,2,4,5,7,9,11],prog=[[0,4,7],[7,11,2],[9,0,4],[5,9,0]];
  const notes=[],chords=[];let deg=center??4;                       // 音階級數，圍繞中間走
  const breakAt=introBars+Math.floor((bars-introBars)/2);
  for(let b=0;b<bars;b++){
    chords.push({t:b*4*spb,d:4*spb,pcs:prog[b%4].map(p=>(p+key)%12),root:key-24+prog[b%4][0]});
    if(b<introBars||(b>=breakAt&&b<breakAt+breakBars)||b>=bars-1)continue;
    const pat=[[1,1,2],[.5,.5,1,2],[1.5,.5,1,1],[1,.5,.5,1.5],[2,2],[.5,.5,.5,.5,1.5]][Math.floor(r()*6)];
    let bt=0;
    pat.forEach((d,i)=>{
      if(bt>=4)return;
      if(i===0||r()<.45){const pcs=prog[b%4];let best=deg,bd=99;for(let k=deg-3;k<=deg+3;k++){const pc=(scale[((k%7)+7)%7]);if(pcs.includes(pc)&&Math.abs(k-deg)+r()<bd){bd=Math.abs(k-deg)+r();best=k}}deg=best}
      else deg+=[-2,-1,-1,1,1,2][Math.floor(r()*6)];
      deg=Math.max(-1,Math.min(9,deg));
      const oct=Math.floor(deg/7),m=key+oct*12+scale[((deg%7)+7)%7];
      const last=i===pat.length-1||bt+d>=4;
      notes.push({t:(b*4+bt)*spb,d:Math.max(.12,d*spb-(last?spb*.45:.03)),m});
      bt+=d});
  }
  return{notes,chords,spb,dur:bars*4*spb+.8,bpm,key};
}

/* 伴奏（立體聲）：電鋼琴和弦、貝斯、鼓、墊底。shift 直接重新合成＝升降 Key 的標準答案 */
function backing(sg,{sr=48000,shift=0,drums=true,gain=.5,seed=7}={}){
  const n=Math.ceil(sg.dur*sr),L=new Float32Array(n),R=new Float32Array(n),r=rng(seed);
  const add=(t,d,f,a,pan,harm,atk,dec)=>{
    const s0=Math.floor(t*sr),len=Math.min(n-s0,Math.floor(d*sr));const gl=a*Math.cos(pan*Math.PI/2),gr=a*Math.sin(pan*Math.PI/2);
    harm.forEach(([h,ha,hd])=>{let ph=r()*TAU;if(f*h>sr*.45)return;const w=TAU*f*h/sr;
      const k=Math.exp(-1/(sr*(dec*(hd??1))));let e=1;
      for(let i=0;i<len;i++){const at=i<atk*sr?i/(atk*sr):1,rel=len-i<.03*sr?(len-i)/(.03*sr):1;const v=Math.sin(ph)*e*at*rel*ha;L[s0+i]+=v*gl;R[s0+i]+=v*gr;ph+=w;e*=k}})};
  const EP=[[1,1],[2,.45,.7],[3,.22,.5],[4,.12,.4],[5,.07,.3]],BS=[[1,1],[2,.5,.7],[3,.25,.5]],PD=[[1,1],[2,.3],[3,.15]];
  sg.chords.forEach(c=>{
    for(let q=0;q<4;q++)c.pcs.forEach((pc,i)=>{const m=60+((pc-60)%12+12)%12-(pc>7?12:0);add(c.t+q*sg.spb,sg.spb*.95,hz(m+shift),.10,.3+.2*i,EP,.004,.45)});
    c.pcs.forEach((pc,i)=>add(c.t,c.d,hz(48+pc%12+shift),.035,.2+.3*i,PD,.15,6));
    [0,1.5,2,3].forEach(q=>add(c.t+q*sg.spb,sg.spb*.8,hz(c.root+shift),.22,.5,BS,.006,.4));
    if(drums)for(let q=0;q<8;q++){
      const s0=Math.floor((c.t+q*sg.spb/2)*sr);
      if(q%4===0)for(let i=0;i<.18*sr&&s0+i<n;i++){const t=i/sr,v=Math.sin(TAU*(48*t+34*(1-Math.exp(-t*30))/30*3))*Math.exp(-t*18)*.42;L[s0+i]+=v;R[s0+i]+=v}
      if(q%4===2)for(let i=0;i<.16*sr&&s0+i<n;i++){const t=i/sr,v=((r()*2-1)*.24+Math.sin(TAU*190*t)*.12)*Math.exp(-t*24);L[s0+i]+=v;R[s0+i]+=v}
      let p=0;for(let i=0;i<.05*sr&&s0+i<n;i++){const t=i/sr,w=r()*2-1,v=(w-p)*.05*Math.exp(-t*90);p=w;L[s0+i]+=v*.8;R[s0+i]+=v*1.1}
    }});
  for(let i=0;i<n;i++){L[i]*=gain;R[i]*=gain}
  return{L,R,sr};
}

/* 二階共振濾波器（母音共振峰） */
function reson(x,f,bw,sr){const R=Math.exp(-Math.PI*bw/sr),a1=2*R*Math.cos(TAU*f/sr),a2=-R*R,g=(1-R)*Math.sqrt(1-2*R*Math.cos(2*TAU*f/sr)+R*R);
  const y=new Float32Array(x.length);let y1=0,y2=0;for(let i=0;i<x.length;i++){const v=g*x[i]+a1*y1+a2*y2;y2=y1;y1=v;y[i]=v}return y}
function voiceFromF0(f0,amp,{sr,seed,breath=.02,rough=0,formants=[[700,110,1],[1220,130,.6],[2600,180,.35],[3400,250,.2]]}){
  const n=f0.length,r=rng(seed),src=new Float32Array(n);let ph=0,jit=1,shim=1,lp=0,sub=1;
  for(let i=0;i<n;i++){
    if(amp[i]<=0){src[i]=0;continue}
    const f=f0[i]*jit;ph+=f/sr;
    if(ph>=1){ph-=1;jit=1+gauss(r)*(.004+rough*.05);shim=1+gauss(r)*(.03+rough*.25);sub=rough?(r()<rough*.6?.45:1):1}
    const g=ph<.6?.5*(1-Math.cos(Math.PI*ph/.6)):Math.max(0,Math.cos(Math.PI*(ph-.6)/.32*.5));    // 聲門波
    const d=g-lp;lp=g;src[i]=(d*sr/f*.12*shim*sub+(r()*2-1)*(breath+rough*.5))*amp[i];
  }
  const out=new Float32Array(n);formants.forEach(([f,b,a])=>{const y=reson(src,f,b,sr);for(let i=0;i<n;i++)out[i]+=y[i]*a});
  let pk=1e-9;for(let i=0;i<n;i++)pk=Math.max(pk,Math.abs(out[i]));for(let i=0;i<n;i++)out[i]*=.5/pk;
  return out;
}

/* 歌聲。cents：整體偏移；wander：每個音隨機偏差（音分標準差）；lag：慢幾秒；skip：漏唱比例 */
function sing(sg,{sr=48000,seed=3,shift=0,cents=0,wander=8,vib=28,lag=.03,lagJitter=.02,skip=0,octave=0,breath=.02,wrongNotes=0,drift=0,formants}={}){
  const n=Math.ceil(sg.dur*sr),f0=new Float32Array(n),amp=new Float32Array(n),r=rng(seed);let prevEnd=-1,prevM=null;
  sg.notes.forEach((nt,k)=>{
    if(r()<skip){prevM=null;return}
    const st=Math.max(0,nt.t+lag+gauss(r)*lagJitter),en=nt.t+nt.d+lag,off=cents+gauss(r)*wander+drift*(k/sg.notes.length);
    const wrong=r()<wrongNotes?[-4,-3,-2,2,3,4,5][Math.floor(r()*7)]+(r()-.5):0;
    const m=nt.m+shift+octave*12+wrong+off/100;
    const s0=Math.floor(st*sr),s1=Math.min(n,Math.floor(en*sr)),joined=prevM!=null&&st-prevEnd<.08;
    const from=joined?prevM:m-1.2;let ph=r()*TAU;const vf=5.2+r()*.8;
    for(let i=s0;i<s1;i++){const t=(i-s0)/sr,d=(s1-s0)/sr;
      const gl=1-Math.exp(-t/.028),v=vib*Math.min(1,Math.max(0,(t-.22)/.3));
      f0[i]=hz(from+(m-from)*gl+v/100*Math.sin(ph));ph+=TAU*vf/sr;
      const atk=joined?Math.min(1,.55+t/.05*.45):Math.min(1,t/.04),rel=Math.min(1,(d-t)/.06);
      amp[i]=Math.max(0,atk*rel*(.75+.25*Math.sin(Math.PI*Math.min(1,t/d))))}
    prevEnd=en;prevM=m;
  });
  return voiceFromF0(f0,amp,{sr,seed:seed+100,breath,...(formants?{formants}:{})});
}
/* 走音：每個音差幾個半音、音高亂飄 */
function singOff(sg,o={}){return sing(sg,{wander:130,vib:15,wrongNotes:.35,lagJitter:.05,...o})}

/* 說話：每秒約 4 個音節、音高一直滑動 */
function speak(dur,{sr=48000,seed=5,base=130,level=1}={}){
  const n=Math.ceil(dur*sr),f0=new Float32Array(n),amp=new Float32Array(n),r=rng(seed);let t=.4;
  while(t<dur-1){const syl=3+Math.floor(r()*8);
    for(let s=0;s<syl&&t<dur-.5;s++){const d=.13+r()*.12,tone=Math.floor(r()*4),b=base*(1+.18*gauss(r));
      const s0=Math.floor(t*sr),s1=Math.min(n,Math.floor((t+d)*sr));
      for(let i=s0;i<s1;i++){const x=(i-s0)/(s1-s0);const c=tone===0?1.12+.02*x:tone===1?.92+.28*x:tone===2?1-.22*Math.sin(Math.PI*x)+.05*x:1.25-.45*x;
        f0[i]=b*c*(1-.12*(s/syl));amp[i]=Math.max(0,Math.sin(Math.PI*Math.min(1,x)))**.6*level}
      t+=d+(r()<.3?.05:.012)}
    t+=.25+r()*.8}
  return voiceFromF0(f0,amp,{sr,seed:seed+50,breath:.05});
}
/* 亂吼：一直很大聲、音高大幅亂滑、沙啞 */
function shout(dur,{sr=48000,seed=9}={}){
  const n=Math.ceil(dur*sr),f0=new Float32Array(n),amp=new Float32Array(n),r=rng(seed);let t=.5;
  while(t<dur-1){const d=.35+r()*1.1,a=220+r()*330,b=180+r()*420,s0=Math.floor(t*sr),s1=Math.min(n,Math.floor((t+d)*sr));
    let w=0;for(let i=s0;i<s1;i++){const x=(i-s0)/(s1-s0);w+=gauss(r)*.0009;w*=.9998;f0[i]=Math.max(120,(a+(b-a)*x)*(1+.10*Math.sin(TAU*x*(1.5+d))+w));amp[i]=Math.max(0,Math.min(1,x*12,(1-x)*10))}
    t+=d+.06+r()*.35}
  return voiceFromF0(f0,amp,{sr,seed:seed+50,breath:.12,rough:.55});
}

/* 喇叭漏進麥克風：延遲＋房間殘響＋喇叭頻寬 */
function leak(L,R,{sr=48000,delay=.09,rt=.35,gain=.1,seed=21,lo=140,hi=7000}={}){
  const n=L.length,out=new Float32Array(n),r=rng(seed),d0=Math.floor(delay*sr);
  const taps=[[0,1]];for(let k=0;k<26;k++){const t=.004+r()*rt*.8;taps.push([Math.floor(t*sr),(r()<.5?-1:1)*.55*Math.exp(-6.9*t/rt)])}
  const m=new Float32Array(n);let hp=0,px=0,lp=0;const a=Math.exp(-TAU*lo/sr),b=1-Math.exp(-TAU*hi/sr);
  for(let i=0;i<n;i++){const x=(L[i]+R[i])/2;hp=a*(hp+x-px);px=x;lp+=b*(hp-lp);m[i]=lp}
  taps.forEach(([t,g])=>{const o=d0+t;for(let i=o;i<n;i++)out[i]+=m[i-o]*g});
  for(let i=0;i<n;i++)out[i]*=gain;return out;
}
function noise(n,rms,seed=33){const r=rng(seed),o=new Float32Array(n);let p=0;for(let i=0;i<n;i++){p=.92*p+(r()*2-1)*.4;o[i]=p*rms*1.7}return o}
const mix=(...a)=>{const n=Math.max(...a.map(x=>x.length)),o=new Float32Array(n);a.forEach(x=>{for(let i=0;i<x.length;i++)o[i]+=x[i]});return o};
const scale=(x,g)=>x.map(v=>v*g);
const rms=x=>{let s=0;for(let i=0;i<x.length;i++)s+=x[i]*x[i];return Math.sqrt(s/x.length)};
function wav(chs,sr){const n=chs[0].length,c=chs.length,b=new ArrayBuffer(44+n*c*2),v=new DataView(b);const w=(o,s)=>[...s].forEach((ch,i)=>v.setUint8(o+i,ch.charCodeAt(0)));
  w(0,'RIFF');v.setUint32(4,36+n*c*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,c,true);v.setUint32(24,sr,true);v.setUint32(28,sr*c*2,true);v.setUint16(32,c*2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*c*2,true);
  let o=44;for(let i=0;i<n;i++)for(let k=0;k<c;k++){v.setInt16(o,Math.max(-1,Math.min(1,chs[k][i]))*32767,true);o+=2}return b}
return{rng,gauss,hz,song,backing,sing,singOff,speak,shout,leak,noise,mix,scale,rms,wav,voiceFromF0};
});
