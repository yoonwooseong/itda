'use strict';

const PALETTE = ['#e4572e', '#2a9d8f', '#e9b44c', '#3d5a98', '#9c6ade', '#6a994e',
  '#f28aa8', '#8c5a3c', '#48b5d9', '#c03a7a', '#3b3b3b', '#a3c14a'];
const SIZES = [5, 6, 7, 8, 9];

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('itda.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('itda.' + k, JSON.stringify(v)); },
};
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const fmt = (ms) => (ms / 1000).toFixed(1);

let LEVELS = [];
const byId = {};
let progress = store.get('progress', {});
let pending = store.get('pending', []);
let currentSize = store.get('size', 5);

/* ---------- 화면 전환 ---------- */
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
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
    const b = el('button', p ? 'done' : '');
    b.append(document.createTextNode(l.id.split('-')[1]));
    if (p) b.append(el('small', null, fmt(p.timeMs) + '초'));
    b.onclick = () => startLevel(l);
    grid.append(b);
  });
  $('#clearStat').textContent = `클리어 ${Object.keys(progress).length}/${LEVELS.length}`;
  const pn = $('#pendingNote');
  pn.classList.toggle('hidden', pending.length === 0);
  pn.textContent = `서버에 아직 못 보낸 기록 ${pending.length}개 (연결되면 자동 전송)`;
}

const nameInput = $('#nameInput');
nameInput.value = store.get('name', '');
nameInput.addEventListener('change', () => store.set('name', nameInput.value.trim()));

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
    strokes: 0, startAt: 0, elapsed: 0, done: false,
  };
  $('#levelTitle').textContent = `${n}×${n} · ${level.id.split('-')[1]}`;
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
  const allLinked = G.pairs.every((_, c) => isComplete(c));
  const full = filledCount() === G.n * G.n;
  if (allLinked && !full) { $('#hint').textContent = '다 이었어요! 빈 칸도 모두 채워야 해요'; return; }
  if (!allLinked || !full) return;
  G.done = true;
  G.elapsed = Math.max(300, Math.round(performance.now() - G.startAt));
  cancelAnimationFrame(rafId);
  updateHud();

  const id = G.level.id;
  const prev = progress[id];
  if (!prev || G.elapsed < prev.timeMs) progress[id] = { timeMs: G.elapsed, strokes: G.strokes };
  store.set('progress', progress);

  const rec = { level: id, timeMs: G.elapsed, strokes: G.strokes, paths: G.paths.map((p) => p.slice()) };
  setTimeout(() => openWin(rec), 250);
}

function renderBoard(list, top, myName) {
  list.replaceChildren();
  if (!top || !top.length) { list.append(el('li', 'empty', '아직 기록이 없어요')); return; }
  top.slice(0, 5).forEach((r, i) => {
    const li = el('li', r.name === myName ? 'me' : '');
    li.append(el('span', 'r', i + 1), el('span', 'n', r.name), el('span', 'v', `${fmt(r.timeMs)}초 · ${r.strokes}획`));
    list.append(li);
  });
}

function openWin(rec) {
  $('#winTime').textContent = fmt(rec.timeMs) + '초';
  $('#winStrokes').textContent = rec.strokes;
  $('#winBest').textContent = fmt(progress[rec.level].timeMs) + '초';
  $('#winNextBtn').classList.toggle('hidden', G.level.index === LEVELS.length - 1);
  const list = $('#winBoard');
  list.replaceChildren(el('li', 'empty', '불러오는 중…'));
  $('#saveStatus').textContent = '';
  $('#winModal').classList.remove('hidden');

  const name = store.get('name', '');
  const ask = $('#nameAsk');
  if (name) {
    ask.classList.add('hidden');
    submit({ ...rec, name });
  } else {
    ask.classList.remove('hidden');
    $('#saveBtn').disabled = false;
    $('#saveBtn').onclick = () => {
      const nm = $('#winName').value.trim();
      if (!nm) { $('#winName').focus(); return; }
      store.set('name', nm); nameInput.value = nm;
      ask.classList.add('hidden');
      submit({ ...rec, name: nm });
    };
    fetch('api/records?level=' + encodeURIComponent(rec.level)).then((r) => r.json())
      .then((j) => renderBoard(list, j.top, '')).catch(() => renderBoard(list, [], ''));
  }
}

async function postRecord(rec) {
  const r = await fetch('api/records', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const err = new Error(j.error || 'HTTP ' + r.status); err.rejected = r.status < 500; throw err; }
  return j;
}

async function submit(rec) {
  const status = $('#saveStatus');
  status.textContent = '서버에 저장 중…';
  try {
    const j = await postRecord(rec);
    status.textContent = `git에 저장됨 · 커밋 ${j.commit}` + (j.rank ? ` · ${j.rank}위` : '');
    renderBoard($('#winBoard'), j.top, rec.name);
  } catch (err) {
    if (err.rejected) {
      status.textContent = '저장 거부: ' + err.message;
    } else {
      pending.push(rec); store.set('pending', pending);
      status.textContent = '서버에 연결할 수 없어 기기에 보관했어요 (나중에 자동 전송)';
    }
    renderBoard($('#winBoard'), [], rec.name);
  }
}

async function flushPending() {
  if (!pending.length) return;
  const rest = [];
  for (const rec of pending) {
    try { await postRecord(rec); } catch (err) { if (!err.rejected) rest.push(rec); }
  }
  pending = rest; store.set('pending', pending);
  renderHome();
}

$('#winNextBtn').onclick = () => { $('#winModal').classList.add('hidden'); startLevel(LEVELS[G.level.index + 1]); };
$('#winListBtn').onclick = () => { $('#winModal').classList.add('hidden'); goHome(); };

/* ---------- 게임 버튼 ---------- */
function goHome() { cancelAnimationFrame(rafId); G = null; currentSize = store.get('size', currentSize); renderHome(); show('home'); }
$('#backBtn').onclick = goHome;
$('#resetBtn').onclick = () => startLevel(G.level);
$('#prevBtn').onclick = () => G.level.index > 0 && startLevel(LEVELS[G.level.index - 1]);
$('#nextBtn').onclick = () => G.level.index < LEVELS.length - 1 && startLevel(LEVELS[G.level.index + 1]);

/* ---------- 기록 모달 ---------- */
let recTab = 'rank';
$('#recordsBtn').onclick = () => { $('#recordsModal').classList.remove('hidden'); loadRecTab(); };
$('#recordsClose').onclick = () => $('#recordsModal').classList.add('hidden');
document.querySelectorAll('#recTabs button').forEach((b) => {
  b.onclick = () => {
    recTab = b.dataset.tab;
    document.querySelectorAll('#recTabs button').forEach((x) => x.classList.toggle('on', x === b));
    loadRecTab();
  };
});

async function loadRecTab() {
  const body = $('#recBody');
  body.replaceChildren(el('p', 'muted center', '불러오는 중…'));
  try {
    if (recTab === 'rank') {
      const j = await (await fetch('api/summary')).json();
      const ol = el('ol', 'board-list');
      const me = store.get('name', '');
      if (!j.players.length) ol.append(el('li', 'empty', '아직 기록이 없어요'));
      j.players.forEach((p, i) => {
        const li = el('li', p.name === me ? 'me' : '');
        li.append(el('span', 'r', i + 1), el('span', 'n', p.name), el('span', 'v', `${p.cleared}레벨 · ${p.plays}회`));
        ol.append(li);
      });
      body.replaceChildren(el('p', 'muted', `전체 기록 ${j.total}개`), ol);
    } else {
      const j = await (await fetch('api/history')).json();
      body.replaceChildren();
      j.commits.forEach((c) => {
        const d = el('div', 'commit');
        d.append(el('code', null, c.sha), document.createTextNode(c.msg), el('span', 'd', c.date));
        body.append(d);
      });
    }
  } catch {
    body.replaceChildren(el('p', 'muted center', '서버에 연결할 수 없어요'));
  }
}

/* ---------- 시작 ---------- */
(async function boot() {
  try {
    const data = await (await fetch('levels.json')).json();
    LEVELS = data.levels;
    LEVELS.forEach((l, i) => { l.index = i; byId[l.id] = l; });
    renderHome();
    flushPending();
  } catch {
    $('#levelGrid').replaceChildren(el('p', 'muted', '레벨을 불러오지 못했어요. 서버가 켜져 있는지 확인하세요.'));
  }
})();
