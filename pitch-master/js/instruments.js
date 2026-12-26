/* Pitch Master: the live instruments (piano, tuning meter, pitch trace, mic).
   React draws them once; analysis frames then move them directly, 60 times a second. */
(function (root) {
  'use strict';
  const { useRef, useEffect, useState, useLayoutEffect } = React;
  const html = htm.bind(React.createElement);
  const D = root.PMDsp;
  const C = { target: '#ff9470', voice: '#7adcf5', tune: '#9fe8b4', ink: '#f8ece2', muted: '#c9adae', line: '#553340', ground: '#1b0d14' };
  const signed = (c) => { const r = Math.round(c); return r > 0 ? '+' + r : r < 0 ? '−' + -r : '0'; };
  const hz = (f) => (f >= 1000 ? f.toFixed(0) : f.toFixed(1)) + ' Hz';
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function useFrames(engine, fn) {
    const ref = useRef(fn);
    ref.current = fn;
    useEffect(() => engine.on('frame', (f) => ref.current(f)), [engine]);
  }

  function useWidth(ref) {
    const [w, setW] = useState(0);
    useLayoutEffect(() => {
      const ro = new ResizeObserver(() => setW(ref.current ? ref.current.clientWidth : 0));
      ro.observe(ref.current); setW(ref.current.clientWidth);
      return () => ro.disconnect();
    }, []);
    return w;
  }

  // ---------- Piano ----------
  function Piano({ engine, target, pool, centre, onPress, label = 'Piano keyboard' }) {
    const box = useRef(null), chip = useRef(null), keys = useRef(null), lit = useRef(null);
    const width = useWidth(box);
    const octaves = Math.max(2, Math.min(5, Math.floor(width / 235)));
    const [shift, setShift] = useState(0);
    let mid = centre;
    const place = (m) => Math.max(1, Math.min(7 - octaves + 1, Math.round((m - 6) / 12 - 1 - (octaves - 1) / 2)));
    let first = place(mid);
    if (target != null) { // keep the target on the keyboard
      const o = D.octaveOf(target);
      if (o < first) first = o; else if (o > first + octaves - 1) first = o - octaves + 1;
    }
    useEffect(() => setShift(0), [target, octaves]);
    first = Math.max(1, Math.min(8 - octaves, first + shift));
    const lo = 12 * (first + 1), hi = lo + 12 * octaves; // ends on a C
    const whites = [], blacks = [];
    for (let m = lo; m <= hi; m++) (D.isBlack(m) ? blacks : whites).push(m);
    const ww = 100 / whites.length;

    useFrames(engine, (f) => {
      const m = f.midi == null ? null : Math.round(f.midi);
      if (m === lit.current && keys.current) return;
      const at = (n) => keys.current && keys.current.querySelector(`[data-m="${n}"]`);
      const old = at(lit.current); if (old) delete old.dataset.voice;
      const now = at(m); if (now) now.dataset.voice = '';
      lit.current = m;
      if (chip.current) {
        const off = m != null && !now;
        chip.current.hidden = !off;
        if (off) { chip.current.textContent = m < lo ? `◂ You: ${D.noteName(m)}` : `You: ${D.noteName(m)} ▸`; chip.current.dataset.side = m < lo ? 'l' : 'r'; }
      }
    });
    useEffect(() => engine.on('note', (m, on) => {
      if (!keys.current) return;
      keys.current.querySelectorAll('[data-down]').forEach((k) => delete k.dataset.down);
      const k = on && keys.current.querySelector(`[data-m="${m}"]`);
      if (k) k.dataset.down = '';
    }), [engine]);

    const home = target != null && target >= lo && target <= hi ? target : lo;
    const move = (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!d) return;
      const k = keys.current.querySelector(`[data-m="${Number(e.target.dataset.m) + d}"]`);
      if (k) { e.preventDefault(); k.focus(); }
    };
    const key = (m) => {
      const black = D.isBlack(m), i = whites.indexOf(black ? m - 1 : m);
      return html`<button key=${m} type="button" data-m=${m} tabIndex=${m === home ? 0 : -1}
        className=${(black ? 'key black' : 'key white') + (m === target ? ' target' : '') + (pool && pool.has(m) ? ' pool' : '')}
        style=${black ? { left: `${(i + 1) * ww}%`, width: `${ww * 0.6}%` } : { width: `${ww}%` }}
        aria-label=${D.noteName(m) + (m === target ? ', target' : '')} onPointerDown=${(e) => { e.currentTarget.dataset.press = '1'; onPress && onPress(m); }}
        onClick=${(e) => { if (e.currentTarget.dataset.press) delete e.currentTarget.dataset.press; else if (onPress) onPress(m); }}>
        ${m === target ? html`<b>${D.noteName(m)}</b>` : !black && D.mod12(m) === 0 ? html`<span>${D.noteName(m)}</span>` : null}
      </button>`;
    };
    return html`<div className="piano" ref=${box}>
      <div className="fallboard">
        <button type="button" className="oct" aria-label="Show lower octaves" disabled=${first <= 1} onClick=${() => setShift(shift - 1)}>◂</button>
        <span className="maker" aria-hidden="true">Pitch Master</span>
        <button type="button" className="oct" aria-label="Show higher octaves" disabled=${first >= 8 - octaves} onClick=${() => setShift(shift + 1)}>▸</button>
      </div>
      <div className="felt"></div>
      <div className="keys" role="group" aria-label=${label} ref=${keys} onKeyDown=${move}>
        ${whites.map(key)}${blacks.map(key)}
        <div className="chip" ref=${chip} hidden></div>
      </div>
    </div>`;
  }

  // ---------- Tuning meter: a lit VU-style needle, −50 to +50 cents ----------
  const PX = 200, PY = 262, SWEEP = 44;
  const at = (cents, r) => { const a = ((cents / 50) * SWEEP * Math.PI) / 180; return [PX + r * Math.sin(a), PY - r * Math.cos(a)]; };
  const arc = (a, b, r) => { const [x1, y1] = at(a, r), [x2, y2] = at(b, r); return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`; };
  const TICKS = [-50, -40, -30, -20, -15, -10, 0, 10, 15, 20, 30, 40, 50];

  function Meter({ engine, game }) {
    const needle = useRef(null), word = useRef(null), box = useRef(null), bar = useRef(null);
    const pos = useRef(-62), said = useRef(0);
    useFrames(engine, (f) => {
      const g = game && game.current, tgt = g ? g.target : f.midi == null ? null : Math.round(f.midi);
      const cents = f.midi == null || tgt == null ? null : (f.midi - tgt) * 100;
      const to = cents == null ? -62 : Math.max(-60, Math.min(60, cents));
      pos.current += (to - pos.current) * (still() ? 1 : cents == null ? 0.07 : 0.28);
      needle.current.setAttribute('transform', `rotate(${(pos.current / 50) * SWEEP} ${PX} ${PY})`);
      if (g) {
        const p = g.phase === 'listen' ? g.hold.progress : g.phase === 'judged' || g.phase === 'between' ? 1 : 0;
        bar.current.style.transform = `scaleX(${p})`;
        bar.current.dataset.off = g.phase === 'listen' && !g.hold.onTarget ? '1' : '0';
      }
      if (f.t - said.current < 90 || !f.fresh) return;
      said.current = f.t;
      const a = Math.abs(cents);
      const s = cents == null ? '' : a <= 15 ? 'tune' : cents > 0 ? 'sharp' : 'flat';
      box.current.dataset.state = s;
      word.current.textContent = cents == null ? (f.gated ? 'Listen' : f.live ? 'Sing' : 'At rest') : s === 'tune' ? 'In tune' : a > 100 ? `${(a / 100).toFixed(0)} semitone${Math.round(a / 100) > 1 ? 's' : ''} ${s}` : `${Math.round(a)} cents ${s}`;
    });
    return html`<div className="meter" ref=${box} data-state="">
      <svg viewBox="0 0 400 196" role="img" aria-label="Tuning meter from 50 cents flat to 50 cents sharp">
        <defs>
          <radialGradient id="lamp" cx="50%" cy="100%" r="95%"><stop offset="0" stopColor="#fff6dd"/><stop offset=".6" stopColor="#f8e3bb"/><stop offset="1" stopColor="#dfb888"/></radialGradient>
          <linearGradient id="glass" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".5"/><stop offset=".45" stopColor="#fff" stopOpacity="0"/></linearGradient>
          <clipPath id="face"><rect x="6" y="6" width="388" height="184" rx="12"/></clipPath>
        </defs>
        <rect x="0" y="0" width="400" height="196" rx="17" fill="#0d060a"/>
        <g clipPath="url(#face)">
          <rect x="6" y="6" width="388" height="184" fill="url(#lamp)"/>
          <path d=${arc(-50, 50, 196)} fill="none" stroke="#3a1c22" strokeWidth="2"/>
          <path d=${arc(-50, -30, 188)} fill="none" stroke="#c9704f" strokeWidth="9"/><path d=${arc(30, 50, 188)} fill="none" stroke="#c9704f" strokeWidth="9"/>
          <path d=${arc(-30, -15, 188)} fill="none" stroke="#d9a441" strokeWidth="9"/><path d=${arc(15, 30, 188)} fill="none" stroke="#d9a441" strokeWidth="9"/>
          <path d=${arc(-15, 15, 188)} fill="none" stroke="#3f9a62" strokeWidth="9"/>
          ${TICKS.map((c) => { const big = [0, 15, 30, 50].includes(Math.abs(c)), [x1, y1] = at(c, 196), [x2, y2] = at(c, big ? 210 : 203), [tx, ty] = at(c, 221); return html`<g key=${c}><path d=${`M${x1} ${y1}L${x2} ${y2}`} stroke="#3a1c22" strokeWidth=${big ? 2.2 : 1.2}/>${big && html`<text x=${tx} y=${ty + 4} textAnchor="middle" fontSize="14" fontWeight="600" fill="#3a1c22">${Math.abs(c)}</text>`}</g>`; })}
          <text x="52" y="150" fontSize="17" fontWeight="600" fill="#3a1c22">Flat</text>
          <text x="348" y="150" textAnchor="end" fontSize="17" fontWeight="600" fill="#3a1c22">Sharp</text>
          <text x="200" y="128" textAnchor="middle" fontSize="13" fill="#6d4540">cents</text>
          <g ref=${needle} transform=${`rotate(-55 ${PX} ${PY})`}><path d=${`M${PX + 5} ${PY}L${PX + 3} 66`} stroke="#3a1c22" strokeOpacity=".22" strokeWidth="4"/><path d=${`M${PX} ${PY}L${PX} 58`} stroke="#b3202f" strokeWidth="3" strokeLinecap="round"/></g>
          <path d="M150 196a50 26 0 0 1 100 0z" fill="#2a141b"/>
          <path d="M6 6H394V60L6 150z" fill="url(#glass)"/>
        </g>
      </svg>
      <div className="holdbar"><i ref=${bar}></i></div>
      <p className="verdict" ref=${word}>At rest</p>
    </div>`;
  }

  // ---------- Pitch trace: the last six seconds against the target line ----------
  function sizeCanvas(cv) {
    const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [g, w, h];
  }
  function Trace({ engine, game }) {
    const cv = useRef(null), pts = useRef([]), mid = useRef(null);
    useFrames(engine, (f) => {
      const G = game.current, P = pts.current;
      if (!cv.current) return;
      if (f.fresh) P.push([f.t, f.midi]);
      while (P.length && P[0][0] < f.t - 6000) P.shift();
      const tgt = G.target;
      mid.current = mid.current == null || still() ? tgt : mid.current + (tgt - mid.current) * 0.12;
      const [g, w, h] = sizeCanvas(cv.current), left = 44, span = 5.4;
      const y = (m) => h / 2 - ((m - mid.current) / span) * h;
      g.clearRect(0, 0, w, h);
      // scoring bands
      g.fillStyle = 'rgba(255,148,112,.10)'; g.fillRect(left, y(tgt + 0.5), w, y(tgt - 0.5) - y(tgt + 0.5));
      g.fillStyle = 'rgba(255,148,112,.14)'; g.fillRect(left, y(tgt + 0.3), w, y(tgt - 0.3) - y(tgt + 0.3));
      g.fillStyle = 'rgba(159,232,180,.24)'; g.fillRect(left, y(tgt + 0.15), w, y(tgt - 0.15) - y(tgt + 0.15));
      g.font = '500 13px "Hanken Grotesk",system-ui,sans-serif'; g.textBaseline = 'middle';
      for (let m = Math.round(mid.current) - 3; m <= Math.round(mid.current) + 3; m++) {
        const yy = y(m);
        if (yy < 8 || yy > h - 8) continue;
        g.strokeStyle = C.line; g.lineWidth = 1; g.beginPath(); g.moveTo(left, yy); g.lineTo(w, yy); g.stroke();
        g.fillStyle = m === tgt ? C.target : C.muted; g.fillText(D.noteName(m), 6, yy);
      }
      g.strokeStyle = C.target; g.lineWidth = 2; g.beginPath(); g.moveTo(left, y(tgt)); g.lineTo(w, y(tgt)); g.stroke();
      // the voice: wide soft stroke under a thin bright one
      const X = (t) => w - 18 - ((f.t - t) / 6000) * (w - left - 18);
      const path = () => {
        g.beginPath();
        let prev = null;
        for (const [t, m] of P) {
          if (m == null || X(t) < left) { prev = null; continue; }
          const yy = Math.max(5, Math.min(h - 5, y(m)));
          if (prev == null || Math.abs(m - prev) > 2) g.moveTo(X(t), yy); else g.lineTo(X(t), yy);
          prev = m;
        }
        g.stroke();
      };
      g.lineJoin = g.lineCap = 'round'; g.strokeStyle = C.voice;
      g.globalAlpha = 0.22; g.lineWidth = 11; path();
      g.globalAlpha = 1; g.lineWidth = 3; path();
      if (f.midi != null) { g.fillStyle = '#fff'; g.beginPath(); g.arc(X(f.t), Math.max(5, Math.min(h - 5, y(f.midi))), 5, 0, 7); g.fill(); }
    });
    return html`<canvas className="trace" ref=${cv} role="img" aria-label="Your pitch over the last six seconds against the target note"></canvas>`;
  }

  // ---------- Microphone: spectrum around the mic, level inside the ring ----------
  function MicRing({ engine }) {
    const cv = useRef(null), lvl = useRef(0);
    useFrames(engine, (f) => {
      if (!cv.current) return;
      const [g, w, h] = sizeCanvas(cv.current), cx = w / 2, cy = h / 2, r0 = Math.min(w, h) * 0.3;
      g.clearRect(0, 0, w, h);
      if (f.fresh || !f.live) lvl.current += (Math.max(0, Math.min(1, (f.db + 65) / 50)) - lvl.current) * 0.3;
      const on = f.live && !f.gated;
      g.fillStyle = on ? `rgba(122,220,245,${0.08 + lvl.current * 0.32})` : 'rgba(255,255,255,.05)';
      g.beginPath(); g.arc(cx, cy, r0 * (0.86 + lvl.current * 0.14), 0, 7); g.fill();
      const N = 44, max = Math.min(w, h) / 2 - r0 - 3;
      g.strokeStyle = on ? C.voice : '#7a5561'; g.lineWidth = 2.5; g.lineCap = 'round'; g.beginPath();
      for (let i = 0; i < N; i++) {
        const k = i < N / 2 ? i : N - 1 - i, v = f.bins ? f.bins[2 + Math.floor(k * 1.8)] / 255 : 0;
        const a = -Math.PI / 2 + ((i + 0.5) / N) * 2 * Math.PI, l = 1.5 + v * v * max;
        g.moveTo(cx + r0 * Math.cos(a), cy + r0 * Math.sin(a)); g.lineTo(cx + (r0 + l) * Math.cos(a), cy + (r0 + l) * Math.sin(a));
      }
      g.stroke();
      const s = r0 / 30; // microphone glyph
      g.strokeStyle = g.fillStyle = on ? C.ink : '#a98a90'; g.lineWidth = 2.6 * s;
      g.beginPath(); g.roundRect(cx - 5.5 * s, cy - 16 * s, 11 * s, 20 * s, 5.5 * s); g.fill();
      g.beginPath(); g.arc(cx, cy - 2 * s, 10.5 * s, 0.15, Math.PI - 0.15); g.moveTo(cx, cy + 8.5 * s); g.lineTo(cx, cy + 15 * s); g.moveTo(cx - 6 * s, cy + 15 * s); g.lineTo(cx + 6 * s, cy + 15 * s); g.stroke();
    });
    return html`<canvas className="micring" ref=${cv} aria-hidden="true"></canvas>`;
  }

  /** What the microphone hears now: note, frequency, cents from the target. */
  function VoiceReadout({ engine, game }) {
    const n = useRef(null), q = useRef(null), said = useRef(0);
    useFrames(engine, (f) => {
      if (!f.fresh || f.t - said.current < 90) return;
      said.current = f.t;
      const m = f.midi == null ? null : D.describe(f.freq);
      n.current.textContent = m ? m.name + m.octave : '–';
      if (!m) { q.current.textContent = f.gated && f.live ? 'Mic waits for the piano' : f.live ? 'Waiting for your voice' : 'Microphone off'; return; }
      const c = game && game.current ? (f.midi - game.current.target) * 100 : m.cents;
      q.current.textContent = Math.abs(c) < 1000 ? `${hz(f.freq)}, ${signed(c)} cents` : hz(f.freq);
    });
    return html`<div><strong className="big voice" ref=${n}>–</strong><span className="sub" ref=${q}>Waiting for your voice</span></div>`;
  }

  /** Level bar with the gate marked, for settings. */
  function LevelBar({ engine, gateDb }) {
    const fill = useRef(null), v = useRef(0);
    const pct = (db) => Math.max(0, Math.min(100, ((db + 80) / 70) * 100));
    useFrames(engine, (f) => {
      if (f.fresh) v.current += (pct(f.db) - v.current) * 0.35;
      fill.current.style.width = v.current + '%';
      fill.current.dataset.open = f.db > gateDb ? '1' : '0';
    });
    return html`<div className="level" role="img" aria-label="Microphone level and cut-off"><i ref=${fill}></i><u style=${{ left: pct(gateDb) + '%' }}></u></div>`;
  }

  root.PMUI = { html, useFrames, useWidth, Piano, Meter, Trace, MicRing, VoiceReadout, LevelBar, signed, hz };
})(window);
