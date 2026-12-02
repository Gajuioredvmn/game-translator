// 範本：割草生存（像吸血鬼倖存者）：搖桿移動、武器自動攻擊、撿經驗升級三選一、越來越多怪、定時魔王
(function () {
const C = GK.config({
  title: '割草倖存者', subtitle: '活下去，越久越強！', story: '', hp: 100, bossEvery: 60,
  colors: { top: '#23361f', bottom: '#11190f' },
  player: { name: '勇者', emoji: '🧙', speed: 140 },
  enemies: [
    { id: 'slime', name: '史萊姆', emoji: '🟢', hp: 12, speed: 45, damage: 6, xp: 1 },
    { id: 'bat', name: '蝙蝠', emoji: '🦇', hp: 8, speed: 85, damage: 5, xp: 1 },
    { id: 'skull', name: '骷髏', emoji: '💀', hp: 30, speed: 50, damage: 10, xp: 3 },
    { id: 'golem', name: '石像', emoji: '🗿', hp: 90, speed: 32, damage: 18, xp: 8 }
  ],
  boss: { name: '死神', emoji: '👹', hp: 1500, speed: 55, damage: 30 },
  weapons: [
    { id: 'bolt', name: '魔法飛彈', emoji: '✨', type: 'bolt', damage: 10, rate: 1.4, desc: '自動射向最近的敵人' },
    { id: 'orbit', name: '旋轉刀刃', emoji: '🗡️', type: 'orbit', damage: 8, rate: 1, desc: '繞著身體旋轉' },
    { id: 'nova', name: '雷電爆發', emoji: '⚡', type: 'nova', damage: 15, rate: 0.4, desc: '周圍範圍傷害' },
    { id: 'fire', name: '火球', emoji: '🔥', type: 'fire', damage: 25, rate: 0.6, desc: '爆炸範圍傷害' }
  ],
  passives: [
    { name: '跑鞋', desc: '移動速度 +15%', type: 'speed', value: 0.15 },
    { name: '力量戒指', desc: '所有傷害 +20%', type: 'damage', value: 0.2 },
    { name: '急速沙漏', desc: '攻擊速度 +15%', type: 'rate', value: 0.15 },
    { name: '心臟', desc: '最大生命 +25 並回滿', type: 'hp', value: 25 },
    { name: '磁鐵', desc: '撿經驗範圍 +50%', type: 'magnet', value: 0.5 },
    { name: '再生', desc: '每秒回 1 點生命', type: 'regen', value: 1 }
  ]
});
let s;
const W = 2000;
function wdef(id) { return C.weapons.find(w => w.id === id); }
function buff(k) { return s.buff[k] || 0; }
function spawn() {
  const t = s.time, pool = C.enemies.filter((e, i) => t > i * 40); const e = GK.pick(pool.length ? pool : C.enemies);
  const a = Math.random() * Math.PI * 2, d = Math.max(GK.W, GK.H) * 0.65; const hp = GK.num(e.hp, 12) * (1 + t / 90);
  s.foes.push({ def: e, x: s.pl.x + Math.cos(a) * d, y: s.pl.y + Math.sin(a) * d, hp, max: hp, r: 14, sp: GK.num(e.speed, 50, 10, 200), dmg: GK.num(e.damage, 6), hit: 0 });
}
function levelUp() {
  s.paused = true; s.lv++; GK.sfx('levelup');
  const opts = [];
  C.weapons.forEach(w => { const have = s.weps.find(x => x.id === w.id); if (!have && s.weps.length < 5) opts.push({ t: '🆕 ' + w.name, d: w.desc, f() { s.weps.push({ id: w.id, lv: 1, cd: 0 }); } }); else if (have && have.lv < 6) opts.push({ t: '⬆️ ' + w.name + ' Lv' + (have.lv + 1), d: '更強', f() { have.lv++; } }); });
  C.passives.forEach(p => opts.push({ t: p.name, d: p.desc, f() { const v = GK.num(p.value, 0.1); if (p.type === 'hp') { s.maxhp += v; s.hp = s.maxhp; } else s.buff[p.type] = buff(p.type) + v; } }));
  const pick = []; while (pick.length < 3 && opts.length) pick.push(opts.splice(GK.randi(0, opts.length - 1), 1)[0]);
  GK.menu({ title: '升級！Lv' + s.lv, subtitle: '選一個', buttons: pick.map((o, i) => ({ text: o.t + '：' + o.d, style: ['gold', 'blue', ''][i], onClick() { o.f(); GK.sfx('powerup'); GK.hideMenu(); s.paused = false; } })) });
}
function damage(f, d) { f.hp -= d; f.hit = 0.1; if (Math.random() < 0.4) GK.floatText(f.x - s.cam.x, f.y - s.cam.y - 14, Math.round(d), '#fff', 13); }
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🕹️ 在畫面任一處拖曳移動', '⚔️ 武器會自動攻擊', '💎 撿寶石升級，三選一變強', '👹 每 ' + C.bossEvery + ' 秒' + C.boss.name + '出現'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 10); }
});
GK.scene('play', { pausable: true,
  enter() { const w0 = C.weapons[0]; s = { pl: { x: 0, y: 0, r: 14 }, cam: { x: 0, y: 0 }, foes: [], gems: [], shots: [], fx: [], weps: [{ id: w0.id, lv: 1, cd: 0 }], hp: GK.num(C.hp, 100, 10), maxhp: GK.num(C.hp, 100, 10), xp: 0, need: 5, lv: 1, time: 0, kills: 0, spawnT: 0, buff: {}, inv: 0, bossT: GK.num(C.bossEvery, 60, 15), paused: false, regenT: 0 };
    this.stick = GK.joystick('any'); GK.music(true); },
  update(dt) {
    if (s.paused) return; s.time += dt; const pl = s.pl, st = this.stick;
    const sp = GK.num(C.player.speed, 140, 50, 300) * (1 + buff('speed')); pl.x += st.x * sp * dt; pl.y += st.y * sp * dt;
    if (st.x) s.face = st.x < 0;
    s.cam.x = pl.x - GK.W / 2; s.cam.y = pl.y - GK.H / 2; if (s.inv > 0) s.inv -= dt;
    if (buff('regen')) { s.regenT += dt; if (s.regenT > 1) { s.regenT = 0; s.hp = Math.min(s.maxhp, s.hp + buff('regen')); } }
    s.spawnT -= dt; if (s.spawnT <= 0) { const n = 1 + Math.floor(s.time / 25); for (let i = 0; i < n; i++) spawn(); s.spawnT = Math.max(0.25, 1.2 - s.time / 120); }
    s.bossT -= dt; if (s.bossT <= 0) { s.bossT = GK.num(C.bossEvery, 60, 15); const hp = GK.num(C.boss.hp, 1500) * (1 + s.time / 120); s.foes.push({ def: C.boss, boss: true, x: pl.x + GK.W * 0.6, y: pl.y, hp, max: hp, r: 40, sp: GK.num(C.boss.speed, 55), dmg: GK.num(C.boss.damage, 30), hit: 0 }); GK.toast('👹 ' + C.boss.name + '出現！', '#ff6b6b'); GK.sfx('explode'); GK.shake(8, 0.4); }
    const dm = 1 + buff('damage'), rt = 1 + buff('rate');
    for (const w of s.weps) { const d = wdef(w.id); if (!d) continue; const dmg = GK.num(d.damage, 10) * (1 + (w.lv - 1) * 0.35) * dm;
      if (d.type === 'orbit') { w.a = (w.a || 0) + dt * 3.5 * rt; const n = 1 + Math.floor(w.lv / 2); w.pts = []; for (let i = 0; i < n; i++) { const a = w.a + i * Math.PI * 2 / n; const q = { x: pl.x + Math.cos(a) * 70, y: pl.y + Math.sin(a) * 70 }; w.pts.push(q); for (const f of s.foes) if (GK.dist(q, f) < f.r + 16 && !(f.orbT > 0)) { damage(f, dmg); f.orbT = 0.4; } } continue; }
      w.cd -= dt; if (w.cd > 0) continue; w.cd = 1 / (GK.num(d.rate, 1, 0.1, 10) * rt);
      if (d.type === 'nova') { const R = 90 + w.lv * 12; s.fx.push({ x: pl.x, y: pl.y, r: R, t: 0.3, c: '#9be7ff' }); for (const f of s.foes) if (GK.dist(pl, f) < R) damage(f, dmg); GK.sfx('hit'); }
      else { let best = null, bd = 420; for (const f of s.foes) { const dd = GK.dist(pl, f); if (dd < bd) { bd = dd; best = f; } } if (!best) continue;
        const n = d.type === 'bolt' ? Math.min(5, 1 + Math.floor(w.lv / 2)) : 1; for (let i = 0; i < n; i++) { const a = GK.angle(pl, best) + (i - (n - 1) / 2) * 0.2; s.shots.push({ x: pl.x, y: pl.y, vx: Math.cos(a) * 420, vy: Math.sin(a) * 420, dmg, type: d.type, life: 1.4, emoji: d.emoji }); } GK.sfx('shoot'); } }
    for (const f of s.foes) if (f.orbT > 0) f.orbT -= dt;
    for (const b of s.shots) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; for (const f of s.foes) if (!b.dead && GK.dist(b, f) < f.r + 8) { b.dead = true; if (b.type === 'fire') { s.fx.push({ x: b.x, y: b.y, r: 70, t: 0.3, c: '#ff8a3d' }); for (const g of s.foes) if (GK.dist(b, g) < 70) damage(g, b.dmg); GK.sfx('explode'); } else damage(f, b.dmg); } }
    s.shots = s.shots.filter(b => !b.dead && b.life > 0);
    for (const f of s.foes) { if (f.hit > 0) f.hit -= dt; const a = GK.angle(f, pl); f.x += Math.cos(a) * f.sp * dt; f.y += Math.sin(a) * f.sp * dt;
      if (GK.dist(f, pl) < f.r + pl.r && s.inv <= 0) { s.hp -= f.dmg; s.inv = 0.5; GK.sfx('hurt'); GK.flash('#f00', 0.15); GK.shake(5, 0.2); if (s.hp <= 0) { GK.go('over'); return; } }
      if (f.hp <= 0) { f.dead = true; s.kills++; GK.burst(f.x - s.cam.x, f.y - s.cam.y, { count: f.boss ? 70 : 10, colors: ['#fff', '#b9f', '#7ff'], speed: f.boss ? 300 : 140 }); if (f.boss) { GK.sfx('win'); GK.shake(12, 0.5); for (let i = 0; i < 20; i++) s.gems.push({ x: f.x + GK.rand(-40, 40), y: f.y + GK.rand(-40, 40), v: 5 }); } else s.gems.push({ x: f.x, y: f.y, v: GK.num(f.def.xp, 1) }); } }
    s.foes = s.foes.filter(f => !f.dead && GK.dist(f, pl) < 1400);
    const mag = 60 * (1 + buff('magnet'));
    for (const g of s.gems) { const d = GK.dist(g, pl); if (d < mag) { const a = GK.angle(g, pl); g.x += Math.cos(a) * 400 * dt; g.y += Math.sin(a) * 400 * dt; } if (d < 18) { g.dead = true; s.xp += g.v; GK.sfx('coin'); } }
    s.gems = s.gems.filter(g => !g.dead); if (s.gems.length > 300) s.gems.splice(0, s.gems.length - 300);
    for (const e of s.fx) e.t -= dt; s.fx = s.fx.filter(e => e.t > 0);
    if (s.xp >= s.need) { s.xp -= s.need; s.need = Math.floor(s.need * 1.35 + 3); levelUp(); }
    const m = Math.floor(s.time / 60), sec = Math.floor(s.time % 60); GK.hud.set('⏱', m + ':' + String(sec).padStart(2, '0')); GK.hud.set('Lv', s.lv); GK.hud.set('💀', s.kills);
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom]); const cx = s.cam.x, cy = s.cam.y;
    c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 1; const g = 80; for (let x = -((cx % g) + g) % g; x < GK.W; x += g) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, GK.H); c.stroke(); } for (let y = -((cy % g) + g) % g; y < GK.H; y += g) { c.beginPath(); c.moveTo(0, y); c.lineTo(GK.W, y); c.stroke(); }
    for (const gm of s.gems) { c.fillStyle = gm.v >= 5 ? '#ff5aa5' : gm.v >= 3 ? '#5ab4ff' : '#5be37a'; c.beginPath(); c.moveTo(gm.x - cx, gm.y - cy - 6); c.lineTo(gm.x - cx + 5, gm.y - cy); c.lineTo(gm.x - cx, gm.y - cy + 6); c.lineTo(gm.x - cx - 5, gm.y - cy); c.fill(); }
    for (const e of s.fx) { c.strokeStyle = e.c; c.globalAlpha = e.t / 0.3; c.lineWidth = 6; c.beginPath(); c.arc(e.x - cx, e.y - cy, e.r * (1 - e.t / 0.3 * 0.3), 0, 7); c.stroke(); c.globalAlpha = 1; }
    for (const f of s.foes) { const sz = f.boss ? 100 : 34; GK.sprite(f.boss ? 'boss' : 'enemy_' + f.def.id, f.x - cx, f.y - cy, sz, f.def.emoji, { hurt: f.hit > 0, flip: f.x > s.pl.x }); if (f.boss) GK.bar(f.x - cx - 50, f.y - cy - 64, 100, 8, f.hp / f.max, '#ff5a5a'); }
    c.fillStyle = '#000'; for (const b of s.shots) { c.font = '18px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(b.emoji, b.x - cx, b.y - cy); }
    c.fillStyle = '#000'; for (const w of s.weps) if (w.pts) { const d = wdef(w.id); for (const q of w.pts) { c.font = '26px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(d.emoji, q.x - cx, q.y - cy); } }
    const pl = s.pl; if (!(s.inv > 0 && Math.floor(GK.t * 14) % 2)) GK.sprite('player', GK.W / 2, GK.H / 2, 50, C.player.emoji, { flip: s.face });
    GK.bar(GK.W / 2 - 26, GK.H / 2 + 30, 52, 6, s.hp / s.maxhp, '#4ade80');
    GK.bar(10, GK.H - 22, GK.W - 20, 10, s.xp / s.need, '#5ab4ff');
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const t = Math.floor(s.time), b = GK.best(t);
    GK.menu({ title: '倒下了…', subtitle: '存活 ' + Math.floor(t / 60) + ' 分 ' + (t % 60) + ' 秒・擊倒 ' + s.kills, lines: [b.isNew ? '🏆 新紀錄！' : '最久紀錄 ' + Math.floor(b.best / 60) + ' 分 ' + (b.best % 60) + ' 秒', '等級 ' + s.lv],
      buttons: [{ text: '再玩一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
