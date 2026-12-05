/* 橫向跳躍（完整版）：四個世界、八個關卡（草原、地底洞窟、天空、城堡），最後打魔王。
 * 跑跳手感（加速、長按跳更高、落地前按跳也算、離開平台一下下還能跳）、變大和火球、無敵星星、
 * 道具箱、磚塊、彈簧、移動平台、尖刺、岩漿、火焰棒、大砲、中間旗、三枚星星幣、100 金幣加一條命。 */
(function () {
'use strict';
const C = GK.config({
  title: '跳跳大冒險', subtitle: '衝到終點旗子！', story: '龍王搶走了村子的星星。跑過草原、洞窟和天空，把星星搶回來！',
  player: { name: '小虎' },
  enemies: [
    { id: 'walker', name: '橡果怪', desc: '慢慢走，可以踩' }, { id: 'roller', name: '穿山甲', desc: '踩了會縮成球，可以踢' },
    { id: 'spiky', name: '刺蝟', desc: '不能踩' }, { id: 'bird', name: '飛鳥', desc: '會飛，可以踩' }, { id: 'plant', name: '食人花', desc: '從花盆冒出來' }
  ],
  boss: { name: '龍王', say: '想要星星？來拿啊！' },
  worlds: [{ name: '綠色草原' }, { name: '地底洞窟' }, { name: '雲端天空' }, { name: '龍王城堡' }],
  items: { coin: { name: '金幣' }, grow: { name: '能量果' }, fire: { name: '火焰花' }, star: { name: '無敵星星' }, bigcoin: { name: '星星幣' } },
  ending: { text: '星星回到了村子。小虎是大家的英雄！' }
}, ['enemies', 'worlds']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const T = 32, ROWS = 14, TAU = Math.PI * 2;
// ================= 關卡零件（14 行，上到下） =================
// # 地面  = 硬磚  B 磚塊  ? 金幣箱  M 道具箱  S 星星箱  C 金幣  X 星星幣  - 單向平台  ^ 尖刺  L 岩漿  T 彈簧
// g 橡果怪  k 穿山甲  s 刺蝟  b 飛鳥  P 食人花盆  m 橫向移動平台  v 上下移動平台  F 火焰棒  c 大砲  | 中間旗
const CH = {
  start: ['        ', '        ', '        ', '        ', '        ', '        ', '        ', '        ', '        ', '        ', '        ', '        ', '########', '########'],
  flat: ['            ', '            ', '            ', '            ', '            ', '            ', '     C C C  ', '            ', '    ?B?B    ', '            ', '            ', '   g     g  ', '############', '############'],
  coins: ['          ', '          ', '          ', '          ', '          ', '   CCCC   ', '          ', '          ', '  -----   ', '          ', '          ', '     g    ', '##########', '##########'],
  box: ['              ', '              ', '              ', '              ', '       ?      ', '              ', '              ', '              ', '   B?BMB      ', '              ', '              ', '         g    ', '##############', '##############'],
  gap: ['          ', '          ', '          ', '          ', '          ', '          ', '          ', '    C     ', '   C C    ', '          ', '          ', '          ', '###   ####', '###   ####'],
  gap2: ['            ', '            ', '            ', '            ', '            ', '     CC     ', '            ', '            ', '            ', '    ----    ', '            ', '            ', '##        ##', '##        ##'],
  stairs: ['            ', '            ', '            ', '            ', '            ', '        X   ', '            ', '       ==== ', '      ===== ', '     ====== ', '    ======= ', '   ======== ', '############', '############'],
  down: ['          ', '          ', '          ', '          ', '          ', '          ', '          ', '=         ', '==        ', '===       ', '====      ', '=====   k ', '##########', '##########'],
  pots: ['              ', '              ', '              ', '              ', '              ', '              ', '              ', '              ', '       C      ', '              ', '   P      P   ', '   =   g  =   ', '##############', '##############'],
  hill: ['              ', '              ', '              ', '              ', '              ', '              ', '      CCC     ', '              ', '     #####    ', '    #######   ', '   #########  ', '  ########### ', '##############', '##############'],
  spring: ['          ', '          ', '   CCCC   ', '          ', '          ', '          ', '   ----   ', '          ', '          ', '          ', '          ', '  T       ', '##########', '##########'],
  movepit: ['              ', '              ', '              ', '              ', '              ', '              ', '       C      ', '              ', '     m        ', '              ', '              ', '              ', '##          ##', '##          ##'],
  vpit: ['            ', '            ', '            ', '     X      ', '            ', '            ', '            ', '            ', '    v       ', '            ', '            ', '            ', '##        ##', '##        ##'],
  spikes: ['            ', '            ', '            ', '            ', '            ', '            ', '     CC     ', '            ', '    ====    ', '            ', '            ', '            ', '##^^^^^^^^##', '############'],
  group: ['              ', '              ', '              ', '              ', '              ', '              ', '              ', '     ?        ', '              ', '              ', '              ', '   g s  k  g  ', '##############', '##############'],
  birds: ['              ', '              ', '              ', '     b        ', '              ', '          b   ', '              ', '              ', '              ', '   CC    CC   ', '              ', '              ', '###   ####  ##', '###   ####  ##'],
  high: ['                ', '                ', '                ', '          X     ', '                ', '         ----   ', '                ', '     ----       ', '                ', ' ----           ', '                ', '      s         ', '################', '################'],
  cannon: ['            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '     c      ', '     =      ', '     =   g  ', '############', '############'],
  check: ['      ', '      ', '      ', '      ', '      ', '      ', '      ', '      ', '      ', '      ', '      ', '  |   ', '######', '######'],
  firebar: ['            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '      F     ', '            ', '            ', '############', '############'],
  lava: ['              ', '              ', '              ', '              ', '              ', '              ', '              ', '   C    C     ', '  ==    ==    ', '              ', '              ', '              ', '##LLLLLLLLLL##', '##LLLLLLLLLL##'],
  lava2: ['            ', '            ', '            ', '            ', '            ', '            ', '     C      ', '            ', '    m       ', '            ', '            ', '            ', '#LLLLLLLLLL#', '#LLLLLLLLLL#'],
  sky1: ['              ', '              ', '              ', '              ', '              ', '      CCC     ', '              ', '     -----    ', '              ', '  ----     -- ', '              ', '              ', '##          ##', '##          ##'],
  sky2: ['                ', '                ', '                ', '      b         ', '                ', '                ', '          C     ', '         ===    ', '    C           ', '   ===          ', '                ', '                ', '##            ##', '##            ##'],
  goal: ['            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '            ', '############', '############'],
  arena: ['                    ', '                    ', '                    ', '                    ', '                    ', '                    ', '                    ', '                    ', '    ==        ==    ', '                    ', '                    ', '                    ', '####################', '####################']
};
const LEVELS = [
  { w: 0, name: '1-1', time: 300, parts: ['start', 'flat', 'box', 'gap', 'coins', 'pots', 'stairs', 'down', 'check', 'group', 'hill', 'spring', 'flat', 'gap', 'goal'] },
  { w: 0, name: '1-2', time: 300, parts: ['start', 'box', 'movepit', 'coins', 'birds', 'check', 'gap2', 'group', 'vpit', 'high', 'spikes', 'stairs', 'goal'] },
  { w: 1, name: '2-1', time: 300, parts: ['start', 'box', 'group', 'spikes', 'pots', 'check', 'gap', 'high', 'cannon', 'hill', 'flat', 'stairs', 'goal'] },
  { w: 1, name: '2-2', time: 300, parts: ['start', 'coins', 'vpit', 'spikes', 'group', 'check', 'movepit', 'cannon', 'pots', 'gap2', 'high', 'stairs', 'goal'] },
  { w: 2, name: '3-1', time: 300, parts: ['start', 'sky1', 'sky2', 'birds', 'box', 'check', 'movepit', 'sky1', 'vpit', 'spring', 'sky2', 'stairs', 'goal'] },
  { w: 2, name: '3-2', time: 300, parts: ['start', 'birds', 'sky2', 'cannon', 'vpit', 'check', 'sky1', 'gap2', 'movepit', 'birds', 'high', 'stairs', 'goal'] },
  { w: 3, name: '4-1', time: 300, parts: ['start', 'firebar', 'lava', 'box', 'cannon', 'check', 'lava2', 'firebar', 'spikes', 'lava', 'group', 'stairs', 'goal'] },
  { w: 3, name: '4-2', time: 400, parts: ['start', 'lava', 'firebar', 'lava2', 'check', 'cannon', 'spikes', 'firebar', 'lava', 'arena'], boss: true }
];
const THEME = [
  { sky: ['#6ac8ff', '#c8eeff'], ground: '#8a5a2a', top: '#5ac04a', brick: '#c86a2a', hard: '#a8784a', far: '#8ad08a', near: '#5aa85a' },
  { sky: ['#0e0a1a', '#1e1830'], ground: '#4a4458', top: '#6a6480', brick: '#3a6a9a', hard: '#5a5470', far: '#2a2440', near: '#3a3450', cave: true },
  { sky: ['#ffb8d8', '#fff0c8'], ground: '#e8e0f0', top: '#ffffff', brick: '#d8a0c8', hard: '#c8b8d8', far: '#ffe0f0', near: '#ffffff', sky2: true },
  { sky: ['#2a0a0a', '#4a1a12'], ground: '#5a5050', top: '#7a7070', brick: '#6a6060', hard: '#4a4242', far: '#3a1a1a', near: '#2a1010', castle: true }
];
// ================= 存檔 =================
let save = GK.load('platformer', null) || {}; if (!save.open) save.open = 1; if (!save.stars) save.stars = {}; if (!save.best) save.best = {};
function persist() { GK.save('platformer', save); }
// ================= 建關卡 =================
let st = null;
function build(li) {
  const L = LEVELS[li], th = THEME[L.w]; let cols = 0; const parts = L.parts.map(function (n) { const p = CH[n]; const w = Math.max.apply(null, p.map(function (r) { return r.length; })); cols += w; return { p: p, w: w, n: n }; });
  const grid = []; for (let y = 0; y < ROWS; y++) grid.push(new Array(cols).fill(' '));
  const ents = []; let x0 = 0, bigc = 0, checkX = null;
  for (const P of parts) {
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < P.w; x++) {
      const ch = (P.p[y] || '')[x] || ' ', gx = x0 + x;
      if ('#=B?MS^LT'.indexOf(ch) >= 0) grid[y][gx] = ch;
      else if (ch === '-') grid[y][gx] = '-';
      else if (ch === 'C') ents.push({ k: 'coin', x: gx * T + 16, y: y * T + 16 });
      else if (ch === 'X') { ents.push({ k: 'bigcoin', x: gx * T + 16, y: y * T + 16, id: bigc++ }); }
      else if ('gksb'.indexOf(ch) >= 0) ents.push({ k: 'foe', t: { g: 'walker', k: 'roller', s: 'spiky', b: 'bird' }[ch], x: gx * T + 16, y: y * T + 32 });
      else if (ch === 'P') { grid[y + 1] && (grid[y + 1][gx] = '='); ents.push({ k: 'plant', x: gx * T + 16, y: (y + 1) * T }); }
      else if (ch === 'm') ents.push({ k: 'plat', x: gx * T, y: y * T, w: 3, dx: 1, range: 5 * T });
      else if (ch === 'v') ents.push({ k: 'plat', x: gx * T, y: y * T, w: 3, dy: 1, range: 4 * T });
      else if (ch === 'F') { grid[y][gx] = '='; ents.push({ k: 'firebar', x: gx * T + 16, y: y * T + 16, len: 4 + (L.w >= 3 ? 1 : 0) }); }
      else if (ch === 'c') { grid[y][gx] = 'c'; ents.push({ k: 'cannon', x: gx * T + 16, y: y * T + 16, cd: 1.5 }); }
      else if (ch === '|') checkX = gx * T;
    }
    x0 += P.w;
  }
  // 洞窟加天花板
  if (th.cave) for (let x = 0; x < cols; x++) { grid[0][x] = '='; if (x % 7 < 3) grid[1][x] = '='; }
  // 確保星星幣有三個（不夠就放在高處）
  while (bigc < 3) { const gx = Math.floor(cols * (0.25 + bigc * 0.25)); let y = 2; while (y < ROWS - 3 && grid[y + 1][gx] === ' ') y++; ents.push({ k: 'bigcoin', x: gx * T + 16, y: Math.max(2, y - 3) * T + 16, id: bigc++ }); }
  const goalX = L.boss ? null : (cols - 6) * T;
  return { grid: grid, cols: cols, ents: ents, checkX: checkX, goalX: goalX, th: th, L: L };
}
function newLevel(li, keep) {
  const B = build(li);
  st = { li: li, B: B, grid: B.grid, cols: B.cols, th: B.th, L: B.L, t: 0, time: B.L.time, lives: keep ? keep.lives : 3, coins: keep ? keep.coins : 0, score: keep ? keep.score : 0, size: keep ? keep.size : 0,
    p: { x: 3 * T, y: 11 * T, vx: 0, vy: 0, w: 20, h: 26, ground: false, face: 1, coyote: 0, buffer: 0, inv: 0, star: 0, dead: 0, walk: 0, shoot: 0, crouch: false },
    foes: [], items: [], coinsE: [], plats: [], bars: [], cannons: [], shots: [], fx: [], bumps: [], got: {}, cam: 0, done: false, flag: null, checkpoint: false, boss: null, msg: '', msgT: 0, intro: 2 };
  for (const e of B.ents) {
    if (e.k === 'coin') st.coinsE.push({ x: e.x, y: e.y });
    else if (e.k === 'bigcoin') st.coinsE.push({ x: e.x, y: e.y, big: true, id: e.id });
    else if (e.k === 'foe') spawnFoe(e.t, e.x, e.y);
    else if (e.k === 'plant') st.foes.push({ t: 'plant', x: e.x, y: e.y, base: e.y, w: 22, h: 30, ph: Math.random() * 3, alive: true });
    else if (e.k === 'plat') st.plats.push({ x: e.x, y: e.y, x0: e.x, y0: e.y, w: e.w * T, h: 12, dx: e.dx || 0, dy: e.dy || 0, range: e.range, t: Math.random() * 2, vx: 0, vy: 0 });
    else if (e.k === 'firebar') st.bars.push({ x: e.x, y: e.y, len: e.len, a: Math.random() * TAU, sp: 1.8 * (0.85 + DIFF * 0.15) });
    else if (e.k === 'cannon') st.cannons.push(e);
  }
  if (B.L.boss) { const ax = (B.cols - 20) * T; st.arenaX = ax; st.boss = { x: ax + 15 * T, y: 12 * T, vx: 0, vy: 0, w: 60, h: 60, hp: 3, inv: 0, t: 0, cd: 2, face: -1, alive: true, intro: false }; }
  if (keep && keep.check === li) { st.p.x = B.checkX + 32; st.checkpoint = true; }
  st.p.h = st.size ? 46 : 26;
}
function spawnFoe(t, x, y) { const f = { t: t, x: x, y: y - (t === 'bird' ? 0 : 1), vx: -(t === 'roller' ? 50 : t === 'spiky' ? 40 : 45) * (0.85 + DIFF * 0.15), vy: 0, w: 24, h: 24, alive: true, shell: 0, wake: false, base: y, ph: Math.random() * 6 }; st.foes.push(f); return f; }
const API = window.__plat = { newLevel: newLevel, LEVELS: LEVELS, CH: CH, get st() { return st; } };

// ================= 物理 =================
function tileAt(px, py) { const gx = Math.floor(px / T), gy = Math.floor(py / T); if (gx < 0 || gx >= st.cols) return '='; if (gy < 0) return ' '; if (gy >= ROWS) return ' '; return st.grid[gy][gx]; }
function solid(ch) { return '#=B?MSc!'.indexOf(ch) >= 0; }
// 物體跟格子碰撞（回傳撞到哪些邊）
function moveBody(o, dt, oneWay) {
  const hit = { l: false, r: false, u: false, d: false, ux: 0 };
  o.x += o.vx * dt;
  const top = o.y - o.h + 1, bot = o.y - 1;
  if (o.vx > 0) { const rx = o.x + o.w / 2; for (let yy = top; yy <= bot; yy += T / 2) if (solid(tileAt(rx, yy)) || solid(tileAt(rx, bot))) { o.x = Math.floor(rx / T) * T - o.w / 2 - 0.01; o.vx = 0; hit.r = true; break; } }
  else if (o.vx < 0) { const lx = o.x - o.w / 2; for (let yy = top; yy <= bot; yy += T / 2) if (solid(tileAt(lx, yy)) || solid(tileAt(lx, bot))) { o.x = (Math.floor(lx / T) + 1) * T + o.w / 2 + 0.01; o.vx = 0; hit.l = true; break; } }
  const oy = o.y; o.y += o.vy * dt;
  if (o.vy > 0) { const fy = o.y; for (const xx of [o.x - o.w / 2 + 2, o.x + o.w / 2 - 2]) { const ch = tileAt(xx, fy); if (solid(ch) || oneWay && ch === '-' && Math.floor((oy - 1) / T) < Math.floor(fy / T)) { o.y = Math.floor(fy / T) * T; o.vy = 0; hit.d = true; break; } } }
  else if (o.vy < 0) { const hy = o.y - o.h; for (const xx of [o.x, o.x - o.w / 2 + 3, o.x + o.w / 2 - 3]) { if (solid(tileAt(xx, hy))) { o.y = (Math.floor(hy / T) + 1) * T + o.h; o.vy = 0; hit.u = true; hit.ux = xx; break; } } }
  return hit;
}
function hitBlock(px, py) {
  const gx = Math.floor(px / T), gy = Math.floor(py / T); if (gy < 0 || gx < 0 || gx >= st.cols) return; const ch = st.grid[gy][gx];
  if (ch === '?' || ch === 'M' || ch === 'S') {
    st.grid[gy][gx] = '!'; st.bumps.push({ x: gx, y: gy, t: 0 }); GK.sfx('coin');
    if (ch === '?') { coinPop(gx * T + 16, gy * T); }
    else st.items.push({ k: ch === 'S' ? 'star' : st.size === 0 ? 'grow' : 'fire', x: gx * T + 16, y: gy * T, vx: 60, vy: -120, rise: T, w: 22, h: 22 });
    bumpFoes(gx, gy);
  } else if (ch === 'B') {
    if (st.size > 0) { st.grid[gy][gx] = ' '; st.score += 50; GK.sfx('explode'); for (let k = 0; k < 4; k++) st.fx.push({ k: 'brick', x: gx * T + 16, y: gy * T + 16, vx: (k % 2 ? 1 : -1) * 80, vy: -300 + Math.floor(k / 2) * 120, t: 0 }); bumpFoes(gx, gy); }
    else { st.bumps.push({ x: gx, y: gy, t: 0 }); GK.sfx('click'); bumpFoes(gx, gy); }
  } else GK.sfx('click');
}
function bumpFoes(gx, gy) { for (const f of st.foes) if (f.alive && f.t !== 'plant' && Math.abs(f.x - (gx * T + 16)) < 24 && Math.abs(f.y - gy * T) < 6) killFoe(f, true); }
function coinPop(x, y) { addCoin(); st.fx.push({ k: 'coinpop', x: x, y: y, t: 0 }); }
function addCoin() { st.coins++; st.score += 100; if (st.coins >= 100) { st.coins -= 100; st.lives++; GK.sfx('levelup'); msg('1UP！'); } }
function msg(s) { st.msg = s; st.msgT = 1.6; }
function killFoe(f, flip) { if (!f.alive) return; f.alive = false; f.flip = flip; f.vy = -280; st.score += 200; GK.sfx('hit'); st.fx.push({ k: 'pts', x: f.x, y: f.y - 30, s: '200', t: 0 }); }
function hurt() {
  const p = st.p; if (p.inv > 0 || p.star > 0 || p.dead || st.done) return;
  if (st.size > 0) { st.size = st.size === 2 ? 1 : 0; if (st.size === 0) { p.h = 26; } p.inv = 2; GK.sfx('hurt'); GK.shake(5, 0.2); return; }
  die();
}
function die() { const p = st.p; if (p.dead) return; p.dead = 0.01; p.vy = -520; p.vx = 0; GK.sfx('lose'); GK.music(false); }
function step(dt, inp) {
  st.t += dt; if (st.intro > 0) st.intro -= dt; if (st.msgT > 0) st.msgT -= dt;
  const p = st.p, th = st.th;
  for (const b of st.bumps) b.t += dt; st.bumps = st.bumps.filter(function (b) { return b.t < 0.2; });
  for (const f of st.fx) { f.t += dt; if (f.vx != null) { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 1200 * dt; } } st.fx = st.fx.filter(function (f) { return f.t < (f.k === 'brick' ? 1 : 0.7); });
  if (p.dead) { p.dead += dt; if (p.dead > 0.45) { p.vy += 1500 * dt; p.y += p.vy * dt; } if (p.dead > 2.6) { st.lives--; st.lost = true; } return; }
  if (st.done) { stepGoal(dt); return; }
  if (!st.L.boss || !st.bossWin) { st.time -= dt; if (st.time <= 0) { st.time = 0; die(); return; } }
  // 移動平台
  for (const m of st.plats) { m.t += dt; const nx = m.x0 + (m.dx ? Math.sin(m.t * 1.1) * m.range / 2 : 0), ny = m.y0 + (m.dy ? Math.sin(m.t * 1.1) * m.range / 2 : 0); m.vx = (nx - m.x) / dt; m.vy = (ny - m.y) / dt; m.x = nx; m.y = ny; }
  // 玩家
  const acc = p.ground ? 1100 : 700, max = 205 * (inp.run ? 1 : 1);
  if (inp.mx) { p.vx += inp.mx * acc * dt; if (Math.sign(p.vx) !== inp.mx && p.ground) p.vx += inp.mx * 900 * dt; p.face = inp.mx; }
  else if (p.ground) { const fr = 1300 * dt; p.vx = Math.abs(p.vx) < fr ? 0 : p.vx - Math.sign(p.vx) * fr; }
  p.vx = GK.clamp(p.vx, -max, max);
  if (inp.jumpPressed) p.buffer = 0.13; else p.buffer -= dt;
  if (p.ground) p.coyote = 0.09; else p.coyote -= dt;
  if (p.buffer > 0 && p.coyote > 0) { p.vy = -560 - Math.abs(p.vx) * 0.25; p.buffer = 0; p.coyote = 0; p.ground = false; GK.sfx('jump'); }
  const g = p.vy < 0 && inp.jump ? 1200 : 2200; p.vy = Math.min(p.vy + g * dt, 780);
  const wasY = p.y; const hit = moveBody(p, dt, true);
  p.ground = hit.d;
  // 站在移動平台上
  if (!p.ground && p.vy >= 0) for (const m of st.plats) { if (p.x + p.w / 2 > m.x && p.x - p.w / 2 < m.x + m.w && wasY <= m.y + 2 && p.y >= m.y - 1) { p.y = m.y; p.vy = 0; p.ground = true; p.x += m.vx * dt; if (m.vy < 0) p.y += 0; } }
  if (hit.u) hitBlock(hit.ux, p.y - p.h - 2);
  if (p.ground && Math.abs(p.vx) > 5) p.walk += Math.abs(p.vx) * dt * 0.06;
  // 尖刺、岩漿、彈簧
  const feet = tileAt(p.x, p.y + 2), body = tileAt(p.x, p.y - 4);
  if (body === '^' || feet === '^' && p.ground) hurt();
  if (body === 'L' || feet === 'L') { die(); return; }
  if (feet === 'T' || tileAt(p.x, p.y - 2) === 'T') { p.vy = -980; p.ground = false; GK.sfx('powerup'); }
  if (p.y > ROWS * T + 60) { die(); return; }
  p.x = Math.max(p.x, st.cam + 12);
  if (p.inv > 0) p.inv -= dt; if (p.star > 0) p.star -= dt;
  // 火球
  if (st.size === 2) { p.shoot -= dt; if (inp.fire && p.shoot <= 0 && st.shots.filter(function (s) { return s.mine; }).length < 2) { p.shoot = 0.3; st.shots.push({ mine: true, x: p.x + p.face * 12, y: p.y - 26, vx: p.face * 330, vy: 120, t: 0 }); GK.sfx('shoot'); } }
  // 中間旗
  if (st.B.checkX && !st.checkpoint && p.x > st.B.checkX) { st.checkpoint = true; GK.sfx('powerup'); msg('中間點！'); }
  // 終點
  if (st.B.goalX != null && p.x >= st.B.goalX) { st.done = true; st.flag = { t: 0, h: p.y, bonus: Math.max(100, Math.round((12 * T - p.y) / T) * 800) }; p.vx = 0; p.vy = 0; GK.sfx('win'); GK.music(false); }
  stepFoes(dt); stepItems(dt); stepHazards(dt); if (st.boss) stepBoss(dt);
  // 鏡頭
  const vw = viewW(); st.cam = GK.clamp(Math.max(st.cam, p.x - vw * 0.42), 0, st.cols * T - vw);
  if (st.boss && p.x > st.arenaX + 2 * T && !st.boss.intro) { st.boss.intro = true; st.lockCam = st.arenaX; msg(C.boss.name + '：「' + C.boss.say + '」'); GK.shake(8, 0.5); }
  if (st.lockCam != null) st.cam = Math.max(st.cam, Math.min(st.lockCam, st.cols * T - vw));
}
function viewW() { return st.vw || 300; }
function overlap(a, b) { return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && a.y - a.h < b.y && b.y - b.h < a.y; }
function stepFoes(dt) {
  const p = st.p, vw = viewW();
  for (const f of st.foes) {
    if (!f.alive) { if (f.flip) { f.vy += 1500 * dt; f.y += f.vy * dt; } continue; }
    if (!f.wake) { if (f.x < st.cam + vw + 64) f.wake = true; else continue; }
    if (f.t === 'plant') { f.ph += dt; const k = (Math.sin(f.ph * 1.6) + 1) / 2, near = Math.abs(p.x - f.x) < 36; f.y = f.base - (near && k < 0.5 ? 0 : k * 34); f.h = 34; if (f.y < f.base - 4 && overlap(f, p) && p.star <= 0) hurt(); else if (f.y < f.base - 4 && overlap(f, p) && p.star > 0) killFoe(f, true); continue; }
    if (f.t === 'bird') { f.ph += dt; f.x += f.vx * dt; f.y = f.base + Math.sin(f.ph * 2) * 40; }
    else {
      f.vy = Math.min(f.vy + 1800 * dt, 700); const h = moveBody(f, dt, true);
      if (h.l || h.r) { f.vx = (h.l ? 1 : -1) * Math.abs(f.vx || 40); if (f.shell === 2) GK.sfx('click'); }
      // 刺蝟和穿山甲不會掉下平台
      if (h.d && (f.t === 'spiky' || f.t === 'roller' && !f.shell) && !solid(tileAt(f.x + Math.sign(f.vx) * 14, f.y + 4)) && tileAt(f.x + Math.sign(f.vx) * 14, f.y + 4) !== '-') f.vx = -f.vx;
      if (f.y > ROWS * T + 40) { f.alive = false; continue; }
    }
    if (f.shell === 1) { f.shellT -= dt; if (f.shellT <= 0) { f.shell = 0; f.vx = -45 * Math.sign(p.x - f.x || 1) * -1; } }
    // 滾動的殼會撞倒其他敵人
    if (f.shell === 2) for (const o of st.foes) if (o !== f && o.alive && o.t !== 'plant' && overlap(o, f)) killFoe(o, true);
    if (!overlap(f, p)) continue;
    if (p.star > 0) { killFoe(f, true); continue; }
    const stomp = p.vy > 60 && p.y - f.y < 14 && f.t !== 'spiky';
    if (stomp) {
      p.vy = -420; GK.sfx('hit'); st.score += 100;
      if (f.t === 'roller') { if (f.shell === 0 || f.shell === 2) { f.shell = 1; f.shellT = 6; f.vx = 0; f.h = 18; } else { f.shell = 2; f.vx = (p.x < f.x ? 1 : -1) * 360; } }
      else { f.alive = false; f.squash = 0.4; st.fx.push({ k: 'squash', x: f.x, y: f.y, t: 0, ft: f.t }); }
    } else if (f.shell === 1) { f.shell = 2; f.vx = (p.x < f.x ? 1 : -1) * 360; p.inv = Math.max(p.inv, 0.2); GK.sfx('hit'); }
    else hurt();
  }
  st.foes = st.foes.filter(function (f) { return f.alive || f.flip && f.y < ROWS * T + 100; });
}
function stepItems(dt) {
  const p = st.p;
  for (const it of st.items) {
    if (it.rise > 0) { const d = Math.min(it.rise, 40 * dt); it.y -= d; it.rise -= d; continue; }
    if (it.k === 'fire') { } else { it.vy = Math.min(it.vy + 1500 * dt, 700); const h = moveBody(it, dt, true); if (h.l || h.r) it.vx = (h.l ? 1 : -1) * 60; if (it.k === 'star' && h.d) it.vy = -480; }
    if (overlap(it, p)) { it.got = true; GK.sfx('powerup');
      if (it.k === 'grow') { if (st.size === 0) { st.size = 1; p.h = 46; } st.score += 1000; msg(C.items.grow.name + '！變大了'); }
      else if (it.k === 'fire') { st.size = 2; p.h = 46; st.score += 1000; msg(C.items.fire.name + '！按「火」射火球'); }
      else if (it.k === 'star') { p.star = 9; st.score += 1000; msg(C.items.star.name + '！'); } }
    if (it.y > ROWS * T + 40) it.got = true;
  }
  st.items = st.items.filter(function (i) { return !i.got; });
  for (const c of st.coinsE) { if (!c.got && Math.abs(c.x - p.x) < (c.big ? 24 : 18) && c.y > p.y - p.h - 12 && c.y < p.y + 8) { c.got = true; if (c.big) { st.got[c.id] = true; st.score += 2000; GK.sfx('levelup'); msg(C.items.bigcoin.name + ' ' + Object.keys(st.got).length + '/3'); } else { addCoin(); GK.sfx('coin'); } } }
}
function stepHazards(dt) {
  const p = st.p;
  for (const b of st.bars) { b.a += b.sp * dt; if (Math.abs(b.x - p.x) > 200) continue; for (let i = 1; i <= b.len; i++) { const fx = b.x + Math.cos(b.a) * i * 14, fy = b.y + Math.sin(b.a) * i * 14; if (Math.abs(fx - p.x) < 12 && fy > p.y - p.h && fy < p.y) { hurt(); break; } } }
  for (const c of st.cannons) { if (c.x < st.cam - 40 || c.x > st.cam + viewW() + 40) continue; c.cd -= dt; if (c.cd <= 0) { c.cd = 3.2 / (0.85 + DIFF * 0.15); const dir = p.x < c.x ? -1 : 1; st.shots.push({ bullet: true, x: c.x + dir * 20, y: c.y, vx: dir * 150, vy: 0, t: 0 }); GK.sfx('explode'); } }
  for (const s of st.shots) {
    s.t += dt;
    if (s.mine) { s.vy = Math.min(s.vy + 1400 * dt, 500); s.x += s.vx * dt; s.y += s.vy * dt; if (solid(tileAt(s.x, s.y + 6))) { s.y = Math.floor((s.y + 6) / T) * T - 6; s.vy = -280; } if (solid(tileAt(s.x + Math.sign(s.vx) * 6, s.y))) s.dead = true;
      for (const f of st.foes) if (f.alive && Math.abs(f.x - s.x) < 18 && s.y > f.y - f.h - 4 && s.y < f.y + 4) { killFoe(f, true); s.dead = true; break; }
      if (st.boss && st.boss.alive && Math.abs(st.boss.x - s.x) < 34 && Math.abs(st.boss.y - 30 - s.y) < 34) { s.dead = true; bossHit(0.25); }
      if (s.t > 2) s.dead = true; }
    else { s.x += s.vx * dt; s.y += s.vy * dt; if (s.boss) s.vy += 0; const r = s.bullet ? 12 : 10; if (Math.abs(s.x - p.x) < r + 8 && s.y > p.y - p.h - 4 && s.y < p.y + 4) { if (s.bullet && p.vy > 60 && p.y < s.y) { s.dead = true; p.vy = -420; st.score += 200; GK.sfx('hit'); } else if (p.star > 0) s.dead = true; else { hurt(); s.dead = true; } } if (s.t > 8) s.dead = true; }
  }
  st.shots = st.shots.filter(function (s) { return !s.dead; });
}
// ================= 魔王 =================
function stepBoss(dt) {
  const b = st.boss, p = st.p; if (!b.alive) { b.vy += 1500 * dt; b.y += b.vy * dt; if (st.bossWin) { st.bossWin += dt; if (st.bossWin > 2.4 && !st.done) { st.done = true; st.flag = { t: 0, h: p.y, bonus: 10000, boss: true }; } } return; }
  if (!b.intro) return;
  b.t += dt; if (b.inv > 0) b.inv -= dt; b.face = p.x < b.x ? -1 : 1;
  b.vy = Math.min(b.vy + 1500 * dt, 700); const h = moveBody(b, dt, false); if (h.l || h.r) b.vx = -b.vx;
  b.cd -= dt;
  if (b.cd <= 0 && h.d) {
    const r = Math.random(), anger = 4 - b.hp;
    if (r < 0.45) { b.vy = -640 - anger * 40; b.vx = GK.clamp((p.x - b.x) * 0.9, -260, 260); b.cd = 1.4 - anger * 0.15; }
    else { for (let k = 0; k < 1 + anger; k++) st.shots.push({ boss: true, x: b.x + b.face * 30, y: b.y - 36 + k * 4, vx: b.face * (190 + k * 30), vy: (k - anger / 2) * 25, t: 0 }); GK.sfx('explode'); b.cd = 1.6 - anger * 0.2; }
  }
  if (h.d) b.vx *= Math.pow(0.02, dt);
  // 踩頭
  if (Math.abs(p.x - b.x) < (b.w + p.w) / 2 && p.y > b.y - b.h - 6 && p.y - p.h < b.y) {
    if (p.vy > 60 && p.y < b.y - b.h + 20 && b.inv <= 0) { p.vy = -560; bossHit(1); }
    else if (b.inv <= 0 || p.star <= 0) hurt();
  }
}
function bossHit(n) { const b = st.boss; if (b.inv > 0 && n >= 1) return; b.hp -= n; b.inv = n >= 1 ? 1.2 : 0.1; GK.sfx('explode'); GK.shake(8, 0.3); if (b.hp <= 0) { b.alive = false; b.vy = -500; st.bossWin = 0.01; st.score += 20000; GK.sfx('win'); msg('打倒了' + C.boss.name + '！'); } }
function stepGoal(dt) {
  const p = st.p, F = st.flag; F.t += dt;
  if (!F.boss) { if (F.t < 1) { p.y = Math.min(12 * T, F.h + (12 * T - F.h) * F.t); } else if (F.t < 3) { p.x += 110 * dt; p.walk += dt * 8; p.face = 1; } }
  if (F.t > 1 && !F.counted) { F.counted = true; st.score += F.bonus + Math.floor(st.time) * 50; }
  if (F.t > 3.2 && !st.cleared) { st.cleared = true; const k = st.li; save.open = Math.max(save.open, Math.min(LEVELS.length, k + 2)); const s0 = save.stars[k] || {}; for (const id in st.got) s0[id] = 1; save.stars[k] = s0; save.best[k] = Math.max(save.best[k] || 0, st.score); persist(); }
}
API.step = step;

// ================= 畫圖 =================
let Z = 1, VH = ROWS * T, CTRL = 0;
function layout() { const W = GK.W, H = GK.H, land = W > H; CTRL = land ? 0 : Math.max(170, H * 0.22); Z = (H - CTRL) / VH; st.vw = W / Z; }
function sx(x) { return (x - st.cam) * Z; } function sy(y) { return y * Z; }
function drawBack(c) {
  const th = st.th, W = GK.W, H = VH * Z, g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, th.sky[0]); g.addColorStop(1, th.sky[1]); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const par = function (f, col, amp, base, step) { c.fillStyle = col; c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W + step; x += step) { const wx = (x / Z + st.cam * f); c.lineTo(x, (base - Math.abs(Math.sin(wx * 0.006) * amp) - Math.sin(wx * 0.017) * amp * 0.3) * Z); } c.lineTo(W, H); c.fill(); };
  if (th.cave) { c.fillStyle = 'rgba(255,255,255,.04)'; for (let i = 0; i < 30; i++) { const x = ((i * 137 - st.cam * 0.3) % (W / Z + 200) + W / Z + 200) % (W / Z + 200) * Z, y = (i * 53 % 300 + 60) * Z; c.fillRect(x, y, 3 * Z, 3 * Z); } par(0.3, th.far, 60, 380, 20); }
  else if (th.castle) { for (let i = 0; i < 8; i++) { const x = ((i * 230 - st.cam * 0.25) % 1840 + 1840) % 1840 - 200; c.fillStyle = th.far; c.fillRect(x * Z, 140 * Z, 120 * Z, H); for (let k = 0; k < 4; k++) c.fillRect((x + k * 32) * Z, 124 * Z, 18 * Z, 16 * Z); c.fillStyle = 'rgba(255,140,60,.5)'; c.fillRect((x + 50) * Z, 190 * Z, 16 * Z, 26 * Z); } const lg = c.createLinearGradient(0, H * 0.7, 0, H); lg.addColorStop(0, 'rgba(255,80,20,0)'); lg.addColorStop(1, 'rgba(255,80,20,.35)'); c.fillStyle = lg; c.fillRect(0, H * 0.7, W, H * 0.3); }
  else { if (th.sky2) { c.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 6; i++) { const x = ((i * 260 - st.cam * 0.2) % 1560 + 1560) % 1560 - 100; c.beginPath(); c.ellipse(x * Z, (80 + i * 47 % 200) * Z, 70 * Z, 22 * Z, 0, 0, TAU); c.fill(); } }
    else { c.fillStyle = '#fff8d0'; c.beginPath(); c.arc(W * 0.8, 70 * Z, 26 * Z, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.9)'; for (let i = 0; i < 5; i++) { const x = ((i * 300 - st.cam * 0.15) % 1500 + 1500) % 1500 - 100; c.beginPath(); c.ellipse(x * Z, (60 + i * 37 % 90) * Z, 40 * Z, 14 * Z, 0, 0, TAU); c.ellipse((x + 30) * Z, (54 + i * 37 % 90) * Z, 30 * Z, 14 * Z, 0, 0, TAU); c.fill(); } }
    par(0.25, th.far, 90, 380, 16); par(0.5, th.near, 50, 410, 12); }
}
function drawTiles(c) {
  const th = st.th, x0 = Math.max(0, Math.floor(st.cam / T)), x1 = Math.min(st.cols - 1, Math.ceil((st.cam + viewW()) / T)), s = T * Z;
  for (let y = 0; y < ROWS; y++) for (let x = x0; x <= x1; x++) {
    const ch = st.grid[y][x]; if (ch === ' ') continue; let X = sx(x * T), Y = sy(y * T);
    const bp = st.bumps.find(function (b) { return b.x === x && b.y === y; }); if (bp) Y -= Math.sin(bp.t / 0.2 * Math.PI) * 8 * Z;
    if (ch === '#') { const topOpen = y === 0 || st.grid[y - 1][x] === ' ' || st.grid[y - 1][x] === '-'; c.fillStyle = th.ground; c.fillRect(X, Y, s + 1, s + 1); c.fillStyle = 'rgba(0,0,0,.12)'; if ((x + y) % 2) c.fillRect(X + s * 0.2, Y + s * 0.5, s * 0.2, s * 0.15); if (topOpen) { c.fillStyle = th.top; c.fillRect(X, Y, s + 1, s * 0.3); if (!th.castle && !th.cave) { c.fillStyle = GK.shade(th.top, 0.15); for (let k = 0; k < 4; k++) c.fillRect(X + k * s / 4, Y + s * 0.28, s / 8, s * 0.1); } } }
    else if (ch === '=') { c.fillStyle = th.hard; c.fillRect(X, Y, s + 1, s + 1); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(X, Y, s, 3 * Z); c.fillRect(X, Y, 3 * Z, s); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(X, Y + s - 3 * Z, s, 3 * Z); c.fillRect(X + s - 3 * Z, Y, 3 * Z, s); }
    else if (ch === 'B') { c.fillStyle = th.brick; c.fillRect(X, Y, s + 1, s + 1); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(X, Y + s / 2 - Z, s, 2 * Z); c.fillRect(X + s / 2 - Z, Y, 2 * Z, s / 2); c.fillRect(X + s / 4, Y + s / 2, 2 * Z, s / 2); c.fillRect(X + s * 0.75, Y + s / 2, 2 * Z, s / 2); c.fillRect(X, Y + s - 2 * Z, s, 2 * Z); }
    else if (ch === '?' || ch === 'M' || ch === 'S') { const pulse = 0.85 + Math.sin(st.t * 5) * 0.15; c.fillStyle = '#e8a020'; c.fillRect(X, Y, s, s); c.fillStyle = '#ffd04a'; c.fillRect(X + 2 * Z, Y + 2 * Z, s - 4 * Z, s - 4 * Z); c.fillStyle = 'rgba(120,60,0,' + pulse + ')'; c.font = '900 ' + Math.round(s * 0.7) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', X + s / 2, Y + s / 2 + Z); c.fillStyle = '#a86010'; for (const q of [[3, 3], [s / Z - 5, 3], [3, s / Z - 5], [s / Z - 5, s / Z - 5]]) c.fillRect(X + q[0] * Z, Y + q[1] * Z, 2 * Z, 2 * Z); }
    else if (ch === '!') { c.fillStyle = '#8a6a4a'; c.fillRect(X, Y, s, s); c.fillStyle = '#6a4a2a'; c.fillRect(X + 2 * Z, Y + 2 * Z, s - 4 * Z, s - 4 * Z); }
    else if (ch === '-') { c.fillStyle = th.castle ? '#7a6a5a' : th.sky2 ? '#ffffff' : '#c89a5a'; c.fillRect(X, Y, s + 1, 9 * Z); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(X, Y + 7 * Z, s + 1, 2 * Z); }
    else if (ch === '^') { c.fillStyle = '#c8ccd4'; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(X + k * s / 4, Y + s); c.lineTo(X + k * s / 4 + s / 8, Y + s * 0.35); c.lineTo(X + (k + 1) * s / 4, Y + s); c.fill(); } }
    else if (ch === 'L') { const top = y === 0 || st.grid[y - 1][x] !== 'L'; c.fillStyle = '#e8501a'; c.fillRect(X, Y, s + 1, s + 1); if (top) { c.fillStyle = '#ffb030'; for (let k = 0; k < 4; k++) { const hh = (Math.sin(st.t * 4 + x + k) + 1) * 3 * Z; c.fillRect(X + k * s / 4, Y - hh, s / 4 + 1, hh + 4 * Z); } } }
    else if (ch === 'T') { c.fillStyle = '#e83a3a'; c.fillRect(X + 3 * Z, Y + s * 0.5, s - 6 * Z, s * 0.18); c.fillStyle = '#c8ccd4'; for (let k = 0; k < 3; k++) c.fillRect(X + 6 * Z, Y + s * 0.68 + k * s * 0.1, s - 12 * Z, 2 * Z); c.fillStyle = '#5a5a6a'; c.fillRect(X + 2 * Z, Y + s - 4 * Z, s - 4 * Z, 4 * Z); }
    else if (ch === 'c') { c.fillStyle = '#2a2a32'; c.fillRect(X + 2 * Z, Y + 2 * Z, s - 4 * Z, s - 4 * Z); c.fillStyle = '#4a4a56'; c.beginPath(); c.arc(X + s / 2, Y + s / 2, s * 0.3, 0, TAU); c.fill(); c.fillStyle = '#e8e8e8'; c.beginPath(); c.arc(X + s / 2, Y + s / 2, s * 0.12, 0, TAU); c.fill(); }
  }
  // 中間旗、終點
  if (st.B.checkX) { const X = sx(st.B.checkX + 16), Y = sy(12 * T); c.fillStyle = '#8a8a9a'; c.fillRect(X - Z, Y - 60 * Z, 3 * Z, 60 * Z); c.fillStyle = st.checkpoint ? '#4ad04a' : '#c8c8c8'; c.beginPath(); c.moveTo(X + 2 * Z, Y - 60 * Z); c.lineTo(X + 24 * Z, Y - 52 * Z); c.lineTo(X + 2 * Z, Y - 44 * Z); c.fill(); }
  if (st.B.goalX != null) { const X = sx(st.B.goalX + 16), base = sy(12 * T); c.fillStyle = '#5ab04a'; c.fillRect(X - 3 * Z, sy(2 * T), 6 * Z, base - sy(2 * T)); c.fillStyle = '#ffd04a'; c.beginPath(); c.arc(X, sy(2 * T), 7 * Z, 0, TAU); c.fill(); const fy = st.flag ? Math.min(base - 30 * Z, sy(2 * T + 10) + st.flag.t * (base - sy(2 * T)) ) : sy(2 * T + 10); c.fillStyle = '#e83a3a'; c.beginPath(); c.moveTo(X, fy); c.lineTo(X - 30 * Z, fy + 12 * Z); c.lineTo(X, fy + 24 * Z); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(X - 12 * Z, fy + 12 * Z, 4 * Z, 0, TAU); c.fill();
    const hx = sx(st.B.goalX + 4 * T); c.fillStyle = st.th.castle ? '#4a4040' : '#c8a070'; c.fillRect(hx, base - 80 * Z, 96 * Z, 80 * Z); for (let k = 0; k < 4; k++) c.fillRect(hx + k * 28 * Z, base - 96 * Z, 16 * Z, 16 * Z); c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(hx + 48 * Z, base - 24 * Z, 16 * Z, Math.PI, 0); c.fillRect(hx + 32 * Z, base - 24 * Z, 32 * Z, 24 * Z); c.fill(); }
}
function drawHero(c) {
  const p = st.p; if (p.inv > 0 && Math.floor(st.t * 20) % 2) return;
  const big = st.size > 0, s = big ? 1.55 : 1, X = sx(p.x), Y = sy(p.y);
  c.save(); c.translate(X, Y); c.scale(Z * p.face * s, Z * s);
  if (p.dead) { c.rotate(0); }
  const air = !p.ground && !p.dead, run = Math.sin(p.walk * 3), star = p.star > 0;
  const shirt = star ? ['#ff5a5a', '#ffd04a', '#5ad0ff', '#c05aff'][Math.floor(st.t * 12) % 4] : st.size === 2 ? '#ffffff' : '#f08a2a', pants = st.size === 2 ? '#e83a3a' : '#3a5ab0';
  // 腳
  c.fillStyle = '#5a3a1a'; if (air) { c.fillRect(-7, -6, 6, 6); c.fillRect(2, -9, 6, 6); } else { c.fillRect(-7 + run * 3, -5, 6, 5); c.fillRect(1 - run * 3, -5, 6, 5); }
  c.fillStyle = pants; c.fillRect(-7, -11, 14, 7);
  c.fillStyle = shirt; GK_rr(c, -7, -19, 14, 10, 3);
  // 手
  c.fillStyle = '#f4c89a'; if (air) c.fillRect(6, -24, 4, 7); else c.fillRect(5 - run * 2, -16, 4, 5);
  // 頭
  c.fillStyle = '#f4c89a'; c.beginPath(); c.arc(1, -25, 7, 0, TAU); c.fill();
  c.fillStyle = '#e8a020'; c.beginPath(); c.arc(0, -27, 7.5, Math.PI * 1.05, Math.PI * 1.95); c.fill(); c.beginPath(); c.moveTo(-5, -32); c.lineTo(-3, -37); c.lineTo(0, -32); c.moveTo(1, -33); c.lineTo(4, -37); c.lineTo(5, -31); c.fill();
  c.fillStyle = '#1a1a22'; c.fillRect(3, -26, 2, 3); c.fillStyle = '#e86a5a'; c.fillRect(4, -22, 3, 1.2);
  c.restore();
}
function GK_rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fill(); }
function drawFoe(c, f) {
  const X = sx(f.x), Y = sy(f.y); if (X < -60 || X > GK.W + 60) return;
  c.save(); c.translate(X, Y); c.scale(Z * (f.vx > 0 ? -1 : 1), Z * (f.flip ? -1 : 1)); if (f.flip) c.translate(0, 24);
  const step = Math.sin(st.t * 10 + f.ph) > 0;
  if (f.t === 'walker') { c.fillStyle = '#5a3a1a'; c.fillRect(-9, -4, 7, 4); c.fillRect(2, -4, 7, 4); if (step) c.translate(0, -1); c.fillStyle = '#b87a3a'; c.beginPath(); c.ellipse(0, -12, 12, 10, 0, 0, TAU); c.fill(); c.fillStyle = '#7a4a1a'; c.beginPath(); c.ellipse(0, -18, 13, 7, 0, Math.PI, 0); c.fill(); c.fillRect(-1, -26, 2, 4); c.fillStyle = '#fff'; c.fillRect(-7, -14, 5, 5); c.fillRect(1, -14, 5, 5); c.fillStyle = '#1a1a1a'; c.fillRect(-6, -13, 2.5, 3); c.fillRect(2, -13, 2.5, 3); }
  else if (f.t === 'roller') { if (f.shell) { c.fillStyle = '#8a7a9a'; c.beginPath(); c.arc(0, -10, 11, 0, TAU); c.fill(); c.strokeStyle = '#5a4a6a'; c.lineWidth = 2; for (let k = -1; k <= 1; k++) { c.beginPath(); c.arc(0, -10, 11, -1.2 + k * 0.6 + (f.shell === 2 ? st.t * 20 : 0), -0.8 + k * 0.6 + (f.shell === 2 ? st.t * 20 : 0)); c.stroke(); } }
    else { c.fillStyle = '#5a4a3a'; c.fillRect(-9, -4, 5, 4); c.fillRect(4, -4, 5, 4); c.fillStyle = '#8a7a9a'; c.beginPath(); c.ellipse(2, -11, 13, 9, 0, Math.PI, 0); c.fill(); c.fillRect(-11, -11, 26, 6); c.strokeStyle = '#5a4a6a'; c.lineWidth = 1.5; for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(-6 + k * 7, -19); c.lineTo(-6 + k * 7, -6); c.stroke(); } c.fillStyle = '#d8b8a0'; c.beginPath(); c.ellipse(-12, -9, 5, 4, 0, 0, TAU); c.fill(); c.fillStyle = '#1a1a1a'; c.fillRect(-14, -11, 2, 2); } }
  else if (f.t === 'spiky') { c.fillStyle = '#5a3a2a'; for (let k = 0; k < 7; k++) { const a = Math.PI + k / 6 * Math.PI; c.beginPath(); c.moveTo(Math.cos(a) * 8, -8 + Math.sin(a) * 8); c.lineTo(Math.cos(a) * 16, -8 + Math.sin(a) * 15); c.lineTo(Math.cos(a + 0.3) * 8, -8 + Math.sin(a + 0.3) * 8); c.fill(); } c.fillStyle = '#8a5a3a'; c.beginPath(); c.ellipse(0, -8, 12, 8, 0, 0, TAU); c.fill(); c.fillStyle = '#e8c8a0'; c.beginPath(); c.ellipse(-9, -6, 5, 4, 0, 0, TAU); c.fill(); c.fillStyle = '#1a1a1a'; c.fillRect(-11, -8, 2, 2); c.fillRect(-14, -6, 2, 2); }
  else if (f.t === 'bird') { c.fillStyle = '#3a8ad8'; c.beginPath(); c.ellipse(0, -12, 11, 8, 0, 0, TAU); c.fill(); c.fillStyle = '#5ab0ff'; const wy = Math.sin(st.t * 16 + f.ph) * 7; c.beginPath(); c.moveTo(-2, -14); c.lineTo(8, -20 - wy); c.lineTo(10, -12); c.fill(); c.fillStyle = '#ffb030'; c.beginPath(); c.moveTo(-10, -13); c.lineTo(-16, -11); c.lineTo(-10, -9); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(-5, -15, 3, 0, TAU); c.fill(); c.fillStyle = '#1a1a1a'; c.fillRect(-6, -16, 2, 2); }
  else if (f.t === 'plant') { c.scale(f.vx > 0 ? -1 : 1, 1); c.save(); c.beginPath(); c.rect(-20, -60, 40, 60 - 0); c.clip(); const by = f.y - f.base; c.translate(0, 0); c.fillStyle = '#3a9a3a'; c.fillRect(-2, -30, 4, 30); c.fillStyle = '#e83a5a'; c.beginPath(); c.arc(0, -36, 12, 0, TAU); c.fill(); c.fillStyle = '#fff'; for (let k = 0; k < 5; k++) c.fillRect(-9 + k * 4, -38 + (step ? 1 : 3), 2, 4); c.fillStyle = '#7a1a2a'; c.fillRect(-10, -37 + (step ? 0 : 2), 20, 2); c.restore(); }
  c.restore();
}
function drawPot(c, f) { const X = sx(f.x), Y = sy(f.base); c.fillStyle = '#c86a3a'; c.beginPath(); c.moveTo(X - 15 * Z, Y - T * Z); c.lineTo(X + 15 * Z, Y - T * Z); c.lineTo(X + 12 * Z, Y); c.lineTo(X - 12 * Z, Y); c.fill(); c.fillStyle = '#a84a2a'; c.fillRect(X - 16 * Z, Y - T * Z, 32 * Z, 6 * Z); }
function drawWorld(c) {
  drawBack(c);
  // 食人花在花盆後面
  for (const f of st.foes) if (f.t === 'plant' && f.alive) drawFoe(c, f);
  drawTiles(c);
  for (const f of st.foes) if (f.t === 'plant') drawPot(c, f);
  for (const m of st.plats) { const X = sx(m.x), Y = sy(m.y); c.fillStyle = st.th.castle ? '#8a7a6a' : '#c89a5a'; c.fillRect(X, Y, m.w * Z, m.h * Z); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(X, Y + (m.h - 3) * Z, m.w * Z, 3 * Z); c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(X, Y, m.w * Z, 2 * Z); }
  for (const cn of st.coinsE) { if (cn.got) continue; const X = sx(cn.x), Y = sy(cn.y) + Math.sin(st.t * 3 + cn.x) * 2 * Z; if (X < -30 || X > GK.W + 30) continue; if (cn.big) { c.fillStyle = '#ffd04a'; star5(c, X, Y, 14 * Z, 6 * Z); c.fillStyle = '#fff4b0'; star5(c, X - 2 * Z, Y - 2 * Z, 6 * Z, 2.5 * Z); } else { const w = Math.abs(Math.cos(st.t * 4 + cn.x * 0.1)); c.fillStyle = '#e8a020'; c.beginPath(); c.ellipse(X, Y, 7 * Z * Math.max(0.2, w), 10 * Z, 0, 0, TAU); c.fill(); c.fillStyle = '#ffe070'; c.beginPath(); c.ellipse(X, Y, 4.5 * Z * Math.max(0.15, w), 7 * Z, 0, 0, TAU); c.fill(); } }
  for (const it of st.items) { const X = sx(it.x), Y = sy(it.y); c.save(); c.translate(X, Y); c.scale(Z, Z);
    if (it.k === 'grow') { c.fillStyle = '#5ac04a'; c.fillRect(-1, -24, 2, 5); c.beginPath(); c.ellipse(4, -22, 5, 3, 0.4, 0, TAU); c.fill(); c.fillStyle = '#e83a5a'; c.beginPath(); c.arc(0, -10, 10, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.6)'; c.beginPath(); c.arc(-4, -14, 3, 0, TAU); c.fill(); }
    else if (it.k === 'fire') { c.fillStyle = '#3a9a3a'; c.fillRect(-1.5, -10, 3, 10); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + st.t * 2; c.fillStyle = k % 2 ? '#ff6a2a' : '#ffd04a'; c.beginPath(); c.arc(Math.cos(a) * 6, -16 + Math.sin(a) * 6, 5, 0, TAU); c.fill(); } c.fillStyle = '#fff'; c.beginPath(); c.arc(0, -16, 4, 0, TAU); c.fill(); }
    else if (it.k === 'star') { c.fillStyle = ['#ffd04a', '#ff8a4a', '#fff'][Math.floor(st.t * 10) % 3]; star5(c, 0, -11, 12, 5); c.fillStyle = '#1a1a1a'; c.fillRect(-4, -13, 2, 4); c.fillRect(2, -13, 2, 4); }
    c.restore(); }
  for (const f of st.foes) if (f.t !== 'plant') drawFoe(c, f);
  // 火焰棒
  for (const b of st.bars) { for (let i = 0; i <= b.len; i++) { const fx = sx(b.x + Math.cos(b.a) * i * 14), fy = sy(b.y + Math.sin(b.a) * i * 14); const g = c.createRadialGradient(fx, fy, 1, fx, fy, 9 * Z); g.addColorStop(0, '#fff6c0'); g.addColorStop(0.5, '#ff8a20'); g.addColorStop(1, 'rgba(255,60,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(fx, fy, 9 * Z, 0, TAU); c.fill(); } }
  for (const s of st.shots) { const X = sx(s.x), Y = sy(s.y); if (s.mine || s.boss) { const g = c.createRadialGradient(X, Y, 1, X, Y, (s.boss ? 12 : 7) * Z); g.addColorStop(0, '#fff6c0'); g.addColorStop(0.5, s.boss ? '#ff4a2a' : '#ff9a2a'); g.addColorStop(1, 'rgba(255,60,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(X, Y, (s.boss ? 12 : 7) * Z, 0, TAU); c.fill(); } else { c.fillStyle = '#1a1a22'; c.beginPath(); c.ellipse(X, Y, 13 * Z, 10 * Z, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(X + Math.sign(s.vx) * -4 * Z, Y - 2 * Z, 3 * Z, 0, TAU); c.fill(); c.fillStyle = '#4a4a56'; c.fillRect(X - Math.sign(s.vx) * 14 * Z - 3 * Z, Y - 8 * Z, 6 * Z, 16 * Z); } }
  if (st.boss) drawBoss(c);
  drawHero(c);
  for (const f of st.fx) { const X = sx(f.x), Y = sy(f.y);
    if (f.k === 'brick') { c.fillStyle = st.th.brick; c.fillRect(X - 5 * Z, Y - 5 * Z, 10 * Z, 10 * Z); }
    else if (f.k === 'coinpop') { const y2 = Y - Math.sin(Math.min(1, f.t / 0.5) * Math.PI) * 50 * Z; c.fillStyle = '#ffd04a'; c.beginPath(); c.ellipse(X, y2, 6 * Z, 9 * Z, 0, 0, TAU); c.fill(); }
    else if (f.k === 'pts') { c.globalAlpha = 1 - f.t / 0.7; GK.text(f.s, X, Y - f.t * 40, { size: 12 }); c.globalAlpha = 1; }
    else if (f.k === 'squash') { c.fillStyle = f.ft === 'bird' ? '#3a8ad8' : '#b87a3a'; c.beginPath(); c.ellipse(X, Y - 3 * Z, 13 * Z, 4 * Z, 0, 0, TAU); c.fill(); } }
}
function star5(c, x, y, R, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); }
function drawBoss(c) {
  const b = st.boss, X = sx(b.x), Y = sy(b.y); if (b.inv > 0 && Math.floor(st.t * 16) % 2 && b.alive) return;
  c.save(); c.translate(X, Y); c.scale(Z * -b.face, Z);
  const fl = Math.sin(st.t * 6) * 8;
  c.fillStyle = '#4a2a7a'; c.beginPath(); c.moveTo(14, -40); c.lineTo(54, -74 + fl); c.lineTo(50, -50 + fl); c.lineTo(60, -44 + fl); c.lineTo(20, -24); c.closePath(); c.fill();
  c.strokeStyle = '#6a3aa0'; c.lineWidth = 8; c.lineCap = 'round'; c.beginPath(); c.moveTo(22, -14); c.quadraticCurveTo(48, -6, 52, -22); c.stroke();
  c.fillStyle = '#6a3aa0'; c.beginPath(); c.ellipse(0, -28, 24, 26, 0, 0, TAU); c.fill(); c.fillStyle = '#e8b84a'; c.beginPath(); c.ellipse(-6, -22, 12, 18, 0, 0, TAU); c.fill();
  c.strokeStyle = '#c8902a'; c.lineWidth = 1.5; for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(-15, -34 + k * 8); c.lineTo(3, -34 + k * 8); c.stroke(); }
  c.strokeStyle = '#6a3aa0'; c.lineWidth = 12; c.beginPath(); c.moveTo(-6, -46); c.lineTo(-16, -62); c.stroke();
  c.fillStyle = '#6a3aa0'; c.beginPath(); c.ellipse(-24, -66, 16, 11, -0.2, 0, TAU); c.fill(); c.fillStyle = '#8a5ac0'; c.beginPath(); c.ellipse(-34, -62, 9, 6, 0, 0, TAU); c.fill();
  c.fillStyle = '#ffe040'; c.beginPath(); c.arc(-26, -70, 4, 0, TAU); c.fill(); c.fillStyle = '#1a1a1a'; c.fillRect(-27, -72, 2, 5);
  c.fillStyle = '#d8d0f0'; c.beginPath(); c.moveTo(-16, -74); c.quadraticCurveTo(-8, -88, -2, -84); c.quadraticCurveTo(-8, -80, -12, -72); c.fill();
  c.fillStyle = '#4a2a7a'; c.fillRect(-16, -6, 10, 6); c.fillRect(6, -6, 10, 6);
  c.restore();
  if (b.intro && b.alive) { const W = GK.W; for (let i = 0; i < 3; i++) { c.fillStyle = i < b.hp ? '#ff4a5a' : 'rgba(255,255,255,.2)'; c.beginPath(); c.arc(W / 2 - 24 + i * 24, 64, 8, 0, TAU); c.fill(); } GK.text(C.boss.name, W / 2, 46, { size: 12, color: '#ffc0c0' }); }
}
function hud(c) {
  const W = GK.W;
  GK.text('×' + st.lives, 34, 18, { size: 14, align: 'left' }); c.save(); c.translate(20, 32); c.scale(0.55, 0.55); c.fillStyle = '#f4c89a'; c.beginPath(); c.arc(0, -25, 7, 0, TAU); c.fill(); c.fillStyle = '#e8a020'; c.beginPath(); c.arc(0, -27, 7.5, Math.PI * 1.05, Math.PI * 1.95); c.fill(); c.restore();
  c.fillStyle = '#ffd04a'; c.beginPath(); c.ellipse(84, 18, 5, 7, 0, 0, TAU); c.fill(); GK.text('×' + st.coins, 94, 18, { size: 14, align: 'left' });
  for (let i = 0; i < 3; i++) { c.fillStyle = st.got[i] ? '#ffd04a' : 'rgba(255,255,255,.25)'; star5(c, 150 + i * 18, 18, 8, 3.5); }
  GK.text(String(st.score).padStart(7, '0'), W - 130, 18, { size: 13 });
  GK.text('⏱ ' + Math.ceil(st.time), W - 130, 36, { size: 12, color: st.time < 60 ? '#ff8a7a' : '#fff' });
  if (st.intro > 0) { c.globalAlpha = Math.min(1, st.intro); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, VH * Z * 0.35, W, 70); GK.text('WORLD ' + st.L.name, W / 2, VH * Z * 0.35 + 22, { size: 14, color: '#ffe070' }); GK.text(C.worlds[st.L.w].name, W / 2, VH * Z * 0.35 + 48, { size: 22 }); c.globalAlpha = 1; }
  if (st.msgT > 0) { c.globalAlpha = Math.min(1, st.msgT * 2); GK.text(st.msg, W / 2, VH * Z * 0.22, { size: 16, color: '#ffe9a8' }); c.globalAlpha = 1; }
  if (st.done && st.flag && st.flag.t > 1) GK.text('過關！+' + st.flag.bonus, W / 2, VH * Z * 0.3, { size: 22, color: '#ffe070' });
}
// ================= 場景 =================
let bL, bR, bJ, bF;
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '◀ ▶ 左右走，按住越跑越快', '⤒ 跳：按久一點跳更高；踩敵人頭頂打倒他', '🔥 吃到火焰花之後，按「火」射火球', '⭐ 每關有三枚星星幣藏在各處'].filter(Boolean), buttons: [{ text: save.open > 1 ? '繼續冒險' : '開始冒險', onClick() { GK.go('levels'); } }] }); },
  draw(c) { if (GK.img('bg')) GK.background('bg', ['#6ac8ff', '#c8eeff']); else { const g = c.createLinearGradient(0, 0, 0, GK.H); g.addColorStop(0, '#6ac8ff'); g.addColorStop(1, '#c8eeff'); c.fillStyle = g; c.fillRect(0, 0, GK.W, GK.H); c.fillStyle = '#5ac04a'; c.fillRect(0, GK.H * 0.8, GK.W, GK.H * 0.2); } }
});
GK.scene('levels', {
  enter() { GK.menu({ title: '選擇關卡', subtitle: '星星幣 ' + Object.values(save.stars).reduce(function (a, s) { return a + Object.keys(s).length; }, 0) + ' / ' + LEVELS.length * 3, buttons: LEVELS.map(function (L, i) { const open = i < save.open, n = Object.keys(save.stars[i] || {}).length; return { text: (open ? '' : '🔒 ') + L.name + '　' + C.worlds[L.w].name + (L.boss ? '（魔王）' : '') + '　' + '★'.repeat(n) + '☆'.repeat(3 - n), style: open ? '' : 'gray', onClick() { if (!open) { GK.toast('先過前一關', '#ff9c9c'); return; } GK.go('play', { li: i }); } }; }).concat([{ text: '返回', style: 'gray', onClick() { GK.go('title'); } }]) }); },
  draw(c) { c.fillStyle = '#2a4a6a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('play', { pausable: true,
  enter(arg) { arg = arg || { li: st ? st.li : 0 }; newLevel(arg.li || 0, arg.keep || null); bL = GK.vbutton('◀', 0.12, 0.9, 36, '#4a6a9a'); bR = GK.vbutton('▶', 0.34, 0.9, 36, '#4a6a9a'); bJ = GK.vbutton('跳', 0.86, 0.88, 42, '#e05a3a'); bF = GK.vbutton('火', 0.64, 0.92, 30, '#e0902a'); this.jumpWas = false; GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; layout(); dt = Math.min(dt, 1 / 30);
    const W = GK.W, H = GK.H, land = W > H;
    if (land) { bL.fx = 70 / W; bL.fy = 1 - 60 / H; bR.fx = 170 / W; bR.fy = 1 - 60 / H; bJ.fx = 1 - 70 / W; bJ.fy = 1 - 70 / H; bF.fx = 1 - 170 / W; bF.fy = 1 - 50 / H; }
    else { const cy = H - CTRL / 2; bL.fx = 56 / W; bL.fy = cy / H; bR.fx = 150 / W; bR.fy = cy / H; bJ.fx = 1 - 62 / W; bJ.fy = (cy - 8) / H; bF.fx = 1 - 160 / W; bF.fy = (cy + 26) / H; }
    const k = GK.keys, jump = bJ.down || !!k[' '] || !!k.ArrowUp || !!k.w;
    const inp = { mx: (bR.down || k.ArrowRight || k.d ? 1 : 0) - (bL.down || k.ArrowLeft || k.a ? 1 : 0), jump: jump, jumpPressed: jump && !this.jumpWas, fire: bF.down || !!k.x || !!k.f };
    this.jumpWas = jump;
    step(dt, inp);
    if (st.lost) { if (st.lives < 0) { GK.go('over'); return; } const keep = { lives: st.lives, coins: st.coins, score: st.score, size: 0, check: st.checkpoint ? st.li : -1 }; newLevel(st.li, keep); GK.music(true); }
    else if (st.cleared && st.flag.t > 3.6) { GK.go(st.L.boss ? 'ending' : 'clear', { keep: { lives: st.lives, coins: st.coins, score: st.score, size: st.size } }); }
  },
  draw(c) {
    if (!st) return; layout();
    c.save(); c.beginPath(); c.rect(0, 0, GK.W, VH * Z); c.clip(); drawWorld(c); c.restore();
    if (CTRL) { const g = c.createLinearGradient(0, VH * Z, 0, GK.H); g.addColorStop(0, '#1a2030'); g.addColorStop(1, '#0a0e18'); c.fillStyle = g; c.fillRect(0, VH * Z, GK.W, GK.H - VH * Z); c.fillStyle = '#3a4a6a'; c.fillRect(0, VH * Z, GK.W, 2); }
    hud(c);
  }
});
let lastKeep = null;
GK.scene('clear', {
  enter(arg) { lastKeep = arg && arg.keep; const n = Object.keys(st.got).length; GK.menu({ title: st.L.name + ' 過關！', subtitle: '分數 ' + st.score, lines: ['星星幣 ' + '★'.repeat(n) + '☆'.repeat(3 - n), '金幣 ' + st.coins + '　剩下 ' + st.lives + ' 條命'], buttons: [{ text: '下一關：' + LEVELS[st.li + 1].name, onClick() { GK.go('play', { li: st.li + 1, keep: lastKeep }); } }, { text: '選擇關卡', style: 'gray', onClick() { GK.go('levels'); } }] }); },
  draw(c) { c.fillStyle = '#2a4a6a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('ending', {
  enter() { GK.sfx('win'); GK.menu({ title: '冒險完成！', subtitle: '分數 ' + st.score, lines: [C.ending.text, '星星幣 ' + Object.values(save.stars).reduce(function (a, s) { return a + Object.keys(s).length; }, 0) + ' / ' + LEVELS.length * 3], buttons: [{ text: '選擇關卡', onClick() { GK.go('levels'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw(c) { c.fillStyle = '#4a2a5a'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); GK.menu({ title: 'GAME OVER', subtitle: st.L.name, lines: ['小提示：按住「跳」跳得比較高', '踩到穿山甲會縮成球，再碰一下就踢出去'], buttons: [{ text: '再試一次', onClick() { GK.go('play', { li: st.li }); } }, { text: '選擇關卡', style: 'gray', onClick() { GK.go('levels'); } }] }); },
  draw(c) { c.fillStyle = '#1a0a10'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
