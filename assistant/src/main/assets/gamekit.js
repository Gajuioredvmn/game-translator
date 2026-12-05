/* GameKit：給 AI 做的手機遊戲用的小引擎（場景、觸控、選單、特效、音效、存檔、圖片）。
 * App 會自動放進每個遊戲，遊戲程式直接用 GK.xxx。 */
(function () {
  'use strict';
  var GK = window.GK = {};
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  GK.W = 360; GK.H = 640; GK.t = 0; GK.paused = false;

  // ---------- 數學 ----------
  GK.rand = function (a, b) { return a + Math.random() * (b - a); };
  GK.randi = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };
  GK.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  GK.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  GK.lerp = function (a, b, t) { return a + (b - a) * t; };
  GK.dist = function (a, b, c, d) { if (typeof a === 'object') { return Math.hypot(a.x - b.x, a.y - b.y); } return Math.hypot(a - c, b - d); };
  GK.angle = function (a, b) { return Math.atan2(b.y - a.y, b.x - a.x); };
  // 碰撞：有 r 的當圓形，有 w/h 的當方形（x,y 是中心）
  GK.hit = function (a, b) {
    if (a.r != null && b.r != null) return GK.dist(a, b) < a.r + b.r;
    var aw = a.w != null ? a.w : a.r * 2, ah = a.h != null ? a.h : a.r * 2;
    var bw = b.w != null ? b.w : b.r * 2, bh = b.h != null ? b.h : b.r * 2;
    return Math.abs(a.x - b.x) * 2 < aw + bw && Math.abs(a.y - b.y) * 2 < ah + bh;
  };

  // ---------- 畫布 ----------
  var css = document.createElement('style');
  css.textContent =
    'html,body{margin:0;padding:0;height:100%;overflow:hidden;background:#0b1020;touch-action:none;-webkit-user-select:none;user-select:none;font-family:"Noto Sans TC","PingFang TC",sans-serif}' +
    '#gk-canvas{position:fixed;left:0;top:0;width:100vw;height:100vh;display:block;touch-action:none}' +
    '.gk-layer{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:50;background:rgba(5,8,20,.55);backdrop-filter:blur(3px);animation:gkfade .25s}' +
    '.gk-panel{width:min(86vw,420px);max-height:86vh;overflow:auto;padding:26px 22px;border-radius:22px;text-align:center;color:#fff;' +
    'background:linear-gradient(160deg,rgba(40,52,110,.95),rgba(18,22,52,.95));border:2px solid rgba(255,255,255,.18);box-shadow:0 18px 50px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.2);animation:gkpop .35s cubic-bezier(.2,1.6,.4,1)}' +
    '.gk-title{font-size:clamp(30px,9vw,46px);font-weight:900;letter-spacing:2px;margin:4px 0 6px;background:linear-gradient(180deg,#fff6b0,#ffb020 60%,#ff6a00);-webkit-background-clip:text;background-clip:text;color:transparent;' +
    'filter:drop-shadow(0 3px 0 #7a2b00) drop-shadow(0 6px 10px rgba(0,0,0,.5))}' +
    '.gk-sub{font-size:15px;opacity:.85;margin-bottom:14px}' +
    '.gk-lines{text-align:left;font-size:15px;line-height:1.7;background:rgba(0,0,0,.25);border-radius:14px;padding:10px 14px;margin:10px 0 16px}' +
    '.gk-btn{display:block;width:100%;margin:10px 0 0;padding:14px 10px;font-size:20px;font-weight:800;color:#fff;border:0;border-radius:16px;cursor:pointer;letter-spacing:2px;' +
    'background:linear-gradient(180deg,#5be37a,#1fa34a);box-shadow:0 6px 0 #0f6a2c,0 10px 18px rgba(0,0,0,.4);text-shadow:0 2px 0 rgba(0,0,0,.35);transition:transform .08s}' +
    '.gk-btn:active{transform:translateY(4px);box-shadow:0 2px 0 #0f6a2c,0 4px 8px rgba(0,0,0,.4)}' +
    '.gk-btn.blue{background:linear-gradient(180deg,#5ab4ff,#2463e0);box-shadow:0 6px 0 #143c8f,0 10px 18px rgba(0,0,0,.4)}' +
    '.gk-btn.red{background:linear-gradient(180deg,#ff7a7a,#d62f3a);box-shadow:0 6px 0 #861b22,0 10px 18px rgba(0,0,0,.4)}' +
    '.gk-btn.gold{background:linear-gradient(180deg,#ffe27a,#f0a419);color:#4a2a00;text-shadow:none;box-shadow:0 6px 0 #9a5a00,0 10px 18px rgba(0,0,0,.4)}' +
    '.gk-btn.gray{background:linear-gradient(180deg,#8a93a8,#566078);box-shadow:0 6px 0 #343b4c,0 10px 18px rgba(0,0,0,.4)}' +
    '#gk-hud{position:fixed;left:0;right:0;top:0;display:flex;gap:8px;flex-wrap:wrap;padding:calc(env(safe-area-inset-top) + 8px) 10px 0;z-index:40;pointer-events:none}' +
    '.gk-chip{padding:5px 12px;border-radius:999px;background:rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.25);color:#fff;font-weight:800;font-size:16px;text-shadow:0 1px 2px #000}' +
    '#gk-pause{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 8px);z-index:45;width:40px;height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:rgba(0,0,0,.45);color:#fff;font-size:18px;display:none}' +
    '.gk-toast{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:60;color:#fff;font-weight:900;font-size:26px;text-shadow:0 3px 0 #000,0 0 12px rgba(0,0,0,.7);animation:gktoast 1.4s forwards;pointer-events:none;white-space:nowrap}' +
    '@keyframes gkfade{from{opacity:0}to{opacity:1}}@keyframes gkpop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}' +
    '@keyframes gktoast{0%{opacity:0;transform:translate(-50%,10px) scale(.8)}15%{opacity:1;transform:translate(-50%,0) scale(1.1)}25%{transform:translate(-50%,0) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-20px)}}';
  (document.head || document.documentElement).appendChild(css);

  var canvas, ctx;
  function resize() {
    GK.W = window.innerWidth || 360; GK.H = window.innerHeight || 640;
    canvas.width = Math.round(GK.W * dpr); canvas.height = Math.round(GK.H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (GK.onResize) GK.onResize(GK.W, GK.H);
  }
  function setup() {
    if (canvas) return;
    if (!document.body) { document.documentElement.appendChild(document.createElement('body')); }
    canvas = document.getElementById('gk-canvas') || document.createElement('canvas');
    canvas.id = 'gk-canvas';
    if (!canvas.parentNode) document.body.insertBefore(canvas, document.body.firstChild);
    ctx = canvas.getContext('2d');
    GK.canvas = canvas; GK.ctx = ctx;
    window.addEventListener('resize', resize);
    resize();
    bindInput();
    var hud = document.createElement('div'); hud.id = 'gk-hud'; document.body.appendChild(hud);
    var pb = document.createElement('button'); pb.id = 'gk-pause'; pb.textContent = '❚❚';
    pb.addEventListener('click', function () { GK.pause(); });
    document.body.appendChild(pb);
  }
  GK.init = function () { setup(); return GK; };
  function need() { if (!ctx) setup(); }
  // 物件群組（AI 常會用到）：GK.add(obj, 'enemy')、GK.group('enemy') 回傳陣列、GK.remove(obj, 'enemy')
  var groups = {};
  GK.group = function (n) { n = n || 'all'; return groups[n] || (groups[n] = []); };
  GK.add = function (o, n) { GK.group(n).push(o); return o; };
  GK.remove = function (o, n) { var g = GK.group(n), i = g.indexOf(o); if (i >= 0) g.splice(i, 1); };
  GK.clearGroups = function () { groups = {}; };

  // ---------- 觸控／滑鼠 ----------
  var ptr = GK.pointer = { x: 0, y: 0, down: false, pressed: false, released: false, startX: 0, startY: 0, dx: 0, dy: 0 };
  var swipe = null;
  GK.swipe = function () { var s = swipe; swipe = null; return s; }; // 'up','down','left','right' 或 null
  var sticks = [], vbtns = [];
  function bindInput() {
    canvas.addEventListener('pointerdown', function (e) {
      unlockAudio();
      var x = e.clientX, y = e.clientY;
      for (var i = 0; i < vbtns.length; i++) { var b = vbtns[i]; if (Math.hypot(x - b.x, y - b.y) < b.r * 1.3) { b.down = true; b.pressed = true; b.id = e.pointerId; return; } }
      for (var j = 0; j < sticks.length; j++) { var s = sticks[j]; if (s.id == null && (s.side === 'any' || (s.side === 'left' ? x < GK.W / 2 : x >= GK.W / 2))) { s.id = e.pointerId; s.cx = x; s.cy = y; s.x = 0; s.y = 0; return; } }
      ptr.x = x; ptr.y = y; ptr.startX = x; ptr.startY = y; ptr.down = true; ptr.pressed = true; ptr.id = e.pointerId; ptr.t0 = GK.t;
    });
    canvas.addEventListener('pointermove', function (e) {
      for (var j = 0; j < sticks.length; j++) { var s = sticks[j]; if (s.id === e.pointerId) { var dx = e.clientX - s.cx, dy = e.clientY - s.cy, d = Math.hypot(dx, dy), m = s.r; if (d > m) { dx = dx / d * m; dy = dy / d * m; } s.x = dx / m; s.y = dy / m; return; } }
      if (ptr.id === e.pointerId || !ptr.down) { ptr.dx = e.clientX - ptr.x; ptr.dy = e.clientY - ptr.y; ptr.x = e.clientX; ptr.y = e.clientY; }
    });
    function up(e) {
      for (var i = 0; i < vbtns.length; i++) if (vbtns[i].id === e.pointerId) { vbtns[i].down = false; vbtns[i].id = null; }
      for (var j = 0; j < sticks.length; j++) if (sticks[j].id === e.pointerId) { sticks[j].id = null; sticks[j].x = 0; sticks[j].y = 0; }
      if (ptr.id === e.pointerId) {
        ptr.down = false; ptr.released = true; ptr.id = null;
        var dx = e.clientX - ptr.startX, dy = e.clientY - ptr.startY;
        if (Math.hypot(dx, dy) > 30 && GK.t - ptr.t0 < 0.6) swipe = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      }
    }
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    window.addEventListener('keydown', function (e) { keys[e.key] = true; });
    window.addEventListener('keyup', function (e) { keys[e.key] = false; });
  }
  var keys = GK.keys = {};
  // 虛擬搖桿：side 'left'/'right'/'any'，回傳物件 .x .y（-1~1）
  GK.joystick = function (side) { var s = { side: side || 'left', x: 0, y: 0, r: 55, id: null, cx: 0, cy: 0 }; sticks.push(s); return s; };
  // 虛擬按鈕：位置用比例（0~1），.down 按住中、.pressed 剛按下（一格）
  GK.vbutton = function (label, fx, fy, r, color) { var b = { label: label, fx: fx, fy: fy, r: r || 38, color: color || '#ff5a5a', down: false, pressed: false, id: null, x: 0, y: 0 }; vbtns.push(b); return b; };
  function drawControls() {
    for (var i = 0; i < vbtns.length; i++) {
      var b = vbtns[i]; b.x = b.fx * GK.W; b.y = b.fy * GK.H;
      ctx.save(); ctx.globalAlpha = b.down ? 0.95 : 0.7;
      var g = ctx.createRadialGradient(b.x - b.r * .3, b.y - b.r * .3, 2, b.x, b.y, b.r);
      g.addColorStop(0, '#fff'); g.addColorStop(0.25, b.color); g.addColorStop(1, shade(b.color, -0.45));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y + (b.down ? 2 : 0), b.r, 0, 7); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.stroke();
      GK.text(b.label, b.x, b.y + (b.down ? 2 : 0), { size: b.r * 0.55, color: '#fff' });
      ctx.restore();
    }
    for (var j = 0; j < sticks.length; j++) {
      var s = sticks[j]; if (s.id == null) continue;
      ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(s.cx, s.cy, s.r, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.85; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.cx + s.x * s.r, s.cy + s.y * s.r, s.r * 0.45, 0, 7); ctx.fill(); ctx.restore();
    }
  }
  // 顏色 → [r,g,b]；不是 #rgb/#rrggbb 也盡量認（顏色名稱、rgb()），認不得就用灰色（不能讓畫圖出錯）
  function rgbOf(v) {
    var s = String(v == null ? '' : v).trim(), m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (!m && isColor(s)) {
      colorProbe.fillStyle = '#000'; colorProbe.fillStyle = s; s = String(colorProbe.fillStyle);
      m = /^#([0-9a-f]{6})$/i.exec(s);
      if (!m) { var q = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s); if (q) return [+q[1], +q[2], +q[3]]; }
    }
    if (!m) return [136, 136, 136];
    var c = m[1]; if (c.length === 3) c = c.replace(/(.)/g, '$1$1');
    var n = parseInt(c, 16); return [n >> 16, n >> 8 & 255, n & 255];
  }
  function shade(hex, p) {
    var c = rgbOf(hex);
    function f(v) { return Math.round(p < 0 ? v * (1 + p) : v + (255 - v) * p); }
    return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
  }
  GK.shade = shade;

  // ---------- 場景與主迴圈 ----------
  var scenes = {}, cur = null, curName = '';
  GK.scene = function (name, def) { scenes[name] = def; return def; };
  GK.go = function (name, arg) {
    setup();
    if (cur && cur.exit) cur.exit();
    curName = name; cur = scenes[name];
    vbtns.length = 0; sticks.length = 0; parts.length = 0; floats.length = 0;
    GK.hideMenu(); GK.hud.clear();
    document.getElementById('gk-pause').style.display = cur && cur.pausable ? 'block' : 'none';
    if (cur && cur.enter) cur.enter(arg || {});
    start();
  };
  GK.current = function () { return curName; };
  var running = false, last = 0;
  function start() { if (running) return; running = true; last = performance.now(); requestAnimationFrame(frame); }
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!GK.paused) {
      GK.t += dt;
      try {
        if (cur && cur.update) cur.update(dt);
        updateFx(dt);
      } catch (e) { reportErr(e); }
    }
    try {
      ctx.save();
      try {
        if (shakeT > 0) { ctx.translate(GK.rand(-shakeP, shakeP), GK.rand(-shakeP, shakeP)); }
        if (cur && cur.draw) cur.draw(ctx); else { ctx.fillStyle = '#0b1020'; ctx.fillRect(0, 0, GK.W, GK.H); }
        drawFx();
      } finally { ctx.restore(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
      drawControls();
      if (flashT > 0) { ctx.save(); ctx.globalAlpha = Math.min(1, flashT / flashMax) * 0.6; ctx.fillStyle = flashC; ctx.fillRect(0, 0, GK.W, GK.H); ctx.restore(); }
    } catch (e) { reportErr(e); }
    ptr.pressed = false; ptr.released = false;
    for (var i = 0; i < vbtns.length; i++) vbtns[i].pressed = false;
    requestAnimationFrame(frame);
  }
  var lastErr = '';
  function reportErr(e) {
    var m = String(e && e.message || e);
    if (m === lastErr) return; lastErr = m;
    var ev = new ErrorEvent('error', { message: m, lineno: 0 });
    window.dispatchEvent(ev);
    if (window.console) console.error(e);
  }
  GK.pause = function () {
    if (GK.paused) return; GK.paused = true;
    GK.menu({ title: '暫停', buttons: [{ text: '繼續', onClick: function () { GK.paused = false; GK.hideMenu(); } },
      { text: '重新開始', style: 'blue', onClick: function () { GK.paused = false; GK.go(curName); } }] });
  };

  // ---------- 特效 ----------
  var parts = [], floats = [], tweens = [], shakeT = 0, shakeP = 0, flashT = 0, flashMax = 1, flashC = '#fff';
  GK.shake = function (power, time) { shakeP = power || 6; shakeT = time || 0.25; if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) {} };
  GK.flash = function (color, time) { flashC = color || '#fff'; flashT = flashMax = time || 0.15; };
  // 爆開的粒子
  GK.burst = function (x, y, o) {
    o = o || {}; var n = o.count || 16;
    var colors = o.colors || [o.color || '#ffd34d', '#ff8a3d', '#fff'];
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = (o.speed || 180) * (0.4 + Math.random() * 0.8);
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: (o.life || 0.6) * (0.6 + Math.random() * 0.6), max: 0, size: (o.size || 5) * (0.6 + Math.random() * 0.8), color: GK.pick(colors), g: o.gravity || 0 });
      parts[parts.length - 1].max = parts[parts.length - 1].life;
    }
  };
  // 飄起來的字（傷害、+分數）
  GK.floatText = function (x, y, text, color, size) { floats.push({ x: x, y: y, text: String(text), color: color || '#fff', size: size || 22, life: 0.9, max: 0.9 }); };
  // 補間動畫：GK.tween(obj, {x:100}, 0.5, 'out', done)
  GK.tween = function (obj, to, time, ease, done) {
    var from = {}; for (var k in to) from[k] = obj[k];
    tweens.push({ o: obj, from: from, to: to, t: 0, d: time || 0.3, e: ease || 'out', done: done });
  };
  var EASE = { linear: function (t) { return t; }, out: function (t) { return 1 - Math.pow(1 - t, 3); }, in: function (t) { return t * t * t; },
    back: function (t) { var s = 1.70158; t -= 1; return t * t * ((s + 1) * t + s) + 1; }, bounce: function (t) { if (t < 1 / 2.75) return 7.5625 * t * t; if (t < 2 / 2.75) return 7.5625 * (t -= 1.5 / 2.75) * t + .75; if (t < 2.5 / 2.75) return 7.5625 * (t -= 2.25 / 2.75) * t + .9375; return 7.5625 * (t -= 2.625 / 2.75) * t + .984375; } };
  function updateFx(dt) {
    if (shakeT > 0) shakeT -= dt; if (flashT > 0) flashT -= dt;
    for (var i = parts.length - 1; i >= 0; i--) { var p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.vx *= 0.96; p.vy = p.vy * 0.96 + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    for (var j = floats.length - 1; j >= 0; j--) { var f = floats[j]; f.life -= dt; f.y -= 45 * dt; if (f.life <= 0) floats.splice(j, 1); }
    for (var k = tweens.length - 1; k >= 0; k--) {
      var tw = tweens[k]; tw.t += dt; var r = Math.min(1, tw.t / tw.d), e = (EASE[tw.e] || EASE.out)(r);
      for (var key in tw.to) tw.o[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * e;
      if (r >= 1) { tweens.splice(k, 1); if (tw.done) tw.done(); }
    }
  }
  function drawFx() {
    for (var i = 0; i < parts.length; i++) { var p = parts[i]; ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * p.life / p.max), 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    for (var j = 0; j < floats.length; j++) { var f = floats[j]; ctx.globalAlpha = Math.min(1, f.life / f.max * 1.5); GK.text(f.text, f.x, f.y, { size: f.size, color: f.color }); }
    ctx.globalAlpha = 1;
  }

  // ---------- 畫圖工具 ----------
  GK.text = function (s, x, y, o) {
    need(); o = o || {}; var c = ctx; c.save();
    c.font = (o.weight || '900') + ' ' + (o.size || 20) + 'px "Noto Sans TC","PingFang TC",sans-serif';
    c.textAlign = o.align || 'center'; c.textBaseline = o.baseline || 'middle';
    if (o.stroke !== false) { c.lineJoin = 'round'; c.lineWidth = Math.max(3, (o.size || 20) / 6); c.strokeStyle = o.stroke || 'rgba(0,0,0,.75)'; c.strokeText(s, x, y); }
    c.fillStyle = o.color || '#fff'; c.fillText(s, x, y); c.restore();
  };
  GK.roundRect = function (x, y, w, h, r, fill, stroke) {
    need(); var c = ctx; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); }
  };
  // 血條／進度條：ratio 0~1
  GK.bar = function (x, y, w, h, ratio, color, back) {
    need(); if (!isFinite(ratio)) ratio = 0;
    GK.roundRect(x, y, w, h, h / 2, back || 'rgba(0,0,0,.55)');
    if (ratio > 0) { var g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, shade(color || '#4ade80', 0.35)); g.addColorStop(1, color || '#4ade80'); GK.roundRect(x, y, Math.max(h, w * GK.clamp(ratio, 0, 1)), h, h / 2, g); }
    GK.roundRect(x, y, w, h, h / 2, null, 'rgba(255,255,255,.5)');
  };
  // 圖片（App 用 NPU 畫的 ART_DATA）；沒有圖就回傳 null
  var imgs = {};
  // 角色圖如果還有白底：從四邊把接近白色的背景挖掉（沒去背時的備案）
  function knockout(im) {
    try {
      var w = im.naturalWidth, h = im.naturalHeight, cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      var x = cv.getContext('2d'); x.drawImage(im, 0, 0); var d = x.getImageData(0, 0, w, h), p = d.data;
      var corner = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + w - 1) * 4];
      var opaque = 0; for (var c = 0; c < 4; c++) if (p[corner[c] + 3] > 200) opaque++;
      if (opaque < 3) return im; // 已經去背了
      var br = 0, bg = 0, bb = 0; for (c = 0; c < 4; c++) { br += p[corner[c]]; bg += p[corner[c] + 1]; bb += p[corner[c] + 2]; } br /= 4; bg /= 4; bb /= 4;
      var seen = new Uint8Array(w * h), stack = [];
      function near(i) { var o = i * 4; return Math.abs(p[o] - br) + Math.abs(p[o + 1] - bg) + Math.abs(p[o + 2] - bb) < 60; }
      for (var xx = 0; xx < w; xx++) { stack.push(xx, (h - 1) * w + xx); } for (var yy = 0; yy < h; yy++) { stack.push(yy * w, yy * w + w - 1); }
      while (stack.length) { var i = stack.pop(); if (seen[i] || !near(i)) continue; seen[i] = 1; p[i * 4 + 3] = 0;
        var px = i % w; if (px > 0) stack.push(i - 1); if (px < w - 1) stack.push(i + 1); if (i >= w) stack.push(i - w); if (i < w * (h - 1)) stack.push(i + w); }
      x.putImageData(d, 0, 0); return cv;
    } catch (e) { return im; }
  }
  GK.img = function (key) {
    if (!(key in imgs)) {
      var d = window.ART_DATA && window.ART_DATA[key];
      if (d) { var im = new Image(); imgs[key] = null; im.onload = function () { imgs[key] = /^bg/i.test(key) ? im : knockout(im); }; im.src = d; }
      else imgs[key] = null;
    }
    return imgs[key] || null;
  };
  // 畫角色：有圖用圖，沒圖用 emoji（或圓形）。x,y 是中心
  GK.sprite = function (key, x, y, size, emoji, o) {
    need(); o = o || {}; var im = GK.img(key); var c = ctx; c.save(); c.translate(x, y);
    if (o.rot) c.rotate(o.rot); if (o.flip) c.scale(-1, 1); if (o.alpha != null) c.globalAlpha = o.alpha;
    if (o.shadow !== false) { c.save(); c.globalAlpha *= 0.3; c.fillStyle = '#000'; c.beginPath(); c.ellipse(0, size * 0.45, size * 0.35, size * 0.1, 0, 0, 7); c.fill(); c.restore(); }
    if (im) { var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, r = iw / ih, w = r >= 1 ? size : size * r, h = r >= 1 ? size / r : size; c.drawImage(im, -w / 2, -h / 2, w, h); }
    else if (emoji) { c.fillStyle = '#000'; c.font = size * 0.85 + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(emoji, 0, size * 0.04); }
    else { c.fillStyle = o.color || '#6cf'; c.beginPath(); c.arc(0, 0, size / 2, 0, 7); c.fill(); }
    if (o.hurt) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(255,60,60,.6)'; c.fillRect(-size / 2, -size / 2, size, size); }
    c.restore();
  };
  // 背景：有圖就鋪滿，沒圖用漸層（colors 兩色），scrollY 可做捲動
  GK.background = function (key, colors, scrollY) {
    need(); var im = GK.img(key);
    if (im) {
      var s = Math.max(GK.W / im.naturalWidth, GK.H / im.naturalHeight), w = im.naturalWidth * s, h = im.naturalHeight * s;
      var x = (GK.W - w) / 2, y = (GK.H - h) / 2;
      if (scrollY) { var oy = ((scrollY % h) + h) % h; ctx.drawImage(im, x, y + oy - h, w, h); ctx.drawImage(im, x, y + oy, w, h); }
      else ctx.drawImage(im, x, y, w, h);
      ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.fillRect(0, 0, GK.W, GK.H);
    } else {
      colors = colors || ['#1b2a6b', '#0b1020'];
      var g = ctx.createLinearGradient(0, 0, 0, GK.H);
      // 顏色寫錯（不是合法的色碼）時 addColorStop 會丟錯、整個畫面變黑：改用預設色
      try { g.addColorStop(0, colors[0]); g.addColorStop(1, colors[1]); }
      catch (e) { g = ctx.createLinearGradient(0, 0, 0, GK.H); g.addColorStop(0, '#1b2a6b'); g.addColorStop(1, '#0b1020'); }
      ctx.fillStyle = g; ctx.fillRect(0, 0, GK.W, GK.H);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      for (var i = 0; i < 40; i++) { var sx = (i * 97.3) % GK.W, sy = ((i * 53.7 + (scrollY || 0) * (0.3 + (i % 3) * 0.2)) % GK.H + GK.H) % GK.H; ctx.fillRect(sx, sy, 2, 2); }
    }
  };

  // ---------- 介面（HTML 疊在上面） ----------
  var layer = null;
  // GK.menu({title, subtitle, lines:[...], buttons:[{text, style:'blue|red|gold|gray', onClick}], bg:'圖片key'})
  GK.menu = function (o) {
    setup(); GK.hideMenu();
    layer = document.createElement('div'); layer.className = 'gk-layer';
    var p = document.createElement('div'); p.className = 'gk-panel';
    if (o.title) { var t = document.createElement('div'); t.className = 'gk-title'; t.textContent = o.title; p.appendChild(t); }
    if (o.subtitle) { var s = document.createElement('div'); s.className = 'gk-sub'; s.textContent = o.subtitle; p.appendChild(s); }
    if (o.lines && o.lines.length) { var l = document.createElement('div'); l.className = 'gk-lines'; l.innerHTML = o.lines.map(function (x) { return String(x).replace(/</g, '&lt;'); }).join('<br>'); p.appendChild(l); }
    (o.buttons || []).forEach(function (b) {
      var el = document.createElement('button'); el.className = 'gk-btn ' + (b.style || ''); el.textContent = b.text;
      el.addEventListener('click', function () { unlockAudio(); GK.sfx('click'); if (b.onClick) b.onClick(); });
      p.appendChild(el);
    });
    layer.appendChild(p);
    if (o.bg && window.ART_DATA && window.ART_DATA[o.bg]) { layer.style.background = 'linear-gradient(rgba(5,8,20,.35),rgba(5,8,20,.75)),url(' + window.ART_DATA[o.bg] + ') center/cover'; }
    document.body.appendChild(layer);
    return layer;
  };
  GK.hideMenu = function () { if (layer && layer.parentNode) layer.parentNode.removeChild(layer); layer = null; };
  // 上方資訊：GK.hud.set('分數', 120)
  GK.hud = {
    set: function (k, v) {
      setup(); var h = document.getElementById('gk-hud'); var id = 'gk-h-' + encodeURIComponent(k).replace(/%/g, '');
      var el = document.getElementById(id); if (!el) { el = document.createElement('div'); el.id = id; el.className = 'gk-chip'; h.appendChild(el); }
      var txt = k + ' ' + v; if (el.textContent !== txt) el.textContent = txt;
    },
    clear: function () { var h = document.getElementById('gk-hud'); if (h) h.innerHTML = ''; }
  };
  GK.toast = function (text, color) {
    var d = document.createElement('div'); d.className = 'gk-toast'; d.textContent = text; if (color) d.style.color = color;
    document.body.appendChild(d); setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1500);
  };

  // ---------- 音效（合成，不用檔案） ----------
  var ac = null;
  function unlockAudio() { try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) {} }
  GK.muted = false;
  function tone(f1, f2, dur, type, vol, delay) {
    if (!ac || GK.muted) return; var t = ac.currentTime + (delay || 0);
    var o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'square';
    o.frequency.setValueAtTime(f1, t); if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol) {
    if (!ac || GK.muted) return; var n = ac.sampleRate * dur, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = vol || 0.25; s.connect(g); g.connect(ac.destination); s.start();
  }
  // 種類：click hit coin jump shoot explode powerup hurt lose win levelup
  GK.sfx = function (type) {
    switch (type) {
      case 'click': tone(800, 1200, 0.06, 'square', 0.08); break;
      case 'hit': tone(300, 80, 0.12, 'square', 0.15); noise(0.06, 0.12); break;
      case 'coin': tone(988, 0, 0.08, 'square', 0.1); tone(1319, 0, 0.18, 'square', 0.1, 0.07); break;
      case 'jump': tone(300, 700, 0.15, 'square', 0.1); break;
      case 'shoot': tone(900, 200, 0.1, 'sawtooth', 0.07); break;
      case 'explode': noise(0.45, 0.35); tone(120, 40, 0.4, 'sine', 0.3); break;
      case 'powerup': [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0, 0.1, 'square', 0.1, i * 0.07); }); break;
      case 'hurt': tone(220, 110, 0.25, 'sawtooth', 0.15); break;
      case 'lose': [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0, 0.22, 'triangle', 0.18, i * 0.18); }); break;
      case 'win': case 'levelup': [523, 659, 784, 659, 784, 1047].forEach(function (f, i) { tone(f, 0, 0.12, 'square', 0.1, i * 0.09); }); break;
      default: tone(600, 300, 0.1, 'square', 0.08);
    }
  };
  // 背景音樂（簡單循環旋律）：GK.music(true/false)
  var musicTimer = null;
  GK.music = function (on) {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } if (!on) return;
    var notes = [262, 330, 392, 330, 294, 349, 440, 349, 262, 330, 392, 523, 494, 392, 330, 294], i = 0;
    musicTimer = setInterval(function () { if (!GK.paused && ac) { tone(notes[i % notes.length], 0, 0.18, 'triangle', 0.05); if (i % 4 === 0) tone(notes[i % notes.length] / 2, 0, 0.3, 'sine', 0.06); } i++; }, 220);
  };

  // ---------- 存檔 ----------
  // 存檔：每個遊戲有自己的名字空間。在 App 裡透過 App 存（關掉再開還在）；用瀏覽器開匯出的檔案時用瀏覽器的存檔
  function saveKey(k) { return 'gk_' + String((window.CFG && window.CFG.gid) || document.title || 'game').slice(0, 60) + '_' + k; }
  function appStore() { try { return window.AndroidGame && typeof window.AndroidGame.save === 'function' && typeof window.AndroidGame.load === 'function' ? window.AndroidGame : null; } catch (e) { return null; } }
  GK.save = function (k, v) { try { var j = JSON.stringify(v), a = appStore(); if (a) a.save(saveKey(k), j); else localStorage.setItem(saveKey(k), j); } catch (e) {} };
  GK.load = function (k, def) { try { var a = appStore(), v = a ? a.load(saveKey(k)) : localStorage.getItem(saveKey(k)); return v == null || v === '' ? def : JSON.parse(v); } catch (e) { return def; } };
  // 最高分：回傳 {best, isNew}
  GK.best = function (score) {
    if (typeof score !== 'number') score = Number(score) || 0; var b = GK.load('best', 0); if (score > b) { GK.save('best', score); return { best: score, isNew: true }; } return { best: b, isNew: false }; };

  // 範本用：把模型填的設定（window.CFG）蓋到預設值上；陣列有給就整個換掉
  var colorProbe = null;
  function isColor(v) {
    if (typeof v !== 'string' || !v) return false;
    try {
      colorProbe = colorProbe || document.createElement('canvas').getContext('2d');
      colorProbe.fillStyle = '#010203'; colorProbe.fillStyle = v;
      if (colorProbe.fillStyle !== '#010203') return true;
      colorProbe.fillStyle = '#040506'; colorProbe.fillStyle = v;
      return colorProbe.fillStyle !== '#040506';
    } catch (e) { return false; }
  }
  GK.isColor = isColor;
  // 設定合併：以範本的預設為準，逐項檢查型別；模型填錯、少填的地方一律用預設（不會因為設定寫壞就整個黑畫面）
  // fixed：這些欄位的陣列長度固定跟預設一樣（例如一定要 4 種塔），多的不要、少的用預設補
  GK.config = function (def, fixed) {
    fixed = fixed || [];
    function merge(d, c, key) {
      if (c == null) return d;
      if (Array.isArray(d)) {
        if (!Array.isArray(c) || !c.length) return d;
        if (!d.length) return c;
        var out = [], n = fixed.indexOf(key) >= 0 ? d.length : Math.min(c.length, 60);
        for (var i = 0; i < n; i++) out.push(merge(d[i < d.length ? i : i % d.length], i < c.length ? c[i] : null));
        return out;
      }
      if (d && typeof d === 'object') {
        if (typeof c !== 'object' || Array.isArray(c)) return d;
        var o = {}; for (var k in d) o[k] = merge(d[k], c[k], k);
        for (var k2 in c) if (!(k2 in o)) o[k2] = c[k2];
        return o;
      }
      if (typeof d === 'number') { var n2 = typeof c === 'number' ? c : (typeof c === 'string' && c.trim() !== '' ? Number(c) : NaN); return isFinite(n2) ? n2 : d; }
      if (typeof d === 'string') {
        // 預設是顏色的欄位：填的不是合法顏色就用預設（不然畫漸層時會出錯、整個畫面變黑）
        if (/^(#|rgb|hsl)/i.test(d)) return isColor(c) ? c : d;
        return (typeof c === 'string' || typeof c === 'number') ? String(c) : d;
      }
      if (typeof d === 'boolean') return typeof c === 'boolean' ? c : (c === 'true' ? true : c === 'false' ? false : d);
      return c;
    }
    try { return merge(def, window.CFG || {}); } catch (e) { return def; }
  };
  // 數字保險：模型填錯時用預設
  GK.num = function (v, d, lo, hi) { v = Number(v); if (!isFinite(v)) v = d; if (lo != null) v = Math.max(lo, v); if (hi != null) v = Math.min(hi, v); return v; };

  document.addEventListener('DOMContentLoaded', setup);
})();
