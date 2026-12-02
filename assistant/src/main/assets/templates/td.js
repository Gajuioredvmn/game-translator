// 範本：塔防（含 roguelike 三選一強化、無限波次、魔王）
(function () {
const C = GK.config({
  title: '塔防大作戰', subtitle: '守住基地！', story: '', lives: 20, gold: 150, bossEvery: 5, perkEvery: 3, waveGap: 4,
  colors: { top: '#1d3b2a', bottom: '#0a140e', road: '#8a6a3f' },
  base: { name: '基地', emoji: '🏰' },
  path: [[0.5, -0.05], [0.5, 0.2], [0.15, 0.3], [0.15, 0.48], [0.85, 0.55], [0.85, 0.72], [0.5, 0.8], [0.5, 0.92]],
  towers: [
    { id: 'archer', name: '弓箭塔', emoji: '🏹', cost: 50, damage: 8, range: 110, rate: 1.6, color: '#ffd34d', desc: '射速快' },
    { id: 'cannon', name: '砲塔', emoji: '💣', cost: 90, damage: 22, range: 95, rate: 0.6, splash: 45, color: '#ff8a3d', desc: '範圍爆炸' },
    { id: 'ice', name: '冰霜塔', emoji: '❄️', cost: 70, damage: 4, range: 100, rate: 1.0, slow: 0.5, color: '#7fdcff', desc: '讓敵人變慢' },
    { id: 'magic', name: '魔法塔', emoji: '🔮', cost: 120, damage: 14, range: 130, rate: 1.0, pierce: true, color: '#c77dff', desc: '無視護甲' }
  ],
  enemies: [
    { id: 'grunt', name: '小兵', emoji: '👺', hp: 30, speed: 45, reward: 6 },
    { id: 'fast', name: '快腿', emoji: '🦊', hp: 18, speed: 85, reward: 7 },
    { id: 'tank', name: '重甲', emoji: '🐗', hp: 90, speed: 30, reward: 14, armor: 4 },
    { id: 'fly', name: '飛行', emoji: '🦇', hp: 25, speed: 60, reward: 9, flying: true }
  ],
  boss: { name: '魔王', emoji: '👹', hp: 600, speed: 26, reward: 150, armor: 3 },
  perks: [
    { name: '鋒利箭頭', desc: '所有塔傷害 +25%', type: 'damage', value: 0.25 },
    { name: '快速裝填', desc: '所有塔射速 +20%', type: 'rate', value: 0.2 },
    { name: '鷹眼', desc: '所有塔射程 +15%', type: 'range', value: 0.15 },
    { name: '戰爭財', desc: '擊殺金幣 +30%', type: 'gold', value: 0.3 },
    { name: '城牆加固', desc: '生命 +5', type: 'life', value: 5 },
    { name: '利息', desc: '每波結束得到目前金幣的 10%', type: 'interest', value: 0.1 },
    { name: '寒冬', desc: '所有敵人速度 -10%', type: 'slowall', value: 0.1 },
    { name: '補給', desc: '立刻得到 200 金幣', type: 'cash', value: 200 }
  ]
});
const T = C.towers.slice(0, 4), E = C.enemies.slice(0, 6);
let st;
function px(p) { const top = 64, bot = 120; return { x: p[0] * GK.W, y: top + p[1] * (GK.H - top - bot) }; }
function pathPts() { return C.path.map(px); }
function pathLen(ps) { let L = 0; for (let i = 1; i < ps.length; i++) L += GK.dist(ps[i - 1], ps[i]); return L; }
function posAt(ps, d) { for (let i = 1; i < ps.length; i++) { const s = GK.dist(ps[i - 1], ps[i]); if (d <= s) { const t = d / s; return { x: GK.lerp(ps[i - 1].x, ps[i].x, t), y: GK.lerp(ps[i - 1].y, ps[i].y, t) }; } d -= s; } return ps[ps.length - 1]; }
function distToPath(ps, p) { let m = 1e9; for (let i = 1; i < ps.length; i++) { const a = ps[i - 1], b = ps[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy; let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0; t = GK.clamp(t, 0, 1); m = Math.min(m, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t)); } return m; }
function mod(t, k) { return t[k] * (1 + (st.buff[k] || 0)); }
function newWave() {
  st.wave++; const boss = C.bossEvery > 0 && st.wave % C.bossEvery === 0;
  const n = 6 + Math.floor(st.wave * 1.8); st.queue = [];
  const pool = E.filter((e, i) => i === 0 || st.wave >= i * 2);
  for (let i = 0; i < n; i++) st.queue.push(GK.pick(pool));
  if (boss) st.queue.push(Object.assign({ boss: true }, C.boss));
  st.spawnT = 0; st.hpScale = 1 + (st.wave - 1) * 0.22 + Math.pow(st.wave, 1.35) * 0.02;
  GK.toast(boss ? '👹 ' + C.boss.name + '來襲！第 ' + st.wave + ' 波' : '第 ' + st.wave + ' 波', boss ? '#ff6b6b' : '#ffd34d'); GK.sfx(boss ? 'explode' : 'levelup');
}
function choosePerk() {
  st.paused = true; const opts = []; const pool = C.perks.slice();
  while (opts.length < 3 && pool.length) opts.push(pool.splice(GK.randi(0, pool.length - 1), 1)[0]);
  GK.menu({ title: '選擇強化', subtitle: '第 ' + st.wave + ' 波完成！', buttons: opts.map((p, i) => ({ text: p.name + '：' + p.desc, style: ['gold', 'blue', ''][i], onClick() {
    const v = GK.num(p.value, 0.1);
    if (p.type === 'life') st.lives += v; else if (p.type === 'cash') st.gold += v; else st.buff[p.type] = (st.buff[p.type] || 0) + v;
    st.perks.push(p.name); GK.sfx('powerup'); GK.hideMenu(); st.paused = false; } })) });
}
function towerMenu(t) {
  st.paused = true; const up = Math.round(t.def.cost * 0.8 * t.lv), sell = Math.round(t.spent * 0.6);
  GK.menu({ title: t.def.name + ' Lv' + t.lv, lines: ['傷害 ' + Math.round(t.dmg) + '　射程 ' + Math.round(t.range) + '　射速 ' + t.rate.toFixed(1)],
    buttons: [
      { text: t.lv < 5 ? '升級（' + up + '💰）' : '已滿級', style: 'gold', onClick() { if (t.lv < 5 && st.gold >= up) { st.gold -= up; t.spent += up; t.lv++; t.dmg *= 1.45; t.range *= 1.08; t.rate *= 1.12; GK.burst(t.x, t.y, { count: 20, color: '#ffd34d' }); GK.sfx('powerup'); } else if (t.lv < 5) GK.toast('金幣不足', '#ff8a8a'); GK.hideMenu(); st.paused = false; } },
      { text: '賣掉（+' + sell + '💰）', style: 'red', onClick() { st.gold += sell; st.towers.splice(st.towers.indexOf(t), 1); GK.sfx('coin'); GK.hideMenu(); st.paused = false; } },
      { text: '關閉', style: 'gray', onClick() { GK.hideMenu(); st.paused = false; } }] });
}
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '👇 下方選塔，點空地蓋塔', '👆 點塔可以升級或賣掉', '🎁 每 ' + C.perkEvery + ' 波三選一強化', '👹 每 ' + C.bossEvery + ' 波' + C.boss.name + '來襲，無限挑戰'].filter(Boolean),
    buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw(c) { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 10); }
});
GK.scene('play', { pausable: true,
  enter() {
    st = { wave: 0, lives: GK.num(C.lives, 20, 1), gold: GK.num(C.gold, 150, 0), towers: [], foes: [], shots: [], queue: [], gap: 2, sel: 0, buff: {}, perks: [], score: 0, paused: false, speed: 1 };
    this.ps = pathPts(); this.L = pathLen(this.ps); this.speedBtn = GK.vbutton('x1', 0.08, 0.14, 24, '#555');
    GK.music(true);
  },
  update(dt0) {
    if (this.speedBtn.pressed) { st.speed = st.speed === 1 ? 2 : 1; this.speedBtn.label = 'x' + st.speed; }
    if (st.paused) return; const dt = dt0 * st.speed, ps = this.ps, p = GK.pointer;
    if (p.pressed) {
      const barY = GK.H - 100;
      if (p.y > barY) { const i = Math.floor(p.x / (GK.W / T.length)); if (T[i]) { st.sel = i; GK.sfx('click'); } }
      else {
        const hit = st.towers.find(t => GK.dist(t, p) < 24);
        if (hit) towerMenu(hit);
        else if (p.y > 64) {
          const d = T[st.sel];
          if (distToPath(ps, p) < 30) GK.toast('不能蓋在路上');
          else if (st.towers.some(t => GK.dist(t, p) < 40)) GK.toast('太擠了');
          else if (st.gold < d.cost) GK.toast('金幣不足（要 ' + d.cost + '）', '#ff8a8a');
          else { st.gold -= d.cost; st.towers.push({ x: p.x, y: p.y, def: d, lv: 1, cd: 0, spent: d.cost, dmg: GK.num(d.damage, 10), range: GK.num(d.range, 100, 40, 260), rate: GK.num(d.rate, 1, 0.1, 10), s: 0 }); GK.tween(st.towers[st.towers.length - 1], { s: 1 }, 0.35, 'back'); GK.burst(p.x, p.y, { count: 14, color: d.color || '#8fd3ff' }); GK.sfx('coin'); }
        }
      }
    }
    // 波次
    if (st.queue.length) { st.spawnT -= dt; if (st.spawnT <= 0) { const e = st.queue.shift(); const hp = GK.num(e.hp, 30) * st.hpScale; st.foes.push({ def: e, d: 0, hp, max: hp, sp: GK.num(e.speed, 45, 5, 200) * (1 - (st.buff.slowall || 0)), armor: GK.num(e.armor, 0), slowT: 0, hit: 0, boss: !!e.boss, fly: !!e.flying }); st.spawnT = Math.max(0.35, 1.0 - st.wave * 0.03); } }
    else if (!st.foes.length) {
      if (st.wave > 0 && !st.waveDone) { st.waveDone = true; const bonus = 20 + st.wave * 5 + Math.floor(st.gold * (st.buff.interest || 0)); st.gold += bonus; GK.floatText(GK.W / 2, GK.H / 2, '波次獎勵 +' + bonus + '💰', '#ffd34d', 24); if (C.perkEvery > 0 && st.wave % C.perkEvery === 0) { choosePerk(); return; } }
      st.gap -= dt; if (st.gap <= 0) { st.waveDone = false; newWave(); st.gap = GK.num(C.waveGap, 4, 1, 15); }
    }
    // 敵人移動
    for (let i = st.foes.length - 1; i >= 0; i--) {
      const f = st.foes[i]; if (f.hit > 0) f.hit -= dt; if (f.slowT > 0) f.slowT -= dt;
      f.d += f.sp * (f.slowT > 0 ? f.slowMul : 1) * dt; const q = posAt(ps, f.d); f.x = q.x; f.y = q.y;
      if (f.d >= this.L) { st.foes.splice(i, 1); st.lives -= f.boss ? 5 : 1; GK.sfx('hurt'); GK.flash('#f00', 0.2); GK.shake(8, 0.3); if (st.lives <= 0) { GK.go('over'); return; } }
    }
    // 塔攻擊
    for (const t of st.towers) {
      t.cd -= dt; if (t.cd > 0) continue; const rg = t.range * (1 + (st.buff.range || 0));
      let best = null; for (const f of st.foes) { if (GK.dist(t, f) < rg && (!best || f.d > best.d)) best = f; }
      if (best) { t.cd = 1 / (t.rate * (1 + (st.buff.rate || 0))); st.shots.push({ x: t.x, y: t.y, to: best, t: t, color: t.def.color || '#fff' }); GK.sfx('shoot'); }
    }
    for (let i = st.shots.length - 1; i >= 0; i--) {
      const s = st.shots[i], f = s.to; if (st.foes.indexOf(f) < 0) { st.shots.splice(i, 1); continue; }
      const a = Math.atan2(f.y - s.y, f.x - s.x); s.x += Math.cos(a) * 480 * dt; s.y += Math.sin(a) * 480 * dt;
      if (GK.dist(s, f) < 14) {
        st.shots.splice(i, 1); const d = s.t.def, dmg = s.t.dmg * (1 + (st.buff.damage || 0));
        const hitOne = g => { const real = Math.max(1, dmg - (d.pierce ? 0 : g.armor)); g.hp -= real; g.hit = 0.1; if (d.slow) { g.slowT = 1.5; g.slowMul = 1 - GK.num(d.slow, 0.4, 0, 0.9); } GK.floatText(g.x, g.y - 16, Math.round(real), '#fff', 14); };
        if (d.splash) { GK.burst(f.x, f.y, { count: 16, color: d.color, speed: 160 }); GK.shake(3, 0.1); st.foes.filter(g => GK.dist(g, f) < d.splash).forEach(hitOne); } else hitOne(f);
        for (let j = st.foes.length - 1; j >= 0; j--) { const g = st.foes[j]; if (g.hp <= 0) { st.foes.splice(j, 1); const r = Math.round(GK.num(g.def.reward, 6) * (1 + (st.buff.gold || 0))); st.gold += r; st.score += g.boss ? 500 : 10; GK.floatText(g.x, g.y, '+' + r + '💰', '#ffd34d', g.boss ? 28 : 18); GK.burst(g.x, g.y, { count: g.boss ? 60 : 16, colors: ['#ffd34d', '#ff6a3d', '#fff'], speed: g.boss ? 300 : 170 }); GK.sfx(g.boss ? 'win' : 'explode'); if (g.boss) GK.shake(12, 0.5); } }
      }
    }
    GK.hud.set('💰', st.gold); GK.hud.set('❤', st.lives); GK.hud.set('波', st.wave); GK.hud.set('分', st.score);
  },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom]);
    const ps = this.ps; c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(0,0,0,.35)'; c.lineWidth = 46; c.beginPath(); ps.forEach((q, i) => i ? c.lineTo(q.x, q.y + 3) : c.moveTo(q.x, q.y + 3)); c.stroke();
    c.strokeStyle = C.colors.road; c.lineWidth = 40; c.beginPath(); ps.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 2; c.setLineDash([10, 12]); c.beginPath(); ps.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.stroke(); c.restore();
    const end = ps[ps.length - 1]; GK.sprite('base', end.x, end.y - 6, 56, C.base.emoji);
    for (const t of st.towers) { GK.sprite('tower_' + t.def.id, t.x, t.y, 44 * (t.s || 0.01), t.def.emoji); if (t.lv > 1) GK.text('★'.repeat(t.lv - 1), t.x, t.y + 26, { size: 10, color: '#ffd34d' }); }
    for (const s of st.shots) { c.fillStyle = s.color; c.beginPath(); c.arc(s.x, s.y, 5, 0, 7); c.fill(); }
    for (const f of st.foes) {
      const sz = f.boss ? 64 : 34; const k = f.boss ? 'boss' : 'enemy_' + f.def.id;
      GK.sprite(k, f.x, f.y - (f.fly ? 12 : 0), sz, f.def.emoji, { hurt: f.hit > 0 });
      if (f.slowT > 0) { c.fillStyle = 'rgba(127,220,255,.35)'; c.beginPath(); c.arc(f.x, f.y, sz * 0.5, 0, 7); c.fill(); }
      GK.bar(f.x - sz / 2, f.y - sz / 2 - 10, sz, 5, f.hp / f.max, f.boss ? '#ff5a5a' : '#4ade80');
    }
    // 下方選塔列
    const bw = GK.W / T.length, by = GK.H - 100; GK.roundRect(4, by, GK.W - 8, 96, 16, 'rgba(0,0,0,.55)');
    T.forEach((d, i) => { const x = bw * i + bw / 2; if (i === st.sel) GK.roundRect(bw * i + 8, by + 6, bw - 16, 84, 12, 'rgba(255,211,77,.25)', '#ffd34d');
      GK.sprite('tower_' + d.id, x, by + 32, 38, d.emoji, { shadow: false }); GK.text(d.name, x, by + 62, { size: 13 }); GK.text(d.cost + '💰', x, by + 80, { size: 12, color: st.gold >= d.cost ? '#ffd34d' : '#ff8a8a' }); });
    if (st.paused) return; const p = GK.pointer;
    if (p.down && p.y < by && p.y > 64) { const d = T[st.sel]; c.strokeStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(p.x, p.y, d.range, 0, 7); c.stroke(); }
    if (!st.queue.length && !st.foes.length && st.gap > 0) GK.text('下一波 ' + Math.ceil(st.gap), GK.W / 2, 90, { size: 18, color: '#ffd34d' });
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const b = GK.best(st.wave);
    GK.menu({ title: '防線失守', subtitle: '撐到第 ' + st.wave + ' 波・分數 ' + st.score, lines: [b.isNew ? '🏆 新紀錄！' : '最高紀錄：第 ' + b.best + ' 波', st.perks.length ? '強化：' + st.perks.join('、') : ''].filter(Boolean),
      buttons: [{ text: '再玩一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw(c) { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
