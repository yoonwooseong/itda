# 잇다 — 선 잇기 퍼즐

같은 색 점을 선으로 잇고 모든 칸을 채우는 웹 퍼즐. 아이폰 사파리에 맞춤.

**플레이:** https://yoonwooseong.github.io/itda/ (사파리 → 공유 → 홈 화면에 추가 권장)

## 기록
- 기본: 이 기기 브라우저(localStorage)에 저장. 다시 접속해도 유지.
  - 사파리는 7일간 방문 안 한 사이트 데이터를 지울 수 있음 → 홈 화면에 추가하거나 동기화 사용.
- GitHub 동기화(선택): 기록 · 동기화 → GitHub 동기화에 Fine-grained 토큰(이 저장소만, Contents: Read and write)을 한 번 넣으면
  클리어할 때마다 `records` 브랜치의 `records.json`에 커밋. 다른 기기에서도 같은 토큰으로 불러와 합쳐짐.
  토큰은 그 기기 브라우저에만 저장되고 api.github.com 으로만 전송됨.

## 구성
- `docs/` GitHub Pages로 배포되는 정적 사이트 (index.html, style.css, app.js, levels.json)
- `levels.py` 퍼즐 생성기 v2: SAT 솔버(python-sat)로 정답이 하나뿐인 퍼즐만 만들고 난이도순 정렬
  - `.venv/bin/python levels.py shard <크기> <번호> <개수>` 후보 생성(병렬 가능) → `.venv/bin/python levels.py` 로 docs/levels.json 조립
- 로컬 실행: `python3 -m http.server -d docs 8080`
