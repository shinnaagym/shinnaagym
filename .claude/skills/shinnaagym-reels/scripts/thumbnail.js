// node thumbnail.js 배경.png 결과.png [어둡게 0~1, 기본 0.5]   문구는 표준입력으로 2~3줄. **강조 줄**은 초록.
// 인스타그램 표지 1080x1920. 프로필 격자에서는 가운데 3:4(위아래 240px 제외)만 보인다.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [, , bg, out, dim = '0.5'] = process.argv, L = fs.readFileSync(0, 'utf8').trim().split('\n');
  if (!bg || !out || L.length < 2 || L.length > 3) { console.error('배경, 결과 이름과 문구 2~3줄이 필요해요'); process.exit(1) }
  if (fs.existsSync(out)) { console.error('이미 있는 파일이에요. 새 이름을 쓰세요: ' + out); process.exit(1) }
  const url = (f, t) => `data:${t};base64,` + fs.readFileSync(f).toString('base64');
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const b = await chromium.launch(), g = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await g.setContent(`<style>
@font-face{font-family:Poppins;font-weight:500;src:url(${url(path.join(__dirname, '../assets/poppins-latin-500-normal.woff2'), 'font/woff2')})}
body{margin:0;width:1080px;height:1920px;position:relative;overflow:hidden;background:#000}
img{position:absolute;width:100%;height:100%;object-fit:cover}
#d{position:absolute;inset:0;background:rgba(0,0,0,${+dim})}
#t{position:absolute;left:0;right:0;bottom:468px;text-align:center;color:#fff;font:700 178px/1.22 Pretendard;letter-spacing:-.05em;white-space:nowrap;text-shadow:5px 6px 7px rgba(0,0,0,.65)}
#t div{width:max-content;margin:0 auto}b{color:#7ED957;font-weight:inherit}
#s{position:absolute;top:1464px;width:1073px;text-align:center;font:300 41px/46px Pretendard;letter-spacing:-.02em;color:rgba(255,255,255,.66)}
#p{position:absolute;left:367px;top:1534px;width:340px;height:66px;border-radius:18px;background:#7ED957;color:#111;font:500 26px/64px Poppins;text-align:center}
</style><img src="${url(bg, 'image/png')}"><div id=d></div><div id=t>${L.map(s => `<div>${esc(s)}</div>`).join('')}</div><div id=s>가경동 PT 신나아짐</div><div id=p>@shinnaa_gym</div>`);
  await g.evaluate(() => document.fonts.ready);
  const r = await g.evaluate(() => {
    if (!document.fonts.check('500 26px Poppins')) return { err: 'Poppins 글꼴을 못 읽었어요' };
    const D = [...document.querySelectorAll('#t div')], z = [];   // 긴 줄만 그 줄을 줄인다
    for (const d of D) { let s = 178; while (d.offsetWidth > 985 && s > 130) d.style.fontSize = --s + 'px'; z.push(s) }
    return { 글자크기: z, 최대너비: Math.max(...D.map(d => d.offsetWidth)), 위: Math.round(document.querySelector('#t').getBoundingClientRect().top) };
  });
  if (r.err || r.최대너비 > 985) { console.error(r.err || '너무 길어요. 문구를 짧게 하세요', r); process.exit(1) }
  await g.waitForTimeout(100); await g.screenshot({ path: out }); await b.close(); console.log(out, r);
})();
