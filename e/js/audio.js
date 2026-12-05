// Procedural Web Audio API Synthesizer for WAVE-FPS-NEON (zero external audio files)

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuf = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m) {
    this.muted = !!m;
  }

  _buildNoiseBuffer() {
    const sr = this.ctx.sampleRate;
    const len = sr * 1.0;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    return this.ctx && this.ctx.state === 'running';
  }

  playShot(heat = 0) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 1. Punchy sub-thump transient
    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(175 + heat * 45, now);
    osc1.frequency.exponentialRampToValueAtTime(42, now + 0.085);
    g1.gain.setValueAtTime(0.32, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc1.connect(g1).connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.1);

    // 2. Crisp cyber pulse chirp
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sawtooth';
    const startFreq = 920 + Math.random() * 110 + heat * 220;
    osc2.frequency.setValueAtTime(startFreq, now);
    osc2.frequency.exponentialRampToValueAtTime(190, now + 0.075);
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1400, now);
    filt.Q.value = 1.6;
    g2.gain.setValueAtTime(0.16, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc2.connect(filt).connect(g2).connect(ctx.destination);
    osc2.start(now);
    osc2.stop(now + 0.085);

    // 3. Mechanical snap noise burst
    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const nf = ctx.createBiquadFilter();
      nf.type = 'highpass';
      nf.frequency.setValueAtTime(2200, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      src.connect(nf).connect(ng).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.05);
    }
  }

  playHit(isCrit = false) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isCrit ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(isCrit ? 1560 : 680, now);
    osc.frequency.exponentialRampToValueAtTime(isCrit ? 2280 : 420, now + 0.06);
    g.gain.setValueAtTime(isCrit ? 0.22 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playKill() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Shatter explosion boom + synth reward chime
    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(950, now);
      f.frequency.exponentialRampToValueAtTime(110, now + 0.34);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.38);
    }

    const freqs = [523.25, 783.99, 1046.5];
    freqs.forEach((fr, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.04;
      osc.frequency.setValueAtTime(fr, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  playReload(stage = 'start') {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    if (stage === 'start') {
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.14);
    } else if (stage === 'insert') {
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.12);
    } else {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.10);
    }
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(f).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playEnemyFire() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(460, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
    g.gain.setValueAtTime(0.10, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playPlayerHit(shielded = false) {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = shielded ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(shielded ? 320 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.22);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = shielded ? 1200 : 500;
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(f).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  playDash() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (this.noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(400, now);
      f.frequency.exponentialRampToValueAtTime(2400, now + 0.15);
      f.Q.value = 2.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.20, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.20);
    }
  }

  playWaveStart() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((n, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(n, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playWaveClear() {
    if (!this._ready()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.07;
      osc.frequency.setValueAtTime(n, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }
}
