#!/usr/bin/env python3
"""세로 영상 편집: python3 edit.py <cut|captions|title|sfx|compose|clean|check> 작업/프로젝트.json
저장소 맨 위 폴더에서 실행한다. 이미 있는 결과 파일은 덮지 않는다. numpy 필요."""
import json, math, os, re, subprocess as sp, sys, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

HERE = Path(__file__).resolve().parent
R, FPS = 48000, 30
X264 = ["-r", "30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-colorspace", "bt709",
        "-color_primaries", "bt709", "-color_trc", "bt709"]
FAIL = []


def en_down(P):
    """영어 줄 그림이 한글 자막 그림보다 내려가는 정도(1080 기준). 흰 상자면 상자 아래로 더 내린다"""
    return 122 if boxed(P) else 104


def ff(*a):
    sp.run(["ffmpeg", "-v", "error", "-y", *map(str, a)], check=True)


def new(p):
    if Path(p).exists():
        sys.exit(f"이미 있는 파일이에요: {p} — 프로젝트 파일에서 새 이름으로 바꾸세요")
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    return p


def bad(label, items):
    items = list(items)
    print(f"{'통과' if not items else '걸림'} | {label}: {len(items)}", *items[:6])
    FAIL.extend(items)


def zoom(P):
    """배율: 1080x1920이면 1, 4K(2160x3840)면 프로젝트 파일에 "scale": 2. 좌표는 언제나 1080 기준으로 적는다"""
    return P.get("scale", 1)


def total(P):
    return sum(b - a for a, b in P["audio"])


def cues(P):
    """자막 [시작초, 문구] -> [시작프레임, 끝프레임, 문구], 사이는 2프레임"""
    c = [(round(t * FPS), x) for t, x in P["captions"]]
    return [(s, c[i + 1][0] - 2 if i + 1 < len(c) else total(P) - 1, x) for i, (s, x) in enumerate(c)]


def plain(x):
    """강조 표시(**초록**, !!빨강!!)를 뺀 글자"""
    return re.sub(r"\*\*|!!", "", x)


def loud(p):
    e = sp.run(["ffmpeg", "-i", p, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"],
               capture_output=True, text=True).stderr.split("Summary:")[1]
    return float(re.search(r"I:\s+(\S+)", e)[1]), float(re.search(r"Peak:\s+(\S+)", e)[1])


def cut(P):
    A, V = P["audio"], P["video"]
    if total(P) != sum(b - a for a, b in V):
        sys.exit("소리와 화면의 전체 길이가 달라요")
    new(P["cut_voice"]); new(P["cut_video"]); new(P["seam_check"])
    f = ""
    for i, (a, b) in enumerate(A):  # 이음매마다 짧은 페이드로 '톡' 소리를 막는다
        f += (f"[0:a]atrim={a/FPS:.5f}:{b/FPS:.5f},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,"
              f"afade=t=out:st={(b-a)/FPS-.012:.5f}:d=0.012[a{i}];")
    f += "".join(f"[a{i}]" for i in range(len(A))) + f"concat=n={len(A)}:v=0:a=1[o]"
    tmp = P["cut_voice"] + ".tmp.wav"
    ff("-i", P["voice"], "-filter_complex", f, "-map", "[o]", "-ar", R, "-ac", 2, tmp)
    ff("-i", tmp, "-af", f"volume={-14.5-loud(tmp)[0]:.2f}dB,aresample=192000,alimiter=limit=0.8:level=false:"
       "attack=3:release=60,aresample=48000", P["cut_voice"])
    os.remove(tmp)
    g = "".join(f"[0:v]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[v{i}];" for i, (a, b) in enumerate(V))
    g += "".join(f"[v{i}]" for i in range(len(V))) + f"concat=n={len(V)}:v=1:a=0[o]"
    ff("-i", P["source"], "-i", P["cut_voice"], "-filter_complex", g, "-map", "[o]", "-map", "1:a", *X264,
       "-preset", "veryfast", "-crf", 22, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", P["cut_video"])
    J, t = [], 0
    for a, b in A[:-1]:
        t += b - a
        J.append(t / FPS)
    print("전체", round(total(P) / FPS, 2), "초 | 이음매(초)", [round(x, 2) for x in J])
    if J:  # 이음매마다 앞뒤 2초씩 붙인 점검본
        h = ""
        for i, x in enumerate(J):
            s, e = max(0, x - 2), min(x + 2, total(P) / FPS)
            h += (f"[0:v]trim={s:.4f}:{e:.4f},setpts=PTS-STARTPTS,drawtext=text='{i+1}/{len(J)}  {int(x)//60}\\:{x%60:05.2f}'"
                  f":x=40:y=60:fontsize=64:fontcolor=white:box=1:boxcolor=black@0.6[v{i}];"
                  f"[0:a]atrim={s:.4f}:{e:.4f},asetpts=PTS-STARTPTS[a{i}];")
        h += "".join(f"[v{i}][a{i}]" for i in range(len(J))) + f"concat=n={len(J)}:v=1:a=1[v][a]"
        ff("-i", P["cut_video"], "-filter_complex", h, "-map", "[v]", "-map", "[a]", *X264,
           "-preset", "veryfast", "-crf", 21, "-c:a", "aac", P["seam_check"])


def captions(P):
    C = cues(P)
    def ts(f):
        ms = round(f * 1000 / FPS)
        return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"
    Path(new(P["srt"])).write_text("\n".join(f"{i}\n{ts(s)} --> {ts(e)}\n{plain(x)}\n" for i, (s, e, x) in enumerate(C, 1)))
    check_captions(P)
    d = Path(P["work"]) / "자막"
    d.mkdir(parents=True, exist_ok=True)
    # 기본은 한글만 흰 상자("흰상자"). 상자 없는 예전 자막은 "담백", 예전 크림 상자는 "상자".
    # caption_dark에 적은 번호는 밝은 화면이라 상자 밖 글자(영어, 담백 자막)를 어둡게 한다
    items = [{"x": x, "box": boxed(P), "dark": j in P.get("caption_dark", [])} for j, (*_, x) in enumerate(C)] if plain_style(P) else [x for *_, x in C]
    sp.run(["node", HERE / "text_png.js", "caption", d, str(zoom(P))], input=json.dumps(items), text=True, check=True)
    E = P.get("captions_en")
    if E:
        srt = P["srt"][:-4] + "_영어.srt"
        Path(new(srt)).write_text("\n".join(f"{i}\n{ts(s)} --> {ts(e)}\n{x}\n" for i, ((s, e, _), x) in enumerate(zip(C, E), 1)))
        light = {j for j, v in fx(P).items() if len(v) > 2 and v[2]} | set(P.get("caption_dark", []))
        sp.run(["node", HERE / "text_png.js", "english", d, str(zoom(P))],
               input=json.dumps([{"x": x, "dark": j in light} for j, x in enumerate(E)]), text=True, check=True)
    fx_captions(P, C, d)
    tap_render(P)


def fx(P):
    """caption_fx {"자막 번호": [움직임, 강조하는 말이 나오는 완성본 초, 밝은 화면이면 true]}"""
    return {int(k): v for k, v in P.get("caption_fx", {}).items()}


def boxed(P):
    """한글만 흰 상자(2027-01-02 확정한 기본)"""
    return P.get("caption_style", "흰상자") == "흰상자"


def plain_style(P):
    """크기는 그대로 두고 색으로만 강조하는 자막(흰상자, 담백)"""
    return boxed(P) or P["caption_style"] == "담백"


FX_KINDS = ("pop", "slam", "gold", "wave", "spread", "tumble", "grow", "soft")


def fx_captions(P, C, d):
    """움직이는 강조 자막을 투명 영상(번호.mov)으로 만든다"""
    F = fx(P)
    if not F:
        return
    bad("모르는 움직임", [f"{j}:{v[0]}" for j, v in F.items() if v[0] not in FX_KINDS])
    bad("강조 표시(** 또는 !!)가 없는 움직이는 자막", [j for j in F if plain(C[j][2]) == C[j][2]])
    bad("강조하는 말이 자막 밖", [j for j, v in F.items() if not C[j][0] - 1 <= v[1] * FPS < C[j][1] - 8])
    if plain_style(P):
        bad("흰상자·담백 자막에 큰 움직임(soft만 가능)", [f"{j}:{v[0]}" for j, v in F.items() if v[0] != "soft"])
        bad("흰상자·담백 자막의 강조가 15초에 1개보다 많음", sorted(F)[math.ceil(total(P) / FPS / 15):])
    o = sorted(F)
    bad("같은 움직임 연달아", [f"{a}~{b}" for a, b in zip(o, o[1:]) if F[a][0] == F[b][0] != "soft"])
    if FAIL:
        return
    data = {j: {"x": C[j][2], "fx": v[0], "at": max(0, round(v[1] - C[j][0] / FPS, 3)), "d": (C[j][1] - C[j][0]) / FPS,
                "dark": boxed(P) or bool(len(v) > 2 and v[2]), "box": boxed(P)} for j, v in F.items()}
    html = d / "강조자막.html"
    html.write_text((HERE / "caption_fx.html").read_text().replace("__DATA__", json.dumps(data, ensure_ascii=False)))
    with ThreadPoolExecutor(3) as ex:
        list(ex.map(lambda j: sp.run(["node", HERE / "render_overlay.js", f"{html}#{zoom(P)}", str(j),
                                      str(C[j][1] - C[j][0]), d / f"{j:02}.mov"], check=True), F))
    print("움직이는 강조 자막", len(F), "개")


def title(P):
    Path(P["work"]).mkdir(parents=True, exist_ok=True)
    sp.run(["node", HERE / "text_png.js", "title", P["work"], str(zoom(P))], input=json.dumps([P["title"]]), text=True, check=True)
    ff("-i", P["work"] + "/제목.png", "-vf", f"format=rgba,pad={1080*zoom(P)}:{1920*zoom(P)}:0:{title_y(P)*zoom(P)}:color=black@0", P["work"] + "/제목_캡컷용.png")


TAP_WORDS = (("저장", r"저장\s*(해|하|버튼|눌)"), ("공유", r"공유\s*(해|하|버튼|눌)|보내\s*(주|보)"))


def cue_at(P, t):
    """완성본 t초에 떠 있는 자막 (번호, 시작프레임, 끝프레임)"""
    C = cues(P)
    j = max((j for j, c in enumerate(C) if c[0] <= t * FPS), default=0)
    return j, C[j][0], C[j][1]


def taps(P):
    """tap: [["저장" 또는 "공유", 그 말이 나오는 완성본 초]]. 그 말에 맞춰 버튼이 눌리고 클릭 소리가 난다. 그림 목록으로 돌려준다"""
    G = []
    for i, (kind, t, *y) in enumerate(P.get("tap") or []):
        _, s, e = cue_at(P, t)
        s = max(s, round((t - 1.2) * FPS))  # 누르기 전에 길어야 1.2초 보여 준다
        e = min(total(P), max(e, round((t + .9) * FPS)))
        G.append({"file": f"{P['work']}/버튼{i}.mov", "start": s, "end": e, "y": y[0] if y else 1120, "kind": kind, "at": t})
    return G


def tap_render(P):
    """버튼 그림을 만들고, 저장·공유라는 말에 버튼이 빠졌는지 본다"""
    G, C = taps(P), cues(P)
    bad("버튼 이름이 저장·공유가 아님", [g["kind"] for g in G if g["kind"] not in ("저장", "공유")])
    if P.get("tap") is not False:  # 부탁하는 말이 아니라 내용 설명일 때만 "tap": false
        bad("저장·공유라는 말에 버튼(tap)이 없음", [plain(x) for j, (*_, x) in enumerate(C) for k, w in TAP_WORDS
            if re.search(w, plain(x)) and not any(g["kind"] == k and cue_at(P, g["at"])[0] == j for g in G)])
    bad("버튼과 설명 그림이 겹침", [f"{g['at']}초 {Path(o['file']).stem}" for g in G for o in P.get("graphics", [])
        if o["start"] < g["end"] and g["start"] < o["end"] and o["y"] < g["y"] + 400])
    if FAIL or not G:
        return
    data = {str(i): {"kind": g["kind"], "at": g["at"] - g["start"] / FPS, "d": (g["end"] - g["start"]) / FPS} for i, g in enumerate(G)}
    html = Path(P["work"]) / "버튼.html"
    html.write_text((HERE / "tap_button.html").read_text().replace("__DATA__", json.dumps(data, ensure_ascii=False)).replace("__ZOOM__", str(zoom(P))))
    for i, g in enumerate(G):
        sp.run(["node", HERE / "render_overlay.js", html, str(i), str(g["end"] - g["start"]), g["file"]], check=True)
    print("저장·공유 버튼", len(G), "개")


def click_sound(P):
    """버튼을 누르는 소리. 받은 효과음에는 클릭이 없어서 earshot으로 한 번 만들어 둔다"""
    f = Path("효과음/클릭.wav")
    if not f.exists():
        f.parent.mkdir(exist_ok=True)
        sp.run([str(Path.home() / ".local/share/uv/tools/earshot/bin/python"), "-c",
                "import sys;from earshot.make import make;make('click/mouse',sys.argv[1],seed=1)", str(f.resolve().with_name("클릭_원본.wav"))], check=True)
        ff("-i", f.with_name("클릭_원본.wav"), "-af", "volume=14dB,asoftclip=type=tanh:oversample=4,volume=-3dB", "-ar", R, "-ac", 2, "-c:a", "pcm_s16le", f)  # 뾰족한 소리를 눌러야 휴대폰에서도 들린다
    return str(f)


def check_captions(P):
    C = [(s, e, plain(x)) for s, e, x in cues(P)]
    n = lambda x: sum(1 if "가" <= c <= "힣" else .5 for c in x)
    long = [x for *_, x in C if 16 < n(x) <= 22]
    print(f"참고 | 16자 넘지만 22자 안쪽인 자막: {len(long)}", *long)
    bad("22자 넘는 자막", [x for *_, x in C if n(x) > 22])
    bad("1초에 12자 넘는 자막", [x for s, e, x in C if n(x) / ((e - s) / FPS) > 12])
    bad("0.83초보다 짧은 자막", [x for s, e, x in C if (e - s) / FPS < .83])
    bad("줄 끝 마침표·쉼표", [x for *_, x in C if x[-1] in ".,"])
    E = P.get("captions_en")  # 한글 자막 아래의 작은 영어 줄. 한글 자막과 같은 순서, 같은 개수
    if not E:
        bad("피짱 릴스에 영어 자막(captions_en)이 없음", ["captions_en"] if P.get("account") == "피짱" else [])
        return
    if len(E) != len(C):
        sys.exit(f"영어 자막 {len(E)}개와 한글 자막 {len(C)}개의 개수가 달라요")
    bad("42자 넘는 영어 자막", [x for x in E if len(x) > 42])
    bad("1초에 20자 넘는 영어 자막", [x for (s, e, _), x in zip(C, E) if len(x) / ((e - s) / FPS) > 20])
    bad("영어 자막의 한글·강조 기호·줄 끝 마침표·빈 줄", [x or "(빈 줄)" for x in E if not x.strip() or re.search(r"[가-힣]|\*\*|!!|[.,]$", x)])


def rd(p):
    w = wave.open(p)
    if w.getframerate() != R or w.getsampwidth() != 2:
        sys.exit(f"48kHz 16비트 wav가 아니에요: {p}")
    a = np.frombuffer(w.readframes(-1), np.int16).reshape(-1, w.getnchannels()) / 32768
    return a if a.shape[1] == 2 else np.repeat(a, 2, 1)


def phone(x):
    """휴대폰 스피커에서 들리는 200Hz 이상만"""
    F = np.fft.rfft(x, axis=0)
    F[np.fft.rfftfreq(len(x), 1 / R) < 200] = 0
    return np.fft.irfft(F, len(x), axis=0)


def peak_rms(x, h=2400):
    m = (x ** 2).mean(1)
    c = np.cumsum(np.r_[0, m])
    return 10 * math.log10(max((c[h:] - c[:-h]).max() / h if len(m) > h else m.mean(), 1e-9))


# 배경음악 곡마다: 빠르기, 처음 터지는 마디, 조용해지는 마디, 가장 크게 터지는 마디, 끝 멜로디 마디
SONGS = {"다시시작": (124, 6, 22, 28, 45), "정상으로": (140, 5, 33, 37, 50), "심장박동": (80, 3, 15, 17, 28),
         "질주": (128, 5, 25, 29, 45), "승리": (108, 3, 21, 25, 38)}


MOOD = {"잔잔": "A", "쌓임": "B", "긴장": "C", "터짐": "곡"}


def long_plan(name, T, hit, scenes=None, stop=False):
    """song_plan을 늘린 것: [(조각, 시작초, 끝초)]. 조각은 곡, 또는 '쌓기' 폴더의 A 잔잔·B 쌓임·C 긴장·D 멈춤.
    - scenes [[완성본 초, 분위기]]를 주면 장면대로 나눈다. 바뀌는 자리는 가장 가까운 반 마디에 맞춘다
    - scenes가 없고 킬포인트가 15초 이후면: A → B → C를 정해진 비율로 쌓는다. 중간에 먼저 터지지 않는다
    - stop이 참이면 터지기 직전 한 마디쯤(1.5~2.2초) 음악을 멈춘다
    - 킬포인트 뒤가 아주 길면: 힘찬 대목만 되풀이하지 않고 가라앉았다가 끝에서 한 번 더 올라온다"""
    bpm, drop, calm, top, last = SONGS[name]
    bar = 240 / bpm
    at = lambda b: b * bar - bar / 2
    base = [("곡", a, b) for a, b in song_plan(name, T, hit)]
    cut = next(i for i, (_, a, _) in enumerate(base) if abs(a - at(top)) < 1e-6)
    pre, post = base[:cut], base[cut:]
    loop = 8 * bar  # A·B·C는 8마디가 끝없이 이어진다. 킬포인트에서 거꾸로 세어 화음을 맞춘다

    def piece(k, a, b):  # 킬포인트 기준 a~b초(음수)에 놓일 조각
        return (k, a % loop, a % loop + b - a)

    gap = (bar if bar < 2.5 else bar / 2) if stop else 0
    still = [("D", 0, gap)] if stop else []
    snap = lambda t: round((t - hit) / (bar / 2)) * bar / 2  # 킬포인트 기준 초, 반 마디 단위
    before = [(t, m) for t, m in scenes or [] if t < hit]
    if before:
        marks = [-hit] + [min(snap(t), -gap) for t, _ in before[1:]] + [-gap]
        pre = [piece(MOOD[m], a, b) for (_, m), a, b in zip(before, marks, marks[1:]) if b - a > 1e-6] + still
    elif hit >= 15 or stop:
        n = (hit - gap) / bar
        c = max(1, round(.27 * n)) * bar
        b = max(1, round(.33 * n)) * bar
        marks = [-hit, max(-hit, -gap - c - b), max(-hit, -gap - c), -gap]
        pre = [piece(k, x, y) for k, x, y in zip("ABC", marks, marks[1:]) if y - x > 1e-6] + still
    need = (last - top - math.ceil(((last - top) * bar + 1.5 * bar / 4 + 1.3 - (T - hit)) / bar))
    strong = (last - 1 - top) // 8 * 8  # 처음에 쓸 힘찬 마디 수
    after = [(t, m) for t, m in scenes or [] if t > hit]
    if after and need >= 1:  # 킬포인트 뒤도 장면대로. 마지막은 늘 끝 멜로디
        marks = [0] + [min(max(snap(t), 0), need * bar) for t, _ in after] + [need * bar]
        post = []
        for m, a, b in zip(["터짐"] + [m for _, m in after], marks, marks[1:]):
            if b - a <= 1e-6:
                continue
            if m != "터짐":
                post.append(piece(MOOD[m], a, b))
                continue
            while b - a > 1e-6:  # 힘찬 대목은 8마디(또는 16마디)씩 되풀이
                x = a % (strong * bar)
                x = 0 if strong * bar - x < 1e-6 else x
                d = min(b - a, strong * bar - x)
                post.append(("곡", at(top) + x, at(top) + x + d))
                a += d
        return pre + post + [("곡", at(last), None)]
    rest = need - strong - 4  # 끝 멜로디 앞에 힘찬 네 마디를 다시 넣는다
    if rest >= 5:
        low = round(.4 * rest) if rest >= 10 else 0
        up = rest - max(2, round(.2 * rest))
        post = [("곡", at(top), at(top + strong)), *([piece("A", 0, low * bar)] if low else []),
                piece("B", low * bar, up * bar), piece("C", up * bar, rest * bar), ("곡", at(last - 4), None)]
    return pre + post


def song_plan(name, T, hit):
    """곡의 가장 크게 터지는 순간이 영상 hit초에 오도록 이어 붙일 구간 [곡의 시작초, 끝초)을 만든다. 끝초 None은 곡 끝까지.
    hit 앞은 조용한 시작과 긴장이 쌓이는 대목, hit 뒤는 가장 힘찬 대목과 끝 멜로디로 채운다"""
    bpm, drop, calm, top, last = SONGS[name]
    bar = 240 / bpm
    at = lambda b: max(0, b * bar - bar / 2)  # 곡 파일은 첫 마디의 절반부터 시작한다
    pre, need = [], hit - (top - calm) * bar
    if need <= 0:
        pre = [(at(top) - hit, at(top))]
    else:
        o = math.ceil((need + bar / 2) / bar - 1e-9)  # 앞에서 쓸 마디 수. 남는 만큼 맨 앞을 덜어 낸다
        skip = o * bar - bar / 2 - need
        if o < drop:
            bars, fill = [(0, o)], 0
        elif o < drop + 4:  # 잠깐 터졌다 꺼지면 어색하므로 조용한 대목을 늘린다
            bars, fill = [(0, drop - 1)], o - drop + 1
        else:
            bars, fill = [(0, min(o, calm))], 0
            while o > calm:  # 킬포인트가 아주 늦은 영상은 가운데를 되풀이
                k = min(o - calm, calm - drop)
                bars.append((calm - k, calm)); o -= k
        while fill:
            k = min(fill, top - 1 - calm)
            bars.append((calm, calm + k)); fill -= k
        pre = [(at(x), at(y)) for x, y in bars + [(calm, top)]]
        while skip > 1e-6:
            x, y = pre[0]
            k = min(skip, y - x)
            pre[0], skip = (x + k, y), skip - k
            if pre[0][0] >= y - 1e-6:
                pre.pop(0)
    rest = T - hit
    cutb = math.ceil(((last - top) * bar + 1.5 * bar / 4 + 1.3 - rest) / bar)  # 끝 음이 영상 끝나기 1.3초 전보다 앞에 오게
    n = last - top
    if cutb >= n:  # 킬포인트 뒤가 짧으면 힘찬 대목 그대로 끝에서 줄인다
        return pre + [(at(top), None)]
    if cutb > 0:
        keep = n - cutb - min(2, n - cutb - 1)
        return pre + [(at(top), at(top + keep)), (at(top + keep + cutb), None)]
    post, start = [], top
    while cutb < 0:
        k = min(-cutb, n - 2)
        post.append((at(start), at(last - 1))); start = last - 1 - k; cutb += k
    return pre + post + [(at(start), None)]


def under_voice(M, V, talk, h, hit, limit=-11.5, pre=3):
    """말하는 5초마다 음악이 목소리보다 limit dB 넘게 커지지 않게 그 자리만 낮춘다.
    터지는 차이를 살리려고 킬포인트 앞은 pre dB(기본 3) 더 작게 맞추고, 터지는 첫 0.5초는 재지도 낮추지도 않는다"""
    n, k = len(talk), 50
    e = lambda x: np.array([(x[j * h:j * h + h] ** 2).mean() for j in range(n)]) * talk
    v, edge = e(V), [0, min(hit, n), min(hit + 10, n), n]
    parts = [(edge[0], edge[1]), (edge[2], edge[3])]
    cap = np.where(np.arange(n) < hit, limit - pre, limit)

    def ratio(m):
        b, out = e(m), np.full(n, -99.)
        for a, z in parts:
            for j in range(a, z):
                s = slice(max(a, min(j - k, z - 2 * k)), min(z, max(j + k, a + 2 * k)))
                if talk[s].sum() >= 20:  # 말이 1초도 안 되는 자리는 재지 않는다
                    out[j] = 10 * math.log10(max(b[s].sum(), 1e-12) / max(v[s].sum(), 1e-12))
        return out

    for _ in range(8):
        over = np.maximum(ratio(M.mean(1)) - cap, 0)
        if not over.any():
            break
        for a, z in parts:  # 1초에 걸쳐 부드럽게
            if z - a > 1:
                over[a:z] = [over[max(a, j - k):min(z, j + k)].max() for j in range(a, z)]  # 넘친 5초 전체를 낮춘다
                over[a:z] = np.convolve(np.pad(over[a:z], 10, "edge"), np.ones(21) / 21, "valid")
        over[edge[2]:edge[2] + 8] *= np.linspace(0, 1, 8)[:len(over[edge[2]:edge[2] + 8])]
        M = M * 10 ** (-np.interp(np.arange(len(M)) / h, np.arange(n) + .5, over)[:, None] / 20)
    return M, ratio(M.mean(1)).max()


def calm_bgm(P, V):
    """피짱 전용 곡 '아침통기타'. 영상 길이와 킬포인트에 맞춰 곡을 새로 만들고, 말이 없을 때만 부드럽게 6dB 키운다"""
    hit, T, h = P.get("bgm_hit"), len(V) / R, R // 20
    if hit is None:
        sys.exit('"bgm_hit"에 킬포인트(핵심 동작이 나오는 완성본 초)를 적어 주세요. 없는 영상이면 false')
    hit = T * .5 if hit is False else hit
    if not 2 <= hit <= T - 6:
        sys.exit("아침통기타의 bgm_hit은 영상 시작 2초 뒤부터 끝나기 6초 전 사이여야 해요")
    code = Path(P["bgm"]).parent / "만든코드" / "calm.py"
    py = Path.home() / ".local/share/uv/tools/earshot/bin/python"
    for p, why in ((code, "비공개 저장소의 배경음악 폴더를 통째로 복사해 주세요"), (py, "earshot을 먼저 설치해 주세요")):
        if not p.exists():
            sys.exit(f"{p}가 없어요 — {why}")
    out = new(P["bgm_track"])
    sp.run([str(py), str(code.resolve()), str(hit), str(T), str(Path(out).resolve())], check=True)
    M = np.frombuffer(sp.run(["ffmpeg", "-v", "error", "-i", str(out), "-ar", str(R), "-ac", "2", "-f", "f32le", "-"],
                             capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(float)
    M = np.pad(M, ((0, max(0, len(V) - len(M))), (0, 0)))[:len(V)]
    talk = np.array([(V[i:i + h] ** 2).mean() > 10 ** -3.6 for i in range(0, len(V), h)])
    idx = np.flatnonzero(talk)
    for a, b in zip(idx, idx[1:]):
        if b - a <= 16:
            talk[a:b] = True
    g = np.convolve(np.pad(np.where(talk, 0., 6.), 8, "edge"), np.ones(17) / 17, "valid")
    for a, b, db in P.get("bgm_dip", []):  # 묻히는 말이 있는 자리만 낮춘다: [[시작초, 끝초, dB]]
        g[int(a * 20):math.ceil(b * 20)] -= db
    M *= 10 ** ((P.get("bgm_db", -27) - 10 * np.log10((M ** 2).mean()) + np.interp(np.arange(len(M)) / h, np.arange(len(g)) + .5, g)[:, None]) / 20)
    if talk.any():
        M, worst = under_voice(M, V, talk, h, int(hit * R / h), limit=-12.5, pre=0)
        print(f"말할 때 배경음악은 목소리보다 가장 큰 5초에서도 {-worst:.1f}dB 작음")
        bad("배경음악이 목소리보다 11dB 이상 작지 않음", [f"{worst:.1f}dB"] if worst > -11 else [])
    k = int(.6 * R)
    M[-k:] *= np.linspace(1, 0, k)[:, None]
    wr(P["bgm_track"], M)
    print(f"배경음악 아침통기타: 0~{hit:.1f}초 통기타 → {hit:.1f}초부터 마림바 멜로디")


def bgm(P, V):
    """곡을 영상 길이와 킬포인트(bgm_hit)에 맞추고, 말할 때는 작게, 말이 없을 때는 크게 깐다"""
    n, T = len(V), len(V) / R
    name = Path(P["bgm"]).stem
    if name == "아침통기타":
        return calm_bgm(P, V)
    if name not in SONGS:
        sys.exit(f"모르는 배경음악이에요: {name} — {', '.join(SONGS)} 가운데서 고르세요")
    if "bgm_hit" not in P:
        sys.exit('"bgm_hit"에 킬포인트(결과 장면이 처음 나오는 완성본 초)를 적어 주세요. 없는 영상이면 false')
    hit = T * .6 if P["bgm_hit"] is False else P["bgm_hit"]
    if not 1 <= hit <= T - 1:
        sys.exit("bgm_hit은 영상 시작 1초 뒤부터 끝나기 1초 전 사이여야 해요")
    low = f"bass=g={P.get('bgm_low', 0)}:f=180:w=0.7"  # 저음만 줄이면 같은 크기에서도 휴대폰으로 더 또렷하게 들린다
    raw = sp.run(["ffmpeg", "-v", "error", "-i", P["bgm"], "-ar", str(R), "-ac", "2",
                  "-af", "equalizer=f=2200:t=o:w=1.6:g=-3," + low, "-f", "f32le", "-"], capture_output=True, check=True).stdout
    S = np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
    src = {"곡": S}
    for k in "ABCD":
        p = Path(P["bgm"]).parent / "쌓기" / f"{name}_{k}.flac"
        if not p.exists():
            sys.exit(f"배경음악 조각이 없어요: {p} — 비공개 저장소의 배경음악 폴더를 통째로 복사해 주세요")
        src[k] = np.frombuffer(sp.run(["ffmpeg", "-v", "error", "-i", str(p), "-ar", str(R), "-ac", "2", "-af", low, "-f", "f32le", "-"],
                                      capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).astype(float)
    bar, calm = 240 / SONGS[name][0], SONGS[name][2]
    if name == "다시시작":  # 이 곡은 터지기 직전이 커서, 조용한 대목을 눌러 차이를 만든다
        S[round((calm - .5) * bar * R):round((SONGS[name][3] - .5) * bar * R)] *= 10 ** (-8 / 20)
    M, pos, x, hits = np.zeros((n, 2)), 0.0, int(.02 * R), []
    scenes, stop = P.get("bgm_scenes"), P.get("bgm_stop", False)
    if scenes is None and hit >= 15:
        sys.exit('"bgm_scenes"에 장면마다 어울리는 분위기를 적어 주세요. 예: [[0, "잔잔"], [8.2, "쌓임"], [17, "긴장"]]. 맞출 장면이 없으면 false')
    if scenes:
        if [t for t, _ in scenes] != sorted({t for t, _ in scenes}) or scenes[0][0] != 0 or scenes[-1][0] >= T:
            sys.exit("bgm_scenes는 0초부터 시간 순서대로, 영상 길이 안에서 적어 주세요")
        if any(m not in MOOD or (m == "터짐" and t < hit) for t, m in scenes):
            sys.exit("분위기는 잔잔·쌓임·긴장, 그리고 킬포인트 뒤에서만 터짐을 쓸 수 있어요")
    plan = long_plan(name, T, hit, scenes, stop)
    top = SONGS[name][3] * bar - bar / 2
    for i, (kind, a, b) in enumerate(plan):
        if kind == "곡" and abs(a - top) < 1e-6:
            hits.append(pos)
        X, loop = src[kind], kind in "ABC"
        s, e = round(a * R), len(X) if b is None else round(b * R)
        lead = x if i and (loop or s >= x) else 0  # 이음매는 박자 바로 앞 0.02초 동안 겹쳐 잇는다
        # 조각이 바뀔 때는 앞 소리의 여운을 0.35초 남긴다(킬포인트 바로 앞은 짧게)
        tail = int(.35 * R) if loop else 0
        seg = (X[np.arange(s - lead, e + tail) % len(X)] if loop else X[s - lead:e]).copy()
        k = lead or x
        seg[:k] *= np.sin(np.linspace(0, np.pi / 2, k))[:, None]
        if b is not None:
            k = tail or x
            seg[-k:] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None]
        p = round(pos * R) - lead
        k = min(len(seg), n - p)
        if k > 0:
            M[p:p + k] += seg[:k]
        pos += (e - s) / R
    flow = []  # 사람이 읽을 흐름
    t = 0
    for i, (kind, a, b) in enumerate(plan):
        d = (b if b is not None else T - t + a) - a
        label = {"A": "잔잔", "B": "쌓임", "C": "긴장", "D": "멈춤"}.get(kind, "터짐" if t >= hit - .01 else "도입")
        if flow and flow[-1][1] == label:
            flow[-1][2] = t + d
        else:
            flow.append([t, label, t + d])
        t += d
    # 말하는 곳: 0.05초마다 재고, 0.8초보다 짧은 쉼은 말로 본다
    h = R // 20
    talk = np.array([(V[i:i + h] ** 2).mean() > 10 ** -3.6 for i in range(0, n, h)])
    idx = np.flatnonzero(talk)
    for a, b in zip(idx, idx[1:]):
        if b - a <= 16:
            talk[a:b] = True
    quiet = not talk.any()
    rel = P.get("bgm_db", -3 if quiet else -14)
    up = 0 if quiet else P.get("bgm_up", 9)
    g = np.convolve(np.pad(np.where(talk, 0., up), 4, "edge"), np.ones(9) / 9, "valid")  # 0.45초에 걸쳐 오르내림
    g[talk] = np.minimum(g[talk], 1.5)
    i = math.ceil(hit * R / h)
    near = slice(i, i + 12)  # 킬포인트에서 말이 없으면 바로 커진다
    g[near] = np.where(talk[near], g[near], up)
    if not quiet:  # 말 밑에 깔린 잔잔한 대목이 휴대폰에서도 들리게 조금 올린다
        lift = np.zeros(len(g))
        for t0, label, t1 in flow:
            lift[int(t0 * R / h):math.ceil(t1 * R / h)] = {"잔잔": 5, "쌓임": 3.5, "긴장": 1.5, "멈춤": 3}.get(label, 0)
        m = np.convolve(np.pad(lift, 10, "edge"), np.ones(21) / 21, "valid")
        m[i:] = lift[i:] if hit > 1 and not lift[i:].any() else m[i:]
        g = g + m
    gain = np.interp(np.arange(n) / h, np.arange(len(g)) + .5, g)
    k = int(.6 * R)
    M[-k:] *= np.linspace(1, 0, k)[:, None]
    wr(new(P["bgm_track"]), M)
    M *= 10 ** ((-14.5 + rel - loud(P["bgm_track"])[0] + gain[:, None]) / 20)
    if not quiet:
        M, worst = under_voice(M, V, talk, h, i, pre=P.get("bgm_pre", 3))
    wr(P["bgm_track"], M)
    db = lambda a, b: 20 * math.log10(max(np.sqrt((M[int(max(0, a) * R):int(b * R)] ** 2).mean()), 1e-6))
    print(f"배경음악 {name} | 가장 크게 터지는 순간 {[round(t, 2) for t in hits]}초 (킬포인트 {hit:.2f}초)"
          f" | 앞 2초 {db(hit - 2, hit):.0f}dB → 뒤 2초 {db(hit, hit + 2):.0f}dB")
    print("배경음악 흐름:", " → ".join(f"{a:.1f}~{min(b, T):.1f}초 {w}" for a, w, b in flow if a < T))
    if scenes:
        off = [(t, m, min((abs(a - t) for a, w, _ in flow if w == m), default=99)) for t, m in scenes if t]
        bad("음악이 바뀌는 자리가 장면과 1초 넘게 어긋남", [f"{t}초 {m} {d:.1f}초" for t, m, d in off if d > 1])
    bad("배경음악이 킬포인트와 0.05초 넘게 어긋남", [] if any(abs(t - hit) < .05 for t in hits) else [hits])
    if not quiet:
        print(f"말할 때 배경음악은 목소리보다 가장 큰 5초에서도 {-worst:.1f}dB 작음")
        bad("말할 때 배경음악이 큼(어느 5초를 재도 11dB 이상 작아야 함)", [round(worst, 1)] if worst > -11 else [])


def wr(p, M):
    with wave.open(str(p), "wb") as w:
        w.setparams((2, 2, R, 0, "NONE", ""))
        w.writeframes((np.clip(M, -1, 1) * 32767).astype(np.int16).tobytes())


def sfx(P):
    """sfx: [초, 소리파일, 목소리보다 몇 dB 작게(음수), 강조하는 말]"""
    V = rd(P["cut_voice"])
    M = np.zeros_like(V)
    new(P["sfx_track"]); new(P["mix"])
    rows = []
    # 말이 없는 구간(글자만 나오는 장면)은 영상 전체의 보통 목소리 크기에 맞춘다
    win = [V[i:i + 2 * R] for i in range(0, len(V), 2 * R)]
    talk = [w for w in win if len(w) > R and peak_rms(w) > -30]
    usual = sorted(talk, key=peak_rms)[len(talk) // 2] if talk else V
    if not talk:  # 목소리가 없는 영상: 이전 영상의 목소리(voice_ref)를 크기 기준으로 쓴다
        if not P.get("voice_ref"):
            sys.exit("목소리가 없는 영상이에요. voice_ref에 기준이 될 목소리 wav를 적어 주세요")
        ref = rd(P["voice_ref"])
        usual = sorted((w for w in (ref[i:i + 2 * R] for i in range(0, len(ref) - R, 2 * R)) if peak_rms(w) > -30),
                       key=peak_rms)
        usual = usual[len(usual) // 2]
    for t, name, rel, why in sorted(P["sfx"] + [[g["at"], click_sound(P), -3, f"{g['kind']} 버튼"] for g in taps(P)]):
        a = rd(name)[: int(1.3 * R)].copy()
        k = min(len(a) // 4, 4800)
        a[-k:] *= np.linspace(1, 0, k)[:, None]
        v = V[max(0, int((t - 1) * R)): int((t + 1) * R)]
        if peak_rms(v) < -30:
            v = usual
        g = 10 ** ((peak_rms(phone(v)) + rel - peak_rms(phone(a))) / 20)
        # 저음이 큰 소리('쿵')도 전체 크기는 목소리보다 1dB 이상 작게
        a *= min(g, 10 ** ((peak_rms(v) - 1 - peak_rms(a)) / 20), .6 / abs(a).max())
        env = abs(a).max(1)
        st = int(t * R) - int(np.argmax(env > env.max() * .3))  # 소리의 '때리는 순간'을 말에 맞춘다
        s, e = max(0, st), min(len(M), st + len(a))
        M[s:e] += a[s - st: e - st]
        rows.append((t, Path(name).stem, why, peak_rms(phone(a)) - peak_rms(phone(v)), peak_rms(a) - peak_rms(v)))
    k = int(.25 * R)
    M[-k:] *= np.linspace(1, 0, k)[:, None]
    wr(P["sfx_track"], M)
    bed = bool(P.get("bgm"))
    if bed:
        bgm(P, V)
    elif P.get("bgm") is not False:  # 대표가 빼 달라고 한 영상만 "bgm": false
        bad("배경음악 빠짐", ['프로젝트 파일에 "bgm"과 "bgm_track"을 적어 주세요'])
    ff("-i", P["cut_voice"], "-i", P["sfx_track"], *(["-i", P["bgm_track"]] if bed else []), "-filter_complex",
       ("[0:a][1:a][2:a]amix=inputs=3" if bed else "[0:a][1:a]amix=inputs=2") + ":normalize=0:duration=first,"
       "aresample=192000,alimiter=limit=0.8:level=false:attack=2:release=60,aresample=48000", P["mix"])
    for t, n, why, ph, al in rows:
        print(f"{t:6.2f}초 {n} | {why} | 휴대폰 기준 {ph:+.1f}dB, 전체 {al:+.1f}dB")
    n = [r[1] for r in rows if r[1] != "클릭"]  # 저장·공유 버튼 소리는 따로 센다
    lim = math.ceil(12 * total(P) / FPS / 50)
    bad(f"효과음 남발({lim}개까지)", n[lim:])
    bad("소리 종류 5가지 초과", sorted(set(n))[5:])
    bad("같은 소리 연달아", [f"{a[0]}~{b[0]}초" for a, b in zip(rows, rows[1:]) if a[1] == b[1]])
    bad("목소리보다 1~12dB 작은 범위를 벗어남(휴대폰 기준)", [f"{r[0]}초 {r[3]:.1f}dB" for r in rows if not -12.05 <= r[3] <= -.95])
    bad("목소리보다 큰 효과음", [f"{r[0]}초" for r in rows if max(r[3:]) > 0])


def title_y(P):
    """제목 세로 위치(1080 기준). 휴대폰 시계와 인스타그램 윗부분을 피한 자리(2026-12-30 확정)"""
    return P.get("title_y", 230)


def caption_y(P, j):
    """자막 세로 위치. 기본은 화면 정가운데, 얼굴을 가리는 자막만 caption_y_at {"번호": y}로 옮긴다"""
    return P.get("caption_y_at", {}).get(str(j), P.get("caption_y", 890))


def compose(P, clean=False):
    """clean=True: 캡컷용(제목·자막·소리 없음)"""
    out, T = new(P["clean"] if clean else P["out"]), total(P)
    C, F = [] if clean else cues(P), fx(P)
    half, parts, procs = T // 2, [], []
    for k, (lo, hi) in enumerate([(0, half), (half, T)]):  # 두 토막을 동시에 만든다
        cmd = ["ffmpeg", "-v", "error", "-y", "-i", P["source"]]
        t, v = 0, []
        for a, b in P["video"]:
            s, e = max(lo, t), min(hi, t + b - a)
            if s < e:
                v.append((a + s - t, a + e - t))
            t += b - a
        f = f"[0:v]split={len(v)}" + "".join(f"[s{i}]" for i in range(len(v))) + ";"
        for i, (a, b) in enumerate(v):
            f += f"[s{i}]trim=start_frame={a}:end_frame={b},setpts=PTS-STARTPTS[v{i}];"
        f += "".join(f"[v{i}]" for i in range(len(v))) + f"concat=n={len(v)},fps=30,settb=1/30,setpts=N[x0];"
        n = i = 0
        for g in P.get("graphics", []) + ([] if clean else taps(P)):  # 투명 그림: start/end는 완성본 프레임, y는 세로 위치
            s, e = max(lo, g["start"]), min(hi, g["end"])
            if s >= e:
                continue
            cmd += ["-i", g["file"]]; n += 1
            f += (f"[{n}:v]trim=start_frame={s-g['start']}:end_frame={e-g['start']},settb=1/30,setpts=N,"
                  f"tpad=start={s-lo}:start_mode=add:color=black@0[g{i}];[x{i}][g{i}]overlay=0:{g['y']*zoom(P)}:eof_action=pass:"
                  f"enable='between(n,{s-lo},{e-lo-1})'[x{i+1}];")
            i += 1
        if not clean:
            cmd += ["-i", P["work"] + "/제목.png"]; n += 1
            ty = title_y(P)
            y = f"'{zoom(P)}*if(lt(n,9),{ty}-{ty+150}*pow(1-n/9,3),{ty})'" if lo == 0 else ty * zoom(P)
            f += f"[x{i}][{n}:v]overlay=0:{y}[x{i+1}];"
            i += 1
        for j, (s, e, _) in enumerate(C):
            s, e = max(lo, s), min(hi, e)
            if s >= e:
                continue
            if P.get("captions_en"):  # 영어 줄은 한글 글자 바로 아래
                cmd += ["-i", f"{P['work']}/자막/영어{j:02}.png"]; n += 1
                f += f"[x{i}][{n}:v]overlay=0:{(caption_y(P, j)+en_down(P))*zoom(P)}:enable='between(n,{s-lo},{e-lo-1})'[x{i+1}];"
                i += 1
            if j in F:  # 움직이는 강조 자막: 높이 420, 가운데가 보통 자막과 같다
                cmd += ["-i", f"{P['work']}/자막/{j:02}.mov"]; n += 1
                f += (f"[{n}:v]trim=start_frame={s-C[j][0]}:end_frame={e-C[j][0]},settb=1/30,setpts=N,"
                      f"tpad=start={s-lo}:start_mode=add:color=black@0[c{j}];[x{i}][c{j}]overlay=0:{(caption_y(P, j)-140)*zoom(P)}:"
                      f"eof_action=pass:enable='between(n,{s-lo},{e-lo-1})'[x{i+1}];")
                i += 1
                continue
            cmd += ["-i", f"{P['work']}/자막/{j:02}.png"]; n += 1
            f += f"[x{i}][{n}:v]overlay=0:{caption_y(P, j)*zoom(P)}:enable='between(n,{s-lo},{e-lo-1})'[x{i+1}];"
            i += 1
        p = f"{P['work']}/토막{'_캡컷' if clean else ''}{k}.mp4"
        parts.append(p)
        procs.append(sp.Popen(cmd + ["-filter_complex", f[:-1], "-map", f"[x{i}]", "-frames:v", str(hi - lo), *X264,
                                     "-preset", "veryfast", "-crf", "20", "-g", "60", p]))
    if any([p.wait() for p in procs]):
        sys.exit("화면 만들기 실패")
    lst = Path(P["work"]) / f"토막{'_캡컷' if clean else ''}.txt"
    lst.write_text("".join(f"file '{Path(p).name}'\n" for p in parts))
    snd = [] if clean else ["-i", P["mix"]]
    ff("-f", "concat", "-safe", 0, "-i", lst, *snd, "-map", "0:v", *([] if clean else ["-map", "1:a", "-c:a", "aac", "-b:a", "256k"]),
       "-c:v", "copy", "-movflags", "+faststart", out)


def check(P):
    out = P["out"]
    n = int(sp.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v", "-show_entries",
                    "stream=nb_read_packets", "-of", "csv=p=0", out], capture_output=True, text=True).stdout.strip().strip(","))
    bad("프레임 수가 계획과 다름", [] if n == total(P) else [f"{n}≠{total(P)}"])
    I, pk = loud(out)
    print(f"전체 소리 {I} LUFS, 최고 {pk} dB")
    bad("소리 크기 기준(-14.5±1 LUFS, 최고 -1dB 이하) 벗어남", [] if (P.get("voice_ref") or abs(I + 14.5) <= 1) and pk <= -1 else [f"{I}/{pk}"])
    check_captions(P)
    sheet = str(Path(out).with_name("검사_2초모음_" + Path(out).stem + ".png"))
    ff("-i", out, "-vf", f"fps=1/2,scale=216:-1,tile=9x{math.ceil(total(P)/FPS/2/9)}", "-frames:v", 1, sheet)
    print("눈으로 볼 모음 그림:", sheet)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    P = json.loads(Path(sys.argv[2]).read_text())
    cmds = {"cut": cut, "captions": captions, "title": title, "sfx": sfx, "compose": compose,
            "clean": lambda p: compose(p, True), "check": check}
    if sys.argv[1] not in cmds:
        sys.exit("쓸 수 있는 명령: " + ", ".join(cmds))
    cmds[sys.argv[1]](P)
    sys.exit(1 if FAIL else 0)
