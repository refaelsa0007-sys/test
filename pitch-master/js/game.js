/* Pitch Master: the rules. A Game is fed analysis frames and moves through
   play -> listen -> judged for each note. It knows nothing about React. */
(function (root) {
  'use strict';
  const D = root.PMDsp, store = root.PMStore;

  const MODES = {
    beginner: { name: 'Beginner', line: 'Natural notes in one octave' },
    intermediate: { name: 'Intermediate', line: 'All twelve notes in one octave' },
    advanced: { name: 'Advanced', line: 'Every note across your octaves' },
    expert: { name: 'Expert', line: 'Short melodies, 3 to 5 notes' },
    daily: { name: 'Daily challenge', line: 'One shared set of notes each day' },
    practice: { name: 'Free practice', line: 'Pick any key, no score, no clock' },
  };
  const DIFFICULTY = {
    easy: { name: 'Easy', limit: null, replays: Infinity, line: 'No clock, unlimited replays' },
    normal: { name: 'Normal', limit: 30, replays: Infinity, line: '30 seconds a note, unlimited replays' },
    hard: { name: 'Hard', limit: 12, replays: 1, line: '12 seconds a note, one replay' },
  };
  const FEEDBACK_MS = 2200, BETWEEN_MS = 550;

  function dailyRounds(range, day) {
    const mid = Math.round((range.lo + range.hi) / 2), pool = [];
    for (let m = mid - 6; m <= mid + 6; m++) pool.push(m);
    const rnd = D.seeded(Number(day.replace(/-/g, '')) * 2654435761 % 4294967296);
    return [...D.buildRounds('intermediate', pool, rnd, 7), ...D.buildRounds('expert', pool, rnd, 3)];
  }

  function newRounds(mode) {
    const s = store.data.settings;
    if (mode === 'daily') return dailyRounds(s.range, store.today());
    return D.buildRounds(mode, D.notePool(mode, s.range, s.octave), Math.random);
  }

  class Game {
    constructor(engine, mode, opts = {}) {
      this.eng = engine;
      this.mode = mode;
      this.practice = mode === 'practice';
      this.subs = new Set();
      const a = opts.resume;
      this.difficulty = a ? a.difficulty : this.practice ? 'easy' : mode === 'daily' ? 'normal' : store.data.settings.difficulty;
      this.rules = DIFFICULTY[this.difficulty];
      this.day = a ? a.day : store.today();
      this.rounds = a ? a.rounds : opts.rounds || (this.practice ? [[this.practiceNote()]] : newRounds(mode));
      this.results = a ? a.results : [];
      this.score = a ? a.score : 0;
      this.streak = a ? a.streak : 0;
      this.bestStreak = a ? a.bestStreak : 0;
      this.r = this.results.length;
      this.phase = 'idle';
      this.paused = false;
      this.beginRound();
    }

    practiceNote(not) {
      const s = store.data.settings, pool = D.notePool('advanced', s.range, s.octave).filter((m) => m !== not);
      return pool[Math.floor(Math.random() * pool.length)];
    }
    on(f) { this.subs.add(f); return () => this.subs.delete(f); }
    emit() { this.subs.forEach((f) => f()); }

    get notes() { return this.practice ? this.rounds[0] : this.rounds[this.r]; }
    get target() { return this.notes[Math.min(this.i, this.notes.length - 1)]; }
    get replaysLeft() { return this.rules.replays - this.replays; }
    get last() { return this.results[this.results.length - 1]; }

    beginRound() {
      this.i = 0;
      this.sung = [];
      this.needBreath = false;
      this.replays = 0;
      this.arm();
    }
    arm() { // fresh clock and tracker for the current note
      this.left = this.rules.limit == null ? null : this.rules.limit * 1000;
      this.tracker = new D.HoldTracker({ target: this.target });
      this.hold = { progress: 0, midi: null, onTarget: false };
    }
    persist() {
      if (this.practice) return;
      const { mode, difficulty, day, rounds, results, score, streak, bestStreak } = this;
      store.set({ active: { mode, difficulty, day, rounds, results, score, streak, bestStreak } });
    }

    start() { this.persist(); this.sound(); }
    sound() {
      const seq = this.notes.length > 1;
      this.phase = 'play';
      this.eng.play(this.notes, seq ? { dur: 0.62, gap: 0.06 } : { dur: 1.4 });
      this.emit();
    }
    replay() {
      if (this.phase !== 'listen' && this.phase !== 'play') return;
      if (this.phase === 'listen') {
        if (this.replaysLeft <= 0) return;
        this.replays++;
      }
      this.tracker.reset();
      this.hold = { progress: 0, midi: null, onTarget: false };
      this.sound();
    }
    setTarget(midi) { // practice only
      this.rounds = [[midi]];
      this.beginRound();
      this.sound();
    }

    frame(f) {
      if (this.paused || this.phase === 'end' || this.phase === 'idle') { this.t = f.t; return; }
      const dt = Math.min(100, f.t - (this.t || f.t));
      this.t = f.t;
      if (this.phase === 'play') {
        if (!f.gated) { this.phase = 'listen'; this.tracker.reset(); this.emit(); }
      } else if (this.phase === 'between') {
        if (f.t >= this.until) { this.i++; this.arm(); this.phase = 'listen'; this.emit(); }
      } else if (this.phase === 'judged') {
        if (f.t >= this.until) this.next();
      } else if (this.phase === 'listen') {
        if (f.gated) { this.tracker.reset(); this.hold = { progress: 0, midi: null, onTarget: false }; return; } // a key was tapped
        if (f.fresh && this.needBreath && f.midi == null) this.needBreath = false; // one long note is one try
        if (f.fresh && !this.needBreath) {
          this.hold = this.tracker.push(f.t, f.midi);
          if (this.hold.locked) return this.judge(this.hold.midi);
        }
        if (this.left != null) {
          this.left -= dt;
          if (this.left <= 0) this.judge(null);
        }
      }
    }

    judge(midi) {
      const target = this.target, cents = midi == null ? null : (midi - target) * 100;
      this.sung.push({ target, midi, cents, points: cents == null ? 0 : D.pointsFor(cents) });
      store.note(target, cents);
      if (this.sung.length < this.notes.length) {
        this.phase = 'between';
        this.until = this.t + BETWEEN_MS;
        return this.emit();
      }
      const points = Math.round(this.sung.reduce((s, n) => s + n.points, 0) / this.sung.length);
      this.streak = points >= 50 ? this.streak + 1 : 0;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      const bonus = this.practice ? 0 : D.streakBonus(this.streak);
      this.score += points + bonus;
      this.results.push({ notes: this.sung, points, bonus });
      this.phase = 'judged';
      this.until = this.t + FEEDBACK_MS;
      this.persist();
      this.emit();
    }

    next() {
      if (this.phase !== 'judged') return;
      if (this.practice) { this.beginRound(); this.needBreath = true; this.phase = 'listen'; return this.emit(); }
      if (this.results.length >= this.rounds.length) return this.end();
      this.r = this.results.length;
      this.beginRound();
      this.sound();
    }

    end() {
      this.phase = 'end';
      this.summary = this.summarise();
      this.broke = store.finish(this.summary);
      this.emit();
    }

    summarise() {
      const all = this.results.flatMap((r) => r.notes), hits = all.filter((n) => n.points > 0);
      const mean = (f) => (hits.length ? hits.reduce((s, n) => s + f(n.cents), 0) / hits.length : null);
      return {
        at: Date.now(), day: this.day, mode: this.mode, difficulty: this.difficulty,
        score: this.practice ? null : this.score, streak: this.bestStreak,
        notes: all.length, hits: hits.length, cents: mean(Math.abs), bias: mean((c) => c),
      };
    }

    leave() { // practice is logged when you leave; an unfinished game stays resumable
      this.eng.silence();
      if (this.practice && this.results.length && this.phase !== 'end') { this.phase = 'end'; store.finish(this.summarise()); }
    }
  }

  root.PMGame = { MODES, DIFFICULTY, Game };
})(window);
