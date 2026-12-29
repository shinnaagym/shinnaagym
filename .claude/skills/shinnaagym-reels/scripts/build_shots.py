#!/usr/bin/env python3
"""목소리 녹음 위에 사진·영상을 이어 붙여 소스 영상을 만든다. 저장소 맨 위 폴더에서 실행. numpy, opencv 필요.
  build_shots.py keep 목소리.wav       0.4초 넘는 조용한 틈을 줄인 audio 목록([시작, 끝) 프레임)을 보여 준다
  build_shots.py build 장면.json [번호…]  장면을 만들고 이어 붙인다(번호를 주면 그 장면만 다시 만들고 다시 잇는다)
  build_shots.py faces 영상 시작초 프레임수 결과.jpg  얼굴 위치를 찾아 좌표가 적힌 모음 그림을 만든다(mediapipe 필요, 파이썬 3.12)
장면.json: {"total": 전체프레임, "dir": "작업/샷_v1", "out": "작업/소스_v1.mp4", "shots": [
  {"at": 컷한 목소리 기준 초, "file": "원본/a.jpg", "from": [가운데x, 가운데y, 보이는 높이 0~1], "to": [..], "blur": [[x0,y0,x1,y1](사진 안 0~1)]},
  {"at": 3.5, "file": "원본/b.mov", "ss": 2.1, "crop": [가운데x, 가운데y, 확대], "mosaic": [[프레임, x, y, 가로반지름, 세로반지름], ..]}]}
mosaic 좌표는 1080x1920 화면 기준이고 사이 프레임은 이어서 계산한다. 아이폰 HDR(HLG)은 알아서 색을 바꾼다."""
import json, os, subprocess as sp, sys, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np, cv2
cv2.setNumThreads(1)
F, W, H = 30, 1080, 1920
ENC = ["-an", "-r", "30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-g", "15", "-threads", "2", "-pix_fmt", "yuv420p",
       "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
HDR = ("zscale=t=linear:npl=300,format=gbrpf32le,zscale=p=bt709,tonemap=reinhard:desat=0,zscale=t=bt709:m=bt709:r=tv,"
       "format=yuv420p,eq=saturation=0.84:gamma=1.07")
RAW = ["-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", "30", "-i", "-"]


def keep(p):
    w = wave.open(p); n = w.getframerate() // 100
    a = np.frombuffer(w.readframes(-1), np.int16).reshape(-1, w.getnchannels()).mean(1) / 32768
    q = 20 * np.log10(np.sqrt((a[:len(a) // n * n].reshape(-1, n) ** 2).mean(1)) + 1e-9) < -45
    q = np.r_[False, q, False]; e = np.flatnonzero(q[1:] != q[:-1]).reshape(-1, 2)
    out, s, end = [], 0, len(a) // n
    for x, y in e:  # 말끝 뒤 0.2초, 다음 말 앞 0.1초를 남긴다
        if y - x < 40: continue
        if x < 5: s = max(0, int((y / 100 - .1) * F)); continue
        if y >= end - 5: out.append([s, int(np.ceil((x / 100 + .15) * F))]); s = None; break
        out.append([s, int(np.ceil((x / 100 + .2) * F))]); s = int((y / 100 - .1) * F)
    if s is not None: out.append([s, end * F // 100])
    print(json.dumps(out)); print("전체 프레임", sum(b - a for a, b in out), file=sys.stderr)


def probe(p, k):
    return sp.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=" + k, "-of", "csv=p=0", p],
                  capture_output=True, text=True).stdout.strip().strip(",")


def count(p):
    return int(sp.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v", "-show_entries", "stream=nb_read_packets",
                       "-of", "csv=p=0", p], capture_output=True, text=True).stdout.strip().strip(","))


def mosaic(im, K, f):
    K = np.array(K, float); cx, cy, rx, ry = [int(np.interp(f, K[:, 0], K[:, j])) for j in range(1, 5)]
    t = cv2.resize(cv2.resize(im, (W // 30, H // 30), interpolation=cv2.INTER_AREA), (W, H), interpolation=cv2.INTER_NEAREST)
    m = np.zeros((H, W), np.uint8); cv2.ellipse(m, (cx, cy), (rx, ry), 0, 0, 360, 255, -1); im[m > 0] = t[m > 0]
    return im


def shot(s, n, out):
    p, pipe = s["file"], ["ffmpeg", "-v", "error", "-y", *RAW, "-vf",
                          "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1", *ENC, out]
    if "ss" in s:
        cx, cy, z = s.get("crop", [.5, .5, 1])
        vf = f"fps=30,crop=iw/{z}:ih/{z}:(iw-iw/{z})*{cx}:(ih-ih/{z})*{cy},scale={W}:{H}:flags=lanczos:force_original_aspect_ratio=increase,crop={W}:{H},"
        vf += HDR if "arib" in probe(p, "color_transfer") else "format=yuv420p"
        src = ["ffmpeg", "-v", "error", "-y", "-ss", str(s["ss"]), "-i", p, "-vf"]
        if "mosaic" not in s:
            sp.run([*src, vf + ",setsar=1", "-frames:v", str(n), *ENC, out], check=True)
        else:
            raw = sp.run([*src, vf + ",scale=in_color_matrix=bt709,format=bgr24", "-frames:v", str(n), "-f", "rawvideo", "-"],
                         capture_output=True, check=True).stdout
            e = sp.Popen(pipe, stdin=sp.PIPE)
            for f, im in enumerate(np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)):
                e.stdin.write(mosaic(im.copy(), s["mosaic"], f).tobytes())
            e.stdin.close(); assert e.wait() == 0
    else:
        im = cv2.imread(p); h, w = im.shape[:2]
        for x0, y0, x1, y1 in s.get("blur", []):
            m = np.zeros((h, w), np.float32); m[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = 1
            m = cv2.GaussianBlur(m, (0, 0), w / 350)[..., None]; im = (im * (1 - m) + cv2.GaussianBlur(im, (0, 0), w / 60) * m).astype(np.uint8)
        A, Z = np.array(s["from"], float), np.array(s.get("to", s["from"]), float); e = sp.Popen(pipe, stdin=sp.PIPE)
        for f in range(n):
            cx, cy, v = A + (Z - A) * f / max(1, n - 1); vh = min(v * h, h, w * 16 / 9); vw = vh * 9 / 16; k = W / vw
            x, y = np.clip(cx * w - vw / 2, 0, w - vw), np.clip(cy * h - vh / 2, 0, h - vh)
            e.stdin.write(cv2.warpAffine(im, np.float32([[k, 0, -x * k], [0, k, -y * k]]), (W, H), flags=cv2.INTER_CUBIC,
                                         borderMode=cv2.BORDER_REPLICATE).tobytes())
        e.stdin.close(); assert e.wait() == 0
    return count(out)


def build(j, only):
    P = json.load(open(j)); S, D = P["shots"], P["dir"]; os.makedirs(D, exist_ok=True)
    if os.path.exists(P["out"]): sys.exit("이미 있는 파일이에요: " + P["out"])
    st = [round(s["at"] * F) for s in S] + [P["total"]]
    if st[0] or any(b <= a for a, b in zip(st, st[1:])): sys.exit("장면 시각이 0에서 시작해 차례로 늘어나야 해요")
    ids = only or range(len(S)); bad = 0
    with ThreadPoolExecutor(3) as ex:
        for i, c in zip(ids, ex.map(lambda i: shot(S[i], st[i + 1] - st[i], f"{D}/{i:02}.mp4"), ids)):
            if c != st[i + 1] - st[i]: bad = 1; print("영상이 모자라요: 장면", i, S[i]["file"], f"{c}/{st[i+1]-st[i]}프레임")
    if bad: sys.exit(1)
    used = {}
    for i, s in enumerate(S): used.setdefault(s["file"], []).append(i)
    print("두 번 넘게 쓴 자료:", {k: v for k, v in used.items() if len(v) > 1} or 0)
    open(f"{D}/l.txt", "w").write("".join(f"file '{i:02}.mp4'\n" for i in range(len(S))))
    sp.run(["ffmpeg", "-v", "error", "-n", "-f", "concat", "-safe", "0", "-i", f"{D}/l.txt", "-c", "copy", P["out"]], check=True)
    print("장면", len(S), "프레임", count(P["out"]), "/", P["total"])


def faces(p, ss, n, out):
    import mediapipe as mp
    d = mp.solutions.face_detection.FaceDetection(model_selection=1, min_detection_confidence=.3); T = []
    raw = sp.run(["ffmpeg", "-v", "error", "-ss", ss, "-i", p, "-vf", f"fps=30,scale={W}:{H}", "-frames:v", n, "-pix_fmt", "bgr24",
                  "-f", "rawvideo", "-"], capture_output=True).stdout
    for i, im in enumerate(np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)):
        if i % 10: continue
        t = im.copy()
        for q in d.process(cv2.cvtColor(im, cv2.COLOR_BGR2RGB)).detections or []:
            b = q.location_data.relative_bounding_box; x, y = int(b.xmin * W), int(b.ymin * H)
            cv2.rectangle(t, (x, y), (x + int(b.width * W), y + int(b.height * H)), (0, 0, 255), 5)
        for g in range(200, 1900, 200):
            cv2.putText(t, str(g), (0, g), 0, 1.2, (0, 255, 255), 3)
            if g < W: cv2.putText(t, str(g), (g, 1900), 0, 1.2, (0, 255, 255), 3)
        cv2.putText(t, f"f{i}", (20, 70), 0, 2.2, (0, 255, 0), 5); T.append(cv2.resize(t, (360, 640)))
    while len(T) % 5: T.append(np.zeros_like(T[0]))
    cv2.imwrite(out, np.vstack([np.hstack(T[i:i + 5]) for i in range(0, len(T), 5)]))


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 2: sys.exit(__doc__)
    if a[0] == "keep": keep(a[1])
    elif a[0] == "build": build(a[1], [int(x) for x in a[2:]])
    elif a[0] == "faces": faces(*a[1:5])
    else: sys.exit(__doc__)
