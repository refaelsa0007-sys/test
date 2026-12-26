// Application entry: settings, renderer, audio, menu with live background battle, game sessions.
import { store } from './storage.js';
import { GameRenderer } from './render/renderer.js';
import { AudioEngine } from './audio/audio.js';
import { World, TICK } from './sim/world.js';
import { Game } from './game.js';
import { Menu } from './ui/menu.js';
import { CAMPAIGN } from './sim/modes.js';
import { FACTION_IDS } from './data/index.js';
const rndF = () => FACTION_IDS[(Math.random() * FACTION_IDS.length) | 0];

const DEFAULTS = { master: 0.8, music: 0.5, sfx: 0.8, scroll: 1.2, quality: 'medium', bars: 'damaged', edge: true, easy: true };

class App {
  constructor() {
    let saved = {};
    try { saved = JSON.parse(store.get('nexus_settings') || '{}'); } catch { /* ignore */ }
    this.settings = { ...DEFAULTS, ...saved };
    const q = new URLSearchParams(location.search);
    if (q.get('quality')) this.settings.quality = q.get('quality');
    this.loading('Compiling shaders…', 0.2);
    this.renderer = new GameRenderer(document.getElementById('gl'), this.settings);
    this.renderer.setOverlay(document.getElementById('overlay'));
    this.audio = new AudioEngine(this.settings);
    this.menu = new Menu(this);
    this.game = new Game(this);
    window.addEventListener('pointerdown', () => { this.audio.init(); this.audio.applyVolumes(); if (!this.audio.musicOn) this.audio.startMusic('calm'); }, { once: true });
    window.addEventListener('resize', () => this.renderer.resize());
    this.last = performance.now();
    requestAnimationFrame(t => this.loop(t));
    setTimeout(() => {
      if (q.get('autostart')) { this.startGame({ mode: q.get('mode') || 'skirmish', faction: q.get('faction') || 'dominion', map: q.get('map') || 'rifts', opponents: [{ faction: q.get('enemy') || 'veyr', ai: q.get('ai') || 'normal', team: 1 }], seed: Number(q.get('seed') || 7), fog: q.get('fog') !== '0' }); }
      else this.toMenu();
      this.loading(null);
    }, 30);
    window.__nexus = this; // debugging / automated tests
  }
  loading(msg, p) {
    const el = document.getElementById('loading'); if (!el) return;
    if (msg === null) { el.classList.add('hide'); setTimeout(() => el.remove(), 700); return; }
    el.querySelector('.ld-msg').textContent = msg; el.querySelector('.ld-bar i').style.width = (p * 100) + '%';
  }
  saveSettings() {
    store.set('nexus_settings', JSON.stringify(this.settings));
    this.audio.applyVolumes();
    this.renderer.applySettings(this.settings);
  }

  // ------------------------------------------------------------ menu with background battle
  toMenu() {
    if (this.game.running) this.game.stop();
    document.getElementById('ui').innerHTML = '';
    this.demo = new World({ map: 'rifts', seed: (Math.random() * 1e6) | 0, mode: 'skirmish', fog: false, players: [{ faction: rndF(), ai: 'hard' }, { faction: rndF(), ai: 'hard' }] });
    // fast-forward so armies exist
    for (let i = 0; i < 20 * 60 * 4; i++) { this.demo.tick(); this.demo.drainEvents(); }
    this.renderer.spectate = true;
    this.renderer.setWorld(this.demo, 0);
    this.renderer.cam.tdist = this.renderer.cam.dist = 48;
    this.demoAcc = 0; this.demoT = 0;
    this.menu.main();
    this.audio.mood = 'calm';
  }
  demoFrame(dt) {
    const w = this.demo, r = this.renderer;
    this.demoAcc += dt;
    while (this.demoAcc >= TICK) { w.tick(); this.demoAcc -= TICK; r.handleEvents(w.drainEvents(), null); }
    if (w.over || w.time > 60 * 28) { this.toMenuKeepUI(); return; }
    // cinematic camera: follow the largest army cluster
    this.demoT += dt;
    if (!this.focus || this.demoT > 9) {
      this.demoT = 0;
      const army = w.ents.filter(e => e.cat === 'unit' && !e.def.worker && !e.dead);
      const pick = army.length ? army[(Math.random() * army.length) | 0] : w.ents.find(e => e.cat === 'building');
      this.focus = pick ? pick.id : 0;
      if (pick) { r.cam.x = pick.x + 10; r.cam.z = pick.z + 6; }
    }
    const f = w.get(this.focus);
    if (f) { r.cam.x += (f.x - r.cam.x) * dt * 0.4; r.cam.z += (f.z + 4 - r.cam.z) * dt * 0.4; }
    r.frame(Math.min(1, this.demoAcc / TICK), dt, { bars: false });
  }
  toMenuKeepUI() {
    const el = this.menu.el;
    this.demo = new World({ map: 'rifts', seed: (Math.random() * 1e6) | 0, mode: 'skirmish', fog: false, players: [{ faction: rndF(), ai: 'hard' }, { faction: rndF(), ai: 'hard' }] });
    for (let i = 0; i < 20 * 60 * 4; i++) { this.demo.tick(); this.demo.drainEvents(); }
    this.renderer.setWorld(this.demo, 0);
    void el;
  }

  // ------------------------------------------------------------ sessions
  startGame(cfg) {
    this.menu.clear();
    this.demo = null;
    document.getElementById('ui').innerHTML = '';
    this.audio.init();
    this.game.start(cfg);
  }
  startCampaign(i) {
    const c = CAMPAIGN[i];
    if (this.game.running) this.game.stop();
    const cfg = { mode: c.survival ? 'survival' : 'skirmish', campaign: i, faction: c.faction, map: c.map, color: 0, fog: true, opponents: c.opponents || [], survival: c.survival, waves: c.waves, hordeFaction: c.hordeFaction, objective: c.objective, intro: `${c.chapter}: ${c.title} — ${c.objective}` };
    this.startGame(cfg);
  }
  resumeGame({ world, meta }) {
    this.menu.clear(); this.demo = null;
    document.getElementById('ui').innerHTML = '';
    this.audio.init();
    this.game.attach(world, 0, meta.cfg || {});
    if (meta.groups) this.game.groups = meta.groups;
    if (meta.cam) { this.renderer.cam.x = meta.cam.x; this.renderer.cam.z = meta.cam.z; }
    this.game.hud.message('Game loaded', 'good');
  }

  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    try {
      if (this.game.running) this.game.frame(now);
      else if (this.demo) this.demoFrame(dt);
    } catch (err) {
      console.error(err);
      if (!this.errShown) { this.errShown = true; setTimeout(() => this.errShown = false, 5000); }
    }
  }
}

new App();
