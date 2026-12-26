/* Pitch Master: pure signal processing and music maths. No DOM, no Web Audio,
   so the same file runs in the page and in tests/dsp.test.js under Node. */
(function (root) {
  'use strict';

  // ---------- Notes (A4 = 440 Hz, MIDI 69) ----------
  const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const mod12 = (m) => ((m % 12) + 12) % 12;
  const freqToMidi = (f) => 69 + 12 * Math.log2(f / 440);
  const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const isBlack = (m) => [1, 3, 6, 8, 10].includes(mod12(m));
  const octaveOf = (m) => Math.floor(m / 12) - 1;
  const noteName = (m) => NAMES[mod12(m)] + octaveOf(m);

  /** Frequency -> nearest MIDI note, name, octave and cents away from it. */
  function describe(freq) {
    const exact = freqToMidi(freq);
    const midi = Math.round(exact);
    return { freq, exact, midi, name: NAMES[mod12(midi)], octave: octaveOf(midi), cents: (exact - midi) * 100 };
  }

  // ---------- Pitch detection ----------
  /**
   * YIN (de Cheveigné & Kawahara, 2002) in two passes:
   *  1. a decimated pass finds the period robustly and cheaply enough for phones;
   *  2. a full-rate pass around several periods sharpens it to about a cent.
   * The caller must low-pass the signal first (the app does it with biquads),
   * otherwise the decimation would alias.
   */
  class PitchDetector {
    constructor(sampleRate, size, minFreq = 60, maxFreq = 1200) {
      this.sr = sampleRate;
      this.size = size;
      this.D = Math.max(1, Math.round(sampleRate / 24000));
      this.srD = sampleRate / this.D;
      this.tauMin = Math.max(2, Math.floor(this.srD / maxFreq));
      this.tauMax = Math.ceil(this.srD / minFreq);
      this.n = Math.floor(size / this.D);
      this.W = Math.min(1100, this.n - this.tauMax - 1);
      this.dec = new Float32Array(this.n);
      this.cmnd = new Float32Array(this.tauMax + 1);
    }

    /** @returns {{freq:number, confidence:number, rms:number}} freq is 0 if no period was found */
    detect(buf) {
      const { D, n, W, tauMin, tauMax, dec, cmnd } = this;
      let mean = 0;
      for (let i = 0; i < buf.length; i++) mean += buf[i];
      mean /= buf.length;
      let e = 0;
      for (let i = 0; i < buf.length; i++) e += (buf[i] - mean) ** 2;
      const rms = Math.sqrt(e / buf.length);
      if (rms < 1e-5) return { freq: 0, confidence: 0, rms };

      for (let i = 0; i < n; i++) dec[i] = buf[i * D] - mean;

      // Cumulative mean normalised difference
      const off = n - W - tauMax; // work on the newest samples
      cmnd[0] = 1;
      let sum = 0;
      for (let tau = 1; tau <= tauMax; tau++) {
        let d = 0;
        for (let i = off; i < off + W; i++) { const x = dec[i] - dec[i + tau]; d += x * x; }
        sum += d;
        cmnd[tau] = sum > 0 ? (d * tau) / sum : 1;
      }

      // First dip under the threshold, followed to its bottom
      let tau = -1;
      for (let t = tauMin; t < tauMax; t++) {
        if (cmnd[t] < 0.15) {
          while (t + 1 < tauMax && cmnd[t + 1] < cmnd[t]) t++;
          tau = t;
          break;
        }
      }
      if (tau < 0) { // otherwise the best dip; the caller sees its low confidence
        let best = Infinity;
        for (let t = tauMin; t < tauMax; t++) if (cmnd[t] < best) { best = cmnd[t]; tau = t; }
      }
      const confidence = Math.max(0, Math.min(1, 1 - cmnd[tau]));
      if (tau <= tauMin || tau >= tauMax - 1) return { freq: 0, confidence: 0, rms };

      const coarse = (tau + vertex(cmnd[tau - 1], cmnd[tau], cmnd[tau + 1])) * D;
      return { freq: this.sr / this.refine(buf, coarse), confidence, rms };
    }

    refine(buf, period) {
      const k = Math.max(1, Math.floor((this.sr * 0.022) / period));
      const centre = Math.round(k * period);
      const span = Math.max(2, Math.min(Math.ceil(period / 4), Math.ceil(k * this.D * 0.3) + 2));
      const w = Math.min(Math.round(this.sr * 0.045), buf.length - centre - span - 2);
      if (w < period) return period;
      const start = buf.length - w - centre - span - 1;
      const diff = (lag) => {
        let d = 0;
        for (let i = start; i < start + w; i++) { const x = buf[i] - buf[i + lag]; d += x * x; }
        return d;
      };
      const ds = [];
      let bi = 0;
      for (let j = -span; j <= span; j++) { ds.push(diff(centre + j)); if (ds[j + span] < ds[bi]) bi = j + span; }
      if (bi === 0 || bi === ds.length - 1) return period;
      return (centre - span + bi + vertex(ds[bi - 1], ds[bi], ds[bi + 1])) / k;
    }
  }

  /** Offset of a parabola's vertex through three equally spaced points. */
  function vertex(a, b, c) {
    const den = a - 2 * b + c;
    return den === 0 ? 0 : Math.max(-1, Math.min(1, (0.5 * (a - c)) / den));
  }

  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

  /** Median filter over the last few frames: removes octave blips without lag. */
  class PitchSmoother {
    constructor(size = 5) { this.size = size; this.buf = []; this.lastT = -1; }
    reset() { this.buf = []; }
    push(t, midi) {
      if (midi == null) { if (t - this.lastT > 150) this.buf = []; return null; }
      if (t - this.lastT > 150) this.buf = [];
      this.lastT = t;
      this.buf.push(midi);
      if (this.buf.length > this.size) this.buf.shift();
      return this.buf.length < 3 ? null : median(this.buf);
    }
  }

  /**
   * Decides when a sung note has been held. A 180 ms mean (one vibrato cycle)
   * must stay within `tol` cents of itself for the hold time, so vibrato counts
   * as steady but sliding does not. Near the target the hold is `holdMs`; away
   * from it `missMs`, which leaves time to hear the error and correct it.
   */
  class HoldTracker {
    constructor({ target = null, holdMs = 1000, missMs = 2000, tol = 40, gapMs = 150 } = {}) {
      Object.assign(this, { target, holdMs, missMs, tol, gapMs });
      this.reset();
    }
    reset() { this.raw = []; this.sm = []; this.start = null; this.last = -Infinity; }

    /** @returns {{progress:number, locked:boolean, midi:number|null, onTarget:boolean}} */
    push(t, midi) {
      if (midi == null) {
        if (t - this.last > this.gapMs) this.reset();
        return this.state(t, true);
      }
      if (t - this.last > this.gapMs) this.reset();
      this.last = t;
      this.raw.push({ t, m: midi });
      while (this.raw[0].t < t - this.missMs - 300) this.raw.shift();

      const recent = this.raw.filter((r) => r.t > t - 180);
      const smooth = recent.reduce((s, r) => s + r.m, 0) / recent.length;
      this.sm.push({ t, m: smooth });
      while (this.sm[0].t < t - this.missMs - 300) this.sm.shift();

      let i = this.sm.length - 1;
      while (i > 0 && Math.abs(this.sm[i - 1].m - smooth) * 100 <= this.tol) i--;
      this.start = this.sm[i].t;
      return this.state(t, false);
    }

    state(t, gap) {
      if (this.start == null || !this.raw.length) return { progress: 0, locked: false, midi: null, onTarget: false };
      const from = Math.max(this.start, this.last - this.holdMs);
      const xs = this.raw.filter((r) => r.t >= from).map((r) => r.m).sort((a, b) => a - b);
      const cut = Math.floor(xs.length * 0.1);
      const kept = xs.slice(cut, xs.length - cut);
      const midi = kept.reduce((s, x) => s + x, 0) / kept.length; // trimmed mean of the last second
      const onTarget = this.target == null || Math.abs(midi - this.target) * 100 <= 50;
      const need = onTarget ? this.holdMs : this.missMs;
      const progress = Math.min(1, (this.last - this.start) / need);
      return { progress, locked: !gap && progress >= 1 && xs.length >= 8, midi, onTarget };
    }
  }

  // ---------- Scoring ----------
  function pointsFor(cents) {
    const a = Math.abs(cents);
    return a <= 15 ? 100 : a <= 30 ? 75 : a <= 50 ? 50 : 0;
  }
  /** Bonus for the nth hit in a row: 0, 10, 20 ... capped at 50. */
  const streakBonus = (streak) => Math.max(0, Math.min(50, (streak - 1) * 10));

  // ---------- Note choice ----------
  /** Small seeded generator (mulberry32): the same day gives everyone the same challenge. */
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** The notes a mode may ask for. range {lo,hi} in MIDI; octave null = centre on the range. */
  function notePool(mode, range, octave) {
    let lo, hi;
    const wide = mode === 'advanced';
    if (octave != null) {
      lo = 12 * (octave + 1); hi = lo + (wide ? 24 : 12);
    } else if (wide || range.hi - range.lo <= 12) {
      lo = range.lo; hi = range.hi;
    } else {
      lo = Math.round((range.lo + range.hi) / 2) - 6; hi = lo + 12;
    }
    const out = [];
    for (let m = lo; m <= hi; m++) if (mode !== 'beginner' || !isBlack(m)) out.push(m);
    return out;
  }

  /** Ten rounds, each an array of MIDI notes (one note, or a melody in expert). */
  function buildRounds(mode, pool, rnd, count = 10) {
    const rounds = [];
    let prev = null;
    const pick = (from) => from[Math.floor(rnd() * from.length)];
    const next = (from) => {
      const others = from.filter((m) => m !== prev);
      prev = pick(others.length ? others : from);
      return prev;
    };
    for (let r = 0; r < count; r++) {
      if (mode !== 'expert') { rounds.push([next(pool)]); continue; }
      const len = r < 4 ? 3 : r < 8 ? 4 : 5;
      const seq = [next(pool)];
      while (seq.length < len) { // singable steps and small leaps, up to a fifth
        const near = pool.filter((m) => Math.abs(m - prev) <= 7);
        seq.push(next(near));
      }
      rounds.push(seq);
    }
    return rounds;
  }

  // ---------- Piano ----------
  /**
   * Additive piano note: inharmonic partials, each with a fast and a slow decay,
   * on two slightly detuned strings, plus a short felt-hammer knock.
   * Returns [left, right]. The fundamental sits exactly on `freq`.
   */
  function renderPiano(freq, sr, seconds = 3) {
    const len = Math.floor(sr * seconds);
    const L = new Float32Array(len), R = new Float32Array(len);
    const key = freqToMidi(freq);
    const B = 0.00012 * Math.pow(2, (key - 48) / 11); // string stiffness rises up the keyboard
    const f1 = freq / Math.sqrt(1 + B);
    const bright = Math.max(0.9, 1.25 + (key - 60) * 0.012);
    const t60 = Math.max(0.7, 5.5 * Math.pow(2, -(key - 48) / 20));
    for (let n = 1; n <= 22; n++) {
      const f = n * f1 * Math.sqrt(1 + B * n * n);
      if (f > Math.min(sr * 0.45, 9000)) break;
      const strike = Math.abs(Math.sin((n * Math.PI) / 7.6)) + 0.08; // hammer position comb
      const amp = strike / Math.pow(n, bright);
      const slow = Math.log(1000) / (t60 / (1 + 0.22 * (n - 1)));
      const fast = slow * 4.5;
      for (let s = 0; s < 2; s++) {
        const det = Math.pow(2, ((s ? 0.45 : -0.45)) / 1200);
        const w = (2 * Math.PI * f * det) / sr;
        const c = 2 * Math.cos(w);
        const ph = n * 1.7 + s * 0.6;
        let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w);
        let eS = 0.45 * amp, eF = 0.55 * amp;
        const kS = Math.exp(-slow / sr), kF = Math.exp(-fast / sr);
        const gl = s ? 0.4 : 0.6, gr = 1 - gl;
        for (let i = 0; i < len; i++) {
          const y = c * y1 - y2; y2 = y1; y1 = y;
          const v = y * (eS + eF);
          eS *= kS; eF *= kF;
          L[i] += v * gl; R[i] += v * gr;
        }
      }
    }
    // Hammer: 25 ms of dull noise
    const rnd = seeded(Math.round(key * 97));
    let lp = 0;
    const hl = Math.floor(sr * 0.05), hk = Math.min(0.5, 0.06 + key / 700);
    for (let i = 0; i < hl; i++) {
      lp += hk * (rnd() * 2 - 1 - lp);
      const v = lp * 0.5 * Math.exp(-i / (sr * 0.008));
      L[i] += v; R[i] += v;
    }
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    const atk = Math.floor(sr * 0.002), end = Math.floor(sr * 0.05);
    for (let i = 0; i < len; i++) {
      const g = (0.8 / peak) * Math.min(1, i / atk) * Math.min(1, (len - i) / end);
      L[i] *= g; R[i] *= g;
    }
    return [L, R];
  }

  const api = { NAMES, mod12, freqToMidi, midiToFreq, isBlack, octaveOf, noteName, describe, median,
    PitchDetector, PitchSmoother, HoldTracker, pointsFor, streakBonus, seeded, notePool, buildRounds, renderPiano };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PMDsp = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
