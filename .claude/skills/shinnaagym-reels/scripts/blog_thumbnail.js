// node blog_thumbnail.js 종류 배경사진 결과.png [어둡게 0~1, 기본 0.5] [사진 세로 위치 0~100, 기본 50]
// 종류: 소식 | 이벤트 | 후기 | 상식 | 일상.  문구는 표준입력으로 2~3줄. **강조 줄**은 테두리와 같은 색.
// 네이버 블로그 대표 이미지 1080x1080. 치수는 기존 블로그 썸네일 6장을 재서 맞췄다.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const COLOR = { 소식: '#FFDE59', 일상: '#FFDE59', 이벤트: '#FF3131', 후기: '#7ED957', 상식: '#7ED957' };
(async () => {
  const [, , kind, bg, out, dim = '0.5', pos = '50'] = process.argv, L = fs.readFileSync(0, 'utf8').trim().split('\n'), c = COLOR[kind];
  if (!c || !bg || !out || L.length < 2 || L.length > 3) { console.error('종류(' + Object.keys(COLOR).join(', ') + '), 배경, 결과 이름과 문구 2~3줄이 필요해요'); process.exit(1) }
  if (fs.existsSync(out)) { console.error('이미 있는 파일이에요. 새 이름을 쓰세요: ' + out); process.exit(1) }
  const url = (f, t) => `data:${t};base64,` + fs.readFileSync(f).toString('base64');
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const max = L.length === 2 ? 232 : 182, b = await chromium.launch(), g = await b.newPage({ viewport: { width: 1080, height: 1080 } });
  await g.setContent(`<style>
@font-face{font-family:Poppins;font-weight:500;src:url(${url(path.join(__dirname, '../assets/poppins-latin-500-normal.woff2'), 'font/woff2')})}
body{margin:0;width:1080px;height:1080px;position:relative;overflow:hidden;background:#000}
img{position:absolute;width:100%;height:100%;object-fit:cover;object-position:50% ${+pos}%}
#d{position:absolute;inset:0;background:rgba(0,0,0,${+dim})}
#f{position:absolute;left:66px;top:66px;width:908px;height:908px;border:20px solid ${c};border-radius:80px}
#t{position:absolute;left:0;right:0;top:170px;height:630px;display:flex;flex-direction:column;justify-content:center;align-items:center;color:#fff;font:700 ${max}px/${L.length === 2 ? 1.18 : 1.08} Pretendard;letter-spacing:-.045em;white-space:nowrap;text-shadow:5px 6px 5px rgba(0,0,0,.6)}
b{color:${c};font-weight:inherit}
#s{position:absolute;top:832px;left:5px;width:1080px;text-align:center;font:300 41px/50px Pretendard;letter-spacing:-.02em;color:rgba(255,255,255,.66)}
#p{position:absolute;left:361px;top:921px;width:358px;height:80px;border-radius:20px 20px 0 0;background:${c};color:#111;font:500 27px/80px Poppins;text-align:center}
</style><img src="${url(bg, /png$/i.test(bg) ? 'image/png' : 'image/jpeg')}"><div id=d></div><div id=f></div><div id=t>${L.map(s => `<div>${esc(s)}</div>`).join('')}</div><div id=s>가경동 PT 신나아짐</div><div id=p>@shinnaa_gym</div>`);
  await g.evaluate(() => document.fonts.ready);
  const r = await g.evaluate(max => {
    if (!document.fonts.check('500 27px Poppins')) return { err: 'Poppins 글꼴을 못 읽었어요' };
    const D = [...document.querySelectorAll('#t div')], z = [];   // 긴 줄만 그 줄을 줄인다. 테두리 안쪽 860px
    for (const d of D) { let s = max; while (d.offsetWidth > 860 && s > 120) d.style.fontSize = --s + 'px'; z.push(s) }
    return { 글자크기: z, 최대너비: Math.max(...D.map(d => d.offsetWidth)) };
  }, max);
  if (r.err || r.최대너비 > 860) { console.error(r.err || '너무 길어요. 문구를 짧게 하세요', r); process.exit(1) }
  await g.waitForTimeout(100); await g.screenshot({ path: out }); await b.close(); console.log(out, r);
})();
