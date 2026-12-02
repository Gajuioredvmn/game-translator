// 範本：武俠 RPG（回合制）：闖蕩江湖路線圖（戰鬥、客棧、奇遇、魔頭）、武功招式耗內力、升級學新招、客棧買丹藥，章節無限延續
(function () {
const C = GK.config({
  title: '江湖行', subtitle: '一劍一酒走天涯', story: '少年離開師門，踏上尋找殺父仇人的旅程。',
  colors: { top: '#3a2e22', bottom: '#120d08' },
  hero: { name: '少俠', emoji: '🧑', hp: 120, mp: 40, atk: 14, def: 4 },
  skills: [
    { name: '基本劍法', level: 1, mp: 0, power: 1.0, desc: '普通攻擊' },
    { name: '燕返', level: 1, mp: 8, power: 1.8, desc: '快劍兩連擊' },
    { name: '金鐘罩', level: 3, mp: 10, power: 0, heal: 0, guard: true, desc: '三回合減傷一半' },
    { name: '降龍掌', level: 5, mp: 18, power: 3.0, desc: '剛猛掌力' },
    { name: '回春訣', level: 4, mp: 14, power: 0, heal: 0.4, desc: '回復四成氣血' },
    { name: '萬劍歸宗', level: 8, mp: 30, power: 2.2, all: true, desc: '攻擊全部敵人' }
  ],
  enemies: [
    { id: 'bandit', name: '山賊', emoji: '🥷', hp: 50, atk: 10, def: 2, exp: 12, silver: 8 },
    { id: 'wolf', name: '野狼', emoji: '🐺', hp: 40, atk: 12, def: 1, exp: 10, silver: 3 },
    { id: 'monk', name: '惡僧', emoji: '🧔', hp: 80, atk: 13, def: 5, exp: 20, silver: 14 },
    { id: 'assassin', name: '刺客', emoji: '🗡️', hp: 60, atk: 18, def: 3, exp: 24, silver: 18 }
  ],
  bosses: [{ name: '黑風寨主', emoji: '👹', hp: 300, atk: 22, def: 6 }, { name: '血刀老祖', emoji: '🩸', hp: 450, atk: 28, def: 8 }, { name: '魔教教主', emoji: '😈', hp: 650, atk: 34, def: 10 }],
  shop: [
    { name: '金創藥', emoji: '🩹', price: 15, hp: 60, mp: 0 }, { name: '九轉還魂丹', emoji: '💊', price: 40, hp: 999, mp: 0 }, { name: '人參', emoji: '🌿', price: 25, hp: 0, mp: 30 }
  ],
  events: [
    { text: '路邊一位老乞丐向你討酒喝。', choices: [{ text: '分他一壺好酒', silver: -10, exp: 30, say: '老乞丐傳你一招半式，功力大進！' }, { text: '視而不見', say: '你繼續趕路。' }] },
    { text: '山洞裡發現一本殘破的秘笈。', choices: [{ text: '參悟秘笈', exp: 40, hp: -20, say: '走火入魔了一下，但功力精進！' }, { text: '收起來賣錢', silver: 30, say: '當鋪給了你 30 兩銀子。' }] },
    { text: '一群百姓被惡霸欺負。', choices: [{ text: '拔刀相助', fight: true, say: '惡霸惱羞成怒！' }, { text: '息事寧人，賠錢了事', silver: -15, say: '惡霸拿了錢走了。' }] }
  ],
  chapters: ['初入江湖', '黑風寨', '血刀門', '光明頂']
});
let s;
function heroMax() { const h = C.hero; return { hp: Math.round(GK.num(h.hp, 120) * (1 + (s.lv - 1) * 0.15)), mp: Math.round(GK.num(h.mp, 40) * (1 + (s.lv - 1) * 0.1)), atk: GK.num(h.atk, 14) * (1 + (s.lv - 1) * 0.12), def: GK.num(h.def, 4) + s.lv }; }
function newChapter() { s.node = 0; const n = 6; s.route = []; for (let i = 0; i < n; i++) s.route.push(i === n - 1 ? 'boss' : i === 2 || i === 4 ? (Math.random() < 0.5 ? 'inn' : 'event') : Math.random() < 0.25 ? 'event' : 'fight'); }
function gainExp(e) { s.exp += e; while (s.exp >= s.need) { s.exp -= s.need; s.lv++; s.need = Math.floor(s.need * 1.4); const m = heroMax(); s.hp = m.hp; s.mp = m.mp; GK.toast('升到 ' + s.lv + ' 級！', '#ffd34d'); GK.sfx('levelup');
  C.skills.filter(k => GK.num(k.level, 1) === s.lv).forEach(k => setTimeout(() => GK.toast('領悟新武功：' + k.name + '！', '#ff8adf'), 900)); } }
function btn(x, y, w, h, label, sub, ok) { GK.roundRect(x, y, w, h, 12, ok ? 'rgba(120,70,20,.9)' : 'rgba(60,50,40,.8)', ok ? '#ffd38a' : '#776'); GK.text(label, x + w / 2, y + h / 2 - (sub ? 8 : 0), { size: 16, color: ok ? '#fff' : '#aaa' }); if (sub) GK.text(sub, x + w / 2, y + h / 2 + 12, { size: 11, color: '#ffd38a' });
  const p = GK.pointer; return ok && p.pressed && p.x > x && p.x < x + w && p.y > y && p.y < y + h; }
GK.scene('title', {
  enter() { GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🗺️ 沿著江湖路線前進', '⚔️ 回合制戰鬥，武功耗內力', '🏮 客棧休息買丹藥　❓ 奇遇事件', '👹 每章終點擊敗魔頭'].filter(Boolean), buttons: [{ text: '踏入江湖', onClick() { s = { lv: 1, exp: 0, need: 40, silver: 30, bag: {}, ch: 0, score: 0 }; const m = heroMax(); s.hp = m.hp; s.mp = m.mp; newChapter(); GK.go('map'); } }] }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom], GK.t * 8); }
});
GK.scene('map', {
  enter() { GK.music(true); },
  update() { },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom]); const m = heroMax();
    GK.text('第 ' + (s.ch + 1) + ' 章：' + (C.chapters[s.ch % C.chapters.length] || '江湖'), GK.W / 2, 90, { size: 22, color: '#ffd38a' });
    GK.text('Lv' + s.lv + '　氣血 ' + s.hp + '/' + m.hp + '　內力 ' + s.mp + '/' + m.mp + '　💰' + s.silver, GK.W / 2, 120, { size: 13 });
    const icon = { fight: '⚔️', inn: '🏮', event: '❓', boss: '👹' }, name = { fight: '戰鬥', inn: '客棧', event: '奇遇', boss: '魔頭' };
    const top = 160, gap = (GK.H - 260) / s.route.length;
    c.strokeStyle = 'rgba(255,211,138,.4)'; c.lineWidth = 4; c.setLineDash([8, 8]); c.beginPath(); c.moveTo(GK.W / 2, top + 20); c.lineTo(GK.W / 2, top + gap * (s.route.length - 1) + 20); c.stroke(); c.setLineDash([]);
    s.route.forEach((r, i) => { const y = top + i * gap + 20, done = i < s.node, cur = i === s.node; GK.roundRect(GK.W / 2 - 80, y - 22, 160, 44, 22, cur ? 'rgba(180,100,30,.95)' : done ? 'rgba(40,40,40,.7)' : 'rgba(80,60,40,.85)', cur ? '#ffd38a' : null);
      GK.text(icon[r] + ' ' + name[r] + (done ? ' ✔' : ''), GK.W / 2, y, { size: 16, color: done ? '#888' : '#fff' }); if (cur) GK.text('👉', GK.W / 2 - 100, y, { size: 20, stroke: false }); });
    const y = top + s.node * gap + 20, p = GK.pointer;
    if (p.pressed && Math.abs(p.y - y) < 26 && Math.abs(p.x - GK.W / 2) < 90) { const r = s.route[s.node]; GK.sfx('click');
      if (r === 'fight') GK.go('battle', { boss: false }); else if (r === 'boss') GK.go('battle', { boss: true }); else if (r === 'inn') GK.go('inn'); else GK.go('event'); }
    GK.text('點目前的地點出發', GK.W / 2, GK.H - 60, { size: 13, color: '#ccb' });
  }
});
function advance() { s.node++; if (s.node >= s.route.length) { s.ch++; GK.toast('🎉 第 ' + s.ch + ' 章完成！', '#ffd34d'); newChapter(); } GK.go('map'); }
GK.scene('inn', {
  enter() { const m = heroMax(); s.hp = m.hp; s.mp = m.mp; GK.sfx('powerup'); this.show(); },
  show() { GK.menu({ title: '🏮 客棧', subtitle: '好好睡一覺，氣血內力全滿！　💰' + s.silver, buttons: C.shop.map(it => ({ text: it.emoji + ' ' + it.name + '　' + it.price + ' 兩（有 ' + (s.bag[it.name] || 0) + '）', style: 'gold', onClick: () => { if (s.silver >= it.price) { s.silver -= it.price; s.bag[it.name] = (s.bag[it.name] || 0) + 1; GK.sfx('coin'); } else GK.toast('銀兩不夠', '#ff8a8a'); this.show(); } })).concat([{ text: '繼續上路', onClick() { advance(); } }]) }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom]); }
});
GK.scene('event', {
  enter() { const ev = GK.pick(C.events); GK.menu({ title: '❓ 奇遇', subtitle: ev.text, buttons: (ev.choices || []).map(ch => ({ text: ch.text, style: 'blue', onClick() {
    const m = heroMax(); s.silver = Math.max(0, s.silver + GK.num(ch.silver, 0)); s.hp = GK.clamp(s.hp + GK.num(ch.hp, 0), 1, m.hp); s.mp = GK.clamp(s.mp + GK.num(ch.mp, 0), 0, m.mp); if (ch.exp) gainExp(GK.num(ch.exp, 0));
    if (ch.say) GK.toast(ch.say); if (ch.fight) GK.go('battle', { boss: false }); else advance(); } })) }); },
  draw() { GK.background('bg', [C.colors.top, C.colors.bottom]); }
});
GK.scene('battle', { pausable: true,
  enter(arg) { const lvS = 1 + s.ch * 0.35 + s.node * 0.05; this.boss = !!arg.boss;
    if (this.boss) { const b = C.bosses[s.ch % C.bosses.length]; const k = 1 + Math.floor(s.ch / C.bosses.length) * 0.6; this.foes = [{ d: b, boss: true, hp: GK.num(b.hp, 300) * k, max: GK.num(b.hp, 300) * k, atk: GK.num(b.atk, 22) * k, def: GK.num(b.def, 6) * k, hit: 0 }]; GK.toast('👹 ' + b.name + '！', '#ff6b6b'); }
    else { const n = GK.randi(1, Math.min(3, 1 + Math.floor((s.ch * 6 + s.node) / 4))); this.foes = []; for (let i = 0; i < n; i++) { const d = GK.pick(C.enemies.filter((e, q) => q <= Math.min(C.enemies.length - 1, s.ch + 1 + Math.floor(s.node / 3)))); this.foes.push({ d, hp: GK.num(d.hp, 50) * lvS, max: GK.num(d.hp, 50) * lvS, atk: GK.num(d.atk, 10) * lvS, def: GK.num(d.def, 2) * lvS, hit: 0 }); } }
    this.turn = 'me'; this.tgt = 0; this.guard = 0; this.wait = 0; this.page = 0; GK.sfx('explode'); },
  update(dt) { if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.after(); } for (const f of this.foes) if (f.hit > 0) f.hit -= dt; },
  act(k) { const m = heroMax(); if (s.mp < GK.num(k.mp, 0)) { GK.toast('內力不足', '#ff8a8a'); return; } s.mp -= GK.num(k.mp, 0);
    if (k.guard) { this.guard = 3; GK.toast(k.name + '！', '#7fdcff'); GK.sfx('powerup'); }
    else if (k.heal) { const h = Math.round(m.hp * GK.num(k.heal, 0.3)); s.hp = Math.min(m.hp, s.hp + h); GK.floatText(GK.W / 2, GK.H * 0.62, '+' + h, '#4ade80', 24); GK.sfx('powerup'); }
    else { const targets = k.all ? this.foes.filter(f => f.hp > 0) : [this.foes.filter(f => f.hp > 0)[Math.min(this.tgt, this.foes.filter(f => f.hp > 0).length - 1)]];
      targets.forEach((f, i) => { const crit = Math.random() < 0.12; const dmg = Math.max(1, Math.round((m.atk * GK.num(k.power, 1) - f.def) * GK.rand(0.9, 1.1) * (crit ? 1.8 : 1))); f.hp -= dmg; f.hit = 0.25;
        const fi = this.foes.indexOf(f), pos = this.fpos(fi); GK.floatText(pos.x, pos.y - 50, (crit ? '暴擊 ' : '') + dmg, crit ? '#ffd34d' : '#fff', crit ? 28 : 22); GK.burst(pos.x, pos.y, { count: 14, colors: ['#fff', '#ffd38a'], speed: 180 }); });
      if (k.name !== C.skills[0].name) GK.toast(k.name + '！', '#ffd38a'); GK.sfx('hit'); GK.shake(4, 0.15); }
    this.turn = 'foe'; this.wait = 0.7; },
  fpos(i) { const n = this.foes.length; return { x: GK.W * (i + 1) / (n + 1), y: GK.H * 0.3 }; },
  after() { const alive = this.foes.filter(f => f.hp > 0);
    if (!alive.length) { let exp = 0, sil = 0; this.foes.forEach(f => { exp += f.boss ? 150 + s.ch * 60 : GK.num(f.d.exp, 12) * (1 + s.ch * 0.3); sil += f.boss ? 100 : GK.num(f.d.silver, 8); });
      exp = Math.round(exp); s.silver += sil; s.score += exp; GK.sfx('win'); GK.toast('勝利！經驗 +' + exp + '　銀兩 +' + sil, '#ffd34d'); gainExp(exp); this.turn = 'end'; setTimeout(() => { if (GK.current() === 'battle') advance(); }, 1300); return; }
    if (this.turn === 'foe') { let tot = 0; alive.forEach(f => { const dmg = Math.max(1, Math.round((f.atk - heroMax().def) * GK.rand(0.85, 1.15) * (this.guard > 0 ? 0.5 : 1))); tot += dmg; }); s.hp -= tot; if (this.guard > 0) this.guard--;
      GK.floatText(GK.W / 2, GK.H * 0.6, '-' + tot, '#ff5a5a', 26); GK.sfx('hurt'); GK.flash('#f00', 0.15); GK.shake(5, 0.2);
      if (s.hp <= 0) { GK.go('over'); return; } this.turn = 'me'; } },
  draw(c) {
    GK.background('bg', [C.colors.top, C.colors.bottom]); const m = heroMax();
    this.foes.forEach((f, i) => { if (f.hp <= 0) return; const p = this.fpos(i), sz = f.boss ? 150 : 90; GK.sprite(f.boss ? 'boss' : 'enemy_' + f.d.id, p.x, p.y, sz, f.d.emoji, { hurt: f.hit > 0 });
      GK.bar(p.x - sz / 2.4, p.y + sz / 2 + 6, sz / 1.2, 7, f.hp / f.max, '#f87171'); GK.text(f.d.name, p.x, p.y + sz / 2 + 24, { size: 13 }); if (i === this.tgt && this.foes.filter(x => x.hp > 0).length > 1) GK.text('▼', p.x, p.y - sz / 2 - 10, { size: 16, color: '#ffd34d' });
      const pt = GK.pointer; if (pt.pressed && Math.abs(pt.x - p.x) < sz / 2 && Math.abs(pt.y - p.y) < sz / 2) this.tgt = this.foes.filter(x => x.hp > 0).indexOf(f); });
    GK.sprite('player', GK.W * 0.18, GK.H * 0.58, 90, C.hero.emoji); GK.text(C.hero.name + ' Lv' + s.lv, GK.W * 0.55, GK.H * 0.52, { size: 15 });
    GK.bar(GK.W * 0.35, GK.H * 0.55, GK.W * 0.58, 10, s.hp / m.hp, '#4ade80'); GK.text(s.hp + '/' + m.hp, GK.W * 0.64, GK.H * 0.55 + 18, { size: 11 });
    GK.bar(GK.W * 0.35, GK.H * 0.59 + 8, GK.W * 0.58, 8, s.mp / m.mp, '#5ab4ff'); if (this.guard > 0) GK.text('🛡️' + this.guard, GK.W * 0.18, GK.H * 0.5, { size: 16 });
    if (this.turn !== 'me') return;
    const known = C.skills.filter(k => GK.num(k.level, 1) <= s.lv); const items = C.shop.filter(it => s.bag[it.name] > 0);
    const opts = known.map(k => ({ l: k.name, sub: GK.num(k.mp, 0) ? '內力 ' + k.mp : k.desc, ok: s.mp >= GK.num(k.mp, 0), f: () => this.act(k) }))
      .concat(items.map(it => ({ l: it.emoji + it.name, sub: '×' + s.bag[it.name], ok: true, f: () => { s.bag[it.name]--; s.hp = Math.min(m.hp, s.hp + GK.num(it.hp, 0)); s.mp = Math.min(m.mp, s.mp + GK.num(it.mp, 0)); GK.sfx('powerup'); GK.toast(it.name); this.turn = 'foe'; this.wait = 0.6; } })));
    const per = 6, pages = Math.ceil(opts.length / per); if (this.page >= pages) this.page = 0; const shown = opts.slice(this.page * per, this.page * per + per);
    const bw = (GK.W - 30) / 2, bh = 52, y0 = GK.H * 0.68;
    shown.forEach((o, i) => { if (btn(10 + (i % 2) * (bw + 10), y0 + Math.floor(i / 2) * (bh + 8), bw, bh, o.l, o.sub, o.ok)) { GK.sfx('click'); o.f(); } });
    if (pages > 1 && btn(GK.W / 2 - 50, GK.H - 46, 100, 36, '更多 ▶', '', true)) this.page = (this.page + 1) % pages;
  }
});
GK.scene('over', {
  enter() { GK.music(false); GK.sfx('lose'); const b = GK.best(s.score); GK.menu({ title: '壯志未酬', subtitle: '倒在第 ' + (s.ch + 1) + ' 章・等級 ' + s.lv, lines: [b.isNew ? '🏆 新紀錄！' : '最高修為 ' + b.best], buttons: [{ text: '重新闖蕩', onClick() { GK.go('title'); } }] }); },
  draw() { GK.background('bg', ['#3a0a0a', '#050102']); }
});
GK.go('title');
})();
