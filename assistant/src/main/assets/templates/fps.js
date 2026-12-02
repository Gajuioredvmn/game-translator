// 範本：毀滅戰士式第一人稱射擊：迷宮關卡、怪物、補血補彈、鑰匙開門、找出口下一層，越來越難
(function () {
const C = GK.config({
  title: '地獄突擊', subtitle: '殺出一條血路！', story: '', hp: 100,
  colors: { ceil: '#2a1a1a', floor: '#3a2a20', wall: '#8a4a3a', wall2: '#6a6a7a', exit: '#2aa84a' },
  weapons: [
    { id: 'pistol', name: '手槍', emoji: '🔫', damage: 15, rate: 3, spread: 0, ammo: 0 },
    { id: 'shotgun', name: '霰彈槍', emoji: '💥', damage: 12, rate: 1.2, spread: 5, ammo: 1 }
  ],
  enemies: [
    { id: 'imp', name: '小惡魔', emoji: '👿', hp: 30, damage: 8, speed: 1.2 },
    { id: 'zombie', name: '殭屍', emoji: '🧟', hp: 50, damage: 10, speed: 0.8 },
    { id: 'ghost', name: '幽靈', emoji: '👻', hp: 25, damage: 6, speed: 1.8 },
    { id: 'demon', name: '巨魔', emoji: '👹', hp: 150, damage: 20, speed: 0.9 }
  ],
  items: { health: { name: '醫療包', emoji: '❤️' }, ammo: { name: '彈藥', emoji: '📦' }, key: { name: '鑰匙', emoji: '🗝️' } }
});
let s; const FOV = Math.PI / 3;
function genMap(n) {
  const W = 15 + n * 2, H = 15 + n * 2; const m = []; for (let y = 0; y < H; y++) m.push(new Array(W).fill(1));
  const rooms = []; for (let i = 0; i < 40 && rooms.length < 6 + n; i++) { const w = GK.randi(3, 5), h = GK.randi(3, 5), x = GK.randi(1, W - w - 2), y = GK.randi(1, H - h - 2);
    if (rooms.some(r => x < r.x + r.w + 1 && x + w + 1 > r.x && y < r.y + r.h + 1 && y + h + 1 > r.y)) continue; rooms.push({ x, y, w, h }); }
  rooms.forEach(r => { for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) m[y][x] = 0; });
  const cx = r => Math.floor(r.x + r.w / 2), cy = r => Math.floor(r.y + r.h / 2);
  for (let i = 1; i < rooms.length; i++) { let x = cx(rooms[i - 1]), y = cy(rooms[i - 1]); const tx = cx(rooms[i]), ty = cy(rooms[i]); while (x !== tx) { m[y][x] = 0; x += Math.sign(tx - x); } while (y !== ty) { m[y][x] = 0; y += Math.sign(ty - y); } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y][x] === 1 && Math.random() < 0.25) m[y][x] = 2;
  const last = rooms[rooms.length - 1]; let ex = last.x + last.w, ey = cy(last); m[ey][ex] = 3;
  const ents = []; rooms.slice(1).forEach((r, i) => { const k = GK.randi(1, 2 + Math.floor(n / 2)); for (let j = 0; j < k; j++) { const pool = C.enemies.filter((e, q) => q <= Math.min(C.enemies.length - 1, n + 1)); ents.push({ t: 'foe', x: r.x + 0.5 + Math.random() * (r.w - 1), y: r.y + 0.5 + Math.random() * (r.h - 1), def: GK.pick(pool) }); }
    if (Math.random() < 0.6) ents.push({ t: Math.random() < 0.5 ? 'health' : 'ammo', x: r.x + 0.5 + Math.random() * (r.w - 1), y: r.y + 0.5 + Math.random() * (r.h - 1) }); });
  const kr = rooms[GK.randi(1, rooms.length - 2)] || rooms[1]; ents.push({ t: 'key', x: kr.x + kr.w / 2, y: kr.y + kr.h / 2 });
  return { m, W, H, start: { x: cx(rooms[0]) + 0.5, y: cy(rooms[0]) + 0.5 }, ents };
}
function wall(x, y) { const r = s.map.m[Math.floor(y)]; return r ? r[Math.floor(x)] : 1; }
function startFloor() { s.map = genMap(s.floor); s.x = s.map.start.x; s.y = s.map.start.y; s.a = 0; s.key = false;
  s.foes = s.map.ents.filter(e => e.t === 'foe').map(e => ({ x: e.x, y: e.y, def: e.def, hp: GK.num(e.def.hp, 30) * (1 + s.floor * 0.2), cd: 1, hit: 0, aw: false }));
  s.items = s.map.ents.filter(e => e.t !== 'foe'); GK.toast('第 ' + s.floor + ' 層　找到' + C.items.key.emoji + '再到綠色出口', '#ffd34d'); }
function los(x0, y0, x1, y1) { const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d * 6); for (let i = 1; i < n; i++) { if (wall(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false; } return true; }
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🕹️ 左下搖桿：上下前進後退、左右轉身', '🔫 右下開火，🔄 換武器', C.items.key.emoji + ' 撿鑰匙，到綠色出口下一層', C.items.health.emoji + '補血 ' + C.items.ammo.emoji + '補彈'].filter(Boolean), buttons: [{ text: '開始遊戲', onClick() { GK.go('play'); } }] }); },
  draw() { GK.background('bg', ['#2a0a0a', '#050101'], GK.t * 10); }
});
GK.scene('play', { pausable: true,
  enter() { s = { floor: 1, hp: GK.num(C.hp, 100, 20), ammo: 20, wi: 0, cd: 0, score: 0, kills: 0, flash: 0, bob: 0, z: [] }; startFloor();
    this.stick = GK.joystick('left'); this.F = GK.vbutton('🔫', 0.84, 0.88, 42, '#ff5a5a'); this.Wb = GK.vbutton('🔄', 0.66, 0.93, 26, '#5ab4ff'); GK.music(true); },
  update(dt) {
    const st = this.stick, k = GK.keys; const turn = st.x || ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)), mv = -st.y || ((k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0));
    s.a += turn * 2.4 * dt; const sp = 2.6 * mv * dt, nx = s.x + Math.cos(s.a) * sp, ny = s.y + Math.sin(s.a) * sp;
    const free = (x, y) => { const w = wall(x, y); if (w === 3) { if (s.key) { s.floor++; s.score += 500; GK.sfx('win'); startFloor(); } else GK.toast('需要' + C.items.key.emoji + C.items.key.name, '#ff8a8a'); return false; } return !w; };
    if (free(nx + Math.sign(nx - s.x) * 0.2, s.y)) s.x = nx; if (free(s.x, ny + Math.sign(ny - s.y) * 0.2)) s.y = ny; if (mv) s.bob += dt * 10;
    if (this.Wb.pressed) { s.wi = (s.wi + 1) % C.weapons.length; GK.toast(C.weapons[s.wi].emoji + ' ' + C.weapons[s.wi].name); GK.sfx('click'); }
    s.cd -= dt; const W = C.weapons[s.wi];
    if ((this.F.down || k[' ']) && s.cd <= 0) { const need = GK.num(W.ammo, 0); if (need && s.ammo < need) { GK.toast('沒子彈了，換' + C.weapons[0].name); s.wi = 0; }
      else { s.ammo -= need; s.cd = 1 / GK.num(W.rate, 2, 0.3, 10); s.flash = 0.08; GK.sfx('shoot'); GK.shake(3, 0.08);
        const pel = Math.max(1, GK.num(W.spread, 0) + 1); for (let i = 0; i < pel; i++) { const ang = s.a + (i - (pel - 1) / 2) * 0.05; let best = null, bd = 99;
          for (const f of s.foes) { if (f.dead) continue; const d = Math.hypot(f.x - s.x, f.y - s.y), fa = Math.atan2(f.y - s.y, f.x - s.x); let da = Math.abs(((fa - ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI); if (da < Math.atan2(0.35, d) && d < bd && los(s.x, s.y, f.x, f.y)) { bd = d; best = f; } }
          if (best) { best.hp -= GK.num(W.damage, 15); best.hit = 0.12; best.aw = true; if (best.hp <= 0) { best.dead = true; s.kills++; s.score += 100; GK.sfx('explode'); if (Math.random() < 0.3) s.items.push({ t: 'ammo', x: best.x, y: best.y }); } } } } }
    for (const f of s.foes) { if (f.dead) continue; if (f.hit > 0) f.hit -= dt; const d = Math.hypot(f.x - s.x, f.y - s.y); if (!f.aw && d < 6 && los(f.x, f.y, s.x, s.y)) f.aw = true; if (!f.aw) continue;
      if (d > 0.9) { const a = Math.atan2(s.y - f.y, s.x - f.x), v = GK.num(f.def.speed, 1, 0.2, 3) * dt; const nx2 = f.x + Math.cos(a) * v, ny2 = f.y + Math.sin(a) * v; if (!wall(nx2, f.y)) f.x = nx2; if (!wall(f.x, ny2)) f.y = ny2; }
      else { f.cd -= dt; if (f.cd <= 0) { f.cd = 1.1; s.hp -= GK.num(f.def.damage, 8) * (1 + s.floor * 0.1); GK.sfx('hurt'); GK.flash('#f00', 0.2); GK.shake(6, 0.2); if (s.hp <= 0) { GK.go('over'); return; } } } }
    s.foes = s.foes.filter(f => !f.dead);
    for (const it of s.items) if (!it.got && Math.hypot(it.x - s.x, it.y - s.y) < 0.6) { it.got = true; GK.sfx('powerup');
      if (it.t === 'health') { s.hp = Math.min(GK.num(C.hp, 100), s.hp + 30); GK.toast('+30 ' + C.items.health.emoji); } else if (it.t === 'ammo') { s.ammo += 10; GK.toast('+10 ' + C.items.ammo.emoji); } else { s.key = true; GK.toast(C.items.key.emoji + ' 拿到鑰匙！去出口', '#ffd34d'); } }
    s.items = s.items.filter(i => !i.got); if (s.flash > 0) s.flash -= dt;
    GK.hud.set('❤', Math.max(0, Math.round(s.hp))); GK.hud.set('📦', s.ammo); GK.hud.set('層', s.floor); GK.hud.set(C.items.key.emoji, s.key ? '✔' : '✘');
  },
  draw(c) {
    const VH = GK.H * 0.72, cols = 120, cw = GK.W / cols;
    let g = c.createLinearGradient(0, 0, 0, VH / 2); g.addColorStop(0, '#000'); g.addColorStop(1, C.colors.ceil); c.fillStyle = g; c.fillRect(0, 0, GK.W, VH / 2);
    g = c.createLinearGradient(0, VH / 2, 0, VH); g.addColorStop(0, '#000'); g.addColorStop(1, C.colors.floor); c.fillStyle = g; c.fillRect(0, VH / 2, GK.W, VH / 2);
    const zb = []; const bob = Math.sin(s.bob) * 4;
    for (let i = 0; i < cols; i++) { const ra = s.a - FOV / 2 + FOV * i / cols, dx = Math.cos(ra), dy = Math.sin(ra);
      let mx = Math.floor(s.x), my = Math.floor(s.y); const ddx = Math.abs(1 / dx), ddy = Math.abs(1 / dy); const stx = dx < 0 ? -1 : 1, sty = dy < 0 ? -1 : 1;
      let sx = dx < 0 ? (s.x - mx) * ddx : (mx + 1 - s.x) * ddx, sy = dy < 0 ? (s.y - my) * ddy : (my + 1 - s.y) * ddy, side = 0, w = 0;
      for (let k = 0; k < 64 && !w; k++) { if (sx < sy) { sx += ddx; mx += stx; side = 0; } else { sy += ddy; my += sty; side = 1; } w = wall(mx + 0.5, my + 0.5); }
      const dist = (side === 0 ? sx - ddx : sy - ddy) * Math.cos(ra - s.a); zb.push(dist); const h = Math.min(VH * 3, VH / Math.max(0.1, dist));
      const col = w === 3 ? C.colors.exit : w === 2 ? C.colors.wall2 : C.colors.wall; c.fillStyle = col; c.fillRect(i * cw, VH / 2 - h / 2 + bob, cw + 1, h);
      c.fillStyle = 'rgba(0,0,0,' + Math.min(0.85, dist / 10 + (side ? 0.18 : 0)) + ')'; c.fillRect(i * cw, VH / 2 - h / 2 + bob, cw + 1, h); }
    const spr = [...s.foes.map(f => ({ x: f.x, y: f.y, f })), ...s.items.map(i => ({ x: i.x, y: i.y, i }))].map(o => ({ ...o, d: Math.hypot(o.x - s.x, o.y - s.y) })).sort((a, b) => b.d - a.d);
    for (const o of spr) { let ang = Math.atan2(o.y - s.y, o.x - s.x) - s.a; ang = ((ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI; if (Math.abs(ang) > FOV / 2 + 0.2) continue;
      const sx = GK.W / 2 + Math.tan(ang) / Math.tan(FOV / 2) * GK.W / 2, size = Math.min(VH * 1.5, VH / Math.max(0.2, o.d) * (o.f ? 0.8 : 0.45)); const ci = Math.floor(sx / cw); if (zb[ci] != null && zb[ci] < o.d) continue;
      const y = VH / 2 + (o.f ? 0 : size * 0.6) + bob; if (o.f) GK.sprite('enemy_' + o.f.def.id, sx, y, size, o.f.def.emoji, { hurt: o.f.hit > 0, shadow: false, alpha: Math.max(0.3, 1 - o.d / 12) });
      else GK.sprite('item_' + o.i.t, sx, y, size, C.items[o.i.t].emoji, { shadow: false }); }
    const W = C.weapons[s.wi]; GK.sprite('weapon_' + W.id, GK.W * 0.55, VH - 50 + Math.abs(Math.sin(s.bob)) * 8 + (s.flash > 0 ? 10 : 0), 120, W.emoji, { shadow: false });
    if (s.flash > 0) { c.fillStyle = 'rgba(255,220,120,.25)'; c.fillRect(0, 0, GK.W, VH); }
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 2; c.beginPath(); c.moveTo(GK.W / 2 - 8, VH / 2); c.lineTo(GK.W / 2 + 8, VH / 2); c.moveTo(GK.W / 2, VH / 2 - 8); c.lineTo(GK.W / 2, VH / 2 + 8); c.stroke();
    c.fillStyle = '#111'; c.fillRect(0, VH, GK.W, GK.H - VH);
    const ms = 4, ox = GK.W - s.map.W * ms - 8, oy = VH + 8; c.globalAlpha = 0.8; for (let y = 0; y < s.map.H; y++) for (let x = 0; x < s.map.W; x++) { const w = s.map.m[y][x]; if (w) { c.fillStyle = w === 3 ? C.colors.exit : '#555'; c.fillRect(ox + x * ms, oy + y * ms, ms, ms); } }
    c.fillStyle = '#ff0'; c.fillRect(ox + s.x * ms - 2, oy + s.y * ms - 2, 4, 4); c.globalAlpha = 1;
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const b = GK.best(s.score); GK.menu({ title: '你陣亡了', subtitle: '第 ' + s.floor + ' 層・擊殺 ' + s.kills, lines: ['分數 ' + s.score, b.isNew ? '🏆 新紀錄！' : '最高分 ' + b.best], buttons: [{ text: '再戰一次', onClick() { GK.go('play'); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
