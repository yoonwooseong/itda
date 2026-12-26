#!/usr/bin/env python3
"""잇다 서버 — 정적 파일 + 기록 API. 기록은 data/ git 저장소에 커밋된다.

실행:  python3 server.py           (기본 포트 8080)
옵션:  PORT=9000
       RECORDS_REPO=https://github.com/아이디/저장소.git  GITHUB_TOKEN=...
         → 시작할 때 그 저장소의 records 브랜치에서 기록을 복원하고, 기록마다 push
"""
import json
import os
import re
import socket
import subprocess
import threading
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import levels as levelgen

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
DATA = Path(os.environ.get("ITDA_DATA", ROOT / "data"))
RECORDS = DATA / "records.jsonl"
PORT = int(os.environ.get("PORT", "8080"))
PUSH = os.environ.get("ITDA_PUSH") == "1"
RECORDS_BRANCH = os.environ.get("RECORDS_BRANCH", "records")

lock = threading.Lock()
LEVELS = {}
RECS = []


def git(*args, check=True):
    return subprocess.run(["git", *args], cwd=DATA, capture_output=True, text=True, check=check)


def remote_url():
    """RECORDS_REPO(https://github.com/아이디/저장소.git) + GITHUB_TOKEN 이 있으면 인증 URL."""
    repo, token = os.environ.get("RECORDS_REPO", ""), os.environ.get("GITHUB_TOKEN", "")
    if repo.startswith("file://"):
        return repo
    if not repo.startswith("https://"):
        return None
    return repo.replace("https://", f"https://x-access-token:{token}@", 1) if token else repo


def init_repo():
    url = remote_url()
    if url and not (DATA / ".git").exists():
        # 무료 호스팅은 재시작하면 디스크가 지워지므로, 원격 records 브랜치에서 기록을 복원한다
        res = subprocess.run(
            ["git", "clone", "-q", "--branch", RECORDS_BRANCH, "--single-branch", url, str(DATA)],
            capture_output=True, text=True,
        )
        print("기록 복원:", "성공" if res.returncode == 0 else "원격 records 브랜치 없음 → 새로 시작")
    DATA.mkdir(parents=True, exist_ok=True)
    if not (DATA / ".git").exists():
        git("init", "-q")
    if url:
        git("remote", "remove", "origin", check=False)
        git("remote", "add", "origin", url)
    git("config", "user.name", "itda-server")
    git("config", "user.email", "itda-server@localhost")
    if not RECORDS.exists():
        RECORDS.touch()
        git("add", "records.jsonl")
        git("commit", "-q", "-m", "기록 저장소 시작")
        if url:
            push_async()
    for line in RECORDS.read_text(encoding="utf-8").splitlines():
        if line.strip():
            try:
                RECS.append(json.loads(line))
            except json.JSONDecodeError:
                pass


def init_levels():
    lv, _ = levelgen.generate()
    for x in lv:
        LEVELS[x["id"]] = x
    out = json.dumps({"levels": lv}, ensure_ascii=False, separators=(",", ":"))
    path = PUBLIC / "levels.json"
    if not path.exists() or path.read_text(encoding="utf-8") != out:
        path.write_text(out, encoding="utf-8")


def leaderboard(level, limit=10):
    best = {}
    for r in RECS:
        if r["level"] != level:
            continue
        key = (r["timeMs"], r["strokes"])
        if r["name"] not in best or key < (best[r["name"]]["timeMs"], best[r["name"]]["strokes"]):
            best[r["name"]] = r
    return sorted(best.values(), key=lambda r: (r["timeMs"], r["strokes"]))[:limit]


def summary():
    players = {}
    for r in RECS:
        p = players.setdefault(r["name"], {"name": r["name"], "levels": set(), "plays": 0})
        p["levels"].add(r["level"])
        p["plays"] += 1
    rows = [{"name": p["name"], "cleared": len(p["levels"]), "plays": p["plays"]} for p in players.values()]
    rows.sort(key=lambda x: (-x["cleared"], -x["plays"]))
    return {"total": len(RECS), "players": rows[:30]}


def history(limit=30):
    res = git("log", f"-n{limit}", "--date=format:%m-%d %H:%M", "--pretty=format:%h%x09%ad%x09%s", check=False)
    out = []
    for line in res.stdout.splitlines():
        parts = line.split("\t", 2)
        if len(parts) == 3:
            out.append({"sha": parts[0], "date": parts[1], "msg": parts[2]})
    return out


def validate(data):
    if not isinstance(data, dict):
        return None, "잘못된 요청"
    name = re.sub(r"[\x00-\x1f\x7f]", "", str(data.get("name", ""))).strip()[:16] or "익명"
    level = data.get("level")
    if level not in LEVELS:
        return None, "없는 레벨"
    t, s = data.get("timeMs"), data.get("strokes")
    if not isinstance(t, int) or isinstance(t, bool) or not 300 <= t <= 86_400_000:
        return None, "시간 값이 이상해요"
    if not isinstance(s, int) or isinstance(s, bool) or not 0 <= s <= 100_000:
        return None, "획 수가 이상해요"
    if not levelgen.check_solution(LEVELS[level], data.get("paths")):
        return None, "풀이가 맞지 않아요"
    return {
        "name": name,
        "level": level,
        "timeMs": t,
        "strokes": s,
        "at": datetime.now().isoformat(timespec="seconds"),
    }, None


def save_record(rec):
    with lock:
        with RECORDS.open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        RECS.append(rec)
        msg = f"기록: {rec['name']} · {rec['level']} · {rec['timeMs'] / 1000:.1f}초 · {rec['strokes']}획"
        git("add", "records.jsonl")
        git("commit", "-q", "-m", msg)
        sha = git("rev-parse", "--short", "HEAD").stdout.strip()
    if PUSH or remote_url():
        push_async()
    return sha


push_lock = threading.Lock()


def push_async():
    def run():
        with push_lock:
            if not git("remote", check=False).stdout.strip():
                return
            res = git("push", "-q", "origin", f"HEAD:{RECORDS_BRANCH}", check=False)
            if res.returncode != 0:
                print("push 실패 (다음 기록 때 다시 시도)")
    threading.Thread(target=run, daemon=True).start()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(PUBLIC), **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            super().log_message(fmt, *args)

    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/api/records":
            level = parse_qs(u.query).get("level", [""])[0]
            return self.send_json(200, {"level": level, "top": leaderboard(level)})
        if u.path == "/api/summary":
            return self.send_json(200, summary())
        if u.path == "/api/history":
            return self.send_json(200, {"commits": history()})
        return super().do_GET()

    def do_POST(self):
        if urlparse(self.path).path != "/api/records":
            return self.send_json(404, {"error": "not found"})
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 < length <= 64 * 1024:
            return self.send_json(413, {"error": "요청이 너무 커요"})
        try:
            data = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return self.send_json(400, {"error": "JSON 형식 오류"})
        rec, err = validate(data)
        if err:
            return self.send_json(400, {"error": err})
        try:
            sha = save_record(rec)
        except subprocess.CalledProcessError as e:
            return self.send_json(500, {"error": "git 저장 실패", "detail": e.stderr[-200:]})
        top = leaderboard(rec["level"])
        rank = next((i + 1 for i, r in enumerate(top) if r["name"] == rec["name"]), None)
        return self.send_json(200, {"ok": True, "commit": sha, "rank": rank, "top": top})


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


if __name__ == "__main__":
    init_levels()
    init_repo()
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"잇다 서버 실행 중 — 레벨 {len(LEVELS)}개, 저장된 기록 {len(RECS)}개")
    print(f"  맥:     http://localhost:{PORT}")
    print(f"  아이폰: http://{lan_ip()}:{PORT}  (같은 와이파이)")
    print(f"  기록 저장소: {DATA} (git)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n종료")
