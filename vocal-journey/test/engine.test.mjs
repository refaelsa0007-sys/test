// Engine tests: node --test vocal-journey/test/engine.test.mjs
// The synthetic voice here exists only to verify the analyser; the app never uses one.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/music.js'; import '../js/pitch.js'; import '../js/exercises.js'; import '../js/scoring.js';
const VJ = globalThis.VJ;

// Voice-like source: harmonics with 1/n rolloff, optional vibrato, background noise.
export function sing(segs, total, { sr = 48000, noise = 0.001, vib = 0, amp = 0.2, weakF0 = false } = {}) {
  const x = new Float32Array(Math.ceil(total * sr));
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr, s = segs.find(s => t >= s.t0 && t < s.t1);
    x[i] = (Math.random() * 2 - 1) * noise;
    if (!s) continue;
    const m = s.midi + vib * Math.sin(2 * Math.PI * 5.5 * t);
    ph += 2 * Math.PI * VJ.midiToFreq(m) / sr;
    const env = Math.min(1, (t - s.t0) / 0.02, (s.t1 - t) / 0.02);
    let v = 0;
    for (let h = 1; h <= 8; h++) v += Math.sin(h * ph) / h * (weakF0 && h === 1 ? 0.15 : 1);
    x[i] += amp * env * v;
  }
  return x;
}
export function track(x, sr = 48000, off = 0) {
  const tr = new VJ.VoiceTracker(sr), out = [];
  for (let i = 0; i + 512 <= x.length; i += 512) { const f = tr.push(x.subarray(i, i + 512), (i + 512) / sr); f.t -= off; out.push(f); }
  return out;
}
const PRE = 0.5;
function perform(ex, root, mod = n => n, opt) {
  const mel = VJ.realize(ex, root, ex.bpm);
  const segs = mel.notes.map(n => mod({ midi: n.midi, t0: PRE + n.start, t1: PRE + n.start + n.dur * 0.97, i: n.i })).filter(Boolean);
  return VJ.evaluate(track(sing(segs, mel.total + PRE + 0.8, opt), opt?.sr, PRE), mel, 'steady');
}
const ex = id => VJ.LIBRARY.find(e => e.id === id);

test('YIN is within 3 cents from E2 to C6 at common sample rates', () => {
  for (const sr of [44100, 48000, 96000]) for (let m = 40; m <= 84; m++) for (const weakF0 of [false, true]) {
    const d = new VJ.YinDetector(sr), x = sing([{ midi: m + 0.13, t0: 0, t1: 1 }], 0.3, { sr, weakF0 });
    const r = d.detect(x.subarray(4800, 4800 + d.size)), err = (VJ.freqToMidi(r.freq) - m - 0.13) * 100;
    assert.ok(Math.abs(err) < 3, `${sr} ${m} weak=${weakF0}: ${err.toFixed(2)} cents`);
    assert.ok(r.confidence > 0.9);
  }
});
test('silence and noise are not a voice', () => {
  for (const noise of [0, 0.001, 0.02, 0.1]) assert.ok(track(sing([], 2, { noise })).filter(f => f.voiced).length < 3, 'noise ' + noise);
});
test('library: 20+ distinct patterns, transposition keeps intervals', () => {
  assert.ok(VJ.LIBRARY.length >= 20);
  assert.equal(new Set(VJ.LIBRARY.map(e => e.id)).size, VJ.LIBRARY.length);
  for (const e of VJ.LIBRARY) { const a = VJ.realize(e, 60, 90), b = VJ.realize(e, 67, 90); a.notes.forEach((n, i) => assert.equal(b.notes[i].midi - n.midi, 7)); }
});
test('every library exercise passes when sung correctly, in low and high keys', () => {
  for (const e of VJ.LIBRARY) for (const root of [45, 64]) {
    const r = perform(e, root);
    assert.ok(r.ok && r.overall > 88 && r.completion === 100, `${e.id}@${root}: ${JSON.stringify({ ...r, notes: r.notes.map(n => [n.midi, n.matched, Math.round(n.cents), n.dev?.toFixed(2)]) })}`);
  }
});
test('vibrato is accepted', () => { const r = perform(ex('long-tone'), 60, n => n, { vib: 0.4 }); assert.ok(r.ok && r.stability > 80 && r.pitch > 85, JSON.stringify(r)); });
test('flat singing loses pitch points and reports the direction', () => {
  const r = perform(ex('five-major'), 60, n => ({ ...n, midi: n.midi - 0.6 }));
  assert.ok(!r.ok); assert.ok(Math.abs(r.avgCents + 60) < 8, 'avg ' + r.avgCents);
});
test('a phrase sung in another octave passes and is reported; one stray octave note is not', () => {
  for (const k of [-1, 1]) { const r = perform(ex('five-major'), 60, n => ({ ...n, midi: n.midi + 12 * k })); assert.equal(r.octaveShift, k); assert.ok(r.ok && r.pitch > 90); assert.equal(r.notes[0].midi, 60); }
  const r = perform(ex('five-major'), 60, n => n.i === 4 ? { ...n, midi: n.midi - 12 } : n);
  assert.equal(r.octaveShift, 0); assert.equal(r.notes[4].octave, -1); assert.ok(!r.notes[4].matched);
});
// Rough voice: every second glottal pulse is weaker, plus breath noise. Naive YIN drops an octave here.
function rough(midi, sec, { alt = 0.2, breath = 0.03, vib = 0, rate = 5.5, sr = 48000 } = {}) {
  const x = new Float32Array(sec * sr); let ph = 0, pulse = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    ph += VJ.midiToFreq(midi + vib * Math.sin(2 * Math.PI * rate * i / sr)) / sr;
    let e = 0; if (ph >= 1) { ph -= 1; pulse++; e = pulse % 2 ? 1 : 1 - alt; }
    e += (Math.random() * 2 - 1) * breath;
    const y = e + 1.86 * y1 - 0.88 * y2; y2 = y1; y1 = y; x[i] = y * 0.03;
  }
  return x;
}
test('a rough or breathy voice is not reported an octave low', () => {
  for (let m = 43; m <= 76; m += 3) for (const alt of [0, 0.15, 0.3]) {
    const f = track(rough(m, 1.2, { alt })).slice(20).filter(f => f.voiced), low = f.filter(f => f.midi < m - 6).length;
    assert.ok(f.length > 50 && low / f.length < 0.03, `${VJ.noteName(m)} alt=${alt}: ${low}/${f.length} low`);
  }
});
test('vibrato of any normal width and speed keeps full marks', () => {
  for (const vib of [0.3, 0.6, 1]) for (const rate of [4.5, 5.5, 7]) {
    const mel = VJ.realize(ex('long-steps'), 57, 76), segs = mel.notes.map(n => ({ midi: n.midi, t0: PRE + n.start, t1: PRE + n.start + n.dur * 0.97 }));
    const sr = 48000, x = sing(segs, mel.total + 1.3); let ph = 0;
    for (let i = 0; i < x.length; i++) { const t = i / sr, s = segs.find(s => t >= s.t0 && t < s.t1); x[i] = 0; if (!s) continue; ph += 2 * Math.PI * VJ.midiToFreq(s.midi + vib * Math.sin(2 * Math.PI * rate * t)) / sr; for (let h = 1; h < 7; h++) x[i] += 0.15 * Math.sin(h * ph) / h * Math.min(1, (t - s.t0) / 0.02, (s.t1 - t) / 0.02); }
    const r = VJ.evaluate(track(x, sr, PRE), mel);
    assert.ok(r.ok && r.pitch > 92 && r.stability > 85 && r.vibrato === 3, `±${vib} at ${rate} Hz: ${JSON.stringify({ p: r.pitch, s: r.stability, v: r.vibrato, n: r.notes.map(n => [n.cents, n.wander, n.vibrato]) })}`);
  }
});
test('slow wobble and drift are still marked as unsteady', () => {
  const r = perform(ex('long-tone'), 60, n => n), w = VJ.evaluate(track(rough(60, 6, { vib: 0.6, rate: 1.2 }), 48000, 0), VJ.realize(ex('long-tone'), 60, 72));
  assert.ok(r.stability > 95 && w.stability < 70, `${w.stability}`); assert.equal(w.vibrato, 0);
});
test('a wrong note is located', () => {
  const r = perform(ex('arp-major'), 60, n => n.i === 2 ? { ...n, midi: n.midi - 2 } : n);
  assert.deepEqual(r.notes.map(n => n.matched), [true, true, false, true, true]);
});
test('monotone, missing notes and silence fail', () => {
  assert.ok(!perform(ex('five-major'), 60, n => ({ ...n, midi: 60 })).ok);
  assert.ok(!perform(ex('five-major'), 60, n => n.i < 4 ? n : null).ok);
  assert.ok(perform(ex('five-major'), 60, () => null).noVoice);
});
test('uneven rhythm scores below a steady late start', () => {
  const late = perform(ex('five-major'), 60, n => ({ ...n, t0: n.t0 + 0.12, t1: n.t1 + 0.12 }));
  const uneven = perform(ex('five-major'), 60, n => { const k = (n.i % 2 ? 1 : 0) * 0.25; return { ...n, t0: n.t0 + k, t1: n.t1 + k / 2 + 0.05 * k }; });
  assert.ok(late.timing > uneven.timing + 10, `${late.timing} vs ${uneven.timing}`); assert.ok(late.ok);
});
test('generated melodies are singable and the asked length', () => {
  for (let n = 3; n < 10; n++) for (let k = 0; k < 50; k++) { const m = VJ.generateMelody(n); assert.equal(m.steps.length, n); assert.ok(m.min >= 0 && m.max <= 12); }
});
test('every pattern ends on the beat', () => {
  for (const e of VJ.LIBRARY) { const t = e.steps.slice(0, -1).reduce((s, x) => s + x.beats, 0); assert.equal(t % 1, 0, e.id); }
});
test('a very rough voice still matches the note it sings, not the octave below', () => {
  for (const m of [49, 55, 61, 67]) for (const breath of [0.01, 0.03]) {
    const mel = VJ.realize(ex('long-tone'), m, 120), r = VJ.evaluate(track(rough(m, 3, { alt: 0.45, breath }), 48000, 0), mel);
    assert.equal(r.octaveShift, 0, VJ.noteName(m)); assert.ok(r.notes[0].matched);
  }
});
