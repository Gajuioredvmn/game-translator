// 範本：彈幕射擊（直式、自動射擊、拖曳移動、武器升級、魔王彈幕、無限關卡）
(function () {
const C = GK.config({
  title: '星際突擊', subtitle: '擊落所有敵機！', story: '', lives: 3, bossEvery: 4,
  colors: { top: '#120a3a', bottom: '#02010a' },
  player: { name: '戰機', emoji: '🚀', speed: 1, fireRate: 7, damage: 10 },
  enemies: [
    { id: 'drone', name: '無人機', emoji: '👾', hp: 20, speed: 120, score: 10, pattern: 'straight', shoot: 0 },
    { id: 'zig', name: '蛇行機', emoji: '🛸', hp: 30, speed: 90, score: 20, pattern: 'zigzag', shoot: 0.4 },
    { id: 'tank', name: '重裝艦', emoji: '🚢', hp: 120, speed: 50, score: 60, pattern: 'straight', shoot: 1 },
    { id: 'dive', name: '俯衝者', emoji: '🦅', hp: 25, speed: 200, score: 25, pattern: 'dive', shoot: 0 }
  ],
  boss: { name: '巨型母艦', emoji: '👹', hp: 2500, score: 1000 },
  powerups: [
    { id: 'power', name: '火力升級', emoji: '⚡', type: 'power' },
    { id: 'shield', name: '護盾', emoji: '🛡️', type: 'shield' },
    { id: 'bomb', name: '炸彈', emoji: '💣', type: 'bomb' },
    { id: 'life', name: '加命', emoji: '❤️', type: 'life' }
  ]
});
let s;
function addEnemy(def, x) { const hp = GK.num(def.hp, 20) * (1 + (s.stage - 1) * 0.35); s.foes.push({ def, x: x == null ? GK.rand(30, GK.W - 30) : x, y: -30, hp, max: hp, t: 0, ox: 0, sp: GK.num(def.speed, 100, 20, 400), cd: GK.rand(0.5, 2), r: 20, hit: 0 }); }
function spawnBoss() { const hp = GK.num(C.boss.hp, 2500) * (1 + (s.stage - 1) * 0.5); s.boss = { x: GK.W / 2, y: -90, hp, max: hp, t: 0, r: 70, phase: 0, hit: 0 }; GK.toast('⚠️ ' + C.boss.name + ' 出現！', '#ff6b6b'); GK.sfx('explode'); GK.shake(10, 0.6); }
function eShot(x, y, a, sp, col) { s.eb.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 6, c: col || '#ff5a7a' }); }
function drop(x, y) { if (Math.random() < 0.12) { const p = GK.pick(C.powerups); s.items.push({ x, y, p, r: 16 }); } }
function kill(e, big) {
  s.score += GK.num(e.def ? e.def.score : C.boss.score, 10); GK.floatText(e.x, e.y, '+' + (e.def ? e.def.score : C.boss.score), '#ffd34d', big ? 30 : 18);
  GK.burst(e.x, e.y, { count: big ? 80 : 22, colors: ['#ffd34d', '#ff6a3d', '#fff', '#7ff'], speed: big ? 350 : 200 }); GK.sfx('explode'); GK.shake(big ? 14 : 3, big ? 0.6 : 0.12);
}
function hurt() {
  if (s.inv > 0) return; if (s.shield > 0) { s.shield = 0; s.inv = 1; GK.sfx('hit'); GK.toast('護盾破了'); return; }
  s.lives--; s.inv = 2; s.power = Math.max(1, s.power - 1); GK.sfx('hurt'); GK.flash('#f00', 0.25); GK.shake(10, 0.4); s.eb.length = 0;
  if (s.lives <= 0) GK.go('over');
}
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👆 拖曳手指移動，自動射擊', '⚡ 撿道具升級火力（最多 5 級）', '💣 炸彈清光畫面', '👹 每 ' + C.bossEvery + ' 波' + C.boss.name + '來襲'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 60); }
});
GK.scene('play', { pausable: true,
  enter() { s = { pl: { x: GK.W / 2, y: GK.H * 0.8, r: 12 }, pb: [], eb: [], foes: [], items: [], boss: null, lives: GK.num(C.lives, 3, 1, 9), power: 1, shield: 0, bombs: 1, inv: 1.5, score: 0, stage: 1, wave: 0, waveT: 1, fireT: 0, scroll: 0 };
    this.bombBtn = GK.vbutton('💣', 0.86, 0.9, 30, '#ff7a3d'); GK.music(true); },
  update(dt) {
    const p = GK.pointer, pl = s.pl; s.scroll += dt * 80; if (s.inv > 0) s.inv -= dt;
    if (p.down) { pl.x = GK.clamp(pl.x + (p.dx || 0) * 1.2 * GK.num(C.player.speed, 1, 0.5, 2), 16, GK.W - 16); pl.y = GK.clamp(pl.y + (p.dy || 0) * 1.2 * GK.num(C.player.speed, 1, 0.5, 2), 80, GK.H - 30); p.dx = 0; p.dy = 0; }
    if (this.bombBtn.pressed && s.bombs > 0) { s.bombs--; s.eb.length = 0; GK.flash('#fff', 0.4); GK.shake(14, 0.6); GK.sfx('explode'); s.foes.forEach(e => { e.hp -= 200; }); if (s.boss) s.boss.hp -= s.boss.max * 0.08; }
    // 射擊
    s.fireT -= dt; if (s.fireT <= 0) { s.fireT = 1 / GK.num(C.player.fireRate, 7, 2, 15); const n = s.power; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.13; s.pb.push({ x: pl.x + (i - (n - 1) / 2) * 6, y: pl.y - 18, vx: Math.cos(a) * 700, vy: Math.sin(a) * 700, r: 5 }); } GK.sfx('shoot'); }
    s.pb.forEach(b => { b.x += b.vx * dt; b.y += b.vy * dt; }); s.pb = s.pb.filter(b => b.y > -20 && b.x > -20 && b.x < GK.W + 20 && !b.dead);
    // 波次
    if (!s.boss && !s.bossQueued) { s.waveT -= dt; if (s.waveT <= 0) { s.wave++;
      if (C.bossEvery > 0 && s.wave % C.bossEvery === 0) { s.bossQueued = true; setTimeout(() => { if (s) { spawnBoss(); s.bossQueued = false; } }, 1500); }
      else { const pool = C.enemies.filter((e, i) => i <= Math.min(C.enemies.length - 1, s.wave)); const def = GK.pick(pool); const n = GK.randi(3, 5 + s.stage); const x0 = GK.rand(40, GK.W - 40); for (let i = 0; i < n; i++) setTimeout(() => s && addEnemy(def, def.pattern === 'straight' ? GK.rand(30, GK.W - 30) : x0), i * 280); }
      s.waveT = Math.max(1.2, 3 - s.stage * 0.2); } }
    // 敵人
    for (const e of s.foes) {
      e.t += dt; if (e.hit > 0) e.hit -= dt; const pt = e.def.pattern;
      if (pt === 'zigzag') { e.y += e.sp * dt; e.x += Math.sin(e.t * 3) * 120 * dt; }
      else if (pt === 'dive') { if (e.t < 0.8) e.y += e.sp * 0.4 * dt; else { const a = GK.angle(e, pl); e.vx = e.vx || Math.cos(a) * e.sp; e.vy = e.vy || Math.sin(a) * e.sp; e.x += e.vx * dt; e.y += e.vy * dt; } }
      else e.y += e.sp * dt;
      if (GK.num(e.def.shoot, 0) > 0) { e.cd -= dt; if (e.cd <= 0 && e.y > 0) { e.cd = 2.2 / e.def.shoot; eShot(e.x, e.y, GK.angle(e, pl), 220 + s.stage * 15); } }
      for (const b of s.pb) if (!b.dead && GK.dist(b, e) < e.r + b.r) { b.dead = true; e.hp -= GK.num(C.player.damage, 10); e.hit = 0.08; GK.burst(b.x, b.y, { count: 3, color: '#fff', speed: 80, life: 0.2 }); }
      if (e.hp <= 0) { e.dead = true; kill(e); drop(e.x, e.y); }
      else if (GK.dist(e, pl) < e.r + pl.r) { e.dead = true; kill(e); hurt(); }
    }
    s.foes = s.foes.filter(e => !e.dead && e.y < GK.H + 50 && e.x > -60 && e.x < GK.W + 60);
    // 魔王
    const B = s.boss; if (B) { B.t += dt; if (B.hit > 0) B.hit -= dt; if (B.y < 150) B.y += 60 * dt; B.x = GK.W / 2 + Math.sin(B.t * 0.7) * (GK.W / 2 - 80);
      const r = B.hp / B.max, ph = r > 0.66 ? 0 : r > 0.33 ? 1 : 2; if (ph !== B.phase) { B.phase = ph; GK.toast('魔王狂暴了！', '#ff6b6b'); GK.sfx('hurt'); }
      B.cd = (B.cd || 0) - dt; if (B.cd <= 0 && B.y >= 140) {
        if (ph === 0) { for (let i = 0; i < 12; i++) eShot(B.x, B.y, i / 12 * Math.PI * 2 + B.t, 160); B.cd = 0.9; }
        else if (ph === 1) { for (let i = -2; i <= 2; i++) eShot(B.x, B.y + 40, GK.angle(B, pl) + i * 0.18, 260); B.cd = 0.45; }
        else { for (let i = 0; i < 3; i++) eShot(B.x, B.y, B.t * 4 + i * Math.PI * 2 / 3, 200, '#ffd34d'); B.cd = 0.08; }
        GK.sfx('shoot'); }
      for (const b of s.pb) if (!b.dead && GK.dist(b, B) < B.r) { b.dead = true; B.hp -= GK.num(C.player.damage, 10); B.hit = 0.05; }
      if (GK.dist(B, pl) < B.r) hurt();
      if (B.hp <= 0) { kill(B, true); s.boss = null; s.stage++; s.items.push({ x: B.x, y: B.y, p: C.powerups.find(p => p.type === 'power') || C.powerups[0], r: 16 }); GK.toast('🎉 第 ' + s.stage + ' 關！', '#ffd34d'); GK.sfx('win'); } }
    // 敵彈
    for (const b of s.eb) { b.x += b.vx * dt; b.y += b.vy * dt; if (GK.dist(b, pl) < b.r + 4) { b.dead = true; hurt(); } }
    s.eb = s.eb.filter(b => !b.dead && b.y < GK.H + 20 && b.y > -40 && b.x > -40 && b.x < GK.W + 40);
    // 道具
    for (const it of s.items) { it.y += 90 * dt; if (GK.dist(it, pl) < 30) { it.dead = true; const t = it.p.type; GK.sfx('powerup'); GK.floatText(it.x, it.y, it.p.name, '#7ff', 18);
      if (t === 'power') { if (s.power < 5) s.power++; else s.score += 200; } else if (t === 'shield') s.shield = 1; else if (t === 'bomb') s.bombs++; else if (t === 'life') s.lives = Math.min(9, s.lives + 1); } }
    s.items = s.items.filter(i => !i.dead && i.y < GK.H + 20);
    GK.hud.set('分', s.score); GK.hud.set('❤', s.lives); GK.hud.set('⚡', s.power); GK.hud.set('關', s.stage); this.bombBtn.label = '💣' + s.bombs;
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom], s.scroll);
    for (const it of s.items) GK.sprite('item_' + it.p.id, it.x, it.y, 30, it.p.emoji, { shadow: false });
    c.fillStyle = '#9ff'; for (const b of s.pb) { c.fillRect(b.x - 2, b.y - 8, 4, 16); }
    for (const e of s.foes) GK.sprite('enemy_' + e.def.id, e.x, e.y, 44, e.def.emoji, { hurt: e.hit > 0 });
    if (s.boss) { const B = s.boss; GK.sprite('boss', B.x, B.y, 150, C.boss.emoji, { hurt: B.hit > 0 }); GK.bar(20, 70, GK.W - 40, 12, B.hp / B.max, '#ff5a5a'); GK.text(C.boss.name, GK.W / 2, 92, { size: 14 }); }
    for (const b of s.eb) { c.fillStyle = b.c; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(b.x, b.y, b.r * 0.45, 0, 7); c.fill(); }
    const pl = s.pl; if (!(s.inv > 0 && Math.floor(GK.t * 12) % 2)) GK.sprite('player', pl.x, pl.y, 54, C.player.emoji);
    if (s.shield) { c.strokeStyle = 'rgba(127,220,255,.8)'; c.lineWidth = 3; c.beginPath(); c.arc(pl.x, pl.y, 32, 0, 7); c.stroke(); }
    c.fillStyle = '#fff'; c.beginPath(); c.arc(pl.x, pl.y, 3, 0, 7); c.fill();
  },
  exit() { }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const b = GK.best(s.score); GK.menu({ title: '任務失敗', subtitle: '分數 ' + s.score + '・第 ' + s.stage + ' 關', lines: [b.isNew ? '🏆 新紀錄！' : '最高分 ' + b.best], buttons: [{ text: '再玩一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
