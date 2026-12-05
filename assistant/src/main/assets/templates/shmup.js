/* 彈幕射擊（完整版，雷電風格）：五個關卡（宇宙、海洋、沙漠、夜間城市、敵方要塞），每關有編好的敵機編隊、地面砲台、
 * 中頭目和多階段魔王彈幕。三種武器（紅：散彈、藍：雷射、綠：追蹤飛彈）各五級，炸彈、勳章連鎖、擦彈加分。
 * 戰機、敵機、場景都用程式畫，畫面固定 360×640 邏輯座標等比放大。 */
(function () {
'use strict';
const C = GK.config({
  title: '星際突擊', subtitle: '擊落所有敵機！', story: '外星艦隊入侵了地球。駕駛最後一架戰機，一路打進敵人的要塞。',
  player: { name: '雷鳥號' },
  enemies: [
    { id: 'fighter', name: '戰鬥機', desc: '小型，成群出現' },
    { id: 'gunship', name: '砲艇', desc: '會射三向彈' },
    { id: 'turret', name: '砲台', desc: '固定在地面或船上' },
    { id: 'bomber', name: '轟炸機', desc: '大型，打爆會放出環狀彈' },
    { id: 'mine', name: '浮游雷', desc: '打爆會炸出一圈子彈' }
  ],
  bosses: [
    { id: 'b1', name: '星環母艦', say: '偵測到入侵者。' },
    { id: 'b2', name: '深海巨艦', say: '海面是我們的。' },
    { id: 'b3', name: '沙漠巨獸', say: '沙塵會把你埋葬。' },
    { id: 'b4', name: '霓虹戰艦', say: '這座城市已經淪陷。' },
    { id: 'b5', name: '核心主宰', say: '來吧，最後的人類。' }
  ],
  stages: [{ name: '星海前線' }, { name: '怒濤海域' }, { name: '灼熱沙漠' }, { name: '淪陷都市' }, { name: '敵方要塞' }],
  items: { red: { name: '散彈' }, blue: { name: '雷射' }, green: { name: '追蹤飛彈' }, bomb: { name: '炸彈' }, life: { name: '加命' }, medal: { name: '勳章' } },
  ending: { text: '敵方核心被摧毀了。地球恢復了和平。' }
}, ['enemies', 'bosses', 'stages']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const FW = 360, FH = 640, TAU = Math.PI * 2;
function rr(a, b) { return a + Math.random() * (b - a); }
let seed = 1; function srand(s) { seed = s; } function sr() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

// ================= 存檔 =================
let save = GK.load('shmup', null) || {}; if (!save.best) save.best = 0; if (!save.reach) save.reach = 0;
function persist() { GK.save('shmup', save); }

// ================= 狀態 =================
let st = null;
function newRun(stage, keep) {
  st = { stage: stage, t: 0, score: keep ? keep.score : 0, lives: keep ? keep.lives : 3, bombs: keep ? Math.max(keep.bombs, 3) : 3, wpn: keep ? keep.wpn : 'red', lvl: keep ? keep.lvl : 1,
    p: { x: FW / 2, y: FH * 0.82, inv: 2.5, dead: 0, fire: 0, mis: 0 }, pb: [], eb: [], foes: [], items: [], fx: [], ev: script(stage), ei: 0, scroll: 0,
    chain: 0, medal: 100, graze: 0, kills: 0, spawned: 0, boss: null, bombT: 0, done: false, msg: '', msgT: 0, intro: 2.5, laser: null, over: false, clearT: 0 };
}
const API = window.__shmup = { newRun: newRun, get st() { return st; } };

// ================= 關卡腳本 =================
// 每關 ~80 秒：編隊 → 中頭目 → 編隊 → 魔王
function script(stage) {
  srand(1000 + stage * 77); const ev = [], add = function (t, f) { ev.push({ t: t, f: f }); };
  const pools = [
    ['vline', 'swoopL', 'swoopR', 'vform', 'gun', 'mines'],
    ['vline', 'swoopL', 'swoopR', 'ship', 'gun', 'vform'],
    ['tanks', 'swoopL', 'swoopR', 'gun', 'vform', 'bomber'],
    ['towers', 'swoopL', 'swoopR', 'gun', 'bomber', 'mines'],
    ['towers', 'vform', 'bomber', 'gun', 'mines', 'swoopL', 'swoopR']
  ][stage];
  let t = 3;
  while (t < 38) { const k = pools[Math.floor(sr() * pools.length)], x = 60 + sr() * 240; add(t, [k, x]); t += 2.2 - stage * 0.12 + sr() * 1.2; }
  add(40, ['mid']);
  t = 50;
  while (t < 82) { const k = pools[Math.floor(sr() * pools.length)], x = 60 + sr() * 240; add(t, [k, x]); if (sr() < 0.35 + stage * 0.08) add(t + 0.8, [pools[Math.floor(sr() * pools.length)], 360 - x]); t += 2.0 - stage * 0.12 + sr() * 1.1; }
  add(86, ['warn']); add(89, ['boss']);
  return ev;
}
const FOE = {
  fighter: { hp: 10, r: 13, score: 100, look: 'fighter' },
  gunship: { hp: 70, r: 22, score: 500, look: 'gunship', fire: [1.5, 2.2] },
  turret: { hp: 45, r: 16, score: 400, look: 'turret', ground: true, fire: [1.4, 2.0] },
  tank: { hp: 55, r: 17, score: 450, look: 'tank', ground: true, fire: [1.6, 2.4] },
  ship: { hp: 160, r: 30, score: 1200, look: 'ship', ground: true, fire: [1.2, 1.8] },
  bomber: { hp: 200, r: 34, score: 1500, look: 'bomber', fire: [2.2, 3.0], burst: 12 },
  mine: { hp: 22, r: 14, score: 200, look: 'mine', burst: 8 },
  mid: { hp: 1400, r: 50, score: 10000, look: 'mid', mid: true }
};
function hpMul() { return (1 + st.stage * 0.22) * (0.8 + DIFF * 0.2); }
function spawn(kind, x, y, o) { const B = FOE[kind]; const f = Object.assign({ kind: kind, B: B, x: x, y: y, hp: B.hp * hpMul(), t: 0, vx: 0, vy: 0, hit: 0, cd: B.fire ? rr(B.fire[0], B.fire[1]) * 0.7 : 99 }, o || {}); f.max = f.hp; st.foes.push(f); st.spawned++; return f; }
function runEvent(e) {
  const k = e[0], x = e[1];
  if (k === 'vline') for (let i = 0; i < 5; i++) spawn('fighter', x, -20 - i * 34, { path: 'down', sp: 150 });
  else if (k === 'vform') for (let i = 0; i < 5; i++) spawn('fighter', x + (i - 2) * 30, -20 - Math.abs(i - 2) * 26, { path: 'down', sp: 120, shoot: i === 2 });
  else if (k === 'swoopL' || k === 'swoopR') { const L = k === 'swoopL'; for (let i = 0; i < 6; i++) spawn('fighter', L ? -20 : FW + 20, 60, { path: 'swoop', dir: L ? 1 : -1, delay: i * 0.22, sp: 180 }); }
  else if (k === 'gun') spawn('gunship', x, -30, { path: 'stop', stopY: 110 + Math.random() * 80, sp: 90 });
  else if (k === 'mines') for (let i = 0; i < 4; i++) spawn('mine', 50 + i * 87 + rr(-15, 15), -20 - i * 30, { path: 'drift', sp: 55 });
  else if (k === 'bomber') spawn('bomber', x, -40, { path: 'down', sp: 45 });
  else if (k === 'ship') spawn('ship', x, -40, { path: 'ground', sp: 40 });
  else if (k === 'tanks') for (let i = 0; i < 3; i++) spawn('tank', x + (i - 1) * 45, -20 - i * 40, { path: 'ground', sp: 50 });
  else if (k === 'towers') { spawn('turret', x, -20, { path: 'ground', sp: 40 }); spawn('turret', FW - x, -60, { path: 'ground', sp: 40 }); }
  else if (k === 'mid') { const m = spawn('mid', FW / 2, -70, { path: 'stop', stopY: 130, sp: 70, mid: true }); m.hp *= 1; st.msg = '注意：大型敵機接近'; st.msgT = 2; }
  else if (k === 'warn') { st.warn = 3; GK.sfx('explode'); }
  else if (k === 'boss') { st.boss = makeBoss(st.stage); st.foes.push(st.boss); st.bossIntro = 2.6; GK.shake(10, 0.6); }
}
// ================= 魔王 =================
function makeBoss(i) {
  const hp = [2600, 3400, 4200, 5000, 7000][i] * (0.8 + DIFF * 0.2);
  return { kind: 'boss', B: { r: 64, score: 50000 * (i + 1), look: 'boss' }, bi: i, x: FW / 2, y: -110, hp: hp, max: hp, t: 0, hit: 0, phase: 0, pt: 0, enter: true, vx: 0, isBoss: true };
}
function bossStep(b, dt) {
  b.t += dt; b.pt += dt;
  if (b.enter) { b.y += (130 - b.y) * Math.min(1, dt * 1.2); if (b.y > 125) { b.enter = false; b.pt = 0; } return; }
  const ratio = b.hp / b.max, ph = ratio > 0.66 ? 0 : ratio > 0.33 ? 1 : 2;
  if (ph !== b.phase) { b.phase = ph; b.pt = 0; st.eb.forEach(function (q) { q.dead = true; q.toMedal = true; }); GK.shake(8, 0.4); GK.sfx('explode'); boom(b.x + rr(-40, 40), b.y + rr(-20, 20), 40); }
  b.x = FW / 2 + Math.sin(b.t * (0.5 + ph * 0.15)) * (60 + ph * 20); b.y = 130 + Math.sin(b.t * 0.9) * 14;
  const P = st.p, aim = Math.atan2(P.y - b.y, P.x - b.x), sp = (0.9 + DIFF * 0.15) * (1 + b.bi * 0.06), i = b.bi;
  b.cd = (b.cd || 0) - dt; if (b.cd > 0) return;
  // 每個魔王三階段，招式依魔王變化
  const pat = [[['fan', 5], ['ring', 16], ['spiral']], [['fan', 7], ['wave'], ['ring', 24]], [['aimed3'], ['spiral'], ['flower']], [['fan', 9], ['laserRain'], ['spiral2']], [['ring', 20], ['flower'], ['hell']]][i][ph];
  const k = pat[0];
  if (k === 'fan') { const n = pat[1]; for (let j = 0; j < n; j++) shot(b.x, b.y + 30, aim + (j - (n - 1) / 2) * 0.14, 150 * sp, 'r'); b.cd = 0.9; if (Math.floor(b.pt) % 3 === 2) { for (let j = 0; j < n; j++) shot(b.x - 40, b.y + 10, aim + (j - (n - 1) / 2) * 0.1, 120 * sp, 'p'); } }
  else if (k === 'ring') { const n = pat[1], off = b.pt * 0.7; for (let j = 0; j < n; j++) shot(b.x, b.y, off + j / n * TAU, 110 * sp, j % 2 ? 'b' : 'p'); b.cd = 0.75; }
  else if (k === 'spiral') { for (let j = 0; j < 3; j++) shot(b.x, b.y, b.pt * 2.6 + j * TAU / 3, 130 * sp, 'p'); b.cd = 0.09; if (Math.floor(b.pt * 10) % 25 === 0) for (let j = -1; j <= 1; j++) shot(b.x, b.y + 30, aim + j * 0.2, 180 * sp, 'r'); }
  else if (k === 'spiral2') { for (let j = 0; j < 4; j++) { shot(b.x, b.y, b.pt * 2.2 + j * TAU / 4, 120 * sp, 'b'); shot(b.x, b.y, -b.pt * 2.2 + j * TAU / 4 + 0.4, 100 * sp, 'p'); } b.cd = 0.13; }
  else if (k === 'wave') { for (let j = 0; j < 9; j++) shot(b.x + (j - 4) * 20, b.y + 30, Math.PI / 2 + Math.sin(b.pt * 3 + j) * 0.35, 120 * sp, 'b'); b.cd = 0.45; }
  else if (k === 'aimed3') { for (let j = -1; j <= 1; j++) for (let q = 0; q < 3; q++) shot(b.x + j * 50, b.y + 20, aim + j * 0.25, (130 + q * 25) * sp, 'r'); b.cd = 0.8; }
  else if (k === 'flower') { const n = 10; for (let j = 0; j < n; j++) { const a = b.pt * 0.8 + j / n * TAU; shot(b.x, b.y, a, 90 * sp, 'p', 0.9); shot(b.x, b.y, a + 0.15, 90 * sp, 'b', -0.9); } b.cd = 0.55; }
  else if (k === 'laserRain') { for (let j = 0; j < 4; j++) shot(rr(20, FW - 20), b.y + 20, Math.PI / 2 + rr(-0.05, 0.05), 210 * sp, 'r'); b.cd = 0.16; if (Math.floor(b.pt * 6) % 12 === 0) for (let j = 0; j < 12; j++) shot(b.x, b.y, j / 12 * TAU, 100 * sp, 'b'); }
  else if (k === 'hell') { for (let j = 0; j < 5; j++) shot(b.x, b.y, b.pt * 3.1 + j * TAU / 5, 120 * sp, 'p'); if (Math.floor(b.pt * 12) % 10 === 0) for (let j = -2; j <= 2; j++) shot(b.x, b.y + 30, aim + j * 0.12, 190 * sp, 'r'); b.cd = 0.1; }
  b.cd /= (0.85 + DIFF * 0.15);
}
function shot(x, y, a, sp, col, curve) { if (st.eb.length > 520) return; st.eb.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, c: col || 'r', r: col === 'b' ? 5 : 4, curve: curve || 0, g: false }); }

// ================= 武器 =================
function firePlayer(dt) {
  const p = st.p, L = st.lvl; p.fire -= dt; p.mis -= dt; st.laser = null;
  if (st.wpn === 'red') { if (p.fire <= 0) { p.fire = 0.075; const n = [2, 3, 5, 6, 7][L - 1], spread = [0.05, 0.1, 0.13, 0.15, 0.17][L - 1]; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (n === 2 ? (i - 0.5) * 0.04 : (i - (n - 1) / 2) * spread); st.pb.push({ x: p.x + (n === 2 ? (i - 0.5) * 10 : 0), y: p.y - 14, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, d: 5.2, k: 'v' }); } GK.sfx('shoot'); } }
  else if (st.wpn === 'blue') { const w = 6 + L * 4; st.laser = { x: p.x, w: w, top: -10, dps: 95 + L * 42 }; if (p.fire <= 0) { p.fire = 0.12; GK.sfx('shoot'); } }
  else { if (p.fire <= 0) { p.fire = 0.1; st.pb.push({ x: p.x - 6, y: p.y - 12, vx: 0, vy: -600, d: 5, k: 'v' }); st.pb.push({ x: p.x + 6, y: p.y - 12, vx: 0, vy: -600, d: 5, k: 'v' }); GK.sfx('shoot'); }
    if (p.mis <= 0) { p.mis = 0.4; const n = Math.min(6, L + 1); for (let i = 0; i < n; i++) st.pb.push({ x: p.x + (i - (n - 1) / 2) * 12, y: p.y, vx: (i - (n - 1) / 2) * 90, vy: -150, d: 11 + L, k: 'm', t: 0 }); } }
}
function nearestFoe(x, y) { let b = null, bd = 1e9; for (const f of st.foes) { if (f.dead || f.y < -10 || f.enter) continue; const d = (f.x - x) * (f.x - x) + (f.y - y) * (f.y - y); if (d < bd) { bd = d; b = f; } } return b; }

// ================= 主迴圈 =================
function damage(f, d) {
  if (f.dead || f.enter && f.isBoss) return; f.hp -= d; f.hit = 0.05;
  if (f.hp <= 0) killFoe(f);
}
function killFoe(f) {
  f.dead = true; st.kills++; addScore(f.B.score); boom(f.x, f.y, f.B.r * (f.isBoss ? 3 : 1.4));
  GK.sfx('explode'); if (f.B.r > 25) GK.shake(f.isBoss ? 16 : 6, f.isBoss ? 1.2 : 0.3);
  if (f.B.burst && !f.isBoss) { const n = f.B.burst; for (let i = 0; i < n; i++) shot(f.x, f.y, i / n * TAU + st.t, 100 * (0.9 + DIFF * 0.1), 'b'); }
  // 掉東西
  if (f.B.mid) { drop('wpn', f.x - 20, f.y); drop('bomb', f.x + 20, f.y); for (let i = 0; i < 8; i++) drop('medal', f.x + rr(-40, 40), f.y + rr(-30, 30)); }
  else if (f.isBoss) { st.eb.forEach(function (q) { q.dead = true; q.toMedal = true; }); for (let i = 0; i < 16; i++) drop('medal', f.x + rr(-60, 60), f.y + rr(-40, 40)); st.clearT = 3.2; GK.sfx('win'); }
  else { if (f.B.r > 20 || Math.random() < 0.08) drop(Math.random() < 0.55 ? 'medal' : 'wpn', f.x, f.y); if (f.kind === 'fighter' && Math.random() < 0.12) drop('medal', f.x, f.y); if (Math.random() < 0.012) drop('bomb', f.x, f.y); if (Math.random() < 0.003 && st.stage > 0) drop('life', f.x, f.y); }
}
function drop(t, x, y) { st.items.push({ t: t, x: x, y: y, vy: -60, col: ['red', 'blue', 'green'][Math.floor(st.t / 1.6) % 3], born: st.t }); }
function addScore(n) { st.score += n; }
function boom(x, y, r) { st.fx.push({ k: 'boom', x: x, y: y, r: r, t: 0 }); for (let i = 0; i < Math.min(18, r / 3); i++) st.fx.push({ k: 'spark', x: x, y: y, vx: rr(-1, 1) * r * 3, vy: rr(-1, 1) * r * 3, t: 0 }); }
function playerHit() {
  const p = st.p; if (p.inv > 0 || p.dead > 0 || st.done) return;
  boom(p.x, p.y, 40); GK.sfx('hurt'); GK.shake(12, 0.5); GK.flash('#f44', 0.2);
  st.lives--; p.dead = 1.4; st.chain = 0; st.medal = 100;
  // 掉一點火力
  if (st.lvl > 1) { st.lvl--; drop('wpn', p.x, p.y - 30); }
  st.eb.forEach(function (q) { q.dead = true; });
  if (st.lives < 0) { st.over = true; st.done = true; save.best = Math.max(save.best, st.score); persist(); if (!st.headless) setTimeout(function () { GK.go('over'); }, 1500); }
}
function bomb() {
  if (st.bombs <= 0 || st.bombT > 0 || st.p.dead > 0) return; st.bombs--; st.bombT = 2.2; st.p.inv = Math.max(st.p.inv, 2.4);
  GK.sfx('explode'); GK.shake(14, 0.8); GK.flash('#fff', 0.35);
  st.eb.forEach(function (q) { q.dead = true; q.toMedal = true; });
}
function step(dt, inp) {
  st.t += dt; st.scroll += dt * (st.stage === 0 ? 40 : 60);
  if (st.intro > 0) st.intro -= dt; if (st.msgT > 0) st.msgT -= dt; if (st.warn > 0) st.warn -= dt; if (st.bossIntro > 0) st.bossIntro -= dt;
  // 事件
  while (st.ei < st.ev.length && st.ev[st.ei].t <= st.t) { runEvent(st.ev[st.ei].f); st.ei++; }
  const p = st.p;
  if (p.dead > 0) { p.dead -= dt; if (p.dead <= 0 && !st.over) { p.x = FW / 2; p.y = FH * 0.85; p.inv = 3; st.bombs = Math.max(st.bombs, 3); } }
  else {
    if (inp) { p.x = GK.clamp(p.x + inp.dx, 10, FW - 10); p.y = GK.clamp(p.y + inp.dy, 40, FH - 16); if (inp.bomb) bomb(); }
    if (p.inv > 0) p.inv -= dt;
    if (!st.done) firePlayer(dt);
  }
  if (st.bombT > 0) { st.bombT -= dt; for (const f of st.foes) if (f.y > -20) damage(f, (f.isBoss ? 160 : 600) * dt); st.eb.forEach(function (q) { q.dead = true; q.toMedal = true; }); }
  // 我方子彈
  for (const b of st.pb) {
    if (b.k === 'm') { b.t += dt; const tg = nearestFoe(b.x, b.y); if (tg && b.t > 0.12) { const a = Math.atan2(tg.y - b.y, tg.x - b.x), sp = 420, ta = Math.atan2(b.vy, b.vx); let da = a - ta; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU; const na = ta + GK.clamp(da, -7 * dt, 7 * dt); b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp; } else { b.vy -= 900 * dt; } }
    b.x += b.vx * dt; b.y += b.vy * dt;
    for (const f of st.foes) { if (f.dead || f.y < -20) continue; const r = f.B.r + 4; if (Math.abs(f.x - b.x) < r && Math.abs(f.y - b.y) < r) { damage(f, b.d); b.dead = true; if (!st.headless) st.fx.push({ k: 'hit', x: b.x, y: b.y, t: 0 }); break; } }
  }
  st.pb = st.pb.filter(function (b) { return !b.dead && b.y > -30 && b.y < FH + 30 && b.x > -30 && b.x < FW + 30; });
  // 雷射：打最近的一個
  if (st.laser) { let best = null; for (const f of st.foes) { if (f.dead || f.y > p.y || f.y < -20) continue; if (Math.abs(f.x - p.x) < f.B.r + st.laser.w / 2 && (!best || f.y > best.y)) best = f; } st.laser.top = best ? best.y + best.B.r * 0.3 : -10; if (best) { damage(best, st.laser.dps * dt); if (!st.headless && Math.random() < 0.4) st.fx.push({ k: 'hit', x: p.x + rr(-6, 6), y: st.laser.top, t: 0 }); } }
  // 敵人
  for (const f of st.foes) {
    if (f.dead) continue; f.t += dt; if (f.hit > 0) f.hit -= dt;
    if (f.isBoss) { bossStep(f, dt); }
    else moveFoe(f, dt);
    if (f.B.fire && f.y > 10 && f.y < FH * 0.7) { f.cd -= dt; if (f.cd <= 0) { f.cd = rr(f.B.fire[0], f.B.fire[1]) / (0.8 + DIFF * 0.2) / (1 + st.stage * 0.1); foeFire(f); } }
    if (f.shoot && !f.shot && f.y > 120) { f.shot = true; shot(f.x, f.y, Math.atan2(p.y - f.y, p.x - f.x), 160, 'r'); }
    if (f.B.mid) midFire(f, dt);
    if (!f.B.ground && p.dead <= 0 && p.inv <= 0 && Math.abs(f.x - p.x) < f.B.r * 0.7 && Math.abs(f.y - p.y) < f.B.r * 0.7) { playerHit(); if (!f.isBoss && !f.B.mid) damage(f, 999); }
    if (!f.isBoss && (f.y > FH + 60 || f.x < -80 || f.x > FW + 80) && f.t > 1) f.gone = true;
  }
  st.foes = st.foes.filter(function (f) { return !f.dead && !f.gone; });
  // 敵彈
  let graze = 0;
  for (const q of st.eb) {
    if (q.dead) continue;
    if (q.curve) { const a = Math.atan2(q.vy, q.vx) + q.curve * dt, sp = Math.hypot(q.vx, q.vy); q.vx = Math.cos(a) * sp; q.vy = Math.sin(a) * sp; }
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (p.dead <= 0) { const dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy; if (d2 < (q.r + 2.5) * (q.r + 2.5)) { if (p.inv <= 0) { playerHit(); q.dead = true; } } else if (!q.g && d2 < 22 * 22) { q.g = true; graze++; } }
    if (q.x < -20 || q.x > FW + 20 || q.y < -40 || q.y > FH + 20) q.dead = true;
  }
  if (graze) { st.graze += graze; addScore(graze * 20); }
  for (const q of st.eb) if (q.dead && q.toMedal && !q.conv) { q.conv = true; if (Math.random() < 0.35) st.items.push({ t: 'star', x: q.x, y: q.y, vy: -40, born: st.t }); }
  st.eb = st.eb.filter(function (q) { return !q.dead; });
  // 道具
  for (const it of st.items) {
    it.vy = Math.min(it.vy + 140 * dt, it.t === 'wpn' || it.t === 'bomb' || it.t === 'life' ? 50 : 110); it.y += it.vy * dt;
    if (it.t === 'wpn') { it.x += Math.sin((st.t - it.born) * 2) * 30 * dt; it.col = ['red', 'blue', 'green'][Math.floor((st.t - it.born) / 1.6) % 3]; }
    const auto = p.y < FH * 0.3 || it.t === 'star' || st.clearT > 0;
    if (p.dead <= 0 && (auto && it.t !== 'wpn' || Math.abs(it.x - p.x) < 64 && Math.abs(it.y - p.y) < 64 && it.t !== 'wpn' && it.t !== 'bomb')) { const a = Math.atan2(p.y - it.y, p.x - it.x); it.x += Math.cos(a) * 520 * dt; it.y += Math.sin(a) * 520 * dt; }
    if (p.dead <= 0 && Math.abs(it.x - p.x) < 20 && Math.abs(it.y - p.y) < 22) { it.got = true; collect(it); }
    if (it.y > FH + 20) { it.got = true; if (it.t === 'medal') { st.medal = 100; st.chain = 0; } }
  }
  st.items = st.items.filter(function (it) { return !it.got; });
  for (const f of st.fx) f.t += dt; st.fx = st.fx.filter(function (f) { return f.t < (f.k === 'boom' ? 0.6 : f.k === 'pts' ? 0.8 : 0.35); });
  // 過關
  if (st.clearT > 0 && !st.over) { st.clearT -= dt; if (st.clearT <= 0) { st.done = true; save.reach = Math.max(save.reach, st.stage + 1); save.best = Math.max(save.best, st.score); persist(); if (!st.headless) GK.go('clear'); } }
}
function collect(it) {
  if (it.t === 'medal') { addScore(st.medal); st.fx.push({ k: 'pts', x: it.x, y: it.y, s: String(st.medal), t: 0 }); st.chain++; st.medal = Math.min(5000, st.medal + (st.medal < 1000 ? 100 : 500)); GK.sfx('coin'); }
  else if (it.t === 'star') { addScore(10); }
  else if (it.t === 'wpn') { if (it.col === st.wpn) st.lvl = Math.min(5, st.lvl + 1); else { st.wpn = it.col; st.lvl = Math.max(st.lvl, 1); } GK.sfx('powerup'); st.msg = C.items[it.col].name + ' Lv' + st.lvl + (st.lvl === 5 ? ' MAX' : ''); st.msgT = 1.2; if (st.lvl === 5 && it.col === st.wpn) addScore(5000); }
  else if (it.t === 'bomb') { st.bombs = Math.min(7, st.bombs + 1); GK.sfx('powerup'); }
  else if (it.t === 'life') { st.lives++; GK.sfx('levelup'); st.msg = '1UP！'; st.msgT = 1.4; }
}
function moveFoe(f, dt) {
  const s2 = f.sp * (0.9 + DIFF * 0.1);
  if (f.path === 'down') f.y += s2 * dt;
  else if (f.path === 'ground') f.y += s2 * dt;
  else if (f.path === 'drift') { f.y += s2 * dt; f.x += Math.sin(f.t * 1.5 + f.y * 0.01) * 30 * dt; }
  else if (f.path === 'stop') { if (f.y < f.stopY && f.t < 8) f.y += s2 * dt; else if (f.t > 8) { f.y += s2 * 0.8 * dt; } f.x += Math.sin(f.t * 0.8) * 20 * dt; }
  else if (f.path === 'swoop') { if (f.t < f.delay) { f.y = -100; return; } const u = f.t - f.delay; f.x += f.dir * s2 * dt * (u < 1.3 ? 1 : 0.4); f.y = 60 + Math.sin(Math.min(u, 2.6) * 1.2) * 180 + Math.max(0, u - 2.6) * 200; }
}
function foeFire(f) {
  const p = st.p, a = Math.atan2(p.y - f.y, p.x - f.x), sp = (120 + st.stage * 12) * (0.85 + DIFF * 0.15);
  if (f.kind === 'gunship') for (let j = -1; j <= 1; j++) shot(f.x, f.y + 12, a + j * 0.22, sp, 'r');
  else if (f.kind === 'turret' || f.kind === 'tank') { shot(f.x, f.y, a, sp * 1.1, 'r'); if (st.stage >= 3) shot(f.x, f.y, a, sp * 0.8, 'r'); }
  else if (f.kind === 'ship') { for (let j = 0; j < 8; j++) shot(f.x, f.y, j / 8 * TAU + f.t, sp * 0.8, 'b'); }
  else if (f.kind === 'bomber') { for (let j = -2; j <= 2; j++) shot(f.x, f.y + 20, a + j * 0.18, sp, 'p'); }
}
function midFire(f, dt) {
  if (f.y < 100) return; f.mc = (f.mc || 0) - dt; if (f.mc > 0) return;
  const p = st.p, a = Math.atan2(p.y - f.y, p.x - f.x), sp = (110 + st.stage * 10) * (0.85 + DIFF * 0.15), ph = Math.floor(f.t / 4) % 2;
  if (ph) { for (let j = 0; j < 14; j++) shot(f.x, f.y, j / 14 * TAU + f.t, sp, 'b'); f.mc = 0.9; }
  else { for (let j = -3; j <= 3; j++) shot(f.x, f.y + 30, a + j * 0.12, sp * 1.2, 'r'); f.mc = 0.7; }
}
API.step = step; API.bomb = bomb;

// ================= 畫圖 =================
let K = 1, OX = 0, OY = 0;
function fit() { const W = GK.W, H = GK.H; K = Math.min(W / FW, H / FH); OX = (W - FW * K) / 2; OY = (H - FH * K) / 2; }
const BG = {};
function bgTex(i) {
  if (BG[i]) return BG[i];
  const cv = document.createElement('canvas'), dpr = 1.5; cv.width = FW * dpr; cv.height = FH * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr); srand(50 + i * 31);
  const wrapDraw = function (y, f) { f(y); if (y < 120) f(y + FH); if (y > FH - 120) f(y - FH); };
  if (i === 0) { c.fillStyle = '#05051a'; c.fillRect(0, 0, FW, FH); for (let k = 0; k < 6; k++) { const x = sr() * FW, y = sr() * FH, r = 60 + sr() * 120, col = ['rgba(120,40,200,', 'rgba(40,100,220,', 'rgba(200,40,120,'][k % 3]; wrapDraw(y, function (yy) { const g = c.createRadialGradient(x, yy, 1, x, yy, r); g.addColorStop(0, col + '.35)'); g.addColorStop(1, col + '0)'); c.fillStyle = g; c.fillRect(x - r, yy - r, r * 2, r * 2); }); } }
  else if (i === 1) { const g = c.createLinearGradient(0, 0, FW, 0); g.addColorStop(0, '#0a3a6a'); g.addColorStop(0.5, '#0e4a80'); g.addColorStop(1, '#0a3a6a'); c.fillStyle = g; c.fillRect(0, 0, FW, FH); c.strokeStyle = 'rgba(160,220,255,.22)'; c.lineWidth = 2; for (let k = 0; k < 70; k++) { const x = sr() * FW, y = sr() * FH; wrapDraw(y, function (yy) { c.beginPath(); c.moveTo(x, yy); c.quadraticCurveTo(x + 8, yy - 3, x + 16, yy); c.stroke(); }); }
    for (let k = 0; k < 3; k++) { const x = sr() < 0.5 ? sr() * 60 : FW - sr() * 60, y = sr() * FH, r = 30 + sr() * 30; wrapDraw(y, function (yy) { c.fillStyle = '#e8d8a0'; c.beginPath(); c.ellipse(x, yy, r + 8, r * 0.8 + 8, 0, 0, TAU); c.fill(); c.fillStyle = '#4a8a3a'; c.beginPath(); c.ellipse(x, yy, r, r * 0.8, 0, 0, TAU); c.fill(); c.fillStyle = '#3a7a2a'; for (let j = 0; j < 5; j++) { c.beginPath(); c.arc(x + (sr() - 0.5) * r, yy + (sr() - 0.5) * r * 0.6, 6, 0, TAU); c.fill(); } }); } }
  else if (i === 2) { c.fillStyle = '#d8b070'; c.fillRect(0, 0, FW, FH); for (let k = 0; k < 40; k++) { const x = sr() * FW, y = sr() * FH; wrapDraw(y, function (yy) { c.fillStyle = 'rgba(160,110,50,.25)'; c.beginPath(); c.ellipse(x, yy, 50, 10, 0.2, 0, TAU); c.fill(); }); }
    for (let k = 0; k < 14; k++) { const x = sr() * FW, y = sr() * FH; wrapDraw(y, function (yy) { c.fillStyle = '#8a6a4a'; c.beginPath(); c.ellipse(x, yy, 12, 9, 0, 0, TAU); c.fill(); c.fillStyle = '#a8845a'; c.beginPath(); c.ellipse(x - 3, yy - 3, 6, 4, 0, 0, TAU); c.fill(); }); }
    const rx = 60 + sr() * 240, ry = sr() * FH; wrapDraw(ry, function (yy) { c.strokeStyle = '#9a7a50'; c.lineWidth = 6; c.strokeRect(rx - 40, yy - 30, 80, 60); c.fillStyle = '#9a7a50'; for (let j = 0; j < 4; j++) c.fillRect(rx - 40 + j * 26, yy - 36, 8, 8); }); }
  else if (i === 3) { c.fillStyle = '#14141e'; c.fillRect(0, 0, FW, FH); c.fillStyle = '#26263a'; for (let x = 0; x < FW; x += 90) c.fillRect(x + 36, 0, 18, FH); for (let y = 0; y < FH; y += 128) c.fillRect(0, y + 56, FW, 16);
    for (let bx = 0; bx < FW; bx += 90) for (let by = 0; by < FH; by += 128) { for (let k = 0; k < 2; k++) { const w = 30, h = 46, x = bx + 2 + k * 52 - (k ? 0 : 0), y = by + 4; if (x + w > bx + 36 && k === 0) {} c.fillStyle = ['#2e2a40', '#3a3450', '#28283a'][Math.floor(sr() * 3)]; const X = k === 0 ? bx + 3 : bx + 56, Y = by + 4 + sr() * 4; c.fillRect(X, Y, 30, 48); c.fillStyle = 'rgba(0,0,0,.4)'; c.fillRect(X + 26, Y + 4, 4, 44); for (let j = 0; j < 8; j++) { c.fillStyle = sr() < 0.4 ? '#ffd88a' : sr() < 0.3 ? '#7ad0ff' : '#1a1828'; c.fillRect(X + 4 + (j % 3) * 8, Y + 6 + Math.floor(j / 3) * 13, 5, 7); } } }
    c.fillStyle = '#ffe08a'; for (let x = 0; x < FW; x += 90) for (let y = 0; y < FH; y += 24) c.fillRect(x + 44, y, 2, 10); }
  else { c.fillStyle = '#1a1e26'; c.fillRect(0, 0, FW, FH); for (let y = 0; y < FH; y += 40) for (let x = 0; x < FW; x += 60) { c.fillStyle = (x / 60 + y / 40) % 2 ? '#262c36' : '#222830'; c.fillRect(x + 1, y + 1, 58, 38); c.fillStyle = '#3a4250'; c.fillRect(x + 4, y + 4, 3, 3); c.fillRect(x + 53, y + 4, 3, 3); c.fillRect(x + 4, y + 33, 3, 3); c.fillRect(x + 53, y + 33, 3, 3); }
    c.strokeStyle = '#ff3a5a'; c.lineWidth = 2; c.shadowColor = '#ff3a5a'; c.shadowBlur = 6; c.beginPath(); c.moveTo(30, 0); c.lineTo(30, FH); c.moveTo(330, 0); c.lineTo(330, FH); c.stroke(); c.shadowBlur = 0;
    c.fillStyle = '#3a4250'; c.fillRect(60, 0, 14, FH); c.fillRect(286, 0, 14, FH); }
  return (BG[i] = cv);
}
const STARS = []; for (let i = 0; i < 90; i++) STARS.push([Math.random() * FW, Math.random() * FH, Math.random() * 1.5 + 0.3, Math.random() * 0.8 + 0.3]);
function drawBG(c) {
  const tex = bgTex(st.stage), off = st.scroll % FH;
  c.drawImage(tex, 0, off - FH, FW, FH); c.drawImage(tex, 0, off, FW, FH);
  if (st.stage === 0 || st.stage === 4) for (const s of STARS) { const y = (s[1] + st.scroll * s[3] * (st.stage === 0 ? 2 : 1)) % FH; c.fillStyle = 'rgba(255,255,255,' + (0.4 + s[3] * 0.5) + ')'; c.fillRect(s[0], y, s[2], s[2] * (st.stage === 0 ? 1 : 3)); }
  if (st.stage === 0) { const py = (st.scroll * 0.3) % (FH + 300) - 150; const g = c.createRadialGradient(270, py, 5, 280, py + 10, 70); g.addColorStop(0, '#e8a070'); g.addColorStop(1, '#6a3a3a'); c.fillStyle = g; c.beginPath(); c.arc(280, py, 60, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,220,180,.5)'; c.lineWidth = 3; c.beginPath(); c.ellipse(280, py, 100, 18, -0.3, 0, TAU); c.stroke(); }
  if (st.stage === 1 || st.stage === 2) { c.fillStyle = 'rgba(255,255,255,.12)'; for (let k = 0; k < 4; k++) { const y = (k * 190 + st.scroll * 2.2) % (FH + 200) - 100; c.beginPath(); c.ellipse(70 + k * 70 % 260, y, 60, 22, 0, 0, TAU); c.fill(); } }
}
// 戰機（面向上）
function drawPlayer(c, x, y, t) {
  c.save(); c.translate(x, y);
  const fl = 8 + Math.sin(t * 50) * 3; const g = c.createLinearGradient(0, 10, 0, 18 + fl); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#7ad8ff'); g.addColorStop(1, 'rgba(40,120,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(-5, 10); c.lineTo(5, 10); c.lineTo(0, 18 + fl); c.closePath(); c.fill();
  c.fillStyle = '#3a4a6a'; c.beginPath(); c.moveTo(0, -4); c.lineTo(20, 10); c.lineTo(18, 14); c.lineTo(0, 8); c.lineTo(-18, 14); c.lineTo(-20, 10); c.closePath(); c.fill();
  c.fillStyle = '#d8e0ec'; c.beginPath(); c.moveTo(0, -20); c.lineTo(6, -6); c.lineTo(7, 12); c.lineTo(-7, 12); c.lineTo(-6, -6); c.closePath(); c.fill();
  c.fillStyle = '#e83a3a'; c.fillRect(-18, 8, 6, 4); c.fillRect(12, 8, 6, 4);
  c.fillStyle = '#2a8ad8'; c.beginPath(); c.ellipse(0, -6, 3, 7, 0, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.ellipse(-1, -8, 1, 3, 0, 0, TAU); c.fill();
  c.restore();
}
function foeCol(f) { return f.hit > 0 && Math.floor(st.t * 24) % 6 === 0 ? (f.B.r > 40 ? '#ffb8b8' : '#ffffff') : null; }
function drawFoe(c, f) {
  const L = f.B.look, hc = foeCol(f), x = f.x, y = f.y; c.save(); c.translate(x, y);
  if (L === 'fighter') { const a = f.path === 'swoop' ? Math.atan2(f.y - (f.py || f.y), f.x - (f.px || f.x)) - Math.PI / 2 : 0; f.px = x; f.py = y; c.rotate(a || 0); c.fillStyle = hc || '#c83a4a'; c.beginPath(); c.moveTo(0, 14); c.lineTo(13, -6); c.lineTo(5, -4); c.lineTo(0, -12); c.lineTo(-5, -4); c.lineTo(-13, -6); c.closePath(); c.fill(); c.fillStyle = hc || '#ffd04a'; c.beginPath(); c.arc(0, 2, 3, 0, TAU); c.fill(); }
  else if (L === 'gunship') { c.fillStyle = hc || '#6a3a8a'; c.beginPath(); c.moveTo(0, 24); c.lineTo(22, 4); c.lineTo(18, -16); c.lineTo(-18, -16); c.lineTo(-22, 4); c.closePath(); c.fill(); c.fillStyle = hc || '#9a5ac0'; c.fillRect(-10, -12, 20, 20); c.fillStyle = '#ff5a8a'; c.beginPath(); c.arc(0, 8, 5, 0, TAU); c.fill(); c.fillStyle = '#3a2a4a'; c.fillRect(-20, -4, 6, 14); c.fillRect(14, -4, 6, 14); }
  else if (L === 'turret' || L === 'tank') { if (L === 'tank') { c.fillStyle = hc || '#6a6a3a'; c.fillRect(-15, -18, 30, 36); c.fillStyle = '#3a3a2a'; c.fillRect(-18, -18, 6, 36); c.fillRect(12, -18, 6, 36); } else { c.fillStyle = hc || '#5a5a66'; c.beginPath(); c.arc(0, 0, 16, 0, TAU); c.fill(); c.fillStyle = '#3a3a44'; c.beginPath(); c.arc(0, 0, 11, 0, TAU); c.fill(); }
    const a = Math.atan2(st.p.y - y, st.p.x - x); c.rotate(a - Math.PI / 2); c.fillStyle = hc || '#8a8a72'; c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fill(); c.fillRect(-2.5, 0, 5, 18); }
  else if (L === 'ship') { c.fillStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.moveTo(-18, 40); c.lineTo(0, 30); c.lineTo(18, 40); c.lineTo(0, 60); c.fill(); c.fillStyle = hc || '#5a6070'; c.beginPath(); c.moveTo(0, -46); c.lineTo(20, -20); c.lineTo(20, 34); c.lineTo(-20, 34); c.lineTo(-20, -20); c.closePath(); c.fill(); c.fillStyle = hc || '#7a8090'; c.fillRect(-12, -12, 24, 30); c.fillStyle = '#3a3a44'; c.beginPath(); c.arc(0, -4, 8, 0, TAU); c.fill(); c.fillStyle = '#ff5a5a'; c.beginPath(); c.arc(0, -4, 3, 0, TAU); c.fill(); }
  else if (L === 'bomber') { c.fillStyle = hc || '#4a5a3a'; c.beginPath(); c.moveTo(0, 30); c.lineTo(40, 0); c.lineTo(40, -10); c.lineTo(10, -14); c.lineTo(6, -30); c.lineTo(-6, -30); c.lineTo(-10, -14); c.lineTo(-40, -10); c.lineTo(-40, 0); c.closePath(); c.fill(); c.fillStyle = hc || '#6a7a52'; c.fillRect(-8, -24, 16, 46); c.fillStyle = '#ffd04a'; c.beginPath(); c.arc(0, 18, 4, 0, TAU); c.fill(); c.fillStyle = '#2a2a2a'; c.fillRect(-30, -4, 8, 10); c.fillRect(22, -4, 8, 10); }
  else if (L === 'mine') { c.rotate(f.t * 2); c.fillStyle = hc || '#8a2a3a'; c.beginPath(); c.arc(0, 0, 11, 0, TAU); c.fill(); c.fillStyle = hc || '#c84a5a'; for (let k = 0; k < 6; k++) { c.save(); c.rotate(k / 6 * TAU); c.fillRect(-2, -16, 4, 7); c.restore(); } c.fillStyle = Math.floor(f.t * 6) % 2 ? '#ff4a4a' : '#ffd04a'; c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.fill(); }
  else if (L === 'mid') { drawBigShip(c, hc, ['#4a3a6a', '#7a5aa0', '#ff5a9a'], 0.8, f.t); }
  else if (L === 'boss') { const P = [['#3a4a7a', '#6a8ad0', '#ffd04a'], ['#2a5a6a', '#4a9ab0', '#ff7a3a'], ['#8a5a2a', '#c89050', '#ff3a3a'], ['#4a2a5a', '#a04ac0', '#3affe0'], ['#5a1a2a', '#c03a4a', '#ffffff']][f.bi]; drawBigShip(c, hc, P, 1.15, f.t, f.bi); }
  c.restore();
}
function drawBigShip(c, hc, P, s, t, bi) {
  c.scale(s, s);
  c.fillStyle = hc || P[0]; c.beginPath(); c.moveTo(0, 60); c.lineTo(36, 40); c.lineTo(90, 20); c.lineTo(96, -10); c.lineTo(60, -30); c.lineTo(30, -56); c.lineTo(-30, -56); c.lineTo(-60, -30); c.lineTo(-96, -10); c.lineTo(-90, 20); c.lineTo(-36, 40); c.closePath(); c.fill();
  c.fillStyle = hc || P[1]; c.beginPath(); c.moveTo(0, 48); c.lineTo(26, 28); c.lineTo(30, -40); c.lineTo(-30, -40); c.lineTo(-26, 28); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,.3)'; for (let k = -1; k <= 1; k += 2) { c.fillRect(k * 70 - 8, -8, 16, 22); c.fillRect(k * 46 - 6, -24, 12, 30); }
  const pulse = 0.6 + Math.sin(t * 6) * 0.4, g = c.createRadialGradient(0, 4, 2, 0, 4, 22); g.addColorStop(0, '#fff'); g.addColorStop(0.4, P[2]); g.addColorStop(1, 'rgba(0,0,0,0)'); c.globalAlpha = pulse; c.fillStyle = g; c.beginPath(); c.arc(0, 4, 22, 0, TAU); c.fill(); c.globalAlpha = 1;
  c.fillStyle = P[2]; for (let k = -1; k <= 1; k += 2) { c.beginPath(); c.arc(k * 70, 6, 5, 0, TAU); c.fill(); }
  if (bi === 4) { c.strokeStyle = P[2]; c.lineWidth = 2; c.beginPath(); c.arc(0, 4, 34 + Math.sin(t * 3) * 4, 0, TAU); c.stroke(); }
}
const BCOL = { r: ['#ff3a3a', '#ffd0d0'], b: ['#3a8aff', '#d0e8ff'], p: ['#c03aff', '#f0d0ff'] };
function drawBullets(c) {
  for (const q of st.eb) { const col = BCOL[q.c] || BCOL.r; c.fillStyle = col[0]; c.beginPath(); c.arc(q.x, q.y, q.r + 1.5, 0, TAU); c.fill(); c.fillStyle = col[1]; c.beginPath(); c.arc(q.x, q.y, q.r * 0.6, 0, TAU); c.fill(); }
}
function drawPB(c) {
  for (const b of st.pb) { if (b.k === 'm') { c.save(); c.translate(b.x, b.y); c.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2); c.fillStyle = '#5aff8a'; c.fillRect(-2, -6, 4, 12); c.fillStyle = 'rgba(255,200,80,.8)'; c.fillRect(-1.5, 6, 3, 6); c.restore(); } else { c.fillStyle = '#ffd04a'; c.fillRect(b.x - 2, b.y - 8, 4, 14); c.fillStyle = '#fff'; c.fillRect(b.x - 1, b.y - 6, 2, 9); } }
  if (st.laser && st.p.dead <= 0) { const L = st.laser, p = st.p, w = L.w * (0.85 + Math.sin(st.t * 40) * 0.15); const g = c.createLinearGradient(p.x - w, 0, p.x + w, 0); g.addColorStop(0, 'rgba(40,120,255,0)'); g.addColorStop(0.3, 'rgba(80,160,255,.8)'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(0.7, 'rgba(80,160,255,.8)'); g.addColorStop(1, 'rgba(40,120,255,0)'); c.fillStyle = g; c.fillRect(p.x - w, L.top, w * 2, p.y - 16 - L.top); }
}
function drawItems(c) {
  for (const it of st.items) {
    c.save(); c.translate(it.x, it.y);
    if (it.t === 'medal') { const sx = Math.abs(Math.cos(st.t * 5 + it.born)); c.scale(Math.max(0.2, sx), 1); c.fillStyle = '#c8901a'; c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fill(); c.fillStyle = '#ffe070'; c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fill(); c.fillStyle = '#c8901a'; c.fillRect(-1, -4, 2, 8); }
    else if (it.t === 'star') { c.fillStyle = '#ffe070'; c.fillRect(-2, -2, 4, 4); }
    else { const col = it.t === 'wpn' ? { red: '#ff4a4a', blue: '#4a8aff', green: '#4aff7a' }[it.col] : it.t === 'bomb' ? '#ff9a2a' : '#ff5ab0'; c.fillStyle = col; c.beginPath(); c.arc(0, 0, 11, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); c.fillStyle = '#fff'; c.font = '900 12px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(it.t === 'wpn' ? 'P' : it.t === 'bomb' ? 'B' : '1UP'.slice(0, 1), 0, 1); }
    c.restore();
  }
}
function drawFx(c) {
  for (const f of st.fx) {
    if (f.k === 'boom') { const k = f.t / 0.6, g = c.createRadialGradient(f.x, f.y, 1, f.x, f.y, f.r * (0.5 + k)); g.addColorStop(0, 'rgba(255,255,220,' + (1 - k) + ')'); g.addColorStop(0.4, 'rgba(255,150,40,' + (1 - k) * 0.9 + ')'); g.addColorStop(1, 'rgba(200,40,20,0)'); c.fillStyle = g; c.beginPath(); c.arc(f.x, f.y, f.r * (0.5 + k), 0, TAU); c.fill(); }
    else if (f.k === 'spark') { c.fillStyle = '#ffd04a'; c.fillRect(f.x + f.vx * f.t, f.y + f.vy * f.t, 2, 2); }
    else if (f.k === 'hit') { c.fillStyle = 'rgba(255,255,200,' + (1 - f.t / 0.35) + ')'; c.beginPath(); c.arc(f.x, f.y, 3 + f.t * 20, 0, TAU); c.fill(); }
    else if (f.k === 'pts') { c.globalAlpha = 1 - f.t / 0.8; c.fillStyle = '#ffe070'; c.font = '900 11px sans-serif'; c.textAlign = 'center'; c.fillText(f.s, f.x, f.y - f.t * 30); c.globalAlpha = 1; }
  }
}
function hud(c) {
  const W = GK.W;
  GK.text(String(st.score).padStart(8, '0'), OX + 10, OY + 18, { size: 16, align: 'left', color: '#fff' });
  GK.text('HI ' + Math.max(save.best, st.score), OX + 10, OY + 36, { size: 10, align: 'left', color: '#a8b0c8' });
  for (let i = 0; i < Math.min(6, st.lives); i++) { c.save(); c.translate(OX + 16 + i * 16, OY + 54); c.scale(0.45, 0.45); drawPlayer(c, 0, 0, 0); c.restore(); }
  for (let i = 0; i < Math.min(7, st.bombs); i++) { c.fillStyle = '#ff9a2a'; c.beginPath(); c.arc(OX + 14 + i * 14, OY + FH * K - 16, 5, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.font = '900 7px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('B', OX + 14 + i * 14, OY + FH * K - 15.5); }
  const wc = { red: '#ff6a5a', blue: '#6aa0ff', green: '#6aff8a' }[st.wpn]; GK.text(C.items[st.wpn].name + ' Lv' + st.lvl, OX + FW * K - 70, OY + FH * K - 16, { size: 12, color: wc });
  if (st.medal > 100) GK.text('勳章 ' + st.medal, OX + FW * K - 70, OY + FH * K - 34, { size: 10, color: '#ffe070' });
  const bf = st.foes.find(function (f) { return f.isBoss || f.B.mid; });
  if (bf && !bf.enter) { const bw = FW * K - 120; GK.bar(OX + 60, OY + 70, bw, 7, bf.hp / bf.max, '#ff4a5a'); GK.text(bf.isBoss ? C.bosses[bf.bi].name : '大型敵機', OX + 60, OY + 62, { size: 10, align: 'left', color: '#ffb0b0' }); }
  const cx = OX + FW * K / 2, cy = OY + FH * K * 0.4;
  if (st.intro > 0) { c.globalAlpha = Math.min(1, st.intro); GK.text('STAGE ' + (st.stage + 1), cx, cy - 16, { size: 16, color: '#a8d0ff' }); GK.text(C.stages[st.stage].name, cx, cy + 14, { size: 28 }); c.globalAlpha = 1; }
  if (st.warn > 0 && Math.floor(st.warn * 4) % 2) { c.fillStyle = 'rgba(200,0,0,.35)'; c.fillRect(OX, cy - 30, FW * K, 60); GK.text('WARNING', cx, cy, { size: 32, color: '#ff4a4a' }); }
  if (st.bossIntro > 0 && st.boss) { c.globalAlpha = Math.min(1, st.bossIntro); GK.text(C.bosses[st.boss.bi].name, cx, cy + 40, { size: 22, color: '#ffd0d0' }); GK.text('「' + C.bosses[st.boss.bi].say + '」', cx, cy + 66, { size: 12, color: '#ffe0e0' }); c.globalAlpha = 1; }
  if (st.msgT > 0) { c.globalAlpha = Math.min(1, st.msgT * 2); GK.text(st.msg, cx, OY + FH * K * 0.62, { size: 15, color: '#ffe9a8' }); c.globalAlpha = 1; }
  if (st.clearT > 0 && st.clearT < 2.6) GK.text('STAGE CLEAR', cx, cy, { size: 30, color: '#ffe070' });
}

// ================= 場景 =================
let bombBtn = null, drag = null;
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👆 手指按住任何地方拖曳，戰機跟著移動（自動射擊）', '🔴🔵🟢 P 道具會換顏色：紅散彈、藍雷射、綠飛彈，同色升級', '💣 右下炸彈清掉畫面上的子彈', '✨ 子彈擦身而過會加分，勳章連續撿分數越來越高', save.best ? '最高分 ' + save.best : ''].filter(Boolean),
    buttons: [{ text: '開始遊戲', onClick() { GK.go('play', { stage: 0 }); } }].concat(save.reach > 0 ? [{ text: '從第 ' + (Math.min(4, save.reach) + 1) + ' 關開始（分數歸零）', style: 'blue', onClick() { GK.go('play', { stage: Math.min(4, save.reach) }); } }] : []) }); },
  draw(c) { if (GK.img('bg')) GK.background('bg', ['#120a3a', '#02010a']); else { c.fillStyle = '#05051a'; c.fillRect(0, 0, GK.W, GK.H); for (const s of STARS) { c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(s[0] / FW * GK.W, (s[1] + GK.t * 60 * s[3]) % FH / FH * GK.H, s[2], s[2]); } } }
});
GK.scene('play', { pausable: true,
  enter(arg) { arg = arg || { stage: st ? st.stage : 0 }; newRun(arg.stage || 0, arg.keep || null); bombBtn = GK.vbutton('炸彈', 0.88, 0.9, 30, '#e07a2a'); drag = null; GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; fit(); dt = Math.min(dt, 1 / 30);
    bombBtn.fx = (OX + FW * K - 40) / GK.W; bombBtn.fy = (OY + FH * K - 60) / GK.H;
    const P = GK.pointer, inp = { dx: 0, dy: 0, bomb: bombBtn.pressed };
    if (P.down) { if (!drag || P.pressed) drag = { x: P.x, y: P.y }; inp.dx = (P.x - drag.x) / K * 1.15; inp.dy = (P.y - drag.y) / K * 1.15; drag.x = P.x; drag.y = P.y; } else drag = null;
    const k = GK.keys, sp = 260 * dt; if (k.ArrowLeft || k.a) inp.dx -= sp; if (k.ArrowRight || k.d) inp.dx += sp; if (k.ArrowUp || k.w) inp.dy -= sp; if (k.ArrowDown || k.s) inp.dy += sp; if (k.x || k[' ']) { inp.bomb = true; k.x = false; k[' '] = false; }
    step(dt, inp);
  },
  draw(c) {
    if (!st) return; fit();
    c.fillStyle = '#000'; c.fillRect(0, 0, GK.W, GK.H);
    c.save(); c.translate(OX, OY); c.scale(K, K); c.beginPath(); c.rect(0, 0, FW, FH); c.clip();
    drawBG(c);
    for (const f of st.foes) if (f.B.ground) drawFoe(c, f);
    drawItems(c);
    for (const f of st.foes) if (!f.B.ground) drawFoe(c, f);
    drawPB(c);
    if (st.p.dead <= 0 && (st.p.inv <= 0 || Math.floor(st.t * 14) % 2)) { drawPlayer(c, st.p.x, st.p.y, st.t); if (GK.pointer.down) { c.fillStyle = '#fff'; c.beginPath(); c.arc(st.p.x, st.p.y, 3.5, 0, TAU); c.fill(); c.strokeStyle = '#ff4a6a'; c.lineWidth = 1.5; c.stroke(); } }
    drawFx(c); drawBullets(c);
    if (st.bombT > 0) { const k = 1 - st.bombT / 2.2; c.fillStyle = 'rgba(255,240,200,' + Math.max(0, 0.5 - k * 0.5) + ')'; c.fillRect(0, 0, FW, FH); c.strokeStyle = 'rgba(255,200,100,' + (1 - k) + ')'; c.lineWidth = 8; c.beginPath(); c.arc(st.p.x, st.p.y, k * 600, 0, TAU); c.stroke(); }
    c.restore();
    hud(c);
  }
});
GK.scene('clear', {
  enter() { const last = st.stage === 4, keep = { score: st.score, lives: st.lives, bombs: st.bombs, wpn: st.wpn, lvl: st.lvl };
    GK.menu({ title: last ? '任務完成！' : 'STAGE ' + (st.stage + 1) + ' CLEAR', subtitle: C.stages[st.stage].name, lines: (last ? [C.ending.text] : []).concat(['分數 ' + st.score, '擊落 ' + st.kills + ' 架　擦彈 ' + st.graze + ' 次', '最高分 ' + save.best]),
      buttons: (last ? [] : [{ text: '下一關：' + C.stages[st.stage + 1].name, onClick() { GK.go('play', { stage: st.stage + 1, keep: keep }); } }]).concat([{ text: '回標題', style: 'gray', onClick() { GK.go('title'); } }]) }); },
  draw(c) { c.fillStyle = '#05051a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); GK.menu({ title: 'GAME OVER', subtitle: C.stages[st.stage].name + '・分數 ' + st.score, lines: ['最高分 ' + save.best, '小提示：被子彈包圍時按炸彈', '綠色飛彈會自己追敵人，適合新手'], buttons: [{ text: '接關（這一關重來，分數歸零）', onClick() { GK.go('play', { stage: st.stage }); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw(c) { c.fillStyle = '#100208'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
