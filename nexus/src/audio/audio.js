// Procedural audio: every sound is synthesised with WebAudio (no sample files).
// Separate master / music / sfx busses, positional attenuation and panning relative to the camera,
// per-category rate limiting, ambient wind bed and a generative ambient-synth soundtrack.

export class AudioEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.last = new Map();
    this.musicOn = false;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.connect(c.destination);
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(this.master);
    this.sfxBus = c.createGain(); this.sfxBus.connect(comp);
    this.musicBus = c.createGain(); this.musicBus.connect(this.master);
    this.ambBus = c.createGain(); this.ambBus.connect(this.master);
    // reverb for music & big booms
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.8); const vg = c.createGain(); vg.gain.value = 0.35; this.verb.connect(vg); vg.connect(this.master);
    this.noiseBuf = this.makeNoise(2);
    this.applyVolumes();
  }
  applyVolumes() {
    if (!this.ctx) return;
    const s = this.settings;
    this.master.gain.value = s.master;
    this.sfxBus.gain.value = s.sfx;
    this.musicBus.gain.value = s.music * 0.6;
    this.ambBus.gain.value = s.sfx * 0.5;
  }
  makeNoise(sec) {
    const c = this.ctx, b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  impulse(sec) {
    const c = this.ctx, len = c.sampleRate * sec, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    return b;
  }
  throttle(key, ms) {
    const now = performance.now(), l = this.last.get(key) || 0;
    if (now - l < ms) return false;
    this.last.set(key, now); return true;
  }
  // positional gain/pan; returns null if inaudible
  spatial(pos) {
    if (!pos) return { g: 1, pan: 0 };
    if (pos.vis === false) return null;
    const dx = pos.x - pos.cx, dz = pos.z - pos.cz;
    const d = Math.hypot(dx, dz * 0.8);
    const range = 30 + pos.dist * 0.6;
    if (d > range) return null;
    const g = Math.max(0, 1 - d / range) * (0.6 + 30 / (pos.dist + 30) * 0.4);
    return { g, pan: Math.max(-0.9, Math.min(0.9, dx / 30)) };
  }
  out(sp, bus = this.sfxBus) {
    const c = this.ctx, g = c.createGain(); g.gain.value = sp ? sp.g : 1;
    if (sp && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = sp.pan; g.connect(p); p.connect(bus); }
    else g.connect(bus);
    return g;
  }
  env(param, t, a, peak, dcy, end = 0.0001) {
    param.setValueAtTime(0.0001, t); param.exponentialRampToValueAtTime(peak, t + a); param.exponentialRampToValueAtTime(Math.max(end, 0.0001), t + a + dcy);
  }
  osc(type, f0, f1, dur, vol, dest, t = this.ctx.currentTime, a = 0.004) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g.gain, t, a, vol, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + a + dur + 0.05);
    return o;
  }
  noise(dur, vol, filterType, f0, f1, dest, t = this.ctx.currentTime, a = 0.003, q = 1) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = filterType; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    this.env(g.gain, t, a, vol, dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + a + dur + 0.05);
  }

  // ---------------------------------------------------------- weapons
  weapon(fx, pos, faction) {
    if (!this.ctx) return;
    if (!this.throttle('w' + fx, fx === 'bullet' ? 45 : 70)) return;
    const sp = this.spatial(pos); if (!sp) return;
    const d = this.out(sp), t = this.ctx.currentTime;
    switch (fx) {
      case 'bullet': this.noise(0.07, 0.35, 'bandpass', 2400, 900, d, t, 0.001, 0.8); this.osc('square', 180, 60, 0.05, 0.12, d, t); break;
      case 'laser': this.osc('sawtooth', 1800, 300, 0.14, 0.15, d, t); this.osc('sine', 2400, 800, 0.1, 0.08, d, t); break;
      case 'beam': this.osc('sawtooth', 220, 180, 0.35, 0.1, d, t, 0.02); this.osc('sine', 880, 700, 0.35, 0.06, d, t, 0.02); break;
      case 'flame': this.noise(0.35, 0.3, 'lowpass', 1400, 600, d, t, 0.02); break;
      case 'melee': this.noise(0.08, 0.3, 'highpass', 3000, 1500, d, t, 0.001); this.osc('triangle', 140, 70, 0.08, 0.2, d, t); break;
      case 'psiblade': this.osc('sawtooth', 600, 1400, 0.1, 0.08, d, t); this.noise(0.1, 0.2, 'bandpass', 5000, 2000, d, t, 0.002, 3); break;
      case 'psi': this.osc('square', 90, 40, 0.25, 0.12, d, t); this.noise(0.25, 0.3, 'bandpass', 3000, 6000, d, t, 0.002, 2); break;
      case 'eruption': this.noise(0.5, 0.5, 'lowpass', 400, 120, d, t, 0.01); this.osc('sine', 70, 35, 0.5, 0.3, d, t); break;
      case 'lance': this.osc('sawtooth', 400, 100, 0.4, 0.2, d, t); this.noise(0.4, 0.3, 'lowpass', 3000, 300, d, t); break;
      case 'drone': this.osc('square', 1400, 1600, 0.05, 0.05, d, t); break;
      case 'artillery': this.noise(0.6, 0.6, 'lowpass', 900, 100, d, t, 0.002); this.osc('sine', 90, 30, 0.5, 0.5, d, t); break;
      case 'shell': this.noise(0.25, 0.45, 'lowpass', 1800, 200, d, t, 0.002); this.osc('sine', 120, 45, 0.25, 0.3, d, t); break;
      case 'rocket': case 'missile': this.noise(0.3, 0.3, 'bandpass', 1500, 400, d, t, 0.005, 1.5); break;
      case 'plasma': this.osc('sine', 900, 200, 0.2, 0.15, d, t); this.osc('triangle', 300, 120, 0.2, 0.1, d, t); break;
      case 'spine': case 'acid': this.noise(0.15, 0.3, 'bandpass', 900, 400, d, t, 0.005, 3); this.osc('sine', 300, 120, 0.12, 0.08, d, t); break;
      case 'glaive': this.osc('triangle', 500, 1100, 0.18, 0.1, d, t); break;
      case 'brood': this.noise(0.3, 0.25, 'lowpass', 600, 200, d, t, 0.02); break;
      case 'explode': this.explosion(pos, 0.6); break;
      default: this.osc('square', 400, 200, 0.08, 0.08, d, t);
    }
  }
  explosion(pos, size = 1) {
    if (!this.ctx) return;
    if (!this.throttle('exp' + Math.round(size * 3), size > 1 ? 120 : 60)) return;
    const sp = this.spatial(pos); if (!sp) return;
    const d = this.out(sp), t = this.ctx.currentTime;
    const dur = 0.4 + size * 0.5;
    this.noise(dur, Math.min(1, 0.45 + size * 0.2), 'lowpass', 1200 + size * 400, 80, d, t, 0.002);
    this.osc('sine', 110, 28, dur, Math.min(0.9, 0.35 + size * 0.2), d, t);
    if (size > 1) { const v = this.ctx.createGain(); v.gain.value = sp.g * 0.6; v.connect(this.verb); this.noise(dur * 1.5, 0.5, 'lowpass', 500, 60, v, t, 0.01); }
  }
  sfx(kind, pos) {
    if (!this.ctx || !this.throttle('s' + kind, 80)) return;
    const sp = this.spatial(pos);
    if (pos && !sp) return;
    const d = this.out(sp), t = this.ctx.currentTime;
    switch (kind) {
      case 'blink': this.osc('sine', 300, 2400, 0.2, 0.2, d, t); this.noise(0.2, 0.15, 'highpass', 4000, 8000, d, t); break;
      case 'transform': for (let i = 0; i < 4; i++) this.osc('square', 200 + i * 60, 250 + i * 60, 0.06, 0.06, d, t + i * 0.07); this.noise(0.4, 0.12, 'bandpass', 1500, 2500, d, t, 0.01, 4); break;
      case 'ability': this.osc('sine', 500, 1500, 0.3, 0.15, d, t, 0.01); this.osc('triangle', 750, 2000, 0.3, 0.08, d, t, 0.01); break;
      case 'squish': this.noise(0.18, 0.3, 'lowpass', 800, 150, d, t, 0.005, 4); this.osc('sine', 200, 60, 0.15, 0.15, d, t); break;
    }
  }
  // ---------------------------------------------------------- UI
  ui(kind) {
    if (!this.ctx || !this.throttle('ui' + kind, 50)) return;
    const d = this.out(null), t = this.ctx.currentTime;
    switch (kind) {
      case 'click': this.osc('sine', 1200, 900, 0.05, 0.12, d, t); break;
      case 'hover': this.osc('sine', 2200, 2000, 0.025, 0.03, d, t); break;
      case 'select': this.osc('triangle', 660, 880, 0.06, 0.1, d, t); this.osc('sine', 1320, 1320, 0.06, 0.05, d, t + 0.03); break;
      case 'command': this.osc('triangle', 520, 640, 0.05, 0.09, d, t); break;
      case 'attack': this.osc('sawtooth', 300, 200, 0.07, 0.08, d, t); this.osc('triangle', 600, 400, 0.07, 0.08, d, t + 0.04); break;
      case 'build': this.noise(0.12, 0.2, 'bandpass', 600, 1200, d, t, 0.002, 3); this.osc('square', 220, 220, 0.08, 0.06, d, t + 0.05); break;
      case 'error': this.osc('square', 180, 150, 0.12, 0.1, d, t); this.osc('square', 150, 120, 0.15, 0.1, d, t + 0.12); break;
      case 'ready': this.osc('sine', 880, 880, 0.08, 0.1, d, t); this.osc('sine', 1175, 1175, 0.12, 0.1, d, t + 0.08); break;
      case 'complete': [523, 659, 784].forEach((f, i) => this.osc('triangle', f, f, 0.18, 0.1, d, t + i * 0.08)); break;
      case 'research': [392, 523, 659, 1046].forEach((f, i) => this.osc('sine', f, f, 0.2, 0.09, d, t + i * 0.07)); break;
      case 'victory': [392, 523, 659, 784, 1046].forEach((f, i) => { this.osc('triangle', f, f, 1.2, 0.12, d, t + i * 0.18); this.osc('sine', f / 2, f / 2, 1.2, 0.08, d, t + i * 0.18); }); break;
      case 'defeat': [392, 349, 311, 262].forEach((f, i) => this.osc('sawtooth', f, f * 0.98, 0.9, 0.06, d, t + i * 0.35, 0.05)); break;
    }
  }
  alert(kind) {
    if (!this.ctx || !this.throttle('al' + kind, 2500)) return;
    const d = this.out(null), t = this.ctx.currentTime;
    if (kind === 'nuke') { for (let i = 0; i < 6; i++) this.osc('square', 880, 660, 0.25, 0.08, d, t + i * 0.3); return; }
    if (kind === 'attack') { this.osc('square', 660, 660, 0.12, 0.08, d, t); this.osc('square', 520, 520, 0.18, 0.08, d, t + 0.15); return; }
    this.osc('triangle', 700, 900, 0.15, 0.08, d, t);
  }

  // ---------------------------------------------------------- ambience & music
  startAmbient() {
    if (!this.ctx || this.ambSrc) return;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380; f.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = 0.08;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 200; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    s.connect(f); f.connect(g); g.connect(this.ambBus); s.start();
    this.ambSrc = s;
  }
  startMusic(mood = 'calm') {
    if (!this.ctx) return;
    this.mood = mood;
    if (this.musicOn) return;
    this.musicOn = true;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.2;
    // minor modal progression roots (semitones from A2)
    this.prog = [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 9], [-7, -3, 0, 3]];
    this.musicTimer = setInterval(() => this.musicTick(), 100);
  }
  stopMusic() { this.musicOn = false; clearInterval(this.musicTimer); }
  musicTick() {
    const c = this.ctx; if (!c || !this.musicOn) return;
    const beat = this.mood === 'combat' ? 0.3 : 0.45;
    while (this.nextT < c.currentTime + 0.4) {
      const t = this.nextT, s = this.step;
      const bar = Math.floor(s / 16) % 4, chord = this.prog[bar];
      const A = 110, f = n => A * Math.pow(2, n / 12);
      // pad on bar start
      if (s % 16 === 0) for (const n of chord) {
        const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
        o.type = 'sawtooth'; o2.type = 'sawtooth'; o.frequency.value = f(n + 12); o2.frequency.value = f(n + 12) * 1.006;
        fl.type = 'lowpass'; fl.frequency.setValueAtTime(400, t); fl.frequency.linearRampToValueAtTime(this.mood === 'combat' ? 1400 : 900, t + beat * 8); fl.frequency.linearRampToValueAtTime(400, t + beat * 16);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.025, t + beat * 4); g.gain.linearRampToValueAtTime(0.0001, t + beat * 16.5);
        o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(this.musicBus); g.connect(this.verb);
        o.start(t); o2.start(t); o.stop(t + beat * 17); o2.stop(t + beat * 17);
      }
      // bass pulse
      if (s % 4 === 0 || (this.mood === 'combat' && s % 2 === 0)) this.osc('triangle', f(chord[0] - 12), f(chord[0] - 12), beat * 1.5, this.mood === 'combat' ? 0.12 : 0.08, this.musicBus, t, 0.01);
      // arpeggio
      if ((s % 2 === 0) && Math.random() < (this.mood === 'combat' ? 0.9 : 0.55)) {
        const n = chord[(s / 2 + bar) % chord.length] + 24 + (Math.random() < 0.2 ? 12 : 0);
        const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f(n);
        this.env(g.gain, t, 0.01, 0.035, beat * 1.8); o.connect(g); g.connect(this.musicBus); g.connect(this.verb); o.start(t); o.stop(t + beat * 2);
      }
      // percussion in combat
      if (this.mood === 'combat') {
        if (s % 8 === 0) this.osc('sine', 120, 40, 0.25, 0.2, this.musicBus, t);
        if (s % 8 === 4) this.noise(0.12, 0.08, 'highpass', 2000, 1500, this.musicBus, t);
        if (s % 2 === 1) this.noise(0.03, 0.03, 'highpass', 7000, 7000, this.musicBus, t);
      }
      this.nextT += beat / 2; this.step++;
    }
  }
}
