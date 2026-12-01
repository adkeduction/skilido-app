(() => {
  'use strict';
  // ---------- settings (URL: ?count=5&hold=2000&to=https://fly.skilido.com&present=1) ----------
  const Q = new URLSearchParams(location.search);
  const RENDER = Q.has('render');
  const COUNT = Math.max(1, Math.min(10, parseInt(Q.get('count') || '5', 10) || 5));
  const HOLD = Math.max(0, parseInt(Q.get('hold') || '2000', 10));
  const TARGET = Q.get('to') || 'https://fly.skilido.com';
  const REDUCED = !RENDER && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const host = TARGET.replace(/^https?:\/\//, '').replace(/\/$/, '');
  document.getElementById('goText').textContent = RENDER ? host : 'Opening ' + host;
  if (RENDER) document.body.classList.add('render');

  // ---------- tiny deterministic tween engine (rAF + performance.now, so recordings are frame-exact) ----------
  const $ = (s, r = document) => r.querySelector(s);
  const now = () => performance.now();
  const ease = {
    out: t => t === 1 ? 1 : 1 - Math.pow(2, -10 * t),                 // expo out: entrances
    outQuart: t => 1 - Math.pow(1 - t, 4),
    inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    in: t => t * t * t,                                                 // exits only
    lin: t => t,
    spring: t => 1 - Math.exp(-6.5 * t) * Math.cos(9.5 * t),           // soft settle, one small overshoot
    back: t => { const c = 1.25; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  };
  let U = innerWidth / 1920;
  addEventListener('resize', () => { U = innerWidth / 1920; sizeCanvas(); });

  const DEF = { x: 0, y: 0, s: 1, sx: 1, r: 0, b: 0, o: 1 };
  function st(el) { return el._s || (el._s = { ...DEF, o: +getComputedStyle(el).opacity }); }
  function paint(el) {
    const s = el._s;
    el.style.transform = `translate(${s.x}%,${s.y}%) rotate(${s.r}deg) scale(${s.s * s.sx},${s.s})`;
    el.style.opacity = s.o;
    el.style.filter = s.b > .05 ? `blur(${(s.b * U).toFixed(2)}px)` : 'none';
  }
  function set(el, props) { Object.assign(st(el), props); paint(el); }

  let tweens = [], calls = [];
  function to(el, props, d, at, e = ease.out) { tweens.push({ el, props, d: REDUCED ? Math.min(d, 260) : d, at, e, from: null }); }
  function fn(at, d, cb, e = ease.lin) { tweens.push({ cb, d, at, e }); }
  function call(at, cb) { calls.push({ at, cb }); }
  function clearAll() { tweens = []; calls = []; }

  function tick() { step(); requestAnimationFrame(tick); }
  function step() {
    const t = now();
    for (let i = calls.length - 1; i >= 0; i--) if (t >= calls[i].at) { const c = calls[i]; calls.splice(i, 1); c.cb(); }
    for (let i = tweens.length - 1; i >= 0; i--) {
      const w = tweens[i];
      if (t < w.at) continue;
      const p = Math.min(1, (t - w.at) / Math.max(1, w.d)), k = w.e(p);
      if (w.cb) w.cb(k, p);
      else {
        const s = st(w.el);
        if (!w.from) { w.from = {}; for (const key in w.props) w.from[key] = s[key]; }
        for (const key in w.props) s[key] = w.from[key] + (w.props[key] - w.from[key]) * k;
        paint(w.el);
      }
      if (p >= 1) tweens.splice(i, 1);
    }
    fx.step(t);
  }

  // ---------- particles (warm sparks from the wing at lift-off) ----------
  const cv = $('#fx'), cx = cv.getContext('2d');
  let DPR = 1;
  function sizeCanvas() { DPR = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * DPR; cv.height = innerHeight * DPR; }
  sizeCanvas();
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // seeded → same video every time
  const fx = {
    ps: [], last: 0,
    burst(x, y, n, t) {
      const cols = ['#ffd21a', '#ffb000', '#ff8a00', '#ffc84a', '#ff9d2e'];
      for (let i = 0; i < n; i++) {
        const a = (-Math.PI * .95) + rnd() * Math.PI * 1.25;  // mostly up and right
        const sp = (.25 + rnd() * .95) * innerWidth / 1920;
        this.ps.push({ x, y, vx: Math.cos(a) * sp * 1.35, vy: Math.sin(a) * sp, born: t + rnd() * 120, life: 1100 + rnd() * 1500,
          size: (1.4 + rnd() * 3.4) * innerWidth / 1920, c: cols[(rnd() * cols.length) | 0], streak: rnd() < .45 });
      }
    },
    step(t) {
      const dt = this.last ? Math.min(48, t - this.last) : 16; this.last = t;
      cx.clearRect(0, 0, cv.width, cv.height);
      if (!this.ps.length) return;
      cx.save(); cx.scale(DPR, DPR);
      for (let i = this.ps.length - 1; i >= 0; i--) {
        const p = this.ps[i];
        if (t < p.born) continue;
        const age = (t - p.born) / p.life;
        if (age >= 1) { this.ps.splice(i, 1); continue; }
        p.vx *= Math.pow(.9985, dt); p.vy = p.vy * Math.pow(.9985, dt) - .00018 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const a = age < .12 ? age / .12 : 1 - (age - .12) / .88;
        cx.globalAlpha = Math.max(0, a) * .9;
        cx.fillStyle = cx.strokeStyle = p.c;
        if (p.streak) {
          cx.lineWidth = p.size * .7; cx.lineCap = 'round'; cx.beginPath();
          cx.moveTo(p.x, p.y); cx.lineTo(p.x - p.vx * 26, p.y - p.vy * 26); cx.stroke();
        } else { cx.beginPath(); cx.arc(p.x, p.y, p.size * (1 - age * .5), 0, Math.PI * 2); cx.fill(); }
      }
      cx.restore();
    }
  };

  // ---------- sound (synthesised, no files; same code renders the video soundtrack) ----------
  const SFX = {
    noise(ctx) { if (ctx._nb) return ctx._nb; const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); let s = 3; for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; } return (ctx._nb = b); },
    env(ctx, g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); },
    tick(ctx, out, t, last) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(last ? 1320 : 990, t);
      this.env(ctx, g, t, .004, .22, .22); o.connect(g).connect(out); o.start(t); o.stop(t + .3);
      const k = ctx.createOscillator(), kg = ctx.createGain();
      k.type = 'sine'; k.frequency.setValueAtTime(150, t); k.frequency.exponentialRampToValueAtTime(48, t + .2);
      this.env(ctx, kg, t, .003, .55, .28); k.connect(kg).connect(out); k.start(t); k.stop(t + .35);
    },
    whoosh(ctx, out, t, dur = 1.1, peak = .32) {
      const n = ctx.createBufferSource(); n.buffer = this.noise(ctx);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
      f.frequency.setValueAtTime(320, t); f.frequency.exponentialRampToValueAtTime(3600, t + dur * .8);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * .55); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + dur + .05);
    },
    chime(ctx, out, t, peak = .11) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((fq, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = fq;
        this.env(ctx, g, t + i * .045, .015, peak * (1 - i * .12), 2.6); o.connect(g).connect(out); o.start(t + i * .045); o.stop(t + 3);
      });
      const sub = ctx.createOscillator(), sg = ctx.createGain(); sub.type = 'sine'; sub.frequency.setValueAtTime(65.4, t);
      this.env(ctx, sg, t, .06, .32, 1.8); sub.connect(sg).connect(out); sub.start(t); sub.stop(t + 2.2);
    },
    riser(ctx, out, t, dur) {
      const n = ctx.createBufferSource(); n.buffer = this.noise(ctx); n.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
      f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(2600, t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.09, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + .08);
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + dur + .1);
      const o = ctx.createOscillator(), og = ctx.createGain(), lp = ctx.createBiquadFilter(); o.type = 'sawtooth'; lp.type = 'lowpass'; lp.frequency.value = 900;
      o.frequency.setValueAtTime(98, t); o.frequency.exponentialRampToValueAtTime(196, t + dur);
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(.035, t + dur); og.gain.exponentialRampToValueAtTime(0.0001, t + dur + .06);
      o.connect(lp).connect(og).connect(out); o.start(t); o.stop(t + dur + .1);
    },
    pop(ctx, out, t) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(880, t + .09);
      this.env(ctx, g, t, .005, .14, .25); o.connect(g).connect(out); o.start(t); o.stop(t + .32);
    }
  };
  let actx = null, master = null, soundOn = true;
  function audio() {
    if (!soundOn || RENDER) return null;
    if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; actx = new AC(); master = actx.createGain(); master.gain.value = .9; master.connect(actx.destination); }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  const play = (name, ...a) => { const c = audio(); if (c) SFX[name](c, master, c.currentTime + .01, ...a); };

  // ---------- elements ----------
  const sk = {}; document.querySelectorAll('#sk .p').forEach(e => sk[e.dataset.k] = e);
  const fl = {}; document.querySelectorAll('#fly .p').forEach(e => fl[e.dataset.k] = e);
  const ring = $('#ring'), prog = $('#prog'), numA = $('#numA'), numB = $('#numB'), cdLabel = $('#cdLabel');
  const glow = $('#glow'), hint = $('#hint'), byline = $('#byline'), go = $('#go'), goBar = $('#goBar'), veil = $('#veil');
  const C = 289.03;
  const ticksG = $('#ticks');
  function buildTicks() {
    ticksG.innerHTML = '';
    for (let i = 0; i < 60; i++) {
      const a = i / 60 * Math.PI * 2, r1 = 49.2, r2 = i % 5 ? 50.2 : 51;
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('x1', 50 + Math.sin(a) * r1); l.setAttribute('y1', 50 - Math.cos(a) * r1);
      l.setAttribute('x2', 50 + Math.sin(a) * r2); l.setAttribute('y2', 50 - Math.cos(a) * r2);
      ticksG.appendChild(l);
    }
  }
  buildTicks();

  // ---------- states ----------
  let phase = 'idle', T0 = 0;
  const SK_ORDER = ['S', 'K', 'i1', 'l', 'i2', 'd', 'o'];

  function resetScene() {
    clearAll(); fx.ps = [];
    Object.values(sk).forEach(e => set(e, { ...DEF, o: 0 }));
    Object.values(fl).forEach(e => set(e, { ...DEF, o: 0 }));
    [ring, numA, numB, cdLabel, glow, hint, byline, go, veil].forEach(e => set(e, { ...DEF, o: 0 }));
    prog.setAttribute('stroke-dashoffset', C);
    goBar.style.transform = 'scaleX(0)';
    hint.classList.remove('breathe');
    document.body.classList.remove('running');
  }

  function intro(t) {
    phase = 'intro';
    set(sk.S, { y: 55, o: 0, b: 10 }); to(sk.S, { y: 0, o: 1, b: 0 }, 950, t + 120);
    set(sk.K, { s: .35, r: -28, o: 0, b: 6 }); to(sk.K, { s: 1, r: 0, b: 0 }, 1150, t + 260, ease.back); to(sk.K, { o: 1 }, 400, t + 260);
    ['i1', 'l', 'i2', 'd', 'o'].forEach((k, i) => { set(sk[k], { y: 55, o: 0, b: 10 }); to(sk[k], { y: 0, o: 1, b: 0 }, 950, t + 340 + i * 70); });
    set(sk.sun, { y: -150, o: 0, s: .6 }); to(sk.sun, { y: 0, s: 1 }, 1200, t + 720, ease.spring); to(sk.sun, { o: 1 }, 260, t + 720);
    set(sk.plane, { x: -9, y: 9, r: -14, s: .3, o: 0 }); to(sk.plane, { x: 0, y: 0, r: 0, s: 1 }, 1000, t + 1080, ease.out); to(sk.plane, { o: 1 }, 300, t + 1080);
    if (!RENDER) {
      set(hint, { y: 30, o: 0 }); to(hint, { y: 0, o: 1 }, 800, t + 1900);
      call(t + 2700, () => phase === 'intro' && hint.classList.add('breathe'));
    }
    to(glow, { o: .45 }, 1600, t + 600, ease.inOut);
    call(t + 1800, () => { if (phase === 'intro') phase = 'ready'; });
  }

  function launch() {
    if (phase !== 'intro' && phase !== 'ready') return;
    phase = 'countdown';
    document.body.classList.add('running');
    hint.classList.remove('breathe');
    const t = now();
    tweens = tweens.filter(w => !w.el || !Object.values(sk).includes(w.el)); // let intro finish instantly if skipped
    Object.values(sk).forEach(e => set(e, { x: 0, y: 0, r: 0, s: 1, b: 0, o: 1 }));
    to(hint, { o: 0, y: 20 }, 300, t, ease.inOut);
    play('whoosh', .7, .16);

    // Skilido lifts away, letter by letter
    [...SK_ORDER, 'sun', 'plane'].forEach((k, i) => to(sk[k], { y: -26, o: 0, b: 12, s: .97 }, 560, t + i * 32, ease.in));
    to(glow, { o: .3 }, 600, t, ease.inOut);

    // byline + countdown ring
    set(byline, { y: 40 }); to(byline, { y: 0, o: 1 }, 900, t + 520);
    set(ring, { s: .82, o: 0, r: -30 }); to(ring, { s: 1, o: 1, r: 0 }, 1000, t + 420);
    set(cdLabel, { y: 60 }); to(cdLabel, { y: 0, o: 1 }, 800, t + 620);

    const start = t + 650;
    const ac = audio(); if (ac) SFX.riser(ac, master, ac.currentTime + .66, COUNT);
    fn(start, COUNT * 1000, k => prog.setAttribute('stroke-dashoffset', (C * (1 - k)).toFixed(2)));
    for (let i = 0; i < COUNT; i++) {
      const n = COUNT - i, at = start + i * 1000, el = i % 2 ? numB : numA, prev = i % 2 ? numA : numB;
      call(at, () => {
        el.textContent = n;
        set(el, { s: .55, b: 16, o: 0, y: 6 });
        play('tick', n === 1);
      });
      to(el, { s: 1, b: 0, o: 1, y: 0 }, 720, at, ease.out);
      if (i > 0) to(prev, { s: 1.38, b: 18, o: 0, y: -4 }, 520, at, ease.out);
      // heartbeat on the warm glow each second
      to(glow, { o: .48, s: 1.04 }, 180, at, ease.out); to(glow, { o: .3, s: 1 }, 700, at + 200, ease.inOut);
    }
    T0 = start + COUNT * 1000;
    call(T0, reveal);
  }

  function reveal() {
    phase = 'reveal';
    const t = T0, last = COUNT % 2 ? numA : numB;
    play('chime'); play('whoosh', 1.2, .3);
    to(last, { s: 1.7, b: 22, o: 0 }, 520, t, ease.out);
    to(cdLabel, { o: 0, y: -40 }, 400, t, ease.in);
    to(ring, { s: 2.3, o: 0, b: 6 }, 900, t, ease.out);
    set(glow, { s: .6 }); to(glow, { o: 1, s: 1.2 }, 450, t, ease.out); to(glow, { o: .5, s: 1 }, 1600, t + 460, ease.inOut);
    to(byline, { o: .9 }, 400, t);

    // FLY assembles: wing sweeps in, word wipes after it, tagline settles
    set(fl.wing, { x: -16, y: 8, r: -22, s: .62, b: 18, o: 0 });
    to(fl.wing, { x: 0, y: 0, r: 0, s: 1, b: 0 }, 1250, t + 90, ease.out); to(fl.wing, { o: 1 }, 360, t + 90);
    set(fl.word, { x: 5, s: .96, b: 12, o: 0 });
    to(fl.word, { x: 0, s: 1, b: 0 }, 1100, t + 300, ease.out); to(fl.word, { o: 1 }, 420, t + 300);
    set(fl.tag, { y: 26, b: 10, o: 0 }); to(fl.tag, { y: 0, b: 0, o: 1 }, 900, t + 780);
    set(fl.lineL, { sx: 0, o: 0 }); to(fl.lineL, { sx: 1, o: 1 }, 800, t + 980);
    set(fl.lineR, { sx: 0, o: 0 }); to(fl.lineR, { sx: 1, o: 1 }, 800, t + 980);

    // sparks fly off the wing tip
    call(t + 160, () => {
      const r = $('#fly').getBoundingClientRect();
      fx.burst(r.left + r.width * .40, r.top + r.height * .36, REDUCED ? 0 : 70, now());
      fx.burst(r.left + r.width * .46, r.top + r.height * .12, REDUCED ? 0 : 30, now());
    });

    const settled = t + 1700;
    set(go, { y: 40 }); to(go, { y: 0, o: 1 }, 800, settled - 200);
    if (RENDER) {
      call(settled + HOLD + 1200, () => { to(veil, { o: 1 }, 700, now(), ease.inOut); call(now() + 720, () => { phase = 'done'; window.__done = true; }); });
      return;
    }
    fn(settled, HOLD, k => goBar.style.transform = `scaleX(${k})`, ease.inOut);
    call(settled + HOLD, leave);
  }

  function leave() {
    phase = 'leaving';
    const t = now();
    play('whoosh', .8, .14);
    Object.values(fl).forEach((e, i) => to(e, { s: 1.08, b: 10, o: 0 }, 700, t + i * 20, ease.in));
    to(go, { o: 0 }, 300, t, ease.in); to(byline, { o: 0 }, 300, t, ease.in);
    to(veil, { o: 1 }, 650, t + 150, ease.inOut);
    call(t + 820, () => { location.assign(TARGET); });
  }

  function replay() {
    resetScene();
    phase = 'idle';
    intro(now() + 60);
  }

  // ---------- presentation mode ----------
  const presentBtn = $('#presentBtn'), soundBtn = $('#soundBtn');
  async function present() {
    document.body.classList.add('presenting');
    try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (e) {}
    audio(); // unlock audio on this gesture so the first tick plays
    presentBtn.blur();
    if (phase === 'ready' || phase === 'intro' || phase === 'idle') replay();
    idleCursor();
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) document.body.classList.remove('presenting', 'idle-cursor'); });
  let cursorTimer = 0;
  function idleCursor() {
    document.body.classList.remove('idle-cursor');
    clearTimeout(cursorTimer);
    if (document.body.classList.contains('presenting')) cursorTimer = setTimeout(() => document.body.classList.add('idle-cursor'), 1400);
  }
  addEventListener('mousemove', idleCursor, { passive: true });
  presentBtn.addEventListener('click', e => { e.stopPropagation(); present(); });
  soundBtn.addEventListener('click', e => { e.stopPropagation(); toggleSound(); });
  function toggleSound() { soundOn = !soundOn; soundBtn.setAttribute('aria-pressed', String(soundOn)); if (!soundOn && actx) actx.suspend(); }

  addEventListener('keydown', e => {
    if (RENDER || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (k === 'Enter' || k === ' ' || k === 'ArrowRight' || k === 'PageDown') { e.preventDefault(); launch(); }  // Space/Enter, or a slide clicker
    else if (k === 'p' || k === 'P' || k === 'f' || k === 'F') { e.preventDefault(); present(); }
    else if (k === 'm' || k === 'M') toggleSound();
    else if ((k === 'r' || k === 'R') && phase !== 'leaving') replay();
  });
  $('#stage').addEventListener('click', e => { if (!e.target.closest('.chrome') && document.body.classList.contains('presenting')) launch(); });

  // ---------- recording hooks (used by record.mjs) ----------
  window.__launch = launch;
  window.__step = step;
  window.__timeline = () => ({ COUNT, HOLD });
  window.__soundtrack = async (cues, seconds) => {
    const sr = 48000, ctx = new OfflineAudioContext(2, Math.ceil(sr * seconds), sr);
    const out = ctx.createGain(); out.gain.value = .9; out.connect(ctx.destination);
    for (const c of cues) SFX[c.name](ctx, out, c.t, ...(c.args || []));
    const buf = await ctx.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1), n = L.length;
    const dv = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o, s) => [...s].forEach((ch, i) => dv.setUint8(o + i, ch.charCodeAt(0)));
    w(0, 'RIFF'); dv.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 4, true);
    for (let i = 0, o = 44; i < n; i++, o += 4) { dv.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true); dv.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
    let bin = ''; const u8 = new Uint8Array(dv.buffer); for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
    return btoa(bin);
  };

  // ---------- boot: wait for artwork + font so nothing pops in half-loaded ----------
  resetScene();
  requestAnimationFrame(tick);
  const imgs = [...document.images];
  Promise.all([document.fonts.ready, ...imgs.map(i => i.decode ? i.decode().catch(() => {}) : Promise.resolve())]).then(() => {
    window.__ready = true;
    if (RENDER) return; // recorder drives the clock and calls __begin
    intro(now() + 150);
    if (Q.has('present')) document.body.classList.add('presenting');
  });
  window.__begin = (autoAt) => { intro(now()); call(now() + autoAt, launch); };
})();
