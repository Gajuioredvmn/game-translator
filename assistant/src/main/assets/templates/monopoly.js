/* 大富翁（完整版）：32 格的環狀棋盤、七個顏色地段（整組買齊過路費加倍）、兩個車站、蓋房子到大樓、機會和命運卡、
 * 道具卡（遙控骰子、免費卡、出獄卡）、監獄、公園的樂透彩金、錢不夠會自動變賣、三個個性不同的電腦對手、自動存檔。 */
(function () {
'use strict';
const C = GK.config({
  title: '台灣大富翁', subtitle: '買地蓋房當首富！', story: '和三位對手比賽，看誰最先成為台灣首富。',
  players: [
    { name: '你', desc: '玩家' }, { name: '阿土伯', desc: '電腦對手，很保守' },
    { name: '錢夫人', desc: '電腦對手，很愛蓋房子' }, { name: '孫小美', desc: '電腦對手，隨性' }
  ],
  places: ['基隆', '宜蘭', '花蓮', '台東', '屏東', '澎湖', '金門', '馬祖', '嘉義', '雲林', '南投', '彰化', '苗栗', '新竹', '桃園', '台南', '高雄', '台中', '台北'],
  stations: ['台北車站', '高雄車站'],
  corners: { start: { name: '起點' }, jail: { name: '監獄' }, park: { name: '公園' }, police: { name: '警察局' } },
  items: { remote: { name: '遙控骰子' }, free: { name: '免費卡' }, jailfree: { name: '出獄卡' } },
  ending: { text: '你成了全台灣最有錢的人！' }
}, ['players', 'places', 'stations']);
const DIFF = GK.num(C.difficulty, 1, 0.5, 2);
const TAU = Math.PI * 2, N = 32, START_MONEY = 1500, PASS = 200, ROUNDS = 30;
const PCOL = ['#e8403a', '#3a8ae8', '#e8b020', '#3ab86a'];
const GCOL = ['#8a5a3a', '#5ab8e8', '#d84a9a', '#f08a2a', '#e83a3a', '#e8d03a', '#3a9a5a'];
const GPRICE = [60, 100, 140, 180, 220, 260, 350];
// 棋盤：0 起點，順時針
const LAYOUT = ['start', 0, 'fate', 0, 'tax', 'st', 1, 'chance', 'jail', 1, 1, 2, 'fate', 2, 2, 3, 'park', 3, 'chance', 3, 4, 'st', 4, 4, 'police', 5, 5, 'fate', 5, 6, 'chance', 6];
const MULT = [1, 5, 13, 28, 40, 52]; // 地價的 15% × 倍數
const LVL_ZH = ['空地', '一間房', '兩間房', '三間房', '四間房', '大樓'];
function makeBoard() {
  const b = []; let pi = 0, si = 0, gi = {};
  LAYOUT.forEach(function (t, i) {
    if (typeof t === 'number') { gi[t] = (gi[t] || 0) + 1; const price = GPRICE[t] + (gi[t] - 1) * 20; b.push({ t: 'prop', g: t, name: C.places[pi++] || '空地', price: price, lvl: 0, owner: -1 }); }
    else if (t === 'st') b.push({ t: 'st', name: C.stations[si++] || '車站', price: 200, owner: -1, lvl: 0 });
    else b.push({ t: t, name: t === 'chance' ? '機會' : t === 'fate' ? '命運' : t === 'tax' ? '所得稅' : C.corners[t].name });
  });
  return b;
}
const CHANCE = [
  { text: '前進到起點，領 ' + PASS + ' 元', f: function (p) { return moveTo(p, 0); } },
  { text: '前進到最近的車站', f: function (p) { let k = p.pos; do { k = (k + 1) % N; } while (st.board[k].t !== 'st'); return moveTo(p, k); } },
  { text: '銀行發股利 150 元', f: function (p) { pay(p, 150); } },
  { text: '超速罰單 100 元（放進公園彩金）', f: function (p) { charge(p, 100, 'pool'); } },
  { text: '前進 3 格', f: function (p) { return walk(p, 3); } },
  { text: '得到一張「' + C.items.remote.name + '」', f: function (p) { p.cards.remote++; } },
  { text: '得到一張「' + C.items.free.name + '」，下次免付過路費', f: function (p) { p.cards.free++; } },
  { text: '房子大整修：每一層樓付 25 元', f: function (p) { const n = st.board.reduce(function (a, c) { return a + (c.owner === p.i && c.t === 'prop' ? c.lvl : 0); }, 0); charge(p, n * 25, 'pool'); } },
  { text: '被抓去關！直接進監獄', f: function (p) { goJail(p); } },
  { text: '中了統一發票 200 元', f: function (p) { pay(p, 200); } }
];
const FATE = [
  { text: '今天生日，每個人送你 50 元', f: function (p) { others(p).forEach(function (o) { transfer(o, p, 50); }); } },
  { text: '請大家吃大餐，付每個人 50 元', f: function (p) { others(p).forEach(function (o) { transfer(p, o, 50); }); } },
  { text: '醫藥費 100 元', f: function (p) { charge(p, 100, 'pool'); } },
  { text: '後退 3 格', f: function (p) { return walk(p, -3); } },
  { text: '得到一張「' + C.items.jailfree.name + '」', f: function (p) { p.cards.jailfree++; } },
  { text: '地價上漲：你的一塊地免費加蓋一層', f: function (p) { const own = st.board.filter(function (c) { return c.owner === p.i && c.t === 'prop' && c.lvl < 5; }); if (!own.length) { note('可惜，你還沒有地'); return; } const c = own.sort(function (a, b) { return b.price - a.price; })[0]; c.lvl++; note(c.name + ' 變成' + LVL_ZH[c.lvl]); } },
  { text: '颱風來了：你最高的一棟房子少一層', f: function (p) { const own = st.board.filter(function (c) { return c.owner === p.i && c.t === 'prop' && c.lvl > 0; }); if (!own.length) { note('還好你沒有房子'); return; } const c = own.sort(function (a, b) { return b.lvl - a.lvl; })[0]; c.lvl--; note(c.name + ' 變成' + LVL_ZH[c.lvl]); } },
  { text: '去公園散步', f: function (p) { return moveTo(p, 16); } },
  { text: '樂透中了 300 元', f: function (p) { pay(p, 300); } }
];
// 電腦的個性：留多少錢、多愛蓋房子
const AI = [null, { keep: 320, build: 0.6 }, { keep: 80, build: 1 }, { keep: 200, build: 0.75, rand: true }];

// ================= 存檔、狀態 =================
let save = GK.load('monopoly', null) || {}; if (!save.wins) save.wins = 0; if (!save.games) save.games = 0;
function persist() { GK.save('monopoly', save); }
let st = null;
function newGame(opts) {
  opts = opts || {};
  const n = opts.players || 4, rounds = opts.rounds || ROUNDS;
  st = { board: makeBoard(), ps: [], cur: 0, round: 1, rounds: rounds, pool: 0, dice: [3, 4], busy: [], phase: 'turn', log: [], fast: !!opts.fast, doubles: 0, msg: '', msgT: 0, fx: [], over: false, auto: !!opts.auto };
  for (let i = 0; i < n; i++) st.ps.push({ i: i, name: C.players[i].name, money: START_MONEY, pos: 0, out: false, jail: 0, cards: { remote: 0, free: 0, jailfree: 0 }, ai: i === 0 && !opts.auto ? null : AI[i] || AI[1], px: 0, hop: 0 });
  st.speed = save.speed || 1;
  beginTurn();
}
function snapshot() { const o = JSON.parse(JSON.stringify({ board: st.board.map(function (c) { return { owner: c.owner, lvl: c.lvl }; }), ps: st.ps.map(function (p) { return { money: p.money, pos: p.pos, out: p.out, jail: p.jail, cards: p.cards }; }), cur: st.cur, round: st.round, rounds: st.rounds, pool: st.pool })); return o; }
function restore(o) {
  newGame({ players: o.ps.length, rounds: o.rounds }); st.busy = [];
  o.board.forEach(function (c, i) { if (st.board[i]) { st.board[i].owner = c.owner == null ? -1 : c.owner; st.board[i].lvl = c.lvl || 0; } });
  o.ps.forEach(function (q, i) { const p = st.ps[i]; p.money = q.money; p.pos = q.pos; p.px = q.pos; p.out = q.out; p.jail = q.jail; p.cards = q.cards || p.cards; });
  st.cur = o.cur; st.round = o.round; st.pool = o.pool || 0; beginTurn();
}
const API = window.__mono = { newGame: newGame, get st() { return st; }, CHANCE: CHANCE, FATE: FATE };

// ================= 規則 =================
function others(p) { return st.ps.filter(function (o) { return o !== p && !o.out; }); }
function group(g) { return st.board.filter(function (c) { return c.t === 'prop' && c.g === g; }); }
function fullGroup(c) { return c.t === 'prop' && c.owner >= 0 && group(c.g).every(function (q) { return q.owner === c.owner; }); }
function rentOf(c) {
  if (c.t === 'st') { const n = st.board.filter(function (q) { return q.t === 'st' && q.owner === c.owner; }).length; return n >= 2 ? 150 : 50; }
  let r = Math.round(c.price * 0.15 * MULT[c.lvl]); if (fullGroup(c)) r *= c.lvl === 0 ? 2 : 1.25; return Math.round(r);
}
function buildCost(c) { return Math.round(c.price * 0.5); }
function worth(p) { return p.out ? 0 : p.money + st.board.reduce(function (a, c) { return a + (c.owner === p.i ? c.price + (c.lvl || 0) * buildCost(c) : 0); }, 0); }
function note(s) { st.msg = s; st.msgT = 2.4; }
function floatAt(p, s, col) { if (!st.fast) st.fx.push({ i: p.i, pos: p.pos, s: s, col: col, t: 0 }); }
function pay(p, n) { if (n <= 0) return; p.money += n; floatAt(p, '+' + n, '#5ae07a'); GK.sfx('coin'); }
function charge(p, n, to) { n = Math.round(n); if (n <= 0) return; p.money -= n; if (to === 'pool') st.pool += n; floatAt(p, '-' + n, '#ff6a5a'); if (p.money < 0) liquidate(p, to && to !== 'pool' ? to : null); }
function transfer(from, to, n) { const before = from.money; charge(from, n, to); const got = from.out ? Math.max(0, before) : n; to.money += Math.min(n, got); floatAt(to, '+' + Math.min(n, got), '#5ae07a'); }
// 錢不夠：先拆房子、再賣地（半價），還不夠就破產
function liquidate(p, creditor) {
  const sold = [];
  while (p.money < 0) {
    const houses = st.board.filter(function (c) { return c.owner === p.i && c.lvl > 0; }).sort(function (a, b) { return buildCost(a) - buildCost(b); });
    if (houses.length) { const c = houses[0]; c.lvl--; p.money += Math.round(buildCost(c) / 2); sold.push(c.name + '拆一層'); continue; }
    const lands = st.board.filter(function (c) { return c.owner === p.i; }).sort(function (a, b) { return a.price - b.price; });
    if (lands.length) { const c = lands[0]; c.owner = -1; p.money += Math.round(c.price / 2); sold.push('賣掉' + c.name); continue; }
    break;
  }
  if (sold.length && !st.fast) queueMsg(p.name + ' 錢不夠，' + sold.slice(0, 4).join('、') + (sold.length > 4 ? '…' : ''), p.i === 0);
  if (p.money < 0) bankrupt(p);
}
function bankrupt(p) {
  if (p.out) return; p.out = true; p.money = 0; st.board.forEach(function (c) { if (c.owner === p.i) { c.owner = -1; c.lvl = 0; } });
  GK.sfx('lose'); if (!st.fast) queueMsg(p.name + ' 破產了！', true);
}
function goJail(p) { p.pos = 8; p.px = 8; p.jail = 3; st.doubles = 0; st.endTurn = true; GK.sfx('hurt'); }
function moveTo(p, k) { let n = (k - p.pos + N) % N; if (n === 0) n = N; return walk(p, n); }
// 走路（有動畫時排隊），走完觸發格子
function walk(p, n) {
  const steps = []; let pos = p.pos;
  for (let k = 0; k < Math.abs(n); k++) { pos = (pos + (n > 0 ? 1 : N - 1)) % N; steps.push(pos); }
  if (st.fast) { for (const q of steps) { p.pos = q; if (q === 0 && n > 0) pay(p, PASS); } p.px = p.pos; landOn(p); return; }
  push({ k: 'walk', p: p, steps: steps, t: 0, back: n < 0 });
  push({ k: 'call', fn: function () { landOn(p); } });
}

// ================= 回合 =================
function logIt(t) { st.log.unshift({ t: t, r: st.round }); if (st.log.length > 12) st.log.length = 12; }
function push(o) { if (st.inCall) st.busy.splice(st.insAt++, 0, o); else st.busy.push(o); }
function run(fn) { const was = st.inCall, at = st.insAt; st.inCall = true; st.insAt = 0; try { fn(); } finally { st.inCall = was; st.insAt = at; } }
function busy() { return st.busy.length > 0; }
function queueMsg(text, important) { if (st.fast) return; logIt(text); push({ k: 'msg', text: text, t: 0, dur: important ? 2.2 : 1.3 }); }
function alive() { return st.ps.filter(function (p) { return !p.out; }); }
function beginTurn() {
  if (st.over) return;
  const p = st.ps[st.cur]; st.endTurn = false;
  if (p.jail > 0) { st.phase = 'jail'; if (p.ai) aiJail(p); return; }
  st.phase = 'roll'; if (p.ai) { if (st.fast) roll(p); else push({ k: 'wait', t: 0, dur: 0.5 / st.speed, then: function () { roll(p); } }); }
}
function roll(p, forced) {
  const a = forced ? Math.min(6, forced - 1) : GK.randi(1, 6), b = forced ? forced - a : GK.randi(1, 6);
  st.dice = [a, b]; st.phase = 'moving'; const dbl = a === b && !forced;
  if (dbl) st.doubles++; else st.doubles = 0;
  if (st.fast) { afterDice(p, a, b, dbl); return; }
  GK.sfx('click'); push({ k: 'dice', t: 0, a: a, b: b, then: function () { afterDice(p, a, b, dbl); } });
}
function afterDice(p, a, b, dbl) {
  if (st.doubles >= 3) { queueMsg('連續三次一樣的點數，超速被抓！', true); goJail(p); push2(function () { endTurn(p); }); return; }
  walk(p, a + b);
  push2(function () { endTurn(p, dbl && !p.jail); });
}
function push2(fn) { if (st.fast) fn(); else push({ k: 'call', fn: fn }); }
function endTurn(p, again) {
  if (st.over) return;
  if (st.waitAsk) { st.after = function () { endTurn(p, again); }; return; }
  checkOver(); if (st.over) return;
  if (again && !p.out && !st.endTurn) { if (!st.fast) queueMsg(p.name + ' 擲出一樣的點數，再擲一次！'); beginTurn(); return; }
  st.doubles = 0;
  do { st.cur = (st.cur + 1) % st.ps.length; if (st.cur === 0) st.round++; } while (st.ps[st.cur].out);
  checkOver(); if (st.over) return;
  if (!st.fast && !st.auto) { save.game = snapshot(); persist(); }
  beginTurn();
}
function checkOver() {
  if (st.over) return;
  const al = alive(), me = st.ps[0];
  if ((!st.auto && me.out) || al.length <= 1 || st.round > st.rounds) {
    st.over = true; const rank = st.ps.slice().sort(function (a, b) { return worth(b) - worth(a); }); st.rank = rank;
    if (!st.auto) { save.games++; if (rank[0].i === 0) save.wins++; save.game = null; persist(); }
    if (!st.fast) push({ k: 'end', t: 0 });
  }
}
// 走到格子上
function landOn(p) {
  const c = st.board[p.pos];
  if (c.t === 'prop' || c.t === 'st') {
    if (c.owner === -1) { if (p.money >= c.price) ask(p, 'buy', c); else if (!st.fast && !p.ai) queueMsg('錢不夠買 ' + c.name); }
    else if (c.owner === p.i) { if (c.t !== 'prop') return; const all = fullGroup(c) ? group(c.g).filter(function (q) { return q.lvl < 5; }) : null, ac = all ? all.reduce(function (a, q) { return a + buildCost(q); }, 0) : 0;
      if (all && all.length > 1 && p.money >= ac) ask(p, 'buildAll', c, ac); else if (c.lvl < 5 && p.money >= buildCost(c)) ask(p, 'build', c); }
    else { const o = st.ps[c.owner]; if (o.out || o.jail > 0 && false) return; const r = rentOf(c);
      if (p.cards.free > 0 && r >= 60) { p.cards.free--; if (!st.fast) queueMsg(p.name + ' 用了「' + C.items.free.name + '」，免付 ' + r + ' 元過路費'); return; }
      if (!st.fast) queueMsg(p.name + ' 付給 ' + o.name + ' 過路費 ' + r + ' 元', p.i === 0 || o.i === 0); transfer(p, o, r); GK.sfx(p.i === 0 ? 'hurt' : 'coin'); }
  }
  else if (c.t === 'chance' || c.t === 'fate') { const deck = c.t === 'chance' ? CHANCE : FATE, card = GK.pick(deck); if (st.fast) card.f(p); else { logIt(p.name + ' 抽到' + (c.t === 'chance' ? '機會' : '命運') + '：' + card.text); push({ k: 'card', kind: c.t, text: card.text, p: p, t: 0 }); push({ k: 'call', fn: function () { card.f(p); } }); } }
  else if (c.t === 'tax') { const t = Math.max(100, Math.round(worth(p) * 0.08)); if (!st.fast) queueMsg(p.name + ' 繳所得稅 ' + t + ' 元'); charge(p, t, 'pool'); }
  else if (c.t === 'park') { if (st.pool > 0) { const g = st.pool; st.pool = 0; if (!st.fast) queueMsg(p.name + ' 在' + c.name + '撿到彩金 ' + g + ' 元！', true); pay(p, g); } }
  else if (c.t === 'police') { if (!st.fast) queueMsg(p.name + ' 被警察抓去關！', true); goJail(p); }
}
// 要不要買／蓋：玩家跳對話框，電腦自己決定
function ask(p, what, c, total) {
  const cost = what === 'buy' ? c.price : what === 'buildAll' ? total : buildCost(c);
  if (p.ai) { if (aiWants(p, what, c, cost)) doBuy(p, what, c, cost); return; }
  st.waitAsk = { p: p, what: what, c: c, cost: cost };
}
function doBuy(p, what, c, cost) {
  p.money -= cost; GK.sfx(what === 'buy' ? 'coin' : 'powerup');
  if (what === 'buy') c.owner = p.i; else if (what === 'buildAll') group(c.g).forEach(function (q) { if (q.lvl < 5) q.lvl++; }); else c.lvl++;
  floatAt(p, '-' + cost, '#ff6a5a');
  if (!st.fast) queueMsg(p.name + (what === 'buy' ? ' 買下了 ' + c.name : what === 'buildAll' ? ' 把整組地 ' + group(c.g).map(function (q) { return q.name; }).join('、') + ' 都加蓋一層！' : ' 在 ' + c.name + ' 蓋到' + LVL_ZH[c.lvl]) + (fullGroup(c) && what === 'buy' ? '，整組到手，過路費加倍！' : ''));
}
function answer(yes) { const a = st.waitAsk; if (!a) return; st.waitAsk = null; run(function () { if (yes) doBuy(a.p, a.what, a.c, a.cost); else GK.sfx('click'); const f = st.after; st.after = null; if (f) f(); }); }
function aiWants(p, what, c, cost) {
  const A = p.ai, keep = A.keep * (A.rand ? 0.6 + Math.random() * 0.8 : 1) / (0.7 + DIFF * 0.3);
  if (what === 'buy') { const completes = c.t === 'prop' && group(c.g).every(function (q) { return q === c || q.owner === p.i; }); return p.money - cost >= keep * (completes ? 0.4 : 1) || completes && p.money - cost >= 0; }
  return Math.random() < Math.min(1, A.build + 0.25) && p.money - cost >= keep * 0.45;
}
function aiJail(p) {
  const go = function () {
    if (p.cards.jailfree > 0) { p.cards.jailfree--; p.jail = 0; if (!st.fast) queueMsg(p.name + ' 用了「' + C.items.jailfree.name + '」出獄'); st.phase = 'roll'; roll(p); return; }
    if (p.money > 400 && st.round < st.rounds * 0.6) { charge(p, 100, 'pool'); p.jail = 0; if (!st.fast) queueMsg(p.name + ' 付 100 元保釋'); st.phase = 'roll'; roll(p); return; }
    jailRoll(p);
  };
  if (st.fast) go(); else push({ k: 'wait', t: 0, dur: 0.6 / st.speed, then: go });
}
function jailRoll(p) {
  const a = GK.randi(1, 6), b = GK.randi(1, 6); st.dice = [a, b];
  const then = function () {
    if (a === b) { p.jail = 0; if (!st.fast) queueMsg(p.name + ' 擲出一樣的點數，出獄了！'); walk(p, a + b); push2(function () { endTurn(p, false); }); return; }
    p.jail--; if (p.jail <= 0) { charge(p, 100, 'pool'); if (!st.fast) queueMsg(p.name + ' 關滿三回合，付 100 元出獄'); if (!p.out) { walk(p, a + b); push2(function () { endTurn(p, false); }); return; } }
    else if (!st.fast) queueMsg(p.name + ' 還要關 ' + p.jail + ' 回合');
    push2(function () { endTurn(p, false); });
  };
  if (st.fast) then(); else { GK.sfx('click'); push({ k: 'dice', t: 0, a: a, b: b, then: then }); }
}
API.answer = answer; API.roll = roll; API.worth = worth; API.rentOf = rentOf;

// ================= 畫圖 =================
let LY = null;
function layout() {
  const W = GK.W, H = GK.H, land = W > H * 1.05, top = 50;
  let bs, bx, by, P;
  if (land) { bs = Math.min(H - top - 8, W * 0.58); bx = 8; by = top; P = { x: bx + bs + 10, y: top, w: W - bs - 26, h: H - top - 8 }; }
  else { bs = Math.min(W - 8, H - top - 200); bx = (W - bs) / 2; by = top + 4; P = { x: 6, y: by + bs + 8, w: W - 12, h: H - (by + bs + 8) - 8 }; }
  return { bs: bs, bx: bx, by: by, ts: bs / 9, P: P, land: land };
}
function cellRC(i) { if (i <= 8) return [8, 8 - i]; if (i <= 16) return [8 - (i - 8), 0]; if (i <= 24) return [0, i - 16]; return [i - 24, 8]; }
function cellXY(i) { const rc = cellRC(i), ts = LY.ts; return { x: LY.bx + rc[1] * ts, y: LY.by + rc[0] * ts, side: i < 8 ? 'b' : i < 16 && i > 8 ? 'l' : i > 16 && i < 24 ? 't' : i > 24 ? 'r' : 'c' }; }
function cellCenter(i) { const q = cellXY(i); return [q.x + LY.ts / 2, q.y + LY.ts / 2]; }
function posAt(f) { const a = Math.floor(f) % N, b = (a + 1) % N, k = f - Math.floor(f), A = cellCenter(a), B = cellCenter(b); return [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k]; }
function drawBoard(c) {
  const ts = LY.ts, bx = LY.bx, by = LY.by, bs = LY.bs;
  c.fillStyle = '#1a4a3a'; GK.roundRect(bx - 4, by - 4, bs + 8, bs + 8, 10, '#5a3a1a');
  const g = c.createLinearGradient(0, by, 0, by + bs); g.addColorStop(0, '#2a7a5a'); g.addColorStop(1, '#1a5a42'); c.fillStyle = g; c.fillRect(bx + ts, by + ts, ts * 7, ts * 7);
  // 中間的台灣剪影感：用柔和的圖案
  c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 2; for (let k = 0; k < 8; k++) { c.beginPath(); c.arc(bx + bs / 2, by + bs / 2, ts * (0.6 + k * 0.45), 0, TAU); c.stroke(); }
  for (let i = 0; i < N; i++) {
    const q = cellXY(i), cell = st.board[i], x = q.x, y = q.y;
    c.fillStyle = (cell.t === 'prop' || cell.t === 'st') && cell.owner >= 0 ? GK.shade(PCOL[cell.owner], 0.82) : '#f6ecd2'; c.fillRect(x + 1, y + 1, ts - 2, ts - 2);
    c.strokeStyle = '#5a4a2a'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, ts - 1, ts - 1);
    const fs = Math.max(8, Math.min(12, ts * 0.24));
    if (cell.t === 'prop') {
      const bh = ts * 0.24; c.fillStyle = GCOL[cell.g];
      const band = q.side === 'b' ? [x + 1, y + 1, ts - 2, bh] : q.side === 't' ? [x + 1, y + ts - bh - 1, ts - 2, bh] : q.side === 'l' ? [x + ts - bh - 1, y + 1, bh, ts - 2] : [x + 1, y + 1, bh, ts - 2];
      c.fillRect(band[0], band[1], band[2], band[3]);
      // 房子
      if (cell.lvl > 0) {
        const hz = bh * 0.8; c.save();
        for (let k = 0; k < (cell.lvl === 5 ? 1 : cell.lvl); k++) {
          let hx, hy; if (q.side === 'b' || q.side === 't') { hx = band[0] + 2 + k * (hz + 1); hy = band[1] + (bh - hz) / 2; } else { hx = band[0] + (bh - hz) / 2; hy = band[1] + 2 + k * (hz + 1); }
          if (cell.lvl === 5) { const L = (q.side === 'b' || q.side === 't') ? ts * 0.6 : hz, Hh = (q.side === 'b' || q.side === 't') ? hz : ts * 0.6; c.fillStyle = '#c02a2a'; c.fillRect(hx, hy, L, Hh); c.fillStyle = '#ffe9a8'; for (let w = 0; w < 4; w++) c.fillRect(hx + 2 + (L - 4) * w / 4, hy + Hh * 0.3, 2, 2); }
          else { c.fillStyle = '#2a9a3a'; c.fillRect(hx, hy + hz * 0.35, hz, hz * 0.65); c.beginPath(); c.moveTo(hx - 1, hy + hz * 0.4); c.lineTo(hx + hz / 2, hy); c.lineTo(hx + hz + 1, hy + hz * 0.4); c.fill(); }
        }
        c.restore();
      }
      const ty = q.side === 'b' ? y + ts * 0.52 : q.side === 't' ? y + ts * 0.38 : y + ts * 0.4, tx = q.side === 'l' ? x + ts * 0.42 : q.side === 'r' ? x + ts * 0.58 : x + ts / 2;
      txt(c, cell.name, tx, ty, fs, '#2a1a0a', ts * (q.side === 'l' || q.side === 'r' ? 0.7 : 0.92));
      txt(c, cell.owner >= 0 ? '過' + rentOf(cell) : '$' + cell.price, tx, ty + fs * 1.25, fs * 0.82, cell.owner >= 0 ? '#8a1a1a' : '#6a5030', ts * 0.9);
    } else {
      const cx = x + ts / 2, cy = y + ts * 0.42;
      icon(c, cell.t, cx, cy, ts * 0.3);
      txt(c, cell.name, cx, y + ts * 0.82, fs * (cell.name.length > 3 ? 0.8 : 0.9), '#2a1a0a', ts * 0.94);
      if (cell.t === 'st' && cell.owner >= 0) { c.fillStyle = PCOL[cell.owner]; c.fillRect(x + 2, y + 2, ts - 4, 3); }
    }
  }
  // 中間
  const cx = bx + bs / 2;
  GK.text(C.title, cx, by + ts * 1.7, { size: Math.min(24, ts * 0.55), color: '#ffe9a8' });
  GK.text('第 ' + Math.min(st.round, st.rounds) + ' / ' + st.rounds + ' 回合', cx, by + ts * 2.35, { size: Math.min(13, ts * 0.3), color: '#d8f0e0' });
  if (st.pool > 0) GK.text('公園彩金 ' + st.pool, cx, by + ts * 6.6, { size: Math.min(13, ts * 0.3), color: '#ffd34a' });
}
function txt(c, s, x, y, size, col, maxW) { c.font = '900 ' + size + 'px "Noto Sans TC",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; let t = String(s); while (t.length > 1 && c.measureText(t).width > maxW) t = t.slice(0, -1); c.fillText(t, x, y); }
function icon(c, t, x, y, r) {
  c.save(); c.translate(x, y);
  if (t === 'start') { c.fillStyle = '#e83a3a'; c.beginPath(); c.moveTo(-r, -r * 0.4); c.lineTo(r * 0.3, -r * 0.4); c.lineTo(r * 0.3, -r); c.lineTo(r, 0); c.lineTo(r * 0.3, r); c.lineTo(r * 0.3, r * 0.4); c.lineTo(-r, r * 0.4); c.closePath(); c.fill(); }
  else if (t === 'chance') { c.fillStyle = '#f0a020'; GK.roundRect(-r * 0.7, -r, r * 1.4, r * 2, 4, '#f0a020'); c.fillStyle = '#fff'; c.font = '900 ' + r * 1.4 + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', 0, 2); }
  else if (t === 'fate') { GK.roundRect(-r * 0.7, -r, r * 1.4, r * 2, 4, '#3a6ad0'); c.fillStyle = '#fff'; c.font = '900 ' + r * 1.2 + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', 0, 2); }
  else if (t === 'tax') { c.fillStyle = '#c8a040'; c.beginPath(); c.arc(0, 0, r * 0.9, 0, TAU); c.fill(); c.fillStyle = '#7a5a10'; c.font = '900 ' + r * 1.1 + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', 0, 1); }
  else if (t === 'st') { c.fillStyle = '#3a4a6a'; GK.roundRect(-r, -r * 0.7, r * 2, r * 1.2, 4, '#3a4a6a'); c.fillStyle = '#9ad0ff'; c.fillRect(-r * 0.8, -r * 0.5, r * 0.6, r * 0.4); c.fillRect(r * 0.2, -r * 0.5, r * 0.6, r * 0.4); c.fillStyle = '#222'; c.beginPath(); c.arc(-r * 0.5, r * 0.6, r * 0.22, 0, TAU); c.arc(r * 0.5, r * 0.6, r * 0.22, 0, TAU); c.fill(); }
  else if (t === 'jail') { c.fillStyle = '#5a5a62'; c.fillRect(-r, -r, r * 2, r * 2); c.strokeStyle = '#ccc'; c.lineWidth = 2; for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(k * r * 0.4, -r); c.lineTo(k * r * 0.4, r); c.stroke(); } }
  else if (t === 'park') { c.fillStyle = '#6a4a2a'; c.fillRect(-r * 0.12, 0, r * 0.24, r); c.fillStyle = '#3a9a3a'; c.beginPath(); c.arc(0, -r * 0.2, r * 0.8, 0, TAU); c.fill(); c.fillStyle = '#5aba4a'; c.beginPath(); c.arc(-r * 0.25, -r * 0.4, r * 0.4, 0, TAU); c.fill(); }
  else if (t === 'police') { c.fillStyle = '#2a3a7a'; c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.85, -r * 0.5); c.lineTo(r * 0.7, r * 0.5); c.lineTo(0, r); c.lineTo(-r * 0.7, r * 0.5); c.lineTo(-r * 0.85, -r * 0.5); c.closePath(); c.fill(); c.fillStyle = '#f0d050'; c.beginPath(); c.arc(0, 0, r * 0.35, 0, TAU); c.fill(); }
  c.restore();
}
// 角色頭像
function avatar(c, i, x, y, r, gray) {
  const col = gray ? '#888' : PCOL[i];
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(0, r * 0.95, r * 0.8, r * 0.25, 0, 0, TAU); c.fill();
  c.fillStyle = col; c.beginPath(); c.arc(0, r * 0.35, r * 0.75, Math.PI, 0); c.lineTo(r * 0.75, r * 0.9); c.lineTo(-r * 0.75, r * 0.9); c.closePath(); c.fill();
  c.fillStyle = gray ? '#ccc' : '#f6d0a8'; c.beginPath(); c.arc(0, -r * 0.15, r * 0.55, 0, TAU); c.fill();
  c.fillStyle = gray ? '#666' : ['#2a1a10', '#d8d8d8', '#3a2a1a', '#1a1010'][i];
  if (i === 0) { c.beginPath(); c.arc(0, -r * 0.3, r * 0.58, Math.PI, 0); c.fill(); c.fillStyle = col; c.fillRect(-r * 0.62, -r * 0.48, r * 1.24, r * 0.18); c.fillRect(0, -r * 0.4, r * 0.75, r * 0.1); }
  else if (i === 1) { c.beginPath(); c.arc(-r * 0.5, -r * 0.2, r * 0.15, 0, TAU); c.arc(r * 0.5, -r * 0.2, r * 0.15, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-r * 0.3, r * 0.12); c.quadraticCurveTo(0, r * 0.55, r * 0.3, r * 0.12); c.fill(); }
  else if (i === 2) { c.beginPath(); c.arc(0, -r * 0.3, r * 0.6, Math.PI * 0.95, Math.PI * 2.05); c.fill(); c.beginPath(); c.arc(0, -r * 0.82, r * 0.24, 0, TAU); c.fill(); c.fillStyle = '#fff'; for (let k = -2; k <= 2; k++) { c.beginPath(); c.arc(k * r * 0.18, r * 0.42, r * 0.07, 0, TAU); c.fill(); } }
  else { c.beginPath(); c.arc(0, -r * 0.3, r * 0.58, Math.PI, 0); c.fill(); c.beginPath(); c.arc(-r * 0.62, -r * 0.1, r * 0.2, 0, TAU); c.arc(r * 0.62, -r * 0.1, r * 0.2, 0, TAU); c.fill(); }
  c.fillStyle = '#1a1a22'; c.beginPath(); c.arc(-r * 0.2, -r * 0.12, r * 0.07, 0, TAU); c.arc(r * 0.2, -r * 0.12, r * 0.07, 0, TAU); c.fill();
  c.strokeStyle = '#8a3a2a'; c.lineWidth = Math.max(1, r * 0.06); c.beginPath(); c.arc(0, r * 0.02, r * 0.16, 0.2, Math.PI - 0.2); c.stroke();
  c.restore();
}
function drawTokens(c) {
  const ts = LY.ts, list = st.ps.filter(function (p) { return !p.out; });
  list.forEach(function (p) {
    const same = list.filter(function (q) { return Math.round(q.px) % N === Math.round(p.px) % N; }), k = same.indexOf(p), n = same.length;
    const pos = posAt(p.px), off = n > 1 ? [(k % 2 - 0.5) * ts * 0.36, (Math.floor(k / 2) - (n > 2 ? 0.5 : 0)) * ts * 0.32] : [0, 0];
    const hop = p.hop > 0 ? Math.sin(p.hop * Math.PI) * ts * 0.25 : 0;
    avatar(c, p.i, pos[0] + off[0], pos[1] + off[1] - hop - ts * 0.08, ts * (n > 1 ? 0.24 : 0.3), false);
    if (st.cur === p.i && !st.over) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(pos[0] + off[0], pos[1] + off[1] - hop - ts * 0.08, ts * (n > 1 ? 0.3 : 0.38), 0, TAU); c.stroke(); }
    if (p.jail > 0) { c.strokeStyle = '#444'; c.lineWidth = 2; for (let j = -1; j <= 1; j++) { c.beginPath(); c.moveTo(pos[0] + off[0] + j * ts * 0.1, pos[1] + off[1] - ts * 0.3); c.lineTo(pos[0] + off[0] + j * ts * 0.1, pos[1] + off[1] + ts * 0.12); c.stroke(); } }
  });
}
function drawDie(c, x, y, s, v, rot) {
  c.save(); c.translate(x, y); c.rotate(rot || 0);
  c.fillStyle = 'rgba(0,0,0,.3)'; GK.roundRect(-s / 2 + 3, -s / 2 + 4, s, s, s * 0.18, 'rgba(0,0,0,.3)');
  GK.roundRect(-s / 2, -s / 2, s, s, s * 0.18, '#fbfbf8'); c.strokeStyle = '#c8c0b0'; c.lineWidth = 1.5; c.stroke();
  const P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] }[v] || [];
  c.fillStyle = v === 1 ? '#d02a2a' : '#1a1a22'; for (const d of P) { c.beginPath(); c.arc(d[0] * s * 0.26, d[1] * s * 0.26, s * (v === 1 ? 0.13 : 0.09), 0, TAU); c.fill(); }
  c.restore();
}
function panelBox(x, y, w, h) { GK.roundRect(x, y, w, h, 12, 'rgba(20,16,10,.94)'); const c = GK.ctx; c.strokeStyle = '#c8a050'; c.lineWidth = 2; c.stroke(); }
let BTN = [], BTN_PREV = [];
function button(x, y, w, h, label, fn, style) {
  BTN.push({ x: x, y: y, w: w, h: h, fn: fn });
  const col = style === 'gray' ? ['#5a5a66', '#33333c'] : style === 'red' ? ['#e05a3a', '#8a2a18'] : style === 'blue' ? ['#4a7ad8', '#24408a'] : ['#f0b83a', '#a06a10'];
  const c = GK.ctx, g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, col[0]); g.addColorStop(1, col[1]);
  GK.roundRect(x, y, w, h, 10, null); c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 1.5; c.stroke();
  GK.text(label, x + w / 2, y + h / 2 + 1, { size: Math.min(17, h * 0.42) });
}
function drawPanel(c) {
  const P = LY.P; panelBox(P.x, P.y, P.w, P.h);
  // 玩家卡片
  const n = st.ps.length, cols = LY.land ? 2 : Math.min(4, n), rows = Math.ceil(n / cols), cw = (P.w - 12) / cols, ch = Math.min(62, (P.h * 0.48) / rows);
  st.ps.forEach(function (p, k) {
    const x = P.x + 6 + (k % cols) * cw, y = P.y + 6 + Math.floor(k / cols) * ch, active = st.cur === p.i && !st.over;
    GK.roundRect(x + 2, y + 2, cw - 4, ch - 4, 8, active ? 'rgba(255,233,168,.18)' : 'rgba(255,255,255,.05)'); if (active) { c.strokeStyle = PCOL[p.i]; c.lineWidth = 2; c.stroke(); }
    avatar(c, p.i, x + 20, y + ch / 2 - 2, Math.min(16, ch * 0.28), p.out);
    GK.text(p.name, x + 40, y + ch * 0.3, { size: 12, align: 'left', color: p.out ? '#888' : '#fff' });
    GK.text(p.out ? '破產' : '$' + p.money, x + 40, y + ch * 0.62, { size: 14, align: 'left', color: p.out ? '#888' : p.money < 200 ? '#ff8a7a' : '#ffe9a8' });
    const cards = (p.cards.remote ? '🎲' + p.cards.remote : '') + (p.cards.free ? ' 🆓' + p.cards.free : '') + (p.cards.jailfree ? ' 🔑' + p.cards.jailfree : '') + (p.jail ? ' 關' + p.jail : '');
    if (cards) GK.text(cards, x + 40, y + ch * 0.86, { size: 9, align: 'left', color: '#c8c0a8' });
  });
  const by = P.y + P.h - 56, bh = 48;
  // 事件紀錄
  const ly0 = P.y + 6 + rows * ch + (st.waitAsk || st.remotePick ? 84 : 10), lh = 19, room = Math.floor((by - 26 - ly0) / lh);
  if (room > 0 && !st.waitAsk && !st.remotePick) { GK.text('最近發生的事', P.x + 14, ly0 + 4, { size: 11, align: 'left', color: '#a89870' }); st.log.slice(0, room - 1).forEach(function (l, k) { c.globalAlpha = 1 - k * 0.08; wrap1(l.t, P.x + 14, ly0 + 24 + k * lh, P.w - 28, 12, k === 0 ? '#fff' : '#c8c0a8'); c.globalAlpha = 1; }); }
  const me = st.ps[0], myTurn = st.cur === 0 && !st.auto && !busy() && !st.over;
  if (st.waitAsk) {
    const a = st.waitAsk, cc = a.c, y0 = P.y + 6 + rows * ch + 4;
    if (a.what === 'buy') { GK.text('要買下「' + cc.name + '」嗎？', P.x + P.w / 2, y0 + 14, { size: 15, color: '#ffe9a8' }); GK.text('價格 ' + cc.price + '　買了以後過路費 ' + (cc.t === 'st' ? '50（兩站都買 150）' : Math.round(cc.price * 0.15)), P.x + P.w / 2, y0 + 38, { size: 12, color: '#d8d0b8' }); }
    else if (a.what === 'buildAll') { const gs = group(cc.g); GK.text('整組都加蓋一層？', P.x + P.w / 2, y0 + 14, { size: 15, color: '#ffe9a8' }); GK.text(gs.map(function (q) { return q.name; }).join('、') + '　費用 ' + a.cost, P.x + P.w / 2, y0 + 38, { size: 12, color: '#d8d0b8' }); GK.text('（整組買齊才能一次蓋）', P.x + P.w / 2, y0 + 58, { size: 11, color: '#a8a090' }); }
    else { GK.text('在「' + cc.name + '」加蓋一層？', P.x + P.w / 2, y0 + 14, { size: 15, color: '#ffe9a8' }); GK.text('費用 ' + a.cost + '　過路費 ' + rentOf(cc) + ' → ' + Math.round(cc.price * 0.15 * MULT[cc.lvl + 1] * (fullGroup(cc) ? 1.25 : 1)), P.x + P.w / 2, y0 + 38, { size: 12, color: '#d8d0b8' }); }
    const bw = (P.w - 22) / 2;
    button(P.x + 8, by, bw, bh, a.what === 'buy' ? '買！' : '蓋！', function () { answer(true); });
    button(P.x + 14 + bw, by, bw, bh, '不要', function () { answer(false); }, 'gray');
    return;
  }
  if (myTurn && st.phase === 'jail') {
    GK.text('你在' + C.corners.jail.name + '裡（還要關 ' + me.jail + ' 回合）', P.x + P.w / 2, by - 16, { size: 13, color: '#ffe9a8' });
    const opts = [['擲骰（一樣就出獄）', function () { st.phase = 'moving'; jailRoll(me); }, '']];
    if (me.money >= 100) opts.push(['付 100 保釋', function () { charge(me, 100, 'pool'); me.jail = 0; st.phase = 'roll'; }, 'blue']);
    if (me.cards.jailfree) opts.push([C.items.jailfree.name, function () { me.cards.jailfree--; me.jail = 0; st.phase = 'roll'; }, 'blue']);
    const bw = (P.w - 16 - 6 * (opts.length - 1)) / opts.length; opts.forEach(function (o, k) { button(P.x + 8 + k * (bw + 6), by, bw, bh, o[0], o[1], o[2]); });
    return;
  }
  if (myTurn && st.phase === 'roll') {
    if (st.remotePick) {
      GK.text('想走幾步？', P.x + P.w / 2, by - 60, { size: 13, color: '#ffe9a8' });
      const bw = (P.w - 16 - 5 * 4) / 6; for (let v = 2; v <= 12; v++) { const k = v - 2, row = k < 6 ? 0 : 1, col = row ? k - 6 : k; button(P.x + 8 + col * (bw + 4), by - 44 + row * 48, bw, 40, String(v), function () { st.remotePick = false; me.cards.remote--; roll(me, v); }, 'blue'); }
      button(P.x + 8 + 5 * (bw + 4), by + 4, bw, 40, '取消', function () { st.remotePick = false; }, 'gray');
      return;
    }
    const hasR = me.cards.remote > 0, bw = hasR ? (P.w - 22) * 0.62 : P.w - 16;
    button(P.x + 8, by, bw, bh, '🎲 擲骰子', function () { roll(me); }, 'red');
    if (hasR) button(P.x + 14 + bw, by, P.w - 22 - bw, bh, C.items.remote.name, function () { st.remotePick = true; }, 'blue');
    return;
  }
  // 電腦回合：速度
  if (!st.over) { GK.text(st.ps[st.cur].name + ' 的回合', P.x + P.w / 2, by - 14, { size: 13, color: '#c8c0a8' }); button(P.x + P.w / 2 - 70, by, 140, bh - 6, '速度 ×' + st.speed, function () { st.speed = st.speed >= 3 ? 1 : st.speed + 1; save.speed = st.speed; persist(); }, 'gray'); }
}

// ================= 場景 =================
GK.scene('title', {
  enter() {
    const btns = [];
    if (save.game) btns.push({ text: '繼續上一局（第 ' + save.game.round + ' 回合）', onClick() { GK.go('play', { resume: true }); } });
    btns.push({ text: '新遊戲：三個對手', style: save.game ? 'gray' : '', onClick() { GK.go('play', { players: 4 }); } });
    btns.push({ text: '新遊戲：一對一', style: 'blue', onClick() { GK.go('play', { players: 2 }); } });
    GK.menu({ title: C.title, subtitle: C.subtitle, bg: 'bg', lines: [C.story, '🎲 擲骰子走格子，經過起點領 ' + PASS + ' 元', '🏠 買地，再走到自己的地可以加蓋，最高蓋到大樓', '🎨 同顏色整組買齊，過路費加倍', '💰 讓對手破產，或 ' + ROUNDS + ' 回合後總資產最多就贏', save.games ? '戰績：' + save.wins + ' 勝 / ' + save.games + ' 局' : ''].filter(Boolean), buttons: btns });
  },
  draw(c) { if (GK.img('bg')) GK.background('bg', ['#1d3a5a', '#0a1626']); else { const g = c.createLinearGradient(0, 0, 0, GK.H); g.addColorStop(0, '#1d4a3a'); g.addColorStop(1, '#0a1a14'); c.fillStyle = g; c.fillRect(0, 0, GK.W, GK.H); } }
});
GK.scene('play', { pausable: true,
  enter(arg) { arg = arg || {}; if (arg.resume && save.game) restore(save.game); else newGame({ players: arg.players || (st ? st.ps.length : 4) }); GK.music(true); },
  exit() { GK.music(false); },
  update(dt) {
    if (!st) return; LY = layout();
    if (st.msgT > 0) st.msgT -= dt;
    for (let i = st.fx.length - 1; i >= 0; i--) { st.fx[i].t += dt; if (st.fx[i].t > 1.2) st.fx.splice(i, 1); }
    const tap = GK.pointer.pressed, sp = st.speed;
    if (busy()) {
      const b = st.busy[0];
      if (b.k === 'call') { st.busy.shift(); run(b.fn); return; }
      b.t += dt * (st.cur === 0 && !st.auto ? 1 : sp);
      if (b.k === 'walk') { const per = 0.17, k = Math.floor(b.t / per), f = (b.t % per) / per; const p = b.p;
        if (b.from == null) b.from = p.pos;
        const arrive = function (q) { p.pos = q; if (q === 0 && !b.back) pay(p, PASS); };
        if (k >= b.steps.length) { if (b.last !== k) arrive(b.steps[b.steps.length - 1]); p.px = p.pos; p.hop = 0; st.busy.shift(); return; }
        const from = k === 0 ? b.from : b.steps[k - 1];
        if (b.last !== k) { if (k > 0) arrive(b.steps[k - 1]); b.last = k; GK.sfx('jump'); }
        p.px = b.back ? from - f : from + f; if (p.px < 0) p.px += N; p.hop = f;
        return; }
      if (b.k === 'dice') { if (b.t > 0.7) { st.busy.shift(); run(b.then); } return; }
      if (b.k === 'wait') { if (b.t > b.dur) { st.busy.shift(); if (b.then) run(b.then); } return; }
      if (b.k === 'msg') { if (b.t > b.dur || tap && b.t > 0.25) st.busy.shift(); return; }
      if (b.k === 'card') { if (b.t > (st.cur === 0 && !st.auto ? 6 : 1.8) || tap && b.t > 0.4) st.busy.shift(); return; }
      if (b.k === 'end') { if (b.t > 1.0) { st.busy.shift(); GK.go('over'); } return; }
      st.busy.shift(); return;
    }
    if (st.waitAsk && st.waitAsk.p.ai) { const a = st.waitAsk; st.waitAsk = null; answer(aiWants(a.p, a.what, a.c, a.cost)); return; }
    if (!tap) return;
    const p = GK.pointer; for (const b of BTN_PREV) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { b.fn(); return; }
    // 點格子看資料
    for (let i = 0; i < N; i++) { const q = cellXY(i); if (p.x >= q.x && p.x < q.x + LY.ts && p.y >= q.y && p.y < q.y + LY.ts) { st.peek = i; st.peekT = 3; return; } }
  },
  draw(c) {
    if (!st) return; LY = layout(); BTN_PREV = BTN; BTN = [];
    const W = GK.W, H = GK.H; c.fillStyle = '#0e1a14'; c.fillRect(0, 0, W, H);
    // 上方
    GK.text(C.title, 12, 24, { size: 16, align: 'left', color: '#ffe9a8' });
    GK.text('回合 ' + Math.min(st.round, st.rounds) + '/' + st.rounds, W - 100, 24, { size: 13, color: '#c8e0d0' });
    drawBoard(c);
    // 骰子
    const b = st.busy[0], cx = LY.bx + LY.bs / 2, cy = LY.by + LY.bs * 0.47, ds = Math.min(44, LY.ts * 0.95);
    if (b && b.k === 'dice') { const r = b.t < 0.55; drawDie(c, cx - ds * 0.7, cy + (r ? Math.sin(b.t * 30) * 6 : 0), ds, r ? 1 + Math.floor(Math.random() * 6) : b.a, r ? b.t * 12 : 0); drawDie(c, cx + ds * 0.7, cy + (r ? Math.cos(b.t * 27) * 6 : 0), ds, r ? 1 + Math.floor(Math.random() * 6) : b.b, r ? -b.t * 10 : 0); }
    else { drawDie(c, cx - ds * 0.7, cy, ds, st.dice[0], 0); drawDie(c, cx + ds * 0.7, cy, ds, st.dice[1], 0); }
    drawTokens(c);
    for (const f of st.fx) { const p = st.ps[f.i], q = cellCenter(f.pos); c.globalAlpha = Math.max(0, 1 - f.t / 1.2); GK.text(f.s, q[0], q[1] - LY.ts * 0.4 - f.t * 26, { size: 15, color: f.col }); c.globalAlpha = 1; }
    // 訊息、卡片
    if (b && b.k === 'msg') { const mw = LY.ts * 6.6; GK.roundRect(cx - mw / 2, LY.by + LY.ts * 4.9, mw, LY.ts * 1.15, 10, 'rgba(0,0,0,.72)'); wrap(b.text, cx, LY.by + LY.ts * 5.25, mw - 16, Math.min(14, LY.ts * 0.32), '#fff'); }
    if (b && b.k === 'card') { const cw = LY.ts * 5.4, chh = LY.ts * 3.4, x0 = cx - cw / 2, y0 = LY.by + LY.ts * 2.8, s2 = Math.min(1, b.t * 5);
      c.save(); c.translate(cx, y0 + chh / 2); c.scale(s2, 1); c.translate(-cx, -(y0 + chh / 2));
      GK.roundRect(x0, y0, cw, chh, 12, b.kind === 'chance' ? '#f0a020' : '#3a6ad0'); GK.roundRect(x0 + 6, y0 + 6, cw - 12, chh - 12, 9, '#fffaf0');
      GK.text(b.kind === 'chance' ? '機會' : '命運', cx, y0 + 26, { size: 18, color: b.kind === 'chance' ? '#c07010' : '#2a4aa0', stroke: false });
      wrap(b.text, cx, y0 + chh * 0.48, cw - 30, Math.min(15, LY.ts * 0.34), '#2a1a0a', true);
      GK.text(b.p.name, cx, y0 + chh - 20, { size: 11, color: '#8a7a5a', stroke: false }); c.restore(); }
    if (st.peek != null && st.peekT > 0) { st.peekT -= 1 / 60; const cell = st.board[st.peek]; if (cell.t === 'prop' || cell.t === 'st') { const lines = [cell.name + (cell.t === 'prop' ? '（' + LVL_ZH[cell.lvl] + '）' : ''), '地價 ' + cell.price + '　過路費 ' + rentOf(cell), cell.owner >= 0 ? '地主：' + st.ps[cell.owner].name + (fullGroup(cell) ? '（整組）' : '') : '還沒有人買']; const mw = LY.ts * 6; GK.roundRect(cx - mw / 2, LY.by + LY.ts * 1.0 + LY.ts * 1.5, mw, LY.ts * 1.6, 10, 'rgba(0,0,0,.8)'); lines.forEach(function (l, k) { GK.text(l, cx, LY.by + LY.ts * 2.8 + k * LY.ts * 0.42, { size: Math.min(13, LY.ts * 0.3) }); }); } }
    drawPanel(c);
  }
});
function wrap1(s, x, y, w, size, col) { const c = GK.ctx; c.font = '900 ' + size + 'px "Noto Sans TC",sans-serif'; let t = String(s); if (c.measureText(t).width > w) { while (t.length > 1 && c.measureText(t + '…').width > w) t = t.slice(0, -1); t += '…'; } GK.text(t, x, y, { size: size, color: col, align: 'left' }); }
function wrap(s, x, y, w, size, col, noStroke) {
  const c = GK.ctx; c.font = '900 ' + size + 'px "Noto Sans TC",sans-serif'; const lines = []; let cur = '';
  for (const ch of String(s)) { if (c.measureText(cur + ch).width > w) { lines.push(cur); cur = ch; } else cur += ch; } if (cur) lines.push(cur);
  const y0 = y - (lines.length - 1) * (size + 5) / 2; lines.forEach(function (l, i) { GK.text(l, x, y0 + i * (size + 5), { size: size, color: col, stroke: noStroke ? false : undefined }); });
}
GK.scene('over', {
  enter() { GK.music(false); const rank = st.rank || st.ps.slice().sort(function (a, b) { return worth(b) - worth(a); }), win = rank[0].i === 0; GK.sfx(win ? 'win' : 'lose');
    GK.menu({ title: win ? '🏆 你是首富！' : '遊戲結束', subtitle: '冠軍：' + rank[0].name, lines: (win ? [C.ending.text] : []).concat(rank.map(function (p, k) { return (k + 1) + '. ' + p.name + '　' + (p.out ? '破產' : '總資產 ' + worth(p)); })).concat(['戰績：' + save.wins + ' 勝 / ' + save.games + ' 局']),
      buttons: [{ text: '再玩一局', onClick() { GK.go('play', { players: st.ps.length }); } }, { text: '回標題', style: 'gray', onClick() { GK.go('title'); } }] }); },
  draw(c) { c.fillStyle = '#0e1a14'; c.fillRect(0, 0, GK.W, GK.H); }
});
GK.go('title');
})();
