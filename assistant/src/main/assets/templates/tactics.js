// 範本：戰棋（像火焰紋章）：格子地圖、點角色看移動範圍、移動後攻擊、職業相剋（射程）、敵方回合 AI、過關升級、關卡無限
(function () {
const C = GK.config({
  title: '英雄戰記', subtitle: '帶領小隊打贏每一場仗', story: '',
  colors: { top: '#2a3a2a', bottom: '#0e140e', grass: '#4d7a3a', grass2: '#45703a', forest: '#2f5a2a', water: '#2a5a8a', rock: '#6a6a6a' },
  units: [
    { id: 'knight', name: '騎士', emoji: '🛡️', hp: 30, atk: 9, def: 6, move: 4, range: 1 },
    { id: 'archer', name: '弓手', emoji: '🏹', hp: 20, atk: 8, def: 2, move: 4, range: 2 },
    { id: 'mage', name: '法師', emoji: '🧙', hp: 18, atk: 11, def: 1, move: 3, range: 2 },
    { id: 'hero', name: '劍士', emoji: '⚔️', hp: 26, atk: 10, def: 4, move: 5, range: 1 }
  ],
  enemies: [
    { id: 'goblin', name: '哥布林', emoji: '👺', hp: 16, atk: 7, def: 2, move: 4, range: 1 },
    { id: 'orc', name: '獸人', emoji: '👹', hp: 26, atk: 9, def: 4, move: 3, range: 1 },
    { id: 'skel', name: '骷髏弓手', emoji: '💀', hp: 14, atk: 7, def: 1, move: 4, range: 2 }
  ],
  boss: { name: '魔將軍', emoji: '😈', hp: 50, atk: 13, def: 6, move: 3, range: 1 }
});
const COLS = 8, ROWS = 10; let s;
function cs() { return Math.min(GK.W / COLS, (GK.H - 200) / ROWS); }
function org() { const c = cs(); return { x: (GK.W - c * COLS) / 2, y: 90 }; }
function tileCost(t) { return t === 1 ? 2 : t >= 2 ? 99 : 1; }
function unitAt(x, y) { return s.units.find(u => u.hp > 0 && u.x === x && u.y === y); }
function reach(u) { const R = new Map([[u.x + ',' + u.y, 0]]); const q = [[u.x, u.y]]; while (q.length) { const [x, y] = q.shift(); const d = R.get(x + ',' + y);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue; const nd = d + tileCost(s.map[ny][nx]); const o = unitAt(nx, ny); if (nd > GK.num(u.d.move, 4) || (o && o.side !== u.side)) continue; if (!R.has(nx + ',' + ny) || R.get(nx + ',' + ny) > nd) { R.set(nx + ',' + ny, nd); q.push([nx, ny]); } } }
  for (const k of [...R.keys()]) { const [x, y] = k.split(',').map(Number); const o = unitAt(x, y); if (o && o !== u) R.delete(k); } return R; }
function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
function inRange(a, b) { const d = dist(a, b); return d >= 1 && d <= GK.num(a.d.range, 1); }
function fight(a, b) {
  const hit = (x, y) => { const terr = s.map[y.y][y.x] === 1 ? 2 : 0; const dmg = Math.max(1, Math.round(x.atk - y.def - terr + GK.randi(-1, 2))); y.hp -= dmg; y.hit = 0.3; const p = pos(y.x, y.y); GK.floatText(p.x, p.y - 20, dmg, '#fff', 20); GK.burst(p.x, p.y, { count: 10, colors: ['#fff', '#ffd34d'], speed: 140 }); GK.sfx('hit');
    if (y.hp <= 0) { GK.sfx('explode'); GK.burst(p.x, p.y, { count: 30, colors: ['#ff6a3d', '#ffd34d'], speed: 200 }); if (x.side === 'p') { x.exp += y.boss ? 100 : 40; if (x.exp >= 100) { x.exp -= 100; x.lv++; x.max += 3; x.hp = Math.min(x.max, x.hp + 5); x.atk += 1; x.def += 1; GK.toast(x.d.name + ' 升級！', '#ffd34d'); GK.sfx('levelup'); } } } };
  hit(a, b); GK.shake(4, 0.12); if (b.hp > 0 && inRange(b, a)) setTimeout(() => { if (a.hp > 0 && b.hp > 0) hit(b, a); }, 250);
}
function pos(x, y) { const c = cs(), o = org(); return { x: o.x + x * c + c / 2, y: o.y + y * c + c / 2 }; }
function newStage() {
  s.map = []; for (let y = 0; y < ROWS; y++) { s.map.push([]); for (let x = 0; x < COLS; x++) { const r = Math.random(); s.map[y].push(y > 1 && y < ROWS - 2 ? (r < 0.15 ? 1 : r < 0.2 ? 2 : r < 0.24 ? 3 : 0) : 0); } }
  const alive = s.team.filter(u => u.hp > 0); alive.forEach((u, i) => { u.x = 1 + i * 2; u.y = ROWS - 1; u.hp = u.max; u.done = false; s.map[u.y][u.x] = 0; });
  s.units = alive.slice();
  const n = 3 + s.stage; const foes = []; for (let i = 0; i < n; i++) { const d = GK.pick(C.enemies); const k = 1 + (s.stage - 1) * 0.15; foes.push(mk(d, 'e', GK.randi(0, COLS - 1), GK.randi(0, 2), k)); }
  if (s.stage % 3 === 0) { const b = mk(C.boss, 'e', 3, 0, 1 + s.stage * 0.1); b.boss = true; foes.push(b); GK.toast('👹 ' + C.boss.name + ' 坐鎮！', '#ff6b6b'); }
  foes.forEach(f => { while (unitAt(f.x, f.y) || foes.some(g => g !== f && g.x === f.x && g.y === f.y)) { f.x = GK.randi(0, COLS - 1); f.y = GK.randi(0, 2); } s.map[f.y][f.x] = 0; });
  s.units = alive.concat(foes); s.sel = null; s.phase = 'p'; GK.toast('第 ' + s.stage + ' 戰', '#ffd34d');
}
function mk(d, side, x, y, k) { const hp = Math.round(GK.num(d.hp, 20) * k); return { d, side, x, y, hp, max: hp, atk: GK.num(d.atk, 8) * k, def: GK.num(d.def, 2) * k, lv: 1, exp: 0, hit: 0, done: false }; }
function enemyTurn() {
  const foes = s.units.filter(u => u.side === 'e' && u.hp > 0); let i = 0;
  const step = () => { if (GK.current() !== 'play') return; if (i >= foes.length) { s.phase = 'p'; s.units.forEach(u => u.done = false); GK.toast('我方回合', '#7fdcff'); check(); return; }
    const f = foes[i++]; if (f.hp <= 0) return step(); const targets = s.units.filter(u => u.side === 'p' && u.hp > 0); if (!targets.length) return;
    const R = reach(f); let best = null, bs = 1e9;
    for (const k of R.keys()) { const [x, y] = k.split(',').map(Number); for (const t of targets) { const d = Math.abs(t.x - x) + Math.abs(t.y - y); const sc = (d >= 1 && d <= GK.num(f.d.range, 1)) ? -100 + t.hp : d; if (sc < bs) { bs = sc; best = { x, y, t }; } } }
    if (best) { f.x = best.x; f.y = best.y; if (inRange(f, best.t)) setTimeout(() => { fight(f, best.t); setTimeout(() => { check(); step(); }, 600); }, 250); else setTimeout(step, 250); } else step(); };
  setTimeout(step, 500);
}
function check() { if (!s.units.some(u => u.side === 'e' && u.hp > 0)) { s.stage++; s.score += 100 * s.stage; GK.sfx('win'); GK.toast('🎉 勝利！', '#ffd34d'); setTimeout(() => { if (GK.current() === 'play') newStage(); }, 1500); s.phase = 'wait'; return true; }
  if (!s.units.some(u => u.side === 'p' && u.hp > 0)) { GK.go('over'); return true; } return false; }
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👆 點我方角色看移動範圍（藍色）', '👆 點藍格移動，點紅格的敵人攻擊', '🌲 森林減傷、🪨 岩石和🌊水不能走', '✅ 全部行動完按「結束回合」'].filter(Boolean), buttons: [{ text: '出征', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 8); }
});
GK.scene('play', { pausable: true,
  enter() { s = { stage: 1, score: 0, team: C.units.slice(0, 4).map(d => mk(d, 'p', 0, 0, 1)) }; newStage(); this.end = GK.vbutton('結束', 0.85, 0.94, 30, '#5ab4ff'); GK.music(true); },
  update(dt) { s.units.forEach(u => { if (u.hit > 0) u.hit -= dt; });
    if (s.phase !== 'p') return; const p = GK.pointer;
    if (this.end.pressed) { s.sel = null; s.phase = 'e'; GK.toast('敵方回合', '#ff8a8a'); enemyTurn(); return; }
    if (!p.pressed) return; const c = cs(), o = org(); const x = Math.floor((p.x - o.x) / c), y = Math.floor((p.y - o.y) / c); if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
    const u = unitAt(x, y);
    if (s.sel && s.sel.moved) { if (u && u.side === 'e' && inRange(s.sel, u)) { fight(s.sel, u); s.sel.done = true; s.sel = null; setTimeout(check, 600); } else { s.sel.done = true; s.sel = null; } this.autoEnd(); return; }
    if (u && u.side === 'p' && !u.done) { s.sel = u; s.R = reach(u); GK.sfx('click'); return; }
    if (s.sel && u && u.side === 'e' && inRange(s.sel, u)) { fight(s.sel, u); s.sel.done = true; s.sel = null; setTimeout(check, 600); this.autoEnd(); return; }
    if (s.sel && s.R.has(x + ',' + y) && !u) { s.sel.x = x; s.sel.y = y; s.sel.moved = true; GK.sfx('jump'); const can = s.units.some(e => e.side === 'e' && e.hp > 0 && inRange(s.sel, e)); if (!can) { s.sel.done = true; s.sel.moved = false; s.sel = null; this.autoEnd(); } return; }
    s.sel = null; },
  autoEnd() { s.units.forEach(u => { if (u.done) u.moved = false; }); if (s.units.filter(u => u.side === 'p' && u.hp > 0).every(u => u.done) && s.phase === 'p') { s.phase = 'e'; setTimeout(() => { GK.toast('敵方回合', '#ff8a8a'); enemyTurn(); }, 700); } },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom]); const sz = cs(), o = org(); const col = C.colors;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { const t = s.map[y][x]; c.fillStyle = t === 1 ? col.forest : t === 2 ? col.rock : t === 3 ? col.water : (x + y) % 2 ? col.grass : col.grass2; c.fillRect(o.x + x * sz, o.y + y * sz, sz, sz);
      if (t) { c.font = sz * 0.6 + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000'; c.globalAlpha = 0.8; c.fillText(t === 1 ? '🌲' : t === 2 ? '🪨' : '🌊', o.x + x * sz + sz / 2, o.y + y * sz + sz / 2); c.globalAlpha = 1; } }
    if (s.sel && !s.sel.moved && s.R) for (const k of s.R.keys()) { const [x, y] = k.split(',').map(Number); c.fillStyle = 'rgba(90,180,255,.35)'; c.fillRect(o.x + x * sz + 1, o.y + y * sz + 1, sz - 2, sz - 2); }
    if (s.sel) s.units.filter(e => e.side === 'e' && e.hp > 0 && inRange(s.sel, e)).forEach(e => { c.fillStyle = 'rgba(255,80,80,.45)'; c.fillRect(o.x + e.x * sz + 1, o.y + e.y * sz + 1, sz - 2, sz - 2); });
    for (const u of s.units) { if (u.hp <= 0) continue; const p = pos(u.x, u.y); c.globalAlpha = u.done ? 0.55 : 1;
      c.fillStyle = u.side === 'p' ? 'rgba(90,180,255,.5)' : 'rgba(255,90,90,.5)'; c.beginPath(); c.ellipse(p.x, p.y + sz * 0.3, sz * 0.38, sz * 0.12, 0, 0, 7); c.fill();
      GK.sprite((u.side === 'p' ? 'unit_' : u.boss ? 'boss' : 'enemy_') + (u.boss ? '' : u.d.id), p.x, p.y - 2, sz * (u.boss ? 1.05 : 0.85), u.d.emoji, { hurt: u.hit > 0, shadow: false });
      GK.bar(p.x - sz * 0.4, p.y + sz * 0.36, sz * 0.8, 4, u.hp / u.max, u.side === 'p' ? '#4ade80' : '#f87171'); c.globalAlpha = 1; if (s.sel === u) { c.strokeStyle = '#ffd34d'; c.lineWidth = 3; c.strokeRect(o.x + u.x * sz + 2, o.y + u.y * sz + 2, sz - 4, sz - 4); } }
    const info = s.sel || null; if (info) GK.text(info.d.name + ' Lv' + info.lv + '　HP ' + info.hp + '/' + info.max + '　攻 ' + Math.round(info.atk) + '　防 ' + Math.round(info.def) + '　移 ' + info.d.move + '　射程 ' + info.d.range, GK.W / 2, o.y + sz * ROWS + 22, { size: 12 });
    GK.text(s.phase === 'p' ? '我方回合' : '敵方回合…', 60, GK.H - 40, { size: 16, color: s.phase === 'p' ? '#7fdcff' : '#ff8a8a' });
    GK.hud.set('戰', s.stage); GK.hud.set('分', s.score);
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const b = GK.best(s.stage); GK.menu({ title: '全軍覆沒', subtitle: '打到第 ' + s.stage + ' 戰', lines: [b.isNew ? '🏆 新紀錄！' : '最佳紀錄第 ' + b.best + ' 戰'], buttons: [{ text: '再次出征', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
