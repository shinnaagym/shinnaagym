// node blog_figure.js <그림.html> <그림이름> <초> <출력.png> "제목" : drawT(이름, 초) 그림을 흰 바탕 1080x1080 블로그 그림으로 만든다
const {chromium}=require('playwright'),path=require('path'),fs=require('fs');
(async()=>{const [,,html,kind,sec,out,title]=process.argv;
if(!title||fs.existsSync(out)){console.error(title?'이미 있는 파일이에요: '+out:'제목까지 다섯 가지를 적어 주세요');process.exit(1)}
const b=await chromium.launch(),g=await b.newPage();await g.goto('file://'+path.resolve(html));await g.evaluate(()=>document.fonts.load('700 60px Pretendard'));
const r=await g.evaluate(async([k,t,title])=>{const im=new Image();im.src=drawT(k,t);await im.decode();
const a=document.createElement('canvas');a.width=im.width;a.height=im.height;const q=a.getContext('2d');q.drawImage(im,0,0);
const d=q.getImageData(0,0,a.width,a.height).data;let l=a.width,u=a.height,R=0,D=0;
for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++)if(d[(y*a.width+x)*4+3]>20){l=Math.min(l,x);R=Math.max(R,x+1);u=Math.min(u,y);D=Math.max(D,y+1)}
if(R<=l)throw Error('빈 그림이에요');
const o=document.createElement('canvas');o.width=o.height=1080;const c=o.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,1080,1080);
c.fillStyle='#16241F';c.textAlign='center';let z=60;do c.font=`700 ${z}px Pretendard`;while(c.measureText(title).width>960&&--z);c.fillText(title,540,120);
const w=R-l,h=D-u,s=Math.min(960/w,830/h);c.drawImage(a,l,u,w,h,540-w*s/2,190+(830-h*s)/2,w*s,h*s);return o.toDataURL('image/png')},[kind,+sec,title]);
fs.writeFileSync(out,Buffer.from(r.split(',')[1],'base64'));await b.close()})().catch(e=>{console.error(e.message);process.exit(1)})
