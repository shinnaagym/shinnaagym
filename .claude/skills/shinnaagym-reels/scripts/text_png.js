// node text_png.js <caption|title> <폴더> [배율, 4K는 2]  (문구 목록 JSON은 표준입력). **강조**는 초록색, !!강조!!는 빨간색(자막에서 조심·부정적인 말).
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [, , kind, dir, zoom = '1'] = process.argv, L = JSON.parse(fs.readFileSync(0, 'utf8'));
  const css = kind === 'title'
    ? 'font:800 61px/1 Pretendard;letter-spacing:-.025em;background:#FFFFFF;padding:24px 28px 27px;border-radius:12px'
    : 'font:700 62px/1 Pretendard;letter-spacing:-.01em;background:#F6F1E7;padding:21px 30px 23px;border-radius:10px';
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/!!(.+?)!!/g, '<i>$1</i>');
  const b = await chromium.launch(), g = await b.newPage({ viewport: { width: 1080, height: 140 }, deviceScaleFactor: +zoom });
  let wide = 0;
  for (let i = 0; i < L.length; i++) {
    await g.setContent(`<style>body{margin:0;height:140px;display:flex;align-items:center;justify-content:center}span{${css};color:#16241F;white-space:nowrap}b,i{color:#00A24B;font-weight:inherit;font-style:normal}i{color:#E02020}${kind==='title'?'':'b{color:#008A3E}b,i{font-weight:800}'}</style><span>${esc(L[i])}</span>`);
    await g.evaluate(() => document.fonts.ready);
    if (!i && !(await g.evaluate(() => { const w = f => { const c = document.createElement('canvas').getContext('2d'); c.font = '62px ' + f; return c.measureText('가나다라 abc').width }; return w('Pretendard,monospace') !== w('monospace') || w('Pretendard,serif') !== w('serif') }))) { console.error('Pretendard 글꼴이 없어요. SKILL.md의 준비 항목을 보세요'); process.exit(1) }
    wide = Math.max(wide, await g.evaluate(() => document.querySelector('span').offsetWidth));
    await g.screenshot({ path: path.join(dir, kind === 'title' ? '제목.png' : String(i).padStart(2, '0') + '.png'), omitBackground: true });
  }
  await b.close();
  console.log(kind, L.length + '개, 최대 너비', wide, '/ 1080');
  if (wide > 1000) { console.error('너무 길어요. 글자를 줄이지 말고 문구를 짧게 하세요'); process.exit(1) }
})();
