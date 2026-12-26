// Ear training screen.
{
  const { useState, useEffect, useRef } = React;
  const { html, store, audio, mic, useStore, Piano, Level, Cents } = VJ.ui;
  const ROUND = 10;

  VJ.ui.Ear = ({ onError }) => {
    const D = useStore(), [g, setG] = useState(null), live = useRef(null), timer = useRef(0), gone = useRef(false), t0 = useRef(0), cur = useRef([]);
    const up = p => { live.current = p ? { ...live.current, ...p } : null; setG(live.current); };
    const range = D.range, kind = g && VJ.EAR.find(k => k.id === g.kind);
    const sound = events => { audio.stopAll(); const t = audio.now + 0.08; t0.current = t; cur.current = events; events.forEach(e => audio.play(e.m, { when: t + e.at, dur: e.dur, cents: e.cents, vel: 0.65 })); };
    const finish = () => {
      const s = live.current; clearTimeout(timer.current); mic.stop(); audio.ctx && audio.stopAll();
      if (!s || s.over) return;
      if (s.total) up({ over: true, phase: 'over', xp: store.recordEar(s.kind, s.right, s.total, s.st, (Date.now() - s.began) / 1000) }); else up(null);
    };
    const listen = () => { const s = live.current; clearTimeout(timer.current); if (!s || s.over) return; up({ phase: s.q.target ? 'wait' : 'answer', prog: 0 }); if (s.q.target) timer.current = setTimeout(() => { if (live.current?.phase !== 'wait') return; up({ phase: 'listen', held: new VJ.HeldNote(), from: audio.now }); }, (s.q.len + 0.25) * 1000); };
    const ask = () => { const s = live.current; if (s.total >= ROUND) return finish(); const q = VJ.earQuestion(s.kind, s.st.level, store.data.range); up({ q, res: null, move: 0 }); sound(q.events); listen(); };
    const replay = () => { sound(live.current.q.events); if (!live.current.res) listen(); };
    const mark = res => {
      const s = live.current; if (s.res) return; const st = { ...s.st }, move = VJ.earStep(st, res.right, VJ.earMax(s.kind));
      up({ res, st, move, phase: 'told', total: s.total + 1, right: s.right + (res.right ? 1 : 0) });
      if (s.q.target) timer.current = setTimeout(() => { if (live.current?.phase === 'told') sound(s.q.full || s.q.events); }, 500);
    };
    const begin = async k => {
      try {
        await audio.unlock(); if (k.sing) { await mic.start(); mic.setMinConfidence(0.72); } if (gone.current) return mic.stop();
        const o = D.ear[k.id]; up({ kind: k.id, st: { level: o?.level || 1, run: 0 }, right: 0, total: 0, began: Date.now(), over: false }); scrollTo(0, 0); ask();
      } catch (e) { onError(e); }
    };
    useEffect(() => {
      const off = mic.on(e => {
        const s = live.current; if (!s) return; if (e.lost) { finish(); return; }
        if (!e.frame || s.phase !== 'listen' || e.frame.t < s.from) return;
        const n = s.held.push(e.frame); if (n !== null) mark(VJ.earJudge(s.q, n)); else if (Math.abs(s.held.progress - s.prog) > 0.08) up({ prog: s.held.progress });
      });
      return () => { gone.current = true; off(); finish(); };
    }, []);
    const now = () => { const t = audio.now - t0.current; const e = [...cur.current].reverse().find(e => t >= e.at && t < e.at + e.dur); return e ? e.m : null; };

    if (!g) return html`<div className="stack" style=${{ gap: 18 }}><h1>Ear training</h1><p className="dim">Ten questions a round. Three right in a row makes it harder, two misses make it easier.</p>
      <div className="grid">${VJ.EAR.map(k => { const s = D.ear[k.id]; return html`<div className="card" key=${k.id}><div><div className="row between"><h3>${k.name}</h3><span className="dim small">Level ${s?.level || 1} of ${VJ.earMax(k.id)}</span></div><p>${k.desc}</p><p className="dim small">Builds: ${k.trains.toLowerCase()}${k.sing ? '. Uses the microphone' : ''}.</p></div>
        <div className="row between"><span className="dim small">${s ? `${Math.round(100 * s.right / s.total)}% right of ${s.total}` : 'Not tried yet'}</span><button className="primary" onClick=${() => begin(k)}>Start</button></div></div>`; })}</div></div>`;
    if (g.over) return html`<div className="stack" style=${{ gap: 18 }}><h1>${g.right} of ${g.total} right</h1><div className="panel stack"><p>${kind.name}: you finished on level ${g.st.level} of ${VJ.earMax(g.kind)}.</p><p className="dim">+${g.xp} XP</p><div className="row"><button className="primary big" onClick=${() => begin(kind)}>Another round</button><button className="big" onClick=${() => up(null)}>All ear exercises</button></div></div></div>`;
    const q = g.q, r = g.res;
    return html`<div className="stack" style=${{ gap: 16 }}><div className="row between"><span className="dim">${kind.name} · Level ${g.st.level} · ${Math.min(g.total + (r ? 0 : 1), ROUND)} of ${ROUND}</span><button onClick=${finish}>End</button></div>
      <div className="bar"><i style=${{ width: g.total / ROUND * 100 + '%' }}></i></div>
      <div className="panel stack ear"><h2>${q.prompt}</h2>
        ${q.options && html`<div className="choices">${q.options.map(o => html`<button key=${o.id} className=${r ? (o.id === q.answer ? 'yes' : o.id === r.pick ? 'nope' : '') : ''} onClick=${() => r ? q.as && sound(q.as(o.id)) : mark({ right: o.id === q.answer, pick: o.id })}>${o.label}</button>`)}</div>`}
        ${q.target && !r && html`<div className="stack"><p aria-live="polite" style=${{ fontSize: 20 }}>${g.phase === 'listen' ? 'Now sing and hold it' : 'Listen…'}</p><div className="bar"><i style=${{ width: (g.prog || 0) * 100 + '%', background: 'var(--voice)' }}></i></div><div className="meters"><div><label>Microphone</label><${Level} /></div><${Cents} /></div></div>`}
        ${r && html`<div aria-live="polite"><p style=${{ fontSize: 20, color: r.right ? 'var(--good)' : 'var(--bad)' }}>${r.skipped ? 'Skipped.' : r.right ? 'Right.' : 'Not this time.'}${r.sung ? ` You sang ${VJ.noteName(r.sung)}, ${r.cents === 0 ? 'exactly in tune' : Math.abs(r.cents) < 100 ? `${Math.abs(r.cents)} cents ${r.cents > 0 ? 'sharp' : 'flat'}` : `${Math.round(Math.abs(r.cents) / 10) / 10} semitones too ${r.cents > 0 ? 'high' : 'low'}`}.` : ''}</p><p>${q.explain}${g.move ? g.move > 0 ? ' Level up.' : ' One level easier.' : ''}</p>${q.as && html`<p className="dim small">Tap any answer to hear how it sounds.</p>`}</div>`}
        <div className="row"><button onClick=${replay}>Hear it again</button>${r ? html`<button className="primary" onClick=${ask}>${g.total >= ROUND ? 'See result' : 'Next'}</button>` : q.target && html`<button className="quiet" onClick=${() => mark({ right: false, skipped: true })}>Show me</button>`}</div></div>
      <${Piano} listen=${!!r || !q.target ? false : true} focus=${r ? [Math.min(...q.events.map(e => e.m), q.target || 99), Math.max(...q.events.map(e => e.m), q.target || 0)] : null} targets=${r ? [...new Set((q.target ? [q.target] : q.events.slice(q.kind === 'degree' ? -1 : 0).map(e => e.m)))] : []} playing=${() => live.current?.res ? now() : null} /></div>`;
  };
}
