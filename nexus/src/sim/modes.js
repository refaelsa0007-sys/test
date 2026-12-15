// Game modes: Skirmish, Survival, Sandbox, Campaign. Each sets up starting positions
// and optionally installs modeLogic { update(world, dt), checkVictory(world) }.
import { FACTIONS, FACTION_IDS } from '../data/index.js';
import { orderGather } from './economy.js';
import { nearestMineral } from './construction.js';
import { Fog } from './fog.js';

export const MODES = {
  skirmish: { name: 'Skirmish', desc: 'Battle 1-3 AI opponents. Destroy every enemy structure to win.' },
  survival: { name: 'Survival', desc: 'Hold your fortress against 15 escalating assault waves.' },
  sandbox: { name: 'Sandbox', desc: 'Unlimited resources, instant-build toggle and a passive opponent. Experiment freely.' },
  campaign: { name: 'Campaign', desc: 'A short story campaign across all three factions.' },
};

export const CAMPAIGN = [
  {
    id: 'c1', title: 'First Landfall', faction: 'dominion', map: 'rifts', opponents: [{ faction: 'veyr', ai: 'easy' }],
    briefing: 'Commander, the Iron Dominion has made landfall on Kharos IV. A Veyr infestation has taken root on the far plateau. Establish a forward base, secure the plasma vents and burn the hive out before it spreads.',
    objective: 'Destroy all Veyr structures.',
  },
  {
    id: 'c2', title: 'The Swarm Endures', faction: 'veyr', map: 'crucible', survival: true, waves: 8,
    briefing: 'The Collective awakens. Ascendancy war-fleets descend upon our nesting grounds. Spread biomass, multiply, and endure their assault until the Ascendancy relents.',
    objective: 'Survive 8 assault waves.',
  },
  {
    id: 'c3', title: 'Ascension', faction: 'astral', map: 'expanse', opponents: [{ faction: 'dominion', ai: 'normal' }, { faction: 'veyr', ai: 'normal' }],
    briefing: 'Both the Dominion and the Veyr now threaten the Exotic Rifts at the heart of the Expanse. The Ascendancy will tolerate neither. Harness the rifts, summon the ancient flagships and cleanse this world.',
    objective: 'Destroy all enemy structures.',
  },
];

export function setupMode(w, opts) {
  const map = w.map;
  const starts = map.starts.slice();
  // choose start slots (opposite corners when 2 players on a 4-player map)
  let order;
  const n = w.players.filter(p => !p.horde).length;
  if (starts.length === 4 && n === 2) order = w.rng() < 0.5 ? [0, 2] : [1, 3];
  else order = starts.map((_, i) => i);
  if (opts.randomStarts !== false && n > 2) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(w.rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  let k = 0;
  for (const p of w.players) {
    if (p.horde) continue;
    const s = starts[order[k++ % order.length]];
    p.start = { x: s.x, z: s.z };
    placeStart(w, p, s);
  }
  if (w.mode === 'survival' || opts.survival) setupSurvival(w, opts);
  if (w.mode === 'sandbox') {
    w.sandbox = true;
    for (const p of w.players) if (p.human) { p.res.m = 50000; p.res.p = 50000; p.res.e = 20000; }
  }
}

export function placeStart(w, p, s) {
  const F = p.F;
  const hq = w.spawnBuilding(p.id, F.hq, Math.round(s.x - 2.5), Math.round(s.z - 2.5), true);
  hq.facing = 0;
  if (F.id === 'veyr') {
    // pre-seed biomass under the starting hive
    const m = w.map, r = F.buildings.hive.creep;
    for (let z = Math.floor(hq.z - r); z <= hq.z + r; z++) for (let x = Math.floor(hq.x - r); x <= hq.x + r; x++) {
      if (!m.inside(x, z)) continue; const i = m.idx(x, z);
      if ((m.walk[i] || m.occ[i]) && Math.hypot(x + 0.5 - hq.x, z + 0.5 - hq.z) <= r) m.creep[i] = p.id + 1;
    }
  }
  // workers between HQ and mineral line
  const C = w.map.w / 2;
  let ax = hq.x - C, az = hq.z - C; const L = Math.hypot(ax, az) || 1; ax /= L; az /= L;
  for (const [key, cnt] of Object.entries(F.startUnits)) {
    for (let i = 0; i < cnt; i++) {
      const off = (i - (cnt - 1) / 2) * 1.1;
      const u = w.spawnUnit(p.id, key, hq.x + ax * 4.2 - az * off, hq.z + az * 4.2 + ax * off);
      if (u.def.worker) { const m = nearestMineral(w, u, 16); if (m) orderGather(w, u, m, false); }
      else if (u.air) { u.x = hq.x - ax * 6; u.z = hq.z - az * 6; }
    }
  }
}

// ------------------------------------------------------------ survival
function setupSurvival(w, opts) {
  const human = w.players.find(p => p.human) || w.players[0];
  const others = FACTION_IDS.filter(f => f !== human.faction);
  const hf = opts.hordeFaction || others[Math.floor(w.rng() * others.length)];
  const horde = {
    id: w.players.length, name: 'Assault Fleet', faction: hf, F: FACTIONS[hf], color: { name: 'Crimson', hex: 0xff3b30, css: '#ff3b30' },
    team: 99, ai: null, human: false, horde: true, res: { m: 0, p: 0, e: 0 }, supply: 0, cap: 200,
    upgrades: {}, researching: {}, nukes: 0, alive: true, incomeMult: 1,
    stats: { produced: 0, killed: 0, lost: 0, gathered: { m: 0, p: 0, e: 0 }, built: 0, spent: 0 },
  };
  w.players.push(horde);
  if (!w.teams.includes(99)) { w.teams.push(99); }
  w.fog[99] = new Fog(w.map);
  human.res.m = 400; human.res.p = 150;
  const totalWaves = opts.waves || 15;
  w.survival = { wave: 0, total: totalWaves, next: 75, interval: 60, horde: horde.id, done: false };
  w.modeLogic = {
    update(w, dt) {
      const S = w.survival;
      if (S.done) return;
      // horde gets full vision to hunt the player
      if (w.tickN % 20 === 0) w.fog[99].vis.fill(2);
      if (S.wave < S.total && w.time >= S.next) {
        S.wave++; S.next = w.time + S.interval;
        spawnWave(w, horde, S.wave);
        w.msg(human.id, `Wave ${S.wave} of ${S.total} incoming!`, 'alert');
        w.events.push({ t: 'wave', wave: S.wave });
      }
      // horde units keep hunting
      if (w.tickN % 40 === 0) {
        const targets = w.ents.filter(e => !e.dead && e.owner === human.id);
        for (const u of w.ents) {
          if (u.dead || u.owner !== horde.id || u.cat !== 'unit' || u.orders.length) continue;
          let best = null, bd = Infinity;
          for (const t of targets) { const d = Math.hypot(t.x - u.x, t.z - u.z); if (d < bd) { bd = d; best = t; } }
          if (best) u.orders = [{ type: 'amove', x: best.x, z: best.z }];
        }
      }
    },
    checkVictory(w) {
      const S = w.survival;
      if (S.wave >= S.total && !w.ents.some(e => !e.dead && e.owner === horde.id)) {
        S.done = true; w.endGame(human.team); return true;
      }
      if (!human.alive) { w.endGame(99); return true; }
      return true; // never end by default rule while waves pending
    },
  };
}

const WAVE_POOLS = {
  dominion: [['trooper', 1], ['trooper', 1], ['breacher', 3], ['hellrunner', 3], ['bastion', 6], ['warhound', 6], ['raptor', 7], ['juggernaut', 9], ['valkyr', 8], ['dreadnought', 12]],
  veyr: [['swarmling', 1], ['swarmling', 1], ['spitter', 2], ['crusher', 4], ['bloater', 3], ['wyvern', 5], ['plaguebearer', 7], ['devourer', 7], ['behemoth', 10], ['leviathan', 11]],
  astral: [['blademaster', 1], ['phase_strider', 2], ['warden', 3], ['aegis_walker', 5], ['lightwing', 5], ['lancer', 8], ['prism_ray', 8], ['radiant', 9], ['sovereign', 12]],
};

function spawnWave(w, horde, n) {
  const S = w.map.w;
  const pool = WAVE_POOLS[horde.faction].filter(([, min]) => min <= n);
  let budget = 6 + n * n * 0.9 + n * 4;
  const side = Math.floor(w.rng() * 4);
  const edge = (t) => [[8 + t * (S - 16), 8], [S - 8, 8 + t * (S - 16)], [8 + t * (S - 16), S - 8], [8, 8 + t * (S - 16)]][side];
  const human = w.players.find(p => p.human) || w.players[0];
  // upgrades scale with waves
  const up = Math.min(3, Math.floor(n / 4));
  for (const k of Object.keys(horde.F.upgrades)) if (horde.F.upgrades[k].levels > 1) horde.upgrades[k] = up;
  let guard = 0;
  while (budget > 0 && guard++ < 80) {
    const [key] = pool[Math.floor(w.rng() * pool.length)];
    const def = horde.F.units[key];
    const cost = Math.max(1, def.supply || 1);
    budget -= cost;
    const [x, z] = edge(0.3 + w.rng() * 0.4);
    const u = w.spawnUnit(horde.id, key, x + (w.rng() - 0.5) * 8, z + (w.rng() - 0.5) * 8);
    u.orders = [{ type: 'amove', x: human.start.x, z: human.start.z }];
  }
}
