// Usage: node render.js r1 r2 ...  (needs ffmpeg; run from this folder after the setup in README.md)
const {chromium}=require('playwright');const D=__dirname;const {spawn}=require('child_process');
const tracks=['sunny','lofi','upbeat','chill','bounce'];
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:720,height:1280}});const fps=30;
const ids=process.argv.slice(2);
for(const id of ids){const n=+id.slice(1);
await p.goto('file://'+D+'/v.html?id='+id);await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(400);
const dur=await p.evaluate(()=>DUR);const N=Math.round(dur*fps);const tr=`${D}/../../assets/sounds/${tracks[(n-1)%5]}.m4a`;
const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',''+fps,'-i','-','-stream_loop','-1','-i',tr,'-map','0:v','-map','1:a','-c:v','libx264','-profile:v','main','-pix_fmt','yuv420p','-preset','slow','-crf','27','-movflags','+faststart','-c:a','aac','-b:a','96k','-af',`volume=0.8,afade=t=in:d=0.3,afade=t=out:st=${(dur-1.2).toFixed(2)}:d=1.2`,'-t',dur.toFixed(2),`${D}/../../docs/videos/${id}.mp4`],{stdio:['pipe','inherit','inherit']});
for(let i=0;i<N;i++){await p.evaluate(t=>setT(t),i/fps);const buf=await p.screenshot({type:'jpeg',quality:90});if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r))}
ff.stdin.end();await new Promise(r=>ff.on('close',r));
await p.evaluate(()=>setT(0.9));await p.screenshot({path:`${D}/out-${id}.jpg`,type:'jpeg',quality:80});console.log('done',id,dur.toFixed(1))}
await b.close()})();
