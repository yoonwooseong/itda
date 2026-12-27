'use strict';
/* 잇다 (Itda) — CrazyGames 빌드. 원본(docs/)과 별개. */

const PALETTE = ['#e4572e', '#2a9d8f', '#e9b44c', '#3d5a98', '#9c6ade', '#6a994e',
  '#f28aa8', '#8c5a3c', '#48b5d9', '#c03a7a', '#3b3b3b', '#a3c14a', '#ff9f1c', '#7d8597'];

const $ = (s) => document.querySelector(s);
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const fmt = (ms) => (ms / 1000).toFixed(1);
const starCount = (d) => (d == null || d <= 0 ? 1 : d < 8 ? 2 : d < 11 ? 3 : d < 20 ? 4 : 5);
const stars = (d) => '★'.repeat(starCount(d)) + '☆'.repeat(5 - starCount(d));

/* ---------- 다국어 (영어 기본) ---------- */
const TEXT = {
  en: {
    time: 'Time', moves: 'Moves', filled: 'Filled', hint: 'Hint', solution: 'Solution', restart: 'Restart',
    levels: 'Levels', prev: '◀ Prev', next: 'Next ▶', chooseLevel: 'Choose a level', solved: 'Solved!',
    best: 'Best', nextLevel: 'Next level', cleared: (a, b) => `Cleared ${a} / ${b}`,
    howto: 'Drag to connect dots of the same color. Fill every cell!',
    allLinkedNotFull: 'All connected! Now fill every empty cell too.',
    hintUsed: (n) => `Hint used: ${n}. This clear is marked as "with hints".`,
    solutionConfirm: 'Tap again to show the solution (this round won\'t be recorded).',
    solutionShown: 'Here is the solution. Press Restart to try again.',
    sure: 'Sure?', adUnavailable: 'No ad available right now. Please try again later.',
    alreadySolution: 'You are viewing the solution.', withHints: (n) => `Solved with ${n} hint(s)`,
    newBest: 'New best time!', sec: 's',
  },
  ko: {
    time: '시간', moves: '획', filled: '채움', hint: '힌트', solution: '정답', restart: '다시',
    levels: '레벨', prev: '◀ 이전', next: '다음 ▶', chooseLevel: '레벨 선택', solved: '완성!',
    best: '최고', nextLevel: '다음 레벨', cleared: (a, b) => `클리어 ${a} / ${b}`,
    howto: '같은 색 점을 드래그로 잇고, 모든 칸을 채우세요!',
    allLinkedNotFull: '다 이었어요! 빈 칸도 모두 채워야 해요.',
    hintUsed: (n) => `힌트 ${n}개 사용 · '힌트 사용'으로 기록돼요.`,
    solutionConfirm: '한 번 더 누르면 정답을 보여줘요 (이번 판은 기록되지 않아요).',
    solutionShown: '정답이에요. "다시"를 누르면 처음부터 풀 수 있어요.',
    sure: '정말?', adUnavailable: '지금은 광고를 볼 수 없어요. 잠시 후 다시 시도해 주세요.',
    alreadySolution: '정답을 보고 있어요.', withHints: (n) => `힌트 ${n}개 사용`,
    newBest: '최고 기록!', sec: '초',
  },
};
let T = TEXT.en;
function applyTexts() {
  document.querySelectorAll('[data-t]').forEach((e) => { const v = T[e.dataset.t]; if (typeof v === 'string') e.textContent = v; });
}

/* ---------- CrazyGames SDK ---------- */
const CG = { ok: false, playing: false };
const sdk = () => window.CrazyGames && window.CrazyGames.SDK;
async function initSdk() {
  try {
    if (!sdk()) return;
    await sdk().init();
    CG.ok = sdk().environment === 'crazygames' || sdk().environment === 'local';
  } catch (e) { CG.ok = false; }
}
function cgCall(fn) { if (!CG.ok) return; try { fn(sdk()); } catch (e) { /* 무시 */ } }
function gameplayStart() { if (CG.playing) return; CG.playing = true; cgCall((s) => s.game.gameplayStart()); }
function gameplayStop() { if (!CG.playing) return; CG.playing = false; cgCall((s) => s.game.gameplayStop()); }

// 보상형 광고: 끝까지 보면 onReward. 플랫폼이 광고를 꺼둔 상태(adsDisabled)면 그냥 지급.
function rewardedAd(onReward) {
  if (!CG.ok) { onReward(); return; }
  let done = false;
  const finish = (reward) => {
    if (done) return; done = true;
    Music.setAd(false);
    resumeTimer();
    if (G && !G.done) gameplayStart();
    if (reward) onReward();
  };
  try {
    sdk().ad.requestAd('rewarded', {
      adStarted: () => { Music.setAd(true); pauseTimer(); gameplayStop(); },
      adFinished: () => finish(true),
      adError: (err) => {
        const code = err && err.code;
        finish(code === 'adsDisabled');
        if (code !== 'adsDisabled') toast(T.adUnavailable);
      },
    });
  } catch (e) { finish(false); toast(T.adUnavailable); }
}
// 레벨 사이 광고 (플랫폼이 빈도 제한: 3분에 1번)
function midgameAd(then) {
  if (!CG.ok) { then(); return; }
  let done = false;
  const finish = () => { if (!done) { done = true; Music.setAd(false); then(); } };
  try {
    sdk().ad.requestAd('midgame', { adStarted: () => Music.setAd(true), adFinished: finish, adError: finish });
  } catch (e) { finish(); }
}

/* ---------- 배경음악 (Calm Track by pmiller, CC0) ---------- */
// 첫 터치 때 시작(브라우저 자동재생 제한). 끊김 없는 반복을 위해 Web Audio 사용.
const Music = {
  VOL: 0.35, ctx: null, gain: null, src: null, buf: null, loading: false,
  userOn: true, sdkMute: false, adMute: false, hidden: false,
  wanted() { return this.userOn && !this.sdkMute && !this.adMute && !this.hidden; },
  unlock() {
    if (!this.userOn || this.sdkMute) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume().catch(() => {});
    this.load();
  },
  async load() {
    if (this.buf || this.loading) return;
    this.loading = true;
    try {
      const ogg = new Audio().canPlayType('audio/ogg; codecs="vorbis"');
      const res = await fetch(ogg ? 'audio/bgm.ogg' : 'audio/bgm.m4a');
      const ab = await res.arrayBuffer();
      this.buf = await new Promise((ok, no) => this.ctx.decodeAudioData(ab, ok, no));
    } catch (e) { /* 음악 없이 진행 */ }
    this.loading = false;
    this.apply();
  },
  apply() {
    const btn = $('#musicBtn');
    if (btn) btn.classList.toggle('off', !this.userOn || this.sdkMute);
    if (!this.ctx) return;
    const on = this.wanted();
    if (on && this.buf && !this.src) {
      this.src = this.ctx.createBufferSource();
      this.src.buffer = this.buf;
      this.src.loop = true;
      this.src.connect(this.gain);
      this.src.start();
    }
    const now = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(this.gain.gain.value, now);
    this.gain.gain.linearRampToValueAtTime(on ? this.VOL : 0, now + (on ? 1.2 : 0.25));
    if (this.hidden) this.ctx.suspend().catch(() => {});
    else if (on) this.ctx.resume().catch(() => {});
  },
  toggle() {
    this.userOn = !this.userOn;
    store.set('music', this.userOn);
    if (this.userOn) this.unlock();
    this.apply();
  },
  setAd(v) { this.adMute = v; this.apply(); },
  readSdk() {
    try {
      const st = sdk().game.settings;
      if (st) this.sdkMute = !!st.muteAudio;
      sdk().game.addSettingsChangeListener((ns) => { this.sdkMute = !!(ns && ns.muteAudio); this.apply(); });
    } catch (e) { /* */ }
  },
};
document.addEventListener('pointerdown', () => Music.unlock(), true);
document.addEventListener('visibilitychange', () => { Music.hidden = document.hidden; Music.apply(); });

/* ---------- 저장 (CrazyGames Data 모듈 → 안 되면 localStorage) ---------- */
const store = {
  backend() {
    if (CG.ok) { try { if (sdk().data) return sdk().data; } catch (e) { /* */ } }
    return window.localStorage;
  },
  get(k, d) { try { const v = this.backend().getItem('itda.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { this.backend().setItem('itda.' + k, JSON.stringify(v)); } catch { /* 용량 초과 등 */ } },
};

let LEVELS = [];
let SIZES = [];
let progress = {};
let currentSize = 5;
let sessionClears = 0;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 2600);
}

/* ---------- 게임 상태 ---------- */
let G = null;
const canvas = $('#board');
const ctx = canvas.getContext('2d');
let boardPx = 300;
let dpr = 1;
let rafId = 0;

function startLevel(level) {
  const n = level.n;
  const ends = new Map();
  const pairs = level.dots.map(([r1, c1, r2, c2], ci) => {
    const a = r1 * n + c1, b = r2 * n + c2;
    ends.set(a, ci); ends.set(b, ci);
    return [a, b];
  });
  cancelAnimationFrame(rafId);
  G = {
    level, n, k: pairs.length, ends, pairs,
    paths: pairs.map(() => []),
    active: -1, base: null, pointer: null, lastColor: -1,
    strokes: 0, startAt: 0, elapsed: 0, pausedAt: 0, done: false, hints: 0, revealed: false, answerArmed: false,
  };
  currentSize = n;
  store.set('last', level.id);
  $('#levelTitle').textContent = `${n}×${n} · ${level.id.split('-')[1]}`;
  $('#levelStars').textContent = stars(level.d);
  $('#answerBtn').textContent = T.solution;
  $('#prevBtn').disabled = level.index === 0;
  $('#nextBtn').disabled = level.index === LEVELS.length - 1;
  const p = progress[level.id];
  $('#hint').textContent = p ? `${T.best} ${fmt(p.timeMs)}${T.sec}${p.hints ? ' *' : ''}` : T.howto;
  resize();
  updateHud();
  gameplayStart();
}

function resize() {
  if (!G) return;
  const W = window.innerWidth, H = window.innerHeight;
  const portrait = H >= W;
  const size = portrait ? Math.min(W - 20, H - 210) : Math.min(H - 24, W - 300);
  boardPx = Math.floor(Math.max(160, Math.min(size, 900)));
  dpr = window.devicePixelRatio || 1;
  canvas.style.width = canvas.style.height = boardPx + 'px';
  canvas.width = canvas.height = Math.round(boardPx * dpr);
  draw();
}
window.addEventListener('resize', resize);

const isComplete = (c) => {
  const p = G.paths[c];
  if (p.length < 2) return false;
  const [a, b] = G.pairs[c];
  const s = p[0], e = p[p.length - 1];
  return (s === a && e === b) || (s === b && e === a);
};
function filledCount() { return G.paths.reduce((sum, p) => sum + p.length, 0); }
function elapsedNow() {
  if (G.done) return G.elapsed;
  if (!G.startAt) return 0;
  return (G.pausedAt || performance.now()) - G.startAt;
}
function pauseTimer() { if (G && G.startAt && !G.pausedAt) G.pausedAt = performance.now(); }
function resumeTimer() { if (G && G.pausedAt) { G.startAt += performance.now() - G.pausedAt; G.pausedAt = 0; if (!G.done) tick(); } }

function updateHud() {
  $('#filled').textContent = Math.floor((filledCount() / (G.n * G.n)) * 100) + '%';
  $('#strokes').textContent = G.strokes;
  $('#timer').textContent = fmt(elapsedNow());
}
function tick() {
  cancelAnimationFrame(rafId);
  if (!G || G.done || !G.startAt) return;
  $('#timer').textContent = fmt(elapsedNow());
  rafId = requestAnimationFrame(tick);
}

/* ---------- 입력 ---------- */
function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width };
}
function cellAt(pos) {
  const s = pos.w / G.n;
  const c = Math.floor(pos.x / s), r = Math.floor(pos.y / s);
  if (r < 0 || c < 0 || r >= G.n || c >= G.n) return -1;
  return r * G.n + c;
}
function stepToward(a, b) {
  const n = G.n;
  const ra = (a / n) | 0, ca = a % n, rb = (b / n) | 0, cb = b % n;
  if (ra !== rb && Math.abs(rb - ra) >= Math.abs(cb - ca)) return (ra + Math.sign(rb - ra)) * n + ca;
  return ra * n + (ca + Math.sign(cb - ca));
}

canvas.addEventListener('pointerdown', (e) => {
  if (!G || G.done) return;
  const pos = pointerPos(e);
  const cell = cellAt(pos);
  if (cell < 0) return;
  let c = -1;
  if (G.ends.has(cell)) {
    c = G.ends.get(cell);
    G.paths[c] = [cell];
  } else {
    for (let k = 0; k < G.k; k++) {
      const j = G.paths[k].indexOf(cell);
      if (j >= 0) { c = k; G.paths[k] = G.paths[k].slice(0, j + 1); break; }
    }
  }
  if (c < 0) return;
  e.preventDefault();
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 일부 환경에서 실패해도 진행 */ }
  G.active = c;
  G.base = G.paths.map((p) => p.slice());
  G.pointer = pos;
  if (c !== G.lastColor) { G.strokes++; G.lastColor = c; }
  if (!G.startAt) { G.startAt = performance.now(); tick(); }
  applyCuts(); draw(); updateHud();
});

canvas.addEventListener('pointermove', (e) => {
  if (!G || G.active < 0) return;
  e.preventDefault();
  const pos = pointerPos(e);
  G.pointer = pos;
  const target = cellAt(pos);
  if (target >= 0) {
    const own = G.paths[G.active];
    const j = own.indexOf(target);
    if (j >= 0) {
      own.length = j + 1;
    } else {
      for (let guard = 0; guard < 40; guard++) {
        const p = G.paths[G.active];
        const head = p[p.length - 1];
        if (head === target || !tryStep(stepToward(head, target))) break;
      }
    }
    applyCuts();
    updateHud();
  }
  draw();
});

function endDrag() {
  if (!G || G.active < 0) return;
  G.active = -1; G.base = null; G.pointer = null;
  draw(); updateHud(); checkWin();
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

function tryStep(y) {
  const c = G.active, p = G.paths[c];
  const j = p.indexOf(y);
  if (j >= 0) { p.length = j + 1; return true; }
  if (isComplete(c)) return false;
  if (G.ends.has(y)) {
    if (G.ends.get(y) !== c || y === p[0]) return false;
    p.push(y);
    return true;
  }
  p.push(y);
  return true;
}

// 그리는 선이 다른 색 선을 지나가면 그 선을 끊는다. 드래그 중에 되돌아가면 원래대로 복구된다.
function applyCuts() {
  const c = G.active;
  const set = new Set(G.paths[c]);
  for (let d = 0; d < G.k; d++) {
    if (d === c) continue;
    const b = G.base[d];
    const j = b.findIndex((i) => set.has(i));
    G.paths[d] = j < 0 ? b.slice() : b.slice(0, j);
  }
}

/* ---------- 그리기 ---------- */
function hexA(hex, a) {
  const v = parseInt(hex.slice(1), 16);
  return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`;
}
function draw() {
  if (!G) return;
  const n = G.n, W = boardPx, s = W / n;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, W, W, 16);
  ctx.clip();
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(0, 0, W, W);

  G.paths.forEach((p, c) => {
    ctx.fillStyle = hexA(PALETTE[c], isComplete(c) ? 0.2 : 0.1);
    p.forEach((i) => ctx.fillRect((i % n) * s, ((i / n) | 0) * s, s, s));
  });

  ctx.strokeStyle = 'rgba(90,70,40,.13)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  for (let i = 1; i < n; i++) {
    ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, W); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(W, i * s); ctx.stroke();
  }
  ctx.setLineDash([]);

  const ctr = (i) => [(i % n) * s + s / 2, ((i / n) | 0) * s + s / 2];
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  G.paths.forEach((p, c) => {
    if (p.length < 2) return;
    ctx.strokeStyle = PALETTE[c];
    ctx.lineWidth = s * 0.3;
    ctx.beginPath();
    p.forEach((i, k) => { const [x, y] = ctr(i); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  });

  G.pairs.forEach(([a, b], c) => {
    const done = isComplete(c);
    [a, b].forEach((i) => {
      const [x, y] = ctr(i);
      ctx.fillStyle = PALETTE[c];
      ctx.beginPath(); ctx.arc(x, y, s * 0.33, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = done ? '#fffaf0' : hexA('#fffaf0', 0.45);
      ctx.beginPath(); ctx.arc(x, y, s * (done ? 0.11 : 0.13), 0, Math.PI * 2); ctx.fill();
    });
  });

  if (G.active >= 0 && G.pointer) {
    ctx.fillStyle = hexA(PALETTE[G.active], 0.18);
    ctx.beginPath(); ctx.arc(G.pointer.x, G.pointer.y, s * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}



/* ---------- 클리어 ---------- */
const better = (a, b) => {
  const ha = a.hints ? 1 : 0, hb = b.hints ? 1 : 0;
  if (ha !== hb) return ha < hb;
  return a.timeMs < b.timeMs || (a.timeMs === b.timeMs && a.strokes < b.strokes);
};

function checkWin() {
  if (G.revealed) return;
  const allLinked = G.pairs.every((_, c) => isComplete(c));
  const full = filledCount() === G.n * G.n;
  if (allLinked && !full) { $('#hint').textContent = T.allLinkedNotFull; return; }
  if (!allLinked || !full) return;
  G.elapsed = Math.max(300, Math.round(elapsedNow()));  // done 표시 전에 계산해야 함
  G.done = true;
  cancelAnimationFrame(rafId);
  updateHud();
  gameplayStop();

  const rec = { timeMs: G.elapsed, strokes: G.strokes, ...(G.hints ? { hints: G.hints } : {}) };
  const prev = progress[G.level.id];
  const isBest = !prev || better(rec, prev);
  if (isBest) progress[G.level.id] = rec;
  store.set('progress', progress);
  sessionClears++;

  const total = LEVELS.length;
  cgCall((s) => s.game.reportGameCompletedPercentage(Math.round((Object.keys(progress).length / total) * 100)));
  if (!G.hints && starCount(G.level.d) >= 4) cgCall((s) => s.game.happytime());

  $('#winTime').textContent = fmt(rec.timeMs) + T.sec;
  $('#winStrokes').textContent = rec.strokes;
  const best = progress[G.level.id];
  $('#winBest').textContent = fmt(best.timeMs) + T.sec + (best.hints ? '*' : '');
  $('#winNote').textContent = G.hints ? T.withHints(G.hints) : isBest && prev ? T.newBest : '';
  $('#winNextBtn').classList.toggle('hidden', G.level.index === LEVELS.length - 1);

  // 레벨 끝: 처음 몇 판은 광고 없이, 힌트(보상형 광고)를 쓴 판도 제외
  const showWin = () => setTimeout(() => $('#winModal').classList.remove('hidden'), 200);
  if (sessionClears >= 3 && !G.hints) midgameAd(showWin);
  else showWin();
}

$('#winNextBtn').onclick = () => { $('#winModal').classList.add('hidden'); startLevel(LEVELS[G.level.index + 1]); };
$('#winLevelsBtn').onclick = () => { $('#winModal').classList.add('hidden'); openLevels(); };

/* ---------- 힌트 · 정답 ---------- */
function sameAsAnswer(c) {
  const p = G.paths[c], q = G.level.s[c];
  if (p.length !== q.length) return false;
  return p.every((v, i) => v === q[i]) || p.every((v, i) => v === q[q.length - 1 - i]);
}
function giveHint() {
  if (!G || G.done) return;
  const todo = [...Array(G.k).keys()].filter((c) => !sameAsAnswer(c));
  if (!todo.length) return;
  const c = todo[Math.floor(Math.random() * todo.length)];
  const sol = G.level.s[c];
  G.paths[c] = sol.slice();
  const set = new Set(sol);
  for (let d = 0; d < G.k; d++) {
    if (d === c) continue;
    const j = G.paths[d].findIndex((i) => set.has(i));
    if (j >= 0) G.paths[d] = G.paths[d].slice(0, j);
  }
  G.hints++;
  if (!G.startAt) { G.startAt = performance.now(); tick(); }
  $('#hint').textContent = T.hintUsed(G.hints);
  draw(); updateHud(); checkWin();
}
$('#hintBtn').onclick = () => {
  if (!G) return;
  if (G.done) { if (G.revealed) $('#hint').textContent = T.alreadySolution; return; }
  rewardedAd(giveHint);
};
$('#answerBtn').onclick = () => {
  if (!G || G.revealed) return;
  if (!G.answerArmed) {
    G.answerArmed = true;
    $('#answerBtn').textContent = T.sure;
    $('#hint').textContent = T.solutionConfirm;
    setTimeout(() => { if (G && !G.revealed) { G.answerArmed = false; $('#answerBtn').textContent = T.solution; } }, 3000);
    return;
  }
  G.revealed = true; G.done = true;
  G.paths = G.level.s.map((p) => p.slice());
  cancelAnimationFrame(rafId);
  gameplayStop();
  $('#answerBtn').textContent = T.solution;
  $('#hint').textContent = T.solutionShown;
  draw(); updateHud();
};
$('#resetBtn').onclick = () => G && startLevel(G.level);
$('#prevBtn').onclick = () => G && G.level.index > 0 && startLevel(LEVELS[G.level.index - 1]);
$('#nextBtn').onclick = () => G && G.level.index < LEVELS.length - 1 && startLevel(LEVELS[G.level.index + 1]);

/* ---------- 레벨 선택 ---------- */
function openLevels() {
  gameplayStop();
  pauseTimer();
  renderLevels();
  $('#levelsModal').classList.remove('hidden');
}
function closeLevels() {
  $('#levelsModal').classList.add('hidden');
  if (G && !G.done) { resumeTimer(); gameplayStart(); }
}
$('#levelsBtn').onclick = openLevels;
$('#levelsClose').onclick = closeLevels;
$('#levelsModal').addEventListener('pointerdown', (e) => { if (e.target.id === 'levelsModal') closeLevels(); });

function renderLevels() {
  $('#clearStat').textContent = T.cleared(Object.keys(progress).length, LEVELS.length);
  const tabs = $('#sizeTabs');
  tabs.replaceChildren();
  SIZES.forEach((n) => {
    const done = LEVELS.filter((l) => l.n === n && progress[l.id]).length;
    const b = el('button', n === currentSize ? 'on' : '', `${n}×${n}`);
    b.title = `${done}/20`;
    b.onclick = () => { currentSize = n; renderLevels(); };
    tabs.append(b);
  });
  const grid = $('#levelGrid');
  grid.replaceChildren();
  LEVELS.filter((l) => l.n === currentSize).forEach((l) => {
    const p = progress[l.id];
    const cls = [p ? (p.hints ? 'done hinted' : 'done') : '', G && G.level.id === l.id ? 'current' : ''].join(' ').trim();
    const b = el('button', cls);
    b.append(document.createTextNode(l.id.split('-')[1]));
    b.append(el('small', null, p ? fmt(p.timeMs) + T.sec : '★' + starCount(l.d)));
    b.onclick = () => { $('#levelsModal').classList.add('hidden'); startLevel(l); };
    grid.append(b);
  });
}

/* ---------- 시작 ---------- */
(async function boot() {
  cgCall(() => {});
  await initSdk();
  cgCall((s) => s.game.loadingStart());
  let locale = navigator.language || 'en';
  try { const si = sdk() && sdk().user && sdk().user.systemInfo; if (si && si.locale) locale = si.locale; } catch (e) { /* */ }
  T = /^ko/i.test(locale) ? TEXT.ko : TEXT.en;
  document.documentElement.lang = T === TEXT.ko ? 'ko' : 'en';
  applyTexts();

  const data = await (await fetch('levels.json', { cache: 'no-cache' })).json();
  LEVELS = data.levels;
  LEVELS.forEach((l, i) => { l.index = i; });
  SIZES = [...new Set(LEVELS.map((l) => l.n))];
  progress = store.get('progress', {}) || {};
  Music.userOn = store.get('music', true) !== false;
  if (CG.ok) Music.readSdk();
  Music.apply();
  $('#musicBtn').onclick = () => Music.toggle();

  cgCall((s) => s.game.loadingStop());
  $('#loading').classList.add('hidden');
  $('#game').classList.remove('hidden');
  // 바로 게임 시작: 마지막으로 하던 레벨, 이미 깼으면 다음 안 깬 레벨
  const last = LEVELS.find((l) => l.id === store.get('last', ''));
  const next = last && !progress[last.id] ? last
    : LEVELS.find((l) => !progress[l.id] && (!last || l.index > last.index)) || LEVELS.find((l) => !progress[l.id]) || LEVELS[0];
  startLevel(next);
})();
