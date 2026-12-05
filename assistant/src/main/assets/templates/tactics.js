/* 戰棋（完整版，火焰紋章風格）：八章劇情關卡。職業、武器相剋（劍＞斧＞槍＞劍）、命中和必殺、速度快可以追擊、
 * 地形加防禦和迴避、騎兵進不了山、飛行可以過水、弓對飛行特效、僧侶治療、村莊拜訪、要塞回血。
 * 過關目標有：全滅、擊敗頭目、占領、防守幾回合。戰鬥有動畫，升級會抽成長。我方倒下是撤退，王子倒下就輸。 */
(function () {
'use strict';
const C = GK.config({
  title: '聖劍戰記', subtitle: '帶領騎士團奪回王國', story: '魔將軍佔領了王城。年輕的王子帶著僅存的騎士，從邊境出發。',
  units: [
    { id: 'lord', name: '艾倫', desc: '王子，用劍，主角' },
    { id: 'knight', name: '鐵壁', desc: '重騎士，用槍，防禦很高' },
    { id: 'cav', name: '疾風', desc: '騎兵，用斧，移動很遠' },
    { id: 'cleric', name: '莉娜', desc: '僧侶，治療隊友' },
    { id: 'archer', name: '鷹眼', desc: '弓手，遠距離射擊' },
    { id: 'mage', name: '炎華', desc: '法師，火焰魔法' },
    { id: 'peg', name: '天音', desc: '天馬騎士，會飛' }
  ],
  enemies: [
    { id: 'bandit', name: '山賊', desc: '用斧' },
    { id: 'soldier', name: '槍兵', desc: '用槍' },
    { id: 'merc', name: '傭兵', desc: '用劍，很快' },
    { id: 'earcher', name: '弓兵', desc: '用弓' },
    { id: 'emage', name: '黑魔道士', desc: '黑暗魔法' },
    { id: 'ecav', name: '敵騎兵', desc: '騎馬用槍' },
    { id: 'armor', name: '重甲兵', desc: '全身盔甲' },
    { id: 'wyvern', name: '飛龍騎士', desc: '騎飛龍用斧' }
  ],
  bosses: [
    { id: 'b1', name: '山賊頭目 鐵牙', say: '這個村子歸我了，滾開！' },
    { id: 'b2', name: '影刃', say: '森林裡，沒有人逃得出我的刀。' },
    { id: 'b3', name: '槍鬼 巴爾', say: '想過河？先過我這一關。' },
    { id: 'b4', name: '熊王', say: '這座山寨，是用骨頭堆起來的！' },
    { id: 'b5', name: '鐵壁將軍', say: '要塞早晚會塌，你們撐不了多久。' },
    { id: 'b6', name: '龍騎將 薩洛', say: '天空是飛龍的。' },
    { id: 'b7', name: '王城守將', say: '這扇門後就是王城，休想前進一步。' },
    { id: 'b8', name: '魔將軍 札卡', say: '王子，你的旅程到此為止。' }
  ],
  chapters: [
    { name: '邊境村莊', text: '山賊正在搶劫村莊。把他們全部趕走！' },
    { name: '森林伏擊', text: '森林裡有弓兵埋伏。弓手鷹眼加入了隊伍。' },
    { name: '河畔渡口', text: '敵人守住了兩座橋。法師炎華加入了隊伍。' },
    { name: '山寨', text: '騎兵進不了山，從中間的山道攻上去。' },
    { name: '堅守要塞', text: '敵軍包圍了要塞。守住大門，撐過七回合！' },
    { name: '天空騎士', text: '飛龍從湖上飛來。天馬騎士天音加入了隊伍。弓箭對飛行的敵人特別有效。' },
    { name: '王城前哨', text: '打倒守將，讓王子占領城門。' },
    { name: '魔王殿', text: '最後的戰鬥。打倒坐在王座上的魔將軍！' }
  ],
  items: { potion: { name: '傷藥' } },
  ending: { text: '魔將軍倒下了。王城的鐘聲再次響起，王國迎來了和平。' }
}, ['units', 'enemies', 'bosses', 'chapters']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2, COLS = 9, ROWS = 13;
const PNAME = {}, ENAME = {};
['lord', 'knight', 'cav', 'cleric', 'archer', 'mage', 'peg'].forEach(function (id, i) { PNAME[id] = C.units[i]; });
['bandit', 'soldier', 'merc', 'earcher', 'emage', 'ecav', 'armor', 'wyvern'].forEach(function (id, i) { ENAME[id] = C.enemies[i]; });

// ================= 資料 =================
const STATS = ['hp', 'str', 'mag', 'skl', 'spd', 'def', 'res'];
const STAT_ZH = { hp: 'HP', str: '力量', mag: '魔力', skl: '技巧', spd: '速度', def: '守備', res: '魔防' };
// mt=威力 hit=命中 cr=必殺 r=射程 mag=魔法
const WPN = {
  sword: { zh: '劍', mt: 5, hit: 90, cr: 5, r: [1, 1] }, lance: { zh: '槍', mt: 7, hit: 80, cr: 0, r: [1, 1] }, axe: { zh: '斧', mt: 8, hit: 72, cr: 0, r: [1, 1] },
  bow: { zh: '弓', mt: 6, hit: 85, cr: 0, r: [2, 2] }, fire: { zh: '火焰', mt: 5, hit: 90, cr: 0, r: [1, 2], mag: true }, dark: { zh: '暗黑', mt: 7, hit: 80, cr: 0, r: [1, 2], mag: true },
  staff: { zh: '杖', mt: 0, hit: 0, cr: 0, r: [1, 1], heal: true }
};
const TRI = { sword: 'axe', axe: 'lance', lance: 'sword' }; // 左邊克右邊
// 移動種類：0 步兵 1 重甲 2 騎馬 3 飛行
const CL = {
  lord: { zh: '王子', w: 'sword', mv: 0, mov: 5, b: [22, 6, 1, 8, 9, 6, 3], g: [80, 50, 10, 55, 55, 35, 30] },
  knight: { zh: '重騎士', w: 'lance', mv: 1, mov: 4, b: [24, 8, 0, 5, 2, 11, 1], g: [85, 45, 0, 35, 25, 50, 15] },
  cav: { zh: '騎兵', w: 'axe', mv: 2, mov: 7, b: [21, 7, 0, 6, 7, 6, 2], g: [75, 45, 0, 40, 45, 30, 15] },
  cleric: { zh: '僧侶', w: 'staff', mv: 0, mov: 5, b: [18, 0, 6, 5, 8, 3, 7], g: [55, 0, 55, 35, 45, 15, 55] },
  archer: { zh: '弓手', w: 'bow', mv: 0, mov: 5, b: [19, 6, 0, 9, 7, 4, 2], g: [70, 45, 0, 55, 45, 25, 20] },
  mage: { zh: '法師', w: 'fire', mv: 0, mov: 5, b: [17, 0, 8, 6, 6, 2, 6], g: [55, 0, 60, 45, 45, 15, 45] },
  peg: { zh: '天馬騎士', w: 'lance', mv: 3, mov: 7, b: [18, 5, 2, 9, 11, 4, 7], g: [65, 40, 15, 55, 65, 20, 45] },
  bandit: { zh: '山賊', w: 'axe', mv: 0, mov: 5, b: [20, 5, 0, 2, 4, 3, 0] },
  soldier: { zh: '槍兵', w: 'lance', mv: 0, mov: 5, b: [19, 5, 0, 3, 4, 5, 1] },
  merc: { zh: '傭兵', w: 'sword', mv: 0, mov: 5, b: [19, 5, 0, 6, 8, 4, 1] },
  earcher: { zh: '弓兵', w: 'bow', mv: 0, mov: 5, b: [18, 5, 0, 5, 5, 3, 1] },
  emage: { zh: '黑魔道士', w: 'dark', mv: 0, mov: 5, b: [16, 0, 6, 4, 5, 1, 5] },
  ecav: { zh: '騎兵', w: 'lance', mv: 2, mov: 7, b: [21, 6, 0, 4, 6, 5, 1] },
  armor: { zh: '重甲兵', w: 'lance', mv: 1, mov: 4, b: [24, 7, 0, 3, 1, 9, 0] },
  wyvern: { zh: '飛龍騎士', w: 'axe', mv: 3, mov: 7, b: [24, 8, 0, 4, 5, 8, 0] }
};
const EG = [65, 32, 35, 30, 30, 26, 18]; // 敵人每升一級平均成長（%）
const BOSS = [
  { cls: 'bandit', lv: 3, add: [8, 2, 0, 1, 1, 2, 0] },
  { cls: 'merc', lv: 4, add: [8, 2, 0, 3, 3, 1, 1] },
  { cls: 'soldier', lv: 5, add: [10, 3, 0, 2, 1, 2, 1], far: true },
  { cls: 'bandit', lv: 6, add: [12, 4, 0, 2, 1, 3, 1], far: true },
  { cls: 'armor', lv: 7, add: [12, 3, 0, 2, 1, 4, 1] },
  { cls: 'wyvern', lv: 8, add: [10, 4, 0, 2, 2, 3, 2] },
  { cls: 'soldier', lv: 9, add: [12, 4, 0, 3, 3, 1, 2], far: true },
  { cls: 'emage', lv: 10, add: [16, 0, 5, 4, 4, 5, 6] }
];
// 地形：cost[步,重甲,騎,飛]（0=不能進）、守備、迴避、回血
const TER = {
  '.': { zh: '平原', c: [1, 1, 1, 1] }, 'r': { zh: '道路', c: [1, 1, 1, 1] }, '=': { zh: '橋', c: [1, 1, 1, 1] },
  'f': { zh: '森林', c: [2, 2, 3, 1], d: 1, a: 20 }, 'm': { zh: '山', c: [4, 0, 0, 1], d: 2, a: 30 },
  '~': { zh: '河', c: [0, 0, 0, 1] }, '#': { zh: '城牆', c: [0, 0, 0, 0] }, 'h': { zh: '村莊', c: [1, 1, 1, 1], a: 10 }, 'x': { zh: '廢墟', c: [1, 1, 1, 1] },
  'F': { zh: '要塞', c: [2, 2, 2, 1], d: 2, a: 20, heal: true }, 'T': { zh: '王座', c: [1, 1, 1, 1], d: 3, a: 30, heal: true }, 'g': { zh: '城門', c: [1, 1, 1, 1], d: 2, a: 20, heal: true },
  '_': { zh: '地板', c: [1, 1, 1, 1] }, 'p': { zh: '柱子', c: [2, 2, 3, 1], d: 1, a: 20 }, 'c': { zh: '地毯', c: [1, 1, 1, 1] }
};
// 八章：地圖（9×13，上面是敵方）、我方出場位置、敵人 [職業, 等級, x, y, AI]、頭目、目標、增援、加入的人
const CH = [
  { th: 'field', goal: 'rout', map: ['mmf...fmm', 'm..h.h..m', 'f..rrr..f', '..hrrrh.f', '....r....', 'ff..r..f.', '...rrr...', '.f.r.r.f.', '...r.r...', 'f..r.r..f', '...rrr...', '.f.....f.', '.........'],
    spawn: [[4, 12], [3, 11], [5, 11], [4, 11], [2, 12], [6, 12], [3, 12]], boss: [0, 4, 2],
    foes: [['bandit', 1, 2, 4, 'raid'], ['bandit', 1, 6, 4, 'raid'], ['bandit', 1, 1, 7, 'charge'], ['bandit', 2, 7, 7, 'charge'], ['bandit', 1, 4, 6, 'wait']], join: ['lord', 'knight', 'cav', 'cleric'] },
  { th: 'forest', goal: 'boss', map: ['ff.fff.ff', 'f...F..ff', '.ff...f..', 'f..f.f..f', '..f...ff.', 'f...f...f', '.ff...f..', 'f...ff..f', '..f....f.', 'f..f.f...', '.f.....ff', '...f.....', 'f.......f'],
    spawn: [[4, 12], [3, 11], [5, 11], [4, 11], [2, 12], [6, 12], [3, 12]], boss: [1, 4, 1],
    foes: [['earcher', 2, 1, 2, 'wait'], ['earcher', 2, 6, 4, 'wait'], ['merc', 2, 4, 5, 'charge'], ['bandit', 2, 0, 7, 'charge'], ['bandit', 2, 8, 7, 'charge'], ['soldier', 2, 5, 3, 'wait'], ['merc', 3, 3, 3, 'wait']], join: ['archer'] },
  { th: 'field', goal: 'boss', map: ['mf.h.F..m', 'f....r..f', '..f.rr...', '.f..r..f.', '..rrrrr..', '~~=~~~=~~', '~~=~~~=~~', '..r...r..', 'f.rrrrr.f', '....r....', '.f..r..f.', '..h.r.h..', '.........'],
    spawn: [[4, 12], [3, 12], [5, 12], [4, 11], [2, 12], [6, 12], [3, 11]], boss: [2, 5, 0],
    foes: [['armor', 3, 2, 4, 'wait'], ['soldier', 3, 6, 4, 'wait'], ['earcher', 3, 4, 3, 'wait'], ['earcher', 3, 1, 3, 'wait'], ['emage', 3, 6, 2, 'wait'], ['bandit', 3, 0, 8, 'charge'], ['bandit', 3, 8, 8, 'charge'], ['merc', 3, 4, 1, 'wait']], join: ['mage'] },
  { th: 'mountain', goal: 'boss', map: ['mmm.F.mmm', 'mm.....mm', 'm..f.f..m', 'mm..r..mm', 'm...r...m', '..mmrmm..', 'h.m.r.m.h', '...rrr...', 'fm.r.r.mf', 'f..r.r..f', '..mr.rm..', '....r....', '.........'],
    spawn: [[4, 12], [3, 12], [5, 12], [4, 11], [2, 12], [6, 12], [3, 11]], boss: [3, 4, 0],
    foes: [['bandit', 4, 4, 4, 'wait'], ['earcher', 4, 2, 5, 'hold'], ['earcher', 4, 6, 5, 'hold'], ['bandit', 4, 1, 7, 'raid'], ['bandit', 4, 7, 7, 'raid'], ['merc', 4, 3, 2, 'wait'], ['merc', 5, 5, 2, 'wait'], ['bandit', 5, 2, 1, 'wait']], join: [] },
  { th: 'field', goal: 'defend', turns: 7, map: ['.........', '.f.....f.', '...f.f...', 'f.......f', '.###g###.', '.#.....#.', '.#.F.F.#.', '.#.....#.', '.###g###.', 'f.......f', '...f.f...', '.f.....f.', '.........'],
    spawn: [[4, 6], [4, 5], [4, 7], [3, 6], [5, 6], [3, 5], [5, 7]], boss: null,
    foes: [['soldier', 5, 2, 1, 'charge'], ['bandit', 5, 6, 1, 'charge'], ['earcher', 5, 4, 2, 'charge'], ['soldier', 5, 2, 11, 'charge'], ['bandit', 5, 6, 11, 'charge'], ['merc', 5, 4, 10, 'charge']],
    reinf: [[2, 'bandit', 5, 0, 0], [2, 'soldier', 5, 8, 12], [3, 'earcher', 5, 8, 0], [3, 'bandit', 6, 0, 12], [4, 'boss', 4, 4, 0], [4, 'merc', 5, 0, 6], [5, 'ecav', 6, 8, 6], [5, 'soldier', 6, 0, 0], [6, 'bandit', 6, 8, 12], [6, 'earcher', 6, 0, 12]], bossIdx: 4, join: [] },
  { th: 'lake', goal: 'boss', map: ['f..h...ff', '...r.....', '.f.r..f..', '...r~~~..', 'f.rr~~~~.', '..r~~~~~f', '..r.~~~..', 'f.rr..f..', '...r....f', '.f.r.f...', '...r.....', 'f..r...f.', '...r.....'],
    spawn: [[3, 12], [2, 12], [4, 12], [3, 11], [1, 12], [5, 12], [4, 11]], boss: [5, 7, 1],
    foes: [['wyvern', 6, 6, 4, 'charge'], ['wyvern', 6, 8, 2, 'wait'], ['wyvern', 7, 5, 1, 'wait'], ['earcher', 6, 1, 2, 'wait'], ['earcher', 6, 2, 0, 'wait'], ['ecav', 6, 0, 5, 'charge'], ['ecav', 7, 1, 4, 'wait'], ['soldier', 6, 3, 1, 'wait']], join: ['peg'] },
  { th: 'castle', goal: 'seize', map: ['#########', '####g####', '.........', '..F...F..', '....r....', 'ff..r..ff', '...rrr...', '.h.r.r.h.', '...r.r...', 'ff.rrr.ff', '....r....', '.f..r..f.', '....r....'],
    spawn: [[4, 12], [3, 12], [5, 12], [4, 11], [2, 12], [6, 12], [3, 11]], boss: [6, 4, 1],
    foes: [['armor', 7, 3, 2, 'wait'], ['armor', 7, 5, 2, 'wait'], ['soldier', 7, 2, 3, 'wait'], ['soldier', 7, 6, 3, 'wait'], ['earcher', 7, 1, 2, 'wait'], ['earcher', 7, 7, 2, 'wait'], ['emage', 7, 4, 4, 'wait'], ['ecav', 7, 0, 6, 'charge'], ['ecav', 7, 8, 6, 'charge']], join: [] },
  { th: 'hall', goal: 'boss', map: ['#__pTp__#', '#___c___#', '#p__c__p#', '#___c___#', '##__c__##', '#p__c__p#', '#___c___#', '#___c___#', '#p__c__p#', '#___c___#', '##__c__##', '#___c___#', '#___c___#'],
    spawn: [[4, 12], [3, 12], [5, 12], [4, 11], [2, 12], [6, 12], [3, 11]], boss: [7, 4, 0],
    foes: [['emage', 8, 2, 2, 'wait'], ['emage', 8, 6, 2, 'wait'], ['armor', 8, 3, 3, 'wait'], ['armor', 8, 5, 3, 'wait'], ['merc', 8, 2, 6, 'charge'], ['merc', 8, 6, 6, 'charge'], ['earcher', 8, 4, 5, 'wait'], ['ecav', 8, 1, 8, 'charge']],
    reinf: [[3, 'merc', 8, 1, 0], [3, 'merc', 8, 7, 0], [5, 'emage', 8, 2, 0]], join: [] }
];
const JOIN_LV = { lord: 1, knight: 2, cav: 2, cleric: 1, archer: 3, mage: 4, peg: 6 };

// ================= 存檔 =================
let save = GK.load('tactics', null) || {};
if (typeof save.ch !== 'number') save.ch = 0; if (!Array.isArray(save.roster)) save.roster = null; if (!Array.isArray(save.clear)) save.clear = []; if (save.anim == null) save.anim = true;
function persist() { GK.save('tactics', save); }

// ================= 單位 =================
function mkUnit(cls, team, lv, add) {
  const B = CL[cls], u = { cls: cls, team: team, lv: 1, exp: 0, x: 0, y: 0, done: false, potions: team === 'p' ? 2 : 0, hitT: 0 };
  STATS.forEach(function (k, i) { u[k] = B.b[i]; });
  if (team === 'e') STATS.forEach(function (k, i) { u[k] += Math.floor(EG[i] * (lv - 1) / 100 + (k === 'hp' ? 0.5 : 0.3)); });
  else STATS.forEach(function (k, i) { u[k] += Math.floor(B.g[i] * (lv - 1) / 100); });
  if (add) STATS.forEach(function (k, i) { u[k] += add[i]; });
  if (team === 'e' && DIFF !== 1) { u.hp = Math.round(u.hp * DIFF); u.str = Math.round(u.str * (0.6 + DIFF * 0.4)); u.mag = Math.round(u.mag * (0.6 + DIFF * 0.4)); }
  u.lv = lv; u.max = u.hp; return u;
}
function nameOf(u) { return u.boss != null ? C.bosses[u.boss].name : u.team === 'p' ? PNAME[u.cls].name : ENAME[u.cls].name; }
function wpn(u) { return WPN[CL[u.cls].w]; }
function rng(u) { const w = wpn(u); return u.far ? [1, 2] : w.r; }
function wBonus(u) { return u.team === 'p' ? Math.min(5, Math.floor((u.lv - 1) / 3)) : u.boss != null ? 1 : 0; }
function isFly(u) { return CL[u.cls].mv === 3; }

// ================= 狀態 =================
let st = null;
const API = window.__tac = { CH: CH, CL: CL, get st() { return st; }, get save() { return save; } };
function tile(x, y) { return x < 0 || y < 0 || x >= COLS || y >= ROWS ? '#' : st.map[y][x]; }
function unitAt(x, y) { for (const u of st.units) if (u.hp > 0 && u.x === x && u.y === y) return u; return null; }
function alive(team) { return st.units.filter(function (u) { return u.hp > 0 && u.team === team; }); }
function cost(u, x, y) { const t = TER[tile(x, y)]; return t ? t.c[CL[u.cls].mv] : 0; }
function terOf(u, x, y) { const t = TER[tile(x, y)] || {}; return isFly(u) ? { d: 0, a: 0 } : { d: t.d || 0, a: t.a || 0 }; }
function startChapter(i, roster) {
  const D = CH[i];
  st = { i: i, D: D, map: D.map.map(function (r) { return r.split(''); }), units: [], turn: 1, phase: 'player', ui: 'idle', sel: null, busy: [], log: [], visited: {}, danger: false, dangerSet: null,
    msg: '', msgT: 0, rs: {}, seized: false, over: false, eq: null, info: null, intro: true, fast: false, dead: [] };
  // 我方
  let team = roster ? roster.map(function (r) { return Object.assign({}, r); }) : [];
  for (let k = 0; k <= i; k++) CH[k].join.forEach(function (cls) { if (!team.some(function (u) { return u.cls === cls; })) { const u = mkUnit(cls, 'p', JOIN_LV[cls]); if (k === i && i > 0) st.newcomer = cls; team.push(u); } });
  const order = ['lord', 'knight', 'cav', 'cleric', 'archer', 'mage', 'peg'];
  team.sort(function (a, b) { return order.indexOf(a.cls) - order.indexOf(b.cls); });
  team.forEach(function (u, k) { u.hp = u.max; u.done = false; u.team = 'p'; u.hitT = 0; const sp = D.spawn[k] || D.spawn[0]; u.x = sp[0]; u.y = sp[1]; st.units.push(u); });
  D.foes.forEach(function (f) { const u = mkUnit(f[0], 'e', f[1]); u.x = f[2]; u.y = f[3]; u.ai = f[4]; st.units.push(u); });
  if (D.boss) st.units.push(mkBoss(D.boss[0], D.boss[1], D.boss[2]));
  st.units.forEach(function (u) { u.px = u.x; u.py = u.y; });
  st.lord = st.units.find(function (u) { return u.cls === 'lord'; });
  layoutDirty = true;
}
function mkBoss(bi, x, y) { const B = BOSS[bi], u = mkUnit(B.cls, 'e', B.lv, B.add); u.boss = bi; u.far = !!B.far; u.ai = st.D.goal === 'defend' ? 'charge' : 'hold'; u.x = x; u.y = y; u.px = x; u.py = y; return u; }
API.startChapter = startChapter;

// ================= 移動範圍 =================
function reach(u, ignoreUnits) {
  const mov = CL[u.cls].mov, R = new Map(), q = [[u.x, u.y]]; R.set(u.x + ',' + u.y, { c: 0, p: null });
  if (u.ai === 'hold' && u.team === 'e') return R;
  while (q.length) {
    let bi = 0; for (let k = 1; k < q.length; k++) if (R.get(q[k][0] + ',' + q[k][1]).c < R.get(q[bi][0] + ',' + q[bi][1]).c) bi = k;
    const cur = q.splice(bi, 1)[0], ck = cur[0] + ',' + cur[1], cc = R.get(ck).c;
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur[0] + d[0], ny = cur[1] + d[1], k = nx + ',' + ny, mc = cost(u, nx, ny); if (!mc) continue;
      const nc = cc + mc; if (nc > mov) continue;
      const o = ignoreUnits ? null : unitAt(nx, ny); if (o && o.team !== u.team) continue;
      if (!R.has(k) || R.get(k).c > nc) { R.set(k, { c: nc, p: ck }); q.push([nx, ny]); }
    }
  }
  if (!ignoreUnits) for (const k of Array.from(R.keys())) { const p = k.split(',').map(Number), o = unitAt(p[0], p[1]); if (o && o !== u) R.get(k).pass = true; }
  return R;
}
function standable(R) { const out = []; for (const [k, v] of R) if (!v.pass) { const p = k.split(','); out.push([+p[0], +p[1]]); } return out; }
function pathTo(R, x, y) { const out = []; let k = x + ',' + y; while (k) { const p = k.split(','); out.unshift([+p[0], +p[1]]); k = R.get(k).p; } return out; }
function attackTiles(u, R) {
  const r = rng(u), S = new Set(); if (wpn(u).heal) return S;
  for (const t of standable(R)) for (let dx = -r[1]; dx <= r[1]; dx++) for (let dy = -r[1]; dy <= r[1]; dy++) { const d = Math.abs(dx) + Math.abs(dy); if (d < r[0] || d > r[1]) continue; const x = t[0] + dx, y = t[1] + dy; if (x >= 0 && y >= 0 && x < COLS && y < ROWS) S.add(x + ',' + y); }
  return S;
}
function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function inRangeFrom(u, x, y, t) { const d = Math.abs(t.x - x) + Math.abs(t.y - y), r = rng(u); return d >= r[0] && d <= r[1]; }

// ================= 戰鬥計算 =================
function triOf(a, d) { const wa = CL[a.cls].w, wd = CL[d.cls].w; return TRI[wa] === wd ? 1 : TRI[wd] === wa ? -1 : 0; }
function calc(a, d, ax, ay, dx, dy) {
  const w = wpn(a); if (w.heal) return null;
  const tri = triOf(a, d), eff = CL[a.cls].w === 'bow' && isFly(d) ? 3 : 1, T = terOf(d, dx, dy);
  const pow = (w.mag ? a.mag : a.str) + (w.mt + wBonus(a)) * eff + tri, prot = (w.mag ? d.res : d.def) + T.d;
  const dmg = Math.max(0, pow - prot);
  const hit = GK.clamp(w.hit + a.skl * 2 + tri * 15 - (d.spd * 2 + T.a), 0, 100);
  const crit = GK.clamp(w.cr + Math.floor(a.skl / 2) + (a.boss != null ? 5 : 0) - Math.floor(d.skl / 3), 0, 100);
  return { dmg: dmg, hit: Math.round(hit), crit: Math.round(crit), x2: a.spd >= d.spd + 4, eff: eff > 1, tri: tri };
}
function canHit(a, d, ax, ay, dx, dy) { if (wpn(a).heal) return false; const dd = Math.abs(ax - dx) + Math.abs(ay - dy), r = rng(a); return dd >= r[0] && dd <= r[1]; }
function forecast(a, d, ax, ay) { const A = calc(a, d, ax, ay, d.x, d.y), D = canHit(d, a, d.x, d.y, ax, ay) ? calc(d, a, d.x, d.y, ax, ay) : null; return { A: A, D: D }; }
// 擲骰：回傳每一下的結果
function resolve(a, d, ax, ay) {
  const F = forecast(a, d, ax, ay), seq = [['a', F.A]]; if (F.D) seq.push(['d', F.D]); if (F.A.x2) seq.push(['a', F.A]); if (F.D && F.D.x2) seq.push(['d', F.D]);
  let ha = a.hp, hd = d.hp; const out = [];
  for (const s of seq) {
    if (ha <= 0 || hd <= 0) break;
    const f = s[1], r1 = Math.random() * 100, r2 = Math.random() * 100, hit = (r1 + r2) / 2 < f.hit, crit = hit && Math.random() * 100 < f.crit, dmg = hit ? f.dmg * (crit ? 3 : 1) : 0;
    if (s[0] === 'a') hd = Math.max(0, hd - dmg); else ha = Math.max(0, ha - dmg);
    out.push({ who: s[0], hit: hit, crit: crit, dmg: dmg, ha: ha, hd: hd });
  }
  return { strikes: out, ha: ha, hd: hd, F: F };
}
function expFor(p, o, killed, dealt) { const diff = o.lv - p.lv; let e = killed ? 28 + diff * 3 + (o.boss != null ? 40 : 0) : dealt ? 10 + diff : 1; return GK.clamp(Math.round(e), 1, 100); }
function gainExp(u, e) {
  if (u.team !== 'p' || u.hp <= 0 || u.lv >= 20) return null;
  u.exp += e; if (u.exp < 100) return null;
  u.exp -= 100; u.lv++; const g = CL[u.cls].g, up = {};
  STATS.forEach(function (k, i) { if (Math.random() * 100 < g[i]) { up[k] = 1; if (k === 'hp') { u.max++; u.hp++; } else u[k]++; } });
  if (Object.keys(up).length === 0) { const k = STATS[1 + Math.floor(Math.random() * 6)]; if (CL[u.cls].g[STATS.indexOf(k)] > 0) { up[k] = 1; u[k]++; } else { up.hp = 1; u.max++; u.hp++; } }
  return up;
}
// 實際打一場（結果套用到單位上）
function fight(a, d, ax, ay) {
  const R = resolve(a, d, ax, ay); a.hp = R.ha; d.hp = R.hd;
  const p = a.team === 'p' ? a : d, o = p === a ? d : a, pk = p === a ? 'a' : 'd';
  const dealt = R.strikes.some(function (s) { return s.who === pk && s.hit; });
  const lvl = p.hp > 0 ? gainExp(p, expFor(p, o, o.hp <= 0, dealt)) : null;
  if (a.ai === 'wait') a.ai = 'charge'; if (d.ai === 'wait') d.ai = 'charge';
  return { R: R, lvl: lvl, p: p };
}
function heal(c, t) { const amt = 10 + c.mag; const before = t.hp; t.hp = Math.min(t.max, t.hp + amt); return { amt: t.hp - before, lvl: gainExp(c, 14) }; }

// ================= 回合流程 =================
function busy() { return st.busy.length > 0; }
function push(o) { st.busy.push(o); }
function banner(text, col) { if (st.fast) return; push({ k: 'banner', text: text, col: col || '#fff', t: 0, dur: 1.0 }); }
function note(s) { st.msg = s; st.msgT = 2.2; }
function afterAction(u) {
  u.done = true; st.sel = null; st.ui = 'idle'; st.dangerSet = null; st.eq = null;
  checkEnd();
  if (!st.over && st.phase === 'player' && alive('p').every(function (v) { return v.done; })) endPlayerPhase();
}
function deaths() {
  for (const u of st.units) if (u.hp <= 0 && !u.gone) {
    u.gone = true;
    if (u.team === 'p') { st.dead.push(u.cls); note(nameOf(u) + (u.cls === 'lord' ? ' 倒下了……' : ' 受了重傷，撤退了')); }
    else if (u.boss != null && !st.fast) note(nameOf(u) + '：「可惡……」');
  }
}
function checkEnd() {
  deaths();
  if (st.over) return;
  if (!st.lord || st.lord.hp <= 0 || alive('p').length === 0) { lose(); return; }
  const g = st.D.goal, foes = alive('e');
  const pendingReinf = (st.D.reinf || []).some(function (r) { return !st.rs[r.join()]; });
  if (g === 'rout' && foes.length === 0 && !pendingReinf) win();
  else if (g === 'boss' && !st.units.some(function (u) { return u.boss != null && u.hp > 0; })) win();
  else if (g === 'seize' && st.seized) win();
  else if (g === 'defend' && foes.length === 0 && !pendingReinf) win();
}
function win() { st.over = 'win'; GK.sfx('win'); if (save.clear.indexOf(st.i) < 0) save.clear.push(st.i); save.ch = Math.max(save.ch, st.i + 1); const prevNext = save.next || 0;
  const roster = st.units.filter(function (u) { return u.team === 'p'; }).map(function (u) { const o = {}; ['cls', 'lv', 'exp', 'max', 'str', 'mag', 'skl', 'spd', 'def', 'res', 'potions'].forEach(function (k) { o[k] = u[k]; }); o.hp = o.max; o.potions = Math.max(o.potions, 1); return o; });
  save.roster = roster; save.next = Math.max(prevNext, st.i + 1); persist(); if (!st.fast) push({ k: 'end', t: 0, win: true }); }
function lose() { st.over = 'lose'; GK.sfx('lose'); if (!st.fast) push({ k: 'end', t: 0, win: false }); }
function endPlayerPhase() {
  st.phase = 'enemy'; st.sel = null; st.ui = 'idle'; st.eq = null;
  // 增援
  for (const r of (st.D.reinf || [])) if (r[0] === st.turn && !st.rs[r.join()]) {
    st.rs[r.join()] = true;
    let x = r[3], y = r[4];
    if (unitAt(x, y)) { let ok = false; for (let dd = 1; dd < 3 && !ok; dd++) for (let dx = -dd; dx <= dd && !ok; dx++) for (let dy = -dd; dy <= dd && !ok; dy++) { const tx = x + dx, ty = y + dy; if (!unitAt(tx, ty) && TER[tile(tx, ty)] && TER[tile(tx, ty)].c[0]) { x = tx; y = ty; ok = true; } } if (!ok) continue; }
    const u = r[1] === 'boss' ? mkBoss(st.D.bossIdx, x, y) : mkUnit(r[1], 'e', r[2]); u.x = x; u.y = y; u.px = x; u.py = y; if (!u.ai) u.ai = 'charge'; u.ai = 'charge'; st.units.push(u);
    if (u.boss != null) { st.bossTalk = u.boss; if (!st.fast) push({ k: 'talk', who: u.boss, t: 0 }); }
  }
  phaseHeal('e');
  banner('敵方回合', '#ff8a8a');
  st.queue = alive('e').slice().sort(function (a, b) { return (a.ai === 'hold') - (b.ai === 'hold') || dist(a, st.lord) - dist(b, st.lord); });
  st.units.forEach(function (u) { if (u.team === 'e') u.done = false; });
}
function phaseHeal(team) {
  for (const u of alive(team)) { const t = TER[tile(u.x, u.y)]; if (t && t.heal && u.hp < u.max) { const a = Math.min(u.max - u.hp, Math.ceil(u.max * 0.2)); u.hp += a; if (!st.fast) fxText(u.x, u.y, '+' + a, '#7dffa0'); } }
}
function startPlayerPhase() {
  st.turn++; st.phase = 'player';
  // 被敵人站上的村莊會被毀
  for (const u of alive('e')) if (tile(u.x, u.y) === 'h' && u.ai === 'raid') { st.map[u.y][u.x] = 'x'; layoutDirty = true; note('村莊被山賊毀了！'); }
  st.units.forEach(function (u) { if (u.team === 'p') u.done = false; });
  phaseHeal('p');
  if (st.D.goal === 'defend' && st.turn > st.D.turns) { win(); return; }
  banner('第 ' + st.turn + ' 回合', '#7fdcff');
}
// 敵人一個一個行動
function enemyStep() {
  while (st.queue.length) {
    const u = st.queue.shift(); if (u.hp <= 0) continue;
    const plan = aiPlan(u); if (!plan) continue;
    doMove(u, plan.x, plan.y, plan.path, function () {
      if (plan.t && plan.t.hp > 0 && u.hp > 0) doAttack(u, plan.t, function () { u.done = true; });
      else u.done = true;
    });
    return;
  }
  if (!st.over) startPlayerPhase();
}
// AI：對誰造成最多傷害（能殺最好），也看反擊和地形
function aiPlan(u, foeTeam) {
  const enemyTeam = foeTeam || (u.team === 'e' ? 'p' : 'e'), targets = alive(enemyTeam); if (!targets.length && !u.goal) return null;
  const R = reach(u), tiles = standable(R);
  let best = null, bs = -1e9;
  if (wpn(u).heal) {
    const allies = alive(u.team).filter(function (a) { return a !== u && a.hp < a.max; });
    for (const t of tiles) for (const a of allies) if (Math.abs(a.x - t[0]) + Math.abs(a.y - t[1]) === 1) { const sc = (a.max - a.hp) * (a.cls === 'lord' ? 1.5 : 1) - dangerAt(u, t[0], t[1]) * 0.6; if (sc > bs) { bs = sc; best = { x: t[0], y: t[1], heal: a }; } }
    if (best && bs > 3) { best.path = pathTo(R, best.x, best.y); return best; }
    best = null; bs = -1e9;
  } else for (const t of tiles) for (const tg of targets) {
    if (!inRangeFrom(u, t[0], t[1], tg)) continue;
    const A = calc(u, tg, t[0], t[1], tg.x, tg.y), D = canHit(tg, u, tg.x, tg.y, t[0], t[1]) ? calc(tg, u, tg.x, tg.y, t[0], t[1]) : null;
    const n = A.x2 ? 2 : 1, ed = A.hit / 100 * A.dmg * n, kill = A.dmg * n >= tg.hp && A.hit > 0 ? 40 + A.hit * 0.4 : 0;
    const back = D ? D.hit / 100 * D.dmg * (D.x2 ? 2 : 1) : 0, T = terOf(u, t[0], t[1]);
    let sc = ed + kill - back * (u.team === 'p' ? 1.1 : 0.5) + T.d * 2 + T.a * 0.05 + (tg.cls === 'lord' ? 6 : 0) + (tg.cls === 'cleric' ? 3 : 0) - (u.team === 'p' ? dangerAt(u, t[0], t[1]) * (u.cls === 'lord' ? 0.9 : 0.35) : 0);
    if (u.team === 'p' && back * 1.2 >= u.hp && !(kill > 0 && A.hit > 70)) sc -= 30;
    if (sc > bs) { bs = sc; best = { x: t[0], y: t[1], t: tg }; }
  }
  if (u.team === 'e' && u.ai === 'wait' && !best) return null;
  if (u.team === 'e' && u.ai === 'hold') return best ? (best.path = [[u.x, u.y]], best) : null;
  if (best && (u.team === 'e' || bs > -10)) { best.path = pathTo(R, best.x, best.y); return best; }
  // 走向目標
  let goals = targets.map(function (t) { return [t.x, t.y]; });
  if (u.ai === 'raid') { const hs = []; for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (st.map[y][x] === 'h' && !st.visited[x + ',' + y]) hs.push([x, y]); if (hs.length) goals = hs; }
  if (u.team === 'p' && u.goal) goals = [u.goal];
  if (wpn(u).heal) { const al = alive(u.team).filter(function (a) { return a !== u; }); if (al.length) goals = al.map(function (a) { return [a.x, a.y]; }); }
  const field = distField(u, goals);
  let bt = null, bd = 1e9;
  for (const t of tiles) { let v = field[t[1] * COLS + t[0]]; if (u.team === 'p') { const dg = dangerAt(u, t[0], t[1]); v += dg * 0.1 + (dg > u.hp * 0.45 ? 30 : 0); } if (v < bd) { bd = v; bt = t; } }
  if (!bt) return null;
  return { x: bt[0], y: bt[1], path: pathTo(R, bt[0], bt[1]) };
}
function distField(u, goals) {
  const F = new Float64Array(COLS * ROWS).fill(1e6), q = [];
  for (const g of goals) { F[g[1] * COLS + g[0]] = 0; q.push(g); }
  while (q.length) {
    let bi = 0; for (let k = 1; k < q.length; k++) if (F[q[k][1] * COLS + q[k][0]] < F[q[bi][1] * COLS + q[bi][0]]) bi = k;
    const c = q.splice(bi, 1)[0], cv = F[c[1] * COLS + c[0]];
    for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = c[0] + d[0], ny = c[1] + d[1]; if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue; const mc = cost(u, c[0], c[1]) || (cv === 0 ? 1 : 0); if (!mc || !cost(u, nx, ny)) continue; const o = unitAt(nx, ny); const nv = cv + mc + (o && o.team === u.team && o !== u ? 1.5 : 0); if (nv < F[ny * COLS + nx]) { F[ny * COLS + nx] = nv; q.push([nx, ny]); } }
  }
  return F;
}
// 這一格會被幾個敵人打到、多痛
function dangerAt(u, x, y) {
  let s = 0; const foes = alive(u.team === 'p' ? 'e' : 'p');
  for (const f of foes) { if (Math.abs(f.x - x) + Math.abs(f.y - y) > CL[f.cls].mov + rng(f)[1] + 1) continue; if (f.ai === 'hold' && !inRangeFrom(f, f.x, f.y, { x: x, y: y })) continue; const A = calc(f, u, f.x, f.y, x, y); if (A) s += A.dmg * (A.x2 ? 2 : 1) * A.hit / 100; }
  return s;
}
API.aiPlan = aiPlan;
// 動作（有動畫時排進 busy，快速模式直接做完）
function doMove(u, x, y, path, cb) {
  if (st.fast || !path || path.length < 2) { u.x = x; u.y = y; u.px = x; u.py = y; cb && cb(); return; }
  u.x = x; u.y = y; push({ k: 'move', u: u, path: path, t: 0, cb: cb }); GK.sfx('click');
}
function doAttack(a, d, cb) {
  const ax = a.x, ay = a.y, before = { a: a.hp, d: d.hp, alv: a.lv, dlv: d.lv }, r = fight(a, d, ax, ay);
  if (st.fast) { checkEnd(); cb && cb(); return; }
  const anim = save.anim;
  if (anim) push({ k: 'battle', a: a, d: d, R: r.R, t: 0, hpA: before.a, hpD: before.d, cb: null, ter: tile(d.x, d.y), terA: tile(ax, ay) });
  else quickFx(a, d, r.R);
  if (r.lvl) push({ k: 'lvl', u: r.p, up: r.lvl, t: 0 });
  push({ k: 'call', fn: function () { checkEnd(); cb && cb(); } });
}
function quickFx(a, d, R) { R.strikes.forEach(function (s, i) { const tg = s.who === 'a' ? d : a; fxText(tg.x, tg.y, s.hit ? (s.crit ? '必殺 ' : '') + s.dmg : 'MISS', s.hit ? (s.crit ? '#ffd34a' : '#fff') : '#9ab', i * 0.25); }); GK.sfx('hit'); }
function fxText(x, y, s, col, delay) { (st.fx || (st.fx = [])).push({ x: x, y: y, s: s, col: col, t: -(delay || 0) }); }
// 玩家的指令
function cmdAttack(u, t) { doAttack(u, t, function () { afterAction(u); }); }
function cmdHeal(u, t) { const h = heal(u, t); GK.sfx('powerup'); if (!st.fast) { fxText(t.x, t.y, '+' + h.amt, '#7dffa0'); if (h.lvl) push({ k: 'lvl', u: u, up: h.lvl, t: 0 }); } afterAction(u); }
function cmdPotion(u) { const a = Math.min(u.max - u.hp, 15); u.hp += a; u.potions--; GK.sfx('powerup'); if (!st.fast) fxText(u.x, u.y, '+' + a, '#7dffa0'); afterAction(u); }
function cmdVisit(u) {
  st.visited[u.x + ',' + u.y] = true; u.potions += 2; GK.sfx('coin');
  const gift = GK.pick(['str', 'skl', 'spd', 'def', 'res']); u[gift]++;
  if (!st.fast) push({ k: 'msg', text: '村民送了 ' + C.items.potion.name + '×2，' + nameOf(u) + ' 的' + STAT_ZH[gift] + ' +1！', t: 0 });
  afterAction(u);
}
function cmdSeize(u) { st.seized = true; afterAction(u); }
function actionsFor(u) {
  const out = [], foes = alive('e').filter(function (e) { return canHit(u, e, u.x, u.y, e.x, e.y); });
  if (foes.length) out.push('attack');
  if (wpn(u).heal && alive('p').some(function (a) { return a !== u && a.hp < a.max && dist(a, u) === 1; })) out.push('heal');
  if (tile(u.x, u.y) === 'h' && !st.visited[u.x + ',' + u.y]) out.push('visit');
  if (u.cls === 'lord' && st.D.goal === 'seize' && 'Tg'.indexOf(tile(u.x, u.y)) >= 0) out.push('seize');
  if (u.potions > 0 && u.hp < u.max) out.push('potion');
  out.push('wait');
  return out;
}
API.actionsFor = actionsFor; API.cmd = { attack: cmdAttack, heal: cmdHeal, potion: cmdPotion, visit: cmdVisit, seize: cmdSeize, wait: afterAction };
API.doMove = doMove; API.tap = tapTile; API.doAct = doAct; API.confirm = confirmTarget; API.endPlayerPhase = endPlayerPhase; API.enemyStep = enemyStep; API.checkEnd = checkEnd; API.forecast = forecast; API.reach = reach; API.standable = standable;

// ================= 畫圖：版面 =================
let layoutDirty = true, LY = null, mapCv = null;
function layout() {
  const W = GK.W, H = GK.H, land = W > H * 1.1, top = 54;
  let cs, ox, oy, P;
  if (land) { cs = Math.floor(Math.min((W - 250) / COLS, (H - top - 6) / ROWS)); const pw = Math.min(400, W - cs * COLS - 26); ox = Math.floor((W - cs * COLS - 10 - pw) / 2); oy = top; P = { x: ox + cs * COLS + 10, y: top, w: pw, h: H - top - 8 }; }
  else { cs = Math.floor(Math.min(W / COLS, (H - top - 190) / ROWS)); ox = Math.floor((W - cs * COLS) / 2); oy = top; P = { x: 6, y: oy + cs * ROWS + 6, w: W - 12, h: H - (oy + cs * ROWS + 6) - 6 }; }
  return { cs: cs, ox: ox, oy: oy, P: P, land: land, W: W, H: H };
}
function sx(x) { return LY.ox + x * LY.cs; } function sy(y) { return LY.oy + y * LY.cs; }
// 地圖預先畫好
function hash(x, y, k) { let h = (x * 374761393 + y * 668265263 + (k || 0) * 2246822519) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const THEME = {
  field: { g1: '#6aa84a', g2: '#5f9a42', road: '#c8a870' }, forest: { g1: '#5a9440', g2: '#4f863a', road: '#b89a68' }, mountain: { g1: '#7aa452', g2: '#6e9648', road: '#c0a070' },
  lake: { g1: '#72ae52', g2: '#66a04a', road: '#ccb078' }, castle: { g1: '#6a9e4a', g2: '#5e9042', road: '#b8a890' }, hall: { g1: '#4a4458', g2: '#423c50', road: '#8a2a30' }
};
function buildMap() {
  const cs = LY.cs, dpr = Math.min(2, window.devicePixelRatio || 1), cv = document.createElement('canvas'); cv.width = Math.max(1, cs * COLS * dpr); cv.height = Math.max(1, cs * ROWS * dpr);
  const c = cv.getContext('2d'); c.scale(dpr, dpr); const T = THEME[st.D.th];
  const at = function (x, y) { return tile(x, y); };
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const t = at(x, y), X = x * cs, Y = y * cs;
    const indoor = '_pcT'.indexOf(t) >= 0 || st.D.th === 'hall' && t === '#';
    // 底
    if (indoor) { c.fillStyle = (x + y) % 2 ? '#5a5468' : '#524c60'; c.fillRect(X, Y, cs, cs); c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1; c.strokeRect(X + 0.5, Y + 0.5, cs - 1, cs - 1); }
    else { c.fillStyle = hash(x, y) < 0.5 ? T.g1 : T.g2; c.fillRect(X, Y, cs, cs); for (let k = 0; k < 4; k++) { c.fillStyle = 'rgba(255,255,255,.08)'; const gx = X + hash(x, y, k) * cs, gy = Y + hash(x, y, k + 9) * cs; c.fillRect(gx, gy, 2, 4); } }
    if (t === 'r') { c.fillStyle = T.road; const n = function (dx, dy) { return 'r=gTh'.indexOf(at(x + dx, y + dy)) >= 0; }; const w = cs * 0.5, o = (cs - w) / 2; c.fillRect(X + o, Y + o, w, w); if (n(0, -1)) c.fillRect(X + o, Y, w, o); if (n(0, 1)) c.fillRect(X + o, Y + o + w, w, o); if (n(-1, 0)) c.fillRect(X, Y + o, o, w); if (n(1, 0)) c.fillRect(X + o + w, Y + o, o, w); c.fillStyle = 'rgba(0,0,0,.08)'; for (let k = 0; k < 3; k++) c.fillRect(X + o + hash(x, y, k) * w * 0.8, Y + o + hash(x, y, k + 3) * w * 0.8, 3, 2); }
    if (t === '~' || t === '=') { c.fillStyle = '#3a78b8'; c.fillRect(X, Y, cs, cs); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.5; for (let k = 0; k < 2; k++) { const wy = Y + cs * (0.3 + k * 0.4), wx = X + cs * (0.15 + hash(x, y, k) * 0.3); c.beginPath(); c.moveTo(wx, wy); c.quadraticCurveTo(wx + cs * 0.12, wy - 3, wx + cs * 0.25, wy); c.quadraticCurveTo(wx + cs * 0.37, wy + 3, wx + cs * 0.5, wy); c.stroke(); }
      // 岸邊
      c.fillStyle = 'rgba(230,220,160,.7)'; const land2 = function (dx, dy) { const q = at(x + dx, y + dy); return q !== '~' && q !== '=' && !(x + dx < 0 || x + dx >= COLS || y + dy < 0 || y + dy >= ROWS); };
      if (land2(0, -1)) c.fillRect(X, Y, cs, 3); if (land2(0, 1)) c.fillRect(X, Y + cs - 3, cs, 3); if (land2(-1, 0)) c.fillRect(X, Y, 3, cs); if (land2(1, 0)) c.fillRect(X + cs - 3, Y, 3, cs); }
    if (t === '=') { const vert = at(x, y - 1) !== '~' || at(x, y + 1) !== '~'; c.fillStyle = '#8a5a30'; if (vert) { c.fillRect(X + cs * 0.14, Y, cs * 0.72, cs); c.fillStyle = '#a8743e'; for (let k = 0; k < 4; k++) c.fillRect(X + cs * 0.14, Y + k * cs / 4 + 1, cs * 0.72, cs / 4 - 2); c.fillStyle = '#5a3a1a'; c.fillRect(X + cs * 0.1, Y, 3, cs); c.fillRect(X + cs * 0.86, Y, 3, cs); } else { c.fillRect(X, Y + cs * 0.14, cs, cs * 0.72); } }
    if (t === 'f' || t === 'p' && false) { for (const tr of [[0.3, 0.42, 0.34], [0.7, 0.5, 0.32], [0.48, 0.82, 0.3]]) { const tx = X + tr[0] * cs, ty = Y + tr[1] * cs, r = tr[2] * cs; c.fillStyle = 'rgba(0,0,0,.2)'; c.beginPath(); c.ellipse(tx, ty + r * 0.15, r * 0.6, r * 0.2, 0, 0, TAU); c.fill(); c.fillStyle = '#6a4a2a'; c.fillRect(tx - 1.5, ty - r * 0.2, 3, r * 0.3); c.fillStyle = '#2f6a2a'; c.beginPath(); c.moveTo(tx, ty - r * 1.25); c.lineTo(tx + r * 0.6, ty - r * 0.15); c.lineTo(tx - r * 0.6, ty - r * 0.15); c.closePath(); c.fill(); c.fillStyle = '#3f8a34'; c.beginPath(); c.moveTo(tx, ty - r * 1.25); c.lineTo(tx + r * 0.1, ty - r * 0.15); c.lineTo(tx - r * 0.6, ty - r * 0.15); c.closePath(); c.fill(); } }
    if (t === 'm') { const pk = function (px, py, w, h, col) { c.fillStyle = col; c.beginPath(); c.moveTo(px - w / 2, py); c.lineTo(px, py - h); c.lineTo(px + w / 2, py); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.moveTo(px - w * 0.14, py - h * 0.72); c.lineTo(px, py - h); c.lineTo(px + w * 0.14, py - h * 0.72); c.closePath(); c.fill(); c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.moveTo(px, py - h); c.lineTo(px + w / 2, py); c.lineTo(px + w * 0.1, py); c.closePath(); c.fill(); };
      pk(X + cs * 0.32, Y + cs * 0.92, cs * 0.62, cs * 0.7, '#8a7a62'); pk(X + cs * 0.68, Y + cs * 0.95, cs * 0.66, cs * 0.82, '#7a6a54'); }
    if (t === 'h' || t === 'x') { const hx = X + cs * 0.18, hy = Y + cs * 0.38, hw = cs * 0.64, hh = cs * 0.46;
      if (t === 'h') { c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(hx + 3, hy + 4, hw, hh); c.fillStyle = '#e8d8b0'; c.fillRect(hx, hy, hw, hh); c.fillStyle = '#b8402a'; c.beginPath(); c.moveTo(hx - cs * 0.07, hy + 1); c.lineTo(hx + hw / 2, hy - cs * 0.28); c.lineTo(hx + hw + cs * 0.07, hy + 1); c.closePath(); c.fill(); c.fillStyle = '#6a3a1a'; c.fillRect(hx + hw * 0.4, hy + hh * 0.42, hw * 0.22, hh * 0.58); c.fillStyle = '#8ac0e0'; c.fillRect(hx + hw * 0.1, hy + hh * 0.25, hw * 0.2, hh * 0.25); c.fillRect(hx + hw * 0.7, hy + hh * 0.25, hw * 0.2, hh * 0.25); }
      else { c.fillStyle = '#5a5048'; c.fillRect(hx, hy + hh * 0.5, hw, hh * 0.5); c.fillStyle = '#3a302a'; for (let k = 0; k < 5; k++) c.fillRect(hx + hash(x, y, k) * hw, hy + hh * 0.3 + hash(x, y, k + 5) * hh * 0.5, 5, 4); } }
    if (t === 'F') { const fx = X + cs * 0.15, fy = Y + cs * 0.3, fw = cs * 0.7, fh = cs * 0.6; c.fillStyle = '#8a8478'; c.fillRect(fx, fy, fw, fh); c.fillStyle = '#a8a294'; for (let k = 0; k < 4; k++) c.fillRect(fx + k * fw / 4 + 1, fy - cs * 0.1, fw / 4 - 3, cs * 0.12); c.fillStyle = 'rgba(0,0,0,.2)'; for (let k = 0; k < 3; k++) c.fillRect(fx, fy + k * fh / 3 + fh / 3 - 1, fw, 1); c.fillStyle = '#3a2a1a'; c.beginPath(); c.arc(fx + fw / 2, fy + fh, fw * 0.2, Math.PI, 0); c.fill(); c.strokeStyle = '#5a4a3a'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(fx + fw * 0.8, fy - cs * 0.1); c.lineTo(fx + fw * 0.8, fy - cs * 0.3); c.stroke(); c.fillStyle = '#d03a3a'; c.fillRect(fx + fw * 0.8, fy - cs * 0.3, cs * 0.16, cs * 0.1); }
    if (t === '#') { if (st.D.th === 'hall') { c.fillStyle = '#2a2434'; c.fillRect(X, Y, cs, cs); c.fillStyle = '#3a3446'; for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) c.fillRect(X + j * cs / 2 + (k % 2) * cs / 4 + 1, Y + k * cs / 3 + 1, cs / 2 - 2, cs / 3 - 2); }
      else { c.fillStyle = '#7a7468'; c.fillRect(X, Y, cs, cs); c.fillStyle = '#948e80'; for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) c.fillRect(X + j * cs / 2 - (k % 2) * cs / 4 + 1, Y + k * cs / 3 + 1, cs / 2 - 2, cs / 3 - 2); if (at(x, y + 1) !== '#') { c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(X, Y + cs - 4, cs, 4); } if (at(x, y - 1) !== '#' && y > 0 || y === 0) { c.fillStyle = '#a8a294'; for (let k = 0; k < 3; k++) c.fillRect(X + k * cs / 3 + 2, Y, cs / 3 - 6, cs * 0.14); } } }
    if (t === 'g') { c.fillStyle = '#7a7468'; c.fillRect(X, Y, cs, cs); c.fillStyle = '#3a2814'; c.beginPath(); c.moveTo(X + cs * 0.15, Y + cs); c.lineTo(X + cs * 0.15, Y + cs * 0.4); c.arc(X + cs / 2, Y + cs * 0.4, cs * 0.35, Math.PI, 0); c.lineTo(X + cs * 0.85, Y + cs); c.closePath(); c.fill(); c.strokeStyle = '#6a4a24'; c.lineWidth = 2; for (let k = 1; k < 4; k++) { c.beginPath(); c.moveTo(X + cs * (0.15 + k * 0.175), Y + cs * 0.2); c.lineTo(X + cs * (0.15 + k * 0.175), Y + cs); c.stroke(); } c.fillStyle = '#c8a040'; c.fillRect(X + cs * 0.15, Y + cs * 0.6, cs * 0.7, 2); }
    if (t === 'c' || t === 'T') { c.fillStyle = '#9a2a32'; c.fillRect(X + cs * 0.12, Y, cs * 0.76, cs); c.fillStyle = '#d0a040'; c.fillRect(X + cs * 0.12, Y, 2, cs); c.fillRect(X + cs * 0.88 - 2, Y, 2, cs); }
    if (t === 'T') { c.fillStyle = '#c89a30'; c.fillRect(X + cs * 0.25, Y + cs * 0.08, cs * 0.5, cs * 0.62); c.fillStyle = '#7a1a22'; c.fillRect(X + cs * 0.32, Y + cs * 0.16, cs * 0.36, cs * 0.44); c.fillStyle = '#c89a30'; c.fillRect(X + cs * 0.2, Y + cs * 0.55, cs * 0.6, cs * 0.18); c.beginPath(); c.arc(X + cs * 0.5, Y + cs * 0.08, cs * 0.1, 0, TAU); c.fill(); }
    if (t === 'p') { c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(X + cs / 2, Y + cs * 0.85, cs * 0.3, cs * 0.1, 0, 0, TAU); c.fill(); const g = c.createLinearGradient(X + cs * 0.3, 0, X + cs * 0.7, 0); g.addColorStop(0, '#8a8498'); g.addColorStop(0.4, '#c8c2d4'); g.addColorStop(1, '#6a6478'); c.fillStyle = g; c.fillRect(X + cs * 0.3, Y + cs * 0.1, cs * 0.4, cs * 0.75); c.fillStyle = '#a8a2b4'; c.fillRect(X + cs * 0.24, Y + cs * 0.05, cs * 0.52, cs * 0.1); c.fillRect(X + cs * 0.24, Y + cs * 0.8, cs * 0.52, cs * 0.1); }
  }
  c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 1; for (let x = 1; x < COLS; x++) { c.beginPath(); c.moveTo(x * cs + 0.5, 0); c.lineTo(x * cs + 0.5, cs * ROWS); c.stroke(); } for (let y = 1; y < ROWS; y++) { c.beginPath(); c.moveTo(0, y * cs + 0.5); c.lineTo(cs * COLS, y * cs + 0.5); c.stroke(); }
  return cv;
}

// ================= 畫圖：人物 =================
function pal(u, gray) {
  const p = u.team === 'p';
  let main = p ? '#3a6ad0' : '#c83a3a', dark = p ? '#24448a' : '#7a1e1e', trim = u.boss != null ? '#e8c040' : p ? '#d8e4ff' : '#ffd0c0';
  if (gray) { main = '#8a8a90'; dark = '#5a5a60'; trim = '#c0c0c4'; }
  return { main: main, dark: dark, trim: trim, skin: gray ? '#c8c0b8' : '#f2c8a0', metal: gray ? '#a0a0a4' : '#c8d0dc' };
}
// 在 (0,0) 腳底，高 100、面向右
function drawFigure(c, u, pose, t, gray) {
  const P = pal(u, gray), cls = u.cls, mounted = cls === 'cav' || cls === 'ecav' || cls === 'peg' || cls === 'wyvern', boss = u.boss != null;
  const bob = Math.sin(t * 3 + (u.x || 0)) * 1.2, atk = pose === 'atk', hurt = pose === 'hurt';
  c.save(); if (hurt) c.translate(-4, 0);
  if (mounted) drawMount(c, cls, P, t, gray);
  const ry = mounted ? -36 : 0, rs = mounted ? 0.82 : 1;
  c.save(); c.translate(mounted ? -2 : 0, ry + bob * (mounted ? 0.5 : 1)); c.scale(rs, rs);
  const bulky = cls === 'knight' || cls === 'armor', robe = cls === 'cleric' || cls === 'mage' || cls === 'emage';
  // 斗篷
  if (cls === 'lord' || cls === 'merc' || boss) { c.fillStyle = boss ? '#4a1a5a' : cls === 'lord' ? '#c83030' : P.dark; c.beginPath(); c.moveTo(-6, -56); c.quadraticCurveTo(-26, -30 + Math.sin(t * 2) * 3, -20, -6); c.lineTo(0, -10); c.closePath(); c.fill(); }
  // 腿
  if (!mounted) { c.fillStyle = robe ? P.main : '#3a3442'; c.fillRect(-9, -24, 7, 22); c.fillRect(2, -24, 7, 22); c.fillStyle = '#4a3020'; c.fillRect(-10, -6, 9, 6); c.fillRect(2, -6, 10, 6); }
  else { c.fillStyle = '#3a3442'; c.beginPath(); c.moveTo(-4, -24); c.lineTo(6, -8); c.lineTo(12, -8); c.lineTo(4, -26); c.fill(); }
  // 後手
  c.strokeStyle = P.dark; c.lineWidth = bulky ? 9 : 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(-6, -48); c.lineTo(-12, -32); c.stroke();
  // 身體
  const bw = bulky ? 32 : 24;
  if (robe) { c.fillStyle = P.main; c.beginPath(); c.moveTo(-11, -56); c.lineTo(11, -56); c.lineTo(15, -2); c.lineTo(-15, -2); c.closePath(); c.fill(); c.fillStyle = P.trim; c.fillRect(-2, -54, 4, 52); c.fillRect(-15, -6, 30, 4); }
  else { c.fillStyle = bulky ? P.metal : P.main; GK_rr(c, -bw / 2, -58, bw, 36, 7); c.fillStyle = bulky ? P.main : P.dark; c.fillRect(-bw / 2, -28, bw, 6); if (bulky) { c.fillStyle = P.main; c.fillRect(-bw / 2, -58, bw, 8); c.fillStyle = P.metal; c.beginPath(); c.arc(-bw / 2 + 2, -54, 8, 0, TAU); c.arc(bw / 2 - 2, -54, 8, 0, TAU); c.fill(); } else { c.fillStyle = P.trim; c.fillRect(-2, -56, 4, 26); } }
  if (cls === 'bandit') { c.fillStyle = P.skin; c.fillRect(-bw / 2, -58, 6, 16); }
  // 頭
  const hy = bulky ? -72 : -71;
  c.fillStyle = P.skin; c.beginPath(); c.arc(1, hy, 13, 0, TAU); c.fill();
  const hair = cls === 'lord' ? '#2a4aa0' : cls === 'cleric' ? '#e8c060' : cls === 'archer' ? '#5a3a1a' : cls === 'peg' ? '#d86a9a' : cls === 'mage' ? '#c04a2a' : cls === 'cav' ? '#8a4a1a' : '#2a2018';
  c.fillStyle = gray ? '#6a6a70' : hair;
  const head = boss ? 'horns' : { lord: 'tiara', knight: 'helm', armor: 'helm', cav: 'hair', cleric: 'hood', archer: 'hair', mage: 'wizard', peg: 'long', bandit: 'band', soldier: 'cap', merc: 'hair', earcher: 'hood', emage: 'wizard', ecav: 'cap', wyvern: 'cap' }[cls];
  if (head === 'helm') { c.fillStyle = P.metal; c.beginPath(); c.arc(1, hy - 1, 15, Math.PI * 0.85, Math.PI * 2.15); c.fill(); c.fillRect(-13, hy - 2, 28, 8); c.fillStyle = '#222'; c.fillRect(4, hy - 1, 12, 3); c.fillStyle = P.main; c.fillRect(-2, hy - 20, 4, 8); }
  else if (head === 'hood') { c.fillStyle = cls === 'cleric' ? (gray ? '#d0d0d0' : '#f4f0e8') : P.dark; c.beginPath(); c.arc(0, hy - 1, 16, Math.PI * 0.7, Math.PI * 2.05); c.lineTo(-10, hy + 14); c.closePath(); c.fill(); if (cls === 'cleric') { c.fillStyle = P.main; c.fillRect(-3, hy - 16, 3, 8); } }
  else if (head === 'wizard') { c.fillStyle = cls === 'emage' ? (gray ? '#555' : '#2a1a3a') : P.main; c.beginPath(); c.moveTo(-15, hy - 6); c.lineTo(20, hy - 6); c.lineTo(-6, hy - 36); c.closePath(); c.fill(); c.fillStyle = P.trim; c.fillRect(-15, hy - 8, 35, 3); }
  else if (head === 'cap') { c.fillStyle = P.metal; c.beginPath(); c.arc(1, hy - 3, 14, Math.PI, 0); c.fill(); c.fillRect(-14, hy - 4, 30, 4); }
  else if (head === 'band') { c.beginPath(); c.arc(1, hy - 2, 13.5, Math.PI * 1.05, Math.PI * 1.95); c.fill(); c.fillStyle = P.main; c.fillRect(-12, hy - 6, 26, 4); c.fillRect(-16, hy - 6, 5, 9); }
  else if (head === 'horns') { c.beginPath(); c.arc(1, hy - 2, 14, Math.PI * 0.95, Math.PI * 2.0); c.fill(); c.fillStyle = gray ? '#ccc' : '#e8d8b8'; c.beginPath(); c.moveTo(-8, hy - 10); c.quadraticCurveTo(-18, hy - 24, -12, hy - 32); c.quadraticCurveTo(-10, hy - 20, -2, hy - 13); c.fill(); c.beginPath(); c.moveTo(8, hy - 11); c.quadraticCurveTo(16, hy - 26, 12, hy - 33); c.quadraticCurveTo(6, hy - 20, 2, hy - 13); c.fill(); }
  else { c.beginPath(); c.arc(1, hy - 2, 14, Math.PI * 0.9, Math.PI * 2.0); c.fill(); if (head === 'long') c.fillRect(-14, hy - 4, 9, 22); if (head === 'tiara') { c.fillStyle = gray ? '#ccc' : '#f0d050'; c.beginPath(); c.moveTo(-6, hy - 12); c.lineTo(-2, hy - 20); c.lineTo(2, hy - 13); c.lineTo(6, hy - 19); c.lineTo(9, hy - 11); c.closePath(); c.fill(); } }
  if (head !== 'helm') { c.fillStyle = '#1a1a22'; c.fillRect(7, hy - 2, 3, 4); }
  if (hurt) { c.strokeStyle = '#1a1a22'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(5, hy - 3); c.lineTo(10, hy + 2); c.moveTo(10, hy - 3); c.lineTo(5, hy + 2); c.stroke(); }
  // 前手和武器
  const w = CL[cls].w, hand = atk ? [20, -48] : [12, -36];
  c.strokeStyle = bulky ? P.metal : P.main; c.lineWidth = bulky ? 9 : 7; c.beginPath(); c.moveTo(6, -50); c.lineTo(hand[0], hand[1]); c.stroke();
  c.fillStyle = P.skin; c.beginPath(); c.arc(hand[0], hand[1], 4, 0, TAU); c.fill();
  drawWeapon(c, w, hand, atk, t, gray);
  if (bulky) { c.fillStyle = P.main; GK_rr(c, 6, -54, 16, 30, 4); c.fillStyle = P.trim; c.fillRect(12, -50, 4, 22); c.fillRect(8, -41, 12, 4); }
  c.restore(); c.restore();
}
function GK_rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fill(); }
function drawWeapon(c, w, h, atk, t, gray) {
  c.save(); c.translate(h[0], h[1]); c.lineCap = 'round';
  const metal = gray ? '#b0b0b4' : '#e0e6ee';
  if (w === 'sword') { c.rotate(atk ? 0.2 : -1.1); c.strokeStyle = metal; c.lineWidth = 4; c.beginPath(); c.moveTo(2, 0); c.lineTo(34, 0); c.stroke(); c.strokeStyle = '#c8a040'; c.lineWidth = 3; c.beginPath(); c.moveTo(2, -6); c.lineTo(2, 6); c.stroke(); }
  else if (w === 'lance') { c.rotate(atk ? 0.05 : -1.35); c.strokeStyle = '#7a5a30'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(-22, 0); c.lineTo(42, 0); c.stroke(); c.fillStyle = metal; c.beginPath(); c.moveTo(40, -4); c.lineTo(54, 0); c.lineTo(40, 4); c.closePath(); c.fill(); }
  else if (w === 'axe') { c.rotate(atk ? 0.5 : -1.0); c.strokeStyle = '#7a5a30'; c.lineWidth = 4; c.beginPath(); c.moveTo(-4, 0); c.lineTo(32, 0); c.stroke(); c.fillStyle = metal; c.beginPath(); c.moveTo(24, -2); c.quadraticCurveTo(30, -18, 38, -16); c.lineTo(36, 2); c.closePath(); c.fill(); }
  else if (w === 'bow') { c.strokeStyle = '#8a5a2a'; c.lineWidth = 3; c.beginPath(); c.arc(-6, 0, 22, -1.2, 1.2); c.stroke(); c.strokeStyle = '#eee'; c.lineWidth = 1; c.beginPath(); c.moveTo(-6 + Math.cos(-1.2) * 22, Math.sin(-1.2) * 22); c.lineTo(atk ? -14 : -6 + Math.cos(1.2) * 22 - 2, atk ? 0 : 0); c.lineTo(-6 + Math.cos(1.2) * 22, Math.sin(1.2) * 22); c.stroke(); if (atk) { c.strokeStyle = metal; c.lineWidth = 2; c.beginPath(); c.moveTo(-14, 0); c.lineTo(20, 0); c.stroke(); } }
  else if (w === 'fire' || w === 'dark') { c.fillStyle = w === 'fire' ? '#7a2a1a' : '#2a1a3a'; c.fillRect(-5, -6, 12, 14); c.fillStyle = '#e8d8b0'; c.fillRect(-3, -5, 8, 12); const g = c.createRadialGradient(10, -12, 1, 10, -12, atk ? 14 : 8); g.addColorStop(0, w === 'fire' ? '#fff0a0' : '#e0b0ff'); g.addColorStop(1, w === 'fire' ? 'rgba(255,90,30,0)' : 'rgba(120,40,200,0)'); c.fillStyle = g; c.beginPath(); c.arc(10, -12, atk ? 14 : 8 + Math.sin(t * 6), 0, TAU); c.fill(); }
  else if (w === 'staff') { c.rotate(-1.4); c.strokeStyle = '#c8a060'; c.lineWidth = 3; c.beginPath(); c.moveTo(-16, 0); c.lineTo(36, 0); c.stroke(); c.strokeStyle = gray ? '#ccc' : '#f0d050'; c.lineWidth = 2.5; c.beginPath(); c.arc(42, 0, 6, 0, TAU); c.stroke(); c.fillStyle = gray ? '#ddd' : '#9ae0ff'; c.beginPath(); c.arc(42, 0, 3, 0, TAU); c.fill(); }
  c.restore();
}
function drawMount(c, cls, P, t, gray) {
  const step = Math.sin(t * 4) * 2;
  if (cls === 'wyvern') {
    const body = gray ? '#7a8a7a' : '#4a8a4a', belly = gray ? '#a8b0a0' : '#c8d890';
    c.fillStyle = body; c.beginPath(); c.moveTo(-26, -34); c.quadraticCurveTo(-50, -30, -56, -14); c.quadraticCurveTo(-40, -26, -22, -26); c.fill();
    c.beginPath(); c.moveTo(-10, -44); c.lineTo(-44, -84 + step * 2); c.lineTo(-30, -60); c.lineTo(-20, -70 + step); c.lineTo(-6, -48); c.closePath(); c.fillStyle = gray ? '#6a7a6a' : '#3a7a3a'; c.fill();
    c.fillStyle = body; c.beginPath(); c.ellipse(-4, -36, 26, 13, 0, 0, TAU); c.fill(); c.fillStyle = belly; c.beginPath(); c.ellipse(-2, -30, 20, 6, 0, 0, TAU); c.fill();
    c.strokeStyle = body; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(16, -42); c.quadraticCurveTo(30, -60, 28, -70); c.stroke();
    c.fillStyle = body; c.beginPath(); c.ellipse(34, -72, 12, 7, 0.2, 0, TAU); c.fill(); c.fillStyle = '#ffd040'; c.fillRect(34, -76, 3, 3);
    c.strokeStyle = body; c.lineWidth = 6; c.beginPath(); c.moveTo(-12, -28); c.lineTo(-14, -4); c.moveTo(8, -28); c.lineTo(10, -4); c.stroke();
    return;
  }
  const peg = cls === 'peg', col = gray ? '#9a9aa0' : peg ? '#f4f4f8' : '#8a5a32', dk = gray ? '#7a7a80' : peg ? '#c8c8d8' : '#5a3a1e';
  if (peg) { c.fillStyle = gray ? '#d0d0d4' : '#ffffff'; c.strokeStyle = '#b8c0d8'; c.lineWidth = 1; c.beginPath(); c.moveTo(-6, -44); c.quadraticCurveTo(-30, -80 + step * 3, -48, -74 + step * 3); c.quadraticCurveTo(-34, -64, -40, -58); c.quadraticCurveTo(-26, -56, -14, -42); c.closePath(); c.fill(); c.stroke(); }
  c.strokeStyle = dk; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-18, -30); c.lineTo(-20 - step, -2); c.moveTo(16, -30); c.lineTo(18 + step, -2); c.stroke();
  c.strokeStyle = col; c.beginPath(); c.moveTo(-12, -30); c.lineTo(-12 + step, -2); c.moveTo(20, -30); c.lineTo(22 - step, -2); c.stroke();
  c.fillStyle = col; c.beginPath(); c.ellipse(2, -36, 26, 12, 0, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(18, -42); c.lineTo(30, -62); c.lineTo(38, -58); c.lineTo(28, -36); c.closePath(); c.fill();
  c.beginPath(); c.ellipse(38, -60, 10, 6, 0.5, 0, TAU); c.fill();
  c.fillStyle = dk; c.beginPath(); c.moveTo(-22, -40); c.quadraticCurveTo(-36, -36, -34, -18); c.quadraticCurveTo(-28, -30, -20, -32); c.fill();
  c.fillStyle = peg ? (gray ? '#ccc' : '#f0c8e0') : '#3a2414'; c.fillRect(24, -64, 8, 4);
  c.fillStyle = P.main; c.fillRect(-10, -48, 22, 10);
}

// ================= 畫圖：地圖畫面 =================
function drawUnitOnMap(c, u) {
  const cs = LY.cs, X = LY.ox + (u.px + 0.5) * cs, Y = LY.oy + (u.py + 0.92) * cs;
  c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(X, Y - 1, cs * 0.3, cs * 0.1, 0, 0, TAU); c.fill();
  c.save(); c.translate(X, Y); const sc = cs / 100 * (u.boss != null ? 0.98 : 0.86); c.scale(sc * (u.team === 'e' ? -1 : 1), sc);
  if (u.hitT > 0 && Math.floor(u.hitT * 20) % 2) c.globalAlpha = 0.5;
  drawFigure(c, u, 'idle', GK.t, u.done && st.phase === 'player' && u.team === 'p');
  c.restore();
  // 血條
  const bw = cs * 0.7, bx = X - bw / 2, by = LY.oy + (u.py + 1) * cs - 5;
  c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(bx - 1, by - 1, bw + 2, 5); c.fillStyle = u.team === 'p' ? '#5ae07a' : '#ff6a5a'; c.fillRect(bx, by, bw * GK.clamp(u.hp / u.max, 0, 1), 3);
  if (u.boss != null) { c.fillStyle = '#ffd34a'; c.font = 'bold ' + Math.round(cs * 0.26) + 'px sans-serif'; c.textAlign = 'center'; c.fillText('★', X + cs * 0.36, LY.oy + u.py * cs + cs * 0.24); }
}
function overlay(c) {
  const cs = LY.cs;
  const fill = function (x, y, col) { c.fillStyle = col; c.fillRect(sx(x) + 1, sy(y) + 1, cs - 2, cs - 2); };
  if (st.danger && st.phase === 'player') { if (!st.dangerSet) { st.dangerSet = new Set(); for (const e of alive('e')) for (const k of attackTiles(e, reach(e))) st.dangerSet.add(k); } c.strokeStyle = 'rgba(255,60,90,.85)'; c.lineWidth = 2; for (const k of st.dangerSet) { const p = k.split(','); c.fillStyle = 'rgba(200,30,60,.18)'; c.fillRect(sx(+p[0]), sy(+p[1]), cs, cs); } }
  if (st.ui === 'sel' && st.sel) { for (const k of st.R.keys()) { const p = k.split(','); fill(+p[0], +p[1], 'rgba(70,140,255,.42)'); } for (const k of st.A) if (!st.R.has(k)) { const p = k.split(','); fill(+p[0], +p[1], wpn(st.sel).heal ? 'rgba(80,220,120,.35)' : 'rgba(255,70,70,.38)'); } }
  if (st.ui === 'inspect' && st.insp && st.insp.R) { for (const k of st.insp.R.keys()) { const p = k.split(','); fill(+p[0], +p[1], 'rgba(255,120,60,.28)'); } for (const k of st.insp.A) if (!st.insp.R.has(k)) { const p = k.split(','); fill(+p[0], +p[1], 'rgba(255,40,40,.3)'); } }
  if (st.ui === 'target' || st.ui === 'heal') { for (const t of st.targets) { const pulse = 0.35 + Math.sin(GK.t * 6) * 0.12; fill(t.x, t.y, st.ui === 'heal' ? 'rgba(80,220,120,' + pulse + ')' : 'rgba(255,60,60,' + pulse + ')'); } }
  if (st.cursor) { c.strokeStyle = '#ffe14d'; c.lineWidth = 3; c.strokeRect(sx(st.cursor[0]) + 2, sy(st.cursor[1]) + 2, cs - 4, cs - 4); }
  if (st.D.goal === 'seize') { for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (tile(x, y) === 'g' && y < 3) { c.strokeStyle = 'rgba(255,225,77,' + (0.5 + Math.sin(GK.t * 4) * 0.4) + ')'; c.lineWidth = 2; c.strokeRect(sx(x) + 4, sy(y) + 4, cs - 8, cs - 8); } }
}
// 按鈕（每一格畫出來，下一格判斷點擊）
let BTN = [], BTN_PREV = [];
function button(x, y, w, h, label, fn, style) {
  BTN.push({ x: x, y: y, w: w, h: h, fn: fn });
  const col = style === 'gray' ? ['#4a4a5a', '#2a2a36'] : style === 'red' ? ['#c84a3a', '#7a2218'] : style === 'gold' ? ['#d8a83a', '#8a6018'] : ['#3a6ad0', '#1e3a7a'];
  const g = GK.ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
  GK.roundRect(x, y, w, h, 9, null, null); GK.ctx.fillStyle = g; GK.ctx.fill(); GK.ctx.strokeStyle = 'rgba(255,255,255,.35)'; GK.ctx.lineWidth = 1.5; GK.ctx.stroke();
  GK.text(label, x + w / 2, y + h / 2 + 1, { size: Math.min(16, h * 0.42) });
}
function panelBox(x, y, w, h) { const c = GK.ctx; GK.roundRect(x, y, w, h, 12, 'rgba(16,20,38,.94)', null); c.strokeStyle = '#b8944a'; c.lineWidth = 2; c.stroke(); }
function statCard(u, x, y, w) {
  const c = GK.ctx, P = pal(u, false);
  c.save(); c.translate(x + 30, y + 74); c.scale(0.56 * (u.team === 'e' ? -1 : 1), 0.56); drawFigure(c, u, 'idle', GK.t, false); c.restore();
  GK.text(nameOf(u), x + 64, y + 16, { size: 16, align: 'left', color: u.team === 'p' ? '#cfe0ff' : '#ffc8c0' });
  GK.text(CL[u.cls].zh + '　Lv ' + u.lv + (u.team === 'p' ? '　EXP ' + u.exp : ''), x + 64, y + 36, { size: 12, align: 'left', color: '#c8c0a8' });
  GK.bar(x + 64, y + 50, Math.min(150, w - 76), 9, u.hp / u.max, u.hp / u.max > 0.35 ? '#5ae07a' : '#ff5a4a'); GK.text(u.hp + '/' + u.max, x + 64 + Math.min(150, w - 76) + 6, y + 55, { size: 12, align: 'left' });
  const W2 = wpn(u), r = rng(u);
  GK.text('武器 ' + W2.zh + (wBonus(u) && !W2.heal ? '+' + wBonus(u) : '') + (W2.heal ? '（治療）' : '　射程 ' + (r[0] === r[1] ? r[0] : r[0] + '~' + r[1])) + '　移動 ' + CL[u.cls].mov + (u.team === 'p' ? '　' + C.items.potion.name + '×' + u.potions : ''), x + 64, y + 72, { size: 11, align: 'left', color: '#e8e0c8' });
  const ks = ['str', 'mag', 'skl', 'spd', 'def', 'res'], cw = (w - 12) / 6;
  ks.forEach(function (k, i) { GK.text(STAT_ZH[k], x + 6 + cw * i + cw / 2, y + 92, { size: 10, color: '#a89870' }); GK.text(String(u[k]), x + 6 + cw * i + cw / 2, y + 108, { size: 14 }); });
}
function forecastCard(a, d, ax, ay, x, y, w) {
  const F = forecast(a, d, ax, ay), A = F.A, D = F.D, c = GK.ctx;
  const col = function (u) { return u.team === 'p' ? '#cfe0ff' : '#ffc8c0'; };
  const half = w / 2, row = function (lbl, va, vd, yy) { GK.text(lbl, x + half, yy, { size: 11, color: '#a89870' }); GK.text(va, x + half - 52, yy, { size: 15 }); GK.text(vd, x + half + 52, yy, { size: 15 }); };
  GK.text(nameOf(a), x + half - 52, y + 14, { size: 13, color: col(a) }); GK.text(nameOf(d), x + half + 52, y + 14, { size: 13, color: col(d) });
  const ta = A.tri > 0 ? ' ▲' : A.tri < 0 ? ' ▼' : '';
  row('HP', a.hp + '', d.hp + '', y + 34);
  row('傷害', A.dmg + (A.x2 ? ' ×2' : '') + (A.eff ? '!' : '') + ta, D ? D.dmg + (D.x2 ? ' ×2' : '') : '－', y + 52);
  row('命中', A.hit + '%', D ? D.hit + '%' : '－', y + 70);
  row('必殺', A.crit + '%', D ? D.crit + '%' : '－', y + 88);
  // 預估結果
  const kill = A.dmg * (A.x2 ? 2 : 1) >= d.hp; if (kill && A.hit > 0) GK.text('可以打倒！', x + half, y + 106, { size: 12, color: '#ffd34a' });
  else if (D && D.dmg * (D.x2 ? 2 : 1) >= a.hp && D.hit > 0) GK.text('小心：反擊可能打倒你', x + half, y + 106, { size: 12, color: '#ff8a7a' });
}
function goalText() { const g = st.D.goal; return g === 'rout' ? '目標：消滅全部敵人' : g === 'boss' ? '目標：打倒 ' + C.bosses[st.D.boss[0]].name : g === 'seize' ? '目標：王子占領城門（先打倒守將）' : '目標：守住 ' + st.D.turns + ' 回合（剩 ' + Math.max(0, st.D.turns - st.turn + 1) + '）'; }

// ================= 點擊 =================
function tapTile(x, y) {
  if (busy() || st.phase !== 'player' || st.over) return;
  const u = unitAt(x, y);
  if (st.ui === 'target' || st.ui === 'heal') {
    const t = st.targets.find(function (q) { return q.x === x && q.y === y; });
    if (t) { if (st.tgt === t) confirmTarget(); else { st.tgt = t; GK.sfx('click'); } }
    else { st.ui = 'menu'; st.tgt = null; }
    return;
  }
  if (st.ui === 'menu') return;
  if (st.ui === 'sel' && st.sel) {
    const k = x + ',' + y, r = st.R.get(k);
    if (r && !r.pass) { st.cursor = null; const from = [st.sel.x, st.sel.y]; st.undo = from; const path = pathTo(st.R, x, y); const s = st.sel; st.ui = 'moving'; doMove(s, x, y, path, function () { st.ui = 'menu'; st.acts = actionsFor(s); }); return; }
    if (u && u.team === 'e' && st.A.has(k)) { // 直接點敵人：走到最近能打的位置
      let best = null, bc = 1e9; for (const t of standable(st.R)) if (inRangeFrom(st.sel, t[0], t[1], u)) { const cc = st.R.get(t[0] + ',' + t[1]).c - terOf(st.sel, t[0], t[1]).d * 0.5; if (cc < bc) { bc = cc; best = t; } }
      if (best) { st.cursor = null; st.undo = [st.sel.x, st.sel.y]; const s = st.sel, path = pathTo(st.R, best[0], best[1]); st.ui = 'moving'; doMove(s, best[0], best[1], path, function () { st.ui = 'target'; st.acts = actionsFor(s); st.targets = alive('e').filter(function (e) { return canHit(s, e, s.x, s.y, e.x, e.y); }); st.tgt = u; }); return; }
    }
  }
  if (u && u.team === 'p' && !u.done) { st.sel = u; st.R = reach(u); st.A = attackTiles(u, st.R); if (wpn(u).heal) { st.A = new Set(); for (const t of standable(st.R)) for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) st.A.add((t[0] + d[0]) + ',' + (t[1] + d[1])); } st.ui = 'sel'; st.info = u; st.cursor = [x, y]; GK.sfx('click'); return; }
  if (u) { st.ui = 'inspect'; st.insp = { u: u, R: reach(u), A: null }; st.insp.A = attackTiles(u, st.insp.R); st.info = u; st.cursor = [x, y]; st.sel = null; return; }
  st.ui = 'idle'; st.sel = null; st.info = null; st.cursor = [x, y]; st.terr = [x, y];
}
function confirmTarget() {
  const s = st.sel, t = st.tgt; if (!s || !t) return; st.ui = 'busy'; st.cursor = null;
  if (st.tmode === 'heal') cmdHeal(s, t); else cmdAttack(s, t);
}
function cancelMove() { const s = st.sel; if (!s || !st.undo) return; s.x = st.undo[0]; s.y = st.undo[1]; s.px = s.x; s.py = s.y; st.ui = 'sel'; st.R = reach(s); st.A = attackTiles(s, st.R); if (wpn(s).heal) { st.A = new Set(); } st.tgt = null; }
function doAct(a) {
  const s = st.sel; GK.sfx('click');
  if (a === 'attack') { st.ui = 'target'; st.tmode = 'attack'; st.targets = alive('e').filter(function (e) { return canHit(s, e, s.x, s.y, e.x, e.y); }); st.tgt = st.targets.length === 1 ? st.targets[0] : st.targets.slice().sort(function (p, q) { return p.hp - q.hp; })[0]; }
  else if (a === 'heal') { st.ui = 'heal'; st.tmode = 'heal'; st.targets = alive('p').filter(function (q) { return q !== s && q.hp < q.max && dist(q, s) === 1; }); st.tgt = st.targets[0]; }
  else { st.ui = 'busy'; st.cursor = null; API.cmd[a](s); }
}
const ACT_ZH = { attack: '攻擊', heal: '治療', visit: '拜訪村莊', seize: '占領', potion: '', wait: '待機' };

// ================= 戰鬥動畫 =================
const BATTLE_BG = {
  '.': ['#7ac0f0', '#cfe8f8', '#6aa84a'], 'r': ['#7ac0f0', '#cfe8f8', '#c8a870'], 'f': ['#6ab0d8', '#bfe0e8', '#3f7a34'], 'm': ['#8ab8e0', '#e0ecf4', '#8a7a62'], 'h': ['#7ac0f0', '#cfe8f8', '#6aa84a'],
  'F': ['#8ab0d0', '#d8e4ec', '#8a8478'], '=': ['#7ac0f0', '#cfe8f8', '#8a5a30'], 'g': ['#6a7a9a', '#b8c4d4', '#7a7468'], '_': ['#2a2434', '#4a4458', '#5a5468'], 'c': ['#2a2434', '#4a4458', '#7a2a32'], 'T': ['#2a2434', '#4a4458', '#7a2a32'], 'p': ['#2a2434', '#4a4458', '#5a5468']
};
function drawBattle(c, b) {
  const W = GK.W, H = GK.H, bh = Math.min(H * 0.5, 340), by = (H - bh) / 2, bw = Math.min(W - 16, 640), bx = (W - bw) / 2;
  c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(0, 0, W, H);
  const pl = b.a.team === 'p' ? b.a : b.d, en = pl === b.a ? b.d : b.a, plIsA = pl === b.a;
  const ter = BATTLE_BG[plIsA ? b.terA : b.ter] || BATTLE_BG['.'], groundY = by + bh * 0.72;
  c.save(); c.beginPath(); c.rect(bx, by, bw, bh); c.clip();
  const g = c.createLinearGradient(0, by, 0, groundY); g.addColorStop(0, ter[0]); g.addColorStop(1, ter[1]); c.fillStyle = g; c.fillRect(bx, by, bw, groundY - by);
  if (ter[0] === '#2a2434') { for (let k = 0; k < 5; k++) { c.fillStyle = '#3a3446'; c.fillRect(bx + k * bw / 5 + bw * 0.06, by, bw * 0.06, groundY - by); } }
  else { c.fillStyle = 'rgba(255,255,255,.7)'; for (let k = 0; k < 3; k++) { const cx = bx + ((k * 0.37 + GK.t * 0.01) % 1) * bw, cy = by + 30 + k * 22; c.beginPath(); c.ellipse(cx, cy, 40, 10, 0, 0, TAU); c.fill(); } c.fillStyle = 'rgba(60,90,60,.5)'; c.beginPath(); c.moveTo(bx, groundY); for (let k = 0; k <= 8; k++) c.lineTo(bx + k * bw / 8, groundY - 30 - Math.sin(k * 1.7) * 18); c.lineTo(bx + bw, groundY); c.fill(); }
  c.fillStyle = ter[2]; c.fillRect(bx, groundY, bw, by + bh - groundY);
  c.fillStyle = 'rgba(0,0,0,.15)'; c.fillRect(bx, groundY, bw, 4);
  // 時間軸
  const S = b.R.strikes, per = 0.75, idx = Math.min(S.length - 1, Math.floor(b.t / per)), lt = b.t - idx * per, done = b.t >= S.length * per;
  const sc = bh / 300, leftX = bx + bw * 0.27, rightX = bx + bw * 0.73;
  let hpA = b.hpA, hpD = b.hpD; for (let i = 0; i < S.length; i++) { if (b.t >= i * per + 0.32) { hpA = S[i].ha; hpD = S[i].hd; } }
  const posOf = function (u) { return u === en ? leftX : rightX; };
  for (const u of [en, pl]) {
    let X = posOf(u), pose = 'idle', alpha = 1; const fdir = u === en ? 1 : -1;
    if (!done && S[idx]) { const s = S[idx], att = s.who === 'a' ? b.a : b.d; const ranged = Math.abs(b.a.x - b.d.x) + Math.abs(b.a.y - b.d.y) > 1 || wpn(att).mag;
      if (att === u) { pose = lt > 0.12 && lt < 0.5 ? 'atk' : 'idle'; if (!ranged) X += fdir * (lt < 0.3 ? lt / 0.3 : Math.max(0, 1 - (lt - 0.3) / 0.3)) * bw * 0.25; }
      else if (s.hit && lt > 0.32 && lt < 0.55) pose = 'hurt'; }
    const hpNow = u === b.a ? hpA : hpD; if (hpNow <= 0 && b.t > S.length * per - 0.4) alpha = Math.max(0, 1 - (b.t - (S.length * per - 0.4)) / 0.8);
    c.save(); c.globalAlpha = alpha; c.translate(X, groundY + 6); c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, 0, 34 * sc, 8 * sc, 0, 0, TAU); c.fill(); c.scale(sc * 1.4 * fdir, sc * 1.4); drawFigure(c, u, pose, GK.t, false); c.restore();
  }
  // 投射物和打擊效果
  if (!done && S[idx]) { const s = S[idx], att = s.who === 'a' ? b.a : b.d, def = att === b.a ? b.d : b.a, w = CL[att.cls].w, ax0 = posOf(att), dx0 = posOf(def), ranged = Math.abs(b.a.x - b.d.x) + Math.abs(b.a.y - b.d.y) > 1 || WPN[w].mag;
    if (ranged && lt > 0.12 && lt < 0.34) { const k = (lt - 0.12) / 0.22, px = GK.lerp(ax0, dx0, k), py = groundY - 70 * sc * 1.4 - Math.sin(k * Math.PI) * (w === 'bow' ? 30 : 10);
      if (w === 'bow') { c.strokeStyle = '#eee'; c.lineWidth = 2; c.beginPath(); c.moveTo(px - 16 * Math.sign(dx0 - ax0), py); c.lineTo(px, py); c.stroke(); }
      else { const gg = c.createRadialGradient(px, py, 1, px, py, 18); gg.addColorStop(0, w === 'fire' ? '#fff0a0' : '#f0c0ff'); gg.addColorStop(1, w === 'fire' ? 'rgba(255,80,20,0)' : 'rgba(110,30,180,0)'); c.fillStyle = gg; c.beginPath(); c.arc(px, py, 18, 0, TAU); c.fill(); } }
    if (lt > 0.32 && lt < 0.62) { const k = (lt - 0.32) / 0.3, ty = groundY - 60 * sc * 1.4;
      if (s.hit) { c.globalAlpha = 1 - k; c.fillStyle = s.crit ? '#fff' : '#fff6a0'; c.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, r = (i % 2 ? 8 : 30 + (s.crit ? 20 : 0)) * (0.5 + k); c.lineTo(dx0 + Math.cos(a) * r, ty + Math.sin(a) * r); } c.closePath(); c.fill(); c.globalAlpha = 1;
        GK.text(String(s.dmg), dx0, ty - 40 - k * 20, { size: s.crit ? 34 : 26, color: s.crit ? '#ffd34a' : '#fff' }); if (s.crit) GK.text('必殺！', dx0, ty - 74, { size: 18, color: '#ff8a4a' }); }
      else GK.text('MISS', dx0, ty - 40 - k * 20, { size: 22, color: '#bcd' }); }
    if (s.crit && lt > 0.3 && lt < 0.38) { c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(bx, by, bw, bh); }
  }
  c.restore();
  c.strokeStyle = '#b8944a'; c.lineWidth = 3; c.strokeRect(bx, by, bw, bh);
  // 下方資訊列
  const iy = by + bh + 8, ih = 64, half = bw / 2 - 4;
  const info = function (u, x, hp, F) { panelBox(x, iy, half, ih); GK.text(nameOf(u), x + 12, iy + 16, { size: 14, align: 'left', color: u.team === 'p' ? '#cfe0ff' : '#ffc8c0' }); GK.bar(x + 12, iy + 30, half - 70, 10, hp / u.max, hp / u.max > 0.35 ? '#5ae07a' : '#ff5a4a'); GK.text(String(hp), x + half - 40, iy + 35, { size: 15, align: 'left' }); if (F) GK.text('傷 ' + F.dmg + '　中 ' + F.hit + '%　殺 ' + F.crit + '%', x + 12, iy + 52, { size: 11, align: 'left', color: '#c8c0a8' }); };
  const F = b.R.F, Fen = en === b.a ? F.A : F.D, Fpl = pl === b.a ? F.A : F.D;
  info(en, bx, en === b.a ? hpA : hpD, Fen); info(pl, bx + bw / 2 + 4, pl === b.a ? hpA : hpD, Fpl);
  GK.text('點一下跳過', W / 2, by - 14, { size: 11, color: '#8a8aa0' });
  // 名稱
  if (b.t < 0.6) { GK.text(nameOf(b.a) + ' 的攻擊', W / 2, by + 22, { size: 15, color: '#ffe9a8' }); }
}
function drawLvl(c, L) {
  const W = GK.W, H = GK.H, w = Math.min(300, W - 40), h = 230, x = (W - w) / 2, y = (H - h) / 2, u = L.u;
  c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(0, 0, W, H); panelBox(x, y, w, h);
  GK.text('等級提升！', x + w / 2, y + 24, { size: 20, color: '#ffd34a' }); GK.text(nameOf(u) + '　Lv ' + u.lv, x + w / 2, y + 50, { size: 15 });
  STATS.forEach(function (k, i) { const col = i % 2, row = Math.floor(i / 2), tx = x + 30 + col * (w / 2 - 10), ty = y + 80 + row * 32; GK.text(STAT_ZH[k], tx, ty, { size: 13, align: 'left', color: '#a89870' }); GK.text(String(k === 'hp' ? u.max : u[k]), tx + 52, ty, { size: 16, align: 'left' }); if (L.up[k] && L.t > 0.25 + i * 0.12) GK.text('+1', tx + 84, ty, { size: 15, align: 'left', color: '#7dffa0' }); });
}

// ================= 場景 =================
GK.scene('title', {
  enter() {
    const has = save.roster && save.next != null && save.next < CH.length;
    const btns = [];
    if (has) btns.push({ text: '繼續：第 ' + (save.next + 1) + ' 章 ' + C.chapters[save.next].name, onClick() { GK.go('play', { i: save.next }); } });
    btns.push({ text: has || save.clear.length ? '從第一章重新開始' : '出征', style: has ? 'gray' : '', onClick() { save.roster = null; save.next = 0; persist(); GK.go('play', { i: 0 }); } });
    if (save.clear.length) btns.push({ text: '選擇章節', style: 'blue', onClick() { GK.go('chapters'); } });
    GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👆 點我方角色：藍色是能走的格子，紅色是攻擊範圍', '⚔️ 劍剋斧、斧剋槍、槍剋劍；速度快的會追擊', '🌲 站在森林、要塞上比較難被打中', '🏹 弓箭對飛行的敵人有三倍威力'].filter(Boolean), buttons: btns });
  },
  draw(c) { if (GK.img('bg')) GK.background('bg', ['#2a3a5a', '#0a0e1a']); else { const g = c.createLinearGradient(0, 0, 0, GK.H); g.addColorStop(0, '#1a2a4a'); g.addColorStop(1, '#05070e'); c.fillStyle = g; c.fillRect(0, 0, GK.W, GK.H); } }
});
GK.scene('chapters', {
  enter() { GK.menu({ title: '選擇章節', subtitle: '用目前隊伍的等級再打一次', buttons: CH.map(function (D, i) { const open = i === 0 || save.clear.indexOf(i - 1) >= 0 || i <= save.ch; return { text: (open ? '' : '🔒 ') + (i + 1) + '. ' + C.chapters[i].name + (save.clear.indexOf(i) >= 0 ? ' ✔' : ''), style: open ? '' : 'gray', onClick() { if (!open) { GK.toast('先通過前一章', '#ff9c9c'); return; } GK.go('play', { i: i }); } }; }).concat([{ text: '返回', style: 'gray', onClick() { GK.go('title'); } }]) }); },
  draw(c) { c.fillStyle = '#0a0e1a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('play', { pausable: true,
  enter(arg) { arg = arg || { i: st ? st.i : 0 }; startChapter(arg.i || 0, save.roster); st.introStep = 0; GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; LY = layout();
    for (const u of st.units) if (u.hitT > 0) u.hitT -= dt;
    if (st.msgT > 0) st.msgT -= dt;
    if (st.fx) for (let i = st.fx.length - 1; i >= 0; i--) { st.fx[i].t += dt; if (st.fx[i].t > 1) st.fx.splice(i, 1); }
    const p = GK.pointer, tap = p.pressed;
    // 開場對話
    if (st.intro) { if (tap) { st.introStep++; GK.sfx('click'); if (st.introStep >= introLines().length) { st.intro = false; banner('第 1 回合', '#7fdcff'); } } return; }
    // 動畫佇列
    if (busy()) {
      const b = st.busy[0];
      if (b.k === 'call') { st.busy.shift(); b.fn(); return; }
      b.t += dt;
      if (b.k === 'move') { const n = b.path.length - 1, k = Math.min(n, b.t / 0.07), i = Math.floor(k), f = k - i, a = b.path[i], c2 = b.path[Math.min(n, i + 1)]; b.u.px = a[0] + (c2[0] - a[0]) * f; b.u.py = a[1] + (c2[1] - a[1]) * f; if (k >= n) { b.u.px = b.u.x; b.u.py = b.u.y; st.busy.shift(); b.cb && b.cb(); } return; }
      if (b.k === 'battle') { const S = b.R.strikes, per = 0.75; for (let i = 0; i < S.length; i++) if (!b['s' + i] && b.t >= i * per + 0.32) { b['s' + i] = 1; GK.sfx(S[i].hit ? (S[i].crit ? 'explode' : 'hit') : 'click'); if (S[i].crit) GK.shake(8, 0.25); else if (S[i].hit) GK.shake(3, 0.1); }
        if (tap || b.t > S.length * per + 0.9) { st.busy.shift(); } return; }
      if (b.k === 'lvl') { if (b.t === dt) GK.sfx('levelup'); if ((tap && b.t > 0.5) || b.t > 2.6) st.busy.shift(); return; }
      if (b.k === 'banner') { if (b.t > b.dur) st.busy.shift(); return; }
      if (b.k === 'msg' || b.k === 'talk') { if ((tap && b.t > 0.3) || b.t > 4) st.busy.shift(); return; }
      if (b.k === 'end') { if (b.t > 1.2) { st.busy.shift(); GK.go(st.over === 'win' ? 'clear' : 'over'); } return; }
      st.busy.shift(); return;
    }
    if (st.over) return;
    if (st.phase === 'enemy') { st.ewait = (st.ewait || 0) + dt; if (st.ewait > 0.15) { st.ewait = 0; enemyStep(); } return; }
    if (!tap) return;
    for (const b of BTN_PREV) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { b.fn(); return; }
    const x = Math.floor((p.x - LY.ox) / LY.cs), y = Math.floor((p.y - LY.oy) / LY.cs);
    if (x >= 0 && y >= 0 && x < COLS && y < ROWS) tapTile(x, y);
  },
  draw(c) {
    if (!st) return; LY = layout(); BTN_PREV = BTN; BTN = [];
    if (layoutDirty || !mapCv || mapCv._cs !== LY.cs) { mapCv = buildMap(); mapCv._cs = LY.cs; layoutDirty = false; }
    const W = GK.W, H = GK.H;
    c.fillStyle = '#0a0e1a'; c.fillRect(0, 0, W, H);
    c.drawImage(mapCv, LY.ox, LY.oy, LY.cs * COLS, LY.cs * ROWS);
    // 水面閃光
    overlay(c);
    const list = st.units.filter(function (u) { return u.hp > 0 || st.busy.some(function (b) { return b.k === 'battle' && (b.a === u || b.d === u); }); }).sort(function (a, b) { return a.py - b.py; });
    list.forEach(function (u) { drawUnitOnMap(c, u); });
    if (st.fx) for (const f of st.fx) if (f.t >= 0) { c.globalAlpha = Math.max(0, 1 - f.t); GK.text(f.s, sx(f.x) + LY.cs / 2, sy(f.y) - f.t * 24, { size: 16, color: f.col }); c.globalAlpha = 1; }
    // 上方
    c.fillStyle = 'rgba(10,14,26,.92)'; c.fillRect(0, 0, W, LY.oy - 2);
    GK.text('第 ' + (st.i + 1) + ' 章　' + C.chapters[st.i].name, 12, 16, { size: 14, align: 'left', color: '#ffe9a8' });
    GK.text(goalText(), 12, 38, { size: 11, align: 'left', color: '#c8c0a8' });
    GK.text('回合 ' + st.turn, W - 96, 16, { size: 13, color: st.phase === 'player' ? '#7fdcff' : '#ff8a8a' });
    GK.text(st.phase === 'player' ? '我方' : '敵方', W - 96, 36, { size: 11, color: st.phase === 'player' ? '#7fdcff' : '#ff8a8a' });
    drawPanel(c);
    if (st.msgT > 0 && !st.busy.some(function (b) { return b.k === 'battle'; })) { c.globalAlpha = Math.min(1, st.msgT * 2); const mw = Math.min(W - 30, 360); GK.roundRect((W - mw) / 2, LY.oy + 8, mw, 34, 10, 'rgba(0,0,0,.75)'); GK.text(st.msg, W / 2, LY.oy + 25, { size: 13, color: '#ffe9a8' }); c.globalAlpha = 1; }
    const b = st.busy[0];
    if (b && b.k === 'battle') drawBattle(c, b);
    if (b && b.k === 'lvl') drawLvl(c, b);
    if (b && b.k === 'banner') { const a = Math.min(1, b.t * 5, (b.dur - b.t) * 5); c.globalAlpha = Math.max(0, a); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, H / 2 - 34, W, 68); GK.text(b.text, W / 2 - (1 - Math.min(1, b.t * 4)) * 80, H / 2, { size: 30, color: b.col }); c.globalAlpha = 1; }
    if (b && (b.k === 'msg')) { const mw = Math.min(W - 40, 360); panelBox((W - mw) / 2, H / 2 - 50, mw, 100); wrapText(b.text, W / 2, H / 2 - 12, mw - 30, 15, '#ffe9a8'); GK.text('點一下繼續', W / 2, H / 2 + 34, { size: 11, color: '#8a8aa0' }); }
    if (b && b.k === 'talk') drawTalk(c, C.bosses[b.who].name, C.bosses[b.who].say, mkFace(b.who));
    if (b && b.k === 'end') { c.fillStyle = 'rgba(0,0,0,' + Math.min(0.7, b.t) + ')'; c.fillRect(0, 0, W, H); GK.text(st.over === 'win' ? '勝利！' : '敗北……', W / 2, H / 2, { size: 40, color: st.over === 'win' ? '#ffd34a' : '#ff6a5a' }); }
    if (st.intro) drawIntro(c);
  }
});
function mkFace(bi) { const B = BOSS[bi]; return { cls: B.cls, team: 'e', boss: bi, x: 0 }; }
function introLines() {
  const L = [{ big: '第 ' + (st.i + 1) + ' 章', sub: C.chapters[st.i].name }, { text: C.chapters[st.i].text }];
  if (st.newcomer) L.push({ face: st.units.find(function (u) { return u.cls === st.newcomer; }), name: PNAME[st.newcomer].name, text: '我是' + CL[st.newcomer].zh + PNAME[st.newcomer].name + '，讓我一起戰鬥吧！' });
  if (st.D.boss) L.push({ face: mkFace(st.D.boss[0]), name: C.bosses[st.D.boss[0]].name, text: C.bosses[st.D.boss[0]].say });
  L.push({ text: goalText() });
  return L;
}
function drawIntro(c) {
  const W = GK.W, H = GK.H, L = introLines(), cur = L[Math.min(st.introStep, L.length - 1)];
  c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, W, H);
  if (cur.big) { c.fillStyle = 'rgba(10,14,26,.9)'; c.fillRect(0, H / 2 - 60, W, 120); GK.text(cur.big, W / 2, H / 2 - 22, { size: 16, color: '#c8b080' }); GK.text(cur.sub, W / 2, H / 2 + 14, { size: 32, color: '#ffe9a8' }); }
  else if (cur.face) drawTalk(c, cur.name, cur.text, cur.face);
  else { const mw = Math.min(W - 30, 400); panelBox((W - mw) / 2, H / 2 - 60, mw, 120); wrapText(cur.text, W / 2, H / 2 - 20, mw - 36, 16, '#fff'); }
  GK.text('點一下繼續', W / 2, cur.face ? H - 104 : H / 2 + 84, { size: 12, color: '#a0a0b8' });
}
function drawTalk(c, name, text, face) {
  const W = GK.W, H = GK.H, mw = Math.min(W - 20, 480), x = (W - mw) / 2, y = H - 250;
  panelBox(x, y, mw, 130);
  c.save(); c.beginPath(); c.rect(x + 6, y - 90, 110, 214); c.clip(); c.translate(x + 60, y + 120); c.scale((face.team === 'e' ? -1 : 1) * 1.5, 1.5); drawFigure(c, face, 'idle', GK.t, false); c.restore();
  GK.text(name, x + 126, y + 22, { size: 15, align: 'left', color: face.team === 'e' ? '#ffb0a0' : '#cfe0ff' });
  wrapText(text, x + 126, y + 52, mw - 140, 15, '#fff', 'left');
}
function wrapText(s, x, y, w, size, col, align) {
  const c = GK.ctx; c.font = '900 ' + size + 'px "Noto Sans TC",sans-serif'; const lines = []; let cur = '';
  for (const ch of String(s)) { if (c.measureText(cur + ch).width > w) { lines.push(cur); cur = ch; } else cur += ch; } if (cur) lines.push(cur);
  lines.forEach(function (l, i) { GK.text(l, x, y + i * (size + 7), { size: size, color: col, align: align || 'center' }); });
}
function drawPanel(c) {
  const P = LY.P; panelBox(P.x, P.y, P.w, P.h);
  const bh = Math.min(44, Math.max(34, P.h * 0.2)), by = P.y + P.h - bh - 8;
  if (st.phase !== 'player' || st.over) { GK.text(st.phase === 'enemy' ? '敵方行動中…' : '', P.x + P.w / 2, P.y + P.h / 2, { size: 16, color: '#ff9a8a' }); return; }
  if (st.ui === 'menu' && st.sel) {
    statCard(st.sel, P.x + 8, P.y + 6, P.w - 16);
    const acts = st.acts || ['wait'], n = acts.length + 1, gap = 6, bw = (P.w - 16 - gap * (n - 1)) / n;
    acts.forEach(function (a, i) { button(P.x + 8 + i * (bw + gap), by, bw, bh, a === 'potion' ? C.items.potion.name : ACT_ZH[a], function () { doAct(a); }, a === 'wait' ? 'gray' : a === 'attack' ? 'red' : a === 'seize' || a === 'visit' ? 'gold' : ''); });
    button(P.x + 8 + acts.length * (bw + gap), by, bw, bh, '取消', cancelMove, 'gray');
    return;
  }
  if ((st.ui === 'target' || st.ui === 'heal') && st.sel) {
    if (st.tgt && st.ui === 'target') forecastCard(st.sel, st.tgt, st.sel.x, st.sel.y, P.x + 8, P.y + 4, P.w - 16);
    else if (st.tgt) { statCard(st.tgt, P.x + 8, P.y + 6, P.w - 16); }
    GK.text(st.ui === 'heal' ? '點綠色的隊友治療' : '點紅色的敵人選目標（再點一次＝攻擊）', P.x + P.w / 2, by - 12, { size: 11, color: '#a8a0c0' });
    const bw = (P.w - 22) / 2;
    button(P.x + 8, by, bw, bh, st.ui === 'heal' ? '治療！' : '攻擊！', confirmTarget, 'red');
    button(P.x + 14 + bw, by, bw, bh, '返回', function () { st.ui = 'menu'; st.tgt = null; }, 'gray');
    return;
  }
  if (st.info && st.info.hp > 0) statCard(st.info, P.x + 8, P.y + 6, P.w - 16);
  else if (st.terr) { const t = TER[tile(st.terr[0], st.terr[1])]; GK.text(t.zh, P.x + 16, P.y + 22, { size: 16, align: 'left', color: '#ffe9a8' }); GK.text('守備 +' + (t.d || 0) + '　迴避 +' + (t.a || 0) + (t.heal ? '　每回合回血' : '') + (t.c[2] ? '' : '　騎兵不能進') + (t.c[0] ? '' : '　只有飛行能過'), P.x + 16, P.y + 46, { size: 12, align: 'left', color: '#c8c0a8' }); }
  else { GK.text('點我方角色開始行動', P.x + P.w / 2, P.y + 26, { size: 14, color: '#c8c0a8' }); const left = alive('p').filter(function (u) { return !u.done; }).length; GK.text('還可以行動：' + left + ' 人', P.x + P.w / 2, P.y + 50, { size: 12, color: '#8a90a8' }); }
  const n = 3, gap = 6, bw = (P.w - 16 - gap * (n - 1)) / n;
  button(P.x + 8, by, bw, bh, st.danger ? '敵方範圍：開' : '敵方範圍', function () { st.danger = !st.danger; st.dangerSet = null; }, st.danger ? 'red' : 'gray');
  button(P.x + 8 + bw + gap, by, bw, bh, save.anim ? '戰鬥動畫：開' : '戰鬥動畫：關', function () { save.anim = !save.anim; persist(); }, 'gray');
  button(P.x + 8 + (bw + gap) * 2, by, bw, bh, '結束回合', function () { st.sel = null; st.ui = 'idle'; st.cursor = null; endPlayerPhase(); }, 'gold');
}
GK.scene('clear', {
  enter() { const last = st.i === CH.length - 1, lost = st.dead.filter(function (c2) { return c2 !== 'lord'; });
    GK.menu({ title: last ? '王國光復！' : '第 ' + (st.i + 1) + ' 章 勝利', subtitle: C.chapters[st.i].name + '・' + st.turn + ' 回合', lines: (last ? [C.ending.text] : []).concat([lost.length ? '撤退的隊友下一章會回來：' + lost.map(function (k) { return PNAME[k].name; }).join('、') : '全員生還！', '隊伍：' + st.units.filter(function (u) { return u.team === 'p'; }).map(function (u) { return nameOf(u) + ' Lv' + u.lv; }).join('、')]),
      buttons: (last ? [] : [{ text: '下一章：' + C.chapters[st.i + 1].name, onClick() { GK.go('play', { i: st.i + 1 }); } }]).concat([{ text: '回標題', style: 'gray', onClick() { GK.go('title'); } }]) }); },
  draw(c) { c.fillStyle = '#0a0e1a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('over', {
  enter() { GK.music(false); GK.menu({ title: '敗北', subtitle: C.chapters[st.i].name, lines: [st.lord && st.lord.hp <= 0 ? nameOf(st.lord) + ' 倒下了。' : '全軍覆沒。', '小提示：', '・打開「敵方範圍」，站在紅色外面等敵人過來', '・讓重騎士站在森林或橋口擋路', '・僧侶跟在後面幫受傷的人治療'], buttons: [{ text: '再挑戰這一章', onClick() { GK.go('play', { i: st.i }); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw(c) { c.fillStyle = '#1a0408'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
