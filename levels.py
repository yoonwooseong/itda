"""잇다 — 퍼즐 생성기.

격자 전체를 지나는 해밀턴 경로를 만든 뒤(backbite 섞기) 여러 조각으로 잘라
각 조각의 양 끝을 같은 색 점으로 삼는다. 따라서 모든 퍼즐은 반드시 풀 수 있다.
시드가 고정이라 서버를 다시 켜도 같은 레벨이 나온다.
"""
import json
import random

SIZES = [5, 6, 7, 8, 9]
PER_SIZE = 20
SALT = 7919


def _neighbors(n, p):
    r, c = p
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        rr, cc = r + dr, c + dc
        if 0 <= rr < n and 0 <= cc < n:
            yield (rr, cc)


def _adjacent(a, b):
    return abs(a[0] - b[0]) + abs(a[1] - b[1]) == 1


def _hamiltonian(n, rng):
    path = []
    for r in range(n):
        cols = range(n) if r % 2 == 0 else range(n - 1, -1, -1)
        path.extend((r, c) for c in cols)
    for _ in range(n * n * 60):
        if rng.random() < 0.5:
            path.reverse()
        end = path[-1]
        q = rng.choice([x for x in _neighbors(n, end) if x != path[-2]])
        i = path.index(q)
        path[i + 1:] = reversed(path[i + 1:])
    return path


def _cut(path, k, rng):
    L = len(path)
    for _ in range(4000):
        cuts = sorted(rng.sample(range(3, L - 2), k - 1))
        bounds = [0] + cuts + [L]
        segs = [path[bounds[i]:bounds[i + 1]] for i in range(k)]
        if all(len(s) >= 3 and not _adjacent(s[0], s[-1]) for s in segs):
            return segs
    return None


def make_level(n, idx):
    rng = random.Random(n * 100000 + idx * 31 + SALT)
    while True:
        k = max(4, n + rng.choice([-1, 0, 0, 1]))
        segs = _cut(_hamiltonian(n, rng), k, rng)
        if segs:
            break
    rng.shuffle(segs)
    dots = [[s[0][0], s[0][1], s[-1][0], s[-1][1]] for s in segs]
    solution = [[r * n + c for r, c in s] for s in segs]
    return {"id": f"{n}-{idx}", "n": n, "dots": dots}, solution


def generate():
    """(레벨 목록, {레벨id: 정답경로}) 반환. 정답은 서버 테스트용으로만 쓰고 공개하지 않는다."""
    levels, solutions = [], {}
    for n in SIZES:
        for idx in range(1, PER_SIZE + 1):
            lv, sol = make_level(n, idx)
            levels.append(lv)
            solutions[lv["id"]] = sol
    return levels, solutions


def check_solution(level, paths):
    """클라이언트가 보낸 풀이 검증: 색마다 두 점을 잇고, 겹치지 않고, 모든 칸을 채웠는가."""
    n, dots = level["n"], level["dots"]
    if not isinstance(paths, list) or len(paths) != len(dots):
        return False
    seen = set()
    for (r1, c1, r2, c2), p in zip(dots, paths):
        if not isinstance(p, list) or len(p) < 2:
            return False
        for x in p:
            if not isinstance(x, int) or isinstance(x, bool) or not 0 <= x < n * n:
                return False
        if {p[0], p[-1]} != {r1 * n + c1, r2 * n + c2}:
            return False
        for u, v in zip(p, p[1:]):
            if abs(u // n - v // n) + abs(u % n - v % n) != 1:
                return False
        for x in p:
            if x in seen:
                return False
            seen.add(x)
    return len(seen) == n * n


if __name__ == "__main__":
    # docs/levels.json 생성 (GitHub Pages에서 그대로 제공)
    from pathlib import Path
    lv, sol = generate()
    for x in lv:
        assert check_solution(x, sol[x["id"]])
    out = Path(__file__).resolve().parent / "docs" / "levels.json"
    out.write_text(json.dumps({"levels": lv}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{out} 에 {len(lv)}개 레벨 저장")
