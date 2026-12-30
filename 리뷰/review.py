#!/usr/bin/env python3
"""영상 편집 피드백 페이지. 파이썬 기본 기능만 쓴다(3.9 이상, 추가 설치 없음).

  python3 리뷰/review.py                    페이지를 열고 켜 둔다
  python3 리뷰/review.py list [--all]       아직 반영하지 않은 피드백 보기
  python3 리뷰/review.py done f3 --in 편집_v2.mp4 [--at 0:31] [--note "자막 0.5초 늦춤"]
  python3 리뷰/review.py reopen f3          체크 풀기

영상은 `컨펌본/`, 피드백은 `작업/피드백.json`.
"""
import argparse, contextlib, fcntl, json, os, re, sys, tempfile, unicodedata, webbrowser
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ.get("REVIEW_ROOT") or HERE.parent)
VIDEOS = ROOT / "컨펌본"
DATA = ROOT / "작업" / "피드백.json"
PORTS = range(8790, 8800)
TYPES = {".mp4": "video/mp4", ".m4v": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm"}


class Problem(Exception):
    pass


def nfc(s):
    return unicodedata.normalize("NFC", s)  # 맥은 한글 파일 이름을 풀어서 저장하기도 한다


def now():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def timecode(sec):
    sec = int(sec)
    h, m, s = sec // 3600, sec // 60 % 60, sec % 60
    return f"{h}:{m:02}:{s:02}" if h else f"{m}:{s:02}"


def parse_time(text):
    if not re.fullmatch(r"(\d+:){0,2}\d+(\.\d+)?", text):
        raise Problem(f"시간은 0:31 처럼 적어 주세요: {text}")
    total = 0.0
    for part in text.split(":"):
        total = total * 60 + float(part)
    return total


def videos():
    if not VIDEOS.is_dir():
        return {}
    found = [p for p in VIDEOS.iterdir()
             if p.is_file() and p.suffix.lower() in TYPES and not p.name.startswith(".")]
    found.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return {nfc(p.name): p for p in found}


def read():
    if not DATA.exists():
        return {"next": 1, "feedback": []}
    try:
        data = json.loads(DATA.read_text("utf-8"))
        data["next"], data["feedback"]
        return data
    except (ValueError, KeyError, TypeError):
        raise Problem("작업/피드백.json 파일이 깨져 있어요. 덮어쓰지 않고 멈췄습니다.")


@contextlib.contextmanager
def change():
    """페이지와 명령이 동시에 고쳐도 서로 지우지 않게 잠그고, 다 쓴 뒤 한 번에 바꾼다."""
    DATA.parent.mkdir(parents=True, exist_ok=True)
    with open(DATA.parent / ".피드백.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        data = read()
        yield data
        fd, tmp = tempfile.mkstemp(dir=DATA.parent, prefix=".피드백-")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
                f.write("\n")
            os.replace(tmp, DATA)
        except BaseException:
            os.unlink(tmp)
            raise


def find(data, fid):
    for item in data["feedback"]:
        if item["id"] == fid:
            return item
    raise Problem(f"{fid} 피드백이 없어요.")


def clean_memo(value):
    if not isinstance(value, str) or not value.strip():
        raise Problem("메모가 비어 있어요.")
    return value.strip()


def add(body):
    video, sec = body.get("video"), body.get("time")
    memo = clean_memo(body.get("memo"))
    if not isinstance(video, str) or nfc(video) not in videos():
        raise Problem("컨펌본 폴더에서 이 영상을 찾지 못했어요.")
    if isinstance(sec, bool) or not isinstance(sec, (int, float)) or not 0 <= sec < 1e6:
        raise Problem("시간이 올바르지 않아요.")
    with change() as data:
        item = {"id": f"f{data['next']}", "video": nfc(video), "time": round(sec, 2),
                "timecode": timecode(sec), "memo": memo, "created": now(),
                "done": False, "done_at": None, "fixed_in": None, "fixed_time": None, "note": None}
        data["next"] += 1
        data["feedback"].append(item)
    return item


def set_done(fid, fixed_in, at=None, note=None):
    fixed_in = nfc(fixed_in)
    if fixed_in not in videos():
        raise Problem(f"컨펌본 폴더에 {fixed_in} 파일이 없어요. 새 버전을 먼저 넣어 주세요.")
    with change() as data:
        item = find(data, fid)
        if item["video"] == fixed_in:
            raise Problem("고친 영상은 새 이름이어야 해요(예: 편집_v2.mp4).")
        item.update(done=True, done_at=now(), fixed_in=fixed_in, fixed_time=at, note=note)
    return item


def reopen(fid):
    with change() as data:
        item = find(data, fid)
        item.update(done=False, done_at=None, fixed_in=None, fixed_time=None, note=None)
    return item


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def send(self, status, body, ctype="application/json; charset=utf-8"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def allowed(self):
        """다른 웹사이트가 이 페이지에 몰래 접속하지 못하게 주소를 확인한다."""
        port = self.server.server_address[1]
        hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        origin = self.headers.get("Origin")
        return self.headers.get("Host") in hosts and (
            origin is None or origin in {f"http://{h}" for h in hosts})

    def handle_request(self):
        try:
            if not self.allowed():
                self.close_connection = True
                return self.send(403, {"error": "이 컴퓨터에서만 열 수 있어요."})
            self.route(unquote(urlsplit(self.path).path))
        except Problem as e:
            self.send(400, {"error": str(e)})
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True

    do_GET = do_HEAD = do_POST = do_PATCH = do_DELETE = handle_request

    def body(self):
        size = int(self.headers.get("Content-Length") or 0)
        if size > 100_000:
            self.close_connection = True
            raise Problem("메모가 너무 길어요.")
        try:
            data = json.loads(self.rfile.read(size))
        except ValueError:
            data = None
        if not isinstance(data, dict):
            raise Problem("요청을 읽지 못했어요.")
        return data

    def route(self, path):
        method = "GET" if self.command == "HEAD" else self.command
        if method == "GET":
            if path == "/":
                return self.send(200, (HERE / "page.html").read_bytes(), "text/html; charset=utf-8")
            if path == "/api/ping":
                return self.send(200, {"root": str(ROOT)})
            if path == "/api/state":
                return self.send(200, {"videos": list(videos()), "feedback": read()["feedback"]})
            if path.startswith("/video/"):
                return self.video(nfc(path[len("/video/"):]))
        elif method == "POST" and path == "/api/feedback":
            return self.send(200, add(self.body()))
        elif path.startswith("/api/feedback/"):
            fid = path[len("/api/feedback/"):]
            if method == "PATCH":
                body = self.body()
                if body.get("reopen"):
                    return self.send(200, reopen(fid))
                memo = clean_memo(body.get("memo"))
                with change() as data:
                    item = find(data, fid)
                    item["memo"] = memo
                return self.send(200, item)
            if method == "DELETE":
                with change() as data:
                    data["feedback"].remove(find(data, fid))
                return self.send(200, {"ok": True})
        self.close_connection = True
        self.send(404, {"error": "없는 주소예요."})

    def video(self, name):
        path = videos().get(name)  # 폴더 목록에 있는 이름만 연다
        if not path:
            return self.send(404, {"error": "영상을 찾지 못했어요."})
        size = path.stat().st_size
        start, end, status = 0, size - 1, 200
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
        if m and (m[1] or m[2]):  # 원하는 장면으로 건너뛰려면 일부만 보내기가 필요하다
            if m[1]:
                start, end = int(m[1]), min(int(m[2] or end), end)
            else:
                start = max(size - int(m[2]), 0)
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                return self.end_headers()
            status = 206
        self.send_response(status)
        self.send_header("Content-Type", TYPES[path.suffix.lower()])
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(end - start + 1))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if self.command == "HEAD":
            return
        with open(path, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left:
                chunk = f.read(min(left, 1 << 18))
                if not chunk:
                    self.close_connection = True
                    break
                self.wfile.write(chunk)
                left -= len(chunk)


def serve(open_browser):
    VIDEOS.mkdir(parents=True, exist_ok=True)
    server = None
    for port in PORTS:
        url = f"http://127.0.0.1:{port}/"
        try:
            with urlopen(url + "api/ping", timeout=1) as r:
                if json.load(r).get("root") == str(ROOT):
                    print(f"이미 열려 있어요: {url}")
                    if open_browser:
                        webbrowser.open(url)
                    return
        except (OSError, ValueError, AttributeError):
            pass
        if server is None:
            try:
                server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
            except OSError:
                continue
            break
    if server is None:
        raise Problem("빈 포트를 찾지 못했어요. 켜 둔 리뷰 페이지를 닫고 다시 해 주세요.")
    print(f"리뷰 페이지: {url}\n이 창을 닫거나 Control+C를 누르면 꺼져요.", flush=True)
    if open_browser:
        webbrowser.open(url)
    with contextlib.suppress(KeyboardInterrupt):
        server.serve_forever()


def main():
    p = argparse.ArgumentParser(description="영상 편집 피드백 페이지")
    p.add_argument("--no-open", action="store_true", help="브라우저를 자동으로 열지 않기")
    sub = p.add_subparsers(dest="cmd")
    s = sub.add_parser("list"); s.add_argument("--all", action="store_true")
    s = sub.add_parser("done"); s.add_argument("id")
    s.add_argument("--in", dest="fixed_in", required=True, help="고친 새 영상 파일 이름")
    s.add_argument("--at", help="새 영상에서 그 장면의 시간(예: 0:31)")
    s.add_argument("--note", help="무엇을 고쳤는지 한 줄")
    s = sub.add_parser("reopen"); s.add_argument("id")
    a = p.parse_args()
    if a.cmd == "list":
        items = [i for i in read()["feedback"] if a.all or not i["done"]]
        for i in items:
            mark = f"[v] ({i['fixed_in']}) " if i["done"] else "[ ] "
            print(f"{mark}{i['id']} {i['video']} {i['timecode']} ({i['time']}초) {i['memo']}")
        if not items:
            print("반영할 피드백이 없어요.")
    elif a.cmd == "done":
        i = set_done(a.id, a.fixed_in, parse_time(a.at) if a.at else None, a.note)
        print(f"체크: {i['id']} {i['timecode']} {i['memo']}")
    elif a.cmd == "reopen":
        print(f"체크 해제: {reopen(a.id)['id']}")
    else:
        serve(not a.no_open)


if __name__ == "__main__":
    try:
        main()
    except Problem as e:
        sys.exit(str(e))
