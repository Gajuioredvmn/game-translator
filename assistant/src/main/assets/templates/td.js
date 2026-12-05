/* 塔防（完整版）：闖關地圖＋星星、固定塔位、四種塔各三級＋兩種進階、八種敵人、兩個魔王、三個主動技能、
 * 永久天賦、無盡模式。畫面全部用程式畫（不靠 emoji），AI 只負責照主題改名稱和故事。 */
(function () {
'use strict';
const C = GK.config({
  title: '王國守衛戰', subtitle: '守住最後的城門！', story: '魔物大軍越過邊境，一路殺向王都。身為守備隊長的你，要在每一道關口擋下牠們。',
  base: { name: '城門', emoji: '🏰' },
  soldier: { name: '士兵', emoji: '🗡️' },
  towers: [
    { id: 'archer', name: '弓箭塔', emoji: '🏹', desc: '射得快，打得到天上的敵人', a: { name: '神射手', desc: '射程超遠、會爆擊，專打血最多的' }, b: { name: '連弩塔', desc: '射速極快，一次射兩個目標' } },
    { id: 'cannon', name: '砲塔', emoji: '💣', desc: '範圍爆炸，打不到天上的敵人', a: { name: '重砲', desc: '爆炸更大，還會點燃敵人' }, b: { name: '震盪砲', desc: '射速快，有機會把敵人震暈' } },
    { id: 'mage', name: '魔法塔', emoji: '🔮', desc: '魔法傷害，無視護甲', a: { name: '雷電塔', desc: '閃電會連鎖跳到旁邊的敵人' }, b: { name: '冰霜塔', desc: '大幅緩速，有機會直接冰凍' } },
    { id: 'barracks', name: '兵營', emoji: '⚔️', desc: '派士兵到路上擋住敵人', a: { name: '聖騎士', desc: '血很厚，會自己回血' }, b: { name: '狂戰士', desc: '攻擊力很高，打人會吸血' } }
  ],
  enemies: [
    { id: 'grunt', name: '哥布林', emoji: '👺', desc: '最普通的小兵' },
    { id: 'runner', name: '狼騎兵', emoji: '🐺', desc: '跑得很快' },
    { id: 'brute', name: '重甲獸人', emoji: '🛡️', desc: '厚重護甲，物理傷害減半' },
    { id: 'flyer', name: '蝙蝠魔', emoji: '🦇', desc: '會飛，砲塔和士兵打不到' },
    { id: 'shaman', name: '薩滿', emoji: '🪄', desc: '會幫旁邊的同伴補血' },
    { id: 'swarm', name: '小鬼', emoji: '🐀', desc: '很弱但一來一大群' },
    { id: 'warlock', name: '黑袍術士', emoji: '🧙', desc: '魔法護盾，魔法傷害大減' },
    { id: 'splitter', name: '史萊姆', emoji: '🟣', desc: '打死會分裂成小隻的' }
  ],
  bosses: [
    { id: 'ogre', name: '食人魔酋長', emoji: '👹', desc: '會怒吼召喚小兵' },
    { id: 'lich', name: '巫妖王', emoji: '💀', desc: '會讓塔暫時失靈、召喚術士' }
  ],
  spells: [
    { id: 'meteor', name: '隕石', emoji: '☄️', desc: '點地面，砸下三顆隕石' },
    { id: 'guard', name: '援軍', emoji: '🛡️', desc: '點路上，叫兩個援軍擋路' },
    { id: 'frost', name: '冰封', emoji: '❄️', desc: '全場敵人大幅變慢' }
  ],
  stages: ['青草平原', '風沙峽谷', '迷霧沼澤', '雪嶺關口', '熔岩要塞', '魔王城']
}, ['towers', 'enemies', 'bosses', 'spells', 'stages']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TOP = 58, BOT = 92, TAU = Math.PI * 2;

// ================= 數值（固定在程式裡，AI 改不到，平衡才不會壞） =================
// 塔：lv[0..2] 是三個等級，a / b 是兩種進階。dmg 傷害、rate 每秒幾發、rg 射程、sp 爆炸半徑
const TOWERS = [
  { phys: true, air: true, lv: [{ cost: 70, dmg: 10, rate: 1.25, rg: 118 }, { cost: 90, dmg: 18, rate: 1.4, rg: 128 }, { cost: 140, dmg: 29, rate: 1.6, rg: 138 }],
    a: { cost: 230, dmg: 105, rate: 0.55, rg: 225, crit: 0.25, strong: true }, b: { cost: 230, dmg: 24, rate: 2.7, rg: 142, multi: 2 } },
  { phys: true, air: false, lv: [{ cost: 110, dmg: 28, rate: 0.5, rg: 108, sp: 44 }, { cost: 130, dmg: 50, rate: 0.55, rg: 113, sp: 50 }, { cost: 190, dmg: 84, rate: 0.6, rg: 120, sp: 56 }],
    a: { cost: 270, dmg: 140, rate: 0.42, rg: 155, sp: 76, burn: 14 }, b: { cost: 270, dmg: 100, rate: 0.72, rg: 124, sp: 58, stun: 0.3 } },
  { phys: false, air: true, lv: [{ cost: 100, dmg: 24, rate: 0.7, rg: 112 }, { cost: 120, dmg: 43, rate: 0.75, rg: 118 }, { cost: 180, dmg: 70, rate: 0.82, rg: 124 }],
    a: { cost: 270, dmg: 76, rate: 0.9, rg: 128, chain: 3 }, b: { cost: 250, dmg: 48, rate: 0.9, rg: 122, sp: 32, slow: 0.55, freeze: 0.12 } },
  { barracks: true, lv: [{ cost: 80, n: 2, hp: 70, dmg: 6, rg: 92 }, { cost: 100, n: 2, hp: 110, dmg: 10, rg: 96 }, { cost: 150, n: 3, hp: 150, dmg: 14, rg: 100 }],
    a: { cost: 250, n: 3, hp: 300, dmg: 18, rg: 105, regen: 9, armor: 0.3 }, b: { cost: 250, n: 3, hp: 170, dmg: 38, rg: 105, fast: true, steal: 0.2 } }
];
// 敵人：hp 血、sp 速度、armor 物理減傷、mres 魔法減傷、gold 賞金、atk 打士兵的傷害／秒
const FOES = {
  grunt: { hp: 40, sp: 40, gold: 5, atk: 7, r: 12 },
  runner: { hp: 28, sp: 80, gold: 5, atk: 5, r: 11 },
  brute: { hp: 220, sp: 27, armor: 0.5, gold: 16, atk: 20, r: 17 },
  flyer: { hp: 50, sp: 58, fly: true, gold: 8, atk: 0, r: 12 },
  shaman: { hp: 90, sp: 35, mres: 0.3, gold: 12, atk: 6, heal: true, r: 13 },
  swarm: { hp: 14, sp: 64, gold: 2, atk: 3, r: 8 },
  warlock: { hp: 120, sp: 37, mres: 0.7, gold: 14, atk: 10, r: 13 },
  splitter: { hp: 130, sp: 33, gold: 10, atk: 9, split: 3, r: 15 },
  ogre: { hp: 1500, sp: 19, armor: 0.3, gold: 150, atk: 70, r: 30, boss: true },
  lich: { hp: 3300, sp: 17, mres: 0.4, gold: 250, atk: 90, r: 30, boss: true }
};
const FOE_IDS = ['grunt', 'runner', 'brute', 'flyer', 'shaman', 'swarm', 'warlock', 'splitter'];
function foeCfg(id) { const i = FOE_IDS.indexOf(id); if (i >= 0) return C.enemies[i]; return C.bosses[id === 'lich' ? 1 : 0]; }
const SPELLS = [{ cd: 28 }, { cd: 16 }, { cd: 40 }];
// 天賦：花星星永久強化
const TALENTS = [
  { k: 'bow', name: '精良箭矢', max: 3, per: 8, text: v => '弓箭類傷害 +' + v + '%' },
  { k: 'boom', name: '重裝火藥', max: 3, per: 10, text: v => '砲塔爆炸範圍 +' + v + '%' },
  { k: 'arc', name: '奧術精通', max: 3, per: 8, text: v => '魔法類傷害 +' + v + '%' },
  { k: 'drill', name: '精銳訓練', max: 3, per: 15, text: v => '士兵和援軍生命 +' + v + '%' },
  { k: 'fund', name: '戰爭基金', max: 3, per: 30, text: v => '開場金幣 +' + v },
  { k: 'chant', name: '急速吟唱', max: 3, per: 8, text: v => '技能冷卻 -' + v + '%' },
  { k: 'gate', name: '堅固城門', max: 2, per: 3, text: v => '生命 +' + v },
  { k: 'bounty', name: '賞金獵人', max: 2, per: 6, text: v => '擊殺金幣 +' + v + '%' }
];
// 無盡模式每幾波三選一
const PERKS = [
  { name: '鋒利武器', desc: '所有塔傷害 +15%', k: 'dmg', v: 0.15 }, { name: '快速裝填', desc: '所有塔攻速 +12%', k: 'rate', v: 0.12 },
  { name: '鷹眼', desc: '所有塔射程 +10%', k: 'rg', v: 0.1 }, { name: '戰爭財', desc: '擊殺金幣 +20%', k: 'gold', v: 0.2 },
  { name: '城牆加固', desc: '生命 +3', k: 'life', v: 3 }, { name: '吟唱大師', desc: '技能冷卻 -15%', k: 'cd', v: 0.15 },
  { name: '鐵衛', desc: '士兵生命 +30%', k: 'shp', v: 0.3 }, { name: '補給車', desc: '立刻得到 250 金幣', k: 'cash', v: 250 }
];

// ================= 關卡 =================
// 座標是 0~1 的比例（x：左到右，y：上到下）。paths：敵人走的路；slots：有幾個塔位（位置照路線自動排，任何螢幕比例都不會跑到畫面外）
const STAGES = [
  { th: 'grass', gold: 260, waves: 8, mul: 1.0, pool: [['grunt', 1], ['runner', 3], ['swarm', 5], ['brute', 7]],
    paths: [[[0.5, -0.08], [0.5, 0.1], [0.2, 0.2], [0.2, 0.42], [0.8, 0.52], [0.8, 0.74], [0.5, 0.84], [0.5, 1.04]]],
    slots: 9 },
  { th: 'sand', gold: 290, waves: 9, mul: 1.2, pool: [['grunt', 1], ['runner', 1], ['flyer', 3], ['brute', 4], ['swarm', 5]],
    paths: [[[0.18, -0.08], [0.18, 0.12], [0.82, 0.2], [0.82, 0.38], [0.18, 0.46], [0.18, 0.64], [0.82, 0.72], [0.82, 0.88], [0.5, 0.94], [0.5, 1.04]]],
    slots: 10 },
  { th: 'swamp', gold: 320, waves: 10, mul: 1.4, boss: 'ogre', pool: [['grunt', 1], ['swarm', 1], ['shaman', 3], ['splitter', 4], ['brute', 5], ['flyer', 6]],
    paths: [[[0.2, -0.08], [0.2, 0.16], [0.5, 0.3], [0.5, 0.5], [0.22, 0.62], [0.22, 0.8], [0.5, 0.9], [0.5, 1.04]],
            [[0.8, -0.08], [0.8, 0.16], [0.5, 0.3], [0.5, 0.5], [0.22, 0.62], [0.22, 0.8], [0.5, 0.9], [0.5, 1.04]]],
    slots: 11 },
  { th: 'snow', gold: 350, waves: 10, mul: 1.65, pool: [['runner', 1], ['grunt', 1], ['flyer', 2], ['warlock', 3], ['brute', 4], ['shaman', 6], ['splitter', 7]],
    paths: [[[0.84, -0.08], [0.84, 0.14], [0.5, 0.18], [0.16, 0.26], [0.16, 0.44], [0.5, 0.5], [0.84, 0.58], [0.84, 0.76], [0.5, 0.82], [0.5, 1.04]]],
    slots: 11 },
  { th: 'lava', gold: 400, waves: 11, mul: 1.75, pool: [['grunt', 1], ['runner', 1], ['brute', 2], ['warlock', 2], ['flyer', 3], ['splitter', 4], ['shaman', 5], ['swarm', 6]],
    paths: [[[0.14, -0.08], [0.14, 0.3], [0.38, 0.42], [0.38, 0.62], [0.14, 0.72], [0.14, 0.86], [0.5, 0.94], [0.5, 1.04]],
            [[0.86, -0.08], [0.86, 0.3], [0.62, 0.42], [0.62, 0.62], [0.86, 0.72], [0.86, 0.86], [0.5, 0.94], [0.5, 1.04]]],
    slots: 12 },
  { th: 'castle', gold: 440, waves: 12, mul: 2.55, boss: 'lich', pool: [['grunt', 1], ['runner', 1], ['brute', 1], ['flyer', 2], ['warlock', 2], ['shaman', 3], ['splitter', 4], ['swarm', 5]],
    paths: [[[0.5, -0.08], [0.5, 0.08], [0.14, 0.14], [0.14, 0.3], [0.5, 0.36], [0.86, 0.42], [0.86, 0.58], [0.5, 0.64], [0.14, 0.7], [0.14, 0.84], [0.5, 0.92], [0.5, 1.04]],
            [[0.9, -0.08], [0.9, 0.2], [0.5, 0.36], [0.86, 0.42], [0.86, 0.58], [0.5, 0.64], [0.14, 0.7], [0.14, 0.84], [0.5, 0.92], [0.5, 1.04]]],
    slots: 13 }
];
const ENDLESS = { th: 'grass', gold: 340, waves: 9999, mul: 1.3, endless: true, pool: [['grunt', 1], ['runner', 2], ['swarm', 3], ['brute', 4], ['flyer', 5], ['shaman', 6], ['splitter', 7], ['warlock', 8]],
  paths: STAGES[2].paths, slots: 11 };
const THEMES = {
  grass: { g1: '#6fbf4f', g2: '#3f8f3a', blob: ['#7fd05c', '#4d9e42', '#5fb048'], path: '#d8b77a', edge: '#9a7a45', deco: 'tree' },
  sand: { g1: '#e8c77e', g2: '#c99a52', blob: ['#f2d590', '#d4a85e', '#ddb56a'], path: '#b98a54', edge: '#8a6238', deco: 'cactus' },
  swamp: { g1: '#55795a', g2: '#2f4f40', blob: ['#63896a', '#3a5d4a', '#4b7359'], path: '#8a7a55', edge: '#5a4e34', deco: 'reed' },
  snow: { g1: '#eaf4fb', g2: '#b9d3e6', blob: ['#ffffff', '#cfe3f1', '#dcebf6'], path: '#a9b9c7', edge: '#7c8e9e', deco: 'pine' },
  lava: { g1: '#5a3a36', g2: '#2e1c1c', blob: ['#6b4640', '#3a2423', '#7a2a1a'], path: '#8c6f5f', edge: '#4a342c', deco: 'rock' },
  castle: { g1: '#5c5a70', g2: '#34334a', blob: ['#6a6880', '#414058', '#53516a'], path: '#a09aa8', edge: '#5d586a', deco: 'pillar' }
};

// ================= 存檔 =================
let save = GK.load('td', null) || {};
if (!Array.isArray(save.stars)) save.stars = [];
if (!save.tal || typeof save.tal !== 'object') save.tal = {};
function persist() { GK.save('td', save); }
function starsTotal() { let n = 0; for (let i = 0; i < STAGES.length; i++) n += save.stars[i] || 0; return n; }
function talCost(r) { return r + 1; }
function starsSpent() { let n = 0; for (const t of TALENTS) { const r = save.tal[t.k] || 0; for (let i = 0; i < r; i++) n += talCost(i); } return n; }
function tal(k) { const t = TALENTS.find(x => x.k === k); return (save.tal[k] || 0) * t.per; }
function unlocked(i) { return i === 0 || (save.stars[i - 1] || 0) > 0; }

// ================= 小工具 =================
function rng(seed) { let s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function fx(p) { return { x: p[0] * GK.W, y: TOP + p[1] * (GK.H - TOP - BOT) }; }
// 把折線變成圓滑的曲線（Catmull-Rom），回傳密集的點和累積長度
function smooth(raw) {
  const P = raw.map(fx), out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const n = Math.max(4, Math.ceil(GK.dist(p1, p2) / 7));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push({ x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                 y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3) });
    }
  }
  out.push(P[P.length - 1]);
  const len = [0]; for (let i = 1; i < out.length; i++) len.push(len[i - 1] + GK.dist(out[i - 1], out[i]));
  return { pts: out, len: len, L: len[len.length - 1] };
}
function posAt(path, d) {
  const len = path.len, pts = path.pts; if (d <= 0) return { x: pts[0].x, y: pts[0].y, nx: 0, ny: 1 };
  if (d >= path.L) { const e = pts[pts.length - 1]; return { x: e.x, y: e.y, nx: 0, ny: 1 }; }
  let lo = 0, hi = len.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (len[m] <= d) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], s = len[hi] - len[lo] || 1, t = (d - len[lo]) / s, dx = (b.x - a.x) / s, dy = (b.y - a.y) / s;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, nx: dx, ny: dy };
}
// 離某個點最近的路上位置：回傳 {path, d, x, y, dist}
function nearestOnPath(paths, p) {
  let best = null;
  for (const path of paths) for (let i = 0; i < path.pts.length; i += 2) { const q = path.pts[i], dd = Math.hypot(q.x - p.x, q.y - p.y); if (!best || dd < best.dist) best = { path: path, d: path.len[i], x: q.x, y: q.y, dist: dd }; }
  return best;
}

// 自動排塔位：沿著路兩側找位置，優先選「射程內涵蓋最多路」的地方（彎道內側），而且不能壓到路、不能太擠、不能出畫面
function autoSlots(paths, want) {
  const out = [], W = GK.W, y0 = TOP + 44, y1 = GK.H - BOT - 40, end = paths[0].pts[paths[0].pts.length - 1];
  const all = []; for (const p of paths) for (let i = 0; i < p.pts.length; i += 2) all.push(p.pts[i]);
  const ok = function (c) {
    if (c.x < 30 || c.x > W - 30 || c.y < y0 || c.y > y1) return false;
    if (Math.hypot(c.x - end.x, c.y - (GK.H - BOT - 20)) < 74) return false;
    for (const q of all) if (Math.hypot(q.x - c.x, q.y - c.y) < 39) return false;
    for (const q of out) if (Math.hypot(q.x - c.x, q.y - c.y) < 60) return false;
    return true;
  };
  const cands = [];
  paths.forEach(function (p) {
    for (let d = 30; d < p.L - 20; d += 10) { const q = posAt(p, d); for (const side of [1, -1]) for (const off of [46, 54, 62]) {
      const c = { x: q.x + q.ny * off * side, y: q.y - q.nx * off * side, prog: d / p.L, cover: 0 };
      for (const a of all) if (Math.hypot(a.x - c.x, a.y - c.y) < 112) c.cover++;
      cands.push(c);
    } }
  });
  for (let k = 0; k < want; k++) {
    const target = (k + 0.5) / want; let best = null, bs = -1e9;
    for (const c of cands) { if (!ok(c)) continue; const sc = c.cover - Math.abs(c.prog - target) * 160; if (sc > bs) { bs = sc; best = c; } }
    if (!best) break; out.push({ x: best.x, y: best.y, tower: null, cover: best.cover });
  }
  // 還不夠就不管進度，哪裡能放就放
  for (const c of cands.sort(function (a, b) { return b.cover - a.cover; })) { if (out.length >= want) break; if (ok(c)) out.push({ x: c.x, y: c.y, tower: null, cover: c.cover }); }
  return out;
}

// ================= 遊戲狀態 =================
let st = null, terrain = null;
const API = window.__td = { STAGES: STAGES, TOWERS: TOWERS, FOES: FOES, get st() { return st; }, get save() { return save; } };

function towerStat(t) { const d = TOWERS[t.type]; return t.branch ? d[t.branch] : d.lv[t.lv - 1]; }
function towerName(t) { const c = C.towers[t.type]; return t.branch ? c[t.branch].name : c.name; }
function dmgMul(t) { let m = 1 + (st.perk.dmg || 0) + (t.ex || 0) * 0.12; if (t.type === 0) m += tal('bow') / 100; if (t.type === 2) m += tal('arc') / 100; return m; }
function refineCost(t) { return 200 + (t.ex || 0) * 80; }
function rangeOf(t) { return towerStat(t).rg * (1 + (st.perk.rg || 0)); }
function splashOf(t) { const s = towerStat(t).sp || 0; return t.type === 1 ? s * (1 + tal('boom') / 100) : s; }
function soldierHp(base) { return base * (1 + tal('drill') / 100 + (st.perk.shp || 0)); }
function upgradeCost(t) { const d = TOWERS[t.type]; return t.branch ? 0 : t.lv < 3 ? d.lv[t.lv].cost : 0; }
function sellValue(t) { return Math.round(t.spent * 0.6); }

function startStage(index) {
  const S = index < 0 ? ENDLESS : STAGES[index];
  const paths = S.paths.map(smooth);
  st = {
    index: index, S: S, paths: paths, slots: autoSlots(paths, S.slots),
    gold: S.gold + tal('fund'), lives: 20 + tal('gate'), maxLives: 20 + tal('gate'), wave: 0, waves: S.waves,
    foes: [], shots: [], soldiers: [], fxs: [], spawns: [], waveT: 0, next: -1, nextMax: 1, started: false, done: false,
    speed: 1, time: 0, sel: null, aim: -1, cds: [0, 0, 0], perk: {}, perks: [], kills: 0, leaked: 0, rnd: rng(1234 + index * 77), frostT: 0, bossIntro: 0
  };
  terrain = buildTerrain(S, paths, st.slots);
}

// 螢幕大小變了：路線、塔位、地形照新的大小重排，塔和敵人搬到對應的位置
function relayout() {
  if (!st) return;
  const oldPaths = st.paths, paths = st.S.paths.map(smooth), slots = autoSlots(paths, st.S.slots);
  for (const f of st.foes) { const i = oldPaths.indexOf(f.path); f.d = f.d / f.path.L * paths[i].L; f.path = paths[i]; }
  st.slots.forEach(function (o, i) {
    const t = o.tower; if (!t) return;
    const n = slots[i]; if (!n) { st.gold += t.spent; for (const s of t.soldiers) killSoldier(s, true); st.soldiers = st.soldiers.filter(function (s) { return s.tower !== t; }); return; }
    n.tower = t; t.slot = n; t.x = n.x; t.y = n.y;
    if (t.rally) { const q = nearestOnPath(paths, t); t.rally = { x: q.x, y: q.y }; t.soldiers.forEach(function (s, k) { const a = k * 2.2 + 0.6; s.hx = q.x + Math.cos(a) * 13; s.hy = q.y + Math.sin(a) * 9; s.x = s.hx; s.y = s.hy; if (s.target) { s.target.blocker = null; s.target = null; } }); }
  });
  st.soldiers = st.soldiers.filter(function (s) { if (s.tower) return true; if (s.target) s.target.blocker = null; return false; });
  st.paths = paths; st.slots = slots; st.shots.length = 0; st.fxs.length = 0; st.sel = null; st.aim = -1;
  terrain = buildTerrain(st.S, paths, slots);
}
GK.onResize = function () { if (GK.current() === 'play' || GK.current() === 'result') relayout(); if (GK.current() === 'map') layoutMap(); };

// ---------- 波次 ----------
function waveGroups(w) {
  const S = st.S, r = st.rnd, groups = [];
  const avail = S.pool.filter(function (p) { return w >= p[1]; }).map(function (p) { return p[0]; });
  let budget = (45 + w * 30 + Math.pow(w, 1.5) * 5) * (S.endless ? 1 + w * 0.03 : 1);
  const cost = { grunt: 10, runner: 9, brute: 42, flyer: 18, shaman: 24, swarm: 4, warlock: 28, splitter: 30 };
  const nPath = st.paths.length;
  // 每一波主打一種、搭配一兩種；新敵人第一次出現那波一定會出
  const fresh = S.pool.filter(function (p) { return p[1] === w; }).map(function (p) { return p[0]; });
  const picks = fresh.slice();
  while (picks.length < Math.min(avail.length, 1 + Math.floor(r() * 2.4 + (w > 4 ? 0.6 : 0)))) { const id = avail[Math.floor(r() * avail.length)]; if (picks.indexOf(id) < 0) picks.push(id); }
  let delay = 0;
  picks.forEach(function (id, k) {
    const share = budget * (k === 0 ? 0.55 : 0.45 / Math.max(1, picks.length - 1));
    const n = Math.max(id === 'swarm' ? 6 : 1, Math.round((picks.length === 1 ? budget : share) / cost[id]));
    const gap = id === 'swarm' ? 0.28 : id === 'runner' ? 0.55 : id === 'brute' ? 2.2 : 0.95;
    groups.push({ id: id, n: n, gap: gap, delay: delay, path: nPath > 1 ? (k + w) % nPath : 0, both: nPath > 1 && w % 3 === 0 });
    delay += Math.min(7, n * gap * 0.5) + 1.2;
  });
  const last = !S.endless && w === S.waves;
  if (last && S.boss) groups.push({ id: S.boss, n: 1, gap: 1, delay: delay + 2, path: 0 });
  else if (S.endless && w % 10 === 0) groups.push({ id: w % 20 === 0 ? 'lich' : 'ogre', n: 1, gap: 1, delay: delay + 2, path: 0 });
  return groups;
}
function aidOf(i) { return i >= 0 && save.aid ? Math.min(3, save.aid[i] || 0) : 0; }
function hpScale(w) { return st.S.mul * (1 + (w - 1) * 0.12 + (st.S.endless ? Math.pow(w, 1.6) * 0.012 : 0)) * DIFF * (1 - 0.15 * aidOf(st.index)); }
function sendWave() {
  if (st.done) return;
  if (!st.started) st.started = true;
  else if (st.next > 0) { const bonus = Math.round(st.next * 2.5); st.gold += bonus; for (let i = 0; i < 3; i++) st.cds[i] = Math.max(0, st.cds[i] - st.next); pop(GK.W / 2, TOP + 40, '提早開戰 +' + bonus, '#ffd34d', 18); }
  st.wave++; st.next = -1;
  const gs = st.preview || waveGroups(st.wave); st.preview = null;
  const scale = hpScale(st.wave);
  for (const g of gs) for (let i = 0; i < g.n; i++) st.spawns.push({ t: st.waveT + g.delay + i * g.gap, id: g.id, path: g.both ? i % st.paths.length : g.path, scale: scale });
  st.spawns.sort(function (a, b) { return a.t - b.t; });
  const boss = gs.find(function (g) { return FOES[g.id].boss; });
  if (boss) { st.bossIntro = 2.6; st.bossId = boss.id; GK.sfx('explode'); GK.shake(8, 0.5); }
  else { banner((st.S.endless ? '第 ' + st.wave + ' 波' : '第 ' + st.wave + ' / ' + st.waves + ' 波'), '#ffd34d'); GK.sfx('levelup'); }
}
function spawnFoe(id, path, scale, d0, off) {
  const b = FOES[id], hp = b.hp * scale;
  const f = { id: id, b: b, cfg: foeCfg(id), path: st.paths[path % st.paths.length], d: d0 || 0, off: off != null ? off : (st.rnd() - 0.5) * 16, hp: hp, max: hp, x: 0, y: 0,
    slowT: 0, slowMul: 1, freezeT: 0, stunT: 0, burnT: 0, burn: 0, hit: 0, blocker: null, atkT: 0, ph: st.rnd() * 6, ab: 6, ab2: 9, scale: scale, dead: false };
  const q = posAt(f.path, f.d); f.x = q.x + q.ny * f.off; f.y = q.y - q.nx * f.off; f.face = 1;
  st.foes.push(f); return f;
}

// ---------- 蓋塔／升級／賣 ----------
function build(slot, type) {
  const d = TOWERS[type], cost = d.lv[0].cost;
  if (slot.tower || st.gold < cost) return false;
  st.gold -= cost;
  const t = { type: type, lv: 1, branch: null, x: slot.x, y: slot.y, slot: slot, cd: 0.3, spent: cost, s: 0.2, aim: -Math.PI / 2, recoil: 0, silence: 0, soldiers: [], rally: null, glow: 0 };
  slot.tower = t; GK.tween(t, { s: 1 }, 0.35, 'back');
  if (d.barracks) { const n = nearestOnPath(st.paths, t); t.rally = { x: n.x, y: n.y }; syncSoldiers(t, true); }
  GK.burst(t.x, t.y + 8, { count: 14, colors: ['#e8d8b0', '#b8a070', '#fff'], speed: 120, life: 0.5 }); GK.sfx('powerup');
  return t;
}
function upgrade(t, branch) {
  const d = TOWERS[t.type];
  if (t.branch) { // 進階之後還可以一直「精煉」：每次傷害／士兵能力 +12%
    if (branch !== 'ex' || (t.ex || 0) >= 10) return false; const c0 = refineCost(t); if (st.gold < c0) return false; st.gold -= c0; t.spent += c0; t.ex = (t.ex || 0) + 1;
    t.s = 0.8; GK.tween(t, { s: 1 }, 0.3, 'back'); t.glow = 1; if (d.barracks) syncSoldiers(t, false); GK.sfx('powerup'); return true; }
  if (t.lv < 3) { if (branch) return false; const c = d.lv[t.lv].cost; if (st.gold < c) return false; st.gold -= c; t.spent += c; t.lv++; }
  else { if (branch !== 'a' && branch !== 'b') return false; const c = d[branch].cost; if (st.gold < c) return false; st.gold -= c; t.spent += c; t.branch = branch; }
  t.s = 0.7; GK.tween(t, { s: 1 }, 0.4, 'back'); t.glow = 1;
  if (d.barracks) syncSoldiers(t, false);
  GK.burst(t.x, t.y, { count: 22, colors: ['#ffd34d', '#fff6b0', '#fff'], speed: 170 }); GK.sfx('powerup');
  return true;
}
function sell(t) {
  st.gold += sellValue(t); t.slot.tower = null;
  for (const s of t.soldiers) killSoldier(s, true);
  st.soldiers = st.soldiers.filter(function (s) { return s.tower !== t; });
  GK.burst(t.x, t.y, { count: 12, colors: ['#ffd34d', '#fff'], speed: 120 }); GK.sfx('coin');
}
function syncSoldiers(t, fresh) {
  const sd = towerStat(t), hp = soldierHp(sd.hp) * (1 + (t.ex || 0) * 0.12);
  while (t.soldiers.length < sd.n) {
    const i = t.soldiers.length, a = i * 2.2 + 0.6;
    const s = { tower: t, i: i, x: t.x, y: t.y, hx: 0, hy: 0, hp: hp, max: hp, target: null, atkT: 0, dead: 0, hit: 0, ph: i * 2, face: 1, temp: 0 };
    s.hx = t.rally.x + Math.cos(a) * 13; s.hy = t.rally.y + Math.sin(a) * 9;
    t.soldiers.push(s); st.soldiers.push(s);
  }
  for (const s of t.soldiers) { s.max = hp; if (!s.dead) s.hp = fresh ? hp : Math.max(s.hp, hp * 0.6); }
}
function killSoldier(s, silent) { if (s.target) { s.target.blocker = null; s.target = null; } s.dead = s.temp ? 999 : 8; if (!silent) { GK.burst(s.x, s.y, { count: 8, color: '#c33', speed: 90, life: 0.4 }); } }

// ---------- 傷害 ----------
function pop(x, y, text, color, size) { GK.floatText(x, y, text, color, size); }
function banner(text, color) { st.banner = { text: text, color: color || '#fff', t: 2.2 }; }
function hurt(f, amount, phys, src) {
  if (f.dead) return;
  let a = amount * (phys ? 1 - (f.b.armor || 0) : 1 - (f.b.mres || 0));
  if (f.freezeT > 0) a *= 1.25;
  f.hp -= a; f.hit = 0.12;
  if (src && src.crit) pop(f.x, f.y - f.b.r - 14, Math.round(a) + '!', '#ffe14d', 20);
  if (f.hp <= 0) killFoe(f);
}
function killFoe(f) {
  if (f.dead) return; f.dead = true;
  if (f.blocker) { f.blocker.target = null; f.blocker = null; }
  // 後面的關卡敵人比較硬，賞金也跟著多
  const g = Math.max(1, Math.round(f.b.gold * Math.pow(f.scale / DIFF, 0.6) * (1 + tal('bounty') / 100 + (st.perk.gold || 0))));
  st.gold += g; st.kills++;
  st.fxs.push({ k: 'coin', x: f.x, y: f.y, t: 0, g: g });
  GK.burst(f.x, f.y, { count: f.b.boss ? 60 : 10, colors: [foeLook(f.id).body, '#fff', '#ffd34d'], speed: f.b.boss ? 280 : 130, life: f.b.boss ? 1 : 0.45 });
  if (f.b.boss) { GK.shake(14, 0.7); GK.flash('#fff', 0.3); GK.sfx('win'); banner(f.cfg.name + ' 被打倒了！', '#ffd34d'); } else GK.sfx('coin');
  if (f.b.split) for (let i = 0; i < f.b.split; i++) spawnFoe('swarm', st.paths.indexOf(f.path), f.scale * 1.6, Math.max(0, f.d - i * 9), (i - 1) * 9);
}
function explode(x, y, radius, dmg, phys, opt) {
  st.fxs.push({ k: 'boom', x: x, y: y, r: radius, t: 0, c: opt && opt.color });
  for (const f of st.foes) {
    if (f.dead || (f.b.fly && !(opt && opt.air))) continue;
    const dd = Math.hypot(f.x - x, f.y - y); if (dd > radius + f.b.r * 0.5) continue;
    hurt(f, dmg * (dd < radius * 0.5 ? 1 : 0.7), phys);
    if (opt && opt.burn && !f.dead) { f.burnT = 4; f.burn = opt.burn; }
    if (opt && opt.stun && !f.dead && !f.b.boss && Math.random() < opt.stun) f.stunT = 1.2;
    if (opt && opt.slow && !f.dead) { f.slowT = 2.2; f.slowMul = Math.min(f.slowMul, 1 - opt.slow * (f.b.boss ? 0.4 : 1)); if (opt.freeze && !f.b.boss && Math.random() < opt.freeze) f.freezeT = 1; }
  }
}

// ---------- 技能 ----------
function spellCd(i) { return SPELLS[i].cd * (1 - tal('chant') / 100) * (1 - (st.perk.cd || 0)); }
function cast(i, p) {
  if (st.cds[i] > 0 || st.done) return false;
  if (i === 0) { for (let k = 0; k < 3; k++) st.fxs.push({ k: 'meteor', x: p.x + (k - 1) * 26 + (Math.random() - 0.5) * 14, y: p.y + (Math.random() - 0.5) * 30, t: -k * 0.22 }); }
  else if (i === 1) {
    const n = nearestOnPath(st.paths, p); if (n.dist > 70) { pop(p.x, p.y, '要點在路上', '#ff9c9c', 16); return false; }
    for (let k = 0; k < 2; k++) { const hp = soldierHp(150); const s = { tower: null, i: k, x: n.x, y: n.y - 40, hx: n.x + (k ? 12 : -12), hy: n.y + (k ? 5 : -5), hp: hp, max: hp, target: null, atkT: 0, dead: 0, hit: 0, ph: k * 2, face: 1, temp: 18, dmg: 13 }; st.soldiers.push(s); }
    GK.burst(n.x, n.y, { count: 18, colors: ['#9fd0ff', '#fff'], speed: 140 }); GK.sfx('powerup');
  } else { st.frostT = 5; GK.flash('#bfe9ff', 0.35); GK.sfx('powerup'); for (const f of st.foes) { f.slowT = 5; f.slowMul = f.b.boss ? 0.7 : 0.35; } }
  st.cds[i] = spellCd(i); st.aim = -1; return true;
}

// ================= 每一格的更新 =================
function step(dt) {
  st.time += dt;
  for (let i = 0; i < 3; i++) if (st.cds[i] > 0) st.cds[i] = Math.max(0, st.cds[i] - dt);
  if (st.frostT > 0) st.frostT -= dt;
  if (st.bossIntro > 0) st.bossIntro -= dt;
  if (st.banner) { st.banner.t -= dt; if (st.banner.t <= 0) st.banner = null; }
  // 出怪
  if (st.started) {
    st.waveT += dt;
    while (st.spawns.length && st.spawns[0].t <= st.waveT) { const s = st.spawns.shift(); spawnFoe(s.id, s.path, s.scale); }
    if (!st.spawns.length && st.next < 0 && (st.S.endless || st.wave < st.waves)) {
      // 這波出完了：準備下一波（無盡模式每 4 波先選強化）
      if (st.S.endless && st.wave > 0 && st.wave % 4 === 0 && st.perkAt !== st.wave) { if (st.foes.length) return stepRest(dt); st.perkAt = st.wave; st.wantPerk = true; }
      st.nextMax = st.next = st.wave === 0 ? 0.01 : 13; st.preview = waveGroups(st.wave + 1);
      if (st.wave > 0) { const sup = Math.round((20 + st.wave * 5) * Math.pow(st.S.mul, 0.6)); st.gold += sup; pop(GK.W / 2, TOP + 64, '補給 +' + sup, '#ffd34d', 17); }
    }
    if (st.next > 0) { st.next -= dt; if (st.next <= 0) { st.next = 0; sendWave(); } }
  }
  stepRest(dt);
}
function stepRest(dt) {
  const foes = st.foes;
  // ---- 敵人 ----
  for (let i = foes.length - 1; i >= 0; i--) {
    const f = foes[i];
    if (f.dead) { foes.splice(i, 1); continue; }
    if (f.hit > 0) f.hit -= dt;
    if (f.burnT > 0) { f.burnT -= dt; f.hp -= f.burn * dt; if (f.hp <= 0) { killFoe(f); continue; } }
    if (f.slowT > 0) { f.slowT -= dt; if (f.slowT <= 0) f.slowMul = 1; }
    if (f.freezeT > 0) { f.freezeT -= dt; continue; }
    if (f.stunT > 0) { f.stunT -= dt; continue; }
    // 魔王的招式
    if (f.b.boss) bossAct(f, dt);
    // 薩滿補血
    if (f.b.heal) { f.ab -= dt; if (f.ab <= 0) { f.ab = 1; let any = false; for (const g of foes) if (g !== f && !g.dead && g.hp < g.max && Math.hypot(g.x - f.x, g.y - f.y) < 78) { g.hp = Math.min(g.max, g.hp + g.max * 0.045 + 4); any = true; st.fxs.push({ k: 'heal', x: g.x, y: g.y - g.b.r, t: 0 }); } if (any) st.fxs.push({ k: 'ring', x: f.x, y: f.y, r: 78, t: 0, c: '#7dffb0' }); } }
    if (f.blocker && !f.blocker.dead) {
      // 被士兵擋住：停下來打
      const bl = f.blocker; f.face = bl.x < f.x ? -1 : 1;
      f.atkT -= dt; if (f.atkT <= 0) { f.atkT = 0.7; bl.hp -= f.b.atk * 0.7 * Math.sqrt(f.scale) * (1 - (bl.armor || 0)); bl.hit = 0.12; if (bl.hp <= 0) killSoldier(bl); }
      continue;
    }
    f.blocker = null;
    const v = f.b.sp * f.slowMul * (f.rage ? 1.35 : 1);
    f.d += v * dt;
    const q = posAt(f.path, f.d); f.x = q.x + q.ny * f.off; f.y = q.y - q.nx * f.off; if (Math.abs(q.nx) > 0.2) f.face = q.nx > 0 ? 1 : -1;
    if (f.d >= f.path.L) {
      f.dead = true; foes.splice(i, 1);
      const loss = f.b.boss ? (f.id === 'lich' ? st.lives : 10) : 1; st.lives -= loss; st.leaked += loss;
      GK.sfx('hurt'); GK.flash('#f00', 0.25); GK.shake(8, 0.3);
      if (st.lives <= 0) { st.lives = 0; finish(false); return; }
    }
  }
  // ---- 士兵 ----
  for (let i = st.soldiers.length - 1; i >= 0; i--) {
    const s = st.soldiers[i];
    if (s.temp) { s.temp -= dt; if (s.temp <= 0 && !s.dead) { killSoldier(s, true); st.soldiers.splice(i, 1); continue; } if (s.dead) { st.soldiers.splice(i, 1); continue; } }
    if (s.hit > 0) s.hit -= dt;
    if (s.dead > 0) { s.dead -= dt; if (s.dead <= 0) { s.dead = 0; s.hp = s.max; s.x = s.tower.x; s.y = s.tower.y; } continue; }
    const sd = s.tower ? towerStat(s.tower) : { dmg: s.dmg, rg: 60 };
    if (sd.regen && s.hp < s.max) s.hp = Math.min(s.max, s.hp + sd.regen * dt);
    s.armor = sd.armor || 0;
    if (s.target && (s.target.dead || s.target.blocker !== s)) s.target = null;
    if (!s.target) {
      let best = null, bd = 44;
      for (const f of foes) { if (f.dead || f.b.fly || f.blocker) continue; const dd = Math.hypot(f.x - s.hx, f.y - s.hy); if (dd < bd) { bd = dd; best = f; } }
      if (best) { s.target = best; best.blocker = s; best.atkT = 0.4; }
    }
    let tx = s.hx, ty = s.hy;
    if (s.target) { const f = s.target; const side = s.x <= f.x ? -1 : 1; tx = f.x + side * (f.b.r + 7); ty = f.y + (s.i - 1) * 3; s.face = f.x > s.x ? 1 : -1;
      if (Math.hypot(tx - s.x, ty - s.y) < 6) { s.atkT -= dt; if (s.atkT <= 0) { s.atkT = sd.fast ? 0.45 : 0.9; const dmg = sd.dmg * (1 + (st.perk.dmg || 0) + (s.tower ? (s.tower.ex || 0) * 0.12 : 0)); hurt(f, dmg, true); if (sd.steal) s.hp = Math.min(s.max, s.hp + dmg * sd.steal); s.swing = 0.18; } } }
    if (s.swing > 0) s.swing -= dt;
    const dx = tx - s.x, dy = ty - s.y, dd = Math.hypot(dx, dy);
    if (dd > 1.5) { const mv = Math.min(dd, 70 * dt); s.x += dx / dd * mv; s.y += dy / dd * mv; s.moving = true; if (!s.target && Math.abs(dx) > 1) s.face = dx > 0 ? 1 : -1; } else s.moving = false;
  }
  // ---- 塔 ----
  for (const slot of st.slots) {
    const t = slot.tower; if (!t) continue;
    if (t.glow > 0) t.glow -= dt; if (t.recoil > 0) t.recoil -= dt * 4;
    if (t.silence > 0) { t.silence -= dt; continue; }
    const d = TOWERS[t.type]; if (d.barracks) continue;
    t.cd -= dt;
    const sd = towerStat(t), rg = rangeOf(t);
    // 找目標：預設打跑最前面的；神射手打血最多的
    let best = null, second = null, bv = -1, sv = -1;
    for (const f of foes) {
      if (f.dead || (f.b.fly && !d.air)) continue;
      if (Math.hypot(f.x - t.x, f.y - t.y) > rg + f.b.r * 0.5) continue;
      const v = sd.strong ? f.hp : f.d / f.path.L;
      if (v > bv) { second = best; sv = bv; best = f; bv = v; } else if (v > sv) { second = f; sv = v; }
    }
    if (best) t.aim = Math.atan2(best.y - (t.y - 22), best.x - t.x);
    if (best && t.cd <= 0) {
      t.cd = 1 / (sd.rate * (1 + (st.perk.rate || 0))); t.recoil = 1;
      const fire = function (f) {
        const crit = sd.crit && Math.random() < sd.crit, dmg = sd.dmg * dmgMul(t) * (crit ? 2.5 : 1);
        if (sd.chain) { chain(t, f, dmg, sd.chain); return; }
        st.shots.push({ k: t.type, x: t.x, y: t.y - 26, sx: t.x, sy: t.y - 26, to: f, tx: f.x, ty: f.y, t: 0, dur: Math.max(0.12, Math.hypot(f.x - t.x, f.y - t.y) / (t.type === 1 ? 260 : 520)), dmg: dmg, tower: t, crit: crit });
      };
      fire(best); if (sd.multi && second) fire(second);
      GK.sfx('shoot');
    }
  }
  // ---- 子彈 ----
  for (let i = st.shots.length - 1; i >= 0; i--) {
    const s = st.shots[i]; s.t += dt;
    if (s.k !== 1 && s.to && !s.to.dead) { s.tx = s.to.x; s.ty = s.to.y - (s.to.b.fly ? 16 : 0); }
    const r = Math.min(1, s.t / s.dur);
    s.x = s.sx + (s.tx - s.sx) * r; s.y = s.sy + (s.ty - s.sy) * r - Math.sin(r * Math.PI) * (s.k === 1 ? 46 : s.k === 0 ? 10 : 0);
    if (r >= 1) {
      st.shots.splice(i, 1);
      const t = s.tower, d = TOWERS[t.type], sd = towerStat(t), sp = splashOf(t);
      if (sp) explode(s.tx, s.ty, sp, s.dmg, d.phys, { burn: sd.burn, stun: sd.stun, slow: sd.slow, freeze: sd.freeze, color: t.type === 2 ? '#8fe3ff' : null, air: d.air });
      else if (s.to && !s.to.dead) { hurt(s.to, s.dmg, d.phys, s); st.fxs.push({ k: 'spark', x: s.tx, y: s.ty, t: 0, c: t.type === 2 ? '#d9a8ff' : '#fff' }); }
      if (s.k === 1) { GK.sfx('explode'); GK.shake(2.5, 0.08); }
    }
  }
  // ---- 特效 ----
  for (let i = st.fxs.length - 1; i >= 0; i--) {
    const e = st.fxs[i]; e.t += dt;
    if (e.k === 'meteor') { if (e.t >= 0.5 && !e.hit) { e.hit = true; explode(e.x, e.y, 62, 150 * (1 + (st.perk.dmg || 0)) * Math.sqrt(st.S.mul), false, { air: true, burn: 10, color: '#ff8a3d' }); GK.shake(7, 0.2); GK.sfx('explode'); } if (e.t > 0.9) st.fxs.splice(i, 1); }
    else if (e.t > (e.k === 'coin' ? 0.8 : e.k === 'bolt' ? 0.22 : 0.45)) st.fxs.splice(i, 1);
  }
  // ---- 過關判定 ----
  if (!st.done && st.started && !st.S.endless && st.wave >= st.waves && !st.spawns.length && !foes.length) finish(true);
}
function chain(t, f, dmg, n) {
  const pts = [{ x: t.x, y: t.y - 34 }]; const used = [];
  let cur = f, power = dmg;
  for (let i = 0; i < n && cur; i++) {
    pts.push({ x: cur.x, y: cur.y - (cur.b.fly ? 16 : 0) }); used.push(cur); hurt(cur, power, false); power *= 0.72;
    let nx = null, nd = 82; for (const g of st.foes) { if (g.dead || used.indexOf(g) >= 0) continue; const dd = Math.hypot(g.x - cur.x, g.y - cur.y); if (dd < nd) { nd = dd; nx = g; } }
    cur = nx;
  }
  st.fxs.push({ k: 'bolt', pts: pts, t: 0 });
}
function bossAct(f, dt) {
  f.ab -= dt; f.ab2 -= dt;
  if (!f.rage && f.hp < f.max * 0.4) { f.rage = true; banner(f.cfg.name + ' 狂暴了！', '#ff6b6b'); GK.shake(8, 0.4); }
  if (f.id === 'ogre' && f.ab <= 0) {
    f.ab = 9; st.fxs.push({ k: 'ring', x: f.x, y: f.y, r: 110, t: 0, c: '#ff8a5a' }); GK.shake(5, 0.3); GK.sfx('hurt');
    const pi = st.paths.indexOf(f.path); for (let i = 0; i < 4; i++) spawnFoe(i % 2 ? 'runner' : 'grunt', pi, f.scale, Math.max(0, f.d - 14 - i * 12));
  }
  if (f.id === 'lich') {
    if (f.ab <= 0) { f.ab = 8; const ts = st.slots.map(function (s) { return s.tower; }).filter(Boolean).sort(function (a, b) { return Math.hypot(a.x - f.x, a.y - f.y) - Math.hypot(b.x - f.x, b.y - f.y); });
      ts.slice(0, 2).forEach(function (t) { t.silence = 3.5; st.fxs.push({ k: 'bolt', pts: [{ x: f.x, y: f.y - 30 }, { x: t.x, y: t.y - 20 }], t: 0, c: '#9cff7a' }); }); GK.sfx('hurt'); }
    if (f.ab2 <= 0) { f.ab2 = 15; const pi = st.paths.indexOf(f.path); for (let i = 0; i < 3; i++) spawnFoe('warlock', pi, f.scale * 0.8, Math.max(0, f.d - 16 - i * 14)); st.fxs.push({ k: 'ring', x: f.x, y: f.y, r: 90, t: 0, c: '#9cff7a' }); }
  }
}
function finish(win) {
  if (st.done) return; st.done = true; st.win = win;
  let stars = 0;
  if (!save.aid) save.aid = [];
  if (win) { stars = st.lives >= st.maxLives - 2 ? 3 : st.lives >= st.maxLives * 0.45 ? 2 : 1; if (st.index >= 0) { if (stars > (save.stars[st.index] || 0)) save.stars[st.index] = stars; save.aid[st.index] = 0; } }
  else if (st.index >= 0) save.aid[st.index] = Math.min(3, (save.aid[st.index] || 0) + 1);
  if (st.S.endless) { if (st.wave > (save.endless || 0)) { save.endless = st.wave; st.record = true; } }
  persist(); st.stars = stars;
  GK.music(false); GK.sfx(win ? 'win' : 'lose');
  setTimeout(function () { if (st && st.done) GK.go('result'); }, win ? 1300 : 900);
}
API.startStage = startStage; API.step = step; API.build = build; API.upgrade = upgrade; API.sell = sell; API.sendWave = sendWave; API.cast = cast; API.waveGroups = waveGroups;

// ================= 畫圖：地形 =================
function buildTerrain(S, paths, slots) {
  const th = THEMES[S.th], cv = document.createElement('canvas'), k = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(GK.W * k); cv.height = Math.round(GK.H * k);
  const c = cv.getContext('2d'); c.scale(k, k);
  const r = rng(99 + STAGES.indexOf(S) * 13), W = GK.W, H = GK.H;
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, th.g1); g.addColorStop(1, th.g2); c.fillStyle = g; c.fillRect(0, 0, W, H);
  // 地面的深淺斑塊
  for (let i = 0; i < 70; i++) { c.globalAlpha = 0.16 + r() * 0.2; c.fillStyle = th.blob[Math.floor(r() * 3)]; const x = r() * W, y = r() * H, rx = 18 + r() * 54, ry = rx * (0.45 + r() * 0.4); c.beginPath(); c.ellipse(x, y, rx, ry, r() * 3, 0, TAU); c.fill(); }
  c.globalAlpha = 1;
  if (S.th === 'lava') for (let i = 0; i < 9; i++) { const x = r() * W, y = r() * H; const lg = c.createRadialGradient(x, y, 2, x, y, 26 + r() * 20); lg.addColorStop(0, 'rgba(255,170,60,.9)'); lg.addColorStop(0.5, 'rgba(230,70,20,.55)'); lg.addColorStop(1, 'rgba(120,20,10,0)'); c.fillStyle = lg; c.beginPath(); c.ellipse(x, y, 40, 22, r() * 3, 0, TAU); c.fill(); }
  if (S.th === 'swamp') for (let i = 0; i < 8; i++) { c.fillStyle = 'rgba(40,70,80,.55)'; const x = r() * W, y = r() * H; c.beginPath(); c.ellipse(x, y, 26 + r() * 30, 12 + r() * 10, r() * 3, 0, TAU); c.fill(); c.strokeStyle = 'rgba(160,210,200,.25)'; c.lineWidth = 1.5; c.stroke(); }
  // 路：外框、路面、中間的石子
  c.lineCap = 'round'; c.lineJoin = 'round';
  const stroke = function (w, col, dy) { c.strokeStyle = col; c.lineWidth = w; for (const p of paths) { c.beginPath(); p.pts.forEach(function (q, i) { if (i) c.lineTo(q.x, q.y + (dy || 0)); else c.moveTo(q.x, q.y + (dy || 0)); }); c.stroke(); } };
  stroke(50, 'rgba(0,0,0,.22)', 4); stroke(46, th.edge); stroke(38, th.path);
  c.globalAlpha = 0.35;
  for (const p of paths) for (let d = 8; d < p.L; d += 9 + r() * 12) { const q = posAt(p, d), o = (r() - 0.5) * 28; c.fillStyle = r() < 0.5 ? th.edge : '#fff'; c.beginPath(); c.ellipse(q.x + q.ny * o, q.y - q.nx * o, 1.5 + r() * 2.2, 1 + r() * 1.4, 0, 0, TAU); c.fill(); }
  c.globalAlpha = 1;
  // 裝飾：不能畫在路上或塔位上
  const free = function (x, y, m) { for (const p of paths) for (let i = 0; i < p.pts.length; i += 3) if (Math.hypot(p.pts[i].x - x, p.pts[i].y - y) < 34 + m) return false; for (const q of slots) { if (Math.abs(q.x - x) < 26 + m && y - q.y > -22 - m && y - q.y < 52 + m) return false; } return y > TOP + 8 && y < H - BOT - 6; };
  const deco = [];
  for (let i = 0; i < 160 && deco.length < 34; i++) { const x = r() * W, y = TOP + r() * (H - TOP - BOT); if (free(x, y, 6)) deco.push({ x: x, y: y, s: 0.7 + r() * 0.7, v: r() }); }
  deco.sort(function (a, b) { return a.y - b.y; });
  for (const d of deco) drawDeco(c, th.deco, d.x, d.y, d.s, d.v);
  // 草叢／小石頭
  for (let i = 0; i < 90; i++) { const x = r() * W, y = TOP + r() * (H - TOP - BOT); if (!free(x, y, -8)) continue; c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 3, y); c.lineTo(x - 4, y - 5); c.moveTo(x, y); c.lineTo(x, y - 7); c.moveTo(x + 3, y); c.lineTo(x + 4, y - 5); c.stroke(); }
  // 入口的洞口和終點的城門在每一格另外畫（會動）
  return cv;
}
function drawDeco(c, kind, x, y, s, v) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.ellipse(0, 2, 12, 4.5, 0, 0, TAU); c.fill();
  if (kind === 'tree') { c.fillStyle = '#6b4a2a'; c.fillRect(-2.5, -12, 5, 13); const col = v < 0.5 ? ['#2f7d32', '#3f9a3f', '#58b84e'] : ['#2a6e3a', '#37884a', '#4ba55c']; [[0, -16, 12], [-6, -21, 9], [6, -22, 9], [0, -28, 9]].forEach(function (q, i) { c.fillStyle = col[Math.min(2, i)]; c.beginPath(); c.arc(q[0], q[1], q[2], 0, TAU); c.fill(); }); c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(-3, -27, 4, 0, TAU); c.fill(); }
  else if (kind === 'pine') { c.fillStyle = '#5a4030'; c.fillRect(-2, -8, 4, 9); [[-13, -6, 26, 12, '#2c6a55'], [-10, -15, 20, 11, '#347a62'], [-7, -23, 14, 10, '#3f8a70']].forEach(function (q) { c.fillStyle = q[4]; c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] + q[2], q[1]); c.lineTo(0, q[1] - q[3]); c.closePath(); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(q[0] + q[2] * 0.28, q[1] - q[3] * 0.45); c.lineTo(q[0] + q[2] * 0.72, q[1] - q[3] * 0.45); c.lineTo(0, q[1] - q[3]); c.closePath(); c.fill(); }); }
  else if (kind === 'cactus') { c.strokeStyle = '#3f8a4a'; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -20); c.moveTo(0, -9); c.lineTo(-8, -9); c.lineTo(-8, -15); c.moveTo(0, -13); c.lineTo(8, -13); c.lineTo(8, -19); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-1.5, -2); c.lineTo(-1.5, -18); c.stroke(); if (v > 0.6) { c.fillStyle = '#ff7aa8'; c.beginPath(); c.arc(0, -22, 2.5, 0, TAU); c.fill(); } }
  else if (kind === 'reed') { c.strokeStyle = '#6f8f4a'; c.lineWidth = 2; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 3, 0); c.quadraticCurveTo(i * 4, -10, i * 5 + v * 4, -18 - Math.abs(i) * 2); c.stroke(); } c.fillStyle = '#5a3f2a'; c.beginPath(); c.ellipse(1 + v * 4, -19, 2, 5, 0.2, 0, TAU); c.fill(); }
  else if (kind === 'rock') { c.fillStyle = '#4a3a3a'; c.beginPath(); c.moveTo(-11, 0); c.lineTo(-7, -11); c.lineTo(2, -15); c.lineTo(10, -8); c.lineTo(12, 0); c.closePath(); c.fill(); c.fillStyle = '#6a5550'; c.beginPath(); c.moveTo(-7, -11); c.lineTo(2, -15); c.lineTo(4, -7); c.lineTo(-4, -4); c.closePath(); c.fill(); if (v > 0.5) { c.fillStyle = 'rgba(255,120,40,.8)'; c.fillRect(-1, -6, 2, 6); } }
  else { c.fillStyle = '#7d7890'; c.fillRect(-6, -22, 12, 22); c.fillStyle = '#9a95ad'; c.fillRect(-8, -25, 16, 4); c.fillRect(-8, -2, 16, 4); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(2, -22, 4, 22); if (v > 0.55) { c.fillStyle = '#ffb54d'; c.beginPath(); c.arc(0, -29, 3 + v, 0, TAU); c.fill(); } }
  c.restore();
}

// ================= 畫圖：角色 =================
const LOOKS = {
  grunt: { body: '#6fbf4a', dark: '#3f7f2a', ear: true, club: true }, runner: { body: '#e39a3b', dark: '#9a5f1a', lean: true, band: '#d33' },
  brute: { body: '#7f9a7a', dark: '#4c6248', helm: true, tusk: true, plate: true }, flyer: { body: '#8a5ad0', dark: '#553490', wing: true },
  shaman: { body: '#3fb8a8', dark: '#237a6e', feather: true, staff: '#7dffb0' }, swarm: { body: '#b0855a', dark: '#6e4f30', big: true },
  warlock: { body: '#3b4a9a', dark: '#232d66', hood: true, shield: true }, splitter: { body: '#d85ad0', dark: '#8a2f88', jelly: true },
  ogre: { body: '#c9743a', dark: '#7a3f1a', horn: true, belly: true, club: true, tusk: true }, lich: { body: '#5a4a7a', dark: '#2f2644', skull: true, crown: true, robe: true, staff: '#9cff7a' }
};
function foeLook(id) { return LOOKS[id] || LOOKS.grunt; }
function drawFoe(c, f) {
  const L = foeLook(f.id), r = f.b.r, t = st.time * (f.freezeT > 0 || f.stunT > 0 ? 0 : 1) + f.ph, walking = !(f.blocker || f.freezeT > 0 || f.stunT > 0);
  const bob = walking ? Math.abs(Math.sin(t * (f.b.sp > 60 ? 13 : 8))) : 0, alt = f.b.fly ? 18 + Math.sin(t * 4) * 3 : L.robe ? 6 + Math.sin(t * 3) * 2 : 0;
  c.save(); c.translate(f.x, f.y);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, r * 0.75, r * (f.b.fly ? 0.6 : 0.9), r * 0.3, 0, 0, TAU); c.fill();
  c.translate(0, -alt - bob * 2.2); c.scale(f.face, 1);
  if (L.lean) c.rotate(0.14);
  // 腳
  if (!f.b.fly && !L.jelly && !L.robe) { const sw = walking ? Math.sin(t * (f.b.sp > 60 ? 13 : 8)) * r * 0.3 : 0; c.fillStyle = L.dark; c.beginPath(); c.ellipse(-r * 0.35 + sw, r * 0.62, r * 0.3, r * 0.18, 0, 0, TAU); c.ellipse(r * 0.35 - sw, r * 0.62, r * 0.3, r * 0.18, 0, 0, TAU); c.fill(); }
  // 翅膀
  if (L.wing) { const fl = Math.sin(t * 16) * 0.6; c.fillStyle = L.dark; for (const s of [-1, 1]) { c.save(); c.scale(s, 1); c.rotate(-0.3 + fl * s * s); c.beginPath(); c.moveTo(r * 0.3, -r * 0.2); c.quadraticCurveTo(r * 1.5, -r * 1.3, r * 1.9, -r * 0.1); c.quadraticCurveTo(r * 1.3, -r * 0.1, r * 1.2, r * 0.4); c.quadraticCurveTo(r * 0.8, 0, r * 0.3, r * 0.2); c.closePath(); c.fill(); c.restore(); } }
  // 身體
  const sq = L.jelly ? 1 + Math.sin(t * 6) * 0.08 : 1;
  const bg = c.createRadialGradient(-r * 0.3, -r * 0.5, r * 0.1, 0, 0, r * 1.15); bg.addColorStop(0, GK.shade(L.body, 0.35)); bg.addColorStop(0.6, L.body); bg.addColorStop(1, L.dark);
  c.fillStyle = bg; c.beginPath();
  if (L.robe) { c.moveTo(-r * 0.75, -r * 0.3); c.quadraticCurveTo(-r * 0.95, r * 0.7, -r * 0.6, r * 0.9); c.lineTo(-r * 0.2, r * 0.7); c.lineTo(r * 0.2, r * 0.9); c.lineTo(r * 0.6, r * 0.7); c.quadraticCurveTo(r * 0.95, r * 0.4, r * 0.75, -r * 0.3); c.quadraticCurveTo(0, -r * 1.3, -r * 0.75, -r * 0.3); }
  else c.ellipse(0, 0, r * 0.92 * sq, r * (L.belly ? 0.98 : 0.9) / sq, 0, 0, TAU);
  c.fill(); c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 1.2; c.stroke();
  if (L.belly) { c.fillStyle = 'rgba(255,230,190,.35)'; c.beginPath(); c.ellipse(r * 0.1, r * 0.3, r * 0.5, r * 0.42, 0, 0, TAU); c.fill(); }
  if (L.plate) { c.fillStyle = '#b9c3cc'; c.beginPath(); c.ellipse(-r * 0.65, -r * 0.15, r * 0.36, r * 0.28, -0.4, 0, TAU); c.ellipse(r * 0.65, -r * 0.15, r * 0.36, r * 0.28, 0.4, 0, TAU); c.fill(); c.strokeStyle = '#6a7680'; c.stroke(); }
  if (L.jelly) { c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(-r * 0.3, -r * 0.4, r * 0.25, r * 0.15, -0.5, 0, TAU); c.fill(); }
  // 耳朵／角／頭飾
  if (L.ear) { c.fillStyle = L.body; c.beginPath(); c.moveTo(-r * 0.7, -r * 0.4); c.lineTo(-r * 1.25, -r * 0.8); c.lineTo(-r * 0.5, -r * 0.75); c.closePath(); c.moveTo(r * 0.7, -r * 0.4); c.lineTo(r * 1.25, -r * 0.8); c.lineTo(r * 0.5, -r * 0.75); c.closePath(); c.fill(); }
  if (L.horn) { c.fillStyle = '#f2e6c8'; c.beginPath(); c.moveTo(-r * 0.55, -r * 0.7); c.quadraticCurveTo(-r * 1.0, -r * 1.3, -r * 0.6, -r * 1.5); c.quadraticCurveTo(-r * 0.6, -r * 1.0, -r * 0.25, -r * 0.85); c.closePath(); c.moveTo(r * 0.55, -r * 0.7); c.quadraticCurveTo(r * 1.0, -r * 1.3, r * 0.6, -r * 1.5); c.quadraticCurveTo(r * 0.6, -r * 1.0, r * 0.25, -r * 0.85); c.closePath(); c.fill(); }
  if (L.helm) { c.fillStyle = '#9aa6b0'; c.beginPath(); c.arc(0, -r * 0.25, r * 0.78, Math.PI, 0); c.closePath(); c.fill(); c.fillStyle = '#6a7680'; c.fillRect(-r * 0.8, -r * 0.32, r * 1.6, r * 0.14); c.fillStyle = '#d33'; c.beginPath(); c.moveTo(0, -r * 1.02); c.lineTo(-r * 0.12, -r * 1.45); c.lineTo(r * 0.12, -r * 1.45); c.closePath(); c.fill(); }
  if (L.hood) { c.fillStyle = L.dark; c.beginPath(); c.moveTo(-r * 0.85, r * 0.05); c.quadraticCurveTo(-r * 0.9, -r * 1.1, 0, -r * 1.25); c.quadraticCurveTo(r * 0.9, -r * 1.1, r * 0.85, r * 0.05); c.quadraticCurveTo(0, -r * 0.55, -r * 0.85, r * 0.05); c.fill(); }
  if (L.feather) { [['#ff5a5a', -0.5], ['#ffd34d', 0], ['#5ab4ff', 0.5]].forEach(function (q) { c.save(); c.rotate(q[1]); c.fillStyle = q[0]; c.beginPath(); c.ellipse(0, -r * 1.25, r * 0.16, r * 0.42, 0, 0, TAU); c.fill(); c.restore(); }); }
  if (L.band) { c.fillStyle = L.band; c.fillRect(-r * 0.85, -r * 0.5, r * 1.7, r * 0.2); c.beginPath(); c.moveTo(-r * 0.8, -r * 0.4); c.lineTo(-r * 1.4, -r * 0.2 + Math.sin(t * 12) * 2); c.lineTo(-r * 1.3, -r * 0.55); c.closePath(); c.fill(); }
  if (L.crown) { c.fillStyle = '#ffd34d'; c.beginPath(); c.moveTo(-r * 0.5, -r * 0.95); c.lineTo(-r * 0.5, -r * 1.4); c.lineTo(-r * 0.25, -r * 1.15); c.lineTo(0, -r * 1.5); c.lineTo(r * 0.25, -r * 1.15); c.lineTo(r * 0.5, -r * 1.4); c.lineTo(r * 0.5, -r * 0.95); c.closePath(); c.fill(); }
  // 臉
  if (L.skull) { c.fillStyle = '#efe9d8'; c.beginPath(); c.ellipse(0, -r * 0.55, r * 0.5, r * 0.48, 0, 0, TAU); c.fill(); c.fillStyle = '#9cff7a'; c.beginPath(); c.arc(-r * 0.2, -r * 0.6, r * 0.13, 0, TAU); c.arc(r * 0.2, -r * 0.6, r * 0.13, 0, TAU); c.fill(); c.fillStyle = '#333'; c.fillRect(-r * 0.2, -r * 0.3, r * 0.4, r * 0.06); }
  else {
    const ey = L.hood ? -r * 0.2 : -r * 0.22, ex = r * 0.3, er = r * (L.big ? 0.3 : 0.2);
    if (L.hood) { c.fillStyle = '#ffe14d'; c.beginPath(); c.arc(-ex + r * 0.1, ey, er * 0.65, 0, TAU); c.arc(ex + r * 0.1, ey, er * 0.65, 0, TAU); c.fill(); }
    else { c.fillStyle = '#fff'; c.beginPath(); c.arc(-ex + r * 0.12, ey, er, 0, TAU); c.arc(ex + r * 0.12, ey, er, 0, TAU); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(-ex + r * 0.2, ey, er * 0.5, 0, TAU); c.arc(ex + r * 0.2, ey, er * 0.5, 0, TAU); c.fill();
      c.strokeStyle = '#111'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-ex - er * 0.6, ey - er * 1.3); c.lineTo(-ex + er * 1.1, ey - er * 0.7); c.moveTo(ex + er * 1.5, ey - er * 1.3); c.lineTo(ex - er * 0.2, ey - er * 0.7); c.stroke(); }
    if (L.tusk) { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-r * 0.25, r * 0.2); c.lineTo(-r * 0.15, -r * 0.12); c.lineTo(-r * 0.05, r * 0.2); c.closePath(); c.moveTo(r * 0.45, r * 0.2); c.lineTo(r * 0.35, -r * 0.12); c.lineTo(r * 0.25, r * 0.2); c.closePath(); c.fill(); }
    else if (!L.hood && !L.jelly) { c.strokeStyle = '#111'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-r * 0.1, r * 0.22); c.quadraticCurveTo(r * 0.15, r * 0.05, r * 0.4, r * 0.22); c.stroke(); }
  }
  // 手上的東西
  if (L.club) { c.save(); c.translate(r * 0.85, r * 0.1); c.rotate(-0.5 + (f.blocker ? Math.sin(st.time * 9) * 0.7 : Math.sin(t * 8) * 0.15)); c.fillStyle = '#7a5530'; c.fillRect(-r * 0.09, -r * 0.9, r * 0.18, r * 0.9); c.fillStyle = '#5c3d1e'; c.beginPath(); c.ellipse(0, -r * 0.95, r * 0.22, r * 0.34, 0, 0, TAU); c.fill(); c.restore(); }
  if (L.staff) { c.save(); c.translate(r * 0.95, 0); c.strokeStyle = '#7a5530'; c.lineWidth = r * 0.14; c.beginPath(); c.moveTo(0, r * 0.7); c.lineTo(0, -r * 1.0); c.stroke(); c.globalAlpha = 0.35; c.fillStyle = L.staff; c.beginPath(); c.arc(0, -r * 1.15, r * 0.5, 0, TAU); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(0, -r * 1.15, r * 0.24 + Math.sin(t * 5) * 1, 0, TAU); c.fill(); c.restore(); }
  c.restore();
  // 狀態：護盾、冰凍、燃燒、暈眩（不跟著左右翻轉）
  c.save(); c.translate(f.x, f.y - alt);
  if (L.shield) { c.strokeStyle = 'rgba(140,170,255,' + (0.5 + Math.sin(st.time * 5 + f.ph) * 0.2) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(0, -2, r * 1.3, 0, TAU); c.stroke(); }
  if (f.hit > 0) { c.globalAlpha = 0.55; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); c.globalAlpha = 1; }
  if (f.freezeT > 0) { c.fillStyle = 'rgba(160,225,255,.6)'; c.strokeStyle = '#e8f8ff'; c.lineWidth = 1.5; c.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, rr = r * (i % 2 ? 1.15 : 1.4); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr - 2); } c.closePath(); c.fill(); c.stroke(); }
  else if (f.slowT > 0) { c.fillStyle = 'rgba(140,215,255,.28)'; c.beginPath(); c.arc(0, 0, r * 1.1, 0, TAU); c.fill(); }
  if (f.burnT > 0) for (let i = 0; i < 3; i++) { const a = st.time * 9 + i * 2.1 + f.ph, fy2 = -r * 0.6 - ((st.time * 40 + i * 9) % 14); c.fillStyle = i % 2 ? 'rgba(255,200,60,.85)' : 'rgba(255,110,30,.85)'; c.beginPath(); c.arc(Math.sin(a) * r * 0.5, fy2, 3.2 - i * 0.5, 0, TAU); c.fill(); }
  if (f.stunT > 0) for (let i = 0; i < 3; i++) { const a = st.time * 6 + i * 2.1; c.fillStyle = '#ffe14d'; c.beginPath(); c.arc(Math.cos(a) * r * 0.8, -r * 1.25 + Math.sin(a) * 3, 2.4, 0, TAU); c.fill(); }
  if (f.rage) { c.strokeStyle = 'rgba(255,60,40,.7)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r * 1.25 + Math.sin(st.time * 10) * 2, 0, TAU); c.stroke(); }
  // 血條
  if (f.hp < f.max || f.b.boss) { const w = f.b.boss ? 64 : r * 2.2, bx = -w / 2, by = -r * 1.55 - (f.b.boss ? 14 : 4); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(bx - 1, by - 1, w + 2, f.b.boss ? 8 : 5); c.fillStyle = f.b.boss ? '#ff4d4d' : f.hp / f.max > 0.5 ? '#6fe06f' : f.hp / f.max > 0.25 ? '#ffd34d' : '#ff6b6b'; c.fillRect(bx, by, w * Math.max(0, f.hp / f.max), f.b.boss ? 6 : 3); }
  c.restore();
}
function drawSoldier(c, s) {
  if (s.dead) return;
  const t = st.time + s.ph, kind = s.tower ? s.tower.branch : 'g', bob = s.moving ? Math.abs(Math.sin(t * 12)) * 1.8 : 0;
  const main = kind === 'a' ? '#f0c040' : kind === 'b' ? '#d04a3a' : kind === 'g' ? '#7fd0ff' : '#4a7fd0';
  c.save(); c.translate(s.x, s.y);
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 7, 7, 2.6, 0, 0, TAU); c.fill();
  c.translate(0, -bob); c.scale(s.face, 1);
  const sw = s.moving ? Math.sin(t * 12) * 2 : 0; c.fillStyle = '#3a3a48'; c.fillRect(-4 + sw, 2, 3, 5); c.fillRect(1 - sw, 2, 3, 5);
  c.fillStyle = main; c.beginPath(); c.moveTo(-5.5, -5); c.lineTo(5.5, -5); c.lineTo(4.5, 4); c.lineTo(-4.5, 4); c.closePath(); c.fill(); c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1; c.stroke();
  c.fillStyle = '#f1c9a0'; c.beginPath(); c.arc(0, -9, 4.6, 0, TAU); c.fill();
  c.fillStyle = kind === 'b' ? '#7a2a20' : '#b9c3cc'; c.beginPath(); c.arc(0, -10, 5, Math.PI, 0); c.closePath(); c.fill();
  if (kind === 'b') { c.fillStyle = '#f2e6c8'; c.beginPath(); c.moveTo(-5, -11); c.lineTo(-8, -16); c.lineTo(-3, -13); c.closePath(); c.moveTo(5, -11); c.lineTo(8, -16); c.lineTo(3, -13); c.closePath(); c.fill(); }
  if (kind === 'a') { c.fillStyle = '#fff'; c.fillRect(-1, -4, 2, 7); c.fillRect(-3, -2, 6, 2); }
  c.fillStyle = '#111'; c.fillRect(1.5, -9.5, 1.6, 1.6);
  // 盾和劍
  c.fillStyle = kind === 'b' ? '#5a3a2a' : '#8a9aa8'; c.beginPath(); c.ellipse(-5.5, -1, 3, 4.5, 0, 0, TAU); c.fill();
  c.save(); c.translate(6, -2); c.rotate(-0.7 + (s.swing > 0 ? (0.18 - s.swing) * 12 : 0)); c.fillStyle = '#e8eef2'; c.fillRect(-1, -11, 2, 11); c.fillStyle = '#7a5530'; c.fillRect(-2.5, -1, 5, 2); c.restore();
  c.restore();
  if (s.hit > 0) { c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.arc(s.x, s.y - 3, 8, 0, TAU); c.fill(); }
  if (s.hp < s.max) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(s.x - 8, s.y - 20, 16, 4); c.fillStyle = '#5ab4ff'; c.fillRect(s.x - 7, s.y - 19, 14 * Math.max(0, s.hp / s.max), 2); }
}

// ================= 畫圖：塔 =================
function stoneBase(c, w, h, col) {
  c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(0, 6, w * 0.62, w * 0.24, 0, 0, TAU); c.fill();
  const g = c.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, GK.shade(col, 0.25)); g.addColorStop(0.55, col); g.addColorStop(1, GK.shade(col, -0.35));
  c.fillStyle = g; c.beginPath(); c.moveTo(-w / 2, 4); c.lineTo(-w * 0.42, -h); c.lineTo(w * 0.42, -h); c.lineTo(w / 2, 4); c.quadraticCurveTo(0, 10, -w / 2, 4); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1; for (let y = -h + 7; y < 4; y += 7) { c.beginPath(); c.moveTo(-w * 0.45, y); c.lineTo(w * 0.45, y); c.stroke(); }
}
function flag(c, x, y, col, t) { c.strokeStyle = '#5a4030'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 14); c.stroke(); c.fillStyle = col; c.beginPath(); c.moveTo(x, y - 14); c.quadraticCurveTo(x + 5, y - 13 + Math.sin(t * 6) * 1.5, x + 10, y - 11); c.lineTo(x, y - 8); c.closePath(); c.fill(); }
// 畫一座塔：type 0~3、lv 1~3、branch null/'a'/'b'。(0,0) 是塔底的中心
function drawTowerArt(c, type, lv, branch, aim, recoil, t) {
  const acc = branch === 'a' ? '#e33b3b' : branch === 'b' ? '#3bbf6a' : lv === 3 ? '#ffd34d' : lv === 2 ? '#5ab4ff' : '#c9c9c9';
  if (type === 0) {
    stoneBase(c, 30, 20 + lv * 3, '#b08a5a'); const top = -(20 + lv * 3);
    c.fillStyle = '#8a6238'; c.fillRect(-17, top - 6, 34, 7); c.fillStyle = '#6e4c2a'; for (let i = -1; i <= 1; i++) c.fillRect(i * 12 - 4, top - 11, 8, 6);
    if (branch || lv >= 2) flag(c, 13, top - 8, acc, t);
    // 弓手
    c.save(); c.translate(0, top - 10); c.fillStyle = acc; c.beginPath(); c.moveTo(-5, 4); c.lineTo(5, 4); c.lineTo(4, -4); c.lineTo(-4, -4); c.closePath(); c.fill(); c.fillStyle = '#f1c9a0'; c.beginPath(); c.arc(0, -8, 4.2, 0, TAU); c.fill(); c.fillStyle = '#3b6e3b'; c.beginPath(); c.arc(0, -9, 4.6, Math.PI, 0); c.closePath(); c.fill();
    c.rotate(aim); c.strokeStyle = '#5c3d1e'; c.lineWidth = branch === 'a' ? 2.6 : 2; c.beginPath(); c.arc(7 - recoil * 2, 0, branch === 'a' ? 10 : 8, -1.2, 1.2); c.stroke(); c.strokeStyle = '#eee'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(7 + Math.cos(1.2) * 8 - recoil * 2, Math.sin(1.2) * 8); c.lineTo(5 - recoil * 4, 0); c.lineTo(7 + Math.cos(1.2) * 8 - recoil * 2, -Math.sin(1.2) * 8); c.stroke();
    if (branch === 'b') { c.strokeStyle = '#5c3d1e'; c.lineWidth = 2; c.beginPath(); c.arc(4 - recoil * 2, 0, 6, -1.2, 1.2); c.stroke(); }
    c.restore();
  } else if (type === 1) {
    stoneBase(c, 34, 14 + lv * 2, '#8d8f98'); const top = -(14 + lv * 2);
    c.fillStyle = '#5c5f6a'; c.beginPath(); c.ellipse(0, top, 15, 6, 0, 0, TAU); c.fill();
    c.save(); c.translate(0, top - 4);
    if (branch === 'a') { c.fillStyle = '#3a3c44'; c.beginPath(); c.moveTo(-10, 4); c.lineTo(-7, -14 + recoil * 3); c.lineTo(7, -14 + recoil * 3); c.lineTo(10, 4); c.closePath(); c.fill(); c.fillStyle = '#ff8a3d'; c.fillRect(-8, -3, 16, 3); c.fillStyle = '#111'; c.beginPath(); c.ellipse(0, -14 + recoil * 3, 7, 2.5, 0, 0, TAU); c.fill(); }
    else { c.rotate(aim); const len = 15 + lv * 2 - recoil * 4; c.fillStyle = branch === 'b' ? '#3a5a8a' : '#3a3c44'; c.fillRect(-3, -5 - lv * 0.5, len, 10 + lv); c.fillStyle = branch === 'b' ? '#7fd0ff' : '#22242a'; c.fillRect(len - 5, -6 - lv * 0.5, 4, 12 + lv); c.fillStyle = '#55575f'; c.beginPath(); c.arc(0, 0, 7 + lv * 0.5, 0, TAU); c.fill(); if (branch === 'b') { c.strokeStyle = '#bfe9ff'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, 4, 0, TAU); c.stroke(); } }
    c.restore();
    if (lv >= 2 && !branch) { c.fillStyle = acc; c.fillRect(-13, top + 4, 26, 2.5); }
  } else if (type === 2) {
    stoneBase(c, 26, 24 + lv * 3, '#7a6aa8'); const top = -(24 + lv * 3);
    c.fillStyle = '#5a4a88'; c.beginPath(); c.moveTo(-15, top + 2); c.lineTo(0, top - 8); c.lineTo(15, top + 2); c.closePath(); c.fill();
    const col = branch === 'a' ? '#ffe14d' : branch === 'b' ? '#8fe3ff' : '#d9a8ff', fy = top - 18 - Math.sin(t * 3) * 2.5 + recoil * 3;
    const gl = c.createRadialGradient(0, fy, 2, 0, fy, 20); gl.addColorStop(0, col); gl.addColorStop(1, 'rgba(255,255,255,0)'); c.globalAlpha = 0.45; c.fillStyle = gl; c.beginPath(); c.arc(0, fy, 20, 0, TAU); c.fill(); c.globalAlpha = 1;
    c.fillStyle = col; c.beginPath(); c.moveTo(0, fy - 9 - lv); c.lineTo(6 + lv, fy); c.lineTo(0, fy + 8 + lv); c.lineTo(-6 - lv, fy); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.moveTo(0, fy - 7); c.lineTo(3, fy - 1); c.lineTo(0, fy + 1); c.closePath(); c.fill();
    for (let i = 0; i < 1 + lv; i++) { const a = t * 2 + i * TAU / (1 + lv); c.fillStyle = col; c.beginPath(); c.arc(Math.cos(a) * 13, fy + Math.sin(a) * 5, 1.8, 0, TAU); c.fill(); }
  } else {
    stoneBase(c, 36, 16 + lv * 2, branch === 'a' ? '#c9b070' : branch === 'b' ? '#9a5a4a' : '#9a9080'); const top = -(16 + lv * 2);
    c.fillStyle = '#5c3d1e'; c.beginPath(); c.moveTo(-6, 5); c.lineTo(-6, -7); c.quadraticCurveTo(0, -13, 6, -7); c.lineTo(6, 5); c.closePath(); c.fill();
    c.fillStyle = branch === 'a' ? '#f0c040' : branch === 'b' ? '#b0362a' : '#4a7fd0'; c.beginPath(); c.moveTo(-20, top + 1); c.lineTo(0, top - 13); c.lineTo(20, top + 1); c.closePath(); c.fill(); c.strokeStyle = 'rgba(0,0,0,.3)'; c.stroke();
    flag(c, 0, top - 12, acc, t); if (lv >= 3 || branch) { flag(c, -14, top - 3, acc, t + 1); }
  }
}
function drawTower(c, tw) {
  c.save(); c.translate(tw.x, tw.y + 6); c.scale(tw.s, tw.s);
  drawTowerArt(c, tw.type, tw.lv, tw.branch, tw.aim, Math.max(0, tw.recoil), st.time);
  if (!tw.branch && tw.lv > 1) for (let i = 0; i < tw.lv - 1; i++) star(c, (i - (tw.lv - 2) / 2) * 9, 13, 4, '#ffd34d');
  if (tw.branch) { star(c, 0, 13, 5.5, tw.branch === 'a' ? '#ff6b6b' : '#6be08a'); if (tw.ex) GK.text('+' + tw.ex, 12, 13, { size: 10, color: '#ffe9a8' }); }
  if (tw.glow > 0) { c.globalAlpha = tw.glow; c.strokeStyle = '#fff6b0'; c.lineWidth = 3; c.beginPath(); c.arc(0, -14, 26 + (1 - tw.glow) * 18, 0, TAU); c.stroke(); c.globalAlpha = 1; }
  if (tw.silence > 0) { c.fillStyle = 'rgba(120,255,120,.25)'; c.beginPath(); c.arc(0, -14, 24, 0, TAU); c.fill(); GK.text('✖', 0, -16, { size: 20, color: '#9cff7a' }); }
  c.restore();
}
function drawSlot(c, s, hot) {
  c.save(); c.translate(s.x, s.y + 6);
  c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.ellipse(0, 3, 21, 10, 0, 0, TAU); c.fill();
  c.fillStyle = hot ? '#e9dcc0' : '#bdb6a6'; c.beginPath(); c.ellipse(0, 0, 19, 9, 0, 0, TAU); c.fill(); c.strokeStyle = '#7a7466'; c.lineWidth = 1.5; c.stroke();
  c.fillStyle = 'rgba(0,0,0,.12)'; c.beginPath(); c.ellipse(0, 1, 13, 5.5, 0, 0, TAU); c.fill();
  const p = 0.55 + Math.sin(st.time * 3 + s.x) * 0.2; c.globalAlpha = p; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-5, 0); c.lineTo(5, 0); c.moveTo(0, -4); c.lineTo(0, 4); c.stroke();
  c.restore();
}

// ================= 畫圖：圖示 =================
function star(c, x, y, r, col) { c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); c.stroke(); }
function heart(c, x, y, s) { c.fillStyle = '#ff4d5e'; c.beginPath(); c.moveTo(x, y + s * 0.9); c.bezierCurveTo(x - s * 1.4, y - s * 0.2, x - s * 0.7, y - s * 1.2, x, y - s * 0.4); c.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.4, y - s * 0.2, x, y + s * 0.9); c.fill(); c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(x - s * 0.45, y - s * 0.35, s * 0.22, 0, TAU); c.fill(); }
function coin(c, x, y, r) { c.fillStyle = '#b8860b'; c.beginPath(); c.arc(x, y + 1, r, 0, TAU); c.fill(); c.fillStyle = '#ffd34d'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.fillStyle = '#fff3b0'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, TAU); c.fill(); c.strokeStyle = '#b8860b'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, r * 0.62, 0, TAU); c.stroke(); }
function skull(c, x, y, s) { c.fillStyle = '#f2ead8'; c.beginPath(); c.arc(x, y - s * 0.15, s * 0.8, 0, TAU); c.fill(); c.fillRect(x - s * 0.45, y + s * 0.3, s * 0.9, s * 0.5); c.fillStyle = '#222'; c.beginPath(); c.arc(x - s * 0.3, y - s * 0.15, s * 0.22, 0, TAU); c.arc(x + s * 0.3, y - s * 0.15, s * 0.22, 0, TAU); c.fill(); c.fillRect(x - s * 0.06, y + s * 0.15, s * 0.12, s * 0.2); }
function spellIcon(c, i, x, y, r) {
  if (i === 0) { const g = c.createRadialGradient(x - 2, y + 2, 1, x, y, r * 0.7); g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ff8a3d'); g.addColorStop(1, '#b02a10'); c.fillStyle = 'rgba(255,140,60,.6)'; c.beginPath(); c.moveTo(x + r * 0.9, y - r * 0.9); c.lineTo(x + r * 0.1, y - r * 0.55); c.lineTo(x + r * 0.55, y - r * 0.1); c.closePath(); c.fill(); c.fillStyle = g; c.beginPath(); c.arc(x - r * 0.1, y + r * 0.1, r * 0.55, 0, TAU); c.fill(); }
  else if (i === 1) { c.fillStyle = '#4a7fd0'; c.beginPath(); c.moveTo(x, y - r * 0.8); c.lineTo(x + r * 0.7, y - r * 0.5); c.lineTo(x + r * 0.6, y + r * 0.3); c.lineTo(x, y + r * 0.85); c.lineTo(x - r * 0.6, y + r * 0.3); c.lineTo(x - r * 0.7, y - r * 0.5); c.closePath(); c.fill(); c.strokeStyle = '#e8eef2'; c.lineWidth = 2; c.stroke(); c.fillStyle = '#fff'; c.fillRect(x - 1.5, y - r * 0.45, 3, r * 0.9); c.fillRect(x - r * 0.3, y - r * 0.15, r * 0.6, 3); }
  else { c.strokeStyle = '#dff6ff'; c.lineWidth = 2.4; c.lineCap = 'round'; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; c.beginPath(); c.moveTo(x - Math.cos(a) * r * 0.75, y - Math.sin(a) * r * 0.75); c.lineTo(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75); c.stroke(); } c.fillStyle = '#8fe3ff'; c.beginPath(); c.arc(x, y, r * 0.18, 0, TAU); c.fill(); }
}
function panel(c, x, y, w, h, r, top, bottom, line) {
  const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, top); g.addColorStop(1, bottom);
  GK.roundRect(x, y, w, h, r, g, line || 'rgba(255,255,255,.22)');
}
function miniFoe(c, id, x, y, size) {
  const b = FOES[id], save2 = st.time; const fake = { id: id, b: Object.assign({}, b, { r: size }), x: x, y: y, ph: 0, face: 1, hp: 1, max: 1, hit: 0, freezeT: 0, stunT: 0, slowT: 0, burnT: 0, blocker: null };
  if (b.boss) fake.b.boss = false; drawFoe(c, fake); st.time = save2;
}

// ================= 場景：標題 =================
function bgDraw(c, a, b) { const im = GK.img('bg'); GK.background('bg', [a, b], GK.t * 6); if (!im) { c.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc((i * 137 + GK.t * 8) % (GK.W + 80) - 40, 120 + i * 110, 60 + i * 9, 0, TAU); c.fill(); } } }
GK.scene('title', {
  enter() {
    GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🗺️ 六個關卡加無盡模式', '🏰 四種塔，各有三級和兩種進階', '⭐ 過關拿星星，換永久天賦'].filter(Boolean),
      buttons: [{ text: '開始遊戲', onClick() { GK.go('map'); } }] });
  },
  draw(c) { bgDraw(c, '#2b4a7a', '#101a30'); }
});

// ================= 場景：關卡地圖 =================
let mapNodes = [];
function layoutMap() {
  const n = STAGES.length, y0 = GK.H - 170, y1 = 150; mapNodes = [];
  for (let i = 0; i < n; i++) mapNodes.push({ x: GK.W * (0.5 + (i % 2 ? 0.26 : -0.26) * (i === n - 1 ? 0 : 1)), y: y0 + (y1 - y0) * i / (n - 1), i: i });
}
function stageInfo(i) {
  const S = STAGES[i], ids = S.pool.map(function (p) { return p[0]; }), got = save.stars[i] || 0;
  GK.menu({ title: (i + 1) + '. ' + C.stages[i], subtitle: got ? '最佳成績 ' + '★'.repeat(got) + '☆'.repeat(3 - got) : '還沒過關',
    lines: [aidOf(i) ? '🤝 援助中：敵人血量 -' + aidOf(i) * 15 + '%' : '', '共 ' + S.waves + ' 波，開場金幣 ' + (S.gold + tal('fund')), '會出現：' + ids.map(function (id) { return foeCfg(id).name; }).join('、'), S.boss ? '⚠️ 最後一波：' + foeCfg(S.boss).name + '（' + foeCfg(S.boss).desc + '）' : '', '守住城門不被闖進去就拿 3 星'].filter(Boolean),
    buttons: [{ text: '出發！', onClick() { GK.go('play', { index: i }); } }, { text: '回地圖', style: 'gray', onClick() { GK.hideMenu(); } }] });
}
function talentMenu() {
  const free = starsTotal() - starsSpent();
  GK.menu({ title: '天賦', subtitle: '可用星星 ' + free + ' ／ 總共 ' + starsTotal() + '（過關拿星星）',
    buttons: TALENTS.map(function (t) {
      const r = save.tal[t.k] || 0, full = r >= t.max, cost = talCost(r);
      return { text: t.name + ' ' + r + '/' + t.max + '｜' + t.text(t.per * Math.max(1, r)) + (full ? '' : '｜' + cost + '★'), style: full ? 'gold' : free >= cost ? 'blue' : 'gray',
        onClick() { if (full) return; if (starsTotal() - starsSpent() < cost) { GK.toast('星星不夠', '#ff9c9c'); return; } save.tal[t.k] = r + 1; persist(); GK.sfx('powerup'); talentMenu(); } };
    }).concat([{ text: '全部重置（星星退回）', style: 'red', onClick() { save.tal = {}; persist(); talentMenu(); } }, { text: '回地圖', style: 'gray', onClick() { GK.hideMenu(); } }]) });
}
GK.scene('map', {
  enter() { layoutMap(); GK.music(false); },
  update() {
    const p = GK.pointer; if (!p.pressed) return;
    for (const n of mapNodes) if (Math.hypot(p.x - n.x, p.y - n.y) < 34) { if (unlocked(n.i)) { GK.sfx('click'); stageInfo(n.i); } else GK.toast('先通過前一關', '#ff9c9c'); return; }
    const by = GK.H - 74;
    if (p.y > by && p.y < by + 52) {
      if (p.x < GK.W / 2) { GK.sfx('click'); talentMenu(); }
      else if ((save.stars[2] || 0) > 0) { GK.sfx('click'); GK.menu({ title: '無盡模式', subtitle: save.endless ? '最高紀錄：第 ' + save.endless + ' 波' : '看你能撐幾波', lines: ['敵人會越來越強，沒有盡頭', '每 4 波可以三選一強化', '每 10 波有魔王'], buttons: [{ text: '開始', onClick() { GK.go('play', { index: -1 }); } }, { text: '回地圖', style: 'gray', onClick() { GK.hideMenu(); } }] }); }
      else GK.toast('通過第 3 關後開放', '#ff9c9c');
    }
  },
  draw(c) {
    bgDraw(c, '#3a6a4a', '#16261c');
    c.fillStyle = 'rgba(8,14,26,.45)'; c.fillRect(0, 0, GK.W, GK.H);
    GK.text(C.title, GK.W / 2, 52, { size: 30, color: '#ffe9a8' });
    star(c, GK.W / 2 - 34, 92, 9, '#ffd34d'); GK.text(starsTotal() + ' / ' + STAGES.length * 3, GK.W / 2 + 10, 93, { size: 17 });
    // 路線
    c.save(); c.strokeStyle = 'rgba(255,240,200,.55)'; c.lineWidth = 5; c.setLineDash([3, 12]); c.lineCap = 'round'; c.beginPath();
    mapNodes.forEach(function (n, i) { if (!i) c.moveTo(n.x, n.y); else { const p = mapNodes[i - 1]; c.bezierCurveTo(p.x, p.y - 50, n.x, n.y + 50, n.x, n.y); } }); c.stroke(); c.restore();
    for (const n of mapNodes) {
      const open = unlocked(n.i), got = save.stars[n.i] || 0, cur = open && !got, th = THEMES[STAGES[n.i].th];
      const pr = cur ? 1 + Math.sin(GK.t * 4) * 0.06 : 1;
      c.save(); c.translate(n.x, n.y); c.scale(pr, pr);
      c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(0, 26, 30, 9, 0, 0, TAU); c.fill();
      const g = c.createRadialGradient(-8, -10, 4, 0, 0, 32); g.addColorStop(0, open ? GK.shade(th.g1, 0.3) : '#777'); g.addColorStop(1, open ? th.g2 : '#3a3a3a');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, 29, 0, TAU); c.fill(); c.strokeStyle = open ? '#ffe9a8' : '#555'; c.lineWidth = 3.5; c.stroke();
      if (open) { if (STAGES[n.i].boss) skull(c, 0, -1, 15); else GK.text(String(n.i + 1), 0, 0, { size: 26 }); }
      else { c.fillStyle = '#222'; c.fillRect(-9, -3, 18, 14); c.strokeStyle = '#222'; c.lineWidth = 3; c.beginPath(); c.arc(0, -4, 6, Math.PI, 0); c.stroke(); }
      c.restore();
      for (let i = 0; i < 3; i++) star(c, n.x + (i - 1) * 17, n.y + 42, 7, i < got ? '#ffd34d' : 'rgba(255,255,255,.22)');
      GK.text(C.stages[n.i], n.x, n.y - 44, { size: 14, color: open ? '#fff' : '#999' });
    }
    const by = GK.H - 74, bw = GK.W / 2 - 18;
    panel(c, 12, by, bw, 52, 14, '#4a7fd0', '#2a4a90'); GK.text('⭐ 天賦（' + (starsTotal() - starsSpent()) + '）', 12 + bw / 2, by + 26, { size: 17 });
    const eo = (save.stars[2] || 0) > 0; panel(c, GK.W / 2 + 6, by, bw, 52, 14, eo ? '#c0563a' : '#555', eo ? '#7a2f1f' : '#333'); GK.text(eo ? '♾ 無盡模式' : '🔒 無盡模式', GK.W / 2 + 6 + bw / 2, by + 26, { size: 17, color: eo ? '#fff' : '#aaa' });
  }
});

// ================= 場景：戰鬥 =================
function ringItems() {
  // 目前選到的塔位／塔，周圍那一圈按鈕
  const s = st.sel; if (!s) return [];
  const items = [];
  if (!s.tower) TOWERS.forEach(function (d, i) { items.push({ k: 'build', type: i, cost: d.lv[0].cost, name: C.towers[i].name, desc: C.towers[i].desc }); });
  else {
    const t = s.tower, d = TOWERS[t.type], cc = C.towers[t.type];
    if (!t.branch && t.lv < 3) items.push({ k: 'up', cost: d.lv[t.lv].cost, name: '升到 ' + (t.lv + 1) + ' 級', desc: cc.desc });
    if (!t.branch && t.lv === 3) { items.push({ k: 'a', cost: d.a.cost, name: cc.a.name, desc: cc.a.desc }); items.push({ k: 'b', cost: d.b.cost, name: cc.b.name, desc: cc.b.desc }); }
    if (t.branch && (t.ex || 0) < 10) items.push({ k: 'ex', cost: refineCost(t), name: '精煉 +' + ((t.ex || 0) + 1), desc: '這座塔的威力再 +12%' });
    items.push({ k: 'sell', cost: -sellValue(t), name: '賣掉', desc: '拿回 ' + sellValue(t) + ' 金幣' });
  }
  const n = items.length, R = 56, cx = GK.clamp(s.x, 76, GK.W - 76), cy = GK.clamp(s.y - 8, TOP + 82, GK.H - BOT - 84);
  items.forEach(function (it, i) { const a = -Math.PI / 2 + (n === 1 ? 0 : (i - (n - 1) / 2) * (n === 4 ? 1.57 : n === 3 ? 1.75 : 2.1)); it.x = cx + Math.cos(a) * R; it.y = cy + Math.sin(a) * R; });
  return items;
}
function pickRing(it) {
  const s = st.sel;
  if (it.k === 'build') { if (st.gold < it.cost) { GK.toast('金幣不夠（要 ' + it.cost + '）', '#ff9c9c'); return; } build(s, it.type); st.sel = null; tutor(2); }
  else if (it.k === 'sell') { sell(s.tower); st.sel = null; }
  else { if (st.gold < it.cost) { GK.toast('金幣不夠（要 ' + it.cost + '）', '#ff9c9c'); return; } upgrade(s.tower, it.k === 'up' ? null : it.k); if (it.k !== 'ex') st.sel = null; }
}
function s0y(sel) { const cy = GK.clamp(sel.y - 8, TOP + 82, GK.H - BOT - 84); return cy - 86 - 34 > TOP + 4 ? cy - 86 : cy + 128; }
function tutor(n) { if (st.index === 0 && !save.tut && st.tut < n) st.tut = n; }
function perkMenu() {
  st.wantPerk = false; const pool = PERKS.slice(), opts = [];
  while (opts.length < 3) opts.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  GK.menu({ title: '選一個強化', subtitle: '已經撐過 ' + st.wave + ' 波', buttons: opts.map(function (p, i) { return { text: p.name + '：' + p.desc, style: ['gold', 'blue', ''][i], onClick() {
    if (p.k === 'life') { st.lives += p.v; st.maxLives += p.v; } else if (p.k === 'cash') st.gold += p.v; else st.perk[p.k] = (st.perk[p.k] || 0) + p.v;
    st.perks.push(p.name); GK.hideMenu(); st.menu = false; } }; }) });
  st.menu = true;
}
function pauseMenu() {
  st.menu = true;
  GK.menu({ title: '暫停', subtitle: st.S.endless ? '無盡模式・第 ' + st.wave + ' 波' : C.stages[st.index] + '・第 ' + st.wave + ' / ' + st.waves + ' 波',
    buttons: [{ text: '繼續', onClick() { GK.hideMenu(); st.menu = false; } }, { text: '重新開始這一關', style: 'blue', onClick() { GK.go('play', { index: st.index }); } }, { text: '回地圖', style: 'gray', onClick() { GK.go('map'); } }] });
}
GK.scene('play', {
  enter(arg) { arg = arg || { index: st ? st.index : 0 }; startStage(arg.index == null ? 0 : arg.index); st.tut = st.index === 0 && !save.tut ? 1 : 0; GK.music(true); },
  exit() { GK.music(false); },
  update(dt0) {
    if (!st || st.menu) return;
    const p = GK.pointer;
    if (p.pressed) this.tap(p);
    if (st.wantPerk && !st.foes.length) { perkMenu(); return; }
    const n = st.speed; for (let i = 0; i < n; i++) { if (st.done) break; step(dt0); }
  },
  tap(p) {
    // 上方：加速、暫停
    if (p.y < TOP) { if (p.x > GK.W - 50) pauseMenu(); else if (p.x > GK.W - 100) { st.speed = st.speed === 1 ? 2 : 1; GK.sfx('click'); } return; }
    // 下方：技能和下一波
    if (p.y > GK.H - BOT) {
      const bw = 64;
      for (let i = 0; i < 3; i++) if (p.x > 10 + i * (bw + 8) && p.x < 10 + i * (bw + 8) + bw) {
        if (st.cds[i] > 0) { GK.toast('還要等 ' + Math.ceil(st.cds[i]) + ' 秒', '#ff9c9c'); return; }
        if (i === 2) cast(2); else { st.aim = st.aim === i ? -1 : i; st.sel = null; } GK.sfx('click'); return;
      }
      if (p.x > GK.W - 108 && (st.next > 0 || !st.started)) { sendWave(); tutor(3); }
      return;
    }
    // 瞄準中的技能
    if (st.aim >= 0) { cast(st.aim, { x: p.x, y: p.y }); return; }
    // 一圈按鈕
    if (st.sel) { const items = ringItems(); for (const it of items) if (Math.hypot(p.x - it.x, p.y - it.y) < 27) { pickRing(it); return; } st.sel = null; }
    // 塔位
    let best = null, bd = 30; for (const s of st.slots) { const dd = Math.hypot(p.x - s.x, p.y - (s.y - (s.tower ? 12 : 0))); if (dd < bd) { bd = dd; best = s; } }
    if (best) { st.sel = best; GK.sfx('click'); }
  },
  draw(c) {
    if (!st) return;
    c.drawImage(terrain, 0, 0, GK.W, GK.H);
    if (st.frostT > 0) { c.fillStyle = 'rgba(170,225,255,' + Math.min(0.22, st.frostT * 0.1) + ')'; c.fillRect(0, 0, GK.W, GK.H); }
    // 入口和城門
    for (const p of st.paths) { const a = p.pts[0]; c.fillStyle = '#1a1420'; c.beginPath(); c.ellipse(a.x, TOP + 6, 30, 16, 0, 0, TAU); c.fill(); c.strokeStyle = '#5a4a5a'; c.lineWidth = 4; c.stroke(); }
    const end = st.paths[0].pts[st.paths[0].pts.length - 1], gy = GK.H - BOT - 4;
    { c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(end.x, gy + 4, 52, 12, 0, 0, TAU); c.fill(); const g = c.createLinearGradient(end.x - 46, 0, end.x + 46, 0); g.addColorStop(0, '#b9b2c4'); g.addColorStop(1, '#6f6880'); c.fillStyle = g; c.fillRect(end.x - 46, gy - 44, 92, 48); c.fillStyle = '#8d86a0'; for (let i = 0; i < 5; i++) c.fillRect(end.x - 46 + i * 20.5, gy - 54, 12, 12); c.fillStyle = '#3a2a1a'; c.beginPath(); c.moveTo(end.x - 15, gy + 4); c.lineTo(end.x - 15, gy - 20); c.quadraticCurveTo(end.x, gy - 36, end.x + 15, gy - 20); c.lineTo(end.x + 15, gy + 4); c.closePath(); c.fill(); flag(c, end.x - 36, gy - 54, '#4a7fd0', st.time); flag(c, end.x + 36, gy - 54, '#4a7fd0', st.time + 1); }
    // 選取中的塔：射程圈
    if (st.sel && st.sel.tower) { const t = st.sel.tower, rg = rangeOf(t); c.fillStyle = 'rgba(255,255,255,.12)'; c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.5; c.beginPath(); c.arc(t.x, t.y, rg, 0, TAU); c.fill(); c.stroke(); if (t.rally) { c.fillStyle = '#5ab4ff'; c.beginPath(); c.arc(t.rally.x, t.rally.y, 5, 0, TAU); c.fill(); } }
    // 依照上下位置排序畫（下面的蓋住上面的）
    const list = [];
    for (const s of st.slots) if (s.tower) list.push({ y: s.y + 6, k: 0, o: s.tower }); else drawSlot(c, s, st.sel === s);
    for (const f of st.foes) if (!f.dead) list.push({ y: f.y + (f.b.fly ? 400 : 0), k: 1, o: f });
    for (const s of st.soldiers) list.push({ y: s.y, k: 2, o: s });
    list.sort(function (a, b) { return a.y - b.y; });
    for (const e of list) { if (e.k === 0) drawTower(c, e.o); else if (e.k === 1) drawFoe(c, e.o); else drawSoldier(c, e.o); }
    // 子彈
    for (const s of st.shots) {
      if (s.k === 0) { const a = Math.atan2(s.ty - s.sy, s.tx - s.sx); c.strokeStyle = '#f3e7c8'; c.lineWidth = 2; c.beginPath(); c.moveTo(s.x - Math.cos(a) * 9, s.y - Math.sin(a) * 9); c.lineTo(s.x, s.y); c.stroke(); c.fillStyle = '#ddd'; c.beginPath(); c.arc(s.x, s.y, 1.8, 0, TAU); c.fill(); }
      else if (s.k === 1) { const r = Math.min(1, s.t / s.dur); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(s.sx + (s.tx - s.sx) * r, s.sy + (s.ty - s.sy) * r + 20, 5, 2.5, 0, 0, TAU); c.fill(); c.fillStyle = '#26262c'; c.beginPath(); c.arc(s.x, s.y, 5, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.arc(s.x - 1.5, s.y - 1.5, 1.5, 0, TAU); c.fill(); }
      else { const col = s.tower.branch === 'b' ? '#8fe3ff' : '#d9a8ff'; c.globalAlpha = 0.35; c.fillStyle = col; c.beginPath(); c.arc(s.x, s.y, 10, 0, TAU); c.fill(); c.globalAlpha = 1; c.beginPath(); c.arc(s.x, s.y, 5, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(s.x, s.y, 2.2, 0, TAU); c.fill(); }
    }
    // 特效
    for (const e of st.fxs) {
      if (e.k === 'boom') { const r = e.t / 0.45, col = e.c || '#ffb347'; c.globalAlpha = 1 - r; c.fillStyle = col; c.beginPath(); c.arc(e.x, e.y, e.r * (0.35 + r * 0.65), 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(e.x, e.y, e.r * (0.5 + r * 0.6), 0, TAU); c.stroke(); c.globalAlpha = 1; }
      else if (e.k === 'spark') { const r = e.t / 0.45; c.globalAlpha = 1 - r; c.strokeStyle = e.c; c.lineWidth = 2; for (let i = 0; i < 5; i++) { const a = i * 1.26; c.beginPath(); c.moveTo(e.x + Math.cos(a) * 3, e.y + Math.sin(a) * 3); c.lineTo(e.x + Math.cos(a) * (6 + r * 9), e.y + Math.sin(a) * (6 + r * 9)); c.stroke(); } c.globalAlpha = 1; }
      else if (e.k === 'ring') { const r = e.t / 0.45; c.globalAlpha = 1 - r; c.strokeStyle = e.c; c.lineWidth = 4; c.beginPath(); c.arc(e.x, e.y, e.r * r, 0, TAU); c.stroke(); c.globalAlpha = 1; }
      else if (e.k === 'heal') { c.globalAlpha = 1 - e.t / 0.45; GK.text('+', e.x, e.y - e.t * 30, { size: 16, color: '#7dffb0' }); c.globalAlpha = 1; }
      else if (e.k === 'bolt') { c.save(); c.globalAlpha = 1 - e.t / 0.22; c.strokeStyle = e.c || '#fff7a8'; c.shadowColor = e.c || '#ffe14d'; c.shadowBlur = 12; c.lineWidth = 3; c.beginPath(); e.pts.forEach(function (q, i) { if (!i) c.moveTo(q.x, q.y); else { const p = e.pts[i - 1]; for (let k = 1; k <= 4; k++) { const tt = k / 4; c.lineTo(p.x + (q.x - p.x) * tt + (k < 4 ? (Math.random() - 0.5) * 14 : 0), p.y + (q.y - p.y) * tt + (k < 4 ? (Math.random() - 0.5) * 14 : 0)); } } }); c.stroke(); c.restore(); }
      else if (e.k === 'coin') { const r = e.t / 0.8; coin(c, e.x, e.y - 18 - r * 26, 6); c.globalAlpha = 1 - r * r; GK.text('+' + e.g, e.x + 16, e.y - 18 - r * 26, { size: 13, color: '#ffd34d' }); c.globalAlpha = 1; }
      else if (e.k === 'meteor' && e.t >= 0 && e.t < 0.5) { const r = e.t / 0.5, mx = e.x + (1 - r) * 120, my = e.y - (1 - r) * 420; c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(e.x, e.y, 20 * r + 6, 8 * r + 3, 0, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,170,60,.7)'; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(mx + 34, my - 120); c.lineTo(mx, my); c.stroke(); const g = c.createRadialGradient(mx, my, 2, mx, my, 15); g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, '#ff8a3d'); g.addColorStop(1, '#8a2a10'); c.fillStyle = g; c.beginPath(); c.arc(mx, my, 14, 0, TAU); c.fill(); }
    }
    this.hud(c);
  },
  hud(c) {
    const W = GK.W, H = GK.H;
    // ---- 上方資訊列 ----
    const tg = c.createLinearGradient(0, 0, 0, TOP); tg.addColorStop(0, 'rgba(12,18,34,.92)'); tg.addColorStop(1, 'rgba(12,18,34,.62)'); c.fillStyle = tg; c.fillRect(0, 0, W, TOP);
    c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(0, TOP - 1, W, 1);
    const cy = TOP / 2 + 3;
    heart(c, 22, cy, 9); GK.text(String(st.lives), 38, cy + 1, { size: 19, align: 'left', color: st.lives <= 5 ? '#ff7a7a' : '#fff' });
    coin(c, 92, cy, 10); GK.text(String(Math.floor(st.gold)), 108, cy + 1, { size: 19, align: 'left', color: '#ffe9a8' });
    skull(c, 180, cy, 9); GK.text(st.S.endless ? String(st.wave) : st.wave + '/' + st.waves, 196, cy + 1, { size: 17, align: 'left' });
    panel(c, W - 96, cy - 17, 40, 34, 10, st.speed === 2 ? '#e0a020' : '#4a5670', st.speed === 2 ? '#a06a10' : '#2a3246'); GK.text(st.speed === 2 ? '▶▶' : '▶', W - 76, cy, { size: 14 });
    panel(c, W - 50, cy - 17, 40, 34, 10, '#4a5670', '#2a3246'); c.fillStyle = '#fff'; c.fillRect(W - 36, cy - 8, 4.5, 16); c.fillRect(W - 28, cy - 8, 4.5, 16);
    // ---- 下方：技能 ----
    const bg2 = c.createLinearGradient(0, H - BOT, 0, H); bg2.addColorStop(0, 'rgba(12,18,34,.6)'); bg2.addColorStop(1, 'rgba(12,18,34,.95)'); c.fillStyle = bg2; c.fillRect(0, H - BOT, W, BOT);
    c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(0, H - BOT, W, 1);
    const bw = 64, by = H - BOT + 10;
    for (let i = 0; i < 3; i++) {
      const x = 10 + i * (bw + 8), ready = st.cds[i] <= 0, on = st.aim === i;
      panel(c, x, by, bw, 60, 14, on ? '#ffe9a8' : ready ? '#4a5a8a' : '#2e3446', on ? '#e0a020' : ready ? '#26305a' : '#1c2030', on ? '#fff' : ready ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.15)');
      c.save(); if (!ready) c.globalAlpha = 0.35; spellIcon(c, i, x + bw / 2, by + 24, 19); c.restore();
      GK.text(C.spells[i].name.slice(0, 4), x + bw / 2, by + 50, { size: 11, color: ready ? '#fff' : '#889' });
      if (!ready) { c.fillStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.moveTo(x + bw / 2, by + 26); c.arc(x + bw / 2, by + 26, 22, -Math.PI / 2, -Math.PI / 2 + TAU * (st.cds[i] / spellCd(i))); c.closePath(); c.fill(); GK.text(String(Math.ceil(st.cds[i])), x + bw / 2, by + 26, { size: 18 }); }
    }
    // ---- 下一波 ----
    const nx = W - 104, canCall = st.next > 0 || !st.started;
    if (canCall && !st.done) {
      const pulse = 1 + Math.sin(st.time * 5) * 0.03;
      c.save(); c.translate(nx + 47, by + 30); c.scale(pulse, pulse); panel(c, -47, -30, 94, 60, 14, '#e0563a', '#8a2a1a', '#ffd0b0'); c.restore();
      GK.text(st.started ? '下一波' : '開始！', nx + 47, by + 18, { size: 16 });
      if (st.started) { GK.text(Math.ceil(st.next) + ' 秒', nx + 47, by + 40, { size: 13, color: '#ffe9a8' }); }
      else GK.text('先蓋塔再按', nx + 47, by + 40, { size: 11, color: '#ffe9a8' });
      // 下一波會來什麼
      const gs = st.preview || (st.preview = waveGroups(st.wave + 1)); const ids = []; gs.forEach(function (g) { if (ids.indexOf(g.id) < 0) ids.push(g.id); });
      const px0 = nx - 14 - ids.length * 30;
      if (px0 > 10 + 3 * (bw + 8)) ids.forEach(function (id, i) { const x = px0 + i * 30 + 14; c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(x, by + 30, 14, 0, TAU); c.fill(); miniFoe(c, id, x, by + 33, 8); });
    } else if (!st.done) { GK.text(st.spawns.length ? '敵人進攻中…' : '清掉剩下的敵人', nx + 47, by + 30, { size: 13, color: '#cfd6e6' }); }
    // ---- 一圈按鈕 ----
    if (st.sel) {
      const items = ringItems();
      for (const it of items) {
        const ok = it.cost < 0 || st.gold >= it.cost;
        c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(it.x, it.y + 3, 27, 0, TAU); c.fill();
        const g = c.createRadialGradient(it.x - 6, it.y - 8, 3, it.x, it.y, 27); g.addColorStop(0, it.k === 'sell' ? '#ff9a8a' : ok ? '#fff6d8' : '#aaa'); g.addColorStop(1, it.k === 'sell' ? '#b0362a' : ok ? '#d9b660' : '#666');
        c.fillStyle = g; c.beginPath(); c.arc(it.x, it.y, 26, 0, TAU); c.fill(); c.strokeStyle = ok ? '#fff' : '#888'; c.lineWidth = 2.5; c.stroke();
        c.save(); c.translate(it.x, it.y + 9); c.scale(0.62, 0.62); if (!ok) c.globalAlpha = 0.5;
        if (it.k === 'build') drawTowerArt(c, it.type, 1, null, -0.6, 0, st.time);
        else if (it.k === 'up') drawTowerArt(c, st.sel.tower.type, st.sel.tower.lv + 1, null, -0.6, 0, st.time);
        else if (it.k === 'a' || it.k === 'b') drawTowerArt(c, st.sel.tower.type, 3, it.k, -0.6, 0, st.time);
        else if (it.k === 'ex') { c.scale(1.6, 1.6); star(c, 0, -14, 13, '#ffd34d'); GK.text('+', 0, -14, { size: 16, color: '#7a4a00', stroke: false }); }
        c.restore();
        if (it.k === 'sell') { coin(c, it.x, it.y - 3, 10); }
        panel(c, it.x - 22, it.y + 17, 44, 17, 8, 'rgba(10,14,26,.92)', 'rgba(10,14,26,.92)', ok ? '#ffd34d' : '#a55');
        GK.text(it.cost < 0 ? '+' + (-it.cost) : String(it.cost), it.x, it.y + 26, { size: 12, color: ok ? '#ffe9a8' : '#ff9c9c' });
      }
      // 說明
      const s = st.sel, info = s.tower ? towerName(s.tower) + (s.tower.branch ? '' : ' ' + s.tower.lv + ' 級') : '選一種塔來蓋';
      const tip = this.hot(items) || (s.tower ? (s.tower.branch ? C.towers[s.tower.type][s.tower.branch].desc : C.towers[s.tower.type].desc) : '');
      const py = s.y < H * 0.42 ? H - BOT - 54 : TOP + 6;
      panel(c, 10, py, W - 20, tip ? 44 : 26, 10, 'rgba(10,14,26,.88)', 'rgba(10,14,26,.88)');
      GK.text(info, W / 2, py + 13, { size: 14, color: '#ffe9a8' }); if (tip) GK.text(tip, W / 2, py + 32, { size: 12, color: '#dfe6f5' });
    }
    // ---- 瞄準提示 ----
    if (st.aim >= 0) { panel(c, 10, TOP + 6, W - 20, 28, 10, 'rgba(120,40,20,.9)', 'rgba(80,20,10,.9)'); GK.text(C.spells[st.aim].name + '：' + C.spells[st.aim].desc + '（再按一次取消）', W / 2, TOP + 20, { size: 12 }); const p = GK.pointer; c.strokeStyle = 'rgba(255,200,120,.8)'; c.lineWidth = 2; c.setLineDash([6, 6]); c.beginPath(); c.arc(p.x, p.y, st.aim === 0 ? 62 : 26, 0, TAU); c.stroke(); c.setLineDash([]); }
    // ---- 橫幅 ----
    if (st.banner) { const a = Math.min(1, st.banner.t * 2, (2.2 - st.banner.t) * 4); c.globalAlpha = Math.max(0, a); c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, H * 0.3 - 24, W, 48); GK.text(st.banner.text, W / 2, H * 0.3, { size: 24, color: st.banner.color }); c.globalAlpha = 1; }
    if (st.bossIntro > 0) {
      const a = Math.min(1, st.bossIntro * 2, (2.6 - st.bossIntro) * 4), cfg = foeCfg(st.bossId); c.globalAlpha = Math.max(0, a);
      c.fillStyle = 'rgba(40,0,0,.78)'; c.fillRect(0, H * 0.3 - 62, W, 124); c.fillStyle = '#ff4d4d'; c.fillRect(0, H * 0.3 - 62, W, 3); c.fillRect(0, H * 0.3 + 59, W, 3);
      const art = GK.img('boss_' + st.bossId); if (art) c.drawImage(art, 18, H * 0.3 - 52, 104, 104); else { st.time += 0; miniFoe(c, st.bossId, 70, H * 0.3 + 14, 34); }
      GK.text('魔王來襲', W * 0.64, H * 0.3 - 30, { size: 15, color: '#ffb0b0' }); GK.text(cfg.name, W * 0.64, H * 0.3 - 2, { size: 26, color: '#fff' }); GK.text(cfg.desc, W * 0.64, H * 0.3 + 30, { size: 13, color: '#ffd9d9' });
      c.globalAlpha = 1;
    }
    // ---- 新手提示 ----
    if (st.tut === 1 && !st.sel) { const s = st.slots[1]; this.tip(c, s.x, s.y - 14, '點這個空位蓋塔'); }
    else if (st.tut === 1) this.tip(c, GK.W / 2, s0y(st.sel), '選一種塔（先蓋弓箭塔）');
    else if (st.tut === 2) this.tip(c, W - 56, H - BOT - 14, '蓋好了就按「開始！」');
    else if (st.tut === 3 && st.time > 8) { this.tip(c, 10 + 32, H - BOT - 14, '危急時點技能'); if (st.time > 16) { st.tut = 0; save.tut = 1; persist(); } }
    // ---- 快沒命了 ----
    if (st.lives <= 5 && !st.done) { const g = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.7); g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, 'rgba(255,0,0,' + (0.18 + Math.sin(st.time * 5) * 0.08) + ')'); c.fillStyle = g; c.fillRect(0, 0, W, H); }
  },
  hot(items) { const p = GK.pointer; for (const it of items) if (Math.hypot(p.x - it.x, p.y - it.y) < 30) return it.name + '：' + it.desc; return items.length && items[0].k === 'build' ? '' : ''; },
  tip(c, x, y, text) {
    const w = text.length * 14 + 22, bx = GK.clamp(x - w / 2, 8, GK.W - w - 8), by = y - 34 + Math.sin(GK.t * 5) * 3;
    panel(c, bx, by, w, 28, 10, '#ffe9a8', '#e0b040', '#fff'); GK.text(text, bx + w / 2, by + 14, { size: 13, color: '#3a2a00', stroke: false });
    c.fillStyle = '#e0b040'; c.beginPath(); c.moveTo(x - 7, by + 27); c.lineTo(x + 7, by + 27); c.lineTo(x, by + 37); c.closePath(); c.fill();
  }
});

// ================= 場景：結算 =================
GK.scene('result', {
  enter() {
    const win = st.win, i = st.index, last = i === STAGES.length - 1;
    if (st.S.endless) {
      GK.menu({ title: '防線失守', subtitle: '無盡模式撐到第 ' + st.wave + ' 波', lines: [st.record ? '🏆 新紀錄！' : '最高紀錄：第 ' + (save.endless || 0) + ' 波', '擊倒 ' + st.kills + ' 個敵人', st.perks.length ? '強化：' + st.perks.join('、') : ''].filter(Boolean),
        buttons: [{ text: '再挑戰一次', onClick() { GK.go('play', { index: -1 }); } }, { text: '回地圖', style: 'gray', onClick() { GK.go('map'); } }] });
    } else if (win) {
      GK.burst(GK.W / 2, GK.H / 3, { count: 80, colors: ['#ffd34d', '#ff5aa5', '#5ab4ff', '#7dffb0'], speed: 340, life: 1.2 });
      GK.menu({ title: last ? '王國得救了！' : '守住了！', subtitle: '★'.repeat(st.stars) + '☆'.repeat(3 - st.stars),
        lines: [C.stages[i] + ' 過關', '剩下生命 ' + st.lives + ' / ' + st.maxLives, '擊倒 ' + st.kills + ' 個敵人', st.stars < 3 ? '一個都不放過就能拿 3 星' : '完美防守！', i === 2 ? '♾ 無盡模式開放了' : ''].filter(Boolean),
        buttons: (last ? [] : [{ text: '下一關', onClick() { GK.go('play', { index: i + 1 }); } }]).concat([{ text: '回地圖（花星星點天賦）', style: 'blue', onClick() { GK.go('map'); } }, { text: '再玩一次', style: 'gray', onClick() { GK.go('play', { index: i }); } }]) });
    } else {
      GK.menu({ title: '城門被攻破', subtitle: C.stages[i] + '・撐到第 ' + st.wave + ' / ' + st.waves + ' 波',
        lines: [aidOf(i) ? '🤝 王國派出援助：下次挑戰這一關，敵人血量 -' + aidOf(i) * 15 + '%' : '', '小提示：', '・' + C.towers[3].name + '的士兵可以把敵人擋在塔的射程裡', '・有護甲的用' + C.towers[2].name + '打，會飛的用' + C.towers[0].name, '・升級一座塔通常比多蓋一座划算', '・回地圖點天賦會永久變強'].filter(Boolean),
        buttons: [{ text: '再試一次', onClick() { GK.go('play', { index: i }); } }, { text: '回地圖', style: 'gray', onClick() { GK.go('map'); } }] });
    }
  },
  draw(c) { if (terrain) { c.drawImage(terrain, 0, 0, GK.W, GK.H); c.fillStyle = st && st.win ? 'rgba(20,40,20,.6)' : 'rgba(50,8,8,.65)'; c.fillRect(0, 0, GK.W, GK.H); } else bgDraw(c, '#203040', '#0a1018'); }
});
GK.go('title');
})();
