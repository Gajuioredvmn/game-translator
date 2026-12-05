/* 跑酷（完整版，地鐵跑酷風格）：3D 透視的三條軌道，左右滑換道、上滑跳、下滑滾。
 * 火車（有的有斜坡可以跑上車頂、有的會開過來）、低柵欄、高橫桿、號誌燈；金幣排成直線和弧線。
 * 道具：磁鐵、火箭背包（飛在空中吃金幣）、超級跳鞋、雙倍、滑板護盾。撞到側面會踉蹌，警衛會追上來，再撞一次就被抓。
 * 三個任務完成會提高分數倍率；金幣可以在商店升級道具時間。場景每 1000 公尺換一次。 */
(function () {
'use strict';
const C = GK.config({
  title: '極速跑酷', subtitle: '能跑多遠就跑多遠！', story: '在鐵軌上塗鴉被警衛發現了！快跑！',
  player: { name: '小飛' }, chaser: { name: '警衛' },
  obstacles: [{ id: 'fence', name: '柵欄', desc: '跳過去' }, { id: 'bar', name: '橫桿', desc: '滾過去' }, { id: 'train', name: '火車', desc: '換道閃開，或從斜坡跑上車頂' }, { id: 'light', name: '號誌燈', desc: '跳或滾都可以' }],
  items: { coin: { name: '金幣' }, magnet: { name: '磁鐵' }, jet: { name: '火箭背包' }, shoes: { name: '超級跳鞋' }, double: { name: '雙倍' }, board: { name: '滑板' } },
  zones: [{ name: '城市' }, { name: '海邊' }, { name: '夜晚' }, { name: '工業區' }]
}, ['obstacles', 'zones']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2, LANE = 2.4, TRAIN_H = 3.2, VIEW = 70;
function rr(a, b) { return a + Math.random() * (b - a); }
// ================= 存檔 =================
let save = GK.load('runner', null) || {}; if (!save.coins) save.coins = 0; if (!save.best) save.best = 0; if (!save.mult) save.mult = 1; if (!save.up) save.up = {}; if (!save.mis) save.mis = null; if (!save.done) save.done = 0;
function persist() { GK.save('runner', save); }
const UPG = [{ id: 'magnet', base: 10 }, { id: 'jet', base: 8 }, { id: 'shoes', base: 10 }, { id: 'double', base: 12 }];
function upDur(id) { const u = UPG.find(function (q) { return q.id === id; }); return u.base * (1 + (save.up[id] || 0) * 0.25); }
const MISSIONS = [
  { k: 'coins', d: function (n) { return '一局收集 ' + n + ' 個金幣'; }, n: [150, 300, 500, 800] },
  { k: 'jumps', d: function (n) { return '一局跳 ' + n + ' 次'; }, n: [15, 30, 50, 80] },
  { k: 'rolls', d: function (n) { return '一局滾 ' + n + ' 次'; }, n: [10, 20, 35, 50] },
  { k: 'dist', d: function (n) { return '一局跑 ' + n + ' 公尺'; }, n: [800, 1500, 2500, 4000] },
  { k: 'powers', d: function (n) { return '一局吃 ' + n + ' 個道具'; }, n: [2, 4, 6, 9] },
  { k: 'roofs', d: function (n) { return '在火車車頂跑 ' + n + ' 次'; }, n: [3, 6, 10, 15] }
];
function missions() {
  if (!save.mis || save.mis.length !== 3) { save.mis = [0, 1, 3].map(function (i) { return { i: i, lv: 0 }; }); persist(); }
  return save.mis.map(function (m) { const M = MISSIONS[m.i]; const n = M.n[Math.min(M.n.length - 1, m.lv)]; return { m: m, M: M, n: n, text: M.d(n) }; });
}
// ================= 狀態 =================
let st = null;
function newRun(opts) {
  opts = opts || {};
  st = { t: 0, dist: 0, speed: 14, coins: 0, score: 0, lane: 1, lx: 1, y: 0, vy: 0, roll: 0, stumble: 0, guard: 0, over: false, objs: [], spawnZ: 30, fx: [], stats: { coins: 0, jumps: 0, rolls: 0, dist: 0, powers: 0, roofs: 0 },
    pw: { magnet: 0, jet: 0, shoes: 0, double: 0, board: 0 }, onRoof: false, headless: !!opts.headless, msg: '', msgT: 0, crashT: 0, intro: 1.6, missionDone: [], zone: 0, step: 0 };
  missions();
}
const API = window.__run = { newRun: newRun, get st() { return st; } };
// ================= 產生障礙 =================
// 一排的模式：每條車道放什麼（f 柵欄 b 橫桿 l 號誌燈 t 火車 r 有斜坡的火車 m 開過來的火車 c 金幣 . 空）
const PATTERNS = [
  ['f..', '.f.', '..f', 'b..', '.b.', '..b', 'l..', '.l.', '..l'],
  ['ff.', '.ff', 'f.f', 'bb.', '.bb', 'fb.', '.fb', 'b.f'],
  ['t..', '.t.', '..t', 'tt.', '.tt', 't.t', 'r..', '.r.', '..r', 'rt.', 't.r', '.rt'],
  ['tt.', 't.t', '.tt', 'rtt', 'trt', 'ttr', 'mt.', 't.m', '.tm', 'tfb', 'btf', 'fbt']
];
function spawnRow(z) {
  const lvl = Math.min(3, Math.floor(st.dist / 500)), pool = [];
  for (let i = 0; i <= lvl; i++) pool.push.apply(pool, PATTERNS[i]);
  let pat = pool[Math.floor(Math.random() * pool.length)];
  // 一定留一條能走的路
  if (pat.split('').every(function (c) { return 'tm'.indexOf(c) >= 0; })) pat = pat.slice(0, 2) + 'r';
  let free = [];
  for (let l = 0; l < 3; l++) {
    const k = pat[l];
    if (k === 'f') st.objs.push({ k: 'fence', l: l, z: z });
    else if (k === 'b') st.objs.push({ k: 'bar', l: l, z: z });
    else if (k === 'l') st.objs.push({ k: 'light', l: l, z: z });
    else if (k === 't' || k === 'r' || k === 'm') { const len = k === 'm' ? 14 : rr(14, 26); st.objs.push({ k: 'train', l: l, z: z, len: len, ramp: k === 'r', moving: k === 'm' ? 9 + st.dist / 400 : 0, col: Math.floor(Math.random() * 4) }); }
    else free.push(l);
    if (k === 'r') { for (let j = 0; j < 8; j++) st.objs.push({ k: 'coin', l: l, z: z + 6 + j * 2, h: TRAIN_H + 0.6 }); }
  }
  // 金幣
  if (free.length && Math.random() < 0.75) { const l = free[Math.floor(Math.random() * free.length)], arc = pat[l] === '.' && Math.random() < 0.3; for (let j = 0; j < 8; j++) st.objs.push({ k: 'coin', l: l, z: z - 14 + j * 2, h: arc ? Math.sin(j / 7 * Math.PI) * 2.4 + 0.6 : 0.6 }); }
  else if (Math.random() < 0.5) { const l = Math.floor(Math.random() * 3); if (pat[l] === 'f' || pat[l] === 'l') for (let j = 0; j < 5; j++) st.objs.push({ k: 'coin', l: l, z: z - 4 + j * 2, h: 0.6 + Math.sin(j / 4 * Math.PI) * 2.2 }); }
  if (Math.random() < 0.08 && free.length) { const types = ['magnet', 'jet', 'shoes', 'double', 'board']; st.objs.push({ k: 'pw', t: types[Math.floor(Math.random() * types.length)], l: free[0], z: z - 8, h: 0.8 }); }
}
// ================= 規則 =================
function groundAt(l, z, curY) {
  // 車頂（只有已經在上面，或從斜坡上來才算）
  for (const o of st.objs) {
    if (o.k !== 'train' || o.l !== l) continue;
    const rz = z - o.z; if (rz < 0 || rz > o.len) continue;
    if (o.ramp && rz < 4) return rz / 4 * TRAIN_H;
    if (curY >= TRAIN_H - 0.5) return TRAIN_H;
  }
  return 0;
}
function act(a) {
  if (st.over || st.crashT > 0) return;
  if (a === 'left' && st.lane > 0) { if (blockedSide(st.lane - 1)) { stumble(); } else st.lane--; GK.sfx('click'); }
  else if (a === 'right' && st.lane < 2) { if (blockedSide(st.lane + 1)) { stumble(); } else st.lane++; GK.sfx('click'); }
  else if (a === 'up') { if (st.pw.jet > 0) return; const g = groundAt(st.lane, st.dist, st.y); if (st.y <= g + 0.05) { st.vy = st.pw.shoes > 0 ? 17 : 11.5; st.roll = 0; st.stats.jumps++; GK.sfx('jump'); } }
  else if (a === 'down') { if (st.pw.jet > 0) return; if (st.y > groundAt(st.lane, st.dist, st.y) + 0.1) st.vy = -22; st.roll = 0.6; st.stats.rolls++; GK.sfx('click'); }
}
function blockedSide(l) { for (const o of st.objs) { if (o.k !== 'train' || o.l !== l) continue; const rz = st.dist - o.z; if (rz > 0.5 && rz < o.len && st.y < TRAIN_H - 0.3) return true; } return false; }
function stumble() {
  if (st.stumble > 0) { caught(); return; }
  st.stumble = 5; st.guard = 5; GK.sfx('hurt'); GK.shake(6, 0.25); st.msg = '小心！' + C.chaser.name + '追上來了'; st.msgT = 1.6;
}
function crash(why) {
  if (st.pw.board > 0) { st.pw.board = 0; GK.sfx('explode'); GK.shake(8, 0.3); st.msg = C.items.board.name + '壞了！'; st.msgT = 1.4; st.invul = 1.5; st.objs = st.objs.filter(function (o) { return Math.abs(o.z - st.dist) > 6 || o.k === 'coin'; }); return; }
  st.crashT = 1.2; st.over = true; GK.sfx('explode'); GK.shake(14, 0.5); GK.flash('#fff', 0.2); st.why = why; endRun();
}
function caught() { st.over = true; st.crashT = 1.2; st.why = 'caught'; GK.sfx('lose'); endRun(); }
function endRun() {
  st.stats.dist = Math.floor(st.dist); const before = save.done;
  // 任務
  for (const m of missions()) { if ((st.stats[m.M.k] || 0) >= m.n) { m.m.lv++; save.done++; st.missionDone.push(m.text); if (m.m.lv >= m.M.n.length) { const used = save.mis.map(function (q) { return q.i; }); const nx = MISSIONS.findIndex(function (q, i) { return used.indexOf(i) < 0; }); if (nx >= 0) { m.m.i = nx; m.m.lv = 0; } else m.m.lv = m.M.n.length - 1; } } }
  // 每完成 3 個任務，倍率 +1
  if (Math.floor(save.done / 3) > Math.floor(before / 3)) save.mult = Math.min(30, save.mult + 1);
  save.coins += st.coins; save.best = Math.max(save.best, Math.floor(st.score)); persist();
  if (!st.headless) setTimeout(function () { GK.go('over'); }, 1300);
}
function step(dt, inp) {
  if (st.over) { st.crashT -= dt; return; }
  st.t += dt; if (st.intro > 0) st.intro -= dt; if (st.msgT > 0) st.msgT -= dt; if (st.invul > 0) st.invul -= dt;
  if (inp) for (const a of inp) act(a);
  st.speed = Math.min(30, (14 + st.dist / 180) * (0.85 + DIFF * 0.15));
  const sp = st.speed * (st.pw.jet > 0 ? 1.15 : 1);
  st.dist += sp * dt; st.step += sp * dt;
  st.score += sp * dt * save.mult * 0.5;
  const nz = Math.floor(st.dist / 1000) % 4; if (nz !== st.zone) { st.zone = nz; st.msg = C.zones[nz].name; st.msgT = 2; }
  for (const k in st.pw) if (st.pw[k] > 0 && k !== 'board') st.pw[k] -= dt;
  if (st.stumble > 0) st.stumble -= dt; if (st.guard > 0) st.guard -= dt;
  st.lx += (st.lane - st.lx) * Math.min(1, dt * 14);
  // 垂直
  const g = groundAt(st.lane, st.dist, st.y);
  if (st.pw.jet > 0) { st.y += (7 - st.y) * Math.min(1, dt * 3); st.vy = 0; }
  else { st.vy -= (st.roll > 0 && st.y > g ? 60 : 34) * dt; st.y += st.vy * dt; if (st.y <= g) { if (g > 0 && st.y < g - 0.6) { /* 撞到車頭 */ } st.y = g; st.vy = 0; } }
  if (st.roll > 0) st.roll -= dt;
  const was = st.onRoof; st.onRoof = st.y >= TRAIN_H - 0.05 && g >= TRAIN_H - 0.05; if (st.onRoof && !was) st.stats.roofs++;
  // 移動的火車
  for (const o of st.objs) if (o.moving) o.z -= o.moving * dt;
  // 產生
  while (st.spawnZ < st.dist + VIEW) { spawnRow(st.spawnZ); st.spawnZ += Math.max(9, 17 - st.dist / 400) * rr(0.9, 1.25); }
  // 碰撞
  const pz = st.dist, mag = st.pw.magnet > 0 || st.pw.jet > 0;
  for (const o of st.objs) {
    if (o.dead) continue;
    if (o.k === 'coin') {
      if (mag && Math.abs(o.z - pz) < 12 && (o.h < 4 || st.pw.jet > 0)) { o.l2 = (o.l2 == null ? o.l : o.l2) + (st.lx - (o.l2 == null ? o.l : o.l2)) * Math.min(1, dt * 10); o.z += (pz - o.z) * Math.min(1, dt * 8); o.h += (st.y + 0.8 - o.h) * Math.min(1, dt * 8); }
      const ol = o.l2 != null ? o.l2 : o.l;
      if (Math.abs(o.z - pz) < 1.1 && Math.abs(ol - st.lx) < 0.5 && Math.abs(o.h - (st.y + 0.8)) < 1.4) { o.dead = true; st.coins += st.pw.double > 0 ? 2 : 1; st.stats.coins += st.pw.double > 0 ? 2 : 1; st.score += 10 * save.mult; if (!st.headless) GK.sfx('coin'); }
      continue;
    }
    if (o.k === 'pw') { if (Math.abs(o.z - pz) < 1.2 && o.l === st.lane && st.y < o.h + 2) { o.dead = true; st.stats.powers++; if (o.t === 'board') st.pw.board = 1; else st.pw[o.t] = upDur(o.t); if (o.t === 'jet') { st.vy = 0; for (let j = 0; j < 30; j++) st.objs.push({ k: 'coin', l: (Math.floor(j / 10) + st.lane) % 3, z: pz + 12 + j * 3, h: 7.6 }); } GK.sfx('powerup'); st.msg = C.items[o.t].name + '！'; st.msgT = 1.4; } continue; }
    if (st.pw.jet > 0 || st.invul > 0) continue;
    if (o.l !== st.lane) continue;
    const rz = pz - o.z;
    if (o.k === 'train') {
      if (rz < -0.6 || rz > o.len) continue;
      if (o.ramp && rz < 4) continue;
      if (st.y >= TRAIN_H - 0.5) continue;
      if (rz < 0.8) crash('train');
      continue;
    }
    if (Math.abs(rz) > 0.5) continue;
    if (o.k === 'fence' && st.y < 1.0) crash('fence');
    else if (o.k === 'bar' && !(st.roll > 0) && st.y < 2.6) crash('bar');
    else if (o.k === 'light' && st.y < 1.0 && !(st.roll > 0)) crash('light');
  }
  st.objs = st.objs.filter(function (o) { return !o.dead && o.z + (o.len || 0) > st.dist - 6; });
  // 換道撞火車側面
  if (Math.abs(st.lx - st.lane) > 0.3) { for (const o of st.objs) if (o.k === 'train' && Math.abs(o.l - st.lx) < 0.45 && o.l !== st.lane && st.dist - o.z > 0 && st.dist - o.z < o.len && st.y < TRAIN_H - 0.3) { st.lane = Math.round(st.lx + (st.lx < st.lane ? -0.5 : 0.5)); st.lane = GK.clamp(Math.round(st.lx), 0, 2); stumble(); break; } }
  for (const f of st.fx) f.t += dt; st.fx = st.fx.filter(function (f) { return f.t < 0.6; });
}
API.step = step; API.act = act; API.groundAt = groundAt;

// ================= 畫圖：透視 =================
let W = 0, H = 0, HOR = 0, F = 0, CAMH = 0;
const ZONE = [
  { sky: ['#6ab8ff', '#cfe8ff'], ground: '#8a8a7a', bld: ['#c87a5a', '#d8a868', '#8aa0b8', '#b8b0a0'], wall: '#a8a090' },
  { sky: ['#4ac0ff', '#fff0c8'], ground: '#e8d8a8', bld: ['#ffffff', '#ffd8a0', '#a0e0ff', '#ffb0b0'], wall: '#f0e0c0', sea: true },
  { sky: ['#0a0a2a', '#3a2a5a'], ground: '#4a4a52', bld: ['#2a2a40', '#3a3450', '#28283a', '#40304a'], wall: '#3a3a48', night: true },
  { sky: ['#c8a070', '#f0d8b0'], ground: '#7a6a5a', bld: ['#8a6a4a', '#6a6a6a', '#9a5a3a', '#7a7a6a'], wall: '#8a7a6a', ind: true }
];
function setup() { W = GK.W; H = GK.H; HOR = H * 0.36; F = Math.min(W, H) * 0.9; CAMH = 3.4; }
function proj(x, y, z) { const dz = Math.max(0.3, z); return [W / 2 + (x * F) / dz, HOR + ((CAMH - y) * F) / dz, F / dz]; }
function laneX(l) { return (l - 1) * LANE; }
function drawScene(c) {
  const Z = ZONE[st.zone], camZ = st.dist - 5.5, cx = laneX(st.lx) * 0.55;
  // 天空
  const g = c.createLinearGradient(0, 0, 0, HOR); g.addColorStop(0, Z.sky[0]); g.addColorStop(1, Z.sky[1]); c.fillStyle = g; c.fillRect(0, 0, W, HOR + 2);
  if (Z.night) { c.fillStyle = '#fff'; for (let i = 0; i < 40; i++) c.fillRect((i * 97) % W, (i * 41) % (HOR * 0.8), 1.5, 1.5); c.fillStyle = '#fff8d8'; c.beginPath(); c.arc(W * 0.78, HOR * 0.3, 18, 0, TAU); c.fill(); }
  else { c.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 4; i++) { const x = ((i * 220 - st.t * 6) % (W + 200) + W + 200) % (W + 200) - 100; c.beginPath(); c.ellipse(x, HOR * (0.2 + i * 0.12), 50, 14, 0, 0, TAU); c.fill(); } }
  if (Z.sea) { c.fillStyle = '#3a9ad8'; c.fillRect(0, HOR - 12, W, 14); }
  // 遠景城市剪影
  c.fillStyle = Z.night ? '#1a1a30' : 'rgba(80,100,130,.35)'; for (let i = 0; i < 14; i++) { const bw = W / 10, bh = 20 + ((i * 37) % 60); c.fillRect(i * bw * 0.8 - 10, HOR - bh, bw * 0.7, bh); }
  // 地面
  c.fillStyle = Z.ground; c.fillRect(0, HOR, W, H - HOR);
  // 兩側建築（依距離排序）
  const items = [];
  const seg = 8, z0 = Math.floor(camZ / seg) * seg;
  for (let z = z0 + VIEW; z >= z0; z -= seg) { for (const side of [-1, 1]) { const hsh = Math.abs(Math.sin(z * 12.9898 + side * 78.233) * 43758.5453) % 1; items.push({ z: z - camZ, draw: building(side, z - camZ, hsh, Z) }); } }
  // 軌道
  for (let l = 0; l < 3; l++) { const x = laneX(l) - cx; const a = proj(x - 0.9, 0, 0.6), b = proj(x + 0.9, 0, 0.6), d = proj(x - 0.9, 0, VIEW), e = proj(x + 0.9, 0, VIEW); c.fillStyle = 'rgba(70,60,50,.55)'; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.lineTo(d[0], d[1]); c.fill(); }
  // 枕木
  c.fillStyle = Z.night ? '#3a2a20' : '#6a4a2a'; for (let z = Math.ceil(camZ / 1.2) * 1.2; z < camZ + VIEW * 0.6; z += 1.2) { const rz = z - camZ; if (rz < 0.6) continue; for (let l = 0; l < 3; l++) { const x = laneX(l) - cx, a = proj(x - 1.0, 0, rz), b = proj(x + 1.0, 0, rz); c.fillRect(a[0], a[1] - Math.max(1, a[2] * 0.06), b[0] - a[0], Math.max(1, a[2] * 0.12)); } }
  // 鐵軌
  c.strokeStyle = '#c8ccd4'; for (let l = 0; l < 3; l++) for (const off of [-0.6, 0.6]) { const x = laneX(l) - cx + off, a = proj(x, 0, 0.6), b = proj(x, 0, VIEW); c.lineWidth = 2; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
  // 物件
  for (const o of st.objs) { const rz = o.z - camZ; if (rz + (o.len || 0) < 0.4 || rz > VIEW) continue; items.push({ z: rz, draw: objDraw(o, rz, cx) }); }
  items.push({ z: 5.5, draw: function (c2) { drawPlayer(c2, cx); } });
  if (st.guard > 0 || st.over && st.why === 'caught') items.push({ z: st.over ? 4.6 : 2.6 + Math.max(0, 2 - st.guard) * 0, draw: function (c2) { drawGuard(c2, cx); } });
  items.sort(function (a, b) { return b.z - a.z; });
  for (const it of items) it.draw(c);
  // 霧
  const fc = Z.night ? '20,20,40' : '220,230,240', fog = c.createLinearGradient(0, HOR - H * 0.06, 0, HOR + H * 0.08); fog.addColorStop(0, 'rgba(' + fc + ',0)'); fog.addColorStop(0.45, 'rgba(' + fc + ',.5)'); fog.addColorStop(1, 'rgba(' + fc + ',0)'); c.fillStyle = fog; c.fillRect(0, HOR - H * 0.06, W, H * 0.14);
}
function building(side, rz, h, Z) {
  return function (c) {
    if (rz < 0.5) return;
    const x0 = side * (LANE * 1.5 + 1.6) - laneX(st.lx) * 0.55, depth = 7, hh = 6 + h * 10, x1 = x0 + side * 6;
    const a = proj(x0, 0, rz), b = proj(x0, hh, rz), cc = proj(x0, hh, rz + depth), d = proj(x0, 0, rz + depth), e = proj(x1, hh, rz), f = proj(x1, 0, rz);
    const col = Z.bld[Math.floor(h * 4) % 4];
    if (Z.sea && side > 0) { if (h > 0.5) { c.fillStyle = '#8a6a3a'; c.fillRect(a[0] - 2, b[1] + (a[1] - b[1]) * 0.5, 4, (a[1] - b[1]) * 0.5); c.fillStyle = '#3a9a3a'; c.beginPath(); c.arc(a[0], b[1] + (a[1] - b[1]) * 0.5, a[2] * 1.2, 0, TAU); c.fill(); } return; }
    c.fillStyle = GK.shade(col, -0.25); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(cc[0], cc[1]); c.lineTo(d[0], d[1]); c.fill();
    c.fillStyle = col; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.lineTo(f[0], f[1]); c.fill();
    // 窗戶
    const rows = Math.floor(hh / 2.2), win = Z.night ? '#ffd88a' : 'rgba(40,60,90,.55)';
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) { const wy = 1.2 + r * 2.2, wz = rz + 1.5 + k * 3; const p1 = proj(x0, wy + 1.1, wz), p2 = proj(x0, wy, wz + 1.6); if (Z.night && (r + k + Math.floor(h * 10)) % 3 === 0) continue; c.fillStyle = win; c.beginPath(); c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], proj(x0, wy + 1.1, wz + 1.6)[1]); c.lineTo(p2[0], p2[1]); c.lineTo(p1[0], proj(x0, wy, wz)[1]); c.fill(); }
    if (Z.ind && h > 0.7) { const t1 = proj(x0 + side * 2, hh, rz + 2), t2 = proj(x0 + side * 2, hh + 5, rz + 2); c.fillStyle = '#6a5a4a'; c.fillRect(t1[0] - t1[2] * 0.4, t2[1], t1[2] * 0.8, t1[1] - t2[1]); c.fillStyle = 'rgba(200,200,200,.5)'; c.beginPath(); c.arc(t2[0], t2[1] - t1[2] * (0.5 + (st.t % 2)), t1[2] * (0.6 + (st.t % 2) * 0.4), 0, TAU); c.fill(); }
  };
}
const TCOL = [['#d84a3a', '#a8301e'], ['#3a8ad8', '#22589a'], ['#e8b83a', '#a87e1a'], ['#5aa85a', '#3a7a3a']];
function objDraw(o, rz, cx) {
  return function (c) {
    const x = laneX(o.l2 != null ? o.l2 : o.l) - cx;
    if (o.k === 'coin') { const p = proj(x, o.h, rz); if (rz < 0.5) return; const r = p[2] * 0.32, w = Math.abs(Math.cos(st.t * 5 + o.z)); c.fillStyle = '#c8901a'; c.beginPath(); c.ellipse(p[0], p[1], Math.max(1, r * w), r, 0, 0, TAU); c.fill(); c.fillStyle = '#ffe070'; c.beginPath(); c.ellipse(p[0], p[1], Math.max(0.6, r * 0.7 * w), r * 0.7, 0, 0, TAU); c.fill(); return; }
    if (o.k === 'pw') { const p = proj(x, o.h + Math.sin(st.t * 4) * 0.2, rz); if (rz < 0.5) return; const r = p[2] * 0.5; c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(p[0], p[1], r * 1.3, 0, TAU); c.fill(); pwIcon(c, o.t, p[0], p[1], r); return; }
    if (o.k === 'fence') { const a = proj(x - 1.0, 0, rz), b = proj(x + 1.0, 1.0, rz); c.fillStyle = '#e8e8e8'; c.fillRect(a[0], b[1], b[0] - a[0], a[1] - b[1]); c.fillStyle = '#e83a3a'; for (let k = 0; k < 4; k++) { if (k % 2) continue; c.fillRect(a[0] + (b[0] - a[0]) * k / 4, b[1], (b[0] - a[0]) / 4, (a[1] - b[1]) * 0.5); } c.fillStyle = '#5a5a5a'; c.fillRect(a[0], b[1] + (a[1] - b[1]) * 0.5, (b[0] - a[0]) * 0.08, (a[1] - b[1]) * 0.5); c.fillRect(b[0] - (b[0] - a[0]) * 0.08, b[1] + (a[1] - b[1]) * 0.5, (b[0] - a[0]) * 0.08, (a[1] - b[1]) * 0.5); return; }
    if (o.k === 'bar') { const a = proj(x - 1.1, 0, rz), b = proj(x + 1.1, 2.6, rz), m = proj(x, 1.8, rz); c.fillStyle = '#5a5a62'; c.fillRect(a[0], b[1], (b[0] - a[0]) * 0.07, a[1] - b[1]); c.fillRect(b[0] - (b[0] - a[0]) * 0.07, b[1], (b[0] - a[0]) * 0.07, a[1] - b[1]); c.fillStyle = '#ffd03a'; c.fillRect(a[0], b[1], b[0] - a[0], (m[1] - b[1]) * 0.6); c.fillStyle = '#1a1a1a'; for (let k = 0; k < 5; k++) c.fillRect(a[0] + (b[0] - a[0]) * k / 5 + (b[0] - a[0]) * 0.05, b[1], (b[0] - a[0]) * 0.08, (m[1] - b[1]) * 0.6); return; }
    if (o.k === 'light') { const a = proj(x, 0, rz), b = proj(x, 1.0, rz), r = a[2] * 0.35; c.fillStyle = '#3a3a42'; c.fillRect(a[0] - r * 0.25, b[1], r * 0.5, a[1] - b[1]); c.fillStyle = '#2a2a30'; c.fillRect(a[0] - r, b[1] - r * 1.4, r * 2, r * 1.6); c.fillStyle = Math.floor(st.t * 3) % 2 ? '#ff3a3a' : '#5a1a1a'; c.beginPath(); c.arc(a[0], b[1] - r * 0.6, r * 0.5, 0, TAU); c.fill(); return; }
    if (o.k === 'train') {
      const z0 = Math.max(0.5, rz), z1 = rz + o.len; if (z1 < 0.5) return; const col = TCOL[o.col];
      const fl = proj(x - 1.15, 0, z0), fr = proj(x + 1.15, 0, z0), tl = proj(x - 1.15, TRAIN_H, z0), tr = proj(x + 1.15, TRAIN_H, z0), bl = proj(x - 1.15, TRAIN_H, z1), br = proj(x + 1.15, TRAIN_H, z1), dl = proj(x - 1.15, 0, z1), dr = proj(x + 1.15, 0, z1);
      // 側面（看得到的那一側）
      c.fillStyle = col[1];
      if (x > 0.1) { c.beginPath(); c.moveTo(fl[0], fl[1]); c.lineTo(tl[0], tl[1]); c.lineTo(bl[0], bl[1]); c.lineTo(dl[0], dl[1]); c.fill(); }
      if (x < -0.1) { c.beginPath(); c.moveTo(fr[0], fr[1]); c.lineTo(tr[0], tr[1]); c.lineTo(br[0], br[1]); c.lineTo(dr[0], dr[1]); c.fill(); }
      // 車頂
      c.fillStyle = GK.shade(col[0], 0.25); c.beginPath(); c.moveTo(tl[0], tl[1]); c.lineTo(tr[0], tr[1]); c.lineTo(br[0], br[1]); c.lineTo(bl[0], bl[1]); c.fill();
      if (o.ramp) { const r0 = proj(x - 1.15, 0, rz), r1 = proj(x + 1.15, 0, rz), r2 = proj(x + 1.15, TRAIN_H, rz + 4), r3 = proj(x - 1.15, TRAIN_H, rz + 4); if (rz > 0.5) { c.fillStyle = '#9a9aa2'; c.beginPath(); c.moveTo(r0[0], r0[1]); c.lineTo(r1[0], r1[1]); c.lineTo(r2[0], r2[1]); c.lineTo(r3[0], r3[1]); c.fill(); c.strokeStyle = '#6a6a72'; c.lineWidth = 1; for (let k = 1; k < 5; k++) { const q0 = proj(x - 1.15, TRAIN_H * k / 5, rz + 4 * k / 5), q1 = proj(x + 1.15, TRAIN_H * k / 5, rz + 4 * k / 5); c.beginPath(); c.moveTo(q0[0], q0[1]); c.lineTo(q1[0], q1[1]); c.stroke(); } } return; }
      // 車頭
      if (rz > 0.5) { c.fillStyle = col[0]; c.fillRect(fl[0], tl[1], fr[0] - fl[0], fl[1] - tl[1]); const ww = fr[0] - fl[0], hh = fl[1] - tl[1]; c.fillStyle = '#2a3a5a'; c.fillRect(fl[0] + ww * 0.12, tl[1] + hh * 0.14, ww * 0.76, hh * 0.32); c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(fl[0] + ww * 0.14, tl[1] + hh * 0.16, ww * 0.2, hh * 0.12); c.fillStyle = o.moving ? '#fff6a0' : '#e8e0c8'; c.beginPath(); c.arc(fl[0] + ww * 0.2, tl[1] + hh * 0.7, ww * 0.07, 0, TAU); c.arc(fl[0] + ww * 0.8, tl[1] + hh * 0.7, ww * 0.07, 0, TAU); c.fill(); c.fillStyle = '#1a1a1a'; c.fillRect(fl[0], fl[1] - hh * 0.08, ww, hh * 0.08);
        if (o.moving && rz < 30) { c.fillStyle = 'rgba(255,240,160,.25)'; c.beginPath(); c.moveTo(fl[0] + ww * 0.2, tl[1] + hh * 0.7); c.lineTo(fl[0] - ww, fl[1] + hh); c.lineTo(fr[0] + ww, fr[1] + hh); c.lineTo(fl[0] + ww * 0.8, tl[1] + hh * 0.7); c.fill(); } }
    }
  };
}
function pwIcon(c, t, x, y, r) {
  c.save(); c.translate(x, y);
  if (t === 'magnet') { c.strokeStyle = '#e83a3a'; c.lineWidth = r * 0.45; c.beginPath(); c.arc(0, -r * 0.1, r * 0.55, Math.PI, 0, true); c.stroke(); c.fillStyle = '#ddd'; c.fillRect(-r * 0.78, -r * 0.2, r * 0.45, r * 0.4); c.fillRect(r * 0.33, -r * 0.2, r * 0.45, r * 0.4); }
  else if (t === 'jet') { c.fillStyle = '#8a8a9a'; c.fillRect(-r * 0.6, -r * 0.7, r * 0.5, r * 1.2); c.fillRect(r * 0.1, -r * 0.7, r * 0.5, r * 1.2); c.fillStyle = '#ff8a2a'; c.beginPath(); c.moveTo(-r * 0.55, r * 0.5); c.lineTo(-r * 0.35, r); c.lineTo(-r * 0.15, r * 0.5); c.moveTo(r * 0.15, r * 0.5); c.lineTo(r * 0.35, r); c.lineTo(r * 0.55, r * 0.5); c.fill(); }
  else if (t === 'shoes') { c.fillStyle = '#3aa8ff'; c.beginPath(); c.moveTo(-r * 0.7, r * 0.4); c.lineTo(-r * 0.5, -r * 0.4); c.lineTo(0, -r * 0.4); c.lineTo(r * 0.2, 0); c.lineTo(r * 0.8, r * 0.1); c.lineTo(r * 0.8, r * 0.4); c.closePath(); c.fill(); c.fillStyle = '#fff'; c.fillRect(-r * 0.7, r * 0.3, r * 1.5, r * 0.15); c.fillStyle = '#5aff8a'; c.beginPath(); c.moveTo(-r * 0.6, -r * 0.3); c.lineTo(-r, -r * 0.6); c.lineTo(-r * 0.5, -r * 0.1); c.fill(); }
  else if (t === 'double') { c.fillStyle = '#ffd04a'; c.beginPath(); c.arc(0, 0, r * 0.8, 0, TAU); c.fill(); c.fillStyle = '#a86010'; c.font = '900 ' + Math.round(r) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('×2', 0, 1); }
  else if (t === 'board') { c.rotate(-0.3); c.fillStyle = '#c83aff'; GK.roundRect(-r, -r * 0.25, r * 2, r * 0.5, r * 0.25, '#c83aff'); c.fillStyle = '#ffd04a'; c.fillRect(-r * 0.3, -r * 0.2, r * 0.6, r * 0.4); }
  c.restore();
}
function drawPlayer(c, cx) {
  const x = laneX(st.lx) - cx, g = proj(x, 0, 5.5), p = proj(x, st.y, 5.5), s = p[2] / 100 * 2.2;
  // 影子
  const sh = proj(x, groundAt(st.lane, st.dist, st.y), 5.5); c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(sh[0], sh[1], 26 * s, 8 * s, 0, 0, TAU); c.fill();
  c.save(); c.translate(p[0], p[1]); c.scale(s, s);
  if (st.over && st.why !== 'caught') { c.rotate(0.3); }
  const run = Math.sin(st.step * 1.6), air = st.y > groundAt(st.lane, st.dist, st.y) + 0.1, roll = st.roll > 0 && !air;
  if (st.pw.board > 0) { c.fillStyle = '#c83aff'; GK.roundRect(-30, -6, 60, 10, 5, '#c83aff'); c.fillStyle = '#ffd04a'; c.fillRect(-10, -5, 20, 8); c.translate(0, -8); }
  if (st.pw.jet > 0) { c.fillStyle = '#8a8a9a'; c.fillRect(-18, -86, 14, 34); c.fillRect(4, -86, 14, 34); const fl = 16 + Math.random() * 10; c.fillStyle = '#ffb030'; c.beginPath(); c.moveTo(-17, -52); c.lineTo(-11, -52 + fl); c.lineTo(-5, -52); c.moveTo(5, -52); c.lineTo(11, -52 + fl); c.lineTo(17, -52); c.fill(); }
  if (roll) { c.fillStyle = '#3a6ad0'; c.beginPath(); c.arc(0, -24, 24, 0, TAU); c.fill(); c.fillStyle = '#e8402a'; c.beginPath(); c.arc(0, -30, 18, Math.PI, 0); c.fill(); c.fillStyle = '#2a2a2a'; c.beginPath(); c.arc(0, -26, 14, 0.2, Math.PI - 0.2); c.fill(); c.restore(); return; }
  // 腿（背面）
  const la = air ? -0.6 : run * 0.7, lb = air ? 0.4 : -run * 0.7;
  c.strokeStyle = '#2a3a6a'; c.lineWidth = 12; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-8, -40); c.lineTo(-8 + Math.sin(la) * 8, -20 + (air ? -6 : 0)); c.lineTo(-8 + Math.sin(la) * 4, -4 - Math.max(0, la) * 14); c.stroke();
  c.beginPath(); c.moveTo(8, -40); c.lineTo(8 + Math.sin(lb) * 8, -20); c.lineTo(8 + Math.sin(lb) * 4, -4 - Math.max(0, lb) * 14); c.stroke();
  c.fillStyle = st.pw.shoes > 0 ? '#3aa8ff' : '#f0f0f0'; c.fillRect(-15 + Math.sin(la) * 4, -6 - Math.max(0, la) * 14, 14, 8); c.fillRect(1 + Math.sin(lb) * 4, -6 - Math.max(0, lb) * 14, 14, 8);
  // 身體（帽T背面）
  c.fillStyle = '#e8402a'; GK_rr(c, -18, -80, 36, 44, 10); c.fillStyle = '#c8301e'; c.fillRect(-18, -44, 36, 6);
  // 手
  c.strokeStyle = '#e8402a'; c.lineWidth = 10; c.beginPath(); c.moveTo(-16, -72); c.lineTo(-26, -56 + run * 8 * (air ? 0 : 1)); c.moveTo(16, -72); c.lineTo(26, -56 - run * 8 * (air ? 0 : 1)); c.stroke();
  c.fillStyle = '#f4c89a'; c.beginPath(); c.arc(-26, -54 + run * 8 * (air ? 0 : 1), 5, 0, TAU); c.arc(26, -54 - run * 8 * (air ? 0 : 1), 5, 0, TAU); c.fill();
  // 頭（後腦）和帽子
  c.fillStyle = '#3a2a1a'; c.beginPath(); c.arc(0, -92, 15, 0, TAU); c.fill();
  c.fillStyle = '#2a5ab0'; c.beginPath(); c.arc(0, -96, 16, Math.PI, 0); c.fill(); c.fillRect(-6, -84, 12, 4);
  c.fillStyle = '#ffd04a'; c.fillRect(-14, -72, 28, 5);
  c.restore();
}
function GK_rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fill(); }
function drawGuard(c, cx) {
  const z = st.over ? 4.6 : 3.2, x = laneX(st.lx) - cx - (st.over ? 0 : 0.9), p = proj(x, 0, z), s = p[2] / 100 * 2.2;
  c.save(); c.translate(p[0], p[1]); c.scale(s, s); const run = Math.sin(st.t * 14);
  c.strokeStyle = '#1a2a4a'; c.lineWidth = 13; c.lineCap = 'round'; c.beginPath(); c.moveTo(-9, -42); c.lineTo(-9 + run * 6, -4); c.moveTo(9, -42); c.lineTo(9 - run * 6, -4); c.stroke();
  c.fillStyle = '#2a4a8a'; GK_rr(c, -22, -88, 44, 50, 10); c.fillStyle = '#e8c040'; c.beginPath(); c.arc(-8, -72, 4, 0, TAU); c.fill();
  c.strokeStyle = '#2a4a8a'; c.lineWidth = 11; c.beginPath(); c.moveTo(-20, -80); c.lineTo(-30, -96 - run * 6); c.moveTo(20, -80); c.lineTo(30, -96 + run * 6); c.stroke();
  c.fillStyle = '#f0c8a0'; c.beginPath(); c.arc(0, -100, 15, 0, TAU); c.fill(); c.fillStyle = '#1a2a4a'; c.fillRect(-17, -116, 34, 8); c.fillRect(-12, -124, 24, 10); c.fillStyle = '#e8c040'; c.fillRect(-3, -122, 6, 5);
  c.restore();
}
function hud(c) {
  GK.text(String(Math.floor(st.score)).padStart(7, '0'), W / 2, 22, { size: 20 });
  GK.text('×' + save.mult, W / 2 + 70, 22, { size: 13, color: '#ffd04a', align: 'left' });
  c.fillStyle = '#ffd04a'; c.beginPath(); c.arc(18, 22, 8, 0, TAU); c.fill(); GK.text(String(st.coins), 32, 22, { size: 16, align: 'left' });
  GK.text(Math.floor(st.dist) + ' m', 12, 46, { size: 12, align: 'left', color: '#e0e8f0' });
  let k = 0; for (const t of ['magnet', 'jet', 'shoes', 'double']) { if (st.pw[t] > 0) { const y = 76 + k * 34; pwIcon(c, t, 22, y, 11); GK.bar(38, y - 3, 60, 6, st.pw[t] / upDur(t), '#7ad0ff'); k++; } }
  if (st.pw.board > 0) { pwIcon(c, 'board', 22, 76 + k * 34, 11); }
  if (st.msgT > 0) { c.globalAlpha = Math.min(1, st.msgT * 2); GK.text(st.msg, W / 2, H * 0.2, { size: 20, color: '#ffe070' }); c.globalAlpha = 1; }
  if (st.intro > 0) { c.globalAlpha = Math.min(1, st.intro); GK.text('滑動手指：← → 換道　↑ 跳　↓ 滾', W / 2, H * 0.8, { size: 14 }); c.globalAlpha = 1; }
}
// ================= 場景 =================
GK.scene('title', {
  enter() { const ms = missions(); GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👈👉 左右滑換軌道，👆 上滑跳，👇 下滑滾', '🚂 有斜坡的火車可以跑上車頂', '📋 任務：' + ms.map(function (m) { return m.text; }).join('、'), '分數倍率 ×' + save.mult + '（完成 3 個任務 +1）　最高分 ' + save.best].filter(Boolean),
    buttons: [{ text: '開始跑！', onClick() { GK.go('play'); } }, { text: '商店（🪙 ' + save.coins + '）', style: 'blue', onClick() { GK.go('shop'); } }] }); },
  draw(c) { if (GK.img('bg')) GK.background('bg', ['#6ab8ff', '#cfe8ff']); else { const g = c.createLinearGradient(0, 0, 0, GK.H); g.addColorStop(0, '#6ab8ff'); g.addColorStop(1, '#2a3a55'); c.fillStyle = g; c.fillRect(0, 0, GK.W, GK.H); } }
});
GK.scene('shop', {
  enter() { GK.menu({ title: '商店', subtitle: '🪙 ' + save.coins, lines: ['升級道具持續的時間'], buttons: UPG.map(function (u) { const lv = save.up[u.id] || 0, cost = 300 * Math.pow(2, lv); return { text: C.items[u.id].name + ' Lv' + lv + '（' + upDur(u.id).toFixed(1) + ' 秒）' + (lv >= 5 ? '　滿' : '　🪙' + cost), style: lv >= 5 || save.coins < cost ? 'gray' : '', onClick() { if (lv >= 5) return; if (save.coins < cost) { GK.toast('金幣不夠', '#ff9c9c'); return; } save.coins -= cost; save.up[u.id] = lv + 1; persist(); GK.sfx('coin'); GK.go('shop'); } }; }).concat([{ text: '返回', style: 'gray', onClick() { GK.go('title'); } }]) }); },
  draw(c) { c.fillStyle = '#1a2030'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('play', { pausable: true,
  enter() { newRun(); GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; setup(); dt = Math.min(dt, 1 / 30);
    const acts = [], sw = GK.swipe(); if (sw) acts.push(sw);
    const k = GK.keys; for (const [key, a] of [['ArrowLeft', 'left'], ['ArrowRight', 'right'], ['ArrowUp', 'up'], ['ArrowDown', 'down'], ['a', 'left'], ['d', 'right'], ['w', 'up'], ['s', 'down']]) if (k[key]) { acts.push(a); k[key] = false; }
    step(dt, acts);
  },
  draw(c) { if (!st) return; setup(); drawScene(c); hud(c); }
});
GK.scene('over', {
  enter() { GK.music(false); const why = { train: '撞上火車了！', fence: '絆到柵欄了！', bar: '撞到橫桿了！', light: '撞到號誌燈了！', caught: '被' + C.chaser.name + '抓到了！' }[st.why] || '';
    GK.menu({ title: why, subtitle: '分數 ' + Math.floor(st.score) + '　' + Math.floor(st.dist) + ' 公尺', lines: ['🪙 ' + st.coins + '（共 ' + save.coins + '）', '最高分 ' + save.best + '　倍率 ×' + save.mult].concat(st.missionDone.length ? ['✅ 完成任務：' + st.missionDone.join('、')] : []).concat(['📋 ' + missions().map(function (m) { return m.text; }).join('、')]),
      buttons: [{ text: '再跑一次', onClick() { GK.go('play'); } }, { text: '商店', style: 'blue', onClick() { GK.go('shop'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw(c) { const g = c.createLinearGradient(0, 0, 0, GK.H); g.addColorStop(0, '#2a3a55'); g.addColorStop(1, '#0e121c'); c.fillStyle = g; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
