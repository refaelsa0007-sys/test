// App shell and views: home, exercises, piano, builder, progress, settings.
{
  const { useState, useEffect, useRef, useMemo } = React;
  const { html, store, audio, mic, useStore, useFrame, Piano, Level, Cents, Shape, Medal, Chart, preview, comfortableRoot, mins, Session, Report, Calibrate } = VJ.ui;
  const { noteName, showSyl, clamp } = VJ;

  const Seg = ({ value, options, onChange, label }) => html`<div className="seg" role="group" aria-label=${label}>${options.map(([v, t]) => html`<button key=${v} aria-pressed=${v === value} onClick=${() => onChange(v)}>${t}</button>`)}</div>`;
  const Slider = ({ id, label, value, show, min, max, step, onChange }) => html`<div className="field"><label htmlFor=${id} className="row between"><span>${label}</span><span className="dim num">${show}</span></label><input id=${id} type="range" min=${min} max=${max} step=${step} value=${value} onChange=${e => onChange(+e.target.value)} /></div>`;
  const VOICES = [['low', 'Lower', 43, 62], ['mid', 'Middle', 48, 67], ['high', 'Higher', 55, 74]];
  const noteOptions = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => html`<option key=${a + i} value=${a + i}>${noteName(a + i)}</option>`);

  const RangePicker = ({ onCalibrate }) => {
    const D = useStore(), r = D.range;
    return html`<div className="stack">
      <div className="row"><button className="primary" onClick=${onCalibrate}>Measure with the microphone</button></div>
      <div><p className="dim small" style=${{ marginBottom: 6 }}>Or start from a typical span</p><${Seg} label="Voice" value=${VOICES.find(v => r && r.low === v[2] && r.high === v[3])?.[0]} options=${VOICES.map(v => [v[0], v[1]])} onChange=${v => { const x = VOICES.find(q => q[0] === v); store.setRange(x[2], x[3], 'preset'); }} /></div>
      ${r && html`<div className="row"><label className="field" style=${{ flex: 1 }}>Lowest easy note<select id="r-low" value=${r.low} onChange=${e => store.setRange(+e.target.value, Math.max(r.high, +e.target.value + 7), 'manual')}>${noteOptions(33, 72)}</select></label><label className="field" style=${{ flex: 1 }}>Highest easy note<select id="r-high" value=${r.high} onChange=${e => store.setRange(Math.min(r.low, +e.target.value - 7), +e.target.value, 'manual')}>${noteOptions(45, 88)}</select></label></div>`}</div>`;
  };

  const Home = ({ go, start, calibrate }) => {
    const D = useStore(), s = D.settings, r = D.range, m = VJ.MODES.find(x => x.id === s.mode) || VJ.MODES[0], lv = VJ.levelOf(D.xp), st = store.streak();
    const plan = useMemo(() => r && !m.view ? VJ.buildPlan(store, { mode: m.id, minutes: s.minutes }) : null, [r, m.id, s.minutes, s.difficulty, D.sessions.length]);
    const today = D.days[VJ.dayKey()];
    return html`<div>
      <div className="hero"><div className="stack"><h1>${today ? `${mins(today.sec)} sung today` : D.sessions.length ? 'Ready for today’s practice?' : 'Listen, sing, move up a semitone'}</h1>
        <p className="dim">${plan && plan.weak ? `Recent sessions show ${plan.weak.area} is your next win, so today’s plan leans that way.` : 'The piano plays a phrase, you sing it back, and your pitch is measured note by note.'}</p></div>
        <div className="stack" style=${{ gap: 12 }}>
          <${Seg} label="Session length" value=${s.minutes} options=${[5, 10, 15, 20].map(n => [n, n + ' min'])} onChange=${v => store.set({ minutes: v })} />
          <button className="primary big" onClick=${() => r ? start({ mode: m.view ? 'warmup' : m.id, minutes: s.minutes, plan }) : calibrate()}>${r ? `Start ${m.name.toLowerCase()}` : 'Find my vocal range'}</button></div></div>
      <${Piano} playing=${() => preview.now()} />
      ${!r && html`<div className="panel stack" style=${{ marginTop: 18 }}><h2>First, where is your voice comfortable?</h2><p className="dim">Exercises never leave this range.</p><${RangePicker} onCalibrate=${calibrate} /></div>`}
      <h2 style=${{ margin: '28px 0 12px' }}>What to work on</h2>
      <div className="modes">${VJ.MODES.map(x => html`<button className="mode" key=${x.id} aria-pressed=${x.id === m.id} onClick=${() => x.view ? go(x.view) : store.set({ mode: x.id })}><b>${x.name}</b><span>${x.desc}</span></button>`)}</div>
      <div className="cols" style=${{ marginTop: 22 }}>
        ${plan ? html`<div className="panel"><h2>Your ${s.minutes}-minute plan</h2><ul className="plan" style=${{ marginTop: 10 }}>${plan.blocks.map((b, i) => html`<li key=${i}><span>${b.role === 'rest' ? html`<span className="dim">Rest</span>` : b.ex.name}</span><span className="dim small">${b.role === 'rest' ? '' : { warmup: 'Warmup', main: VJ.CATEGORIES[b.ex.cat], cooldown: 'Cooldown' }[b.role] + ', '}${mins(b.budget)}</span></li>`)}</ul></div>` : html`<div className="panel"><h2>Your plan</h2><p className="dim">Set your comfortable range to see today’s exercises.</p></div>`}
        <div className="panel stack"><h2>Level ${lv.level}: ${lv.name}</h2><div className="bar"><i style=${{ width: lv.frac * 100 + '%' }}></i></div><p className="dim">${D.xp} XP, ${lv.to - D.xp} to the next level</p>
          <p>${st ? `${st}-day streak` : 'Practice today to start a streak'}</p>${r && html`<div className="row between"><p>Comfortable range: ${noteName(r.low)} to ${noteName(r.high)}</p><button onClick=${calibrate}>Measure</button></div>`}
          ${D.sessions.length > 0 && html`<button onClick=${() => go('progress')}>See progress</button>`}</div></div></div>`;
  };

  const Exercises = ({ start, edit }) => {
    const D = useStore(), [cat, setCat] = useState('all'), [q, setQ] = useState(''), r = D.range;
    const all = [...D.custom, ...VJ.LIBRARY], cats = ['all', ...Object.keys(VJ.CATEGORIES).filter(c => all.some(e => e.cat === c))];
    const list = all.filter(e => (cat === 'all' || e.cat === cat) && e.name.toLowerCase().includes(q.toLowerCase()));
    return html`<div className="stack"><div className="row between"><h1>Exercises</h1><input id="x-search" type="text" aria-label="Search exercises" placeholder="Search" value=${q} onChange=${e => setQ(e.target.value)} style=${{ maxWidth: 240 }} /></div>
      <div className="chips">${cats.map(c => html`<button key=${c} aria-pressed=${c === cat} onClick=${() => setCat(c)}>${c === 'all' ? `All ${all.length}` : VJ.CATEGORIES[c]}</button>`)}</div>
      <div className="grid">${list.map(e => { const fits = !r || VJ.fits(e, r), st = D.ex[e.id]; return html`<div className="card" key=${e.id}><div><div className="row between"><h3>${e.name}</h3><span className="dim small">${st ? `Best ${st.best}` : VJ.LEVELS[e.level]}</span></div><p className="dim small">${e.syl.map(showSyl).join(' ')} · ${e.span} semitone${e.span === 1 ? '' : 's'} · ${e.art}</p></div><${Shape} ex=${e} /><p className="small">${fits ? e.tip : `Needs ${e.span} semitones. Your saved range has ${r.high - r.low}.`}</p>
        <div className="row"><button onClick=${() => preview.play(e, comfortableRoot(e))}>Hear it</button>${e.cat === 'custom' && html`<button onClick=${() => edit(e)}>Edit</button>`}<button className="primary" disabled=${!fits || !r} onClick=${() => start({ exercise: e, minutes: 5 })}>Practice</button></div></div>`; })}</div>
      ${!list.length && html`<p className="dim">Nothing matches that search.</p>`}${!r && html`<p>Set your comfortable range on the Train page to unlock practice.</p>`}</div>`;
  };

  const FreePiano = ({ onError }) => {
    const D = useStore(), s = D.settings, [on, setOn] = useState(false), [ex, setEx] = useState('five-major'), [root, setRoot] = useState(60), [bpm, setBpm] = useState(100), nt = useRef(null), ct = useRef(null), alive = useRef(true);
    useEffect(() => { const off = mic.on(e => { if (e.lost || e.stopped) setOn(false); }); return () => { alive.current = false; off(); mic.stop(); audio.ctx && audio.stopAll(); }; }, []);
    const toggle = async () => { if (on) return mic.stop(); try { await mic.start(); if (!alive.current) return mic.stop(); mic.setMinConfidence(0.8); setOn(true); } catch (e) { onError(e); } };
    useFrame(() => { if (!nt.current) return; const f = mic.live; if (f.voiced) { nt.current.textContent = noteName(f.smooth); const c = VJ.centsOff(f.smooth); ct.current.textContent = `${c > 0 ? '+' : ''}${c} cents · ${VJ.midiToFreq(f.smooth).toFixed(1)} Hz · ${Math.round(f.confidence * 100)}% confidence`; } else if (nt.current.textContent !== '–') { nt.current.textContent = '–'; ct.current.textContent = 'Sing or play a note'; } });
    // Computer keyboard: A row = white keys, row above = black keys.
    useEffect(() => { const K = 'awsedftgyhujkolp', held = {}; const dn = async e => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return; const i = K.indexOf(e.key.toLowerCase()); if (i < 0 || e.key.length > 1 || held[i]) return; held[i] = () => {}; await audio.unlock(); if (held[i]) held[i] = audio.play(60 + i); }, up = e => { const i = K.indexOf(e.key.toLowerCase()); if (i >= 0 && held[i]) { held[i](); delete held[i]; } }; addEventListener('keydown', dn); addEventListener('keyup', up); return () => { removeEventListener('keydown', dn); removeEventListener('keyup', up); Object.values(held).forEach(f => f()); }; }, []);
    const e = store.find(ex) || VJ.LIBRARY[0], hi = Math.min(96, 96 - e.max);
    return html`<div className="stack" style=${{ gap: 20 }}><h1>Free piano</h1>
      <div className="panel tuner"><div className="note" ref=${nt} style=${{ color: 'var(--voice)' }}>–</div><p className="dim num" ref=${ct}>${on ? 'Sing or play a note' : 'Turn on the tuner to see what you sing'}</p>
        ${on && html`<div className="meters" style=${{ margin: '14px 0', textAlign: 'left' }}><div><label>Microphone</label><${Level} /></div><${Cents} /></div>`}<button style=${{ marginTop: 12 }} className=${on ? '' : 'primary'} onClick=${toggle}>${on ? 'Turn tuner off' : 'Turn tuner on'}</button></div>
      <${Piano} focus=${[root + e.min, root + e.max]} targets=${[...new Set(e.steps.filter(x => x.iv !== null).map(x => root + x.iv))]} playing=${() => preview.now()} />
      <div className="panel stack"><h2>Play a pattern</h2><div className="cols"><label className="field">Exercise<select id="p-ex" value=${e.id} onChange=${x => setEx(x.target.value)}>${[...D.custom, ...VJ.LIBRARY].map(x => html`<option key=${x.id} value=${x.id}>${x.name}</option>`)}</select></label><label className="field">Starting note<select id="p-root" value=${root} onChange=${x => setRoot(+x.target.value)}>${noteOptions(33, 84)}</select></label>
        <${Slider} id="p-bpm" label="Tempo" value=${bpm} show=${bpm + ' bpm'} min=${50} max=${180} step=${2} onChange=${setBpm} /><${Slider} id="p-vol" label="Volume" value=${s.volume} show=${Math.round(s.volume * 100) + '%'} min=${0} max=${1} step=${0.05} onChange=${v => store.set({ volume: v })} /></div>
        <div className="row"><button className="primary" onClick=${() => preview.play(e, root, bpm)}>Play</button><button disabled=${root <= 33} onClick=${() => { setRoot(root - 1); preview.play(e, root - 1, bpm); }}>Down a semitone</button><button disabled=${root >= hi} onClick=${() => { setRoot(root + 1); preview.play(e, root + 1, bpm); }}>Up a semitone</button><button onClick=${() => { audio.stopAll(); preview.mel = null; }}>Stop</button></div>
        <p className="dim small">On a computer, keys A to P play from middle C. Use headphones with the tuner so it hears you and not the piano.</p></div></div>`;
  };

  const blank = () => ({ id: 'c' + Date.now(), name: '', bpm: 90, art: 'normal', syl: ['MA'], steps: [0, 2, 4, 2, 0].map((iv, i) => ({ iv, beats: i === 4 ? 2 : 1 })) });
  const Builder = ({ draft, setDraft, start, go }) => {
    const D = useStore(), [sel, setSel] = useState(null), d = draft, up = p => setDraft({ ...d, ...p }), ROOT = 60;
    const n = sel !== null ? d.steps[sel] : null, edit = p => up({ steps: d.steps.map((x, i) => i === sel ? { ...x, ...p } : x) });
    const pitched = d.steps.filter(x => x.iv !== null), ex = pitched.length ? VJ.makeExercise(d.id, d.name.trim() || 'My exercise', 'custom', 1, d.bpm, d.art, d.steps, d.syl.join(' '), 'Your own pattern.') : null;
    const saved = D.custom.some(c => c.id === d.id), fits = ex && (!D.range || VJ.fits(ex, D.range));
    const press = m => { const iv = m - ROOT; if (n) edit({ iv }); else if (d.steps.length < 24) up({ steps: [...d.steps, { iv, beats: 1 }] }); };
    return html`<div className="stack" style=${{ gap: 18 }}><h1>Exercise builder</h1><p className="dim">Tap piano keys to add notes. Tap a note below to change it. The pattern transposes to every key.</p>
      <div className="panel stack"><div className="notes" role="list">${d.steps.map((x, i) => html`<button key=${i} aria-pressed=${i === sel} onClick=${() => setSel(i === sel ? null : i)}><b>${x.iv === null ? 'Rest' : noteName(ROOT + x.iv)}</b><small>${x.beats} beat${x.beats === 1 ? '' : 's'}</small></button>`)}${!d.steps.length && html`<p className="dim">No notes yet.</p>`}</div>
        ${n ? html`<div className="row"><${Seg} label="Length in beats" value=${n.beats} options=${[0.5, 1, 1.5, 2, 3, 4].map(b => [b, String(b)])} onChange=${b => edit({ beats: b })} /><button onClick=${() => edit({ iv: n.iv === null ? 0 : null })}>${n.iv === null ? 'Make it a note' : 'Make it a rest'}</button><button onClick=${() => { up({ steps: d.steps.filter((_, i) => i !== sel) }); setSel(null); }}>Delete note</button><button className="primary" onClick=${() => setSel(null)}>Done</button></div>` : html`<div className="row"><button disabled=${!d.steps.length} onClick=${() => up({ steps: d.steps.slice(0, -1) })}>Remove last</button><button disabled=${d.steps.length >= 24} onClick=${() => up({ steps: [...d.steps, { iv: null, beats: 1 }] })}>Add rest</button><button disabled=${!d.steps.length} onClick=${() => up({ steps: [] })}>Clear</button></div>`}</div>
      <${Piano} onNote=${press} start=${53} listen=${false} targets=${n && n.iv !== null ? [ROOT + n.iv] : []} playing=${() => preview.now()} />
      <div className="panel stack"><div className="cols"><label className="field">Name<input id="b-name" type="text" maxLength="40" value=${d.name} placeholder="My exercise" onChange=${e => up({ name: e.target.value })} /></label>
        <label className="field">Articulation<select id="b-art" value=${d.art} onChange=${e => up({ art: e.target.value })}><option value="normal">Normal</option><option value="legato">Legato</option><option value="staccato">Staccato</option><option value="sustain">Sustained</option></select></label>
        <label className="field">Syllables<select id="b-syl" value=${d.syl.join(' ')} onChange=${e => up({ syl: e.target.value.split(' ') })}>${VJ.SYLLABLE_SETS.map(q => html`<option key=${q.join()} value=${q.join(' ')}>${q.join(' ')}</option>`)}${Object.keys(VJ.SYLLABLES).map(q => html`<option key=${q} value=${q}>${q === 'HUM' ? 'Humming' : q === 'BRR' ? 'Lip trill' : q}</option>`)}</select></label>
        <${Slider} id="b-bpm" label="Tempo" value=${d.bpm} show=${d.bpm + ' bpm'} min=${50} max=${160} step=${2} onChange=${v => up({ bpm: v })} /></div>
        ${ex && !fits && html`<p style=${{ color: 'var(--bad)' }}>This spans ${ex.span} semitones, wider than your saved range.</p>`}
        <div className="row"><button disabled=${!ex} onClick=${() => preview.play(ex, ROOT)}>Hear it</button><button className="primary" disabled=${!ex} onClick=${() => store.saveCustom(ex)}>${saved ? 'Save changes' : 'Save exercise'}</button><button disabled=${!ex || !fits || !D.range} onClick=${() => { store.saveCustom(ex); start({ mode: 'custom', exercise: ex, minutes: 5 }); }}>Save and practice</button><button className="quiet" onClick=${() => { setDraft(blank()); setSel(null); }}>New</button></div></div>
      ${D.custom.length > 0 && html`<div className="panel"><h2>Saved</h2><ul className="plan">${D.custom.map(c => html`<li key=${c.id} style=${{ alignItems: 'center' }}><span>${c.name}</span><span className="row"><button onClick=${() => { setDraft(c); setSel(null); }}>Edit</button><button onClick=${() => store.deleteCustom(c.id)}>Delete</button></span></li>`)}</ul></div>`}</div>`;
  };

  const Progress = ({ start }) => {
    const D = useStore(), [n, setN] = useState(7), lv = VJ.levelOf(D.xp), days = store.lastDays(n), S = D.sessions.filter(s => s.reps), B = D.best;
    const planned = D.sessions.reduce((s, x) => s + x.planned, 0), done = D.sessions.reduce((s, x) => s + x.done, 0), reps = S.reduce((s, x) => s + x.reps, 0);
    const lab = d => d.date.toLocaleDateString(undefined, n === 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' }), full = d => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const top = Math.max(10, Math.ceil(Math.max(...days.map(d => d.sec / 60)) / 10) * 10), rh = D.rangeHistory.slice(-12), rlo = Math.floor((Math.min(...rh.map(r => r.low), 48) - 1) / 12) * 12, rhi = Math.ceil((Math.max(...rh.map(r => r.high), 60) + 1) / 12) * 12;
    const day = k => { const [y, m, d] = k.split('-'); return new Date(y, m - 1, d); };
    const stats = [['Total practice', mins(VJ.totalSeconds(D))], ['Streak', `${store.streak()} day${store.streak() === 1 ? '' : 's'}`], ['Average pitch accuracy', reps ? Math.round(S.reduce((s, x) => s + x.pitch * x.reps, 0) / reps) + '%' : '–'], ['Exercises completed', planned ? Math.round(100 * done / planned) + '%' : '–'], ['Lowest matched note', B.low === null ? '–' : noteName(B.low)], ['Highest matched note', B.high === null ? '–' : noteName(B.high)], ['Best phrase', B.accuracy || '–'], ['Best streak', `${B.streak} day${B.streak === 1 ? '' : 's'}`]];
    return html`<div className="stack" style=${{ gap: 20 }}><h1>Level ${lv.level}: ${lv.name}</h1><div><div className="bar"><i style=${{ width: lv.frac * 100 + '%' }}></i></div><p className="dim" style=${{ marginTop: 8 }}>${D.xp} XP. ${lv.to - D.xp} more to level ${lv.level + 1}.</p></div>
      <div className="panel stats">${stats.map(([k, v]) => html`<div key=${k}><span>${k}</span><b>${v}</b></div>`)}</div>
      ${!D.sessions.length ? html`<div className="panel stack"><h2>Your charts start with your first session</h2><p className="dim">Practice minutes, pitch accuracy and range history will appear here.</p><div className="row"><button className="primary" onClick=${() => start(null)}>Go to training</button></div></div>` : html`
      <div style=${{ maxWidth: 320 }}><${Seg} label="Period" value=${n} options=${[[7, 'This week'], [30, '30 days']]} onChange=${setN} /></div>
      <div className="cols"><div className="panel"><h3>Practice minutes per day</h3><${Chart} name="Practice minutes per day" type="bar" max=${top} ticks=${[0, top / 2, top]} rows=${days.map(d => ({ label: lab(d), value: d.sec / 60, tip: `${mins(d.sec)}, ${full(d.date)}` }))} /></div>
        <div className="panel"><h3>Pitch accuracy per day</h3><${Chart} name="Pitch accuracy per day" type="line" color="var(--voice)" max=${100} ticks=${[0, 50, 100]} fmt=${v => v + '%'} rows=${days.map(d => ({ label: lab(d), value: d.reps ? d.pitch : null, tip: d.reps ? `${Math.round(d.pitch)}%, ${full(d.date)}` : `No scored phrases, ${full(d.date)}` }))} /></div>
        <div className="panel"><h3>Comfortable range over time</h3>${rh.length ? html`<${Chart} name="Comfortable range history" type="range" min=${rlo} max=${rhi} ticks=${Array.from({ length: (rhi - rlo) / 12 + 1 }, (_, i) => rlo + i * 12)} fmt=${noteName} rows=${rh.map(r => ({ label: day(r.day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), lo: r.low, hi: r.high, tip: `${noteName(r.low)} to ${noteName(r.high)}, ${full(day(r.day))}` }))} />` : html`<p className="dim">No range saved yet.</p>`}</div>
        <div className="panel stack"><h3>Recommended next</h3>${VJ.recommend(store).map(x => html`<div className="row between" style=${{ flexWrap: 'nowrap' }} key=${x.ex.id}><div><b>${x.ex.name}</b><div className="dim small">${x.why}</div></div><button disabled=${!D.range} onClick=${() => start({ exercise: x.ex, minutes: 5 })}>Practice</button></div>`)}</div></div>
      <div className="panel"><h2>Session history</h2><div className="scroll"><table><thead><tr><th>When</th><th>Mode</th><th className="num">Time</th><th className="num">Pitch</th><th className="num">Score</th></tr></thead><tbody>${D.sessions.slice(-20).reverse().map(s => html`<tr key=${s.at}><td>${new Date(s.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</td><td>${VJ.MODES.find(m => m.id === s.mode)?.name || 'Single exercise'}</td><td className="num">${mins(s.sec)}</td><td className="num">${s.reps ? s.pitch + '%' : '–'}</td><td className="num">${s.reps ? s.score : '–'}</td></tr>`)}</tbody></table></div></div>`}
      <div className="panel stack"><h2>Badges</h2><div className="badges">${VJ.BADGES.map(b => html`<div className=${'badge' + (D.badges[b.id] ? '' : ' off')} key=${b.id}><${Medal} on=${!!D.badges[b.id]} /><span><b>${b.name}</b>${b.how}</span></div>`)}</div></div></div>`;
  };

  const Settings = ({ calibrate, standalone }) => {
    const D = useStore(), s = D.settings, set = p => store.set(p), [msg, setMsg] = useState(''), [txt, setTxt] = useState(''), [sure, setSure] = useState(false);
    const copy = async () => { const t = store.exportText(); try { await navigator.clipboard.writeText(t); setMsg('Backup copied.'); } catch { setTxt(t); setMsg('Copy the text below.'); } };
    return html`<div className="stack" style=${{ gap: 18 }}><h1>Settings</h1><div className="cols">
      <div className="panel stack"><h2>Comfortable range</h2><${RangePicker} onCalibrate=${calibrate} /><${Slider} id="s-off" label="Starting key" value=${s.startOffset} show=${s.startOffset === 0 ? 'Automatic' : `${s.startOffset > 0 ? '+' : '−'}${Math.abs(s.startOffset)} semitones`} min=${-6} max=${6} step=${1} onChange=${v => set({ startOffset: v })} /></div>
      <div className="panel stack"><h2>Training</h2><div><p className="dim small" style=${{ marginBottom: 6 }}>Difficulty and scoring</p><${Seg} label="Difficulty" value=${s.difficulty} options=${Object.entries(VJ.DIFFICULTY).map(([k, v]) => [k, v.name])} onChange=${v => set({ difficulty: v })} /></div>
        <div><p className="dim small" style=${{ marginBottom: 6 }}>Syllables</p><${Seg} label="Syllables" value=${s.sylMode} options=${[['auto', 'Automatic'], ['manual', 'I choose']]} onChange=${v => set({ sylMode: v })} /></div>
        ${s.sylMode === 'manual' && html`<label className="field">Sing everything on<select id="s-syl" value=${s.syl} onChange=${e => set({ syl: e.target.value })}>${Object.keys(VJ.SYLLABLES).filter(x => x !== 'BRR').map(x => html`<option key=${x} value=${x}>${x === 'HUM' ? 'Humming' : x}</option>`)}</select></label>`}
        <${Slider} id="s-tempo" label="Tempo" value=${s.tempo} show=${Math.round(s.tempo * 100) + '%'} min=${0.5} max=${1.5} step=${0.05} onChange=${v => set({ tempo: v })} /></div>
      <div className="panel stack"><h2>Sound</h2><${Slider} id="s-vol" label="Piano volume" value=${s.volume} show=${Math.round(s.volume * 100) + '%'} min=${0} max=${1} step=${0.05} onChange=${v => set({ volume: v })} />
        <label className="check"><input id="s-speech" type="checkbox" checked=${s.speech} onChange=${e => set({ speech: e.target.checked })} />Spoken instructions${!VJ.speech.supported ? ' (not supported here)' : ''}</label><label className="check"><input id="s-met" type="checkbox" checked=${s.metronome} onChange=${e => set({ metronome: e.target.checked })} />Soft click while singing</label></div>
      <div className="panel stack"><h2>Microphone</h2><${Slider} id="s-mic" label="Sensitivity" value=${s.sensitivity} show=${Math.round(s.sensitivity * 100) + '%'} min=${0} max=${1} step=${0.05} onChange=${v => set({ sensitivity: v })} /><${Slider} id="s-lat" label="Extra delay correction" value=${s.latency} show=${s.latency + ' ms'} min=${-100} max=${300} step=${10} onChange=${v => set({ latency: v })} /><p className="dim small">Raise this if you always score late, for example with Bluetooth headphones. Audio is analysed on this device and never recorded or sent.</p></div>
      <div className="panel stack"><h2>Your data</h2><p className="dim">${store.persistent ? 'Progress is saved in this browser only.' : 'This browser is blocking storage, so progress lasts until you close the page. Copy a backup to keep it.'}</p><div className="row"><button onClick=${copy}>Copy backup</button><button disabled=${!txt.trim()} onClick=${() => { try { store.importText(txt); setTxt(''); setMsg('Backup restored.'); } catch (e) { setMsg(e instanceof SyntaxError ? 'That text is not a complete backup.' : e.message); } }}>Restore</button>${sure ? html`<button onClick=${() => { store.reset(); setSure(false); setMsg('Everything was erased.'); }}>Erase everything now</button>` : html`<button className="quiet" onClick=${() => setSure(true)}>Erase…</button>`}</div><textarea id="s-backup" aria-label="Backup text" rows="2" placeholder="Paste a backup here to restore it" value=${txt} onChange=${e => setTxt(e.target.value)}></textarea><p aria-live="polite">${msg}</p></div>
      ${standalone && html`<div className="panel stack"><h2>Standalone version</h2><p className="dim">One HTML file with everything inside. Serve it over HTTPS or localhost to use the microphone where this page cannot.</p><div className="row"><button onClick=${standalone}>Download the app</button></div></div>`}
    </div></div>`;
  };

  const VIEWS = [['train', 'Train'], ['exercises', 'Exercises'], ['piano', 'Piano'], ['builder', 'Builder'], ['progress', 'Progress']];
  const viewOf = () => { const h = location.hash.slice(1); return h === 'setup' || VIEWS.some(v => v[0] === h) ? h : 'train'; };
  const App = () => {
    const D = useStore(), [view, setView] = useState(viewOf), [runner, setRunner] = useState(null), [report, setReport] = useState(null), [cal, setCal] = useState(false), [err, setErr] = useState(null), [dl, setDl] = useState(null), [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState(() => { try { return JSON.parse(localStorage.getItem('vocal-journey-draft')) || blank(); } catch { return blank(); } });
    useEffect(() => { try { localStorage.setItem('vocal-journey-draft', JSON.stringify(draft)); } catch { /* not saved */ } }, [draft]);
    const go = v => { setReport(null); setView(v); preview.mel = null; if (audio.ctx) audio.stopAll(); try { location.hash = v; } catch { /* ignore */ } scrollTo(0, 0); };
    useEffect(() => { const f = () => setView(viewOf()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
    // Inside Claude, offer the single-file build for places where the microphone is blocked.
    useEffect(() => { window.claude?.use?.('downloads').then(d => d && setDl(() => async () => { try { const t = await (await fetch('standalone.txt')).text(); await d.save({ filename: 'vocal-journey.html', data: t }); } catch { /* declined */ } }), () => {}); }, []);
    const last = useRef(null);
    const launch = async (opt, scored) => {
      last.current = opt; setErr(null); setBusy(true);
      try {
        await audio.unlock(); audio.stopAll(); preview.mel = null;
        if (scored) await mic.start();
        const fresh = opt.plan && !opt.plan.used ? opt.plan : VJ.buildPlan(store, { ...opt, mode: opt.mode || 'warmup' }); fresh.used = true;
        const r = new VJ.SessionRunner({ audio, mic, store, plan: { ...fresh, mode: opt.exercise ? (opt.mode || 'single') : fresh.mode }, scored });
        VJ.runner = r; setReport(null); setRunner(r);
        r.run().catch(e => { console.error(e); setErr({ title: 'The session stopped', body: e.message }); }).finally(() => { mic.stop(); setRunner(null); if (r.report) { setReport(r.report); scrollTo(0, 0); } });
      } catch (e) { setErr({ ...VJ.micProblem(e), retry: opt }); } finally { setBusy(false); }
    };
    const start = opt => { if (!opt) return go('train'); if (!store.data.range) return go('train'); if (!busy) launch(opt, true); };
    const micErr = e => { setCal(false); setErr({ ...VJ.micProblem(e) }); }, calibrate = () => setCal(true);
    const V = { train: html`<${Home} ...${{ go, start, calibrate }} />`, exercises: html`<${Exercises} start=${start} edit=${e => { setDraft(e); go('builder'); }} />`, piano: html`<${FreePiano} onError=${micErr} />`, builder: html`<${Builder} ...${{ draft, setDraft, start, go }} />`, progress: html`<${Progress} start=${start} />`, setup: html`<${Settings} calibrate=${calibrate} standalone=${dl} />` };
    return html`<div className="app">
      <header className="top"><button className="brand" onClick=${() => go('train')}>Vocal Journey</button><nav className="nav" aria-label="Main">${VIEWS.map(([k, t]) => html`<button key=${k} aria-current=${view === k && !report ? 'page' : undefined} onClick=${() => go(k)}>${t}</button>`)}</nav><button className="quiet" onClick=${() => go('setup')}>Settings</button><claude-share></claude-share></header>
      <main>${report ? html`<${Report} r=${report} onClose=${() => go('train')} onAgain=${() => start({ ...last.current, plan: null })} onStart=${start} />` : V[view]}</main>
      ${runner && html`<${Session} runner=${runner} onMicHelp=${micErr} />`}
      ${cal && html`<${Calibrate} onClose=${() => setCal(false)} onError=${micErr} />`}
      ${err && html`<div className="modal" role="alertdialog" aria-label=${err.title}><div className="stack"><h2>${err.title}</h2><p>${err.body}</p>${dl && err.code === 'denied' && html`<p className="dim">Still blocked? Download the standalone version and open it in your browser.</p>`}<div className="row">${err.retry && html`<button className="primary" onClick=${() => launch(err.retry, true)}>Try again</button><button onClick=${() => launch({ ...err.retry, plan: null }, false)}>Practice without scoring</button>`}${dl && err.code === 'denied' && html`<button onClick=${dl}>Download</button>`}<button className="quiet" onClick=${() => setErr(null)}>Close</button></div></div></div>`}
    </div>`;
  };
  ReactDOM.createRoot(document.getElementById('root')).render(html`<${App} />`);
}
