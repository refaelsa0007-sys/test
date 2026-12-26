// Adaptive training engine (planning) and session management (the live loop).
{
  const { clamp, mean, Emitter } = VJ;

  VJ.MODES = [
    { id: 'warmup', name: 'Daily warmup', desc: 'Hums, trills and easy scales', cats: ['scale', 'arpeggio', 'legato', 'vowel'], maxLevel: 2 },
    { id: 'pitch', name: 'Pitch accuracy', desc: 'Land in the center of each note', cats: ['interval', 'scale', 'arpeggio', 'chromatic', 'octave'] },
    { id: 'ear', name: 'Ear training', desc: 'Intervals, chords, scale notes and tuning', view: 'ear' },
    { id: 'range', name: 'Vocal range exploration', desc: 'You decide when a key is far enough', cats: ['scale', 'arpeggio'], maxSpan: 7, explore: true },
    { id: 'agility', name: 'Vocal agility', desc: 'Quick notes, light touch', cats: ['agility', 'staccato', 'scale'] },
    { id: 'upper', name: 'Upper register practice', desc: 'The upper part of your comfortable range', cats: ['scale', 'arpeggio', 'staccato'], place: 0.6, maxSpan: 9 },
    { id: 'lower', name: 'Lower register practice', desc: 'Starts mid-range and moves down', cats: ['scale', 'legato', 'vowel'], place: 0.45, mirror: true, maxSpan: 9 },
    { id: 'sustain', name: 'Sustained notes', desc: 'Long, level tones', cats: ['sustain', 'legato'] },
    { id: 'memory', name: 'Melody memory', desc: 'Hear it once, sing it back', memory: true, cats: ['melody'] },
    { id: 'vowel', name: 'Vowels and syllables', desc: 'A new syllable set in every key', cats: ['vowel', 'scale'], rotate: true },
    { id: 'piano', name: 'Free piano practice', desc: 'Play freely with a live tuner', view: 'piano' },
    { id: 'custom', name: 'Custom exercise builder', desc: 'Write and practice your own', view: 'builder' },
  ];

  // Lowest and highest root that keep every note inside the comfortable range.
  VJ.rootLimits = (ex, range) => ({ floor: range.low - ex.min, ceil: range.high - ex.max });
  VJ.fits = (ex, range) => { const l = VJ.rootLimits(ex, range); return l.ceil >= l.floor; };

  VJ.weakness = store => {
    const s = store.data.sessions.slice(-5).filter(x => x.reps);
    if (!s.length) return null;
    const v = { pitch: mean(s.map(x => x.pitch)), timing: mean(s.map(x => x.timing)), stability: mean(s.map(x => x.stability ?? 80)) };
    const k = Object.keys(v).sort((a, b) => v[a] - v[b])[0];
    return v[k] < 85 ? { area: k, value: Math.round(v[k]) } : null;
  };
  const HELPS = { pitch: ['interval', 'scale', 'arpeggio', 'chromatic'], timing: ['staccato', 'agility'], stability: ['sustain', 'legato'] };

  VJ.buildPlan = (store, { mode = 'warmup', minutes = 10, exercise = null } = {}, rnd = Math.random) => {
    const { settings, range, ex: stats, sessions } = store.data;
    const M = VJ.MODES.find(m => m.id === mode) || VJ.MODES[0];
    const maxLevel = Math.min(M.maxLevel || 3, { gentle: 1, steady: 2, advanced: 3 }[settings.difficulty] + (sessions.length > 8 ? 1 : 0));
    const weak = VJ.weakness(store), used = new Set();
    const rank = (cats, maxL, maxSpan = 99) => VJ.LIBRARY
      .filter(e => cats.includes(e.cat) && !used.has(e.id) && VJ.fits(e, range) && e.span <= maxSpan)
      .map(e => {
        const s = stats[e.id];
        let v = 10 - 2.2 * cats.indexOf(e.cat) + rnd() * 3 - (e.level > maxL ? 8 * (e.level - maxL) : 0);
        if (weak && HELPS[weak.area].includes(e.cat)) v += 2.5;
        if (s) v += s.avg < 75 ? 2 : -1;                               // revisit what is still hard
        if (s && s.avg < 55 && e.level > 1) v -= 4;                    // but not what is far too hard
        if (s && Date.now() - s.last > 4 * 864e5) v += 1;
        return { e, v };
      }).sort((a, b) => b.v - a.v).map(x => x.e);
    const take = (...a) => { const e = rank(...a)[0]; if (e) used.add(e.id); return e; };

    const sec = minutes * 60, blocks = [];
    if (exercise) blocks.push({ role: 'main', ex: exercise, budget: sec, rotate: exercise.rotateSyl });
    else {
      const [nw, nm, rest] = { 5: [1, 1, 0], 10: [1, 3, 25], 15: [2, 3, 30], 20: [2, 4, 30] }[minutes] || [1, 3, 25];
      const cool = minutes >= 15 ? 80 : 45, work = sec - cool - rest * (minutes >= 15 ? 2 : 1) - 20;
      const wb = work * 0.2 / nw, mb = work * 0.8 / nm;
      for (let i = 0; i < nw; i++) { const e = take(i % 2 ? ['trill', 'scale'] : ['hum', 'trill'], 1); if (e) blocks.push({ role: 'warmup', ex: e, budget: wb, place: 0.2 }); }
      const main = [];
      for (let i = 0; i < nm; i++) {
        if (M.memory) { main.push({ role: 'main', memory: true, ex: VJ.generateMelody(3, range.high - range.low), budget: mb }); continue; }
        const e = take([M.cats[i % M.cats.length], ...M.cats], maxLevel, M.maxSpan);
        if (e) main.push({ role: 'main', ex: e, budget: mb, place: M.place, mirror: M.mirror, explore: M.explore, rotate: M.rotate });
      }
      const restAt = minutes >= 15 ? [Math.floor(nm / 2), nm - 1] : [1];
      main.forEach((b, i) => { if (rest && i && restAt.includes(i)) blocks.push({ role: 'rest', budget: rest }); blocks.push(b); });
      const c = take(['cooldown', 'hum'], 1); if (c) blocks.push({ role: 'cooldown', ex: c, budget: cool, place: 0.5, mirror: true, oneWay: true });
    }
    // One more exercise, used when a session has time left over.
    const extra = budget => {
      if (exercise) return null;
      if (M.memory) return { role: 'main', memory: true, ex: VJ.generateMelody(4, range.high - range.low), budget };
      const e = take(M.cats, maxLevel, M.maxSpan) || take(['scale', 'arpeggio', 'legato'], maxLevel);
      return e && { role: 'main', ex: e, budget, place: M.place, mirror: M.mirror, explore: M.explore, rotate: M.rotate };
    };
    return { mode, minutes, blocks, weak, extra };
  };

  VJ.recommend = store => {
    const D = store.data, weak = VJ.weakness(store), out = [], range = D.range || { low: 48, high: 72 };
    const add = (e, why) => { if (e && VJ.fits(e, range) && !out.some(o => o.ex.id === e.id)) out.push({ ex: e, why }); };
    const tried = Object.entries(D.ex).filter(([id]) => id !== 'memory' && store.find(id)).sort((a, b) => a[1].avg - b[1].avg);
    if (tried[0] && tried[0][1].avg < 85) add(store.find(tried[0][0]), `Your average here is ${tried[0][1].avg}. A slower pass should lift it.`);
    if (weak) for (const e of VJ.LIBRARY.filter(e => HELPS[weak.area].includes(e.cat)).sort((a, b) => a.level - b.level || (D.ex[a.id]?.reps || 0) - (D.ex[b.id]?.reps || 0)).slice(0, 2)) add(e, `Works on ${weak.area}, your lowest recent area (${weak.value}%).`);
    for (const e of [...VJ.LIBRARY].filter(e => !D.ex[e.id] && !['cooldown', 'hum', 'trill'].includes(e.cat)).sort((a, b) => a.level - b.level)) { if (out.length >= 3) break; add(e, `New to you. ${VJ.LEVELS[e.level]} ${VJ.CATEGORIES[e.cat].toLowerCase()}.`); }
    return out.slice(0, 3);
  };

  // ---------- Key ladder: which key comes next ----------
  VJ.KeyLadder = class {
    constructor(block, range, settings) {
      const ease = settings.difficulty === 'gentle' ? 1 : 0;
      Object.assign(this, VJ.rootLimits(block.ex, range));
      if (this.ceil - this.floor > 4) { this.ceil -= ease; this.floor += ease; }
      const p = block.place ?? 0.1;   // start low, leaving room to climb
      this.root = this.start = clamp(Math.round(this.floor + (this.ceil - this.floor) * p) + (settings.startOffset || 0), this.floor, this.ceil);
      this.sign = block.mirror ? -1 : 1; this.leg = 'out'; this.oneWay = !!block.oneWay; this.explore = !!block.explore;
      this.attempt = 0; this.slow = 1; this.done = false; this.quiet = 0; this.wins = 0;
      this.trail = [{ root: this.root, state: 'now' }];
    }
    get outLimit() { return this.sign > 0 ? this.ceil : this.floor; }
    get atLimit() { return this.root === this.outLimit; }
    get direction() { return this.leg === 'out' ? this.sign : -this.sign; }
    mark(state) { this.trail[this.trail.length - 1].state = state; }
    go(root) { this.root = clamp(root, this.floor, this.ceil); this.trail.push({ root: this.root, state: 'now' }); }
    turn() { this.leg = 'back'; }
    // fraction = share of this block's time already used
    succeed(fraction) {
      this.mark('ok'); this.wins++; this.attempt = 0; this.quiet = 0;
      if (this.leg === 'out') {
        if (!this.atLimit && fraction < (this.oneWay ? 1 : 0.6)) { this.go(this.root + this.sign); return { move: this.sign }; }
        if (this.oneWay) { this.done = true; return { done: true }; }
        this.turn();
        if (this.root === this.start) { this.done = true; return { done: true }; }
        this.go(this.root - this.sign); return { move: -this.sign, turned: true };
      }
      if (this.root === this.start || fraction >= 1.15) { this.done = true; return { done: true }; }
      this.go(this.root - this.sign); return { move: -this.sign };
    }
    // Retry, then slow down, then an easier key, then move on. Never push further out.
    fail(noVoice) {
      this.mark('no');
      if (noVoice) { this.quiet++; this.trail.push({ root: this.root, state: 'now' }); return { quiet: this.quiet }; }
      this.quiet = 0; this.attempt++;
      if (this.attempt === 1) { this.go(this.root); return { retry: true }; }
      if (this.attempt === 2) { this.slow = Math.max(0.6, this.slow * 0.85); this.go(this.root); return { slower: true }; }
      if (this.attempt === 3) {
        const mid = (this.floor + this.ceil) / 2, dir = this.leg === 'out' && this.root !== this.start ? -this.sign : (this.root > mid ? -1 : 1);
        const to = clamp(this.root + 2 * dir, this.floor, this.ceil);
        if (this.leg === 'out') { if (this.sign > 0 && dir < 0) this.ceil = Math.max(this.floor, this.root - 1); if (this.sign < 0 && dir > 0) this.floor = Math.min(this.ceil, this.root + 1); this.turn(); this.start = clamp(this.start, this.floor, this.ceil); }
        this.go(to); return { easier: true, move: dir };
      }
      this.done = true; return { done: true, gaveUp: true };
    }
  };

  // ---------- Live session ----------
  const INT = Symbol('interrupted');
  const spokenList = s => s.length > 1 ? s.slice(0, -1).join(', ') + ' and ' + s[s.length - 1] : s[0];

  VJ.SessionRunner = class extends Emitter {
    constructor({ audio, mic, store, plan, scored }) {
      super();
      Object.assign(this, { audio, mic, store, plan, scored });
      this.blocks = plan.blocks; this.bi = 0; this.attempts = []; this.seconds = 0; this.token = 0; this.repNo = 0;
      this.frames = []; this.streak = 0;
      this.state = { phase: 'starting', caption: '', melody: null, result: null };
    }
    set(p) { this.state = { ...this.state, ...p }; this.emit(); }
    get block() { return this.blocks[this.bi]; }
    // The time inside the current phrase, on the audio clock.
    get playhead() { return this.audio.now - this.t0; }
    get latency() { return this.audio.outputLatency + (this.mic.inputLatency || 0) + this.store.settings.latency / 1000; }

    async until(cond) {
      const tk = this.token;
      for (;;) {
        if (tk !== this.token) throw INT;
        if (cond()) return;
        await new Promise(r => setTimeout(r, 20));
      }
    }
    at(t) { return this.until(() => this.audio.now >= t); }
    wait(s) { const e = this.audio.now + s; return this.at(e); }
    async speak(text, caption = text) {
      this.set({ caption });
      let done = false; VJ.speech.say(text).then(() => { done = true; });
      const min = this.audio.now + 0.5;
      await this.until(() => done && this.audio.now >= min);
    }

    async run() {
      const off = this.mic.on(e => {
        if (e.frame && this.capture) this.frames.push({ ...e.frame, t: e.frame.t - this.t0 - this.latency });
        if (e.lost && !this.over) { this.pause(); this.set({ micLost: true }); }
      });
      let last = performance.now();
      const tick = setInterval(() => { const n = performance.now(); if (!this.paused && !this.over) { const d = Math.min(2, (n - last) / 1000); this.seconds += d; if (this.block) this.block.used = (this.block.used || 0) + d; } last = n; this.emit(); }, 500);
      const hide = () => { if (document.hidden && !this.over) this.pause(); };
      document.addEventListener('visibilitychange', hide);
      let lock = null; try { lock = await navigator.wakeLock.request('screen'); } catch { /* optional */ }
      try {
        while (this.bi < this.blocks.length && !this.over) {
          try {
            if (this.paused) await new Promise(r => { this.wake = r; });
            else if (this.block.ladder?.done) this.nextBlock();
            else if (this.block.role === 'rest') await this.rest(this.block);
            else await this.rep(this.block);
          } catch (e) { if (e !== INT) throw e; }
        }
      } finally {
        this.over = true; this.capture = false; clearInterval(tick); off(); this.halt();
        document.removeEventListener('visibilitychange', hide);
        try { lock && lock.release(); } catch { /* ignore */ }
      }
      if (!this.discard) this.report = this.store.recordSession({ mode: this.plan.mode, seconds: this.seconds, attempts: this.attempts, blocks: this.blocks.filter(b => b.role !== 'rest') });
      this.set({ phase: 'done' });
    }

    halt() { this.capture = false; if (this.audio.ctx) this.audio.stopAll(); VJ.speech.cancel(); }
    interrupt() { this.token++; if (this.block) this.block.needDemo = true; this.halt(); if (this.wake) { const w = this.wake; this.wake = null; w(); } }
    pause() { if (this.paused || this.over) return; this.paused = true; this.before = this.state.phase; this.interrupt(); this.set({ phase: 'paused', caption: 'Paused' }); }
    async resume() { await this.audio.unlock(); if (this.scored && !this.mic.on_) await this.mic.start(); this.paused = false; if (this.block?.ladder) this.block.ladder.quiet = 0; this.set({ micLost: false, micHelp: false }); this.interrupt(); }
    repeat() { this.paused = false; this.interrupt(); }
    skip() { this.paused = false; if (this.block) this.block.skipped = true; this.nextBlock(); this.interrupt(); }
    end() { this.over = true; this.paused = false; this.interrupt(); }
    nextBlock() { if (this.block && !this.block.skipped && this.block.ladder?.wins) this.block.completed = true;
      const b = this.block, left = b && b.role === 'main' ? b.budget - (b.used || 0) : 0;
      if (left > 5) {
        const next = this.blocks.slice(this.bi + 1).find(x => x.role === 'main');
        if (next) next.budget += left;
        else if (left > 50 && !b.skipped) { const e = this.plan.extra(left); if (e) this.blocks.splice(this.bi + 1, 0, e); }
      }
      this.bi++; this.set({ result: null, melody: null }); }
    shiftKey(d) { const L = this.block?.ladder; if (!L) return; const to = clamp(L.root + d, L.floor, L.ceil); if (to === L.root) return; L.trail.pop(); L.go(to); L.attempt = 0; this.repeat(); }
    setTempo(x) { this.store.set({ tempo: clamp(Math.round(x * 20) / 20, 0.5, 1.5) }); if (['demo', 'ready', 'sing'].includes(this.state.phase)) this.repeat(); }
    answer(v) { this.reply = v; }

    makeMelody(b, L) {
      const s = this.store.settings, st = this.store.data.ex[b.ex.id];
      const bpm = b.ex.bpm * s.tempo * (st ? st.tempo : 1) * L.slow;
      return VJ.realize(b.ex, L.root, bpm, VJ.syllablesFor({ ...b.ex, rotateSyl: b.rotate && s.sylMode === 'auto' && b.ex.cat !== 'trill' }, s, L.wins));
    }

    async rest(b) {
      b.used = 0;
      const end = () => b.budget - b.used;
      this.set({ phase: 'rest', melody: null, result: null, caption: 'Let’s take a short break.' });
      await this.speak('Let’s take a short break.');
      await this.until(() => end() <= 0);
      this.nextBlock();
    }

    async rep(b) {
      const first = !b.ladder;
      const L = b.ladder ||= new VJ.KeyLadder(b, this.store.data.range, this.store.settings);
      const mel = this.makeMelody(b, L), a = this.audio;
      this.frames = []; this.t0 = a.now + 1e6;
      this.set({ phase: 'intro', melody: mel, result: null, hidden: !!b.memory });
      mel.notes.forEach(n => a.buffer(n.midi));      // render before the clock matters
      if (first) {
        const syls = [...new Set(mel.notes.map(n => n.syl))];
        const lead = this.bi === 0 ? 'Let’s warm up your voice. ' : b.role === 'cooldown' ? 'Time to cool down, softly. ' : '';
        const how = syls.length === 1 && ['HUM', 'BRR'].includes(syls[0]) ? `Sing each note as ${VJ.SYLLABLES[syls[0]]}.` : `Sing each note using ${spokenList(syls.map(s => VJ.SYLLABLES[s]))}.`;
        const shown = syls.length === 1 && syls[0] === 'HUM' ? 'Hum each note.' : syls[0] === 'BRR' ? 'Lip trill each note.' : `Sing each note using ${spokenList(syls)}.`;
        await this.speak(`${lead}${b.ex.name}. ${b.memory ? 'Remember the melody.' : how}`, `${lead}${shown}`);
        await this.speak('Listen to the piano.');
      }
      // One steady pulse runs through demonstration, count-in and singing. Every
      // sound is scheduled ahead on the audio clock, so screen work cannot delay it.
      const beat = mel.beat, clicks = this.store.settings.metronome;
      // The full demonstration plays for a new exercise or after a miss. Between keys the
      // piano gives the new chord and first note, as a teacher does, and you keep moving.
      const demo = b.memory || b.needDemo !== false;
      const beats = Math.ceil(mel.total / beat - 0.01), bars = demo ? Math.ceil(beats / 4) * 4 : 0;
      const d0 = a.now + 0.15, c0 = d0 + bars * beat, s0 = c0 + 4 * beat;
      if (demo) a.playMelody(mel, d0);
      if (clicks) for (let i = 0; i < bars; i++) a.click(d0 + i * beat, i % 4 === 0);
      for (let i = 0; i < 4; i++) a.click(c0 + i * beat, i === 0);
      if (!b.memory) {
        const ivs = b.ex.steps.map(s => s.iv), third = ivs.includes(3) && !ivs.includes(4) ? 3 : 4;
        if (!demo) for (const x of [0, third, 7]) a.play(L.root + x, { when: c0, dur: beat * 1.6, vel: 0.42 });
        a.play(mel.notes[0].midi, { when: c0 + (demo ? 0 : 2 * beat), dur: beat * 1.2, vel: 0.45 }); // fades before the entry
      }
      if (clicks) for (let i = 0; i < beats; i++) a.click(s0 + i * beat, i % 4 === 0);
      // 1. Demonstration: the microphone is not evaluated.
      if (demo) { this.t0 = d0; this.set({ phase: 'demo', caption: 'Listen to the piano.' }); }
      await this.at(c0 - 0.01);
      // 2. Count-in: 1, 2, 3, 4.
      this.t0 = s0;
      for (let i = 0; i < 4; i++) { this.set({ phase: 'ready', count: i + 1, caption: demo ? 'Get ready' : `New key: ${VJ.pitchClass(L.root)}` }); await this.at(c0 + (i + 1) * beat - 0.01); }
      // 3. Sing. Only these frames reach the scoring engine.
      this.set({ phase: 'sing', caption: b.memory ? 'Sing it back from memory' : 'Sing' });
      if (this.scored) this.mic.setMinConfidence(['trill', 'hum'].includes(b.ex.cat) || mel.notes.some(n => n.syl === 'HUM') ? 0.65 : 0.72);
      this.frames = []; this.capture = this.scored;
      await this.at(this.t0 + mel.total + 0.35 + (this.scored ? this.latency : 0));
      this.capture = false;
      if (this.scored) await this.judge(b, L, mel); else await this.selfCheck(b, L);
    }

    async selfCheck(b, L) {
      this.reply = null;
      this.set({ phase: 'self', caption: 'How did that feel?' });
      await this.until(() => this.reply);
      if (this.reply === 'again') return;
      await this.apply(b, L, this.reply === 'next' ? L.succeed(b.used / b.budget) : L.fail(false), null);
    }

    async judge(b, L, mel) {
      const r = VJ.evaluate(this.frames, mel, this.store.settings.difficulty);
      if (r.noVoice) r.message = 'I couldn’t hear a clear voice. Move closer to the microphone or raise its sensitivity.';
      this.attempts.push({ exId: b.ex.id, name: b.ex.name, root: L.root, result: r });
      this.octave = r.octaveShift || 0;
      this.streak = r.ok ? this.streak + 1 : 0;
      this.set({ phase: 'review', result: r, caption: r.message });
      let d;
      // At the edge of an assumed range, or when exploring, ask before going further.
      const ask = L.explore || (this.store.data.range.source === 'auto' && !L.oneWay && !b.memory && !r.octaveShift);
      if (r.ok && ask && L.leg === 'out' && L.atLimit) {
        await this.wait(1);
        this.reply = null; this.set({ phase: 'comfort', caption: 'Was that key comfortable?' });
        await this.until(() => this.reply);
        const lim = L.sign > 0 ? 'ceil' : 'floor';
        if (this.reply === 'yes' && (b.extended = (b.extended || 0) + 1) <= 4) {
          L[lim] += L.sign;
          const R = this.store.data.range;      // the singer said this key was comfortable
          this.store.setRange(L.sign > 0 ? R.low : Math.min(R.low, L.root + b.ex.min), L.sign > 0 ? Math.max(R.high, L.root + b.ex.max) : R.high, 'explored');
        } else L.turn();
        // succeed() on the way back from the limit handles the turn
        d = L.leg === 'back' && L.root !== L.start ? (L.mark('ok'), L.wins++, L.go(L.root - L.sign), { move: -L.sign, turned: true }) : L.succeed(Math.min(0.4, b.used / b.budget));
        this.set({ phase: 'review' });
      } else if (r.octaveShift && !b.octaved && this.store.data.range.source === 'auto') {
        // No range chosen: move the exercises to the octave the singer uses.
        b.octaved = true;
        const R = this.store.data.range;
        this.store.autoOctave(clamp(Math.sign(r.octaveShift) + (R.low < 48 ? -1 : R.low > 48 ? 1 : 0), -1, 1));
        L.mark(r.ok ? 'ok' : 'no'); if (r.ok) L.wins++;
        const from = L.root; Object.assign(L, VJ.rootLimits(b.ex, this.store.data.range));
        L.start = clamp(from + 12 * r.octaveShift, L.floor, L.ceil); L.go(L.start);
        d = { octave: true };
      } else d = r.ok ? L.succeed(b.used / b.budget) : L.fail(r.noVoice);
      await this.apply(b, L, d, r);
    }

    async apply(b, L, d, r) {
      this.emit();
      b.needDemo = !d.move || !!d.easier;
      await this.wait(r ? (r.ok ? 0.8 : 1.1) : 0.2);
      if (b.memory && r && r.ok) { b.len = Math.min(10, (b.len || 3) + (L.wins % 2 === 0 ? 1 : 0)); }
      if (d.quiet >= 3) { this.set({ micHelp: true }); this.pause(); this.set({ caption: 'I still can’t hear you' }); return; }
      if (d.quiet) await this.speak('I couldn’t hear you. Let’s try that again.', r.message);
      else if (d.octave) await this.speak('Let’s use your own octave.');
      else if (d.retry) await this.speak('Listen again, then try once more.');
      else if (d.slower) await this.speak('Try again at a slower tempo.');
      else if (d.easier) await this.speak('Stay within your comfortable vocal range.', 'Stay within your comfortable vocal range. Let’s use an easier key.');
      else if (d.gaveUp) await this.speak('Good effort. Let’s move on.');
      else if (d.turned) await this.speak(d.move < 0 ? 'Now let’s move back down.' : 'Now let’s move back up.');
      else if (d.done) await this.speak('Excellent. Exercise complete.');
      else if (L.wins === 1) await this.speak(`${r && r.overall < 82 ? 'Good.' : 'Excellent.'} Let’s move ${d.move > 0 ? 'up' : 'down'} one semitone.`);
      else { this.set({ caption: d.move > 0 ? 'Up one semitone' : 'Down one semitone' }); await this.wait(0.2); }
      if (L.done) { b.gaveUp = d.gaveUp; this.nextBlock(); return; }
      if (b.memory && r && r.ok) {
        // A new phrase each time, sized to stay inside the range from this key.
        const R = this.store.data.range;
        b.ex = VJ.generateMelody(b.len, R.high - R.low); Object.assign(L, VJ.rootLimits(b.ex, R));
        L.root = L.trail[L.trail.length - 1].root = clamp(L.root, L.floor, L.ceil);
        L.start = clamp(L.start, L.floor, L.ceil);
      }
    }
  };
}
