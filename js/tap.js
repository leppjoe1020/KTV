/* AudioWorklet：把麥克風、歌曲原始左右聲道、實際播出的聲音收成小塊，直接交給評分 Worker。不改變任何聲音。 */
registerProcessor('ktv-tap',class extends AudioWorkletProcessor{
  constructor(){super();this.n=0;this.b=null;this.to=null;this.has=[0,0,0];this.port.onmessage=e=>{if(e.data.port){this.to=e.data.port}if(e.data.stop)this.dead=true}}
  process(inp){
    if(this.dead)return false;
    if(!this.b)this.b=[0,1,2,3].map(()=>new Float32Array(1024));
    const q=128,[m,r,o]=inp,b=this.b,n=this.n;
    if(m&&m[0])b[0].set(m[0],n);else b[0].fill(0,n,n+q);
    if(r&&r[0]){b[1].set(r[0],n);b[2].set(r[1]||r[0],n)}else{b[1].fill(0,n,n+q);b[2].fill(0,n,n+q)}
    if(o&&o[0]){const l=o[0],x=o[1]||l;for(let i=0;i<q;i++)b[3][n+i]=(l[i]+x[i])*.5}else b[3].fill(0,n,n+q);
    if((this.n+=q)>=1024){this.n=0;if(this.to)this.to.postMessage(b,b.map(x=>x.buffer));this.b=null}
    return true}
});
