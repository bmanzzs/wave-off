// Fully procedural sound effects + ambient drone (no audio files needed).
import { rand, clamp } from './util.js';

export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noise = null;
    this._lastPlay = {};
  }

  // Must be called from a user gesture (tap / click).
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 20;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.15;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // 1.5s of white noise reused by every noise-based effect
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
    this._startAmbient();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  _out(pan, gain) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = gain;
    let node = g;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan || 0, -1, 1);
      g.connect(p);
      node = p;
    }
    node.connect(this.master);
    return g;
  }

  _noise(dur, o) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.Q.value = o.q || 0.8;
    f.frequency.setValueAtTime(o.f0, t0);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t0 + dur);
    const env = ctx.createGain();
    const peak = o.gain || 0.5;
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(peak, t0 + (o.attack || 0.004));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(env); env.connect(this._out(o.pan, 1));
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  _tone(dur, o) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(10, o.f1), t0 + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(o.gain || 0.3, t0 + (o.attack || 0.005));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      osc.connect(f);
      node = f;
    }
    node.connect(env);
    env.connect(this._out(o.pan, 1));
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // Skip sounds that would spam within a few milliseconds.
  _gate(name, ms) {
    const now = performance.now();
    if (now - (this._lastPlay[name] || 0) < ms) return false;
    this._lastPlay[name] = now;
    return true;
  }

  // ---- Effects ---------------------------------------------------------
  shoot() {
    if (!this.ctx) return;
    const p = rand(0.9, 1.1);
    this._noise(0.16, { f0: 3800 * p, f1: 500, q: 0.7, gain: 0.55 });
    this._noise(0.05, { type: 'highpass', f0: 6000, f1: 3000, gain: 0.22 });
    this._tone(0.16, { f0: 190 * p, f1: 42, gain: 0.8, type: 'sine' });
    this._tone(0.07, { f0: 620 * p, f1: 110, gain: 0.14, type: 'sawtooth', lp: 2200 });
  }

  empty() { this._tone(0.05, { f0: 900, f1: 700, gain: 0.12, type: 'square', lp: 2500 }); }

  reload() {
    if (!this.ctx) return;
    // mag out, mag in, bolt
    this._noise(0.05, { f0: 2400, f1: 1200, q: 3, gain: 0.35, delay: 0.12 });
    this._tone(0.06, { f0: 240, f1: 150, gain: 0.25, type: 'triangle', delay: 0.12 });
    this._noise(0.07, { f0: 1800, f1: 900, q: 2, gain: 0.4, delay: 0.72 });
    this._tone(0.09, { f0: 330, f1: 200, gain: 0.3, type: 'triangle', delay: 0.72 });
    this._noise(0.05, { f0: 3200, f1: 2000, q: 3, gain: 0.35, delay: 1.12 });
    this._tone(0.08, { f0: 520, f1: 300, gain: 0.22, type: 'square', lp: 1600, delay: 1.12 });
    this._noise(0.06, { f0: 2600, f1: 1400, q: 3, gain: 0.35, delay: 1.3 });
  }

  hitMarker(head) {
    if (!this._gate('hit', 25)) return;
    this._tone(0.06, { f0: head ? 1900 : 1250, f1: head ? 1500 : 900, gain: 0.18, type: 'triangle' });
  }

  enemyHit(pan, vol) {
    if (!this._gate('ehit', 40)) return;
    this._noise(0.08, { f0: 1500, f1: 400, q: 1.2, gain: 0.22 * vol, pan });
  }

  enemyDie(pan, vol, big) {
    this._noise(big ? 0.7 : 0.4, { type: 'lowpass', f0: big ? 1400 : 2200, f1: 120, q: 0.9, gain: 0.5 * vol, pan });
    this._tone(big ? 0.55 : 0.32, { f0: big ? 150 : 260, f1: 40, gain: 0.5 * vol, type: 'sawtooth', lp: 900, pan });
    this._tone(0.22, { f0: 1400, f1: 300, gain: 0.12 * vol, type: 'square', lp: 3000, pan, delay: 0.02 });
  }

  spawn(pan, vol) {
    if (!this._gate('spawn', 120)) return;
    this._noise(0.5, { f0: 300, f1: 1800, q: 1.5, gain: 0.16 * vol, attack: 0.25, pan });
    this._tone(0.45, { f0: 90, f1: 260, gain: 0.14 * vol, type: 'sine', attack: 0.2, pan });
  }

  swing(pan, vol) {
    this._noise(0.18, { f0: 500, f1: 2500, q: 1, gain: 0.2 * vol, pan, attack: 0.08 });
  }

  zap(pan, vol) {
    this._tone(0.28, { f0: 1500, f1: 260, gain: 0.22 * vol, type: 'sawtooth', lp: 3200, pan });
    this._tone(0.28, { f0: 750, f1: 130, gain: 0.2 * vol, type: 'square', lp: 1600, pan });
  }

  charge(pan, vol) {
    this._tone(0.6, { f0: 300, f1: 1400, gain: 0.1 * vol, type: 'sine', attack: 0.35, pan });
  }

  hurt() {
    this._tone(0.3, { f0: 120, f1: 45, gain: 0.7, type: 'sine' });
    this._noise(0.18, { type: 'lowpass', f0: 1200, f1: 200, gain: 0.5 });
  }

  pickup() {
    [660, 880, 1320].forEach((f, i) => this._tone(0.16, { f0: f, gain: 0.15, type: 'triangle', delay: i * 0.07 }));
  }

  waveStart() {
    [220, 330, 440].forEach((f, i) => this._tone(1.0, { f0: f, f1: f * 1.02, gain: 0.12, type: 'sawtooth', lp: 900, attack: 0.15, delay: i * 0.12 }));
    this._noise(1.0, { f0: 200, f1: 2200, q: 1, gain: 0.15, attack: 0.5 });
  }

  waveClear() {
    [523, 659, 784, 1046].forEach((f, i) => this._tone(0.5, { f0: f, gain: 0.14, type: 'triangle', delay: i * 0.09 }));
  }

  gameOver() {
    this._tone(1.6, { f0: 220, f1: 40, gain: 0.5, type: 'sawtooth', lp: 700 });
    this._noise(1.4, { type: 'lowpass', f0: 1500, f1: 80, gain: 0.4 });
  }

  click() { this._tone(0.05, { f0: 800, f1: 1000, gain: 0.12, type: 'triangle' }); }

  _startAmbient() {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0.035;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 4;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 110;
    lfo.connect(lfoG); lfoG.connect(lp.frequency);
    [55, 55.4, 82.5, 110.3].forEach((f) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(lp);
      o.start();
    });
    lp.connect(g); g.connect(this.master);
    lfo.start();
  }
}
