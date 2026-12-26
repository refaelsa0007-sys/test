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
test('octave errors are detected, not scored as correct', () => {
  const r = perform(ex('five-major'), 64, n => ({ ...n, midi: n.midi - 12 }));
  assert.equal(r.octaveShift, -1); assert.ok(!r.ok);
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
