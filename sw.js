/* 斷網也打得開：平常一律拿網路上最新的，拿不到（或 3 秒沒回應）才用上次存的。只管自己這個資料夾裡的檔案 */
const C='ktv-safe-1',CORE=['ktv.html','m.html','ktv-classic.html','css/party.css?v=2','js/vendor/signalsmith-stretch.js?v=1','js/vendor/qrcode.js?v=1','js/vendor/schnorr.js?v=1','js/safe.js?v=1','js/audio.js?v=2','js/party.js?v=2','js/link.js?v=2','js/check.js?v=1','js/tap.js?v=1','js/score-worker.js?v=1','js/score.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>Promise.all(CORE.map(u=>c.add(new Request(u,{cache:'no-cache'})).catch(()=>{})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ktv-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
self.addEventListener('fetch',e=>{
  const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin||!u.href.startsWith(registration.scope)||q.headers.has('range'))return;
  const page=q.mode==='navigate';
  e.respondWith((async()=>{
    const c=await caches.open(C),old=await c.match(q,{ignoreSearch:page});
    const net=fetch(page?new Request(u.href,{cache:'no-cache'}):q).then(r=>{if(r.ok&&r.type==='basic')c.put(page?u.origin+u.pathname:q,r.clone()).catch(()=>{});return r});
    if(!old)return net;net.catch(()=>{});
    return Promise.race([net,new Promise((_,j)=>setTimeout(j,3000))]).then(r=>r.ok?r:old).catch(()=>old)})())});
