'use strict';

const PALETTE = ['#e4572e', '#2a9d8f', '#e9b44c', '#3d5a98', '#9c6ade', '#6a994e',
  '#f28aa8', '#8c5a3c', '#48b5d9', '#c03a7a', '#3b3b3b', '#a3c14a', '#ff9f1c', '#7d8597'];
let SIZES = [];
let LEVEL_VERSION = 1;
const GH = { owner: 'yoonwooseong', repo: 'itda', branch: 'records', path: 'records.json' };

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('itda.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('itda.' + k, JSON.stringify(v)); },
  del(k) { localStorage.removeItem('itda.' + k); },
};
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const fmt = (ms) => (ms / 1000).toFixed(1);
// levels.py 난이도 점수 → 별 1~5개
const stars = (d) => { const s = d == null ? 1 : d <= 0 ? 1 : d < 8 ? 2 : d < 11 ? 3 : d < 20 ? 4 : 5; return '★'.repeat(s) + '☆'.repeat(5 - s); };
const when = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

let LEVELS = [];
// progress: { 레벨id: {timeMs, strokes, at} } — 레벨별 최고 기록
// history:  [{id, level, timeMs, strokes, at}] — 모든 클리어 기록
let progress = store.get('progress', {});
let history = store.get('history', []);
let currentSize = store.get('size', 5);
if (typeof history.length !== 'number') history = [];
if (!navigator.storage || !navigator.storage.persist) { /* 미지원 */ } else { navigator.storage.persist().catch(() => {}); }

/* ---------- 개인용 배경음악 (비밀번호로 잠근 음원, 기기 안에서만 해제) ---------- */
// docs/bgm/*.bin = [IV 12바이트][AES-256-GCM], 키 = PBKDF2-SHA256(비밀번호). tools/encrypt_bgm.py 참고.
const BGM_DEBUG = /debug/.test(location.search);
const SILENT_MP3 = 'data:audio/mpeg;base64,SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYxLjcuMTAwAAAAAAAAAAAAAAD/+0DAAAAAAAAAAAAAAAAAAAAAAABJbmZvAAAADwAAAA0AAAYEAC8vLy8vLy9AQEBAQEBAQFJSUlJSUlJSY2NjY2NjY3V1dXV1dXV1hoaGhoaGhoaXl5eXl5eXqampqampqam6urq6urq6usvLy8vLy8vd3d3d3d3d3e7u7u7u7u7u/////////wAAAABMYXZjNjEuMTkAAAAAAAAAAAAAAAAkBJIAAAAAAAAGBFjYbLcAAAAAAP/7EMQAA8AAAaQAAAAgAAA0gAAABExBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBV//sSxCmDwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBV//sQxFODwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFX/+xLEfQPAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFX/+xDEpwPAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVf/7EsTQg8AAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVf/7EMTWA8AAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBV//sSxNWDwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxNYDwAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xLE1YPAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xDE1gPAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EsTVg8AAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EMTWA8AAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';
const hexToBytes = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));
const BGM = {
  man: null, key: null, curFile: null, mode: null, playIdx: 0, playStarted: false,
  userOn: store.get('bgmOn', true) !== false, hidden: false,
  async loadManifest() {
    try { this.man = await (await fetch('bgm/manifest.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch { this.man = null; }
    return this.man;
  },
  async deriveKey(pin) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(this.man.salt), iterations: this.man.iter },
      base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  },
  async open(data, key = this.key) {
    const b = data instanceof Uint8Array ? data : new Uint8Array(data);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
  },
  async tryPin(pin) {
    const key = await this.deriveKey(pin);
    try { await this.open(hexToBytes(this.man.check), key); } catch { return false; }
    this.key = key;
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
    store.set('bgmKey', { salt: this.man.salt, k: [...raw].map((x) => x.toString(16).padStart(2, '0')).join('') });
    return true;
  },
  async restoreKey() {
    const saved = store.get('bgmKey', null);
    if (!saved || saved.salt !== this.man.salt) return false;
    try {
      this.key = await crypto.subtle.importKey('raw', hexToBytes(saved.k), 'AES-GCM', false, ['decrypt']);
      await this.open(hexToBytes(this.man.check));
      return true;
    } catch { this.key = null; store.del('bgmKey'); return false; }
  },
  // 재생은 <audio> 요소로 한다: iOS에서 가장 안정적이고 무음 스위치와 무관하다.
  el: null, urls: {}, ready: {}, unlocked: false, log: [],
  note(t) {
    this.log.push(t); if (this.log.length > 5) this.log.shift();
    if (BGM_DEBUG) $('#syncNote').textContent = 'BGM: ' + this.log.join(' · ');
  },
  fileFor(mode) {
    if (!this.man || !mode) return null;
    const list = this.man.play;
    return mode === 'lobby' ? this.man.lobby : mode === 'result' ? this.man.result : list[this.playIdx % list.length];
  },
  prime() { // 사용자 동작 안에서 동기적으로 호출해야 한다 (iOS)
    if (!this.el) {
      const a = new Audio();
      a.preload = 'auto';
      a.setAttribute('playsinline', '');
      a.onended = () => this.onEnded();
      a.onerror = () => this.note('err ' + (a.error && a.error.code) + ' ' + (this.curFile || 'silent'));
      this.el = a;
    }
    if (this.unlocked) return;
    // 곡이 이미 준비돼 있으면 그 곡을 바로 재생, 아니면 무음으로 소리 허용만 받는다
    const f = this.fileFor(this.mode), ready = f && this.ready[f];
    if (ready && this.key && this.userOn) {
      if (this.curFile !== f) {
        this.el.src = ready; this.el.loop = this.mode !== 'play'; this.curFile = f;
        if (this.mode === 'play') this.playStarted = true;
      }
    } else if (!this.curFile) this.el.src = SILENT_MP3;
    const p = this.el.play();
    if (p) p.then(() => {
      if (this.unlocked) return;
      this.unlocked = true;
      this.note('unlocked ' + (this.curFile || 'silent'));
      if (!this.curFile) { this.el.pause(); this.play(); }
    }).catch((e) => this.note('blocked ' + e.name));
  },
  unlockAudio() {
    if (!this.key || !this.userOn || this.hidden) return;
    this.prime();
    // 막혔거나 곡이 안 바뀌어 있으면 이번 터치로 바로잡는다
    if (this.unlocked && (this.el.paused || this.curFile !== this.fileFor(this.mode))) this.play();
  },
  async preloadAll() { // 화면 전환 때 기다림 없이 바로 바꾸도록 전 곡을 미리 풀어 둔다
    const m = this.man, order = [m.lobby, m.play[0], m.result, ...m.play.slice(1)];
    for (const f of order) { try { await this.url(f); } catch { /* */ } }
    this.note('all ready');
  },
  url(file) {
    if (!this.urls[file]) {
      this.urls[file] = fetch('bgm/' + file + '?r=' + (this.man.rev || this.man.salt.slice(0, 8)))
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
        .then((ab) => this.open(ab))
        .then((plain) => { const u = URL.createObjectURL(new Blob([plain], { type: 'audio/mpeg' })); this.ready[file] = u; return u; })
        .catch((e) => { delete this.urls[file]; throw e; });
    }
    return this.urls[file];
  },
  setMode(mode) {
    if (mode === this.mode) return;
    if (this.mode === 'play' && this.playStarted) { this.playIdx++; this.playStarted = false; }
    this.mode = mode;
    this.play();
  },
  async play() {
    if (!this.key || !this.mode || !this.userOn || this.hidden) return;
    const mode = this.mode, list = this.man.play;
    const file = this.fileFor(mode);
    if (!this.el || !this.unlocked) { this.url(file).catch(() => {}); return; } // 첫 터치 전엔 미리 받아만 둔다
    if (this.curFile === file && !this.el.paused) return;
    let src = this.ready[file]; // 준비돼 있으면 기다리지 않고 즉시 (터치 직후 허용 시간 안에)
    if (!src) {
      try { src = await this.url(file); } catch (e) { this.fail('음악을 불러오지 못했어요: ' + (e && e.message || e)); return; }
      if (this.mode !== mode || !this.userOn || this.hidden) return;
      if (this.curFile === file && !this.el.paused) return;
    }
    if (this.curFile !== file) {
      this.el.src = src;
      this.el.loop = mode !== 'play';
      this.curFile = file;
      if (mode === 'play') { this.playStarted = true; this.url(list[(this.playIdx + 1) % list.length]).catch(() => {}); }
    }
    const p = this.el.play();
    if (p) p.then(() => this.note('playing ' + file)).catch((e) => this.note('play ' + file + ' ' + e.name));
  },
  onEnded() {
    if (this.mode !== 'play' || !this.curFile || this.el.loop) return;
    this.playIdx++; this.playStarted = false; this.curFile = null;
    this.play();
  },
  fadeOut() { if (this.el) this.el.pause(); },
  fail(msg) { const n = $('#syncNote'); if (n) n.textContent = msg; },
  toggle() {
    this.userOn = !this.userOn;
    store.set('bgmOn', this.userOn);
    this.paintBtns();
    if (this.userOn) this.unlockAudio(); else this.fadeOut();
  },
  paintBtns() {
    document.querySelectorAll('.bgm-btn').forEach((b) => {
      b.classList.toggle('hidden', !this.key);
      b.classList.toggle('off', !this.userOn);
    });
  },
};
// iOS Safari는 손을 뗄 때(touchend/click)만 소리를 허용한다
['touchend', 'pointerup', 'click', 'keydown'].forEach((ev) =>
  document.addEventListener(ev, () => BGM.unlockAudio(), { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => {
  BGM.hidden = document.hidden;
  if (!BGM.el) return;
  if (document.hidden) BGM.el.pause(); else if (BGM.userOn) BGM.play();
});
document.querySelectorAll('.bgm-btn').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); BGM.toggle(); }; });

// 처음 한 번 비밀번호를 넣어야 들어올 수 있다. 맞으면 키를 이 기기에 기억한다.
async function lockGate() {
  await lockGateInner();
  if (BGM.key) BGM.preloadAll();
}
async function lockGateInner() {
  if (!(await BGM.loadManifest()) || !window.crypto || !crypto.subtle) return; // 음원 없음 → 잠금 없이
  if (await BGM.restoreKey()) {
    BGM.paintBtns();
    // 브라우저는 첫 터치 전엔 소리를 막는다 → 시작 화면을 한 번 눌러 음악과 함께 시작
    if (BGM.userOn) {
      const start = $('#startScreen');
      start.classList.remove('hidden');
      start.onclick = () => { BGM.unlockAudio(); start.classList.add('hidden'); };
    }
    return;
  }
  const gate = $('#lockScreen'), input = $('#pinInput'), msg = $('#pinMsg'), btn = $('#pinBtn');
  gate.classList.remove('hidden');
  input.focus();
  await new Promise((resolve) => {
    const submit = async () => {
      const pin = input.value.trim();
      if (!pin) return;
      BGM.prime(); // 사용자 동작 안에서 소리 허용 받기
      btn.disabled = true; msg.textContent = '확인 중…';
      const ok = await BGM.tryPin(pin).catch(() => false);
      btn.disabled = false;
      if (!ok) { msg.textContent = '비밀번호가 맞지 않아요.'; input.value = ''; input.focus(); return; }
      gate.classList.add('hidden');
      input.blur();
      BGM.paintBtns();
      BGM.unlockAudio();
      resolve();
    };
    btn.onclick = submit;
    input.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
  });
}

/* ---------- 화면 전환 ---------- */
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  BGM.setMode(id === 'home' ? 'lobby' : 'play');
}

/* ---------- 홈 ---------- */
function renderHome() {
  const tabs = $('#sizeTabs');
  tabs.replaceChildren();
  SIZES.forEach((n) => {
    const b = el('button', n === currentSize ? 'on' : '', `${n}×${n}`);
    b.onclick = () => { currentSize = n; store.set('size', n); renderHome(); };
    tabs.append(b);
  });
  const grid = $('#levelGrid');
  grid.replaceChildren();
  LEVELS.filter((l) => l.n === currentSize).forEach((l) => {
    const p = progress[l.id];
    const b = el('button', p ? (p.hints ? 'done hinted' : 'done') : '');
    b.append(document.createTextNode(l.id.split('-')[1]));
    if (p) b.append(el('small', null, fmt(p.timeMs) + '초'));
    b.onclick = () => startLevel(l);
    grid.append(b);
  });
  $('#clearStat').textContent = `클리어 ${Object.keys(progress).length}/${LEVELS.length}`;
  const last = store.get('lastSync', null);
  $('#syncNote').textContent = store.get('token', '')
    ? (last ? `GitHub 동기화됨 · ${when(last)}` : 'GitHub 동기화 대기 중')
    : '기록은 이 기기에 저장돼요 · 홈 화면에 추가하면 더 안전해요';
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
  G = {
    level, n, k: pairs.length, ends, pairs,
    paths: pairs.map(() => []),
    active: -1, base: null, pointer: null, lastColor: -1,
    strokes: 0, startAt: 0, elapsed: 0, done: false, hints: 0, revealed: false, answerArmed: false,
  };
  $('#answerBtn').textContent = '정답';
  $('#levelTitle').textContent = `${n}×${n} · ${level.id.split('-')[1]}  ${stars(level.d)}`;
  $('#prevBtn').disabled = level.index === 0;
  $('#nextBtn').disabled = level.index === LEVELS.length - 1;
  $('#hint').textContent = progress[level.id] ? `내 최고 ${fmt(progress[level.id].timeMs)}초` : '';
  show('game');
  resize();
  updateHud();
}

function resize() {
  if (!G) return;
  const wrap = canvas.parentElement.getBoundingClientRect();
  boardPx = Math.floor(Math.max(200, Math.min(wrap.width, window.innerHeight - 230, 560)));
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

function updateHud() {
  const linked = G.pairs.filter((_, c) => isComplete(c)).length;
  const pct = Math.floor((filledCount() / (G.n * G.n)) * 100);
  $('#levelSub').textContent = `연결 ${linked}/${G.k} · 채움 ${pct}%`;
  $('#strokes').textContent = `${G.strokes}획`;
  $('#timer').textContent = fmt(G.done ? G.elapsed : G.startAt ? performance.now() - G.startAt : 0);
}
function tick() {
  if (!G || G.done || !G.startAt) return;
  $('#timer').textContent = fmt(performance.now() - G.startAt);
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
  canvas.setPointerCapture(e.pointerId);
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
function checkWin() {
  if (G.revealed) return;
  const allLinked = G.pairs.every((_, c) => isComplete(c));
  const full = filledCount() === G.n * G.n;
  if (allLinked && !full) { $('#hint').textContent = '다 이었어요! 빈 칸도 모두 채워야 해요'; return; }
  if (!allLinked || !full) return;
  G.done = true;
  G.elapsed = Math.max(300, Math.round(performance.now() - G.startAt));
  cancelAnimationFrame(rafId);
  updateHud();

  const rec = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    level: G.level.id, timeMs: G.elapsed, strokes: G.strokes, at: new Date().toISOString(),
    ...(G.hints ? { hints: G.hints } : {}),
  };
  history.push(rec);
  const prev = progress[rec.level];
  if (!prev || better(rec, prev)) progress[rec.level] = { timeMs: rec.timeMs, strokes: rec.strokes, at: rec.at, ...(rec.hints ? { hints: rec.hints } : {}) };
  saveLocal();
  setTimeout(() => openWin(rec), 250);
}

// 힌트 없이 깬 기록이 항상 우선, 그다음 시간·획 수
const better = (a, b) => {
  const ha = a.hints ? 1 : 0, hb = b.hints ? 1 : 0;
  if (ha !== hb) return ha < hb;
  return a.timeMs < b.timeMs || (a.timeMs === b.timeMs && a.strokes < b.strokes);
};
function saveLocal() { store.set('progress', progress); store.set('history', history); }

function renderLevelHistory(levelId, highlightId) {
  const list = $('#winBoard');
  list.replaceChildren();
  const recs = history.filter((r) => r.level === levelId).sort((a, b) => a.timeMs - b.timeMs).slice(0, 5);
  if (!recs.length) { list.append(el('li', 'empty', '기록 없음')); return; }
  recs.forEach((r, i) => {
    const li = el('li', r.id === highlightId ? 'me' : '');
    li.append(el('span', 'r', i + 1), el('span', 'n', when(r.at)), el('span', 'v', `${fmt(r.timeMs)}초 · ${r.strokes}획${r.hints ? ' · 힌트' + r.hints : ''}`));
    list.append(li);
  });
}

function openWin(rec) {
  $('#winTime').textContent = fmt(rec.timeMs) + '초';
  $('#winStrokes').textContent = rec.strokes;
  const best = progress[rec.level];
  $('#winBest').textContent = fmt(best.timeMs) + '초' + (best.hints ? '*' : '');
  $('#winNextBtn').classList.toggle('hidden', G.level.index === LEVELS.length - 1);
  renderLevelHistory(rec.level, rec.id);
  const status = $('#saveStatus');
  $('#winModal').classList.remove('hidden');
  BGM.setMode('result');
  const hintNote = rec.hints ? `힌트 ${rec.hints}개 사용 · ` : '';
  if (!store.get('token', '')) { status.textContent = hintNote + '이 기기에 저장됨'; return; }
  status.textContent = hintNote + '이 기기에 저장됨 · GitHub 동기화 중…';
  sync().then((r) => { status.textContent = hintNote + '이 기기에 저장됨 · ' + r; })
    .catch((e) => { status.textContent = hintNote + '이 기기에 저장됨 · 동기화 실패: ' + e.message; });
}

$('#winNextBtn').onclick = () => { $('#winModal').classList.add('hidden'); startLevel(LEVELS[G.level.index + 1]); };
$('#winListBtn').onclick = () => { $('#winModal').classList.add('hidden'); goHome(); };

/* ---------- GitHub 동기화 ---------- */
// 사용자가 넣은 토큰은 이 기기 브라우저에만 저장되고 api.github.com 으로만 전송된다.
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
async function gh(method, path, body) {
  const r = await fetch('https://api.github.com' + path, {
    method, cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + store.get('token', ''),
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const msg = r.status === 401 ? '토큰이 잘못됐거나 만료됐어요'
      : r.status === 403 || r.status === 404 ? '토큰에 itda 저장소 Contents 쓰기 권한이 필요해요'
      : (j && j.message) || 'HTTP ' + r.status;
    const e = new Error(msg); e.status = r.status; throw e;
  }
  return j;
}
const repoPath = `/repos/${GH.owner}/${GH.repo}`;

async function ensureBranch() {
  try { await gh('GET', `${repoPath}/git/ref/heads/${GH.branch}`); return; }
  catch (e) { if (e.status !== 404) throw e; }
  const main = await gh('GET', `${repoPath}/git/ref/heads/main`);
  await gh('POST', `${repoPath}/git/refs`, { ref: `refs/heads/${GH.branch}`, sha: main.object.sha });
}
async function readRemote() {
  try {
    const j = await gh('GET', `${repoPath}/contents/${GH.path}?ref=${GH.branch}`);
    return { data: JSON.parse(b64decode(j.content)), sha: j.sha };
  } catch (e) {
    if (e.status === 404) return { data: null, sha: null };
    throw e;
  }
}
function canonical(prog, hist) {
  const p = {};
  Object.keys(prog).sort().forEach((k) => { const v = prog[k]; p[k] = { timeMs: v.timeMs, strokes: v.strokes, at: v.at, ...(v.hints ? { hints: v.hints } : {}) }; });
  const h = [...hist].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : 1))
    .map((r) => ({ id: r.id, level: r.level, timeMs: r.timeMs, strokes: r.strokes, at: r.at, ...(r.hints ? { hints: r.hints } : {}) }));
  return { version: 1, levelVersion: LEVEL_VERSION, cleared: Object.keys(p).length, progress: p, history: h };
}
function merge(remote) {
  const prog = { ...progress };
  const ids = new Set(history.map((r) => r.id));
  const hist = [...history];
  if (remote && remote.levelVersion === LEVEL_VERSION) {
    Object.entries(remote.progress || {}).forEach(([k, v]) => { if (!prog[k] || better(v, prog[k])) prog[k] = v; });
    (remote.history || []).forEach((r) => { if (r && r.id && !ids.has(r.id)) { ids.add(r.id); hist.push(r); } });
  }
  return canonical(prog, hist);
}

let syncing = null;
function sync() {
  if (!syncing) syncing = doSync().finally(() => { syncing = null; });
  return syncing;
}
async function doSync() {
  if (!store.get('token', '')) throw new Error('토큰이 없어요');
  await ensureBranch();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, sha } = await readRemote();
    const merged = merge(data);
    progress = merged.progress; history = merged.history; saveLocal();
    const sameVer = data && data.levelVersion === LEVEL_VERSION;
    const remoteCanon = sameVer ? JSON.stringify(canonical(data.progress || {}, data.history || [])) : '';
    if (remoteCanon === JSON.stringify(merged)) {
      store.set('lastSync', new Date().toISOString());
      return 'GitHub와 같음';
    }
    const added = merged.history.length - (sameVer && data.history ? data.history.length : 0);
    try {
      const res = await gh('PUT', `${repoPath}/contents/${GH.path}`, {
        message: sameVer || !data
          ? `기록 동기화: +${added}개 (클리어 ${merged.cleared}/${LEVELS.length})`
          : `레벨 v${LEVEL_VERSION} 시작: 이전 기록 초기화`,
        content: b64encode(JSON.stringify(merged, null, 1) + '\n'),
        branch: GH.branch,
        ...(sha ? { sha } : {}),
      });
      store.set('lastSync', new Date().toISOString());
      return `GitHub 커밋 ${res.commit.sha.slice(0, 7)}`;
    } catch (e) {
      if (e.status !== 409 && e.status !== 422) throw e; // 다른 기기가 먼저 올림 → 다시 읽고 합치기
    }
  }
  throw new Error('충돌이 계속돼요. 잠시 후 다시 시도하세요');
}

/* ---------- 게임 버튼 ---------- */
function goHome() { cancelAnimationFrame(rafId); G = null; renderHome(); show('home'); }
$('#backBtn').onclick = goHome;
$('#resetBtn').onclick = () => startLevel(G.level);
$('#hintBtn').onclick = revealHint;
$('#answerBtn').onclick = () => {
  if (needUpdate() || !G || G.revealed) return;
  // 실수로 누르는 것 방지: 한 번 더 눌러야 공개
  if (!G.answerArmed) {
    G.answerArmed = true;
    $('#answerBtn').textContent = '정말?';
    $('#hint').textContent = '한 번 더 누르면 정답을 보여줘요 (이번 판은 기록되지 않아요)';
    setTimeout(() => { if (G && !G.revealed) { G.answerArmed = false; $('#answerBtn').textContent = '정답'; } }, 3000);
    return;
  }
  G.revealed = true; G.done = true;
  G.paths = G.level.s.map((p) => p.slice());
  cancelAnimationFrame(rafId);
  $('#answerBtn').textContent = '정답';
  $('#hint').textContent = '정답이에요 · "다시"를 누르면 처음부터 풀 수 있어요';
  draw(); updateHud();
};

function sameAsAnswer(c) {
  const p = G.paths[c], q = G.level.s[c];
  if (p.length !== q.length) return false;
  return p.every((v, i) => v === q[i]) || p.every((v, i) => v === q[q.length - 1 - i]);
}
function needUpdate() {
  if (G && G.level.s) return false;
  $('#hint').textContent = '정답 데이터가 없어요. 앱을 완전히 닫았다 다시 열어 주세요';
  return true;
}
function revealHint() {
  if (needUpdate()) return;
  if (!G || G.done) { $('#hint').textContent = G && G.revealed ? '이미 정답을 보고 있어요' : ''; return; }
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
  $('#hint').textContent = `힌트 ${G.hints}개 사용 · 이 판은 '힌트 사용'으로 기록돼요`;
  draw(); updateHud(); checkWin();
}
$('#prevBtn').onclick = () => G.level.index > 0 && startLevel(LEVELS[G.level.index - 1]);
$('#nextBtn').onclick = () => G.level.index < LEVELS.length - 1 && startLevel(LEVELS[G.level.index + 1]);

/* ---------- 기록 모달 ---------- */
let recTab = 'mine';
$('#recordsBtn').onclick = () => { $('#recordsModal').classList.remove('hidden'); renderRecTab(); };
$('#recordsClose').onclick = () => { $('#recordsModal').classList.add('hidden'); renderHome(); };
document.querySelectorAll('#recTabs button').forEach((b) => {
  b.onclick = () => {
    recTab = b.dataset.tab;
    document.querySelectorAll('#recTabs button').forEach((x) => x.classList.toggle('on', x === b));
    renderRecTab();
  };
});

function renderRecTab() {
  const body = $('#recBody');
  body.replaceChildren();
  if (recTab === 'mine') {
    const sum = el('div', 'size-sum');
    SIZES.forEach((n) => {
      const total = LEVELS.filter((l) => l.n === n).length;
      const done = Object.keys(progress).filter((k) => k.startsWith(n + '-')).length;
      const d = el('div');
      d.append(el('b', null, `${done}/${total}`), document.createTextNode(`${n}×${n}`));
      sum.append(d);
    });
    body.append(sum, el('h3', null, `최근 클리어 (총 ${history.length}회)`));
    const ol = el('ol', 'board-list');
    const recent = [...history].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 50);
    if (!recent.length) ol.append(el('li', 'empty', '아직 기록이 없어요'));
    recent.forEach((r) => {
      const best = progress[r.level] && progress[r.level].timeMs === r.timeMs;
      const li = el('li', best ? 'me' : '');
      li.append(el('span', 'n', `${r.level.replace('-', '×' + r.level.split('-')[0] + ' · ')}`),
        el('span', 'v', `${fmt(r.timeMs)}초 · ${r.strokes}획${r.hints ? ' · 힌트' + r.hints : ''} · ${when(r.at)}`));
      ol.append(li);
    });
    body.append(ol);
    return;
  }

  const box = el('div', 'sync-box');
  const token = store.get('token', '');
  const state = el('div', 'sync-state');
  const last = store.get('lastSync', null);
  state.textContent = token ? `연결됨 · 마지막 동기화 ${last ? when(last) : '없음'}` : '연결 안 됨 · 기록은 이 기기에만 있어요';
  box.append(state);

  if (token) {
    const row = el('div', 'row');
    const now = el('button', 'primary', '지금 동기화');
    const off = el('button', null, '연결 해제');
    const msg = el('p', 'muted');
    now.onclick = async () => {
      now.disabled = true; msg.textContent = '동기화 중…';
      try { msg.textContent = await sync(); state.textContent = `연결됨 · 마지막 동기화 ${when(store.get('lastSync'))}`; }
      catch (e) { msg.textContent = '실패: ' + e.message; }
      now.disabled = false;
    };
    off.onclick = () => { store.del('token'); store.del('lastSync'); renderRecTab(); };
    row.append(now, off);
    const link = el('a', null, 'GitHub에서 기록 커밋 보기');
    link.href = `https://github.com/${GH.owner}/${GH.repo}/commits/${GH.branch}`;
    link.target = '_blank';
    box.append(row, msg, link);
  } else {
    const steps = el('ol');
    const li1 = el('li');
    const a = el('a', null, 'GitHub 토큰 만들기');
    a.href = 'https://github.com/settings/personal-access-tokens/new';
    a.target = '_blank';
    li1.append(a, document.createTextNode(' (Fine-grained)'));
    steps.append(li1,
      el('li', null, `Repository access → Only select repositories → ${GH.repo}`),
      el('li', null, 'Permissions → Contents → Read and write'),
      el('li', null, '생성된 토큰을 아래에 붙여넣기 (이 기기에만 저장돼요)'));
    const input = el('input');
    input.type = 'password'; input.placeholder = 'github_pat_…'; input.autocomplete = 'off';
    const save = el('button', 'primary', '연결하고 동기화');
    const msg = el('p', 'muted');
    save.onclick = async () => {
      const t = input.value.trim();
      if (!t) { input.focus(); return; }
      store.set('token', t);
      save.disabled = true; msg.textContent = '확인 중…';
      try { msg.textContent = await sync(); renderRecTab(); }
      catch (e) { store.del('token'); msg.textContent = '실패: ' + e.message; save.disabled = false; }
    };
    box.append(el('p', null, '토큰을 한 번 넣으면 클리어할 때마다 기록이 GitHub 저장소(records 브랜치)에 커밋되고, 다른 기기나 브라우저에서도 같은 기록을 불러올 수 있어요.'), steps, input, save, msg);
  }
  body.append(box);
}

/* ---------- 시작 ---------- */
(async function boot() {
  await lockGate();
  BGM.setMode('lobby');
  try {
    const data = await (await fetch('levels.json?t=' + Date.now(), { cache: 'no-store' })).json();
    LEVELS = data.levels;
    LEVEL_VERSION = data.version || 1;
    LEVELS.forEach((l, i) => { l.index = i; });
    SIZES = [...new Set(LEVELS.map((l) => l.n))];
    if (!SIZES.includes(currentSize)) currentSize = SIZES[0];
    // 레벨 세트가 바뀌면 같은 번호라도 다른 퍼즐이므로 기록 초기화
    if (store.get('levelVersion', 1) !== LEVEL_VERSION) {
      progress = {}; history = [];
      saveLocal();
      store.del('lastSync');
      store.set('levelVersion', LEVEL_VERSION);
    }
    renderHome();
    if (store.get('token', '')) sync().then(renderHome).catch(() => {});
  } catch {
    $('#levelGrid').replaceChildren(el('p', 'muted', '레벨을 불러오지 못했어요.'));
  }
})();
