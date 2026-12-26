// World: the authoritative game simulation. Fixed timestep, renderer-agnostic.
// All player/AI actions go through world.command() so humans and AI play by the same rules.
import { FACTIONS, DEFS, getDef, RESOURCE_DEFS, PLAYER_COLORS, upgradeCost, findUpgrade, upgEff } from '../data/index.js';
import { GameMap } from './map.js';
import { Pathfinder } from './pathfinding.js';
import { SpatialHash } from './spatial.js';
import { Fog } from './fog.js';
import { mulberry32, dist, clamp } from './util.js';
import * as Units from './units.js';
import * as Combat from './combat.js';
import * as Build from './construction.js';
import * as Abil from './abilities.js';
import { AIPlayer } from './ai.js';
import { setupMode } from './modes.js';

export const TICK = 0.05; // 20 Hz

export class World {
  constructor(opts) {
    this.opts = opts;
    this.mode = opts.mode || 'skirmish';
    this.seed = opts.seed ?? 12345;
    this.rng = mulberry32(this.seed);
    this.map = new GameMap(opts.map || 'expanse');
    this.pf = new Pathfinder(this.map);
    this.hash = new SpatialHash(this.map.w, this.map.h, 4);
    this.time = 0; this.tickN = 0;
    this.ents = []; this.byId = new Map(); this.nextId = 1;
    this.projectiles = [];
    this.events = [];
    this.effects = []; // persistent area effects: storms, fungal, guardian fields, time warps, scans, barriers, nukes
    this.pathQueue = [];
    this.cmdQueue = [];
    this.messages = [];
    this.over = false; this.winner = null;
    this.fogEnabled = opts.fog !== false;

    // players
    this.players = opts.players.map((p, i) => ({
      id: i, name: p.name || (p.ai ? `${FACTIONS[p.faction].short} AI` : 'Commander'),
      faction: p.faction, F: FACTIONS[p.faction], color: PLAYER_COLORS[p.color ?? i] || PLAYER_COLORS[i % 5],
      team: p.team ?? i, ai: p.ai || null, human: !p.ai, passive: !!p.passive,
      res: { m: p.res?.m ?? 50, p: p.res?.p ?? 0, e: p.res?.e ?? 0 }, supply: 0, cap: 0,
      upgrades: {}, researching: {}, nukes: 0, alive: true, incomeMult: 1,
      stats: { produced: 0, killed: 0, lost: 0, gathered: { m: 0, p: 0, e: 0 }, built: 0, spent: 0 },
      start: null,
    }));
    this.teams = [...new Set(this.players.map(p => p.team))];
    this.fog = {};
    for (const t of this.teams) this.fog[t] = new Fog(this.map);

    // resources
    for (const r of this.map.resources) this.spawnResource(r.type, r.x, r.z);

    // modes place starting bases & configure rules
    setupMode(this, opts);
    this.ai = this.players.filter(p => p.ai && !p.horde).map(p => new AIPlayer(this, p, p.ai));
    for (const p of this.players) Units.recomputeSupply(this, p);
    this.updateFog(true);
  }

  // ---------------- entity management
  makeEntity(def, owner, x, z) {
    const e = {
      id: this.nextId++, def, defId: def.id, key: def.key, faction: def.faction, cat: def.cat, owner,
      x, z, px: x, pz: z, y: 0, facing: owner >= 0 ? Math.PI * 0.25 : 0, aim: null,
      hp: def.hp, maxHp: def.hp, sh: def.sh || 0, maxSh: def.sh || 0,
      en: def.energy ? Math.min(50, def.energy) : 0, maxEn: def.energy || 0,
      r: def.r ?? 0.5, air: !!def.air,
      orders: [], path: null, pathI: 0, cd: [0, 0, 0], abCd: {}, buffs: {}, mode: null, transform: 0,
      xp: 0, rank: 0, kills: 0, lastHit: -99, carry: 0, carryType: null, dead: false, hidden: false,
      cloakOn: false, burrowed: false, born: this.time, vx: 0, vz: 0, stuck: 0, seen: 0,
    };
    return e;
  }
  add(e) { this.ents.push(e); this.byId.set(e.id, e); this.events.push({ t: 'spawn', id: e.id }); return e; }
  get(id) { const e = this.byId.get(id); return e && !e.dead ? e : null; }

  spawnUnit(owner, key, x, z, opts = {}) {
    const p = this.players[owner];
    const def = typeof key === 'string' && key.includes('.') ? getDef(key) : p.F.units[key];
    if (!def) throw new Error('unknown unit ' + key);
    const e = this.makeEntity(def, owner, x, z);
    if (!e.air && !def.cliffwalk && !this.map.passableW(x, z)) {
      const n = this.pf.nearestPassable(Math.floor(x), Math.floor(z), 10);
      if (n) { e.x = e.px = n[0] + 0.5; e.z = e.pz = n[1] + 0.5; }
    }
    if (def.energy) e.en = Math.min(50, def.energy);
    if (def.life) e.lifeEnd = this.time + def.life;
    Units.applyUnitUpgrades(this, e);
    this.add(e);
    return e;
  }

  spawnBuilding(owner, key, cx, cz, built = true) {
    const p = this.players[owner];
    const def = p.F.buildings[key];
    const s = def.size;
    const e = this.makeEntity(def, owner, cx + s / 2, cz + s / 2);
    e.cx = cx; e.cz = cz; e.size = s; e.facing = 0;
    e.built = built; e.progress = built ? 1 : 0;
    e.queue = []; e.rally = null; e.larva = def.larva ? 3 : 0; e.larvaT = 0;
    if (!built) { e.hp = Math.max(1, def.hp * 0.1); e.sh = def.sh ? def.sh * 0.1 : 0; }
    if (def.energy) e.en = 50;
    if (!def.extractor) this.occupy(e, e.id);
    else {
      const g = this.ents.find(r => r.cat === 'resource' && r.key === 'geyser' && Math.abs(r.x - e.x) < 0.6 && Math.abs(r.z - e.z) < 0.6);
      if (g) { g.extractor = e.id; e.geyser = g.id; }
    }
    this.add(e);
    Build.pushUnitsOut(this, e);
    return e;
  }

  spawnResource(type, x, z) {
    const def = RESOURCE_DEFS[type];
    const e = this.makeEntity(def, -1, x, z);
    e.amount = def.amount; e.maxAmount = def.amount; e.rtype = def.rtype; e.size = def.size;
    e.cx = Math.round(x - def.size / 2); e.cz = Math.round(z - def.size / 2);
    e.hp = e.maxHp = 1; e.miner = 0; e.minerT = 0; e.extractor = 0;
    e.facing = (x * 7.3 + z * 3.1) % 6.28;
    this.occupy(e, e.id);
    this.add(e);
    return e;
  }

  occupy(e, val) {
    const m = this.map;
    for (let z = e.cz; z < e.cz + e.size; z++) for (let x = e.cx; x < e.cx + e.size; x++) if (m.inside(x, z)) {
      const i = m.idx(x, z);
      if (val === 0) { if (m.occ[i] === e.id) m.occ[i] = 0; } else m.occ[i] = val;
    }
  }

  kill(e, killer) {
    if (e.dead) return;
    e.dead = true;
    const owner = this.players[e.owner];
    this.events.push({ t: 'death', id: e.id, x: e.x, z: e.z, y: e.y, defId: e.defId, owner: e.owner, cat: e.cat, air: e.air, r: e.r, key: e.key, faction: e.faction });
    if (e.cat === 'building') {
      if (e.def.extractor) { const g = this.get(e.geyser); if (g) { g.extractor = 0; g.miner = 0; } }
      else this.occupy(e, 0);
      // refund queued items
      if (e.queue) for (const q of e.queue) if (owner) { Build.refund(owner, q.cost, 1); }
      if (e.builderId) { const b = this.get(e.builderId); if (b && b.orders[0]?.type === 'construct') b.orders.shift(); }
    }
    if (e.cat === 'resource') { this.occupy(e, 0); if (e.extractor) { const x = this.get(e.extractor); if (x) x.depleted = true; } }
    if (owner) owner.stats.lost++;
    // Synthara salvage: a fraction of a lost unit's minerals returns to the owner
    if (owner && owner.F.salvage && e.cat === 'unit' && !e.def.internal && e.def.cost.m) {
      const m = Math.round(e.def.cost.m * (owner.F.salvage + upgEff(owner, null, 'salvage')));
      if (m > 0) { owner.res.m += m; owner.stats.salvaged = (owner.stats.salvaged || 0) + m; this.events.push({ t: 'bounty', owner: e.owner, x: e.x, z: e.z, m, kind: 'salvage' }); }
    }
    if (killer && killer.owner >= 0 && this.players[killer.owner] && killer.owner !== e.owner) {
      this.players[killer.owner].stats.killed++;
      // Ashen plunder: kills pay a share of the victim's cost
      const KP = this.players[killer.owner];
      if (KP.F.plunder && e.cat !== 'resource' && this.isEnemy(killer.owner, e.owner)) {
        const f = KP.F.plunder + upgEff(KP, null, 'plunder');
        const m = Math.round((e.def.cost?.m || 0) * f), p = Math.round((e.def.cost?.p || 0) * f);
        if (m || p) { KP.res.m += m; KP.res.p += p; KP.stats.plundered = (KP.stats.plundered || 0) + m + p; this.events.push({ t: 'bounty', owner: killer.owner, x: e.x, z: e.z, m, p, kind: 'plunder' }); }
      }
      if (killer.cat === 'unit' && e.cat !== 'resource') {
        killer.kills++;
        const v = (e.def.cost?.m || 25) + (e.def.cost?.p || 0) * 1.5 + (e.def.cost?.e || 0) * 2;
        killer.xp += v;
        Units.checkRank(this, killer);
      }
    }
    if (e.carriedUnits) {}
  }

  cleanup() {
    let w = 0;
    for (let i = 0; i < this.ents.length; i++) {
      const e = this.ents[i];
      if (e.dead) { this.byId.delete(e.id); continue; }
      this.ents[w++] = e;
    }
    this.ents.length = w;
  }

  // ---------------- player helpers
  team(pid) { return this.players[pid]?.team ?? -1; }
  isEnemy(a, b) { if (a < 0 || b < 0) return false; return this.players[a].team !== this.players[b].team; }
  msg(pid, text, kind = 'info') { this.events.push({ t: 'msg', player: pid, text, kind }); }
  hasBuilding(pid, key, needBuilt = true) {
    for (const e of this.ents) if (e.owner === pid && e.cat === 'building' && e.key === key && !e.dead && (!needBuilt || e.built)) return true;
    return false;
  }
  meetsReq(pid, req) { if (!req) return true; for (const r of req) if (!this.hasBuilding(pid, r)) return false; return true; }
  canAfford(pid, cost) { const r = this.players[pid].res; return (r.m >= (cost.m || 0)) && (r.p >= (cost.p || 0)) && (r.e >= (cost.e || 0)); }
  pay(pid, cost) { const p = this.players[pid]; p.res.m -= cost.m || 0; p.res.p -= cost.p || 0; p.res.e -= cost.e || 0; p.stats.spent += (cost.m || 0) + (cost.p || 0) + (cost.e || 0); }
  missing(pid, cost) {
    const r = this.players[pid].res;
    if (r.m < (cost.m || 0)) return 'Not enough minerals';
    if (r.p < (cost.p || 0)) return 'Not enough plasma';
    if (r.e < (cost.e || 0)) return 'Not enough exotic energy';
    return null;
  }
  upgradeLevel(pid, key) { return this.players[pid]?.upgrades[key] || 0; }

  requestPath(e, gx, gz) {
    e.pathPending = true; e.pathReqGX = gx; e.pathReqGZ = gz;
    this.pathQueue.push(e.id);
  }

  // ---------------- command API (used by UI and AI)
  command(pid, cmd) { this.cmdQueue.push({ pid, cmd }); }

  // ---------------- fog / visibility
  updateFog(force) {
    for (const t of this.teams) this.fog[t].update(this, t);
  }
  visibleTo(team, e) {
    if (!e || e.dead) return false;
    if (e.owner >= 0 && this.players[e.owner].team === team) return true;
    if (!this.fogEnabled && !Units.isCloaked(this, e)) return true;
    const f = this.fog[team]; if (!f) return true;
    if (e.cat === 'resource') return f.explored(e.x, e.z);
    if (!f.visible(e.x, e.z, e.air || e.def.tall)) {
      if (e.cat === 'building') { for (const d of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (f.visible(e.x + d[0] * e.size * 0.45, e.z + d[1] * e.size * 0.45)) return this._cloakCheck(team, e); }
      return false;
    }
    return this._cloakCheck(team, e);
  }
  _cloakCheck(team, e) {
    if (!Units.isCloaked(this, e)) return true;
    return this.fog[team] ? this.fog[team].detected(e.x, e.z) : false;
  }

  // Faction passives that run twice a second: Verdant groves heal units and Grove Trees grow minerals.
  factionTick(dt) {
    for (const P of this.players) {
      const F = P.F;
      if (!F.grove && !F.income) continue;
      if (!P.alive) continue;
      const heal = F.grove ? F.grove.heal * upgEff(P, null, 'grove') * dt : 0;
      let trees = 0;
      for (const b of this.ents) {
        if (b.dead || b.owner !== P.id || b.cat !== 'building' || !b.built) continue;
        if (F.income && b.key === F.income.key) trees++;
        if (heal && !b.def.extractor) {
          for (const u of this.hash.query(b.x, b.z, F.grove.r)) {
            if (u.owner !== P.id || u.cat !== 'unit' || u.hp >= u.maxHp || u._gt === this.tickN) continue;
            u._gt = this.tickN;
            u.hp = Math.min(u.maxHp, u.hp + heal); u.groveT = this.time;
          }
        }
      }
      if (trees) {
        const g = trees * F.income.m * upgEff(P, null, 'income') * dt;
        P.res.m += g; P.stats.grown = (P.stats.grown || 0) + g;
        P.incomeAcc = (P.incomeAcc || 0) + g;
        if (P.incomeAcc >= 10) { this.events.push({ t: 'income', owner: P.id, m: Math.floor(P.incomeAcc) }); P.incomeAcc -= Math.floor(P.incomeAcc); }
      }
    }
  }

  // ---------------- main tick
  tick() {
    const dt = TICK;
    this.time += dt; this.tickN++;
    // commands
    const q = this.cmdQueue; this.cmdQueue = [];
    for (const c of q) Units.executeCommand(this, c.pid, c.cmd);

    // spatial hash (units only; buildings handled by grid)
    this.hash.clear();
    for (const e of this.ents) if (!e.dead && e.cat !== 'resource' && !e.hidden) this.hash.insert(e);

    // paths
    this.processPaths();

    // players
    if (this.tickN % 10 === 0) { for (const p of this.players) Units.recomputeSupply(this, p); this.factionTick(0.5); }

    // entities
    const n = this.ents.length;
    for (let i = 0; i < n; i++) {
      const e = this.ents[i];
      if (e.dead) continue;
      e.px = e.x; e.pz = e.z;
      if (e.cat === 'unit') Units.updateUnit(this, e, dt);
      else if (e.cat === 'building') Build.updateBuilding(this, e, dt);
    }
    Units.separate(this, dt);
    Combat.updateProjectiles(this, dt);
    Abil.updateEffects(this, dt);
    if (this.tickN % 5 === 0) this.updateFog();
    if (this.tickN % 10 === 0) Build.updateCreep(this);
    for (const ai of this.ai) ai.update(dt);
    if (this.modeLogic) this.modeLogic.update(this, dt);
    this.cleanup();
    if (this.tickN % 20 === 0) this.checkVictory();
  }

  processPaths() {
    let budget = 70000; let served = 0;
    const pf = this.pf;
    while (this.pathQueue.length && budget > 0 && served < 80) {
      const id = this.pathQueue.shift();
      const e = this.get(id); if (!e || !e.pathPending) continue;
      const before = pf.expansions;
      const path = pf.find(e.x, e.z, e.pathReqGX, e.pathReqGZ);
      budget -= (pf.expansions - before) + 50; served++;
      e.pathPending = false;
      e.path = path; e.pathI = 0; e.pathGX = e.pathReqGX; e.pathGZ = e.pathReqGZ;
      if (!path) e.pathFail = (e.pathFail || 0) + 1; else e.pathFail = 0;
    }
  }

  checkVictory() {
    if (this.over) return;
    for (const p of this.players) {
      if (!p.alive || p.horde) continue;
      const hasB = this.ents.some(e => e.owner === p.id && e.cat === 'building' && !e.dead && e.key !== 'creep_node');
      if (!hasB && this.time > 2) {
        p.alive = false;
        this.events.push({ t: 'eliminated', player: p.id });
        for (const e of this.ents) if (e.owner === p.id && !e.dead) this.kill(e, null);
      }
    }
    if (this.modeLogic && this.modeLogic.checkVictory) { if (this.modeLogic.checkVictory(this)) return; }
    const aliveTeams = new Set(this.players.filter(p => p.alive && !p.horde).map(p => p.team));
    const hordeAlive = this.players.some(p => p.horde);
    if (aliveTeams.size <= 1 && !hordeAlive && !this.sandbox) {
      this.over = true; this.winner = [...aliveTeams][0] ?? null;
      this.events.push({ t: 'gameover', winner: this.winner });
    } else if (hordeAlive && aliveTeams.size === 0) {
      this.over = true; this.winner = this.players.find(p => p.horde)?.team ?? null;
      this.events.push({ t: 'gameover', winner: this.winner });
    }
  }

  endGame(winnerTeam) {
    if (this.over) return;
    this.over = true; this.winner = winnerTeam;
    this.events.push({ t: 'gameover', winner: winnerTeam });
  }

  drainEvents() { const e = this.events; this.events = []; return e; }
}
