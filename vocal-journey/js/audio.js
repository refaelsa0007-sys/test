// Audio engine: one AudioContext, the piano, the metronome, the microphone and speech.
{
  const { Emitter, clamp } = VJ;

  // ---------- Piano: modelled strings, rendered once per note and cached ----------
  // Each partial is a pair of slightly detuned decaying resonators, with string
  // inharmonicity and a hammer knock, which gives the two-stage decay of a real piano.
  const renderNote = (ctx, midi) => {
    const sr = ctx.sampleRate, f0 = VJ.midiToFreq(midi);
    const len = Math.floor(sr * clamp(6 - (midi - 36) * 0.055, 2.2, 6));
    const buf = ctx.createBuffer(2, len, sr), L = buf.getChannelData(0), R = buf.getChannelData(1);
    const B = 0.00022 * 2 ** ((midi - 60) / 14);
    const partials = Math.min(22, Math.floor(9000 / f0));
    for (let n = 1; n <= partials; n++) {
      const f = n * f0 * Math.sqrt(1 + B * n * n);
      if (f > sr * 0.45) break;
      const amp = (n === 1 ? 1 : n ** -1.15) * Math.abs(Math.sin(Math.PI * n * 0.121)) * Math.exp(-n * 0.05 * (midi / 60) ** 2);
      const decay = (0.55 + (midi - 21) * 0.018) * (1 + n * 0.22);
      for (const [det, dm, g, pan] of [[-0.22, 1.9, 0.62, -0.18], [0.26, 0.55, 0.38, 0.18]]) {
        const w = 2 * Math.PI * (f + det * Math.sqrt(n) * f0 / 440) / sr, r = Math.exp(-decay * dm / sr);
        const c = 2 * r * Math.cos(w), r2 = r * r;
        let y1 = 0, y2 = -Math.sin(w) * amp * g / r;
        const gl = 1 - pan, gr = 1 + pan;
        for (let i = 0; i < len; i++) {
          const y = c * y1 - r2 * y2; y2 = y1; y1 = y;
          L[i] += y * gl; R[i] += y * gr;
        }
      }
    }
    let k = 0, peak = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      if (t < 0.03) { k += ((Math.random() * 2 - 1) - k) * 0.18; const h = k * 0.5 * Math.exp(-t * 160); L[i] += h; R[i] += h; }
      const edge = Math.min(1, t / 0.002, (len - i) / (0.15 * sr));
      L[i] *= edge; R[i] *= edge;
      peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    }
    for (let i = 0; i < len; i++) { L[i] /= peak; R[i] /= peak; }
    return buf;
  };

  VJ.AudioEngine = class extends Emitter {
    constructor() { super(); this.ctx = null; this.cache = new Map(); this.voices = new Set(); this.volume = 0.75; }
    // Call from a user gesture.
    async unlock() {
      if (!this.ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) throw new Error('This browser has no Web Audio support.');
        const c = this.ctx = new AC({ latencyHint: 'interactive' });
        this.master = c.createGain(); this.master.gain.value = this.volume;
        const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
        const wet = c.createGain(); wet.gain.value = 0.13;
        const room = c.createConvolver(), n = Math.floor(c.sampleRate * 1.1), ir = c.createBuffer(2, n, c.sampleRate);
        for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let s = 0; for (let i = 0; i < n; i++) { s += ((Math.random() * 2 - 1) - s) * 0.35; d[i] = s * (1 - i / n) ** 3; } }
        room.buffer = ir;
        this.master.connect(comp); this.master.connect(room); room.connect(wet); wet.connect(comp); comp.connect(c.destination);
        // Fill the cache around the middle of the keyboard while idle.
        let m = 45; const fill = () => { if (m > 80) return; this.buffer(m++); setTimeout(fill, 40); }; setTimeout(fill, 300);
      }
      if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
      return this.ctx;
    }
    get now() { return this.ctx ? this.ctx.currentTime : 0; }
    get outputLatency() { return this.ctx ? (this.ctx.outputLatency || this.ctx.baseLatency || 0.01) : 0; }
    setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.now, 0.02); }
    buffer(m) { let b = this.cache.get(m); if (!b) this.cache.set(m, b = renderNote(this.ctx, m)); return b; }

    // Schedule a note. dur undefined = hold until the returned stop() is called.
    play(midi, { when = 0, dur, vel = 0.7, cents = 0 } = {}) {
      const c = this.ctx; if (!c) return () => {};
      const t = Math.max(when, c.currentTime + 0.004), src = c.createBufferSource(), g = c.createGain(), lp = c.createBiquadFilter();
      src.buffer = this.buffer(midi); src.playbackRate.value = 2 ** (cents / 1200);
      lp.type = 'lowpass'; lp.frequency.value = 1400 + 7500 * vel; // softer touch, darker tone
      g.gain.setValueAtTime(0.55 * vel, t);
      src.connect(lp); lp.connect(g); g.connect(this.master); src.start(t);
      const v = { stop: at => { if (at === undefined && c.currentTime < t) { try { src.stop(); } catch { /* ended */ } return; } const e = Math.max(at ?? c.currentTime, t); g.gain.cancelScheduledValues(e); g.gain.setValueAtTime(0.55 * vel, e); g.gain.setTargetAtTime(0, e, 0.07); try { src.stop(e + 0.5); } catch { /* already stopped */ } } };
      src.onended = () => this.voices.delete(v);
      this.voices.add(v);
      if (dur !== undefined) { g.gain.setTargetAtTime(0, t + dur, 0.07); src.stop(t + dur + 0.6); }
      return () => v.stop();
    }
    // Soft click above the detector's range so it cannot be mistaken for a voice.
    click(when, accent) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = Math.max(when, c.currentTime);
      o.frequency.value = accent ? 3400 : 2800;
      g.gain.setValueAtTime(accent ? 0.16 : 0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.05);
      const v = { stop: () => { try { o.stop(); } catch { /* ended */ } } };
      o.onended = () => this.voices.delete(v); this.voices.add(v);
    }
    playMelody(mel, t0, vel = 0.72) { for (const n of mel.notes) this.play(n.midi, { when: t0 + n.start, dur: n.dur, vel }); }
    stopAll() { for (const v of [...this.voices]) v.stop(); this.voices.clear(); }
  };

  // ---------- Microphone ----------
  const WORKLET = `registerProcessor('vj-tap', class extends AudioWorkletProcessor {
    constructor(){super();this.b=new Float32Array(512);this.n=0}
    process(i){const x=i[0][0];if(x){this.b.set(x,this.n);this.n+=x.length;if(this.n>=512){this.port.postMessage({b:this.b.slice(),t:currentTime+x.length/sampleRate});this.n=0}}return true}})`;

  VJ.micProblem = e => {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return { code: 'denied', title: 'Microphone is not available here', body: 'Access was declined or this app does not allow it. If you just allowed it and the page reloaded, press start again. Otherwise allow the microphone in your browser’s site settings, or open this page in a desktop browser.' };
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return { code: 'missing', title: 'No microphone found', body: 'Connect a microphone or headset, then try again.' };
    if (n === 'NotReadableError' || n === 'AbortError') return { code: 'busy', title: 'Microphone is busy', body: 'Another app may be using it. Close that app, then try again.' };
    if (n === 'InsecureError') return { code: 'insecure', title: 'A secure page is needed', body: 'Browsers only allow the microphone over HTTPS or on localhost.' };
    return { code: 'other', title: 'Microphone could not start', body: (e && e.message) || 'Try again, or reload the page.' };
  };

  VJ.Microphone = class extends Emitter {
    constructor(audio) { super(); this.audio = audio; this.live = { voiced: false, midi: null, db: -90, gate: -50, confidence: 0 }; this.stream = null; this.sensitivity = 0.5; }
    get on_() { return !!this.stream; }
    async start() {
      if (this.stream) return;
      if (this.starting) return this.starting;
      this.starting = this._start().finally(() => { this.starting = null; });
      return this.starting;
    }
    async _start() {
      const md = navigator.mediaDevices;
      if (!md || !md.getUserMedia) throw Object.assign(new Error('Microphone needs a secure page'), { name: globalThis.isSecureContext ? 'NotAllowedError' : 'InsecureError' });
      const ctx = await this.audio.unlock();
      // Call processing distorts pitch and level, so ask for the raw signal.
      const stream = await md.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
      if (ctx.state !== 'running') await ctx.resume();
      this.stream = stream;
      const tr = stream.getAudioTracks()[0];
      tr.onended = () => { this.stop(); this.emit({ lost: true }); };
      this.inputLatency = (tr.getSettings && tr.getSettings().latency) || 0.015;
      this.tracker = new VJ.VoiceTracker(ctx.sampleRate);
      const src = ctx.createMediaStreamSource(stream), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 60; lp.type = 'lowpass'; lp.frequency.value = 3500;
      src.connect(hp); hp.connect(lp);
      const mute = ctx.createGain(); mute.gain.value = 0; mute.connect(ctx.destination);
      let tap;
      try {
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        if (!this.moduleReady) await ctx.audioWorklet.addModule(url);
        this.moduleReady = true;
        tap = new AudioWorkletNode(ctx, 'vj-tap');
        tap.port.onmessage = e => this.handle(e.data.b, e.data.t);
        this.path = 'worklet';
      } catch { // older browsers, or a policy that blocks worklets
        tap = ctx.createScriptProcessor(512, 1, 1);
        tap.onaudioprocess = e => this.handle(e.inputBuffer.getChannelData(0), ctx.currentTime);
        this.path = 'script';
      }
      if (this.stream !== stream) { stream.getTracks().forEach(t => t.stop()); return; }
      lp.connect(tap); tap.connect(mute);
      this.nodes = [src, hp, lp, tap, mute];
      this.emit({ started: true });
    }
    handle(chunk, t) {
      if (!this.stream) return;
      this.tracker.sensitivity = this.sensitivity;
      const f = this.tracker.push(chunk, t);
      this.live = f;
      this.emit({ frame: f });
    }
    setMinConfidence(c) { if (this.tracker) this.tracker.minConfidence = c; }
    stop() {
      if (this.stream) this.stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
      this.stream = null;
      (this.nodes || []).forEach(n => { try { n.disconnect(); } catch { /* gone */ } });
      this.nodes = [];
      this.live = { voiced: false, midi: null, db: -90, gate: -50, confidence: 0 };
      this.emit({ stopped: true });
    }
  };

  // ---------- Spoken instructions ----------
  VJ.speech = {
    enabled: true, volume: 0.9,
    get supported() { return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'; },
    // Resolves when speech ends. Never blocks: engines that stay silent time out.
    say(text) {
      if (!this.enabled || !this.supported) return Promise.resolve(false);
      return new Promise(res => {
        let started = false, done = false;
        const end = v => { if (!done) { done = true; clearTimeout(a); clearTimeout(b); res(v); } };
        const a = setTimeout(() => { if (!started) { speechSynthesis.cancel(); end(false); } }, 1800);
        const b = setTimeout(() => { speechSynthesis.cancel(); end(true); }, 2500 + text.length * 95);
        try {
          speechSynthesis.cancel();
          const u = this.current = new SpeechSynthesisUtterance(text); // keep a reference: Chrome drops events otherwise
          u.lang = 'en-US'; u.rate = 0.98; u.volume = this.volume;
          const vs = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
          u.voice = vs.find(v => /natural|samantha|google us|aria|jenny/i.test(v.name)) || vs.find(v => v.default) || vs[0] || null;
          u.onstart = () => { started = true; }; u.onend = () => end(true); u.onerror = () => end(false);
          speechSynthesis.speak(u);
        } catch { end(false); }
      });
    },
    cancel() { try { if (this.supported) speechSynthesis.cancel(); } catch { /* ignore */ } },
  };
}
