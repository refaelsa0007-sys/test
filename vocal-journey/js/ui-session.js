// Live session screen, performance report and range calibration.
{
  const { useState, useEffect, useRef } = React;
  const { html, store, audio, mic, useSub, useFrame, Piano, Roll, Level, Cents, Medal, mins, clock } = VJ.ui;
  const { clamp, noteName, pitchClass, showSyl } = VJ;

  const Ladder = ({ L, root }) => {
    if (!L) return null;
    const T = L.trail.slice(-24), rs = T.map(x => x.root), lo = Math.min(...rs), hi = Math.max(...rs, lo + 1), n = Math.max(T.length, 12);
    const col = { ok: 'var(--good)', no: 'var(--bad)', now: 'var(--brass)' }, d = root - L.trail[0].root;
    return html`<div className="ladder"><span className="keynow">Key of ${pitchClass(root)} <span className="dim small">${d === 0 ? 'starting key' : `${d > 0 ? '+' : '−'}${Math.abs(d)} semitone${Math.abs(d) > 1 ? 's' : ''}`}</span></span>
      <svg viewBox=${`0 0 ${n * 14} 34`} preserveAspectRatio="xMaxYMid meet" role="img" aria-label=${`${L.wins} keys passed`}>${T.map((x, i) => html`<rect key=${i} x=${i * 14 + (n - T.length) * 14 + 1} y=${27 - (x.root - lo) / (hi - lo) * 24} width="11" height="6" rx="2" fill=${col[x.state]} />`)}</svg>
      <span className="dim small hidesm">${L.leg === 'out' ? (L.sign > 0 ? 'Moving up' : 'Moving down') : 'Returning'}</span></div>`;
  };

  const Session = ({ runner, onMicHelp }) => {
    useSub(runner); useSub(store);
    const S = runner.state, b = runner.block || runner.blocks[runner.blocks.length - 1], M = S.melody, L = b.ladder, ph = S.phase, R = S.result, set = store.settings;
    const sylRef = useRef(null), rowRef = useRef(null), last = useRef();
    const current = () => { const q = runner.state; if (!q.melody || !['demo', 'sing'].includes(q.phase)) return null; const t = runner.playhead; return q.melody.notes.find(n => t >= n.start && t < n.start + n.slot) || null; };
    useFrame(() => {
      const n = current(), i = n ? n.i : -1; if (last.current === i + ph) return; last.current = i + ph;
      const el = sylRef.current; if (el && runner.state.melody) { el.textContent = showSyl((n || runner.state.melody.notes[0]).syl); el.classList.toggle('lit', !!n && ph === 'sing'); }
      if (rowRef.current) [...rowRef.current.children].forEach((c, k) => c.classList.toggle('on', k === i));
    });
    useEffect(() => { const k = e => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.closest?.('.keys')) return; if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); runner.paused ? resume() : runner.pause(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });
    const resume = () => runner.resume().catch(onMicHelp);
    const ms = M ? M.notes.map(n => n.midi) : [], hideKeys = S.hidden && !['demo', 'review', 'comfort'].includes(ph);
    const left = runner.plan.minutes * 60 - runner.seconds;
    return html`<div className="session" role="dialog" aria-label="Training session">
      <div className="shead"><div><h2>${b.role === 'rest' ? 'Rest' : b.ex.name}</h2><span className="dim small">${{ warmup: 'Warmup', main: VJ.MODES.find(m => m.id === runner.plan.mode)?.name || 'Exercise', cooldown: 'Cooldown', rest: 'Breathe normally' }[b.role]}${runner.streak > 1 ? ` · ${runner.streak} in a row` : ''}</span></div>
        <span className="num" title="Time left">${left > 0 ? clock(left) : 'Wrapping up'}</span><button onClick=${() => runner.end()}>End</button></div>
      <div className="steps" role="img" aria-label=${`Exercise ${runner.bi + 1} of ${runner.blocks.length}`}>${runner.blocks.map((x, i) => html`<i key=${i} className=${x.role === 'rest' ? 'rest' : ''}><b style=${{ width: i < runner.bi ? '100%' : i === runner.bi ? clamp((x.used || 0) / x.budget, 0, 1) * 100 + '%' : 0 }}></b></i>`)}</div>
      <div className="syl">
        <div className="now" ref=${sylRef}>${b.role === 'rest' ? clock(b.budget - (b.used || 0)) : ''}</div>
        <div className="sylrow" ref=${rowRef}>${b.role !== 'rest' && M && M.notes.map((n, i) => html`<span key=${i} className=${R && !R.noVoice ? (!R.notes[i].matched ? 'miss' : R.notes[i].pitch >= 50 ? 'hit' : 'near') : ''}>${showSyl(n.syl)}</span>`)}</div>
        <div className=${`caption ${ph === 'review' && R ? (R.ok ? 'ok' : 'no') : ''}`} aria-live="polite">${ph === 'review' && R && !R.noVoice ? `${Math.round(R.overall)} · ` : ''}${S.caption}</div>
      </div>
      <div className="roll">${b.role !== 'rest' && html`<${Roll} runner=${runner} />`}
        ${ph === 'ready' && html`<div className="count" key=${S.count} aria-hidden="true">${S.count}</div>`}
        ${b.role === 'rest' && ph !== 'paused' && html`<div className="overlay"><p>Sip some water, drop your shoulders and stay quiet for a moment.</p><button onClick=${() => runner.skip()}>Continue now</button></div>`}
        ${ph === 'comfort' && html`<div className="overlay"><h2>Was that key comfortable?</h2><p className="dim">Only go further if it felt easy.</p><div className="row"><button className="primary" onClick=${() => runner.answer('yes')}>Yes, one more semitone</button><button onClick=${() => runner.answer('no')}>No, head back</button></div></div>`}
        ${ph === 'self' && html`<div className="overlay"><p className="dim">Without a microphone, you are the judge.</p><div className="row" style=${{ justifyContent: 'center' }}><button className="primary" onClick=${() => runner.answer('next')}>Good, next key</button><button onClick=${() => runner.answer('again')}>Again</button><button onClick=${() => runner.answer('hard')}>Too hard</button></div></div>`}
        ${ph === 'paused' && html`<div className="overlay"><h2>${S.micLost ? 'The microphone was disconnected' : S.micHelp ? 'I can’t hear a clear voice' : 'Paused'}</h2>
          ${S.micHelp && html`<div style=${{ width: 260 }}><${Level} /><label className="small dim">Microphone sensitivity<input id="s-sens" type="range" min="0" max="1" step=".05" value=${set.sensitivity} onChange=${e => store.set({ sensitivity: +e.target.value })} /></label></div>`}
          <button className="primary" onClick=${resume}>Resume</button></div>`}
      </div>
      <div className="stack" style=${{ gap: 8 }}>${runner.scored ? html`<div className="meters"><div><label>Microphone</label><${Level} /></div><${Cents} target=${() => { const n = current(); return n && ph === 'sing' ? n.midi : null; }} /></div>` : html`<p className="small dim" style=${{ textAlign: 'center' }}>Listening practice. Nothing is being scored.</p>`}
        ${b.role !== 'rest' && html`<${Ladder} L=${L} root=${M ? M.root : L?.root} />`}</div>
      <div className="controls">
        <button onClick=${() => runner.paused ? resume() : runner.pause()}>${runner.paused ? 'Resume' : 'Pause'}</button><button onClick=${() => runner.repeat()} disabled=${b.role === 'rest'}>Repeat</button><button onClick=${() => runner.skip()}>Skip</button>
        <div className="grp"><button aria-label="Slower" onClick=${() => runner.setTempo(set.tempo - 0.1)}>−</button><span>${M ? Math.round(M.bpm) : '–'}<span className="hidesm"> bpm</span></span><button aria-label="Faster" onClick=${() => runner.setTempo(set.tempo + 0.1)}>+</button></div>
        <div className="grp"><button aria-label="Lower key" disabled=${!L || L.root <= L.floor} onClick=${() => runner.shiftKey(-1)}>♭</button><span>Key</span><button aria-label="Higher key" disabled=${!L || L.root >= L.ceil} onClick=${() => runner.shiftKey(1)}>♯</button></div>
      </div>
      <${Piano} bar=${false} listen=${ph === 'sing'} focus=${ms.length ? [Math.min(...ms), Math.max(...ms)] : null} targets=${hideKeys ? [] : [...new Set(ms)]} playing=${() => hideKeys ? null : current()?.midi ?? null} />
    </div>`;
  };

  const Report = ({ r, onClose, onAgain, onStart }) => {
    const rows = [['Pitch', r.pitch], ['Timing', r.timing], ['Stability', r.stability], ['Phrases passed', r.reps ? Math.round(100 * r.ok / r.reps) : null]];
    const lv = VJ.levelOf(store.data.xp), rec = VJ.recommend(store);
    return html`<div className="stack" style=${{ gap: 22 }}>
      <h1>${!r.reps ? 'Session finished' : r.score >= 85 && r.ok / r.reps > 0.7 ? 'A very clear session' : r.score >= 70 ? 'Solid, steady work' : 'Good practice, keep going'}</h1>
      ${r.reps ? html`<div className="panel report-top"><div><div className="score">${r.score}</div><span className="dim">Session score</span></div>
        <div className="stack">${rows.filter(x => x[1] !== null).map(([k, v]) => html`<div key=${k}><div className="row between"><span>${k}</span><b className="num">${v}%</b></div><div className="bar"><i style=${{ width: v + '%' }}></i></div></div>`)}</div></div>` : html`<div className="panel"><p>No phrases were scored this time. ${r.unsaved ? 'It was too short to add to your history.' : 'Your practice minutes still count.'}</p></div>`}
      <div className="panel stats"><div><span>Practice time</span><b>${mins(r.sec)}</b></div><div><span>Exercises finished</span><b>${r.done} of ${r.planned}</b></div><div><span>Matched notes</span><b>${r.low === null ? '–' : `${noteName(r.low)} to ${noteName(r.high)}`}</b></div><div><span>Experience</span><b>+${r.xp} XP</b></div></div>
      ${(r.badges.length > 0 || r.records.length > 0 || r.levelUp) && html`<div className="panel stack"><h2>New today</h2>${r.levelUp && html`<p><b>Level ${r.levelUp.level}: ${r.levelUp.name}</b></p>`}<div className="badges">${r.badges.map(b => html`<div className="badge" key=${b.id}><${Medal} on /><span><b>${b.name}</b>${b.how}</span></div>`)}</div>${r.records.map(x => html`<p key=${x}>${x}</p>`)}</div>`}
      ${r.exercises.length > 0 && html`<div className="panel"><h2>By exercise</h2><table><thead><tr><th>Exercise</th><th className="num">Passed</th><th className="num">Keys</th><th className="num">Score</th></tr></thead><tbody>${r.exercises.map(e => html`<tr key=${e.id}><td>${e.name}</td><td className="num">${e.ok}/${e.reps}</td><td className="num">${e.keys}</td><td className="num">${e.score}</td></tr>`)}</tbody></table></div>`}
      <div className="panel stack"><h2>Next time</h2>${rec.map(x => html`<div className="row between" style=${{ flexWrap: 'nowrap' }} key=${x.ex.id}><div><b>${x.ex.name}</b><div className="dim small">${x.why}</div></div><button onClick=${() => onStart({ exercise: x.ex, minutes: 5 })}>Practice</button></div>`)}</div>
      <p className="dim small">Level ${lv.level}, ${lv.name}. ${lv.to - store.data.xp} XP to the next level. Scores describe pitch and rhythm only. They say nothing about vocal health. If singing hurts, stop and rest.</p>
      <div className="row"><button className="primary big" onClick=${onClose}>Done</button><button className="big" onClick=${onAgain}>Practice again</button></div></div>`;
  };

  // ---------- Comfortable range calibration ----------
  // Every accepted note is one the singer really held; they decide where to stop.
  const Calibrate = ({ onClose, onError }) => {
    const [st, setSt] = useState({ step: 'start', target: null, low: null, high: null, prog: 0, msg: '' });
    const ref = useRef(st), hold = useRef({ since: 0, notes: [] }), mute = useRef(0), dead = useRef(false);
    const up = p => { ref.current = { ...ref.current, ...p }; setSt(ref.current); };
    const ask = m => { hold.current = { since: 0, notes: [] }; audio.stopAll(); audio.play(m, { dur: 0.9 }); mute.current = audio.now + 1.25; up({ target: m, prog: 0 }); };
    useEffect(() => mic.on(e => {
      const f = e.frame, s = ref.current; if (e.lost) { up({ step: 'start', msg: 'The microphone was disconnected.' }); return; }
      if (!f || !['find', 'down', 'up'].includes(s.step) || f.t < mute.current) return;
      const h = hold.current, good = f.voiced && (s.step === 'find' ? (!h.notes.length || Math.abs(f.smooth - VJ.median(h.notes)) < 0.6) : Math.abs(f.smooth - s.target) < 0.6);
      if (!good) { if (f.t - (h.last || 0) > 0.18) { h.notes = []; if (s.prog) up({ prog: 0 }); if (s.step === 'find' && f.voiced) { h.notes = [f.smooth]; h.since = h.last = f.t; } } return; }
      if (!h.notes.length) h.since = f.t;
      h.notes.push(f.smooth); h.last = f.t;
      const need = s.step === 'find' ? 1.0 : 0.6, prog = clamp((f.t - h.since) / need, 0, 1);
      if (Math.floor(prog * 10) !== Math.floor(s.prog * 10)) up({ prog });
      if (prog < 1) return;
      if (s.step === 'find') { const m = Math.round(VJ.median(h.notes)); up({ low: m, high: m, step: 'down' }); ask(m - 1); }
      else if (s.step === 'down') { up({ low: s.target }); s.target <= 33 ? goUp() : ask(s.target - 1); }
      else { up({ high: s.target }); s.target >= 88 ? done() : ask(s.target + 1); }
    }), []);
    useEffect(() => () => { dead.current = true; mic.stop(); audio.ctx && audio.stopAll(); }, []);
    const begin = async () => { try { await mic.start(); if (dead.current) { mic.stop(); return; } hold.current = { since: 0, notes: [] }; mute.current = 0; up({ step: 'find', msg: '', prog: 0 }); VJ.speech.say('Hum or sing any easy note, and hold it.'); mute.current = audio.now + 2.2; } catch (e) { onError(e); } };
    const goUp = () => { up({ step: 'up' }); ask(ref.current.high + 1); };
    const done = () => { audio.stopAll(); mic.stop(); up({ step: 'done' }); };
    const s = st, span = s.high - s.low;
    const save = () => { store.setRange(s.low, s.high, 'measured'); onClose(); };
    return html`<div className="modal" role="dialog" aria-label="Find your comfortable range"><div className="stack">
      <h2>Find your comfortable range</h2>
      ${s.step === 'start' && html`<p>You will hold one easy note, then follow the piano down and up a semitone at a time. Stop as soon as a note is no longer easy. This takes about two minutes.</p>${s.msg && html`<p style=${{ color: 'var(--bad)' }}>${s.msg}</p>`}<div className="row"><button className="primary" onClick=${begin}>Start listening</button><button onClick=${onClose}>Not now</button></div>`}
      ${['find', 'down', 'up'].includes(s.step) && html`<div className="tuner"><p className="dim">${s.step === 'find' ? 'Hold any easy note' : s.step === 'down' ? 'Going down. Match this note' : 'Going up. Match this note'}</p><div className="note" style=${{ color: 'var(--brass)' }}>${s.step === 'find' ? '…' : noteName(s.target)}</div><div className="bar"><i style=${{ width: s.prog * 100 + '%', background: 'var(--voice)' }}></i></div></div>
        <div className="meters"><div><label>Microphone</label><${Level} /></div><${Cents} target=${() => s.step === 'find' ? null : s.target} /></div>
        ${s.low !== null && html`<p className="dim">So far: ${noteName(s.low)} to ${noteName(s.high)}</p>`}
        <div className="row">${s.step !== 'find' && html`<button onClick=${() => ask(s.target)}>Hear it again</button>`}${s.step === 'down' && html`<button className="primary" onClick=${goUp}>That’s low enough</button>`}${s.step === 'up' && html`<button className="primary" onClick=${done}>That’s high enough</button>`}<button className="quiet" onClick=${onClose}>Cancel</button></div>`}
      ${s.step === 'done' && html`<p style=${{ font: '40px var(--head)' }}>${noteName(s.low)} to ${noteName(s.high)}</p><p className="dim">${span < 7 ? 'That is a small span for most exercises. Try again, or set your range by hand in Settings.' : `${span} semitones. Every exercise will stay inside these notes. You can repeat this any time.`}</p><div className="row"><button className="primary" disabled=${span < 7} onClick=${save}>Use this range</button><button onClick=${begin}>Try again</button><button className="quiet" onClick=${onClose}>Cancel</button></div>`}
    </div></div>`;
  };
  Object.assign(VJ.ui, { Session, Report, Calibrate });
}
