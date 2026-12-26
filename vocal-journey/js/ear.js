// Ear training: question generator, adaptive levels and sung-answer listener.
{
  const { median, foldOctave, noteName } = VJ;
  const pick = (a, r) => a[Math.floor(r() * a.length)];
  VJ.INTERVALS = { 1: ['Minor second', 'One key up. Tense and close.'], 2: ['Major second', 'A normal scale step.'], 3: ['Minor third', 'The dark, sad third.'], 4: ['Major third', 'The bright third of a major chord.'], 5: ['Perfect fourth', 'Strong, with a pull upward.'], 6: ['Tritone', 'Exactly half an octave. Restless.'], 7: ['Perfect fifth', 'Open and very stable.'], 8: ['Minor sixth', 'Wide and wistful.'], 9: ['Major sixth', 'Wide, warm and bright.'], 10: ['Minor seventh', 'Wants to fall back down.'], 11: ['Major seventh', 'One key below the octave. Sharp tension.'], 12: ['Octave', 'The same note, higher.'] };
  VJ.CHORDS = { maj: ['Major', [0, 4, 7], 'Bright and settled.'], min: ['Minor', [0, 3, 7], 'Darker. Only the middle note is lower.'], dim: ['Diminished', [0, 3, 6], 'Tight and unstable.'], aug: ['Augmented', [0, 4, 8], 'Floating, with no clear home.'], dom: ['Dominant seventh', [0, 4, 7, 10], 'Major with a pull to resolve.'], maj7: ['Major seventh', [0, 4, 7, 11], 'Soft and dreamy.'] };
  const DEGREES = { 0: ['Do', '1, home'], 2: ['Re', '2, leans to Do or Mi'], 4: ['Mi', '3, gives the key its brightness'], 5: ['Fa', '4, pulls down to Mi'], 7: ['Sol', '5, strong and open'], 9: ['La', '6, soft and a little sad'], 11: ['Ti', '7, pulls up to Do'] };
  const LV = {
    interval: [[4, 7, 12], [2, 4, 5, 7, 12], [2, 3, 4, 5, 7, 12], [2, 3, 4, 5, 7, 9, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
    chord: [['maj', 'min'], ['maj', 'min', 'dim'], ['maj', 'min', 'dim', 'aug'], ['maj', 'min', 'dim', 'aug', 'dom'], ['maj', 'min', 'dim', 'aug', 'dom', 'maj7']],
    degree: [[0, 4, 7], [0, 2, 4, 5, 7], [0, 2, 4, 5, 7, 9, 11]],
    compare: [100, 60, 40, 25, 15, 10, 6],
    match: [50, 40, 30, 25], singint: [[2, 4, 7], [2, 4, 5, 7, 12], [2, 3, 4, 5, 7, 9, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  };
  VJ.EAR = [
    { id: 'match', name: 'Match the pitch', sing: true, desc: 'Hear one note, sing it and hold it.', trains: 'Hearing a note and finding it with your voice' },
    { id: 'singint', name: 'Sing the interval', sing: true, desc: 'Hear a low note, sing the interval above it.', trains: 'Imagining a note before you sing it' },
    { id: 'interval', name: 'Name the interval', desc: 'Two notes. How far apart are they?', trains: 'Recognizing distances between notes' },
    { id: 'chord', name: 'Name the chord', desc: 'Major, minor, diminished and more.', trains: 'Hearing harmony' },
    { id: 'degree', name: 'Find the scale degree', desc: 'Hear the key, then name the note as Do, Re, Mi…', trains: 'Feeling where a note sits in a key' },
    { id: 'compare', name: 'Higher or lower', desc: 'Two notes that get closer and closer.', trains: 'Fine pitch discrimination' },
  ];
  VJ.earMax = k => LV[k].length;

  // events: what to play. target: the note to sing. options/answer: the choices.
  VJ.earQuestion = (kind, level, range, r = Math.random) => {
    const lv = LV[kind][Math.min(level, LV[kind].length) - 1];
    const root = 53 + Math.floor(r() * 10), ev = (m, at, dur, cents = 0) => ({ m, at, dur, cents });
    if (kind === 'match') { const t = range.low + 2 + Math.floor(r() * Math.max(1, range.high - range.low - 3)); return { kind, prompt: 'Listen, then sing this note', target: t, tol: lv, events: [ev(t, 0, 1.4)], len: 1.6, explain: `The note was ${noteName(t)}.` }; }
    if (kind === 'singint') {
      const iv = pick(lv.filter(i => i <= range.high - range.low), r), lo = range.low + Math.floor(r() * (range.high - range.low - iv + 1));
      return { kind, prompt: `Sing a ${VJ.INTERVALS[iv][0].toLowerCase()} above this note`, target: lo + iv, tol: 50, events: [ev(lo, 0, 1.4)], len: 1.6, full: [ev(lo, 0, 0.8), ev(lo + iv, 0.9, 1.4)], explain: `${VJ.INTERVALS[iv][0]}: ${noteName(lo)} to ${noteName(lo + iv)}. ${VJ.INTERVALS[iv][1]}` };
    }
    if (kind === 'interval') {
      const iv = pick(lv, r), down = level >= 3 && r() < 0.4, play = i => down ? [ev(root + i, 0, 0.8), ev(root, 0.9, 1.3)] : [ev(root, 0, 0.8), ev(root + i, 0.9, 1.3)];
      return { kind, prompt: `Which interval is this${down ? ' (going down)' : ''}?`, events: play(iv), as: id => play(+id), len: 2.2, options: lv.map(i => ({ id: String(i), label: VJ.INTERVALS[i][0] })), answer: String(iv), explain: `${VJ.INTERVALS[iv][0]}, ${iv} semitone${iv > 1 ? 's' : ''}. ${VJ.INTERVALS[iv][1]}` };
    }
    if (kind === 'chord') {
      const c = pick(lv, r), play = id => { const n = VJ.CHORDS[id][1]; return [...n.map((x, i) => ev(root + x, i * 0.35, 0.33)), ...n.map(x => ev(root + x, n.length * 0.35 + 0.1, 1.6))]; };
      return { kind, prompt: 'Which chord is this?', events: play(c), as: play, len: 3.2, options: lv.map(i => ({ id: i, label: VJ.CHORDS[i][0] })), answer: c, explain: `${VJ.CHORDS[c][0]}. ${VJ.CHORDS[c][2]}` };
    }
    if (kind === 'degree') {
      const d = pick(lv, r), chord = (n, at, dur) => n.map(x => ev(root + x, at, dur)), key = [...chord([0, 4, 7], 0, 0.55), ...chord([0, 5, 9], 0.6, 0.55), ...chord([-1, 2, 7], 1.2, 0.55), ...chord([0, 4, 7], 1.8, 0.8)];
      const play = id => [...key, ev(root + 12 * (level > 1 ? 1 : 0) + +id, 3, 1.4)];
      return { kind, prompt: 'Which note of the key is the last one?', events: play(d), as: play, len: 4.4, options: lv.map(i => ({ id: String(i), label: DEGREES[i][0] })), answer: String(d), explain: `${DEGREES[d][0]} is scale degree ${DEGREES[d][1]}.` };
    }
    const up = r() < 0.5, m = root + 7;
    return { kind, prompt: 'Is the second note higher or lower?', events: [ev(m, 0, 0.8), ev(m, 1, 1.1, up ? lv : -lv)], len: 2.1, options: [{ id: 'up', label: 'Higher' }, { id: 'down', label: 'Lower' }], answer: up ? 'up' : 'down', explain: `The second note was ${lv} cents ${up ? 'higher' : 'lower'}. 100 cents is one piano key.` };
  };

  // Three right in a row moves up a level; two wrong in a row moves down.
  VJ.earStep = (s, right, max) => {
    s.run = right ? Math.max(0, s.run) + 1 : Math.min(0, s.run) - 1;
    if (s.run >= 3 && s.level < max) { s.level++; s.run = 0; return 1; }
    if (s.run <= -2) { s.run = 0; if (s.level > 1) { s.level--; return -1; } }
    return 0;
  };

  // Waits for one steadily held note in the live frames and measures it.
  VJ.HeldNote = class {
    constructor(need = 0.7) { this.need = need; this.f = []; this.progress = 0; }
    push(f) {
      if (!f.voiced) { if (this.f.length && f.t - this.f[this.f.length - 1].t > 0.15) { this.f = []; this.progress = 0; } return null; }
      this.f.push(f);
      const c = median(this.f.slice(-20).map(x => x.midi));
      let i = this.f.length - 1; while (i > 0 && Math.abs(this.f[i - 1].midi - c) < 1.1) i--;
      this.f = this.f.slice(i);
      const d = f.t - this.f[0].t; this.progress = Math.min(1, d / this.need);
      return d >= this.need ? VJ.heldPitch(this.f.slice(Math.floor(this.f.length / 5))) : null;
    }
  };
  // Any octave is accepted, so every voice can answer.
  VJ.earJudge = (q, sung) => { const cents = Math.round(foldOctave(sung - q.target) * 100); return { right: Math.abs(cents) <= q.tol, cents, sung }; };
}
