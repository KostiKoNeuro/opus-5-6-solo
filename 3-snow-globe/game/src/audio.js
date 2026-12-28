// Everything you hear is synthesised: a wind-up music box, squeaky hats, glass, slosh and a cat.
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12),
  R = (a, b) => a + Math.random() * (b - a);
// public-domain carols: [midi, beats], chords as [root, third, fifth] per bar
const T = {
  jingle: {
    bpm: 176,
    bar: 4,
    m: '76,1 76,1 76,2 76,1 76,1 76,2 76,1 79,1 72,1.5 74,.5 76,4 77,1 77,1 77,1.5 77,.5 77,1 76,1 76,1.5 76,.5 76,1 74,1 74,1 76,1 74,2 79,2 76,1 76,1 76,2 76,1 76,1 76,2 76,1 79,1 72,1.5 74,.5 76,4 77,1 77,1 77,1.5 77,.5 77,1 76,1 76,1.5 76,.5 79,1 79,1 77,1 74,1 72,4',
    c: 'C C C C F C D G C C C C F C G C',
  },
  silent: {
    bpm: 104,
    bar: 3,
    m: '79,1.5 81,.5 79,1 76,3 79,1.5 81,.5 79,1 76,3 86,2 86,1 83,3 84,2 84,1 79,3 81,2 81,1 84,1.5 83,.5 81,1 79,1.5 81,.5 79,1 76,3 81,2 81,1 84,1.5 83,.5 81,1 79,1.5 81,.5 79,1 76,3 86,2 86,1 89,1.5 86,.5 83,1 84,3 88,3 84,1 79,1 76,1 79,1.5 77,.5 74,1 72,6',
    c: 'C C C C G G C C F F C C F F C C G G C C C G C C',
  },
  bells: {
    bpm: 168,
    bar: 3,
    m: '82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 86,1 84,.5 86,.5 82,1 86,1 84,.5 86,.5 82,1 86,1 84,.5 86,.5 82,1 86,1 84,.5 86,.5 82,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 82,1 81,.5 82,.5 79,1 79,3',
    c: 'g g E E g g E E B B E E g g D g',
  },
  deck: {
    bpm: 160,
    bar: 4,
    m: '79,1.5 77,.5 76,1 74,1 72,1 74,1 76,1 72,1 74,.5 76,.5 77,.5 74,.5 76,1.5 74,.5 72,1 71,1 72,2 79,1.5 77,.5 76,1 74,1 72,1 74,1 76,1 72,1 74,.5 76,.5 77,.5 74,.5 76,1.5 74,.5 72,1 71,1 72,2 74,1.5 76,.5 77,1 74,1 76,1.5 77,.5 79,1 74,1 76,.5 78,.5 79,1 81,.5 83,.5 84,1 83,1 81,1 79,2 79,1.5 77,.5 76,1 74,1 72,1 74,1 76,1 72,1 81,.5 81,.5 81,.5 81,.5 79,1.5 77,.5 76,1 74,1 72,2',
    c: 'C C G C C C G C G C C G C C F C',
  },
  wish: {
    bpm: 168,
    bar: 3,
    m: '72,1 72,.5 74,.5 72,.5 71,.5 69,1 69,1 69,1 74,1 74,.5 76,.5 74,.5 72,.5 71,1 67,1 67,1 76,1 76,.5 77,.5 76,.5 74,.5 72,1 69,1 67,.5 67,.5 69,1 74,1 71,1 72,3',
    c: 'C F D G E a F C',
  },
};
const CH = { C: [48, 52, 55], F: [53, 57, 60], G: [55, 59, 62], D: [50, 54, 57], E: [51, 55, 58], g: [55, 58, 62], B: [58, 62, 65], a: [57, 60, 64] };
for (const k in T) ((T[k].n = T[k].m.split(' ').map((s) => s.split(',').map(Number))), (T[k].ch = T[k].c.split(' ')));

export class Audio {
  constructor() {
    this.on = true;
    this.ready = false;
    this.order = ['jingle', 'silent', 'bells', 'wish', 'deck'];
    this.tune = 0;
    this.E = 0;
    this.wind = 1;
    this.last = {};
    // noise and a small-room echo, cooked at load so the first grab doesn't stutter
    const n = 48000 * 2.2;
    this.echo = [0, 1].map(() => {
      let lp = 0;
      return Float32Array.from({ length: n }, (_, i) => (lp += (Math.random() * 2 - 1 - lp) * 0.45) * Math.pow(1 - i / n, 3.2));
    });
    this.grain = Float32Array.from({ length: 96000 }, () => Math.random() * 2 - 1);
  }
  init() {
    if (this.ready) {
      this.ctx.resume();
      return;
    }
    const c = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.ready = true;
    this.master = c.createGain();
    this.master.gain.value = this.on ? 0.8 : 0;
    const cp = c.createDynamicsCompressor();
    cp.threshold.value = -16;
    cp.ratio.value = 5;
    this.master.connect(cp);
    cp.connect(c.destination);
    this.out = cp;
    const ir = c.createBuffer(2, this.echo[0].length, c.sampleRate);
    this.echo.forEach((d, ch) => ir.copyToChannel(d, ch));
    this.rev = c.createConvolver();
    this.rev.buffer = ir;
    const rg = c.createGain();
    rg.gain.value = 0.55;
    this.rev.connect(rg);
    rg.connect(this.master);
    this.dry = c.createGain();
    this.dry.connect(this.master);
    this.wet = c.createGain();
    this.wet.gain.value = 0.5;
    this.wet.connect(this.rev);
    this.mus = c.createGain();
    this.mus.gain.value = 0.72;
    this.mus.connect(this.dry);
    this.mus.connect(this.wet);
    // voices live behind glass, slightly muffled
    this.vox = c.createBiquadFilter();
    this.vox.type = 'lowpass';
    this.vox.frequency.value = 5200;
    const vg = c.createGain();
    vg.gain.value = 0.6;
    this.vox.connect(vg);
    vg.connect(this.dry);
    vg.connect(this.wet);
    const nb = (this.nb = c.createBuffer(1, this.grain.length, c.sampleRate));
    nb.copyToChannel(this.grain, 0);
    const loop = (type, f, q) => {
      const s = c.createBufferSource();
      s.buffer = nb;
      s.loop = true;
      const fl = c.createBiquadFilter();
      fl.type = type;
      fl.frequency.value = f;
      fl.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      s.connect(fl);
      fl.connect(g);
      g.connect(this.dry);
      s.start(0, Math.random());
      return { g, fl };
    };
    this.slosh = loop('bandpass', 420, 0.9);
    this.hiss = loop('highpass', 5200, 0.4);
    this.fire = loop('lowpass', 420, 0.3);
    this.purrN = loop('lowpass', 210, 1.2);
    const am = c.createOscillator(),
      ag = c.createGain();
    am.frequency.value = 24;
    ag.gain.value = 0;
    am.connect(ag);
    ag.connect(this.purrN.g.gain);
    am.start();
    this.purrA = ag;
    this.next = c.currentTime + 0.15;
    this.beat = 0;
    this.idx = 0;
    this.nt = 0;
  }
  toggle() {
    this.on = !this.on;
    if (this.ready) this.master.gain.setTargetAtTime(this.on ? 0.8 : 0, this.ctx.currentTime, 0.03);
    return this.on;
  }
  newTune() {
    this.tune = (this.tune + 1) % this.order.length;
    this.idx = 0;
    this.bpos = 0;
  }
  pluck(f, t, v, det = 0) {
    const c = this.ctx;
    for (const [m, a, d] of [
      [1, 1, 1.5],
      [2.003, 0.32, 0.7],
      [4.1, 0.14, 0.22],
      [6.7, 0.06, 0.09],
    ]) {
      const o = c.createOscillator(),
        g = c.createGain();
      o.frequency.value = f * m;
      o.detune.value = det;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v * a, t + 0.003);
      g.gain.exponentialRampToValueAtTime(1e-4, t + d);
      o.connect(g);
      g.connect(this.mus);
      o.start(t);
      o.stop(t + d + 0.02);
    }
  }
  /** called every frame */
  update(dt, E, swirl, held) {
    if (!this.ready) return;
    const c = this.ctx,
      now = c.currentTime;
    this.E = E;
    const tgt = E > 0.28 ? 0 : 1;
    this.wind += (tgt - this.wind) * (1 - Math.exp(-(tgt ? 0.55 : 5) * dt));
    this.slosh.g.gain.setTargetAtTime(Math.min(0.32, E * 0.2 + swirl * 0.035), now, 0.06);
    this.slosh.fl.frequency.setTargetAtTime(300 + E * 500 + swirl * 90, now, 0.08);
    this.hiss.g.gain.setTargetAtTime(E * 0.022, now, 0.1);
    this.fire.g.gain.setTargetAtTime(0, now, 0.1);
    if (this.next < now) this.next = now + 0.02;
    while (this.next < now + 0.1) {
      // music box on a spring: shaking makes it stumble, then it winds back up
      const tn = T[this.order[this.tune]],
        sp = Math.max(0.08, this.wind),
        q = 60 / tn.bpm / 2 / sp;
      const n = tn.n[this.idx];
      this.bpos = this.bpos || 0;
      if (this.wind > 0.12) {
        const det = (1 - this.wind) * R(-160, 60) - (1 - this.wind) * 120;
        if (n && this.nt <= 1e-6) {
          this.pluck(mtof(n[0]), this.next, 0.2 * (0.4 + 0.6 * this.wind), det);
          this.nt = n[1];
          this.idx++;
        }
        const bar = Math.floor(this.bpos / tn.bar),
          inb = this.bpos % tn.bar,
          ch = CH[tn.ch[bar % tn.ch.length]];
        if (ch) {
          if (inb === 0) this.pluck(mtof(ch[0] + 12), this.next, 0.085, det);
          else if (inb % 1 === 0) this.pluck(mtof(ch[1 + (inb & 1)] + 12), this.next, 0.05, det);
        }
        this.nt -= 0.5;
        this.bpos += 0.5;
        if (this.idx >= tn.n.length && this.nt <= 1e-6) {
          this.idx = 0;
          this.bpos = 0;
          this.nt = 0;
          this.next += q * 4;
        }
      }
      this.next += q;
    }
  }
  lim(k, gap) {
    const n = this.ctx.currentTime;
    if ((this.last[k] || 0) > n - gap) return true;
    this.last[k] = n;
    return false;
  }
  tone(type, f0, f1, t, d, v, dst = this.vox, vib = 0, vf = 24) {
    const c = this.ctx,
      o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    if (vib) {
      const l = c.createOscillator(),
        lg = c.createGain();
      l.frequency.value = vf;
      lg.gain.value = f0 * vib;
      l.connect(lg);
      lg.connect(o.frequency);
      l.start(t);
      l.stop(t + d + 0.05);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + Math.min(0.015, d * 0.2));
    g.gain.setValueAtTime(v, t + d * 0.55);
    g.gain.exponentialRampToValueAtTime(1e-4, t + d);
    o.connect(g);
    g.connect(dst);
    o.start(t);
    o.stop(t + d + 0.03);
  }
  noise(type, f0, f1, q, d, v, t = 0, dst = this.dry) {
    const c = this.ctx,
      n = c.currentTime + t,
      s = c.createBufferSource(),
      fl = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.nb;
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, n);
    fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), n + d);
    g.gain.setValueAtTime(v, n);
    g.gain.exponentialRampToValueAtTime(1e-4, n + d);
    s.connect(fl);
    fl.connect(g);
    g.connect(dst);
    g.connect(this.wet);
    s.start(n, Math.random());
    s.stop(n + d + 0.02);
  }
  voice(kind, size, p) {
    if (!this.ready || !this.on || this.lim('v', 0.035)) return;
    const t = this.ctx.currentTime,
      f = (560 + (1.15 - size) * 760) * (1 + (p - 0.5) * 0.5),
      v = 0.085;
    if (kind === 'gasp') this.tone('triangle', f * 1.1, f * 1.9, t, 0.13, v);
    else if (kind === 'eek') this.tone('triangle', f * 1.7, f * 2.3, t, 0.24, v * 0.95, this.vox, 0.05, 30);
    else if (kind === 'scream') this.tone('triangle', f * 2.3, f * 1.35, t, R(0.4, 0.8), v * 0.8, this.vox, 0.06, 17);
    else if (kind === 'whee') {
      this.tone('sine', f * 1.3, f * 2.4, t, 0.28, v);
      this.tone('sine', f * 2.4, f * 1.1, t + 0.26, 0.5, v, this.vox, 0.03, 9);
    } else if (kind === 'yay') {
      this.tone('triangle', f * 1.2, f * 1.3, t, 0.1, v);
      this.tone('triangle', f * 1.65, f * 1.85, t + 0.11, 0.24, v, this.vox, 0.02, 14);
    } else if (kind === 'ooh') this.tone('sine', f * 1.0, f * 1.35, t, 0.32, v);
    else if (kind === 'chat') for (let i = 0; i < 3; i++) this.tone('triangle', f * R(0.9, 1.5), f * R(0.9, 1.5), t + i * 0.085, 0.07, v * 0.55);
  }
  pop(v = 0.5, k = 1) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.tone('sine', 240 * k, 980 * k, t, 0.09, v * 0.55, this.dry);
    this.noise('bandpass', 1800 * k, 600, 1.2, 0.07, v * 0.25);
  }
  puff(v = 0.2) {
    if (!this.ready || this.lim('p', 0.05)) return;
    this.noise('lowpass', 1500, 260, 0.5, 0.22, v);
  }
  tick(v = 0.1) {
    if (!this.ready || this.lim('t', 0.03)) return;
    const f = R(2600, 5200);
    this.tone('sine', f, f * 0.99, this.ctx.currentTime, 0.1, v * 0.5, this.dry);
  }
  knock(v = 0.2) {
    if (!this.ready || this.lim('k', 0.045)) return;
    this.tone('sine', R(330, 520), 170, this.ctx.currentTime, 0.07, v * 0.5, this.dry);
    this.noise('bandpass', R(900, 1900), 500, 2, 0.05, v * 0.4);
  }
  tap() {
    if (!this.ready || this.lim('tp', 0.05)) return;
    const t = this.ctx.currentTime;
    this.tone('sine', R(1500, 1750), 1250, t, 0.05, 0.05, this.dry);
    this.tone('sine', R(3300, 3700), 3300, t, 0.09, 0.014, this.dry);
    this.noise('bandpass', 2400, 1500, 3, 0.03, 0.05);
  }
  thunk(v = 1) {
    if (!this.ready || this.lim('th', 0.08)) return;
    const t = this.ctx.currentTime;
    v = Math.min(1, v);
    this.tone('sine', 128, 46, t, 0.24, v * 0.62, this.dry);
    this.tone('triangle', 310, 150, t, 0.08, v * 0.28, this.dry);
    this.noise('lowpass', 1300, 180, 0.6, 0.13, v * 0.5);
    for (let i = 0; i < 3; i++) this.tone('sine', R(1900, 3900), R(1900, 3900), t + i * 0.018, 0.28, v * 0.035, this.dry);
  }
  jingle(v) {
    if (!this.ready || this.lim('j', 0.055)) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const f = [2093, 2637, 3136, 3520, 4186, 5274][(Math.random() * 6) | 0] * R(0.99, 1.01);
      this.tone('sine', f, f, t + i * 0.02, 0.22, v * 0.05, this.dry);
    }
    this.noise('highpass', 7000, 6000, 0.5, 0.06, v * 0.06);
  }
  steal() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.tone('sine', 300, 1500, t, 0.2, 0.16, this.dry);
    this.noise('bandpass', 500, 4200, 1.5, 0.24, 0.22);
    this.pop(0.8, 1.1);
    [0, 0.06, 0.12].forEach((d, i) => this.tone('sine', 1568 * [1, 1.26, 1.5][i], 1568 * [1, 1.26, 1.5][i], t + 0.2 + d, 0.35, 0.035, this.dry));
  }
  tada() {
    if (!this.ready) return;
    const t = this.ctx.currentTime + 0.02;
    [
      [67, 0],
      [72, 0.12],
      [76, 0.24],
      [79, 0.36],
      [84, 0.52],
    ].forEach(([m, d]) => this.pluck(mtof(m + 12), t + d, 0.13));
  }
  toot() {
    if (!this.ready || this.lim('to', 2)) return;
    const t = this.ctx.currentTime;
    for (const [d, l] of [
      [0, 0.16],
      [0.24, 0.42],
    ])
      for (const f of [740, 932, 1108]) this.tone('triangle', f, f * 0.985, t + d, l, 0.03, this.vox);
  }
  meow(v = 1) {
    if (!this.ready || this.lim('m', 0.8)) return;
    const c = this.ctx,
      t = c.currentTime,
      o = c.createOscillator(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(430, t);
    o.frequency.linearRampToValueAtTime(690, t + 0.22);
    o.frequency.linearRampToValueAtTime(410, t + 0.75);
    f.type = 'bandpass';
    f.Q.value = 4;
    f.frequency.setValueAtTime(800, t);
    f.frequency.linearRampToValueAtTime(1900, t + 0.24);
    f.frequency.linearRampToValueAtTime(750, t + 0.75);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.3 * v, t + 0.09);
    g.gain.setValueAtTime(0.26 * v, t + 0.4);
    g.gain.exponentialRampToValueAtTime(1e-3, t + 0.8);
    o.connect(f);
    f.connect(g);
    g.connect(this.dry);
    g.connect(this.wet);
    o.start(t);
    o.stop(t + 0.85);
  }
  purr(v) {
    if (!this.ready) return;
    const n = this.ctx.currentTime;
    this.purrN.g.gain.setTargetAtTime(v * 0.1, n, 0.3);
    this.purrA.gain.setTargetAtTime(v * 0.09, n, 0.3);
  }
  rumble(v) {
    if (!this.ready || this.lim('r', 0.07)) return;
    this.noise('lowpass', 240, 70, 0.8, 0.34, v * 2.6);
    this.tone('sine', R(44, 62), 38, this.ctx.currentTime, 0.3, v * 1.1, this.dry);
  }
}
