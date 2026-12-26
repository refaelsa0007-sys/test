// Game session controller: owns the World, drives the fixed-step loop, translates mouse/keyboard
// input into world commands, manages selection, control groups, targeting & placement modes.
import { store } from './storage.js';
import { World, TICK } from './sim/world.js';
import { ABILITIES, upgradeCost } from './data/index.js';
import * as Build from './sim/construction.js';
import { abilityAvailable } from './sim/abilities.js';
import { HUD } from './ui/hud.js';
import { icon, upgradeIcon } from './ui/icons.js';
import { costStr } from './sim/util.js';
import { CAMPAIGN, FACTION_TIPS } from './data/story.js';

export class Game {
  constructor(app) {
    this.app = app; this.r = app.renderer; this.audio = app.audio; this.settings = app.settings;
    this.world = null;
    this.sel = []; this.sub = 0; this.groups = Array.from({ length: 10 }, () => []);
    this.mode = null; this.menu = null;
    this.speed = 1; this.paused = false;
    this.mouse = { x: 0, y: 0, in: false }; this.drag = null; this.pan = null;
    this.keys = new Set();
    this.lastAlert = null; this.lastGroupKey = { k: -1, t: 0 };
    this.combatHeat = 0;
    this.hud = new HUD(this);
    this.bound = false;
  }

  // ------------------------------------------------------------ lifecycle
  start(cfg) {
    const players = [{ faction: cfg.faction, team: 0, color: cfg.color ?? 0, name: 'Commander' }];
    (cfg.opponents || []).forEach((o, i) => players.push({ faction: o.faction, ai: o.ai, team: o.team ?? i + 1, color: o.color ?? ((cfg.color ?? 0) + i + 1) % 5, passive: o.passive }));
    const world = new World({ map: cfg.map, seed: cfg.seed ?? (Math.random() * 1e9) | 0, mode: cfg.mode, players, fog: cfg.fog !== false, waves: cfg.waves, survival: cfg.survival, hordeFaction: cfg.hordeFaction });
    this.attach(world, 0, cfg);
  }
  attach(world, pid, cfg) {
    this.world = world; this.pid = pid; this.cfg = cfg;
    this.P = world.players[pid];
    this.spectating = false; this.r.spectate = false;
    this.sel = []; this.groups = Array.from({ length: 10 }, () => []); this.mode = null; this.menu = null; this.speed = cfg.speed || 1; this.paused = false; this.ended = false;
    this.r.setWorld(world, pid);
    this.hud.mount();
    if (!this.bound) this.bindInput();
    this.acc = 0; this.last = performance.now();
    this.audio.startAmbient(); this.audio.startMusic('calm');
    this.hud.message(cfg.intro || `${this.P.F.name} forces deployed. ${cfg.objective || 'Destroy all enemy structures.'}`, 'info', 6);
    // story / advisor comms script
    const M = cfg.campaign !== undefined ? CAMPAIGN[cfg.campaign] : null;
    this.script = M ? M.script.map(l => ({ ...l, done: false })) : (FACTION_TIPS[this.P.faction] || []).map(([who, text], i) => ({ at: 3 + i * 16, who, text, done: world.time > 5 }));
    this.scriptT = 0; this.follow = false;
    this.running = true;
  }
  stop() { this.running = false; this.world = null; this.hud.unmount(); this.r.setPlacement(null); }

  frame(now) {
    const w = this.world; if (!w || !this.running) return;
    let dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (!this.paused) {
      this.acc += dt * this.speed;
      let n = 0;
      while (this.acc >= TICK && n < 8) {
        w.tick(); this.acc -= TICK; n++;
        const ev = w.drainEvents();
        this.r.handleEvents(ev, this.audio);
        this.handleEvents(ev);
      }
      if (n === 8) this.acc = 0;
    }
    this.updateCameraInput(dt);
    this.pruneSelection();
    this.runScript(dt);
    if (this.follow) { const s = this.ownSel().filter(e => e.cat === 'unit'); if (s.length) { const cx = s.reduce((a, e) => a + e.x, 0) / s.length, cz = s.reduce((a, e) => a + e.z, 0) / s.length; this.r.cam.x += (cx - this.r.cam.x) * Math.min(1, dt * 4); this.r.cam.z += (cz - this.r.cam.z) * Math.min(1, dt * 4); } else this.follow = false; }
    this.r.selected = new Set(this.sel);
    if (!this.mode && !this.drag && this.mouse.in && !this.hud.overUI) { const h = this.r.pick(this.mouse.x, this.mouse.y); this.r.hover = h ? h.id : 0; } else this.r.hover = 0;
    this.updateModePreview();
    this.r.frame(this.paused ? 0 : Math.min(1, this.acc / TICK), this.paused ? 0 : dt, { bars: this.settings.bars === 'all' ? 'all' : this.settings.bars === 'damaged' });
    this.hud.update(dt);
    // music mood
    this.combatHeat = Math.max(0, this.combatHeat - dt);
    const mood = this.combatHeat > 2 ? 'combat' : 'calm';
    if (mood !== this.audio.mood) this.audio.mood = mood;
  }

  // Fire story/advisor comms lines on time or game events.
  runScript(dt) {
    if (!this.script || !this.script.length) return;
    this.scriptT += dt; if (this.scriptT < 0.25) return; this.scriptT = 0;
    const w = this.world, P = this.P;
    for (const l of this.script) {
      if (l.done) continue;
      let ok = false;
      if (l.at !== undefined) ok = w.time >= l.at;
      else if (l.on === 'kill') ok = P.stats.killed > 0;
      else if (l.on === 'lost') ok = P.stats.lost > 0;
      else if (l.on === 'build') ok = w.ents.some(b => !b.dead && b.owner === this.pid && b.key === l.key && b.built);
      else if (l.on === 'wave') ok = w.survival && w.survival.wave >= l.n;
      if (ok) { l.done = true; this.hud.comm(l.who, l.text); }
    }
  }
  toggleFollow() { this.follow = !this.follow && this.ownSel().some(e => e.cat === 'unit'); this.hud.message(this.follow ? 'Camera follows selection' : 'Camera follow off', 'info', 1.5); }
  jumpHome() { const hqs = this.world.ents.filter(x => x.owner === this.pid && x.def.hq && !x.dead); if (hqs.length) { this.hqCycle = ((this.hqCycle || 0) + 1) % hqs.length; const h = hqs[this.hqCycle]; this.centerOn(h.x, h.z); } }

  handleEvents(events) {
    const w = this.world, pid = this.pid;
    const P = this.P, team = P.color.hex;
    for (const e of events) {
      switch (e.t) {
        case 'purchase': if (e.player === pid) {
          const u = e.kind === 'unit' ? P.F.units[e.key] : null, up = e.kind === 'research' ? P.F.upgrades[e.key] : null;
          const name = u ? u.name : up ? up.name + (up.levels > 1 ? ' ' + e.level : '') : 'Tactical Nuke';
          this.hud.spend(e.cost);
          this.r.addFloat(e.x, e.z, `−${costStr(e.cost)}  ${name}`, '#ffd34a', { img: u ? this.r.iconImg(u.id, team) : null, y: 3.5 });
          this.hud.log(`${u ? 'Training' : up ? 'Researching' : 'Arming'} <b>${name}</b> <em>${Math.round(e.time)}s</em>${e.queued > 1 ? ` <em>(queue ${e.queued})</em>` : ''}`, up ? 'res' : 'buy', u ? this.r.icon(u.id, team) : up ? upgradeIcon(e.key) : null);
        } break;
        case 'build_start': if (e.owner === pid && e.key) {
          const b = P.F.buildings[e.key];
          this.hud.spend(e.cost);
          this.r.addFloat(e.x, e.z, `−${costStr(e.cost)}  ${b.name}`, '#ffd34a', { img: this.r.iconImg(b.id, team), y: 2 });
          this.hud.log(`Constructing <b>${b.name}</b> <em>${b.time}s</em>`, 'bld', this.r.icon(b.id, team));
        } break;
        case 'produced': if (e.owner === pid) { const u = P.F.units[e.key]; if (u) { this.r.addFloat(e.x, e.z, `+ ${u.name}`, '#6dff8a', { y: 2 }); this.hud.log(`<b>${u.name}</b> ready`, 'done', this.r.icon(u.id, team)); } } break;
        case 'bounty': if (e.owner === pid) {
          const txt = (e.m ? `+${e.m}` : '') + (e.p ? ` +${e.p}p` : '');
          this.r.addFloat(e.x, e.z, `${txt} ${e.kind === 'plunder' ? 'plunder' : 'salvage'}`, e.kind === 'plunder' ? '#ffb040' : '#4dffd2', { y: 1.5 });
          if (e.m) this.hud.resPop('m', e.m); if (e.p) this.hud.resPop('p', e.p);
        } break;
        case 'income': if (e.owner === pid) this.hud.resPop('m', e.m); break;
        case 'msg': if (e.player === pid) this.hud.message(e.text, e.kind); break;
        case 'error': if (e.player === pid) this.audio.ui('error'); break;
        case 'alert': if (e.player === pid) { this.lastAlert = { x: e.x, z: e.z }; this.hud.ping(e.x, e.z); this.hud.message(e.kind === 'workers' ? 'Our workers are under attack!' : e.kind === 'base' ? 'Our base is under attack!' : 'Our forces are engaged!', 'alert'); this.audio.alert('attack'); this.combatHeat = 8; } break;
        case 'fire': if (w.players[e.owner]?.team === this.P.team) this.combatHeat = Math.min(10, this.combatHeat + 0.05); break;
        case 'research_done': if (e.player === pid) { const u = this.P.F.upgrades[e.key]; this.hud.message(`Research complete: ${u.name}${u.levels > 1 ? ' ' + e.level : ''}`, 'good'); this.hud.log(`<b>${u.name}</b> researched`, 'done', upgradeIcon(e.key)); this.audio.ui('research'); } break;
        case 'build_done': if (e.owner === pid && this.P.F.buildings[e.key]) { const b = this.P.F.buildings[e.key]; this.hud.message(`${b.name} complete`, 'good', 2.5); if (!b.internal) { this.hud.log(`<b>${b.name}</b> complete`, 'done', this.r.icon(b.id, team)); this.r.addFloat(e.x, e.z, `✔ ${b.name}`, '#6dff8a', { y: 3 }); } } break;
        case 'nuke_ready': if (e.player === pid) this.hud.message('Nuke armed. Select a Spectre to launch.', 'good'); break;
        case 'nuke_launch': if (e.owner !== pid) { this.hud.message('Nuclear launch detected!', 'alert', 5); this.hud.ping(e.x, e.z, '#ff2020'); } break;
        case 'rankup': if (e.owner === pid && e.rank >= 2) this.hud.message(`A unit has been promoted to ${['Recruit', 'Veteran', 'Elite', 'Hero'][e.rank]}!`, 'good', 2.5); break;
        case 'wave': this.hud.message(`Wave ${e.wave} incoming!`, 'alert', 4); this.audio.alert('attack'); break;
        case 'eliminated':
          if (e.player === pid) this.onEnd(false);
          else this.hud.message(`${w.players[e.player].name} has been eliminated.`, 'info', 4);
          break;
        case 'gameover': this.onEnd(e.winner === this.P.team); break;
        case 'cmd': if (e.kind === 'rally') this.r.marker(e.x, e.z, 'rally'); break;
      }
    }
  }
  onEnd(win) {
    if (this.ended) return;
    this.ended = true;
    this.audio.ui(win ? 'victory' : 'defeat');
    if (win && this.cfg.campaign !== undefined) {
      const prog = Number(store.get('nexus_campaign') || 0);
      store.set('nexus_campaign', Math.max(prog, this.cfg.campaign + 1));
    }
    setTimeout(() => this.hud.showEnd(win), 1200);
  }
  spectate() { this.spectating = true; this.r.spectate = true; this.r.updateFogTexture(true); this.mode = null; this.sel = []; }

  // ------------------------------------------------------------ selection
  pruneSelection() {
    const w = this.world;
    this.sel = this.sel.filter(id => { const e = w.get(id); return e && (e.owner === this.pid || w.visibleTo(this.P.team, e)) && !e.hidden; });
    const types = this.subTypes();
    if (this.sub >= types.length) this.sub = 0;
  }
  ownSel() { return this.sel.map(id => this.world.get(id)).filter(e => e && e.owner === this.pid); }
  subTypes() {
    const seen = []; const w = this.world;
    for (const id of this.sel) { const e = w.get(id); if (e && !seen.includes(e.defId)) seen.push(e.defId); }
    const prio = d => { const e = this.world.ents.find(x => x.defId === d); const def = e?.def; if (!def) return 0; return def.cat === 'building' ? 100 - (def.size || 0) : (def.cost?.m || 0) + (def.cost?.p || 0) * 2 + (def.cost?.e || 0) * 3; };
    return seen.sort((a, b) => prio(b) - prio(a));
  }
  activeType() { return this.subTypes()[this.sub] || null; }
  activeEnts() { const t = this.activeType(); return this.ownSel().filter(e => e.defId === t); }
  select(list, add) {
    const ids = list.map(e => e.id);
    if (add) { for (const id of ids) if (!this.sel.includes(id)) this.sel.push(id); }
    else this.sel = ids;
    this.sub = 0; this.menu = null;
    if (ids.length) { this.audio.ui('select'); }
  }
  boxSelect(list, add) {
    const mine = list.filter(e => e.owner === this.pid && !e.cocoon || e.owner === this.pid && e.key === 'egg');
    let pick;
    const units = mine.filter(e => e.cat === 'unit' && e.key !== 'egg' && e.key !== 'broodling');
    if (units.length) {
      const army = units.filter(e => !e.def.worker);
      pick = army.length && army.length < units.length && !add ? units : units; // keep workers too
    } else if (mine.length) pick = mine;
    else pick = list.filter(e => e.cat !== 'resource').slice(0, 1);
    if (!pick.length) { if (!add) this.sel = []; return; }
    this.select(pick, add);
  }
  selectSameType(e, add) {
    const list = [...this.r.objs.values()].filter(o => o.root.visible && o.e && !o.e.dead && o.e.defId === e.defId && o.e.owner === e.owner && this.r.onScreen(o.e)).map(o => o.e);
    this.select(list.length ? list : [e], add);
  }
  centerOn(x, z) { this.r.cam.x = x; this.r.cam.z = z + 4; }

  // ------------------------------------------------------------ commands
  cmd(c) {
    if (this.spectating || !this.world) return;
    this.world.command(this.pid, c);
  }
  smart(x, z, target, queue) {
    const own = this.ownSel(); if (!own.length) return;
    const ids = own.map(e => e.id);
    this.cmd({ type: 'smart', ids, x, z, targetId: target ? target.id : 0, queue });
    const hasUnits = own.some(e => e.cat === 'unit');
    if (target && target.owner >= 0 && this.world.isEnemy(this.pid, target.owner)) { this.audio.ui('attack'); this.r.marker(target.x, target.z, 'attack'); }
    else { this.audio.ui('command'); this.r.marker(x, z, !hasUnits ? 'rally' : target && target.cat === 'resource' ? 'gather' : 'move'); }
  }

  // Command card with hotkeys: buttons lacking one get the first free letter of their name.
  commandCard() {
    const slots = this._card();
    const used = new Set(slots.filter(s => s && s.hk).map(s => s.hk.toUpperCase()));
    for (const s of slots) if (s && !s.hk) {
      for (const ch of s.name.replace(/^(Train|Spawn|Build) /, '').toUpperCase()) if (/[A-Z]/.test(ch) && !used.has(ch)) { s.hk = ch; used.add(ch); break; }
    }
    return slots;
  }
  // Build the command card for the active subgroup. Returns array of 15 slots (null | button).
  _card() {
    const slots = new Array(15).fill(null);
    if (this.spectating || !this.world) return slots;
    const w = this.world, P = this.P;
    const ents = this.activeEnts();
    if (!ents.length) return slots;
    const e = ents[0], def = e.def;
    const team = P.color.hex;
    const put = (i, b) => { if (i < 15) slots[i] = b; };
    if (this.menu === 'build') {
      const list = Object.values(P.F.buildings).filter(b => !b.internal && b.key !== 'creep_node');
      list.forEach((b, i) => {
        const ok = w.meetsReq(this.pid, b.req);
        put(i, { img: this.r.icon(b.id, team), hk: b.hk, name: 'Build ' + b.name, cost: b.cost, desc: b.desc, req: ok ? null : 'Requires ' + b.req.map(r => P.F.buildings[r].name).join(', '), dis: !ok || !w.canAfford(this.pid, b.cost), act: () => { if (!ok) { this.hud.message('Requirements not met', 'warn'); this.audio.ui('error'); return; } this.mode = { type: 'place', key: b.key, def: b }; } });
      });
      put(14, { svg: icon('back'), hk: 'Escape', name: 'Back', act: () => { this.menu = null; } });
      return slots;
    }
    if (e.cat === 'unit') {
      if (e.cocoon) { put(14, { svg: icon('cancel'), hk: 'Escape', name: 'Cocoon', desc: 'Morphing in progress.', dis: true, act: () => {} }); return slots; }
      const sieged = e.mode === 'siege';
      put(0, { svg: icon('move'), hk: 'M', name: 'Move', desc: 'Move to a location or follow a unit.', dis: sieged, act: () => this.setTarget('move') });
      put(1, { svg: icon('stop'), hk: 'S', name: 'Stop', desc: 'Stop all current orders.', act: () => { this.cmd({ type: 'stop', ids: ents.map(x => x.id) }); } });
      put(2, { svg: icon('hold'), hk: 'H', name: 'Hold Position', desc: 'Hold position and attack enemies in range without chasing.', act: () => this.cmd({ type: 'hold', ids: ents.map(x => x.id) }) });
      if (def.weapons?.length || def.modes) put(3, { svg: icon('attack'), hk: 'A', name: 'Attack', desc: 'Attack a target, or attack-move to a location engaging enemies on the way.', act: () => this.setTarget('attack') });
      put(4, { svg: icon('patrol'), hk: 'P', name: 'Patrol', desc: 'Patrol between current position and target, engaging enemies.', dis: sieged, act: () => this.setTarget('patrol') });
      let slot = 5;
      if (def.worker) {
        put(5, { svg: icon('gather'), hk: 'G', name: 'Gather', desc: 'Harvest minerals, plasma (via extractor) or exotic crystals.', act: () => this.setTarget('gather') });
        put(6, { svg: icon('ret'), hk: 'C', name: 'Return Cargo', desc: 'Return carried resources to the nearest base.', act: () => this.cmd({ type: 'return', ids: ents.map(x => x.id) }) });
        put(7, { svg: icon('build'), hk: 'B', name: 'Build Structure', desc: 'Open the construction menu.', act: () => { this.menu = 'build'; } });
        slot = 8;
        if (def.abil.includes('repair')) put(slot++, { svg: icon('repair'), hk: 'R', name: 'Repair', desc: ABILITIES.repair.desc, act: () => this.setTarget('repair') });
      }
      slot = Math.max(slot, 10);
      for (const ab of def.abil) {
        if (ab === 'repair') continue;
        const A = ABILITIES[ab]; if (!A) continue;
        const casters = this.ownSel().filter(x => x.def.abil.includes(ab));
        const av = casters.map(c => abilityAvailable(w, c, ab));
        const okAny = av.some(a => a.ok);
        let name = A.name, sv = icon(A.icon || ab), descx = '';
        if (ab === 'siege') name = sieged ? 'Tank Mode' : 'Siege Mode';
        if (ab === 'transform') name = e.mode === 'ground' ? 'Fighter Mode' : 'Assault Mode';
        if (ab === 'burrow') name = e.burrowed ? 'Unburrow' : 'Burrow';
        if (ab === 'cloak') name = e.cloakOn ? 'Decloak' : 'Cloak';
        if (ab === 'alignment' && e.buffs?.align > w.time) name = A.name + ' (active)';
        let cost = null;
        if (A.target === 'morph') { const into = P.F.units[A.into]; cost = into.cost; sv = null; descx = ' ' + (into.desc || ''); }
        const cdLeft = A.cd ? Math.max(0, (e.abCd[ab] || 0) - w.time) : 0;
        put(slot++, {
          svg: sv, img: sv ? null : this.r.icon(P.F.units[A.into].id, team), hk: A.hk, name, desc: A.desc + descx, cost: cost || (A.energy ? { en: A.energy } : null),
          req: okAny || A.target === 'passive' ? null : av[0]?.why, dis: A.target === 'passive' || !okAny,
          cd: A.cd && cdLeft > 0 ? cdLeft / A.cd : 0, active: this.mode?.ab === ab,
          act: () => this.useAbility(ab, casters),
        });
      }
      return slots;
    }
    // ---------------- buildings
    if (!e.built) {
      put(14, { svg: icon('cancel'), hk: 'Escape', name: 'Cancel Construction', desc: 'Cancel construction and refund 75% of the cost.', act: () => this.cmd({ type: 'cancelBuild', ids: [e.id] }) });
      return slots;
    }
    let i = 0;
    const produce = [...(def.larva ? Object.values(P.F.units).filter(u => u.larva).map(u => u.key) : []), ...(def.produce || [])];
    const allIds = this.ownSel().filter(x => x.cat === 'building').map(x => x.id);
    for (const key of produce) {
      const tr = Build.trainable(w, P, e, key);
      if (key === '$nuke') {
        put(i++, { svg: icon('nukearm'), hk: 'N', name: 'Arm Nuke', cost: tr.def.cost, desc: 'Build a tactical nuke. A Spectre can then call it down on a target.', dis: P.nukes >= 1 || e.queue.length > 0, req: P.nukes >= 1 ? 'Nuke already armed' : null, act: () => this.cmd({ type: 'train', ids: allIds, key }) });
        continue;
      }
      const u = P.F.units[key];
      put(i++, { img: this.r.icon(u.id, team), hk: u.hk, name: (def.larva && u.larva ? 'Spawn ' : 'Train ') + u.name, cost: u.cost, supply: u.supply * (u.pair ? 2 : 1), time: u.time, desc: u.desc + (u.pair ? ' (spawns a pair)' : ''), req: tr.ok ? null : tr.why, dis: !tr.ok || !w.canAfford(this.pid, u.cost), count: def.larva && u.larva ? e.larva : null, act: () => this.cmd({ type: 'train', ids: allIds, key }) });
    }
    for (const key of def.research || []) {
      const u = P.F.upgrades[key]; const lvl = P.upgrades[key] || 0;
      if (lvl >= u.levels) continue;
      const cost = upgradeCost(u, lvl);
      const req = !w.meetsReq(this.pid, u.req) ? 'Requires ' + u.req.map(r => P.F.buildings[r].name).join(', ') : P.researching[key] ? 'Researching…' : null;
      put(i++, { svg: upgradeIcon(key), hk: u.hk, name: u.name + (u.levels > 1 ? ` (Level ${lvl + 1})` : ''), cost, time: u.time, desc: u.desc, req, dis: !!req || !w.canAfford(this.pid, cost), act: () => this.cmd({ type: 'research', ids: allIds, key }) });
    }
    i = Math.max(i, 10);
    for (const ab of def.abil || []) {
      const A = ABILITIES[ab]; if (!A) continue;
      const av = abilityAvailable(w, e, ab);
      put(i++, { svg: icon(A.icon || ab), hk: A.hk, name: A.name, desc: A.desc, cost: A.energy ? { en: A.energy } : null, req: av.ok ? null : av.why, dis: !av.ok, active: this.mode?.ab === ab, act: () => this.useAbility(ab, this.ownSel().filter(x => x.def.abil?.includes(ab))) });
    }
    if (produce.length || def.larva) put(13, { svg: icon('rally'), hk: 'Y', name: 'Set Rally Point', desc: 'Newly produced units move here. Target a mineral field to auto-gather.', act: () => this.setTarget('rally') });
    return slots;
  }

  setTarget(kind, ab) { this.mode = { type: 'target', kind, ab }; }
  useAbility(ab, casters) {
    const A = ABILITIES[ab];
    if (A.target === 'passive') return;
    const ids = casters.map(c => c.id);
    if (A.target === 'point' || A.target === 'unit') { this.setTarget('ability', ab); return; }
    this.cmd({ type: 'ability', ab, ids });
    this.audio.ui('command');
  }

  // Execute a pending targeting/placement action at the cursor.
  applyMode(mx, my, shift) {
    const m = this.mode; if (!m) return;
    const w = this.world;
    if (m.type === 'place') {
      const p = this.placement; if (!p) return;
      if (!p.ok) { this.hud.message(p.why || 'Cannot build there', 'warn'); this.audio.ui('error'); return; }
      const workers = this.ownSel().filter(e => e.def.worker);
      this.cmd({ type: 'build', ids: workers.map(e => e.id), key: m.key, cx: p.cx, cz: p.cz, queue: shift });
      this.audio.ui('build');
      if (!shift) { this.mode = null; this.menu = null; }
      return;
    }
    const g = this.r.screenToGround(mx, my);
    const t = this.r.pick(mx, my);
    const ids = this.ownSel().map(e => e.id);
    switch (m.kind) {
      case 'move': this.cmd({ type: 'move', ids, x: g.x, z: g.z, targetId: t && t.cat === 'unit' ? t.id : 0, queue: shift }); this.r.marker(g.x, g.z, 'move'); this.audio.ui('command'); break;
      case 'attack': this.cmd({ type: 'attack', ids, x: g.x, z: g.z, targetId: t && t.cat !== 'resource' && t.owner !== this.pid ? t.id : 0, queue: shift }); this.r.marker(g.x, g.z, 'attack'); this.audio.ui('attack'); break;
      case 'patrol': this.cmd({ type: 'patrol', ids, x: g.x, z: g.z, queue: shift }); this.r.marker(g.x, g.z, 'move'); this.audio.ui('command'); break;
      case 'gather': if (t && (t.cat === 'resource' || t.def.extractor)) { this.cmd({ type: 'gather', ids, targetId: t.id, queue: shift }); this.r.marker(t.x, t.z, 'gather'); this.audio.ui('command'); } else { this.hud.message('Must target a resource', 'warn'); this.audio.ui('error'); return; } break;
      case 'repair': if (t && t.owner === this.pid && t.hp < t.maxHp) { this.cmd({ type: 'repair', ids, targetId: t.id, queue: shift }); this.audio.ui('command'); } else { this.hud.message('Must target a damaged mechanical unit or structure', 'warn'); this.audio.ui('error'); return; } break;
      case 'rally': this.cmd({ type: 'rally', ids, x: g.x, z: g.z, targetId: t && t.cat === 'resource' ? t.id : 0 }); this.r.marker(g.x, g.z, 'rally'); this.audio.ui('command'); break;
      case 'ability': {
        const A = ABILITIES[m.ab];
        if (A.target === 'unit' && !t) { this.hud.message('Must target a unit', 'warn'); this.audio.ui('error'); return; }
        const casters = this.ownSel().filter(e => e.def.abil?.includes(m.ab)).map(e => e.id);
        this.cmd({ type: 'ability', ab: m.ab, ids: casters, x: t && A.target === 'unit' ? t.x : g.x, z: t && A.target === 'unit' ? t.z : g.z, targetId: t ? t.id : 0, queue: shift });
        this.audio.ui('command');
        break;
      }
    }
    if (!shift) this.mode = null;
  }

  updateModePreview() {
    const m = this.mode;
    if (!m || m.type !== 'place' || !this.mouse.in || this.hud.overUI) { this.r.setPlacement(null); this.placement = null; }
    if (!m) { this.r.setTargetCircle(0, 0, null); return; }
    const g = this.r.screenToGround(this.mouse.x, this.mouse.y);
    if (m.type === 'place') {
      if (!this.mouse.in || this.hud.overUI) return;
      const def = m.def, s = def.size;
      let cx = Math.round(g.x - s / 2), cz = Math.round(g.z - s / 2);
      if (def.extractor) {
        let best = null, bd = 4;
        for (const r of this.world.ents) if (r.cat === 'resource' && r.key === 'geyser' && !r.dead) { const d = Math.hypot(r.x - g.x, r.z - g.z); if (d < bd) { bd = d; best = r; } }
        if (best) { cx = best.cx; cz = best.cz; }
      }
      const chk = Build.canPlace(this.world, this.pid, m.key, cx, cz);
      const afford = this.world.canAfford(this.pid, def.cost);
      this.placement = { cx, cz, ok: chk.ok, why: chk.why, bad: chk.bad };
      this.r.setPlacement({ defId: def.id, teamHex: this.P.color.hex, cx, cz, size: s, ok: chk.ok && afford, bad: chk.bad, power: def.needsPower || def.power });
      this.r.setTargetCircle(0, 0, null);
    } else if (m.kind === 'ability') {
      const A = ABILITIES[m.ab];
      this.r.setTargetCircle(g.x, g.z, A.radius || (m.ab === 'nuke' ? 8 : 0.8), m.ab === 'nuke' ? 0xff3020 : 0x52e2ff);
    } else this.r.setTargetCircle(g.x, g.z, 0.8, m.kind === 'attack' ? 0xff4020 : 0x40ff60);
  }

  // ------------------------------------------------------------ input
  bindInput() {
    this.bound = true;
    const cv = this.r.canvas;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('mousemove', e => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.in = true;
      if (this.rdown && !this.pan && Math.hypot(e.clientX - this.rdown.x, e.clientY - this.rdown.y) > 7) { this.pan = { x: e.clientX, y: e.clientY }; this.rdown.panned = true; this.follow = false; }
      if (this.pan) { const k = this.r.cam.dist / 600; this.r.cam.x -= (e.clientX - this.pan.x) * k; this.r.cam.z -= (e.clientY - this.pan.y) * k; this.pan = { x: e.clientX, y: e.clientY }; }
      if (this.drag) { this.drag.x1 = e.clientX; this.drag.y1 = e.clientY; this.hud.selBox(this.drag); }
    });
    document.addEventListener('mouseleave', () => { this.mouse.in = false; });
    cv.addEventListener('mousedown', e => {
      if (!this.world || !this.running) return;
      this.audio.init();
      if (e.button === 1) { e.preventDefault(); this.pan = { x: e.clientX, y: e.clientY }; this.follow = false; return; }
      if (e.button === 2) {
        if (this.mode) { this.mode = null; this.r.setPlacement(null); return; }
        // right button: a click issues a smart command on release, a drag pans the camera
        this.rdown = { x: e.clientX, y: e.clientY, shift: e.shiftKey, panned: false };
        return;
      }
      if (e.button === 0) {
        if (this.mode) { this.applyMode(e.clientX, e.clientY, e.shiftKey); return; }
        this.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey };
      }
    });
    window.addEventListener('mouseup', e => {
      if (e.button === 1) this.pan = null;
      if (e.button === 2 && this.rdown) {
        const d = this.rdown; this.rdown = null; this.pan = null;
        if (!d.panned && this.world && !this.spectating && !this.hud.overUI) {
          const g = this.r.screenToGround(d.x, d.y), t = this.r.pick(d.x, d.y);
          this.smart(g.x, g.z, t, d.shift);
        }
      }
      if (e.button === 0 && this.drag) {
        const d = this.drag; this.drag = null; this.hud.selBox(null);
        if (!this.world) return;
        if (Math.abs(d.x1 - d.x0) < 5 && Math.abs(d.y1 - d.y0) < 5) {
          const t = this.r.pick(d.x0, d.y0);
          const now = performance.now();
          // Easy controls: with own units selected, left-clicking ground moves and clicking an enemy attacks.
          const units = this.ownSel().filter(x => x.cat === 'unit');
          const easy = this.settings.easy !== false && units.length && !d.ctrl && !this.spectating;
          if (easy && (!t || (t.owner >= 0 && t.owner !== this.pid && this.world.isEnemy(this.pid, t.owner)) || (t.cat === 'resource' && units.some(u => u.def.worker)))) {
            const g = this.r.screenToGround(d.x0, d.y0);
            this.smart(g.x, g.z, t, d.shift);
            return;
          }
          if (t) {
            const dbl = this.lastClick && now - this.lastClick.t < 350 && this.lastClick.id === t.id;
            if (dbl || d.ctrl) this.selectSameType(t, d.shift);
            else if (d.shift && this.sel.includes(t.id)) this.sel = this.sel.filter(id => id !== t.id);
            else this.select([t], d.shift && t.owner === this.pid);
            this.lastClick = { t: now, id: t.id };
          } else if (!d.shift) this.sel = [];
        } else this.boxSelect(this.r.inRect(d.x0, d.y0, d.x1, d.y1), d.shift);
      }
    });
    cv.addEventListener('wheel', e => {
      e.preventDefault(); const c = this.r.cam;
      const nd = Math.max(16, Math.min(95, c.tdist * (e.deltaY > 0 ? 1.12 : 0.89)));
      // zoom toward the point under the cursor
      if (nd < c.tdist && this.world) { const g = this.r.screenToGround(e.clientX, e.clientY); const f = (1 - nd / c.tdist) * 0.9; c.x += (g.x - c.x) * f; c.z += (g.z - c.z) * f; }
      c.tdist = nd;
    }, { passive: false });
    window.addEventListener('keydown', e => this.onKey(e));
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('resize', () => this.r.resize());
  }

  onKey(e) {
    if (!this.world || !this.running) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    this.keys.add(e.code);
    const k = e.key;
    if (['F1', 'F2', 'F3', 'F9', 'F10', 'Tab'].includes(k) || (e.ctrlKey && /^Digit/.test(e.code))) e.preventDefault();
    if (k === 'Escape') {
      if (this.hud.closeOverlays()) return;
      if (this.mode) { this.mode = null; return; }
      if (this.menu) { this.menu = null; return; }
      const slot = this.commandCard()[14]; if (slot && slot.hk === 'Escape' && !slot.dis) { slot.act(); return; }
      if (this.sel.length) { this.sel = []; this.follow = false; return; }
      this.hud.togglePause(); return;
    }
    if (k === 'F10' || k === 'Pause') { this.hud.togglePause(); return; }
    if (this.hud.modalOpen()) return;
    // control groups
    const dm = /^Digit(\d)$/.exec(e.code);
    if (dm) {
      const n = Number(dm[1]);
      if (e.ctrlKey || e.metaKey) { this.groups[n] = this.ownSel().map(x => x.id); this.hud.message(`Control group ${n} set`, 'info', 1.2); return; }
      if (e.shiftKey) { for (const x of this.ownSel()) if (!this.groups[n].includes(x.id)) this.groups[n].push(x.id); return; }
      const g = this.groups[n].map(id => this.world.get(id)).filter(Boolean);
      this.groups[n] = g.map(x => x.id);
      if (!g.length) return;
      const now = performance.now();
      if (this.lastGroupKey.k === n && now - this.lastGroupKey.t < 400) { const cx = g.reduce((s, x) => s + x.x, 0) / g.length, cz = g.reduce((s, x) => s + x.z, 0) / g.length; this.centerOn(cx, cz); }
      this.lastGroupKey = { k: n, t: now };
      this.select(g, false);
      return;
    }
    if (k === 'Tab') { const n = this.subTypes().length; if (n) this.sub = (this.sub + (e.shiftKey ? n - 1 : 1)) % n; this.menu = null; return; }
    if (k === 'F1') { this.selectIdleWorker(); return; }
    if (k === 'F2') { this.select(this.world.ents.filter(x => x.owner === this.pid && x.cat === 'unit' && !x.def.worker && !x.cocoon && x.key !== 'vesicle' && x.key !== 'broodling'), false); return; }
    if (k === 'F3') { this.hud.toggleTech(); return; }
    if (k === 'F9') { this.hud.toggleHelp(); return; }
    if (k === ' ' && this.lastAlert) { this.centerOn(this.lastAlert.x, this.lastAlert.z); return; }
    if (k === 'Backspace') { e.preventDefault(); const hqs = this.world.ents.filter(x => x.owner === this.pid && x.def.hq); if (hqs.length) { this.hqCycle = ((this.hqCycle || 0) + 1) % hqs.length; const h = hqs[this.hqCycle]; this.centerOn(h.x, h.z); this.select([h]); } return; }
    if (k === '+' || k === '=') { this.speed = Math.min(3, +(this.speed + 0.25).toFixed(2)); return; }
    if (k === '-' || k === '_') { this.speed = Math.max(0.5, +(this.speed - 0.25).toFixed(2)); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k.startsWith('Arrow')) return;
    // command card hotkeys
    const up = k.length === 1 ? k.toUpperCase() : k;
    const card = this.commandCard();
    const b = card.find(s => s && s.hk && s.hk.toUpperCase() === up);
    if (b) {
      if (b.dis && b.req) { this.hud.message(b.req, 'warn'); this.audio.ui('error'); return; }
      if (b.dis && b.cost && !this.world.canAfford(this.pid, b.cost)) { this.hud.message(this.world.missing(this.pid, b.cost) || 'Not enough resources', 'warn'); this.audio.ui('error'); return; }
      if (!b.dis || b.cost) b.act();
      return;
    }
    if (up === 'F') this.toggleFollow();
  }
  pressButton(b) {
    if (!b) return;
    this.audio.ui('click');
    if (b.dis && b.req) { this.hud.message(b.req, 'warn'); this.audio.ui('error'); return; }
    if (b.dis && b.cost && !this.world.canAfford(this.pid, b.cost)) { this.hud.message(this.world.missing(this.pid, b.cost) || 'Not enough resources', 'warn'); this.audio.ui('error'); return; }
    if (b.dis) return;
    b.act();
  }
  selectIdleWorker() {
    const idle = this.idleWorkers(); if (!idle.length) return;
    this.idleI = ((this.idleI || 0) + 1) % idle.length;
    const u = idle[this.idleI]; this.select([u]); this.centerOn(u.x, u.z);
  }
  idleWorkers() { return this.world.ents.filter(x => x.owner === this.pid && x.def.worker && !x.orders.length && !x.dead && !x.hidden); }

  updateCameraInput(dt) {
    const c = this.r.cam, sp = (this.settings.scroll || 1) * c.dist * 1.3 * dt;
    let dx = 0, dz = 0;
    if (this.keys.has('ArrowLeft')) dx -= 1; if (this.keys.has('ArrowRight')) dx += 1;
    if (this.keys.has('ArrowUp')) dz -= 1; if (this.keys.has('ArrowDown')) dz += 1;
    if (this.settings.edge && this.mouse.in && !this.pan && !this.hud.modalOpen()) {
      const m = 6, W = window.innerWidth, H = window.innerHeight;
      if (this.mouse.x <= m) dx -= 1; if (this.mouse.x >= W - m) dx += 1;
      if (this.mouse.y <= m) dz -= 1; if (this.mouse.y >= H - m) dz += 1;
    }
    if (dx || dz) this.follow = false;
    c.x += dx * sp; c.z += dz * sp;
  }
}
