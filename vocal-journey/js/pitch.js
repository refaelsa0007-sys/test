// Pitch detection engine: YIN + noise gate + confidence validation + smoothing.
{
  const { median, clamp } = VJ;

  // YIN (de Cheveigné & Kawahara 2002). The coarse search runs on a ~24 kHz
  // decimated signal; the chosen lag is then refined at the full sample rate.
  VJ.YinDetector = class {
    constructor(sampleRate, { fMin = 62, fMax = 1500, threshold = 0.13 } = {}) {
      this.sr = sampleRate;
      this.dec = Math.max(1, Math.round(sampleRate / 24000));
      this.fs = sampleRate / this.dec;
      this.threshold = threshold;
      this.tauMin = Math.max(2, Math.floor(this.fs / fMax));
      this.tauMax = Math.ceil(this.fs / fMin);
      this.W = Math.round(this.fs * 0.028);
      this.n = this.W + this.tauMax + 2;
      this.size = (this.n + 2) * this.dec;          // full-rate samples needed
      this.x = new Float32Array(this.n + 2);
      this.d = new Float32Array(this.tauMax + 2);
    }
    // buf: the latest `size` samples. Returns {freq, confidence}; freq 0 = none.
    detect(buf) {
      const { dec, x, d, W, tauMin, tauMax, threshold } = this;
      for (let i = 0, k = 0; i < x.length; i++) {
        let s = 0;
        for (let j = 0; j < dec; j++) s += buf[k++];
        x[i] = s / dec;
      }
      let sum = 0, tau = -1, best = 1, bestTau = -1;
      d[0] = 1;
      for (let t = 1; t <= tauMax; t++) {
        let s = 0;
        for (let j = 0; j < W; j++) { const e = x[j] - x[j + t]; s += e * e; }
        sum += s;
        d[t] = sum > 1e-12 ? s * t / sum : 1;
        if (t <= tauMin) continue;
        // First local minimum under the threshold wins: this avoids sub-octaves.
        if (d[t - 1] < threshold && d[t] >= d[t - 1]) { tau = t - 1; best = d[tau]; break; }
        if (d[t] < best) { best = d[t]; bestTau = t; }
      }
      if (tau < 0) tau = bestTau;
      if (tau < tauMin || tau >= tauMax) return { freq: 0, confidence: 0 };
      // Sub-octave guard: breath noise or uneven vocal-fold pulses can make two or
      // three periods match slightly better than one. If a shorter lag is nearly as
      // good, that shorter lag is the pitch.
      let alt = 1;
      for (const k of [3, 2]) {
        const c = Math.round(tau / k); if (c - 1 <= tauMin) continue;
        let q = c; for (let t = c - 1; t <= c + 1; t++) if (d[t] < d[q]) q = t;
        if (k === 2) alt = d[q];
        if (d[q] < 0.32 && d[q] < best + 0.14) { tau = q; alt = d[q]; break; } // confidence stays that of the full match
      }
      // Refine at full rate.
      const w = W * dec, lo = Math.max(2, tau * dec - dec - 1), hi = tau * dec + dec + 1;
      const v = [];
      let mi = 0;
      for (let t = lo; t <= hi; t++) {
        let s = 0;
        for (let j = 0; j < w; j++) { const e = buf[j] - buf[j + t]; s += e * e; }
        v.push(s);
        if (s < v[mi]) mi = v.length - 1;
      }
      let lag = lo + mi;
      if (mi > 0 && mi < v.length - 1) {
        const a = v[mi - 1], b = v[mi], c = v[mi + 1], den = a - 2 * b + c;
        if (den > 0) lag += (a - c) / (2 * den);
      }
      return { freq: this.sr / lag, confidence: clamp(1 - best, 0, 1), alt };
    }
  };

  // Turns a stream of audio chunks into validated pitch frames.
  VJ.VoiceTracker = class {
    constructor(sampleRate) {
      this.yin = new VJ.YinDetector(sampleRate);
      this.sr = sampleRate;
      this.ring = new Float32Array(this.yin.size);
      this.floor = -62;        // running noise-floor estimate, dBFS
      this.sensitivity = 0.5;  // 0..1, user setting
      this.minConfidence = 0.72;
      this.reset();
    }
    reset() { this.open = false; this.raw = []; this.smooth = null; this.lost = 0; this.cycle = []; }
    get gate() {
      const margin = 14 - 10 * this.sensitivity, base = -44 - 16 * this.sensitivity;
      return clamp(this.floor + margin, base, -28);
    }
    // t is the audio-clock time at which the chunk ended.
    push(chunk, t) {
      const r = this.ring, n = chunk.length;
      if (n >= r.length) r.set(chunk.subarray(n - r.length));
      else { r.copyWithin(0, n); r.set(chunk, r.length - n); }
      let e = 0;
      const tail = Math.min(r.length, 1024);
      for (let i = r.length - tail; i < r.length; i++) e += r[i] * r[i];
      const db = 10 * Math.log10(e / tail + 1e-10);

      const gate = this.gate;
      this.open = this.open ? db > gate - 4 : db > gate;   // hysteresis
      let voiced = false, midi = null, freq = 0, confidence = 0, alt = 1, center = null;
      if (this.open) {
        ({ freq, confidence, alt = 1 } = this.yin.detect(r));
        if (freq > 0 && confidence >= this.minConfidence) {
          voiced = true;
          midi = VJ.freqToMidi(freq);
          // Do not fall an octave mid-note while the upper octave still fits.
          if (alt < 0.45 && this.raw.length && Math.abs(midi + 12 - median(this.raw)) < 1) { midi += 12; freq *= 2; }
        }
      }
      // Learn the noise floor only from frames that are not a voice.
      if (!voiced && confidence < 0.5) this.floor += (db - this.floor) * (db < this.floor ? 0.2 : 0.008);
      this.floor = clamp(this.floor, -90, -40);

      if (voiced) {
        this.lost = 0;
        this.raw.push(midi);
        if (this.raw.length > 5) this.raw.shift();
        const m = median(this.raw);            // removes one-frame octave blips
        this.smooth = this.smooth === null || Math.abs(m - this.smooth) > 0.8
          ? m : this.smooth + (m - this.smooth) * 0.45;
        // Centre of the last vibrato cycle (about 0.2 s), restarted on a new note.
        this.cycle.push({ t, m });
        while (t - this.cycle[0].t > 0.2) this.cycle.shift();
        if (this.cycle.length > 4 && this.cycle.slice(-4).every(x => Math.abs(x.m - this.cycle[0].m) > 1.6)) this.cycle = this.cycle.slice(-4);
        center = VJ.mean(this.cycle.map(x => x.m));
      } else if (++this.lost > 4) { this.cycle = []; this.raw = []; this.smooth = null; }

      return {
        t: t - this.ring.length / this.sr / 2,   // centre of the analysis window
        db, gate, voiced, confidence, freq, alt, center,
        midi: voiced ? median(this.raw) : null,
        smooth: voiced ? this.smooth : null,
      };
    }
  };
}
