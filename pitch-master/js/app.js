/* Pitch Master: screens and flow. */
(function (root) {
  'use strict';
  const { useState, useEffect, useRef, useReducer, useCallback } = React;
  const { html, useFrames, Piano, Meter, Trace, MicRing, VoiceReadout, LevelBar, signed, hz } = root.PMUI;
  const D = root.PMDsp, store = root.PMStore, { MODES, DIFFICULTY, Game } = root.PMGame;
  const engine = new root.PMAudio.Engine();
  engine.volume = store.data.settings.volume;
  engine.gateDb = store.data.settings.gateDb;
  root.PMEngine = engine;

  const embedded = root.self !== root.top;
  const standalone = !!root.PM_STANDALONE;
  const useStore = () => { const [, f] = useReducer((x) => x + 1, 0); useEffect(() => store.subscribe(f), []); return store.data; };
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const span = (r) => `${D.noteName(r.lo)} to ${D.noteName(r.hi)}`;
  const PRESETS = [['Low voice', 41, 60], ['Middle voice', 48, 67], ['High voice', 57, 76]];

  // ---------- Small parts ----------
  const Btn = ({ kind = '', ...p }) => html`<button type="button" ...${p} className=${`btn ${kind} ${p.className || ''}`}/>`;
  function Segments({ label, value, options, onChange }) {
    return html`<div className="seg" role="group" aria-label=${label}>${options.map(([v, t]) => html`<button type="button" key=${String(v)} aria-pressed=${v === value} onClick=${() => onChange(v)}>${t}</button>`)}</div>`;
  }
  function Dialog({ title, onClose, children }) {
    const ref = useRef(null);
    useEffect(() => { const d = ref.current; d.showModal(); return () => d.close(); }, []);
    return html`<dialog ref=${ref} aria-label=${title} onCancel=${(e) => { e.preventDefault(); onClose(); }} onClick=${(e) => e.target === ref.current && onClose()}>
      <div className="sheet"><header><h2>${title}</h2><${Btn} kind="quiet" onClick=${onClose}>Close<//></header>${children}</div>
    </dialog>`;
  }

  /** Offers the one-file version; inside Claude this goes through its download prompt. */
  function StandaloneLink() {
    const [ns, setNs] = useState(null), [msg, setMsg] = useState('');
    const inClaude = !!(root.claude && root.claude.use);
    useEffect(() => { if (inClaude) root.claude.use('downloads').then(setNs, () => {}); }, []);
    if (standalone || (embedded && !ns)) return null;
    const save = async () => {
      setMsg('Preparing the file…');
      try {
        const r = await fetch('standalone.txt');
        if (!r.ok) throw new Error('missing');
        const data = await r.text();
        if (ns) await ns.save({ filename: 'pitch-master.html', data });
        else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([data], { type: 'text/html' })); a.download = 'pitch-master.html'; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }
        setMsg('Saved. Open it over HTTPS or localhost.');
      } catch (e) { setMsg(e && e.code === 'declined' ? 'Download cancelled.' : 'The file couldn’t be saved here. Try the game in a desktop browser.'); }
    };
    return html`<div className="stack8"><${Btn} onClick=${save}>Download the one-file version<//>${msg && html`<p className="note" role="status">${msg}</p>`}</div>`;
  }

  function MicProblem({ error, onRetry, onClose }) {
    const f = error.facts;
    return html`<${Dialog} title=${error.title} onClose=${onClose}>
      <p>${error.help}</p>
      ${error.code === 'asking' && html`<p>Seeing this again after a reload? Then this Claude window can’t share the microphone. Open the page’s link at claude.ai in Chrome, Edge or Safari.</p>`}
      ${f && html`<p className="note">Details: ${'claude' in f ? `Claude ${f.claude || 'no answer'}, frame ${f.policy == null ? 'unknown' : f.policy ? 'allowed' : 'not allowed'}, browser ${f.browser || 'unknown'}, ` : ''}“${f.message}”</p>`}
      ${embedded && html`<p className="note">The one-file version is the same game. Host it on any HTTPS site, or run it on your own computer from a localhost server.</p>`}
      <div className="row"><${Btn} kind="main" onClick=${onRetry}>Try again<//><${StandaloneLink}/></div>
    <//>`;
  }

  // ---------- Home ----------
  function Home({ data, onStart, onResume, open, justAsked }) {
    const s = data.settings, mode = s.mode, m = MODES[mode], rec = data.records[mode];
    const pool = mode === 'practice' || mode === 'daily' ? null : new Set(D.notePool(mode, s.range, s.octave));
    const today = data.daily[store.today()], days = store.dailyStreak(), act = data.active;
    const canResume = act && act.results.length < act.rounds.length && (act.mode !== 'daily' || act.day === store.today());
    const fixed = mode === 'daily' || mode === 'practice';
    return html`<main className="home">
      <section className="wrap intro">
        <div className="lead">
          <h1>Match the note</h1>
          <p>Hear a piano note, sing it back, and hold it for a second. The needle shows how close you are.</p>
          ${justAsked && html`<p className="flag" role="status">Claude reloaded the page to connect your microphone. Press Start again.</p>`}
          ${!s.range.measured && html`<p className="flag">Notes are set for a middle voice, ${span(s.range)}. <button type="button" className="link" onClick=${() => open('range')}>Find your range</button></p>`}
          ${canResume && html`<div className="flag row"><span>${MODES[act.mode].name}, round ${act.results.length + 1} of 10, ${act.score} points</span><${Btn} onClick=${() => onResume(act)}>Resume<//></div>`}
          ${!store.persistent && html`<p className="flag">This browser isn’t saving data, so records last until you close the page.</p>`}
        </div>
        <div className="desk">
          <${Meter} engine=${engine}/>
        </div>
      </section>
      <section className="wrap pick">
        <div className="modes" role="group" aria-label="Game mode">
          ${Object.entries(MODES).map(([k, v]) => {
            const r = data.records[k];
            return html`<button type="button" key=${k} aria-pressed=${k === mode} onClick=${() => store.setting({ mode: k })}>
              <b>${v.name}</b><span>${v.line}</span>
              <em>${k === 'daily' && today != null ? `Today ${today}` : k === 'practice' ? '' : r ? `Best ${r.score}` : 'Not played'}</em></button>`;
          })}
        </div>
        <div className="setup">
          ${mode === 'daily' ? html`<p>Seven notes and three melodies, the same pattern for everyone, moved to suit your range. ${days ? `You have played ${days} day${days > 1 ? 's' : ''} in a row.` : ''}</p>`
            : mode === 'practice' ? html`<p>Tap any key to hear it and make it the target. Every held note is measured and added to your statistics.</p>`
            : html`<p className="modeline">${m.line}</p><label>Difficulty</label><${Segments} label="Difficulty" value=${s.difficulty} onChange=${(v) => store.setting({ difficulty: v })} options=${Object.entries(DIFFICULTY).map(([k, v]) => [k, v.name])}/>
              <p className="note">${DIFFICULTY[s.difficulty].line}</p>
              <label>Octave</label><${Segments} label="Octave" value=${s.octave} onChange=${(v) => store.setting({ octave: v })} options=${[[null, 'My range'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]}/>
              <p className="note">${(() => { const p = [...pool]; return `Notes from ${span({ lo: p[0], hi: p[p.length - 1] })}`; })()}</p>`}
          <${Btn} kind="main wide" id="start" onClick=${() => onStart(mode)}>${fixed ? `Start ${m.name.toLowerCase()}` : 'Start 10 rounds'}<//>
          ${rec && html`<p className="note">Best ${rec.score} points, longest streak ${rec.streak}${rec.cents != null ? `, closest average ${rec.cents.toFixed(0)} cents` : ''}</p>`}
        </div>
      </section>
      <${Piano} engine=${engine} pool=${pool} centre=${(s.range.lo + s.range.hi) / 2} onPress=${async (n) => { await engine.unlock(); engine.play([n]); }}/>
    </main>`;
  }

  // ---------- Game ----------
  const judgeWord = (n) => {
    if (n.cents == null) return 'Time ran out';
    const a = Math.abs(n.cents), way = n.cents > 0 ? 'sharp' : 'flat';
    if (a <= 5) return 'Dead centre';
    if (a <= 50) return `${a <= 15 ? 'In tune' : a <= 30 ? 'Close' : 'Just inside'}, ${Math.round(a)} cents ${way}`;
    const semis = Math.round(a / 100);
    if (semis && semis % 12 === 0 && Math.abs(a - semis * 100) <= 50) return `Right note, ${semis / 12 > 1 ? semis / 12 + ' octaves' : 'one octave'} ${n.cents > 0 ? 'high' : 'low'}`;
    return a < 100 ? `${Math.round(a)} cents ${way}` : `You held ${D.noteName(Math.round(n.midi))}, ${semis} semitone${semis > 1 ? 's' : ''} ${n.cents > 0 ? 'high' : 'low'}`;
  };

  function Play({ game, onEnd, onExit, onRestart, onSettings }) {
    const [, bump] = useReducer((x) => x + 1, 0);
    const ref = useRef(game), clock = useRef(null), hint = useRef(null);
    ref.current = game;
    useEffect(() => { const off = game.on(() => { bump(); if (game.phase === 'end' && !game.practice) onEnd(game); }); if (game.phase === 'idle') game.start(); return off; }, [game]);
    useFrames(engine, (f) => {
      game.frame(f);
      if (clock.current) {
        const p = Math.max(0, game.left / (game.rules.limit * 1000));
        clock.current.style.transform = `scaleX(${p})`; clock.current.dataset.low = p < 0.25 ? '1' : '0';
      }
      if (hint.current && game.phase === 'listen') {
        const h = game.hold, off = h.midi == null ? 0 : h.midi - game.target;
        const t = game.needBreath ? 'Take a breath, then sing it again' : h.midi == null ? `Sing ${D.noteName(game.target)} and hold it` : h.onTarget ? 'Hold it steady' : off > 0 ? 'Too high, slide down' : 'Too low, slide up';
        if (hint.current.textContent !== t) hint.current.textContent = t;
      }
    });
    useEffect(() => {
      const k = (e) => {
        if (e.target.closest('input,select,dialog,button')) { if (e.key !== 'r' && e.key !== 'R') return; }
        if (e.key === ' ' || e.key === 'r' || e.key === 'R') { e.preventDefault(); game.replay(); }
        else if (e.key === 'Enter') game.next();
      };
      addEventListener('keydown', k);
      return () => removeEventListener('keydown', k);
    }, [game]);

    const ph = game.phase, last = game.last, judged = ph === 'judged' && last, prac = game.practice;
    const target = game.target, tone = judged ? (last.points >= 75 ? 'good' : last.points >= 50 ? 'ok' : 'bad') : '';
    const locked = game.rules.replays !== Infinity;
    const press = (m) => { if (prac) game.setTarget(m); else if (!locked && ph === 'listen') engine.play([m], { dur: 0.7 }); };
    const status = judged
      ? (game.notes.length > 1 ? `${last.notes.filter((n) => n.points).length} of ${last.notes.length} notes hit` : judgeWord(last.notes[0]))
      : ph === 'between' ? judgeWord(game.sung[game.sung.length - 1]) : ph === 'play' ? (game.notes.length > 1 ? 'Listen to the melody' : `Listen to ${D.noteName(target)}`) : `Sing ${D.noteName(target)} and hold it`;
    const heard = prac ? game.results.filter((r) => r.points > 0).length : 0;
    return html`<main className="play" data-tone=${tone}>
      <div className="wrap bar">
        <${Btn} kind="quiet" onClick=${onExit}>Leave<//>
        ${prac ? html`<p className="rounds">Free practice: ${game.results.length ? `${heard} of ${game.results.length} in the band` : 'tap a key or sing the glowing one'}</p>`
          : html`<div className="rounds" role="img" aria-label=${`Round ${game.r + 1} of ${game.rounds.length}`}>${game.rounds.map((_, i) => { const r = game.results[i]; return html`<i key=${i} data-s=${r ? (r.points >= 75 ? 'good' : r.points >= 50 ? 'ok' : 'bad') : i === game.r ? 'now' : ''}></i>`; })}</div>
            <p className="score"><b>${game.score}</b> points${game.streak > 1 ? html`<span>, ${game.streak} in a row</span>` : ''}</p>
            <${Btn} kind="quiet" onClick=${onRestart}>Restart<//>`}
        <${Btn} kind="quiet" onClick=${onSettings}>Settings<//>
      </div>
      ${game.rules.limit && html`<div className="clock" aria-hidden="true"><i ref=${clock}></i></div>`}
      <div className="wrap stage">
        <section className="read" aria-label="Target note">
          <h2>Target</h2>
          <strong className="big target">${D.NAMES[D.mod12(target)]}<sub>${D.octaveOf(target)}</sub></strong>
          <span className="sub">${hz(D.midiToFreq(target))}, octave ${D.octaveOf(target)}</span>
          ${game.notes.length > 1 && html`<ol className="seq">${game.notes.map((m, i) => { const s = game.sung[i]; return html`<li key=${i} data-s=${s ? (s.points ? 'hit' : 'miss') : i === game.i ? 'now' : ''}>${D.noteName(m)}</li>`; })}</ol>`}
        </section>
        <${Meter} engine=${engine} game=${ref}/>
        <section className="read you" aria-label="Your voice">
          <h2>You</h2>
          <div className="youin"><${VoiceReadout} engine=${engine} game=${ref}/><${MicRing} engine=${engine}/></div>
        </section>
        <${Trace} engine=${engine} game=${ref}/>
        <div className="call">
          <p className="status" role="status"><span ref=${ph === 'listen' ? hint : null} key=${ph === 'listen' ? 'h' : 's'}>${status}</span>${judged && !prac && html`<b key="p">+${last.points}${last.bonus ? html` <small>+${last.bonus} streak</small>` : ''}</b>`}</p>
          <div className="row">
            <${Btn} onClick=${() => game.replay()} disabled=${!(ph === 'listen' || ph === 'play') || (ph === 'listen' && game.replaysLeft <= 0)}>${game.notes.length > 1 ? 'Replay melody' : 'Replay note'}${locked ? ` (${Math.max(0, game.replaysLeft)})` : ''}<//>
            ${prac ? html`<${Btn} kind="main" onClick=${() => game.setTarget(game.practiceNote(target))}>New note<//>`
              : html`<${Btn} kind="main" disabled=${ph !== 'judged'} onClick=${() => game.next()}>${game.results.length >= game.rounds.length ? 'Results' : 'Next'}<//>`}
          </div>
        </div>
      </div>
      <${Piano} engine=${engine} target=${target} centre=${game.centre} onPress=${press}/>
    </main>`;
  }

  // ---------- Results ----------
  const CentsStrip = ({ cents }) => html`<span className="strip" aria-hidden="true"><i className="b50"></i><i className="b30"></i><i className="b15"></i>${cents != null && html`<u data-out=${Math.abs(cents) > 60 ? (cents > 0 ? 'r' : 'l') : null} style=${{ left: `${50 + (Math.max(-60, Math.min(60, cents)) / 60) * 50}%` }}></u>`}</span>`;

  function advice(s) {
    if (!s.hits) return 'No note landed within 50 cents. Try Easy difficulty, or measure your range so the notes sit where you sing.';
    if (Math.abs(s.bias) < 5) return 'Your hits are centred: you lean neither sharp nor flat.';
    return s.bias < 0 ? `You lean ${Math.round(-s.bias)} cents flat. Keep the breath moving to the end of the note.` : `You lean ${Math.round(s.bias)} cents sharp. Ease off the volume and let the note settle.`;
  }

  function Results({ game, onAgain, onSame, onHome }) {
    const s = game.summary, broke = game.broke;
    const all = game.results.flatMap((r) => r.notes), max = game.rounds.reduce((t, _, i) => t + 100 + D.streakBonus(i + 1), 0);
    const word = { score: 'best score', streak: 'longest streak', cents: 'closest average' };
    return html`<main className="wrap results">
      <header>
        <p className="kind">${MODES[game.mode].name}${game.mode === 'daily' ? '' : `, ${DIFFICULTY[game.difficulty].name.toLowerCase()}`}</p>
        <h1><b>${game.score}</b> of ${max} points</h1>
        ${broke.length > 0 && html`<p className="flag">New personal record: ${broke.map((b) => word[b]).join(', ')}</p>`}
        <p>${advice(s)}</p>
        <div className="row"><${Btn} kind="main" onClick=${onAgain}>Play again<//>${game.mode !== 'daily' && html`<${Btn} onClick=${onSame}>Same notes again<//>`}<${Btn} onClick=${onHome}>Change mode<//></div>
      </header>
      <dl className="facts">
        <div><dt>Notes hit</dt><dd>${s.hits} of ${s.notes}</dd></div>
        <div><dt>Average distance</dt><dd>${s.cents == null ? '–' : `${s.cents.toFixed(1)} cents`}</dd></div>
        <div><dt>Longest streak</dt><dd>${s.streak}</dd></div>
        <div><dt>Within 15 cents</dt><dd>${all.filter((n) => n.points === 100).length}</dd></div>
      </dl>
      <section>
        <h2>Round by round</h2>
        <div className="tbl"><div className="tr th"><span>Target</span><span>You sang</span><span className="axis"><i>Flat</i><i>Sharp</i></span><span>Points</span></div>
          ${game.results.map((r, i) => r.notes.map((n, j) => html`<div className="tr" key=${i + '.' + j}>
            <button type="button" className="hear" onClick=${() => engine.play([n.target])} aria-label=${`Hear ${D.noteName(n.target)}`}>${D.noteName(n.target)}<small>${hz(D.midiToFreq(n.target))}</small></button>
            <span>${n.midi == null ? 'No held note' : html`${D.noteName(Math.round(n.midi))}<small>${hz(D.midiToFreq(n.midi))}</small>`}</span>
            <span className="cell"><${CentsStrip} cents=${n.cents}/><small>${n.cents == null ? 'Time ran out' : `${signed(n.cents)} cents`}</small></span>
            <span className="pts">${n.points}${j === r.notes.length - 1 && r.bonus ? html`<small>+${r.bonus} streak</small>` : ''}</span></div>`))}
        </div>
        <p className="note">Tap a target to hear it.${game.rounds.some((x) => x.length > 1) ? ' A melody scores the average of its notes.' : ''}</p>
      </section>
    </main>`;
  }

  // ---------- Statistics ----------
  function Stats({ data, onBack }) {
    const T = data.totals, hit = T.perfect + T.good + T.close, pct = (n) => (T.notes ? Math.round((n / T.notes) * 100) : 0);
    const [sure, setSure] = useState(false), [filter, setFilter] = useState('all');
    const bands = [['Within 15 cents', T.perfect], ['Within 30', T.good], ['Within 50', T.close], ['Missed', T.miss]];
    const shown = data.sessions.filter((s) => filter === 'all' || s.mode === filter);
    const trend = shown.filter((s) => s.score != null).slice(0, 20).reverse(), top = Math.max(1, ...trend.map((s) => s.score));
    const kinds = [...new Set(data.sessions.map((s) => s.mode))];
    return html`<main className="wrap stats">
      <header className="row between"><h1>${T.notes ? `${pct(hit)}% of your notes land` : 'Your statistics'}</h1><${Btn} onClick=${onBack}>Back<//></header>
      ${!T.notes && html`<p>Nothing sung yet. Play a game or hold a note in free practice and your accuracy builds up here.</p>`}
      ${T.notes > 0 && html`
        <section><h2>All ${T.notes} notes</h2>
          <div className="bars">${bands.map(([l, n]) => html`<div key=${l}><span>${l}</span><i><u style=${{ width: pct(n) + '%' }}></u></i><b>${n}</b></div>`)}</div></section>
        <section><h2>Tuning by note</h2><p className="note">Each dot is your average lean when you hit the note. The figure is how often you hit it.</p>
          <div className="bynote">${D.NAMES.map((n, i) => { const x = data.notes[i]; return html`<div key=${n}><b>${n}</b><${CentsStrip} cents=${x && x.inN ? x.sum / x.inN : null}/><span>${x ? `${x.hits} of ${x.n}${x.inN ? `, ${signed(x.sum / x.inN)}` : ''}` : 'Not sung'}</span></div>`; })}</div></section>
        <section><h2>Personal records</h2>
          <div className="recs">${Object.keys(MODES).filter((k) => k !== 'practice').map((k) => { const r = data.records[k]; return html`<div key=${k}><h3>${MODES[k].name}</h3>${r ? html`<b>${r.score}</b><span>Streak ${r.streak}${r.cents != null ? `, ${r.cents.toFixed(0)} cents average` : ''}</span>` : html`<b>–</b><span>Not played</span>`}</div>`; })}</div></section>
        ${data.sessions.length > 0 && html`<section><div className="row between"><h2>Sessions</h2>
          ${kinds.length > 1 && html`<select id="hist-filter" aria-label="Show sessions for" value=${filter} onChange=${(e) => setFilter(e.target.value)}><option value="all">All modes</option>${kinds.map((k) => html`<option key=${k} value=${k}>${MODES[k].name}</option>`)}</select>`}</div>
          ${trend.length > 1 && html`<div className="trend" role="img" aria-label=${`Scores of the last ${trend.length} games, oldest first`}>${trend.map((s) => html`<i key=${s.at} title=${`${fmtDate(s.at)}, ${MODES[s.mode].name}: ${s.score}`} style=${{ height: Math.max(3, (s.score / top) * 100) + '%' }}>${s.score === top ? html`<b>${s.score}</b>` : ''}</i>`)}</div><p className="note">Last ${trend.length} game scores, oldest to newest.</p>`}
          <div className="hist">${shown.slice(0, 30).map((s) => html`<div key=${s.at}><span>${fmtDate(s.at)}</span><b>${MODES[s.mode].name}</b><span>${s.hits} of ${s.notes} hit${s.cents != null ? `, ${s.cents.toFixed(0)} cents off` : ''}</span><em>${s.score == null ? '' : s.score}</em></div>`)}</div></section>`}`}
      ${(T.notes > 0 || data.sessions.length > 0) && html`<section className="row">${sure
        ? html`<p>Erase every record, statistic and session?</p><${Btn} kind="danger" onClick=${() => { store.resetProgress(); setSure(false); }}>Erase progress<//><${Btn} onClick=${() => setSure(false)}>Keep it<//>`
        : html`<${Btn} kind="quiet" onClick=${() => setSure(true)}>Erase progress<//>`}</section>`}
    </main>`;
  }

  // ---------- Calibration ----------
  function RangeWizard({ onDone, onClose }) {
    const [step, setStep] = useState('low'), [low, setLow] = useState(null), [high, setHigh] = useState(null);
    const tr = useRef(new D.HoldTracker({ target: null })), bar = useRef(null), now = useRef(null), wait = useRef(false);
    useFrames(engine, (f) => {
      if (step !== 'low' && step !== 'high') return;
      if (!f.fresh) return;
      if (wait.current) { if (f.midi == null) wait.current = false; return; } // a fresh breath for the second note
      const s = tr.current.push(f.t, f.midi);
      bar.current.style.transform = `scaleX(${s.progress})`;
      now.current.textContent = f.midi == null ? '–' : D.noteName(Math.round(f.midi));
      if (!s.locked) return;
      tr.current.reset(); wait.current = true;
      const m = Math.round(s.midi);
      if (step === 'low') { setLow(m); setStep('high'); } else { setHigh(m); setStep(m - low >= 5 ? 'done' : 'narrow'); }
    });
    const again = () => { tr.current.reset(); setLow(null); setHigh(null); setStep('low'); };
    const active = step === 'low' || step === 'high';
    return html`<${Dialog} title="Find your range" onClose=${onClose}>
      ${active && html`<p className="lede">${step === 'low' ? 'Sing “ah” on the lowest note that still feels easy, and hold it.' : `Low note ${D.noteName(low)}. Now breathe, then hold the highest note that feels easy.`}</p>
        <div className="calib"><${MicRing} engine=${engine}/><strong className="big voice" ref=${now}>–</strong><div className="holdbar"><i ref=${bar}></i></div></div>
        <p className="note">Comfortable, not extreme. You’ll be asked for notes across this whole span.</p>`}
      ${step === 'narrow' && html`<p className="lede">${D.noteName(low)} to ${D.noteName(high)} is less than five semitones, too little to build a game from. Go a little lower and a little higher.</p>`}
      ${step === 'done' && html`<p className="lede">Your comfortable range is ${D.noteName(low)} to ${D.noteName(high)}, ${high - low} semitones.</p>`}
      <div className="row">${step === 'done' && html`<${Btn} kind="main" onClick=${() => onDone({ lo: low, hi: high, measured: true })}>Use this range<//>`}${(step !== 'low') && html`<${Btn} onClick=${again}>Start over<//>`}</div>
    <//>`;
  }

  /** Two seconds of room noise, then a hum: the cut-off goes between them. */
  function GateWizard({ onDone }) {
    const [step, setStep] = useState('quiet'), [msg, setMsg] = useState('');
    const db = useRef([]), floor = useRef(0), t0 = useRef(null);
    useFrames(engine, (f) => {
      if (step === 'done' || !f.fresh || !f.live || f.gated) return;
      if (t0.current == null) t0.current = f.t;
      const el = f.t - t0.current;
      if (el < 400) return; // skip the click that started this
      if (step === 'quiet') {
        db.current.push(f.db);
        if (el > 2400) {
          const s = db.current.sort((a, b) => a - b);
          floor.current = s[Math.floor(s.length * 0.9)];
          db.current = []; t0.current = null; setStep('hum');
        }
      } else {
        if (f.db > floor.current + 6) db.current.push(f.db);
        if (db.current.length > 60) {
          const voice = D.median(db.current), gap = voice - floor.current;
          const gate = Math.round(Math.max(-72, Math.min(-22, floor.current + Math.max(5, gap * 0.4))));
          setStep('done');
          setMsg(gap < 12 ? 'Your voice is only a little louder than the room. Move closer to the microphone or find a quieter spot.' : `Set. Your voice is ${Math.round(gap)} dB above the room.`);
          onDone(gate);
        } else if (el > 9000) { setStep('done'); setMsg('No voice came through above the room noise. Check the microphone below, then try again.'); }
      }
    });
    return html`<p className="flag" role="status">${step === 'quiet' ? 'Stay quiet for two seconds…' : step === 'hum' ? 'Now hum any note at your normal volume…' : msg}</p>`;
  }

  // ---------- Settings ----------
  function Settings({ data, onClose, withMic, openRange }) {
    const s = data.settings, [cal, setCal] = useState(0), [devs, setDevs] = useState([]), [live, setLive] = useState(engine.live);
    useEffect(() => { const f = () => { setLive(engine.live); engine.devices().then(setDevs); }; f(); return engine.on('state', f); }, []);
    const gate = (g) => { engine.gateDb = g; store.setting({ gateDb: g }); };
    return html`<${Dialog} title="Settings" onClose=${onClose}>
      <section><label htmlFor="vol">Piano volume</label>
        <input id="vol" type="range" min="0" max="1" step="0.01" value=${s.volume} onChange=${(e) => { const v = +e.target.value; engine.setVolume(v); store.setting({ volume: v }); }} onPointerUp=${async () => { await engine.unlock(); engine.play([60], { dur: 0.7 }); }}/></section>
      <section><h3>Vocal range</h3><p>${span(s.range)}${s.range.measured ? ', measured' : ''}</p>
        <div className="row"><${Btn} kind="main" onClick=${openRange}>Measure my range<//>${PRESETS.map(([n, lo, hi]) => html`<${Btn} key=${n} aria-pressed=${s.range.lo === lo && s.range.hi === hi} onClick=${() => store.setting({ range: { lo, hi, measured: false } })}>${n}<//>`)}</div></section>
      <section><h3>Microphone</h3>
        ${!live ? html`<div className="row"><${Btn} onClick=${() => withMic(() => {})}>Turn on the microphone<//></div>` : html`
          ${devs.length > 1 && html`<select id="mic" aria-label="Microphone" value=${s.micId} onChange=${(e) => { store.setting({ micId: e.target.value }); withMic(() => {}, e.target.value); }}><option value="">System default</option>${devs.filter((d) => d.deviceId !== 'default').map((d, i) => html`<option key=${d.deviceId} value=${d.deviceId}>${d.label || `Microphone ${i + 1}`}</option>`)}</select>`}
          <${LevelBar} engine=${engine} gateDb=${s.gateDb}/>
          <label htmlFor="sens">Sensitivity</label>
          <input id="sens" type="range" min="20" max="75" step="1" value=${-s.gateDb} onChange=${(e) => gate(-e.target.value)}/>
          <p className="note">Sound below the marker (−${-s.gateDb} dB) is ignored.</p>
          ${cal > 0 && html`<${GateWizard} key=${cal} onDone=${gate}/>`}
          <div className="row"><${Btn} onClick=${() => setCal(cal + 1)}>Calibrate to this room<//><${Btn} kind="quiet" onClick=${() => engine.closeMic()}>Turn off<//></div>`}
        <p className="note">Audio is analysed on this device and never recorded or sent.</p></section>
      ${!standalone && html`<section><${StandaloneLink}/></section>`}
    <//>`;
  }

  // ---------- App ----------
  function App() {
    const data = useStore();
    const [screen, setScreen] = useState('home'), [game, setGame] = useState(null), [panel, setPanel] = useState(null);
    const [err, setErr] = useState(null), [wait, setWait] = useState(false);
    const [justAsked] = useState(() => embedded && Date.now() - data.micAsked < 60000);
    const retry = useRef(null), gameRef = useRef(null);
    gameRef.current = game;

    const withMic = useCallback(async (then, dev) => {
      retry.current = () => withMic(then, dev);
      setErr(null); setWait(true);
      try {
        const ready = engine.unlock(); // not awaited yet: the mic request must stay inside the click
        ready.catch(() => {});
        if (!engine.live) store.set({ micAsked: Date.now() }); // allowing the mic inside Claude reloads the page
        await engine.openMic(dev != null ? dev : store.data.settings.micId);
        await ready;
        store.set({ micAsked: 0 });
        setWait(false);
        then();
      } catch (e) { setWait(false); setErr(e.title ? e : root.PMAudio.micError('failed')); }
    }, []);
    useEffect(() => engine.on('state', (e) => { if (e) { retry.current = () => withMic(() => {}); setErr(e); } }), []);
    useEffect(() => { if (game) game.paused = !!panel || !!err; }, [game, panel, err]);
    useEffect(() => { scrollTo(0, 0); }, [screen]);

    const begin = (mode, opts) => withMic(() => {
      if (gameRef.current) gameRef.current.leave();
      const g = new Game(engine, mode, opts);
      const all = g.rounds.flat();
      const r = store.data.settings.range;
      g.centre = g.practice ? (r.lo + r.hi) / 2 : (Math.min(...all) + Math.max(...all)) / 2;
      setGame(g); setScreen('play');
    });
    const home = () => { if (game) game.leave(); setGame(null); setScreen('home'); };
    const openRange = () => withMic(() => setPanel('range'));

    return html`<div className="app">
      ${screen !== 'play' && html`<header className="top wrap">
        <button type="button" className="logo" onClick=${home}>Pitch Master</button>
        <nav>
          <${Btn} kind="quiet" onClick=${() => { if (game) setGame(null); setScreen('stats'); }}>Statistics<//>
          <${Btn} kind="quiet" onClick=${() => setPanel('settings')}>Settings<//>
          <claude-share></claude-share>
        </nav>
      </header>`}
      ${screen === 'home' && html`<${Home} data=${data} justAsked=${justAsked} open=${openRange} onStart=${(m) => begin(m)} onResume=${(a) => begin(a.mode, { resume: a })}/>`}
      ${screen === 'play' && html`<${Play} key=${game.key ||= Math.random()} game=${game} onEnd=${() => setScreen('results')} onSettings=${() => setPanel('settings')} onExit=${home} onRestart=${() => begin(game.mode)}/>`}
      ${screen === 'results' && html`<${Results} game=${game} onHome=${home} onAgain=${() => begin(game.mode)} onSame=${() => begin(game.mode, { rounds: game.rounds })}/>`}
      ${screen === 'stats' && html`<${Stats} data=${data} onBack=${home}/>`}
      ${panel === 'settings' && html`<${Settings} data=${data} withMic=${withMic} openRange=${openRange} onClose=${() => setPanel(null)}/>`}
      ${panel === 'range' && html`<${RangeWizard} onClose=${() => setPanel(null)} onDone=${(range) => { store.setting({ range, octave: null }); setPanel(null); }}/>`}
      ${err && html`<${MicProblem} error=${err} onClose=${() => setErr(null)} onRetry=${() => retry.current && retry.current()}/>`}
      ${wait && html`<p className="toast" role="status">Waiting for the microphone. Allow it if your browser asks.</p>`}
    </div>`;
  }

  ReactDOM.createRoot(document.getElementById('root')).render(html`<${App}/>`);
})(window);
