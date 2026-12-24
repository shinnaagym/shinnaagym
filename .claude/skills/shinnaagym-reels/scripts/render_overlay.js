// node render_overlay.js <그림.html> <그림이름> <프레임수> <출력.mov> : html의 drawT(이름, 초)를 투명 영상(ProRes 4444)으로 만든다
const {chromium}=require('playwright'),{spawn}=require('child_process'),path=require('path');
(async()=>{const [,,html,kind,frames,out]=process.argv;const b=await chromium.launch(),g=await b.newPage();g.on('pageerror',e=>console.log('ERR',e.message));await g.goto('file://'+path.resolve(html));await g.evaluate(()=>document.fonts.load('700 60px Pretendard'));
const f=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-c:v','png','-r','30','-i','-','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuva444p10le','-c:v','prores_ks','-profile:v','4444','-qscale:v','6','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',out],{stdio:['pipe','inherit','inherit']});
for(let i=0;i<+frames;i++){const d=await g.evaluate(([k,t])=>drawT(k,t),[kind,i/30]);if(!f.stdin.write(Buffer.from(d.split(',')[1],'base64')))await new Promise(r=>f.stdin.once('drain',r))}
f.stdin.end();await new Promise(r=>f.on('close',r));await b.close()})()
