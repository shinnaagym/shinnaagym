"""원본 복사본 만들기: python3 prepare_source.py <원본> <출력.mp4> [모자이크.json]
아이폰 HLG 영상은 보통 밝기(SDR)로 바꾸고 1080x1920 30fps로 맞춘다. 원본은 읽기만 한다.
모자이크.json = {"프레임번호": [[가운데x, 가운데y, 반지름], ...]} (1080x1920 기준). numpy, opencv 필요."""
import json, subprocess as sp, sys, numpy as np, cv2
from pathlib import Path
src, out = sys.argv[1:3]; W, H = 1080, 1920
if Path(out).exists(): sys.exit("이미 있는 파일이에요. 새 이름을 쓰세요")
M = {int(k): v for k, v in json.load(open(sys.argv[3])).items()} if len(sys.argv) > 3 else {}
trc = sp.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer", "-of", "csv=p=0", src], capture_output=True, text=True).stdout
hdr = "zscale=t=linear:npl=300,format=gbrpf32le,zscale=p=bt709,tonemap=reinhard:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,eq=saturation=0.84:gamma=1.07," if "arib-std-b67" in trc else ""
if "smpte2084" in trc: sys.exit("HDR10(PQ) 영상이에요. 이 색 변환은 HLG용이라 따로 맞춰야 해요")
d = sp.Popen(["ffmpeg", "-v", "error", "-i", src, "-an", "-vf", f"fps=30,{hdr}scale={W}:{H}:in_color_matrix=bt709,format=bgr24", "-f", "rawvideo", "-"], stdout=sp.PIPE)
e = sp.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
              "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", "-g", "15", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", out], stdin=sp.PIPE)
n = 0
while len(r := d.stdout.read(W * H * 3)) == W * H * 3:
    if n in M:
        f = np.frombuffer(r, np.uint8).reshape(H, W, 3).copy()
        for x, y, h in M[n]:
            p = f[max(0, y - h):y + h, max(0, x - h):x + h]
            t = cv2.resize(p, (max(1, p.shape[1] // 30), max(1, p.shape[0] // 30)), interpolation=cv2.INTER_AREA)
            p[:] = cv2.resize(t, (p.shape[1], p.shape[0]), interpolation=cv2.INTER_NEAREST)
        r = f.tobytes()
    e.stdin.write(r); n += 1
e.stdin.close()
if d.wait() or e.wait(): sys.exit("변환 실패")
print("프레임", n, "| HDR 변환", bool(hdr), "| 모자이크 프레임", len(M))
