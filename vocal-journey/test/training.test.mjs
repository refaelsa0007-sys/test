import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/music.js'; import '../js/exercises.js'; import '../js/scoring.js'; import '../js/ear.js'; import '../js/storage.js'; import '../js/training.js';
const VJ = globalThis.VJ;
const mem = () => { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } }; };
const setup = (low, high, s = {}) => { const st = new VJ.Store(mem()); st.setRange(low, high, 'test'); st.set(s); return st; };

test('ladder climbs by semitones to the limit, then descends to the start', () => {
  const st = setup(50, 69), ex = VJ.LIBRARY.find(e => e.id === 'five-major'), L = new VJ.KeyLadder({ ex }, st.data.range, st.settings);
  const seen = [L.root]; while (!L.done) { L.succeed(0.1); if (!L.done) seen.push(L.root); }
  assert.equal(Math.max(...seen) + ex.max, 69); assert.equal(seen[0], seen.at(-1));
  for (let i = 1; i < seen.length; i++) assert.equal(Math.abs(seen[i] - seen[i - 1]), 1);
});
test('no plan or ladder ever leaves the comfortable range, whatever the results', () => {
  for (let k = 0; k < 1500; k++) {
    const low = 40 + Math.floor(Math.random() * 20), high = low + 7 + Math.floor(Math.random() * 20);
    const st = setup(low, high, { difficulty: ['gentle', 'steady', 'advanced'][k % 3], startOffset: Math.floor(Math.random() * 13) - 6 });
    const modes = VJ.MODES.filter(m => !m.view), plan = VJ.buildPlan(st, { mode: modes[k % modes.length].id, minutes: [5, 10, 15, 20][k % 4] });
    assert.ok(plan.blocks.some(b => b.role === 'main'), `main blocks for ${modes[k % modes.length].id} ${low}-${high}`);
    for (const b of plan.blocks) {
      if (b.role === 'rest' || b.memory && !VJ.fits(b.ex, st.data.range)) continue;
      const L = new VJ.KeyLadder(b, st.data.range, st.settings); let n = 0;
      while (!L.done) { assert.ok(L.root + b.ex.min >= low && L.root + b.ex.max <= high, `${b.ex.id} ${L.root}`); if (Math.random() < 0.6) L.succeed(n / 40); else L.fail(false); assert.ok(++n < 400); }
    }
  }
});
test('struggling: retry, slower, easier key, then move on', () => {
  const st = setup(50, 70), L = new VJ.KeyLadder({ ex: VJ.LIBRARY[2] }, st.data.range, st.settings);
  L.succeed(0); L.succeed(0); const r = L.root;
  assert.ok(L.fail().retry); assert.ok(L.fail().slower); assert.ok(L.slow < 1);
  assert.ok(L.fail().easier); assert.ok(L.root < r); assert.ok(L.fail().gaveUp);
});
test('plans fill the requested time and include cooldown and rest', () => {
  const st = setup(48, 69);
  for (const m of [5, 10, 15, 20]) { const p = VJ.buildPlan(st, { minutes: m }), s = p.blocks.reduce((a, b) => a + b.budget, 0); assert.ok(Math.abs(s - m * 60) < 45, m + ' ' + s); assert.equal(p.blocks.at(-1).role, 'cooldown'); assert.equal(p.blocks.some(b => b.role === 'rest'), m > 5); }
});
test('recording, streak, badges, damaged saves', () => {
  const b = mem(), st = new VJ.Store(b); st.setRange(48, 69);
  const result = { ok: true, overall: 96, pitch: 95, timing: 90, stability: 92, completion: 100, notes: [{ matched: true, pitch: 99, midi: 60 }] };
  const r = st.recordSession({ mode: 'warmup', seconds: 300, blocks: [{ completed: true }], attempts: [{ exId: 'five-major', name: 'x', root: 60, result }] });
  assert.equal(r.high, 60); assert.ok(r.badges.length >= 2); assert.equal(st.streak(), 1);
  const st2 = new VJ.Store(b); assert.equal(st2.data.sessions.length, 1); st2.importText(st.exportText());
  assert.throws(() => st2.importText('{}')); b.setItem('vocal-journey-v1', '{oops'); assert.equal(new VJ.Store(b).data.xp, 0);
  assert.ok(VJ.recommend(st).length === 3);
});
test('ear questions are valid at every level and sung targets stay in range', () => {
  for (const k of VJ.EAR) for (let l = 1; l <= VJ.earMax(k.id); l++) for (let i = 0; i < 200; i++) {
    const low = 40 + i % 20, R = { low, high: low + 7 + i % 14 }, q = VJ.earQuestion(k.id, l, R);
    assert.ok(q.events.length && q.explain);
    if (k.sing) { assert.ok(q.target >= R.low && q.target <= R.high && q.events[0].m >= R.low); assert.ok(VJ.earJudge(q, q.target + 12.1).right); assert.ok(!VJ.earJudge(q, q.target + 1).right); }
    else assert.ok(q.options.some(o => o.id === q.answer) && new Set(q.options.map(o => o.id)).size === q.options.length);
  }
  const s = { level: 1, run: 0 }; [1, 1, 1].forEach(() => VJ.earStep(s, true, 5)); assert.equal(s.level, 2); [1, 1].forEach(() => VJ.earStep(s, false, 5)); assert.equal(s.level, 1);
});
test('in a normal session each exercise really travels through keys', () => {
  for (const [lo, hi] of [[48, 67], [43, 62], [50, 72]]) for (const minutes of [5, 10, 15, 20]) for (const mode of ['warmup', 'pitch', 'lower', 'sustain']) {
    const st = setup(lo, hi), plan = VJ.buildPlan(st, { mode, minutes });
    for (const b of plan.blocks.filter(b => b.role === 'main')) {
      const L = new VJ.KeyLadder(b, st.data.range, st.settings), beats = b.ex.steps.reduce((s, x) => s + x.beats, 0), beat = 60 / b.ex.bpm, keys = new Set([L.root]);
      let used = 8 + beats * beat;
      while (!L.done) { used += (4 + beats) * beat + 1.7; L.succeed(used / b.budget); if (!L.done) keys.add(L.root); }
      const room = Math.abs(L.outLimit - L.start) + 1;
      assert.ok(keys.size >= Math.min(room, 5), `${mode} ${minutes} ${b.ex.id}: ${keys.size} keys of ${room}, budget ${Math.round(b.budget)}`);
    }
  }
});
