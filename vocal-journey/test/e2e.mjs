// Browser test of the built app. A synthetic singer replaces the microphone
// *in this test only*, so the real capture, YIN and scoring path is exercised.
// Usage: npm run build && NODE_PATH=$(npm root -g) npm run test:e2e
import { createRequire } from 'node:module';
import http from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const part = process.argv[2];
if (!part) {
  const { spawn } = await import('node:child_process');
  const codes = await Promise.all(['ear', 'instant', 'calibration', 'session', 'flow', 'pages', 'phone'].map(n => new Promise(r => spawn(process.execPath, [process.argv[1], n], { stdio: 'inherit', timeout: 100000 }).on('exit', c => r(c)))));
  process.exit(codes.some(c => c !== 0) ? 1 : 0);
}
const out = process.env.SHOTS || 'test-shots'; mkdirSync(out, { recursive: true });
const page_ = readFileSync(new URL('../dist/vocal-journey.html', import.meta.url));
const srv = http.createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end(page_); }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

const singer = () => {
  const cents = () => window.__cents || 0;
  navigator.mediaDevices.getUserMedia = async () => {
    if (window.__deny) throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
    const c = VJ.audio.ctx, dest = c.createMediaStreamDestination();
    const note = (midi, t0, dur) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = VJ.midiToFreq(midi + cents() / 100); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.15, t0 + 0.02); g.gain.setValueAtTime(0.15, t0 + dur - 0.02); g.gain.linearRampToValueAtTime(0, t0 + dur); o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.01); };
    let key = null;
    const id = setInterval(() => {
      const r = VJ.runner; if (!r || r.over || !['ready', 'sing'].includes(r.state.phase) || !r.t0 || r.t0 > c.currentTime + 5) return;
      if (key === r.t0) return; key = r.t0;
      if (!window.__mute) r.state.melody.notes.forEach(n => note(n.midi, r.t0 + n.start + 0.03, n.dur * 0.96));
    }, 20);
    window.__sing = (m, d) => note(m, c.currentTime + 0.02, d);
    dest.stream.getTracks()[0].addEventListener('ended', () => clearInterval(id));
    return dest.stream;
  };
};
const open = async (vp, opt = {}) => { const p = await (await br.newContext({ viewport: vp, deviceScaleFactor: 1, ...opt })).newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_|Failed to load/.test(m.text()) && p.errs.push(m.text())); await p.goto(url, { waitUntil: 'load' }); await p.evaluate(singer); return p; };
const noOverflow = async (p, name) => { const w = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(w[0] <= w[1], `${name} overflows ${w}`); };

// Independent parts. The runner below starts each one in its own process, in parallel.
const parts = {
  async ear() {
    const p = await open({ width: 1200, height: 860 });
    await p.evaluate(() => { location.hash = 'ear'; });
    const card = n => p.locator('.card', { hasText: n }).getByRole('button', { name: 'Start' });
    await p.screenshot({ path: out + '/ear.png' });
    // Sung answers through the real detector: right note, then a wrong one.
    await card('Sing the interval').click(); await p.getByText('Now sing').waitFor();
    const target = () => p.evaluate(() => { const t = document.querySelector('.ear h2').textContent; const iv = Object.keys(VJ.INTERVALS).find(i => t.includes(' ' + VJ.INTERVALS[i][0].toLowerCase() + ' ')); return window.__ref + +iv; });
    await p.evaluate(() => { const f = VJ.audio.play; VJ.audio.play = function (m, o) { window.__ref = m; return f.call(this, m, o); }; }); await p.getByRole('button', { name: 'Hear it again' }).click(); await p.waitForTimeout(300); await p.getByText('Now sing').waitFor();
    await p.evaluate(m => __sing(m, 1.3), await target()); await p.getByText(/^Right\. You sang/).waitFor({ timeout: 5000 }); await p.screenshot({ path: out + '/ear-sing.png' });
    await p.getByRole('button', { name: 'Next' }).click(); await p.getByText('Now sing').waitFor(); await p.evaluate(m => __sing(m + 2, 1.3), await target()); await p.getByText(/Not this time\. You sang .*too high/).waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'End' }).click(); await p.getByText('1 of 2 right').waitFor(); await p.getByRole('button', { name: 'All ear' }).click();
    for (const n of ['Name the interval', 'Name the chord', 'Find the scale degree', 'Higher or lower']) {
      await card(n).click(); for (let i = 0; i < 10; i++) { await p.locator('.choices button').first().click(); if (!i) await p.screenshot({ path: `${out}/ear-${n.split(' ').pop()}.png` }); await p.getByRole('button', { name: i < 9 ? 'Next' : 'See result' }).click(); }
      await p.getByText(/of 10 right/).waitFor(); await p.getByRole('button', { name: 'All ear' }).click();
    }
    assert.equal(await p.evaluate(() => Object.keys(VJ.store.data.ear).length), 5); assert.deepEqual(p.errs, []);
  },
  // A new visitor presses Start and sings an octave higher: no set-up, and the app follows.
  async instant() {
    const p = await open({ width: 1200, height: 860 });
    await p.evaluate(() => { VJ.store.set({ speech: false, tempo: 1.5 }); window.__cents = 1200; window.__clicks = []; const k = VJ.audio.click; VJ.audio.click = function (t, a) { __clicks.push([t, t - this.now]); return k.call(this, t, a); }; window.__counts = []; });
    await p.evaluate(() => { const o = setInterval(() => { const s = VJ.runner?.state; if (s?.phase === 'ready' && __counts.at(-1) !== s.count) __counts.push(s.count); if (__counts.length >= 4) clearInterval(o); }, 10); });
    await p.getByRole('button', { name: 'Start daily warmup' }).click();
    await p.waitForFunction(() => VJ.runner?.attempts.length >= 1, null, { timeout: 25000 });
    // The pulse must be perfectly even from the demonstration to the last sung beat.
    const k = await p.evaluate(() => ({ c: __clicks, n: __counts, beat: VJ.runner.state.melody.beat }));
    assert.deepEqual(k.n, [1, 2, 3, 4]); assert.ok(k.c.length >= 12);
    k.c.forEach(([t, ahead], i) => { assert.ok(ahead > 0.05, 'late click'); if (i) assert.ok(Math.abs(t - k.c[i - 1][0] - k.beat) < 0.001, `uneven beat ${i}`); });
    console.log(`ok steady pulse, ${k.c.length} clicks`);
    await p.evaluate(() => { window.__cents = 0; });
    await p.waitForFunction(() => VJ.runner.attempts.length >= 2, null, { timeout: 25000 });
    const a = await p.evaluate(() => ({ range: VJ.store.data.range, at: VJ.runner.attempts.map(a => [a.root, a.result.octaveShift, a.result.ok]) }));
    console.log(JSON.stringify(a)); assert.equal(a.range.low, 55); assert.equal(a.at[0][1], 1); assert.ok(a.at[1][0] > a.at[0][0] + 6 && a.at[1][2]);
    assert.deepEqual(p.errs, []);
  },
  async calibration() {
    const p = await open({ width: 1200, height: 860 });
    await p.screenshot({ path: out + '/home-first.png' });
    await p.evaluate(() => { location.hash = 'setup'; });
    await p.evaluate(() => { VJ.store.set({ speech: false, tempo: 1.5, minutes: 5 }); });

    // Calibration measures the notes actually sung.
    await p.getByRole('button', { name: 'Measure with the microphone' }).click();
    await p.getByRole('button', { name: 'Start listening' }).click();
    await p.waitForTimeout(2500); await p.evaluate(() => __sing(57, 1.6));
    await p.getByText('Going down').waitFor({ timeout: 5000 });
    for (const m of [56, 55, 54, 53]) { await p.waitForFunction(n => document.querySelector('.tuner .note').textContent === VJ.noteName(n), m); await p.waitForTimeout(1400); await p.evaluate(n => __sing(n, 1), m); }
    await p.getByText('So far: F3').waitFor(); await p.getByRole('button', { name: 'low enough' }).click();
    for (const m of [58, 59, 60, 61]) { await p.waitForFunction(n => document.querySelector('.tuner .note').textContent === VJ.noteName(n), m); await p.waitForTimeout(1400); await p.evaluate(n => __sing(n, 1), m); }
    await p.getByText('to C♯4').first().waitFor(); await p.screenshot({ path: out + '/calibrate.png' });
    await p.getByRole('button', { name: 'high enough' }).click(); await p.getByRole('button', { name: 'Use this range' }).click();
    assert.deepEqual(await p.evaluate(() => [VJ.store.data.range.low, VJ.store.data.range.high]), [53, 61]);
    console.log('ok calibration F3–C♯4');


    assert.deepEqual(p.errs, []);
  },
  async session() {
    const p = await open({ width: 1200, height: 860 });
    await p.evaluate(() => { VJ.store.setRange(48, 67, 'manual'); VJ.store.set({ speech: false, tempo: 1.5, minutes: 5 }); });
    // Scored session: the singer is right, so the key must rise by one semitone each time.
    await p.evaluate(() => VJ.store.setRange(48, 67, 'manual'));
    await p.evaluate(() => { location.hash = 'exercises'; }); await p.getByLabel('Search exercises').fill('Five-note major');
    await p.screenshot({ path: out + '/exercises.png' });
    await p.getByRole('button', { name: 'Practice' }).click();
    await p.waitForFunction(() => VJ.runner?.state.phase === 'sing' && VJ.runner.playhead > 1.8, null, { timeout: 20000 });
    await p.screenshot({ path: out + '/sing.png' });
    await p.waitForFunction(() => VJ.runner.attempts.length >= 1, null, { timeout: 9000 });
    await p.screenshot({ path: out + '/review.png' });
    await p.waitForFunction(() => VJ.runner.attempts.length >= 3, null, { timeout: 40000 });
    console.log('seconds for three keys', await p.evaluate(() => Math.round(VJ.runner.seconds)));
    let a = await p.evaluate(() => ({ path: VJ.mic.path, lat: VJ.runner.latency, at: VJ.runner.attempts.map(a => [a.root, a.result.ok, Math.round(a.result.overall), Math.round(a.result.pitch), Math.round(a.result.timing), +a.result.lag.toFixed(3), Math.round(a.result.avgCents)]) }));
    console.log(JSON.stringify(a));
    assert.ok(a.at.every(x => x[1] && x[2] > 85)); assert.ok(a.at[1][0] === a.at[0][0] + 1 && a.at[2][0] === a.at[1][0] + 1);
    // Pause, resume, tempo; then flat singing must fail and slow down.
    await p.getByRole('button', { name: 'Pause' }).click(); await p.getByRole('heading', { name: 'Paused' }).waitFor(); await p.evaluate(() => { window.__cents = -70; });
    await p.locator('.overlay').getByRole('button', { name: 'Resume' }).click();
    await p.waitForFunction(() => VJ.runner.attempts.length >= 5, null, { timeout: 40000 });
    await p.screenshot({ path: out + '/fail.png' });
    a = await p.evaluate(() => ({ at: VJ.runner.attempts.slice(3).map(a => [a.root, a.result.ok, Math.round(a.result.avgCents), a.result.message]), slow: VJ.runner.block.ladder.slow }));
    console.log(JSON.stringify(a)); assert.ok(a.at.every(x => !x[1] && Math.abs(x[2] + 70) < 12)); assert.ok(a.slow < 1); assert.equal(a.at[0][0], a.at[1][0]);
    await p.getByRole('button', { name: 'End' }).click(); await p.getByText('Session score').waitFor();
    await p.screenshot({ path: out + '/report.png', fullPage: true });
    assert.equal(await p.evaluate(() => VJ.mic.stream), null);


    assert.deepEqual(p.errs, []);
  },
  async flow() {
    const p = await open({ width: 1200, height: 860 });
    await p.evaluate(() => { VJ.store.setRange(48, 67, 'manual'); VJ.store.set({ speech: false, tempo: 1.5, minutes: 5 }); });
    // Silence is reported, never scored as singing.
    await p.evaluate(() => { window.__mute = true; }); await p.getByRole('button', { name: /^Start/ }).click();
    await p.waitForFunction(() => VJ.runner?.attempts.length === 1 && !VJ.runner.over, null, { timeout: 25000 });
    assert.ok(await p.evaluate(() => VJ.runner.attempts[0].result.noVoice)); await p.getByRole('button', { name: 'End' }).click(); await p.getByText('No phrases were scored').waitFor(); console.log('ok silence');
    // Whole plan runs through skips and rest to a report.
    await p.evaluate(() => { window.__mute = false; }); await p.getByRole('button', { name: 'Done' }).click();
    await p.getByRole('button', { name: '10 min' }).click(); await p.getByRole('button', { name: /^Start/ }).click(); await p.locator('.session').waitFor();
    let sawRest = false; for (let i = 0; i < 12 && await p.locator('.session').count(); i++) { await p.waitForTimeout(500); if (await p.getByText('Sip some water').count()) { sawRest = true; await p.screenshot({ path: out + '/rest.png' }); } const s = p.getByRole('button', { name: 'Skip' }); if (await s.count()) await s.click().catch(() => {}); }
    assert.ok(sawRest); await p.getByRole('heading', { name: 'Session finished' }).waitFor(); console.log('ok full plan');
    // Denied microphone: explained, with an unscored route.
    await p.evaluate(() => { window.__deny = true; }); await p.getByRole('button', { name: 'Done' }).click(); await p.getByRole('button', { name: /^Start/ }).click(); await p.getByText('Microphone is not available here').waitFor(); await p.screenshot({ path: out + '/denied.png' });
    await p.getByRole('button', { name: 'Practice without scoring' }).click(); await p.waitForFunction(() => VJ.runner.state.phase === 'self', null, { timeout: 30000 }); await p.getByRole('button', { name: 'Good, next key' }).click(); await p.waitForFunction(() => VJ.runner.state.phase === 'ready', null, { timeout: 8000 }); await p.getByRole('button', { name: 'End' }).click(); console.log('ok denied');
    assert.deepEqual(p.errs, []);
  },
  async pages() {
    const p = await open({ width: 1200, height: 860 });
    await p.evaluate(() => { VJ.store.setRange(48, 67, 'manual'); VJ.store.set({ speech: false, tempo: 1.5, minutes: 5 }); });
    // Builder and piano.
    await p.evaluate(() => { location.hash = 'builder'; }); 
    await p.locator('[data-midi="69"]').click(); await p.getByLabel('Name').fill('Test tune'); await p.getByRole('button', { name: 'Save exercise' }).click(); await p.screenshot({ path: out + '/builder.png', fullPage: true });
    assert.deepEqual(await p.evaluate(() => VJ.store.data.custom[0].steps.map(s => s.iv)), [0, 2, 4, 2, 0, 9]); console.log('ok builder');
    // Reload keeps progress; seed older days to see the charts filled (test data).
    await p.goto(url + '#progress'); await p.reload(); await p.getByText('Your charts start').waitFor();
    await p.evaluate(() => { const D = VJ.store.data; D.sessions.push({ at: Date.now(), day: VJ.dayKey(), mode: 'pitch', sec: 300, reps: 12, ok: 10, score: 84, pitch: 82, timing: 88, stability: 90, xp: 90, low: 50, high: 64, done: 3, planned: 4, exercises: [] }); for (let i = 1; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); if (i !== 4) D.days[VJ.dayKey(d)] = { sec: 300 + i * 170, reps: 20, ok: 15, pitch: 88 - i * 3 }; } D.rangeHistory.unshift({ day: '2026-11-02', low: 50, high: 64 }, { day: '2026-12-01', low: 49, high: 66 }); VJ.store.save(); });
    await p.goto(url + '#progress'); await p.reload(); await p.getByText('Session history').waitFor(); await p.screenshot({ path: out + '/progress.png', fullPage: true });
    assert.deepEqual(p.errs, []);
  },
  async phone() {
    // Phone layout.
    const m = await open({ width: 375, height: 700 }, { hasTouch: true, isMobile: true }); await m.evaluate(() => VJ.store.setRange(48, 67, 'manual'));
    for (const v of ['train', 'exercises', 'ear', 'piano', 'builder', 'progress', 'setup']) { await m.goto(url + '#' + v); await m.reload(); await m.waitForTimeout(250); await noOverflow(m, v); await m.screenshot({ path: `${out}/m-${v}.png` }); }
    await m.goto(url + '#train'); await m.reload(); await m.evaluate(singer); await m.evaluate(() => { VJ.store.set({ mode: 'pitch' }); }); await m.getByRole('button', { name: /^Start/ }).click();
    await m.waitForFunction(() => VJ.runner?.state.phase === 'sing' && VJ.runner.playhead > 1.5, null, { timeout: 25000 }); await noOverflow(m, 'session'); await m.screenshot({ path: out + '/m-sing.png' });
    assert.deepEqual(m.errs, []); console.log('ok phone');
  },
};
await parts[part](); console.log('PASS ' + part);
await br.close(); srv.close();
