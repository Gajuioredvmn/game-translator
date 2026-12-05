/* 武俠 RPG（完整版）：四章主線、城鎮／野外／山寨地圖、點一下就走過去、隊友跟在後面、NPC 對話、客棧藥鋪兵器鋪、
 * 三人隊伍、回合制戰鬥（武功、中毒、點穴、護體）、升級學新武功、寶箱、魔王戰、自動存檔。畫面全部用程式畫。 */
(function () {
'use strict';
const C = GK.config({
  title: '江湖行', subtitle: '一劍一酒走天涯', story: '少年離開師門，為了查明師父遇害的真相，踏上了險惡的江湖路。',
  party: [
    { id: 'hero', name: '少俠', desc: '劍法均衡，攻守兼備' },
    { id: 'healer', name: '蘇小妹', desc: '神醫之女，會醫術和暗器' },
    { id: 'blade', name: '鐵刀客', desc: '力大無窮的豪爽刀客' }
  ],
  skills: [
    { name: '燕返', desc: '快劍兩連擊' }, { name: '劍氣縱橫', desc: '劍氣攻擊全部敵人' }, { name: '點穴', desc: '有機會讓敵人動不了' }, { name: '萬劍歸宗', desc: '絕招，重創全部敵人' },
    { name: '回春術', desc: '回復一人氣血' }, { name: '梅花針', desc: '暗器，讓敵人中毒' }, { name: '清心訣', desc: '回復全隊氣血並解毒' }, { name: '起死回生', desc: '救活倒下的隊友' },
    { name: '狂刀', desc: '重重的一刀' }, { name: '鐵布衫', desc: '全隊受到的傷害減少' }, { name: '旋風斬', desc: '攻擊全部敵人' }, { name: '破軍', desc: '絕招，重創一人並破甲' }
  ],
  chapters: [
    { name: '初入江湖', text: '師父臨死前只說了三個字：「黑風寨」。你決定先到臨安城打聽消息。' },
    { name: '血刀之謎', text: '黑風寨主臨死前供出，指使他的是血刀門的人。血刀門就在洛陽城外。' },
    { name: '苗疆蠱影', text: '血刀老祖身上帶著五毒教的令牌。你們一路往南，來到苗疆。' },
    { name: '光明頂決戰', text: '原來一切的幕後黑手，是魔教教主。決戰之地，就在雪峰上的光明頂。' }
  ],
  towns: [{ name: '臨安城' }, { name: '洛陽城' }, { name: '苗疆寨' }, { name: '雪峰鎮' }],
  fields: [{ name: '黑風林' }, { name: '嵩山古道' }, { name: '瘴氣沼澤' }, { name: '冰封雪原' }],
  dungeons: [{ name: '黑風寨' }, { name: '血刀門' }, { name: '五毒洞' }, { name: '光明頂' }],
  enemies: [
    { id: 'bandit', name: '山賊' }, { id: 'wolf', name: '野狼' }, { id: 'snake', name: '毒蛇' },
    { id: 'assassin', name: '刺客' }, { id: 'monk', name: '惡僧' }, { id: 'tiger', name: '猛虎' },
    { id: 'scorpion', name: '巨蠍' }, { id: 'shaman', name: '蠱師' }, { id: 'zombie', name: '殭屍' },
    { id: 'guard', name: '魔教護法' }, { id: 'shadow', name: '鬼影刺客' }, { id: 'golem', name: '石傀儡' }
  ],
  bosses: [
    { id: 'b0', name: '黑風寨主', say: '想知道是誰殺了你師父？先過我這關！' },
    { id: 'b1', name: '血刀老祖', say: '嘿嘿，又來一個送死的。' },
    { id: 'b2', name: '五毒教主', say: '中了我的毒，神仙也救不了你們。' },
    { id: 'b3', name: '魔教教主', say: '你師父太多管閒事了。今天，你們也一起上路吧！' }
  ],
  items: [
    { id: 'potion', name: '金創藥', desc: '回復一人 80 氣血' }, { id: 'elixir', name: '大還丹', desc: '回復一人 300 氣血' },
    { id: 'ginseng', name: '人參', desc: '回復一人 40 內力' }, { id: 'revive', name: '九轉還魂丹', desc: '救活倒下的隊友' }
  ],
  weapons: [
    { name: '鐵劍' }, { name: '青鋼劍' }, { name: '龍泉劍' }, { name: '倚天劍' },
    { name: '竹扇' }, { name: '玉骨扇' }, { name: '冰蠶扇' }, { name: '天香扇' },
    { name: '鐵刀' }, { name: '鬼頭刀' }, { name: '玄鐵刀' }, { name: '屠龍刀' }
  ],
  armors: [{ name: '布衣' }, { name: '皮甲' }, { name: '軟蝟甲' }, { name: '金絲甲' }],
  ending: { text: '魔教覆滅，師仇得報。江湖從此流傳著你們的故事。' }
}, ['party', 'skills', 'chapters', 'towns', 'fields', 'dungeons', 'enemies', 'bosses', 'items', 'weapons', 'armors']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2, T = 32;
function rng(seed) { let s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
function rr(a, b) { return a + Math.random() * (b - a); }
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

// ================= 數值 =================
// 角色成長：[第一級, 每升一級加多少]
const CH = {
  hero: { hp: [130, 17], mp: [40, 5], atk: [17, 3.4], def: [7, 1.5], spd: [12, 0.6], skills: [0, 1, 2, 3], learn: [1, 3, 6, 10], wpn: 0 },
  healer: { hp: [95, 12], mp: [60, 7], atk: [11, 2.2], def: [5, 1.2], spd: [14, 0.7], skills: [4, 5, 6, 7], learn: [1, 2, 5, 9], wpn: 4 },
  blade: { hp: [165, 21], mp: [30, 4], atk: [21, 4.0], def: [9, 1.8], spd: [9, 0.5], skills: [8, 9, 10, 11], learn: [1, 4, 7, 11], wpn: 8 }
};
// 武功效果：mp 內力、mul 威力、all 全體、hits 連擊、heal 回復、stun 點穴、poison 中毒、guard 護體、revive 救人、brk 破甲
const SK = [
  { mp: 6, mul: 0.85, hits: 2 }, { mp: 11, mul: 0.95, all: true }, { mp: 8, mul: 1.0, stun: 0.6 }, { mp: 26, mul: 2.0, all: true },
  { mp: 6, heal: 0.35, healAdd: 35, ally: true }, { mp: 5, mul: 0.8, poison: 0.9 }, { mp: 15, heal: 0.3, healAdd: 25, all: true, ally: true, cure: true }, { mp: 20, revive: 0.5, ally: true, dead: true },
  { mp: 7, mul: 1.85 }, { mp: 9, guard: 3, all: true, ally: true }, { mp: 14, mul: 1.2, all: true }, { mp: 22, mul: 3.0, brk: 3 }
];
const WPN_ATK = [6, 15, 28, 46], ARM_DEF = [4, 10, 19, 30], WPN_COST = [80, 260, 700, 1600], ARM_COST = [60, 220, 600, 1400];
const ITEM = { potion: { heal: 80, cost: 20 }, elixir: { heal: 300, cost: 90 }, ginseng: { mp: 40, cost: 45 }, revive: { revive: 0.5, cost: 150 } };
const ITEM_IDS = ['potion', 'elixir', 'ginseng', 'revive'];
function itemName(id) { return C.items[ITEM_IDS.indexOf(id)].name; }
// 敵人（第幾章出現）
const FOES = {
  bandit: { hp: 62, atk: 15, def: 4, spd: 10, exp: 13, silver: 12, ch: 0 }, wolf: { hp: 46, atk: 14, def: 2, spd: 17, exp: 11, silver: 4, ch: 0 },
  snake: { hp: 40, atk: 12, def: 3, spd: 13, exp: 12, silver: 5, poison: 0.35, ch: 0 },
  assassin: { hp: 120, atk: 30, def: 8, spd: 19, exp: 34, silver: 26, crit: 0.2, ch: 1 }, monk: { hp: 190, atk: 27, def: 14, spd: 8, exp: 38, silver: 24, heal: true, ch: 1 },
  tiger: { hp: 210, atk: 34, def: 9, spd: 14, exp: 44, silver: 10, ch: 1 },
  scorpion: { hp: 260, atk: 40, def: 16, spd: 15, poison: 0.5, exp: 70, silver: 20, ch: 2 }, shaman: { hp: 240, atk: 34, def: 12, spd: 12, aoe: true, exp: 74, silver: 40, ch: 2 },
  zombie: { hp: 400, atk: 44, def: 20, spd: 6, exp: 82, silver: 18, ch: 2 },
  guard: { hp: 460, atk: 48, def: 26, spd: 13, exp: 120, silver: 60, ch: 3 }, shadow: { hp: 340, atk: 56, def: 18, spd: 22, crit: 0.25, exp: 125, silver: 55, ch: 3 },
  golem: { hp: 760, atk: 52, def: 38, spd: 5, exp: 150, silver: 30, ch: 3 }
};
const FOE_IDS = ['bandit', 'wolf', 'snake', 'assassin', 'monk', 'tiger', 'scorpion', 'shaman', 'zombie', 'guard', 'shadow', 'golem'];
const BOSS = [
  { hp: 620, atk: 26, def: 9, spd: 12, exp: 120, silver: 150, aoe: 0.3, summon: 'bandit', look: 'b0' },
  { hp: 1500, atk: 46, def: 16, spd: 15, exp: 360, silver: 400, aoe: 0.35, crit: 0.2, look: 'b1' },
  { hp: 2600, atk: 60, def: 22, spd: 14, exp: 800, silver: 800, aoe: 0.35, poison: 0.6, summon: 'scorpion', look: 'b2' },
  { hp: 4400, atk: 80, def: 30, spd: 17, exp: 0, silver: 0, aoe: 0.4, crit: 0.15, heal: true, look: 'b3' }
];
function expNext(lv) { return Math.round(26 * Math.pow(lv, 1.75)); }

// ================= 存檔 =================
let save = null;
function newSave() {
  return { ch: 0, area: 'town', pos: null, silver: 60, items: { potion: 4, elixir: 0, ginseng: 1, revive: 0 }, party: ['hero'], chars: { hero: mkChar('hero', 1), healer: mkChar('healer', 2), blade: mkChar('blade', 4) }, chests: {}, flags: {}, bossDone: [], done: false, gid: 1 };
}
function mkChar(id, lv) { const c = { id: id, lv: lv, exp: 0, w: 0, a: 0, hp: 0, mp: 0, st: {} }; c.hp = maxHp(c); c.mp = maxMp(c); return c; }
function g(c, k) { const b = CH[c.id][k]; return Math.round(b[0] + b[1] * (c.lv - 1)); }
function maxHp(c) { return g(c, 'hp'); }
function maxMp(c) { return g(c, 'mp'); }
function atkOf(c) { return g(c, 'atk') + WPN_ATK[c.w]; }
function defOf(c) { return g(c, 'def') + ARM_DEF[c.a]; }
function persist() { GK.save('rpg', save); }
function loadSave() { const s = GK.load('rpg', null); if (s && s.chars && s.party) return s; return null; }

// ================= 畫圖：地圖格子 =================
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const DPR = Math.min(window.devicePixelRatio || 1, 2);
function tileCv(draw) { const cv = canvas(T * DPR, T * DPR), c = cv.getContext('2d'); c.scale(DPR, DPR); draw(c); return cv; }
function shd(col, p) { return GK.shade(col, p); }
function speck(c, col, n, r, seed) { const R = rng(seed); c.fillStyle = col; for (let i = 0; i < n; i++) { c.fillRect(R() * T, R() * T, r, r); } }
const PAL = [
  { grass: '#69b04e', grass2: '#5a9e42', tall: '#4b8a36', tree: ['#2f7a34', '#3f9a42', '#57b84f'], trunk: '#6b4a2a', water: '#3a8ad0', path: '#c9a96a', rock: '#8a8a86', wall: '#7a7068', floor: '#8a7a62', sky: ['#8fd0ff', '#d8f0ff'], ground: '#5a9e42', kind: 'round' },
  { grass: '#86a85a', grass2: '#7a9a50', tall: '#6a8a44', tree: ['#3a6a34', '#4a7c3c', '#5a9048'], trunk: '#5a4030', water: '#4a90c0', path: '#b89a6a', rock: '#9a948a', wall: '#6a5a50', floor: '#7a6a5a', sky: ['#b0c8e0', '#f0e8d8'], ground: '#7a9a50', kind: 'pine' },
  { grass: '#56804a', grass2: '#4a7040', tall: '#3e6236', tree: ['#2a5030', '#36603a', '#456e44'], trunk: '#4a3a2a', water: '#4a7a5a', path: '#8a7a5a', rock: '#6a6a5e', wall: '#4e5a46', floor: '#5e5a48', sky: ['#8aa890', '#c8d8b8'], ground: '#4a7040', kind: 'willow' },
  { grass: '#e8eef4', grass2: '#d8e2ec', tall: '#c8d6e2', tree: ['#2c5a4a', '#386a58', '#4a7a66'], trunk: '#5a4a40', water: '#8ab8d8', path: '#b8c4d0', rock: '#9aa4b0', wall: '#6a6a7a', floor: '#8a8a9a', sky: ['#c8d8f0', '#f4f8ff'], ground: '#d8e2ec', kind: 'snowpine' }
];
const TILES = {};
function tiles(ch) {
  if (TILES[ch]) return TILES[ch];
  const P = PAL[ch], o = {};
  o.grass = [0, 1, 2].map(function (k) { return tileCv(function (c) { c.fillStyle = P.grass; c.fillRect(0, 0, T, T); speck(c, P.grass2, 14, 2, 11 + k); speck(c, shd(P.grass, 0.18), 8, 1.5, 31 + k); if (k === 2) { const R = rng(5); for (let i = 0; i < 4; i++) { c.fillStyle = ['#ff8ab0', '#fff', '#ffd34a'][i % 3]; c.beginPath(); c.arc(4 + R() * 24, 4 + R() * 24, 1.8, 0, TAU); c.fill(); } } }); });
  o.tall = tileCv(function (c) { c.drawImage(o.grass[0], 0, 0, T, T); c.strokeStyle = P.tall; c.lineWidth = 1.6; const R = rng(9); for (let i = 0; i < 12; i++) { const x = R() * T, y = 8 + R() * 24; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 2, y - 5, x + (R() - 0.5) * 6, y - 9); c.stroke(); } });
  o.water = [0, 1].map(function (k) { return tileCv(function (c) { c.fillStyle = P.water; c.fillRect(0, 0, T, T); c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = 1.4; for (let i = 0; i < 3; i++) { const y = 6 + i * 10 + k * 4; c.beginPath(); c.moveTo(3 + k * 5, y); c.quadraticCurveTo(9 + k * 5, y - 3, 15 + k * 5, y); c.stroke(); } }); });
  o.path = tileCv(function (c) { c.fillStyle = P.path; c.fillRect(0, 0, T, T); speck(c, shd(P.path, -0.15), 10, 2, 7); speck(c, shd(P.path, 0.2), 6, 2, 8); });
  o.bridge = tileCv(function (c) { c.drawImage(o.water[0], 0, 0, T, T); c.fillStyle = '#9a6a3a'; c.fillRect(0, 2, T, 28); c.fillStyle = '#7a5028'; for (let x = 0; x < T; x += 6) c.fillRect(x, 2, 1.5, 28); c.fillStyle = '#5a3a1a'; c.fillRect(0, 2, T, 3); c.fillRect(0, 27, T, 3); });
  o.stone = tileCv(function (c) { c.fillStyle = '#a8a294'; c.fillRect(0, 0, T, T); c.strokeStyle = '#8a8476'; c.lineWidth = 1; c.strokeRect(0.5, 0.5, 15, 15); c.strokeRect(16.5, 0.5, 15, 15); c.strokeRect(8.5, 16.5, 15, 15); c.strokeRect(-7.5, 16.5, 15, 15); c.strokeRect(24.5, 16.5, 15, 15); speck(c, '#b8b2a4', 8, 2, 3); });
  o.wall = tileCv(function (c) { c.fillStyle = shd(P.wall, -0.3); c.fillRect(0, 0, T, T); for (let y = 0; y < 4; y++) for (let x = -1; x < 3; x++) { c.fillStyle = shd(P.wall, ((x + y) % 3) * 0.06); c.fillRect(x * 16 + (y % 2) * 8 + 1, y * 8 + 1, 14, 6); } c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 28, T, 4); });
  o.floor = tileCv(function (c) { c.fillStyle = shd(P.floor, 0.12); c.fillRect(0, 0, T, T); speck(c, shd(P.floor, -0.2), 14, 2.5, 21); speck(c, shd(P.floor, 0.15), 8, 2, 22); });
  o.rock = tileCv(function (c) { c.drawImage(o.grass[0], 0, 0, T, T); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(16, 26, 13, 4, 0, 0, TAU); c.fill(); c.fillStyle = P.rock; c.beginPath(); c.moveTo(4, 25); c.lineTo(8, 10); c.lineTo(18, 5); c.lineTo(27, 12); c.lineTo(29, 25); c.closePath(); c.fill(); c.fillStyle = shd(P.rock, 0.25); c.beginPath(); c.moveTo(8, 10); c.lineTo(18, 5); c.lineTo(19, 14); c.lineTo(11, 17); c.closePath(); c.fill(); });
  o.cwall = tileCv(function (c) { c.fillStyle = shd(P.rock, -0.62); c.fillRect(0, 0, T, T); const R = rng(4); for (let i = 0; i < 6; i++) { c.fillStyle = shd(P.rock, (R() - 0.6) * 0.5); c.beginPath(); c.ellipse(R() * T, R() * T, 6 + R() * 6, 4 + R() * 5, R() * 3, 0, TAU); c.fill(); } c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, 24, T, 8); c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(0, 0, T, 3); });
  // 樹：當成物件畫（會蓋到上面一格）
  o.tree = (function () { const cv = canvas(T * DPR, T * 2 * DPR), c = cv.getContext('2d'); c.scale(DPR, DPR); const L = P.tree;
    c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(16, 58, 12, 4.5, 0, 0, TAU); c.fill(); c.fillStyle = P.trunk; c.fillRect(13, 42, 6, 16);
    if (P.kind === 'pine' || P.kind === 'snowpine') { [[16, 46, 15, 14, L[0]], [16, 36, 12, 13, L[1]], [16, 26, 9, 12, L[2]]].forEach(function (q) { c.fillStyle = q[4]; c.beginPath(); c.moveTo(q[0] - q[2], q[1]); c.lineTo(q[0] + q[2], q[1]); c.lineTo(q[0], q[1] - q[3]); c.closePath(); c.fill(); if (P.kind === 'snowpine') { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(q[0] - q[2] * 0.45, q[1] - q[3] * 0.5); c.lineTo(q[0] + q[2] * 0.45, q[1] - q[3] * 0.5); c.lineTo(q[0], q[1] - q[3]); c.closePath(); c.fill(); } }); }
    else if (P.kind === 'willow') { c.fillStyle = L[0]; c.beginPath(); c.ellipse(16, 30, 14, 14, 0, 0, TAU); c.fill(); c.strokeStyle = L[2]; c.lineWidth = 1.5; for (let i = -10; i <= 10; i += 3) { c.beginPath(); c.moveTo(16 + i, 24); c.quadraticCurveTo(16 + i * 1.2, 40, 16 + i * 1.1, 50); c.stroke(); } }
    else { [[16, 34, 14, L[0]], [10, 28, 9, L[1]], [22, 27, 9, L[1]], [16, 22, 9, L[2]]].forEach(function (q) { c.fillStyle = q[3]; c.beginPath(); c.arc(q[0], q[1], q[2], 0, TAU); c.fill(); }); c.fillStyle = 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(13, 20, 4, 0, TAU); c.fill(); }
    return cv; })();
  return (TILES[ch] = o);
}
// 房子（中式屋頂）
function houseCv(w, kind, ch) {
  const W = w * T, H = 3 * T + 10, cv = canvas(W * DPR, H * DPR), c = cv.getContext('2d'); c.scale(DPR, DPR);
  const roof = ch === 3 ? '#5a6a80' : ch === 2 ? '#6a4a30' : '#4a5468', wallc = ch === 2 ? '#c8a878' : '#efe6d4';
  c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(4, H - 8, W - 4, 8);
  c.fillStyle = wallc; c.fillRect(4, T + 10, W - 8, 2 * T - 10);
  c.fillStyle = '#7a3a24'; for (let x = 4; x < W - 4; x += T) c.fillRect(x, T + 10, 5, 2 * T - 10); c.fillRect(W - 9, T + 10, 5, 2 * T - 10); c.fillRect(4, H - 14, W - 8, 4);
  // 窗
  c.fillStyle = '#5a3a24'; for (let x = 14; x < W - 30; x += T * 2) { c.fillRect(x, T + 26, 16, 12); c.fillStyle = '#f0d898'; c.fillRect(x + 2, T + 28, 12, 8); c.fillStyle = '#5a3a24'; c.fillRect(x + 7, T + 28, 2, 8); }
  // 門
  const dx = Math.floor(w / 2) * T; c.fillStyle = '#5a2a18'; c.fillRect(dx + 5, T * 2 + 2, T - 10, T - 6); c.fillStyle = '#8a4a28'; c.fillRect(dx + 7, T * 2 + 4, (T - 14) / 2 - 1, T - 10); c.fillRect(dx + T / 2 + 1, T * 2 + 4, (T - 14) / 2 - 1, T - 10);
  // 屋頂：彎起來的屋簷
  c.fillStyle = roof; c.beginPath(); c.moveTo(-2, T + 14); c.quadraticCurveTo(6, T + 6, 14, T + 6); c.lineTo(W - 14, T + 6); c.quadraticCurveTo(W - 6, T + 6, W + 2, T + 14); c.lineTo(W - 10, 10); c.lineTo(10, 10); c.closePath(); c.fill();
  c.strokeStyle = shd(roof, -0.35); c.lineWidth = 1.2; for (let x = 12; x < W - 10; x += 5) { c.beginPath(); c.moveTo(x, 12); c.lineTo(x + (x - W / 2) * 0.08, T + 7); c.stroke(); }
  c.fillStyle = shd(roof, -0.4); c.fillRect(8, 6, W - 16, 6); c.beginPath(); c.moveTo(6, 6); c.quadraticCurveTo(2, 2, 0, -2); c.lineTo(10, 6); c.fill(); c.beginPath(); c.moveTo(W - 6, 6); c.quadraticCurveTo(W - 2, 2, W, -2); c.lineTo(W - 10, 6); c.fill();
  // 招牌
  const sign = { inn: '客棧', drug: '藥鋪', smith: '兵器', elder: '府邸' }[kind];
  if (sign) { c.fillStyle = '#2a1a10'; c.fillRect(W / 2 - 22, T + 12, 44, 15); c.fillStyle = '#e8c060'; c.font = 'bold 11px "Noto Sans TC",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(sign, W / 2, T + 20); }
  // 燈籠
  if (kind === 'inn') [12, W - 12].forEach(function (x) { c.fillStyle = '#d02a20'; c.beginPath(); c.ellipse(x, T + 26, 4, 6, 0, 0, TAU); c.fill(); c.fillStyle = '#ffd34a'; c.fillRect(x - 3, T + 25, 6, 1.5); });
  return cv;
}

// ================= 畫圖：人物（Q 版） =================
const LOOK = {
  hero: { skin: '#f2c9a0', hair: '#2a2420', hs: 'knot', robe: '#3a6ab0', robe2: '#e8e4d8', sash: '#c0302a', wpn: 'sword' },
  healer: { skin: '#f6d2b0', hair: '#2a2024', hs: 'long', robe: '#e88aa8', robe2: '#fff0f4', sash: '#7a3a8a', wpn: 'fan' },
  blade: { skin: '#d8a070', hair: '#1a1612', hs: 'wild', robe: '#7a4a2a', robe2: '#c8a870', sash: '#2a2a2a', wpn: 'saber', beard: true },
  elder: { skin: '#f0c8a0', hair: '#e8e8e8', hs: 'knot', robe: '#6a5a8a', robe2: '#d8d0e8', sash: '#3a2a4a', wpn: 'staff', beard: true, white: true },
  shop: { skin: '#f0c49a', hair: '#2a2420', hs: 'hat', robe: '#8a6a3a', robe2: '#e8d8b8', sash: '#5a3a1a' },
  villager: { skin: '#f0c49a', hair: '#3a2a20', hs: 'bun', robe: '#5a8a6a', robe2: '#e8e0c8', sash: '#3a5a3a' },
  girl: { skin: '#f6d2b0', hair: '#2a2024', hs: 'twin', robe: '#e0a040', robe2: '#fff4d8', sash: '#c0503a' },
  bandit: { skin: '#d8a070', hair: '#1a1612', hs: 'band', robe: '#5a4a3a', robe2: '#8a7a5a', sash: '#8a2a2a', wpn: 'saber', beard: true },
  assassin: { skin: '#e0b088', hair: '#111', hs: 'hood', robe: '#2a2a34', robe2: '#4a4a5a', sash: '#a02a2a', wpn: 'dagger', mask: true },
  monk: { skin: '#d89a68', hair: '#d89a68', hs: 'bald', robe: '#c8782a', robe2: '#e8a84a', sash: '#8a3a1a', wpn: 'staff' },
  shaman: { skin: '#c88a5a', hair: '#2a1a10', hs: 'feather', robe: '#3a6a5a', robe2: '#8ac0a0', sash: '#c0a020', wpn: 'staff' },
  zombie: { skin: '#9ab0a0', hair: '#1a1a1a', hs: 'qing', robe: '#2a3a5a', robe2: '#4a5a7a', sash: '#8a6a2a', talisman: true },
  guard: { skin: '#d8a070', hair: '#1a1612', hs: 'helm', robe: '#6a1a1a', robe2: '#2a2a2a', sash: '#d0a020', wpn: 'spear' },
  shadow: { skin: '#c0c0d0', hair: '#111', hs: 'hood', robe: '#1a1a24', robe2: '#3a3a4a', sash: '#6a2aa0', wpn: 'dagger', mask: true, ghost: true },
  b0: { skin: '#c88a5a', hair: '#1a1612', hs: 'wild', robe: '#3a3a2a', robe2: '#6a5a3a', sash: '#c0302a', wpn: 'saber', beard: true, big: true },
  b1: { skin: '#d8b090', hair: '#e8e8e8', hs: 'wild', robe: '#8a1010', robe2: '#3a0a0a', sash: '#1a1a1a', wpn: 'saber', beard: true, big: true, aura: '#ff3a2a' },
  b2: { skin: '#e8c0a0', hair: '#3a1a4a', hs: 'long', robe: '#4a2a6a', robe2: '#8a5ab0', sash: '#30c060', wpn: 'fan', big: true, aura: '#6aff4a' },
  b3: { skin: '#e8d0b8', hair: '#111', hs: 'crown', robe: '#1a1a1a', robe2: '#8a1a1a', sash: '#d0a020', wpn: 'sword', big: true, aura: '#a04aff' }
};
function el(c, x, y, rx, ry, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); }
// (0,0) 是腳底中間，高度約 36。dir：down／up／side（面向右）
function drawChibi(c, L, dir, fr) {
  const step = fr === 1 ? 1.5 : fr === 2 ? -1.5 : 0;
  c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.ellipse(0, 0, 9, 3, 0, 0, TAU); c.fill();
  // 腳
  c.fillStyle = '#2a2420'; if (dir === 'side') { c.fillRect(-4 + step, -6, 4, 6); c.fillRect(1 - step, -6, 4, 6); } else { c.fillRect(-5, -6 + (step > 0 ? -1 : 0), 4, 6); c.fillRect(1, -6 + (step < 0 ? -1 : 0), 4, 6); }
  // 身體（長袍）
  c.fillStyle = L.robe; c.beginPath(); c.moveTo(-8, -4); c.lineTo(8, -4); c.lineTo(6, -18); c.lineTo(-6, -18); c.closePath(); c.fill();
  c.fillStyle = L.robe2; if (dir !== 'up') { c.beginPath(); c.moveTo(-2, -18); c.lineTo(2, -18); c.lineTo(0, -12); c.closePath(); c.fill(); }
  c.fillStyle = L.sash; c.fillRect(-7, -11, 14, 2.5);
  // 手
  c.fillStyle = L.robe; if (dir === 'side') { c.fillRect(-2 + step * 0.5, -17, 4, 9); el(c, 0 + step * 0.5, -8, 2, 2, L.skin); } else { c.fillRect(-10, -17, 3.5, 9); c.fillRect(6.5, -17, 3.5, 9); el(c, -8.3, -8, 2, 2, L.skin); el(c, 8.3, -8, 2, 2, L.skin); }
  // 頭
  const hy = -26;
  el(c, 0, hy, 9, 8.5, L.skin);
  const hairC = L.hair;
  if (L.hs === 'bald') { c.fillStyle = 'rgba(0,0,0,.25)'; for (let i = -1; i <= 1; i++) c.fillRect(-1 + i * 3, hy - 7, 1.5, 1.5); }
  else if (L.hs === 'hood') { c.fillStyle = L.robe; c.beginPath(); c.arc(0, hy, 10, Math.PI * 0.95, Math.PI * 2.05); c.fill(); c.fillRect(-10, hy - 1, 3, 8); c.fillRect(7, hy - 1, 3, 8); }
  else if (L.hs === 'helm') { c.fillStyle = '#5a5a60'; c.beginPath(); c.arc(0, hy - 1, 9.5, Math.PI, 0); c.fill(); c.fillStyle = '#d0a020'; c.fillRect(-1.5, hy - 14, 3, 5); }
  else if (L.hs === 'hat') { c.fillStyle = '#3a2a1a'; c.fillRect(-9, hy - 7, 18, 3); c.fillRect(-6, hy - 12, 12, 6); }
  else if (L.hs === 'qing') { c.fillStyle = '#2a2a3a'; c.fillRect(-9, hy - 9, 18, 6); c.fillRect(-3, hy - 13, 6, 4); el(c, 0, hy - 14, 2, 2, '#c02a2a'); }
  else if (L.hs === 'crown') { c.fillStyle = hairC; c.beginPath(); c.arc(0, hy - 1, 9, Math.PI, 0); c.fill(); c.fillStyle = '#d0a020'; c.beginPath(); c.moveTo(-5, hy - 8); c.lineTo(-5, hy - 14); c.lineTo(-2, hy - 11); c.lineTo(0, hy - 16); c.lineTo(2, hy - 11); c.lineTo(5, hy - 14); c.lineTo(5, hy - 8); c.closePath(); c.fill(); }
  else { c.fillStyle = hairC; c.beginPath(); c.arc(0, hy - 1, 9.3, Math.PI * 1.02, Math.PI * 1.98); c.fill();
    if (dir === 'up') el(c, 0, hy, 9, 8.5, hairC);
    if (L.hs === 'knot') { el(c, 0, hy - 10, 3.5, 3, hairC); c.fillStyle = L.sash; c.fillRect(-3, hy - 9, 6, 1.5); }
    if (L.hs === 'bun') el(c, 0, hy - 10, 3.5, 3, hairC);
    if (L.hs === 'long') { c.fillRect(-9, hy - 2, 3, 13); c.fillRect(6, hy - 2, 3, 13); if (dir === 'up') c.fillRect(-7, hy, 14, 12); }
    if (L.hs === 'twin') { el(c, -9, hy - 6, 3.5, 3.5, hairC); el(c, 9, hy - 6, 3.5, 3.5, hairC); }
    if (L.hs === 'wild') { for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 4 - 2, hy - 7); c.lineTo(i * 4.5, hy - 13); c.lineTo(i * 4 + 2, hy - 7); c.fill(); } }
    if (L.hs === 'band') { c.fillStyle = L.sash; c.fillRect(-9, hy - 6, 18, 2.5); }
    if (L.hs === 'feather') { ['#ff5a3a', '#ffd34a', '#3ab0ff'].forEach(function (col, i) { c.fillStyle = col; c.beginPath(); c.ellipse(-4 + i * 4, hy - 12, 1.6, 5, (i - 1) * 0.4, 0, TAU); c.fill(); }); }
  }
  if (dir !== 'up') {
    const ex = dir === 'side' ? 3 : 0;
    if (L.mask) { c.fillStyle = '#1a1a1a'; c.fillRect(-8 + ex, hy + 1, 16, 5); }
    c.fillStyle = L.ghost ? '#c8a0ff' : '#1a1410'; if (dir === 'side') { c.fillRect(4, hy - 2, 2, 3); } else { c.fillRect(-4, hy - 2, 2, 3); c.fillRect(2, hy - 2, 2, 3); }
    if (L.beard) { c.fillStyle = L.white ? '#eee' : hairC; c.beginPath(); c.moveTo(-5 + ex, hy + 4); c.lineTo(5 + ex, hy + 4); c.lineTo(ex, hy + 10); c.closePath(); c.fill(); }
    if (L.talisman) { c.fillStyle = '#f0d060'; c.fillRect(-3, hy - 6, 6, 13); c.fillStyle = '#c02a2a'; c.fillRect(-1, hy - 4, 2, 8); }
    if (!L.beard && !L.mask) { c.fillStyle = 'rgba(220,100,100,.35)'; c.fillRect(-7 + ex, hy + 2, 3, 2); c.fillRect(4 + ex, hy + 2, 3, 2); }
  }
}
// 戰鬥用：側面、拿武器、有姿勢。facing 1 = 面向右
function drawFighter(c, L, pose, t) {
  const big = L.big ? 1.35 : 1; c.save(); c.scale(big, big);
  if (L.aura) { c.globalAlpha = 0.25 + Math.sin(t * 4) * 0.1; el(c, 0, -20, 18, 24, L.aura); c.globalAlpha = 1; }
  if (L.ghost) c.globalAlpha = 0.75;
  const lunge = pose === 'atk' ? 4 : 0;
  c.translate(lunge, pose === 'hurt' ? 0 : -Math.abs(Math.sin(t * 3)) * 1);
  if (pose === 'dead') { c.rotate(-1.35); c.translate(-14, -4); }
  drawChibi(c, L, 'side', pose === 'walk' ? (Math.floor(t * 8) % 2) + 1 : 0);
  // 武器
  c.save(); c.translate(1, -13); c.rotate(pose === 'atk' ? 0.3 : pose === 'cast' ? -1.2 : -0.6);
  if (L.wpn === 'sword') { c.fillStyle = '#e8eef4'; c.fillRect(2, -1.2, 18, 2.4); c.fillStyle = '#c0a030'; c.fillRect(0, -3, 2.5, 6); c.fillStyle = '#5a3a1a'; c.fillRect(-4, -1, 4, 2); }
  else if (L.wpn === 'saber') { c.fillStyle = '#d8dee4'; c.beginPath(); c.moveTo(2, -2); c.quadraticCurveTo(14, -4, 20, -1); c.lineTo(19, 2.5); c.quadraticCurveTo(10, 2, 2, 2); c.closePath(); c.fill(); c.fillStyle = '#5a3a1a'; c.fillRect(-4, -1, 6, 2.5); }
  else if (L.wpn === 'fan') { c.fillStyle = '#f4ecd8'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 9, -0.9, 0.9); c.closePath(); c.fill(); c.strokeStyle = '#8a6a3a'; c.lineWidth = 0.8; for (let a = -0.8; a <= 0.81; a += 0.4) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); c.stroke(); } }
  else if (L.wpn === 'staff') { c.fillStyle = '#7a5a2a'; c.fillRect(-8, -1, 30, 2.4); c.fillStyle = '#d0a020'; c.fillRect(20, -2, 3, 4.4); }
  else if (L.wpn === 'dagger') { c.fillStyle = '#d8dee4'; c.fillRect(2, -1, 9, 2); c.fillStyle = '#3a2a1a'; c.fillRect(-2, -1, 4, 2); }
  else if (L.wpn === 'spear') { c.fillStyle = '#6a4a2a'; c.fillRect(-10, -1, 32, 2); c.fillStyle = '#d8dee4'; c.beginPath(); c.moveTo(22, -3); c.lineTo(28, 0); c.lineTo(22, 3); c.closePath(); c.fill(); c.fillStyle = '#c02a2a'; c.fillRect(19, -2.5, 3, 5); }
  c.restore();
  c.restore();
}
// 野獸
function drawBeast(c, id, pose, t) {
  const a = pose === 'atk' ? 6 : 0, b = Math.sin(t * 6) * (pose === 'walk' ? 1.5 : 0.6);
  c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.ellipse(0, 0, 16, 4, 0, 0, TAU); c.fill();
  c.save(); c.translate(a, 0); if (pose === 'dead') { c.scale(1, -1); c.translate(0, 10); }
  if (id === 'wolf' || id === 'tiger') {
    const body = id === 'wolf' ? '#7a7a80' : '#e08a30', dark = id === 'wolf' ? '#4a4a50' : '#2a1a10', big = id === 'tiger' ? 1.25 : 1;
    c.scale(big, big);
    c.fillStyle = dark; c.fillRect(-12, -9, 3, 9); c.fillRect(-6 + b, -9, 3, 9); c.fillRect(5 - b, -9, 3, 9); c.fillRect(10, -9, 3, 9);
    el(c, 0, -13, 15, 7, body); el(c, 16, -18, 7, 6, body);
    c.fillStyle = body; c.beginPath(); c.moveTo(13, -22); c.lineTo(14, -28); c.lineTo(17, -23); c.fill(); c.beginPath(); c.moveTo(17, -23); c.lineTo(19, -29); c.lineTo(21, -22); c.fill();
    el(c, 22, -16, 4, 3, shd(body, 0.2)); c.fillStyle = '#111'; c.fillRect(24.5, -17.5, 2, 2); el(c, 18, -20, 1.4, 1.4, pose === 'atk' ? '#ff3a2a' : '#ffd020');
    c.strokeStyle = body; c.lineWidth = 3; c.beginPath(); c.moveTo(-14, -14); c.quadraticCurveTo(-22, -18 + b, -24, -24); c.stroke();
    if (id === 'tiger') { c.fillStyle = dark; for (let i = -10; i <= 8; i += 5) c.fillRect(i, -19, 2, 8); c.fillStyle = '#fff'; el(c, 2, -9, 9, 2.5, '#f8f0e0'); }
    if (pose === 'atk') { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(22, -14); c.lineTo(26, -14); c.lineTo(24, -11); c.fill(); }
  } else if (id === 'snake') {
    c.strokeStyle = '#4a9a3a'; c.lineWidth = 6; c.lineCap = 'round'; c.beginPath(); c.moveTo(-16, -3); c.quadraticCurveTo(-8, -10 + b, 0, -3); c.quadraticCurveTo(8, 4, 10, -10 - a); c.stroke();
    c.strokeStyle = '#2a6a2a'; c.lineWidth = 1.5; c.setLineDash([2, 3]); c.stroke(); c.setLineDash([]);
    el(c, 12, -14 - a, 5, 4, '#5aaa4a'); c.fillStyle = '#ffd020'; c.fillRect(13, -16 - a, 2, 2); c.strokeStyle = '#d02a2a'; c.lineWidth = 1; c.beginPath(); c.moveTo(17, -13 - a); c.lineTo(21, -12 - a); c.stroke();
  } else if (id === 'scorpion') {
    c.fillStyle = '#5a3a2a'; for (let i = -1; i <= 1; i++) { c.fillRect(-8 + i * 6, -5, 2, 5); c.fillRect(-6 + i * 6 + b, -5, 2, 5); }
    el(c, -2, -8, 13, 5, '#7a4a30'); el(c, 12, -9, 5, 4, '#7a4a30');
    c.strokeStyle = '#7a4a30'; c.lineWidth = 4; c.beginPath(); c.moveTo(-13, -9); c.quadraticCurveTo(-24, -20, -16, -30 + (pose === 'atk' ? 6 : 0)); c.quadraticCurveTo(-10, -32, -6, -26); c.stroke();
    el(c, -6, -25, 2.5, 2.5, '#d02a2a');
    c.fillStyle = '#6a3a24'; c.beginPath(); c.moveTo(16, -10); c.lineTo(24, -14); c.lineTo(22, -8); c.lineTo(26, -6); c.lineTo(18, -6); c.fill();
    c.fillStyle = '#111'; c.fillRect(14, -11, 1.5, 1.5);
  } else if (id === 'golem') {
    c.scale(1.4, 1.4);
    c.fillStyle = '#6a6a70'; c.fillRect(-9, -8, 6, 8); c.fillRect(3, -8, 6, 8);
    c.fillStyle = '#8a8a90'; c.fillRect(-11, -26, 22, 18); c.fillStyle = '#7a7a80'; c.fillRect(-15, -24, 5, 14); c.fillRect(10 + (pose === 'atk' ? 3 : 0), -24, 5, 14);
    c.fillStyle = '#9a9aa0'; c.fillRect(-7, -36, 14, 11); c.fillStyle = '#4af0ff'; c.fillRect(-4, -32, 2.5, 2.5); c.fillRect(1.5, -32, 2.5, 2.5);
    c.strokeStyle = '#4a4a50'; c.lineWidth = 1; c.beginPath(); c.moveTo(-8, -20); c.lineTo(-2, -14); c.lineTo(4, -22); c.stroke();
  }
  c.restore();
}
function drawFoe(c, f, pose, t) { const id = f.look; if (id === 'wolf' || id === 'tiger' || id === 'snake' || id === 'scorpion' || id === 'golem') drawBeast(c, id, pose, t); else drawFighter(c, LOOK[id], pose, t); }

// ================= 地圖產生 =================
// 格子：0 草 1 草叢 2 樹 3 水 4 路 5 橋 6 石頭 7 石板 8 城牆 9 洞穴地面 10 洞穴牆 11 房子 12 出口
const SOLID = new Set([2, 3, 6, 8, 10, 11]);
function town(ch) {
  const w = 22, h = 24, t = new Uint8Array(w * h).fill(7), R = rng(100 + ch);
  for (let x = 0; x < w; x++) { t[x] = 8; t[(h - 1) * w + x] = 8; } for (let y = 0; y < h; y++) { t[y * w] = 8; t[y * w + w - 1] = 8; }
  const gate = { x: 11, y: h - 1 }; t[gate.y * w + gate.x] = 12; t[gate.y * w + gate.x - 1] = 12;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (R() < 0.12 && (y < 7 || y > 15) && Math.abs(x - 11) > 2) t[y * w + x] = 0;
  for (let y = 16; y < h - 1; y++) { t[y * w + 10] = 7; t[y * w + 11] = 7; }
  const houses = [{ x: 2, y: 2, w: 5, kind: 'inn' }, { x: 9, y: 2, w: 4, kind: 'elder' }, { x: 15, y: 2, w: 5, kind: 'drug' }, { x: 2, y: 10, w: 4, kind: 'smith' }, { x: 16, y: 10, w: 4, kind: 'house' }];
  houses.forEach(function (q) { for (let y = q.y; y < q.y + 3; y++) for (let x = q.x; x < q.x + q.w; x++) t[y * w + x] = 11; q.door = { x: q.x + Math.floor(q.w / 2), y: q.y + 2 }; q.cv = houseCv(q.w, q.kind, ch); });
  const deco = [];
  [[8, 7], [13, 7], [8, 15], [14, 15], [2, 17], [19, 17], [4, 20], [17, 20], [8, 20], [14, 20]].forEach(function (p) { if (t[p[1] * w + p[0]] !== 11) { t[p[1] * w + p[0]] = 2; deco.push({ k: 'tree', x: p[0], y: p[1] }); } });
  t[12 * w + 11] = 6; // 井（當石頭）
  const npcs = [
    { look: 'elder', x: 10, y: 6, role: 'elder', still: true },
    { look: 'shop', x: 4, y: 6, role: 'inn', still: true }, { look: 'shop', x: 17, y: 6, role: 'drug', still: true }, { look: 'shop', x: 3, y: 14, role: 'smith', still: true },
    { look: 'villager', x: 7, y: 11, role: 'talk', lines: 0 }, { look: 'girl', x: 15, y: 16, role: 'talk', lines: 1 }, { look: 'villager', x: 12, y: 9, role: 'talk', lines: 2 }
  ];
  return { kind: 'town', w: w, h: h, t: t, houses: houses, npcs: npcs, chests: [], deco: deco, start: { x: 11, y: h - 3 }, exits: [{ x: 11, y: h - 1, to: 'field' }, { x: 10, y: h - 1, to: 'field' }] };
}
function field(ch) {
  const w = 30, h = 44, t = new Uint8Array(w * h), R = rng(200 + ch * 17);
  for (let i = 0; i < w * h; i++) t[i] = R() < 0.08 ? 0 : 0;
  // 噪聲：樹林和草叢
  const blob = function (k, n, rad) { for (let i = 0; i < n; i++) { const cx = R() * w, cy = R() * h, r0 = 1.5 + R() * rad; for (let y = Math.floor(cy - r0); y <= cy + r0; y++) for (let x = Math.floor(cx - r0); x <= cx + r0; x++) if (x >= 0 && y >= 0 && x < w && y < h && Math.hypot(x - cx, y - cy) < r0 && R() < 0.85) t[y * w + x] = k; } };
  blob(1, 22, 3.5); blob(2, 26, 2.6);
  for (let i = 0; i < 24; i++) { const x = Math.floor(R() * w), y = Math.floor(R() * h); if (t[y * w + x] === 0) t[y * w + x] = 6; }
  // 河
  const ry = 18 + Math.floor(R() * 6); for (let x = 0; x < w; x++) { const y = ry + Math.round(Math.sin(x * 0.4) * 1.3); t[y * w + x] = 3; t[(y + 1) * w + x] = 3; }
  // 邊界
  for (let x = 0; x < w; x++) { t[x] = 2; t[(h - 1) * w + x] = 2; } for (let y = 0; y < h; y++) { t[y * w] = 2; t[y * w + w - 1] = 2; }
  // 主要道路：從下方到上方，彎彎曲曲
  let x = 15, y = h - 1; const path = [];
  while (y > 0) { path.push([x, y]); t[y * w + x] = t[y * w + x] === 3 ? 5 : 4; if (t[y * w + x + 1] !== 5 && x + 1 < w - 1 && t[y * w + x + 1] !== 3) t[y * w + x + 1] = 4; if (R() < 0.35 && y % 3 === 0 && (y < ry - 2 || y > ry + 4)) { const nx = GK.clamp(x + (R() < 0.5 ? -1 : 1) * (1 + Math.floor(R() * 3)), 3, w - 4); while (x !== nx) { x += Math.sign(nx - x); t[y * w + x] = t[y * w + x] === 3 ? 5 : 4; } } y--; }
  t[0 * w + x] = 12; t[0 * w + x + 1] = 12; t[(h - 1) * w + 15] = 12; t[(h - 1) * w + 16] = 12;
  for (const q of path) if (t[q[1] * w + q[0]] === 3) t[q[1] * w + q[0]] = 5;
  // 河上的橋
  for (let xx = 0; xx < w; xx++) for (let yy = ry - 2; yy < ry + 4; yy++) { const i = yy * w + xx; if ((t[i] === 4 || t[i] === 5) && (t[i - w] === 3 || t[i + w] === 3 || t[i] === 5)) t[i] = t[i] === 3 ? 5 : t[i]; }
  path.forEach(function (q) { const i = q[1] * w + q[0]; if (t[i] === 3) t[i] = 5; });
  // 寶箱：路旁的空地
  const chests = []; const reach = flood({ w: w, h: h, t: t }, 15, h - 2);
  for (let k = 0; k < 40 && chests.length < 3; k++) { const cx = 2 + Math.floor(R() * (w - 4)), cy = 2 + Math.floor(R() * (h - 4)), i = cy * w + cx; if ((t[i] === 0 || t[i] === 1) && reach[i] && Math.abs(cx - 15) > 3) chests.push({ x: cx, y: cy, id: 'f' + ch + '_' + chests.length }); }
  return { kind: 'field', w: w, h: h, t: t, chests: chests, npcs: [], houses: [], deco: [], start: { x: 15, y: h - 2 }, top: { x: x, y: 1 }, exits: [{ x: 15, y: h - 1, to: 'town' }, { x: 16, y: h - 1, to: 'town' }, { x: x, y: 0, to: 'dungeon' }, { x: x + 1, y: 0, to: 'dungeon' }] };
}
function dungeon(ch) {
  const w = 28, h = 34, t = new Uint8Array(w * h).fill(10), R = rng(300 + ch * 31);
  // 魔王房在上面
  const bx = 9, by = 2, bw = 10, bh = 6;
  for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) t[y * w + x] = 9;
  // 從下面一路挖到魔王房，再挖幾條支線
  const dig = function (x, y, tx, ty, wig) { let n = 0; while ((x !== tx || y !== ty) && n++ < 600) { t[y * w + x] = 9; if (R() < 0.5) t[y * w + x + 1] = 9; if (R() < wig) x = GK.clamp(x + (R() < 0.5 ? -1 : 1), 2, w - 3); else if (R() < 0.5 && x !== tx) x += Math.sign(tx - x); else if (y !== ty) y += Math.sign(ty - y); else x += Math.sign(tx - x); } t[y * w + x] = 9; };
  dig(14, h - 2, 14, by + bh, 0.45);
  const caves = [];
  for (let k = 0; k < 5; k++) { const sx = 4 + Math.floor(R() * (w - 8)), sy = 10 + Math.floor(R() * (h - 16)); const ex = GK.clamp(sx + Math.floor((R() - 0.5) * 14), 2, w - 3), ey = GK.clamp(sy + Math.floor((R() - 0.5) * 8), 9, h - 3); dig(sx, sy, ex, ey, 0.3); dig(sx, sy, 14, sy, 0.2); caves.push([ex, ey]); for (let y = ey - 1; y <= ey + 1; y++) for (let x = ex - 1; x <= ex + 1; x++) t[y * w + x] = 9; }
  for (let x = 13; x <= 15; x++) t[(h - 1) * w + x] = 12;
  const reach = flood({ w: w, h: h, t: t }, 14, h - 2);
  const chests = []; caves.forEach(function (q, i) { const j = q[1] * w + q[0]; if (reach[j] && chests.length < 3) chests.push({ x: q[0], y: q[1], id: 'd' + ch + '_' + i }); });
  const deco = []; for (let k = 0; k < 18; k++) { const x = 1 + Math.floor(R() * (w - 2)), y = 1 + Math.floor(R() * (h - 2)); if (t[y * w + x] === 10 && t[(y + 1) * w + x] === 9) deco.push({ k: 'torch', x: x, y: y }); }
  return { kind: 'dungeon', w: w, h: h, t: t, chests: chests, npcs: [], houses: [], deco: deco, start: { x: 14, y: h - 2 }, boss: { x: 14, y: by + 1 }, exits: [{ x: 13, y: h - 1, to: 'field2' }, { x: 14, y: h - 1, to: 'field2' }, { x: 15, y: h - 1, to: 'field2' }] };
}
function flood(M, sx, sy) { const r = new Uint8Array(M.w * M.h), q = [sy * M.w + sx]; r[q[0]] = 1; while (q.length) { const i = q.pop(), x = i % M.w; for (const j of [x + 1 < M.w ? i + 1 : -1, x > 0 ? i - 1 : -1, i + M.w, i - M.w]) { if (j < 0 || j >= M.w * M.h || r[j] || SOLID.has(M.t[j])) continue; r[j] = 1; q.push(j); } } return r; }

// ================= 狀態 =================
let map = null, hero = null, trail = [], party = [], dlg = null, steps = 0, encT = 0, moveQ = [], pendingAct = null, camX = 0, camY = 0;
const API = window.__rpg = { get save() { return save; }, set save(v) { save = v; }, get map() { return map; }, get hero() { return hero; }, CH: CH, FOES: FOES, BOSS: BOSS, SK: SK };
function areaName() { const c = save.ch; return save.area === 'town' ? C.towns[c].name : save.area === 'field' ? C.fields[c].name : C.dungeons[c].name; }
function enter(area, at) {
  dlg = null; save.area = area; const ch = save.ch;
  map = area === 'town' ? town(ch) : area === 'field' ? field(ch) : dungeon(ch);
  const p = at || map.start; hero = { x: p.x, y: p.y, px: p.x, py: p.y, dir: 'up', t: 0, moving: false };
  trail = []; for (let i = 0; i < 6; i++) trail.push({ x: p.x, y: p.y + 0 }); moveQ = []; pendingAct = null;
  map.npcs.forEach(function (n) { n.px = n.x; n.py = n.y; n.dir = 'down'; n.t = Math.random() * 3; });
  encT = 10 + Math.floor(Math.random() * 10);
  save.pos = { x: p.x, y: p.y }; persist();
  banner(areaName());
}
let bannerT = 0, bannerText = '';
function banner(s) { bannerText = s; bannerT = 2.4; }
function solidAt(x, y) { if (x < 0 || y < 0 || x >= map.w || y >= map.h) return true; const v = map.t[y * map.w + x]; if (SOLID.has(v)) return true; if (map.chests.some(function (c) { return c.x === x && c.y === y; })) return true; if (map.npcs.some(function (n) { return n.x === x && n.y === y; })) return true; if (map.boss && !bossDone() && map.boss.x === x && map.boss.y === y) return true; return false; }
function bossDone() { return save.bossDone.indexOf(save.ch) >= 0; }
function bfs(tx, ty) {
  const W = map.w, H = map.h, s = hero.y * W + hero.x, prev = new Int32Array(W * H).fill(-1); prev[s] = s; const q = [s]; let h = 0;
  const goal = ty * W + tx, goalSolid = solidAt(tx, ty) && map.t[goal] !== 12;
  while (h < q.length) {
    const i = q[h++], x = i % W, y = (i / W) | 0;
    const done = goalSolid ? (Math.abs(x - tx) + Math.abs(y - ty) === 1) : i === goal;
    if (done) { const p = []; for (let j = i; j !== s; j = prev[j]) p.unshift([j % W, (j / W) | 0]); return p; }
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + d[0], ny = y + d[1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (prev[j] >= 0) continue; if (solidAt(nx, ny) && map.t[j] !== 12) continue; prev[j] = i; q.push(j); }
  }
  return null;
}
function tapTile(tx, ty) {
  if (tx === hero.x && ty === hero.y) return;
  const p = bfs(tx, ty); if (!p) return;
  moveQ = p; pendingAct = solidAt(tx, ty) ? { x: tx, y: ty } : null;
  if (!p.length && pendingAct) { face(tx, ty); interact(tx, ty); pendingAct = null; }
}
function face(tx, ty) { const dx = tx - hero.x, dy = ty - hero.y; hero.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'); }
function say(lines, done) { dlg = { lines: lines, i: 0, ch: 0, done: done }; }
function interact(x, y) {
  const n = map.npcs.find(function (q) { return q.x === x && q.y === y; });
  if (n) { npcTalk(n); return; }
  const c = map.chests.find(function (q) { return q.x === x && q.y === y; });
  if (c) { openChest(c); return; }
  if (map.boss && map.boss.x === x && map.boss.y === y && !bossDone()) { const B = C.bosses[save.ch]; say([{ n: B.name, s: B.say }, { n: C.party[0].name, s: '少廢話，看招！' }], function () { startBattle(true); }); return; }
  const hs = map.houses.find(function (q) { return q.door.x === x && q.door.y === y; });
  if (hs) { const r = { inn: 'inn', drug: 'drug', smith: 'smith', elder: 'elder' }[hs.kind]; if (r) npcTalk({ role: r }); else say([{ n: '', s: '門鎖著，裡面沒有人。' }]); }
}
const TALK = [
  ['聽說城外最近不太平，常有{F}出沒。', '晚上別一個人出城啊。'],
  ['客棧的酒菜可好了，住一晚還能恢復元氣。', '藥鋪的{I}，出門記得多帶幾瓶。'],
  ['{D}那邊陰森森的，去的人很少回來。', '要是遇到打不過的，先回來升級再說。']
];
function npcTalk(n) {
  const ch = save.ch, town = C.towns[ch].name;
  if (n.role === 'elder') {
    const lines = [{ n: '長老', s: '少俠來了。' + C.chapters[ch].text }];
    if (ch === 0 && save.party.length < 2) { lines.push({ n: C.party[1].name, s: '我也要去！家父的仇，我要親手報。路上受傷我來醫。' }); }
    if (ch === 1 && save.party.length < 3) { lines.push({ n: C.party[2].name, s: '哈哈哈！算我一份！血刀門的人欠我一壺好酒。' }); }
    lines.push({ n: '長老', s: '出了城門往北，穿過' + C.fields[ch].name + '，就是' + C.dungeons[ch].name + '。萬事小心。' });
    say(lines, function () { if (ch >= 0 && save.party.indexOf('healer') < 0) { save.party.push('healer'); toastJoin(1); } if (ch >= 1 && save.party.indexOf('blade') < 0) { save.party.push('blade'); toastJoin(2); } save.flags['elder' + ch] = 1; persist(); });
    return;
  }
  if (n.role === 'inn') { const cost = 10 + ch * 15; say([{ n: '掌櫃', s: '客官要住店嗎？一晚 ' + cost + ' 兩，吃飽睡足，氣血內力全滿，還會幫您記下進度。' }], function () { GK.menu({ title: '客棧', subtitle: '身上有 ' + save.silver + ' 兩', buttons: [{ text: '住一晚（' + cost + ' 兩）', onClick() { GK.hideMenu(); if (save.silver < cost) { say([{ n: '掌櫃', s: '銀子不夠啊客官。' }]); return; } save.silver -= cost; healAll(); persist(); GK.sfx('powerup'); say([{ n: '', s: '一夜好眠，大家都恢復了。（已存檔）' }]); } }, { text: '不用了', style: 'gray', onClick() { GK.hideMenu(); } }] }); }); return; }
  if (n.role === 'drug') { say([{ n: '掌櫃', s: '本店的藥，童叟無欺。' }], shopItems); return; }
  if (n.role === 'smith') { say([{ n: '鐵匠', s: '好刀好劍，就看你識不識貨。' }], shopGear); return; }
  const L = TALK[n.lines || 0].map(function (s) { return { n: '路人', s: s.replace('{F}', C.enemies[ch * 3].name).replace('{I}', C.items[0].name).replace('{D}', C.dungeons[ch].name) }; });
  say(L);
}
function toastJoin(i) { GK.toast(C.party[i].name + ' 加入隊伍！', '#ffd34d'); GK.sfx('levelup'); }
function healAll() { save.party.forEach(function (id) { const c = save.chars[id]; c.hp = maxHp(c); c.mp = maxMp(c); c.st = {}; }); }
function openChest(c) {
  if (save.chests[c.id]) { say([{ n: '', s: '箱子是空的。' }]); return; }
  save.chests[c.id] = 1; const ch = save.ch, R = Math.random();
  let text;
  if (R < 0.35) { const n = 30 + ch * 60 + Math.floor(Math.random() * 40); save.silver += n; text = '找到 ' + n + ' 兩銀子！'; }
  else { const id = R < 0.6 ? 'potion' : R < 0.8 ? (ch >= 1 ? 'elixir' : 'ginseng') : R < 0.92 ? 'ginseng' : 'revive'; const n = id === 'potion' ? 2 : 1; save.items[id] = (save.items[id] || 0) + n; text = '找到 ' + itemName(id) + ' ×' + n + '！'; }
  GK.sfx('coin'); persist(); say([{ n: '', s: text }]);
}
function shopItems() {
  const ch = save.ch, list = ['potion', 'ginseng'].concat(ch >= 1 ? ['elixir'] : []).concat(ch >= 1 ? ['revive'] : []);
  GK.menu({ title: '藥鋪', subtitle: '身上有 ' + save.silver + ' 兩', buttons: list.map(function (id) { const I = C.items[ITEM_IDS.indexOf(id)]; return { text: I.name + '（' + ITEM[id].cost + ' 兩）有 ' + (save.items[id] || 0) + ' 個｜' + I.desc, style: save.silver >= ITEM[id].cost ? 'blue' : 'gray', onClick() { if (save.silver < ITEM[id].cost) { GK.toast('銀子不夠', '#ff9c9c'); return; } save.silver -= ITEM[id].cost; save.items[id] = (save.items[id] || 0) + 1; GK.sfx('coin'); persist(); shopItems(); } }; }).concat([{ text: '離開', style: 'gray', onClick() { GK.hideMenu(); } }]) });
}
function shopGear() {
  const tier = Math.min(3, save.ch + 1), btns = [];
  save.party.forEach(function (id) {
    const c = save.chars[id], base = CH[id].wpn;
    for (let k = 1; k <= tier; k++) if (k > c.w) { const cost = WPN_COST[k]; btns.push({ text: C.party[pIdx(id)].name + '：' + C.weapons[base + k].name + '（攻 +' + WPN_ATK[k] + '）' + cost + ' 兩', style: save.silver >= cost ? 'blue' : 'gray', onClick() { if (save.silver < cost) { GK.toast('銀子不夠', '#ff9c9c'); return; } save.silver -= cost; c.w = k; GK.sfx('powerup'); persist(); shopGear(); } }); break; }
    for (let k = 1; k <= tier; k++) if (k > c.a) { const cost = ARM_COST[k]; btns.push({ text: C.party[pIdx(id)].name + '：' + C.armors[k].name + '（防 +' + ARM_DEF[k] + '）' + cost + ' 兩', style: save.silver >= cost ? 'blue' : 'gray', onClick() { if (save.silver < cost) { GK.toast('銀子不夠', '#ff9c9c'); return; } save.silver -= cost; c.a = k; GK.sfx('powerup'); persist(); shopGear(); } }); break; }
  });
  GK.menu({ title: '兵器鋪', subtitle: '身上有 ' + save.silver + ' 兩', lines: btns.length ? [] : ['你們的裝備已經是這裡最好的了。'], buttons: btns.concat([{ text: '離開', style: 'gray', onClick() { GK.hideMenu(); } }]) });
}
function pIdx(id) { return ['hero', 'healer', 'blade'].indexOf(id); }
function partyMenu() {
  const lines = save.party.map(function (id) { const c = save.chars[id], P = C.party[pIdx(id)]; return P.name + ' Lv' + c.lv + '｜氣血 ' + c.hp + '/' + maxHp(c) + '｜內力 ' + c.mp + '/' + maxMp(c) + '｜攻 ' + atkOf(c) + ' 防 ' + defOf(c) + '｜' + C.weapons[CH[id].wpn + c.w].name + '、' + C.armors[c.a].name + '｜武功：' + CH[id].skills.filter(function (s, k) { return c.lv >= CH[id].learn[k]; }).map(function (s) { return C.skills[s].name; }).join('、'); });
  GK.menu({ title: '隊伍', subtitle: C.chapters[save.ch].name + '・' + areaName() + '・銀子 ' + save.silver + ' 兩', lines: lines,
    buttons: [{ text: '用藥', style: 'blue', onClick() { itemMenu(null); } }, { text: '關閉', style: 'gray', onClick() { GK.hideMenu(); } }] });
}
function itemMenu(onUse) {
  const ids = ITEM_IDS.filter(function (id) { return save.items[id] > 0; });
  GK.menu({ title: '藥品', lines: ids.length ? [] : ['身上沒有藥了。'], buttons: ids.map(function (id) { return { text: itemName(id) + ' ×' + save.items[id], style: 'blue', onClick() { targetMenu(id, onUse); } }; }).concat([{ text: '返回', style: 'gray', onClick() { if (onUse) onUse(null); else GK.hideMenu(); } }]) });
}
function targetMenu(id, onUse) {
  GK.menu({ title: '給誰用' + itemName(id) + '？', buttons: save.party.map(function (pid) { const c = save.chars[pid]; return { text: C.party[pIdx(pid)].name + '（' + c.hp + '/' + maxHp(c) + '）', onClick() { const ok = useItem(id, c); if (!ok) { GK.toast('現在用不了', '#ff9c9c'); return; } if (onUse) onUse(true); else itemMenu(null); } }; }).concat([{ text: '返回', style: 'gray', onClick() { itemMenu(onUse); } }]) });
}
function useItem(id, c) {
  const I = ITEM[id]; if (!save.items[id]) return false;
  if (I.revive) { if (c.hp > 0) return false; c.hp = Math.round(maxHp(c) * I.revive); }
  else if (c.hp <= 0) return false;
  else if (I.heal) { if (c.hp >= maxHp(c)) return false; c.hp = Math.min(maxHp(c), c.hp + I.heal); delete c.st.poison; }
  else if (I.mp) { if (c.mp >= maxMp(c)) return false; c.mp = Math.min(maxMp(c), c.mp + I.mp); }
  save.items[id]--; GK.sfx('powerup'); persist(); return true;
}

// ================= 戰鬥 =================
let B = null;
function startBattle(boss) {
  const ch = save.ch, foes = [];
  if (boss) { const b = BOSS[ch]; foes.push(mkFoe(Object.assign({ look: b.look, name: C.bosses[ch].name, boss: true }, b), 1));
    if (ch >= 1) foes.push(mkFoe(Object.assign({ look: FOE_IDS[ch * 3], name: C.enemies[ch * 3].name }, FOES[FOE_IDS[ch * 3]]), 1)); }
  else {
    const pool = FOE_IDS.filter(function (id) { return FOES[id].ch === ch; }), n = 1 + Math.floor(Math.random() * (save.party.length >= 2 ? 3 : 2)) + (save.area === 'dungeon' ? 1 : 0);
    for (let i = 0; i < Math.min(4, n); i++) { const id = pick(pool); foes.push(mkFoe(Object.assign({ look: id, name: C.enemies[FOE_IDS.indexOf(id)].name }, FOES[id]), save.area === 'dungeon' ? 1.15 : 1)); }
  }
  foes.forEach(function (f, i) { f.slot = i; });
  B = { foes: foes, boss: !!boss, turn: [], cur: null, phase: 'start', t: 0, fx: [], nums: [], menu: 'main', sel: null, log: '', logT: 0, round: 0, guard: 0, result: null, area: save.area };
  GK.go('battle');
}
function mkFoe(d, mul) { const s = DIFF * mul; return { foe: true, look: d.look, name: d.name, boss: !!d.boss, max: Math.round(d.hp * s), hp: Math.round(d.hp * s), atk: d.atk * (0.6 + 0.4 * s), def: d.def, spd: d.spd, exp: d.exp, silver: d.silver, d: d, st: {}, hit: 0, pose: 'idle', ox: 0, dead: false, deadT: 0 }; }
function alive(list) { return list.filter(function (u) { return u.hp > 0; }); }
function partyUnits() { return save.party.map(function (id) { return save.chars[id]; }); }
function calc(att, def, mul) {
  const a = att.foe ? att.atk : atkOf(att), dv = (def.foe ? def.def : defOf(def)) * ((def.st && def.st.brk) ? 0.5 : 1);
  let d = (a * mul - dv * 0.55) * rr(0.9, 1.1); d = Math.max(a * mul * 0.12, d);
  if (!def.foe && B.guard > 0) d *= 0.55;
  if (!def.foe && def.st && def.st.defend) d *= 0.5;
  return Math.max(1, Math.round(d));
}
const FPOS = [[], [[0.28, 0.62]], [[0.2, 0.42], [0.34, 0.74]], [[0.16, 0.36], [0.36, 0.54], [0.18, 0.8]], [[0.14, 0.32], [0.36, 0.42], [0.16, 0.68], [0.38, 0.8]]];
function pos(u) {
  const W = GK.W, top = 60, h = battleH() - top - 30;
  if (u.foe) { const n = Math.min(4, B.foes.length), q = FPOS[n][Math.min(n - 1, B.foes.indexOf(u))]; return { x: W * q[0] + (u.boss ? 10 : 0), y: top + h * q[1] }; }
  const k = save.party.indexOf(u.id), n = save.party.length;
  return { x: W * 0.78 + (k % 2) * 14, y: top + h * (n === 1 ? 0.6 : 0.3 + k * (0.55 / Math.max(1, n - 1))) };
}
function battleH() { return GK.H - 228; }
function nextTurn() {
  if (checkEnd()) return;
  if (!B.turn.length) {
    B.round++; if (B.guard > 0) B.guard--;
    // 中毒、點穴的回合結算
    const all = alive(B.foes).concat(alive(partyUnits()));
    for (const u of all) { if (u.st.poison) { const dmg = Math.max(1, Math.round((u.foe ? u.max : maxHp(u)) * 0.06)); u.hp = Math.max(u.foe ? 0 : 1, u.hp - dmg); num(u, dmg, '#7aff5a'); u.st.poison--; if (u.st.poison <= 0) delete u.st.poison; if (u.foe && u.hp <= 0) kill(u); } if (u.st.brk) { u.st.brk--; if (!u.st.brk) delete u.st.brk; } }
    if (checkEnd()) return;
    B.turn = alive(B.foes).concat(alive(partyUnits())).map(function (u) { return { u: u, s: (u.foe ? u.spd : g(u, 'spd')) * rr(0.85, 1.15) }; }).sort(function (a, b) { return b.s - a.s; }).map(function (x) { return x.u; });
  }
  const u = B.turn.shift(); if (!u || u.hp <= 0) { nextTurn(); return; }
  B.cur = u;
  if (u.st.defend) delete u.st.defend;
  if (u.st.stun) { delete u.st.stun; log((u.foe ? u.name : C.party[pIdx(u.id)].name) + ' 被點了穴，動不了！'); B.phase = 'wait'; B.t = 0.8; return; }
  if (u.foe) { B.phase = 'wait'; B.t = 0.45; B.after = function () { foeAct(u); }; }
  else { B.phase = 'input'; B.menu = 'main'; B.sel = null; }
}
function log(s) { B.log = s; B.logT = 2.2; }
function num(u, v, col) { const p = pos(u); B.nums.push({ x: p.x + rr(-6, 6), y: p.y - 40, s: String(v), c: col || '#fff', t: 0 }); }
function kill(f) { if (f.dead) return; f.dead = true; f.hp = 0; GK.sfx('explode'); const p = pos(f); GK.burst(p.x, p.y - 20, { count: 18, colors: ['#fff', '#ffd34d', '#d8d0c0'], speed: 140 }); }
function anim(u, kind, fn, delay) { B.phase = 'anim'; B.t = delay || 0.55; u.pose = kind; B.hitAt = (delay || 0.55) * 0.5; B.hitFn = fn; B.actor = u; }
function doAttack(u, target, mul, hits, extra) {
  const isF = u.foe; anim(u, 'atk', function () {
    for (let h = 0; h < (hits || 1); h++) {
      if (target.hp <= 0) break; let d = calc(u, target, mul); const crit = (isF ? u.d.crit : 0.08) && Math.random() < (isF ? u.d.crit : 0.08); if (crit) d = Math.round(d * 1.6);
      target.hp = Math.max(0, target.hp - d); target.hit = 0.25; num(target, (crit ? '暴擊 ' : '') + d, crit ? '#ffd34d' : '#fff');
      B.fx.push({ k: 'slash', u: target, t: -h * 0.12, col: isF ? '#ff6a5a' : '#cfe8ff' });
      if (extra) extra(target);
      if (target.foe && target.hp <= 0) kill(target);
      if (!target.foe && target.hp <= 0) { log(C.party[pIdx(target.id)].name + ' 倒下了！'); }
    }
    GK.sfx(isF ? 'hurt' : 'hit'); GK.shake(isF ? 5 : 3, 0.15);
  });
}
function cast(u, sk, target) {
  const S = SK[sk], name = C.skills[sk].name; u.mp -= S.mp; log(C.party[pIdx(u.id)].name + '：' + name + '！');
  anim(u, 'cast', function () {
    if (S.heal) { const ts = S.all ? alive(partyUnits()) : [target]; ts.forEach(function (t) { const v = Math.round(maxHp(t) * S.heal + S.healAdd + atkOf(u) * 0.5); t.hp = Math.min(maxHp(t), t.hp + v); if (S.cure) delete t.st.poison; num(t, '+' + v, '#7aff9a'); B.fx.push({ k: 'heal', u: t, t: 0 }); }); GK.sfx('powerup'); return; }
    if (S.revive) { if (target.hp <= 0) { target.hp = Math.round(maxHp(target) * S.revive); num(target, '復活', '#7aff9a'); B.fx.push({ k: 'heal', u: target, t: 0 }); GK.sfx('levelup'); } return; }
    if (S.guard) { B.guard = S.guard; alive(partyUnits()).forEach(function (t) { B.fx.push({ k: 'guard', u: t, t: 0 }); }); GK.sfx('powerup'); log('全隊護體，受到的傷害減少！'); return; }
    const ts = S.all ? alive(B.foes) : [target];
    ts.forEach(function (t) {
      for (let h = 0; h < (S.hits || 1); h++) {
        if (t.hp <= 0) break; const d = calc(u, t, S.mul); t.hp = Math.max(0, t.hp - d); t.hit = 0.3; num(t, d, '#ffe9a8');
        B.fx.push({ k: sk === 1 || sk === 3 ? 'qi' : sk === 5 ? 'needle' : sk === 10 ? 'whirl' : 'slash', u: t, t: -h * 0.12, col: sk === 3 ? '#ffd34d' : '#bfe6ff' });
        if (S.stun && t.hp > 0 && !t.boss && Math.random() < S.stun) { t.st.stun = 1; num(t, '定！', '#ffd34d'); }
        if (S.poison && t.hp > 0 && Math.random() < S.poison) { t.st.poison = 3; num(t, '中毒', '#7aff5a'); }
        if (S.brk && t.hp > 0) { t.st.brk = S.brk; num(t, '破甲', '#ff9a5a'); }
        if (t.hp <= 0) kill(t);
      }
    });
    if (sk === 3 || sk === 11) { GK.flash('#fff', 0.25); GK.shake(10, 0.4); }
    GK.sfx(S.all ? 'explode' : 'hit');
  }, sk === 3 || sk === 11 ? 0.9 : 0.65);
}
function foeAct(f) {
  const ps = alive(partyUnits()); if (!ps.length) return;
  const d = f.d, R = Math.random();
  if (d.heal && R < 0.25) { const hurt = alive(B.foes).filter(function (x) { return x.hp < x.max * 0.6; })[0]; if (hurt) { log(f.name + ' 運功療傷'); anim(f, 'cast', function () { const v = Math.round(hurt.max * 0.25); hurt.hp = Math.min(hurt.max, hurt.hp + v); num(hurt, '+' + v, '#7aff9a'); B.fx.push({ k: 'heal', u: hurt, t: 0 }); }); return; } }
  if (d.summon && R < 0.2 && B.foes.length < 4) { log(f.name + '：來人啊！'); anim(f, 'cast', function () { const id = d.summon, nf = mkFoe(Object.assign({ look: id, name: C.enemies[FOE_IDS.indexOf(id)].name }, FOES[id]), 1); B.foes.push(nf); }); return; }
  if ((d.aoe && R < (typeof d.aoe === 'number' ? d.aoe : 0.3)) ) {
    log(f.name + ' 使出全力一擊！'); anim(f, 'cast', function () { ps.forEach(function (t) { const v = calc(f, t, 0.75); t.hp = Math.max(0, t.hp - v); t.hit = 0.3; num(t, v); B.fx.push({ k: 'qi', u: t, t: 0, col: '#ff8a6a' }); if (d.poison && Math.random() < d.poison) { t.st.poison = 3; } if (t.hp <= 0) log(C.party[pIdx(t.id)].name + ' 倒下了！'); }); GK.sfx('explode'); GK.shake(8, 0.3); }, 0.8); return;
  }
  // 挑血少、防低的打
  const t = ps.slice().sort(function (a, b) { return (a.hp + defOf(a) * 6) - (b.hp + defOf(b) * 6); })[Math.random() < 0.6 ? 0 : Math.floor(Math.random() * ps.length)];
  doAttack(f, t, 1, 1, d.poison ? function (x) { if (x.hp > 0 && Math.random() < d.poison) { x.st.poison = 3; num(x, '中毒', '#7aff5a'); } } : null);
}
function checkEnd() {
  if (B.result) return true;
  if (!alive(B.foes).length) { win(); return true; }
  if (!alive(partyUnits()).length) { lose(); return true; }
  return false;
}
function win() {
  B.result = 'win'; B.phase = 'end'; GK.sfx('win');
  let exp = 0, silver = 0; B.foes.forEach(function (f) { exp += f.exp; silver += f.silver; });
  exp = Math.round(exp); silver = Math.round(silver * rr(0.8, 1.2)); save.silver += silver;
  const lines = ['得到 ' + exp + ' 經驗、' + silver + ' 兩銀子'];
  if (!B.boss && Math.random() < 0.25) { const id = Math.random() < 0.7 ? 'potion' : 'ginseng'; save.items[id]++; lines.push('撿到 ' + itemName(id)); }
  save.party.forEach(function (id) {
    const c = save.chars[id]; if (c.hp <= 0) c.hp = 1; c.exp += exp; c.st = {};
    while (c.exp >= expNext(c.lv)) { c.exp -= expNext(c.lv); c.lv++; const k = CH[id].learn.indexOf(c.lv); c.hp = maxHp(c); c.mp = maxMp(c); lines.push('⭐ ' + C.party[pIdx(id)].name + ' 升到 ' + c.lv + ' 級！' + (k >= 0 ? '學會了「' + C.skills[CH[id].skills[k]].name + '」' : '')); GK.sfx('levelup'); }
  });
  if (B.boss) { save.bossDone.push(save.ch); lines.push('打倒了' + C.bosses[save.ch].name + '！'); }
  persist();
  setTimeout(function () {
    GK.menu({ title: B.boss ? '大獲全勝！' : '勝利', lines: lines, buttons: [{ text: '繼續', onClick() { GK.hideMenu(); afterWin(); } }] });
  }, 700);
}
function afterWin() {
  const wasBoss = B.boss; B = null;
  if (wasBoss) {
    if (save.ch >= 3) { save.done = true; persist(); GK.go('ending'); return; }
    save.ch++; healAll(); persist();
    GK.go('chapter');
  } else GK.go('map');
}
function lose() {
  B.result = 'lose'; B.phase = 'end'; GK.sfx('lose');
  setTimeout(function () {
    const lost = Math.floor(save.silver / 2);
    GK.menu({ title: '全軍覆沒', subtitle: '被抬回了' + C.towns[save.ch].name + '的客棧', lines: ['銀子少了一半（-' + lost + ' 兩）', '提示：打不過就在野外多練幾級，或到兵器鋪換好裝備'], buttons: [{ text: '重新振作', onClick() { save.silver -= lost; healAll(); B = null; persist(); GK.hideMenu(); GK.go('map', { area: 'town', at: { x: 4, y: 7 } }); } }] });
  }, 900);
}
// 玩家選指令
function pickTarget(kind, fn) {
  const list = kind === 'foe' ? alive(B.foes) : kind === 'dead' ? partyUnits().filter(function (u) { return u.hp <= 0; }) : alive(partyUnits());
  if (list.length === 1) { fn(list[0]); return; } // 只有一個可以選：直接選
  B.menu = 'target'; B.sel = { kind: kind, fn: fn };
}
function command(c) {
  const u = B.cur;
  if (c === 'atk') pickTarget('foe', function (t) { doAttack(u, t, 1, 1); });
  else if (c === 'skill') B.menu = 'skill';
  else if (c === 'item') { itemMenu(function (used) { GK.hideMenu(); if (used) { B.phase = 'wait'; B.t = 0.4; } }); }
  else if (c === 'def') { u.st.defend = 1; log(C.party[pIdx(u.id)].name + ' 擺出防守架式'); B.phase = 'wait'; B.t = 0.4; }
  else if (c === 'run') { if (B.boss) { log('魔王面前，無路可逃！'); return; } if (Math.random() < 0.6) { log('逃跑成功'); B.result = 'run'; B.phase = 'end'; setTimeout(function () { B = null; GK.go('map'); }, 600); } else { log('逃不掉！'); B.phase = 'wait'; B.t = 0.5; } }
}
function useSkill(sk) {
  const u = B.cur, S = SK[sk];
  if (u.mp < S.mp) { GK.toast('內力不夠', '#ff9c9c'); return; }
  if (S.all || S.guard) { cast(u, sk, null); return; }
  if (S.dead) { if (!partyUnits().some(function (p) { return p.hp <= 0; })) { GK.toast('沒有倒下的隊友', '#ff9c9c'); return; } pickTarget('dead', function (t) { cast(u, sk, t); }); return; }
  pickTarget(S.ally ? 'ally' : 'foe', function (t) { cast(u, sk, t); });
}
API.startBattle = startBattle; API.command = command; API.useSkill = useSkill;
Object.defineProperty(API, 'B', { get: function () { return B; } });

// ================= 場景：標題 =================
GK.scene('title', {
  enter() {
    const s = loadSave();
    GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🗺️ 點地圖就會走過去', '⚔️ 回合制戰鬥，升級學新武功', '🏯 四個章節，打倒每章的魔頭'].filter(Boolean),
      buttons: (s && !s.done ? [{ text: '繼續（' + C.chapters[s.ch].name + '）', onClick() { save = s; GK.go('map', { area: s.area === 'dungeon' ? 'dungeon' : s.area, at: s.pos }); } }] : []).concat([{ text: s ? '重新開始' : '開始遊戲', style: s ? 'gray' : '', onClick() { save = newSave(); persist(); GK.go('chapter'); } }]) });
  },
  draw(c) { const P = PAL[0]; const g2 = c.createLinearGradient(0, 0, 0, GK.H); g2.addColorStop(0, '#2a1a10'); g2.addColorStop(1, '#0a0604'); if (GK.img('bg')) GK.background('bg', ['#2a1a10', '#0a0604']); else { c.fillStyle = g2; c.fillRect(0, 0, GK.W, GK.H); drawMountains(c, GK.W, GK.H, GK.t, ['#3a2a20', '#2a1e18', '#1a1410']); } }
});
function drawMountains(c, W, H, t, cols) { cols.forEach(function (col, k) { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W; x += 8) c.lineTo(x, H * (0.45 + k * 0.12) - Math.abs(Math.sin(x * 0.012 * (k + 1) + k * 2 + t * 0.02)) * 90 / (k + 1) - Math.sin(x * 0.05 + k) * 8); c.lineTo(W, H); c.closePath(); c.fill(); }); }
GK.scene('chapter', {
  enter() { this.t = 0; GK.music(false); },
  update(dt) { this.t += dt; if (GK.pointer.pressed && this.t > 0.8) { GK.go('map', { area: 'town' }); } },
  draw(c) {
    c.fillStyle = '#0a0604'; c.fillRect(0, 0, GK.W, GK.H); const a = Math.min(1, this.t * 1.5);
    c.globalAlpha = a; GK.text('第 ' + ['一', '二', '三', '四'][save.ch] + ' 章', GK.W / 2, GK.H * 0.32, { size: 18, color: '#c8a060' }); GK.text(C.chapters[save.ch].name, GK.W / 2, GK.H * 0.32 + 44, { size: 36, color: '#ffe9a8' });
    wrapText(c, C.chapters[save.ch].text, GK.W / 2, GK.H * 0.32 + 100, Math.min(GK.W - 60, 380), 24, 16, '#e8dcc8');
    if (this.t > 1.2) GK.text('點一下繼續', GK.W / 2, GK.H * 0.8, { size: 14, color: '#a89878' }); c.globalAlpha = 1;
  }
});
function wrapText(c, s, x, y, maxW, lh, size, col) {
  c.save(); c.font = '700 ' + size + 'px "Noto Sans TC",sans-serif'; const lines = []; let cur = '';
  for (const ch of String(s)) { if (c.measureText(cur + ch).width > maxW) { lines.push(cur); cur = ch; } else cur += ch; } if (cur) lines.push(cur); c.restore();
  lines.forEach(function (l, i) { GK.text(l, x, y + i * lh, { size: size, color: col }); }); return lines.length;
}
GK.scene('ending', {
  enter() { this.t = 0; GK.sfx('win'); },
  update(dt) { this.t += dt; if (GK.pointer.pressed && this.t > 2) { GK.go('title'); } },
  draw(c) { c.fillStyle = '#0a0604'; c.fillRect(0, 0, GK.W, GK.H); drawMountains(c, GK.W, GK.H, GK.t * 4, ['#3a2a20', '#2a1e18', '#1a1410']); GK.text('全劇終', GK.W / 2, GK.H * 0.28, { size: 40, color: '#ffe9a8' }); wrapText(c, C.ending.text, GK.W / 2, GK.H * 0.28 + 60, Math.min(GK.W - 60, 380), 26, 17, '#e8dcc8'); const lv = save.party.map(function (id) { return C.party[pIdx(id)].name + ' Lv' + save.chars[id].lv; }).join('　'); GK.text(lv, GK.W / 2, GK.H * 0.62, { size: 14, color: '#c8a060' }); if (this.t > 2) GK.text('點一下回標題', GK.W / 2, GK.H * 0.8, { size: 14, color: '#a89878' }); }
});

// ================= 場景：地圖 =================
function zoom() { return Math.max(1, Math.min(1.6, GK.W / (10 * T), GK.H / (16 * T))); }
function drawMapScene(c0) {
  const Z = zoom(); c0.save(); c0.scale(Z, Z); const c = c0;
  const W = GK.W / Z, H = GK.H / Z, Tl = tiles(save.ch), mw = map.w * T, mh = map.h * T;
  camX = GK.clamp(hero.px * T + T / 2 - W / 2, Math.min(0, mw - W), Math.max(0, mw - W)); camY = GK.clamp(hero.py * T + T / 2 - H / 2, Math.min(0, mh - H), Math.max(0, mh - H));
  if (mw < W) camX = (mw - W) / 2; if (mh < H) camY = (mh - H) / 2;
  c.fillStyle = map.kind === 'dungeon' ? '#120c0a' : '#2a2a2a'; c.fillRect(0, 0, W, H);
  const x0 = Math.max(0, Math.floor(camX / T)), y0 = Math.max(0, Math.floor(camY / T)), x1 = Math.min(map.w - 1, Math.ceil((camX + W) / T)), y1 = Math.min(map.h - 1, Math.ceil((camY + H) / T));
  const wf = Math.floor(GK.t * 2) % 2, objs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const v = map.t[y * map.w + x], sx = x * T - camX, sy = y * T - camY; let cv;
    if (v === 0 || v === 2 || v === 6) cv = map.kind === 'town' ? Tl.stone : Tl.grass[(x * 7 + y * 13) % 5 === 0 ? 2 : (x + y) % 2];
    if (v === 2 && map.kind !== 'town') cv = Tl.grass[(x + y) % 2];
    if (v === 1) cv = Tl.tall; else if (v === 3) cv = Tl.water[wf]; else if (v === 4) cv = Tl.path; else if (v === 5) cv = Tl.bridge; else if (v === 6) cv = Tl.rock; else if (v === 7) cv = Tl.stone; else if (v === 8) cv = Tl.wall; else if (v === 9) cv = Tl.floor; else if (v === 10) cv = Tl.cwall; else if (v === 11) cv = Tl.stone;
    else if (v === 12) cv = map.kind === 'dungeon' ? Tl.floor : map.kind === 'town' ? Tl.stone : Tl.path;
    if (v === 0 && map.kind === 'town') cv = Tl.grass[(x + y) % 2];
    if (cv) c.drawImage(cv, sx, sy, T, T);
    if (v === 2) objs.push({ y: y + 0.9, f: function (sx2, sy2) { return function () { c.drawImage(Tl.tree, sx2, sy2 - T, T, T * 2); }; }(sx, sy) });
    if (v === 12 && map.kind !== 'town') { c.fillStyle = 'rgba(255,230,120,' + (0.25 + Math.sin(GK.t * 4) * 0.15) + ')'; c.fillRect(sx + 4, sy + 4, T - 8, T - 8); }
  }
  // 出口箭頭
  map.exits.forEach(function (e, i) { if (i % (map.kind === 'dungeon' ? 3 : 2)) return; const sx = e.x * T - camX + (map.kind === 'dungeon' ? T : T / 2), sy = e.y * T - camY + T / 2; const up = e.y === 0; GK.text(up ? '▲' : '▼', sx, sy + Math.sin(GK.t * 4) * 3, { size: 14, color: '#ffe9a8' }); });
  map.houses.forEach(function (q) { objs.push({ y: q.y + 2.95, f: function () { c.drawImage(q.cv, q.x * T - camX, q.y * T - camY - 10 - T * 0 + 0, q.w * T, 3 * T + 10); } }); });
  map.deco.forEach(function (d) { if (d.k === 'torch') { const sx = d.x * T - camX + T / 2, sy = d.y * T - camY + T * 0.7; objs.push({ y: d.y + 0.5, f: function () { c.fillStyle = '#5a3a1a'; c.fillRect(sx - 2, sy - 6, 4, 10); const fl = 1 + Math.sin(GK.t * 12 + d.x) * 0.15; c.fillStyle = 'rgba(255,180,60,.25)'; c.beginPath(); c.arc(sx, sy - 9, 14 * fl, 0, TAU); c.fill(); c.fillStyle = '#ffb030'; c.beginPath(); c.ellipse(sx, sy - 10, 3.5 * fl, 5.5 * fl, 0, 0, TAU); c.fill(); c.fillStyle = '#fff3b0'; c.beginPath(); c.arc(sx, sy - 9, 1.8, 0, TAU); c.fill(); } }); } });
  map.chests.forEach(function (q) { objs.push({ y: q.y + 0.6, f: function () { const sx = q.x * T - camX, sy = q.y * T - camY, open = save.chests[q.id]; c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(sx + 5, sy + 24, 22, 4); c.fillStyle = '#8a4a20'; c.fillRect(sx + 5, sy + 12, 22, 14); c.fillStyle = open ? '#3a1a08' : '#a85a28'; c.fillRect(sx + 5, sy + (open ? 6 : 8), 22, open ? 6 : 6); c.fillStyle = '#e8c040'; c.fillRect(sx + 5, sy + 15, 22, 2); c.fillRect(sx + 14, sy + 12, 4, 6); if (!open) { c.globalAlpha = 0.5 + Math.sin(GK.t * 5 + q.x) * 0.4; c.fillStyle = '#fff6b0'; c.fillRect(sx + 22, sy + 6, 2, 2); c.globalAlpha = 1; } } }); });
  if (map.boss && !bossDone()) { const b = map.boss, L = LOOK[BOSS[save.ch].look]; objs.push({ y: b.y + 0.9, f: function () { c.save(); c.translate(b.x * T - camX + T / 2, b.y * T - camY + T - 2); c.scale(1.3, 1.3); c.globalAlpha = 0.35 + Math.sin(GK.t * 3) * 0.15; el(c, 0, -18, 16, 22, L.aura || '#ff3a2a'); c.globalAlpha = 1; drawChibi(c, L, 'down', 0); c.restore(); GK.text('！', b.x * T - camX + T / 2, b.y * T - camY - 30 + Math.sin(GK.t * 5) * 3, { size: 18, color: '#ff5a3a' }); } }); }
  map.npcs.forEach(function (n) { objs.push({ y: n.py + 0.8, f: function () { c.save(); c.translate(n.px * T - camX + T / 2, n.py * T - camY + T - 2); if (n.dir === 'left') c.scale(-1, 1); drawChibi(c, LOOK[n.look], n.dir === 'left' || n.dir === 'right' ? 'side' : n.dir, n.moving ? (Math.floor(GK.t * 6) % 2) + 1 : 0); c.restore(); if (n.role !== 'talk') GK.text(n.role === 'elder' ? '長老' : n.role === 'inn' ? '客棧' : n.role === 'drug' ? '藥鋪' : '兵器', n.px * T - camX + T / 2, n.py * T - camY - 16, { size: 10, color: '#ffe9a8' }); } }); });
  // 隊伍（隊友跟在後面）
  const f = hero.moving ? Math.max(0, Math.min(1, 1 - Math.hypot(hero.tx - hero.px, hero.ty - hero.py))) : 1;
  const members = save.party.map(function (id, k) {
    if (k === 0) return { id: id, p: { x: hero.px, y: hero.py, dir: hero.dir } };
    const a = trail[Math.min(trail.length - 1, k)], b = k === 1 ? trail[0] : trail[k - 1], fr = hero.moving ? f : 1;
    const from = hero.moving ? a : b, to = b; const dx = to.x - from.x, dy = to.y - from.y;
    return { id: id, p: { x: from.x + dx * fr, y: from.y + dy * fr, dir: dx || dy ? (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')) : (b.dir || 'up') } };
  });
  members.slice().reverse().forEach(function (m) { objs.push({ y: m.p.y + 0.8 + (m.id === 'hero' ? 0.01 : 0), f: function () { c.save(); c.translate(m.p.x * T - camX + T / 2, m.p.y * T - camY + T - 2); const d = m.p.dir || 'down'; if (d === 'left') c.scale(-1, 1); drawChibi(c, LOOK[m.id], d === 'left' || d === 'right' ? 'side' : d, hero.moving ? (Math.floor(GK.t * 8) % 2) + 1 : 0); c.restore(); } }); });
  objs.sort(function (a, b) { return a.y - b.y; }).forEach(function (o) { o.f(); });
  if (map.kind === 'dungeon') { const g2 = c.createRadialGradient(hero.px * T - camX + T / 2, hero.py * T - camY + T / 2, 60, hero.px * T - camX + T / 2, hero.py * T - camY + T / 2, Math.max(W, H) * 0.6); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,.62)'); c.fillStyle = g2; c.fillRect(0, 0, W, H); }
  if (save.ch === 3 && map.kind !== 'dungeon') { c.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 40; i++) { const x = (i * 97 + GK.t * 20 * (1 + i % 3)) % W, y = (i * 61 + GK.t * 40 * (1 + i % 2)) % H; c.fillRect(x, y, 2, 2); } }
  if (save.ch === 2 && map.kind === 'field') { c.fillStyle = 'rgba(120,160,100,.12)'; c.fillRect(0, 0, W, H); }
  c0.restore();
}
function drawTopBar(c) {
  const W = GK.W; c.fillStyle = 'rgba(14,10,8,.78)'; c.fillRect(0, 0, W, 44); c.fillStyle = 'rgba(200,160,96,.6)'; c.fillRect(0, 44, W, 1.5);
  GK.text(areaName(), 12, 22, { size: 15, align: 'left', color: '#ffe9a8' });
  GK.text('💰' + save.silver, W - 120, 22, { size: 14, align: 'left' });
  GK.roundRect(W - 52, 6, 44, 32, 9, '#5a3a20', '#c8a060'); GK.text('隊伍', W - 30, 22, { size: 13 });
  // 隊伍血條
  save.party.forEach(function (id, k) { const ch = save.chars[id], x = 12 + k * 74, y = 50; c.fillStyle = 'rgba(14,10,8,.6)'; c.fillRect(x - 4, y, 70, 22); GK.text(C.party[pIdx(id)].name.slice(0, 3) + ' ' + ch.lv, x, y + 7, { size: 10, align: 'left', color: '#e8dcc8' }); c.fillStyle = '#3a1010'; c.fillRect(x, y + 14, 60, 4); c.fillStyle = ch.hp / maxHp(ch) > 0.3 ? '#5ad05a' : '#ff5a3a'; c.fillRect(x, y + 14, 60 * Math.max(0, ch.hp / maxHp(ch)), 4); });
}
function drawDialog(c) {
  if (!dlg) return; const W = GK.W, H = GK.H, L = dlg.lines[dlg.i], h = 120, y = H - h - 12;
  GK.roundRect(10, y, W - 20, h, 14, 'rgba(20,14,10,.92)', '#c8a060');
  if (L.n) { GK.roundRect(22, y - 16, Math.max(70, L.n.length * 16 + 24), 30, 8, '#5a3a20', '#c8a060'); GK.text(L.n, 34, y - 1, { size: 14, align: 'left', color: '#ffe9a8' }); }
  const shown = L.s.slice(0, Math.floor(dlg.ch));
  c.save(); c.font = '700 16px "Noto Sans TC",sans-serif'; const lines = []; let cur = ''; for (const ch of shown) { if (c.measureText(cur + ch).width > W - 64) { lines.push(cur); cur = ch; } else cur += ch; } lines.push(cur); c.restore();
  lines.slice(0, 4).forEach(function (l, i) { GK.text(l, 30, y + 28 + i * 24, { size: 16, align: 'left' }); });
  if (dlg.ch >= L.s.length) GK.text('▼', W - 34, y + h - 16 + Math.sin(GK.t * 6) * 2, { size: 12, color: '#ffe9a8' });
}
function stepHero(dt) {
  const sp = 6.5;
  if (!hero.moving && moveQ.length) {
    const n = moveQ[0];
    if (solidAt(n[0], n[1]) && map.t[n[1] * map.w + n[0]] !== 12) { // 被擋住：重算
      moveQ = []; if (pendingAct && Math.abs(pendingAct.x - hero.x) + Math.abs(pendingAct.y - hero.y) === 1) { face(pendingAct.x, pendingAct.y); interact(pendingAct.x, pendingAct.y); pendingAct = null; } return; }
    moveQ.shift(); face(n[0], n[1]); trail.unshift({ x: hero.x, y: hero.y, dir: hero.dir }); trail.length = Math.min(trail.length, 12);
    hero.tx = n[0]; hero.ty = n[1]; hero.moving = true;
  }
  if (hero.moving) {
    const dx = hero.tx - hero.px, dy = hero.ty - hero.py, d = Math.hypot(dx, dy), m = sp * dt;
    if (d <= m) { hero.px = hero.tx; hero.py = hero.ty; hero.x = hero.tx; hero.y = hero.ty; hero.moving = false; arrived(); }
    else { hero.px += dx / d * m; hero.py += dy / d * m; }
  }
}
function arrived() {
  const v = map.t[hero.y * map.w + hero.x];
  if (v === 12) { const e = map.exits.find(function (q) { return q.x === hero.x && q.y === hero.y; }); if (e) { travel(e.to); return; } }
  if (!moveQ.length && pendingAct) { face(pendingAct.x, pendingAct.y); interact(pendingAct.x, pendingAct.y); pendingAct = null; return; }
  // 遇敵
  if (map.kind !== 'town' && (v === 1 || v === 0 || v === 9 || v === 4)) {
    encT -= v === 1 ? 2 : v === 4 ? 0.5 : 1;
    if (encT <= 0) { encT = 10 + Math.floor(Math.random() * 12); moveQ = []; pendingAct = null; GK.sfx('hurt'); startBattle(false); return; }
  }
  save.pos = { x: hero.x, y: hero.y };
}
function travel(to) {
  if (to === 'field') { if (!save.flags['elder' + save.ch]) { say([{ n: C.party[0].name, s: '先去找長老問清楚再出發吧。（長老在城裡上方的府邸前）' }]); hero.y -= 1; hero.py = hero.y; hero.x = GK.clamp(hero.x, 1, map.w - 2); hero.px = hero.x; return; } enter('field'); }
  else if (to === 'town') enter('town', { x: 11, y: 21 });
  else if (to === 'dungeon') enter('dungeon');
  else if (to === 'field2') { const f = field(save.ch); enter('field', { x: f.top.x, y: 1 }); }
}
API.enter = enter; API.tapTile = tapTile; API.screenOf = function (x, y) { const Z = zoom(); return [(x * T - camX + T / 2) * Z, (y * T - camY + T / 2) * Z]; }; API.newSave = newSave; API.healAll = healAll; API.useItem = useItem; API.maxHp = maxHp; API.maxMp = maxMp; API.expNext = expNext; API.alive = alive; API.partyUnits = partyUnits; API.shop = { WPN_COST: WPN_COST, ARM_COST: ARM_COST, ITEM: ITEM }; API.step = function (dt) { stepHero(dt); };
API.mapScene = GK.scene('map', {
  enter(arg) {
    GK.music(false);
    if (arg && arg.area) enter(arg.area, arg.at || null);
    else if (!map) enter(save.area || 'town', save.pos);
  },
  update(dt) {
    if (bannerT > 0) bannerT -= dt;
    const p = GK.pointer;
    if (dlg) { const L = dlg.lines[dlg.i]; dlg.ch = Math.min(L.s.length, dlg.ch + dt * 40); if (p.pressed) { if (dlg.ch < L.s.length) dlg.ch = L.s.length; else { dlg.i++; dlg.ch = 0; if (dlg.i >= dlg.lines.length) { const f = dlg.done; dlg = null; if (f) f(); } } GK.sfx('click'); } return; }
    if (document.querySelector('.gk-layer')) return;
    if (p.pressed) {
      if (p.y < 46 && p.x > GK.W - 56) { GK.sfx('click'); partyMenu(); return; }
      const tx = Math.floor((p.x / zoom() + camX) / T), ty = Math.floor((p.y / zoom() + camY) / T);
      if (tx >= 0 && ty >= 0 && tx < map.w && ty < map.h) { tapTile(tx, ty); this.mark = { x: tx, y: ty, t: 0.5 }; }
    }
    // 按住不放：一直朝手指的方向走
    if (p.down && !p.pressed && !hero.moving && !moveQ.length && p.y > 46) { const tx = Math.floor((p.x / zoom() + camX) / T), ty = Math.floor((p.y / zoom() + camY) / T); if (tx !== hero.x || ty !== hero.y) tapTile(tx, ty); }
    stepHero(dt);
    if (this.mark) { this.mark.t -= dt; if (this.mark.t <= 0) this.mark = null; }
    // NPC 散步
    for (const n of map.npcs) { n.t -= dt; if (n.moving) { const dx = n.x - n.px, dy = n.y - n.py, d = Math.hypot(dx, dy); if (d < 0.08) { n.px = n.x; n.py = n.y; n.moving = false; } else { n.px += dx / d * dt * 2.5; n.py += dy / d * dt * 2.5; } }
      else if (n.t <= 0 && !n.still) { n.t = 1.5 + Math.random() * 3; const d = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]), nx = n.x + d[0], ny = n.y + d[1]; if (!solidAt(nx, ny) && !(nx === hero.x && ny === hero.y) && map.t[ny * map.w + nx] !== 12) { n.x = nx; n.y = ny; n.moving = true; n.dir = d[0] > 0 ? 'right' : d[0] < 0 ? 'left' : d[1] > 0 ? 'down' : 'up'; } } }
  },
  draw(c) {
    drawMapScene(c);
    if (this.mark) { const Z = zoom(); c.strokeStyle = 'rgba(255,233,168,' + this.mark.t * 2 + ')'; c.lineWidth = 2; c.strokeRect((this.mark.x * T - camX + 3) * Z, (this.mark.y * T - camY + 3) * Z, (T - 6) * Z, (T - 6) * Z); }
    drawTopBar(c);
    if (bannerT > 0) { c.globalAlpha = Math.min(1, bannerT); GK.roundRect(GK.W / 2 - 110, GK.H * 0.22, 220, 46, 12, 'rgba(20,14,10,.85)', '#c8a060'); GK.text(bannerText, GK.W / 2, GK.H * 0.22 + 23, { size: 20, color: '#ffe9a8' }); c.globalAlpha = 1; }
    if (!save.flags.tut && !dlg) { GK.text('點地圖走路，點人說話', GK.W / 2, GK.H - 30, { size: 14, color: '#ffe9a8' }); if (save.flags['elder0']) { save.flags.tut = 1; } }
    drawDialog(c);
  }
});

// ================= 場景：戰鬥 =================
const BG = {
  field: function (c, W, H, P) { const g2 = c.createLinearGradient(0, 0, 0, H); g2.addColorStop(0, P.sky[0]); g2.addColorStop(0.45, P.sky[1]); g2.addColorStop(0.46, shd(P.ground, 0.1)); g2.addColorStop(1, shd(P.ground, -0.35)); c.fillStyle = g2; c.fillRect(0, 0, W, H); drawMountains(c, W, H * 0.9, 0, [shd(P.sky[0], -0.25), shd(P.sky[0], -0.35)].map(function (x) { return x; })); c.fillStyle = shd(P.ground, 0.05); c.fillRect(0, H * 0.46, W, H * 0.54); for (let i = 0; i < 40; i++) { c.fillStyle = shd(P.ground, (i % 3 - 1) * 0.12); c.fillRect((i * 83) % W, H * 0.5 + (i * 37) % (H * 0.48), 3, 2); } },
  dungeon: function (c, W, H, P) { c.fillStyle = '#1a1210'; c.fillRect(0, 0, W, H); c.fillStyle = '#2a1e18'; for (let i = 0; i < 9; i++) { c.beginPath(); c.ellipse((i * 61) % W, H * 0.2 + (i * 37) % 60, 60, 40, 0, 0, TAU); c.fill(); } const g2 = c.createLinearGradient(0, H * 0.45, 0, H); g2.addColorStop(0, '#3a2a22'); g2.addColorStop(1, '#1a120e'); c.fillStyle = g2; c.fillRect(0, H * 0.45, W, H * 0.55); [W * 0.08, W * 0.92].forEach(function (x) { c.fillStyle = '#4a3020'; c.fillRect(x - 3, H * 0.36, 6, 26); c.fillStyle = 'rgba(255,160,60,.12)'; c.beginPath(); c.arc(x, H * 0.35, 26 + Math.sin(GK.t * 9) * 2, 0, TAU); c.fill(); c.fillStyle = '#ffb030'; c.beginPath(); c.ellipse(x, H * 0.34, 4, 7, 0, 0, TAU); c.fill(); c.fillStyle = '#fff3b0'; c.beginPath(); c.arc(x, H * 0.345, 1.8, 0, TAU); c.fill(); }); }
};
API.battleScene = GK.scene('battle', {
  enter() { this.t = 0; B.phase = 'start'; B.t = 0.9; GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!B) return; this.t += dt; const p = GK.pointer;
    B.fx = B.fx.filter(function (e) { e.t += dt; return e.t < 0.5; }); B.nums = B.nums.filter(function (n) { n.t += dt; n.y -= dt * 30; return n.t < 1.1; });
    if (B.logT > 0) B.logT -= dt;
    B.foes.concat(partyUnits()).forEach(function (u) { if (u.hit > 0) u.hit -= dt; if (u.dead) u.deadT += dt; });
    if (B.phase === 'start') { B.t -= dt; if (B.t <= 0) { log(B.boss ? C.bosses[save.ch].name + ' 擋住了去路！' : alive(B.foes).map(function (f) { return f.name; }).join('、') + ' 出現了！'); nextTurn(); } return; }
    if (B.phase === 'wait') { B.t -= dt; if (B.t <= 0) { const f = B.after; B.after = null; if (f) f(); else nextTurn(); } return; }
    if (B.phase === 'anim') { const was = B.t; B.t -= dt; if (was > B.hitAt && B.t <= B.hitAt && B.hitFn) { B.hitFn(); B.hitFn = null; } if (B.t <= 0) { if (B.actor) B.actor.pose = 'idle'; B.phase = 'wait'; B.t = 0.25; } return; }
    if (B.phase === 'input' && p.pressed && !document.querySelector('.gk-layer')) this.tap(p);
  },
  tap(p) {
    const W = GK.W, H = GK.H, by = battleH();
    if (B.menu === 'target') {
      const kind = B.sel.kind, list = kind === 'foe' ? alive(B.foes) : kind === 'dead' ? partyUnits().filter(function (u) { return u.hp <= 0; }) : alive(partyUnits());
      let best = null, bd = 60; list.forEach(function (u) { const q = pos(u), d = Math.hypot(p.x - q.x, p.y - (q.y - 20)); if (d < bd) { bd = d; best = u; } });
      if (best) { const f = B.sel.fn; B.menu = 'main'; B.sel = null; f(best); return; }
      if (p.y > by) { B.menu = 'main'; B.sel = null; }
      return;
    }
    const btns = this.buttons(); for (const b of btns) if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h) { GK.sfx('click'); b.f(); return; }
  },
  buttons() {
    const W = GK.W, H = GK.H, by = battleH() + 96, u = B.cur, out = [];
    if (B.menu === 'main') { const L = [['攻擊', 'atk'], ['武功', 'skill'], ['藥品', 'item'], ['防守', 'def'], ['逃跑', 'run']]; const bw = (W - 24 - 4 * 8) / 5; L.forEach(function (l, i) { out.push({ x: 12 + i * (bw + 8), y: by + 18, w: bw, h: 56, t: l[0], f: function () { command(l[1]); } }); }); }
    else if (B.menu === 'skill') {
      const ks = CH[u.id].skills.filter(function (s, k) { return u.lv >= CH[u.id].learn[k]; }); const bw = (W - 24 - 8) / 2;
      ks.forEach(function (s, i) { out.push({ x: 12 + (i % 2) * (bw + 8), y: by + 6 + Math.floor(i / 2) * 44, w: bw, h: 38, t: C.skills[s].name + ' ' + SK[s].mp, dis: u.mp < SK[s].mp, f: function () { useSkill(s); } }); });
      out.push({ x: W - 70, y: by - 30, w: 58, h: 28, t: '返回', f: function () { B.menu = 'main'; } });
    }
    return out;
  },
  draw(c) {
    if (!B) return; const W = GK.W, H = GK.H, bh = battleH(), P = PAL[save.ch];
    c.save(); c.beginPath(); c.rect(0, 0, W, bh); c.clip(); (B.area === 'dungeon' ? BG.dungeon : BG.field)(c, W, bh, P);
    // 敵人
    B.foes.forEach(function (f) { if (f.dead && f.deadT > 0.6) return; const q = pos(f); c.save(); c.translate(q.x, q.y); if (f.dead) c.globalAlpha = Math.max(0, 1 - f.deadT / 0.6); const sc = f.boss ? 1.6 : 1.35; c.scale(sc, sc); if (f.hit > 0) c.translate(Math.sin(f.hit * 60) * 3, 0); drawFoe(c, f, f.dead ? 'dead' : f.pose === 'atk' ? 'atk' : f.pose === 'cast' ? 'cast' : 'idle', GK.t + f.slot); if (f.hit > 0) { c.globalCompositeOperation = 'source-atop'; } c.restore();
      if (!f.dead) { const w = f.boss ? 90 : 56; c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(q.x - w / 2, q.y + 6, w, 6); c.fillStyle = '#e04a3a'; c.fillRect(q.x - w / 2 + 1, q.y + 7, (w - 2) * f.hp / f.max, 4); GK.text(f.name + (f.st.poison ? ' 毒' : '') + (f.st.stun ? ' 定' : '') + (f.st.brk ? ' 破' : ''), q.x, q.y + 22, { size: 11, color: f.boss ? '#ffb0a0' : '#fff' }); }
      if (B.menu === 'target' && B.sel.kind === 'foe' && !f.dead) { c.strokeStyle = '#ffe14d'; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y - 18, 30 + Math.sin(GK.t * 6) * 3, 0, TAU); c.stroke(); }
    });
    // 隊伍（面向左）
    partyUnits().forEach(function (u) { const q = pos(u); c.save(); c.translate(q.x - (u === B.actor && u.pose !== 'idle' ? 14 : 0), q.y); c.scale(-1.35, 1.35); if (u.hit > 0) c.translate(Math.sin(u.hit * 60) * 3, 0); drawFighter(c, LOOK[u.id], u.hp <= 0 ? 'dead' : u.pose === 'atk' ? 'atk' : u.pose === 'cast' ? 'cast' : 'idle', GK.t + pIdx(u.id)); c.restore();
      if (B.cur === u && B.phase === 'input') GK.text('▼', q.x, q.y - 62 + Math.sin(GK.t * 6) * 3, { size: 14, color: '#ffe14d' });
      if (B.menu === 'target' && ((B.sel.kind === 'ally' && u.hp > 0) || (B.sel.kind === 'dead' && u.hp <= 0))) { c.strokeStyle = '#7aff9a'; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y - 18, 30 + Math.sin(GK.t * 6) * 3, 0, TAU); c.stroke(); }
      if (B.guard > 0 && u.hp > 0) { c.strokeStyle = 'rgba(255,210,80,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y - 20, 28, 0, TAU); c.stroke(); }
    });
    // 特效
    B.fx.forEach(function (e) { if (e.t < 0) return; const q = pos(e.u), x = q.x, y = q.y - 22, a = 1 - e.t / 0.5; c.globalAlpha = Math.max(0, a);
      if (e.k === 'slash') { c.strokeStyle = e.col || '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 26, -2.2 + e.t * 6, -0.8 + e.t * 6); c.stroke(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke(); }
      else if (e.k === 'qi') { c.fillStyle = e.col || '#bfe6ff'; c.beginPath(); c.ellipse(x + (1 - a) * 0, y, 30 * (1.2 - a * 0.5), 8, -0.4, 0, TAU); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 34 * (1.2 - a), 0, TAU); c.stroke(); }
      else if (e.k === 'needle') { c.strokeStyle = '#e8f4ff'; c.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const yy = y - 12 + i * 6; c.beginPath(); c.moveTo(x + 30 * a + 10, yy); c.lineTo(x + 30 * a + 22, yy); c.stroke(); } c.fillStyle = 'rgba(120,255,90,.5)'; c.beginPath(); c.arc(x, y, 12 * (1 - a), 0, TAU); c.fill(); }
      else if (e.k === 'whirl') { c.strokeStyle = '#ffd0a0'; c.lineWidth = 3; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(x, y, 16 + i * 8, e.t * 20 + i, e.t * 20 + i + 2); c.stroke(); } }
      else if (e.k === 'heal') { for (let i = 0; i < 6; i++) { c.fillStyle = '#9affb0'; const yy = y + 20 - e.t * 80 - (i % 3) * 8; c.fillRect(x - 18 + i * 7, yy, 3, 3); } c.strokeStyle = 'rgba(150,255,170,.8)'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y + 22, 22, 6, 0, 0, TAU); c.stroke(); }
      else if (e.k === 'guard') { c.strokeStyle = '#ffd34d'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 18 + e.t * 30, 0, TAU); c.stroke(); }
      c.globalAlpha = 1; });
    B.nums.forEach(function (n) { c.globalAlpha = Math.min(1, (1.1 - n.t) * 2); GK.text(n.s, n.x, n.y, { size: 20, color: n.c }); c.globalAlpha = 1; });
    if (B.logT > 0) { c.globalAlpha = Math.min(1, B.logT * 2); GK.roundRect(W / 2 - 150, 14, 300, 34, 10, 'rgba(14,10,8,.85)', '#c8a060'); GK.text(B.log, W / 2, 31, { size: 14 }); c.globalAlpha = 1; }
    if (B.menu === 'target') GK.text(B.sel.kind === 'foe' ? '點選要攻擊的敵人' : '點選要給誰用', W / 2, bh - 20, { size: 15, color: '#ffe14d' });
    c.restore();
    // 下方面板：隊伍狀態＋指令
    const g2 = c.createLinearGradient(0, bh, 0, H); g2.addColorStop(0, '#2a1e16'); g2.addColorStop(1, '#140e0a'); c.fillStyle = g2; c.fillRect(0, bh, W, H - bh); c.fillStyle = '#c8a060'; c.fillRect(0, bh, W, 2);
    partyUnits().forEach(function (u, k) { const y = bh + 10 + k * 28, cur = B.cur === u; if (cur) { c.fillStyle = 'rgba(255,225,77,.12)'; c.fillRect(6, y - 2, W - 12, 26); }
      GK.text(C.party[pIdx(u.id)].name + ' Lv' + u.lv, 14, y + 11, { size: 13, align: 'left', color: u.hp <= 0 ? '#888' : cur ? '#ffe14d' : '#fff' });
      const bx = W * 0.36, bw = W * 0.3; c.fillStyle = '#3a1010'; c.fillRect(bx, y + 4, bw, 7); c.fillStyle = u.hp / maxHp(u) > 0.3 ? '#5ad05a' : '#ff5a3a'; c.fillRect(bx, y + 4, bw * Math.max(0, u.hp / maxHp(u)), 7); GK.text(u.hp + '/' + maxHp(u), bx + bw / 2, y + 18, { size: 10 });
      const mx = W * 0.7, mw = W * 0.26; c.fillStyle = '#101a3a'; c.fillRect(mx, y + 4, mw, 7); c.fillStyle = '#4a8aff'; c.fillRect(mx, y + 4, mw * u.mp / maxMp(u), 7); GK.text(u.mp + '/' + maxMp(u), mx + mw / 2, y + 18, { size: 10 });
      if (u.st.poison) GK.text('毒', W * 0.33, y + 11, { size: 11, color: '#7aff5a' }); });
    if (B.phase === 'input') this.buttons().forEach(function (b) { GK.roundRect(b.x, b.y, b.w, b.h, 10, b.dis ? '#3a3430' : '#6a4426', b.dis ? '#555' : '#c8a060'); GK.text(b.t, b.x + b.w / 2, b.y + b.h / 2, { size: b.h > 40 ? 16 : 13, color: b.dis ? '#777' : '#fff' }); });
    else if (!B.result) GK.text('…', W / 2, bh + 140, { size: 18, color: '#a89878' });
  }
});
GK.go('title');
})();
