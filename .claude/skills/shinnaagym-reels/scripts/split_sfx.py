"""효과음 모음 영상 나누기: python3 split_sfx.py <모음영상> <저장폴더>   (0.6초 넘게 조용하면 다른 소리로 본다)"""
import subprocess as sp, sys, wave, numpy as np
from pathlib import Path
R, h, out = 48000, 480, Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
if any(out.glob("[0-9][0-9].wav")): sys.exit("이미 나눈 소리가 있어요. 새 폴더를 쓰세요")
raw = sp.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-vn", "-ac", "2", "-ar", str(R), "-f", "s16le", "-"], capture_output=True, check=True).stdout
a = np.frombuffer(raw, np.int16).reshape(-1, 2) / 32768
on = np.flatnonzero([abs(a[i:i + h]).max() > 10 ** (-50 / 20) for i in range(0, len(a) - h, h)])
if not len(on): sys.exit("소리가 없어요")
cut = np.flatnonzero(np.diff(on) > 60)
for n, (s, e) in enumerate(zip(np.r_[on[0], on[cut + 1]], np.r_[on[cut], on[-1]]), 1):
    x = a[max(0, s - 1) * h:(e + 2) * h].copy(); k = min(480, len(x) // 4); x[-k:] *= np.linspace(1, 0, k)[:, None]
    F = np.abs(np.fft.rfft(x.mean(1))) ** 2; q = np.fft.rfftfreq(len(x), 1 / R)
    w = wave.open(str(out / f"{n:02}.wav"), "wb"); w.setparams((2, 2, R, 0, "NONE", "")); w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()
    print(f"{n:02} | 모음 {s/100:.2f}초 | 길이 {len(x)/R:.2f}초 | 평균 높이 {(F*q).sum()/F.sum():.0f}Hz | 저음 {F[q<200].sum()/F.sum():.0%}")
