/* 第一人稱射擊（完整版，毀滅戰士風格）：像素材質的 3D 迷宮、會開的門和鑰匙卡、六個關卡、五把槍、
 * 六種敵人（最後有魔王）、爆炸油桶、毒液地板、自動地圖、關卡結算。畫面全部用程式畫，AI 只負責改名稱和故事。 */
(function () {
'use strict';
const C = GK.config({
  title: '地獄突擊', subtitle: '一個人殺穿整個地獄', story: '火星基地的傳送門被打開了，惡魔湧進每一條走廊。你是唯一活下來的陸戰隊員。',
  hero: { name: '陸戰隊員' },
  weapons: [
    { id: 'pistol', name: '手槍', desc: '子彈用不完' },
    { id: 'shotgun', name: '霰彈槍', desc: '近距離一槍七發' },
    { id: 'chaingun', name: '機槍', desc: '按住連射' },
    { id: 'rocket', name: '火箭筒', desc: '範圍爆炸，別打太近' },
    { id: 'plasma', name: '電漿槍', desc: '高速能量彈' }
  ],
  enemies: [
    { id: 'trooper', name: '殭屍士兵', desc: '會用步槍射你' },
    { id: 'imp', name: '小惡魔', desc: '會丟火球' },
    { id: 'demon', name: '惡魔犬', desc: '衝過來咬人，血很厚' },
    { id: 'specter', name: '幽魂', desc: '幾乎看不見的惡魔犬' },
    { id: 'knight', name: '地獄騎士', desc: '丟綠色火球，非常耐打' }
  ],
  boss: { id: 'cyber', name: '機械魔王', desc: '會連發火箭' },
  items: {
    stim: { name: '小藥包' }, medkit: { name: '醫療箱' }, armor: { name: '防彈衣' }, mega: { name: '靈魂球' },
    bullets: { name: '子彈' }, shells: { name: '霰彈' }, rockets: { name: '火箭彈' }, cells: { name: '能量電池' },
    red: { name: '紅色鑰匙卡' }, blue: { name: '藍色鑰匙卡' }
  },
  levels: ['登陸基地', '廢棄研究所', '毒液處理廠', '地獄之門', '血肉神殿', '魔王巢穴']
}, ['weapons', 'enemies', 'levels']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2;
function rng(seed) { let s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function rr(a, b) { return a + Math.random() * (b - a); }

// ================= 數值（固定在程式裡） =================
const WEAP = [
  { ammo: null, rate: 2.6, dmg: [8, 15], pellets: 1, spread: 0.015 },
  { ammo: 'shells', rate: 1.15, dmg: [6, 11], pellets: 7, spread: 0.085 },
  { ammo: 'bullets', rate: 9, dmg: [7, 12], pellets: 1, spread: 0.03 },
  { ammo: 'rockets', rate: 1.35, dmg: [70, 100], proj: 'rocket', speed: 13, splash: 110, rad: 2.6 },
  { ammo: 'cells', rate: 11, dmg: [15, 24], proj: 'pplasma', speed: 22 }
];
const AMMOMAX = { bullets: 200, shells: 50, rockets: 50, cells: 300 };
const AMMOGET = { bullets: 20, shells: 8, rockets: 3, cells: 40 };
const FOE = {
  trooper: { hp: 30, sp: 1.7, rad: 0.3, atk: 'hit', dmg: [5, 12], cd: [1.1, 2.2], range: 15, pain: 0.75, h: 0.8, drop: 'bullets' },
  imp: { hp: 70, sp: 2.0, rad: 0.32, atk: 'fire', dmg: [9, 17], ps: 7.5, cd: [1.3, 2.4], range: 17, pain: 0.6, h: 0.8 },
  demon: { hp: 160, sp: 3.1, rad: 0.38, atk: 'bite', dmg: [10, 20], cd: [0.75, 1.0], range: 1.15, pain: 0.45, h: 0.72 },
  specter: { hp: 160, sp: 3.1, rad: 0.38, atk: 'bite', dmg: [10, 20], cd: [0.75, 1.0], range: 1.15, pain: 0.45, h: 0.72, ghost: true },
  knight: { hp: 420, sp: 1.7, rad: 0.42, atk: 'plasma', dmg: [16, 28], ps: 9, cd: [1.5, 2.6], range: 18, pain: 0.22, h: 0.95 },
  cyber: { hp: 2000, sp: 1.6, rad: 0.7, atk: 'rocket', dmg: [22, 36], ps: 10, cd: [1.9, 2.9], burst: 3, range: 30, pain: 0.03, h: 1.0, boss: true }
};
const FOE_IDS = ['trooper', 'imp', 'demon', 'specter', 'knight'];
function foeCfg(id) { const i = FOE_IDS.indexOf(id); return i >= 0 ? C.enemies[i] : C.boss; }
const SKILLS = [{ name: '輕鬆', hp: 0.7, dmg: 0.6 }, { name: '普通', hp: 1, dmg: 1 }, { name: '硬派', hp: 1.3, dmg: 1.4 }];
// 關卡：rooms 房間數、keys 鑰匙卡、pool 會出現的敵人（權重）、foes 敵人數、weapon 這關撿得到的槍
const LEVELS = [
  { th: 'base', rooms: 9, keys: 1, pool: [['trooper', 6], ['imp', 3]], foes: 15, weapon: 1, barrels: 5, seed: 11 },
  { th: 'lab', rooms: 11, keys: 1, pool: [['trooper', 4], ['imp', 4], ['demon', 2]], foes: 21, weapon: 2, barrels: 5, seed: 23 },
  { th: 'toxic', rooms: 12, keys: 2, pool: [['trooper', 3], ['imp', 4], ['demon', 3], ['specter', 1]], foes: 25, weapon: 3, barrels: 7, haz: 1, seed: 37 },
  { th: 'stone', rooms: 13, keys: 2, pool: [['trooper', 2], ['imp', 4], ['demon', 3], ['specter', 2], ['knight', 1]], foes: 29, weapon: 4, barrels: 5, seed: 41 },
  { th: 'flesh', rooms: 14, keys: 2, pool: [['trooper', 2], ['imp', 4], ['demon', 3], ['specter', 3], ['knight', 2]], foes: 33, weapon: -1, barrels: 6, haz: 2, seed: 53 },
  { th: 'hell', rooms: 9, keys: 1, pool: [['imp', 5], ['demon', 2], ['knight', 1], ['specter', 1]], foes: 12, weapon: -1, barrels: 4, haz: 2, boss: true, seed: 67 }
];

// ================= 材質（64×64，程式畫） =================
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function mk(w, h, draw, seed) {
  const cv = canvas(w, h), c = cv.getContext('2d'); draw(c, w, h, rng(seed || 7));
  const d = c.getImageData(0, 0, w, h); return { w: w, h: h, px: new Uint32Array(d.data.buffer), cv: cv };
}
function grain(c, w, h, amt, r) { const d = c.getImageData(0, 0, w, h), p = d.data; for (let i = 0; i < p.length; i += 4) { if (!p[i + 3]) continue; const n = (r() - 0.5) * amt; p[i] += n; p[i + 1] += n; p[i + 2] += n; } c.putImageData(d, 0, 0); }
function sh(col, p) { return GK.shade(col, p); }
function bevel(c, x, y, w, h, col, d) { c.fillStyle = col; c.fillRect(x, y, w, h); c.fillStyle = sh(col, 0.28); c.fillRect(x, y, w, d); c.fillRect(x, y, d, h); c.fillStyle = sh(col, -0.42); c.fillRect(x, y + h - d, w, d); c.fillRect(x + w - d, y, d, h); }
const PAINT = {
  panel: function (base) { return function (c, w, h, r) { c.fillStyle = sh(base, -0.55); c.fillRect(0, 0, w, h); for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { bevel(c, i * 32 + 1, j * 32 + 1, 30, 30, sh(base, (r() - 0.5) * 0.12), 2); c.fillStyle = sh(base, -0.45); [[5, 5], [25, 5], [5, 25], [25, 25]].forEach(function (q) { c.fillRect(i * 32 + q[0], j * 32 + q[1], 2, 2); }); } c.fillStyle = sh(base, -0.3); c.fillRect(8, 14, 16, 2); c.fillRect(40, 46, 16, 2); grain(c, w, h, 22, r); }; },
  tech: function (base, glow) { return function (c, w, h, r) { bevel(c, 0, 0, 64, 64, base, 2); c.fillStyle = '#111'; c.fillRect(8, 10, 48, 26); c.fillStyle = sh(glow, -0.6); c.fillRect(10, 12, 44, 22); c.fillStyle = glow; for (let i = 0; i < 5; i++) c.fillRect(13, 15 + i * 4, 6 + Math.floor(r() * 30), 2); for (let i = 0; i < 6; i++) { c.fillStyle = ['#ff4a3a', '#4aff6a', '#ffd34a'][Math.floor(r() * 3)]; c.fillRect(10 + i * 8, 44, 4, 4); } c.fillStyle = sh(base, -0.4); c.fillRect(6, 54, 52, 3); grain(c, w, h, 16, r); }; },
  brick: function (base, mortar) { return function (c, w, h, r) { c.fillStyle = mortar; c.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) { const ox = (y % 2) * 8; c.fillStyle = sh(base, (r() - 0.5) * 0.3); c.fillRect(x * 16 + ox + 1, y * 8 + 1, 14, 6); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x * 16 + ox + 1, y * 8 + 1, 14, 1); } grain(c, w, h, 26, r); }; },
  stone: function (base) { return function (c, w, h, r) { c.fillStyle = sh(base, -0.6); c.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) { let x = -Math.floor(r() * 12); while (x < 64) { const bw = 14 + Math.floor(r() * 18); bevel(c, x + 1, y * 16 + 1, bw - 2, 14, sh(base, (r() - 0.5) * 0.35), 2); x += bw; } } c.strokeStyle = sh(base, -0.5); c.lineWidth = 1; for (let i = 0; i < 4; i++) { c.beginPath(); let x = r() * 64, y = r() * 64; c.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 10; y += r() * 6; c.lineTo(x, y); } c.stroke(); } grain(c, w, h, 30, r); }; },
  tiles: function (base, grout) { return function (c, w, h, r) { c.fillStyle = grout; c.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = sh(base, (r() - 0.5) * 0.1); c.fillRect(x * 16 + 1, y * 16 + 1, 14, 14); c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(x * 16 + 2, y * 16 + 2, 5, 1); } c.fillStyle = 'rgba(80,60,40,.25)'; for (let i = 0; i < 3; i++) c.fillRect(Math.floor(r() * 56), 40 + Math.floor(r() * 20), 6, 3 + Math.floor(r() * 10)); grain(c, w, h, 12, r); }; },
  flesh: function (base) { return function (c, w, h, r) { c.fillStyle = base; c.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { c.fillStyle = sh(base, (r() - 0.5) * 0.6); c.beginPath(); c.ellipse(r() * 64, r() * 64, 3 + r() * 10, 2 + r() * 6, r() * 3, 0, TAU); c.fill(); } c.strokeStyle = sh(base, -0.55); c.lineWidth = 1.5; for (let i = 0; i < 6; i++) { c.beginPath(); let x = r() * 64, y = 0; c.moveTo(x, y); while (y < 64) { x += (r() - 0.5) * 8; y += 4 + r() * 4; c.lineTo(x, y); } c.stroke(); } if (r() < 0.9) { c.fillStyle = '#f2e6c8'; c.beginPath(); c.ellipse(32, 30, 6, 5, 0, 0, TAU); c.fill(); c.fillStyle = '#c33'; c.beginPath(); c.arc(32, 30, 3, 0, TAU); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(32, 30, 1.4, 0, TAU); c.fill(); } grain(c, w, h, 28, r); }; },
  marble: function (base, vein) { return function (c, w, h, r) { c.fillStyle = base; c.fillRect(0, 0, w, h); c.strokeStyle = vein; for (let i = 0; i < 7; i++) { c.globalAlpha = 0.3 + r() * 0.4; c.lineWidth = 0.6 + r() * 1.2; c.beginPath(); let x = r() * 64, y = r() * 64; c.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; c.lineTo(x, y); } c.stroke(); } c.globalAlpha = 1; c.strokeStyle = sh(base, -0.5); c.lineWidth = 2; c.strokeRect(1, 1, 62, 62); c.strokeStyle = sh(base, 0.3); c.lineWidth = 1; c.strokeRect(3, 3, 58, 58); grain(c, w, h, 16, r); }; },
  pipes: function (base) { return function (c, w, h, r) { c.fillStyle = sh(base, -0.6); c.fillRect(0, 0, w, h); [4, 22, 40, 52].forEach(function (x, i) { const pw = i === 1 ? 14 : 9, g = c.createLinearGradient(x, 0, x + pw, 0); g.addColorStop(0, sh(base, -0.3)); g.addColorStop(0.4, sh(base, 0.35)); g.addColorStop(1, sh(base, -0.5)); c.fillStyle = g; c.fillRect(x, 0, pw, 64); c.fillStyle = sh(base, -0.55); for (let y = 6 + i * 7; y < 64; y += 22) c.fillRect(x - 1, y, pw + 2, 4); }); c.fillStyle = 'rgba(90,200,60,.5)'; c.fillRect(24, 40, 2, 24); grain(c, w, h, 22, r); }; },
  skulls: function (base) { return function (c, w, h, r) { PAINT.stone(base)(c, w, h, r); for (let i = 0; i < 2; i++) { const x = 16 + i * 32, y = 22 + (i % 2) * 14; c.fillStyle = '#d8cfb8'; c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill(); c.fillRect(x - 5, y + 4, 10, 6); c.fillStyle = '#1a1210'; c.beginPath(); c.arc(x - 3, y, 2.5, 0, TAU); c.arc(x + 3, y, 2.5, 0, TAU); c.fill(); c.fillRect(x - 1, y + 4, 2, 3); } grain(c, w, h, 18, r); }; },
  // 地板／天花板
  ftile: function (base, grout) { return function (c, w, h, r) { c.fillStyle = grout; c.fillRect(0, 0, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) bevel(c, x * 32 + 1, y * 32 + 1, 30, 30, sh(base, (r() - 0.5) * 0.15), 1); grain(c, w, h, 20, r); }; },
  grate: function (base) { return function (c, w, h, r) { c.fillStyle = sh(base, -0.65); c.fillRect(0, 0, w, h); c.fillStyle = base; for (let i = 0; i < 64; i += 8) { c.fillRect(i, 0, 3, 64); c.fillRect(0, i, 64, 2); } bevel(c, 0, 0, 64, 4, sh(base, 0.1), 1); grain(c, w, h, 24, r); }; },
  cobble: function (base) { return function (c, w, h, r) { c.fillStyle = sh(base, -0.6); c.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { const x = r() * 64, y = r() * 64, rx = 5 + r() * 5; c.fillStyle = sh(base, (r() - 0.5) * 0.4); for (const ox of [-64, 0, 64]) for (const oy of [-64, 0, 64]) { c.beginPath(); c.ellipse(x + ox, y + oy, rx, rx * 0.8, r(), 0, TAU); c.fill(); } } grain(c, w, h, 26, r); }; },
  rock: function (base) { return function (c, w, h, r) { c.fillStyle = base; c.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { c.fillStyle = sh(base, (r() - 0.5) * 0.5); const x = r() * 64, y = r() * 64; c.fillRect(x, y, 2 + r() * 8, 2 + r() * 6); } grain(c, w, h, 36, r); }; },
  slime: function () { return function (c, w, h, r) { c.fillStyle = '#2f8a1e'; c.fillRect(0, 0, w, h); for (let i = 0; i < 30; i++) { c.fillStyle = r() < 0.5 ? '#5ad03a' : '#1f6a14'; c.beginPath(); c.arc(r() * 64, r() * 64, 1 + r() * 4, 0, TAU); c.fill(); } c.fillStyle = 'rgba(200,255,150,.5)'; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(r() * 64, r() * 64, 1.5, 0, TAU); c.fill(); } grain(c, w, h, 20, r); }; },
  lava: function () { return function (c, w, h, r) { c.fillStyle = '#ff6a10'; c.fillRect(0, 0, w, h); for (let i = 0; i < 24; i++) { c.fillStyle = r() < 0.5 ? '#ffd040' : '#c02a08'; c.beginPath(); c.ellipse(r() * 64, r() * 64, 2 + r() * 7, 1 + r() * 4, r() * 3, 0, TAU); c.fill(); } c.fillStyle = '#3a1208'; for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse(r() * 64, r() * 64, 3 + r() * 6, 2 + r() * 3, r() * 3, 0, TAU); c.fill(); } grain(c, w, h, 24, r); }; },
  clight: function (base) { return function (c, w, h, r) { c.fillStyle = base; c.fillRect(0, 0, w, h); c.strokeStyle = sh(base, -0.5); c.lineWidth = 2; c.strokeRect(0, 0, 64, 64); c.strokeRect(32, 0, 0.01, 64); c.fillStyle = '#f2f6ff'; c.fillRect(20, 20, 24, 24); c.fillStyle = '#c8d4e8'; c.fillRect(22, 22, 20, 20); grain(c, w, h, 14, r); }; },
  // 門、出口
  door: function (base, key) { return function (c, w, h, r) { bevel(c, 0, 0, 64, 64, base, 2); for (let y = 6; y < 58; y += 10) { c.fillStyle = sh(base, -0.35); c.fillRect(4, y, 56, 3); c.fillStyle = sh(base, 0.25); c.fillRect(4, y + 3, 56, 1); } for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#111' : '#e8c020'; c.beginPath(); c.moveTo(i * 8, 64); c.lineTo(i * 8 + 8, 64); c.lineTo(i * 8 + 16, 56); c.lineTo(i * 8 + 8, 56); c.closePath(); c.fill(); } if (key) { c.fillStyle = key; c.fillRect(0, 22, 64, 12); c.fillStyle = '#fff'; c.fillRect(26, 24, 12, 8); c.fillStyle = key; c.fillRect(28, 26, 8, 2); } grain(c, w, h, 14, r); }; },
  exit: function () { return function (c, w, h, r) { bevel(c, 0, 0, 64, 64, '#4a4d55', 2); c.fillStyle = '#111'; c.fillRect(8, 6, 48, 18); c.fillStyle = '#5aff6a'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('EXIT', 32, 16); c.fillStyle = '#2a2c32'; c.fillRect(22, 30, 20, 28); c.fillStyle = '#ff3a2a'; c.fillRect(28, 34, 8, 8); c.fillStyle = '#ccc'; c.fillRect(30, 42, 4, 12); c.fillStyle = '#ffd34a'; c.fillRect(10, 32, 6, 4); c.fillRect(48, 32, 6, 4); grain(c, w, h, 10, r); }; }
};
const THEMES = {
  base: { walls: [PAINT.panel('#7d828c'), PAINT.tech('#6a707a', '#4ad0ff'), PAINT.brick('#8a6a4a', '#2e2218')], floor: PAINT.ftile('#5c6068', '#33363c'), ceil: PAINT.clight('#45484f'), door: '#8a8f98', light: [0.72, 1.0] },
  lab: { walls: [PAINT.tiles('#c4ccd0', '#7a8488'), PAINT.tech('#9aa4aa', '#5aff8a'), PAINT.panel('#8696a0')], floor: PAINT.ftile('#a8acb2', '#6c7076'), ceil: PAINT.clight('#55585f'), door: '#9aa0a8', light: [0.7, 1.0] },
  toxic: { walls: [PAINT.pipes('#7a6650'), PAINT.panel('#7a6a52'), PAINT.brick('#5d6a4a', '#262818')], floor: PAINT.grate('#5f5f55'), ceil: PAINT.rock('#3a3a34'), door: '#8a7a5a', light: [0.55, 0.9], haz: PAINT.slime() },
  stone: { walls: [PAINT.stone('#7a7a7a'), PAINT.marble('#355a3a', '#9ac09a'), PAINT.skulls('#6a6a66')], floor: PAINT.cobble('#5a5552'), ceil: PAINT.rock('#3a3532'), door: '#6a6058', light: [0.5, 0.85] },
  flesh: { walls: [PAINT.flesh('#8a3a3a'), PAINT.skulls('#7a4a40'), PAINT.stone('#6a4a40')], floor: PAINT.rock('#4a2a22'), ceil: PAINT.rock('#2a1a18'), door: '#6a4a3a', light: [0.5, 0.85], haz: PAINT.lava() },
  hell: { walls: [PAINT.marble('#3d1c1a', '#d0582a'), PAINT.stone('#5a3a30'), PAINT.skulls('#5a3a30')], floor: PAINT.rock('#3a2018'), ceil: PAINT.rock('#1c0c0a'), door: '#5a3a30', light: [0.55, 0.9], haz: PAINT.lava() }
};
const texCache = {};
function themeTex(th) {
  if (texCache[th]) return texCache[th];
  const T = THEMES[th], k = Object.keys(THEMES).indexOf(th) * 100;
  const walls = T.walls.map(function (p, i) { return mk(64, 64, p, k + i + 1); });
  const out = {
    walls: walls, floor: mk(64, 64, T.floor, k + 11), ceil: mk(64, 64, T.ceil, k + 12), haz: T.haz ? mk(64, 64, T.haz, k + 13) : null,
    door: mk(64, 64, PAINT.door(T.door, null), k + 14), red: mk(64, 64, PAINT.door(T.door, '#e02a2a'), k + 15), blue: mk(64, 64, PAINT.door(T.door, '#2a6ae0'), k + 16), exit: mk(64, 64, PAINT.exit(), k + 17)
  };
  // 牆壁材質編號：0~2 一般牆、3 出口開關
  out.wallList = walls.concat([out.exit]);
  out.floorList = [out.floor, out.haz || out.floor];
  return (texCache[th] = out);
}

// ================= 角色圖（正面，程式畫） =================
function ell(c, x, y, rx, ry, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); }
function poly(c, pts, col) { c.fillStyle = col; c.beginPath(); pts.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); c.closePath(); c.fill(); }
function flash(c, x, y, s) { c.fillStyle = '#fff6a0'; c.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, rr2 = i % 2 ? s * 0.45 : s; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } c.closePath(); c.fill(); ell(c, x, y, s * 0.35, s * 0.35, '#fff'); }
function legs(c, pose, x1, x2, top, bot, w, col, foot) {
  const d = pose === 'w0' ? 3 : pose === 'w1' ? -3 : 0;
  c.fillStyle = col; c.fillRect(x1, top, w, bot - top - (d > 0 ? 3 : 0)); c.fillRect(x2, top, w, bot - top - (d < 0 ? 3 : 0));
  c.fillStyle = foot; c.fillRect(x1 - 1, bot - 4 - (d > 0 ? 3 : 0), w + 2, 4); c.fillRect(x2 - 1, bot - 4 - (d < 0 ? 3 : 0), w + 2, 4);
}
const DRAW = {
  trooper: function (c, pose) {
    legs(c, pose, 24, 33, 40, 63, 7, '#46522c', '#1d1a16');
    c.fillStyle = '#5c6234'; c.fillRect(20, 20, 24, 22); c.fillStyle = '#4a4f2a'; c.fillRect(22, 22, 20, 10); c.fillStyle = '#2a2a20'; c.fillRect(20, 38, 24, 3);
    c.fillStyle = '#8a947e'; c.fillRect(16, 24, 5, 12); c.fillRect(43, 24, 5, 12);
    ell(c, 32, 12, 7, 8, '#9aa28c'); c.fillStyle = '#3a4a28'; c.beginPath(); c.arc(32, 9, 8, Math.PI, 0); c.fill();
    c.fillStyle = '#c22'; c.fillRect(28, 12, 3, 2); c.fillRect(34, 12, 3, 2); c.fillStyle = '#3a1a1a'; c.fillRect(29, 17, 7, 2);
    c.fillStyle = '#2a2a2e'; c.fillRect(14, 30, 34, 4); c.fillStyle = '#5a3a20'; c.fillRect(14, 31, 8, 6);
    if (pose === 'atk') flash(c, 52, 32, 9);
    if (pose === 'pain') { ell(c, 30, 28, 4, 4, '#a01010'); c.fillStyle = '#a01010'; c.fillRect(31, 30, 2, 8); }
  },
  imp: function (c, pose) {
    legs(c, pose, 24, 34, 42, 63, 6, '#6e4428', '#3a2414');
    c.fillStyle = '#8a5a36'; c.beginPath(); c.moveTo(19, 22); c.lineTo(45, 22); c.lineTo(41, 44); c.lineTo(23, 44); c.closePath(); c.fill();
    ell(c, 32, 30, 8, 6, '#a8744a');
    poly(c, [[19, 22], [14, 17], [22, 21]], '#eee'); poly(c, [[45, 22], [50, 17], [42, 21]], '#eee');
    ell(c, 32, 13, 8, 9, '#8a5a36'); poly(c, [[25, 8], [22, 1], [28, 6]], '#eee'); poly(c, [[39, 8], [42, 1], [36, 6]], '#eee');
    ell(c, 28, 12, 2.2, 2, '#ffb020'); ell(c, 36, 12, 2.2, 2, '#ffb020'); c.fillStyle = '#2a1008'; c.fillRect(28, 17, 8, 2); c.fillStyle = '#eee'; c.fillRect(29, 17, 1, 2); c.fillRect(34, 17, 1, 2);
    c.fillStyle = '#7a4a2c';
    if (pose === 'atk') { c.fillRect(44, 4, 5, 20); ell(c, 47, 4, 6, 6, '#ff8a20'); ell(c, 47, 4, 3, 3, '#fff0a0'); c.fillRect(14, 24, 5, 16); }
    else { c.fillRect(14, 24, 5, 16); c.fillRect(45, 24, 5, 16); poly(c, [[14, 40], [16, 44], [18, 40]], '#eee'); poly(c, [[45, 40], [47, 44], [49, 40]], '#eee'); }
    if (pose === 'pain') ell(c, 33, 31, 4, 4, '#a01010');
  },
  demon: function (c, pose) {
    const open = pose === 'atk';
    legs(c, pose, 18, 38, 46, 63, 8, '#b56a6a', '#5a2a2a');
    ell(c, 32, 38, 23, 17, '#d98a8a'); ell(c, 32, 42, 15, 9, '#e8a8a0');
    poly(c, [[14, 24], [10, 14], [19, 21]], '#f0e6d0'); poly(c, [[50, 24], [54, 14], [45, 21]], '#f0e6d0');
    ell(c, 24, 26, 3, 3, '#ffd020'); ell(c, 40, 26, 3, 3, '#ffd020'); ell(c, 24, 26, 1.2, 1.2, '#111'); ell(c, 40, 26, 1.2, 1.2, '#111');
    c.fillStyle = '#5a0a0a'; c.beginPath(); c.ellipse(32, 38, 14, open ? 10 : 4, 0, 0, TAU); c.fill();
    c.fillStyle = '#fff'; for (let i = -12; i <= 10; i += 4) { poly(c, [[32 + i, 38 - (open ? 10 : 4)], [34 + i, 38 - (open ? 10 : 4)], [33 + i, 38 - (open ? 4 : 0)]], '#fff'); poly(c, [[32 + i, 38 + (open ? 10 : 4)], [34 + i, 38 + (open ? 10 : 4)], [33 + i, 38 + (open ? 4 : 0)]], '#fff'); }
    c.fillStyle = '#c07a7a'; c.fillRect(8, 36, 6, 10); c.fillRect(50, 36, 6, 10);
    if (pose === 'pain') ell(c, 40, 46, 4, 4, '#a01010');
  },
  knight: function (c, pose) {
    legs(c, pose, 22, 35, 40, 63, 8, '#6a4a32', '#2a1a10');
    c.fillStyle = '#7a5a3a'; c.fillRect(22, 38, 21, 8);
    c.fillStyle = '#d29a7a'; c.beginPath(); c.moveTo(17, 16); c.lineTo(47, 16); c.lineTo(43, 40); c.lineTo(21, 40); c.closePath(); c.fill();
    ell(c, 32, 24, 9, 7, '#e0b090'); c.fillStyle = '#b07a5a'; c.fillRect(31, 18, 2, 20);
    ell(c, 32, 9, 7, 8, '#d29a7a');
    c.strokeStyle = '#e8dcc0'; c.lineWidth = 3; c.beginPath(); c.moveTo(26, 6); c.quadraticCurveTo(18, 2, 20, -4); c.moveTo(38, 6); c.quadraticCurveTo(46, 2, 44, -4); c.stroke();
    ell(c, 29, 9, 2, 1.6, '#3aff3a'); ell(c, 35, 9, 2, 1.6, '#3aff3a'); c.fillStyle = '#3a1010'; c.fillRect(29, 14, 6, 2);
    c.fillStyle = '#c28a6a';
    if (pose === 'atk') { c.fillRect(46, 2, 6, 18); ell(c, 49, 3, 7, 7, '#5aff3a'); ell(c, 49, 3, 3.5, 3.5, '#eaffd0'); c.fillRect(11, 18, 6, 20); }
    else { c.fillRect(11, 18, 6, 20); c.fillRect(47, 18, 6, 20); }
    if (pose === 'pain') ell(c, 30, 28, 5, 4, '#7ac030');
  },
  cyber: function (c, pose) {
    const d = pose === 'w0' ? 4 : pose === 'w1' ? -4 : 0;
    c.fillStyle = '#7a4a3a'; c.fillRect(30, 60, 12, 36 - (d > 0 ? 4 : 0)); c.fillStyle = '#8a8e96'; c.fillRect(54, 60, 12, 36 - (d < 0 ? 4 : 0)); c.fillStyle = '#5a5e66'; c.fillRect(52, 74, 16, 6);
    c.fillStyle = '#2a1a14'; c.fillRect(28, 92 - (d > 0 ? 4 : 0), 16, 4); c.fillStyle = '#3a3e46'; c.fillRect(52, 92 - (d < 0 ? 4 : 0), 16, 4);
    c.fillStyle = '#8a5240'; c.beginPath(); c.moveTo(22, 24); c.lineTo(74, 24); c.lineTo(68, 64); c.lineTo(28, 64); c.closePath(); c.fill();
    ell(c, 48, 38, 16, 12, '#a06a54'); c.fillStyle = '#6a3a2a'; c.fillRect(47, 26, 2, 34);
    ell(c, 48, 15, 11, 12, '#8a5240');
    c.strokeStyle = '#e8dcc0'; c.lineWidth = 5; c.beginPath(); c.moveTo(40, 10); c.quadraticCurveTo(26, 6, 26, -6); c.moveTo(56, 10); c.quadraticCurveTo(70, 6, 70, -6); c.stroke();
    ell(c, 43, 15, 2.6, 2, '#ff3a2a'); ell(c, 53, 15, 2.6, 2, '#ff3a2a'); c.fillStyle = '#2a0a0a'; c.fillRect(42, 21, 12, 3); c.fillStyle = '#fff'; for (let i = 0; i < 5; i++) c.fillRect(43 + i * 2.4, 21, 1, 3);
    c.fillStyle = '#9a6450'; c.fillRect(12, 26, 10, 30);
    c.fillStyle = '#6a6e78'; c.fillRect(74, 28, 14, 34); c.fillStyle = '#3a3e46'; c.fillRect(76, 58, 10, 8); c.fillStyle = '#9aa0aa'; c.fillRect(76, 30, 3, 30);
    if (pose === 'atk') flash(c, 81, 70, 12);
    if (pose === 'pain') ell(c, 44, 44, 6, 5, '#a01010');
  }
};
function deathFrames(base, w, h, blood) {
  return [0.5, 1.1, 1.57].map(function (ang, k) {
    return mk(w, h, function (c) {
      if (k > 0) { ell(c, w * 0.5, h - 3, w * (0.2 + k * 0.12), 3 + k, blood); }
      c.save(); c.translate(w * (0.5 + ang * 0.2), h - 2); c.rotate(-ang); const s = k === 2 ? 0.8 : 0.92; c.scale(s, s); c.drawImage(base.cv, -w / 2, -h + 2); c.restore();
    });
  });
}
const sprCache = {};
function foeSprites(id) {
  if (sprCache[id]) return sprCache[id];
  const big = id === 'cyber', w = big ? 96 : 64, h = big ? 96 : 64, src = id === 'specter' ? 'demon' : id;
  const f = {};
  ['w0', 'w1', 'atk', 'pain'].forEach(function (p) { f[p] = mk(w, h, function (c) { DRAW[src](c, p); if (id === 'specter') { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(40,20,60,.55)'; c.fillRect(0, 0, w, h); } }); });
  const blood = id === 'knight' ? '#4a8a1a' : '#7a0808';
  f.die = deathFrames(f.pain, w, h, blood);
  return (sprCache[id] = f);
}
// 物品、子彈、特效
const ITEM_SPR = {};
function itemSpr(k) {
  if (ITEM_SPR[k]) return ITEM_SPR[k];
  const D = {
    stim: [24, 24, function (c) { c.fillStyle = '#ddd'; c.fillRect(4, 8, 16, 14); c.fillStyle = '#d22'; c.fillRect(10, 10, 4, 10); c.fillRect(7, 13, 10, 4); }],
    medkit: [32, 32, function (c) { c.fillStyle = '#eee'; c.fillRect(2, 10, 28, 20); c.fillStyle = '#aaa'; c.fillRect(2, 26, 28, 4); c.fillStyle = '#d22'; c.fillRect(13, 12, 6, 14); c.fillRect(9, 16, 14, 6); c.fillStyle = '#888'; c.fillRect(11, 6, 10, 4); }],
    armor: [32, 32, function (c) { poly(c, [[6, 6], [12, 4], [16, 8], [20, 4], [26, 6], [28, 28], [4, 28]], '#3aa83a'); poly(c, [[10, 8], [16, 12], [22, 8], [24, 26], [8, 26]], '#5ad05a'); c.fillStyle = '#2a7a2a'; c.fillRect(14, 12, 4, 14); }],
    mega: [32, 32, function (c) { const g = c.createRadialGradient(13, 12, 2, 16, 16, 14); g.addColorStop(0, '#e8f6ff'); g.addColorStop(0.5, '#4aa0ff'); g.addColorStop(1, '#1a3aa0'); c.fillStyle = g; c.beginPath(); c.arc(16, 17, 13, 0, TAU); c.fill(); c.fillStyle = 'rgba(0,0,40,.5)'; c.fillRect(11, 15, 3, 3); c.fillRect(18, 15, 3, 3); c.fillRect(12, 21, 8, 2); }],
    bullets: [24, 24, function (c) { c.fillStyle = '#5a5a4a'; c.fillRect(4, 10, 16, 12); for (let i = 0; i < 4; i++) { c.fillStyle = '#e0b030'; c.fillRect(5 + i * 4, 4, 3, 7); c.fillStyle = '#a07020'; c.fillRect(5 + i * 4, 4, 3, 2); } }],
    shells: [28, 24, function (c) { c.fillStyle = '#7a2a1a'; c.fillRect(2, 8, 24, 14); c.fillStyle = '#c03a2a'; for (let i = 0; i < 5; i++) c.fillRect(4 + i * 4.5, 2, 3, 8); c.fillStyle = '#e0b030'; for (let i = 0; i < 5; i++) c.fillRect(4 + i * 4.5, 8, 3, 2); }],
    rockets: [16, 32, function (c) { c.fillStyle = '#7a7e86'; c.fillRect(5, 8, 6, 20); poly(c, [[5, 8], [8, 1], [11, 8]], '#c03a2a'); c.fillStyle = '#4a4e56'; c.fillRect(3, 24, 10, 6); }],
    cells: [28, 24, function (c) { c.fillStyle = '#5a5e66'; c.fillRect(2, 6, 24, 16); c.fillStyle = '#5aff6a'; for (let i = 0; i < 4; i++) c.fillRect(5 + i * 5, 9, 3, 10); c.fillStyle = '#2a2e36'; c.fillRect(10, 2, 8, 4); }],
    red: [24, 24, function (c) { c.fillStyle = '#e02a2a'; c.fillRect(3, 6, 18, 13); c.fillStyle = '#fff'; c.fillRect(6, 9, 6, 4); c.fillStyle = '#ffd34a'; c.fillRect(14, 9, 4, 6); }],
    blue: [24, 24, function (c) { c.fillStyle = '#2a6ae0'; c.fillRect(3, 6, 18, 13); c.fillStyle = '#fff'; c.fillRect(6, 9, 6, 4); c.fillStyle = '#ffd34a'; c.fillRect(14, 9, 4, 6); }],
    w1: [48, 20, function (c) { c.fillStyle = '#3a3a3e'; c.fillRect(2, 6, 40, 4); c.fillStyle = '#6a4a2a'; c.fillRect(14, 9, 12, 5); c.fillRect(34, 8, 12, 8); }],
    w2: [48, 24, function (c) { c.fillStyle = '#4a4e56'; for (let i = 0; i < 3; i++) c.fillRect(2, 6 + i * 4, 30, 3); c.fillStyle = '#2a2e36'; c.fillRect(30, 4, 16, 16); c.fillStyle = '#6a4a2a'; c.fillRect(36, 18, 6, 5); }],
    w3: [48, 24, function (c) { c.fillStyle = '#4a6a3a'; c.fillRect(2, 6, 44, 10); c.fillStyle = '#2a3a22'; c.fillRect(2, 6, 4, 10); c.fillRect(22, 16, 6, 6); }],
    w4: [48, 24, function (c) { c.fillStyle = '#6a7080'; c.fillRect(2, 6, 40, 10); c.fillStyle = '#4ab0ff'; for (let i = 0; i < 4; i++) c.fillRect(8 + i * 7, 8, 3, 6); c.fillStyle = '#3a3e48'; c.fillRect(30, 15, 6, 7); }],
    barrel: [32, 44, function (c) { const g = c.createLinearGradient(2, 0, 30, 0); g.addColorStop(0, '#3a5a2a'); g.addColorStop(0.4, '#7a9a5a'); g.addColorStop(1, '#2a3a1a'); c.fillStyle = g; c.fillRect(3, 6, 26, 38); c.fillStyle = '#2a3a1a'; c.fillRect(3, 16, 26, 3); c.fillRect(3, 32, 26, 3); ell(c, 16, 6, 13, 4, '#5aff3a'); ell(c, 16, 6, 8, 2, '#c8ff9a'); }],
    fire0: [16, 16, function (c) { ell(c, 8, 8, 7, 7, '#e83a10'); ell(c, 8, 8, 5, 5, '#ffa020'); ell(c, 8, 8, 2.5, 2.5, '#fff6b0'); }],
    fire1: [16, 16, function (c) { ell(c, 8, 8, 7.5, 6.5, '#ff5a10'); ell(c, 7, 8, 4.5, 5, '#ffc040'); ell(c, 7, 8, 2, 2, '#fff'); }],
    eplasma: [16, 16, function (c) { ell(c, 8, 8, 7, 7, '#2a9a10'); ell(c, 8, 8, 5, 5, '#6aff3a'); ell(c, 8, 8, 2.5, 2.5, '#eaffd0'); }],
    pplasma: [16, 16, function (c) { ell(c, 8, 8, 6, 6, '#2a5aff'); ell(c, 8, 8, 4, 4, '#8ad0ff'); ell(c, 8, 8, 2, 2, '#fff'); }],
    rocket: [16, 16, function (c) { ell(c, 8, 8, 6, 6, '#ff8a20'); ell(c, 8, 8, 3.5, 3.5, '#7a7e86'); ell(c, 8, 8, 1.5, 1.5, '#c03a2a'); }],
    boom0: [32, 32, function (c) { ell(c, 16, 16, 12, 12, '#ff7a10'); ell(c, 16, 16, 8, 8, '#ffd040'); ell(c, 16, 16, 4, 4, '#fff'); }],
    boom1: [32, 32, function (c) { ell(c, 16, 16, 15, 14, '#c83a08'); ell(c, 14, 17, 10, 9, '#ff8a20'); ell(c, 18, 14, 6, 5, '#ffd040'); }],
    boom2: [32, 32, function (c) { ell(c, 16, 16, 15, 15, 'rgba(90,40,20,.9)'); ell(c, 13, 18, 8, 7, '#a03a10'); ell(c, 20, 12, 5, 5, '#6a2a10'); }],
    puff: [8, 8, function (c) { ell(c, 4, 4, 3.5, 3.5, '#bbb'); ell(c, 3, 3, 1.5, 1.5, '#eee'); }],
    blood: [8, 8, function (c) { ell(c, 4, 4, 3, 3, '#b00'); ell(c, 2, 6, 1.4, 1.4, '#900'); ell(c, 6, 2, 1, 1, '#d22'); }],
    gblood: [8, 8, function (c) { ell(c, 4, 4, 3, 3, '#5a9a1a'); ell(c, 2, 6, 1.4, 1.4, '#3a7a0a'); }]
  };
  const d = D[k]; return (ITEM_SPR[k] = mk(d[0], d[1], d[2]));
}
// 拿在手上的槍（低解析度畫好再放大，像素風）
const GUN = {};
function gunSpr(i, fire) {
  const key = i + '_' + fire; if (GUN[key]) return GUN[key];
  const cv = canvas(80, 60), c = cv.getContext('2d');
  const skin = '#d8a070', skin2 = '#a8704a';
  if (i === 0) { if (fire) flash(c, 40, 10, 10); c.fillStyle = '#4a4c52'; c.fillRect(35, 16, 10, 22); c.fillStyle = '#6a6c74'; c.fillRect(36, 16, 8, 4); c.fillStyle = '#2a2c30'; c.fillRect(38, 14, 4, 3); poly(c, [[30, 60], [34, 34], [46, 34], [50, 60]], skin); c.fillStyle = skin2; c.fillRect(33, 40, 14, 3); }
  else if (i === 1) { if (fire) flash(c, 40, 6, 12); c.fillStyle = '#2e3034'; c.fillRect(36, 10, 8, 30); c.fillStyle = '#56585e'; c.fillRect(37, 10, 2, 30); c.fillStyle = '#6a4424'; c.fillRect(33, 26, 14, 10); c.fillStyle = '#8a5a30'; c.fillRect(34, 27, 12, 3); poly(c, [[24, 60], [32, 36], [48, 36], [56, 60]], '#6a4424'); poly(c, [[20, 60], [30, 44], [38, 46], [34, 60]], skin); c.fillStyle = skin2; c.fillRect(28, 50, 10, 2); }
  else if (i === 2) { if (fire) flash(c, 40, 8, 13); c.fillStyle = '#3a3c42'; for (let k = 0; k < 4; k++) c.fillRect(30 + k * 5 + (fire ? 2 : 0), 12, 4, 26); c.fillStyle = '#5a5c64'; c.fillRect(28, 14, 24, 3); c.fillRect(28, 30, 24, 3); poly(c, [[24, 60], [28, 38], [52, 38], [56, 60]], '#4a4c52'); c.fillStyle = '#2a2c30'; c.fillRect(30, 44, 20, 8); poly(c, [[16, 60], [24, 46], [32, 48], [30, 60]], skin); poly(c, [[64, 60], [56, 46], [48, 48], [50, 60]], skin); }
  else if (i === 3) { if (fire) flash(c, 40, 10, 14); c.fillStyle = '#3e5a32'; c.fillRect(30, 12, 20, 34); c.fillStyle = '#5a7a48'; c.fillRect(32, 12, 4, 34); c.fillStyle = '#1a1a1a'; ell(c, 40, 13, 8, 3, '#111'); c.fillStyle = '#2a3a22'; c.fillRect(28, 28, 24, 4); poly(c, [[24, 60], [30, 44], [50, 44], [56, 60]], '#3e5a32'); poly(c, [[18, 60], [26, 48], [34, 50], [32, 60]], skin); }
  else { if (fire) { ell(c, 40, 12, 12, 12, 'rgba(90,170,255,.7)'); ell(c, 40, 12, 6, 6, '#e8f6ff'); } c.fillStyle = '#5a6070'; c.fillRect(32, 14, 16, 30); c.fillStyle = '#7a8090'; c.fillRect(34, 14, 3, 30); c.fillStyle = fire ? '#bfe6ff' : '#4ab0ff'; for (let k = 0; k < 4; k++) c.fillRect(37, 20 + k * 5, 6, 2); poly(c, [[24, 60], [30, 42], [50, 42], [56, 60]], '#4a5060'); poly(c, [[18, 60], [26, 48], [34, 50], [32, 60]], skin); }
  return (GUN[key] = cv);
}
// 下方的臉（看血量、受傷、撿到槍會變表情）
const FACE = {};
function faceSpr(tier, look, mood) {
  const key = tier + look + mood; if (FACE[key]) return FACE[key];
  const cv = canvas(24, 30), c = cv.getContext('2d');
  ell(c, 12, 16, 9, 12, mood === 'dead' ? '#9a7a6a' : '#d89a6a'); c.fillStyle = '#6a3a1a'; c.fillRect(3, 3, 18, 6); c.fillRect(3, 6, 3, 8); c.fillRect(18, 6, 3, 8);
  const ex = look === 'L' ? -2 : look === 'R' ? 2 : 0;
  if (mood === 'dead') { c.fillStyle = '#3a1a1a'; c.fillRect(6, 13, 4, 1); c.fillRect(14, 13, 4, 1); c.fillRect(8, 22, 8, 2); }
  else {
    c.fillStyle = '#fff'; c.fillRect(6, 12, 5, 3); c.fillRect(13, 12, 5, 3); c.fillStyle = '#2a4a8a'; c.fillRect(8 + ex, 12, 2, 3); c.fillRect(15 + ex, 12, 2, 3);
    c.fillStyle = '#6a3a1a'; c.fillRect(5, 10 - (mood === 'ouch' ? 1 : 0), 6, 1); c.fillRect(13, 10 - (mood === 'ouch' ? 1 : 0), 6, 1);
    c.fillStyle = '#5a2a1a'; if (mood === 'ouch') { ell(c, 12, 22, 3, 3, '#3a0a0a'); } else if (mood === 'grin') { c.fillRect(7, 21, 10, 2); c.fillStyle = '#fff'; c.fillRect(8, 21, 8, 1); } else c.fillRect(8, 22, 8, 1);
  }
  c.fillStyle = '#b01010'; for (let i = 0; i < tier; i++) { c.fillRect([5, 16, 9, 18, 4][i], [17, 7, 25, 19, 8][i], 2, 3 + i); }
  return (FACE[key] = cv);
}

// ================= 地圖產生 =================
const G = 60;
function generate(L, seed) { for (let t = 0; t < 80; t++) { const m = tryGen(L, seed + t * 7919); if (m) return m; } throw new Error('地圖產生失敗'); }
function tryGen(L, seed) {
  const r = rng(seed), N = L.rooms, wall = new Uint8Array(G * G).fill(1), roomOf = new Int16Array(G * G).fill(-1), rooms = [];
  const uncarved = function (x, y) { return x >= 1 && y >= 1 && x < G - 1 && y < G - 1 && wall[y * G + x] !== 0; };
  const carveRoom = function (rm) { for (let y = rm.y; y < rm.y + rm.h; y++) for (let x = rm.x; x < rm.x + rm.w; x++) { wall[y * G + x] = 0; roomOf[y * G + x] = rm.id; } };
  const s0 = { x: (G >> 1) - 2, y: (G >> 1) - 2, w: 5, h: 5, id: 0, parent: -1, depth: 0, kids: [] }; rooms.push(s0); carveRoom(s0);
  for (let a = 0; a < 1500 && rooms.length < N; a++) {
    const big = L.boss && rooms.length === N - 1;
    const pi = big ? deepest(rooms) : (r() < 0.6 ? Math.max(0, rooms.length - 1 - Math.floor(r() * 3)) : Math.floor(r() * rooms.length)), p = rooms[pi];
    const w = big ? 13 : 4 + Math.floor(r() * 6), h = big ? 13 : 4 + Math.floor(r() * 6), len = 2 + Math.floor(r() * 4), d = Math.floor(r() * 4);
    const dx = [1, 0, -1, 0][d], dy = [0, 1, 0, -1][d];
    let sx, sy;
    if (dx) { sx = dx > 0 ? p.x + p.w : p.x - 1; sy = p.y + 1 + Math.floor(r() * (p.h - 2)); } else { sy = dy > 0 ? p.y + p.h : p.y - 1; sx = p.x + 1 + Math.floor(r() * (p.w - 2)); }
    const ex = sx + dx * (len - 1), ey = sy + dy * (len - 1);
    let cx, cy;
    if (dx) { cx = dx > 0 ? ex + 1 : ex - w; cy = ey - 1 - Math.floor(r() * (h - 2)); } else { cy = dy > 0 ? ey + 1 : ey - h; cx = ex - 1 - Math.floor(r() * (w - 2)); }
    if (cx < 2 || cy < 2 || cx + w > G - 2 || cy + h > G - 2) continue;
    let ok = true;
    for (let y = cy - 1; y <= cy + h && ok; y++) for (let x = cx - 1; x <= cx + w; x++) if (!uncarved(x, y)) { ok = false; break; }
    for (let i = 0; i < len && ok; i++) { const x = sx + dx * i, y = sy + dy * i; if (!uncarved(x, y) || !uncarved(x + dy, y + dx) || !uncarved(x - dy, y - dx)) ok = false; }
    if (!ok) continue;
    const rm = { x: cx, y: cy, w: w, h: h, id: rooms.length, parent: pi, depth: p.depth + 1, kids: [], door: { x: ex, y: ey, v: !!dx }, corr: [] };
    carveRoom(rm);
    for (let i = 0; i < len; i++) { const x = sx + dx * i, y = sy + dy * i; wall[y * G + x] = 0; roomOf[y * G + x] = -2; rm.corr.push([x, y]); }
    p.kids.push(rm.id); rooms.push(rm);
  }
  if (rooms.length < N) return null;
  function deepest(rs) { let b = 0; rs.forEach(function (q, i) { if (q.depth > rs[b].depth || (q.depth === rs[b].depth && q.w * q.h > rs[b].w * rs[b].h)) b = i; }); return b; }
  const exitRoom = L.boss ? rooms[N - 1] : rooms[deepest(rooms)];
  const path = []; for (let q = exitRoom; q; q = q.parent >= 0 ? rooms[q.parent] : null) path.unshift(q.id);
  function sub(id) { const out = new Set([id]); const st = [id]; while (st.length) { const q = st.pop(); rooms[q].kids.forEach(function (k) { out.add(k); st.push(k); }); } return out; }
  // 鎖門和鑰匙卡
  const colors = L.keys === 2 ? ['blue', 'red'] : L.keys === 1 ? ['red'] : [], spots = L.keys === 2 ? [0.4, 0.75] : [0.62];
  const locks = [], keys = [];
  let prevSet = null;
  for (let j = 0; j < colors.length; j++) {
    const pi = Math.min(path.length - 1, Math.max(2 + j, Math.round((path.length - 1) * spots[j])));
    if (locks.length && pi <= locks[locks.length - 1].pi) return null;
    const lockRoom = rooms[path[pi]], inside = sub(lockRoom.id);
    const cands = rooms.filter(function (q) { return q.id !== 0 && !inside.has(q.id) && (!prevSet || prevSet.has(q.id)) && path.indexOf(q.id) < 0; });
    const cands2 = cands.length ? cands : rooms.filter(function (q) { return q.id !== 0 && !inside.has(q.id) && (!prevSet || prevSet.has(q.id)) && q.id !== lockRoom.id; });
    if (!cands2.length) return null;
    cands2.sort(function (a, b) { return b.depth - a.depth; });
    locks.push({ pi: pi, room: lockRoom.id, color: colors[j] }); keys.push({ room: cands2[0].id, color: colors[j] });
    prevSet = inside;
  }
  // 門
  const doors = [];
  rooms.forEach(function (q) {
    if (!q.door) return; const lk = locks.find(function (l) { return l.room === q.id; });
    if (lk || q === exitRoom || r() < 0.55) doors.push({ x: q.door.x, y: q.door.y, v: q.door.v, open: 0, opening: false, lock: lk ? lk.color : null });
  });
  // 柱子
  rooms.forEach(function (q) {
    if (q.id === 0 || q.w < 7 || q.h < 7 || r() > (q === exitRoom && L.boss ? 2 : 0.6)) return;
    const m = q.w >= 11 ? 3 : 2;
    [[q.x + m, q.y + m], [q.x + q.w - 1 - m, q.y + m], [q.x + m, q.y + q.h - 1 - m], [q.x + q.w - 1 - m, q.y + q.h - 1 - m]].forEach(function (c) { wall[c[1] * G + c[0]] = 1; roomOf[c[1] * G + c[0]] = -1; });
  });
  // 出口開關：在出口房間離入口最遠的那面牆
  const d0 = exitRoom.door, ec = { x: 0, y: 0 };
  if (d0.v) { ec.x = d0.x < exitRoom.x ? exitRoom.x + exitRoom.w : exitRoom.x - 1; ec.y = exitRoom.y + (exitRoom.h >> 1); }
  else { ec.y = d0.y < exitRoom.y ? exitRoom.y + exitRoom.h : exitRoom.y - 1; ec.x = exitRoom.x + (exitRoom.w >> 1); }
  // 牆壁材質：每個房間挑一種，外圍牆跟著房間
  const tex = new Uint8Array(G * G), roomTex = rooms.map(function (q, i) { return i === 0 ? 0 : Math.floor(r() * 3); });
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const i = y * G + x; if (!wall[i]) continue; let t = 0;
    for (const o of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + o[0], ny = y + o[1]; if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue; const ro = roomOf[ny * G + nx]; if (ro >= 0) { t = roomTex[ro]; break; } }
    tex[i] = t + 1;
  }
  tex[ec.y * G + ec.x] = 4; // 出口
  for (let i = 0; i < G * G; i++) if (!wall[i]) tex[i] = 0;
  // 光線、危險地板
  const light = new Float32Array(G * G), haz = new Uint8Array(G * G), roomLight = rooms.map(function (q, i) { return i === 0 ? 0.95 : 0.5 + r() * 0.5; });
  const flick = rooms.map(function (q, i) { return i > 0 && r() < 0.18; });
  for (let i = 0; i < G * G; i++) light[i] = roomOf[i] >= 0 ? roomLight[roomOf[i]] : 0.6;
  if (L.haz) rooms.forEach(function (q) {
    if (q.id === 0 || q === exitRoom || q.w < 6 || q.h < 6 || r() < 0.4) return;
    const x0 = q.x + 1 + Math.floor(r() * 2), y0 = q.y + 1 + Math.floor(r() * 2), x1 = q.x + q.w - 2 - Math.floor(r() * 2), y1 = q.y + q.h - 2 - Math.floor(r() * 2);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!wall[y * G + x] && r() < 0.92) haz[y * G + x] = L.haz;
  });
  // 放東西
  const used = new Set();
  const spot = function (q, margin) { for (let t = 0; t < 40; t++) { const x = q.x + (margin || 0) + Math.floor(r() * (q.w - 2 * (margin || 0))), y = q.y + (margin || 0) + Math.floor(r() * (q.h - 2 * (margin || 0))), i = y * G + x; if (wall[i] || used.has(i) || haz[i]) continue; used.add(i); return { x: x + 0.5, y: y + 0.5 }; } return null; };
  const ents = [];
  const start = { x: s0.x + 2.5, y: s0.y + 2.5 }; used.add((s0.y + 2) * G + s0.x + 2);
  keys.forEach(function (k) { const p = spot(rooms[k.room], 1) || spot(rooms[k.room], 0); if (p) ents.push({ t: k.color, x: p.x, y: p.y }); });
  if (keys.length && ents.length < keys.length) return null;
  // 敵人
  const pool = L.pool, wsum = pool.reduce(function (s, p) { return s + p[1]; }, 0);
  const pickFoe = function () { let v = r() * wsum; for (const p of pool) { v -= p[1]; if (v <= 0) return p[0]; } return pool[0][0]; };
  const area = rooms.map(function (q) { return q.id === 0 ? 0 : q.w * q.h * (1 + q.depth * 0.08); }), asum = area.reduce(function (a, b) { return a + b; }, 0);
  for (let i = 0; i < L.foes; i++) { let v = r() * asum, ri = 1; for (let k = 0; k < rooms.length; k++) { v -= area[k]; if (v <= 0) { ri = k; break; } } const p = spot(rooms[ri], 0); if (p && Math.hypot(p.x - start.x, p.y - start.y) > 5) ents.push({ t: 'foe', id: pickFoe(), x: p.x, y: p.y }); }
  if (L.boss) { const p = { x: exitRoom.x + exitRoom.w / 2, y: exitRoom.y + exitRoom.h / 2 }; ents.push({ t: 'foe', id: 'cyber', x: p.x, y: p.y }); }
  // 道具
  const ammoKinds = ['bullets'].concat(L.weapon >= 1 || LEVELS.indexOf(L) >= 1 ? ['shells'] : []).concat(LEVELS.indexOf(L) >= 3 || L.weapon === 3 ? ['rockets'] : []).concat(LEVELS.indexOf(L) >= 4 || L.weapon === 4 ? ['cells'] : []);
  rooms.forEach(function (q) {
    const n = (q.id === 0 ? 1 : 1 + (r() < 0.55 ? 1 : 0)) + (q.w * q.h > 50 ? 1 : 0);
    for (let k = 0; k < n; k++) { const v = r(); const t = v < 0.28 ? 'stim' : v < 0.38 ? 'medkit' : v < 0.45 ? 'armor' : ammoKinds[Math.floor(r() * ammoKinds.length)]; const p = spot(q, 0); if (p) ents.push({ t: t, x: p.x, y: p.y }); }
  });
  const side = rooms.filter(function (q) { return q.id && path.indexOf(q.id) < 0; }).sort(function (a, b) { return b.depth - a.depth; })[0];
  if (side) { const p = spot(side, 0); if (p) ents.push({ t: 'mega', x: p.x, y: p.y }); }
  if (L.weapon > 0) { const wr = rooms[path[Math.min(path.length - 1, Math.max(1, locks.length ? locks[0].pi - 1 : 2))]]; const p = spot(wr, 1) || spot(wr, 0); if (p) ents.push({ t: 'w' + L.weapon, x: p.x, y: p.y }); }
  // 魔王房：補給多放一點
  if (L.boss) ['rockets', 'rockets', 'medkit', 'medkit', 'cells', 'armor', 'shells'].forEach(function (t) { const p = spot(exitRoom, 1); if (p) ents.push({ t: t, x: p.x, y: p.y }); });
  for (let i = 0; i < L.barrels; i++) { const q = rooms[1 + Math.floor(r() * (rooms.length - 1))]; const p = spot(q, 1); if (p) ents.push({ t: 'barrel', x: p.x, y: p.y }); }
  return { wall: wall, tex: tex, roomOf: roomOf, rooms: rooms, doors: doors, light: light, roomLight: roomLight, flick: flick, haz: haz, start: start, exit: ec, exitRoom: exitRoom.id, ents: ents, path: path, locks: locks, keys: keys };
}

// ================= 存檔 =================
let save = GK.load('fps', null) || {};
if (!Array.isArray(save.stars)) save.stars = [];
if (!Array.isArray(save.carry)) save.carry = [];
if (save.skill == null) save.skill = 1;
function persist() { GK.save('fps', save); }
function unlocked(i) { return i === 0 || (save.stars[i - 1] || 0) > 0; }
function defaultLoadout(i) { const own = [true, i >= 1, i >= 2, i >= 3, i >= 4]; return { hp: 100, armor: i >= 2 ? 50 : 0, own: own, ammo: { bullets: 60 + i * 20, shells: i >= 1 ? 16 + i * 4 : 0, rockets: i >= 3 ? 8 : 0, cells: i >= 4 ? 100 : 0 }, wi: Math.min(i, 4) }; }

// ================= 遊戲狀態 =================
let st = null;
function startLevel(i, carry) {
  const L = LEVELS[i], M = generate(L, L.seed), sk = SKILLS[save.skill] || SKILLS[1];
  const lo = JSON.parse(JSON.stringify(carry || save.carry[i] || defaultLoadout(i)));
  // 帶過來的子彈太少：補到最低限度（不會一開場就沒子彈）
  const mins = { bullets: 50, shells: 10, rockets: 5, cells: 60 }, need = { bullets: lo.own[2], shells: lo.own[1], rockets: lo.own[3], cells: lo.own[4] };
  for (const k in mins) if (need[k] && lo.ammo[k] < mins[k]) lo.ammo[k] = mins[k];
  if (!lo.ammo.bullets || lo.ammo.bullets < 30) lo.ammo.bullets = 30;
  st = {
    i: i, L: L, M: M, T: themeTex(L.th), sk: sk,
    x: M.start.x, y: M.start.y, a: startAngle(M), hp: lo.hp, armor: lo.armor, own: lo.own, ammo: lo.ammo, wi: lo.wi, carry: lo,
    keys: {}, foes: [], items: [], projs: [], fx: [], cd: 0, recoil: 0, gunFlash: 0, switchT: 0, nextW: -1, bob: 0, moveAmt: 0,
    time: 0, kills: 0, itemsGot: 0, itemsTotal: 0, hurtT: 0, hurtA: 0, pickT: 0, face: { look: 'C', t: 0, mood: '', moodT: 0 },
    msg: '', msgT: 0, map: false, done: false, dead: false, hazT: 0, flow: new Int16Array(G * G), flowT: 0, lit: new Float32Array(G * G), seen: new Uint8Array(G * G),
    doorAt: new Array(G * G).fill(null), lookX: null, flashT: 0, bossAlive: !!L.boss, introT: 3.5, frame: 0
  };
  M.doors.forEach(function (d) { st.doorAt[d.y * G + d.x] = d; });
  M.ents.forEach(function (e) {
    if (e.t === 'foe') { const b = FOE[e.id]; st.foes.push({ id: e.id, b: b, x: e.x, y: e.y, hp: b.hp * sk.hp * DIFF, max: b.hp * sk.hp * DIFF, st: 'idle', t: 0, cd: rr(0.5, 1.5), awake: false, dead: false, dieT: 0, pain: 0, flashT: 0, burst: 0, wob: Math.random() * 6 }); }
    else if (e.t === 'barrel') st.foes.push({ id: 'barrel', b: { rad: 0.3 }, x: e.x, y: e.y, hp: 20, dead: false, barrel: true, boomT: 0 });
    else { st.items.push({ t: e.t, x: e.x, y: e.y, got: false }); if (e.t !== 'red' && e.t !== 'blue') st.itemsTotal++; }
  });
  st.foesTotal = st.foes.filter(function (f) { return !f.barrel; }).length;
  computeFlow();
}
function startAngle(M) { const r0 = M.rooms[0], k = M.rooms[r0.kids[0]]; if (!k) return 0; return Math.atan2(k.y + k.h / 2 - M.start.y, k.x + k.w / 2 - M.start.x); }
const API = window.__fps = { LEVELS: LEVELS, generate: generate, startLevel: startLevel, get st() { return st; }, get save() { return save; } };

// ---------- 地圖查詢 ----------
function cellAt(x, y) { return (y | 0) * G + (x | 0); }
function solid(x, y) { if (x < 0 || y < 0 || x >= G || y >= G) return true; const i = (y | 0) * G + (x | 0); if (st.M.wall[i]) return true; const d = st.doorAt[i]; return !!(d && d.open < 0.9); }
function freeFor(x, y, r) { return !solid(x - r, y - r) && !solid(x + r, y - r) && !solid(x - r, y + r) && !solid(x + r, y + r); }
function los(x0, y0, x1, y1) { const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d * 5); for (let k = 1; k < n; k++) { const t = k / n; if (solid(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false; } return true; }
function computeFlow() {
  const f = st.flow; f.fill(32767); const q = new Int32Array(G * G); let h = 0, t = 0; const s = cellAt(st.x, st.y); f[s] = 0; q[t++] = s;
  while (h < t) { const i = q[h++], d = f[i] + 1; const n4 = [i + 1, i - 1, i + G, i - G]; for (let k = 0; k < 4; k++) { const j = n4[k]; if (j < 0 || j >= G * G || f[j] <= d || st.M.wall[j]) continue; const dr = st.doorAt[j]; if (dr && dr.open < 0.9) continue; f[j] = d; q[t++] = j; } }
}
// 朝某個方向打一條射線，回傳撞到牆的距離和位置
function castRay(ang, maxD) {
  const rdx = Math.cos(ang), rdy = Math.sin(ang); let d = 0;
  while (d < (maxD || 40)) { d += 0.05; if (solid(st.x + rdx * d, st.y + rdy * d)) break; }
  return { d: d, x: st.x + rdx * (d - 0.08), y: st.y + rdy * (d - 0.08) };
}

// ---------- 玩家受傷、撿東西 ----------
function hurtPlayer(dmg, fx, fy) {
  if (st.dead || st.done) return;
  dmg *= st.sk.dmg * DIFF;
  const ab = Math.min(st.armor, dmg / 3); st.armor -= ab; st.hp -= dmg - ab;
  st.hurtT = 0.5; if (fx != null) st.hurtA = Math.atan2(fy - st.y, fx - st.x);
  st.face.mood = 'ouch'; st.face.moodT = 0.6; GK.shake(Math.min(10, 3 + dmg * 0.25), 0.2); GK.sfx('hurt');
  if (st.hp <= 0) { st.hp = 0; st.dead = true; st.face.mood = 'dead'; GK.sfx('lose'); setTimeout(function () { if (st && st.dead) GK.go('dead'); }, 1400); }
}
function say(m) { st.msg = m; st.msgT = 2.6; }
function pickup(it) {
  const t = it.t, I = C.items;
  const ammo = function (k, n) { if (st.ammo[k] >= AMMOMAX[k]) return false; st.ammo[k] = Math.min(AMMOMAX[k], st.ammo[k] + n); return true; };
  let ok = false, text = '';
  if (t === 'stim') { if (st.hp < 100) { st.hp = Math.min(100, st.hp + 10); ok = true; text = I.stim.name + ' +10'; } }
  else if (t === 'medkit') { if (st.hp < 100) { st.hp = Math.min(100, st.hp + 25); ok = true; text = I.medkit.name + ' +25'; } }
  else if (t === 'armor') { if (st.armor < 100) { st.armor = 100; ok = true; text = I.armor.name; } }
  else if (t === 'mega') { st.hp = Math.min(200, st.hp + 100); ok = true; text = I.mega.name + '！生命 +100'; }
  else if (AMMOGET[t]) { ok = ammo(t, AMMOGET[t]); text = I[t].name + ' +' + AMMOGET[t]; }
  else if (t === 'red' || t === 'blue') { st.keys[t] = true; ok = true; text = '拿到' + I[t].name + '！'; }
  else if (t[0] === 'w') { const w = +t[1]; const had = st.own[w]; st.own[w] = true; ammo(WEAP[w].ammo, AMMOGET[WEAP[w].ammo] * 2); ok = true; text = '拿到' + C.weapons[w].name + '！' + C.weapons[w].desc; if (!had) { st.nextW = w; st.switchT = 0.3; } st.face.mood = 'grin'; st.face.moodT = 1.5; }
  if (!ok) return;
  it.got = true; if (t !== 'red' && t !== 'blue') st.itemsGot++; st.pickT = 0.25; say(text); GK.sfx(t[0] === 'w' || t === 'mega' || t === 'red' || t === 'blue' ? 'powerup' : 'coin');
}

// ---------- 射擊 ----------
function hasAmmo(w) { const a = WEAP[w].ammo; return !a || st.ammo[a] > 0; }
function fire() {
  const w = WEAP[st.wi]; if (w.ammo) { if (st.ammo[w.ammo] <= 0) { autoSwitch(); return; } st.ammo[w.ammo]--; }
  st.cd = 1 / w.rate; st.recoil = 1; st.gunFlash = 0.07; st.flashT = 0.06; GK.sfx(st.wi === 3 ? 'explode' : 'shoot'); if (st.wi === 1) GK.shake(3, 0.08);
  wakeByNoise();
  if (w.proj) { const sp = w.speed; st.projs.push({ k: w.proj, x: st.x + Math.cos(st.a) * 0.4, y: st.y + Math.sin(st.a) * 0.4, vx: Math.cos(st.a) * sp, vy: Math.sin(st.a) * sp, z: 0.45, mine: true, dmg: rr(w.dmg[0], w.dmg[1]), splash: w.splash, rad: w.rad, life: 4 }); return; }
  const n = w.pellets || 1;
  for (let k = 0; k < n; k++) {
    const ang = st.a + (Math.random() - 0.5) * 2 * w.spread * (n > 1 ? 1 : 0.6), dx = Math.cos(ang), dy = Math.sin(ang), wallHit = castRay(ang);
    let best = null, bd = wallHit.d;
    for (const f of st.foes) { if (f.dead) continue; const rx = f.x - st.x, ry = f.y - st.y, along = rx * dx + ry * dy; if (along < 0.2 || along > bd) continue; const lat = Math.abs(rx * dy - ry * dx); if (lat < f.b.rad + 0.12 + along * 0.012 && los(st.x, st.y, f.x, f.y)) { best = f; bd = along; } }
    if (best) { damageFoe(best, rr(w.dmg[0], w.dmg[1]), true); st.fx.push({ k: best.id === 'knight' ? 'gblood' : best.barrel ? 'puff' : 'blood', x: st.x + dx * (bd - 0.2), y: st.y + dy * (bd - 0.2), z: 0.45 + rr(-0.1, 0.15), t: 0 }); }
    else st.fx.push({ k: 'puff', x: wallHit.x, y: wallHit.y, z: 0.45 + rr(-0.12, 0.12), t: 0 });
  }
}
function autoSwitch() { for (const w of [2, 1, 4, 3, 0]) if (st.own[w] && hasAmmo(w) && w !== st.wi) { st.nextW = w; st.switchT = 0.3; say('沒有' + C.items[WEAP[st.wi].ammo].name + '了'); return; } }
function nextWeapon() { for (let k = 1; k <= 5; k++) { const w = (st.wi + k) % 5; if (st.own[w] && hasAmmo(w)) { if (w !== st.wi) { st.nextW = w; st.switchT = 0.3; GK.sfx('click'); } return; } } }
function wakeByNoise() { for (const f of st.foes) if (!f.dead && !f.awake && !f.barrel && st.flow[cellAt(f.x, f.y)] < 11) f.awake = true; }
function damageFoe(f, dmg, byPlayer) {
  if (f.dead) return;
  f.hp -= dmg; f.flashT = 0.08;
  if (f.barrel) { if (f.hp <= 0) { f.dead = true; f.boomT = 0.12; } return; }
  f.awake = true;
  if (f.hp <= 0) { f.dead = true; f.dieT = 0; f.st = 'die'; st.kills++; GK.sfx('explode');
    if (f.b.drop && Math.random() < 0.5) st.items.push({ t: f.b.drop, x: f.x, y: f.y, got: false, drop: true });
    if (f.b.boss) { st.bossAlive = false; say(C.boss.name + '倒下了！快去出口'); GK.shake(16, 1); GK.flash('#fff', 0.4); }
    return; }
  if (Math.random() < f.b.pain && f.st !== 'atk') { f.st = 'pain'; f.t = 0.25; } else if (Math.random() < f.b.pain * 0.5) { f.st = 'pain'; f.t = 0.2; }
}
function explode(x, y, dmg, rad, mine) {
  st.fx.push({ k: 'boom', x: x, y: y, z: 0.4, t: 0, big: true }); GK.sfx('explode');
  const dp = Math.hypot(st.x - x, st.y - y); if (dp < rad && los(x, y, st.x, st.y)) hurtPlayer(dmg * (1 - dp / rad) * (mine ? 0.5 : 1), x, y);
  if (dp < rad * 2) GK.shake(Math.max(2, 10 - dp * 2), 0.3);
  for (const f of st.foes) { if (f.dead) continue; const d = Math.hypot(f.x - x, f.y - y); if (d < rad + f.b.rad && los(x, y, f.x, f.y)) damageFoe(f, dmg * Math.max(0.15, 1 - d / rad) * (f.b.boss ? 0.85 : 1), mine); }
}

// ================= 每一格的更新 =================
function step(dt, inp) {
  st.time += dt; st.frame++;
  if (st.introT > 0) st.introT -= dt;
  if (st.msgT > 0) st.msgT -= dt; if (st.hurtT > 0) st.hurtT -= dt; if (st.pickT > 0) st.pickT -= dt; if (st.flashT > 0) st.flashT -= dt;
  if (st.gunFlash > 0) st.gunFlash -= dt; if (st.recoil > 0) st.recoil = Math.max(0, st.recoil - dt * 6);
  if (st.face.moodT > 0) { st.face.moodT -= dt; if (st.face.moodT <= 0 && st.face.mood !== 'dead') st.face.mood = ''; }
  st.face.t -= dt; if (st.face.t <= 0) { st.face.t = rr(0.8, 2); st.face.look = ['L', 'C', 'R', 'C'][Math.floor(Math.random() * 4)]; }
  // 光線（閃爍的房間、開槍的火光）
  const M = st.M, lit = st.lit, boost = st.flashT > 0 ? 0.22 : 0;
  for (let i = 0; i < G * G; i++) { const ro = M.roomOf[i]; let l = M.light[i]; if (ro > 0 && M.flick[ro] && ((st.time * 7 + ro * 13) % 5) < 0.6) l *= 0.45; lit[i] = l + boost; }
  if (st.dead || st.done) { stepWorld(dt); return; }
  // ---- 移動 ----
  st.a += inp.turn;
  const dx = Math.cos(st.a), dy = Math.sin(st.a), sp = 4.0 * dt;
  let mx = (dx * inp.fwd - dy * inp.side) * sp, my = (dy * inp.fwd + dx * inp.side) * sp;
  st.moveAmt = GK.lerp(st.moveAmt, Math.min(1, Math.hypot(inp.fwd, inp.side)), Math.min(1, dt * 8)); st.bob += dt * 9 * st.moveAmt;
  const R0 = 0.24;
  if (mx && freeFor(st.x + mx, st.y, R0) && !foeBlock(st.x + mx, st.y)) st.x += mx; else if (mx) bump(st.x + Math.sign(mx) * (R0 + 0.15), st.y);
  if (my && freeFor(st.x, st.y + my, R0) && !foeBlock(st.x, st.y + my)) st.y += my; else if (my) bump(st.x, st.y + Math.sign(my) * (R0 + 0.15));
  // 門：靠近就開（鎖著的要有鑰匙卡）
  for (const d of M.doors) {
    if (d.open >= 1) continue;
    const dd = Math.hypot(d.x + 0.5 - st.x, d.y + 0.5 - st.y);
    if (!d.opening && dd < 1.45) { if (!d.lock || st.keys[d.lock]) { d.opening = true; GK.sfx('click'); } else if (st.msgT <= 0.5) { say('這扇門要' + C.items[d.lock].name); GK.sfx('hurt'); } }
    if (d.opening) { d.open = Math.min(1, d.open + dt * 1.8); if (d.open >= 0.9) st.flowT = 0; }
  }
  // 危險地板
  const hz = M.haz[cellAt(st.x, st.y)];
  if (hz) { st.hazT -= dt; if (st.hazT <= 0) { st.hazT = 1; hurtPlayer(hz === 2 ? 10 : 5); } } else st.hazT = 0.3;
  // 撿東西
  for (const it of st.items) if (!it.got && Math.hypot(it.x - st.x, it.y - st.y) < 0.6) pickup(it);
  // ---- 換槍、開火 ----
  if (inp.next) nextWeapon();
  if (st.switchT > 0) { st.switchT -= dt; if (st.switchT <= 0.15 && st.nextW >= 0) { st.wi = st.nextW; st.nextW = -1; } }
  st.cd -= dt;
  if (inp.fire && st.cd <= 0 && st.switchT <= 0) fire();
  // 地圖探索
  stepWorld(dt);
}
function bump(x, y) {
  const i = cellAt(x, y);
  if (i === st.M.exit.y * G + st.M.exit.x) {
    if (st.bossAlive) { if (st.msgT <= 0.5) say('先打倒' + C.boss.name + '才能離開'); return; }
    finish();
  }
}
function foeBlock(x, y) { for (const f of st.foes) if (!f.dead && Math.hypot(f.x - x, f.y - y) < f.b.rad + 0.22) return true; return false; }
function stepWorld(dt) {
  st.flowT -= dt; if (st.flowT <= 0) { st.flowT = 0.35; computeFlow(); }
  // ---- 敵人 ----
  for (const f of st.foes) {
    if (f.flashT > 0) f.flashT -= dt;
    if (f.barrel) { if (f.dead && f.boomT > 0) { f.boomT -= dt; if (f.boomT <= 0) { f.gone = true; explode(f.x, f.y, 100, 2.4, false); } } continue; }
    if (f.dead) { f.dieT += dt; continue; }
    const b = f.b, d = Math.hypot(st.x - f.x, st.y - f.y);
    if (!f.awake) { f.t -= dt; if (f.t <= 0) { f.t = 0.25; if (d < 13 && los(f.x, f.y, st.x, st.y)) { f.awake = true; f.cd = rr(0.4, 1.2); } } continue; }
    if (st.dead) { f.st = 'walk'; continue; }
    if (f.st === 'pain') { f.t -= dt; if (f.t <= 0) f.st = 'walk'; continue; }
    if (f.st === 'atk') {
      const was = f.t; f.t -= dt;
      if (was > 0.18 && f.t <= 0.18) attack(f, d);
      if (f.t <= 0) { if (f.burst > 1) { f.burst--; f.t = 0.38; } else { f.st = 'walk'; f.cd = rr(b.cd[0], b.cd[1]); } }
      continue;
    }
    f.cd -= dt;
    const see = d < b.range + 2 && los(f.x, f.y, st.x, st.y);
    if (f.cd <= 0 && see && d < b.range && (b.atk !== 'bite' || d < b.range)) { f.st = 'atk'; f.t = b.atk === 'bite' ? 0.32 : 0.5; f.burst = b.burst || 1; continue; }
    // 移動：看得到就直接過去，看不到就沿著地圖找路
    let tx, ty;
    if (see && (b.atk === 'bite' || d > 3.5)) { tx = st.x; ty = st.y; }
    else if (see) { const a = Math.atan2(st.y - f.y, st.x - f.x) + Math.PI / 2 * (Math.sin(st.time * 0.9 + f.wob) > 0 ? 1 : -1); tx = f.x + Math.cos(a); ty = f.y + Math.sin(a); }
    else { const i = cellAt(f.x, f.y), fl = st.flow; let bi = i, bv = fl[i]; for (const j of [i + 1, i - 1, i + G, i - G]) if (fl[j] < bv) { bv = fl[j]; bi = j; } if (bi === i) continue; tx = (bi % G) + 0.5; ty = ((bi / G) | 0) + 0.5; }
    const a = Math.atan2(ty - f.y, tx - f.x), v = b.sp * dt * (see && b.atk !== 'bite' && d < 6 ? 0.6 : 1);
    const nx = f.x + Math.cos(a) * v, ny = f.y + Math.sin(a) * v, rad = Math.min(b.rad, 0.42);
    if (d > b.rad + 0.35 || b.atk !== 'bite') {
      if (freeFor(nx, f.y, rad) && Math.hypot(nx - st.x, f.y - st.y) > b.rad + 0.25) f.x = nx;
      if (freeFor(f.x, ny, rad) && Math.hypot(f.x - st.x, ny - st.y) > b.rad + 0.25) f.y = ny;
    }
    f.walk = (f.walk || 0) + v * 2.2;
  }
  // 敵人彼此推開
  const fs = st.foes;
  for (let i = 0; i < fs.length; i++) { const a = fs[i]; if (a.dead || a.barrel) continue; for (let j = i + 1; j < fs.length; j++) { const b = fs[j]; if (b.dead || b.barrel) continue; const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.b.rad + b.b.rad; if (d > 0.001 && d < m) { const p = (m - d) * 0.5 / d; if (freeFor(a.x - dx * p, a.y - dy * p, 0.25)) { a.x -= dx * p; a.y -= dy * p; } if (freeFor(b.x + dx * p, b.y + dy * p, 0.25)) { b.x += dx * p; b.y += dy * p; } } } }
  st.foes = st.foes.filter(function (f) { return !f.gone; });
  // ---- 飛行物 ----
  for (let i = st.projs.length - 1; i >= 0; i--) {
    const p = st.projs[i]; p.life -= dt; let hit = p.life <= 0;
    const n = Math.ceil(Math.hypot(p.vx, p.vy) * dt / 0.12);
    for (let k = 0; k < n && !hit; k++) {
      p.x += p.vx * dt / n; p.y += p.vy * dt / n;
      if (solid(p.x, p.y)) { hit = true; p.x -= p.vx * dt / n; p.y -= p.vy * dt / n; break; }
      if (p.mine) { for (const f of st.foes) if (!f.dead && Math.hypot(f.x - p.x, f.y - p.y) < f.b.rad + 0.1) { hit = true; if (!p.splash) damageFoe(f, p.dmg, true); break; } }
      else if (Math.hypot(st.x - p.x, st.y - p.y) < 0.35) { hit = true; if (!p.splash) hurtPlayer(p.dmg, p.x - p.vx, p.y - p.vy); }
    }
    if (hit) { st.projs.splice(i, 1); if (p.splash) explode(p.x, p.y, p.dmg + (p.mine ? 0 : 0), p.rad, p.mine); else st.fx.push({ k: p.k === 'pplasma' ? 'pplasma' : p.k === 'eplasma' ? 'eplasma' : 'boom', x: p.x, y: p.y, z: p.z, t: 0 }); }
  }
  for (let i = st.fx.length - 1; i >= 0; i--) { const e = st.fx[i]; e.t += dt; if (e.t > (e.k === 'boom' ? 0.45 : 0.3)) st.fx.splice(i, 1); }
  // 看過的地方（自動地圖用）在畫面時標記
}
function attack(f, d) {
  const b = f.b, a = Math.atan2(st.y - f.y, st.x - f.x) + rr(-0.05, 0.05);
  if (b.atk === 'hit') { GK.sfx('shoot'); if (los(f.x, f.y, st.x, st.y) && Math.random() < GK.clamp(1 - d / 20, 0.25, 0.85)) hurtPlayer(rr(b.dmg[0], b.dmg[1]), f.x, f.y); }
  else if (b.atk === 'bite') { if (d < b.range + 0.3) hurtPlayer(rr(b.dmg[0], b.dmg[1]), f.x, f.y); }
  else { const k = b.atk === 'fire' ? 'fire' : b.atk === 'plasma' ? 'eplasma' : 'rocket'; st.projs.push({ k: k, x: f.x + Math.cos(a) * (b.rad + 0.2), y: f.y + Math.sin(a) * (b.rad + 0.2), vx: Math.cos(a) * b.ps, vy: Math.sin(a) * b.ps, z: b.boss ? 0.9 : 0.55, mine: false, dmg: rr(b.dmg[0], b.dmg[1]), splash: k === 'rocket' ? 1 : 0, rad: 1.6, life: 5 }); if (k === 'rocket') GK.sfx('shoot'); }
}
function finish() {
  if (st.done) return; st.done = true; GK.sfx('win');
  const kp = st.foesTotal ? st.kills / st.foesTotal : 1, par = st.L.rooms * 22 + 30;
  st.result = { kp: kp, ip: st.itemsTotal ? st.itemsGot / st.itemsTotal : 1, time: st.time, par: par };
  const stars = 1 + (kp >= 0.8 ? 1 : 0) + (st.time <= par ? 1 : 0); st.result.stars = stars;
  if (stars > (save.stars[st.i] || 0)) save.stars[st.i] = stars;
  if (st.i + 1 < LEVELS.length) save.carry[st.i + 1] = { hp: Math.max(st.hp, 60), armor: st.armor, own: st.own.slice(), ammo: Object.assign({}, st.ammo), wi: st.wi };
  persist();
  setTimeout(function () { if (st && st.done) GK.go('result'); }, 900);
}
API.step = step; API.fire = fire; API.finish = finish;

// ================= 畫面 =================
let view = null, vctx = null, img = null, buf = null, zbuf = null, RW = 0, RH = 0, VW = 0, VH = 0;
function layout() {
  const land = GK.W > GK.H, hud = land ? 58 : 88; VW = GK.W; VH = GK.H - hud;
  const w = Math.round(Math.min(330, VW / (land ? 2.2 : 1.7))), h = Math.round(VH * w / VW);
  if (w !== RW || h !== RH) { RW = w; RH = h; view = canvas(RW, RH); vctx = view.getContext('2d'); img = vctx.createImageData(RW, RH); buf = new Uint32Array(img.data.buffer); zbuf = new Float32Array(RW); }
}
function shade(c, s) { const r = (c & 255) * s, g = (c >> 8 & 255) * s, b = (c >> 16 & 255) * s; return 0xff000000 | (b > 255 ? 255 : b) << 16 | (g > 255 ? 255 : g) << 8 | (r > 255 ? 255 : r); }
function fog(d) { return 1.5 / (1 + d * 0.32 + d * d * 0.012); }
function render3d() {
  layout();
  const M = st.M, T = st.T, lit = st.lit, seen = st.seen, wall = M.wall, tex = M.tex, haz = M.haz;
  const k = Math.tan((GK.W > GK.H ? 1.25 : 1.05) / 2), focal = RW / 2 / k;
  const dirX = Math.cos(st.a), dirY = Math.sin(st.a), plX = -dirY * k, plY = dirX * k, px = st.x, py = st.y;
  const bobY = Math.abs(Math.sin(st.bob)) * 2.2 * st.moveAmt * (RH / 300), hz = RH / 2 + bobY;
  const anim = (st.time * 12) | 0, FL = T.floorList, WL = T.wallList, ceil = T.ceil.px, fpx0 = FL[0].px, fpx1 = FL[1].px;
  // 地板、天花板
  const rlx = dirX - plX, rly = dirY - plY, rrx = dirX + plX, rry = dirY + plY;
  for (let y = 0; y < RH; y++) {
    const floor = y > hz, p = floor ? y - hz : hz - y; if (p < 0.5) { for (let x = 0, o = y * RW; x < RW; x++, o++) buf[o] = 0xff000000; continue; }
    const rowD = 0.5 * focal / p, fg = fog(rowD);
    let fx = px + rowD * rlx, fy = py + rowD * rly; const sx = rowD * (rrx - rlx) / RW, sy = rowD * (rry - rly) / RW;
    let o = y * RW;
    for (let x = 0; x < RW; x++, o++, fx += sx, fy += sy) {
      if (fx < 0 || fy < 0 || fx >= G || fy >= G) { buf[o] = 0xff000000; continue; }
      const cx = fx | 0, cy = fy | 0, i = cy * G + cx; let tx = ((fx - cx) * 64) | 0, ty = ((fy - cy) * 64) | 0;
      if (floor) { if (haz[i]) { tx = (tx + anim) & 63; ty = (ty + (anim >> 1)) & 63; buf[o] = shade(fpx1[(ty << 6) | tx], haz[i] === 2 ? 1.15 : (lit[i] * fg + 0.25)); } else buf[o] = shade(fpx0[(ty << 6) | tx], lit[i] * fg); }
      else buf[o] = shade(ceil[(ty << 6) | tx], lit[i] * fg * 0.9);
    }
  }
  // 牆壁（每一直行一條射線）
  for (let x = 0; x < RW; x++) {
    const camX = 2 * x / RW - 1, rdx = dirX + plX * camX, rdy = dirY + plY * camX;
    let mx = px | 0, my = py | 0; const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx), ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
    const stX = rdx < 0 ? -1 : 1, stY = rdy < 0 ? -1 : 1; let sdx = rdx < 0 ? (px - mx) * ddx : (mx + 1 - px) * ddx, sdy = rdy < 0 ? (py - my) * ddy : (my + 1 - py) * ddy;
    let side = 0, prev = my * G + mx, dist = 60, u = 0, tx = null;
    for (let n = 0; n < 90; n++) {
      if (sdx < sdy) { sdx += ddx; mx += stX; side = 0; } else { sdy += ddy; my += stY; side = 1; }
      if (mx < 0 || my < 0 || mx >= G || my >= G) break;
      const i = my * G + mx; seen[i] = 1;
      if (wall[i]) { dist = side === 0 ? sdx - ddx : sdy - ddy; let wx = side === 0 ? py + dist * rdy : px + dist * rdx; wx -= Math.floor(wx); u = (wx * 64) | 0; if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) u = 63 - u; tx = WL[tex[i] - 1]; break; }
      const d = st.doorAt[i];
      if (d && d.open < 1) {
        if (d.v) { const t = (mx + 0.5 - px) / rdx; if (t < sdy) { const fr = py + t * rdy - my; if (fr >= d.open) { dist = t; side = 0; u = ((fr - d.open) * 64) | 0; tx = d.lock ? T[d.lock] : T.door; break; } } }
        else { const t = (my + 0.5 - py) / rdy; if (t < sdx) { const fr = px + t * rdx - mx; if (fr >= d.open) { dist = t; side = 1; u = ((fr - d.open) * 64) | 0; tx = d.lock ? T[d.lock] : T.door; break; } } }
      }
      prev = i;
    }
    zbuf[x] = dist;
    if (!tx) continue;
    const lineH = focal / dist, top = hz - lineH / 2, s = lit[prev] * fog(dist) * (side ? 0.78 : 1) + (tx === T.exit ? 0.3 : 0), tp = tx.px, stepV = 64 / lineH;
    let y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(RH - 1, Math.floor(top + lineH)), v = (y0 - top) * stepV;
    u &= 63;
    for (let y = y0, o = y0 * RW + x; y <= y1; y++, o += RW, v += stepV) buf[o] = shade(tp[((v & 63) << 6) | u], s);
  }
  // 角色、物品、子彈、特效（遠的先畫）
  const list = [];
  const add = function (spr, x, y, z, hU, opt) { const rx = x - px, ry = y - py, dep = rx * dirX + ry * dirY; if (dep < 0.12 || dep > 30) return; list.push({ s: spr, dep: dep, lat: rx * -dirY + ry * dirX, z: z, h: hU, o: opt || 0, x: x, y: y }); };
  for (const it of st.items) if (!it.got) { const s = itemSpr(it.t), big = it.t[0] === 'w'; add(s, it.x, it.y, 0, s.h / 64 * (big ? 0.9 : 1.2), (it.t === 'mega' || it.t === 'red' || it.t === 'blue') ? { bright: true, bob: true } : 0); }
  for (const f of st.foes) {
    if (f.barrel) { if (!f.dead || f.boomT > 0) add(itemSpr('barrel'), f.x, f.y, 0, 0.62, { flash: f.flashT > 0 }); continue; }
    const S = foeSprites(f.id); let fr;
    if (f.dead) fr = S.die[Math.min(2, Math.floor(f.dieT / 0.14))];
    else if (f.st === 'atk') fr = f.t < 0.25 || f.b.atk === 'bite' ? S.atk : S.pain === S.atk ? S.w0 : S.w0;
    else if (f.st === 'pain') fr = S.pain;
    else fr = (Math.floor((f.walk || 0)) % 2) ? S.w1 : S.w0;
    if (f.st === 'atk' && f.b.atk !== 'bite' && f.t >= 0.25) fr = S.w0;
    add(fr, f.x, f.y, 0, f.b.h, { flash: f.flashT > 0, ghost: f.b.ghost && !f.dead, bright: f.st === 'atk' && f.t < 0.25 && f.b.atk !== 'bite' });
  }
  for (const p of st.projs) add(itemSpr(p.k === 'fire' ? (st.frame & 4 ? 'fire0' : 'fire1') : p.k), p.x, p.y, p.z - 0.15, 0.3, { bright: true });
  for (const e of st.fx) { const k = e.k === 'boom' ? 'boom' + Math.min(2, Math.floor(e.t / 0.15)) : e.k; add(itemSpr(k), e.x, e.y, e.z - (e.k === 'boom' ? 0.35 : 0.06), e.k === 'boom' ? (e.big ? 1.0 : 0.55) : 0.14, { bright: e.k !== 'blood' && e.k !== 'gblood' }); }
  list.sort(function (a, b) { return b.dep - a.dep; });
  for (const q of list) {
    const s = q.s, scale = focal / q.dep, sh2 = q.h * scale, sw = sh2 * s.w / s.h, bob = q.o && q.o.bob ? Math.sin(st.time * 4) * 0.05 : 0;
    const bottom = hz + (0.5 - q.z - bob) * scale, topY = bottom - sh2, cx = RW / 2 + q.lat / q.dep * focal, x0 = cx - sw / 2;
    const c0 = Math.max(0, Math.ceil(x0)), c1 = Math.min(RW - 1, Math.floor(x0 + sw)), r0 = Math.max(0, Math.ceil(topY)), r1 = Math.min(RH - 1, Math.floor(bottom));
    if (c0 > c1 || r0 > r1) continue;
    const L = q.o && q.o.bright ? 1.25 : lit[cellAt(q.x, q.y)] * fog(q.dep), fl = q.o && q.o.flash, gh = q.o && q.o.ghost, px2 = s.px, sw2 = s.w, du = s.w / sw, dv = s.h / sh2;
    for (let c = c0; c <= c1; c++) {
      if (q.dep >= zbuf[c]) continue; const tu = ((c - x0) * du) | 0; if (tu < 0 || tu >= sw2) continue;
      let v = (r0 - topY) * dv;
      for (let r = r0, o = r0 * RW + c; r <= r1; r++, o += RW, v += dv) {
        const tv = v | 0; if (tv >= s.h) break; const col = px2[tv * sw2 + tu]; if ((col >>> 24) < 128) continue;
        if (gh) { if ((r + c + st.frame) & 1) continue; buf[o] = shade(col, L * 0.35); continue; }
        buf[o] = fl ? shade(col, 2.2) : shade(col, L);
      }
    }
  }
  vctx.putImageData(img, 0, 0);
}
function drawGun(c) {
  const w = st.wi, sp = gunSpr(w, st.gunFlash > 0 ? 1 : 0), sc = Math.min(VW / 80 * 0.8, VH / 60 * 0.46);
  const sw = (st.switchT > 0 ? Math.sin(Math.min(1, st.switchT / 0.3) * Math.PI) : 0) * 60 * sc / 3;
  const bx = Math.cos(st.bob * 0.5) * 9 * st.moveAmt, by = Math.abs(Math.sin(st.bob * 0.5)) * 7 * st.moveAmt + st.recoil * 10 + sw;
  c.save(); c.imageSmoothingEnabled = false; c.drawImage(sp, VW / 2 - 40 * sc + bx, VH - 60 * sc + 4 + by, 80 * sc, 60 * sc); c.restore();
}
function num(c, v, x, y, size, col) { GK.text(String(Math.max(0, Math.round(v))), x, y, { size: size, color: col || '#ff3a2a', stroke: '#200' }); }
function drawHud(c) {
  const H = GK.H, W = GK.W, y0 = VH, hh = H - VH, land = W > H;
  const g = c.createLinearGradient(0, y0, 0, H); g.addColorStop(0, '#5a5650'); g.addColorStop(0.08, '#3a3732'); g.addColorStop(1, '#24221f'); c.fillStyle = g; c.fillRect(0, y0, W, hh);
  c.fillStyle = '#6e6a62'; c.fillRect(0, y0, W, 2);
  const cy = y0 + hh / 2 + 2, big = land ? 24 : 30;
  // 彈藥／生命／臉／護甲／鑰匙
  const col = [W * 0.12, W * 0.32, W * 0.5, W * 0.68, W * 0.88];
  const ammoN = WEAP[st.wi].ammo ? st.ammo[WEAP[st.wi].ammo] : '∞';
  GK.text(typeof ammoN === 'number' ? String(ammoN) : ammoN, col[0], cy - 4, { size: big, color: '#ff3a2a', stroke: '#200' }); GK.text(WEAP[st.wi].ammo ? C.items[WEAP[st.wi].ammo].name : C.weapons[0].name, col[0], cy + big * 0.62, { size: 11, color: '#d8c8a8' });
  num(c, st.hp, col[1], cy - 4, big, st.hp <= 25 ? '#ff6a4a' : '#ff3a2a'); GK.text('生命', col[1], cy + big * 0.62, { size: 11, color: '#d8c8a8' });
  const tier = st.hp > 80 ? 0 : st.hp > 60 ? 1 : st.hp > 40 ? 2 : st.hp > 20 ? 3 : 4;
  const face = faceSpr(tier, st.face.look, st.dead ? 'dead' : st.face.mood), fh = hh - 14, fw = fh * 0.8;
  c.fillStyle = '#1a1816'; c.fillRect(col[2] - fw / 2 - 3, y0 + 6, fw + 6, fh + 2); c.save(); c.imageSmoothingEnabled = false; c.drawImage(face, col[2] - fw / 2, y0 + 7, fw, fh); c.restore();
  num(c, st.armor, col[3], cy - 4, big, '#ff3a2a'); GK.text('護甲', col[3], cy + big * 0.62, { size: 11, color: '#d8c8a8' });
  ['blue', 'red'].forEach(function (k, i) { const x = col[4] - 12 + i * 24, y = cy - 14; c.fillStyle = st.keys[k] ? (k === 'red' ? '#e02a2a' : '#2a6ae0') : 'rgba(255,255,255,.08)'; c.fillRect(x - 9, y, 18, 12); if (st.keys[k]) { c.fillStyle = '#fff'; c.fillRect(x - 6, y + 3, 6, 3); } });
  for (let w = 1; w < 5; w++) GK.text(String(w + 1), col[4] - 30 + w * 12, cy + 14, { size: 12, color: st.wi === w ? '#ffe14d' : st.own[w] ? '#d8c8a8' : '#555' });
}
function drawOverlay(c) {
  const W = VW, H = VH;
  if (st.hurtT > 0) {
    const rel = Math.atan2(Math.sin(st.hurtA - st.a), Math.cos(st.hurtA - st.a)), a = st.hurtT / 0.5;
    c.fillStyle = 'rgba(200,0,0,' + (0.25 * a) + ')'; c.fillRect(0, 0, W, H);
    const ex = W / 2 + Math.sin(rel) * W * 0.42, ey = H / 2 - Math.cos(rel) * H * 0.42, g = c.createRadialGradient(ex, ey, 10, ex, ey, W * 0.35);
    g.addColorStop(0, 'rgba(255,0,0,' + 0.55 * a + ')'); g.addColorStop(1, 'rgba(255,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  if (st.pickT > 0) { c.fillStyle = 'rgba(255,220,80,' + st.pickT * 0.9 + ')'; c.fillRect(0, 0, W, H); }
  if (st.M.haz[cellAt(st.x, st.y)]) { c.fillStyle = st.M.haz[cellAt(st.x, st.y)] === 2 ? 'rgba(255,90,0,.18)' : 'rgba(60,220,40,.16)'; c.fillRect(0, 0, W, H); }
  // 準心
  c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(W / 2 - 7, H / 2); c.lineTo(W / 2 - 2, H / 2); c.moveTo(W / 2 + 2, H / 2); c.lineTo(W / 2 + 7, H / 2); c.moveTo(W / 2, H / 2 - 7); c.lineTo(W / 2, H / 2 - 2); c.moveTo(W / 2, H / 2 + 2); c.lineTo(W / 2, H / 2 + 7); c.stroke();
  if (st.msgT > 0) { c.globalAlpha = Math.min(1, st.msgT); GK.text(st.msg, 12, 70, { size: 15, align: 'left', color: '#ffe9a8' }); c.globalAlpha = 1; }
  GK.text(C.levels[st.i] + '　擊倒 ' + st.kills + '/' + st.foesTotal, 12, 22, { size: 12, align: 'left', color: '#d8d0c0' });
  if (st.introT > 0) {
    const a = Math.min(1, st.introT); c.globalAlpha = a; c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, H * 0.24, W, 90);
    GK.text('第 ' + (st.i + 1) + ' 關', W / 2, H * 0.24 + 22, { size: 14, color: '#ffb0a0' }); GK.text(C.levels[st.i], W / 2, H * 0.24 + 52, { size: 28, color: '#fff' });
    GK.text(st.M.keys.length ? '找到鑰匙卡、走到出口開關' : (st.L.boss ? '打倒' + C.boss.name + '，再找出口' : '找到出口開關'), W / 2, H * 0.24 + 78, { size: 12, color: '#ffe9a8' }); c.globalAlpha = 1;
  }
  if (st.time < 9 && !save.tut) { c.globalAlpha = Math.min(1, (9 - st.time) / 2); GK.text('左半邊：拖曳移動　右半邊：滑動轉頭', W / 2, H * 0.6, { size: 14 }); GK.text('紅色按鈕開火，🔄 換槍，🗺 地圖', W / 2, H * 0.6 + 22, { size: 14 }); c.globalAlpha = 1; }
}
function drawMap(c) {
  const W = VW, H = VH; c.fillStyle = 'rgba(0,0,0,.78)'; c.fillRect(0, 0, W, H);
  const s = Math.min(W, H) / 34, ox = W / 2 - st.x * s, oy = H / 2 - st.y * s, M = st.M;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const i = y * G + x; if (!st.seen[i]) continue; const X = ox + x * s, Y = oy + y * s; if (X < -s || Y < -s || X > W || Y > H) continue;
    const d = st.doorAt[i];
    if (M.wall[i]) { c.fillStyle = M.tex[i] === 4 ? '#3aff4a' : '#8a7a5a'; c.fillRect(X, Y, s, s); }
    else if (d && d.open < 1) { c.fillStyle = d.lock === 'red' ? '#ff3a3a' : d.lock === 'blue' ? '#3a7aff' : '#c8b060'; c.fillRect(X, Y, s, s); }
    else { c.fillStyle = M.haz[i] ? (M.haz[i] === 2 ? '#6a2a10' : '#1a4a10') : '#26241f'; c.fillRect(X, Y, s, s); }
  }
  for (const it of st.items) if (!it.got && (it.t === 'red' || it.t === 'blue') && st.seen[cellAt(it.x, it.y)]) { c.fillStyle = it.t === 'red' ? '#ff3a3a' : '#3a7aff'; c.beginPath(); c.arc(ox + it.x * s, oy + it.y * s, s * 0.45, 0, TAU); c.fill(); }
  c.save(); c.translate(W / 2, H / 2); c.rotate(st.a); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(s * 0.9, 0); c.lineTo(-s * 0.6, -s * 0.55); c.lineTo(-s * 0.6, s * 0.55); c.closePath(); c.fill(); c.restore();
  GK.text('自動地圖（綠色是出口）', W / 2, 26, { size: 14, color: '#ffe9a8' });
}

// ================= 場景 =================
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🔫 五把槍、六種敵人、六個關卡', '🗝️ 找鑰匙卡開門，走到出口開關', '⭐ 每關最多三顆星（過關、殺光、速度）'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('map'); } }] }); },
  draw(c) { const im = GK.img('bg'); GK.background('bg', ['#4a0a0a', '#0a0202'], GK.t * 8); if (!im) { for (let i = 0; i < 30; i++) { c.fillStyle = 'rgba(255,' + (80 + (i * 37) % 120) + ',20,' + (0.15 + (i % 5) * 0.06) + ')'; const x = (i * 97 + GK.t * 20) % (GK.W + 40) - 20, y = GK.H - ((i * 53 + GK.t * (30 + i % 7 * 10)) % (GK.H + 40)); c.beginPath(); c.arc(x, y, 2 + i % 3, 0, TAU); c.fill(); } } }
});
let rows = [];
GK.scene('map', {
  enter() { GK.music(false); },
  update() {
    const p = GK.pointer; if (!p.pressed) return;
    for (const r of rows) if (p.y > r.y && p.y < r.y + r.h && p.x > r.x && p.x < r.x + r.w) { if (!unlocked(r.i)) { GK.toast('先通過前一關', '#ff9c9c'); return; } GK.sfx('click'); levelMenu(r.i); return; }
    if (p.y > GK.H - 70) { GK.sfx('click'); save.skill = (save.skill + 1) % 3; persist(); }
  },
  draw(c) {
    GK.background('bg', ['#3a0808', '#0a0202']); c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, 0, GK.W, GK.H);
    GK.text(C.title, GK.W / 2, 50, { size: 30, color: '#ff5a3a' });
    let tot = 0; save.stars.forEach(function (s) { tot += s || 0; }); GK.text('★ ' + tot + ' / ' + LEVELS.length * 3, GK.W / 2, 86, { size: 16, color: '#ffd34d' });
    rows = []; const top = 110, gap = 8, h = Math.min(86, (GK.H - top - 90) / LEVELS.length - gap), w = Math.min(GK.W - 32, 460), x = (GK.W - w) / 2;
    LEVELS.forEach(function (L, i) {
      const y = top + i * (h + gap), open = unlocked(i), got = save.stars[i] || 0; rows.push({ x: x, y: y, w: w, h: h, i: i });
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, open ? '#5a2a20' : '#2a2422'); g.addColorStop(1, open ? '#2a1210' : '#161210'); GK.roundRect(x, y, w, h, 12, g, open ? '#a0503a' : '#3a3230');
      const T = themeTex(L.th); c.save(); c.imageSmoothingEnabled = false; c.globalAlpha = open ? 1 : 0.3; c.drawImage(T.walls[0].cv, x + 8, y + 8, h - 16, h - 16); c.restore();
      GK.text((i + 1) + '. ' + C.levels[i], x + h + 4, y + h * 0.38, { size: 18, align: 'left', color: open ? '#fff' : '#777' });
      GK.text(open ? (L.boss ? '魔王關' : L.keys + ' 張鑰匙卡・' + L.foes + ' 個敵人') : '🔒 先通過前一關', x + h + 4, y + h * 0.72, { size: 12, align: 'left', color: open ? '#e8c8b0' : '#666' });
      for (let k = 0; k < 3; k++) GK.text('★', x + w - 70 + k * 22, y + h / 2, { size: 20, color: k < got ? '#ffd34d' : 'rgba(255,255,255,.18)' });
    });
    GK.roundRect(GK.W / 2 - 110, GK.H - 62, 220, 44, 12, '#3a3a48', '#888'); GK.text('難度：' + SKILLS[save.skill].name + '（點一下切換）', GK.W / 2, GK.H - 40, { size: 14 });
  }
});
function levelMenu(i) {
  const L = LEVELS[i], got = save.stars[i] || 0, foes = L.pool.map(function (p) { return foeCfg(p[0]).name; });
  GK.menu({ title: (i + 1) + '. ' + C.levels[i], subtitle: got ? '最佳 ' + '★'.repeat(got) + '☆'.repeat(3 - got) : '還沒過關',
    lines: ['會遇到：' + foes.join('、') + (L.boss ? '，還有' + C.boss.name + '（' + C.boss.desc + '）' : ''), L.weapon > 0 ? '這關找得到：' + C.weapons[L.weapon].name : '', L.haz ? '⚠️ 小心' + (L.haz === 2 ? '岩漿' : '毒液') + '地板' : '', '難度：' + SKILLS[save.skill].name].filter(Boolean),
    buttons: [{ text: '出發！', onClick() { GK.go('play', { i: i }); } }, { text: '回選單', style: 'gray', onClick() { GK.hideMenu(); } }] });
}
let btnFire = null, btnNext = null, btnMap = null, stick = null;
GK.scene('play', { pausable: true,
  enter(arg) {
    arg = arg || { i: st ? st.i : 0 };
    startLevel(arg.i || 0, arg.carry);
    stick = GK.joystick('left'); btnFire = GK.vbutton('開火', 0.85, 0.7, 40, '#e0402a'); btnNext = GK.vbutton('🔄', 0.62, 0.78, 24, '#5a7aa0'); btnMap = GK.vbutton('🗺', 0.08, 0.1, 22, '#5a6a5a');
    GK.music(true);
  },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return;
    // 按鈕位置跟著畫面大小
    btnFire.fx = 1 - 62 / GK.W; btnFire.fy = (VH - 70) / GK.H; btnNext.fx = 1 - 136 / GK.W; btnNext.fy = (VH - 38) / GK.H; btnMap.fx = 34 / GK.W; btnMap.fy = 96 / GK.H;
    if (btnMap.pressed) { st.map = !st.map; GK.sfx('click'); }
    const p = GK.pointer, k = GK.keys; let turn = 0;
    if (p.down && p.startX >= GK.W / 2 && p.y < VH) { if (st.lookX != null) turn += (p.x - st.lookX) * 0.0075; st.lookX = p.x; } else st.lookX = null;
    turn += ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)) * 2.6 * dt;
    const inp = { turn: turn, fwd: -stick.y + ((k.w || k.ArrowUp) ? 1 : 0) - ((k.s || k.ArrowDown) ? 1 : 0), side: stick.x + (k.d ? 1 : 0) - (k.a ? 1 : 0), fire: btnFire.down || !!k[' '], next: btnNext.pressed || !!k.q };
    inp.fwd = GK.clamp(inp.fwd, -1, 1); inp.side = GK.clamp(inp.side, -1, 1);
    if (k.q) k.q = false;
    step(Math.min(dt, 0.05), inp);
    if (st.time > 12 && !save.tut) { save.tut = 1; persist(); }
  },
  draw(c) {
    if (!st) return;
    render3d();
    c.save(); c.imageSmoothingEnabled = false; c.drawImage(view, 0, 0, VW, VH); c.restore();
    if (!st.map) drawGun(c);
    drawOverlay(c);
    if (st.map) drawMap(c);
    if (st.dead) { c.fillStyle = 'rgba(120,0,0,.35)'; c.fillRect(0, 0, VW, VH); }
    drawHud(c);
  }
});
GK.scene('dead', {
  enter() { GK.menu({ title: '你陣亡了', subtitle: C.levels[st.i] + '・擊倒 ' + st.kills + '/' + st.foesTotal, lines: ['小提示：', '・惡魔犬血很厚，用' + C.weapons[1].name + '近距離打', '・躲在柱子後面讓火球打不到你', '・油桶附近的敵人，射油桶一次炸光', '・難度可以在選單切換'],
    buttons: [{ text: '再試一次', onClick() { GK.go('play', { i: st.i, carry: st.carry }); } }, { text: '回選單', style: 'gray', onClick() { GK.go('map'); } }] }); },
  draw(c) { if (view) { c.save(); c.imageSmoothingEnabled = false; c.drawImage(view, 0, 0, VW, VH); c.restore(); } c.fillStyle = 'rgba(90,0,0,.6)'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('result', {
  enter() {
    const r = st.result, last = st.i === LEVELS.length - 1, mm = Math.floor(r.time / 60), ss = Math.floor(r.time % 60), pm = Math.floor(r.par / 60), ps = Math.floor(r.par % 60);
    GK.menu({ title: last ? '地獄被你踏平了！' : '任務完成', subtitle: '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars),
      lines: [C.levels[st.i], '擊倒：' + Math.round(r.kp * 100) + '%' + (r.kp >= 0.8 ? '　★' : '（80% 拿星）'), '道具：' + Math.round(r.ip * 100) + '%', '時間：' + mm + ':' + String(ss).padStart(2, '0') + '　標準 ' + pm + ':' + String(ps).padStart(2, '0') + (r.time <= r.par ? '　★' : '')],
      buttons: (last ? [] : [{ text: '下一關', onClick() { GK.go('play', { i: st.i + 1 }); } }]).concat([{ text: '回選單', style: 'blue', onClick() { GK.go('map'); } }, { text: '再玩一次', style: 'gray', onClick() { GK.go('play', { i: st.i, carry: st.carry }); } }]) });
  },
  draw(c) { if (view) { c.save(); c.imageSmoothingEnabled = false; c.drawImage(view, 0, 0, VW, VH); c.restore(); } c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
