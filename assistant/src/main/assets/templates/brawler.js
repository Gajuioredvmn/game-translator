// 範本：橫版動作（像雙截龍／快打旋風）：搖桿走位、攻擊連段、跳、必殺技，一波波敵人、關底魔王、撿食物補血
(function () {
const C = GK.config({
  title: '街頭快打', subtitle: '一路打到最後！', story: '', lives: 3,
  colors: { top: '#3a2a4a', bottom: '#15101c', floor: '#4a3a3a' },
  player: { name: '英雄', emoji: '🦸', hp: 100, attack: 12, special: '旋風腳' },
  enemies: [
    { id: 'thug', name: '小混混', emoji: '🧟', hp: 40, attack: 6, speed: 60 },
    { id: 'fast', name: '飛毛腿', emoji: '🥷', hp: 30, attack: 5, speed: 110 },
    { id: 'big', name: '大塊頭', emoji: '🦍', hp: 110, attack: 14, speed: 40 }
  ],
  boss: { name: '老大', emoji: '👹', hp: 500, attack: 18, speed: 55 },
  food: { name: '雞腿', emoji: '🍗', heal: 40 },
  stages: ['後巷', '工廠', '屋頂', '地下基地']
});
let s;
const FLOOR = () => [GK.H * 0.5, GK.H * 0.78];
function spawnWave() {
  s.wave++; const boss = s.wave % 4 === 0; const n = boss ? 2 : 2 + Math.min(4, Math.floor(s.wave / 2) + s.stage);
  for (let i = 0; i < n; i++) { const d = C.enemies[GK.randi(0, Math.min(C.enemies.length - 1, Math.floor(s.wave / 2)))]; addFoe(d, false); }
  if (boss) { addFoe(C.boss, true); GK.toast('👹 ' + C.boss.name + ' 登場！', '#ff6b6b'); GK.sfx('explode'); GK.shake(8, 0.5); }
}
function addFoe(d, boss) { const side = Math.random() < 0.5 ? -1 : 1; const hp = GK.num(d.hp, 40) * (1 + s.stage * 0.3); const fl = FLOOR();
  s.foes.push({ d, boss, x: s.cam + (side < 0 ? -40 : GK.W + 40), y: GK.rand(fl[0], fl[1]), hp, max: hp, face: -side, st: 'walk', t: 0, cd: GK.rand(0.5, 1.5), kb: 0, hit: 0 }); }
function attackHit(range, dmg, kb, all) {
  const p = s.p; let n = 0;
  for (const f of s.foes) { if (f.dead) continue; const dx = (f.x - p.x) * p.face; if ((all ? Math.abs(f.x - p.x) < range : dx > 0 && dx < range) && Math.abs(f.y - p.y) < 30) {
    f.hp -= dmg; f.hit = 0.15; f.kb = kb * (f.x > p.x ? 1 : -1); f.st = 'hurt'; f.t = 0.3; n++;
    GK.floatText(f.x - s.cam, f.y - 60, Math.round(dmg), '#fff', 18); GK.burst(f.x - s.cam, f.y - 30, { count: 8, colors: ['#fff', '#ffd34d'], speed: 160, life: 0.3 });
    if (f.hp <= 0) { f.dead = true; s.score += f.boss ? 1000 : 100; GK.sfx('explode'); GK.burst(f.x - s.cam, f.y - 30, { count: f.boss ? 60 : 20, colors: ['#ff6a3d', '#ffd34d', '#fff'], speed: 220 }); if (Math.random() < 0.2 || f.boss) s.items.push({ x: f.x, y: f.y }); } } }
  if (n) { GK.sfx('hit'); GK.shake(3 + n, 0.1); s.combo++; s.comboT = 1.2; s.sp = Math.min(100, s.sp + 6 * n); }
}
function hurt(dmg) { const p = s.p; if (p.inv > 0) return; p.hp -= dmg; p.inv = 0.8; p.st = 'hurt'; p.t = 0.25; s.combo = 0; GK.sfx('hurt'); GK.flash('#f00', 0.15); GK.shake(6, 0.2);
  if (p.hp <= 0) { s.lives--; if (s.lives <= 0) { GK.go('over'); return; } p.hp = GK.num(C.player.hp, 100); p.inv = 2.5; GK.toast('再站起來！'); } }
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🕹️ 左邊拖曳移動', '👊 拳：連按打出連段　🦵 跳', '🔥 集氣滿放必殺「' + C.player.special + '」', '🍗 撿' + C.food.name + '補血，打倒' + C.boss.name + '過關'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 10); }
});
GK.scene('play', { pausable: true,
  enter() { const fl = FLOOR(); s = { p: { x: 80, y: (fl[0] + fl[1]) / 2, z: 0, vz: 0, face: 1, hp: GK.num(C.player.hp, 100, 20), st: 'idle', t: 0, combo: 0, inv: 1, atkT: 0 }, foes: [], items: [], cam: 0, wave: 0, stage: 0, lives: GK.num(C.lives, 3, 1, 9), score: 0, combo: 0, comboT: 0, sp: 0, clear: true, goT: 0 };
    this.stick = GK.joystick('left'); this.A = GK.vbutton('👊', 0.86, 0.86, 40, '#ff5a5a'); this.J = GK.vbutton('🦵', 0.66, 0.92, 30, '#5ab4ff'); this.S = GK.vbutton('🔥', 0.86, 0.7, 28, '#ffb020');
    GK.music(true); spawnWave(); GK.toast('第 1 關：' + (C.stages[0] || ''), '#ffd34d'); },
  update(dt) {
    const p = s.p, st = this.stick, fl = FLOOR();
    if (p.inv > 0) p.inv -= dt; if (p.t > 0) p.t -= dt; else if (p.st !== 'idle') p.st = 'idle'; if (s.comboT > 0) s.comboT -= dt; else s.combo = 0;
    if (p.st !== 'hurt') { p.x += st.x * 170 * dt; p.y = GK.clamp(p.y + st.y * 110 * dt, fl[0], fl[1]); if (st.x) p.face = st.x > 0 ? 1 : -1; }
    p.x = Math.max(s.cam + 20, Math.min(p.x, s.clear ? 1e9 : s.cam + GK.W - 20));
    if (this.J.pressed && p.z <= 0) { p.vz = 480; GK.sfx('jump'); }
    p.z = Math.max(0, p.z + p.vz * dt); p.vz -= 1400 * dt; if (p.z <= 0) p.vz = 0;
    if ((this.A.pressed || this.S.pressed) && s.foes.length) { // 自動轉向最近的敵人
      let nf = null, nd = 120; for (const f of s.foes) { const d = Math.abs(f.x - p.x) + Math.abs(f.y - p.y); if (d < nd) { nd = d; nf = f; } }
      if (nf) p.face = nf.x > p.x ? 1 : -1; }
    if (this.A.pressed && p.atkT <= 0) { p.combo = (p.st === 'atk' && p.combo < 3) ? p.combo + 1 : 1; p.st = 'atk'; p.t = 0.22; p.atkT = 0.16;
      const fin = p.combo === 3; attackHit(fin ? 70 : 55, GK.num(C.player.attack, 12) * (fin ? 2 : 1) * (p.z > 0 ? 1.5 : 1), fin ? 220 : 60); GK.sfx('shoot'); }
    if (p.atkT > 0) p.atkT -= dt;
    if (this.S.pressed && s.sp >= 100) { s.sp = 0; p.st = 'sp'; p.t = 0.6; p.inv = 0.8; GK.toast('🔥 ' + C.player.special + '！', '#ffb020'); GK.flash('#ffb020', 0.3); attackHit(160, GK.num(C.player.attack, 12) * 4, 300, true); GK.shake(12, 0.4); }
    for (const f of s.foes) { if (f.dead) continue; if (f.hit > 0) f.hit -= dt; if (f.kb) { f.x += f.kb * dt * 3; f.kb *= 0.85; if (Math.abs(f.kb) < 5) f.kb = 0; }
      if (f.st === 'hurt') { f.t -= dt; if (f.t <= 0) f.st = 'walk'; continue; }
      const dx = p.x - f.x, dy = p.y - f.y; f.face = dx > 0 ? 1 : -1; const sp = GK.num(f.d.speed, 60);
      if (Math.abs(dx) > 50 || Math.abs(dy) > 12) { f.x += Math.sign(dx) * sp * dt * (Math.abs(dx) > 50 ? 1 : 0); f.y += Math.sign(dy) * sp * 0.6 * dt; f.st = 'walk'; }
      else { f.cd -= dt; if (f.cd <= 0) { f.st = 'atk'; f.cd = f.boss ? 0.9 : GK.rand(1, 1.8); if (p.z < 30) hurt(GK.num(f.d.attack, 6) * (1 + s.stage * 0.2)); } }
      if (GK.current() !== 'play') return; }
    s.foes = s.foes.filter(f => !f.dead);
    for (const it of s.items) if (!it.got && Math.abs(it.x - p.x) < 30 && Math.abs(it.y - p.y) < 25) { it.got = true; p.hp = Math.min(GK.num(C.player.hp, 100), p.hp + GK.num(C.food.heal, 40)); GK.sfx('powerup'); GK.floatText(p.x - s.cam, p.y - 70, '+' + C.food.heal, '#4ade80'); }
    s.items = s.items.filter(i => !i.got);
    if (!s.foes.length) { if (!s.clear) { s.clear = true; if (s.wave % 4 === 0) { s.stage++; GK.sfx('win'); GK.toast('🎉 過關！第 ' + (s.stage + 1) + ' 關：' + (C.stages[s.stage % C.stages.length] || ''), '#ffd34d'); } else GK.toast('GO ▶', '#fff'); }
      if (p.x > s.cam + GK.W * 0.6) s.cam += (p.x - s.cam - GK.W * 0.6); s.goT += dt; if (s.goT > 2.5 && p.x > s.cam + GK.W * 0.5) { s.clear = false; s.goT = 0; spawnWave(); } }
    GK.hud.set('❤', s.lives); GK.hud.set('關', s.stage + 1); GK.hud.set('分', s.score); if (s.combo > 1) GK.hud.set('連擊', s.combo);
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom], 0); const fl = FLOOR(), cam = s.cam;
    c.fillStyle = C.colors.floor; c.fillRect(0, fl[0] - 30, GK.W, fl[1] - fl[0] + 60); c.strokeStyle = 'rgba(255,255,255,.07)'; for (let x = -(cam % 80); x < GK.W; x += 80) { c.beginPath(); c.moveTo(x, fl[0] - 30); c.lineTo(x - 40, fl[1] + 30); c.stroke(); }
    const list = [...s.foes.map(f => ({ y: f.y, f })), { y: s.p.y, p: s.p }, ...s.items.map(i => ({ y: i.y, i }))].sort((a, b) => a.y - b.y);
    for (const o of list) {
      if (o.i) GK.sprite('food', o.i.x - cam, o.i.y - 10, 30, C.food.emoji);
      else if (o.f) { const f = o.f, sz = f.boss ? 110 : 64; GK.sprite(f.boss ? 'boss' : 'enemy_' + f.d.id, f.x - cam + (f.st === 'atk' ? f.face * 6 : 0), f.y - sz / 2, sz, f.d.emoji, { flip: f.face > 0, hurt: f.hit > 0 }); GK.bar(f.x - cam - sz / 3, f.y - sz - 10, sz * 0.66, 5, f.hp / f.max, f.boss ? '#ff5a5a' : '#f87171'); }
      else { const p = o.p; if (!(p.inv > 0 && Math.floor(GK.t * 14) % 2)) { GK.sprite('player', p.x - cam + (p.st === 'atk' ? p.face * 10 : 0), p.y - 34 - p.z, 70, C.player.emoji, { flip: p.face < 0, rot: p.st === 'sp' ? GK.t * 30 : 0 });
        if (p.st === 'atk') { c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 4; c.beginPath(); c.arc(p.x - cam + p.face * 30, p.y - 40 - p.z, 26, -0.8, 0.8); c.stroke(); } } } }
    GK.bar(14, 64, GK.W * 0.5, 12, s.p.hp / GK.num(C.player.hp, 100), '#4ade80'); GK.text(C.player.name, 14 + GK.W * 0.25, 86, { size: 12 });
    GK.bar(14, 96, GK.W * 0.35, 8, s.sp / 100, '#ffb020'); this.S.color = s.sp >= 100 ? '#ffb020' : '#665';
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const b = GK.best(s.score); GK.menu({ title: 'K.O.', subtitle: '打到第 ' + (s.stage + 1) + ' 關・分數 ' + s.score, lines: [b.isNew ? '🏆 新紀錄！' : '最高分 ' + b.best], buttons: [{ text: '再打一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
