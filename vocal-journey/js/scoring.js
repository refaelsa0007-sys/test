// Scoring engine: matches a sung pitch contour to an ordered melody.
{
  const { median, mean, clamp, foldOctave } = VJ;
  VJ.DIFFICULTY = {
    gentle:   { name: 'Gentle',   full: 25, zero: 130, onFull: 0.09, onZero: 0.4,  pass: 62, minPitch: 45 },
    steady:   { name: 'Steady',   full: 18, zero: 100, onFull: 0.06, onZero: 0.28, pass: 70, minPitch: 55 },
    advanced: { name: 'Advanced', full: 12, zero: 70,  onFull: 0.04, onZero: 0.2,  pass: 78, minPitch: 65 },
  };
  const ramp = (x, full, zero) => 100 * clamp(1 - (x - full) / (zero - full), 0, 1);

  // Monotonic alignment (Viterbi): each voiced frame is given to one target
  // note, never going backwards. Pitch decides; time breaks ties.
  VJ.align = (frames, notes, beat) => {
    const F = frames.length, N = notes.length;
    const back = new Int16Array(F * N);
    let prev = new Float64Array(N), cur = new Float64Array(N);
    const cost = (f, n) => {
      const d = f.midi - n.midi;
      const pitch = Math.min(Math.abs(d), Math.abs(foldOctave(d)) + 0.6, 3);
      const early = n.start - 0.12 - f.t, late = f.t - (n.start + n.slot + 0.12);
      return pitch + 1.6 * Math.max(0, early, late) / beat;
    };
    for (let n = 0; n < N; n++) prev[n] = cost(frames[0], notes[n]) + 1.5 * n;
    for (let i = 1; i < F; i++) {
      for (let n = 0; n < N; n++) {
        let b = Infinity, bi = n;
        for (let p = n; p >= 0; p--) {
          const c = prev[p] + (p === n ? 0 : 0.3 + 1.5 * (n - p - 1));
          if (c < b) { b = c; bi = p; }
        }
        cur[n] = b + cost(frames[i], notes[n]);
        back[i * N + n] = bi;
      }
      [prev, cur] = [cur, prev];
    }
    const path = new Int16Array(F);
    let s = 0;
    for (let n = 1; n < N; n++) if (prev[n] < prev[s]) s = n;
    for (let i = F - 1; i >= 0; i--) { path[i] = s; if (i) s = back[i * N + s]; }
    return path;
  };

  // Repeated notes have no pitch change to mark the new onset, so look for an
  // energy dip or a silence near the expected boundary. Returns null if none.
  const findReonset = (all, a, b) => {
    const w = Math.min(a.slot, b.slot) * 0.4;
    const z = all.filter(f => f.t > b.start - w && f.t < b.start + w);
    if (z.length < 5) return null;
    const hasGap = z.some(f => !f.voiced);
    let k = 0;
    z.forEach((f, i) => { if (f.db < z[k].db) k = i; });
    const before = Math.max(...z.slice(0, k + 1).map(f => f.db)), after = Math.max(...z.slice(k).map(f => f.db));
    if (!hasGap && Math.min(before, after) - z[k].db < 2.5) return null;
    for (let i = k; i < z.length; i++) if (z[i].voiced && z[i].db > z[k].db + 1) return z[i].t;
    return null;
  };

  const smoothOver = (fr, w) => fr.map(f => mean(fr.filter(g => Math.abs(g.t - f.t) <= w / 2).map(g => g.midi)));
  // Vibrato: a regular 3.5 to 8.5 Hz wave around the note. Returns null if there is none.
  VJ.findVibrato = fr => {
    if (fr.length < 12 || fr[fr.length - 1].t - fr[0].t < 0.35) return null;
    const base = smoothOver(fr, 0.2), x = fr.map((f, i) => f.midi - base[i]);
    const amp = Math.sqrt(2 * mean(x.map(v => v * v)));
    if (amp < 0.12) return null;
    const cross = [];
    for (let i = 1; i < x.length; i++) if (x[i - 1] <= 0 && x[i] > 0) { const t = fr[i - 1].t + (fr[i].t - fr[i - 1].t) * -x[i - 1] / (x[i] - x[i - 1]); if (!cross.length || t - cross[cross.length - 1] > 0.08) cross.push(t); }
    if (cross.length < 3) return null;
    const gaps = cross.slice(1).map((t, i) => t - cross[i]), g = median(gaps), rate = 1 / g;
    if (rate < 3.5 || rate > 8.5 || gaps.filter(v => Math.abs(v - g) < g * 0.35).length < gaps.length * 0.65) return null;
    return { rate, extent: amp * 100, period: g };
  };
  // The held pitch: its centre, its slow wander in cents, and any vibrato. Averaging
  // over whole vibrato cycles means vibrato never costs pitch or stability points.
  const holdOf = fr => {
    const vib = VJ.findVibrato(fr), len = fr[fr.length - 1].t - fr[0].t, w = vib ? vib.period : 0.18;
    const mid = f => f.t - fr[0].t >= w * 0.48 && fr[fr.length - 1].t - f.t >= w * 0.48;
    const s = smoothOver(fr, w).filter((_, i) => mid(fr[i]));
    if (fr.length < 8 || len < 0.28 || s.length < 3) return { center: median(fr.map(f => f.midi)), wander: null, vib: null };
    const m = mean(s);
    return { center: vib ? median(s) : median(fr.map(f => f.midi)), wander: 100 * Math.sqrt(mean(s.map(v => (v - m) ** 2))), vib };
  };

  VJ.heldPitch = fr => holdOf(fr).center;

  // frames: tracker frames with t in seconds from the start of the phrase.
  VJ.evaluate = (frames, melody, difficulty = 'steady', shift = 0) => {
    const { notes, beat } = melody, D = VJ.DIFFICULTY[difficulty];
    // A frame an octave under the expected note, whose upper octave fits the sound
    // almost as well, is a detector ambiguity. Resolve it with the melody.
    const v = frames.filter(f => f.voiced && f.t > -0.35).map(f => {
      if (!((f.alt ?? 1) < 0.45)) return f;
      const n = notes.find(n => f.t < n.start + n.slot) || notes[notes.length - 1];
      return Math.abs(f.midi + 12 - n.midi) < 1.5 ? { ...f, midi: f.midi + 12 } : f;
    });
    const voicedSec = v.length * (frames.length > 1 ? (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1) : 0);
    if (v.length < 6 || voicedSec < 0.12) return { noVoice: true, ok: false, overall: 0, pitch: 0, timing: 0, stability: null, completion: 0, notes: notes.map(n => ({ ...n, sung: false, matched: false })) };

    // Align on a lightly smoothed contour so a wide vibrato cannot trip into the next note.
    const line = v.map((f, i) => { const near = []; for (let k = i; k >= 0 && f.t - v[k].t <= 0.05; k--) near.push(v[k].midi); for (let k = i + 1; k < v.length && v[k].t - f.t <= 0.05; k++) near.push(v[k].midi); return { t: f.t, midi: mean(near) }; });
    const path = VJ.align(line, notes, beat);
    const hop = voicedSec / v.length;
    const out = notes.map(n => {
      const fr = v.filter((_, i) => path[i] === n.i);
      const need = Math.max(0.07, 0.3 * n.dur), dur = fr.length * hop;
      if (dur < 0.05) return { ...n, sung: false, matched: false, fr };
      // Ignore the glide in and the release when judging pitch.
      const a = fr[0].t, z = fr[fr.length - 1].t, len = z - a;
      const core = fr.filter(f => f.t >= a + Math.min(0.09, len * 0.25) && f.t <= z - Math.min(0.05, len * 0.12));
      const use = core.length >= 3 ? core : fr;
      const hold = holdOf(use);
      const raw = hold.center - n.midi;
      const cents = foldOctave(raw) * 100;
      const octave = Math.abs(cents) <= 100 ? Math.round(raw / 12) : 0;
      return {
        ...n, fr, sung: true, onset: a, end: z, sungDur: dur, sungMidi: n.midi + raw,
        cents: octave ? cents : raw * 100, octave,
        matched: !octave && Math.abs(raw) <= 1 && dur >= need,
        pitch: octave ? 0 : ramp(Math.abs(raw * 100), D.full, D.zero),
        wander: hold.wander, vibrato: hold.vib, held: dur / n.dur,
      };
    });
    // Onset timing. A repeated note with no audible restart is left unmeasured.
    for (let i = 0; i < out.length; i++) {
      const o = out[i];
      if (!o.sung) continue;
      if (i && notes[i - 1].midi === o.midi) {
        const r = findReonset(frames, notes[i - 1], notes[i]);
        o.onset = r; if (r === null) continue;
      }
      o.dev = o.onset - o.start;
    }
    const sung = out.filter(o => o.sung), timed = sung.filter(o => o.dev !== undefined);
    const lag = timed.length ? median(timed.map(o => o.dev)) : 0;
    // A steady overall delay costs less than uneven rhythm.
    timed.forEach(o => { o.onTime = ramp(Math.abs(o.dev - lag) + 0.6 * Math.max(0, Math.abs(lag) - 0.1), D.onFull, D.onZero); });
    const long = sung.map(o => 100 * clamp(1 - Math.max(0, 0.75 - o.held) / 0.6 - Math.max(0, o.held - 1.6) / 1.5, 0, 1));
    const pitch = mean(sung.map(o => o.pitch));
    const timing = timed.length ? 0.7 * mean(timed.map(o => o.onTime)) + 0.3 * mean(long) : mean(long);
    const w = sung.filter(o => o.wander !== null);
    w.forEach(o => { o.stability = ramp(o.wander, 14, 85); });
    const stability = w.length ? mean(w.map(o => o.stability)) : null;
    const completion = 100 * out.filter(o => o.matched).length / out.length;
    const parts = [[pitch, 0.45], [timing, 0.2], [completion, 0.2]];
    if (stability !== null) parts.push([stability, 0.15]);
    const overall = parts.reduce((s, [x, k]) => s + x * k, 0) / parts.reduce((s, p) => s + p[1], 0);

    let octaveShift = shift;
    for (const k of [-2, -1, 1, 2]) if (!shift && out.filter(o => o.octave === k).length >= 0.6 * out.length) {
      // The whole phrase in another octave is the same tune: score it there.
      const r = VJ.evaluate(frames, { ...melody, notes: notes.map(n => ({ ...n, midi: n.midi + 12 * k })) }, difficulty, k);
      r.notes.forEach((n, i) => { n.midi = notes[i].midi; });
      return r;
    }
    const avgCents = mean(sung.filter(o => !o.octave).map(o => o.cents));
    const ok = overall >= D.pass && completion >= 75 && pitch >= D.minPitch;
    out.forEach(o => { delete o.fr; });
    const vibrato = out.filter(o => o.vibrato).length;
    const r = { ok, vibrato, overall, pitch, timing, stability, completion, lag, octaveShift, avgCents, notes: out };
    r.stars = !ok ? 0 : overall >= 92 ? 3 : overall >= 82 ? 2 : 1;
    r.message = VJ.feedback(r);
    return r;
  };

  // One specific, useful sentence.
  VJ.feedback = r => {
    if (r.octaveShift && r.ok) return `In tune, in your own octave.`;
    const missed = r.notes.filter(n => !n.matched);
    const worst = r.notes.filter(n => n.sung && !n.octave).sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))[0];
    if (r.ok) {
      if (r.vibrato && r.overall >= 80) return 'Lovely. Centered, with a natural vibrato.';
      if (r.overall >= 92) return 'Beautifully centered. Every note landed.';
      if (r.pitch < r.timing && worst && Math.abs(worst.cents) > 20) return `Good. ${VJ.noteName(worst.midi)} was a touch ${worst.cents > 0 ? 'sharp' : 'flat'}.`;
      if (r.timing < 75) return r.lag > 0.15 ? 'Good pitch. Start a little sooner next time.' : 'Good pitch. Keep the rhythm even.';
      if (r.stability !== null && r.stability < 75) return 'Good. Hold each note a little steadier.';
      return 'Well sung, clear and even.';
    }
    if (missed.length > r.notes.length / 2 && Math.abs(r.avgCents) > 45) return `The phrase sat ${r.avgCents > 0 ? 'above' : 'below'} the piano. Listen for the first note.`;
    if (Math.abs(r.avgCents) > 30) return `Consistently ${r.avgCents > 0 ? 'sharp' : 'flat'} by about ${Math.round(Math.abs(r.avgCents))} cents. Match the piano, then sing.`;
    if (missed.length) return `Listen again for ${[...new Set(missed.map(n => VJ.noteName(n.midi)))].slice(0, 3).join(', ')}.`;
    if (r.timing < 60) return 'The notes are there. Follow the beat more closely.';
    return worst ? `Aim ${worst.cents > 0 ? 'a little lower' : 'a little higher'} on ${VJ.noteName(worst.midi)}.` : 'Close. One more time.';
  };
}
