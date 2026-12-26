/* node --test tests/ : checks pitch detection against synthetic voices of known pitch. */
const test = require('node:test');
const assert = require('node:assert');
const D = require('../js/dsp.js');

// Second-order low-pass / high-pass, as the app's BiquadFilterNodes apply them
function biquad(x, sr, type, f0, Q) {
  const w = (2 * Math.PI * f0) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * Q), a0 = 1 + al;
  const b1 = type === 'lp' ? 1 - c : -(1 + c), b0 = Math.abs(b1) / 2;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x.map((v) => {
    const y = (b0 * v + b1 * x1 + b0 * x2 + 2 * c * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = v; y2 = y1; y1 = y; return y;
  });
}
const chain = (x, sr) => biquad(biquad(biquad(x, sr, 'hp', 60, 0.707), sr, 'lp', 2000, 0.541), sr, 'lp', 2000, 1.307);

// Harmonic-rich voice with "ah" formants, optional vibrato and noise
function voice(freq, sr, secs, { noise = 0, vibrato = 0, formants = [700, 1200, 2600] } = {}) {
  const n = Math.floor(sr * secs), out = new Float32Array(n), rnd = D.seeded(7);
  const H = Math.min(40, Math.floor(sr * 0.45 / freq));
  const amps = Array.from({ length: H }, (_, h) => {
    const f = (h + 1) * freq;
    return formants.reduce((s, F, i) => s + 1 / (1 + ((f - F) / (90 + 40 * i)) ** 2) / (i + 1), 0.08) / (h + 1) ** 0.8;
  });
  const scale = 0.3 / amps.reduce((a, b) => a + b, 0);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const cents = vibrato * Math.sin((2 * Math.PI * 5.5 * i) / sr);
    ph += (2 * Math.PI * freq * 2 ** (cents / 1200)) / sr;
    let v = 0;
    for (let h = 0; h < H; h++) v += amps[h] * Math.sin((h + 1) * ph + h * h);
    out[i] = v * scale + noise * (rnd() * 2 - 1);
  }
  return out;
}
const sizeFor = (sr) => 2 ** Math.ceil(Math.log2(sr * 0.08));
const cents = (f, ref) => 1200 * Math.log2(f / ref);

for (const sr of [44100, 48000, 96000]) {
  for (const noise of [0, 0.02]) {
    test(`every semitone E2-C6 within 3 cents, sr=${sr} noise=${noise}`, () => {
      const N = sizeFor(sr), det = new D.PitchDetector(sr, N);
      let worst = 0;
      for (let m = 40; m <= 84; m++) {
        const f = D.midiToFreq(m + 0.17);
        const x = chain(voice(f, sr, 0.3, { noise }), sr);
        const r = det.detect(x.slice(x.length - N));
        const err = Math.abs(cents(r.freq, f));
        worst = Math.max(worst, err);
        assert.ok(err < 3, `${D.noteName(m)}: ${err.toFixed(2)} cents (${r.freq.toFixed(1)} Hz, want ${f.toFixed(1)})`);
        assert.ok(r.confidence > 0.8, `${D.noteName(m)}: confidence ${r.confidence}`);
      }
      console.log(`  worst error ${worst.toFixed(2)} cents`);
    });
  }
}

test('hum and a weak fundamental do not cause octave errors', () => {
  const sr = 48000, N = sizeFor(sr), det = new D.PitchDetector(sr, N);
  for (const formants of [[250, 2200, 3000], [400, 800, 2600], [300, 2300, 3000]])
    for (let m = 40; m <= 80; m++) {
      const f = D.midiToFreq(m), x = chain(voice(f, sr, 0.3, { formants, noise: 0.005 }), sr);
      assert.ok(Math.abs(cents(det.detect(x.slice(-N)).freq, f)) < 5, `${D.noteName(m)} ${formants}`);
    }
});

test('noise alone is rejected by the confidence threshold', () => {
  const sr = 48000, N = sizeFor(sr), det = new D.PitchDetector(sr, N), rnd = D.seeded(3);
  let pass = 0;
  for (let k = 0; k < 100; k++) {
    const x = chain(Float32Array.from({ length: N * 2 }, () => rnd() - 0.5), sr);
    if (det.detect(x.slice(-N)).confidence > 0.82) pass++;
  }
  assert.ok(pass <= 2, `${pass}% of noise frames passed`);
});

test('the synthesised piano is itself in tune', () => {
  const sr = 48000, N = sizeFor(sr), det = new D.PitchDetector(sr, N);
  for (let m = 40; m <= 81; m++) {
    const x = chain(D.renderPiano(D.midiToFreq(m), sr, 1)[0], sr);
    const err = cents(det.detect(x.slice(24000, 24000 + N)).freq, D.midiToFreq(m));
    assert.ok(Math.abs(err) < 6, `${D.noteName(m)}: ${err.toFixed(1)} cents`);
  }
});

function run(signal, opts) { // detector + smoother + tracker, frame by frame like the app
  const sr = 48000, N = sizeFor(sr), det = new D.PitchDetector(sr, N), sm = new D.PitchSmoother(), h = new D.HoldTracker(opts);
  const x = chain(signal, sr);
  for (let i = N; i < x.length; i += 960) {
    const r = det.detect(x.subarray(i - N, i)), t = (i / sr) * 1000;
    const s = h.push(t, sm.push(t, r.freq && r.confidence > 0.82 && r.rms > 0.003 ? D.freqToMidi(r.freq) : null));
    if (s.locked) return { t, ...s };
  }
  return null;
}
test('a held note locks after about one second, and vibrato scores its centre', () => {
  const a = run(voice(D.midiToFreq(57.1), 48000, 2), { target: 57 });
  assert.ok(a.t > 1000 && a.t < 1300, `locked at ${a.t}`);
  assert.ok(Math.abs((a.midi - 57) * 100 - 10) < 3);
  const v = run(voice(D.midiToFreq(57), 48000, 3, { vibrato: 50 }), { target: 57 });
  assert.ok(v && Math.abs(v.midi - 57) * 100 < 8, JSON.stringify(v));
});
test('a wrong note needs two seconds; a slide never locks', () => {
  const w = run(voice(D.midiToFreq(59), 48000, 3), { target: 57 });
  assert.ok(w.t > 2000 && w.t < 2300 && !w.onTarget);
  const h = new D.HoldTracker({ target: 60 });
  for (let t = 0; t < 4000; t += 20) assert.ok(!h.push(t, 57 + t / 1000 * 1.2).locked);
});
test('scoring bands and streak bonus', () => {
  assert.deepStrictEqual([0, 15, -15, 15.1, 30, 30.1, -50, 50.1].map(D.pointsFor), [100, 100, 100, 75, 75, 50, 50, 0]);
  assert.deepStrictEqual([0, 1, 2, 5, 6, 10].map(D.streakBonus), [0, 0, 10, 40, 50, 50]);
});
test('note pools and rounds', () => {
  const range = { lo: 48, hi: 69 };
  assert.ok(D.notePool('beginner', range, null).every((m) => !D.isBlack(m) && m >= 48 && m <= 69));
  assert.strictEqual(D.notePool('intermediate', range, 4)[0], 60);
  assert.ok(D.notePool('advanced', range, null).length > 13);
  const pool = D.notePool('expert', range, null), rs = D.buildRounds('expert', pool, D.seeded(1));
  assert.strictEqual(rs.length, 10);
  assert.ok(rs.every((s) => s.length >= 3 && s.every((m, i) => pool.includes(m) && (!i || (m !== s[i - 1] && Math.abs(m - s[i - 1]) <= 7)))));
  assert.deepStrictEqual(rs, D.buildRounds('expert', pool, D.seeded(1)));
});
