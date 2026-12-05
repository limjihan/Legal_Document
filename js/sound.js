/*
 * 소리: 타이틀 음악과 법정 배경음, 판사봉 소리, 엔딩 효과음.
 * 음원 파일 없이 Web Audio로 그 자리에서 합성한다. D단조, 72BPM, 8마디(약 27초)를 반복한다.
 *   타이틀: 패드 + 시계 초침 + 심장 박동, 셋째 마디부터 아르페지오, 다섯째 마디부터 베이스, 마지막 두 마디에 긴장을 끌어올리는 현.
 *   법정  : 어둡게 깎은 패드와 작은 초침 소리만 남긴다.
 * 설정(음악 소리 0~100, 소리 켜기·끄기)은 이 브라우저의 localStorage("ld-sound")에 저장된다.
 * 브라우저는 화면을 누르거나 키를 누르기 전에는 소리를 막으므로, 첫 입력 때 unlock()을 부른다.
 */
window.LD_SOUND = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const KEY = 'ld-sound';
  const clampVol = v => { v = Number(v); return Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 70; };
  const DEFAULT = { vol: 70, on: true };
  const pref = Object.assign({}, DEFAULT);
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && typeof d === 'object') { pref.vol = clampVol(d.vol); pref.on = d.on !== false; }
  } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch (e) { /* 무시 */ } };
  const volGain = v => 1.4 * Math.pow(v / 100, 2);

  /* ---------- 악보 ---------- */
  const BPM = 72, STEP = 60 / BPM / 2, BAR = 8;          // 한 칸 = 8분음표
  const PROG = ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Eb', 'A', 'A'];
  const LOOP = PROG.length * BAR;
  const CH = {
    Dm: { bass: 38, pad: [50, 53, 57], arp: [57, 62, 65, 62, 57, 62, 64, 62] },
    Bb: { bass: 34, pad: [50, 53, 58], arp: [58, 62, 65, 62, 58, 62, 65, 62] },
    Gm: { bass: 31, pad: [50, 55, 58], arp: [55, 62, 67, 62, 55, 62, 65, 62] },
    Eb: { bass: 39, pad: [51, 55, 58], arp: [55, 63, 67, 63, 55, 63, 65, 63] },
    A: { bass: 33, pad: [49, 52, 57], arp: [57, 61, 64, 61, 57, 61, 64, 65] }
  };
  const LEVEL = { title: 1, court: 0.65, none: 0 };
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  /* ---------- 소리 길 ---------- */
  function impulse(c, sec, decay) {
    const len = Math.floor(c.sampleRate * sec), buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  function makeGraph(c) {
    const gain = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const g = {};
    g.master = gain(pref.on ? 1 : 0, c.destination);       // 소리 켜기·끄기
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.008; comp.release.value = 0.25;
    comp.connect(g.master);
    g.vol = gain(volGain(pref.vol), comp);                  // 음악 소리
    g.music = gain(0, g.vol);                               // 장면별 크기(타이틀·법정·없음)
    g.dry = gain(1, g.music);
    g.wet = gain(1, g.music);
    g.hall = c.createConvolver();
    g.hall.buffer = impulse(c, 2.8, 3.2);
    g.hall.connect(g.vol);
    g.send = gain(0, g.hall);
    g.wet.connect(g.send);
    g.sting = gain(1, g.vol);                               // 엔딩 효과음
    g.sting.connect(gain(0.45, g.hall));
    g.sfx = gain(0.9, g.master);                            // 판사봉: 음악 소리 설정과 상관없이 일정하게
    g.room = c.createConvolver();
    g.room.buffer = impulse(c, 1.3, 4);
    g.room.connect(g.master);
    g.sfx.connect(gain(0.35, g.room));
    const nb = c.createBuffer(1, c.sampleRate, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    g.noise = nb;
    return g;
  }

  function ramp(p, v, t, tc) {
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
    else { p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); }
    p.setTargetAtTime(v, t, tc);
  }

  /* ---------- 악기 ---------- */
  function amp(c, out, t, a, peak, hold, rel) {
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    if (hold > 0) g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
    g.connect(out);
    return g;
  }

  function pad(c, out, notes, t, dur, o) {
    const a = o.attack || 1, r = o.release || 1.6, hold = Math.max(0, dur - a), end = t + a + hold + r;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 0.5;
    f.frequency.setValueAtTime(o.cutoff * 0.6, t);
    f.frequency.linearRampToValueAtTime(o.cutoff, t + Math.min(dur, 2.5));
    f.frequency.linearRampToValueAtTime(o.cutoff * 0.7, end);
    f.connect(amp(c, out, t, a, o.level, hold, r));
    notes.forEach(m => [-1, 1].forEach(s => {
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = mtof(m);
      osc.detune.value = s * (o.detune || 7);
      osc.connect(f);
      osc.start(t);
      osc.stop(end + 0.05);
    }));
  }

  function thump(c, out, t, peak) {
    const o = c.createOscillator(), h = c.createOscillator(), hg = c.createGain(), v = amp(c, out, t, 0.006, peak, 0, 0.36);
    o.type = 'sine';
    o.frequency.setValueAtTime(78, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    h.type = 'triangle';
    h.frequency.setValueAtTime(156, t);
    h.frequency.exponentialRampToValueAtTime(84, t + 0.18);
    hg.gain.value = 0.22;
    o.connect(v);
    h.connect(hg);
    hg.connect(v);
    [o, h].forEach(x => { x.start(t); x.stop(t + 0.42); });
  }

  function tick(c, g, out, t, freq, peak) {
    const s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = g.noise;
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 6;
    s.connect(f);
    f.connect(amp(c, out, t, 0.001, peak, 0, 0.045));
    s.start(t, Math.random() * 0.8, 0.07);
  }

  function pluck(c, out, m, t, peak) {
    const o = c.createOscillator(), o2 = c.createOscillator(), g2 = c.createGain(), f = c.createBiquadFilter();
    o.type = 'triangle';
    o.frequency.value = mtof(m);
    o2.type = 'sine';
    o2.frequency.value = mtof(m + 12);
    g2.gain.value = 0.3;
    f.type = 'lowpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.7);
    o.connect(f);
    o2.connect(g2);
    g2.connect(f);
    f.connect(amp(c, out, t, 0.004, peak, 0, 1.1));
    [o, o2].forEach(x => { x.start(t); x.stop(t + 1.2); });
  }

  function bass(c, out, m, t, peak) {
    const o = c.createOscillator(), f = c.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.value = mtof(m);
    f.type = 'lowpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(140, t + 0.25);
    o.connect(f);
    f.connect(amp(c, out, t, 0.005, peak, 0, 0.32));
    o.start(t);
    o.stop(t + 0.4);
  }

  /* 마지막 두 마디: 떨리는 현이 차오르고, 끝에서 거꾸로 감은 심벌처럼 소음이 몰려온다 */
  function riser(c, g, out, t, dur) {
    const end = t + dur + 0.2;
    const f = c.createBiquadFilter(), trem = c.createGain(), lfo = c.createOscillator(), depth = c.createGain(), v = c.createGain();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(700, t);
    f.frequency.exponentialRampToValueAtTime(3400, t + dur);
    trem.gain.value = 0.55;
    lfo.frequency.setValueAtTime(5, t);
    lfo.frequency.linearRampToValueAtTime(9, t + dur);
    depth.gain.value = 0.45;
    lfo.connect(depth);
    depth.connect(trem.gain);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(0.05, t + dur);
    v.gain.linearRampToValueAtTime(0.0001, t + dur + 0.12);
    f.connect(trem);
    trem.connect(v);
    v.connect(out);
    [64, 69, 76].forEach(m => {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(m);
      o.detune.value = (Math.random() * 2 - 1) * 9;
      o.connect(f);
      o.start(t);
      o.stop(end);
    });
    lfo.start(t);
    lfo.stop(end);
    const half = t + dur / 2, n = c.createBufferSource(), hp = c.createBiquadFilter(), ng = c.createGain();
    n.buffer = g.noise;
    n.loop = true;
    hp.type = 'highpass';
    hp.frequency.value = 3500;
    ng.gain.setValueAtTime(0.0001, half);
    ng.gain.exponentialRampToValueAtTime(0.06, t + dur);
    ng.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    n.connect(hp);
    hp.connect(ng);
    ng.connect(out);
    n.start(half);
    n.stop(end);
  }

  function knock(c, g, t, s) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(230, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.12);
    o.connect(amp(c, g.sfx, t, 0.002, 0.55 * s, 0, 0.2));
    o.start(t);
    o.stop(t + 0.25);
    [['bandpass', 1300, 1.6, 0.9, 0.09], ['highpass', 4000, 0.7, 0.25, 0.025]].forEach(([type, fq, q, peak, rel]) => {
      const n = c.createBufferSource(), f = c.createBiquadFilter();
      n.buffer = g.noise;
      f.type = type;
      f.frequency.value = fq;
      f.Q.value = q;
      n.connect(f);
      f.connect(amp(c, g.sfx, t, 0.001, peak * s, 0, rel));
      n.start(t, Math.random() * 0.5, 0.15);
    });
  }

  function bell(c, out, m, t, peak) {
    [[0, 1, 2.4], [12, 0.35, 1.6], [19, 0.12, 1]].forEach(([d, l, rel]) => {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = mtof(m + d);
      o.connect(amp(c, out, t, 0.004, peak * l, 0, rel));
      o.start(t);
      o.stop(t + rel + 0.1);
    });
  }

  /* 엔딩마다 다른 마무리 */
  const STINGS = {
    e1(c, g, t) {
      const o = { cutoff: 2600, level: 0.05, attack: 0.25, release: 1.6 };
      pad(c, g.sting, [50, 54, 57, 62], t, 1.2, o);
      pad(c, g.sting, [50, 55, 59, 62], t + 1.15, 1.2, o);
      pad(c, g.sting, [50, 54, 57, 62, 66], t + 2.3, 2.6, Object.assign({}, o, { release: 2.4 }));
      bell(c, g.sting, 74, t + 2.3, 0.08);
      bell(c, g.sting, 78, t + 2.6, 0.06);
      bell(c, g.sting, 81, t + 2.9, 0.06);
    },
    e2(c, g, t) {
      const o = { cutoff: 1600, level: 0.05, attack: 0.5, release: 1.8 };
      pad(c, g.sting, [50, 55, 57, 62], t, 1.6, o);
      pad(c, g.sting, [50, 54, 57, 62], t + 1.5, 2.4, o);
      bell(c, g.sting, 69, t + 1.5, 0.06);
    },
    e3(c, g, t) {
      const o = { cutoff: 1000, level: 0.05, attack: 0.35, release: 1.4 };
      pad(c, g.sting, [50, 53, 57], t, 1.1, o);
      pad(c, g.sting, [46, 50, 53], t + 1.1, 1.1, o);
      pad(c, g.sting, [43, 46, 50], t + 2.2, 1.1, o);
      pad(c, g.sting, [45, 49, 52], t + 3.3, 2.4, Object.assign({}, o, { release: 2.2 }));
      [38, 34, 31, 33].forEach((m, i) => bass(c, g.sting, m + 12, t + i * 1.1, 0.12));
    },
    e4(c, g, t) {
      thump(c, g.sting, t, 0.9);
      pad(c, g.sting, [38, 39, 45], t, 3.6, { cutoff: 520, level: 0.07, attack: 0.9, release: 2.6, detune: 14 });
      pad(c, g.sting, [62, 63], t + 0.8, 2.8, { cutoff: 1400, level: 0.02, attack: 1.4, release: 2 });
      thump(c, g.sting, t + 3.2, 0.6);
    },
    /* 청탁 클리어: 승진의 화음이 한 음 어긋나고, 낮은 울림으로 끝난다 */
    e5(c, g, t) {
      const o = { cutoff: 1800, level: 0.05, attack: 0.3, release: 1.6 };
      pad(c, g.sting, [50, 54, 57, 62], t, 1.1, o);
      pad(c, g.sting, [50, 54, 57, 63], t + 1.1, 1.4, Object.assign({}, o, { cutoff: 1200, detune: 18 }));
      bell(c, g.sting, 75, t + 1.1, 0.05);
      pad(c, g.sting, [38, 44, 50], t + 2.4, 2.6, { cutoff: 600, level: 0.06, attack: 0.8, release: 2.2, detune: 12 });
      thump(c, g.sting, t + 2.4, 0.5);
    },
    /* 휴대전화 벨소리: 두 음을 빠르게 번갈아 두 번 울린다 */
    ring(c, g, t) {
      [0, 0.9].forEach(b => {
        for (let i = 0; i < 10; i++) {
          const at = t + b + i * 0.055, o = c.createOscillator();
          o.type = 'triangle';
          o.frequency.value = mtof(i % 2 ? 83 : 79);
          o.connect(amp(c, g.sting, at, 0.004, 0.045, 0.025, 0.04));
          o.start(at);
          o.stop(at + 0.12);
        }
      });
    }
  };

  /* 8분음표 한 칸 */
  function step(c, g, n, t, m) {
    const bar = Math.floor(n / BAR) % PROG.length, s = n % BAR, ch = CH[PROG[bar]], full = m === 'title';
    if (s === 0) {
      pad(c, g.wet, ch.pad, t, BAR * STEP, full ? { cutoff: 1150, level: 0.055 } : { cutoff: 700, level: 0.05 });
      if (full && bar === 6) riser(c, g, g.wet, t, 2 * BAR * STEP);
    }
    if (s % 2 === 0) tick(c, g, g.wet, t, s % 4 === 0 ? 3000 : 2200, full ? 0.5 : 0.3);
    if (!full) return;
    if (s === 0 || s === 4) {
      const p = s === 0 ? 0.45 : 0.32;
      thump(c, g.dry, t, p);
      thump(c, g.dry, t + 0.23, p * 0.6);
    }
    if (bar >= 2) pluck(c, g.wet, ch.arp[s], t, (s % 4 === 0 ? 0.09 : 0.06) * (0.9 + Math.random() * 0.2));
    if (bar >= 4) bass(c, g.dry, ch.bass + 12, t, s % 4 === 0 ? 0.14 : 0.08);
  }

  /* ---------- 실시간 재생 ---------- */
  let ctx = null, G = null, mode = 'none', timer = 0, nextT = 0, pos = 0;
  const hooks = { beat: null, state: null };
  const running = () => !!ctx && ctx.state === 'running';
  const locked = () => !!AC && pref.on && !running();

  /* playing: 타이틀 음악이 박자를 내보내는 중(화면 흔들림을 맞춘다), locked: 첫 입력을 기다리는 중 */
  function notify() {
    if (hooks.state) hooks.state({ playing: !!timer && mode === 'title', locked: locked() });
  }

  function pump() {
    if (!running()) return;
    if (nextT < ctx.currentTime - 0.05) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.15) {
      step(ctx, G, pos, nextT, mode);
      if (mode === 'title' && pos % 4 === 0 && hooks.beat) {
        const strong = pos % BAR === 0, wait = Math.max(0, (nextT - ctx.currentTime) * 1000);
        setTimeout(() => { if (hooks.beat && mode === 'title') hooks.beat(strong); }, wait);
      }
      nextT += STEP;
      pos = (pos + 1) % LOOP;
    }
  }

  function run() {
    const want = running() && pref.on && pref.vol > 0 && mode !== 'none';
    if (want && !timer) {
      nextT = ctx.currentTime + 0.08;
      timer = setInterval(pump, 30);
      pump();
    } else if (!want && timer) {
      clearInterval(timer);
      timer = 0;
    }
    notify();
  }

  function unlock() {
    if (!AC || !pref.on) return;
    if (!ctx) {
      try { ctx = new AC(); } catch (e) { return; }
      G = makeGraph(ctx);
      ramp(G.music.gain, LEVEL[mode], ctx.currentTime, 0.6);
      ramp(G.send.gain, LEVEL[mode] * 0.5, ctx.currentTime, 0.6);
      ctx.onstatechange = run;
    }
    if (ctx.state !== 'running') {
      const p = ctx.resume();
      if (p && p.then) p.then(run, () => {});
    }
    run();
  }

  function setMode(m) {
    if (!(m in LEVEL) || m === mode) return;
    const was = mode;
    mode = m;
    if (was === 'none') pos = 0;
    if (G) {
      const t = ctx.currentTime, tc = m === 'none' ? 0.25 : 0.6;
      ramp(G.music.gain, LEVEL[m], t, tc);
      ramp(G.send.gain, LEVEL[m] * 0.5, t, tc);
    }
    run();
  }

  function setVol(v) {
    pref.vol = clampVol(v);
    save();
    if (G) ramp(G.vol.gain, volGain(pref.vol), ctx.currentTime, 0.05);
    run();
  }

  function setOn(on) {
    pref.on = !!on;
    save();
    if (G) ramp(G.master.gain, pref.on ? 1 : 0, ctx.currentTime, 0.05);
    if (pref.on) unlock();
    run();
  }

  /* 처음 설정(소리 켜짐, 70%)으로 되돌리고 저장한 설정을 지운다 */
  function reset() {
    setVol(DEFAULT.vol);
    setOn(DEFAULT.on);
    try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ }
  }

  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); }
    else if (pref.on && ctx.state !== 'running') ctx.resume().then(run, () => {});
  });

  function gavel(offsets) {
    if (!running() || !pref.on) return;
    const t = ctx.currentTime + 0.01;
    offsets.forEach((o, i) => knock(ctx, G, t + o, i === offsets.length - 1 ? 1 : 0.8));
  }

  function sting(kind, delay) {
    if (!running() || !pref.on || !STINGS[kind]) return;
    STINGS[kind](ctx, G, ctx.currentTime + (delay || 0.15));
  }

  /* 시험·미리듣기용: 화면에 소리를 내지 않고 몇 초 분량을 만들어 AudioBuffer로 돌려준다.
     what: 'title' | 'court' | 'gavel' | 'e1'~'e5' | 'ring' */
  function render(sec, what, rate) {
    if (!OAC) return Promise.reject(new Error('OfflineAudioContext를 쓸 수 없습니다.'));
    const len = Math.ceil((sec || 27) * (rate || 22050));
    const c = new OAC(2, len, rate || 22050), g = makeGraph(c);
    g.master.gain.value = 1;
    if (what === 'title' || what === 'court') {
      g.music.gain.value = LEVEL[what];
      g.send.gain.value = LEVEL[what] * 0.5;
      for (let i = 0, t = 0.05; t < sec; i++, t += STEP) step(c, g, i % LOOP, t, what);
    } else if (what === 'gavel') {
      [0.37, 0.97, 1.57].forEach((o, i) => knock(c, g, 0.05 + o, i === 2 ? 1 : 0.8));
    } else if (STINGS[what]) {
      STINGS[what](c, g, 0.05);
    }
    return c.startRendering();
  }

  return {
    supported: !!AC,
    settings: () => ({ vol: pref.vol, on: pref.on }),
    locked,
    unlock,
    mode: setMode,
    setVol,
    reset,
    setOn,
    gavel,
    sting,
    render,
    on(name, fn) { if (name in hooks) hooks[name] = fn; }
  };
})();
