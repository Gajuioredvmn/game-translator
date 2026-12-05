/* 割草生存（完整版，吸血鬼倖存者風格）：三個角色、八種武器（各八級，滿級加對應道具可以進化）、八種被動道具、
 * 十分鐘的怪物波次（成群包圍、精英怪掉寶箱、五分鐘中魔王、十分鐘死神）、燭台掉雞腿和磁鐵、金幣可以買永久強化。 */
(function () {
'use strict';
const C = GK.config({
  title: '割草倖存者', subtitle: '撐過十分鐘！', story: '黑夜降臨，怪物從四面八方湧來。撐到天亮，你就贏了。',
  heroes: [
    { id: 'knight', name: '亞瑟', desc: '騎士，用鞭子，血比較多' },
    { id: 'mage', name: '伊莉絲', desc: '法師，用魔法飛彈，冷卻比較短' },
    { id: 'hunter', name: '羅賓', desc: '獵人，用飛刀，跑比較快' }
  ],
  enemies: [
    { id: 'bat', name: '蝙蝠' }, { id: 'zombie', name: '殭屍' }, { id: 'skeleton', name: '骷髏' }, { id: 'ghost', name: '幽靈' },
    { id: 'wolf', name: '狼人' }, { id: 'mummy', name: '木乃伊' }, { id: 'mantis', name: '巨螳螂' }
  ],
  bosses: [{ id: 'giant', name: '巨人石像', say: '吼——！' }, { id: 'reaper', name: '死神', say: '時間到了。' }],
  weapons: [
    { id: 'whip', name: '鞭子' }, { id: 'wand', name: '魔法飛彈' }, { id: 'knife', name: '飛刀' }, { id: 'axe', name: '斧頭' },
    { id: 'bible', name: '聖經' }, { id: 'garlic', name: '大蒜' }, { id: 'thunder', name: '雷電' }, { id: 'holy', name: '聖水' }
  ],
  evolved: [
    { id: 'whip', name: '血之鞭' }, { id: 'wand', name: '聖杖' }, { id: 'knife', name: '千刃' }, { id: 'axe', name: '死神鐮刀' },
    { id: 'bible', name: '虛空經典' }, { id: 'garlic', name: '靈魂吞噬者' }, { id: 'thunder', name: '天雷' }, { id: 'holy', name: '聖域' }
  ],
  passives: [
    { id: 'might', name: '菠菜' }, { id: 'armor', name: '盔甲' }, { id: 'heart', name: '空心之心' }, { id: 'wings', name: '翅膀' },
    { id: 'candle', name: '燭台' }, { id: 'tome', name: '空白之書' }, { id: 'magnet', name: '吸引器' }, { id: 'crown', name: '王冠' }
  ],
  items: { chicken: { name: '烤雞' }, gold: { name: '金幣' }, chest: { name: '寶箱' } },
  ending: { text: '天亮了。你撐過了這一夜。' }
}, ['heroes', 'enemies', 'bosses', 'weapons', 'evolved', 'passives']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2, WIN_T = 600;
function rr(a, b) { return a + Math.random() * (b - a); }
const WID = ['whip', 'wand', 'knife', 'axe', 'bible', 'garlic', 'thunder', 'holy'];
const PID = ['might', 'armor', 'heart', 'wings', 'candle', 'tome', 'magnet', 'crown'];
const PDESC = { might: '傷害 +10%', armor: '受到的傷害 -1', heart: '最大生命 +20%', wings: '移動速度 +10%', candle: '攻擊範圍 +10%', tome: '冷卻時間 -8%', magnet: '撿經驗範圍 +25%', crown: '經驗值 +8%' };
const EVO = { whip: 'heart', wand: 'tome', knife: 'wings', axe: 'candle', bible: 'tome', garlic: 'armor', thunder: 'crown', holy: 'magnet' };
const WDESC = { whip: '橫向抽打前方', wand: '射向最近的敵人', knife: '連續射向最近的敵人', axe: '往上拋，再掉下來', bible: '繞著身體轉', garlic: '傷害身邊所有敵人', thunder: '隨機落雷', holy: '在地上燒出聖火' };
const HERO = { knight: { w: 'whip', hp: 130, spd: 1, cd: 1 }, mage: { w: 'wand', hp: 90, spd: 1, cd: 0.9 }, hunter: { w: 'knife', hp: 100, spd: 1.15, cd: 1 } };
// 敵人數值
const FOE = {
  bat: { hp: 5, sp: 70, dmg: 4, xp: 1, r: 10, col: '#6a4a8a' }, zombie: { hp: 14, sp: 38, dmg: 7, xp: 1, r: 13, col: '#5a8a4a' },
  skeleton: { hp: 22, sp: 48, dmg: 9, xp: 2, r: 13, col: '#d8d4c4' }, ghost: { hp: 18, sp: 62, dmg: 8, xp: 2, r: 13, col: '#a8c8e8' },
  wolf: { hp: 45, sp: 78, dmg: 11, xp: 3, r: 15, col: '#7a6a5a' }, mummy: { hp: 110, sp: 34, dmg: 16, xp: 5, r: 17, col: '#d8c08a' },
  mantis: { hp: 220, sp: 46, dmg: 20, xp: 8, r: 20, col: '#5ab04a' },
  giant: { hp: 4500, sp: 42, dmg: 30, xp: 0, r: 40, col: '#8a8478', boss: true }, reaper: { hp: 60000, sp: 160, dmg: 999, xp: 0, r: 26, col: '#2a2a3a', boss: true }
};
// 每分鐘的怪
const WAVES = [
  { pool: ['bat', 'zombie'], rate: 1.4, max: 40 }, { pool: ['bat', 'zombie', 'skeleton'], rate: 2.2, max: 70 }, { pool: ['zombie', 'skeleton', 'ghost'], rate: 3, max: 100 },
  { pool: ['skeleton', 'ghost', 'wolf'], rate: 3.6, max: 130 }, { pool: ['ghost', 'wolf', 'mummy'], rate: 4.2, max: 150 }, { pool: ['wolf', 'mummy', 'bat'], rate: 5, max: 170 },
  { pool: ['mummy', 'wolf', 'skeleton'], rate: 5.6, max: 190 }, { pool: ['mummy', 'mantis', 'ghost'], rate: 6, max: 210 }, { pool: ['mantis', 'wolf', 'mummy'], rate: 6.6, max: 230 }, { pool: ['mantis', 'mummy', 'wolf', 'bat'], rate: 7.2, max: 250 }
];
const SWARMS = [[45, 'bat', 'ring'], [100, 'zombie', 'wall'], [150, 'bat', 'ring'], [210, 'ghost', 'ring'], [270, 'skeleton', 'wall'], [330, 'bat', 'ring'], [390, 'wolf', 'ring'], [450, 'mummy', 'wall'], [510, 'ghost', 'ring'], [560, 'mantis', 'ring']];
const ELITES = [120, 240, 360, 420, 480, 540];

// ================= 存檔（金幣、永久強化） =================
let save = GK.load('survivor', null) || {}; if (!save.gold) save.gold = 0; if (!save.up) save.up = {}; if (!save.best) save.best = 0; if (!save.wins) save.wins = 0;
function persist() { GK.save('survivor', save); }
const SHOP = [{ id: 'might', name: '力量', d: '傷害 +5%', max: 5, cost: 150 }, { id: 'hp', name: '體力', d: '最大生命 +10%', max: 5, cost: 120 }, { id: 'armor', name: '護甲', d: '受到的傷害 -1', max: 3, cost: 300 }, { id: 'speed', name: '敏捷', d: '移動 +5%', max: 3, cost: 150 }, { id: 'magnet', name: '磁力', d: '撿取範圍 +15%', max: 3, cost: 100 }, { id: 'growth', name: '成長', d: '經驗 +5%', max: 5, cost: 200 }];
function upLv(id) { return save.up[id] || 0; }

// ================= 狀態 =================
let st = null;
function newRun(hero, opts) {
  const H = HERO[hero] || HERO.knight; opts = opts || {};
  st = { hero: hero, t: 0, p: { x: 0, y: 0, hp: 0, max: 0, face: 1, fy: 0, inv: 0, walk: 0, vx: 0, vy: 0 }, foes: [], gems: [], items: [], shots: [], fx: [], dmgs: [], props: [],
    weapons: [], passives: {}, lv: 1, xp: 0, need: 5, kills: 0, gold: 0, picks: null, spawnAcc: 0, swarmI: 0, eliteI: 0, boss: false, reaper: false, over: false, win: false, headless: !!opts.headless, chestQ: 0, freeze: 0, msg: '', msgT: 0 };
  st.p.max = H.hp * (1 + upLv('hp') * 0.1); st.p.hp = st.p.max;
  addWeapon(H.w);
  for (let k = 0; k < 10; k++) st.props.push(newProp());
}
function newProp() { const a = Math.random() * TAU, d = rr(400, 900); return { x: st.p.x + Math.cos(a) * d, y: st.p.y + Math.sin(a) * d, hp: 1 }; }
const API = window.__surv = { newRun: newRun, get st() { return st; } };
function stat(k) { const n = st.passives[k] || 0, H = HERO[st.hero];
  if (k === 'might') return (1 + n * 0.1 + upLv('might') * 0.05);
  if (k === 'armor') return n + upLv('armor');
  if (k === 'area') return 1 + (st.passives.candle || 0) * 0.1;
  if (k === 'cd') return H.cd * (1 - (st.passives.tome || 0) * 0.08);
  if (k === 'speed') return 145 * H.spd * (1 + (st.passives.wings || 0) * 0.1 + upLv('speed') * 0.05);
  if (k === 'magnet') return 85 * (1 + (st.passives.magnet || 0) * 0.25 + upLv('magnet') * 0.15);
  if (k === 'growth') return 1 + (st.passives.crown || 0) * 0.08 + upLv('growth') * 0.05;
  return 1; }
function addWeapon(id) { st.weapons.push({ id: id, lv: 1, cd: 0.3, evo: false, t: 0 }); }
function wOf(id) { return st.weapons.find(function (w) { return w.id === id; }); }

// ================= 武器 =================
function wStats(w) {
  const L = w.lv, E = w.evo, m = stat('might'), a = stat('area');
  switch (w.id) {
    case 'whip': return { dmg: (10 + L * 4) * m * (E ? 1.6 : 1), cd: 1.25 - L * 0.04, n: 2, area: a * (1 + L * 0.08) * (E ? 1.3 : 1) };
    case 'wand': return { dmg: (9 + L * 3) * m, cd: (E ? 0.2 : 1.1 - L * 0.06), n: 1 + Math.floor(L / 2.5), sp: 340 };
    case 'knife': return { dmg: (6 + L * 2.2) * m, cd: E ? 0.1 : 0.9 - L * 0.04, n: 1 + Math.floor(L / 2), sp: 520, pierce: L >= 5 ? 2 : 1 };
    case 'axe': return { dmg: (18 + L * 6) * m * (E ? 1.5 : 1), cd: 2.2 - L * 0.08, n: 1 + Math.floor(L / 3) + (E ? 2 : 0), pierce: E ? 99 : 3 + L, area: a };
    case 'bible': return { dmg: (8 + L * 3) * m * (E ? 1.4 : 1), cd: E ? 0 : 6, n: 1 + Math.floor(L / 2) + (E ? 1 : 0), dur: E ? 1e9 : 3 + L * 0.3, rad: 70 * a * (1 + L * 0.05) };
    case 'garlic': return { dmg: (3 + L * 1.5) * m * (E ? 1.6 : 1), cd: 0.75, rad: (48 + L * 7) * a * (E ? 1.25 : 1), heal: E };
    case 'thunder': return { dmg: (20 + L * 7) * m * (E ? 1.6 : 1), cd: 3.6 - L * 0.15 - (E ? 1 : 0), n: 1 + Math.floor(L / 2) + (E ? 2 : 0), rad: 30 * a };
    case 'holy': return { dmg: (5 + L * 2) * m * (E ? 1.5 : 1), cd: 3.4 - L * 0.12, n: 1 + Math.floor(L / 3), rad: (30 + L * 3) * a * (E ? 1.4 : 1), dur: 2 + L * 0.25 + (E ? 2 : 0), follow: E };
  }
}
function nearest(x, y, max) { let b = null, bd = (max || 9999) * (max || 9999); for (const f of st.foes) { if (f.dead) continue; const d = (f.x - x) * (f.x - x) + (f.y - y) * (f.y - y); if (d < bd) { bd = d; b = f; } } return b; }
function fireWeapon(w, dt) {
  const S = wStats(w), p = st.p; w.cd -= dt; w.t += dt;
  if (w.id === 'garlic') { if (w.cd <= 0) { w.cd = S.cd; for (const f of st.foes) if (!f.dead && dist2(f, p) < (S.rad + f.r) * (S.rad + f.r)) { hurtFoe(f, S.dmg, p, 6); if (S.heal && Math.random() < 0.05) p.hp = Math.min(p.max, p.hp + 1); } } return; }
  if (w.id === 'bible') { if (!w.on && w.cd <= 0) { w.on = S.dur; w.hits = new Map(); } if (w.on) { w.on -= dt; w.ang = (w.ang || 0) + dt * 3.4; for (let i = 0; i < S.n; i++) { const a = w.ang + i / S.n * TAU, bx = p.x + Math.cos(a) * S.rad, by = p.y + Math.sin(a) * S.rad; for (const f of st.foes) { if (f.dead) continue; if ((f.x - bx) * (f.x - bx) + (f.y - by) * (f.y - by) < (f.r + 14) * (f.r + 14)) { const lt = w.hits.get(f) || -9; if (w.t - lt > 0.5) { w.hits.set(f, w.t); hurtFoe(f, S.dmg, { x: bx, y: by }, 10); } } } } if (w.on <= 0) { w.on = 0; w.cd = S.cd * stat('cd'); } } return; }
  if (w.cd > 0) return; w.cd = S.cd * stat('cd');
  if (w.id === 'whip') { for (let i = 0; i < S.n; i++) { const dir = i === 0 ? p.face : -p.face; st.shots.push({ k: 'whip', x: p.x, y: p.y - 6 - i * 14, dir: dir, t: 0, life: 0.22, dmg: S.dmg, area: S.area, hit: new Set(), delay: i * 0.12 }); } GK.sfx('click'); }
  else if (w.id === 'wand') { for (let i = 0; i < S.n; i++) { const tg = nearest(p.x, p.y, 600); const a = tg ? Math.atan2(tg.y - p.y, tg.x - p.x) + (i - (S.n - 1) / 2) * 0.12 : rr(0, TAU); st.shots.push({ k: 'bolt', x: p.x, y: p.y - 10, vx: Math.cos(a) * S.sp, vy: Math.sin(a) * S.sp, dmg: S.dmg, pierce: w.evo ? 3 : 1, life: 1.6, t: 0, hit: new Set() }); } GK.sfx('shoot'); }
  else if (w.id === 'knife') { const tgK = nearest(p.x, p.y, 420), base = tgK ? Math.atan2(tgK.y - p.y, tgK.x - p.x) : Math.atan2(p.vy || 0, p.vx || p.face); for (let i = 0; i < S.n; i++) { const a = base + (i - (S.n - 1) / 2) * 0.09; st.shots.push({ k: 'knife', x: p.x, y: p.y - 8 + (i - (S.n - 1) / 2) * 4, vx: Math.cos(a) * S.sp, vy: Math.sin(a) * S.sp, dmg: S.dmg, pierce: S.pierce, life: 1, t: i * -0.04, hit: new Set() }); } GK.sfx('shoot'); }
  else if (w.id === 'axe') { for (let i = 0; i < S.n; i++) st.shots.push({ k: 'axe', x: p.x, y: p.y - 10, vx: (i % 2 ? -1 : 1) * rr(40, 120) * (1 + i * 0.3), vy: -rr(380, 460), dmg: S.dmg, pierce: S.pierce, life: 2.2, t: 0, area: S.area, hit: new Set(), spin: 0 }); GK.sfx('jump'); }
  else if (w.id === 'thunder') { for (let i = 0; i < S.n; i++) { const pool = st.foes.filter(function (f) { return !f.dead && Math.abs(f.x - p.x) < 260 && Math.abs(f.y - p.y) < 420; }); const tg = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null; if (!tg) break; st.fx.push({ k: 'bolt', x: tg.x, y: tg.y, t: 0 }); for (const f of st.foes) if (!f.dead && dist2(f, tg) < (S.rad + f.r) * (S.rad + f.r)) hurtFoe(f, S.dmg, tg, 0); } GK.sfx('explode'); }
  else if (w.id === 'holy') { for (let i = 0; i < S.n; i++) { const a = rr(0, TAU), d = rr(60, 160); st.shots.push({ k: 'holy', x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, life: S.dur, t: 0, dmg: S.dmg, rad: S.rad, tick: 0, follow: S.follow, fall: 0.35 }); } }
}
function dist2(a, b) { return (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y); }
function stepShots(dt) {
  const p = st.p;
  for (const s of st.shots) {
    s.t += dt; if (s.t < 0) continue;
    if (s.k === 'whip') { if (s.t < s.delay) continue; const W = 130 * s.area, H = 30 * s.area, x0 = s.dir > 0 ? p.x : p.x - W; s.x = p.x; s.y = p.y - 6; for (const f of st.foes) if (!f.dead && !s.hit.has(f) && f.x + f.r > x0 && f.x - f.r < x0 + W && Math.abs(f.y - s.y) < H / 2 + f.r) { s.hit.add(f); hurtFoe(f, s.dmg, p, 14); } if (s.t > s.delay + s.life) s.dead = true; continue; }
    if (s.k === 'holy') { if (s.fall > 0) { s.fall -= dt; continue; } if (s.follow) { s.x += (p.x - s.x) * dt * 0.8; s.y += (p.y - s.y) * dt * 0.8; } s.tick -= dt; if (s.tick <= 0) { s.tick = 0.4; for (const f of st.foes) if (!f.dead && dist2(f, s) < (s.rad + f.r) * (s.rad + f.r)) hurtFoe(f, s.dmg, s, 0); } if (s.t > s.life) s.dead = true; continue; }
    if (s.k === 'axe') { s.vy += 900 * dt; s.spin += dt * 14; }
    s.x += s.vx * dt; s.y += s.vy * dt;
    const R = s.k === 'axe' ? 16 * s.area : s.k === 'bolt' ? 8 : 7;
    for (const f of st.foes) { if (f.dead || s.hit.has(f)) continue; if (dist2(f, s) < (f.r + R) * (f.r + R)) { s.hit.add(f); hurtFoe(f, s.dmg, s, s.k === 'knife' ? 4 : 8); s.pierce--; if (s.pierce <= 0) { s.dead = true; break; } } }
    if (s.t > s.life) s.dead = true;
  }
  st.shots = st.shots.filter(function (s) { return !s.dead; });
}
function hurtFoe(f, dmg, from, kb) {
  dmg = Math.round(dmg * rr(0.9, 1.1)); f.hp -= dmg; f.hit = 0.1;
  if (kb && !f.B.boss) { const a = Math.atan2(f.y - from.y, f.x - from.x); f.kx = Math.cos(a) * kb * 18; f.ky = Math.sin(a) * kb * 18; }
  if (!st.headless && st.dmgs.length < 60) st.dmgs.push({ x: f.x + rr(-6, 6), y: f.y - f.r, s: dmg, t: 0 });
  if (f.hp <= 0 && !f.dead) killFoe(f);
}
function killFoe(f) {
  f.dead = true; st.kills++;
  if (!st.headless) st.fx.push({ k: 'pop', x: f.x, y: f.y, r: f.r, col: f.B.col, t: 0 });
  if (f.elite || f.B.boss && f.id !== 'reaper') { st.items.push({ k: 'chest', x: f.x, y: f.y }); if (f.B.boss) { st.msg = '打倒了 ' + C.bosses[0].name + '！'; st.msgT = 2.5; } }
  if (f.B.xp) { const v = f.B.xp * (f.elite ? 10 : 1); if (st.gems.length > 320) { const g = st.gems[Math.floor(Math.random() * st.gems.length)]; g.v += v; } else st.gems.push({ x: f.x, y: f.y, v: v }); }
  if (Math.random() < 0.012) st.items.push({ k: 'gold', x: f.x, y: f.y, v: 10 });
  if (f.id === 'reaper') { win(); }
}
// ================= 怪物 =================
function spawnFoe(id, x, y, o) { const B = FOE[id], tm = 1 + st.t / 240; const f = Object.assign({ id: id, B: B, x: x, y: y, hp: B.hp * (B.boss ? 1 : tm) * (0.75 + DIFF * 0.25), r: B.r, sp: B.sp * (B.boss ? 1 : 1 + st.t / 1500), dmg: B.dmg * (B.boss ? 1 : 1 + st.t / 1200) * (0.55 + DIFF * 0.25), hit: 0, kx: 0, ky: 0, wob: rr(0, TAU) }, o || {}); if (f.elite) { f.hp *= 18; f.r *= 1.6; f.dmg *= 1.6; f.sp *= 0.9; } f.max = f.hp; st.foes.push(f); return f; }
function edgePos() { const vw = viewW() / 2 + 60, vh = viewH() / 2 + 60, s = Math.floor(Math.random() * 4), p = st.p; if (s === 0) return [p.x + rr(-vw, vw), p.y - vh]; if (s === 1) return [p.x + rr(-vw, vw), p.y + vh]; if (s === 2) return [p.x - vw, p.y + rr(-vh, vh)]; return [p.x + vw, p.y + rr(-vh, vh)]; }
function viewW() { return st.vw || 400; } function viewH() { return st.vh || 800; }
function spawner(dt) {
  if (st.reaper) return;
  const W = WAVES[Math.min(WAVES.length - 1, Math.floor(st.t / 60))], alive = st.foes.length;
  st.spawnAcc += dt * W.rate * 0.8 * (0.8 + DIFF * 0.2) * (alive < 15 ? 2 : 1);
  while (st.spawnAcc >= 1) { st.spawnAcc--; if (alive >= W.max) break; const e = edgePos(); spawnFoe(W.pool[Math.floor(Math.random() * W.pool.length)], e[0], e[1]); }
  while (st.swarmI < SWARMS.length && st.t >= SWARMS[st.swarmI][0]) { const S = SWARMS[st.swarmI++], p = st.p, n = S[2] === 'ring' ? 36 : 26;
    for (let i = 0; i < n; i++) { if (S[2] === 'ring') { const a = i / n * TAU, d = Math.max(viewW(), viewH()) * 0.6; spawnFoe(S[1], p.x + Math.cos(a) * d, p.y + Math.sin(a) * d); } else { const side = i % 2 ? 1 : -1; spawnFoe(S[1], p.x + side * (viewW() / 2 + 40), p.y + (i / 2 - n / 4) * 26, { line: side }); } }
    st.msg = S[2] === 'ring' ? '被包圍了！' : '怪物大軍來了！'; st.msgT = 1.8; }
  while (st.eliteI < ELITES.length && st.t >= ELITES[st.eliteI]) { st.eliteI++; const e = edgePos(), W2 = WAVES[Math.min(WAVES.length - 1, Math.floor(st.t / 60))]; spawnFoe(W2.pool[W2.pool.length - 1], e[0], e[1], { elite: true }); st.msg = '精英怪出現了，打倒會掉寶箱！'; st.msgT = 2; }
  if (!st.boss && st.t >= 300) { st.boss = true; const e = edgePos(); const b = spawnFoe('giant', e[0], e[1]); b.hp *= 0.8 + DIFF * 0.2 + st.weapons.length * 0.08; b.max = b.hp; st.bossRef = b; st.msg = C.bosses[0].name + '：「' + C.bosses[0].say + '」'; st.msgT = 3; GK.shake(10, 0.6); GK.sfx('explode'); }
  if (!st.reaper && st.t >= WIN_T) { st.reaper = true; st.foes.forEach(function (f) { if (!f.B.boss) f.dead = true; }); const e = edgePos(); st.bossRef = spawnFoe('reaper', e[0], e[1]); st.msg = C.bosses[1].name + '：「' + C.bosses[1].say + '」'; st.msgT = 3; st.reaperT = 0; }
}
function stepFoes(dt) {
  const p = st.p, arm = stat('armor');
  // 格子：推開重疊
  const G = 40, grid = new Map();
  for (const f of st.foes) { if (f.dead) continue; const k = ((f.x / G) | 0) * 7919 + ((f.y / G) | 0); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(f); }
  for (const f of st.foes) {
    if (f.dead) continue; if (f.hit > 0) f.hit -= dt;
    let dx = p.x - f.x, dy = p.y - f.y; const d = Math.hypot(dx, dy) || 1;
    if (st.freeze > 0 && f.id !== 'reaper') { f.kx *= 0.8; f.ky *= 0.8; continue; }
    let vx = dx / d * f.sp, vy = dy / d * f.sp;
    if (f.id === 'bat' || f.id === 'ghost') { f.wob += dt * 4; vx += Math.cos(f.wob) * 30; vy += Math.sin(f.wob) * 30; }
    if (f.line) { vx = -f.line * f.sp; vy = dy / d * f.sp * 0.3; if (Math.abs(f.x - p.x) > viewW()) f.dead = true; }
    if (f.id === 'giant') { f.ct = (f.ct || 0) + dt; if (f.ct > 4) { f.ct = 0; f.charge = 0.8; } if (f.charge > 0) { f.charge -= dt; vx *= 3; vy *= 3; } }
    if (f.id === 'reaper') { vx = dx / d * (130 + st.reaperT * 4); vy = dy / d * (130 + st.reaperT * 4); st.reaperT += dt; }
    f.x += (vx + f.kx) * dt; f.y += (vy + f.ky) * dt; f.kx *= Math.pow(0.001, dt); f.ky *= Math.pow(0.001, dt);
    if (f.id !== 'ghost' && !f.B.boss) { const k0 = ((f.x / G) | 0), k1 = ((f.y / G) | 0); for (let gx = k0 - 1; gx <= k0 + 1; gx++) for (let gy = k1 - 1; gy <= k1 + 1; gy++) { const a = grid.get(gx * 7919 + gy); if (!a) continue; for (const o of a) { if (o === f) continue; const ox = f.x - o.x, oy = f.y - o.y, dd = ox * ox + oy * oy, rr2 = (f.r + o.r) * 0.8; if (dd < rr2 * rr2 && dd > 0.01) { const m = (rr2 - Math.sqrt(dd)) * 0.5; const q = Math.sqrt(dd); f.x += ox / q * m; f.y += oy / q * m; } } } }
    if (p.inv <= 0 && d < f.r + 10) { const dmg = Math.max(1, f.dmg - arm); p.hp -= dmg; p.inv = 0.45; GK.sfx('hurt'); if (!st.headless) GK.flash('#f00', 0.08); if (p.hp <= 0) { lose(); return; } }
    // 太遠的怪移到前面
    if (d > Math.max(viewW(), viewH()) * 1.1 && !f.B.boss) { const e = edgePos(); f.x = e[0]; f.y = e[1]; }
  }
  st.foes = st.foes.filter(function (f) { return !f.dead; });
}
function stepPickups(dt) {
  const p = st.p, mag = stat('magnet');
  for (const g of st.gems) {
    const d2 = dist2(g, p);
    if (g.pull || d2 < mag * mag) { g.pull = true; const a = Math.atan2(p.y - g.y, p.x - g.x), sp = 420; g.x += Math.cos(a) * sp * dt; g.y += Math.sin(a) * sp * dt; }
    if (d2 < 18 * 18) { g.got = true; gainXp(g.v); }
  }
  st.gems = st.gems.filter(function (g) { return !g.got; });
  for (const it of st.items) {
    if (dist2(it, p) < 24 * 24) { it.got = true;
      if (it.k === 'chicken') { p.hp = Math.min(p.max, p.hp + 30); GK.sfx('powerup'); }
      else if (it.k === 'gold') { st.gold += it.v; GK.sfx('coin'); }
      else if (it.k === 'magnet') { st.gems.forEach(function (g) { g.pull = true; }); GK.sfx('powerup'); }
      else if (it.k === 'cross') { st.foes.forEach(function (f) { if (!f.B.boss) hurtFoe(f, 9999, p, 0); }); GK.flash('#fff', 0.3); GK.sfx('explode'); }
      else if (it.k === 'clock') { st.freeze = 6; GK.sfx('powerup'); }
      else if (it.k === 'chest') { openChest(); } }
  }
  st.items = st.items.filter(function (i) { return !i.got; });
  // 燭台
  for (const pr of st.props) {
    if (dist2(pr, p) > 1100 * 1100) Object.assign(pr, newProp());
    for (const s of st.shots) if (!pr.broke && s.t >= 0 && dist2(s, pr) < 30 * 30) pr.broke = true;
    if (pr.broke) { const r = Math.random(); st.items.push({ k: r < 0.45 ? 'chicken' : r < 0.6 ? 'magnet' : r < 0.7 ? 'cross' : r < 0.78 ? 'clock' : 'gold', x: pr.x, y: pr.y, v: 25 }); Object.assign(pr, newProp()); pr.broke = false; }
  }
}
function gainXp(v) { st.xp += v * stat('growth'); while (st.xp >= st.need) { st.xp -= st.need; st.lv++; st.need = Math.round(4 + st.lv * 3 + Math.pow(st.lv, 1.3)); st.pendingLv = (st.pendingLv || 0) + 1; } }
// ================= 升級選項 =================
function choices(n) {
  const out = [], wFull = st.weapons.length >= 6, pFull = Object.keys(st.passives).length >= 6;
  for (const w of st.weapons) if (w.lv < 8) out.push({ t: 'w', id: w.id });
  if (!wFull) for (const id of WID) if (!wOf(id)) out.push({ t: 'w', id: id, isNew: true });
  for (const id of PID) { const n2 = st.passives[id] || 0; if (n2 > 0 && n2 < 5 || n2 === 0 && !pFull) out.push({ t: 'p', id: id, isNew: n2 === 0 }); }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const tmp = out[i]; out[i] = out[j]; out[j] = tmp; }
  // 已有的武器升級比較容易出現
  out.sort(function (a, b) { return (a.isNew ? 1 : 0) - (b.isNew ? 1 : 0) + (Math.random() - 0.5) * 1.6; });
  const pick = out.slice(0, n);
  if (!pick.length) pick.push({ t: 'gold' }, { t: 'heal' });
  return pick;
}
function apply(c) {
  if (c.t === 'w') { const w = wOf(c.id); if (w) w.lv++; else addWeapon(c.id); }
  else if (c.t === 'p') { st.passives[c.id] = (st.passives[c.id] || 0) + 1; if (c.id === 'heart') { const old = st.p.max; st.p.max = HERO[st.hero].hp * (1 + upLv('hp') * 0.1) * (1 + st.passives.heart * 0.2); st.p.hp += st.p.max - old; } }
  else if (c.t === 'gold') st.gold += 25; else if (c.t === 'heal') st.p.hp = Math.min(st.p.max, st.p.hp + 30);
  GK.sfx('powerup');
}
function openChest() {
  // 能進化就進化，不然升級一個武器
  const evo = st.weapons.find(function (w) { return w.lv >= 8 && !w.evo && (st.passives[EVO[w.id]] || 0) > 0; });
  if (evo) { evo.evo = true; st.chestMsg = '進化！' + C.weapons[WID.indexOf(evo.id)].name + ' → ' + C.evolved[WID.indexOf(evo.id)].name; }
  else { const ups = st.weapons.filter(function (w) { return w.lv < 8; }); if (ups.length) { const w = ups[Math.floor(Math.random() * ups.length)]; w.lv++; st.chestMsg = C.weapons[WID.indexOf(w.id)].name + ' 升到 Lv' + w.lv; } else { st.gold += 50; st.chestMsg = C.items.gold.name + ' +50'; } }
  st.gold += 20; st.chestT = 2.4; GK.sfx('levelup');
}
function lose() { if (st.over) return; st.over = true; st.win = false; endRun(); }
function win() { if (st.over) return; st.over = true; st.win = true; save.wins++; endRun(); }
function endRun() { save.gold += st.gold + Math.floor(st.kills / 50); save.best = Math.max(save.best, Math.floor(st.t)); persist(); if (!st.headless) setTimeout(function () { GK.go('over'); }, 1400); }
function step(dt, inp) {
  if (st.over) return;
  if (st.picks) return; // 等選升級
  st.t += dt; if (st.msgT > 0) st.msgT -= dt; if (st.chestT > 0) st.chestT -= dt; if (st.freeze > 0) st.freeze -= dt;
  const p = st.p, sp = stat('speed');
  let mx = inp.mx || 0, my = inp.my || 0; const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
  p.vx = mx; p.vy = my; p.x += mx * sp * dt; p.y += my * sp * dt; if (mx) p.face = mx > 0 ? 1 : -1; p.fy = my; if (m > 0.1) p.walk += dt * 10;
  if (p.inv > 0) p.inv -= dt;
  if ((st.passives.heart || 0) >= 3) p.hp = Math.min(p.max, p.hp + dt * 0.3);
  spawner(dt);
  for (const w of st.weapons) fireWeapon(w, dt);
  stepShots(dt); stepFoes(dt); if (st.over) return; stepPickups(dt);
  for (const f of st.fx) f.t += dt; st.fx = st.fx.filter(function (f) { return f.t < 0.4; });
  for (const d of st.dmgs) d.t += dt; st.dmgs = st.dmgs.filter(function (d) { return d.t < 0.6; });
  if (st.pendingLv > 0 && !st.picks) { st.pendingLv--; st.picks = choices(st.passives.crown >= 3 ? 4 : 3); GK.sfx('levelup'); }
}
API.step = step; API.apply = function (c) { apply(c); st.picks = null; }; API.choices = choices; API.wStats = wStats;

// ================= 畫圖 =================
let CAM = { x: 0, y: 0 }, Z = 1;
const SPR = {};
function sprite(id, frame) {
  const key = id + frame; if (SPR[key]) return SPR[key];
  const B = FOE[id] || { r: 14, col: '#fff' }, s = Math.ceil(B.r * 3.2), cv = document.createElement('canvas'); cv.width = s * 2; cv.height = s * 2; const c = cv.getContext('2d'); c.scale(2, 2); c.translate(s / 2, s / 2 + B.r * 0.2);
  const r = B.r, f = frame, col = B.col;
  const eye = function (x, y, cc) { c.fillStyle = cc || '#ff3a3a'; c.beginPath(); c.arc(x, y, r * 0.12, 0, TAU); c.fill(); };
  if (id === 'bat') { c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, r * 0.5, r * 0.45, 0, 0, TAU); c.fill(); const wy = f ? -r * 0.5 : r * 0.2; c.beginPath(); c.moveTo(-r * 0.3, 0); c.quadraticCurveTo(-r * 1.1, wy - r * 0.4, -r * 1.3, wy); c.quadraticCurveTo(-r * 0.9, wy + r * 0.1, -r * 0.6, wy + r * 0.3); c.closePath(); c.fill(); c.beginPath(); c.moveTo(r * 0.3, 0); c.quadraticCurveTo(r * 1.1, wy - r * 0.4, r * 1.3, wy); c.quadraticCurveTo(r * 0.9, wy + r * 0.1, r * 0.6, wy + r * 0.3); c.closePath(); c.fill(); eye(-r * 0.18, -r * 0.08); eye(r * 0.18, -r * 0.08); }
  else if (id === 'zombie' || id === 'mummy' || id === 'skeleton' || id === 'wolf') {
    const legA = f ? 0.3 : -0.3; c.strokeStyle = id === 'skeleton' ? '#c8c4b4' : id === 'mummy' ? '#b8a070' : '#3a4a3a'; c.lineWidth = r * 0.3; c.lineCap = 'round'; c.beginPath(); c.moveTo(-r * 0.2, r * 0.3); c.lineTo(-r * 0.2 + Math.sin(legA) * r * 0.6, r * 1.0); c.moveTo(r * 0.2, r * 0.3); c.lineTo(r * 0.2 - Math.sin(legA) * r * 0.6, r * 1.0); c.stroke();
    c.fillStyle = id === 'zombie' ? '#4a5a8a' : col; GK_rr(c, -r * 0.45, -r * 0.4, r * 0.9, r * 0.8, r * 0.2);
    if (id === 'mummy') { c.strokeStyle = '#a08860'; c.lineWidth = 1.5; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(-r * 0.45, -r * 0.3 + k * r * 0.2); c.lineTo(r * 0.45, -r * 0.2 + k * r * 0.2); c.stroke(); } }
    if (id === 'skeleton') { c.fillStyle = '#8a8474'; for (let k = 0; k < 3; k++) c.fillRect(-r * 0.3, -r * 0.25 + k * r * 0.22, r * 0.6, r * 0.08); }
    c.strokeStyle = id === 'wolf' ? col : id === 'zombie' ? col : col; c.lineWidth = r * 0.26; c.beginPath(); c.moveTo(-r * 0.4, -r * 0.2); c.lineTo(-r * 0.95, -r * 0.3 + (f ? 4 : 0)); c.moveTo(r * 0.4, -r * 0.2); c.lineTo(r * 0.95, -r * 0.3 + (f ? 0 : 4)); c.stroke();
    c.fillStyle = id === 'zombie' ? '#7aa86a' : col; c.beginPath(); c.arc(0, -r * 0.75, r * 0.42, 0, TAU); c.fill();
    if (id === 'wolf') { c.beginPath(); c.moveTo(-r * 0.35, -r * 1.0); c.lineTo(-r * 0.2, -r * 1.35); c.lineTo(-r * 0.05, -r * 1.05); c.moveTo(r * 0.35, -r * 1.0); c.lineTo(r * 0.2, -r * 1.35); c.lineTo(r * 0.05, -r * 1.05); c.fill(); c.fillStyle = '#5a4a3a'; c.beginPath(); c.ellipse(0, -r * 0.6, r * 0.22, r * 0.15, 0, 0, TAU); c.fill(); eye(-r * 0.15, -r * 0.82, '#ffd03a'); eye(r * 0.15, -r * 0.82, '#ffd03a'); }
    else if (id === 'skeleton') { c.fillStyle = '#1a1a1a'; c.beginPath(); c.arc(-r * 0.15, -r * 0.78, r * 0.11, 0, TAU); c.arc(r * 0.15, -r * 0.78, r * 0.11, 0, TAU); c.fill(); c.fillRect(-r * 0.15, -r * 0.55, r * 0.3, r * 0.06); }
    else { eye(-r * 0.15, -r * 0.8, id === 'mummy' ? '#ffd03a' : '#ff3a3a'); eye(r * 0.15, -r * 0.8, id === 'mummy' ? '#ffd03a' : '#ff3a3a'); }
  }
  else if (id === 'ghost') { c.globalAlpha = 0.85; c.fillStyle = col; c.beginPath(); c.arc(0, -r * 0.2, r * 0.7, Math.PI, 0); c.lineTo(r * 0.7, r * 0.6); for (let k = 0; k < 4; k++) c.lineTo(r * 0.7 - (k + 0.5) * r * 0.35, r * (f ? 0.35 : 0.5) + (k % 2) * r * 0.25); c.lineTo(-r * 0.7, r * 0.6); c.closePath(); c.fill(); c.globalAlpha = 1; c.fillStyle = '#1a2a4a'; c.beginPath(); c.ellipse(-r * 0.25, -r * 0.25, r * 0.12, r * 0.18, 0, 0, TAU); c.ellipse(r * 0.25, -r * 0.25, r * 0.12, r * 0.18, 0, 0, TAU); c.fill(); }
  else if (id === 'mantis') { c.fillStyle = col; c.beginPath(); c.ellipse(0, r * 0.2, r * 0.4, r * 0.7, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-r * 0.3, -r * 0.6); c.lineTo(0, -r * 1.0); c.lineTo(r * 0.3, -r * 0.6); c.closePath(); c.fill(); c.strokeStyle = '#3a8a3a'; c.lineWidth = r * 0.14; c.beginPath(); c.moveTo(-r * 0.3, -r * 0.3); c.lineTo(-r * 0.9, -r * (f ? 0.9 : 0.6)); c.lineTo(-r * 0.6, -r * 0.1); c.moveTo(r * 0.3, -r * 0.3); c.lineTo(r * 0.9, -r * (f ? 0.6 : 0.9)); c.lineTo(r * 0.6, -r * 0.1); c.stroke(); eye(-r * 0.15, -r * 0.75, '#ff5a2a'); eye(r * 0.15, -r * 0.75, '#ff5a2a'); }
  else if (id === 'giant') { c.fillStyle = '#6a645a'; c.fillRect(-r * 0.5, r * 0.3, r * 0.35, r * 0.7); c.fillRect(r * 0.15, r * 0.3, r * 0.35, r * 0.7); c.fillStyle = col; GK_rr(c, -r * 0.7, -r * 0.6, r * 1.4, r * 1.0, r * 0.2); c.fillStyle = '#9a9488'; c.fillRect(-r * 1.0, -r * 0.5 + (f ? 4 : 0), r * 0.3, r * 0.9); c.fillRect(r * 0.7, -r * 0.5 + (f ? 0 : 4), r * 0.3, r * 0.9); c.fillStyle = '#7a7468'; c.beginPath(); c.arc(0, -r * 0.8, r * 0.35, 0, TAU); c.fill(); eye(-r * 0.12, -r * 0.82, '#ff6a2a'); eye(r * 0.12, -r * 0.82, '#ff6a2a'); c.strokeStyle = '#5a544a'; c.lineWidth = 2; c.beginPath(); c.moveTo(-r * 0.4, -r * 0.3); c.lineTo(-r * 0.1, r * 0.1); c.lineTo(r * 0.3, -r * 0.2); c.stroke(); }
  else if (id === 'reaper') { c.fillStyle = '#1a1a26'; c.beginPath(); c.moveTo(0, -r * 1.1); c.quadraticCurveTo(r * 0.9, -r * 0.6, r * 0.7, r * 0.9); for (let k = 0; k < 5; k++) c.lineTo(r * 0.7 - (k + 0.5) * r * 0.28, r * (f ? 0.7 : 0.9) + (k % 2) * r * 0.2); c.lineTo(-r * 0.7, r * 0.9); c.quadraticCurveTo(-r * 0.9, -r * 0.6, 0, -r * 1.1); c.fill(); c.fillStyle = '#e8e4d8'; c.beginPath(); c.arc(0, -r * 0.55, r * 0.3, 0, TAU); c.fill(); c.fillStyle = '#ff2a2a'; c.beginPath(); c.arc(-r * 0.1, -r * 0.58, r * 0.07, 0, TAU); c.arc(r * 0.1, -r * 0.58, r * 0.07, 0, TAU); c.fill(); c.strokeStyle = '#8a7a6a'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(r * 0.8, r * 0.9); c.lineTo(r * 0.8, -r * 1.3); c.stroke(); c.strokeStyle = '#d0d4dc'; c.lineWidth = 3; c.beginPath(); c.moveTo(r * 0.8, -r * 1.3); c.quadraticCurveTo(r * 0.1, -r * 1.5, -r * 0.4, -r * 0.9); c.stroke(); }
  SPR[key] = { cv: cv, s: s }; return SPR[key];
}
function GK_rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fill(); }
function hash(x, y, k) { let h = (x * 374761393 + y * 668265263 + (k || 0) * 1274126177) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function drawGround(c, W, H) {
  c.fillStyle = '#2a4a2a'; c.fillRect(0, 0, W, H);
  const T = 64, x0 = Math.floor((CAM.x - W / 2 / Z) / T) - 1, x1 = Math.floor((CAM.x + W / 2 / Z) / T) + 1, y0 = Math.floor((CAM.y - H / 2 / Z) / T) - 1, y1 = Math.floor((CAM.y + H / 2 / Z) / T) + 1;
  for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
    const sx = (tx * T - CAM.x) * Z + W / 2, sy = (ty * T - CAM.y) * Z + H / 2, h = hash(tx, ty);
    c.fillStyle = h < 0.5 ? '#2e5230' : '#2a4c2c'; c.fillRect(sx, sy, T * Z + 1, T * Z + 1);
    if (h > 0.86) { c.fillStyle = '#3e6a3a'; for (let k = 0; k < 3; k++) { const gx = sx + hash(tx, ty, k) * T * Z, gy = sy + hash(tx, ty, k + 5) * T * Z; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx - 3, gy - 7); c.lineTo(gx + 1, gy - 2); c.lineTo(gx + 3, gy - 8); c.lineTo(gx + 4, gy); c.fill(); } }
    else if (h > 0.8) { c.fillStyle = ['#e8d84a', '#e86a8a', '#f0f0f0'][Math.floor(hash(tx, ty, 3) * 3)]; c.beginPath(); c.arc(sx + T * Z * 0.5, sy + T * Z * 0.5, 2.5, 0, TAU); c.fill(); }
    else if (h < 0.035) { c.fillStyle = '#5a5a52'; c.beginPath(); c.ellipse(sx + T * Z * 0.4, sy + T * Z * 0.5, 9 * Z, 6 * Z, 0, 0, TAU); c.fill(); c.fillStyle = '#7a7a70'; c.beginPath(); c.ellipse(sx + T * Z * 0.38, sy + T * Z * 0.46, 5 * Z, 3 * Z, 0, 0, TAU); c.fill(); }
    else if (h < 0.06) { c.fillStyle = '#4a3a2a'; c.fillRect(sx + T * Z * 0.25, sy + T * Z * 0.3, T * Z * 0.5, 5 * Z); }
  }
}
function ws(x, y) { return [(x - CAM.x) * Z + GK.W / 2, (y - CAM.y) * Z + GK.H / 2]; }
function drawHero(c, x, y) {
  const p = st.p, bob = Math.abs(Math.sin(p.walk)) * 2, hero = st.hero;
  c.save(); c.translate(x, y); c.scale(Z * p.face, Z);
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 14, 11, 4, 0, 0, TAU); c.fill();
  c.translate(0, -bob);
  const body = { knight: '#5a6a8a', mage: '#7a3aa0', hunter: '#3a7a3a' }[hero], trim = { knight: '#c8c8d0', mage: '#e8c040', hunter: '#8a5a2a' }[hero];
  c.strokeStyle = '#3a2a2a'; c.lineWidth = 4; c.lineCap = 'round'; const lg = Math.sin(p.walk) * 4; c.beginPath(); c.moveTo(-3, 6); c.lineTo(-3 + lg, 14); c.moveTo(3, 6); c.lineTo(3 - lg, 14); c.stroke();
  if (hero === 'mage') { c.fillStyle = body; c.beginPath(); c.moveTo(-8, -6); c.lineTo(8, -6); c.lineTo(10, 10); c.lineTo(-10, 10); c.closePath(); c.fill(); } else { c.fillStyle = body; GK_rr(c, -8, -7, 16, 15, 4); }
  if (hero === 'knight') { c.fillStyle = '#c83a3a'; c.beginPath(); c.moveTo(-6, -6); c.quadraticCurveTo(-16, 2, -12, 12); c.lineTo(-6, 8); c.fill(); }
  c.fillStyle = trim; c.fillRect(-8, 2, 16, 3);
  c.fillStyle = '#f4cfa6'; c.beginPath(); c.arc(0, -13, 7.5, 0, TAU); c.fill();
  if (hero === 'knight') { c.fillStyle = '#b8c0cc'; c.beginPath(); c.arc(0, -14, 8, Math.PI, 0); c.fill(); c.fillRect(-8, -15, 16, 3); c.fillStyle = '#c83a3a'; c.fillRect(-1, -24, 3, 5); }
  else if (hero === 'mage') { c.fillStyle = body; c.beginPath(); c.moveTo(-9, -15); c.lineTo(10, -15); c.lineTo(-2, -32); c.closePath(); c.fill(); c.fillStyle = trim; c.fillRect(-9, -16, 19, 2); }
  else { c.fillStyle = '#4a8a3a'; c.beginPath(); c.arc(0, -14, 8, Math.PI * 0.9, Math.PI * 2.05); c.fill(); c.beginPath(); c.moveTo(-8, -15); c.lineTo(-14, -18); c.lineTo(-6, -12); c.fill(); c.fillStyle = '#c83a3a'; c.fillRect(4, -24, 2, 6); }
  c.fillStyle = '#1a1a22'; c.fillRect(2.5, -14, 2, 3);
  c.restore();
}
function drawShots(c) {
  const p = st.p;
  for (const s of st.shots) {
    if (s.t < 0) continue;
    if (s.k === 'whip') { if (s.t < s.delay) continue; const k = (s.t - s.delay) / s.life, W = 130 * s.area * Z, H = 30 * s.area * Z, q = ws(p.x, p.y - 6 - (s.delay ? 14 : 0)), w = wOf('whip'); c.globalAlpha = 1 - k; c.fillStyle = w && w.evo ? '#ff3a5a' : '#ffffff'; c.beginPath(); const x0 = q[0], x1 = q[0] + s.dir * W * Math.min(1, k * 3); c.moveTo(x0, q[1]); c.quadraticCurveTo((x0 + x1) / 2, q[1] - H, x1, q[1]); c.quadraticCurveTo((x0 + x1) / 2, q[1] - H * 0.3, x0, q[1]); c.fill(); c.globalAlpha = 1; continue; }
    const q = ws(s.x, s.y);
    if (s.k === 'bolt') { const g = c.createRadialGradient(q[0], q[1], 1, q[0], q[1], 10 * Z); g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, '#8ad0ff'); g.addColorStop(1, 'rgba(60,120,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(q[0], q[1], 10 * Z, 0, TAU); c.fill(); }
    else if (s.k === 'knife') { c.save(); c.translate(q[0], q[1]); c.rotate(Math.atan2(s.vy, s.vx)); c.fillStyle = '#e8eef4'; c.beginPath(); c.moveTo(10 * Z, 0); c.lineTo(-4 * Z, -3 * Z); c.lineTo(-4 * Z, 3 * Z); c.closePath(); c.fill(); c.fillStyle = '#6a4a2a'; c.fillRect(-9 * Z, -1.5 * Z, 5 * Z, 3 * Z); c.restore(); }
    else if (s.k === 'axe') { c.save(); c.translate(q[0], q[1]); c.rotate(s.spin); c.scale(Z * s.area, Z * s.area); c.strokeStyle = '#7a5a30'; c.lineWidth = 3; c.beginPath(); c.moveTo(-10, 0); c.lineTo(10, 0); c.stroke(); c.fillStyle = wOf('axe') && wOf('axe').evo ? '#c03a5a' : '#c8d0dc'; c.beginPath(); c.moveTo(6, -2); c.quadraticCurveTo(10, -14, 18, -10); c.lineTo(14, 4); c.closePath(); c.fill(); c.restore(); }
    else if (s.k === 'holy') { if (s.fall > 0) { c.fillStyle = '#9ad0ff'; c.beginPath(); c.arc(q[0], q[1] - s.fall * 200 * Z, 5 * Z, 0, TAU); c.fill(); continue; } const k = s.t / s.life, rad = s.rad * Z; const g = c.createRadialGradient(q[0], q[1], 2, q[0], q[1], rad); g.addColorStop(0, 'rgba(180,230,255,.7)'); g.addColorStop(0.7, 'rgba(80,160,255,.4)'); g.addColorStop(1, 'rgba(80,160,255,0)'); c.globalAlpha = Math.min(1, (1 - k) * 3); c.fillStyle = g; c.beginPath(); c.arc(q[0], q[1], rad, 0, TAU); c.fill(); for (let i = 0; i < 4; i++) { c.fillStyle = 'rgba(220,240,255,.8)'; const a = st.t * 3 + i * 1.7; c.beginPath(); c.arc(q[0] + Math.cos(a) * rad * 0.5, q[1] + Math.sin(a * 1.3) * rad * 0.3 - (st.t * 30 % 10), 3, 0, TAU); c.fill(); } c.globalAlpha = 1; }
  }
  const bw = wOf('bible'); if (bw && bw.on > 0) { const S = wStats(bw); for (let i = 0; i < S.n; i++) { const a = bw.ang + i / S.n * TAU, q = ws(p.x + Math.cos(a) * S.rad, p.y + Math.sin(a) * S.rad); c.save(); c.translate(q[0], q[1]); c.scale(Z, Z); c.fillStyle = bw.evo ? '#5a2a8a' : '#2a4a9a'; c.fillRect(-8, -10, 16, 20); c.fillStyle = '#e8d8a0'; c.fillRect(-6, -8, 12, 16); c.fillStyle = bw.evo ? '#c03aff' : '#d0a020'; c.fillRect(-1, -6, 2, 10); c.fillRect(-4, -3, 8, 2); c.restore(); } }
  const gw = wOf('garlic'); if (gw) { const S = wStats(gw), q = ws(p.x, p.y); c.fillStyle = gw.evo ? 'rgba(200,80,255,.12)' : 'rgba(255,240,200,.12)'; c.beginPath(); c.arc(q[0], q[1], S.rad * Z, 0, TAU); c.fill(); c.strokeStyle = gw.evo ? 'rgba(200,80,255,.35)' : 'rgba(255,240,200,.3)'; c.lineWidth = 2; c.stroke(); }
}
function drawWorld(c) {
  const W = GK.W, H = GK.H; drawGround(c, W, H);
  // 燭台
  for (const pr of st.props) { const q = ws(pr.x, pr.y); if (q[0] < -30 || q[0] > W + 30 || q[1] < -40 || q[1] > H + 30) continue; c.save(); c.translate(q[0], q[1]); c.scale(Z, Z); c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 10, 9, 3, 0, 0, TAU); c.fill(); c.fillStyle = '#8a7a5a'; c.fillRect(-2, -10, 4, 20); c.fillRect(-7, 8, 14, 3); c.fillStyle = '#c8b080'; c.fillRect(-6, -12, 12, 3); const fl = 6 + Math.sin(st.t * 12 + pr.x) * 1.5; const g = c.createRadialGradient(0, -16, 1, 0, -16, fl * 2.2); g.addColorStop(0, '#fff8c0'); g.addColorStop(0.4, '#ffb030'); g.addColorStop(1, 'rgba(255,100,20,0)'); c.fillStyle = g; c.beginPath(); c.arc(0, -16, fl * 2.2, 0, TAU); c.fill(); c.restore(); }
  // 經驗寶石
  for (const g of st.gems) { const q = ws(g.x, g.y); if (q[0] < -10 || q[0] > W + 10 || q[1] < -10 || q[1] > H + 10) continue; c.fillStyle = g.v >= 20 ? '#ff4a6a' : g.v >= 5 ? '#4ae07a' : '#4aa8ff'; const s2 = (g.v >= 20 ? 6 : g.v >= 5 ? 5 : 4) * Z; c.beginPath(); c.moveTo(q[0], q[1] - s2); c.lineTo(q[0] + s2 * 0.7, q[1]); c.lineTo(q[0], q[1] + s2); c.lineTo(q[0] - s2 * 0.7, q[1]); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,255,255,.6)'; c.fillRect(q[0] - 1, q[1] - s2 * 0.5, 2, 2); }
  for (const it of st.items) { const q = ws(it.x, it.y); c.save(); c.translate(q[0], q[1] + Math.sin(st.t * 4) * 2); c.scale(Z, Z); drawItem(c, it.k); c.restore(); }
  // 敵人和主角一起依 y 排序
  const list = st.foes.slice(); list.push({ hero: true, y: st.p.y });
  list.sort(function (a, b) { return a.y - b.y; });
  for (const f of list) {
    if (f.hero) { const q = ws(st.p.x, st.p.y); if (st.p.inv > 0 && Math.floor(st.t * 20) % 2) c.globalAlpha = 0.5; drawHero(c, q[0], q[1]); c.globalAlpha = 1; continue; }
    const q = ws(f.x, f.y); if (q[0] < -60 || q[0] > W + 60 || q[1] < -80 || q[1] > H + 60) continue;
    const S = sprite(f.id, Math.floor(st.t * 5 + f.wob) % 2), sc = Z * (f.elite ? 1.6 : 1), flip = st.p.x < f.x ? -1 : 1;
    c.save(); c.translate(q[0], q[1]); c.scale(sc * flip, sc); if (st.freeze > 0 && f.id !== 'reaper') c.globalAlpha = 0.7; c.drawImage(S.cv, -S.s / 2, -S.s / 2, S.s, S.s);
    if (f.hit > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.6; c.drawImage(S.cv, -S.s / 2, -S.s / 2, S.s, S.s); }
    c.restore(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    if (f.elite || f.B.boss) { GK.bar(q[0] - 24 * Z, q[1] + f.r * Z * (f.elite ? 1 : 1) + 4, 48 * Z, 4, f.hp / f.max, '#ff4a5a'); }
  }
  drawShots(c);
  for (const f of st.fx) { const q = ws(f.x, f.y);
    if (f.k === 'pop') { c.globalAlpha = 1 - f.t / 0.4; c.fillStyle = f.col; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; c.beginPath(); c.arc(q[0] + Math.cos(a) * f.t * 60 * Z, q[1] + Math.sin(a) * f.t * 60 * Z, 3 * Z, 0, TAU); c.fill(); } c.globalAlpha = 1; }
    else if (f.k === 'bolt') { c.globalAlpha = 1 - f.t / 0.4; c.strokeStyle = '#e8f4ff'; c.lineWidth = 4; c.beginPath(); let x = q[0], y = 0; c.moveTo(x, y); while (y < q[1]) { y += 30; x += rr(-16, 16); c.lineTo(x, Math.min(y, q[1])); } c.stroke(); c.strokeStyle = '#6ab0ff'; c.lineWidth = 1.5; c.stroke(); c.fillStyle = 'rgba(200,230,255,.5)'; c.beginPath(); c.arc(q[0], q[1], 30 * Z * (1 - f.t), 0, TAU); c.fill(); c.globalAlpha = 1; } }
  c.font = '900 ' + Math.round(11 * Math.max(1, Z)) + 'px sans-serif'; c.textAlign = 'center';
  for (const d of st.dmgs) { const q = ws(d.x, d.y); c.globalAlpha = 1 - d.t / 0.6; c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 2.5; c.strokeText(d.s, q[0], q[1] - d.t * 24); c.fillText(d.s, q[0], q[1] - d.t * 24); c.globalAlpha = 1; }
  // 夜晚的暗角
  const vg = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75); vg.addColorStop(0, 'rgba(0,0,20,0)'); vg.addColorStop(1, 'rgba(0,0,20,.55)'); c.fillStyle = vg; c.fillRect(0, 0, W, H);
}
function drawItem(c, k) {
  if (k === 'chicken') { c.fillStyle = '#c8782a'; c.beginPath(); c.ellipse(-2, 0, 9, 7, -0.4, 0, TAU); c.fill(); c.fillStyle = '#f0e8d8'; c.fillRect(5, -6, 7, 3); c.beginPath(); c.arc(12, -6, 2.5, 0, TAU); c.arc(12, -3, 2.5, 0, TAU); c.fill(); }
  else if (k === 'gold') { c.fillStyle = '#c8901a'; c.beginPath(); c.arc(0, 0, 7, 0, TAU); c.fill(); c.fillStyle = '#ffe070'; c.beginPath(); c.arc(0, 0, 5, 0, TAU); c.fill(); }
  else if (k === 'magnet') { c.strokeStyle = '#e03a3a'; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, 7, Math.PI, 0, true); c.stroke(); c.fillStyle = '#ddd'; c.fillRect(-9.5, -2, 5, 4); c.fillRect(4.5, -2, 5, 4); }
  else if (k === 'cross') { c.fillStyle = '#f0d050'; c.fillRect(-2.5, -10, 5, 20); c.fillRect(-8, -5, 16, 5); }
  else if (k === 'clock') { c.fillStyle = '#e8e8f0'; c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fill(); c.strokeStyle = '#3a3a4a'; c.lineWidth = 2; c.stroke(); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -5); c.moveTo(0, 0); c.lineTo(4, 0); c.stroke(); }
  else if (k === 'chest') { c.fillStyle = '#8a5a2a'; c.fillRect(-12, -6, 24, 14); c.fillStyle = '#a8743a'; c.beginPath(); c.moveTo(-12, -6); c.quadraticCurveTo(0, -16, 12, -6); c.fill(); c.fillStyle = '#f0d050'; c.fillRect(-12, -2, 24, 3); c.fillRect(-2, -4, 4, 6); }
}
function icon(c, t, id, x, y, s) {
  c.save(); c.translate(x, y); c.scale(s / 24, s / 24);
  GK.roundRect(-12, -12, 24, 24, 5, t === 'w' ? '#2a2440' : '#24342a');
  if (t === 'w') {
    c.lineCap = 'round';
    if (id === 'whip') { c.strokeStyle = '#c8a060'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-8, 8); c.quadraticCurveTo(8, 6, 8, -8); c.stroke(); }
    else if (id === 'wand') { c.strokeStyle = '#a07a4a'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-7, 8); c.lineTo(5, -4); c.stroke(); c.fillStyle = '#8ad0ff'; c.beginPath(); c.arc(6, -6, 4, 0, TAU); c.fill(); }
    else if (id === 'knife') { c.fillStyle = '#e8eef4'; c.beginPath(); c.moveTo(9, -9); c.lineTo(-3, 1); c.lineTo(1, 4); c.closePath(); c.fill(); c.fillStyle = '#6a4a2a'; c.fillRect(-8, 3, 6, 4); }
    else if (id === 'axe') { c.strokeStyle = '#7a5a30'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-7, 8); c.lineTo(5, -6); c.stroke(); c.fillStyle = '#c8d0dc'; c.beginPath(); c.moveTo(2, -8); c.quadraticCurveTo(10, -10, 10, -1); c.lineTo(4, -3); c.closePath(); c.fill(); }
    else if (id === 'bible') { c.fillStyle = '#2a4a9a'; c.fillRect(-7, -9, 14, 18); c.fillStyle = '#d0a020'; c.fillRect(-1, -6, 2, 10); c.fillRect(-4, -3, 8, 2); }
    else if (id === 'garlic') { c.fillStyle = '#f0ece0'; c.beginPath(); c.arc(0, 2, 7, 0, TAU); c.fill(); c.strokeStyle = '#c8c0a8'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -5); c.lineTo(0, 9); c.stroke(); c.fillStyle = '#7aa04a'; c.fillRect(-1, -9, 2, 4); }
    else if (id === 'thunder') { c.fillStyle = '#ffe04a'; c.beginPath(); c.moveTo(3, -10); c.lineTo(-5, 1); c.lineTo(0, 1); c.lineTo(-3, 10); c.lineTo(6, -2); c.lineTo(1, -2); c.closePath(); c.fill(); }
    else if (id === 'holy') { c.fillStyle = '#8ad0ff'; c.beginPath(); c.moveTo(-5, -4); c.lineTo(5, -4); c.lineTo(6, 8); c.lineTo(-6, 8); c.closePath(); c.fill(); c.fillStyle = '#d8e8f0'; c.fillRect(-2, -9, 4, 5); }
  } else {
    if (id === 'might') { c.fillStyle = '#3a9a3a'; c.beginPath(); c.ellipse(0, 0, 5, 9, 0.5, 0, TAU); c.fill(); }
    else if (id === 'armor') { c.fillStyle = '#a8b0bc'; c.beginPath(); c.moveTo(-8, -8); c.lineTo(8, -8); c.lineTo(6, 6); c.lineTo(0, 10); c.lineTo(-6, 6); c.closePath(); c.fill(); }
    else if (id === 'heart') { c.fillStyle = '#e83a5a'; c.beginPath(); c.moveTo(0, 8); c.bezierCurveTo(-12, -2, -6, -12, 0, -4); c.bezierCurveTo(6, -12, 12, -2, 0, 8); c.fill(); }
    else if (id === 'wings') { c.fillStyle = '#f0f0f8'; c.beginPath(); c.moveTo(0, 2); c.quadraticCurveTo(-10, -10, -10, 4); c.quadraticCurveTo(-4, 2, 0, 2); c.moveTo(0, 2); c.quadraticCurveTo(10, -10, 10, 4); c.quadraticCurveTo(4, 2, 0, 2); c.fill(); }
    else if (id === 'candle') { c.fillStyle = '#e8e0c8'; c.fillRect(-3, -2, 6, 11); c.fillStyle = '#ffb030'; c.beginPath(); c.ellipse(0, -6, 3, 5, 0, 0, TAU); c.fill(); }
    else if (id === 'tome') { c.fillStyle = '#e8e0c8'; c.fillRect(-8, -7, 16, 14); c.strokeStyle = '#8a7a5a'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -7); c.lineTo(0, 7); c.stroke(); }
    else if (id === 'magnet') { c.strokeStyle = '#e03a3a'; c.lineWidth = 4; c.beginPath(); c.arc(0, -1, 6, Math.PI, 0, true); c.stroke(); }
    else if (id === 'crown') { c.fillStyle = '#f0d050'; c.beginPath(); c.moveTo(-9, 6); c.lineTo(-9, -4); c.lineTo(-4, 1); c.lineTo(0, -7); c.lineTo(4, 1); c.lineTo(9, -4); c.lineTo(9, 6); c.closePath(); c.fill(); }
  }
  c.restore();
}
function nameOf(c) { if (c.t === 'w') return C.weapons[WID.indexOf(c.id)].name; if (c.t === 'p') return C.passives[PID.indexOf(c.id)].name; return c.t === 'gold' ? C.items.gold.name + ' +25' : C.items.chicken.name; }
function descOf(c) {
  if (c.t === 'w') { const w = wOf(c.id); if (!w) return WDESC[c.id]; return 'Lv' + w.lv + ' → Lv' + (w.lv + 1) + (w.lv + 1 === 8 ? '（滿級；有' + C.passives[PID.indexOf(EVO[c.id])].name + '的話，寶箱可以進化）' : '：更強、更多'); }
  if (c.t === 'p') return PDESC[c.id] + ((st.passives[c.id] || 0) ? '（Lv' + st.passives[c.id] + ' → ' + (st.passives[c.id] + 1) + '）' : '');
  return c.t === 'gold' ? '' : '回復 30 生命';
}
let BTN = [], BTN_PREV = [];
function hud(c) {
  const W = GK.W, H = GK.H, p = st.p;
  // 經驗條
  c.fillStyle = '#10122a'; c.fillRect(0, 0, W, 14); c.fillStyle = '#4aa8ff'; c.fillRect(0, 0, W * Math.min(1, st.xp / st.need), 14); GK.text('Lv ' + st.lv, 8, 7, { size: 10, align: 'left' });
  const mm = Math.floor(st.t / 60), ss = Math.floor(st.t % 60); GK.text((mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss, W / 2, 30, { size: 20, color: st.t > WIN_T - 30 ? '#ff8a7a' : '#fff' });
  GK.text('💀 ' + st.kills + '　🪙 ' + st.gold, 10, 30, { size: 12, align: 'left' });
  // 武器、道具
  st.weapons.forEach(function (w, i) { icon(c, 'w', w.id, 18 + i * 26, 56, 22); GK.text(w.evo ? '★' : String(w.lv), 26 + i * 26, 66, { size: 9, color: w.evo ? '#ffd34a' : '#fff' }); });
  Object.keys(st.passives).forEach(function (k, i) { icon(c, 'p', k, 18 + i * 26, 82, 22); GK.text(String(st.passives[k]), 26 + i * 26, 92, { size: 9 }); });
  // 血條（主角腳下）
  const q = ws(p.x, p.y); GK.bar(q[0] - 18, q[1] + 20 * Z, 36, 4, p.hp / p.max, p.hp / p.max > 0.35 ? '#5ae07a' : '#ff4a4a');
  if (st.bossRef && !st.bossRef.dead && st.bossRef.id === 'giant') { GK.bar(W * 0.15, 104, W * 0.7, 8, st.bossRef.hp / st.bossRef.max, '#ff4a5a'); GK.text(C.bosses[0].name, W / 2, 98, { size: 11, color: '#ffc0c0' }); }
  if (st.msgT > 0) { c.globalAlpha = Math.min(1, st.msgT * 2); GK.text(st.msg, W / 2, H * 0.26, { size: 16, color: '#ffe9a8' }); c.globalAlpha = 1; }
  if (st.chestT > 0) { c.globalAlpha = Math.min(1, st.chestT * 2); GK.roundRect(W / 2 - 150, H * 0.34 - 26, 300, 52, 12, 'rgba(40,20,0,.85)'); GK.text('🎁 ' + st.chestMsg, W / 2, H * 0.34, { size: 15, color: '#ffd34a' }); c.globalAlpha = 1; }
  if (st.freeze > 0) GK.text('⏱ ' + Math.ceil(st.freeze), W / 2, 52, { size: 13, color: '#9ad0ff' });
  // 升級選單
  if (st.picks) {
    c.fillStyle = 'rgba(0,0,10,.7)'; c.fillRect(0, 0, W, H);
    const bw = Math.min(W - 30, 420), bh = 74, x0 = (W - bw) / 2, y0 = H / 2 - (st.picks.length * (bh + 10)) / 2;
    GK.text('升級！選一個', W / 2, y0 - 30, { size: 22, color: '#ffe070' });
    st.picks.forEach(function (ch, i) { const y = y0 + i * (bh + 10); BTN.push({ x: x0, y: y, w: bw, h: bh, fn: function () { apply(ch); st.picks = null; } });
      GK.roundRect(x0, y, bw, bh, 12, ch.isNew ? '#2a2a50' : '#1e2a3a'); c.strokeStyle = ch.isNew ? '#ffd34a' : '#6a8ab0'; c.lineWidth = 2; c.stroke();
      if (ch.t === 'w' || ch.t === 'p') icon(c, ch.t, ch.id, x0 + 36, y + bh / 2, 40);
      GK.text(nameOf(ch) + (ch.isNew ? '　NEW' : ''), x0 + 66, y + 24, { size: 16, align: 'left', color: ch.isNew ? '#ffe070' : '#fff' });
      wrapLeft(descOf(ch), x0 + 66, y + 50, bw - 80, 12, '#c8d0e0'); });
  }
}
function wrapLeft(s, x, y, w, size, col) { const c = GK.ctx; c.font = '900 ' + size + 'px "Noto Sans TC",sans-serif'; let t = String(s); const lines = []; let cur = ''; for (const ch of t) { if (c.measureText(cur + ch).width > w) { lines.push(cur); cur = ch; } else cur += ch; } if (cur) lines.push(cur); lines.slice(0, 2).forEach(function (l, i) { GK.text(l, x, y + i * (size + 4) - (lines.length > 1 ? 6 : 0), { size: size, align: 'left', color: col }); }); }

// ================= 場景 =================
let stick = null;
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🕹️ 手指在畫面任何地方拖曳移動，武器會自動攻擊', '💎 撿寶石升級，每次從三個選項選一個', '🎁 武器滿級又有對應的道具時，打開寶箱會進化', '🪙 金幣可以在商店買永久強化', save.best ? '最久撐了 ' + Math.floor(save.best / 60) + ' 分 ' + (save.best % 60) + ' 秒' : ''].filter(Boolean),
    buttons: [{ text: '開始', onClick() { GK.go('hero'); } }, { text: '商店（🪙 ' + save.gold + '）', style: 'blue', onClick() { GK.go('shop'); } }] }); },
  draw(c) { if (GK.img('bg')) GK.background('bg', ['#23361f', '#11190f']); else { c.fillStyle = '#1a2a1a'; c.fillRect(0, 0, GK.W, GK.H); } }
});
GK.scene('hero', {
  enter() { GK.menu({ title: '選擇角色', buttons: C.heroes.map(function (h) { const H = HERO[h.id]; return { text: h.name + '（' + C.weapons[WID.indexOf(H.w)].name + '）', onClick() { GK.go('play', { hero: h.id }); } }; }).concat([{ text: '返回', style: 'gray', onClick() { GK.go('title'); } }]), lines: C.heroes.map(function (h) { return h.name + '：' + h.desc; }) }); },
  draw(c) { c.fillStyle = '#1a2a1a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('shop', {
  enter() { const self = this; GK.menu({ title: '商店', subtitle: '🪙 ' + save.gold, lines: ['永久強化，每一局都有效'], buttons: SHOP.map(function (s) { const lv = upLv(s.id), cost = s.cost * (lv + 1); return { text: s.name + ' Lv' + lv + '/' + s.max + '　' + s.d + (lv >= s.max ? '　（滿）' : '　🪙' + cost), style: lv >= s.max || save.gold < cost ? 'gray' : '', onClick() { if (lv >= s.max) return; if (save.gold < cost) { GK.toast('金幣不夠', '#ff9c9c'); return; } save.gold -= cost; save.up[s.id] = lv + 1; persist(); GK.sfx('coin'); GK.go('shop'); } }; }).concat([{ text: '返回', style: 'gray', onClick() { GK.go('title'); } }]) }); },
  draw(c) { c.fillStyle = '#1a1a2a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('play', { pausable: true,
  enter(arg) { arg = arg || { hero: st ? st.hero : 'knight' }; newRun(arg.hero || 'knight'); stick = GK.joystick('any'); GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; Z = Math.max(0.85, Math.min(1.4, Math.min(GK.W, GK.H) / 400)); st.vw = GK.W / Z; st.vh = GK.H / Z;
    const P = GK.pointer;
    if (st.picks) { if (P.pressed) for (const b of BTN_PREV) if (P.x >= b.x && P.x <= b.x + b.w && P.y >= b.y && P.y <= b.y + b.h) { b.fn(); break; } return; }
    const k = GK.keys; const inp = { mx: stick.x + ((k.ArrowRight || k.d) ? 1 : 0) - ((k.ArrowLeft || k.a) ? 1 : 0), my: stick.y + ((k.ArrowDown || k.s) ? 1 : 0) - ((k.ArrowUp || k.w) ? 1 : 0) };
    step(Math.min(dt, 1 / 20), inp);
    CAM.x = st.p.x; CAM.y = st.p.y;
  },
  draw(c) {
    if (!st) return; BTN_PREV = BTN; BTN = [];
    drawWorld(c);
    if (stick && stick.id != null) { c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 3; c.beginPath(); c.arc(stick.cx, stick.cy, stick.r, 0, TAU); c.stroke(); c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(stick.cx + stick.x * stick.r, stick.cy + stick.y * stick.r, 20, 0, TAU); c.fill(); }
    hud(c);
    if (st.t < 6 && !st.picks) GK.text('手指按住畫面拖曳來移動', GK.W / 2, GK.H * 0.75, { size: 14, color: '#c8d8c0' });
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx(st.win ? 'win' : 'lose'); const mm = Math.floor(st.t / 60), ss = Math.floor(st.t % 60);
    GK.menu({ title: st.win ? '天亮了！' : '倒下了……', subtitle: '撐了 ' + mm + ' 分 ' + ss + ' 秒', lines: (st.win ? [C.ending.text] : []).concat(['等級 ' + st.lv + '　打倒 ' + st.kills + ' 隻', '帶回 🪙 ' + (st.gold + Math.floor(st.kills / 50)) + '（商店可以買永久強化）', '武器：' + st.weapons.map(function (w) { return (w.evo ? C.evolved : C.weapons)[WID.indexOf(w.id)].name + (w.evo ? '' : ' Lv' + w.lv); }).join('、')]),
      buttons: [{ text: '再來一次', onClick() { GK.go('hero'); } }, { text: '商店（🪙 ' + save.gold + '）', style: 'blue', onClick() { GK.go('shop'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw(c) { c.fillStyle = '#0a0a14'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
