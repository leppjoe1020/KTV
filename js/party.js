/* 播放畫面疊層：待機海報、評分、倒數、表情、接力。只負責畫，不碰播放 */
class KtvStage{
  constructor(root,{fx}){
    this.root=root;this.sfx=fx;this.$=q=>root.querySelector(q);
    const mk=(id,tag='div')=>{const e=document.createElement(tag);e.id=id;e.hidden=true;root.appendChild(e);return e};
    this.pitch=mk('pitch');this.pitch.innerHTML='<canvas width="260" height="60"></canvas><span></span>';this.relayEl=mk('relay');this.chip=mk('nyChip');this.noteEl=mk('tvNote');
    this.mini=mk('qrMini');this.sc=mk('scoreBox');this.sc.className='fill score';this.sc.style.zIndex=5;this.fly=mk('fly');this.fly.hidden=false;this.ny=mk('ny');this.cv=mk('fx','canvas');this.trail=[];this.parts=[];
    this.calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
  }
  static esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  static qr(text){try{const q=qrcode(0,'M');q.addData(text);q.make();const n=q.getModuleCount();let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+=`M${x+2} ${y+2}h1v1h-1z`;return`<svg viewBox="0 0 ${n+4} ${n+4}" width="${n*5}" shape-rendering="crispEdges" role="img" aria-label="手機點歌 QR 碼"><path fill="#fff" d="M0 0h${n+4}v${n+4}H0z"/><path fill="#2a0a19" d="${d}"/></svg>`}catch{return''}}
  board(list,me,n=6){const e=KtvStage.esc;return list?.length?`<div class="top"><h3>今晚排行榜</h3><ol>${list.slice(0,n).map((s,i)=>`<li class="${s.id===me?'me':''}"><span>第${i+1}</span><span>${e(s.who||'神秘歌手')}<i>${e(s.title)}</i></span><em>${s.total}</em></li>`).join('')}</ol></div>`:''}
  /* 電視下緣的一句話：出狀況時告訴大家現在怎麼了，幾秒後自己收掉 */
  note(x,ms=7000){clearTimeout(this.nt2);this.noteEl.hidden=!x;this.noteEl.textContent=x||'';if(x)this.nt2=setTimeout(()=>{this.noteEl.hidden=true},ms)}
  /* 待機海報：QR＋排行榜。手機連不上時，QR 的位置改成說明怎麼用歌號點 */
  idle(d={}){
    const el=this.$('#idle'),e=KtvStage.esc,q=d.qr?KtvStage.qr(d.qr):'',o=!q&&d.off?'<div class="qr off"><strong>手機點歌暫時連不上</strong><p>手機打開歌單看「歌號」，<br>到電腦鍵盤打號碼、按 Enter</p></div>':'',b=this.board(d.ranks,null,q||o?3:6);
    el.innerHTML=`<div class="in${q||o||b?'':' solo'}"><div><b class="big">${e(d.head||'Joe是要歡唱')}</b><p class="sub">${e(d.sub||'點一首歌，開唱！')}</p></div>${q||o||b?`<div class="side">${o}${q?`<div class="qr">${q}<strong>手機掃我點歌</strong></div>`:''}${b}</div>`:''}</div>`;
  }
  /* 評分畫面。d：{r,song,who,ranks,id,next,say,tip,parts} */
  score(d,done){
    this.miniQr('');clearTimeout(this.st);cancelAnimationFrame(this.ra);const e=KtvStage.esc,r=d.r,el=this.sc,ok=r.status==='ok';
    el.className='fill score '+(ok?(r.total>=88?'hot':r.total<60?'cool':''):'cool');
    const bar=(n,v,na)=>`<div><span>${n}</span>${v==null?`<span class="na">${na}</span>`:`<s><u data-w="${v}"></u></s><span>${v}</span>`}</div>`;
    el.innerHTML=`<div><p class="sg">${e(d.who?d.who+'・':'')}${e(d.song)}</p>${ok?`<p class="num"><span>0</span><small>分</small></p>`:''}<p class="say">${e(d.say)}</p>${d.tip?`<p class="tip">${e(d.tip)}</p>`:''}${d.parts?.length?`<div class="parts">${d.parts.map(p=>`<span>${e(p.who)} ${p.status==='ok'?p.total+' 分':'保留實力'}</span>`).join('')}</div>`:''}</div>
      <div>${ok?`<div class="bars">${bar('音準',r.pitch)}${bar('穩定',r.stable)}${bar('節奏',r.rhythm,d.local?'這個檔案沒有原唱可比對':'YouTube 歌不評節奏')}${bar('投入',r.spirit)}</div>`:''}${this.board(d.ranks,d.id,ok?4:6)}</div>
      <div class="next">${d.next?'下一首：'+e(d.next):'下一首還沒點，拿起手機點一首'}</div>`;
    el.hidden=false;this.sdone=done;
    if(ok){this.sfx('drum');const n=el.querySelector('.num span'),t0=performance.now(),D=this.calm?1:1700;const step=t=>{const x=Math.min(1,(t-t0)/D);n.textContent=Math.round(r.total*(1-(1-x)**3));if(x<1)this.ra=requestAnimationFrame(step);else{this.sfx(r.total>=88?'cheer':'clap');if(r.total>=88)this.burst(r.total>=95?5:3)}};this.ra=requestAnimationFrame(step);setTimeout(()=>{n.textContent=r.total},D+400);
      requestAnimationFrame(()=>requestAnimationFrame(()=>el.querySelectorAll('u').forEach(u=>u.style.width=u.dataset.w+'%')))}
    this.st=setTimeout(()=>this.endScore(),ok?11000:5500);
  }
  /* 每首歌開頭在角落放一下 QR，晚到的人也掃得到 */
  miniQr(url,ms=18000){clearTimeout(this.mt);this.mini.hidden=!url;if(!url)return;this.mini.innerHTML=KtvStage.qr(url)+'<strong>手機掃我點歌</strong>';this.mt=setTimeout(()=>{this.mini.hidden=true},ms)}
  get scoring(){return!this.sc.hidden}
  endScore(){if(this.sc.hidden)return;clearTimeout(this.st);this.sc.hidden=true;const f=this.sdone;this.sdone=null;f&&f()}
  /* 手機丟上來的表情 */
  emoji(x,who){if(this.fly.childElementCount>24)return;const s=document.createElement('span');s.textContent=x;if(who){const m=document.createElement('small');m.textContent=who;s.appendChild(m)}s.style.left=4+Math.random()*86+'%';s.style.animationDuration=3+Math.random()*1.6+'s';this.fly.appendChild(s);setTimeout(()=>s.remove(),this.calm?1500:4800)}
  /* 右上角：麥克風有沒有聽到你、音高走向 */
  live(l,ref){
    const p=this.pitch;p.hidden=false;const c=p.querySelector('canvas'),x=c.getContext('2d'),T=this.trail;T.push([l.v?l.m:0,ref||0]);if(T.length>65)T.shift();
    const a=T.flat().filter(v=>v>0),mid=a.length?a.sort((p,q)=>p-q)[a.length>>1]:60;x.clearRect(0,0,260,60);
    [[1,'#ffffff66',9],[0,'#ffc531',5]].forEach(([k,col,w])=>{x.fillStyle=col;T.forEach((t,i)=>{if(!t[k])return;let m=t[k];while(m-mid>9)m-=12;while(mid-m>9)m+=12;x.fillRect(i*4,30-(m-mid)*3-w/2,4,w)})});
    const s=p.querySelector('span'),v=l.l>-12?'太近了':l.v?'有聽到':'評分中';if(s.textContent!==v)s.textContent=v;
  }
  liveOff(msg){this.trail=[];if(msg){this.pitch.hidden=false;this.pitch.classList.add('warn');this.pitch.querySelector('span').textContent=msg;setTimeout(()=>{this.pitch.classList.remove('warn');this.pitch.hidden=true},6000)}else this.pitch.hidden=true}
  relay(txt,pre){this.relayEl.hidden=!txt;this.relayEl.textContent=txt||'';this.relayEl.classList.toggle('pre',!!pre)}
  /* 跨年倒數。at：目標時間；duck：壓低音樂 */
  countdown(at,label,{duck}){
    clearInterval(this.nt);this.nyAt=at;if(!at){this.chip.hidden=true;this.ny.hidden=true;return}
    let last=null,ended=false;const tick=()=>{const d=at-Date.now(),s=Math.ceil(d/1000);
      if(d>3600e3){this.chip.hidden=true;return}
      if(s>10){this.ny.hidden=true;this.chip.hidden=false;this.chip.textContent=`距離 ${label} 還有 ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;return}
      if(s>0){this.chip.hidden=true;if(s!==last){last=s;if(this.ny.hidden)duck(true);this.ny.hidden=false;this.ny.innerHTML=`<p>${KtvStage.esc(label)} 倒數</p><b>${s}</b>`;this.sfx('tick')}return}
      if(!ended){ended=true;if(d<-60000){clearInterval(this.nt);this.chip.hidden=true;this.ny.hidden=true;return}
        this.chip.hidden=true;this.ny.hidden=false;this.ny.innerHTML=`<b class="txt">${KtvStage.esc(label)}<br>新年快樂！</b><p>Joe是要歡唱</p>`;this.sfx('cheer');this.burst(14);
        setTimeout(()=>{this.ny.hidden=true;duck(false)},16000);clearInterval(this.nt);setTimeout(()=>{this.nyDone?.()},16500)}};
    this.nt=setInterval(tick,200);tick();
  }
  /* 煙火／彩帶 */
  burst(n){
    if(this.calm)return;const c=this.cv,b=c.getBoundingClientRect();c.hidden=false;c.width=Math.min(1280,c.clientWidth||1280);c.height=c.width*9/16;const x=c.getContext('2d'),W=c.width,H=c.height,col=['#ffc531','#ff6a2b','#ffffff','#ff8fb3','#5fe0cf'];
    const shot=()=>{const cx=W*(.15+Math.random()*.7),cy=H*(.15+Math.random()*.4),k=col[Math.random()*5|0];for(let i=0;i<90;i++){const a=Math.random()*6.283,v=(2+Math.random()*7)*W/1280;this.parts.push({x:cx,y:cy,vx:Math.cos(a)*v,vy:Math.sin(a)*v,l:1,c:Math.random()<.7?k:col[Math.random()*5|0]})}};
    for(let i=0;i<n;i++)setTimeout(shot,i*650);if(this.run)return;this.run=true;let idle=0;
    const step=()=>{x.clearRect(0,0,W,H);this.parts=this.parts.filter(p=>p.l>0);for(const p of this.parts){p.x+=p.vx;p.y+=p.vy;p.vy+=.05;p.vx*=.985;p.vy*=.985;p.l-=.011;x.globalAlpha=Math.max(0,p.l);x.fillStyle=p.c;x.fillRect(p.x,p.y,(3+p.l*6)*W/1280,(3+p.l*6)*W/1280)}x.globalAlpha=1;idle=this.parts.length?0:idle+1;if(idle<80)requestAnimationFrame(step);else{this.run=false;c.hidden=true}};step();
  }
}
/* 評語：好笑、不傷人 */
const KTV_SAY={
  95:['隔壁鄰居探頭問：請問這場要收門票嗎？','評審的椅子已經自己轉過來了','麥克風說它這輩子值得了','原唱看到這分數，默默把歌收回去練'],
  88:['差一點就要幫你報名歌唱比賽了','今晚的主角位置先幫你留著','這一首可以直接當來電鈴聲','有練過齁？浴室練的也算'],
  76:['穩穩的，下一首可以挑戰難一點的','這個水準，尾牙抽獎前一定請你上台','唱得很有誠意，喇叭都認真起來了','再來一首，分數會更好看'],
  62:['音有跑出去散步，但有記得回家吃飯','感情滿分，音準下次再約','這是你的改編版，很有個人特色','聽得出來是哪首歌，很棒'],
  48:['你和原唱各唱各的，兩邊都很精彩','勇氣可嘉，今晚最敢唱獎就是你','這首歌認識了全新的自己','旋律只是參考，快樂才是真的'],
  0:['喇叭說它盡力了，你也是','這叫自由爵士，不懂的人才說走音','氣勢 100 分，其他的機器聽不懂','今晚的氣氛擔當，沒有你不行']};
function ktvSay(r,local){
  const pick=a=>a[Math.floor(Math.random()*a.length)];
  if(r.status!=='ok')return{say:{silent:'這首沒聽到歌聲，先不計分',few:'只聽到幾句，這首先不計分',short:'唱太短了，先不計分',noise:'麥克風收到的多半是雜音，先不計分',leak:'分不出是你還是喇叭在唱，這首不計分'}[r.status]||'這首的評分出了點小狀況，先不計分',tip:{leak:'麥克風拿近一點，或把喇叭轉小聲一點',noise:'麥克風拿近一點試試',silent:'下一首換誰？',few:'下一首唱好唱滿'}[r.status]||''};
  if(local&&r.shift&&Math.abs(r.shift)<=4){const up=r.shift>0;return{say:`整首很整齊地${up?'高':'低'}了 ${Math.abs(r.shift)} 個半音，你自己開了一個 Key`,tip:`其實音感很好。下次把 Key ${up?'升':'降'} ${Math.abs(r.shift)} 再唱，分數會跳一大截`}}
  if(r.stable<45&&r.pitch<30)return{say:pick(['這首比較像詩歌朗誦，很有感情','聊天聊得很開心，歌也有參與到']),tip:'把尾音拉長一點，分數就會上來'};
  const k=[95,88,76,62,48,0].find(t=>r.total>=t),w=[['pitch',r.pitch,'唱太高或太低時，請人幫你按升 Key、降 Key'],['stable',r.stable,'長音撐住不要抖，穩定分就會上來'],['rhythm',r.rhythm,'進歌再準一點，節奏分就會上來'],['spirit',r.spirit,'麥克風拿近、唱好唱滿，投入分會更高']].filter(x=>x[1]!=null).sort((a,b)=>a[1]-b[1])[0];
  return{say:pick(KTV_SAY[k]),tip:r.total<95&&w[1]<75?w[2]:''};
}
