// 範本：跑酷（三車道無限奔跑）：左右滑換道、上滑跳、下滑滾，閃障礙吃金幣，道具：磁鐵、護盾、雙倍，越跑越快
(function () {
const C = GK.config({
  title: '極速跑酷', subtitle: '能跑多遠就跑多遠！', story: '',
  colors: { top: '#2b3a55', bottom: '#151b28', road: '#3c4659', line: '#ffd34d' },
  player: { name: '跑者', emoji: '🏃' },
  obstacles: [
    { id: 'block', name: '路障', emoji: '🚧', type: 'jump', desc: '跳過去' },
    { id: 'bar', name: '橫桿', emoji: '🪵', type: 'slide', desc: '滾過去' },
    { id: 'train', name: '火車', emoji: '🚂', type: 'wall', desc: '換道閃開' },
    { id: 'cone', name: '三角錐', emoji: '🔺', type: 'jump', desc: '跳過去' }
  ],
  coin: { name: '金幣', emoji: '🪙' },
  powerups: [
    { id: 'magnet', name: '磁鐵', emoji: '🧲', type: 'magnet' },
    { id: 'shield', name: '護盾', emoji: '🛡️', type: 'shield' },
    { id: 'double', name: '雙倍金幣', emoji: '✖️', type: 'double' },
    { id: 'jet', name: '火箭背包', emoji: '🚀', type: 'jet' }
  ]
});
let s;
const LX = () => [GK.W * 0.2, GK.W * 0.5, GK.W * 0.8];
function spawnRow() {
  const lanes = [0, 1, 2].sort(() => Math.random() - 0.5); const free = lanes[0]; const n = Math.random() < 0.4 ? 2 : 1;
  for (let i = 1; i <= n; i++) { const o = GK.pick(C.obstacles); s.objs.push({ k: 'ob', lane: lanes[i], y: -60, def: o }); }
  if (Math.random() < 0.7) for (let j = 0; j < 5; j++) s.objs.push({ k: 'coin', lane: free, y: -60 - j * 45 });
  if (Math.random() < 0.07) s.objs.push({ k: 'pw', lane: free, y: -320, def: GK.pick(C.powerups) });
}
function hit(o) {
  const p = s.p; if (p.jet > 0) return;
  const t = o.def.type; if (t === 'jump' && p.z > 20) return; if (t === 'slide' && p.slide > 0) return;
  if (p.shield > 0) { p.shield = 0; o.dead = true; GK.sfx('hit'); GK.burst(LX()[o.lane], o.y, { count: 20 }); GK.toast('護盾擋下了！'); return; }
  GK.sfx('explode'); GK.shake(14, 0.5); GK.flash('#f00', 0.3); GK.go('over');
}
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👈👉 左右滑換跑道', '👆 往上滑跳、👇 往下滑滾', C.obstacles.map(o => o.emoji + o.desc).join('　'), C.powerups.map(p => p.emoji + p.name).join('　')].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 100); }
});
GK.scene('play', { pausable: true,
  enter() { s = { p: { lane: 1, x: GK.W / 2, z: 0, vz: 0, slide: 0, shield: 0, magnet: 0, dbl: 0, jet: 0 }, objs: [], speed: 320, dist: 0, coins: 0, rowT: 0.8, scroll: 0 }; GK.music(true); },
  update(dt) {
    const p = s.p, sw = GK.swipe(), k = GK.keys;
    if (sw === 'left' || k.ArrowLeft) { p.lane = Math.max(0, p.lane - 1); k.ArrowLeft = false; GK.sfx('click'); }
    if (sw === 'right' || k.ArrowRight) { p.lane = Math.min(2, p.lane + 1); k.ArrowRight = false; GK.sfx('click'); }
    if ((sw === 'up' || k.ArrowUp) && p.z <= 0) { p.vz = 520; k.ArrowUp = false; GK.sfx('jump'); }
    if (sw === 'down' || k.ArrowDown) { p.slide = 0.7; p.vz = -600; k.ArrowDown = false; GK.sfx('click'); }
    p.x = GK.lerp(p.x, LX()[p.lane], Math.min(1, dt * 14)); p.z = Math.max(0, p.z + p.vz * dt); p.vz -= 1500 * dt; if (p.z <= 0) p.vz = 0;
    ['slide', 'shield', 'magnet', 'dbl', 'jet'].forEach(k2 => { if (p[k2] > 0) p[k2] -= dt; });
    s.speed = Math.min(900, 320 + s.dist / 25); const v = s.speed * (p.jet > 0 ? 1.6 : 1); s.dist += v * dt / 10; s.scroll += v * dt;
    s.rowT -= dt; if (s.rowT <= 0) { if (p.jet > 0) { for (let i = 0; i < 3; i++) s.objs.push({ k: 'coin', lane: i, y: -60 }); } else spawnRow(); s.rowT = Math.max(0.45, 1.1 - s.dist / 3000); }
    const py = GK.H * 0.78;
    for (const o of s.objs) { o.y += v * dt; if (o.dead) continue;
      if (o.k === 'coin' && p.magnet > 0 && Math.abs(o.y - py) < 260) { o.lane = p.lane; }
      if (Math.abs(o.y - py) < 28 && (o.lane === p.lane || (o.k === 'coin' && p.magnet > 0 && Math.abs(o.y - py) < 40))) {
        if (o.k === 'coin') { o.dead = true; const n = p.dbl > 0 ? 2 : 1; s.coins += n; GK.sfx('coin'); }
        else if (o.k === 'pw') { o.dead = true; const t = o.def.type; GK.sfx('powerup'); GK.toast(o.def.emoji + ' ' + o.def.name + '！', '#7ff'); if (t === 'magnet') p.magnet = 8; else if (t === 'shield') p.shield = 20; else if (t === 'double') p.dbl = 10; else if (t === 'jet') { p.jet = 5; } }
        else hit(o);
        if (GK.current() !== 'play') return; } }
    s.objs = s.objs.filter(o => !o.dead && o.y < GK.H + 80);
    GK.hud.set('📏', Math.floor(s.dist) + 'm'); GK.hud.set('🪙', s.coins);
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom], s.scroll * 0.2);
    c.fillStyle = C.colors.road; c.globalAlpha = 0.85; c.fillRect(GK.W * 0.05, 0, GK.W * 0.9, GK.H); c.globalAlpha = 1;
    c.strokeStyle = C.colors.line; c.lineWidth = 4; c.setLineDash([30, 30]); c.lineDashOffset = -s.scroll % 60;
    for (const x of [GK.W * 0.35, GK.W * 0.65]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, GK.H); c.stroke(); } c.setLineDash([]);
    const L = LX();
    for (const o of s.objs) { const x = L[o.lane];
      if (o.k === 'coin') GK.sprite('coin', x, o.y, 26, C.coin.emoji, { shadow: false });
      else if (o.k === 'pw') { c.fillStyle = 'rgba(127,255,255,.25)'; c.beginPath(); c.arc(x, o.y, 24, 0, 7); c.fill(); GK.sprite('item_' + o.def.id, x, o.y, 34, o.def.emoji, { shadow: false }); }
      else { const t = o.def.type; const w = t === 'wall' ? 70 : 56; GK.sprite('obstacle_' + o.def.id, x, o.y, w, o.def.emoji); if (t === 'slide') { c.fillStyle = 'rgba(255,90,90,.6)'; c.fillRect(x - 40, o.y - 34, 80, 6); } } }
    const p = s.p, py = GK.H * 0.78, sc = 1 + p.z / 300;
    c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(p.x, py + 22, 20, 7, 0, 0, 7); c.fill();
    if (p.jet > 0) GK.burst(p.x, py + 20 - p.z * 0.4, { count: 2, colors: ['#ff8a3d', '#ffd34d'], speed: 60, life: 0.3 });
    GK.sprite('player', p.x, py - p.z * 0.4 + (p.slide > 0 ? 10 : 0), (p.slide > 0 ? 36 : 52) * sc, p.jet > 0 ? '🚀' : C.player.emoji, { shadow: false });
    if (p.shield > 0) { c.strokeStyle = 'rgba(127,220,255,.8)'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, py - p.z * 0.4, 34, 0, 7); c.stroke(); }
    let yy = 70; [['magnet', '🧲'], ['dbl', '✖️'], ['jet', '🚀'], ['shield', '🛡️']].forEach(([k, e]) => { if (p[k] > 0) { GK.text(e + ' ' + Math.ceil(p[k]), GK.W - 50, yy, { size: 14 }); yy += 22; } });
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const score = Math.floor(s.dist) + s.coins * 5, b = GK.best(score);
    GK.menu({ title: '撞到了！', subtitle: '跑了 ' + Math.floor(s.dist) + ' 公尺・金幣 ' + s.coins, lines: ['總分 ' + score, b.isNew ? '🏆 新紀錄！' : '最高分 ' + b.best], buttons: [{ text: '再跑一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
