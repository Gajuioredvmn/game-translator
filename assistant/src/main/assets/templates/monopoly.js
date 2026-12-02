// 範本：大富翁：擲骰走格子、買地蓋房收過路費、機會命運卡、對手是電腦，讓對手破產或 30 回合後最有錢就贏
(function () {
const C = GK.config({
  title: '台灣大富翁', subtitle: '買地蓋房當首富！', story: '', money: 2000, rounds: 30,
  colors: { top: '#1d3a5a', bottom: '#0a1626', board: '#f5ecd5', center: '#2a5a3a' },
  players: [
    { name: '你', emoji: '🧑', color: '#ff5a5a' }, { name: '阿土伯', emoji: '👴', color: '#5ab4ff' },
    { name: '錢夫人', emoji: '👩', color: '#ffd34d' }, { name: '孫小美', emoji: '👧', color: '#5be37a' }
  ],
  places: ['基隆', '台北', '桃園', '新竹', '苗栗', '台中', '彰化', '南投', '雲林', '嘉義', '台南', '高雄', '屏東', '台東', '花蓮', '宜蘭', '澎湖', '金門'],
  chances: [
    { text: '中發票 300 元！', money: 300 }, { text: '颱風天屋頂壞了，修理費 200', money: -200 }, { text: '股票大漲，賺 500！', money: 500 },
    { text: '超速罰單 150', money: -150 }, { text: '撿到錢包送警局，獎金 100', money: 100 }, { text: '前進 3 格', move: 3 }, { text: '後退 2 格', move: -2 }, { text: '直接到起點領錢', toStart: true }
  ]
});
let s; const N = 28; const PL = C.players.slice(0, 4);
function layout() { // 7 寬 x 9 高 外圈
  const cols = 7, rows = 9, pad = 8, top = 70, w = (GK.W - pad * 2) / cols, h = Math.min(w * 1.15, (GK.H - top - 150) / rows); const pts = [];
  for (let i = 0; i < cols; i++) pts.push({ x: pad + (cols - 1 - i) * w, y: top + (rows - 1) * h });
  for (let j = rows - 2; j >= 1; j--) pts.push({ x: pad, y: top + j * h });
  for (let i = 0; i < cols; i++) pts.push({ x: pad + i * w, y: top });
  for (let j = 1; j <= rows - 2; j++) pts.push({ x: pad + (cols - 1) * w, y: top + j * h });
  return { pts: pts.slice(0, N), w, h, top, cols, rows, pad };
}
function makeBoard() { const b = []; let p = 0; const pl = C.places.slice(); for (let i = 0; i < N; i++) {
  if (i === 0) b.push({ t: 'start', name: '起點' }); else if (i % 7 === 0) b.push({ t: i === 14 ? 'park' : 'tax', name: i === 14 ? '公園休息' : '繳稅' });
  else if (i % 4 === 2) b.push({ t: 'chance', name: '機會' });
  else { const price = 100 + Math.floor(i / 2) * 30; b.push({ t: 'prop', name: pl[p++ % pl.length], price, lvl: 0, owner: -1 }); } } return b; }
function rent(c) { return Math.round(c.price * (0.25 + c.lvl * 0.45)); }
function money(i, d) { s.ps[i].money += d; const pt = layout().pts[s.ps[i].pos]; GK.floatText(pt.x + 25, pt.y, (d > 0 ? '+' : '') + d, d > 0 ? '#4ade80' : '#ff5a5a', 18); if (s.ps[i].money < 0) bankrupt(i); }
function bankrupt(i) { const p = s.ps[i]; if (p.out) return; p.out = true; s.board.forEach(c => { if (c.owner === i) { c.owner = -1; c.lvl = 0; } }); GK.toast(p.name + ' 破產了！', '#ff6b6b'); GK.sfx('lose'); }
function nextTurn() { if (GK.current() !== 'play') return; const alive = s.ps.filter(p => !p.out); if (s.ps[0].out || alive.length === 1 || s.round > GK.num(C.rounds, 30)) { GK.go('over'); return; }
  do { s.cur = (s.cur + 1) % s.ps.length; if (s.cur === 0) s.round++; } while (s.ps[s.cur].out); s.phase = 'roll'; if (s.cur !== 0) setTimeout(roll, 700); }
function roll() { if (s.phase !== 'roll') return; s.phase = 'moving'; const a = GK.randi(1, 6), b = GK.randi(1, 6); s.dice = [a, b]; GK.sfx('click'); s.anim = { left: a + b, t: 0 }; }
function land() {
  const i = s.cur, p = s.ps[i], c = s.board[p.pos], me = i === 0;
  if (c.t === 'prop') {
    if (c.owner === -1) { if (p.money >= c.price) { if (me) { s.phase = 'ask'; GK.menu({ title: '買下' + c.name + '？', subtitle: '價格 ' + c.price + '　你有 ' + p.money, buttons: [{ text: '買！', style: 'gold', onClick() { GK.hideMenu(); buy(i, c); setTimeout(nextTurn, 600); } }, { text: '不買', style: 'gray', onClick() { GK.hideMenu(); nextTurn(); } }] }); return; } if (Math.random() < 0.8) buy(i, c); } }
    else if (c.owner === i) { const cost = Math.round(c.price * 0.6); if (c.lvl < 3 && p.money >= cost) { if (me) { s.phase = 'ask'; GK.menu({ title: '在' + c.name + '蓋房子？', subtitle: '費用 ' + cost + '　過路費會變成 ' + Math.round(c.price * (0.25 + (c.lvl + 1) * 0.45)), buttons: [{ text: '蓋！', style: 'gold', onClick() { GK.hideMenu(); money(i, -cost); c.lvl++; GK.sfx('powerup'); setTimeout(nextTurn, 600); } }, { text: '先不要', style: 'gray', onClick() { GK.hideMenu(); nextTurn(); } }] }); return; } if (Math.random() < 0.7) { money(i, -cost); c.lvl++; } } }
    else if (!s.ps[c.owner].out) { const r = rent(c); money(i, -r); money(c.owner, r); GK.toast(p.name + ' 付 ' + s.ps[c.owner].name + ' 過路費 ' + r, me ? '#ff8a8a' : '#fff'); GK.sfx(me ? 'hurt' : 'coin'); } }
  else if (c.t === 'chance') { const ch = GK.pick(C.chances); GK.toast('🎴 ' + p.name + '：' + ch.text, '#ffd34d'); if (ch.money) money(i, GK.num(ch.money, 0)); if (ch.toStart) { p.pos = 0; money(i, 200); } if (ch.move) { s.phase = 'moving'; s.anim = { left: Math.abs(ch.move), back: ch.move < 0, t: 0, noLand: false }; return; } }
  else if (c.t === 'tax') { const t = Math.round(p.money * 0.1); money(i, -t); GK.toast(p.name + ' 繳稅 ' + t); }
  setTimeout(nextTurn, 700);
}
function buy(i, c) { money(i, -c.price); c.owner = i; GK.sfx('coin'); GK.toast(s.ps[i].name + ' 買下 ' + c.name); }
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🎲 擲骰子走格子', '🏠 買地、再經過可以蓋房，過路費變貴', '🎴 機會卡有好有壞', '💰 讓對手破產，或 ' + C.rounds + ' 回合後最有錢就贏'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 8); }
});
GK.scene('play', { pausable: true,
  enter() { s = { board: makeBoard(), ps: PL.map(p => ({ name: p.name, emoji: p.emoji, color: p.color, money: GK.num(C.money, 2000, 300), pos: 0, out: false })), cur: 0, round: 1, phase: 'roll', dice: [1, 1] }; this.R = GK.vbutton('🎲', 0.5, 0.9, 42, '#ff5a5a'); GK.music(true); },
  update(dt) {
    if (s.phase === 'roll' && s.cur === 0 && this.R.pressed) roll();
    if (s.phase === 'moving') { const a = s.anim; a.t += dt; if (a.t > 0.18) { a.t = 0; const p = s.ps[s.cur]; p.pos = (p.pos + (a.back ? N - 1 : 1)) % N; GK.sfx('jump'); if (!a.back && p.pos === 0) { money(s.cur, 200); GK.toast(p.name + ' 經過起點 +200', '#4ade80'); } a.left--; if (a.left <= 0) { s.phase = 'land'; land(); } } }
    this.R.color = s.phase === 'roll' && s.cur === 0 ? '#ff5a5a' : '#555';
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom]); const L = layout();
    GK.roundRect(L.pad + L.w, L.top + L.h, L.w * (L.cols - 2), L.h * (L.rows - 2), 10, C.colors.center);
    GK.text(C.title, GK.W / 2, L.top + L.h * 2, { size: 22, color: '#ffd34d' }); GK.text('第 ' + s.round + ' / ' + C.rounds + ' 回合', GK.W / 2, L.top + L.h * 2 + 28, { size: 13 });
    s.ps.forEach((p, i) => { const y = L.top + L.h * 3 + i * 30; GK.text((i === s.cur ? '▶ ' : '') + p.emoji + ' ' + p.name + '  💰' + p.money + (p.out ? '（破產）' : ''), GK.W / 2, y, { size: 14, color: p.out ? '#888' : p.color }); });
    GK.text('🎲 ' + s.dice[0] + ' + ' + s.dice[1], GK.W / 2, L.top + L.h * 6.5, { size: 22 });
    L.pts.forEach((pt, i) => { const cell = s.board[i]; GK.roundRect(pt.x + 1, pt.y + 1, L.w - 2, L.h - 2, 6, C.colors.board, 'rgba(0,0,0,.3)');
      if (cell.t === 'prop' && cell.owner >= 0) { c.fillStyle = s.ps[cell.owner].color; c.fillRect(pt.x + 2, pt.y + 2, L.w - 4, 6); }
      const ic = { start: '🏁', chance: '🎴', tax: '💸', park: '🌳' }[cell.t]; c.fillStyle = '#333'; c.font = 'bold ' + Math.max(9, L.w * 0.2) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      if (ic) { c.font = L.w * 0.38 + 'px sans-serif'; c.fillStyle = '#000'; c.fillText(ic, pt.x + L.w / 2, pt.y + L.h * 0.42); c.fillStyle = '#333'; c.font = 'bold ' + Math.max(9, L.w * 0.18) + 'px sans-serif'; c.fillText(cell.name, pt.x + L.w / 2, pt.y + L.h * 0.82); }
      else { c.fillText(cell.name, pt.x + L.w / 2, pt.y + L.h * 0.35); c.font = Math.max(8, L.w * 0.16) + 'px sans-serif'; c.fillStyle = '#7a5a2a'; c.fillText(cell.owner >= 0 ? '過' + rent(cell) : '$' + cell.price, pt.x + L.w / 2, pt.y + L.h * 0.62); if (cell.lvl) { c.font = L.w * 0.2 + 'px sans-serif'; c.fillStyle = '#000'; c.fillText('🏠'.repeat(cell.lvl), pt.x + L.w / 2, pt.y + L.h * 0.85); } } });
    s.ps.forEach((p, i) => { if (p.out) return; const pt = L.pts[p.pos]; const ox = (i % 2) * L.w * 0.4 + L.w * 0.3, oy = Math.floor(i / 2) * L.h * 0.35 + L.h * 0.35; GK.sprite('player_' + i, pt.x + ox, pt.y + oy, L.w * 0.5, p.emoji, { shadow: false }); });
    if (s.phase === 'roll' && s.cur === 0) GK.text('按 🎲 擲骰子', GK.W / 2, GK.H - 140, { size: 16, color: '#ffd34d' });
  }
});
GK.scene('over', {
  enter() { GK.music(false); const rank = s.ps.map((p, i) => ({ p, i, w: p.out ? -1 : p.money + s.board.filter(c => c.owner === i).reduce((a, c) => a + c.price * (1 + c.lvl * 0.6), 0) })).sort((a, b) => b.w - a.w);
    const win = rank[0].i === 0; GK.sfx(win ? 'win' : 'lose'); if (win) GK.best(1);
    GK.menu({ title: win ? '🏆 你是首富！' : '輸了…', subtitle: '冠軍：' + rank[0].p.emoji + rank[0].p.name, lines: rank.map((r, k) => (k + 1) + '. ' + r.p.emoji + r.p.name + '　總資產 ' + Math.max(0, Math.round(r.w))), buttons: [{ text: '再玩一局', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom]); }
});
GK.go('title');
})();
