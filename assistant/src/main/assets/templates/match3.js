// 範本：三消益智：滑動交換、連鎖、四消變炸彈、五消彩虹、步數內達標過關，無限關卡
(function () {
const C = GK.config({
  title: '寶石消消樂', subtitle: '三個一樣就消除！', story: '', cols: 7, rows: 8, moves: 25,
  colors: { top: '#3b1d5e', bottom: '#12081f', board: 'rgba(0,0,0,.35)' },
  tiles: [
    { id: 'red', name: '紅寶石', emoji: '🍎' }, { id: 'yellow', name: '黃寶石', emoji: '🍋' }, { id: 'green', name: '綠寶石', emoji: '🍀' },
    { id: 'blue', name: '藍寶石', emoji: '💎' }, { id: 'purple', name: '紫寶石', emoji: '🍇' }, { id: 'orange', name: '橘寶石', emoji: '🍊' }
  ],
  bomb: { name: '炸彈', emoji: '💣' }, rainbow: { name: '彩虹', emoji: '🌈' }
});
const COLS = GK.clamp(Math.round(GK.num(C.cols, 7)), 5, 9), ROWS = GK.clamp(Math.round(GK.num(C.rows, 8)), 5, 10);
const TYPES = C.tiles.slice(0, 7); let s;
// 至少要 4 種方塊：太少種的話一開局就全部連在一起，永遠排不出不會自動消除的盤面（畫面會卡死）
[['red', '🍎'], ['yellow', '🍋'], ['green', '🍀'], ['blue', '💎'], ['purple', '🍇'], ['orange', '🍊']].forEach(function (b) {
  if (TYPES.length < 4) TYPES.push({ id: b[0] + TYPES.length, name: b[0], emoji: b[1] });
});
function cell() { return Math.min((GK.W - 20) / COLS, (GK.H - 230) / ROWS); }
function org() { const c = cell(); return { x: (GK.W - c * COLS) / 2, y: 120 + (GK.H - 230 - c * ROWS) / 2 }; }
function rt() { return GK.randi(0, Math.min(TYPES.length, 3 + Math.min(4, Math.floor(s.level / 2) + 2)) - 1); }
function newBoard() { s.b = []; for (let x = 0; x < COLS; x++) { s.b.push([]); for (let y = 0; y < ROWS; y++) { let t; do { t = rt(); } while ((x > 1 && s.b[x - 1][y].t === t && s.b[x - 2][y].t === t) || (y > 1 && s.b[x][y - 1].t === t && s.b[x][y - 2].t === t)); s.b[x].push({ t, sp: 0, oy: -ROWS + y, sc: 1 }); } } }
function find() {
  const m = []; const mark = (cells, len, dir) => m.push({ cells, len, dir });
  for (let y = 0; y < ROWS; y++) { let r = 1; for (let x = 1; x <= COLS; x++) { if (x < COLS && s.b[x][y] && s.b[x - 1][y] && s.b[x][y].t === s.b[x - 1][y].t && s.b[x][y].t >= 0) r++; else { if (r >= 3) { const cs = []; for (let i = x - r; i < x; i++) cs.push([i, y]); mark(cs, r, 'h'); } r = 1; } } }
  for (let x = 0; x < COLS; x++) { let r = 1; for (let y = 1; y <= ROWS; y++) { if (y < ROWS && s.b[x][y] && s.b[x][y - 1] && s.b[x][y].t === s.b[x][y - 1].t && s.b[x][y].t >= 0) r++; else { if (r >= 3) { const cs = []; for (let i = y - r; i < y; i++) cs.push([x, i]); mark(cs, r, 'v'); } r = 1; } } }
  return m;
}
function pos(x, y) { const c = cell(), o = org(); return { x: o.x + x * c + c / 2, y: o.y + y * c + c / 2 }; }
function clearCells(set) {
  let extra = true; while (extra) { extra = false; for (const k of [...set]) { const [x, y] = k.split(',').map(Number); const t = s.b[x][y]; if (!t || t.done) continue; t.done = true;
    if (t.sp === 1) { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < COLS && Y < ROWS && !set.has(X + ',' + Y)) { set.add(X + ',' + Y); extra = true; } } GK.shake(6, 0.2); GK.sfx('explode'); }
    if (t.sp === 2) { const col = t.col != null ? t.col : rt(); for (let X = 0; X < COLS; X++) for (let Y = 0; Y < ROWS; Y++) if (s.b[X][Y] && s.b[X][Y].t === col && !set.has(X + ',' + Y)) { set.add(X + ',' + Y); extra = true; } GK.flash('#fff', 0.2); } } }
  const n = set.size; s.combo++; const pts = n * 10 * s.combo; s.score += pts;
  let cx = 0, cy = 0; for (const k of set) { const [x, y] = k.split(',').map(Number); const p = pos(x, y); cx += p.x; cy += p.y; GK.burst(p.x, p.y, { count: 6, colors: ['#fff', '#ffd34d', '#ff8adf'], speed: 140, life: 0.4 }); s.b[x][y] = null; }
  GK.floatText(cx / n, cy / n, '+' + pts + (s.combo > 1 ? ' x' + s.combo : ''), '#ffd34d', s.combo > 1 ? 26 : 20); GK.sfx(s.combo > 2 ? 'powerup' : 'coin');
  if (s.combo >= 3) GK.toast(['', '', '', '不錯！', '太棒了！', '超厲害！', '無敵！'][Math.min(6, s.combo)] || '神了！', '#ff8adf');
}
function resolve(swapA, swapB) {
  const m = find(); if (!m.length) return false; const set = new Set(); const spawn = [];
  for (const g of m) { g.cells.forEach(([x, y]) => set.add(x + ',' + y));
    if (g.len >= 4) { const pick = g.cells.find(([x, y]) => (swapA && swapA[0] === x && swapA[1] === y) || (swapB && swapB[0] === x && swapB[1] === y)) || g.cells[1];
      spawn.push({ x: pick[0], y: pick[1], t: s.b[pick[0]][pick[1]].t, sp: g.len >= 5 ? 2 : 1 }); } }
  clearCells(set);
  for (const sp of spawn) { s.b[sp.x][sp.y] = { t: sp.sp === 2 ? -1 : sp.t, sp: sp.sp, col: sp.t, oy: 0, sc: 0.2 }; GK.tween(s.b[sp.x][sp.y], { sc: 1 }, 0.3, 'back'); GK.toast(sp.sp === 2 ? C.rainbow.emoji + ' ' + C.rainbow.name + '！' : C.bomb.emoji + ' ' + C.bomb.name + '！'); }
  for (let x = 0; x < COLS; x++) { let w = ROWS - 1; for (let y = ROWS - 1; y >= 0; y--) if (s.b[x][y]) { const t = s.b[x][y]; if (w !== y) { s.b[x][w] = t; s.b[x][y] = null; t.oy = (t.oy || 0) - (w - y); } w--; }
    for (let y = w; y >= 0; y--) s.b[x][y] = { t: rt(), sp: 0, oy: -(w + 1), sc: 1 }; }
  return true;
}
function trySwap(a, b) {
  if (b[0] < 0 || b[1] < 0 || b[0] >= COLS || b[1] >= ROWS || s.busy > 0) return;
  const A = s.b[a[0]][a[1]], B = s.b[b[0]][b[1]];
  s.b[a[0]][a[1]] = B; s.b[b[0]][b[1]] = A; A.ox = a[0] - b[0]; A.oyS = a[1] - b[1]; B.ox = b[0] - a[0]; B.oyS = b[1] - a[1];
  s.combo = 0;
  if (A.sp === 2 || B.sp === 2) { const R = A.sp === 2 ? A : B, O = A.sp === 2 ? B : A; R.col = O.t; const set = new Set([b[0] + ',' + b[1], a[0] + ',' + a[1]]); clearCells(set); resolve(); s.moves--; s.busy = 0.25; return; }
  if (resolve(b, a)) { s.moves--; s.busy = 0.25; GK.sfx('click'); }
  else { s.b[a[0]][a[1]] = A; s.b[b[0]][b[1]] = B; A.ox = 0; B.ox = 0; A.oyS = 0; B.oyS = 0; GK.sfx('hurt'); A.shake = 0.3; }
}
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👆 滑動交換相鄰的兩個', '✨ 三個以上連成一線就消除', C.bomb.emoji + ' 四連變' + C.bomb.name + '、' + C.rainbow.emoji + ' 五連變' + C.rainbow.name, '🎯 步數內達到目標分數過關'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 10); }
});
function startLevel() { s.moves = GK.num(C.moves, 25, 8, 60); s.target = s.score + 800 + s.level * 450; newBoard(); s.busy = 0.6; GK.toast('第 ' + s.level + ' 關　目標 ' + s.target, '#ffd34d'); }
GK.scene('play', { pausable: true,
  enter() { s = { level: 1, score: 0, combo: 0, busy: 0 }; startLevel(); GK.music(true); },
  update(dt) {
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) { const t = s.b[x][y]; if (!t) continue; if (t.oy < 0) t.oy = Math.min(0, t.oy + dt * 9); if (t.ox) t.ox = Math.abs(t.ox) < 0.05 ? 0 : t.ox * (1 - dt * 14); if (t.oyS) t.oyS = Math.abs(t.oyS) < 0.05 ? 0 : t.oyS * (1 - dt * 14); if (t.shake > 0) t.shake -= dt; }
    if (s.busy > 0) { s.busy -= dt; if (s.busy <= 0) { if (resolve()) s.busy = 0.3; else this.check(); } return; }
    const p = GK.pointer, c = cell(), o = org();
    if (p.pressed) { const x = Math.floor((p.x - o.x) / c), y = Math.floor((p.y - o.y) / c); s.drag = (x >= 0 && y >= 0 && x < COLS && y < ROWS) ? [x, y, p.x, p.y] : null; }
    if (s.drag && p.down) { const dx = p.x - s.drag[2], dy = p.y - s.drag[3]; if (Math.hypot(dx, dy) > c * 0.4) { const d = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]; trySwap([s.drag[0], s.drag[1]], [s.drag[0] + d[0], s.drag[1] + d[1]]); s.drag = null; } }
    if (p.released) s.drag = null;
    GK.hud.set('關', s.level); GK.hud.set('步', s.moves); GK.hud.set('分', s.score); GK.hud.set('🎯', s.target);
  },
  check() {
    if (s.score >= s.target) { GK.sfx('win'); GK.burst(GK.W / 2, GK.H / 2, { count: 80, colors: ['#ffd34d', '#ff5aa5', '#5ab4ff'], speed: 320 }); const bonus = s.moves * 50; s.score += bonus; s.level++; GK.toast('🎉 過關！剩餘步數 +' + bonus, '#ffd34d'); setTimeout(() => { if (GK.current() === 'play') startLevel(); }, 1500); s.busy = 99; }
    else if (s.moves <= 0) GK.go('over');
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom]); const sz = cell(), o = org();
    GK.roundRect(o.x - 6, o.y - 6, sz * COLS + 12, sz * ROWS + 12, 16, C.colors.board, 'rgba(255,255,255,.2)');
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) { if ((x + y) % 2) { c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(o.x + x * sz, o.y + y * sz, sz, sz); } }
    c.save(); c.beginPath(); c.rect(o.x - 6, o.y - 6, sz * COLS + 12, sz * ROWS + 12); c.clip();
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) { const t = s.b[x][y]; if (!t) continue;
      const px = o.x + (x + (t.ox || 0)) * sz + sz / 2 + (t.shake > 0 ? Math.sin(GK.t * 60) * 4 : 0), py = o.y + (y + (t.oy || 0) + (t.oyS || 0)) * sz + sz / 2;
      const def = t.sp === 2 ? null : TYPES[t.t]; const size = sz * 0.86 * (t.sc || 1);
      if (t.sp === 2) GK.sprite('rainbow', px, py, size, C.rainbow.emoji, { shadow: false });
      else { GK.sprite('tile_' + def.id, px, py, size, def.emoji, { shadow: false }); if (t.sp === 1) { c.strokeStyle = '#ffd34d'; c.lineWidth = 3; c.beginPath(); c.arc(px, py, sz * 0.45, 0, 7); c.stroke(); GK.text(C.bomb.emoji, px + sz * 0.28, py - sz * 0.28, { size: 12, stroke: false }); } } }
    c.restore();
    GK.bar(20, o.y + sz * ROWS + 20, GK.W - 40, 12, (s.score - (s.target - 800 - s.level * 450)) / (800 + s.level * 450), '#ffd34d');
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const b = GK.best(s.score); GK.menu({ title: '步數用完了', subtitle: '第 ' + s.level + ' 關・分數 ' + s.score, lines: [b.isNew ? '🏆 新紀錄！' : '最高分 ' + b.best], buttons: [{ text: '再玩一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
