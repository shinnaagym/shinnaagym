"""받아쓰기: python transcribe.py [--words] 파일[@시작초-끝초] ...   (openai-whisper가 있는 파이썬으로 실행)"""
import sys, whisper, torch
torch.set_num_threads(2)
a = sys.argv[1:]; W = "--words" in a; m = whisper.load_model("large-v3-turbo", device="cpu")
for p in [x for x in a if x != "--words"]:
    f, _, r = p.partition("@"); x = whisper.load_audio(f); s = 0
    if r:
        s, e = map(float, r.split("-")); x = x[int(s * 16000):int(e * 16000)]
    o = m.transcribe(x, language="ko", fp16=False, temperature=0, condition_on_previous_text=False, word_timestamps=W)
    print(p, "|", " ".join(f"{s+w['start']:.2f}{w['word'].strip()}" for g in o["segments"] for w in g["words"]) if W else o["text"], flush=True)
