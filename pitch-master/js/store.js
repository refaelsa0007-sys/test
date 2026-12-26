/* Pitch Master: settings, records, statistics and history in localStorage.
   If storage is missing or full, everything keeps working in memory. */
(function (root) {
  'use strict';
  const D = root.PMDsp;
  const KEY = 'pitchmaster.v1';
  const blank = () => ({
    settings: { volume: 0.8, gateDb: -50, octave: null, difficulty: 'normal', range: { lo: 48, hi: 67, measured: false }, micId: '', mode: 'beginner' },
    records: {}, notes: {}, totals: { notes: 0, perfect: 0, good: 0, close: 0, miss: 0 },
    sessions: [], daily: {}, active: null, micAsked: 0,
  });

  let persistent = true, data = blank();
  try {
    const raw = root.localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw), b = blank();
      data = { ...b, ...p, settings: { ...b.settings, ...p.settings }, totals: { ...b.totals, ...p.totals } };
    }
    root.localStorage.setItem(KEY + '.probe', '1'); root.localStorage.removeItem(KEY + '.probe');
  } catch (e) { persistent = false; }

  const subs = new Set();
  function save() {
    try { root.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { persistent = false; }
    subs.forEach((f) => f());
  }
  const pad = (n) => String(n).padStart(2, '0');
  const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const store = {
    get data() { return data; },
    get persistent() { return persistent; },
    today,
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    set(patch) { Object.assign(data, patch); save(); },
    setting(patch) { Object.assign(data.settings, patch); save(); },

    /** One judged note. cents is null when the time ran out. */
    note(midi, cents) {
      const p = cents == null ? 0 : D.pointsFor(cents), T = data.totals;
      T.notes++;
      T[p === 100 ? 'perfect' : p === 75 ? 'good' : p === 50 ? 'close' : 'miss']++;
      const n = (data.notes[D.mod12(midi)] ||= { n: 0, hits: 0, inN: 0, sum: 0, abs: 0 });
      n.n++;
      if (p) n.hits++;
      // Wrong notes would swamp the average, so tuning tendency uses hits only.
      if (p) { n.inN++; n.sum += cents; n.abs += Math.abs(cents); }
      save();
    },

    /** A finished session. Returns which personal records it broke. */
    finish(s) {
      const broke = [];
      if (s.score != null) {
        const r = (data.records[s.mode] ||= { score: 0, streak: 0, cents: null });
        if (s.score > r.score) { r.score = s.score; r.date = s.at; r.difficulty = s.difficulty; broke.push('score'); }
        if (s.streak > r.streak) { r.streak = s.streak; broke.push('streak'); }
        if (s.cents != null && s.hits >= 5 && (r.cents == null || s.cents < r.cents)) { r.cents = s.cents; broke.push('cents'); }
        if (s.mode === 'daily') data.daily[s.day] = Math.max(data.daily[s.day] || 0, s.score);
      }
      data.sessions.unshift(s);
      data.sessions.length = Math.min(data.sessions.length, 60);
      data.active = null;
      save();
      return broke;
    },

    dailyStreak() {
      const d = new Date();
      let n = 0;
      if (data.daily[today(d)] == null) d.setDate(d.getDate() - 1);
      while (data.daily[today(d)] != null) { n++; d.setDate(d.getDate() - 1); }
      return n;
    },

    resetProgress() { const s = data.settings; data = { ...blank(), settings: s }; save(); },
  };
  root.PMStore = store;
})(window);
