/* 現場檢查：一次把今晚會用到的東西測一輪，30 秒內講完。每一項都真的去試，不是只看設定 */
function ktvCheck(A){
  const{$,esc,KA,ls}=A,wait=t=>new Promise(r=>setTimeout(r,t));let run=0,busy=false;
  const NAMES=[['sound','聲音'],['mic','麥克風'],['tv','電視畫面'],['phone','手機點歌'],['yt','YouTube'],['lib','歌庫'],['clock','時間'],['awake','螢幕不睡']];
  const LB={ok:'可以',bad:'要處理',warn:'注意',skip:'沒用到',run:'檢查中'},R={};
  const set=(k,st,msg,btn)=>{R[k]={st,msg,btn};draw()};
  function draw(){
    $('chkList').innerHTML=NAMES.map(([k,n])=>{const r=R[k]||{st:'run',msg:''};return`<li class="${r.st}" data-k="${k}"><em>${LB[r.st]}</em><span><b>${n}</b><small>${r.msg}</small></span>${r.btn?`<button data-do="${r.btn[0]}">${r.btn[1]}</button>`:''}</li>`}).join('');
    const v=Object.values(R),b=v.filter(x=>x.st==='bad').length,w=v.filter(x=>x.st==='warn').length,left=NAMES.filter(([k])=>!R[k]||R[k].st==='run').length;
    $('chkSum').textContent=left?`檢查中，還有 ${left} 項。會放一小段聲音，請先不要說話。`:b?`有 ${b} 項要處理，照右邊那一句做就好。`:w?'可以開唱。黃色的看一下就好。':'全部可以，開唱吧！'}
  /* 聲音：開著麥克風就用麥克風聽喇叭有沒有真的出聲；沒有就放掌聲請人回答 */
  async function sound(id){
    if(KA.mic&&!KA.scoring&&!A.playing){const mic=(async()=>{const c=await KA.checkLeak(A.vol()/100);return c})();const c=await mic;if(id!==run)return;KA.meter();
      set('mic',c.amb<-95?'bad':'ok',c.amb<-95?'麥克風是靜音的。看看麥克風本體的開關、電池，或在「評分」換一支。':`有在收音（${esc(KA.mic.label||'麥克風')}）。`,c.amb<-95?['mic','換麥克風']:null);
      if(c.leak>c.amb+4){set('sound','ok','喇叭有出聲，麥克風聽得到。');return}
      ask('麥克風沒聽到測試音。你有聽到「沙沙」的音樂聲嗎？');return}
    A.exec({cmd:'fx',n:'clap'});await wait(900);if(id!==run)return;ask('剛剛有聽到掌聲嗎？')}
  const ask=m=>set('sound','warn',`${m} <button data-do="heard">有</button> <button data-do="quiet">沒有</button>`);
  async function mic(id){
    const m=ls.get('ktv.mic',{})||{};if(!m.on){set('mic','skip','評分沒開。麥克風接喇叭或音響的話，照樣可以唱。',['mic','開評分']);return}
    if(A.remote()&&!KA.mic){try{const x=await KA.openMic({deviceId:m.id,aec:m.aec!==false});x.temp=true}catch(e){if(id===run)set('mic','bad',e.name==='NotAllowedError'?'瀏覽器沒有麥克風權限。按網址列左邊的圖示，把麥克風改成允許。':e.name==='NotFoundError'?'找不到麥克風。重新插一次 USB，或把藍牙麥克風重新配對。':'麥克風被別的程式占用。關掉 Line、Teams 再試。',['mic','打開設定']);return}}
    if(!KA.mic)set('mic','bad','評分開著，但是麥克風打不開。重新插一次再檢查。',['mic','打開設定']);else if(A.playing)set('mic','ok','正在唱，麥克風開著。')}
  function tv(){
    const s=A.scr.st,ext=screen.isExtended;
    if(!A.scr.watch&&!A.remote()){set('tv',ext===false?'bad':'warn',ext===false?'電腦只看到一個螢幕。檢查 HDMI 線，再按鍵盤 Windows＋P 選「延伸」。':'電視畫面還沒開。開了之後拖到電視上，點一下，再按兩下變全螢幕。',['tv','開啟電視畫面']);return}
    if(s&&!s.un){set('tv','bad','到電視畫面上點一下，不點就沒有聲音。');return}
    if(ext===false){set('tv','warn','電視畫面開著，但電腦只看到一個螢幕。按 Windows＋P 選「延伸」，再拖過去。');return}
    if(s&&!s.fs){set('tv','warn','電視畫面不是全螢幕。在上面按兩下就會放大。');return}
    set('tv','ok','開著，全螢幕，聲音已啟用。')}
  async function phone(id){
    if(!A.link)await A.startLink();const L=A.link;if(!L){set('phone','bad','手機點歌沒有啟動。請用平常的網址（https 開頭）打開點歌台。');return}
    const r=await L.test(7000);if(id!==run)return;const ok=r.filter(x=>x.ok),p4=ok.filter(x=>x.p443).length;window.ktvDebug.lines=r;
    // 每條線路的結果收在下面，要找人幫忙看時截這張圖就好
    const each=`<details><summary>看每一條線路</summary>${r.map(x=>`<div>${x.ok?'通':'不通'}　${esc(x.name)}${x.p443?'（443）':''}　${x.ok?x.ms+' 毫秒':esc(x.why||'')}</div>`).join('')}</details>`;
    if(!ok.length){set('phone','bad',(navigator.onLine===false?'電腦沒有網路，手機點不了。先用歌號：鍵盤直接打號碼按 Enter。':'這個網路把線路都擋住了。電腦改連手機熱點，或先用歌號：鍵盤直接打號碼按 Enter。')+each);return}
    set('phone',ok.length===1||!p4?'warn':'ok',`${ok.length} 條線路真的收發成功（${p4} 條走一般網頁的埠），最快 ${Math.min(...ok.map(x=>x.ms))} 毫秒。${!p4?'這裡能用；家人的手機要是點不了，請他關掉 Wi-Fi 改用行動網路。':ok.length===1?'只剩一條，能用但沒有備援。':'拿手機掃 QR 點一首試試。'}`+each,['qr','看 QR'])}
  async function yt(id){
    if(A.now&&A.kOf(A.now)==='yt'&&A.playing)set('yt','ok','正在播 YouTube 的歌。');
    else{const r=await A.ytTest();if(id!==run)return;if(!r.ok){set('yt','bad',r.why==='load'||navigator.onLine===false?'連不到 YouTube。看一下 Wi-Fi；歌庫的歌不受影響。':r.why==='timeout'?'YouTube 播不動，可能網路太慢或被擋。先多準備幾首歌庫的歌。':'YouTube 播放器怪怪的（'+esc(r.why)+'）。重新整理一次再檢查。');return}set('yt','ok','真的播了一支測試影片，沒問題。')}
    const Q=A.queue.filter(q=>A.kOf(q)==='yt').slice(0,25);if(!Q.length)return;const bad=[];await Promise.all(Q.map(async q=>{if(await A.checkYt(q.id)==='bad')bad.push(q)}));if(id!==run)return;
    if(bad.length)set('yt','warn',`可以播，但已點的有 ${bad.length} 首不能在這裡播：${esc(bad.slice(0,3).map(A.label).join('、'))}。先換成別的版本。`)}
  function tryVideo(blob){return new Promise(r=>{const v=document.createElement('video'),u=URL.createObjectURL(blob),e=x=>{clearTimeout(t);v.removeAttribute('src');v.load();URL.revokeObjectURL(u);r(x)},t=setTimeout(()=>e(false),5000);v.muted=true;v.preload='auto';v.onloadeddata=()=>e(true);v.onerror=()=>e(false);v.src=u})}
  async function lib(id){
    if(!('showDirectoryPicker'in window)){set('lib','bad','這個瀏覽器讀不到資料夾，請用電腦版 Chrome 或 Edge。');return}
    const st=await A.dirState();if(id!==run)return;
    if(st==='none'){set('lib','warn','還沒選歌曲資料夾。只唱 YouTube 的話可以不管；網路斷掉時歌庫是救命的。',['pick','選資料夾']);return}
    if(st==='prompt'){set('lib','bad','瀏覽器要再允許一次。跳出來的視窗選「每次造訪都允許」。',['dir','連接歌庫']);return}
    if(st==='gone'){set('lib','bad','資料夾讀不到。隨身碟重新插一次，或換別的資料夾。',['pick','換資料夾']);return}
    for(let i=0;i<20&&!A.songs.length;i++)await wait(200);const S=A.songs;if(!S.length){set('lib','warn','資料夾裡沒有可以播的檔案。',['pick','換資料夾']);return}
    const pick=[...new Set([0,S.length>>1,S.length-1])].map(i=>S[i]),bad=[];await Promise.all(pick.map(async s=>{const r=await A.openSong(s);if(!r.blob||!await tryVideo(r.blob))bad.push(s)}));if(id!==run)return;
    set('lib',bad.length?'warn':'ok',`${S.length} 首，抽 ${pick.length} 首試播${bad.length?`，${bad.length} 首不行：${esc(bad.map(A.label).join('、'))}。這幾首要轉成 mp4`:'都可以'}。${A.badCount?`另有 ${A.badCount} 個檔案格式不支援。`:''}`)}
  async function clock(id){const v=await A.readClock();if(id!==run)return;const o=A.clockOff;
    if(v==null&&!o){set('clock','warn',`現在問不到標準時間。和手機對一下，電腦是 ${new Date().toTimeString().slice(0,5)}。`);return}
    set('clock','ok',Math.abs(o)<2000?'電腦的時間是準的。':`電腦${o<0?'快':'慢'}了 ${A.secTxt(o)}，跨年倒數已經自動校正，不用改。`)}
  async function awake(id){
    const ok=await KtvSafe.awake();let b=null;try{b=await navigator.getBattery?.()}catch{}if(id!==run)return;
    if(b&&!b.charging&&b.level<.98){set('awake',b.level<.5?'bad':'warn',`筆電沒插電，剩 ${Math.round(b.level*100)}%。插上電源再唱。`);return}
    set('awake',ok?'ok':'warn',ok?'唱歌的時候螢幕不會自己關掉。筆電蓋子不要闔上。':'沒辦法讓螢幕保持亮著。到 Windows 設定把「螢幕與睡眠」改成「永不」。')}
  async function go(){
    if(busy)return;busy=true;const id=++run;NAMES.forEach(([k])=>{R[k]={st:'run',msg:''}});draw();$('chkAgain').disabled=true;const t0=performance.now();
    const safe=(k,f)=>Promise.resolve().then(()=>f(id)).catch(e=>{console.warn('現場檢查',k,e);if(id===run)set(k,'warn','這一項沒檢查完，再按一次試試。')});
    const all=Promise.all([safe('tv',tv),safe('phone',phone),safe('yt',yt),safe('lib',lib),safe('clock',clock),safe('awake',awake),(async()=>{await safe('mic',mic);await safe('sound',sound)})()]);
    await Promise.race([all,wait(28000)]);NAMES.forEach(([k])=>{if(R[k].st==='run')set(k,'warn','等太久沒有結果，先當作不穩。再檢查一次看看。')});
    if(KA.mic?.temp)KA.closeMic();else if(KA.mic&&!KA.scoring)KA.abortScore();window.ktvDebug.check={ms:Math.round(performance.now()-t0),R:{...R}};$('chkAgain').disabled=false;busy=false}
  $('chkAgain').onclick=go;
  $('chkList').onclick=e=>{const b=e.target.closest('button[data-do]');if(!b)return;const d=b.dataset.do;
    if(d==='heard'){set('sound','ok','有聲音。');return}
    if(d==='quiet'){set('sound','bad','按工作列右下角的喇叭圖示：音量調高、輸出選電視或音響。藍牙喇叭先確認有連上。');return}
    if(d==='mic'||d==='qr')$('chkDlg').close();A.doing[d]?.()};
  return{open(){$('chkDlg').showModal();go()},go}
}
