// Progress storage: settings, vocal range, history, XP, badges, records.
{
  const KEY = 'vocal-journey-v1';
  const { mean, clamp } = VJ;
  VJ.dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const shiftDay = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };

  // Used until the singer measures or picks a range. Follows their octave (see training.js).
  VJ.AUTO_RANGE = { '-1': [43, 62], 0: [48, 67], 1: [55, 74] };
  const autoRange = k => ({ low: VJ.AUTO_RANGE[k][0], high: VJ.AUTO_RANGE[k][1], source: 'auto' });

  const fresh = () => ({
    settings: { mode: 'warmup', minutes: 10, difficulty: 'steady', tempo: 1, volume: 0.75, speech: true, metronome: true, sensitivity: 0.5, latency: 0, sylMode: 'auto', syl: 'MA', startOffset: 0 },
    range: autoRange(0), rangeHistory: [], xp: 0, sessions: [], ex: {}, days: {}, badges: {}, custom: [], modes: {}, ear: {},
    best: { low: null, high: null, accuracy: 0, session: 0, keys: 0, streak: 0, memory: 0, reps: 0 },
  });

  VJ.LEVEL_NAMES = ['First Breath', 'Open Tone', 'Steady Line', 'Clear Voice', 'Free Phrase', 'Bright Resonance', 'Wide Horizon', 'Studio Singer', 'Recitalist', 'Artist'];
  const need = l => Math.round(150 * (l - 1) ** 1.6);
  VJ.levelOf = xp => { let l = 1; while (xp >= need(l + 1)) l++; return { level: l, name: VJ.LEVEL_NAMES[Math.min(l, 10) - 1], from: need(l), to: need(l + 1), frac: (xp - need(l)) / (need(l + 1) - need(l)) }; };

  VJ.BADGES = [
    ['first', 'First session', 'Finish a scored session', d => d.sessions.some(s => s.reps)],
    ['streak3', 'Three in a row', 'Practice 3 days running', d => d.best.streak >= 3],
    ['streak7', 'Full week', 'Practice 7 days running', d => d.best.streak >= 7],
    ['streak30', 'Thirty days', 'Practice 30 days running', d => d.best.streak >= 30],
    ['hour', 'One hour sung', 'Reach 60 minutes in total', d => VJ.totalSeconds(d) >= 3600],
    ['tenhours', 'Ten hours sung', 'Reach 10 hours in total', d => VJ.totalSeconds(d) >= 36000],
    ['centre', 'Dead center', 'Average 90% pitch in a session', d => d.sessions.some(s => s.reps >= 5 && s.pitch >= 90)],
    ['near', 'Near perfect', 'Score 95 or more on one phrase', d => d.best.accuracy >= 95],
    ['keys8', 'Eight keys', 'Succeed in 8 keys of one exercise', d => d.best.keys >= 8],
    ['reps100', 'Hundred phrases', 'Succeed at 100 phrases', d => d.best.reps >= 100],
    ['steady', 'Still water', 'Average 90% stability in a session', d => d.sessions.some(s => s.reps >= 4 && s.stability >= 90)],
    ['memory6', 'Six-note memory', 'Recall a 6-note melody', d => d.best.memory >= 6],
    ['octaves2', 'Two octaves', 'Match notes two octaves apart', d => d.best.low !== null && d.best.high - d.best.low >= 24],
    ['explorer', 'All-rounder', 'Try 6 training modes', d => Object.keys(d.modes).length >= 6],
    ['ears', 'Golden ears', 'Answer 50 ear questions correctly', d => Object.values(d.ear).reduce((s, e) => s + e.right, 0) >= 50],
    ['composer', 'Own material', 'Save an exercise of your own', d => d.custom.length > 0],
  ].map(([id, name, how, test]) => ({ id, name, how, test }));
  VJ.totalSeconds = d => Object.values(d.days).reduce((s, x) => s + x.sec, 0);

  VJ.Store = class extends VJ.Emitter {
    constructor(backend) {
      super();
      this.data = fresh(); this.persistent = false;
      try {
        this.ls = backend || globalThis.localStorage;
        const raw = this.ls.getItem(KEY);
        this.ls.setItem(KEY + '-test', '1'); this.ls.removeItem(KEY + '-test');
        this.persistent = true;
        if (raw) this.data = this.merge(JSON.parse(raw));
      } catch { /* private mode, blocked storage or a damaged save: keep going in memory */ }
    }
    merge(x) {
      const f = fresh();
      if (!x || typeof x !== 'object' || Array.isArray(x)) return f;
      const out = { ...f, ...x, settings: { ...f.settings, ...x.settings }, best: { ...f.best, ...x.best }, range: x.range || f.range };
      out.custom = (Array.isArray(out.custom) ? out.custom : []).filter(c => c && Array.isArray(c.steps) && Array.isArray(c.syl)).map(c => ({ ...c, ...VJ.makeExercise(c.id, String(c.name), 'custom', 1, +c.bpm || 90, c.art in { legato: 1, normal: 1, staccato: 1, sustain: 1 } ? c.art : 'normal', c.steps, c.syl.join(' '), 'Your own pattern.') }));
      return out;
    }
    save() { if (this.persistent) try { this.ls.setItem(KEY, JSON.stringify(this.data)); } catch { this.persistent = false; } this.emit(); }
    set(patch) { Object.assign(this.data.settings, patch); this.save(); }
    get settings() { return this.data.settings; }
    exportText() { return JSON.stringify(this.data); }
    importText(t) { const x = JSON.parse(t); if (!x || !x.settings || !Array.isArray(x.sessions)) throw new Error('That is not a Vocal Journey backup.'); this.data = this.merge(x); this.save(); }
    reset() { this.data = fresh(); this.save(); }

    autoOctave(k) { this.data.range = autoRange(k); this.save(); }
    setRange(low, high, source) {
      this.data.range = { low, high, source };
      const h = this.data.rangeHistory, day = VJ.dayKey();
      if (h.length && h[h.length - 1].day === day) h.pop();
      h.push({ day, low, high }); if (h.length > 200) h.shift();
      this.save();
    }
    saveCustom(ex) { const c = this.data.custom, i = c.findIndex(e => e.id === ex.id); if (i < 0) c.push(ex); else c[i] = ex; this.checkBadges(); this.save(); }
    deleteCustom(id) { this.data.custom = this.data.custom.filter(e => e.id !== id); this.save(); }
    find(id) { return VJ.LIBRARY.find(e => e.id === id) || this.data.custom.find(e => e.id === id); }

    streak() {
      const d = this.data.days; let n = 0, k = d[VJ.dayKey()] ? 0 : -1;
      while (d[VJ.dayKey(shiftDay(k))]) { n++; k--; }
      return n;
    }
    lastDays(n) { return Array.from({ length: n }, (_, i) => { const dt = shiftDay(i - n + 1), k = VJ.dayKey(dt); return { key: k, date: dt, ...(this.data.days[k] || { sec: 0, reps: 0, ok: 0, pitch: 0 }) }; }); }
    checkBadges() { const got = []; for (const b of VJ.BADGES) if (!this.data.badges[b.id] && b.test(this.data)) { this.data.badges[b.id] = VJ.dayKey(); got.push(b); } return got; }

    recordEar(kind, right, total, st, seconds) {
      const D = this.data, e = D.ear[kind] ||= { right: 0, total: 0, level: 1 }, t = D.days[VJ.dayKey()] ||= { sec: 0, reps: 0, ok: 0, pitch: 0 }, xp = total * 2 + right * 3;
      e.right += right; e.total += total; e.level = st.level; t.sec += Math.min(seconds, total * 40);
      D.xp += xp; D.modes.ear = (D.modes.ear || 0) + 1; D.best.streak = Math.max(D.best.streak, this.streak());
      this.checkBadges(); this.save(); return xp;
    }

    // attempts: scored phrases from the session. Returns the finished report.
    recordSession({ mode, seconds, attempts, blocks }) {
      const D = this.data, heard = attempts.filter(a => !a.result.noVoice), ok = heard.filter(a => a.result.ok), day = VJ.dayKey();
      if (!heard.length && seconds < 30) return { reps: 0, ok: 0, score: 0, sec: Math.round(seconds), xp: 0, low: null, high: null, done: 0, planned: blocks.length, exercises: [], badges: [], records: [], levelUp: null, unsaved: true };
      const avg = k => Math.round(mean(heard.map(a => a.result[k]).filter(x => x !== null && x !== undefined)));
      const before = VJ.levelOf(D.xp).level, oldBest = { ...D.best };
      const xp = Math.round(seconds / 60 * 6 + ok.reduce((s, a) => s + 6 + a.result.overall / 12, 0) + heard.length);

      // Only notes sung well inside a successful phrase count as comfortably matched.
      const good = ok.flatMap(a => a.result.notes.filter(n => n.matched && n.pitch >= 60).map(n => Math.round(n.sungMidi ?? n.midi)));
      const low = good.length ? Math.min(...good) : null, high = good.length ? Math.max(...good) : null;
      const byEx = {};
      for (const a of heard) {
        const e = byEx[a.exId] ||= { id: a.exId, name: a.name, reps: 0, ok: 0, keys: new Set(), scores: [], pitch: [], timing: [], stability: [] };
        e.reps++; e.scores.push(a.result.overall); e.pitch.push(a.result.pitch); e.timing.push(a.result.timing);
        if (a.result.stability !== null) e.stability.push(a.result.stability);
        if (a.result.ok) { e.ok++; e.keys.add(a.root); }
        if (a.result.ok && a.exId === 'memory') D.best.memory = Math.max(D.best.memory, a.result.notes.length);
      }
      const exercises = Object.values(byEx).map(e => ({ id: e.id, name: e.name, reps: e.reps, ok: e.ok, keys: e.keys.size, score: Math.round(mean(e.scores)), pitch: mean(e.pitch), timing: mean(e.timing), stability: e.stability.length ? mean(e.stability) : null }));
      for (const e of exercises) {
        const s = D.ex[e.id] ||= { reps: 0, ok: 0, avg: e.score, best: 0, tempo: 1 };
        s.avg = Math.round(s.avg * 0.6 + e.score * 0.4); s.best = Math.max(s.best, e.score); s.reps += e.reps; s.ok += e.ok; s.last = Date.now();
        // Next time, start where the singer is: a little quicker or slower.
        s.tempo = clamp(s.tempo * (e.score >= 88 ? 1.04 : e.ok / e.reps < 0.5 ? 0.92 : 1), 0.7, 1.25);
      }
      const t = D.days[day] ||= { sec: 0, reps: 0, ok: 0, pitch: 0 };
      t.pitch = heard.length ? (t.pitch * t.reps + avg('pitch') * heard.length) / (t.reps + heard.length) : t.pitch;
      t.sec += seconds; t.reps += heard.length; t.ok += ok.length;

      const s = { at: Date.now(), day, mode, sec: Math.round(seconds), reps: heard.length, ok: ok.length, score: avg('overall'), pitch: avg('pitch'), timing: avg('timing'), stability: heard.some(a => a.result.stability !== null) ? avg('stability') : null, xp, low, high, done: blocks.filter(b => b.completed).length, planned: blocks.length, exercises: exercises.map(({ id, name, reps, ok, keys, score }) => ({ id, name, reps, ok, keys, score })) };
      D.sessions.push(s); if (D.sessions.length > 300) D.sessions.shift();
      D.xp += xp; D.modes[mode] = (D.modes[mode] || 0) + 1;
      const B = D.best;
      if (low !== null) { B.low = B.low === null ? low : Math.min(B.low, low); B.high = B.high === null ? high : Math.max(B.high, high); }
      B.accuracy = Math.round(Math.max(B.accuracy, ...heard.map(a => a.result.overall))); B.session = Math.max(B.session, s.score);
      B.keys = Math.max(B.keys, ...exercises.map(e => e.keys)); B.reps += ok.length; B.streak = Math.max(B.streak, this.streak());
      const records = [];
      if (oldBest.reps) {
        if (B.accuracy > oldBest.accuracy) records.push(`Best phrase score: ${B.accuracy}`);
        if (B.session > oldBest.session) records.push(`Best session score: ${B.session}`);
        if (B.keys > oldBest.keys) records.push(`Most keys in one exercise: ${B.keys}`);
        if (oldBest.high !== null && B.high > oldBest.high) records.push(`New highest matched note: ${VJ.noteName(B.high)}`);
        if (oldBest.low !== null && B.low < oldBest.low) records.push(`New lowest matched note: ${VJ.noteName(B.low)}`);
      }
      const badges = this.checkBadges(), lv = VJ.levelOf(D.xp);
      this.save();
      return { ...s, detail: exercises, records, badges, levelUp: lv.level > before ? lv : null };
    }
  };
}
