/* Joe是要歡唱：評分引擎。純運算、不碰畫面，Node 與 Worker 都能跑。
   輸入：麥克風＋（本機歌才有）左右原始聲道＋喇叭實際播出的聲音。
   聲音只在記憶體裡算完就丟，不存、不傳。
   作法：
   1. 用「喇叭播出的聲音」估計漏進麥克風的份量（分頻段增益＋延遲），從麥克風頻譜扣掉。
   2. 剩下的做自相關找音高。
   3. 唱完後比對：原唱旋律（左右聲道相減或中央聲道）、伴奏和聲、半音格線、穩定度、進出拍。
   4. 把「整首平移 -6..+5 半音」都比一遍，看 0 是不是最合，用來判斷參考旋律可不可信、是不是整首偏了。 */
(function(root,make){const m=make();if(typeof module==='object'&&module.exports)module.exports=m;else root.KtvScore=m})(typeof self!=='undefined'?self:globalThis,function(){
const TAU=Math.PI*2,clamp=(x,a,b)=>x<a?a:x>b?b:x,lin=(x,a,b)=>clamp((x-a)/(b-a),0,1);
const med=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]};
const pct=(a,q)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*s.length))]};
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
const fold=d=>{d%=12;if(d>6)d-=12;if(d<-6)d+=12;return d};

class FFT{
  constructor(n){this.n=n;this.c=new Float32Array(n/2);this.s=new Float32Array(n/2);for(let i=0;i<n/2;i++){this.c[i]=Math.cos(TAU*i/n);this.s[i]=-Math.sin(TAU*i/n)}
    this.r=new Uint32Array(n);const b=Math.log2(n);for(let i=0;i<n;i++){let x=i,y=0;for(let k=0;k<b;k++){y=y<<1|x&1;x>>=1}this.r[i]=y}}
  run(a,b){const n=this.n,r=this.r;for(let i=0;i<n;i++){const j=r[i];if(j>i){let t=a[i];a[i]=a[j];a[j]=t;t=b[i];b[i]=b[j];b[j]=t}}
    for(let h=1;h<n;h<<=1){const st=n/(h<<1);for(let i=0;i<n;i+=h<<1)for(let k=0,w=0;k<h;k++,w+=st){const p=i+k,q=p+h,c=this.c[w],s=this.s[w],x=a[q]*c-b[q]*s,y=a[q]*s+b[q]*c;a[q]=a[p]-x;b[q]=b[p]-y;a[p]+=x;b[p]+=y}}}
}

const N=1024,F=2048,HOP=320,DEC=3,H=F/2+1;
class Engine{
  constructor(o={}){
    this.sr=o.sr||48000;this.fs=this.sr/DEC;this.hasRef=!!o.hasRef;this.leakDb=o.leakDb??null;this.fps=this.fs/HOP;
    // 降取樣濾波器
    const T=48;this.fir=new Float32Array(T);let s=0;for(let i=0;i<T;i++){const x=i-(T-1)/2,fc=.42/DEC*1;this.fir[i]=(x===0?2*fc:Math.sin(TAU*fc*x)/(Math.PI*x))*(.54-.46*Math.cos(TAU*i/(T-1)));s+=this.fir[i]}for(let i=0;i<T;i++)this.fir[i]/=s;
    this.CH=4;this.hist=[...Array(this.CH)].map(()=>new Float32Array(T));this.hp=0;this.dc=0;
    this.buf=[...Array(this.CH)].map(()=>new Float32Array(N));this.fill=0;
    this.fft=new FFT(F);this.win=new Float32Array(N);for(let i=0;i<N;i++)this.win[i]=.5-.5*Math.cos(TAU*(i+.5)/N);
    // 窗函數自相關（補償長延遲衰減）
    const a=new Float32Array(F),b=new Float32Array(F);a.set(this.win);this.fft.run(a,b);for(let i=0;i<F;i++){a[i]=a[i]*a[i]+b[i]*b[i];b[i]=0}this.fft.run(a,b);this.wac=new Float32Array(400);for(let i=0;i<400;i++)this.wac[i]=a[i]/a[0];
    this.hz=this.fs/F;
    // 頻段
    this.NB=22;this.band=new Uint8Array(H).fill(255);const lo=110,hi=Math.min(6400,this.fs*.45);for(let k=1;k<H;k++){const f=k*this.hz;if(f>=lo&&f<hi)this.band[k]=Math.min(this.NB-1,Math.floor(Math.log(f/lo)/Math.log(hi/lo)*this.NB))}
    this.G=new Float32Array(this.NB).fill(-60);this.gN=0;this.LAG=36;this.lag=4;this.corr=0;
    this.outH=[];                                             // 喇叭頻譜歷史（含殘響拖尾）
    this.prevOut=new Float32Array(H);
    this.envM=[];this.envO=[];
    // 和聲
    this.cbuf=new Float32Array(4096);this.cf=new FFT(4096);this.cw=new Float32Array(4096);for(let i=0;i<4096;i++)this.cw[i]=.5-.5*Math.cos(TAU*i/4096);
    // 每格紀錄
    this.fr=[];this.chroma=[];this.semi=0;this.noise=-90;this.noiseQ=[];
    this.A=new Float32Array(F);this.B=new Float32Array(F);
  }
  setShift(s){this.semi=s}
  /* chs：[麥克風, 左, 右, 播出]，沒有的給 null */
  push(chs){
    const n=chs[0].length,T=this.fir.length,need=n/DEC;
    this.dp=this.dp||0;                                       // 降取樣相位
    for(let i=0;i<n;i++){
      for(let c=0;c<this.CH;c++){const h=this.hist[c];h.copyWithin(0,1);h[T-1]=chs[c]?chs[c][i]:0}
      if(++this.dp<DEC)continue;this.dp=0;
      for(let c=0;c<this.CH;c++){if(!chs[c]){this.buf[c][this.fill]=0;continue}const h=this.hist[c],f=this.fir;let s=0;for(let k=0;k<T;k++)s+=h[k]*f[k];this.buf[c][this.fill]=s}
      if(++this.fill===N){this.frame();for(let c=0;c<this.CH;c++)this.buf[c].copyWithin(0,HOP);this.fill=N-HOP}
    }
  }
  spec2(x,y){ // 兩個實數訊號一次轉，回傳兩個功率譜
    const A=this.A,B=this.B,w=this.win;for(let i=0;i<N;i++){A[i]=x[i]*w[i];B[i]=y[i]*w[i]}A.fill(0,N);B.fill(0,N);this.fft.run(A,B);
    const P=new Float32Array(H),Q=new Float32Array(H),X=[new Float32Array(H),new Float32Array(H),new Float32Array(H),new Float32Array(H)];
    for(let k=0;k<H;k++){const j=(F-k)%F,ar=(A[k]+A[j])/2,ai=(B[k]-B[j])/2,br=(B[k]+B[j])/2,bi=(A[j]-A[k])/2;P[k]=ar*ar+ai*ai;Q[k]=br*br+bi*bi;X[0][k]=ar;X[1][k]=ai;X[2][k]=br;X[3][k]=bi}
    return{P,Q,X};
  }
  /* 兩個功率譜各自找音高（自相關），一次反轉換完成 */
  pitch2(P,Q,fmin=75,fmax=950){
    const A=this.A,B=this.B,lo=Math.ceil(90/this.hz),hi=Math.min(H-1,Math.floor(4200/this.hz));A.fill(0);B.fill(0);
    for(let k=lo;k<=hi;k++){const a=P?Math.cbrt(P[k]*P[k]):0,b=Q?Math.cbrt(Q[k]*Q[k]):0;A[k]=A[F-k]=a;B[k]=B[F-k]=b}
    this.fft.run(A,B);const t0=Math.floor(this.fs/fmax),t1=Math.min(398,Math.ceil(this.fs/fmin)),out=[];
    for(const R of[A,B]){const z=R[0];if(!(z>1e-12)){out.push([0,0]);continue}
      let mx=0;for(let t=t0;t<=t1;t++){const v=R[t]/this.wac[t];if(v>mx&&R[t]>=R[t-1]&&R[t]>=R[t+1])mx=v}
      let f=0,c=0;if(mx>0)for(let t=t0;t<=t1;t++){const v=R[t]/this.wac[t];if(v>=mx*.87&&R[t]>=R[t-1]&&R[t]>=R[t+1]){const a=R[t-1]/this.wac[t-1],b=v,d=R[t+1]/this.wac[t+1],q=a-2*b+d,o=q?clamp(.5*(a-d)/q,-.5,.5):0;f=this.fs/(t+o);c=b/z;break}}
      out.push([f,c])}
    return out;
  }
  frame(){
    const i=this.fr.length,b=this.buf,NB=this.NB,band=this.band;
    // 麥克風去直流
    const {P:Pm0,Q:Po}=this.spec2(b[0],b[3]);let Pm=Pm0;
    const eb=new Float32Array(NB),ob=new Float32Array(NB);let em=0;
    for(let k=1;k<H;k++){const d=band[k];if(d===255)continue;eb[d]+=Pm[k];em+=Pm[k]}
    const S=N*N*.0938;                                        // 正規化成大約 dBFS
    const lvl=10*Math.log10(em/S+1e-10);
    let lk=0,clean=Pm;
    if(this.hasRef){
      // 播出聲音的頻譜＋殘響拖尾
      const cur=new Float32Array(H);let eo=0;for(let k=1;k<H;k++){cur[k]=Math.max(Po[k],this.prevOut[k]*.62);if(band[k]!==255)eo+=Po[k]}this.prevOut=cur;
      this.outH.push(cur);if(this.outH.length>this.LAG+2)this.outH.shift();
      this.envM.push(Math.log(em+1e-7));this.envO.push(Math.log(eo+1e-7));
      const o=this.outH[this.outH.length-1-this.lag];
      if(o){for(let k=1;k<H;k++){const d=band[k];if(d!==255)ob[d]+=o[k]}
        // 每頻段追蹤「麥克風／喇叭」比值的低分位數 = 漏音增益
        // 只在「整體比值接近最低」的格子更新：那是沒人唱、只有漏音的時候。跟著原唱一起唱的人才不會被當成漏音扣掉
        let so=0;for(let d=0;d<NB;d++)so+=ob[d];
        if(so>1e-3){const rt=10*Math.log10((em+1e-9)/so);this.rq=this.rq==null?rt:this.rq+(rt<this.rq?-1.2*Math.max(1,(this.rq-rt)/6):.09);
          if(rt<this.rq+4.5){const st=Math.max(.3,8/(1+this.gN*.12));this.gN++;for(let d=0;d<NB;d++){if(ob[d]<1e-4)continue;const r=10*Math.log10((eb[d]+1e-9)/ob[d]);this.G[d]+=st*(r<this.G[d]?-.4:.6)}}}
        const g=new Float32Array(NB),on=this.corr>.22;for(let d=0;d<NB;d++)g[d]=on?10**((this.G[d]+4.5)/10):0;
        clean=new Float32Array(H);let ec=0;for(let k=1;k<H;k++){const d=band[k];if(d===255)continue;const l=o[k]*g[d]*1.4;lk+=l;clean[k]=Math.max(0,Pm[k]-l);ec+=clean[k]}
        this.ec=ec}
      if(i%50===49)this.align();
    }
    const cl=hasE(clean,band);
    // 參考：左右相減（KTV 雙聲道檔的原唱）與中央聲道（一般 MV 的人聲）
    let rd=[0,0],rc=[0,0],dl=-99,cc=-99;
    if(this.hasRef){
      const {X}=this.spec2(b[1],b[2]),D=new Float32Array(H),C=new Float32Array(H);let ed=0,es=0,ecn=0;
      for(let k=1;k<H;k++){const mr=X[0][k]+X[2][k],mi=X[1][k]+X[3][k],sr=X[0][k]-X[2][k],si=X[1][k]-X[3][k],m=(mr*mr+mi*mi)/4,s=(sr*sr+si*si)/4;D[k]=s;const f=k*this.hz;C[k]=f<180?0:Math.max(0,m-3*s);if(band[k]!==255){ed+=s;es+=m;ecn+=C[k]}}
      dl=10*Math.log10(ed/S+1e-10);cc=10*Math.log10(ecn/S+1e-10);this.ml=10*Math.log10(es/S+1e-10);
      const[a,c]=this.pitch2(D,C);rd=a;rc=c;
      // 和聲（每 5 格一次，用較長的窗）
      const mono=this.cbuf;mono.copyWithin(0,HOP);for(let j=0;j<HOP;j++)mono[4096-HOP+j]=(b[1][N-HOP+j]+b[2][N-HOP+j])/2;
      if(i%5===4){const a4=new Float32Array(4096),b4=new Float32Array(4096);for(let j=0;j<4096;j++)a4[j]=mono[j]*this.cw[j];this.cf.run(a4,b4);
        const ch=new Float32Array(12),hz4=this.fs/4096;let sum=0;for(let k=Math.ceil(180/hz4);k<1400/hz4;k++){const p=Math.sqrt(a4[k]*a4[k]+b4[k]*b4[k]),pl=Math.sqrt(a4[k-1]**2+b4[k-1]**2),pr=Math.sqrt(a4[k+1]**2+b4[k+1]**2);if(p>=pl&&p>=pr){const f=(k+.5*(pl-pr)/(pl-2*p+pr||1))*hz4;const m=69+12*Math.log2(f/440);ch[((Math.round(m)%12)+12)%12]+=p;sum+=p}}
        if(sum>0)for(let k=0;k<12;k++)ch[k]/=sum;this.chroma.push(ch)}
    }
    const[[f,c]]=this.pitch2(clean,null);
    // 環境底噪：低分位數追蹤
    this.noise+=lvl<this.noise?(lvl-this.noise)*.3:.03;
    const clv=10*Math.log10(cl/S+1e-10),snr=this.hasRef?10*Math.log10((cl+1e-9)/(lk+1e-9)):99;
    const m=f?69+12*Math.log2(f/440):0;
    const x={l:clv,raw:lvl,m,c,snr,s:this.semi,d:rd[0]?69+12*Math.log2(rd[0]/440):0,dc:rd[1],dl,q:rc[0]?69+12*Math.log2(rc[0]/440):0,qc:rc[1],ql:cc,ml:this.ml??-99,nz:this.noise};
    this.fr.push(x);this.live(x);
  }
  /* 即時：給電視上的小燈與音高線 */
  live(x){const th=this.gate();const v=x.l>th&&x.c>.5&&(!this.hasRef||x.snr>1);x.v=v;this.now={t:this.fr.length/this.fps,m:v?x.m:0,v,l:x.raw}}
  gate(){
    if(this.leakDb!=null&&!this.hasRef)return Math.max(this.leakDb+7,-58);
    if(this.hasRef)return Math.max(-58,this.noise+7);
    // 只有麥克風：以開頭幾秒（前奏通常沒人唱）當漏音基準
    const n=Math.min(this.fr.length,Math.round(this.fps*8));if(this.fr.length%25===0||this.base==null)this.base=n?floorOf(this.fr,n):-60;
    return Math.max(-58,this.base+8);
  }
  /* 估計喇叭→麥克風延遲：能量起伏的互相關 */
  align(){
    const n=Math.min(this.envM.length,1000),a=this.envM.slice(-n),b=this.envO.slice(-n);if(n<150)return;
    const d=x=>{const y=new Float32Array(n);for(let i=2;i<n;i++)y[i]=clamp(x[i]-x[i-2],-.5,2);const m=y.reduce((p,q)=>p+q,0)/n;for(let i=0;i<n;i++)y[i]-=m;return y};
    const x=d(a),y=d(b);let sx=0,sy=0;for(let i=0;i<n;i++){sx+=x[i]*x[i];sy+=y[i]*y[i]}
    let best=0,bl=this.lag;for(let l=0;l<this.LAG;l++){let s=0;for(let i=l;i<n;i++)s+=x[i]*y[i-l];s/=Math.sqrt(sx*sy)+1e-9;if(s>best){best=s;bl=l}}
    this.corr=best;if(best>.22&&bl!==this.lag){this.lag=bl;this.gN=Math.min(this.gN,30)}
  }
  result(){return evaluate(this)}
}
/* 只有麥克風時的底線：前奏的中位數，或整首偏安靜處＋4dB，取較低者 */
function floorOf(fr,n0){const all=fr.length>400?fr.filter((_,i)=>i%3===0):fr;return Math.min(pct(fr.slice(0,n0).map(f=>f.raw),.5),pct(all.map(f=>f.raw),.12)+4)}
function hasE(P,band){let s=0;for(let k=1;k<H;k++)if(band[k]!==255)s+=P[k];return s}

/* 把有聲音的格子切成一個個音 */
function segs(p,ok,min=6){
  const out=[];let st=-1,gap=0;const close=e=>{if(st>=0&&e-st>=min)out.push([st,e]);st=-1};
  for(let i=0;i<=p.length;i++){const v=i<p.length&&ok[i];
    if(!v){if(st>=0&&++gap>2){close(i-gap+1);gap=0}continue}
    if(st>=0){const r=[];for(let j=Math.max(st,i-6);j<i;j++)if(ok[j])r.push(p[j]);const m=med(r);
      if(Math.abs(p[i]-m)>.75){const nx=[];for(let j=i;j<Math.min(p.length,i+4);j++)if(ok[j])nx.push(p[j]);if(nx.length>=2&&Math.abs(med(nx)-m)>.7){close(i-gap);st=i}}}
    else st=i;
    gap=0}
  return out;
}
function segStat(p,ok,[a,b]){
  const xs=[],ys=[];for(let i=a;i<b;i++)if(ok[i]){xs.push(i-a);ys.push(p[i])}
  // 掐頭去尾（滑進、滑出）
  const k=ys.length>9?2:1,X=xs.slice(k,ys.length-k),Y=ys.slice(k,ys.length-k),n=Y.length;if(n<3)return{m:med(ys),sl:99,sd:9,n:ys.length,a,b};
  const mx=mean(X),my=mean(Y);let sxy=0,sxx=0;for(let i=0;i<n;i++){sxy+=(X[i]-mx)*(Y[i]-my);sxx+=(X[i]-mx)**2}const sl=sxx?sxy/sxx:0;
  let e=0;for(let i=0;i<n;i++)e+=(Y[i]-my-sl*(X[i]-mx))**2;
  let zc=0,pz=0;for(let i=1;i<n;i++){const u=Y[i]-my-sl*(X[i]-mx),w=Y[i-1]-my-sl*(X[i-1]-mx);if(u*w<0)zc++}
  return{m:med(Y),sl,sd:Math.sqrt(e/n),n:ys.length,a,b,zc};
}

function evaluate(E,range){
  const fr=range?E.fr.slice(...range):E.fr,n=fr.length,fps=E.fps,T=n/fps,off=range?range[0]:0;
  const res={status:'ok',total:0,pitch:0,stable:0,rhythm:null,spirit:0,sec:0,dur:T,shift:0,detail:{}};
  if(n<fps*3){res.status='short';return res}
  // 1. 哪些格子是在唱
  let th;
  if(E.leakDb!=null&&!E.hasRef)th=Math.max(E.leakDb+7,-58);
  else if(E.hasRef)th=Math.max(-58,pct(fr.map(f=>f.l),.08)+6);
  else th=Math.max(-58,floorOf(E.fr,Math.min(E.fr.length,Math.round(fps*8)))+8);
  const ok=new Uint8Array(n),loud=new Uint8Array(n),p=new Float32Array(n);
  for(let i=0;i<n;i++){const f=fr[i];loud[i]=f.l>th&&(!E.hasRef||f.snr>0)?1:0;ok[i]=loud[i]&&f.c>.52&&f.m>30?1:0;p[i]=f.m}
  // 八度跳動修正＋中值濾波
  for(let i=1;i<n;i++)if(ok[i]&&ok[i-1]){const d=p[i]-p[i-1];if(Math.abs(Math.abs(d)-12)<.6)p[i]-=Math.sign(d)*12}
  const q=p.slice();for(let i=1;i<n-1;i++)if(ok[i]&&ok[i-1]&&ok[i+1]){const a=p[i-1],b=p[i],c=p[i+1];q[i]=Math.max(Math.min(a,b),Math.min(Math.max(a,b),c))}
  let vs=0,ls=0;for(let i=0;i<n;i++){vs+=ok[i];ls+=loud[i]}
  res.sec=vs/fps;const D=res.detail;D.loudSec=ls/fps;D.th=th;
  // 漏音把關：有聲格子要比沒聲格子明顯大聲
  const lv=[],ln=[];for(let i=0;i<n;i++)(ok[i]?lv:ln).push(fr[i].raw);D.contrast=lv.length&&ln.length?med(lv)-med(ln):0;
  const need=Math.max(3,Math.min(8,T*.05));
  if(!E.hasRef&&E.leakDb!=null&&res.sec>=need&&med(lv)<E.leakDb+9){res.status='leak';return res}
  // 本機歌：麥克風聽到的大多是喇叭（漏音佔一半以上），又沒聽到多少人聲 → 分不出誰在唱，不硬給分
  if(E.hasRef){let mk=0,mc=0;for(let i=0;i<n;i++)if(fr[i].raw>E.noise+12){mc++;if(fr[i].snr<3)mk++}D.mask=mc?mk/mc:0;if(D.mask>.6&&res.sec<T*.24&&res.sec>=need){res.status='leak';return res}}
  if(res.sec<need){res.status=D.loudSec>res.sec*3&&D.loudSec>need*1.5?'noise':res.sec<1.2?'silent':'few';return res}
  // 2. 音的切段與穩定度
  const sg=segs(q,ok).map(s=>segStat(q,ok,s)),fpsl=fps;let good=0,all=0;const G=[];
  sg.forEach(s=>{all+=s.n;s.ok=s.n>=8&&Math.abs(s.sl)*fpsl<3.2&&s.sd<.42;if(s.ok){good+=s.n;G.push(s)}});
  D.stableFrac=good/Math.max(1,vs);D.notes=G.length;D.long=G.filter(s=>s.n>fps*.6).length;
  const jit=G.length?G.reduce((a,s)=>a+s.sd*s.n,0)/good:.5;D.jitter=jit;
  // 清晰度：沙啞亂吼會低
  D.clarity=mean([...ok.keys()].filter(i=>loud[i]).map(i=>fr[i].c));
  // 3. 半音格線（調音偏移自動校正）
  let cx=0,cy=0;G.forEach(s=>{cx+=s.n*Math.cos(TAU*s.m);cy+=s.n*Math.sin(TAU*s.m)});const tune=Math.atan2(cy,cx)/TAU;D.tune=tune;D.gridR=good?Math.hypot(cx,cy)/good:0;
  const grid=lin(D.gridR,.04,.7);D.grid=grid;
  // 音階一致性：唱的音是否集中在某個大調音階
  const pc=new Float32Array(12);G.forEach(s=>pc[((Math.round(s.m-tune)%12)+12)%12]+=s.n);let bestK=0;for(let k=0;k<12;k++){let s=0;[0,2,4,5,7,9,11].forEach(d=>s+=pc[(d+k)%12]);bestK=Math.max(bestK,s)}D.diatonic=good?bestK/good:0;
  // 4. 和原唱旋律比（本機歌）
  let pitchRef=null,refTrust=0,best=null;
  if(E.hasRef){
    const refs=[['d',f=>f.d,f=>f.dc,f=>f.dl],['q',f=>f.q,f=>f.qc,f=>f.ql]];
    refs.forEach(([nm,gp,gc,gl])=>{
      const lvR=fr.map(gl),top=pct(lvR,.95),ref=new Float32Array(n),rv=new Uint8Array(n);let rn=0;
      for(let i=0;i<n;i++)if(lvR[i]>Math.max(-62,top-24)&&gc(fr[i])>.55&&gp(fr[i])>40){rv[i]=1;ref[i]=gp(fr[i])+fr[i].s;rn++}
      if(rn<fps*4)return;
      // 左右相減的聲道平常安靜、只在唱的時候有聲音 → 才是「原唱／伴唱」雙聲道檔
      let quiet=0;for(let i=0;i<n;i++)if(lvR[i]<fr[i].ml-24)quiet++;quiet/=n;
      const M=(l,s)=>{let a=0,c=0;for(let i=l;i<n;i++)if(ok[i]&&rv[i-l]){const d=Math.abs(fold(q[i]-ref[i-l]-s));a+=1-lin(d,.4,1.05);c++}return c>fps*3?[a/c,c]:[0,c]};
      let b={m:-1};for(let l=0;l<=Math.round(fps*.55);l+=2)for(let s=-6;s<6;s++){const[m,c]=M(l,s);if(m>b.m)b={m,l,s,c}}
      if(b.m<0)return;
      const row=[];for(let s=-6;s<6;s++)row.push(M(b.l,s)[0]);const con=b.m-med(row);
      // 參考旋律自己像不像人聲旋律（音連續、不是和弦亂跳）
      const rs=segs(ref,rv).map(s=>segStat(ref,rv,s));const cont=rs.filter(s=>s.n>=7).reduce((a,s)=>a+s.n,0)/rn;
      const zero=M(b.l,0)[0];
      // 人聲的音高會微微晃動，鋼琴、吉他不會：用這點分辨參考旋律是不是人唱的
      const rl=rs.filter(s=>s.n>=10),rsd=rl.length?med(rl.map(s=>s.sd+Math.abs(s.sl)*2)):0;
      const voice=nm==='d'&&quiet>.12&&quiet<.95&&cont>.6&&rsd>.05,human=cont>.55&&rsd>.05&&rl.length>6;
      const w=(con>.45?2:voice?1:0)+con;
      if(!best||w>best.w)best={nm,...b,con,cont,zero,row,ref,rv,rn,voice,quiet,w,rsd,human};
    });
    if(best){D.ref={src:best.nm,lagMs:Math.round(best.l/fps*1000),shift:best.s,match:+best.m.toFixed(2),zero:+best.zero.toFixed(2),con:+best.con.toFixed(2),cont:+best.cont.toFixed(2)};
      D.ref.quiet=+best.quiet.toFixed(2);D.ref.rsd=+best.rsd.toFixed(3);
      if(best.con>.45){refTrust=1;res.shift=best.s;
        pitchRef=best.s===0?lin(best.zero,.22,.86):Math.min(.34,lin(best.m,.22,.86)*.34)}
      else if(best.voice){refTrust=1;pitchRef=lin(best.zero,.22,.86)}
      else if(best.human)D.melody=lin(best.zero,.22,.86)}               // 一般 MV：中央聲道聽得出人聲旋律，但和你唱的對不上
    // 和聲：唱的音落在伴奏和弦裡的程度，同樣平移比較
    const Hs=new Float32Array(12);let w=0;const L=best&&refTrust?best.l:Math.round(.12*fps);
    G.forEach(s=>{const i0=Math.max(0,Math.floor((s.a+off-L)/5)),i1=Math.min(E.chroma.length,Math.ceil((s.b+off-L)/5)+1);for(let i=i0;i<i1;i++){const c=E.chroma[i];for(let k=0;k<12;k++)Hs[k]+=c[((Math.round(s.m-fr[s.a].s-tune*.5)-k)%12+12)%12]*s.n/(i1-i0)}w+=s.n});
    if(w>fps*3){const h=[...Hs].map(x=>x/w),hm=mean(h),sd=Math.sqrt(mean(h.map(x=>(x-hm)**2)))||1;D.harm=+((h[0]-hm)/sd).toFixed(2);D.harmBest=h.indexOf(Math.max(...h))}
  }
  // 音準總結
  const gridP=.45*grid+.55*lin(D.diatonic,.64,.88);D.gridP=gridP;
  let P;
  if(pitchRef!=null)P=refTrust*(.86*pitchRef+.14*Math.min(gridP,pitchRef+.25))+(1-refTrust)*gridP;
  else if(D.harm!=null)P=.35*gridP+.65*lin(D.harm,.2,2.1)*(D.harmBest===0?1:.7);
  else P=gridP;
  if(pitchRef==null&&D.melody!=null)P=.3*P+.7*Math.min(P,D.melody+.12);
  const steady=lin(D.stableFrac,.22,.74);                    // 說話、亂吼的音高一直滑，會很低
  P*=(.3+.7*lin(D.stableFrac,.2,.5))*(.35+.65*lin(good/fps,1.5,6));   // 穩定的音太少時，剛好落在格線上不算準
  const ST=.7*steady+.3*(1-lin(jit,.1,.36));
  // 5. 節奏：和原唱的進出拍重疊（只有本機歌、而且參考可信才評）
  let R=null;
  if(best&&refTrust&&best.rv){const l=best.l;let a=0,b=0,c=0;const ex=dilate(best.rv,6),sx=dilate(ok,4);for(let i=l;i<n;i++){const x=sx[i],y=ex[i-l];a+=x&y;b+=x;c+=y}const pr=a/Math.max(1,b),rc=a/Math.max(1,c);D.prec=pr;D.rec=rc;
    // 每個音的起點差
    const on=(v)=>{const o=[];for(let i=3;i<n;i++)if(v[i]&&!v[i-1]&&!v[i-2]&&!v[i-3])o.push(i);return o};const om=on(ok),or=on(best.rv).map(x=>x+l),dd=[];or.forEach(x=>{let b=99;om.forEach(y=>{if(Math.abs(y-x)<Math.abs(b))b=y-x});if(Math.abs(b)<fps*.6)dd.push(b/fps)});const md=med(dd),sp=dd.length?mean(dd.map(x=>Math.min(.4,Math.abs(x-md)))):.4;D.onset=sp;
    R=.55*lin(2*pr*rc/(pr+rc+1e-9),.45,.92)+.45*(1-lin(sp,.05,.3));
    R*=.4+.6*lin(D.stableFrac,.15,.5)}
  // 6. 投入：唱了多少、有沒有長音、抖音、強弱
  const expct=best&&refTrust?best.rn/fps:T*.42,cov=Math.min(1,res.sec/(expct*.85+1e-9)),dyn=pct(lv,.9)-pct(lv,.2);D.cov=cov;D.dyn=dyn;
  const vib=G.filter(s=>s.n>fps*.5&&s.sd>.06&&s.sd<.45&&s.zc>=s.n/fps*6).length;D.vib=vib;
  const SP=(.72*cov+.16*Math.min(1,D.long/Math.max(3,T/18))+.12*lin(dyn,2,9))*(.55+.45*lin(D.stableFrac,.15,.45));
  // 總分
  const W=R==null?{p:.52,s:.24,r:0,e:.24}:{p:.48,s:.18,r:.16,e:.18};
  let tot=W.p*P+W.s*ST+W.r*(R||0)+W.e*SP;
  tot*=.52+.48*P**.6;                                        // 音準是門票：音不準，其他再好也拉不高
  tot*=lin(cov,.0,.35)*.35+.65;                              // 只唱兩句不會高分
  const show=x=>Math.round(clamp(30+70*x**.78,0,100));
  res.raw=tot;res.pitch=Math.round(100*P**.8);res.stable=Math.round(100*ST**.8);res.rhythm=R==null?null:Math.round(100*R**.8);res.spirit=Math.round(100*SP**.8);
  res.total=Math.min(100,show(tot));
  if(E.hasRef&&!refTrust&&D.harm==null)D.note='參考不足';
  return res;
}
function dilate(v,k){const o=new Uint8Array(v.length);for(let i=0;i<v.length;i++)if(v[i])for(let j=Math.max(0,i-k);j<=Math.min(v.length-1,i+k);j++)o[j]=1;return o}
return{Engine,evaluate,FFT};
});
