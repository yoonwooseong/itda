# 잇다 — 선 잇기 퍼즐

같은 색 점을 선으로 잇고 모든 칸을 채우는 웹 퍼즐. 아이폰 사파리에 맞춤.

## 실행
```
python3 server.py          # 의존성 없음 (Python 3 표준 라이브러리)
```
아이폰을 같은 와이파이에 연결하고 출력된 `http://192.168.x.x:8080` 접속 → 공유 → "홈 화면에 추가".

## 기록 저장 (git)
- 클리어하면 풀이를 서버로 보냄 → 서버가 퍼즐을 다시 만들어 풀이를 검증 → `data/records.jsonl`에 추가하고 **git commit**.
- `git -C data log` 로 기록 내역 확인. 게임 안 "기록 보기 → Git 저장 내역"에서도 보임.
- GitHub 백업: `RECORDS_REPO=https://github.com/아이디/itda.git GITHUB_TOKEN=... python3 server.py` → 기록마다 그 저장소의 `records` 브랜치에 push, 서버 재시작 시 거기서 복원.
- 서버 연결이 안 될 때 깬 기록은 기기에 보관했다가 다음 접속 때 자동 전송.

## 구성
- `levels.py` 시드 고정 퍼즐 생성기 (5×5~9×9, 각 20레벨) + 풀이 검증
- `server.py` 정적 파일 + `/api/records`, `/api/summary`, `/api/history`
- `public/` 화면 (index.html, style.css, app.js)

## 무료 배포 (Render)
1. render.com 가입 (GitHub로 로그인) → New → Blueprint → 이 저장소 선택 (`render.yaml` 자동 인식)
2. 환경변수 입력
   - `RECORDS_REPO` = `https://github.com/아이디/itda.git`
   - `GITHUB_TOKEN` = GitHub fine-grained 토큰 (이 저장소만, Contents: Read and write)
3. 배포되면 `https://itda-xxxx.onrender.com` 으로 어디서든 접속
- 무료 플랜은 15분간 접속이 없으면 잠들어, 다음 첫 접속이 30~60초 걸림. 기록은 GitHub `records` 브랜치에 있어서 지워지지 않음.
