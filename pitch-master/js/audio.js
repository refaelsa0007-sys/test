/* Pitch Master: Web Audio engine. Plays the piano, listens to the microphone and
   sends one frame of analysis per animation frame. While the piano (or its room
   tail) is sounding, `gated` is true and no pitch is analysed, so the game can
   never score its own speaker output. */
(function (root) {
  'use strict';
  const D = root.PMDsp;
  const MIN_CONFIDENCE = 0.82;
  const TAIL_MS = 380; // damper release + room reverb

  const MIC_ERRORS = {
    unsupported: ['This browser can’t open a microphone', 'Pitch Master needs a current version of Chrome, Edge, Firefox or Safari.'],
    insecure: ['The page isn’t secure', 'Browsers only allow the microphone over HTTPS or on localhost. Open the game from one of those.'],
    denied: ['Microphone access is blocked', 'Allow the microphone for this site in your browser’s address bar or system settings, then try again.'],
    viewer: ['This view of Claude can’t share the microphone', 'No permission can fix it here: the Claude mobile apps and some desktop windows keep the microphone to themselves. Open this page’s link at claude.ai in Chrome, Edge or Safari instead.'],
    artifact: ['The microphone is turned off for this artifact', 'An earlier “don’t allow” is remembered. Open the artifact’s Permissions menu in Claude, allow the microphone, then reload the page.'],
    asking: ['Claude is connecting the microphone', 'If you just chose Allow, the page reloads by itself. Then press Start again. If nothing reloads, reload the page yourself.'],
    site: ['Your browser is blocking the microphone', 'Allowing it once in the page isn’t enough if the browser has blocked the site. Click the icon beside the address bar, open the site’s permissions, set Microphone to Allow, and reload.'],
    system: ['Your computer or phone is blocking the microphone', 'The site is allowed, but the system isn’t letting the browser use the microphone. Turn it on for your browser in the system’s Privacy settings, under Microphone, then restart the browser.'],
    missing: ['No microphone found', 'Plug in or switch on a microphone, then try again.'],
    busy: ['The microphone is in use', 'Another app may be holding it. Close that app, then try again.'],
    lost: ['The microphone was disconnected', 'Reconnect it, then try again.'],
    failed: ['The microphone didn’t start', 'Try again. If it keeps failing, reload the page.'],
  };
  // Claude's own record of this artifact's permission, fetched early because it can be slow to answer
  let claudePerms = null;
  if (root.claude && root.claude.use) root.claude.use('permissions').then((p) => { claudePerms = p; }, () => {});

  /** "Not allowed" has five different causes with five different fixes. Find out which. */
  async function whyDenied(e) {
    const facts = { message: e.message, framed: root.self !== root.top, policy: null, browser: null, claude: null };
    try { const p = document.permissionsPolicy || document.featurePolicy; if (p) facts.policy = p.allowsFeature('microphone'); } catch (x) { /* not supported */ }
    try { facts.browser = (await navigator.permissions.query({ name: 'microphone' })).state; } catch (x) { /* not supported */ }
    try { if (claudePerms) facts.claude = await Promise.race([claudePerms.state('microphone'), new Promise((r) => setTimeout(r, 1000, null))]); } catch (x) { /* not available */ }
    let code = 'denied';
    if (/system/i.test(e.message)) code = 'system';
    else if (facts.claude === 'unavailable') code = 'viewer';
    else if (facts.claude === 'denied') code = 'artifact';
    else if (facts.framed && facts.policy === false) code = 'asking';
    else if (facts.browser === 'denied') code = 'site';
    else if (facts.browser === 'granted') code = 'system';
    return Object.assign(micError(code), { facts });
  }
  const micError = (code) => Object.assign(new Error(MIC_ERRORS[code][0]), { code, title: MIC_ERRORS[code][0], help: MIC_ERRORS[code][1] });

  class Engine {
    constructor() {
      this.ctx = null;
      this.volume = 0.8;
      this.gateDb = -50;
      this.cache = new Map();
      this.playing = new Set();
      this.busyUntil = 0;
      this.frameSubs = new Set();
      this.noteSubs = new Set();
      this.stateSubs = new Set();
      this.stream = null;
      this.smoother = new D.PitchSmoother(5);
      this.lastDetect = 0;
      this.cost = 0;
      this.timers = [];
      const loop = () => { this.tick(performance.now()); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      document.addEventListener('visibilitychange', () => { if (!document.hidden && this.ctx) this.ctx.resume().catch(() => {}); });
    }

    // ----- output -----
    /** Call from a click: browsers only start audio on a user gesture. */
    async unlock() {
      if (!this.ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) throw micError('unsupported');
        const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
        this.master = ctx.createGain();
        this.master.gain.value = this.volume;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.ratio.value = 3;
        this.master.connect(comp).connect(ctx.destination);
        // Small wooden room
        const n = Math.floor(ctx.sampleRate * 0.45), ir = ctx.createBuffer(2, n, ctx.sampleRate), rnd = D.seeded(11);
        for (let c = 0; c < 2; c++) {
          const d = ir.getChannelData(c);
          let lp = 0;
          for (let i = 0; i < n; i++) { lp += 0.35 * (rnd() * 2 - 1 - lp); d[i] = lp * Math.pow(1 - i / n, 3); }
        }
        const conv = ctx.createConvolver(), wet = ctx.createGain();
        conv.buffer = ir; wet.gain.value = 0.16;
        this.room = conv;
        conv.connect(wet).connect(this.master);
      }
      if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 600))]);
    }

    setVolume(v) {
      this.volume = v;
      if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }

    buffer(midi) {
      let b = this.cache.get(midi);
      if (!b) {
        const sr = this.ctx.sampleRate, [L, R] = D.renderPiano(D.midiToFreq(midi), sr, 2.4);
        b = this.ctx.createBuffer(2, L.length, sr);
        b.getChannelData(0).set(L); b.getChannelData(1).set(R);
        this.cache.set(midi, b);
      }
      return b;
    }

    /** Play notes one after another. Resolves nothing; watch frames for `gated` to drop. */
    play(notes, { dur = 1.4, gap = 0.08, velocity = 0.85 } = {}) {
      if (!this.ctx) return;
      this.silence();
      const ctx = this.ctx, bufs = notes.map((m) => this.buffer(m)), t0 = ctx.currentTime + 0.03;
      const latency = (ctx.outputLatency || ctx.baseLatency || 0.02) * 1000;
      notes.forEach((m, i) => {
        const at = t0 + i * (dur + gap), src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = bufs[i];
        g.gain.setValueAtTime(velocity, at);
        g.gain.setValueAtTime(velocity, at + dur - 0.02);
        g.gain.setTargetAtTime(0, at + dur - 0.02, 0.04); // damper falls
        src.connect(g); g.connect(this.master); g.connect(this.room);
        src.start(at); src.stop(at + dur + 0.35);
        this.playing.add(src);
        src.onended = () => this.playing.delete(src);
        const ms = (at - ctx.currentTime) * 1000 + latency;
        this.timers.push(setTimeout(() => this.noteSubs.forEach((f) => f(m, true)), ms));
        this.timers.push(setTimeout(() => this.noteSubs.forEach((f) => f(m, false)), ms + dur * 1000));
      });
      const total = notes.length * (dur + gap) * 1000 + latency + TAIL_MS;
      this.busyUntil = performance.now() + total;
      this.smoother.reset();
    }

    silence() {
      this.timers.forEach(clearTimeout); this.timers = [];
      this.noteSubs.forEach((f) => f(null, false));
      this.playing.forEach((s) => { try { s.stop(); } catch (e) { /* not started yet */ } });
      this.playing.clear();
      this.busyUntil = Math.min(this.busyUntil, performance.now() + TAIL_MS);
    }

    // ----- microphone -----
    get live() { return !!this.stream; }

    async openMic(deviceId) {
      if (root.isSecureContext === false) throw micError('insecure');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw micError('unsupported');
      if (this.stream && (deviceId || '') === (this.deviceId || '')) return;
      this.closeMic();
      // Voice-call processing bends pitch and gates soft singing, so ask for the raw signal.
      const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      if (deviceId) audio.deviceId = { exact: deviceId };
      let stream;
      try {
        if (navigator.audioSession) { try { navigator.audioSession.type = 'play-and-record'; } catch (e) { /* older Safari */ } }
        stream = await navigator.mediaDevices.getUserMedia({ audio });
      } catch (e) {
        if (deviceId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) return this.openMic('');
        if (e.name === 'NotAllowedError' || e.name === 'SecurityError') throw await whyDenied(e);
        const code = { NotFoundError: 'missing', NotReadableError: 'busy', AbortError: 'busy' }[e.name];
        throw Object.assign(micError(code || 'failed'), { facts: { message: `${e.name}: ${e.message}` } });
      }
      try {
        const ctx = this.ctx;
        this.src = ctx.createMediaStreamSource(stream);
        const f = (type, freq, Q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; b.Q.value = Q; return b; };
        // Rumble out below 60 Hz; hiss and high harmonics out above 2 kHz (4th order). Lowpass Q is in dB.
        const hp = f('highpass', 60, -3), l1 = f('lowpass', 2000, -5.3), l2 = f('lowpass', 2000, 2.3);
        const size = 2 ** Math.ceil(Math.log2(ctx.sampleRate * 0.08));
        this.an = ctx.createAnalyser(); this.an.fftSize = size;
        this.spec = ctx.createAnalyser(); this.spec.fftSize = 1024; this.spec.smoothingTimeConstant = 0.7;
        this.src.connect(hp); hp.connect(l1); l1.connect(l2); l2.connect(this.an);
        this.src.connect(this.spec);
        this.buf = new Float32Array(size);
        this.bins = new Uint8Array(this.spec.frequencyBinCount);
        this.detector = new D.PitchDetector(ctx.sampleRate, size);
      } catch (e) {
        stream.getTracks().forEach((t) => t.stop());
        throw micError('failed');
      }
      this.stream = stream; this.deviceId = deviceId || '';
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (this.stream !== stream) return;
        this.closeMic();
        this.stateSubs.forEach((s) => s(micError('lost')));
      });
      this.stateSubs.forEach((s) => s(null));
    }

    closeMic() {
      if (!this.stream) return;
      this.src.disconnect();
      const s = this.stream;
      this.stream = null;
      s.getTracks().forEach((t) => t.stop());
      this.smoother.reset();
      this.stateSubs.forEach((f) => f(null));
    }

    async devices() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
      try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId); } catch (e) { return []; }
    }

    // ----- analysis -----
    tick(t) {
      const gated = t < this.busyUntil;
      const frame = { t, gated, live: this.live, db: -100, midi: null, freq: 0, confidence: 0, bins: null, fresh: true };
      if (this.live) {
        this.spec.getByteFrequencyData(this.bins);
        frame.bins = this.bins;
        const wait = this.cost > 6 ? 40 : 14; // slow phones analyse 25 times a second
        if (t - this.lastDetect < wait) frame.fresh = false;
        else {
          this.lastDetect = t;
          this.an.getFloatTimeDomainData(this.buf);
          let e = 0;
          for (let i = 0; i < this.buf.length; i++) e += this.buf[i] * this.buf[i];
          frame.db = 10 * Math.log10(e / this.buf.length + 1e-10);
          let raw = null;
          if (!gated && frame.db > this.gateDb) {
            const t1 = performance.now(), r = this.detector.detect(this.buf);
            this.cost = this.cost * 0.9 + (performance.now() - t1) * 0.1;
            frame.confidence = r.confidence;
            if (r.freq && r.confidence >= MIN_CONFIDENCE) raw = D.freqToMidi(r.freq);
          }
          frame.midi = gated ? null : this.smoother.push(t, raw);
          if (frame.midi != null) frame.freq = D.midiToFreq(frame.midi);
        }
      }
      this.frameSubs.forEach((f) => f(frame));
    }

    on(kind, fn) { const s = this[kind + 'Subs']; s.add(fn); return () => s.delete(fn); }
  }

  root.PMAudio = { Engine, micError };
})(window);
