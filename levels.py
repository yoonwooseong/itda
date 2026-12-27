"""잇다 — 퍼즐 생성기 v2 (정답 유일 + 난이도 정렬).

1. SAT 솔버로 무작위 경로 배치를 만든다 (같은 색 2×2 덩어리 금지 → 우회로가 적다).
2. '그 정답 말고 다른 정답'이 있으면 두 정답이 갈리는 곳에서 선을 끊어 점을 추가,
   정답이 하나뿐이 될 때까지 반복한다.
3. 사람처럼 푸는 난이도를 잰다:
   - 단위 전파(바로 보이는 강제 수)만으로 안 정해지는 칸 비율
   - '여기 이 색을 놓으면 모순'을 확인하는 한 수 앞 내다보기(probing)가 몇 번 겹쳐 필요한지
   - 그래도 안 풀리면 가정·되돌리기가 필요한 진짜 어려운 퍼즐
4. 크기별로 후보를 많이 만든 뒤 쉬운 것부터 어려운 순으로 PER_SIZE개를 고른다.

실행:  .venv/bin/python levels.py      → docs/levels.json
필요:  pip install python-sat
"""
import json
import random
import sys
from itertools import combinations
from pathlib import Path

VERSION = 2
SIZES = [5, 6, 7, 8, 9, 10, 12]
PER_SIZE = 20
# (시작 색 수, 최대 색 수) — 적은 색에서 시작해 정답이 하나가 될 때까지만 늘린다
COLORS = {5: (4, 6), 6: (5, 7), 7: (6, 8), 8: (7, 10), 9: (8, 11), 10: (9, 12), 12: (11, 14)}
CANDIDATES = {5: 70, 6: 70, 7: 60, 8: 60, 9: 50, 10: 40, 12: 28}
SALT = 20261227


# ---------------- 후보 생성 ----------------
def _neighbors(n, i):
    r, c = divmod(i, n)
    if r > 0: yield i - n
    if r < n - 1: yield i + n
    if c > 0: yield i - 1
    if c < n - 1: yield i + 1


def _adjacent(n, a, b):
    return abs(a // n - b // n) + abs(a % n - b % n) == 1


# ---------------- SAT 인코딩 ----------------
class Encoding:
    def __init__(self, n, dots):
        self.n, self.k = n, len(dots)
        N = n * n
        self.ends = {}
        for ci, (r1, c1, r2, c2) in enumerate(dots):
            self.ends[r1 * n + c1] = ci
            self.ends[r2 * n + c2] = ci
        self.nv = 0
        self.x = [[self._new() for _ in range(self.k)] for _ in range(N)]
        self.edges = []
        self.e = {}
        for a in range(N):
            for b in _neighbors(n, a):
                if a < b:
                    self.e[(a, b)] = self._new()
                    self.edges.append((a, b))
        self.inc = [[] for _ in range(N)]
        for (a, b), v in self.e.items():
            self.inc[a].append(v)
            self.inc[b].append(v)
        self.clauses = []
        self._build()

    def _new(self):
        self.nv += 1
        return self.nv

    def _build(self):
        C = self.clauses
        for i, xs in enumerate(self.x):
            if i in self.ends:
                ci = self.ends[i]
                for c, v in enumerate(xs):
                    C.append([v] if c == ci else [-v])
            else:
                C.append(list(xs))
                for a, b in combinations(xs, 2):
                    C.append([-a, -b])
            es = self.inc[i]
            if i in self.ends:  # 정확히 1개
                C.append(list(es))
                for a, b in combinations(es, 2):
                    C.append([-a, -b])
            else:  # 정확히 2개
                for sub in combinations(es, 3):
                    C.append([-v for v in sub])
                for sub in combinations(es, len(es) - 1):
                    C.append(list(sub))
        for (a, b), v in self.e.items():
            for c in range(self.k):
                C.append([-v, -self.x[a][c], self.x[b][c]])
                C.append([-v, self.x[a][c], -self.x[b][c]])

    def edges_of(self, model_set):
        return [(a, b) for (a, b), v in self.e.items() if v in model_set]

    def cycles(self, used):
        """끝점과 이어지지 않은 고리(사이클) 성분들의 간선 목록."""
        adj = {}
        for a, b in used:
            adj.setdefault(a, []).append(b)
            adj.setdefault(b, []).append(a)
        seen, out = set(), []
        for s in adj:
            if s in seen:
                continue
            comp, stack = [], [s]
            seen.add(s)
            while stack:
                u = stack.pop()
                comp.append(u)
                for w in adj[u]:
                    if w not in seen:
                        seen.add(w)
                        stack.append(w)
            if not any(u in self.ends for u in comp):
                cs = set(comp)
                out.append([(a, b) for a, b in used if a in cs])
        return out


def solution_edges(n, segs):
    out = []
    for s in segs:
        for a, b in zip(s, s[1:]):
            out.append((min(a, b), max(a, b)))
    return out


def _dots(n, segs):
    return [[s[0] // n, s[0] % n, s[-1] // n, s[-1] % n] for s in segs]


def find_alternative(n, segs):
    """주어진 정답과 다른 정답을 찾으면 (칸→색) 반환, 유일하면 None."""
    from pysat.solvers import Solver
    enc = Encoding(n, _dots(n, segs))
    with Solver(name="g4", bootstrap_with=enc.clauses) as s:
        s.add_clause([-enc.e[ed] for ed in solution_edges(n, segs)])
        for _ in range(300):
            if not s.solve():
                return None
            m = set(v for v in s.get_model() if v > 0)
            cyc = enc.cycles(enc.edges_of(m))
            if not cyc:
                color = {}
                for i in range(n * n):
                    for c in range(enc.k):
                        if enc.x[i][c] in m:
                            color[i] = c
                return color
            for c in cyc:
                s.add_clause([-enc.e[ed] for ed in c])
    return {}


def make_unique(n, segs, kmax, rng):
    """다른 정답이 있으면, 두 정답이 갈라지는 칸에서 선을 끊어 점을 추가한다."""
    segs = [list(s) for s in segs]
    while True:
        alt = find_alternative(n, segs)
        if alt is None:
            return segs
        if not alt or len(segs) >= kmax:
            return None
        mine = {x: ci for ci, s in enumerate(segs) for x in s}
        diff = [i for i in range(n * n) if alt.get(i) != mine[i]]
        if not diff:
            return None
        rng.shuffle(diff)
        done = False
        for d in diff[:12]:
            ci = mine[d]
            s = segs[ci]
            j = s.index(d)
            for cut in sorted({j, j + 1, j - 1, j + 2, j - 2}, key=lambda t: abs(t - j - 0.5)):
                a, b = s[:cut], s[cut:]
                if len(a) >= 3 and len(b) >= 3 and not _adjacent(n, a[0], a[-1]) and not _adjacent(n, b[0], b[-1]):
                    segs[ci] = a
                    segs.append(b)
                    done = True
                    break
            if done:
                break
        if not done:
            return None


# ---------------- 난이도 ----------------
def _unit_propagate(clauses, nv):
    val = [0] * (nv + 1)
    changed = True
    while changed:
        changed = False
        for cl in clauses:
            unassigned, sat = None, False
            cnt = 0
            for l in cl:
                v = val[abs(l)]
                if v == 0:
                    cnt += 1
                    unassigned = l
                elif (v > 0) == (l > 0):
                    sat = True
                    break
            if sat:
                continue
            if cnt == 1:
                val[abs(unassigned)] = 1 if unassigned > 0 else -1
                changed = True
    return val


def difficulty(n, dots):
    """(점수, 상세). 점수가 클수록 어렵다."""
    from pysat.solvers import Solver
    enc = Encoding(n, dots)
    N = n * n
    val = _unit_propagate(enc.clauses, enc.nv)

    def unsolved(possible):
        return sum(1 for i in range(N) if len(possible[i]) > 1)

    possible = [set(c for c in range(enc.k) if val[enc.x[i][c]] >= 0) for i in range(N)]
    u0 = unsolved(possible)

    rounds = 0
    with Solver(name="g4", bootstrap_with=enc.clauses) as s:
        while unsolved(possible) and rounds < 30:
            progress = False
            for i in range(N):
                if len(possible[i]) <= 1:
                    continue
                for c in list(possible[i]):
                    ok, _ = s.propagate(assumptions=[enc.x[i][c]])
                    if not ok:
                        s.add_clause([-enc.x[i][c]])
                        possible[i].discard(c)
                        progress = True
            rounds += 1
            if not progress:
                break
    u1 = unsolved(possible)
    score = u0 / N * 10 + rounds * 1.5 + u1 / N * 40
    return score, {"lookahead": u0, "rounds": rounds, "guess": u1}


# ---------------- 조립 ----------------
def gen_cover(n, k, rng, tries=20):
    from pysat.solvers import Solver
    from pysat.card import CardEnc, EncType
    """SAT으로 k색 경로 덮기를 무작위로 찾기 (같은 색 2x2 금지, 끝점 인접 금지)."""
    N = n * n
    nv = [0]
    def new():
        nv[0] += 1; return nv[0]
    x = [[new() for _ in range(k)] for _ in range(N)]
    t = [new() for _ in range(N)]
    e = {}; inc = [[] for _ in range(N)]
    for a in range(N):
        for b in _neighbors(n, a):
            if a < b:
                v = new(); e[(a, b)] = v; inc[a].append(v); inc[b].append(v)
    y = [[new() for _ in range(k)] for _ in range(N)]
    C = []
    for i in range(N):
        C.append(list(x[i]))
        for a, b in combinations(x[i], 2): C.append([-a, -b])
        es = inc[i]
        C.append([-t[i]] + es)
        for a, b in combinations(es, 2): C.append([-t[i], -a, -b])
        for sub in combinations(es, len(es) - 1): C.append([t[i]] + list(sub))
        for sub in combinations(es, 3): C.append([t[i]] + [-v for v in sub])
        for c in range(k):  # y = t ∧ x
            C += [[-y[i][c], t[i]], [-y[i][c], x[i][c]], [y[i][c], -t[i], -x[i][c]]]
    for (a, b), v in e.items():
        for c in range(k):
            C += [[-v, -x[a][c], x[b][c]], [-v, x[a][c], -x[b][c]]]
            C.append([-y[a][c], -y[b][c]])
    for r in range(n - 1):
        for cc in range(n - 1):
            blk = [r * n + cc, r * n + cc + 1, (r + 1) * n + cc, (r + 1) * n + cc + 1]
            for c in range(k):
                C.append([-x[i][c] for i in blk])
    for c in range(k):
        card = CardEnc.equals(lits=[y[i][c] for i in range(N)], bound=2, top_id=nv[0], encoding=EncType.seqcounter)
        nv[0] = max(nv[0], card.nv); C += card.clauses
    # 대칭 깨기: 색 c의 첫 칸 순서는 신경 안 씀(무작위성 위해 생략)
    with Solver(name="g4", bootstrap_with=C) as s:
        for attempt in range(tries):
            phases = [v if rng.random() < 0.5 else -v for v in range(1, nv[0] + 1)]
            # 무작위 씨앗: 몇 칸 색을 미리 고정
            assum = []
            cells = rng.sample(range(N), k)
            for c, i in enumerate(cells): assum.append(x[i][c])
            s.set_phases(phases)
            for _ in range(50):
                s.conf_budget(300000)
                r = s.solve_limited(assumptions=assum)
                if not r: break
                m = set(v for v in s.get_model() if v > 0)
                used = [ed for ed, v in e.items() if v in m]
                ends = [i for i in range(N) if t[i] in m]
                # 경로 추출 + 사이클 검사
                adj = {}
                for a, b in used:
                    adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
                seen = set(); segs = []
                for s0 in ends:
                    if s0 in seen: continue
                    path = [s0]; seen.add(s0); prev = None; cur = s0
                    while True:
                        nxt = [w for w in adj.get(cur, []) if w != prev]
                        if not nxt: break
                        prev, cur = cur, nxt[0]; path.append(cur); seen.add(cur)
                    segs.append(path)
                if len(seen) == N:
                    return segs
                rest = set(range(N)) - seen   # 사이클 막기
                cyc = [ed for ed in used if ed[0] in rest]
                s.add_clause([-e[ed] for ed in cyc])
    return None


def candidates(n, count, rng):
    k0, kmax = COLORS[n]
    out, tries = [], 0
    while len(out) < count and tries < count * 6:
        tries += 1
        segs = gen_cover(n, rng.randint(k0, k0 + 1), rng)
        if not segs:
            continue
        segs = make_unique(n, segs, kmax, rng)
        if segs:
            out.append((_dots(n, segs), segs))
    return out, tries


CACHE = Path(__file__).resolve().parent / ".cache"


def shard(n, sid, count):
    """크기 n 후보를 count개 만들어 .cache/{n}-{sid}.jsonl 에 하나씩 바로 저장 (중단해도 이어서 가능)."""
    import time
    CACHE.mkdir(exist_ok=True)
    f = CACHE / f"{n}-{sid}.jsonl"
    have = sum(1 for _ in f.open()) if f.exists() else 0
    k0, kmax = COLORS[n]
    attempt = 0
    while have < count:
        attempt += 1
        rng = random.Random(f"{SALT}-{n}-{sid}-{have}-{attempt}")
        t = time.time()
        segs = gen_cover(n, rng.randint(k0, k0 + 1), rng)
        if not segs:
            continue
        segs = make_unique(n, segs, kmax, rng)
        if not segs:
            continue
        dots = _dots(n, segs)
        sc, info = difficulty(n, dots)
        with f.open("a") as out:
            out.write(json.dumps({"dots": dots, "segs": segs, "d": sc, "info": info}) + "\n")
        have += 1
        print(f"{n}×{n}#{sid}: {have}/{count}  색 {len(dots)}  난이도 {sc:.1f}  {time.time() - t:.0f}초", flush=True)


def assemble():
    levels, solutions = [], {}
    for n in SIZES:
        scored, seen = [], set()
        for f in sorted(CACHE.glob(f"{n}-*.jsonl")):
            for line in f.open():
                c = json.loads(line)
                key = json.dumps(sorted(map(tuple, c["dots"])))
                if key not in seen:
                    seen.add(key)
                    scored.append(c)
        if len(scored) < PER_SIZE:  # 아직 생성 중인 크기는 다 모일 때까지 제외
            continue
        scored.sort(key=lambda c: c["d"])
        m = len(scored)
        # 쉬운 것~어려운 것을 고르게, 어려운 쪽에 비중
        picks = sorted({min(m - 1, int(m * (0.25 + 0.75 * (i / max(1, PER_SIZE - 1)) ** 0.8))) for i in range(PER_SIZE)})
        for j in range(m - 1, -1, -1):
            if len(picks) >= min(PER_SIZE, m):
                break
            if j not in picks:
                picks.append(j)
        picks.sort()
        chosen = [scored[j] for j in picks]
        rng = random.Random(SALT * 31 + n)
        for idx, c in enumerate(chosen, 1):
            order = list(range(len(c["dots"])))
            rng.shuffle(order)
            lid = f"{n}-{idx}"
            levels.append({"id": lid, "n": n, "dots": [c["dots"][o] for o in order], "d": round(c["d"], 1),
                           "s": [c["segs"][o] for o in order]})  # s: 정답 경로 (힌트·정답 보기용)
            solutions[lid] = [c["segs"][o] for o in order]
        g = sum(1 for c in chosen if c["info"]["guess"])
        print(f"{n}×{n}: 후보 {m}개 → {len(chosen)}개 (난이도 {chosen[0]['d']:.1f}~{chosen[-1]['d']:.1f}, 가정 필요 {g}개)")
    return levels, solutions


def check_solution(level, paths):
    n, dots = level["n"], level["dots"]
    if not isinstance(paths, list) or len(paths) != len(dots):
        return False
    seen = set()
    for (r1, c1, r2, c2), p in zip(dots, paths):
        if len(p) < 2 or {p[0], p[-1]} != {r1 * n + c1, r2 * n + c2}:
            return False
        for u, v in zip(p, p[1:]):
            if not _adjacent(n, u, v):
                return False
        for x in p:
            if x in seen:
                return False
            seen.add(x)
    return len(seen) == n * n


if __name__ == "__main__":
    # .venv/bin/python levels.py shard <크기> <샤드번호> <개수>   후보 생성 (병렬로 여러 개 실행 가능)
    # .venv/bin/python levels.py assemble                     docs/levels.json 조립
    if len(sys.argv) >= 2 and sys.argv[1] == "shard":
        shard(int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]))
        sys.exit()
    lv, sol = assemble()
    for x in lv:
        assert check_solution(x, sol[x["id"]])
    out = Path(__file__).resolve().parent / "docs" / "levels.json"
    out.write_text(json.dumps({"version": VERSION, "levels": lv}, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    print(f"{out} 에 {len(lv)}개 레벨 저장")
