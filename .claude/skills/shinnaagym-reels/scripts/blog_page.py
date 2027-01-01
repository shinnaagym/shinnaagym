#!/usr/bin/env python3
"""블로그 초안의 사진 자리에 실제 사진을 넣는다.
  python3 blog_page.py 초안.html 완성/블로그/이름.html
초안에는 한 줄에 하나씩  {{사진 1|파일경로|짧은 설명}}  처럼 쓴다(사진·그림·영상).
파일경로는 초안이 있는 폴더 기준. 화면에는 사진이 보이고, #copy-post 버튼으로 복사하면 사진은 빠지고
"[사진 1] 파일이름" 표시만 남는다. 자리·파일·중복에 문제가 있으면 만들지 않고 끝난다."""
import base64, html, re, subprocess, sys
from pathlib import Path

CSS = """<style>
article .media{margin:0 auto;max-width:420px}
article .pv{position:relative;display:block}
article .pv img{display:block;width:100%;height:auto;border-radius:8px}
article .pv i{position:absolute;inset:0;margin:auto;width:64px;height:64px;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;font:normal 26px/64px sans-serif;text-align:center}
article .media .photo{display:block;margin-top:6px;background:#f3f6ff;border:1px dashed #9ab0e4;color:#425ea8;border-radius:8px;padding:8px 12px;font-size:14px;font-weight:700;word-break:break-all}
article .media small{display:block;font-size:13px;color:#666}
article.copying .pv,article.copying .media small{display:none}
</style>"""
JS = """<script>
(()=>{const b=document.getElementById('copy-post'),a=document.getElementById('post'),s=document.getElementById('copy-status');
b.onclick=()=>{a.classList.add('copying');const g=getSelection(),r=document.createRange();g.removeAllRanges();r.selectNodeContents(a);g.addRange(r);
let ok=false;try{ok=document.execCommand('copy')}catch(e){}
const back=()=>a.classList.remove('copying');
if(ok)back();else document.addEventListener('copy',()=>setTimeout(back),{once:true});
if(s)s.textContent=ok?'복사했어요. 네이버 글쓰기 화면에 붙여넣으세요':'Ctrl+C(맥은 ⌘+C)를 눌러 주세요'}})();
</script>"""
SLOT = re.compile(r"\{\{\s*((사진|그림|영상)\s*\d+)\s*\|([^|{}]+)\|([^|{}]+)\}\}")

def main():
    if len(sys.argv) != 3: sys.exit(__doc__)
    src, out = map(Path, sys.argv[1:])
    text = src.read_text("utf-8"); errs = []
    if out.exists(): errs.append(f"이미 있는 파일이에요: {out}")
    for need in ('id="post"', 'id="copy-post"', "</body>"):
        if need not in text: errs.append(f"초안에 {need} 가 없어요")
    slots = [(m[1], src.parent / m[3].strip()) for m in SLOT.finditer(text)]
    if not slots: errs.append("사진 자리가 하나도 없어요")
    for what, vals in (("번호", [a for a, _ in slots]), ("파일", [str(f) for _, f in slots])):
        for v in sorted({v for v in vals if vals.count(v) > 1}): errs.append(f"같은 {what}를 두 번 썼어요: {v}")
    errs += [f"파일이 없어요: {f}" for _, f in slots if not f.is_file()]
    if "{{" in SLOT.sub("", text): errs.append("모양이 틀린 사진 자리가 있어요: {{사진 1|파일|설명}}")
    if errs: sys.exit("\n".join(errs))

    def fig(m):
        f = src.parent / m[3].strip()
        r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-frames:v", "1", "-vf",
            "scale='min(840,iw)':-2", "-q:v", "4", "-f", "image2pipe", "-c:v", "mjpeg", "-"], capture_output=True)
        if r.returncode or not r.stdout: sys.exit(f"사진을 읽지 못했어요: {f}\n{r.stderr.decode()}")
        alt, data = html.escape(m[4].strip(), True), base64.b64encode(r.stdout).decode()
        play = "<i>▶</i>" if m[2] == "영상" else ""
        return (f'<div class="media"><span class="pv"><img alt="{alt}" src="data:image/jpeg;base64,{data}">{play}</span>'
                f'<span class="photo">[{m[1]}] {html.escape(f.name)}</span><small>{alt}</small></div>')
    text = SLOT.sub(fig, text).replace("</body>", CSS + JS + "\n</body>")
    out.parent.mkdir(parents=True, exist_ok=True); out.write_text(text, "utf-8")
    print(f"{out} · 자리 {len(slots)}곳 · {out.stat().st_size/1e6:.1f}MB")
    for a, f in slots: print(f"  {a}: {f.name}")
main()
