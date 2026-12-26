// Shared interface pieces: hooks, piano, pitch roll, meters, charts.
{
  const { useState, useEffect, useRef, useReducer, useMemo, createElement } = React;
  const html = htm.bind(createElement);
  const { clamp, noteName, isBlack } = VJ;

  const store = VJ.store = new VJ.Store();
  const audio = VJ.audio = new VJ.AudioEngine();
  const mic = VJ.mic = new VJ.Microphone(audio);
  const sync = () => { const s = store.settings; audio.setVolume(s.volume); VJ.speech.enabled = s.speech; mic.sensitivity = s.sensitivity; };
  sync(); store.on(sync);

  const useSub = em => { const [, f] = useReducer(x => x + 1, 0); useEffect(() => em ? em.on(f) : undefined, [em]); };
  const useStore = () => { useSub(store); return store.data; };
  const useFrame = fn => { const r = useRef(fn); r.current = fn; useEffect(() => { let id, on = true; const go = () => { if (!on) return; r.current(); id = requestAnimationFrame(go); }; go(); return () => { on = false; cancelAnimationFrame(id); }; }, []); };
  const useWidth = () => { const ref = useRef(null), [w, set] = useState(0); useEffect(() => { const o = new ResizeObserver(e => set(Math.round(e[0].contentRect.width))); o.observe(ref.current); return () => o.disconnect(); }, []); return [ref, w]; };

  // ---------- Piano ----------
  // focus: [low, high] keeps those notes in view. targets: brass keys. playing: ref to the sounding note.
  const Piano = ({ focus, targets = [], playing, onNote, bar = true, listen = true, start = 48 }) => {
    const [ref, w] = useWidth(), keys = useRef({}), held = useRef(new Map());
    const [base, setBase] = useState(start);
    const whites = clamp(Math.floor(w / 40), 14, 29);
    const list = useMemo(() => { const a = []; let n = 0; for (let m = base; n < whites; m++) { a.push(m); if (!isBlack(m)) n++; } return a; }, [base, whites]);
    const fKey = focus ? focus.join() : '';
    useEffect(() => {
      if (!focus) return;
      const [lo, hi] = focus; if (lo >= list[0] && hi <= list[list.length - 1]) return;
      const span = Math.floor(whites / 7 * 12); let b = Math.round(lo - Math.max(1, (span - (hi - lo)) / 2)); while (isBlack(b)) b--;
      setBase(clamp(b, 21, 84));
    }, [fKey, whites]);
    const last = useRef({});
    useFrame(() => {
      const p = playing ? playing() : null, f = mic.live, s = listen && f.voiced ? Math.round(f.center ?? f.midi) : null, l = last.current;
      if (l.p !== p) { keys.current[l.p]?.classList.remove('playing'); keys.current[p]?.classList.add('playing'); l.p = p; }
      if (l.s !== s) { keys.current[l.s]?.classList.remove('sung'); keys.current[s]?.classList.add('sung'); l.s = s; }
    });
    useEffect(() => { last.current = {}; Object.values(keys.current).forEach(k => k && k.classList.remove('playing', 'sung')); }, [base, whites, targets.join()]);
    const press = async (id, m) => {
      const old = held.current.get(id); if (old && old.m === m) return;
      if (old) lift(id);
      if (m === null) return;
      const h = { m, stop: null }; held.current.set(id, h); keys.current[m]?.classList.add('down');
      await audio.unlock(); if (held.current.get(id) === h) h.stop = audio.play(m); else audio.play(m, { dur: 0.25 });
      onNote && onNote(m);
    };
    const lift = id => { const h = held.current.get(id); if (!h) return; held.current.delete(id); keys.current[h.m]?.classList.remove('down'); h.stop && h.stop(); };
    const at = e => { const k = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-midi]'); return k && ref.current.contains(k) ? +k.dataset.midi : null; };
    const down = e => { if (e.button) return; e.preventDefault(); try { ref.current.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } press(e.pointerId, at(e)); };
    const move = e => { if (held.current.has(e.pointerId)) press(e.pointerId, at(e) ?? held.current.get(e.pointerId).m); };
    const up = e => lift(e.pointerId);
    useEffect(() => () => [...held.current.keys()].forEach(lift), []);
    let n = 0; const T = new Set(targets), W = 100 / whites;
    return html`<div className="piano">
      ${bar && html`<div className="pianobar"><button className="quiet" onClick=${() => setBase(b => clamp(b - 12, 21, 84))} aria-label="One octave lower">−<span className="hidesm"> Octave</span></button>
        <div className="legend"><span><i style=${{ background: 'var(--brass)' }}></i>Target</span><span><i style=${{ background: 'var(--voice)' }}></i>Your voice</span></div>
        <button className="quiet" onClick=${() => setBase(b => clamp(b + 12, 21, 84))} aria-label="One octave higher">+<span className="hidesm"> Octave</span></button></div>`}
      <div className="felt"></div>
      <div className="keys" ref=${ref} onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} role="group" aria-label="Piano keyboard">
        ${list.map(m => {
          const b = isBlack(m); if (!b) n++;
          return html`<button key=${m} type="button" data-midi=${m} tabIndex=${m === list[0] ? 0 : -1} ref=${el => { keys.current[m] = el; }} aria-label=${noteName(m)}
            className=${`key${b ? ' black' : ''}${T.has(m) ? ' target' : ''}`} style=${b ? { left: `calc(${n * W}% - ${W * 0.31}%)`, width: W * 0.62 + '%' } : null}
            onKeyDown=${e => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) press('k', m); }
              const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); keys.current[m + d]?.focus(); }
            }} onKeyUp=${() => lift('k')} onBlur=${() => lift('k')}>${!b && (m % 12 === 0 || T.has(m)) ? noteName(m) : ''}</button>`;
        })}
      </div></div>`;
  };

  // ---------- Pitch roll: expected melody, playhead and the real sung curve ----------
  const Roll = ({ runner }) => {
    const ref = useRef(null);
    useFrame(() => {
      const c = ref.current; if (!c) return;
      const dpr = Math.min(2.5, devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const { melody: M, phase, result: R, hidden } = runner.state; if (!M || !W) return;
      const ms = M.notes.map(n => n.midi), lo = Math.min(...ms) - 2.5, hi = Math.max(...ms) + 2.5, rows = hi - lo;
      const padL = 40, padR = 12, X = t => padL + (t / M.total) * (W - padL - padR), Y = m => H - (m - lo) / rows * H, h = clamp(H / rows * 0.86, 8, 30);
      g.font = '13px Figtree, sans-serif'; g.textBaseline = 'middle';
      const used = new Set(ms);
      let lastY = 1e9;
      for (let m = Math.ceil(lo); m <= hi; m++) {
        g.fillStyle = used.has(m) ? '#3a1c25' : '#241118'; g.fillRect(padL, Y(m), W, 1);
        if (used.has(m) && lastY - Y(m) >= 14) { g.fillStyle = '#d3b9ba'; g.textAlign = 'left'; g.fillText(noteName(m), 6, Y(m)); lastY = Y(m); }
      }
      const ph = runner.playhead, active = phase === 'demo' || phase === 'sing', hide = hidden && !['review', 'comfort'].includes(phase);
      if (hide) { g.fillStyle = '#d3b9ba'; g.textAlign = 'center'; g.font = '16px Figtree, sans-serif'; g.fillText(phase === 'sing' ? '' : 'The melody is hidden. Use your ears.', (W + padL) / 2, H * 0.12); }
      else M.notes.forEach((n, i) => {
        const x = X(n.start) + 1, w = Math.max(8, X(n.start + n.dur) - X(n.start) - 3), y = Y(n.midi), r = R && !R.noVoice && R.notes[i];
        const on = active && ph >= n.start && ph < n.start + n.slot;
        g.beginPath(); g.roundRect ? g.roundRect(x, y - h / 2, w, h, Math.min(7, h / 2)) : g.rect(x, y - h / 2, w, h);
        g.fillStyle = r ? (!r.matched ? '#8d3a33' : r.pitch >= 50 ? '#2f7a55' : '#8a6630') : on ? '#ffc861' : '#8a6630'; g.fill();
        g.fillStyle = on && !r ? '#2a1408' : '#fff6e6'; g.textAlign = 'center'; g.font = '600 13px Figtree, sans-serif';
        const label = VJ.showSyl(n.syl); if (!r && h >= 15 && g.measureText(label).width < w - 4) g.fillText(label, x + w / 2, y + 0.5);
        if (r && r.sung) {
          const t = r.octave ? `${r.octave > 0 ? '+' : '−'}8ve` : (c => c > 0 ? '+' + c : c < 0 ? '−' + -c : '0')(Math.round(r.cents)); g.font = '13px Figtree, sans-serif';
          if (g.measureText(t).width < w + 10) { g.fillStyle = '#fbf3ea'; g.fillText(t, x + w / 2, y + (y > h * 1.5 ? -1 : 1) * (h / 2 + 10)); }
        }
      });
      if (active && ph >= 0 && ph <= M.total) { g.fillStyle = '#fbf3ea'; g.fillRect(X(ph), 0, 2, H); }
      // Measured pitch only. Gaps are left where no voice was detected.
      const F = runner.frames;
      // Someone singing in another octave sees their curve on the melody, not off the edge.
      const vs = F.filter(f => f.voiced), oct = R && !R.noVoice ? 12 * (R.octaveShift || 0) : vs.length > 8 ? 12 * Math.round(VJ.median(vs.map(f => { const n = M.notes.find(n => f.t < n.start + n.slot) || M.notes[M.notes.length - 1]; return f.midi - n.midi; })) / 12) : 0;
      if (F.length && ['sing', 'review', 'comfort'].includes(phase)) {
        g.lineWidth = 3.5; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#5ed3ee'; g.beginPath(); let pen = false, pm = 0;
        for (const f of F) {
          if (!f.voiced || f.t < -0.2) { pen = false; continue; }
          const m = f.smooth - oct, y = clamp(Y(m), 5, H - 5), x = X(f.t);
          if (pen && Math.abs(m - pm) < 3) g.lineTo(x, y); else g.moveTo(x, y);
          pen = true; pm = m;
        }
        g.stroke();
        const f = F[F.length - 1];
        if (phase === 'sing' && f.voiced) { const y = clamp(Y(f.smooth - oct), 6, H - 6); g.beginPath(); g.arc(X(f.t), y, 6, 0, 7); g.fillStyle = '#5ed3ee'; g.fill(); if (f.smooth - oct > hi || f.smooth - oct < lo) { g.fillStyle = '#fbf3ea'; g.textAlign = 'center'; g.fillText(f.smooth - oct > hi ? '↑' : '↓', X(f.t), y + (f.smooth - oct > hi ? 16 : -16)); } }
      }
    });
    return html`<canvas ref=${ref} role="img" aria-label="Expected melody and your sung pitch"></canvas>`;
  };

  // ---------- Live microphone meters ----------
  const Level = () => {
    const a = useRef(null), b = useRef(null), p = x => clamp((x + 70) / 65, 0, 1);
    useFrame(() => { const f = mic.live; if (a.current) { a.current.style.transform = `scaleX(${p(f.db)})`; b.current.style.left = p(f.gate) * 100 + '%'; } });
    return html`<div className="level" title="Microphone level. The line marks the noise gate."><i ref=${a}></i><b ref=${b}></b></div>`;
  };
  // target(): the expected midi note, or null for the nearest semitone.
  const Cents = ({ target }) => {
    const n = useRef(null), t = useRef(null);
    useFrame(() => {
      const f = mic.live; if (!n.current) return;
      if (!f.voiced) { n.current.style.opacity = 0; if (t.current.textContent !== '–') t.current.textContent = '–'; return; }
      const g = target && target(), d = VJ.foldOctave(f.center - (g ?? Math.round(f.center))) * 100;
      n.current.style.opacity = 1; n.current.style.left = 50 + clamp(d, -100, 100) / 2 + '%';
      t.current.textContent = noteName(f.center);
    });
    return html`<${React.Fragment}><div><label>Flat · in tune · sharp</label><div className="cents"><b></b><i ref=${n}></i></div></div><div className="heard" ref=${t} aria-hidden="true">–</div><//>`;
  };

  // ---------- Small drawings ----------
  const Shape = ({ ex }) => {
    const tot = ex.steps.reduce((s, x) => s + x.beats, 0); let t = 0; const r = Math.max(6, ex.span + 1);
    return html`<svg viewBox="0 0 280 48" preserveAspectRatio="none" aria-hidden="true">${ex.steps.map((s, i) => { const x = t / tot * 280; t += s.beats; return s.iv === null ? null : html`<rect key=${i} x=${x + 1} width=${Math.max(3, s.beats / tot * 280 - 3)} y=${42 - (s.iv - ex.min) / r * 42} height="6" rx="2" fill="var(--brass)" />`; })}</svg>`;
  };
  const Medal = ({ on }) => html`<svg viewBox="0 0 40 44" aria-hidden="true"><path d="M12 24 8 42l12-6 12 6-4-18z" fill=${on ? 'var(--felt)' : '#3b2028'} /><circle cx="20" cy="17" r="15" fill=${on ? 'var(--brass)' : '#4a2a34'} /><circle cx="20" cy="17" r="11" fill="none" stroke=${on ? '#a87419' : '#63404b'} strokeWidth="1.5" /><path d="M18 23V11l6-1.5v10" fill="none" stroke=${on ? '#5a3507' : '#8a6570'} strokeWidth="2" /><ellipse cx="16" cy="23" rx="2.8" ry="2.1" fill=${on ? '#5a3507' : '#8a6570'} /><ellipse cx="22" cy="20.5" rx="2.8" ry="2.1" fill=${on ? '#5a3507' : '#8a6570'} /></svg>`;

  // ---------- Charts (one series each, so the title names it) ----------
  // rows: {label, value, tip} or {label, lo, hi, tip}. type: bar | line | range.
  const Chart = ({ rows, type, max, min = 0, fmt = String, color = 'var(--brass)', ticks, name }) => {
    const [ref, w] = useWidth(), [hov, setHov] = useState(null), H = 190, l = 44, b = 26, t = 12, iw = Math.max(10, w - l - 8), ih = H - b - t;
    const Y = v => t + ih - (v - min) / (max - min) * ih, band = iw / rows.length, X = i => l + band * (i + 0.5), bw = Math.min(24, band * 0.6);
    const every = Math.ceil(rows.length / Math.max(1, Math.floor(iw / 58)));
    const pts = rows.map((r, i) => ({ ...r, i })).filter(r => r.value !== null && r.value !== undefined);
    const pick = e => { const r = ref.current.getBoundingClientRect(); setHov(clamp(Math.floor((e.clientX - r.left - l) / band), 0, rows.length - 1)); };
    const h = hov !== null && rows[hov] ? rows[hov] : null, top = h ? (h.hi ?? h.value ?? min) : 0;
    return html`<div className="chart" ref=${ref} onPointerMove=${pick} onPointerDown=${pick} onPointerLeave=${() => setHov(null)}>
      <svg role="img" aria-label=${name}>${w > 0 && html`<g>
        ${ticks.map(v => html`<g key=${v}><line x1=${l} x2=${w - 8} y1=${Y(v)} y2=${Y(v)} stroke="#47262f" /><text x=${l - 8} y=${Y(v) + 4} textAnchor="end">${fmt(v)}</text></g>`)}
        ${h && html`<line x1=${X(hov)} x2=${X(hov)} y1=${t} y2=${t + ih} stroke="#8a6570" />`}
        ${type === 'bar' && rows.map((r, i) => r.value > 0 && html`<path key=${i} d=${(() => { const x = X(i) - bw / 2, y = Math.min(Y(r.value), Y(min) - 2), q = Math.min(4, Y(min) - y); return `M${x} ${Y(min)}V${y + q}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}V${Y(min)}z`; })()} fill=${color} opacity=${hov === null || hov === i ? 1 : 0.6} />`)}
        ${type === 'range' && rows.map((r, i) => html`<rect key=${i} x=${X(i) - bw / 4} width=${bw / 2} y=${Y(r.hi)} height=${Math.max(4, Y(r.lo) - Y(r.hi))} rx="4" fill=${color} />`)}
        ${type === 'line' && html`<g><polyline points=${pts.map(p => X(p.i) + ',' + Y(p.value)).join(' ')} fill="none" stroke=${color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />${pts.map(p => (pts.length < 16 || p.i === hov) && html`<circle key=${p.i} cx=${X(p.i)} cy=${Y(p.value)} r="5" fill=${color} stroke="var(--panel)" strokeWidth="2" />`)}</g>`}
        ${rows.map((r, i) => (rows.length - 1 - i) % every === 0 && html`<text key=${i} x=${X(i)} y=${H - 6} textAnchor="middle">${r.label}</text>`)}</g>`}</svg>
      ${h && html`<div className="tip" style=${{ left: clamp(X(hov), 70, w - 70), top: Math.max(34, Y(top)) }}>${h.tip}</div>`}</div>`;
  };

  // ---------- Playing a preview ----------
  const preview = {
    t0: 0, mel: null,
    async play(ex, root, bpm) { await audio.unlock(); audio.stopAll(); const mel = VJ.realize(ex, root, bpm || ex.bpm * store.settings.tempo); mel.notes.forEach(n => audio.buffer(n.midi)); this.t0 = audio.now + 0.1; this.mel = mel; audio.playMelody(mel, this.t0); return mel; },
    now() { if (!this.mel) return null; const t = audio.now - this.t0; if (t > this.mel.total) { this.mel = null; return null; } return this.mel.notes.find(n => t >= n.start && t < n.start + n.dur)?.midi ?? null; },
  };
  const comfortableRoot = ex => { const r = store.data.range || { low: 48, high: 72 }, l = VJ.rootLimits(ex, r); return Math.round(l.floor + Math.max(0, l.ceil - l.floor) * 0.3); };
  const mins = s => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`;
  const clock = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

  VJ.ui = { html, store, audio, mic, useSub, useStore, useFrame, useWidth, Piano, Roll, Level, Cents, Shape, Medal, Chart, preview, comfortableRoot, mins, clock };
}
