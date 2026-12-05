/* 三消（完整版，糖果傳奇風格）：30 關的地圖，每關目標不同（分數、收集顏色、清果凍、打破木箱、把寶物送到底下），
 * 步數限制、三顆星。四連直線特效、L/T 形炸彈、五連彩虹球，特效可以互相組合；連鎖、沒有步可走自動洗牌、
 * 閒置提示、過關時剩下的步數變成特效一起爆。方塊用程式畫，每種顏色形狀也不同（色弱也分得出來）。 */
(function () {
'use strict';
const C = GK.config({
  title: '寶石消消樂', subtitle: '三個一樣就消除！', story: '幫小精靈收集魔法寶石，點亮森林裡的每一盞燈。',
  tiles: [
    { id: 'red', name: '紅寶石' }, { id: 'yellow', name: '黃寶石' }, { id: 'green', name: '綠寶石' },
    { id: 'blue', name: '藍寶石' }, { id: 'purple', name: '紫寶石' }, { id: 'orange', name: '橘寶石' }
  ],
  bomb: { name: '炸彈' }, rainbow: { name: '彩虹球' }, line: { name: '直線寶石' },
  items: { jelly: { name: '果凍' }, crate: { name: '木箱' }, gift: { name: '寶物' } },
  ending: { text: '森林裡的燈全部亮起來了！' }
}, ['tiles']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2, N = 8, NL = 30;
const COL = [['#ff4a5a', '#ff9aa4', '#a81a2a'], ['#ffd02a', '#fff0a0', '#b88a00'], ['#3ac85a', '#a0f0b0', '#1a7a2a'], ['#3a8aff', '#a0d0ff', '#1a4ab0'], ['#b04aff', '#e0a8ff', '#6a1aa8'], ['#ff8a2a', '#ffc890', '#b04a00']];
// ================= 關卡 =================
function levelDef(n) {
  // n 從 0 開始；目標輪流出現，越後面越難
  let seed = n * 9301 + 49297; const r = function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const colors = n < 4 ? 4 : n < 26 ? 5 : 6, kinds = ['score', 'collect', 'jelly', 'crate', 'gift', 'jelly', 'collect', 'crate', 'gift', 'jelly'];
  const kind = n === 0 ? 'score' : kinds[n % kinds.length];
  const mask = []; for (let x = 0; x < N; x++) { mask.push([]); for (let y = 0; y < N; y++) mask[x].push(1); }
  const shape = n < 3 ? 0 : (n * 7) % 6;
  if (shape === 1) { mask[0][0] = mask[7][0] = mask[0][7] = mask[7][7] = 0; }
  if (shape === 2) { mask[3][0] = mask[4][0] = mask[3][7] = mask[4][7] = 0; }
  if (shape === 3) { for (let k = 0; k < 2; k++) { mask[0][k] = mask[7][k] = 0; mask[0][7 - k] = mask[7][7 - k] = 0; } }
  if (shape === 4) { mask[3][3] = mask[4][3] = mask[3][4] = mask[4][4] = 0; }
  if (shape === 5) { for (let y = 0; y < 2; y++) { mask[0][y] = mask[1][y] = mask[6][y] = mask[7][y] = 0; } }
  const L = { n: n, colors: colors, kind: kind, mask: mask, moves: 0, goal: {}, jelly: null, crates: [], gifts: 0, score: 0 };
  const lvl = n / NL;
  if (kind === 'score') { L.moves = 20; L.score = Math.round((2500 + n * 350) / 100) * 100; }
  else if (kind === 'collect') { const a = Math.floor(r() * colors), b = (a + 2) % colors; L.goal[a] = 12 + Math.floor(n * 0.5); if (n > 6) L.goal[b] = 8 + Math.floor(n * 0.4); L.moves = 22 + Math.floor(n * 0.2); }
  else if (kind === 'jelly') { L.jelly = []; for (let x = 0; x < N; x++) { L.jelly.push([]); for (let y = 0; y < N; y++) { const inner = n < 10 ? y >= 3 && y <= 6 : y >= 3; L.jelly[x].push(mask[x][y] && inner && (n < 20 ? x >= 1 && x <= 6 : true) ? (n > 18 && (x + y) % 5 === 0 ? 2 : 1) : 0); } } L.moves = 26 + Math.floor(n * 0.35) + (n >= 25 ? 3 : 0); }
  else if (kind === 'crate') { const rows = n < 20 ? [6, 7] : [5, 6, 7]; for (const y of rows) for (let x = 0; x < N; x++) if (mask[x][y] && (x + y + n) % 4 !== 0) L.crates.push([x, y, n > 15 && y === 7 && x % 2 ? 2 : 1]); L.moves = 22 + Math.floor(n * 0.35); }
  else if (kind === 'gift') { L.gifts = n < 15 ? 2 : 3; L.moves = 26 + Math.floor(n * 0.3) + (n >= 20 ? 5 : 0); }
  L.moves = Math.round(L.moves * (1.15 - DIFF * 0.15));
  L.star = [1, 1.6, 2.4].map(function (k) { return Math.round((L.score || 2000 + n * 400) * k / 100) * 100; });
  return L;
}
// ================= 存檔 =================
let save = GK.load('match3', null) || {}; if (!save.open) save.open = 1; if (!save.stars) save.stars = {};
function persist() { GK.save('match3', save); }
// ================= 狀態 =================
let st = null, uid = 1;
function tileOf(c, sp) { return { c: c, sp: sp || null, id: uid++, oy: 0, ox: 0, die: 0 }; }
function newLevel(n, opts) {
  const L = levelDef(n); opts = opts || {};
  st = { L: L, n: n, g: [], jelly: L.jelly ? L.jelly.map(function (a) { return a.slice(); }) : null, crate: [], moves: L.moves, score: 0, got: {}, giftsLeft: L.gifts, giftsDone: 0, giftsOut: 0,
    phase: 'idle', sel: null, combo: 0, fx: [], idle: 0, hint: null, headless: !!opts.headless, over: false, win: false, endT: 0, msg: '', msgT: 0, crush: false, dragFrom: null };
  for (let x = 0; x < N; x++) { st.g.push([]); st.crate.push([]); for (let y = 0; y < N; y++) { st.g[x].push(null); st.crate[x].push(0); } }
  for (const c of L.crates) st.crate[c[0]][c[1]] = c[2];
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (L.mask[x][y] && !st.crate[x][y]) { let c; do { c = Math.floor(Math.random() * L.colors); } while (makesRun(x, y, c)); st.g[x][y] = tileOf(c); }
  for (let k = 0; k < Math.min(2, st.giftsLeft); k++) dropGift();
  if (!hasMove()) shuffle();
  st.intro = st.headless ? 0 : 2.4;
}
function makesRun(x, y, c) { const g = st.g, at = function (a, b) { return a >= 0 && b >= 0 && a < N && b < N && g[a][b] && g[a][b].c === c && !g[a][b].sp; }; return at(x - 1, y) && at(x - 2, y) || at(x, y - 1) && at(x, y - 2); }
function cellOk(x, y) { return x >= 0 && y >= 0 && x < N && y < N && st.L.mask[x][y]; }
function dropGift() { if (st.giftsLeft <= 0) return; for (let tries = 0; tries < 20; tries++) { const x = Math.floor(Math.random() * N); let y = 3; while (y < N && !cellOk(x, y)) y++; if (y < N && st.g[x][y] && !st.g[x][y].gift && !st.crate[x][y]) { st.g[x][y] = { c: -1, gift: true, id: uid++, oy: 0, ox: 0, die: 0 }; st.giftsLeft--; st.giftsOut++; return; } } }
const API = window.__m3 = { newLevel: newLevel, levelDef: levelDef, get st() { return st; } };

// ================= 規則 =================
function at(x, y) { return cellOk(x, y) ? st.g[x][y] : null; }
function same(a, b) { return a && b && a.c >= 0 && a.c === b.c && !a.gift && !b.gift && a.sp !== 'c' && b.sp !== 'c'; }
function findGroups() {
  // 找出所有連線，合併成群組（L/T 形會合在一起）
  const mark = [], groups = [];
  for (let x = 0; x < N; x++) { mark.push([]); for (let y = 0; y < N; y++) mark[x].push(null); }
  const runs = [];
  for (let y = 0; y < N; y++) { let x = 0; while (x < N) { const t = at(x, y); let e = x + 1; while (e < N && same(t, at(e, y))) e++; if (t && t.c >= 0 && t.sp !== 'c' && !t.gift && e - x >= 3) runs.push({ cells: range(x, e).map(function (q) { return [q, y]; }), dir: 'h' }); x = e; } }
  for (let x = 0; x < N; x++) { let y = 0; while (y < N) { const t = at(x, y); let e = y + 1; while (e < N && same(t, at(x, e))) e++; if (t && t.c >= 0 && t.sp !== 'c' && !t.gift && e - y >= 3) runs.push({ cells: range(y, e).map(function (q) { return [x, q]; }), dir: 'v' }); y = e; } }
  // 合併共用格子的連線
  const parent = runs.map(function (_, i) { return i; }), find = function (i) { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const owner = {}; runs.forEach(function (r, i) { r.cells.forEach(function (c) { const k = c[0] + ',' + c[1]; if (owner[k] != null) parent[find(i)] = find(owner[k]); else owner[k] = i; }); });
  const G = {}; runs.forEach(function (r, i) { const k = find(i); (G[k] || (G[k] = [])).push(r); });
  for (const k in G) { const rs = G[k], cells = {}, list = []; rs.forEach(function (r) { r.cells.forEach(function (c) { const kk = c[0] + ',' + c[1]; if (!cells[kk]) { cells[kk] = 1; list.push(c); } }); }); groups.push({ runs: rs, cells: list, max: Math.max.apply(null, rs.map(function (r) { return r.cells.length; })), cross: rs.length > 1 && rs.some(function (r) { return r.dir === 'h'; }) && rs.some(function (r) { return r.dir === 'v'; }) }); }
  return groups;
}
function range(a, b) { const o = []; for (let i = a; i < b; i++) o.push(i); return o; }
// 一輪消除：回傳是否有東西被消掉
function resolveOnce(swapA, swapB) {
  const groups = findGroups(); if (!groups.length) return false;
  const kill = new Map(), create = [];
  for (const gp of groups) {
    const c0 = at(gp.cells[0][0], gp.cells[0][1]).c;
    // 特效生成位置：玩家剛移動的格子優先
    let pos = gp.cells[Math.floor(gp.cells.length / 2)];
    for (const s of [swapA, swapB]) if (s && gp.cells.some(function (c) { return c[0] === s[0] && c[1] === s[1]; })) pos = s;
    if (gp.cross && gp.max < 5) { const h = gp.runs.find(function (r) { return r.dir === 'h'; }), v = gp.runs.find(function (r) { return r.dir === 'v'; }); const inter = h.cells.find(function (a) { return v.cells.some(function (b) { return a[0] === b[0] && a[1] === b[1]; }); }); if (inter && !(swapA || swapB)) pos = inter; }
    let sp = null; if (gp.max >= 5) sp = 'c'; else if (gp.cross) sp = 'w'; else if (gp.max === 4) sp = gp.runs[0].dir === 'h' ? 'v' : 'h';
    st.score += gp.cells.length * 60 * (1 + st.combo * 0.5);
    gp.cells.forEach(function (c) { kill.set(c[0] + ',' + c[1], c); });
    if (sp) create.push({ x: pos[0], y: pos[1], c: c0, sp: sp });
    // 相鄰木箱受傷
    gp.cells.forEach(function (c) { for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) hitCrate(c[0] + d[0], c[1] + d[1]); });
  }
  // 新特效的位置不要被消掉（直接變成特效）
  for (const cr of create) kill.delete(cr.x + ',' + cr.y);
  destroy(Array.from(kill.values()));
  for (const cr of create) { const t = at(cr.x, cr.y); if (t && t.sp && t.sp !== cr.sp) { triggerSpecial(cr.x, cr.y, t); } hitJelly(cr.x, cr.y); collectColor(cr.c); st.g[cr.x][cr.y] = tileOf(cr.c, cr.sp); st.g[cr.x][cr.y].born = 0.3; if (!st.headless) GK.sfx('powerup'); }
  st.combo++;
  return true;
}
function hitCrate(x, y) { if (!cellOk(x, y) || !st.crate[x][y]) return; st.crate[x][y]--; st.score += 100; if (!st.headless) st.fx.push({ k: 'crate', x: x, y: y, t: 0 }); }
function hitJelly(x, y) { if (st.jelly && st.jelly[x][y] > 0) { st.jelly[x][y]--; st.score += 100; } }
function collectColor(c) { if (c >= 0) st.got[c] = (st.got[c] || 0) + 1; }
// 消掉一批格子（特效會連鎖觸發）
function destroy(cells) {
  const queue = cells.slice(), seen = {};
  while (queue.length) {
    const c = queue.shift(), k = c[0] + ',' + c[1]; if (seen[k]) continue; seen[k] = 1;
    if (!cellOk(c[0], c[1])) continue;
    if (st.crate[c[0]][c[1]]) { hitCrate(c[0], c[1]); continue; }
    const t = st.g[c[0]][c[1]]; if (!t) continue;
    if (t.gift) continue;
    st.g[c[0]][c[1]] = null; hitJelly(c[0], c[1]); collectColor(t.c); st.score += 20;
    if (!st.headless) st.fx.push({ k: 'pop', x: c[0], y: c[1], c: t.c, t: 0 });
    if (t.sp) { const more = specialCells(c[0], c[1], t); more.forEach(function (m) { queue.push(m); }); }
  }
}
function triggerSpecial(x, y, t) { destroy(specialCells(x, y, t)); }
function specialCells(x, y, t) {
  const out = [];
  if (t.sp === 'h') { for (let i = 0; i < N; i++) out.push([i, y]); if (!st.headless) st.fx.push({ k: 'beam', dir: 'h', x: x, y: y, t: 0, c: t.c }); GK.sfx('shoot'); }
  else if (t.sp === 'v') { for (let i = 0; i < N; i++) out.push([x, i]); if (!st.headless) st.fx.push({ k: 'beam', dir: 'v', x: x, y: y, t: 0, c: t.c }); GK.sfx('shoot'); }
  else if (t.sp === 'w') { for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push([x + dx, y + dy]); if (!st.headless) st.fx.push({ k: 'boom', x: x, y: y, r: 1.6, t: 0 }); GK.sfx('explode'); }
  else if (t.sp === 'c') { const col = t.target != null ? t.target : mostColor(); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const q = at(i, j); if (q && q.c === col && !q.gift) out.push([i, j]); } if (!st.headless) st.fx.push({ k: 'rainbow', x: x, y: y, t: 0, cells: out.slice() }); GK.sfx('powerup'); }
  return out;
}
function mostColor() { const n = {}; let b = 0, bc = 0; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const q = at(i, j); if (q && q.c >= 0 && !q.sp) { n[q.c] = (n[q.c] || 0) + 1; if (n[q.c] > b) { b = n[q.c]; bc = q.c; } } } return bc; }
// 兩個特效交換：組合技
function comboSwap(a, b) {
  const A = at(a[0], a[1]), B = at(b[0], b[1]); if (!A || !B || A.gift || B.gift) return false;
  const sa = A.sp, sb = B.sp; if (!sa && !sb) return false;
  if (sa === 'c' || sb === 'c') {
    const other = sa === 'c' ? B : A, rb = sa === 'c' ? a : b, op = sa === 'c' ? b : a;
    st.g[rb[0]][rb[1]] = null;
    if (other.sp === 'c') { const all = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) all.push([i, j]); st.g[op[0]][op[1]] = null; if (!st.headless) st.fx.push({ k: 'boom', x: rb[0], y: rb[1], r: 9, t: 0 }); destroy(all); st.score += 5000; return true; }
    if (other.sp) { // 彩虹 + 特效：同色全部變成那種特效再引爆
      const cells = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const q = at(i, j); if (q && q.c === other.c && !q.gift) { q.sp = other.sp === 'w' ? 'w' : (Math.random() < 0.5 ? 'h' : 'v'); cells.push([i, j]); } }
      destroy(cells); st.score += 3000; return true; }
    other.sp = null; const t = { sp: 'c', target: other.c }; destroy(specialCells(rb[0], rb[1], t).concat([op])); return true;
  }
  if (sa && sb) {
    st.g[a[0]][a[1]] = null; st.g[b[0]][b[1]] = null; const x = b[0], y = b[1], cells = [];
    if (sa === 'w' && sb === 'w') { for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) cells.push([x + dx, y + dy]); if (!st.headless) st.fx.push({ k: 'boom', x: x, y: y, r: 2.8, t: 0 }); }
    else if (sa === 'w' || sb === 'w') { for (let i = 0; i < N; i++) for (let d = -1; d <= 1; d++) { cells.push([i, y + d]); cells.push([x + d, i]); } if (!st.headless) { st.fx.push({ k: 'beam', dir: 'h', x: x, y: y, t: 0, c: 1, wide: 1 }); st.fx.push({ k: 'beam', dir: 'v', x: x, y: y, t: 0, c: 1, wide: 1 }); } }
    else { for (let i = 0; i < N; i++) { cells.push([i, y]); cells.push([x, i]); } if (!st.headless) { st.fx.push({ k: 'beam', dir: 'h', x: x, y: y, t: 0, c: A.c }); st.fx.push({ k: 'beam', dir: 'v', x: x, y: y, t: 0, c: B.c }); } }
    GK.sfx('explode'); destroy(cells); st.score += 1500; return true;
  }
  return false;
}
// 重力和補充（木箱固定不動，方塊會穿過木箱往下補）
function gravity() {
  let moved = false;
  for (let x = 0; x < N; x++) {
    const cells = []; for (let y = 0; y < N; y++) if (cellOk(x, y) && !st.crate[x][y]) cells.push(y);
    const tiles = []; for (const y of cells) if (st.g[x][y]) tiles.push({ t: st.g[x][y], y: y });
    const missing = cells.length - tiles.length; if (!missing) continue;
    for (let i = cells.length - 1; i >= 0; i--) {
      const y = cells[i], k = i - missing;
      if (k >= 0) { const o = tiles[k]; if (o.y !== y) { o.t.oy += o.y - y; st.g[x][y] = o.t; moved = true; } else st.g[x][y] = o.t; }
      else { const t = tileOf(Math.floor(Math.random() * st.L.colors)); t.oy = -missing - 0.15; st.g[x][y] = t; moved = true; }
    }
  }
  collectGifts();
  return moved;
}
function collectGifts() {
  for (let x = 0; x < N; x++) { let y = N - 1; while (y >= 0 && (!cellOk(x, y) || st.crate[x][y])) y--; const t = y >= 0 ? st.g[x][y] : null; if (t && t.gift && Math.abs(t.oy) < 0.01) { st.g[x][y] = null; st.giftsDone++; st.giftsOut--; st.score += 1000; if (!st.headless) { st.fx.push({ k: 'gift', x: x, y: y, t: 0 }); GK.sfx('levelup'); } dropGiftLater(); } }
}
function dropGiftLater() { st.needGift = (st.needGift || 0) + 1; }
// 補齊空格的簡單版（headless 用：反覆 gravity 直到沒有空格）
function fillAll() { for (let k = 0; k < 4; k++) { gravity(); for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = st.g[x][y]; if (t) t.oy = 0; } collectGifts(); let empty = false; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (cellOk(x, y) && !st.crate[x][y] && !st.g[x][y]) empty = true; if (!empty) break; } }
function goalsDone() {
  const L = st.L;
  if (L.kind === 'score') return st.score >= L.score;
  if (L.kind === 'collect') return Object.keys(L.goal).every(function (c) { return (st.got[c] || 0) >= L.goal[c]; });
  if (L.kind === 'jelly') return st.jelly.every(function (col) { return col.every(function (v) { return v === 0; }); });
  if (L.kind === 'crate') return st.crate.every(function (col) { return col.every(function (v) { return v === 0; }); });
  if (L.kind === 'gift') return st.giftsDone >= L.gifts;
  return false;
}
function progressText() {
  const L = st.L;
  if (L.kind === 'score') return Math.min(st.score, L.score) + ' / ' + L.score;
  if (L.kind === 'jelly') { let n = 0; st.jelly.forEach(function (c) { c.forEach(function (v) { n += v; }); }); return '剩 ' + n; }
  if (L.kind === 'crate') { let n = 0; st.crate.forEach(function (c) { c.forEach(function (v) { if (v) n++; }); }); return '剩 ' + n; }
  if (L.kind === 'gift') return st.giftsDone + ' / ' + L.gifts;
  return '';
}
function goalLabel() { const L = st.L; return { score: '拿到分數', collect: '收集寶石', jelly: '清除全部' + C.items.jelly.name, crate: '打破全部' + C.items.crate.name, gift: '把' + C.items.gift.name + '送到最下面' }[L.kind]; }
// 有沒有可以走的步
function canSwap(a, b) {
  const A = at(a[0], a[1]), B = at(b[0], b[1]); if (!A || !B || A.gift && B.gift) return false;
  if (A.sp && B.sp || A.sp === 'c' || B.sp === 'c') return !A.gift && !B.gift;
  st.g[a[0]][a[1]] = B; st.g[b[0]][b[1]] = A; const ok = findGroups().length > 0; st.g[a[0]][a[1]] = A; st.g[b[0]][b[1]] = B; return ok;
}
function allMoves() { const out = []; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { if (x < N - 1 && canSwap([x, y], [x + 1, y])) out.push([[x, y], [x + 1, y]]); if (y < N - 1 && canSwap([x, y], [x, y + 1])) out.push([[x, y], [x, y + 1]]); } return out; }
function hasMove() { return allMoves().length > 0; }
function shuffle() {
  for (let tries = 0; tries < 50; tries++) {
    const list = []; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = st.g[x][y]; if (t && !t.gift && !t.sp) list.push(t); }
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const q = list[i]; list[i] = list[j]; list[j] = q; }
    let k = 0; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = st.g[x][y]; if (t && !t.gift && !t.sp) st.g[x][y] = list[k++]; }
    if (!findGroups().length && hasMove()) return;
  }
  // 真的洗不出來：重新產生顏色
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = st.g[x][y]; if (t && !t.gift && !t.sp) { let c; do { c = Math.floor(Math.random() * st.L.colors); } while (makesRun(x, y, c)); t.c = c; } }
}
// 玩家（或機器人）走一步：headless 的話直接把連鎖跑完
function doMove(a, b) {
  if (st.phase !== 'idle' || st.over) return false;
  const A = at(a[0], a[1]), B = at(b[0], b[1]); if (!A || !B || Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) return false;
  if (!canSwap(a, b)) { if (!st.headless) { st.phase = 'swapback'; st.anim = { a: a, b: b, t: 0 }; GK.sfx('click'); } return false; }
  st.moves--; st.combo = 0; st.hint = null; st.idle = 0;
  if (st.headless) { swapCells(a, b); if (!comboSwap(a, b)) { const A2 = at(a[0], a[1]), B2 = at(b[0], b[1]); if (A2 && A2.sp === 'c') { st.g[a[0]][a[1]] = null; destroy(specialCells(a[0], a[1], { sp: 'c', target: B2.c }).concat([a])); } else if (B2 && B2.sp === 'c') { st.g[b[0]][b[1]] = null; destroy(specialCells(b[0], b[1], { sp: 'c', target: A2.c }).concat([b])); } else resolveOnce(a, b); } settleHeadless(); afterMove(); return true; }
  st.phase = 'swap'; st.anim = { a: a, b: b, t: 0 }; GK.sfx('click'); return true;
}
function swapCells(a, b) { const t = st.g[a[0]][a[1]]; st.g[a[0]][a[1]] = st.g[b[0]][b[1]]; st.g[b[0]][b[1]] = t; }
function settleHeadless() { for (let k = 0; k < 60; k++) { fillAll(); if (st.needGift) { while (st.needGift > 0) { st.needGift--; dropGift(); } } if (!resolveOnce()) break; } fillAll(); }
function afterMove() {
  if (goalsDone()) { if (!st.crush) { st.crush = true; if (st.headless) { finish(true); } else { st.phase = 'crush'; st.crushT = 0; } } return; }
  if (st.moves <= 0) { finish(false); return; }
  if (!hasMove()) { shuffle(); if (!st.headless) { st.msg = '沒有步可以走，重新洗牌'; st.msgT = 1.6; } }
}
function finish(win) {
  st.over = true; st.win = win;
  if (win) { st.score += st.moves * 300 * (st.headless ? 1 : 0); const stars = st.score >= st.L.star[2] ? 3 : st.score >= st.L.star[1] ? 2 : 1; st.stars = stars; save.stars[st.n] = Math.max(save.stars[st.n] || 0, stars); save.open = Math.max(save.open, Math.min(NL, st.n + 2)); persist(); }
  if (!st.headless) setTimeout(function () { GK.go('result'); }, 900);
}
API.doMove = doMove; API.allMoves = allMoves; API.canSwap = canSwap;

// ================= 動畫更新 =================
function update(dt) {
  for (const f of st.fx) f.t += dt; st.fx = st.fx.filter(function (f) { return f.t < 0.6; });
  if (st.msgT > 0) st.msgT -= dt; if (st.intro > 0) st.intro -= dt;
  let falling = false;
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = st.g[x][y]; if (!t) continue; if (t.born > 0) t.born -= dt; if (t.oy < 0) { t.vy = (t.vy || 0) + 40 * dt; t.oy = Math.min(0, t.oy + t.vy * dt); if (t.oy === 0) t.vy = 0; falling = true; } }
  if (st.phase === 'swap' || st.phase === 'swapback') {
    st.anim.t += dt; if (st.anim.t < 0.16) return;
    const a = st.anim.a, b = st.anim.b;
    if (st.phase === 'swapback') { if (st.anim.t >= 0.32) st.phase = 'idle'; return; }
    swapCells(a, b);
    if (!comboSwap(a, b)) { const A2 = at(a[0], a[1]), B2 = at(b[0], b[1]); if (A2 && A2.sp === 'c') { st.g[a[0]][a[1]] = null; destroy(specialCells(a[0], a[1], { sp: 'c', target: B2.c }).concat([a])); } else if (B2 && B2.sp === 'c') { st.g[b[0]][b[1]] = null; destroy(specialCells(b[0], b[1], { sp: 'c', target: A2.c }).concat([b])); } else resolveOnce(a, b); }
    st.phase = 'cascade'; st.wait = 0.22; return;
  }
  if (st.phase === 'cascade') {
    st.wait -= dt; if (st.wait > 0) return;
    if (falling) return;
    if (gravity()) return;
    collectGifts(); if (st.needGift || (function () { for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) if (cellOk(x, y) && !st.crate[x][y] && !st.g[x][y]) return true; return false; })()) { if (gravity()) return; }
    // gravity 會放新的方塊（oy<0），等它們掉完
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = st.g[x][y]; if (t && t.oy < 0) return; }
    if (st.needGift) { while (st.needGift > 0) { st.needGift--; dropGift(); } }
    if (resolveOnce()) { st.wait = 0.22; if (st.combo >= 3 && !st.headless) { st.msg = ['好棒！', '太厲害了！', '驚人！', '無敵！'][Math.min(3, st.combo - 3)]; st.msgT = 1.2; GK.sfx('coin'); } return; }
    st.phase = 'idle'; afterMove(); return;
  }
  if (st.phase === 'crush') {
    // 剩下的步數變成直線寶石，一個一個引爆
    st.crushT -= dt; if (st.crushT > 0 || falling) return;
    if (gravity()) return;
    if (resolveOnce()) { st.crushT = 0.2; return; }
    const sp = []; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = at(x, y); if (t && t.sp && !t.gift) sp.push([x, y]); }
    if (sp.length) { destroy([sp[0]]); st.crushT = 0.25; return; }
    if (st.moves > 0) { st.moves--; st.score += 300; const cands = []; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = at(x, y); if (t && !t.sp && !t.gift) cands.push(t); } if (cands.length) { const t = cands[Math.floor(Math.random() * cands.length)]; t.sp = Math.random() < 0.5 ? 'h' : 'v'; t.born = 0.3; GK.sfx('powerup'); } st.crushT = 0.12; return; }
    st.phase = 'done'; finish(true); return;
  }
  if (st.phase === 'idle' && !st.over) { st.idle += dt; if (st.idle > 6 && !st.hint) { const m = allMoves(); if (m.length) st.hint = m[Math.floor(Math.random() * m.length)]; } }
}

// ================= 畫圖 =================
let LY = null;
function layout() { const W = GK.W, H = GK.H, top = 140, bottom = 40, cs = Math.floor(Math.min((W - 16) / N, (H - top - bottom) / N)); return { cs: cs, ox: Math.floor((W - cs * N) / 2), oy: Math.floor(top + (H - top - bottom - cs * N) / 2) }; }
function gem(c, col, sp, x, y, s, born) {
  const P = COL[col] || COL[0], r = s * 0.42 * (born > 0 ? 1 + born * 1.2 : 1);
  c.save(); c.translate(x, y);
  const g = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.1); g.addColorStop(0, P[1]); g.addColorStop(0.5, P[0]); g.addColorStop(1, P[2]); c.fillStyle = g;
  c.beginPath();
  if (col === 0) { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } }
  else if (col === 1) { for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, q = i % 2 ? r * 0.5 : r; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } }
  else if (col === 2) { c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); }
  else if (col === 3) { c.arc(0, 0, r * 0.92, 0, TAU); }
  else if (col === 4) { c.moveTo(-r * 0.85, -r * 0.85); c.lineTo(r * 0.85, -r * 0.85); c.lineTo(r * 0.85, r * 0.85); c.lineTo(-r * 0.85, r * 0.85); }
  else { c.moveTo(0, -r); c.lineTo(r * 0.95, r * 0.75); c.lineTo(-r * 0.95, r * 0.75); }
  c.closePath(); c.fill(); c.strokeStyle = P[2]; c.lineWidth = Math.max(1, s * 0.04); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(-r * 0.28, -r * 0.32, r * 0.28, r * 0.15, -0.6, 0, TAU); c.fill();
  if (sp === 'h' || sp === 'v') { c.save(); if (sp === 'v') c.rotate(Math.PI / 2); c.fillStyle = 'rgba(255,255,255,.9)'; for (let k = -1; k <= 1; k++) c.fillRect(-r * 0.9, k * r * 0.32 - r * 0.06, r * 1.8, r * 0.12); c.restore(); }
  if (sp === 'w') { c.strokeStyle = '#fff'; c.lineWidth = s * 0.08; c.beginPath(); c.arc(0, 0, r * 0.62, 0, TAU); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r * 0.22, 0, TAU); c.fill(); }
  c.restore();
}
function rainbowBall(c, x, y, s) { const r = s * 0.4; c.save(); c.translate(x, y); c.rotate(GK.t * 1.5); for (let i = 0; i < 6; i++) { c.fillStyle = COL[i][0]; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, i / 6 * TAU, (i + 1) / 6 * TAU); c.fill(); } c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(0, 0, r * 0.35, 0, TAU); c.fill(); c.restore(); }
function drawGift(c, x, y, s) { c.save(); c.translate(x, y); const r = s * 0.36; c.fillStyle = '#e83a6a'; c.fillRect(-r, -r * 0.7, r * 2, r * 1.6); c.fillStyle = '#ffd04a'; c.fillRect(-r * 0.18, -r * 0.7, r * 0.36, r * 1.6); c.fillRect(-r, -r * 0.1, r * 2, r * 0.3); c.beginPath(); c.ellipse(-r * 0.35, -r * 0.85, r * 0.35, r * 0.2, -0.5, 0, TAU); c.ellipse(r * 0.35, -r * 0.85, r * 0.35, r * 0.2, 0.5, 0, TAU); c.fill(); c.restore(); }
function cellXY(x, y) { return [LY.ox + (x + 0.5) * LY.cs, LY.oy + (y + 0.5) * LY.cs]; }
function drawBoard(c) {
  const cs = LY.cs;
  // 底板
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { if (!st.L.mask[x][y]) continue; c.fillStyle = (x + y) % 2 ? 'rgba(30,20,60,.78)' : 'rgba(44,30,80,.78)'; c.fillRect(LY.ox + x * cs, LY.oy + y * cs, cs, cs);
    if (st.jelly && st.jelly[x][y]) { c.fillStyle = st.jelly[x][y] > 1 ? 'rgba(255,120,200,.6)' : 'rgba(255,160,220,.38)'; GK.roundRect(LY.ox + x * cs + 2, LY.oy + y * cs + 2, cs - 4, cs - 4, 8, c.fillStyle); if (st.jelly[x][y] > 1) { c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 2; c.stroke(); } } }
  c.strokeStyle = 'rgba(200,170,255,.35)'; c.lineWidth = 2; for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { if (!st.L.mask[x][y]) continue; const X = LY.ox + x * cs, Y = LY.oy + y * cs; if (!cellOk(x - 1, y)) { c.beginPath(); c.moveTo(X, Y); c.lineTo(X, Y + cs); c.stroke(); } if (!cellOk(x + 1, y)) { c.beginPath(); c.moveTo(X + cs, Y); c.lineTo(X + cs, Y + cs); c.stroke(); } if (!cellOk(x, y - 1)) { c.beginPath(); c.moveTo(X, Y); c.lineTo(X + cs, Y); c.stroke(); } if (!cellOk(x, y + 1)) { c.beginPath(); c.moveTo(X, Y + cs); c.lineTo(X + cs, Y + cs); c.stroke(); } }
  // 寶物出口
  if (st.L.kind === 'gift') for (let x = 0; x < N; x++) { let y = N - 1; while (y >= 0 && !cellOk(x, y)) y--; if (y >= 0) { const q = cellXY(x, y); c.fillStyle = 'rgba(255,220,80,.7)'; c.beginPath(); c.moveTo(q[0] - 7, q[1] + cs * 0.5 + 3); c.lineTo(q[0] + 7, q[1] + cs * 0.5 + 3); c.lineTo(q[0], q[1] + cs * 0.5 + 12); c.fill(); } }
  c.save(); c.beginPath(); c.rect(LY.ox, LY.oy, cs * N, cs * N); c.clip();
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
    if (st.crate[x][y]) { const X = LY.ox + x * cs, Y = LY.oy + y * cs; c.fillStyle = '#a8743a'; c.fillRect(X + 3, Y + 3, cs - 6, cs - 6); c.strokeStyle = '#6a4418'; c.lineWidth = 3; c.strokeRect(X + 4, Y + 4, cs - 8, cs - 8); c.beginPath(); c.moveTo(X + 4, Y + 4); c.lineTo(X + cs - 4, Y + cs - 4); if (st.crate[x][y] > 1) { c.moveTo(X + cs - 4, Y + 4); c.lineTo(X + 4, Y + cs - 4); } c.stroke(); continue; }
    const t = st.g[x][y]; if (!t) continue;
    let px = x, py = y + t.oy;
    if ((st.phase === 'swap' || st.phase === 'swapback') && st.anim) { const a = st.anim.a, b = st.anim.b, k = st.phase === 'swap' ? Math.min(1, st.anim.t / 0.16) : (st.anim.t < 0.16 ? st.anim.t / 0.16 : 1 - (st.anim.t - 0.16) / 0.16); if (x === a[0] && y === a[1]) { px += (b[0] - a[0]) * k; py += (b[1] - a[1]) * k; } else if (x === b[0] && y === b[1]) { px += (a[0] - b[0]) * k; py += (a[1] - b[1]) * k; } }
    const q = cellXY(px, py);
    if (st.hint && Math.floor(GK.t * 3) % 2 && st.hint.some(function (h) { return h[0] === x && h[1] === y; })) { c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.arc(q[0], q[1], cs * 0.48, 0, TAU); c.fill(); }
    if (t.gift) drawGift(c, q[0], q[1], cs); else if (t.sp === 'c') rainbowBall(c, q[0], q[1], cs); else gem(c, t.c, t.sp, q[0], q[1], cs, t.born || 0);
    if (st.sel && st.sel[0] === x && st.sel[1] === y) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(LY.ox + x * cs + 2, LY.oy + y * cs + 2, cs - 4, cs - 4); }
  }
  c.restore();
  // 特效
  for (const f of st.fx) { const q = cellXY(f.x, f.y), k = f.t / 0.6;
    if (f.k === 'pop') { c.globalAlpha = 1 - k; c.fillStyle = (COL[f.c] || COL[0])[0]; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; c.beginPath(); c.arc(q[0] + Math.cos(a) * k * cs * 0.7, q[1] + Math.sin(a) * k * cs * 0.7, cs * 0.07 * (1 - k), 0, TAU); c.fill(); } c.globalAlpha = 1; }
    else if (f.k === 'beam') { c.globalAlpha = 1 - k; const w = cs * (f.wide ? 1.6 : 0.5) * (1 - k * 0.5); c.fillStyle = 'rgba(255,255,255,.85)'; if (f.dir === 'h') c.fillRect(LY.ox, q[1] - w / 2, cs * N, w); else c.fillRect(q[0] - w / 2, LY.oy, w, cs * N); c.globalAlpha = 1; }
    else if (f.k === 'boom') { c.globalAlpha = 1 - k; const g = c.createRadialGradient(q[0], q[1], 2, q[0], q[1], cs * f.r * (0.5 + k)); g.addColorStop(0, '#fff'); g.addColorStop(0.5, 'rgba(255,200,80,.7)'); g.addColorStop(1, 'rgba(255,120,40,0)'); c.fillStyle = g; c.beginPath(); c.arc(q[0], q[1], cs * f.r * (0.5 + k), 0, TAU); c.fill(); c.globalAlpha = 1; }
    else if (f.k === 'rainbow') { c.globalAlpha = 1 - k; c.strokeStyle = '#fff'; c.lineWidth = 3; for (const cc of f.cells) { const p2 = cellXY(cc[0], cc[1]); c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] + (p2[0] - q[0]) * Math.min(1, k * 3), q[1] + (p2[1] - q[1]) * Math.min(1, k * 3)); c.stroke(); } c.globalAlpha = 1; }
    else if (f.k === 'crate') { c.globalAlpha = 1 - k; c.fillStyle = '#a8743a'; for (let i = 0; i < 4; i++) c.fillRect(q[0] + (i % 2 ? 1 : -1) * k * cs * 0.6, q[1] - cs * 0.3 + k * k * cs, 6, 6); c.globalAlpha = 1; }
    else if (f.k === 'gift') { c.globalAlpha = 1 - k; drawGift(c, q[0], q[1] + k * cs, cs); c.globalAlpha = 1; } }
}
function hud(c) {
  const W = GK.W, L = st.L;
  GK.roundRect(10, 56, W - 20, 74, 14, 'rgba(20,10,40,.8)');
  GK.text('第 ' + (st.n + 1) + ' 關', 24, 72, { size: 13, align: 'left', color: '#d8c8ff' });
  GK.text(goalLabel(), 24, 96, { size: 14, align: 'left', color: '#ffe9a8' });
  if (L.kind === 'collect') { let k = 0; for (const cc in L.goal) { const x = 40 + k * 86; gem(c, +cc, null, x, 116, 22, 0); GK.text(Math.max(0, L.goal[cc] - (st.got[cc] || 0)) + '', x + 22, 117, { size: 14, align: 'left', color: (st.got[cc] || 0) >= L.goal[cc] ? '#7dffa0' : '#fff' }); k++; } }
  else GK.text(progressText(), 24, 118, { size: 13, align: 'left' });
  GK.text(String(st.moves), W - 56, 84, { size: 30, color: st.moves <= 5 ? '#ff8a7a' : '#fff' }); GK.text('步', W - 56, 112, { size: 11, color: '#c8b8e8' });
  // 分數條和星星
  const bx = W * 0.45, bw = W * 0.3; GK.text(String(st.score), bx + bw / 2, 72, { size: 13, color: '#ffe070' }); GK.bar(bx, 86, bw, 8, st.score / L.star[2], '#ffd04a'); for (let i = 0; i < 3; i++) { const sx2 = bx + bw * L.star[i] / L.star[2]; c.fillStyle = st.score >= L.star[i] ? '#ffd04a' : 'rgba(255,255,255,.3)'; star(c, sx2, 104, 7); }
  if (st.msgT > 0) { c.globalAlpha = Math.min(1, st.msgT * 2); GK.text(st.msg, W / 2, LY.oy + LY.cs * N / 2, { size: 26, color: '#ffe070' }); c.globalAlpha = 1; }
  if (st.intro > 0) { c.globalAlpha = Math.min(1, st.intro); c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, GK.H / 2 - 50, W, 100); GK.text('第 ' + (st.n + 1) + ' 關', W / 2, GK.H / 2 - 18, { size: 16, color: '#d8c8ff' }); GK.text(goalLabel() + (L.kind === 'score' ? ' ' + L.score : ''), W / 2, GK.H / 2 + 12, { size: 20 }); GK.text(L.moves + ' 步之內', W / 2, GK.H / 2 + 38, { size: 13, color: '#c8b8e8' }); c.globalAlpha = 1; }
  if (st.phase === 'crush') GK.text('步數獎勵！', W / 2, LY.oy - 12, { size: 16, color: '#ffe070' });
}
function star(c, x, y, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); }
function bg(c) { if (GK.img('bg')) { GK.background('bg', ['#3b1d5e', '#12081f']); return; } const g = c.createLinearGradient(0, 0, 0, GK.H); g.addColorStop(0, '#3b1d5e'); g.addColorStop(1, '#12081f'); c.fillStyle = g; c.fillRect(0, 0, GK.W, GK.H); c.fillStyle = 'rgba(255,255,255,.08)'; for (let i = 0; i < 30; i++) { const x = (i * 97 % GK.W), y = (i * 151 % GK.H); c.beginPath(); c.arc(x, y, 1 + (i % 3), 0, TAU); c.fill(); } }
// ================= 場景 =================
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👆 滑動交換相鄰的寶石，三個一樣就消除', '✨ 四個一排變直線寶石、L 或 T 形變炸彈、五個一排變彩虹球', '💥 兩個特效寶石交換，會發動組合技', '⭐ 剩下的步數越多，星星越多'].filter(Boolean), buttons: [{ text: save.open > 1 ? '繼續（第 ' + save.open + ' 關）' : '開始', onClick() { GK.go('map'); } }] }); },
  draw(c) { bg(c); }
});
GK.scene('map', {
  enter() { this.scroll = Math.max(0, (save.open - 4)) * 90; },
  update() { const P = GK.pointer; if (P.down) { this.scroll += (P.dy || 0); P.dy = 0; } this.scroll = GK.clamp(this.scroll, 0, (NL - 6) * 90);
    if (GK.pointer.released && Math.abs(P.x - P.startX) + Math.abs(P.y - P.startY) < 10) { for (let i = 0; i < NL; i++) { const q = this.pos(i); if (Math.hypot(P.x - q[0], P.y - q[1]) < 32) { if (i < save.open) GK.go('play', { n: i }); else GK.toast('先過前一關', '#ff9c9c'); return; } } } },
  pos(i) { return [GK.W / 2 + Math.sin(i * 0.9) * GK.W * 0.28, GK.H - 120 - i * 90 + this.scroll]; },
  draw(c) { bg(c);
    c.strokeStyle = 'rgba(255,220,150,.35)'; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); for (let i = 0; i < NL; i++) { const q = this.pos(i); if (i === 0) c.moveTo(q[0], q[1]); else c.lineTo(q[0], q[1]); } c.stroke();
    for (let i = 0; i < NL; i++) { const q = this.pos(i); if (q[1] < -40 || q[1] > GK.H + 40) continue; const open = i < save.open, s = save.stars[i] || 0;
      c.fillStyle = open ? (i === save.open - 1 ? '#ff7ab0' : '#8a5ad8') : '#3a3450'; c.beginPath(); c.arc(q[0], q[1], 28, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke();
      GK.text(open ? String(i + 1) : '🔒', q[0], q[1], { size: 18 });
      for (let k = 0; k < 3; k++) { c.fillStyle = k < s ? '#ffd04a' : 'rgba(255,255,255,.2)'; star(c, q[0] - 16 + k * 16, q[1] + 36, 7); } }
    GK.roundRect(10, 10, GK.W - 20, 44, 12, 'rgba(20,10,40,.8)'); GK.text(C.title + '　★ ' + Object.values(save.stars).reduce(function (a, b) { return a + b; }, 0) + ' / ' + NL * 3, GK.W / 2, 32, { size: 16, color: '#ffe9a8' }); }
});
GK.scene('play', { pausable: true,
  enter(arg) { arg = arg || { n: st ? st.n : 0 }; newLevel(arg.n || 0); GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; LY = layout(); update(Math.min(dt, 1 / 30));
    const P = GK.pointer, cs = LY.cs;
    const cell = function (px, py) { const x = Math.floor((px - LY.ox) / cs), y = Math.floor((py - LY.oy) / cs); return cellOk(x, y) ? [x, y] : null; };
    if (st.phase !== 'idle' || st.over || st.intro > 0.8) { st.dragFrom = null; return; }
    if (P.pressed) { const q = cell(P.x, P.y); st.dragFrom = q; if (q) { if (st.sel && Math.abs(st.sel[0] - q[0]) + Math.abs(st.sel[1] - q[1]) === 1) { const a = st.sel; st.sel = null; st.dragFrom = null; doMove(a, q); return; } st.sel = q; } }
    if (P.down && st.dragFrom) { const dx = P.x - P.startX, dy = P.y - P.startY; if (Math.hypot(dx, dy) > cs * 0.4) { const a = st.dragFrom, b = Math.abs(dx) > Math.abs(dy) ? [a[0] + Math.sign(dx), a[1]] : [a[0], a[1] + Math.sign(dy)]; st.dragFrom = null; st.sel = null; if (cellOk(b[0], b[1])) doMove(a, b); } }
  },
  draw(c) { if (!st) return; LY = layout(); bg(c); drawBoard(c); hud(c); }
});
GK.scene('result', {
  enter() { const win = st.win; GK.sfx(win ? 'win' : 'lose');
    GK.menu({ title: win ? (st.n === NL - 1 ? '全部過關！' : '過關！') : '步數用完了', subtitle: (win ? '★'.repeat(st.stars) + '☆'.repeat(3 - st.stars) + '　' : '') + '分數 ' + st.score, lines: win && st.n === NL - 1 ? [C.ending.text] : win ? [] : ['目標：' + goalLabel() + '（' + progressText() + '）', '小提示：先做特效寶石，再讓兩個特效交換'],
      buttons: (win && st.n < NL - 1 ? [{ text: '下一關', onClick() { GK.go('play', { n: st.n + 1 }); } }] : [{ text: win ? '再玩一次' : '再試一次', onClick() { GK.go('play', { n: st.n }); } }]).concat([{ text: '關卡地圖', style: 'gray', onClick() { GK.go('map'); } }]) }); },
  draw(c) { bg(c); }
});
GK.go('title');
})();
