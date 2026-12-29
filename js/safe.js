/* 現場保險：螢幕不睡、視窗之間互相照應的鎖、網路探測、時鐘校正。每一項做不到就當作沒有，不影響唱歌 */
const KtvSafe=(()=>{
  const wait=t=>new Promise(r=>setTimeout(r,t));
  /* 螢幕不睡。切到別的分頁會被系統收回，回來再要一次 */
  let wl=null,want=false,why='';
  async function awake(on=true){
    want=on;if(!on){try{wl?.release()}catch{}wl=null;return false}
    if(wl)return true;if(!navigator.wakeLock){why='none';return false}if(document.hidden){why='hidden';return false}
    try{const w=await navigator.wakeLock.request('screen');wl=w;why='';w.addEventListener('release',()=>{if(wl===w)wl=null;if(want&&!document.hidden)setTimeout(()=>want&&awake(),1500)});return true}catch(e){why=e.name;return false}
  }
  document.addEventListener('visibilitychange',()=>{if(want&&!document.hidden)awake()});
  /* 視窗的「在不在」用 Web Locks 判斷：視窗一關、當掉、重新整理，鎖馬上放掉，不用等逾時 */
  const L=navigator.locks;
  const own=(name,{steal=false,onlost}={})=>new Promise(res=>{if(!L){res(true);return}let got=false;
    L.request(name,steal?{steal:true}:{ifAvailable:true},l=>{if(!l){res(false);return}got=true;res(true);return new Promise(()=>{})}).catch(()=>{if(got)onlost?.();else res(false)})});
  const whenFree=(name,cb)=>{if(!L)return null;const c=new AbortController();L.request(name,{mode:'shared',signal:c.signal},()=>{setTimeout(cb,0)}).catch(()=>{});return()=>c.abort()};
  const held=async name=>{if(!L)return false;try{return(await L.query()).held.some(x=>x.name===name&&x.mode==='exclusive')}catch{return false}};
  /* 網路：真的去敲 YouTube 一下。瀏覽器說有網路不算數（Wi-Fi 連著但外面斷掉很常見） */
  const net={up:navigator.onLine!==false,on:null};
  async function probe(ms=2500){if(navigator.onLine===false)return false;
    try{const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);await fetch('https://www.youtube.com/generate_204?'+Math.random(),{mode:'no-cors',cache:'no-store',signal:c.signal});clearTimeout(t);return true}catch{return false}}
  let looping=false;
  function setNet(up){if(net.up===up)return;net.up=up;net.on?.(up);if(!up)loop()}
  async function loop(){if(looping)return;looping=true;while(!net.up){await wait(2500);if(await probe())setNet(true)}looping=false}
  addEventListener('offline',()=>setNet(false));addEventListener('online',()=>{if(!net.up)probe().then(ok=>ok&&setNet(true))});if(!net.up)loop();
  /* 時鐘：問兩次網站伺服器現在幾點。兩次要對得起來才採用（避免拿到快取的舊時間）。回傳 毫秒，正數＝電腦慢了 */
  async function serverClock(){
    const one=async()=>{const t0=Date.now(),r=await fetch(location.pathname+'?t='+Math.random().toString(36).slice(2),{method:'HEAD',cache:'no-store'}),t1=Date.now(),d=Date.parse(r.headers.get('date')||'');
      if(!d||+(r.headers.get('age')||0)>1)return null;return{d:d+500,at:(t0+t1)/2,rtt:t1-t0}};
    try{const a=await one();if(!a||a.rtt>4000)return null;await wait(2200);const b=await one();if(!b||b.rtt>4000)return null;
      const x=a.d-a.at,y=b.d-b.at;return Math.abs(x-y)<=1600?(x+y)/2:null}catch{return null}
  }
  return{wait,awake,get awakeOn(){return!!wl},get awakeWhy(){return why},own,whenFree,held,net,probe,setNet,serverClock};
})();
