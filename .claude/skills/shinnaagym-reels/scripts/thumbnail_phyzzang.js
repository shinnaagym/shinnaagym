// 피짱(@phyzzang) 표지 1080x1920. 문구는 표준입력으로 2줄, **부위**만 살구색.
// node thumbnail_phyzzang.js 장면.png 오린사람.png 결과.png 점x 점y [배율=1] [왼쪽=0] [위=0]
// 점은 장면.png 안의 아픈 자리(픽셀). 배율 1은 장면 너비를 화면 너비에 맞춘 크기.
const { chromium } = require('playwright'), fs = require('fs');
(async () => {
  const [, , bg, cut, out, px, py, s = '1', x = '0', y = '0'] = process.argv, L = fs.readFileSync(0, 'utf8').trim().split('\n');
  if (!py || L.length !== 2) { console.error('장면, 오린 사람, 결과 이름, 점 위치와 문구 2줄이 필요해요'); process.exit(1) }
  if (fs.existsSync(out)) { console.error('이미 있는 파일이에요. 새 이름을 쓰세요: ' + out); process.exit(1) }
  const url = f => 'data:image/png;base64,' + fs.readFileSync(f, 'base64');
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const b = await chromium.launch(), g = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await g.setContent(`<style>body{margin:0;width:1080px;height:1920px;position:relative;overflow:hidden;background:#222}
#g{position:absolute;left:-60px;top:-100px;width:1200px;height:2134px;object-fit:cover;filter:blur(34px) brightness(.62) saturate(.7)}
#p{position:absolute;left:${+x}px;top:${+y}px;width:${1080 * s}px;filter:brightness(1.16)}
#d{position:absolute;width:128px;height:128px;box-sizing:border-box;border-radius:50%;background:#E2734F66;border:9px solid #fff;box-shadow:0 0 0 6px #E2734F}
#t{position:absolute;left:76px;top:292px;color:#fff;font:800 128px/1.2 Pretendard;letter-spacing:-.055em;white-space:nowrap}b{color:#FFB79C;font-weight:900}</style>
<img id=g src="${url(bg)}"><img id=p src="${url(cut)}"><div id=d></div><div id=t>${L.map(esc).join('<br>')}</div>`);
  await g.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]));
  const r = await g.evaluate(([px, py]) => {
    const t = document.querySelector('#t'), p = document.querySelector('#p'), d = document.querySelector('#d'), k = p.offsetWidth / p.naturalWidth;
    const X = p.offsetLeft + px * k, Y = p.offsetTop + py * k; d.style.left = X - 64 + 'px'; d.style.top = Y - 64 + 'px';
    let z = 128; while (t.offsetWidth > 930 && z > 104) t.style.fontSize = --z + 'px';
    const c = Object.assign(document.createElement('canvas'), { width: p.naturalWidth, height: p.naturalHeight }), q = c.getContext('2d'); q.drawImage(p, 0, 0);
    const a = q.getImageData(0, 0, c.width, c.height).data; let h = 0;
    for (; h < c.height; h++) { let n = 0; for (let i = 0; i < c.width; i++) n += a[(h * c.width + i) * 4 + 3] > 128; if (n > 8) break }
    return { 글자크기: z, 글자너비: t.offsetWidth, 글자아래: t.offsetTop + t.offsetHeight, 사람위: Math.round(p.offsetTop + h * k), 점: [Math.round(X), Math.round(Y)] };
  }, [+px, +py]);
  const bad = r.글자너비 > 930 ? '문구가 길어요. 짧게 하세요' : r.사람위 < r.글자아래 ? '사람이 글자와 겹쳐요. 위치를 내리세요' : r.점[1] > 1600 || r.점[1] < 700 ? '점이 프로필 칸 밖이에요' : '';
  if (bad) { console.error(bad, r); process.exit(1) }
  await g.waitForTimeout(100); await g.screenshot({ path: out }); await b.close(); console.log(out, r);
})();
