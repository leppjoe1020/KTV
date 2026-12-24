// 合成測試影片：KTV 雙聲道檔（左＝伴奏＋原唱、右＝伴奏）
const S=require('../repo/test/synth.js'),fs=require('fs'),{execFileSync}=require('child_process');const sr=48000,D='/home/claude/work08/lab/media';fs.mkdirSync(D,{recursive:true});
const mk=(name,seed,bars,color)=>{const sg=S.song({seed,bars,introBars:1,breakBars:1}),bk=S.backing(sg,{sr}),og=S.sing(sg,{sr,seed:77}),mono=bk.L.map((x,i)=>(x+bk.R[i])/2);
 fs.writeFileSync(D+'/t.wav',Buffer.from(S.wav([S.scale(S.mix(mono,S.scale(og,.35)),1.6),S.scale(mono,1.6)],sr)));
 execFileSync('ffmpeg',['-loglevel','error','-y','-f','lavfi','-i',`gradients=s=1280x720:c0=${color}:c1=0x3b0f24:r=25:speed=0.02:d=${sg.dur.toFixed(2)}`,'-i',D+'/t.wav','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-shortest',D+'/'+name]);
 fs.writeFileSync(D+'/'+name+'.good.wav',Buffer.from(S.wav([S.scale(S.sing(sg,{sr}),.5)],sr)));fs.writeFileSync(D+'/'+name+'.off.wav',Buffer.from(S.wav([S.scale(S.singOff(sg,{sr}),.5)],sr)));console.log(name,sg.dur)};
mk('合成樂團 - 測試一號.mp4',4,8,'0xe2326f');mk('練唱小隊 - 測試二號.mp4',11,7,'0x0d8f86');
