# python cutout.py 장면.png 오린사람.png   (임시 가상환경에 pip install "rembg[cpu]")
# 사람만 남기고 배경을 투명하게 한다. 결과는 눈으로 확인하고, 글자나 이불이 남으면 글자 없는 다른 장면을 쓴다.
import sys, os
from rembg import remove, new_session
from PIL import Image
src, out = sys.argv[1:3]
if os.path.exists(out): sys.exit('이미 있는 파일이에요. 새 이름을 쓰세요: ' + out)
o = remove(Image.open(src).convert('RGB'), session=new_session('isnet-general-use'))
o.putalpha(o.getchannel('A').point(lambda v: 0 if v < 110 else min(255, int((v - 110) * 1.9))))
o.save(out); print(out, '사람 위치', o.getbbox())
