// Strategic RTS AI. Plays through the same command API as the human, sees only what its
// fog of war reveals, and runs layered managers: economy, supply, tech/build plan,
// expansion, research, adaptive army composition, scouting, defense, attack waves with
// weakness targeting, retreat logic and per-faction ability micro.
import { FACTIONS, getDef, upgradeCost, ABILITIES } from '../data/index.js';
import { dist, distToRect } from './util.js';
import { canPlace, powered, trainable } from './construction.js';
import { abilityAvailable } from './abilities.js';
import { weaponsOf } from './units.js';

export const DIFFICULTY = {
  easy: { name: 'Easy', think: 2.0, workers: 28, attack: 26, ratio: 0.8, micro: 0, scout: false, income: 0.75, bases: 2, firstAttack: 420, expandAt: 330, defenses: 0, research: 0.4 },
  normal: { name: 'Normal', think: 1.0, workers: 48, attack: 40, ratio: 1.1, micro: 1, scout: true, income: 1.0, bases: 3, firstAttack: 330, expandAt: 210, defenses: 1, research: 0.8 },
  hard: { name: 'Hard', think: 0.6, workers: 62, attack: 55, ratio: 1.25, micro: 2, scout: true, income: 1.0, bases: 4, firstAttack: 300, expandAt: 150, defenses: 2, research: 1 },
  nightmare: { name: 'Nightmare', think: 0.35, workers: 72, attack: 60, ratio: 1.15, micro: 2, scout: true, income: 1.3, bases: 5, firstAttack: 260, expandAt: 120, defenses: 2, research: 1, harass: true },
};

const PLANS = {
  dominion: [
    { k: 'supply_depot', n: 1, w: 10 }, { k: 'barracks', n: 1, w: 12 }, { k: 'refinery', n: 1, w: 13 },
    { k: '$expand', n: 2 }, { k: 'engineering_bay', n: 1, t: 200 }, { k: 'war_factory', n: 1, t: 220 }, { k: 'refinery', n: 2, t: 220 },
    { k: 'barracks', n: 2, t: 260 }, { k: 'armory', n: 1, t: 380 }, { k: 'refinery', n: 3, t: 420 }, { k: 'aerodrome', n: 1, t: 440 },
    { k: '$expand', n: 3, t: 520 }, { k: 'barracks', n: 3, t: 500 }, { k: 'war_factory', n: 2, t: 560 }, { k: 'refinery', n: 4, t: 560 },
    { k: 'fusion_core', n: 1, t: 660 }, { k: 'nuclear_silo', n: 1, t: 720, diff: 2 }, { k: 'aerodrome', n: 2, t: 760 }, { k: '$expand', n: 4, t: 800 },
  ],
  veyr: [
    { k: 'spawning_pit', n: 1, w: 12 }, { k: 'extractor', n: 1, w: 13 }, { k: '$expand', n: 2 }, { k: 'evolution_chamber', n: 1, t: 220 },
    { k: 'spitter_den', n: 1, t: 240 }, { k: 'extractor', n: 2, t: 240 }, { k: 'extractor', n: 3, t: 330 }, { k: 'crusher_warren', n: 1, t: 360 },
    { k: '$expand', n: 3, t: 400 }, { k: 'spire', n: 1, t: 420 }, { k: 'plague_pit', n: 1, t: 480 }, { k: 'extractor', n: 4, t: 480 },
    { k: 'lurker_pit', n: 1, t: 520 }, { k: 'evolution_chamber', n: 2, t: 520 }, { k: 'mutation_cradle', n: 1, t: 640 }, { k: '$expand', n: 4, t: 700 }, { k: 'extractor', n: 6, t: 700 },
  ],
  astral: [
    { k: 'conduit', n: 1, w: 10 }, { k: 'gateway', n: 1, w: 12 }, { k: 'assimilator', n: 1, w: 13 }, { k: 'resonance_core', n: 1, w: 15 },
    { k: '$expand', n: 2 }, { k: 'assimilator', n: 2, t: 200 }, { k: 'gateway', n: 2, t: 230 }, { k: 'forge', n: 1, t: 260 },
    { k: 'construct_foundry', n: 1, t: 300 }, { k: 'gateway', n: 3, t: 360 }, { k: 'assimilator', n: 3, t: 380 }, { k: 'psionic_archive', n: 1, t: 420 },
    { k: 'celestial_gate', n: 1, t: 440 }, { k: '$expand', n: 3, t: 480 }, { k: 'assimilator', n: 4, t: 520 }, { k: 'gateway', n: 5, t: 560 },
    { k: 'astral_beacon', n: 1, t: 640 }, { k: 'celestial_gate', n: 2, t: 700 }, { k: '$expand', n: 4, t: 760 },
  ],
};

const RESEARCH = {
  dominion: ['dom_stim', 'dom_inf_weapons', 'dom_combat_shields', 'dom_inf_armor', 'dom_veh_weapons', 'dom_siege_tech', 'dom_veh_armor', 'dom_igniters', 'dom_hisec', 'dom_ship_weapons', 'dom_cloak', 'dom_servos', 'dom_sunfire'],
  veyr: ['veyr_metabolic', 'veyr_missile', 'veyr_melee', 'veyr_carapace', 'veyr_burrow', 'veyr_grooved', 'veyr_chitin', 'veyr_flyer_attacks', 'veyr_vesicle_speed', 'veyr_flyer_carapace', 'veyr_adrenal', 'veyr_behemoth_armor'],
  astral: ['ast_warp', 'ast_ground_weapons', 'ast_blink', 'ast_dash', 'ast_ground_armor', 'ast_shields', 'ast_tempest', 'ast_lance', 'ast_air_weapons', 'ast_air_armor', 'ast_flux'],
};

// Base desirability of each unit; modified by enemy composition.
const ROSTER = {
  dominion: { trooper: 3, breacher: 2, medic: 0.8, spectre: 0.4, hellrunner: 1.2, bastion: 1.6, warhound: 1, juggernaut: 1.2, valkyr: 0.8, raptor: 1, dreadnought: 1.5 },
  veyr: { swarmling: 2.5, spitter: 3, crusher: 1.6, plaguebearer: 0.4, wyvern: 1.2, devourer: 0.6, behemoth: 1.5, matriarch: 0.3 },
  astral: { blademaster: 2, phase_strider: 3, warden: 0.6, psion: 0.5, aegis_walker: 1.6, lancer: 1.2, lightwing: 0.8, prism_ray: 1, sovereign: 1.2, seer: 0.2, oracle: 0.6 },
};
const MORPHS = { veyr: [['swarmling', 'morph_bloater', 0.12], ['spitter', 'morph_lurker', 0.15], ['devourer', 'morph_leviathan', 0.5]] };

const value = d => (d.cost?.m || 0) + (d.cost?.p || 0) * 1.4 + (d.cost?.e || 0) * 2;

export class AIPlayer {
  constructor(w, p, diff) {
    this.w = w; this.p = p; this.pid = p.id;
    this.d = DIFFICULTY[diff] || DIFFICULTY.normal;
    this.diffKey = diff;
    p.incomeMult = this.d.income;
    this.F = FACTIONS[p.faction];
    this.next = 1 + p.id * 0.13;
    this.known = new Map();        // enemy structures seen: id -> {x,z,key,owner,def}
    this.enemyUnits = new Map();   // id -> {key, def, x, z, t}
    this.state = 'build';
    this.attacks = 0; this.retreatUntil = 0;
    this.target = null; this.gather = null;
    this.scoutId = 0; this.scouted = new Set();
    this.lastBuildAttempt = {};
    this.pendingBuild = null;
  }

  update(dt) {
    if (!this.p.alive) return;
    if (this.w.time < this.next) return;
    this.next = this.w.time + this.d.think;
    try { this.think(); } catch (err) { if (!this._err) { console.error('AI error', err); this._err = true; } }
  }

  cmd(c) { this.w.command(this.pid, c); }

  // ------------------------------------------------------------------ main
  think() {
    const w = this.w, P = this.p;
    this.collect();
    this.memory();
    this.economy();
    this.reserve = null;
    this.supplyManager();
    this.buildPlan();
    this.defenses();
    this.research();
    this.produce();
    this.military();
    this.scout();
    if (this.d.micro) this.micro();
  }

  collect() {
    const w = this.w, pid = this.pid;
    const my = this.my = { units: [], buildings: [], workers: [], army: [], hqs: [], byKey: {}, eggs: 0, building: {} };
    for (const e of w.ents) {
      if (e.dead || e.owner !== pid) continue;
      if (e.cat === 'unit') {
        my.units.push(e);
        if (e.cocoon) { my.eggs++; const k = getDef(e.cocoon.into)?.key; if (k) my.building[k] = (my.building[k] || 0) + 1; continue; }
        if (e.def.worker) my.workers.push(e);
        else if (e.key !== 'vesicle' && e.key !== 'broodling' && e.def.weapons.length + e.def.abil.length > 0) my.army.push(e);
        my.byKey[e.key] = (my.byKey[e.key] || 0) + 1;
      } else if (e.cat === 'building') {
        my.buildings.push(e);
        my.byKey[e.key] = (my.byKey[e.key] || 0) + 1;
        if (e.def.hq) my.hqs.push(e);
        if (e.queue) for (const q of e.queue) if (q.kind === 'unit') my.building[q.key] = (my.building[q.key] || 0) + 1;
      }
    }
    // pending build orders count as owned
    for (const u of my.workers) { const o = u.orders[0]; if (o && o.type === 'build') { my.byKey[o.key] = (my.byKey[o.key] || 0) + 1; my.pendingBuild = true; } }
    my.armyValue = my.army.reduce((s, u) => s + value(u.def), 0);
    my.armySupply = my.army.reduce((s, u) => s + (u.def.supply || 0), 0);
    const main = my.hqs[0] || my.buildings[0];
    this.home = main ? { x: main.x, z: main.z } : this.home || this.p.start;
  }

  memory() {
    const w = this.w, team = this.p.team;
    for (const [id, k] of this.known) {
      const e = w.byId.get(id);
      if (!e || e.dead) {
        // drop memory if we can see the spot and the structure is gone
        if (w.fog[team].visible(k.x, k.z)) this.known.delete(id);
      }
    }
    for (const e of w.ents) {
      if (e.dead || e.owner < 0 || !w.isEnemy(this.pid, e.owner)) continue;
      if (!w.visibleTo(team, e)) continue;
      if (e.cat === 'building') this.known.set(e.id, { x: e.x, z: e.z, key: e.key, owner: e.owner, def: e.def, hq: !!e.def.hq, armed: e.def.weapons.length > 0 });
      else if (e.cat === 'unit') this.enemyUnits.set(e.id, { key: e.key, def: e.def, x: e.x, z: e.z, t: w.time, air: e.air, cloak: !!(e.def.cloaked || e.cloakOn || e.burrowed) });
    }
    for (const [id, u] of this.enemyUnits) if (w.time - u.t > 150 || (w.byId.get(id)?.dead ?? true) && w.time - u.t > 5) this.enemyUnits.delete(id);
  }

  enemyProfile() {
    let tot = 0, air = 0, armored = 0, light = 0, cloak = 0, val = 0;
    for (const u of this.enemyUnits.values()) {
      if (u.def.worker) continue;
      const s = u.def.supply || 1; tot += s;
      if (u.air) air += s;
      if (u.def.attrs.includes('armored')) armored += s;
      if (u.def.attrs.includes('light')) light += s;
      if (u.cloak) cloak++;
      val += value(u.def);
    }
    return { tot, air: tot ? air / tot : 0, armored: tot ? armored / tot : 0, light: tot ? light / tot : 0, cloak, val };
  }

  // ------------------------------------------------------------------ economy
  economy() {
    const w = this.w, my = this.my, P = this.p;
    const hqs = my.hqs.filter(h => h.built);
    if (!hqs.length) return;
    // saturation per base
    const minerals = w.ents.filter(r => !r.dead && r.cat === 'resource' && r.key !== 'geyser');
    const baseInfo = hqs.map(h => ({ h, mins: minerals.filter(r => dist(r.x, r.z, h.x, h.z) < 13 && (r.key === 'mineral' || P.faction)), workers: 0, ex: [] }));
    const extractors = my.buildings.filter(b => b.def.extractor && b.built && !b.depleted);
    const exCount = new Map(extractors.map(x => [x.id, 0]));
    const idle = [];
    for (const u of my.workers) {
      const o = u.orders[0];
      if (!o) { idle.push(u); continue; }
      if (o.type === 'gather') {
        const t = w.get(o.target);
        if (t && exCount.has(t.id)) exCount.set(t.id, exCount.get(t.id) + 1);
        else if (t) { const bi = baseInfo.find(b => dist(b.h.x, b.h.z, t.x, t.z) < 14); if (bi) bi.workers++; }
      }
    }
    // fill extractors (3 each) — prioritise once some mineral workers exist
    for (const x of extractors) {
      let need = 3 - exCount.get(x.id);
      if (my.workers.length < 14 && this.F.id !== 'veyr') need = Math.min(need, 2);
      while (need-- > 0) {
        const cand = idle.pop() || this.pickMineralWorker(x);
        if (!cand) break;
        this.cmd({ type: 'gather', ids: [cand.id], targetId: x.id });
      }
    }
    // idle workers -> least saturated base
    for (const u of idle) {
      baseInfo.sort((a, b) => a.workers / Math.max(1, a.mins.length) - b.workers / Math.max(1, b.mins.length));
      const bi = baseInfo.find(b => b.mins.length);
      if (!bi) break;
      const m = bi.mins[Math.floor(this.w.rng() * bi.mins.length)];
      this.cmd({ type: 'gather', ids: [u.id], targetId: m.id }); bi.workers++;
    }
    // transfer oversaturated workers
    if (baseInfo.length > 1) {
      const over = baseInfo.find(b => b.workers > b.mins.length * 2 + 1);
      const under = baseInfo.find(b => b.mins.length && b.workers < b.mins.length * 2 - 2);
      if (over && under) {
        const movers = my.workers.filter(u => { const o = u.orders[0]; const t = o && o.type === 'gather' && w.get(o.target); return t && t.cat === 'resource' && dist(t.x, t.z, over.h.x, over.h.z) < 14; }).slice(0, 4);
        if (movers.length) this.cmd({ type: 'gather', ids: movers.map(u => u.id), targetId: under.mins[0].id });
      }
    }
    this.mineralSlots = baseInfo.reduce((s, b) => s + b.mins.length * 2, 0) + extractors.length * 3;
    // workers
    const target = Math.min(this.d.workers, this.mineralSlots + 4);
    const cur = my.workers.length + (my.building[this.F.worker] || 0);
    if (cur < target && !this.underAttackHome) {
      if (this.F.id === 'veyr') { if (P.supply + 1 <= P.cap) this.trainLarva(this.F.worker, Math.min(2, target - cur)); }
      else for (const h of hqs) if (h.queue.length < 1 && P.res.m >= 50 && P.supply + 1 <= P.cap) this.cmd({ type: 'train', ids: [h.id], key: this.F.worker });
    }
  }

  pickMineralWorker(near) {
    let best = null, bd = 20;
    for (const u of this.my.workers) {
      const o = u.orders[0];
      if (!o || o.type !== 'gather' || u.carry) continue;
      const t = this.w.get(o.target); if (!t || t.cat !== 'resource') continue;
      const d = dist(u.x, u.z, near.x, near.z); if (d < bd) { bd = d; best = u; }
    }
    if (best) best._picked = true;
    return best;
  }

  trainLarva(key, count = 1) {
    const hives = this.my.hqs.filter(h => h.built && h.larva > 0);
    for (let i = 0; i < count && hives.length; i++) {
      this.cmd({ type: 'train', ids: hives.map(h => h.id), key });
    }
  }

  // ------------------------------------------------------------------ supply
  supplyManager() {
    const P = this.p, my = this.my;
    if (P.cap >= 200) return;
    const prodCount = my.buildings.filter(b => b.def.produce && b.built).length + (this.F.id === 'veyr' ? my.hqs.length * 2 : 0);
    const margin = 2 + prodCount * 2 + (P.cap > 60 ? 4 : 0);
    if (P.cap - P.supply > margin) return;
    const sk = this.F.supply;
    if (this.F.id === 'veyr') {
      const inProgress = my.building.vesicle || 0;
      const needed = Math.ceil((margin - (P.cap - P.supply)) / 8);
      if (inProgress < Math.max(1, needed) && P.res.m >= 100) this.trainLarva('vesicle', 1);
      return;
    }
    const inProgress = my.buildings.filter(b => b.key === sk && !b.built).length + my.workers.filter(u => u.orders[0]?.type === 'build' && u.orders[0].key === sk).length;
    const needed = Math.max(1, Math.ceil((margin - (P.cap - P.supply)) / 8));
    if (inProgress >= needed) return;
    if (P.res.m < 100) { this.reserve = { m: 100 }; return; }
    this.tryBuild(sk);
  }

  // ------------------------------------------------------------------ building plan & expansion
  buildPlan() {
    const w = this.w, my = this.my, P = this.p;
    // Dominion: resume abandoned constructions
    if (this.F.build === 'stay') for (const b of my.buildings) {
      if (b.built || w.time - (b.buildActive || b.born) < 3) continue;
      const u = this.builder(b.x, b.z);
      if (u) { this.cmd({ type: 'smart', ids: [u.id], targetId: b.id, x: b.x, z: b.z }); break; }
    }
    if (my.pendingBuild && my.workers.filter(u => u.orders[0]?.type === 'build').length >= 2) return;
    const t = w.time;
    for (const s of (this.F.ai?.plan || PLANS[this.F.id])) {
      if (s.diff && (this.d.micro || 0) < s.diff) continue;
      if (s.t && t < s.t * (this.diffKey === 'easy' ? 1.4 : 1)) continue;
      if (s.w && my.workers.length < s.w) continue;
      if (s.k === '$expand') {
        const bases = my.hqs.length;
        if (bases >= s.n || bases >= this.d.bases) continue;
        if (t < this.d.expandAt + (s.n - 2) * 150) continue;
        if (this.underAttackHome) continue;
        if (P.res.m < 300) { this.reserve = { m: 400 }; return; }
        if (this.expand()) return;
        continue;
      }
      const have = my.byKey[s.k] || 0;
      if (have >= s.n) continue;
      const def = this.F.buildings[s.k];
      if (!w.meetsReq(this.pid, def.req)) continue;
      if (def.extractor && !this.freeGeyser()) continue;
      if (!w.canAfford(this.pid, def.cost)) { this.reserve = def.cost; return; }
      this.tryBuild(s.k);
      return;
    }
    // macro: spend floating resources on extra production
    if (P.res.m > 550 && t > 240 && !this.underAttackHome) {
      const extra = this.F.ai?.extra || { dominion: [['barracks', 5], ['war_factory', 3], ['aerodrome', 2]], veyr: [['hive', my.hqs.length + 1]], astral: [['gateway', 8], ['construct_foundry', 2], ['celestial_gate', 3]] }[this.F.id];
      for (const [k, max] of extra) {
        const def = this.F.buildings[k];
        if ((my.byKey[k] || 0) >= max || !w.meetsReq(this.pid, def.req) || !w.canAfford(this.pid, def.cost)) continue;
        if (k === 'hive') { const spot = this.findSpot('spawning_pit'); if (spot) { const u = this.builder(spot.cx, spot.cz); if (u && this.lastBuildAttempt.hive === undefined || w.time - (this.lastBuildAttempt.hive || 0) > 30) { this.lastBuildAttempt.hive = w.time; const s2 = this.findSpotHQ(); if (s2 && u) this.cmd({ type: 'build', ids: [u.id], key: 'hive', cx: s2.cx, cz: s2.cz }); } } break; }
        this.tryBuild(k); break;
      }
    }
  }

  findSpotHQ() {
    const w = this.w, h = this.my.hqs[0]; if (!h) return null;
    for (let r = 8; r < 20; r++) for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2; const x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r;
      const cx = Math.round(x - 2.5), cz = Math.round(z - 2.5);
      if (this.clearRing(cx, cz, 5) && canPlace(w, this.pid, 'hive', cx, cz).ok) return { cx, cz };
    }
    return null;
  }

  freeGeyser() {
    const w = this.w;
    for (const h of this.my.hqs) {
      if (!h.built) continue;
      for (const r of w.ents) if (!r.dead && r.cat === 'resource' && r.key === 'geyser' && !r.extractor && r.amount > 0 && dist(r.x, r.z, h.x, h.z) < 14) return r;
    }
    return null;
  }

  builder(x, z) {
    let best = null, bd = Infinity;
    for (const u of this.my.workers) {
      const o = u.orders[0];
      if (o && (o.type === 'build' || o.type === 'construct')) continue;
      if (u.carry && o?.type === 'gather') continue;
      if (u.hidden || u.id === this.scoutId) continue;
      const d = dist(u.x, u.z, x, z);
      if (d < bd) { bd = d; best = u; }
    }
    if (!best) best = this.my.workers.find(u => !u.orders[0] || u.orders[0].type === 'gather');
    return best;
  }

  tryBuild(key, near) {
    const w = this.w;
    const def = this.F.buildings[key];
    if (!def) return false;
    if (this.lastBuildAttempt[key] && w.time - this.lastBuildAttempt[key] < 3) return false;
    this.lastBuildAttempt[key] = w.time;
    let spot = null;
    if (def.extractor) { const g = this.freeGeyser(); if (g) spot = { cx: g.cx, cz: g.cz }; }
    else spot = this.findSpot(key, near);
    if (!spot) return false;
    const u = this.builder(spot.cx + def.size / 2, spot.cz + def.size / 2);
    if (!u) return false;
    this.cmd({ type: 'build', ids: [u.id], key, cx: spot.cx, cz: spot.cz });
    return true;
  }

  findSpot(key, near) {
    const w = this.w, m = w.map, P = this.p;
    const def = this.F.buildings[key]; const s = def.size;
    const hqs = this.my.hqs.length ? this.my.hqs : this.my.buildings;
    if (!hqs.length) return null;
    let anchors;
    if (near) anchors = [near];
    else if (def.needsPower) anchors = this.my.buildings.filter(b => b.key === 'conduit' && b.built);
    else if (key === 'conduit' || def.weapons.length) anchors = hqs;
    else anchors = [hqs[0], ...hqs.slice(1)];
    if (!anchors.length) { if (def.needsPower) { this.tryBuild('conduit'); } return null; }
    const C = m.w / 2;
    for (const a of anchors) {
      // bias away from the mineral line
      const mins = w.ents.filter(r => !r.dead && r.cat === 'resource' && dist(r.x, r.z, a.x, a.z) < 13);
      let mx = 0, mz = 0; for (const r of mins) { mx += r.x; mz += r.z; }
      if (mins.length) { mx = mx / mins.length - a.x; mz = mz / mins.length - a.z; }
      const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const rMin = def.needsPower ? 1 : key === 'conduit' ? 5 : def.weapons.length ? 6 : 6;
      const rMax = def.needsPower ? 6 : 20;
      for (let r = rMin; r <= rMax; r += 1) {
        const steps = Math.max(8, Math.floor(r * 4));
        const off = (this.pid * 0.7 + r) % 1;
        for (let k = 0; k < steps; k++) {
          const ang = (k + off) / steps * Math.PI * 2;
          const x = a.x + Math.sin(ang) * r, z = a.z + Math.cos(ang) * r;
          // keep clear of the mineral line
          if (mins.length && (x - a.x) * mx + (z - a.z) * mz > 1.5 && dist(x, z, a.x, a.z) < 12) continue;
          if (mins.some(mm => dist(mm.x, mm.z, x, z) < 4.5)) continue;
          const cx = Math.round(x - s / 2), cz = Math.round(z - s / 2);
          if (!this.clearRing(cx, cz, s)) continue;
          if (canPlace(w, this.pid, key, cx, cz).ok) return { cx, cz };
        }
      }
    }
    return null;
  }

  // keep a walkable 1-cell ring around structures so bases don't wall themselves in
  clearRing(cx, cz, s) {
    const m = this.w.map;
    for (let z = cz - 1; z <= cz + s; z++) for (let x = cx - 1; x <= cx + s; x++) {
      if (z >= cz && z < cz + s && x >= cx && x < cx + s) continue;
      if (!m.inside(x, z)) return false;
      const i = m.idx(x, z);
      if (m.occ[i] || !m.walk[i]) return false;
    }
    return true;
  }

  expand() {
    const w = this.w, m = w.map;
    const home = this.home;
    const taken = (b) => w.ents.some(e => !e.dead && e.cat === 'building' && e.def.hq && dist(e.x, e.z, b.hx, b.hz) < 8);
    const threat = (b) => { let s = 0; for (const k of this.known.values()) if (dist(k.x, k.z, b.hx, b.hz) < 25) s += 30; return s; };
    const cands = m.bases.filter(b => !taken(b) && !(this.badBases && this.badBases.has(b) && w.time % 60 > 5) && w.ents.some(r => !r.dead && r.cat === 'resource' && r.key === 'mineral' && dist(r.x, r.z, b.hx, b.hz) < 13))
      .map(b => ({ b, score: dist(b.hx, b.hz, home.x, home.z) + threat(b) + (b.exotic ? -8 : 0) }))
      .sort((a, b) => a.score - b.score);
    if (!cands.length) return false;
    const b = cands[0].b;
    const cx = Math.round(b.hx - 2.5), cz = Math.round(b.hz - 2.5);
    const u = this.builder(b.hx, b.hz);
    if (!u) return false;
    if (this.lastExpand && w.time - this.lastExpand < 20) return true;
    // explore if unexplored: canPlace requires exploration -> send worker first
    if (!w.fog[this.p.team].explored(b.hx, b.hz)) { this.cmd({ type: 'move', ids: [u.id], x: b.hx, z: b.hz }); this.lastExpand = w.time - 12; return true; }
    const ok = canPlace(w, this.pid, this.F.hq, cx, cz);
    if (!ok.ok) { this.expandFail = ok.why; this.badBases = this.badBases || new Set(); this.badBases.add(b); return false; }
    this.lastExpand = w.time;
    this.cmd({ type: 'build', ids: [u.id], key: this.F.hq, cx, cz });
    return true;
  }

  defenses() {
    const w = this.w, my = this.my;
    if (!this.d.defenses || w.time < 360) return;
    const prof = this.enemyProfile();
    const keys = this.F.ai?.defense || (this.F.id === 'dominion' ? ['sentinel_turret'] : this.F.id === 'veyr' ? (prof.air > 0.25 ? ['spore_tower', 'spine_crawler'] : ['spine_crawler', 'spore_tower']) : ['prism_cannon']);
    for (const h of my.hqs) {
      if (!h.built) continue;
      for (const k of keys) {
        const def = this.F.buildings[k]; if (!w.meetsReq(this.pid, def.req)) continue;
        const near = my.buildings.filter(b => b.key === k && dist(b.x, b.z, h.x, h.z) < 14).length;
        if (near >= this.d.defenses) continue;
        if (P_res(this.p) < (def.cost.m || 0) + 150) return;
        if (def.needsPower && !powered(w, this.pid, h.x, h.z) && !my.buildings.some(b => b.key === 'conduit' && dist(b.x, b.z, h.x, h.z) < 9)) { this.tryBuild('conduit', h); return; }
        const anchor = def.needsPower ? (my.buildings.find(b => b.key === 'conduit' && b.built && dist(b.x, b.z, h.x, h.z) < 12) || h) : h;
        this.tryBuild(k, anchor);
        return;
      }
    }
  }

  // ------------------------------------------------------------------ research
  research() {
    const w = this.w, P = this.p;
    if (w.time < 180) return;
    if (this.w.rng() > this.d.research) return;
    for (const key of (this.F.ai?.research || RESEARCH[this.F.id])) {
      const u = this.F.upgrades[key];
      const lvl = P.upgrades[key] || 0;
      if (lvl >= u.levels || P.researching[key]) continue;
      if (!w.meetsReq(this.pid, u.req)) continue;
      const b = this.my.buildings.find(b => b.built && b.def.research?.includes(key) && b.queue.length === 0);
      if (!b) continue;
      const c = upgradeCost(u, lvl);
      if (!w.canAfford(this.pid, c)) continue;
      if (this.reserve && P.res.m - (c.m || 0) < (this.reserve.m || 0)) continue;
      if (this.my.armySupply < 6 && w.time < 420) continue;
      this.cmd({ type: 'research', ids: [b.id], key });
      return;
    }
  }

  // ------------------------------------------------------------------ production
  chooseUnit(pool) {
    const prof = this.enemyProfile();
    const R = this.F.ai?.roster || ROSTER[this.F.id];
    let tot = 0; const opts = [];
    for (const key of pool) {
      const d = this.F.units[key]; let s = R[key] || 0.3;
      if (!s) continue;
      const W = d.weapons;
      const aa = W.some(wp => wp.tg.includes('a')), ag = W.some(wp => wp.tg.includes('g'));
      if (prof.air > 0.25) s *= aa ? 1 + prof.air * 3 : 0.5;
      if (prof.air > 0.6 && !aa) s *= 0.3;
      if (W.some(wp => wp.b?.armored)) s *= 1 + prof.armored * 1.5;
      if (W.some(wp => wp.splash || wp.b?.light)) s *= 1 + prof.light * 1.2;
      if (!ag && prof.air < 0.15 && W.length) s *= 0.15;
      if (key === 'medic' && (this.my.byKey.medic || 0) * 6 > (this.my.byKey.trooper || 0) + (this.my.byKey.breacher || 0)) s *= 0.1;
      if ((key === 'seer' || key === 'spectre') && prof.cloak) s *= 4;
      if (key === 'seer' && (this.my.byKey.seer || 0) >= 2) s = 0;
      if (key === 'matriarch' && (this.my.byKey.matriarch || 0) >= this.my.hqs.length) s = 0;
      if (key === 'psion' && !this.p.upgrades.ast_tempest) s *= 0.2;
      if (key === 'warden' && (this.my.byKey.warden || 0) >= 2) s *= 0.2;
      if (d.healer && (this.my.byKey[key] || 0) >= 3) s *= 0.15;
      if (d.detector && !d.weapons.length) s = (this.my.byKey[key] || 0) >= 1 ? 0 : prof.cloak ? 3 : 0.05;
      if (d.cost.e && this.p.res.e < d.cost.e) s = 0;
      // later in the game prefer higher-tier units
      s *= 1 + Math.min(2, this.w.time / 600) * (value(d) / 250);
      if (s > 0) { opts.push([key, s]); tot += s; }
    }
    if (!opts.length) return null;
    let r = this.w.rng() * tot;
    for (const [k, s] of opts) { r -= s; if (r <= 0) return k; }
    return opts[0][0];
  }

  canSpend(cost) {
    const P = this.p;
    if (!this.w.canAfford(this.pid, cost)) return false;
    if (this.reserve) {
      if (P.res.m - (cost.m || 0) < (this.reserve.m || 0) * 0.9) return false;
      if (P.res.p - (cost.p || 0) < (this.reserve.p || 0) * 0.9) return false;
    }
    return true;
  }

  produce() {
    const w = this.w, P = this.p, my = this.my;
    if (P.supply >= P.cap) return;
    if (this.F.id === 'veyr') {
      // larva-based
      const pool = Object.keys(ROSTER.veyr).filter(k => this.F.units[k].larva && trainable(w, P, null, k).ok);
      let larva = my.hqs.reduce((s, h) => s + (h.built ? h.larva : 0), 0);
      let guard = 6;
      while (larva > 0 && guard-- > 0) {
        if (my.workers.length < Math.min(this.d.workers, (this.mineralSlots || 16) + 4) && my.workers.length < 16 + my.hqs.length * 6 && this.w.rng() < 0.5) break;
        const k = this.chooseUnit(pool); if (!k) break;
        const d = this.F.units[k];
        if (!this.canSpend(d.cost) || P.supply + (d.supply * (d.pair ? 2 : 1)) > P.cap) break;
        this.cmd({ type: 'train', ids: my.hqs.map(h => h.id), key: k }); larva--;
        P.supply += d.supply * (d.pair ? 2 : 1); // optimistic local accounting
      }
      // matriarch from hive queue
      if (trainable(w, P, null, 'matriarch').ok && (my.byKey.matriarch || 0) + (my.building.matriarch || 0) < Math.min(2, my.hqs.length) && this.canSpend({ m: 150 })) {
        const h = my.hqs.find(h => h.built && h.queue.length === 0); if (h) this.cmd({ type: 'train', ids: [h.id], key: 'matriarch' });
      }
      // morphs
      for (const [from, ab, chance] of MORPHS.veyr) {
        if (this.w.rng() > chance) continue;
        const u = my.army.find(e => e.key === from && !e.cocoon && (!this.atkIds || !this.atkIds.has(e.id)));
        if (!u) continue;
        const into = this.F.units[ABILITIES[ab].into];
        if (abilityAvailable(w, u, ab).ok && this.canSpend(into.cost)) this.cmd({ type: 'ability', ids: [u.id], ab });
      }
      return;
    }
    for (const b of my.buildings) {
      if (!b.built || !b.def.produce || b.def.hq && !b.def.produce.some(k => this.F.units[k]?.unique)) continue;
      if (b.queue.length >= (P.res.m > 500 ? 2 : 1) || b.unpowered) continue;
      let pool = b.def.produce.filter(k => k !== this.F.worker && k !== '$nuke' && trainable(w, P, b, k).ok);
      if (b.def.hq) pool = pool.filter(k => this.F.units[k].unique);
      if (!pool.length) continue;
      const k = this.chooseUnit(pool); if (!k) continue;
      const d = this.F.units[k];
      if (!this.canSpend(d.cost) || P.supply + d.supply > P.cap) continue;
      this.cmd({ type: 'train', ids: [b.id], key: k });
    }
    // nukes
    const silo = my.buildings.find(b => b.key === 'nuclear_silo' && b.built && !b.queue.length);
    if (silo && P.nukes < 1 && this.canSpend({ m: 100, p: 100, e: 25 })) this.cmd({ type: 'train', ids: [silo.id], key: '$nuke' });
  }

  // ------------------------------------------------------------------ military
  threatNearBase() {
    const w = this.w; const team = this.p.team;
    let best = null, bestV = 0;
    for (const e of w.ents) {
      if (e.dead || e.cat !== 'unit' || e.owner < 0 || !w.isEnemy(this.pid, e.owner)) continue;
      if (!w.visibleTo(team, e)) continue;
      let near = false;
      for (const b of this.my.buildings) if (dist(b.x, b.z, e.x, e.z) < 18) { near = true; break; }
      if (!near) continue;
      bestV += value(e.def);
      if (!best) best = { x: e.x, z: e.z, n: 0 };
      best.x = (best.x * best.n + e.x) / (best.n + 1); best.z = (best.z * best.n + e.z) / (best.n + 1); best.n++;
    }
    if (best) best.value = bestV;
    return best;
  }

  rallyPoint() {
    const w = this.w, C = w.map.w / 2;
    // most forward base (closest to map centre), pulled a bit towards the centre
    let f = this.home; let bd = Infinity;
    for (const h of this.my.hqs) { const d = dist(h.x, h.z, C, C); if (d < bd) { bd = d; f = h; } }
    const dx = C - f.x, dz = C - f.z, L = Math.hypot(dx, dz) || 1;
    return { x: f.x + dx / L * 9, z: f.z + dz / L * 9 };
  }

  chooseTarget() {
    // Group known enemy structures into bases and pick the weakest/most valuable.
    const w = this.w;
    const clusters = [];
    for (const [id, k] of this.known) {
      let c = clusters.find(c => dist(c.x, c.z, k.x, k.z) < 16);
      if (!c) { c = { x: k.x, z: k.z, n: 0, def: 0, hq: false, ids: [] }; clusters.push(c); }
      c.n++; c.ids.push(id); if (k.armed) c.def++; if (k.hq) { c.hq = true; c.x = k.x; c.z = k.z; }
    }
    if (!clusters.length) return null;
    const home = this.home;
    let best = null, bs = Infinity;
    for (const c of clusters) {
      let army = 0; for (const u of this.enemyUnits.values()) if (dist(u.x, u.z, c.x, c.z) < 20) army += value(u.def);
      const s = dist(c.x, c.z, home.x, home.z) * 0.6 + c.def * 40 + army * 0.08 - (c.hq ? 25 : 0) - (c.n < 4 ? 15 : 0);
      if (s < bs) { bs = s; best = c; }
    }
    return best;
  }

  localStrength(x, z, r) {
    const w = this.w; let mine = 0, theirs = 0;
    for (const e of w.hash.query(x, z, r)) {
      if (e.dead || e.owner < 0) continue;
      const v = e.cat === 'building' ? (e.def.weapons.length ? 200 : 0) : (e.def.worker ? 10 : value(e.def) * ((e.hp + e.sh) / (e.maxHp + e.maxSh)));
      if (e.owner === this.pid) mine += v;
      else if (w.isEnemy(this.pid, e.owner) && w.visibleTo(this.p.team, e)) theirs += v;
    }
    return { mine, theirs };
  }

  military() {
    const w = this.w, my = this.my, P = this.p;
    const army = my.army.filter(u => !u.cocoon && u.key !== 'seer' && u.key !== 'matriarch' || (u.key === 'matriarch' && this.state === 'defend'));
    const threat = this.threatNearBase();
    this.underAttackHome = !!threat && threat.value > 150;
    const ids = (list) => list.map(u => u.id);
    if (threat && (threat.value > 40 || threat.n >= 2)) {
      // DEFEND: whole army responds; for overwhelming early threats pull some workers
      this.state = 'defend';
      const responders = army.filter(u => dist(u.x, u.z, threat.x, threat.z) < 70);
      if (responders.length) this.cmd({ type: 'attack', ids: ids(responders), x: threat.x, z: threat.z });
      if (this.d.micro >= 1 && threat.value > my.armyValue * 1.5 && w.time < 420) {
        const pulls = my.workers.filter(u => dist(u.x, u.z, threat.x, threat.z) < 14).slice(0, 8);
        if (pulls.length) { this.cmd({ type: 'attack', ids: ids(pulls), x: threat.x, z: threat.z }); this.pulled = ids(pulls); }
      }
      return;
    }
    if (this.pulled) { const back = this.pulled.map(id => w.get(id)).filter(Boolean); this.pulled = null; for (const u of back) this.cmd({ type: 'stop', ids: [u.id] }); }
    if (this.state === 'defend') this.state = 'build';
    if (P.passive) { this.idleRally(army); return; }

    const rally = this.rallyPoint();
    const prof = this.enemyProfile();
    if (this.state === 'attack') {
      const atk = army.filter(u => this.atkIds?.has(u.id));
      if (!atk.length) { this.state = 'build'; this.retreatUntil = w.time + 40; return; }
      let cx = 0, cz = 0; for (const u of atk) { cx += u.x; cz += u.z; } cx /= atk.length; cz /= atk.length;
      const ls = this.localStrength(cx, cz, 14);
      // retreat when outmatched
      if (ls.theirs > ls.mine * (this.d.micro >= 2 ? 1.3 : 2.2) && ls.theirs > 200) {
        this.state = 'retreat'; this.retreatUntil = w.time + 35;
        this.cmd({ type: 'move', ids: ids(atk), x: rally.x, z: rally.z });
        const oracle = atk.find(u => u.key === 'oracle');
        if (oracle && abilityAvailable(w, oracle, 'recall').ok) {} // recall used in micro
        return;
      }
      // target status
      const tgtAlive = this.target && [...this.known.values()].some(k => dist(k.x, k.z, this.target.x, this.target.z) < 16);
      if (!tgtAlive) {
        this.target = this.chooseTarget();
        if (!this.target) {
          // hunt: visit unexplored/possible enemy starts
          const s = this.huntPoint();
          this.target = s ? { x: s.x, z: s.z, hunt: true } : null;
        }
      }
      if (this.target) {
        // reinforce: new units join the attack
        const fresh = army.filter(u => !this.atkIds.has(u.id) && dist(u.x, u.z, cx, cz) > 25 && u.orders.length === 0);
        for (const u of fresh) this.atkIds.add(u.id);
        const idleAtk = atk.filter(u => !u.orders.length || u.orders[0].type === 'move');
        if (idleAtk.length || fresh.length) this.cmd({ type: 'attack', ids: ids([...idleAtk, ...fresh]), x: this.target.x, z: this.target.z });
        if (this.target.hunt && dist(cx, cz, this.target.x, this.target.z) < 8) this.target = null;
      }
      return;
    }
    if (this.state === 'retreat') {
      if (w.time > this.retreatUntil - 20) this.state = 'build';
      return;
    }
    // BUILD phase: gather at rally, launch when strong enough
    this.idleRally(army, rally);
    const threshold = Math.min(160, this.d.attack * (1 + this.attacks * 0.2));
    const enemyVal = prof.val;
    const strongEnough = my.armyValue > enemyVal * this.d.ratio;
    const ready = w.time > this.d.firstAttack && w.time > this.retreatUntil && (my.armySupply >= threshold || (strongEnough && my.armySupply >= threshold * 0.6) || P.supply >= 185);
    if (ready && army.length >= 4) {
      this.target = this.chooseTarget() || (this.huntPoint() ? { ...this.huntPoint(), hunt: true } : null);
      if (!this.target) return;
      this.state = 'attack'; this.attacks++;
      this.atkIds = new Set(ids(army));
      this.cmd({ type: 'attack', ids: ids(army), x: this.target.x, z: this.target.z });
    }
    // harass with fast units (Nightmare)
    if (this.d.harass && w.time > 300 && (!this.harassT || w.time > this.harassT)) {
      const fast = army.filter(u => ['hellrunner', 'wyvern', 'lightwing', 'swarmling', 'raptor'].includes(u.key)).slice(0, 8);
      const tgt = this.chooseTarget();
      if (fast.length >= 4 && tgt) { this.cmd({ type: 'attack', ids: ids(fast), x: tgt.x, z: tgt.z }); this.harassT = w.time + 90; }
    }
  }

  idleRally(army, rally = this.rallyPoint()) {
    const idle = army.filter(u => !u.orders.length && dist(u.x, u.z, rally.x, rally.z) > 10);
    if (idle.length) this.cmd({ type: 'move', ids: idle.map(u => u.id), x: rally.x, z: rally.z });
  }

  huntPoint() {
    const w = this.w;
    const cands = w.map.starts.filter(s => dist(s.x, s.z, this.home.x, this.home.z) > 20 && !this.scouted.has(s.x + ',' + s.z));
    if (cands.length) return cands[0];
    const bases = w.map.bases.filter(b => !w.fog[this.p.team].visible(b.hx, b.hz));
    if (bases.length) { const b = bases[Math.floor(this.w.rng() * bases.length)]; return { x: b.hx, z: b.hz }; }
    return null;
  }

  // ------------------------------------------------------------------ scouting
  scout() {
    const w = this.w;
    for (const s of w.map.starts) if (w.fog[this.p.team].visible(s.x, s.z)) this.scouted.add(s.x + ',' + s.z);
    if (!this.d.scout) return;
    const sc = this.scoutId ? w.get(this.scoutId) : null;
    if (sc) {
      if (!sc.orders.length) {
        const nxt = w.map.starts.find(s => dist(s.x, s.z, this.home.x, this.home.z) > 20 && !this.scouted.has(s.x + ',' + s.z));
        if (nxt) this.cmd({ type: 'move', ids: [sc.id], x: nxt.x, z: nxt.z });
        else { if (sc.def.worker) { const m = w.ents.find(r => !r.dead && r.cat === 'resource' && r.key === 'mineral' && dist(r.x, r.z, this.home.x, this.home.z) < 13); if (m) this.cmd({ type: 'gather', ids: [sc.id], targetId: m.id }); } this.scoutId = 0; this.scoutDone = true; }
      }
      return;
    }
    if (!this.scoutDone && w.time > 50 && this.my.workers.length >= 9) {
      const u = this.my.workers.find(u => !u.carry && u.orders[0]?.type === 'gather');
      if (u) { this.scoutId = u.id; this.cmd({ type: 'move', ids: [u.id], x: this.home.x, z: this.home.z }); u.orders = []; }
      return;
    }
    // periodic re-scout with a cheap army unit
    if (w.time > 360 && (!this.rescoutT || w.time > this.rescoutT) && this.state !== 'attack') {
      this.rescoutT = w.time + 120;
      const u = this.my.army.filter(u => !u.orders.length).sort((a, b) => value(a.def) - value(b.def))[0];
      const p = this.huntPoint() || (w.map.bases[Math.floor(this.w.rng() * w.map.bases.length)] && { x: w.map.bases[0].hx, z: w.map.bases[0].hz });
      if (u && p) { this.scouted.clear(); this.cmd({ type: 'move', ids: [u.id], x: p.x, z: p.z }); }
    }
  }

  // ------------------------------------------------------------------ ability micro
  micro() {
    const w = this.w, team = this.p.team;
    const enemiesNear = (u, r) => w.hash.query(u.x, u.z, r).filter(e => !e.dead && e.owner >= 0 && e.cat !== 'resource' && w.isEnemy(this.pid, e.owner) && w.visibleTo(team, e));
    const use = (u, ab, extra = {}) => { if (abilityAvailable(w, u, ab).ok) this.cmd({ type: 'ability', ids: [u.id], ab, ...extra }); };
    const clump = (list, r) => {
      let best = null, bn = 0;
      for (const e of list) { if (e.cat !== 'unit') continue; const n = list.filter(o => o.cat === 'unit' && dist(o.x, o.z, e.x, e.z) < r).length; if (n > bn) { bn = n; best = e; } }
      return best ? { x: best.x, z: best.z, n: bn } : null;
    };
    for (const u of this.my.army) {
      if (u.cocoon || u.transform > 0 || u.channel) continue;
      const near = u.def.abil.length ? enemiesNear(u, 11) : null;
      switch (u.key) {
        case 'trooper': case 'breacher':
          if (near.length >= 3 && !(u.buffs.stim > w.time) && u.hp > u.maxHp * 0.7) use(u, 'stim'); break;
        case 'bastion': {
          const n2 = enemiesNear(u, 13).filter(e => !e.air);
          if (!u.mode && n2.length && dist(u.x, u.z, n2[0].x, n2[0].z) < 12.5) use(u, 'siege');
          else if (u.mode === 'siege' && !n2.length && (w.tickN + u.id) % 6 === 0) use(u, 'siege');
          break;
        }
        case 'valkyr': {
          const air = near.filter(e => e.air).length, gnd = near.filter(e => !e.air && e.cat === 'unit').length;
          if (!u.mode && !air && gnd >= 3) use(u, 'transform');
          else if (u.mode === 'ground' && air >= 1) use(u, 'transform');
          break;
        }
        case 'dreadnought': { const t = near.filter(e => e.cat === 'unit').sort((a, b) => value(b.def) - value(a.def))[0]; if (t && value(t.def) >= 250) use(u, 'sunfire', { targetId: t.id }); break; }
        case 'spectre': {
          if (near.length >= 2 && !u.cloakOn) use(u, 'cloak');
          if (this.p.nukes > 0 && this.target && !near.length) {
            const tg = this.target; if (dist(u.x, u.z, tg.x, tg.z) < 30) use(u, 'nuke', { x: tg.x, z: tg.z });
          }
          break;
        }
        case 'plaguebearer': { const c = clump(near, 2.4); if (c && c.n >= 4) use(u, 'fungal', { x: c.x, z: c.z }); break; }
        case 'matriarch': {
          const hurt = w.hash.query(u.x, u.z, 8).find(e => e.owner === this.pid && e.cat === 'unit' && e.hp < e.maxHp * 0.45 && value(e.def) >= 100);
          if (hurt) use(u, 'transfuse', { targetId: hurt.id });
          else if (u.en >= 100 && !near.length && this.w.rng() < 0.1) {
            const a = this.w.rng() * 6.28; use(u, 'creep_node', { x: u.x + Math.sin(a) * 5, z: u.z + Math.cos(a) * 5 });
          }
          break;
        }
        case 'lurker': {
          const n2 = enemiesNear(u, 9).filter(e => !e.air);
          if (!u.burrowed && n2.length) use(u, 'burrow');
          else if (u.burrowed && !n2.length && u.orders.length === 0 && this.state === 'attack' && (w.tickN + u.id) % 8 === 0) use(u, 'burrow');
          break;
        }
        case 'psion': { const c = clump(near, 1.8); if (c && c.n >= 4) use(u, 'tempest', { x: c.x, z: c.z }); else if (u.en < 50 && (this.my.byKey.psion || 0) >= 2 && this.w.rng() < 0.05) { const o = this.my.army.find(o => o !== u && o.key === 'psion' && o.en < 75); if (o) this.cmd({ type: 'ability', ids: [u.id, o.id], ab: 'merge' }); } break; }
        case 'warden': if (near.filter(e => e.def.weapons.some(wp => wp.rng > 2)).length >= 4) use(u, 'guardian'); break;
        case 'phase_strider':
          if (u.sh < 10 && u.hp < u.maxHp * 0.6 && near.length) { const a = Math.atan2(u.x - near[0].x, u.z - near[0].z); use(u, 'blink', { x: u.x + Math.sin(a) * 7, z: u.z + Math.cos(a) * 7 }); }
          break;
        case 'lightwing': if (near.filter(e => e.air).length >= 2) use(u, 'overcharge'); break;
        case 'prism_ray': if (near.filter(e => e.def.attrs.includes('armored')).length >= 2) use(u, 'alignment'); break;
        case 'oracle': {
          if (this.state === 'retreat' && this.atkIds) { const ax = [...this.atkIds].map(id => w.get(id)).filter(Boolean); if (ax.length >= 5) { let cx = 0, cz = 0; ax.forEach(a => { cx += a.x; cz += a.z; }); /* recall to oracle at home */ } }
          const c = clump(near, 3.5); if (c && c.n >= 5) use(u, 'timewarp', { x: c.x, z: c.z });
          break;
        }
        default: this.genericMicro(u, near, use, enemiesNear, clump);
      }
    }
    // structures: chrono-type boosts on busy production
    for (const h of this.my.hqs) {
      const ab = h.def.abil.find(a => (ABILITIES[a]?.as || a) === 'chrono');
      if (!ab || !h.built || h.en < 50) continue;
      const b = this.my.buildings.find(b => b.queue?.length && !(b.buffs.chrono > w.time));
      if (b) this.cmd({ type: 'ability', ids: [h.id], ab, targetId: b.id });
    }
    if (this.F.id === 'dominion') {
      // scan cloaked attackers
      for (const u of this.my.units) {
        if (!u.lastAttacker || w.time - u.lastHit > 1) continue;
        const a = w.byId.get(u.lastAttacker);
        if (a && !a.dead && !w.visibleTo(team, a)) {
          const h = this.my.hqs.find(h => h.built && h.en >= 50);
          if (h) { this.cmd({ type: 'ability', ids: [h.id], ab: 'scan', x: a.x, z: a.z }); break; }
        }
      }
    }
  }
}

function P_res(p) { return p.res.m; }

// Ability micro for units whose abilities are behaviour aliases (newer factions).
AIPlayer.prototype.genericMicro = function (u, near, use, enemiesNear, clump) {
  const w = this.w;
  if (!near) return;
  for (const ab of u.def.abil) {
    const A = ABILITIES[ab]; if (!A) continue;
    switch (A.as || ab) {
      case 'stim': if (near.length >= 3 && !(u.buffs.stim > w.time) && u.hp > u.maxHp * 0.7) use(u, ab); break;
      case 'overcharge': if (near.filter(e => e.cat === 'unit').length >= 2) use(u, ab); break;
      case 'cloak': if (near.length >= 2 && !u.cloakOn) use(u, ab); break;
      case 'siege': {
        const n2 = enemiesNear(u, 13).filter(e => !e.air);
        if (!u.mode && n2.length && dist(u.x, u.z, n2[0].x, n2[0].z) < 12.5) use(u, ab);
        else if (u.mode && !n2.length && (w.tickN + u.id) % 6 === 0) use(u, ab);
        break;
      }
      case 'fungal': case 'timewarp': { const c = clump(near, A.radius || 2.4); if (c && c.n >= 4) use(u, ab, { x: c.x, z: c.z }); break; }
      case 'guardian': if (near.filter(e => e.def.weapons.some(wp => wp.rng > 2)).length >= 4) use(u, ab); break;
      case 'transfuse': {
        const hurt = w.hash.query(u.x, u.z, 8).find(e => e.owner === this.pid && e.cat === 'unit' && e.hp < e.maxHp * 0.45 && value(e.def) >= 100);
        if (hurt) use(u, ab, { targetId: hurt.id });
        break;
      }
    }
  }
};
