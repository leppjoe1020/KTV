const {chromium}=require('/opt/npm-tools/node_modules/playwright'),serve=require('./serve.js'),fs=require('fs');
(async()=>{const srv=await serve('/home/claude/work08/',8090);
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});const p=await br.newPage();
await p.route('**/lab/**',r=>r.continue());
await p.goto('http://127.0.0.1:8090/lab/shift.html');
const cfgs={def120:null,b100:{blockMs:100,intervalMs:25},b80:{blockMs:80,intervalMs:20},b60:{blockMs:60,intervalMs:15},b45:{blockMs:45,intervalMs:11},b80i10:{blockMs:80,intervalMs:10},b60i7:{blockMs:60,intervalMs:7.5}};
const out={};fs.mkdirSync('sh',{recursive:true});
for(const[name,cfg]of Object.entries(cfgs))for(const k of[-6,-3,-1,0,2,4,6]){
  const r=await p.evaluate(async([cfg,k])=>{const S=KtvSynth,sr=48000,sg=S.song({bars:4,introBars:0,breakBars:0});
    const m=S.backing(sg,{sr,drums:false}),d=S.backing(sg,{sr,drums:true});
    // 純音階：55~1760Hz 諧波音；點擊
    const n=sr*8,tone=new Float32Array(n),fs=[110,220,330.6,440,660,987.77,1318.5,196];fs.forEach((f,i)=>{for(let j=0;j<sr;j++){const t=j/sr,e=Math.min(1,t*50,(1-t)*50);tone[i*sr+j]=e*.3*(Math.sin(2*Math.PI*f*t)+.4*Math.sin(4*Math.PI*f*t)+.2*Math.sin(6*Math.PI*f*t))}});
    const clk=new Float32Array(sr*4);for(let i=0;i<8;i++)for(let j=0;j<240;j++)clk[Math.floor(sr*(.25+i*.45))+j]=Math.sin(2*Math.PI*1000*j/sr)*Math.sin(Math.PI*j/240)*.8;
    const o={};for(const[nm,c]of[['music',[m.L,m.R]],['drums',[d.L,d.R]],['tone',[tone]],['click',[clk]]]){const x=await shift(c,sr,k,cfg);o[nm]=b64(x.L);o.lat=x.lat;o['ms_'+nm]=x.ms;o['len_'+nm]=c[0].length/sr}return o},[cfg,k]);
  for(const nm of['music','drums','tone','click'])fs.writeFileSync(`sh/${name}_${k}_${nm}.f32`,Buffer.from(r[nm],'base64'));
  out[name+'_'+k]={lat:r.lat,rt:r.ms_drums/1000/r.len_drums};
}
fs.writeFileSync('sh/meta.json',JSON.stringify(out,null,1));await br.close();srv.close()})();
