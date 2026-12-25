// 靜態伺服器：node serve.js <root> <port>
const http=require('http'),fs=require('fs'),path=require('path');
module.exports=(root,port,hook)=>new Promise(r=>{const s=http.createServer((q,a)=>{if(hook&&hook(q,a))return;let p=path.join(root,decodeURIComponent(new URL(q.url,'http://x').pathname));if(!p.startsWith(root)){a.writeHead(403);a.end();return}
 fs.stat(p,(e,st)=>{if(e||!st.isFile()){a.writeHead(404);a.end('404');return}const t={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.wav':'audio/wav','.mp4':'video/mp4','.png':'image/png','.pdf':'application/pdf'}[path.extname(p)]||'application/octet-stream';
 const R=/bytes=(\d+)-(\d*)/.exec(q.headers.range||'');if(R){const a0=+R[1],b=R[2]?+R[2]:st.size-1;a.writeHead(206,{'content-type':t,'content-range':`bytes ${a0}-${b}/${st.size}`,'content-length':b-a0+1,'accept-ranges':'bytes'});fs.createReadStream(p,{start:a0,end:b}).pipe(a)}else{a.writeHead(200,{'content-type':t,'content-length':st.size,'accept-ranges':'bytes'});fs.createReadStream(p).pipe(a)}})});s.listen(port,'127.0.0.1',()=>r(s))});
if(require.main===module)module.exports(process.argv[2],+process.argv[3]);
