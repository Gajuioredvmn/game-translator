/* 橫版動作（完整版，雙截龍風格）：四個關卡的街頭格鬥。三段連擊、跳踢、抓住摔、必殺技、撿武器（鐵管、小刀）、
 * 打破木箱找食物、五種敵人加四個魔王、分段鎖住畫面、連擊數和分數。人物和場景全部用程式畫。 */
(function () {
'use strict';
const C = GK.config({
  title: '熱血街頭', subtitle: '一路打到黑幫總部！', story: '黑龍幫綁走了你的妹妹。今晚，你要從街頭一路打進他們的總部。',
  player: { name: '阿龍', special: '旋風腿' },
  enemies: [
    { id: 'thug', name: '小混混', desc: '最普通的打手' },
    { id: 'knife', name: '刀疤仔', desc: '拿刀，動作很快' },
    { id: 'big', name: '大隻佬', desc: '會衝撞，抓不起來' },
    { id: 'whip', name: '鞭子姐', desc: '鞭子打得很遠' },
    { id: 'karate', name: '空手道', desc: '會跳踢，會格擋' }
  ],
  bosses: [
    { id: 'biker', name: '鐵鍊阿豹', say: '敢來我的地盤撒野？' },
    { id: 'master', name: '鐵掌師父', say: '年輕人，讓我看看你的功夫。' },
    { id: 'giant', name: '巨人阿山', say: '我一隻手就能把你捏扁！' },
    { id: 'don', name: '黑龍老大', say: '想救人？先問問我的手杖答不答應。' }
  ],
  stages: [{ name: '霓虹街頭' }, { name: '廢棄工廠' }, { name: '夕陽港口' }, { name: '黑龍總部' }],
  items: { food: { name: '烤雞' }, snack: { name: '漢堡' }, pipe: { name: '鐵管' }, knife: { name: '小刀' }, cash: { name: '錢袋' } },
  ending: { text: '黑龍幫垮了。你帶著妹妹，走進清晨的街道。' }
}, ['enemies', 'bosses', 'stages']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2, DEP = 120, G = 1500;
function rr(a, b) { return a + Math.random() * (b - a); }

// ================= 數值 =================
const FOE = {
  thug: { hp: 44, sp: 70, dmg: 7, reach: 38, cd: [1.0, 1.8], score: 100 },
  knife: { hp: 36, sp: 105, dmg: 11, reach: 42, cd: [0.8, 1.4], score: 150 },
  big: { hp: 130, sp: 55, dmg: 15, reach: 44, cd: [1.6, 2.4], noGrab: true, charge: true, score: 300, scale: 1.3 },
  whip: { hp: 52, sp: 75, dmg: 10, reach: 92, cd: [1.4, 2.2], score: 200 },
  karate: { hp: 66, sp: 90, dmg: 12, reach: 46, cd: [1.0, 1.6], block: 0.3, jumpkick: true, score: 250 },
  biker: { hp: 420, sp: 85, dmg: 14, reach: 78, cd: [1.0, 1.6], noGrab: true, charge: true, boss: true, score: 3000, scale: 1.25 },
  master: { hp: 520, sp: 110, dmg: 12, reach: 48, cd: [0.6, 1.1], block: 0.45, jumpkick: true, combo: 3, boss: true, score: 4000, scale: 1.1 },
  giant: { hp: 700, sp: 50, dmg: 22, reach: 56, cd: [1.4, 2.2], noGrab: true, stomp: true, boss: true, score: 5000, scale: 1.6 },
  don: { hp: 900, sp: 95, dmg: 16, reach: 64, cd: [0.8, 1.4], block: 0.3, knives: true, summon: true, combo: 2, boss: true, score: 8000, scale: 1.2 }
};
const FOE_IDS = ['thug', 'knife', 'big', 'whip', 'karate'], BOSS_IDS = ['biker', 'master', 'giant', 'don'];
function foeCfg(id) { const i = FOE_IDS.indexOf(id); return i >= 0 ? C.enemies[i] : C.bosses[BOSS_IDS.indexOf(id)]; }
// 關卡：每一段的敵人
const STAGES = [
  { th: 'street', waves: [['thug', 'thug'], ['thug', 'knife', 'thug'], ['knife', 'thug', 'whip'], ['thug', 'big', 'knife', 'thug']], boss: 'biker', props: 6 },
  { th: 'factory', waves: [['thug', 'knife', 'whip'], ['big', 'thug', 'knife'], ['karate', 'whip', 'thug', 'knife'], ['big', 'karate', 'knife', 'thug']], boss: 'master', props: 7 },
  { th: 'harbor', waves: [['karate', 'knife', 'thug', 'whip'], ['big', 'big', 'knife'], ['karate', 'karate', 'whip', 'thug'], ['big', 'whip', 'karate', 'knife', 'thug']], boss: 'giant', props: 7 },
  { th: 'hq', waves: [['karate', 'knife', 'whip', 'big'], ['big', 'karate', 'karate', 'knife'], ['whip', 'whip', 'big', 'karate', 'knife'], ['big', 'big', 'karate', 'karate', 'knife']], boss: 'don', props: 6 }
];
const SEG = 760;

// ================= 存檔 =================
let save = GK.load('brawler', null) || {}; if (!Array.isArray(save.clear)) save.clear = []; if (!save.best) save.best = 0;
function persist() { GK.save('brawler', save); }

// ================= 狀態 =================
let st = null;
function newPlayer() { return { x: 120, d: 70, z: 0, vz: 0, face: 1, hp: 100, max: 100, state: 'idle', t: 0, combo: 0, queued: false, inv: 2, meter: 0, weapon: null, wuse: 0, grab: null, hits: null, knee: 0, lives: 3, walk: 0 }; }
function startStage(i, keep) {
  const S = STAGES[i];
  st = { i: i, S: S, p: keep ? Object.assign(keep, { x: 120, d: 70, z: 0, vz: 0, state: 'idle', t: 0, inv: 2, grab: null }) : newPlayer(), foes: [], props: [], items: [], fx: [], knives: [], camX: 0, lockL: null, lockR: null,
    wave: 0, waveOn: false, go: 0, score: keep ? st.score : 0, combo: 0, comboT: 0, time: 0, len: SEG * (S.waves.length + 1) + 300, bossOn: false, bossIntro: 0, done: false, msg: '', msgT: 0, introT: 2.2 };
  for (let k = 0; k < S.props; k++) { const x = 380 + k * (st.len - 700) / S.props + rr(-60, 60); st.props.push({ x: x, d: rr(10, DEP - 10), hp: 1, kind: Math.random() < 0.5 ? 'crate' : 'barrel', broke: false }); }
}
const API = window.__br = { STAGES: STAGES, FOE: FOE, startStage: startStage, get st() { return st; }, get save() { return save; } };

// ================= 戰鬥邏輯 =================
function spawn(id, side) {
  const b = FOE[id], vw = viewW();
  const f = { id: id, b: b, x: side > 0 ? st.camX + vw + 40 + rr(0, 60) : st.camX - 40 - rr(0, 60), d: rr(8, DEP - 8), z: 0, vz: 0, vx: 0, face: side > 0 ? -1 : 1, hp: b.hp * DIFF * (1 + st.i * 0.15), max: 0, state: 'walk', t: 0, cd: rr(0.6, 1.6), hits: null, slot: Math.random() < 0.5 ? -1 : 1, walk: 0, hit: 0, combo: 0, think: 0 };
  f.max = f.hp; st.foes.push(f); return f;
}
function viewW() { return GK.W / scale(); }
function hitbox(att, reach, dd) { return function (o) { if (o.state === 'dead' || o === att) return false; const dx = (o.x - att.x) * att.face; return dx > -10 && dx < reach && Math.abs(o.d - att.d) < (dd || 16) && Math.abs(o.z - att.z) < 50; }; }
function hurtFoe(f, dmg, kind, dir) {
  if (f.state === 'dead' || f.state === 'down' || (f.inv || 0) > 0) return false;
  if (f.b.block && f.state !== 'hurt' && f.state !== 'atk' && f.face === -dir && Math.random() < f.b.block && kind !== 'throw') { fx('block', f.x, f.d, 70); f.state = 'block'; f.t = 0.3; GK.sfx('click'); return false; }
  f.hp -= dmg; f.hit = 0.12; st.combo++; st.comboT = 1.6; st.score += Math.round(dmg * 10); st.p.meter = Math.min(100, st.p.meter + 7);
  fx('hit', f.x - dir * 6, f.d, 60 * (f.b.scale || 1)); GK.sfx('hit'); GK.shake(kind === 'heavy' || kind === 'throw' ? 7 : 3, 0.12);
  if (st.boss === f) st.bossShow = 3;
  if (f.hp <= 0 || kind === 'heavy' || kind === 'throw') {
    if (f.state === 'grabbed' && st.p.grab === f) st.p.grab = null;
    if (f.b.boss && f.hp > 0 && kind !== 'throw' && Math.random() < 0.5) { f.state = 'hurt'; f.t = 0.35; return true; }
    f.state = 'down'; f.t = f.hp <= 0 ? 1.6 : 1.1; f.vz = 340; f.z = Math.max(1, f.z); f.vx = dir * (kind === 'throw' ? 260 : 150); f.face = -dir;
    if (f.hp <= 0) { f.dying = true; st.score += f.b.score; GK.sfx('explode'); }
  } else { f.state = 'hurt'; f.t = 0.32; f.vx = dir * 40; }
  return true;
}
function hurtPlayer(dmg, from, heavy) {
  const p = st.p; if (p.inv > 0 || p.state === 'down' || p.state === 'dead' || st.done) return;
  if (p.grab) { const g2 = p.grab; p.grab = null; g2.state = 'hurt'; g2.t = 0.3; }
  dmg *= DIFF; p.hp -= dmg; p.hit = 0.15; GK.sfx('hurt'); GK.shake(6, 0.2); GK.flash('#f00', 0.12); fx('hit', p.x, p.d, 60);
  const dir = from ? Math.sign(p.x - from.x) || 1 : 1;
  if (p.hp <= 0 || heavy) { p.state = 'down'; p.t = 1.2; p.vz = 300; p.z = Math.max(1, p.z); p.vx = dir * 140; p.face = -dir; p.combo = 0; }
  else { p.state = 'hurt'; p.t = 0.3; p.vx = dir * 50; p.combo = 0; }
  st.combo = 0;
}
function fx(k, x, d, h) { st.fx.push({ k: k, x: x, d: d, h: h || 60, t: 0 }); }
// 玩家的招式
const MOVES = {
  jab: { dur: 0.22, at: 0.08, reach: 46, dmg: 6 },
  jab2: { dur: 0.24, at: 0.09, reach: 48, dmg: 7 },
  kick: { dur: 0.42, at: 0.14, reach: 60, dmg: 12, heavy: true },
  pipe1: { dur: 0.34, at: 0.13, reach: 74, dmg: 14 },
  pipe2: { dur: 0.46, at: 0.17, reach: 78, dmg: 20, heavy: true },
  knife1: { dur: 0.2, at: 0.07, reach: 58, dmg: 12 },
  knife2: { dur: 0.3, at: 0.1, reach: 60, dmg: 16, heavy: true },
  jkick: { dur: 0.6, at: 0.05, reach: 58, dmg: 13, heavy: true, air: true },
  special: { dur: 0.7, at: 0.12, reach: 74, dmg: 22, heavy: true, all: true },
  knee: { dur: 0.25, at: 0.1, reach: 40, dmg: 9 }
};
function startMove(p, name) { p.state = 'atk'; p.move = name; p.t = 0; p.hits = new Set(); p.queued = false; }
function playerStep(dt, inp) {
  const p = st.p, M = MOVES;
  if (p.inv > 0) p.inv -= dt; if (p.hit > 0) p.hit -= dt;
  // 空中
  if (p.z > 0 || p.vz > 0) { p.vz -= G * dt; p.z += p.vz * dt; if (p.z <= 0) { p.z = 0; p.vz = 0; if (p.state === 'jump' || p.state === 'atk' && MOVES[p.move].air) { p.state = 'idle'; } } }
  if (p.vx) { p.x += p.vx * dt; p.vx *= Math.pow(0.02, dt); if (Math.abs(p.vx) < 5) p.vx = 0; }
  if (p.state === 'dead') return;
  if (p.state === 'down') { p.t -= dt; if (p.t <= 0 && p.z <= 0) { if (p.hp <= 0) { loseLife(); return; } p.state = 'getup'; p.t = 0.4; } return; }
  if (p.state === 'getup') { p.t -= dt; if (p.t <= 0) { p.state = 'idle'; p.inv = 1.2; } return; }
  if (p.state === 'hurt') { p.t -= dt; if (p.t <= 0) p.state = 'idle'; return; }
  // 抓住敵人
  if (p.grab) {
    const g2 = p.grab; g2.x = p.x + p.face * 30; g2.d = p.d; g2.z = 0; p.gt = (p.gt || 0) + dt;
    if (p.state === 'atk') { stepMove(p, dt); return; }
    if (inp.atk) { p.knee = (p.knee || 0) + 1; if (p.knee >= 3 || g2.hp < 12) { throwFoe(p, g2); } else { startMove(p, 'knee'); } return; }
    if (inp.jump || p.gt > 1.8) { throwFoe(p, g2); return; }
    if (inp.mx && Math.sign(inp.mx) !== p.face && Math.abs(inp.mx) > 0.8) { p.face = Math.sign(inp.mx); }
    return;
  }
  if (p.state === 'atk') { stepMove(p, dt, inp); return; }
  // 移動
  const sp = 150;
  if (p.z <= 0) {
    if (inp.mx || inp.my) { p.x += inp.mx * sp * dt; p.d = GK.clamp(p.d + inp.my * sp * 0.6 * dt, 0, DEP); if (inp.mx) p.face = Math.sign(inp.mx); p.walk += dt * 9; p.state = 'walk'; } else p.state = 'idle';
  } else { p.x += inp.mx * sp * 0.9 * dt; }
  const L = st.lockL != null ? st.lockL + 20 : st.camX + 20, R = st.lockR != null ? st.lockR - 20 : st.len - 20; p.x = GK.clamp(p.x, L, R);
  // 抓：走進站著或被打暈的敵人
  if (p.z <= 0 && inp.mx) { for (const f of st.foes) if ((f.state === 'hurt' || f.state === 'walk' || f.state === 'idle') && !f.b.noGrab && Math.abs(f.d - p.d) < 9 && (f.x - p.x) * p.face > 0 && Math.abs(f.x - p.x) < 30 && Math.sign(inp.mx) === p.face) { p.grab = f; f.state = 'grabbed'; p.gt = 0; p.knee = 0; GK.sfx('click'); return; } }
  if (inp.jump && p.z <= 0) { p.vz = 470; p.z = 1; p.state = 'jump'; GK.sfx('jump'); return; }
  if (inp.special) { if (p.meter >= 100) { p.meter = 0; startMove(p, 'special'); GK.sfx('powerup'); return; } else if (p.hp > 15) { p.hp -= 8; startMove(p, 'special'); GK.sfx('powerup'); return; } }
  if (inp.atk) {
    if (p.z > 0) { startMove(p, 'jkick'); return; }
    startMove(p, p.weapon === 'pipe' ? 'pipe1' : p.weapon === 'knife' ? 'knife1' : 'jab'); p.combo = 1;
  }
}
function stepMove(p, dt, inp) {
  const m = MOVES[p.move], was = p.t; p.t += dt;
  if (inp && inp.atk && p.t > m.at) p.queued = true;
  if (was < m.at && p.t >= m.at || (m.air && p.t >= m.at && p.z > 0)) {
    const test = m.all ? function (o) { return o.state !== 'dead' && Math.abs(o.x - p.x) < m.reach && Math.abs(o.d - p.d) < 24; } : hitbox(p, m.reach);
    for (const f of st.foes) { if (p.hits.has(f) || f.state === 'grabbed' && p.grab !== f) continue; if (test(f)) { p.hits.add(f); const dir = m.all ? Math.sign(f.x - p.x) || p.face : p.face; if (hurtFoe(f, m.dmg * (p.move === 'knee' ? 1 : 1), m.heavy ? 'heavy' : 'light', dir) && p.weapon && p.move !== 'knee' && p.move !== 'special' && p.move !== 'jkick') { p.wuse--; if (p.wuse <= 0) { fx('break', p.x + p.face * 30, p.d, 40); p.weapon = null; } } } }
    for (const o of st.props) if (!o.broke && Math.abs(o.d - p.d) < 20 && (o.x - p.x) * p.face > -10 && (o.x - p.x) * p.face < m.reach + 10) breakProp(o);
    if (p.move === 'special') GK.shake(6, 0.2);
  }
  if (p.t >= m.dur) {
    if (p.move === 'knee') { p.state = 'idle'; return; }
    if (m.air) { if (p.z <= 0) p.state = 'idle'; return; }
    const chain = { jab: 'jab2', jab2: 'kick', pipe1: 'pipe2', knife1: 'knife2' }[p.move];
    if (p.queued && chain) { startMove(p, chain); return; }
    p.state = 'idle';
  }
}
function throwFoe(p, f) {
  p.grab = null; f.state = 'idle'; GK.sfx('explode'); p.state = 'atk'; p.move = 'kick'; p.t = 0.3; p.hits = new Set([f]);
  const dir = p.face; f.thrown = true; hurtFoe(f, 18, 'throw', dir); f.x = p.x + dir * 20;
}
function breakProp(o) {
  o.broke = true; GK.sfx('explode'); fx('wood', o.x, o.d, 30);
  const r = Math.random(), t = r < 0.3 ? 'food' : r < 0.55 ? 'snack' : r < 0.72 ? 'pipe' : r < 0.86 ? 'knife' : 'cash';
  st.items.push({ t: t, x: o.x, d: o.d, z: 20, vz: 200 });
}
function loseLife() {
  const p = st.p; p.lives--;
  if (p.lives < 0) { p.state = 'dead'; st.done = true; GK.music(false); setTimeout(function () { GK.go('over'); }, 900); return; }
  p.hp = p.max; p.state = 'idle'; p.inv = 3; p.weapon = null; st.msg = '剩下 ' + p.lives + ' 條命'; st.msgT = 2;
  for (const f of st.foes) if (Math.abs(f.x - p.x) < 140 && f.state !== 'dead') hurtFoe(f, 0, 'heavy', Math.sign(f.x - p.x) || 1);
}
function foeStep(f, dt) {
  const b = f.b, p = st.p;
  if (f.hit > 0) f.hit -= dt; if (f.inv > 0) f.inv -= dt;
  if (f.z > 0 || f.vz > 0) { f.vz -= G * dt; f.z += f.vz * dt; if (f.z <= 0) { f.z = 0; f.vz = 0; if (f.thrown) { f.thrown = false; GK.shake(5, 0.15); for (const o of st.foes) if (o !== f && o.state !== 'dead' && Math.abs(o.x - f.x) < 50 && Math.abs(o.d - f.d) < 22) hurtFoe(o, 14, 'heavy', Math.sign(o.x - f.x) || 1); } } }
  if (f.vx) { f.x += f.vx * dt; f.vx *= Math.pow(0.03, dt); if (Math.abs(f.vx) < 4) f.vx = 0; }
  if (f.state === 'grabbed') return;
  if (f.state === 'dead') { f.t -= dt; return; }
  if (f.state === 'down') { f.t -= dt; if (f.t <= 0 && f.z <= 0) { if (f.dying || f.hp <= 0) { f.state = 'dead'; f.t = 1.2; if (Math.random() < 0.18) st.items.push({ t: Math.random() < 0.6 ? 'snack' : 'cash', x: f.x, d: f.d, z: 10, vz: 150 }); } else { f.state = 'getup'; f.t = 0.45; } } return; }
  if (f.state === 'getup') { f.t -= dt; if (f.t <= 0) { f.state = 'idle'; f.inv = 0.5; f.cd = rr(0.4, 1); } return; }
  if (f.state === 'hurt' || f.state === 'block') { f.t -= dt; if (f.t <= 0) f.state = 'idle'; return; }
  if (f.state === 'atk') { foeAttack(f, dt); return; }
  if (p.state === 'dead') { f.state = 'idle'; return; }
  // 想位置：站在玩家旁邊（最多兩個人同時打）
  f.cd -= dt; f.think -= dt;
  const attackers = st.foes.filter(function (o) { return o.token; }).length;
  if (!f.token && attackers < (f.b.boss ? 3 : 2) && f.think <= 0) { f.token = true; }
  const side = f.x < p.x ? -1 : 1, want = f.token ? b.reach * 0.75 : 120 + (st.foes.indexOf(f) % 3) * 30;
  const bl = (st.lockL != null ? st.lockL : st.camX) + 30, br2 = (st.lockR != null ? st.lockR : st.camX + viewW()) - 30;
  let tx = p.x + side * want; if (tx > br2 || tx < bl) { tx = p.x - side * want; if (tx > br2 || tx < bl) tx = GK.clamp(tx, bl, br2); }
  const td = f.token ? p.d : GK.clamp(p.d + (f.slot * 30), 0, DEP);
  const dx = tx - f.x, ddd = td - f.d, sp = b.sp * (f.rage ? 1.3 : 1);
  f.face = p.x > f.x ? 1 : -1;
  if (Math.abs(dx) > 6 || Math.abs(ddd) > 4) { f.x += GK.clamp(dx, -sp * dt, sp * dt); f.d += GK.clamp(ddd, -sp * 0.6 * dt, sp * 0.6 * dt); f.walk += dt * 8; f.state = 'walk'; } else f.state = 'idle';
  const inRange = Math.abs(p.x - f.x) < b.reach && Math.abs(p.d - f.d) < 14 && p.state !== 'down';
  if (f.b.boss && !f.rage && f.hp < f.max * 0.4) { f.rage = true; st.msg = foeCfg(f.id).name + ' 發怒了！'; st.msgT = 2; GK.shake(8, 0.4); }
  if (f.cd <= 0 && f.token) {
    let kind = 'hit';
    if (b.charge && Math.abs(p.d - f.d) < 14 && Math.abs(p.x - f.x) > 120 && Math.random() < 0.5) kind = 'charge';
    else if (b.knives && Math.abs(p.x - f.x) > 110 && Math.random() < 0.5) kind = 'knife';
    else if (b.stomp && Math.abs(p.x - f.x) < 140 && Math.random() < 0.35) kind = 'stomp';
    else if (b.jumpkick && Math.abs(p.x - f.x) < 160 && Math.abs(p.x - f.x) > 70 && Math.random() < 0.4) kind = 'jkick';
    else if (b.summon && f.rage && Math.random() < 0.25 && st.foes.filter(function (o) { return o.state !== 'dead'; }).length < 4) kind = 'summon';
    else if (!inRange) kind = null;
    if (kind) { f.state = 'atk'; f.kind = kind; f.t = 0; f.hits = false; f.combo = b.combo || 1; if (kind === 'charge') { f.vx = 0; f.chargeDir = f.face; } if (kind === 'jkick') { f.vz = 420; f.z = 1; f.vx = f.face * 240; } }
  }
}
function foeAttack(f, dt) {
  const b = f.b, p = st.p, k = f.kind; f.t += dt;
  const dmg = b.dmg * (f.rage ? 1.2 : 1);
  if (k === 'hit') {
    const at = 0.28, dur = 0.55;
    if (!f.hits && f.t >= at) { f.hits = true; if (hitbox(f, b.reach + 6, 15)(p)) hurtPlayer(dmg, f, f.combo <= 1 && b.reach < 60 && Math.random() < 0.3); }
    if (f.t >= dur) { if (f.combo > 1) { f.combo--; f.t = 0.1; f.hits = false; } else endAtk(f); }
  } else if (k === 'charge') {
    if (f.t < 0.45) return; // 預備動作
    f.x += f.chargeDir * 380 * dt;
    if (!f.hits && Math.abs(p.x - f.x) < 34 && Math.abs(p.d - f.d) < 16) { f.hits = true; hurtPlayer(dmg * 1.2, f, true); }
    if (f.t > 1.4 || f.x < st.camX - 60 || f.x > st.camX + viewW() + 60) endAtk(f);
  } else if (k === 'jkick') {
    if (!f.hits && f.z > 0 && Math.abs(p.x - f.x) < 40 && Math.abs(p.d - f.d) < 16) { f.hits = true; hurtPlayer(dmg, f, true); }
    if (f.z <= 0 && f.t > 0.2) endAtk(f);
  } else if (k === 'stomp') {
    if (!f.hits && f.t >= 0.6) { f.hits = true; fx('wave', f.x, f.d, 0); GK.shake(10, 0.3); GK.sfx('explode'); if (Math.abs(p.x - f.x) < 150 && Math.abs(p.d - f.d) < 40 && p.z <= 0) hurtPlayer(dmg, f, true); }
    if (f.t >= 1.0) endAtk(f);
  } else if (k === 'knife') {
    if (!f.hits && f.t >= 0.35) { f.hits = true; for (let i = -1; i <= 1; i++) st.knives.push({ x: f.x + f.face * 20, d: GK.clamp(f.d + i * 14, 0, DEP), z: 55, vx: f.face * 330, dmg: dmg * 0.7 }); GK.sfx('shoot'); }
    if (f.t >= 0.7) endAtk(f);
  } else if (k === 'summon') {
    if (!f.hits && f.t >= 0.5) { f.hits = true; spawn(pickFoe(), 1); spawn(pickFoe(), -1); st.msg = foeCfg(f.id).name + '：給我上！'; st.msgT = 1.6; }
    if (f.t >= 0.9) endAtk(f);
  }
}
function pickFoe() { const pool = STAGES[st.i].waves[STAGES[st.i].waves.length - 1]; return pool[Math.floor(Math.random() * pool.length)]; }
function endAtk(f) { f.state = 'idle'; f.cd = rr(f.b.cd[0], f.b.cd[1]) * (f.rage ? 0.7 : 1); f.token = Math.random() < 0.5; f.think = rr(0.3, 1.2); f.vx = 0; }
function step(dt, inp) {
  st.time += dt; if (st.introT > 0) st.introT -= dt; if (st.msgT > 0) st.msgT -= dt; if (st.comboT > 0) { st.comboT -= dt; if (st.comboT <= 0) st.combo = 0; } if (st.bossIntro > 0) st.bossIntro -= dt; if (st.bossShow > 0) st.bossShow -= dt;
  playerStep(dt, inp);
  for (const f of st.foes) foeStep(f, dt);
  // 互相推開
  const fs = st.foes.filter(function (f) { return f.state !== 'dead' && f.state !== 'down' && f.state !== 'grabbed'; });
  for (let a = 0; a < fs.length; a++) for (let c = a + 1; c < fs.length; c++) { const A = fs[a], B = fs[c]; if (Math.abs(A.d - B.d) < 10 && Math.abs(A.x - B.x) < 26) { const s2 = Math.sign(A.x - B.x) || 1; A.x += s2 * 30 * dt; B.x -= s2 * 30 * dt; } }
  st.foes = st.foes.filter(function (f) { return !(f.state === 'dead' && f.t <= 0); });
  // 飛刀
  for (let i = st.knives.length - 1; i >= 0; i--) { const k = st.knives[i]; k.x += k.vx * dt; const p = st.p; if (Math.abs(k.x - p.x) < 18 && Math.abs(k.d - p.d) < 12 && p.z < 70) { hurtPlayer(k.dmg, { x: k.x - k.vx }); st.knives.splice(i, 1); continue; } if (k.x < st.camX - 80 || k.x > st.camX + viewW() + 80) st.knives.splice(i, 1); }
  // 道具
  for (let i = st.items.length - 1; i >= 0; i--) {
    const it = st.items[i]; if (it.z > 0 || it.vz > 0) { it.vz -= G * dt; it.z = Math.max(0, it.z + it.vz * dt); if (it.z <= 0) it.vz = 0; }
    const p = st.p; if (it.z <= 0 && Math.abs(it.x - p.x) < 26 && Math.abs(it.d - p.d) < 14 && p.state !== 'down') {
      if (it.t === 'food') { p.hp = Math.min(p.max, p.hp + 50); msg(C.items.food.name + ' 生命 +50'); }
      else if (it.t === 'snack') { p.hp = Math.min(p.max, p.hp + 25); msg(C.items.snack.name + ' 生命 +25'); }
      else if (it.t === 'cash') { st.score += 1000; msg(C.items.cash.name + ' +1000 分'); }
      else { p.weapon = it.t; p.wuse = it.t === 'pipe' ? 10 : 12; msg('撿到' + C.items[it.t].name); }
      GK.sfx(it.t === 'pipe' || it.t === 'knife' ? 'powerup' : 'coin'); st.items.splice(i, 1);
    }
  }
  for (let i = st.fx.length - 1; i >= 0; i--) { st.fx[i].t += dt; if (st.fx[i].t > 0.5) st.fx.splice(i, 1); }
  // 鏡頭和分段
  const p = st.p, vw = viewW();
  if (st.lockL == null) { const want = GK.clamp(p.x - vw * 0.4, 0, st.len - vw); if (want > st.camX) st.camX = GK.lerp(st.camX, want, Math.min(1, dt * 6)); }
  const alive = st.foes.filter(function (f) { return f.state !== 'dead' && !f.dying; }).length;
  if (!st.waveOn) {
    const nextX = SEG * (st.wave + 1);
    if (st.wave < st.S.waves.length && st.camX + vw >= nextX) { // 鎖住畫面、敵人從兩邊出來
      st.waveOn = true; st.lockL = st.camX; st.lockR = st.camX + vw; st.go = 0;
      st.S.waves[st.wave].forEach(function (id, k) { setTimeout(function () { if (st && !st.done) spawn(id, k % 2 ? -1 : 1); }, k * 700); });
      st.waveSpawnAt = st.time + st.S.waves[st.wave].length * 0.7;
    } else if (st.wave >= st.S.waves.length && !st.bossOn && st.camX + vw >= st.len - 10) {
      st.bossOn = true; st.waveOn = true; st.lockL = st.camX; st.lockR = st.camX + vw; const id = st.S.boss; st.boss = spawn(id, 1); st.boss.x = st.camX + vw - 60; st.bossIntro = 2.6; st.bossShow = 999; GK.sfx('explode'); GK.shake(10, 0.6);
      setTimeout(function () { if (st && !st.done && st.boss.hp > 0) { const w = STAGES[st.i].waves[0]; spawn(w[0], -1); } }, 1600);
    }
  } else if (alive === 0 && st.time > (st.waveSpawnAt || 0) + 0.3) {
    if (st.bossOn) { if (!st.done) finish(); }
    else { st.waveOn = false; st.lockL = st.lockR = null; st.wave++; st.go = 3; GK.sfx('levelup'); }
  }
  if (st.go > 0) st.go -= dt;
}
function msg(s) { st.msg = s; st.msgT = 1.8; }
function finish() {
  st.done = true; GK.music(false); GK.sfx('win');
  if (save.clear.indexOf(st.i) < 0) save.clear.push(st.i); if (st.score > save.best) save.best = st.score; persist();
  setTimeout(function () { GK.go('clear'); }, 1600);
}
API.step = step;

// ================= 畫圖：人物 =================
const LOOK = {
  hero: { skin: '#f0c090', hair: '#1a1410', shirt: '#f2f2f2', pants: '#2a4a8a', shoe: '#2a1a10', band: '#d02a20', style: 'spiky', vest: '#3a6ad0' },
  thug: { skin: '#e8b080', hair: '#1a1a1a', shirt: '#3a8a4a', pants: '#3a3a40', shoe: '#1a1a1a', style: 'mohawk', mohawk: '#e04aa0' },
  knife: { skin: '#e0a878', hair: '#5a3a1a', shirt: '#7a3aa0', pants: '#2a2a30', shoe: '#1a1a1a', style: 'short', shades: true, scar: true },
  big: { skin: '#d89868', hair: '#1a1a1a', shirt: '#8a6a3a', pants: '#3a4a6a', shoe: '#2a2a2a', style: 'bald', beard: true, fat: true, overall: true },
  whip: { skin: '#f6c8a0', hair: '#c02a2a', shirt: '#1a1a1a', pants: '#c02a2a', shoe: '#1a1a1a', style: 'long', female: true },
  karate: { skin: '#e8b080', hair: '#1a1a1a', shirt: '#f4f4f4', pants: '#f4f4f4', shoe: '#e8b080', style: 'short', belt: '#1a1a1a', gi: true },
  biker: { skin: '#d8a070', hair: '#2a1a10', shirt: '#2a2a2a', pants: '#3a3a44', shoe: '#1a1a1a', style: 'long', beard: true, vest: '#4a3a2a', chain: true },
  master: { skin: '#e8c098', hair: '#e8e8e8', shirt: '#d0a020', pants: '#3a2a1a', shoe: '#1a1a1a', style: 'bun', beard: true, gi: true, belt: '#c02a2a' },
  giant: { skin: '#c88858', hair: '#1a1a1a', shirt: null, pants: '#2a2a6a', shoe: '#1a1a1a', style: 'bald', fat: true, belt: '#d0a020' },
  don: { skin: '#e8c098', hair: '#1a1a1a', shirt: '#1a1a1a', pants: '#1a1a1a', shoe: '#0a0a0a', style: 'slick', shades: true, suit: true, cane: true, tie: '#c02a2a' }
};
function rnd(c, x, y, w, h, r, col) { c.fillStyle = col; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fill(); }
// 四肢：從 (x,y) 往 angle 方向，兩段
function limb(c, x, y, a1, a2, l1, l2, w, col, col2, end) {
  const x1 = x + Math.sin(a1) * l1, y1 = y + Math.cos(a1) * l1, x2 = x1 + Math.sin(a2) * l2, y2 = y1 + Math.cos(a2) * l2;
  c.lineCap = 'round'; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y); c.lineTo(x1, y1); c.stroke();
  c.strokeStyle = col2 || col; c.lineWidth = w * 0.9; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  if (end) { c.fillStyle = end; c.beginPath(); c.arc(x2, y2, w * 0.62, 0, TAU); c.fill(); }
  return [x2, y2];
}
// 各種姿勢：身體前傾、手臂、腿的角度（0 = 往下）
function poseOf(state, t, walk, move) {
  const s = Math.sin(walk);
  const P = { lean: 0, fa: [0.4, -0.2], ba: [-0.2, -0.7], fl: [0.1, 0], bl: [-0.1, 0], crouch: 0, guard: true };
  if (state === 'walk') { P.fl = [s * 0.5, Math.max(0, -s) * 0.6]; P.bl = [-s * 0.5, Math.max(0, s) * 0.6]; P.fa = [-s * 0.35 + 0.3, -0.6]; P.ba = [s * 0.35, -0.8]; }
  if (state === 'idle') { P.fa = [0.5 + Math.sin(t * 3) * 0.05, -1.4]; P.ba = [0.2, -1.6]; P.fl = [0.25, 0]; P.bl = [-0.2, 0]; }
  if (state === 'atk') {
    const m = move;
    if (m === 'jab' || m === 'jab2' || m === 'knife1' || m === 'hit') { P.fa = [1.6, 1.55]; P.lean = 0.12; P.ba = [0.4, -1.4]; P.fl = [0.35, 0]; P.bl = [-0.3, 0]; if (m === 'jab2') { P.fa = [0.4, -1.4]; P.ba = [1.6, 1.55]; } }
    if (m === 'kick' || m === 'knife2') { P.fl = [1.7, 1.6]; P.bl = [-0.15, 0]; P.lean = -0.2; P.fa = [0.6, -1.2]; P.ba = [-0.6, -0.4]; }
    if (m === 'pipe1' || m === 'pipe2') { P.fa = [2.2 - t * 6, 2.0 - t * 6]; P.lean = 0.15; P.fl = [0.4, 0]; P.bl = [-0.3, 0]; }
    if (m === 'jkick') { P.fl = [1.4, 1.5]; P.bl = [-0.4, 1.2]; P.fa = [-0.8, -1.6]; P.ba = [1.0, 0.6]; P.lean = -0.25; }
    if (m === 'special') { P.fl = [1.6, 1.6]; P.bl = [-1.6, -1.6]; P.fa = [1.5, 1.5]; P.ba = [-1.5, -1.5]; P.spin = t * 30; }
    if (m === 'knee') { P.fl = [1.6, -0.8]; P.fa = [1.2, 2.2]; P.ba = [1.0, 2.0]; P.lean = 0.25; }
    if (m === 'charge') { P.lean = 0.5; P.fa = [1.5, 1.5]; P.ba = [1.3, 1.4]; P.fl = [s * 0.8, 0.4]; P.bl = [-s * 0.8, 0.4]; }
    if (m === 'stomp') { P.fl = [1.2 * Math.max(0, 1 - Math.abs(t - 0.4) * 3), 0]; P.fa = [2.6, 2.6]; P.ba = [-2.6, -2.6]; }
    if (m === 'throw') { P.fa = [2.5, 2.8]; P.lean = -0.1; }
  }
  if (state === 'jump') { P.fl = [0.9, -0.6]; P.bl = [-0.3, -1.0]; P.fa = [-1.2, -2]; P.ba = [1.2, 0.6]; }
  if (state === 'hurt') { P.lean = -0.35; P.fa = [-0.8, -0.5]; P.ba = [-1.1, -0.8]; P.fl = [0.3, 0]; P.bl = [-0.4, 0]; }
  if (state === 'block') { P.fa = [1.0, -2.2]; P.ba = [0.9, -2.4]; P.lean = -0.1; }
  if (state === 'grab') { P.fa = [1.5, 1.6]; P.ba = [1.4, 1.5]; P.lean = 0.1; }
  if (state === 'grabbed') { P.lean = -0.25; P.fa = [-1.0, -1.4]; P.ba = [-0.8, -1.2]; P.fl = [0.2, 0]; P.bl = [-0.2, 0.3]; }
  if (state === 'getup') { P.crouch = 0.5; P.fl = [1.2, -1.2]; P.bl = [0.6, -1.3]; P.fa = [0.8, 0.8]; }
  return P;
}
// 畫一個人：(0,0) 腳底，面向右，高度約 100
function drawMan(c, L, state, t, walk, move, lying) {
  const P = poseOf(state, t, walk, move), fat = L.fat ? 1.3 : 1;
  c.save();
  if (lying) { c.translate(0, -8); c.rotate(-Math.PI / 2 * lying); }
  if (P.spin) c.scale(Math.cos(P.spin) >= 0 ? 1 : -1, 1);
  const hipY = -46 + P.crouch * 18, hipX = 0;
  const legW = 11 * fat, armW = 9 * fat;
  // 後腳、後手
  limb(c, hipX - 2, hipY, P.bl[0], P.bl[0] + (P.bl[1] || 0) - P.bl[0] * 0.2, 24, 24, legW, shd(L.pants, -0.25), shd(L.pants, -0.25), shd(L.shoe, -0.2));
  const sh = [hipX + Math.sin(P.lean) * 34, hipY - Math.cos(P.lean) * 34];
  limb(c, sh[0] - 3, sh[1] + 2, P.ba[0], P.ba[1], 19, 18, armW, shd(L.shirt || L.skin, -0.25), shd(L.skin, -0.2), shd(L.skin, -0.2));
  // 身體
  c.save(); c.translate(hipX, hipY); c.rotate(P.lean);
  const bw = 26 * fat;
  rnd(c, -bw / 2, -38, bw, 40, 9, L.shirt || L.skin);
  if (!L.shirt) { c.fillStyle = shd(L.skin, -0.15); c.beginPath(); c.ellipse(0, -14, bw * 0.38, 9, 0, 0, TAU); c.fill(); }
  if (L.vest) { c.fillStyle = L.vest; c.fillRect(-bw / 2, -38, bw * 0.32, 36); c.fillRect(bw * 0.18, -38, bw * 0.32, 36); }
  if (L.suit) { c.fillStyle = '#f0f0f0'; c.beginPath(); c.moveTo(-4, -38); c.lineTo(4, -38); c.lineTo(0, -24); c.closePath(); c.fill(); c.fillStyle = L.tie; c.fillRect(-1.5, -36, 3, 16); }
  if (L.overall) { c.fillStyle = L.pants; c.fillRect(-bw / 2 + 3, -22, bw - 6, 22); c.fillRect(-bw / 2 + 4, -38, 4, 16); c.fillRect(bw / 2 - 8, -38, 4, 16); }
  if (L.gi) { c.strokeStyle = shd(L.shirt, -0.25); c.lineWidth = 2; c.beginPath(); c.moveTo(-6, -38); c.lineTo(4, -18); c.stroke(); }
  if (L.belt) { c.fillStyle = L.belt; c.fillRect(-bw / 2, -5, bw, 5); }
  if (L.chain) { c.strokeStyle = '#b8bcc4'; c.lineWidth = 2; c.setLineDash([3, 2]); c.beginPath(); c.moveTo(-bw / 2, -36); c.lineTo(bw / 2, -8); c.stroke(); c.setLineDash([]); }
  if (L.female) { c.fillStyle = L.shirt; c.beginPath(); c.ellipse(4, -28, 9, 7, 0, 0, TAU); c.fill(); }
  // 頭
  const hy = -50, hr = 11;
  c.fillStyle = L.skin; c.beginPath(); c.arc(3, hy, hr, 0, TAU); c.fill();
  c.fillStyle = L.hair;
  if (L.style === 'spiky') { c.beginPath(); c.moveTo(-9, hy - 2); for (let i = 0; i < 5; i++) { c.lineTo(-8 + i * 4.5, hy - 18 + (i % 2) * 5); c.lineTo(-6 + i * 4.5, hy - 8); } c.lineTo(13, hy - 4); c.lineTo(10, hy - 9); c.closePath(); c.fill(); c.fillStyle = L.band; c.fillRect(-8, hy - 8, 22, 4); c.beginPath(); c.moveTo(-8, hy - 7); c.lineTo(-18, hy - 2 + Math.sin(t * 12) * 2); c.lineTo(-16, hy - 9); c.closePath(); c.fill(); }
  else if (L.style === 'mohawk') { c.fillStyle = L.mohawk; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-6 + i * 5, hy - 9); c.lineTo(-4 + i * 5, hy - 20); c.lineTo(-1 + i * 5, hy - 9); c.fill(); } }
  else if (L.style === 'short') { c.beginPath(); c.arc(3, hy - 2, hr, Math.PI * 1.05, Math.PI * 1.95); c.fill(); c.fillRect(-8, hy - 4, 5, 8); }
  else if (L.style === 'long') { c.beginPath(); c.arc(3, hy - 1, hr + 1, Math.PI * 0.95, Math.PI * 2.0); c.fill(); c.fillRect(-9, hy - 2, 8, 20); }
  else if (L.style === 'bun') { c.beginPath(); c.arc(3, hy - 3, hr, Math.PI, 0); c.fill(); c.beginPath(); c.arc(0, hy - 13, 5, 0, TAU); c.fill(); }
  else if (L.style === 'slick') { c.beginPath(); c.arc(3, hy - 2, hr + 0.5, Math.PI * 1.0, Math.PI * 1.9); c.fill(); c.fillRect(-8, hy - 6, 6, 9); }
  // 臉（面向右）
  if (L.shades) { c.fillStyle = '#111'; c.fillRect(5, hy - 4, 11, 4); } else { c.fillStyle = '#111'; c.fillRect(9, hy - 3, 2.5, 3.5); c.fillStyle = shd(L.hair, 0); c.fillRect(7, hy - 6, 6, 1.5); }
  if (state === 'hurt' || state === 'grabbed' || lying) { c.strokeStyle = '#111'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(8, hy - 5); c.lineTo(12, hy - 1); c.moveTo(12, hy - 5); c.lineTo(8, hy - 1); c.stroke(); }
  if (L.beard) { c.fillStyle = L.hair === '#e8e8e8' ? '#e8e8e8' : shd(L.hair, 0.1); c.beginPath(); c.moveTo(0, hy + 4); c.lineTo(14, hy + 3); c.lineTo(8, hy + 14); c.closePath(); c.fill(); }
  if (L.scar) { c.strokeStyle = '#a03a2a'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(4, hy + 1); c.lineTo(8, hy + 7); c.stroke(); }
  c.fillStyle = '#7a2a1a'; if (state === 'atk' || state === 'hurt') c.fillRect(9, hy + 5, 5, 2.5); else c.fillRect(9, hy + 5, 4, 1.5);
  c.restore();
  // 前腳
  limb(c, hipX + 2, hipY, P.fl[0], P.fl[0] + (P.fl[1] || 0) - P.fl[0] * 0.2, 24, 24, legW, L.pants, L.pants, L.shoe);
  // 前手（還有武器）
  const hand = limb(c, sh[0] + 3, sh[1] + 2, P.fa[0], P.fa[1], 19, 18, armW, L.shirt || L.skin, L.skin, L.skin);
  c.restore();
  return hand;
}
function shd(col, p) { return GK.shade(col, p); }
function drawWeapon(c, kind, hand, ang) {
  c.save(); c.translate(hand[0], hand[1]); c.rotate(ang);
  if (kind === 'pipe') { c.strokeStyle = '#9aa0aa'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-6, 0); c.lineTo(40, 0); c.stroke(); c.strokeStyle = '#d8dde4'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-4, -1.5); c.lineTo(38, -1.5); c.stroke(); }
  else if (kind === 'knife') { c.fillStyle = '#e8eef4'; c.beginPath(); c.moveTo(4, -3); c.lineTo(22, 0); c.lineTo(4, 3); c.closePath(); c.fill(); c.fillStyle = '#3a2a1a'; c.fillRect(-4, -2.5, 8, 5); }
  else if (kind === 'whip') { c.strokeStyle = '#5a3a1a'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(30, -20, 60, 6); c.stroke(); }
  else if (kind === 'chain') { c.strokeStyle = '#b8bcc4'; c.lineWidth = 3; c.setLineDash([4, 3]); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(30, 16, 64, 4); c.stroke(); c.setLineDash([]); }
  else if (kind === 'cane') { c.strokeStyle = '#3a2a1a'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-4, 0); c.lineTo(46, 0); c.stroke(); c.fillStyle = '#d0a020'; c.beginPath(); c.arc(-4, 0, 4, 0, TAU); c.fill(); }
  c.restore();
}

// ================= 畫圖：場景 =================
let layoutCache = null;
function layout() {
  const W = GK.W, H = GK.H, land = W > H;
  const top = 58, ctrl = land ? 0 : Math.max(210, H * 0.3), sh = H - top - ctrl;
  return { top: top, sh: sh, ctrlY: top + sh, land: land, floorTop: top + sh * (land ? 0.5 : 0.46), floorBot: top + sh * 0.98 };
}
function scale() { const Lh = layout(); return Lh.sh / (Lh.land ? 360 : 470); }
function scr(x, d, z) { const L = layoutCache, k = scale(); return [(x - st.camX) * k, L.floorTop + (d / DEP) * (L.floorBot - L.floorTop) - z * k]; }
const BGS = {};
function bgLayer(th) {
  if (BGS[th]) return BGS[th];
  const W = 1200, H = 520, cv = document.createElement('canvas'), dpr = 1.5; cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr);
  let R = 7; const r = function () { R = (R * 16807) % 2147483647; return R / 2147483647; };
  if (th === 'street') {
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#120a2a'); g.addColorStop(1, '#3a1a4a'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(255,255,255,' + r() * 0.6 + ')'; c.fillRect(r() * W, r() * H * 0.3, 1.5, 1.5); }
    for (let x = 0; x < W; ) { const bw = 90 + r() * 90, bh = 220 + r() * 220; c.fillStyle = ['#2a2238', '#33283f', '#241e30'][Math.floor(r() * 3)]; c.fillRect(x, H - bh, bw, bh);
      for (let wy = H - bh + 14; wy < H - 70; wy += 22) for (let wx = x + 10; wx < x + bw - 14; wx += 18) { c.fillStyle = r() < 0.4 ? '#ffd88a' : r() < 0.5 ? '#6a5a8a' : '#1a1428'; c.fillRect(wx, wy, 9, 12); }
      if (r() < 0.7) { const sx = x + 12, sy = H - 150 - r() * 120, txt = ['酒', '麵', '當', '拉麵', '卡拉OK', '旅社', '撞球'][Math.floor(r() * 7)], col = ['#ff3aa0', '#3affd8', '#ffd34a', '#ff5a3a'][Math.floor(r() * 4)];
        c.fillStyle = '#1a1020'; c.fillRect(sx, sy, 26, 18 + txt.length * 22); c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(sx, sy, 26, 18 + txt.length * 22); c.fillStyle = col; c.font = 'bold 20px "Noto Sans TC",sans-serif'; c.textAlign = 'center'; for (let k = 0; k < txt.length; k++) c.fillText(txt[k], sx + 13, sy + 28 + k * 22); }
      x += bw + 4; }
    // 店面
    for (let x = 0; x < W; x += 200) { c.fillStyle = '#4a3a2a'; c.fillRect(x + 10, H - 90, 170, 90); c.fillStyle = '#c8a060'; c.fillRect(x + 20, H - 80, 150, 50); c.fillStyle = '#ffeaa8'; c.fillRect(x + 25, H - 75, 140, 40); c.fillStyle = '#d02a40'; c.fillRect(x + 4, H - 104, 182, 16); c.fillStyle = '#fff'; for (let k = 0; k < 9; k++) c.fillRect(x + 8 + k * 20, H - 104, 10, 16); }
  } else if (th === 'factory') {
    c.fillStyle = '#3a3532'; c.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 14) for (let x = (y / 14 % 2) * 20; x < W; x += 40) { c.fillStyle = r() < 0.5 ? '#6a4a3a' : '#5a3e30'; c.fillRect(x + 1, y + 1, 38, 12); }
    for (let x = 30; x < W; x += 260) { c.fillStyle = '#2a2a30'; c.fillRect(x, 60, 120, 160); c.fillStyle = '#7a9ab0'; c.fillRect(x + 8, 68, 104, 144); c.strokeStyle = '#2a2a30'; c.lineWidth = 6; c.beginPath(); c.moveTo(x + 60, 68); c.lineTo(x + 60, 212); c.moveTo(x + 8, 140); c.lineTo(x + 112, 140); c.stroke(); }
    c.strokeStyle = '#6a6a72'; c.lineWidth = 16; c.beginPath(); c.moveTo(0, 280); c.lineTo(W, 280); c.stroke(); c.strokeStyle = '#8a8a92'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, 274); c.lineTo(W, 274); c.stroke();
    for (let x = 80; x < W; x += 180) { c.fillStyle = '#5a5a62'; c.fillRect(x, 0, 14, H); c.fillStyle = '#d0a020'; for (let y = 300; y < H - 20; y += 40) { c.fillRect(x - 2, y, 18, 8); } }
    c.fillStyle = '#2a2a2e'; c.fillRect(0, H - 60, W, 60); for (let x = 0; x < W; x += 30) { c.fillStyle = (x / 30) % 2 ? '#e8c020' : '#111'; c.beginPath(); c.moveTo(x, H - 60); c.lineTo(x + 20, H - 60); c.lineTo(x + 30, H - 50); c.lineTo(x + 10, H - 50); c.closePath(); c.fill(); }
  } else if (th === 'harbor') {
    const g = c.createLinearGradient(0, 0, 0, H * 0.6); g.addColorStop(0, '#ff8a4a'); g.addColorStop(0.6, '#ffc078'); g.addColorStop(1, '#ffe0a8'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffe8a0'; c.beginPath(); c.arc(W * 0.7, H * 0.42, 60, 0, TAU); c.fill();
    c.fillStyle = '#3a6a9a'; c.fillRect(0, H * 0.5, W, H * 0.5); c.fillStyle = 'rgba(255,220,150,.5)'; for (let i = 0; i < 30; i++) c.fillRect(W * 0.62 + r() * 160 - 80, H * 0.52 + r() * 80, 20 + r() * 40, 2);
    for (let x = 100; x < W; x += 420) { c.strokeStyle = '#c0402a'; c.lineWidth = 10; c.beginPath(); c.moveTo(x, H); c.lineTo(x, 60); c.lineTo(x + 220, 60); c.stroke(); c.lineWidth = 3; c.beginPath(); c.moveTo(x + 180, 60); c.lineTo(x + 180, 160); c.stroke(); }
    for (let x = 0; x < W; x += 140) { const cols = ['#c0402a', '#2a6ac0', '#3a9a5a', '#d0a020']; for (let k = 0; k < 2; k++) { const col = cols[Math.floor(r() * 4)]; c.fillStyle = col; c.fillRect(x + 4, H - 100 - k * 50, 130, 48); c.fillStyle = shd(col, -0.25); for (let v = 0; v < 130; v += 10) c.fillRect(x + 6 + v, H - 98 - k * 50, 3, 44); } }
  } else {
    c.fillStyle = '#1a0a0e'; c.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 150) { c.fillStyle = '#5a0a14'; c.fillRect(x, 0, 90, H - 60); c.fillStyle = '#7a1420'; for (let k = 0; k < 6; k++) c.fillRect(x + k * 15, 0, 6, H - 60); c.fillStyle = '#2a1a10'; c.fillRect(x + 100, 0, 40, H); c.fillStyle = '#d0a020'; c.fillRect(x + 96, 40, 48, 10); c.fillRect(x + 96, H - 90, 48, 10); }
    for (let x = 60; x < W; x += 300) { c.fillStyle = '#d0a020'; c.font = 'bold 40px "Noto Sans TC",sans-serif'; c.textAlign = 'center'; c.fillText('龍', x, 160); c.strokeStyle = '#d0a020'; c.lineWidth = 3; c.beginPath(); c.arc(x, 145, 34, 0, TAU); c.stroke(); }
    for (let x = 30; x < W; x += 200) { c.fillStyle = 'rgba(255,170,60,.25)'; c.beginPath(); c.arc(x, 230, 30, 0, TAU); c.fill(); c.fillStyle = '#c02a2a'; c.beginPath(); c.ellipse(x, 230, 10, 14, 0, 0, TAU); c.fill(); }
  }
  return (BGS[th] = cv);
}
const FLOOR = { street: ['#4a4552', '#3a3542', '#d0c060'], factory: ['#5a5650', '#4a4640', '#8a8a80'], harbor: ['#7a6a5a', '#6a5a4a', '#5a4a3a'], hq: ['#3a1a1a', '#2a1010', '#d0a020'] };
function drawStage(c) {
  const L = layoutCache, W = GK.W, th = st.S.th, bg = bgLayer(th), k = scale();
  const bgH = L.floorTop - L.top + 6, bw = bg.width / 1.5, bh = bg.height / 1.5, sc = bgH / bh, off = (st.camX * k * 0.5) % (bw * sc);
  for (let x = -off; x < W; x += bw * sc) c.drawImage(bg, x, L.top, bw * sc, bgH);
  const F = FLOOR[th], fh = L.floorBot - L.floorTop + 30;
  const g = c.createLinearGradient(0, L.floorTop, 0, L.floorTop + fh); g.addColorStop(0, F[1]); g.addColorStop(1, F[0]); c.fillStyle = g; c.fillRect(0, L.floorTop, W, fh);
  c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1;
  const step = 90 * k; for (let x = -((st.camX * k) % step) - step; x < W + step; x += step) { c.beginPath(); c.moveTo(x, L.floorTop); c.lineTo(x - (W / 2 - x) * 0.25, L.floorTop + fh); c.stroke(); }
  for (let i = 1; i < 4; i++) { const y = L.floorTop + fh * (i * i) / 16; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  if (th === 'street') { c.fillStyle = F[2]; for (let x = -((st.camX * k) % (120 * k)); x < W; x += 120 * k) c.fillRect(x, L.floorTop + fh * 0.55, 50 * k, 4 * k); }
  c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, L.floorTop, W, 4);
}
function drawEntity(c, e, kind) {
  const k = scale(), q = scr(e.x, e.d, e.z), sc = k * ((e.b && e.b.scale) || (kind === 'p' ? 1 : 1)), L = kind === 'p' ? LOOK.hero : LOOK[e.id];
  // 影子
  const sq = scr(e.x, e.d, 0); c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(sq[0], sq[1], 20 * sc, 6 * sc, 0, 0, TAU); c.fill();
  c.save(); c.translate(q[0], q[1]); c.scale(sc * e.face, sc);
  if ((e.inv || 0) > 0 && kind === 'p' && Math.floor(st.time * 15) % 2) c.globalAlpha = 0.4;
  if (e.state === 'dead') c.globalAlpha = Math.max(0, e.t) * (Math.floor(e.t * 12) % 2 ? 1 : 0.4);
  const lying = e.state === 'down' ? (e.z > 0 ? 0.6 : 1) : e.state === 'dead' ? 1 : e.state === 'getup' ? 0.5 : 0;
  const st2 = kind === 'p' ? (e.grab ? (e.state === 'atk' ? 'atk' : 'grab') : e.state) : e.state === 'atk' ? 'atk' : e.state;
  const mv = kind === 'p' ? e.move : (e.kind === 'hit' ? (e.id === 'karate' || e.id === 'master' ? (e.combo % 2 ? 'kick' : 'jab') : 'jab') : e.kind === 'jkick' ? 'jkick' : e.kind);
  const hand = drawMan(c, L, lying ? 'hurt' : st2, kind === 'p' ? e.t : e.t, e.walk || 0, mv, lying);
  const w = kind === 'p' ? e.weapon : L.chain ? 'chain' : L.cane ? 'cane' : e.id === 'whip' ? 'whip' : e.id === 'knife' ? 'knife' : null;
  if (w && !lying) drawWeapon(c, w, hand, st2 === 'atk' ? (w === 'pipe' ? 2.4 - e.t * 8 : 0) : w === 'whip' || w === 'chain' ? 1.3 : -0.4);
  if ((e.hit || 0) > 0) { c.globalCompositeOperation = 'source-atop'; }
  c.restore();
  if ((e.hit || 0) > 0) { c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.ellipse(q[0], q[1] - 50 * sc, 22 * sc, 50 * sc, 0, 0, TAU); c.fill(); }
  if (e.state === 'atk' && e.kind === 'charge' && e.t < 0.45) GK.text('!', q[0], q[1] - 120 * sc, { size: 26, color: '#ff5a3a' });
  if (e.state === 'atk' && e.kind === 'stomp' && e.t < 0.6) GK.text('!!', q[0], q[1] - 140 * sc, { size: 26, color: '#ff5a3a' });
}
function drawProp(c, o) {
  const k = scale(), q = scr(o.x, o.d, 0);
  c.save(); c.translate(q[0], q[1]); c.scale(k, k);
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, 0, 22, 6, 0, 0, TAU); c.fill();
  if (o.kind === 'crate') { c.fillStyle = '#a86a30'; c.fillRect(-20, -40, 40, 40); c.strokeStyle = '#6a4018'; c.lineWidth = 3; c.strokeRect(-20, -40, 40, 40); c.beginPath(); c.moveTo(-20, -40); c.lineTo(20, 0); c.moveTo(20, -40); c.lineTo(-20, 0); c.stroke(); }
  else { const g = c.createLinearGradient(-16, 0, 16, 0); g.addColorStop(0, '#5a3a2a'); g.addColorStop(0.4, '#9a6a4a'); g.addColorStop(1, '#4a2a1a'); c.fillStyle = g; c.fillRect(-16, -44, 32, 44); c.fillStyle = '#3a3a3a'; c.fillRect(-16, -36, 32, 4); c.fillRect(-16, -12, 32, 4); c.fillStyle = '#7a5a3a'; c.beginPath(); c.ellipse(0, -44, 16, 5, 0, 0, TAU); c.fill(); }
  c.restore();
}
function drawItem(c, it) {
  const k = scale(), q = scr(it.x, it.d, it.z); c.save(); c.translate(q[0], q[1]); c.scale(k, k);
  const bob = Math.sin(st.time * 5) * 2;
  c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(0, it.z * 0, 14, 4, 0, 0, TAU); c.fill(); c.translate(0, -8 + bob);
  if (it.t === 'food') { c.fillStyle = '#eee'; c.beginPath(); c.ellipse(0, 2, 18, 5, 0, 0, TAU); c.fill(); c.fillStyle = '#c87a2a'; c.beginPath(); c.ellipse(0, -6, 14, 10, 0, 0, TAU); c.fill(); c.fillStyle = '#e0a050'; c.beginPath(); c.ellipse(-3, -9, 6, 4, 0, 0, TAU); c.fill(); }
  else if (it.t === 'snack') { c.fillStyle = '#d8a050'; c.beginPath(); c.arc(0, -8, 10, Math.PI, 0); c.fill(); c.fillStyle = '#5ab04a'; c.fillRect(-11, -8, 22, 3); c.fillStyle = '#7a3a1a'; c.fillRect(-10, -5, 20, 4); c.fillStyle = '#d8a050'; c.fillRect(-10, -1, 20, 4); }
  else if (it.t === 'cash') { c.fillStyle = '#8a6a3a'; c.beginPath(); c.ellipse(0, -8, 11, 10, 0, 0, TAU); c.fill(); c.fillStyle = '#ffd34a'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center'; c.fillText('$', 0, -4); }
  else drawWeapon(c, it.t, [-14, -4], 0);
  c.restore();
}
function drawFx(c) {
  for (const e of st.fx) {
    const q = scr(e.x, e.d, e.h), k = scale(), a = 1 - e.t / 0.5; c.globalAlpha = Math.max(0, a);
    if (e.k === 'hit') { c.fillStyle = '#fff6a0'; c.beginPath(); for (let i = 0; i < 10; i++) { const ang = i / 10 * TAU, r0 = (i % 2 ? 8 : 22) * k * (1 + e.t * 2); c.lineTo(q[0] + Math.cos(ang) * r0, q[1] + Math.sin(ang) * r0); } c.closePath(); c.fill(); }
    else if (e.k === 'block') { c.strokeStyle = '#8ad0ff'; c.lineWidth = 3; c.beginPath(); c.arc(q[0], q[1], 18 * k * (1 + e.t * 2), 0, TAU); c.stroke(); GK.text('擋', q[0], q[1] - 20 * k, { size: 16, color: '#8ad0ff' }); }
    else if (e.k === 'wood' || e.k === 'break') { for (let i = 0; i < 8; i++) { c.fillStyle = e.k === 'wood' ? '#a86a30' : '#9aa0aa'; c.fillRect(q[0] + Math.cos(i) * e.t * 120 * k, q[1] + Math.sin(i * 1.7) * e.t * 60 * k + e.t * e.t * 200 * k, 6 * k, 3 * k); } }
    else if (e.k === 'wave') { const g0 = scr(e.x, e.d, 0); c.strokeStyle = '#d8c8a8'; c.lineWidth = 6 * k; c.beginPath(); c.ellipse(g0[0], g0[1], 160 * k * e.t * 2, 26 * k * e.t * 2, 0, 0, TAU); c.stroke(); }
    c.globalAlpha = 1;
  }
  for (const kf of st.knives) { const q = scr(kf.x, kf.d, kf.z), k = scale(); c.save(); c.translate(q[0], q[1]); c.scale(k * Math.sign(kf.vx), k); c.fillStyle = '#e8eef4'; c.beginPath(); c.moveTo(0, -3); c.lineTo(22, 0); c.lineTo(0, 3); c.closePath(); c.fill(); c.fillStyle = '#3a2a1a'; c.fillRect(-8, -2, 8, 4); c.restore(); }
}
function bar(c, x, y, w, h, v, col, label) { c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(x - 2, y - 2, w + 4, h + 4); c.fillStyle = '#3a0a0a'; c.fillRect(x, y, w, h); c.fillStyle = col; c.fillRect(x, y, w * GK.clamp(v, 0, 1), h); c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(x, y, w * GK.clamp(v, 0, 1), h * 0.35); if (label) GK.text(label, x, y - 9, { size: 12, align: 'left' }); }
function drawHud(c) {
  const W = GK.W, p = st.p;
  c.fillStyle = 'rgba(10,8,16,.85)'; c.fillRect(0, 0, W, 58);
  // 小頭像
  c.save(); c.translate(26, 52); c.scale(0.42, 0.42); drawMan(c, LOOK.hero, 'idle', st.time, 0, null, 0); c.restore();
  GK.text(C.player.name + ' ×' + Math.max(0, p.lives), 52, 14, { size: 13, align: 'left' });
  bar(c, 52, 24, Math.min(170, W * 0.42), 10, p.hp / p.max, p.hp / p.max > 0.3 ? '#ffd34a' : '#ff4a3a');
  bar(c, 52, 40, Math.min(170, W * 0.42) * 0.7, 6, p.meter / 100, p.meter >= 100 ? (Math.floor(st.time * 8) % 2 ? '#7ad0ff' : '#fff') : '#4a8aff');
  GK.text(String(st.score).padStart(7, '0'), W - 104, 18, { size: 16, color: '#ffe9a8' });
  GK.text(C.stages[st.i].name, W - 104, 40, { size: 12, color: '#c8c0d8' });
  // 敵人血條（被打的那個、魔王）
  let tgt = null; if (st.boss && st.boss.state !== 'dead' && st.bossShow > 0) tgt = st.boss; else { let best = 0; for (const f of st.foes) if (f.hit > 0 || (f.state === 'hurt')) { tgt = f; best = 1; } }
  if (tgt) { const y = 64; c.fillStyle = 'rgba(10,8,16,.7)'; c.fillRect(W * 0.18, y, W * 0.64, 22); GK.text(foeCfg(tgt.id).name, W * 0.2, y + 11, { size: 12, align: 'left', color: tgt.b.boss ? '#ff9a8a' : '#fff' }); bar(c, W * 0.44, y + 6, W * 0.36, 9, tgt.hp / tgt.max, tgt.b.boss ? '#ff3a3a' : '#ff8a3a'); }
  if (st.combo >= 3) { c.globalAlpha = Math.min(1, st.comboT * 2); GK.text(st.combo + ' HIT!', W - 70, 110, { size: 24 + Math.min(10, st.combo), color: '#ffd34a' }); c.globalAlpha = 1; }
  if (st.go > 0 && Math.floor(st.go * 4) % 2) GK.text('GO ▶', W - 70, layoutCache.top + layoutCache.sh * 0.3, { size: 30, color: '#ffe14d' });
  if (st.msgT > 0) { c.globalAlpha = Math.min(1, st.msgT * 2); GK.text(st.msg, W / 2, layoutCache.top + 60, { size: 17, color: '#ffe9a8' }); c.globalAlpha = 1; }
  if (st.introT > 0) { c.globalAlpha = Math.min(1, st.introT); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, layoutCache.top + layoutCache.sh * 0.25, W, 80); GK.text('第 ' + (st.i + 1) + ' 關', W / 2, layoutCache.top + layoutCache.sh * 0.25 + 22, { size: 14, color: '#ffb0a0' }); GK.text(C.stages[st.i].name, W / 2, layoutCache.top + layoutCache.sh * 0.25 + 52, { size: 28 }); c.globalAlpha = 1; }
  if (st.bossIntro > 0) { const a = Math.min(1, st.bossIntro * 2, (2.6 - st.bossIntro) * 4), B = C.bosses[BOSS_IDS.indexOf(st.S.boss)]; c.globalAlpha = Math.max(0, a); c.fillStyle = 'rgba(60,0,0,.75)'; c.fillRect(0, layoutCache.top + layoutCache.sh * 0.18, W, 100); GK.text('WARNING', W / 2, layoutCache.top + layoutCache.sh * 0.18 + 20, { size: 14, color: '#ff8a7a' }); GK.text(B.name, W / 2, layoutCache.top + layoutCache.sh * 0.18 + 50, { size: 28 }); GK.text('「' + B.say + '」', W / 2, layoutCache.top + layoutCache.sh * 0.18 + 80, { size: 13, color: '#ffd9d0' }); c.globalAlpha = 1; }
}

// ================= 場景 =================
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🕹️ 左下搖桿走位，右下拳頭連打三下', '🦘 跳起來再按攻擊是飛踢', '🤼 走進被打暈的敵人會抓住他，再按攻擊膝擊、摔出去', '🔥 必殺技打一圈（集滿藍條不扣血）'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('select'); } }] }); },
  draw(c) { layoutCache = layout(); if (GK.img('bg')) GK.background('bg', ['#1a0a2a', '#05020a']); else { const bg = bgLayer('street'), h = GK.H * 0.7; c.fillStyle = '#05020a'; c.fillRect(0, 0, GK.W, GK.H); c.drawImage(bg, -(GK.t * 20) % 400, GK.H - h, h * bg.width / bg.height, h); } }
});
GK.scene('select', {
  enter() {
    GK.menu({ title: '選擇關卡', subtitle: save.best ? '最高分 ' + save.best : '一關一關打過去',
      buttons: STAGES.map(function (S, i) { const open = i === 0 || save.clear.indexOf(i - 1) >= 0; return { text: (open ? '' : '🔒 ') + (i + 1) + '. ' + C.stages[i].name + (save.clear.indexOf(i) >= 0 ? ' ✔' : ''), style: open ? (save.clear.indexOf(i) >= 0 ? 'blue' : '') : 'gray', onClick() { if (!open) { GK.toast('先通過前一關', '#ff9c9c'); return; } GK.go('play', { i: i }); } }; }) });
  },
  draw(c) { c.fillStyle = '#0a0612'; c.fillRect(0, 0, GK.W, GK.H); }
});
let btnA = null, btnJ = null, btnS = null, stick = null;
GK.scene('play', { pausable: true,
  enter(arg) { arg = arg || { i: st ? st.i : 0 }; startStage(arg.i || 0, arg.keep || null); stick = GK.joystick('left'); btnA = GK.vbutton('拳', 0.86, 0.86, 40, '#e0402a'); btnJ = GK.vbutton('跳', 0.66, 0.92, 30, '#3a8ae0'); btnS = GK.vbutton('必殺', 0.86, 0.7, 28, '#e0a020'); GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; layoutCache = layout(); const L = layoutCache, W = GK.W, H = GK.H;
    if (L.land) { btnA.fx = 1 - 60 / W; btnA.fy = 1 - 70 / H; btnJ.fx = 1 - 150 / W; btnJ.fy = 1 - 46 / H; btnS.fx = 1 - 56 / W; btnS.fy = 1 - 160 / H; }
    else { const cy = L.ctrlY + (H - L.ctrlY) / 2; btnA.fx = 1 - 70 / W; btnA.fy = (cy + 20) / H; btnJ.fx = 1 - 168 / W; btnJ.fy = (cy + 50) / H; btnS.fx = 1 - 150 / W; btnS.fy = (cy - 50) / H; }
    const k = GK.keys;
    const inp = { mx: GK.clamp(stick.x * 1.3 + (k.ArrowRight || k.d ? 1 : 0) - (k.ArrowLeft || k.a ? 1 : 0), -1, 1), my: GK.clamp(stick.y * 1.3 + (k.ArrowDown || k.s ? 1 : 0) - (k.ArrowUp || k.w ? 1 : 0), -1, 1), atk: btnA.pressed || !!k.j, jump: btnJ.pressed || !!k.k, special: btnS.pressed || !!k.l };
    if (Math.abs(inp.mx) < 0.25) inp.mx = 0; if (Math.abs(inp.my) < 0.25) inp.my = 0;
    if (k.j) k.j = false; if (k.k) k.k = false; if (k.l) k.l = false;
    step(Math.min(dt, 0.05), inp);
  },
  draw(c) {
    if (!st) return; layoutCache = layout(); const L = layoutCache, W = GK.W, H = GK.H;
    c.fillStyle = '#05030a'; c.fillRect(0, 0, W, H);
    c.save(); c.beginPath(); c.rect(0, L.top, W, L.sh); c.clip();
    drawStage(c);
    const list = [];
    st.props.forEach(function (o) { if (!o.broke) list.push({ d: o.d, f: function () { drawProp(c, o); } }); });
    st.items.forEach(function (it) { list.push({ d: it.d - 1, f: function () { drawItem(c, it); } }); });
    st.foes.forEach(function (f) { list.push({ d: f.d, f: function () { drawEntity(c, f, 'f'); } }); });
    list.push({ d: st.p.d + 0.1, f: function () { drawEntity(c, st.p, 'p'); } });
    list.sort(function (a, b) { return a.d - b.d; }).forEach(function (o) { o.f(); });
    drawFx(c);
    if (st.lockL != null) { c.fillStyle = 'rgba(255,60,60,.25)'; c.fillRect(0, L.top, 4, L.sh); c.fillRect(W - 4, L.top, 4, L.sh); }
    c.restore();
    if (!L.land) { const g = c.createLinearGradient(0, L.ctrlY, 0, H); g.addColorStop(0, '#1a1424'); g.addColorStop(1, '#0a0810'); c.fillStyle = g; c.fillRect(0, L.ctrlY, W, H - L.ctrlY); c.fillStyle = '#3a2a4a'; c.fillRect(0, L.ctrlY, W, 2); if (!stick.id && st.time < 20) GK.text('← 這半邊拖曳走位 →', W * 0.25, L.ctrlY + (H - L.ctrlY) / 2, { size: 13, color: '#8a7aa0' }); }
    drawHud(c);
  }
});
GK.scene('clear', {
  enter() { const last = st.i === STAGES.length - 1;
    GK.menu({ title: last ? '黑龍幫覆滅！' : '過關！', subtitle: C.stages[st.i].name + '・分數 ' + st.score, lines: last ? [C.ending.text, '最高分 ' + save.best] : ['剩下 ' + st.p.lives + ' 條命，血量會帶到下一關'],
      buttons: (last ? [] : [{ text: '下一關', onClick() { const keep = Object.assign({}, st.p); keep.hp = Math.min(keep.max, keep.hp + 40); GK.go('play', { i: st.i + 1, keep: keep }); } }]).concat([{ text: '選擇關卡', style: 'blue', onClick() { GK.go('select'); } }]) }); },
  draw(c) { c.fillStyle = '#0a0612'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.scene('over', {
  enter() { GK.menu({ title: 'GAME OVER', subtitle: C.stages[st.i].name + '・分數 ' + st.score, lines: ['小提示：', '・敵人圍上來時，跳開或用必殺技解圍', '・把敵人抓住摔向其他人，一次撞倒一群', '・木箱裡常有食物和武器'], buttons: [{ text: '接關（這一關重來）', onClick() { GK.go('play', { i: st.i }); } }, { text: '選擇關卡', style: 'gray', onClick() { GK.go('select'); } }] }); },
  draw(c) { c.fillStyle = '#1a0408'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
