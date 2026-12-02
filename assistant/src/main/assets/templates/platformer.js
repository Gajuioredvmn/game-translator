// 範本：橫向跳躍（像瑪利歐）：左右鍵＋跳，踩敵人、吃金幣、問號磚出道具，終點旗子過關，關卡自動產生、越來越難
(function () {
const C = GK.config({
  title: '跳跳大冒險', subtitle: '衝到終點旗子！', story: '', lives: 3,
  colors: { top: '#5ec8ff', bottom: '#bfeaff', ground: '#7a4a24', grass: '#4cc04c', brick: '#c8642a' },
  player: { name: '小英雄', emoji: '🧒', speed: 170, jump: 430 },
  enemies: [
    { id: 'walker', name: '蘑菇怪', emoji: '🍄', speed: 40, stompable: true },
    { id: 'shell', name: '烏龜', emoji: '🐢', speed: 55, stompable: true },
    { id: 'spiky', name: '刺刺', emoji: '🦔', speed: 35, stompable: false },
    { id: 'bird', name: '飛鳥', emoji: '🐦', speed: 70, stompable: true, flying: true }
  ],
  coin: { name: '金幣', emoji: '🪙' },
  powerup: { name: '大力星', emoji: '⭐', desc: '無敵 8 秒' },
  goal: { name: '終點', emoji: '🚩' }
});
const TS = 32; let s;
function genLevel(n) {
  const len = 90 + n * 15, rows = Math.floor((GK.H - 150) / TS); const g = []; const ents = [];
  for (let x = 0; x < len; x++) g.push(new Array(rows).fill(0));
  let h = 3, x = 0;
  while (x < len) {
    const seg = GK.randi(4, 9);
    const gap = x > 10 && x < len - 12 && Math.random() < 0.25 + n * 0.02;
    for (let i = 0; i < seg && x < len; i++, x++) {
      if (gap && i < Math.min(2 + Math.floor(n / 3), 4)) continue;
      for (let y = 0; y < h; y++) g[x][rows - 1 - y] = y === h - 1 ? 1 : 2;
      if (x > 8 && x < len - 8 && i === 2 && Math.random() < 0.35 + n * 0.03) { const e = GK.pick(C.enemies.filter((e, j) => j <= 1 + Math.floor(n / 2))); ents.push({ t: 'foe', x: x * TS, y: (rows - h - (e.flying ? 3 : 1)) * TS, def: e }); }
      if (!gap && Math.random() < 0.15) ents.push({ t: 'coin', x: x * TS + 8, y: (rows - h - 2) * TS + 8 });
    }
    if (!gap) h = GK.clamp(h + GK.randi(-1, 1), 2, Math.min(rows - 5, 6));
    if (x > 10 && x < len - 10 && Math.random() < 0.5) { const px = x - GK.randi(2, 5), py = rows - h - GK.randi(3, 4), w = GK.randi(2, 4); for (let i = 0; i < w; i++) if (g[px + i]) { g[px + i][py] = Math.random() < 0.3 ? 4 : 3; if (Math.random() < 0.5) ents.push({ t: 'coin', x: (px + i) * TS + 8, y: (py - 1) * TS + 8 }); } }
    if (x > 15 && x < len - 10 && n > 1 && Math.random() < 0.12) { const sx = x - 2; const top = rows - h; if (g[sx] && g[sx][top] === 0 && g[sx][top + 1]) g[sx][top] = 5; }
  }
  for (let y = 0; y < rows; y++) { g[len - 1][y] = 2; }
  return { g, ents, len, rows, goalX: (len - 4) * TS };
}
function solid(t) { return t === 1 || t === 2 || t === 3 || t === 4 || t === 6; }
function tileAt(px, py) { const x = Math.floor(px / TS), y = Math.floor(py / TS); if (x < 0 || x >= s.lv.len) return 2; if (y < 0) return 0; if (y >= s.lv.rows) return 0; return s.lv.g[x][y]; }
function startLevel() {
  s.lv = genLevel(s.level); s.p = { x: 2 * TS, y: 0, vx: 0, vy: 0, w: 22, h: 28, onG: false, face: 1, inv: 1, star: 0 };
  s.foes = s.lv.ents.filter(e => e.t === 'foe').map(e => ({ x: e.x, y: e.y, vx: -GK.num(e.def.speed, 40), w: 24, h: 24, def: e.def, fly: !!e.def.flying, t: 0, by: e.y }));
  s.coins = s.lv.ents.filter(e => e.t === 'coin').map(e => ({ x: e.x, y: e.y }));
  s.items = []; s.cam = 0; s.done = false; GK.toast('第 ' + s.level + ' 關', '#fff');
}
function die() { if (s.p.inv > 0 || s.p.star > 0) return; s.lives--; GK.sfx('lose'); GK.shake(8, 0.4); GK.flash('#f00', 0.3); if (s.lives <= 0) { GK.go('over'); return; } s.p.x = Math.max(2 * TS, s.p.x - 6 * TS); s.p.y = 0; s.p.vy = 0; s.p.inv = 2; }
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '◀ ▶ 左右移動，右下跳', '👟 踩敵人頭頂打倒它（' + C.enemies.filter(e => e.stompable === false).map(e => e.emoji).join('') + ' 不能踩）', '❓ 頂問號磚出' + C.powerup.name, C.goal.emoji + ' 碰到終點過關，越來越難'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 10); }
});
GK.scene('play', { pausable: true,
  enter() { s = { level: 1, lives: GK.num(C.lives, 3, 1, 9), score: 0, coinsN: 0 }; startLevel();
    this.L = GK.vbutton('◀', 0.13, 0.92, 36, '#5a6a8a'); this.R = GK.vbutton('▶', 0.36, 0.92, 36, '#5a6a8a'); this.J = GK.vbutton('跳', 0.84, 0.9, 42, '#ff5a5a'); GK.music(true); },
  update(dt) {
    const p = s.p, k = GK.keys; if (s.done) return;
    const left = this.L.down || k.ArrowLeft, right = this.R.down || k.ArrowRight, jump = this.J.pressed || k[' '];
    const spd = GK.num(C.player.speed, 170, 80, 320); p.vx = (right ? spd : 0) - (left ? spd : 0); if (p.vx) p.face = p.vx > 0 ? 1 : -1;
    if (jump && p.onG) { p.vy = -GK.num(C.player.jump, 430, 250, 650); p.onG = false; GK.sfx('jump'); }
    if (!this.J.down && !k[' '] && p.vy < -150) p.vy = -150;
    p.vy = Math.min(p.vy + 1300 * dt, 700); if (p.inv > 0) p.inv -= dt; if (p.star > 0) p.star -= dt;
    // 水平
    p.x += p.vx * dt; const hx = p.vx > 0 ? p.x + p.w / 2 : p.x - p.w / 2;
    for (const yy of [p.y - p.h / 2 + 2, p.y + p.h / 2 - 2]) if (solid(tileAt(hx, yy))) { p.x = p.vx > 0 ? Math.floor(hx / TS) * TS - p.w / 2 - 0.01 : (Math.floor(hx / TS) + 1) * TS + p.w / 2 + 0.01; }
    // 垂直
    p.y += p.vy * dt; p.onG = false;
    for (const xx of [p.x - p.w / 2 + 3, p.x + p.w / 2 - 3]) {
      if (p.vy >= 0) { const t = tileAt(xx, p.y + p.h / 2); if (solid(t)) { p.y = Math.floor((p.y + p.h / 2) / TS) * TS - p.h / 2; p.vy = 0; p.onG = true; } else if (t === 5) die(); }
      else { const ty = p.y - p.h / 2, t = tileAt(xx, ty); if (solid(t)) { const tx = Math.floor(xx / TS), tyy = Math.floor(ty / TS); p.y = (tyy + 1) * TS + p.h / 2; p.vy = 0;
        if (t === 4) { s.lv.g[tx][tyy] = 6; s.items.push({ x: tx * TS + 16, y: tyy * TS - 14, vy: -200 }); GK.sfx('powerup'); }
        else if (t === 3 && Math.random() < 0.3) { s.coinsN++; s.score += 10; GK.floatText(tx * TS + 16 - s.cam, tyy * TS, '+10', '#ffd34d'); GK.sfx('coin'); } break; } }
    }
    if (p.y > s.lv.rows * TS + 60) die();
    // 敵人
    for (const f of s.foes) { if (f.dead) continue; f.t += dt;
      if (f.fly) { f.x += f.vx * dt; f.y = f.by + Math.sin(f.t * 2) * 30; }
      else { f.vy = Math.min((f.vy || 0) + 1300 * dt, 700); f.x += f.vx * dt; const fx = f.vx > 0 ? f.x + 12 : f.x - 12; if (solid(tileAt(fx, f.y)) || !solid(tileAt(fx, f.y + 20))) { f.vx = -f.vx; } f.y += f.vy * dt; if (solid(tileAt(f.x, f.y + 12))) { f.y = Math.floor((f.y + 12) / TS) * TS - 12; f.vy = 0; } }
      if (Math.abs(f.x - p.x) < 22 && Math.abs(f.y - p.y) < 24) {
        if (p.star > 0) { f.dead = true; s.score += 100; GK.burst(f.x - s.cam, f.y, { count: 20 }); GK.sfx('explode'); }
        else if (p.vy > 0 && p.y < f.y - 6 && f.def.stompable !== false) { f.dead = true; p.vy = -300; s.score += 100; GK.floatText(f.x - s.cam, f.y, '+100', '#ffd34d'); GK.burst(f.x - s.cam, f.y, { count: 14, color: '#fff' }); GK.sfx('hit'); }
        else die(); } }
    // 金幣、道具
    for (const c of s.coins) if (!c.got && Math.abs(c.x + 8 - p.x) < 20 && Math.abs(c.y + 8 - p.y) < 22) { c.got = true; s.coinsN++; s.score += 10; GK.sfx('coin'); if (s.coinsN % 50 === 0) { s.lives++; GK.toast('❤ +1'); } }
    for (const it of s.items) { it.vy += 900 * dt; it.y += it.vy * dt; if (solid(tileAt(it.x, it.y + 12))) { it.y = Math.floor((it.y + 12) / TS) * TS - 12; it.vy = 0; } if (!it.got && Math.abs(it.x - p.x) < 24 && Math.abs(it.y - p.y) < 26) { it.got = true; p.star = 8; GK.toast(C.powerup.name + '！' + (C.powerup.desc || ''), '#ffd34d'); GK.sfx('powerup'); } }
    // 終點
    if (p.x > s.lv.goalX && !s.done) { s.done = true; s.score += 500 + s.level * 100; GK.sfx('win'); GK.burst(p.x - s.cam, p.y, { count: 60, colors: ['#ffd34d', '#ff5aa5', '#5ab4ff'] }); GK.toast('🎉 過關！', '#ffd34d'); setTimeout(() => { if (GK.current() === 'play') { s.level++; startLevel(); } }, 1800); }
    s.cam = GK.clamp(p.x - GK.W * 0.4, 0, s.lv.len * TS - GK.W);
    GK.hud.set('❤', s.lives); GK.hud.set('🪙', s.coinsN); GK.hud.set('關', s.level); GK.hud.set('分', s.score);
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom], 0); const cam = s.cam, lv = s.lv;
    const x0 = Math.max(0, Math.floor(cam / TS)), x1 = Math.min(lv.len, x0 + Math.ceil(GK.W / TS) + 2);
    for (let x = x0; x < x1; x++) for (let y = 0; y < lv.rows; y++) { const t = lv.g[x][y]; if (!t) continue; const X = x * TS - cam, Y = y * TS;
      if (t === 1) { c.fillStyle = C.colors.ground; c.fillRect(X, Y, TS, TS); c.fillStyle = C.colors.grass; c.fillRect(X, Y, TS, 9); }
      else if (t === 2) { c.fillStyle = C.colors.ground; c.fillRect(X, Y, TS, TS); c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(X + 4, Y + 6, 6, 4); }
      else if (t === 3) { GK.roundRect(X + 1, Y + 1, TS - 2, TS - 2, 4, C.colors.brick, 'rgba(0,0,0,.3)'); }
      else if (t === 4) { GK.roundRect(X + 1, Y + 1, TS - 2, TS - 2, 5, '#ffc23d', '#a86b00'); GK.text('?', X + 16, Y + 17, { size: 20 }); }
      else if (t === 6) { GK.roundRect(X + 1, Y + 1, TS - 2, TS - 2, 5, '#9a7a5a', '#5a4030'); }
      else if (t === 5) { c.fillStyle = '#ddd'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(X + i * 11, Y + TS); c.lineTo(X + i * 11 + 5, Y + 10); c.lineTo(X + i * 11 + 11, Y + TS); c.fill(); } } }
    GK.sprite('goal', lv.goalX + 16 - cam, (lv.rows - 4) * TS, 64, C.goal.emoji);
    for (const co of s.coins) if (!co.got && co.x - cam > -20 && co.x - cam < GK.W + 20) GK.sprite('coin', co.x + 8 - cam, co.y + 8 + Math.sin(GK.t * 4 + co.x) * 2, 20, C.coin.emoji, { shadow: false });
    for (const it of s.items) if (!it.got) GK.sprite('powerup', it.x - cam, it.y, 28, C.powerup.emoji, { shadow: false });
    for (const f of s.foes) if (!f.dead) GK.sprite('enemy_' + f.def.id, f.x - cam, f.y, 30, f.def.emoji, { flip: f.vx > 0 });
    const p = s.p; if (!(p.inv > 0 && Math.floor(GK.t * 14) % 2)) { if (p.star > 0) { c.fillStyle = 'hsla(' + (GK.t * 600 % 360) + ',100%,60%,.45)'; c.beginPath(); c.arc(p.x - cam, p.y, 22, 0, 7); c.fill(); } GK.sprite('player', p.x - cam, p.y - 3, 36, C.player.emoji, { flip: p.face < 0 }); }
  }
});
GK.scene('over', {
  enter() { GK.music(false); const b = GK.best(s.score); GK.menu({ title: 'GAME OVER', subtitle: '第 ' + s.level + ' 關・分數 ' + s.score, lines: [b.isNew ? '🏆 新紀錄！' : '最高分 ' + b.best], buttons: [{ text: '再玩一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
