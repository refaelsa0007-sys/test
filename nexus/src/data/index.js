// Data registry: merges faction definitions and exposes lookup helpers.
import dominion from './dominion.js';
import veyr from './veyr.js';
import astral from './astral.js';
import synthara from './synthara.js';
import ashen from './ashen.js';
import verdant from './verdant.js';
import { ABILITIES } from './abilities.js';

export const FACTIONS = { dominion, veyr, astral, synthara, ashen, verdant };
export const FACTION_IDS = ['dominion', 'veyr', 'astral', 'synthara', 'ashen', 'verdant'];
// per-faction defaults for the original three
Object.assign(dominion, { fxKind: 'mech', color: 0xffb347, mechanic: 'Fortify & Repair' });
Object.assign(veyr, { fxKind: 'bio', color: 0x9bff3a, bio: true, creep: true, mechanic: 'Biomass & Larva' });
Object.assign(astral, { fxKind: 'energy', color: 0x52e2ff, power: true, mechanic: 'Shields & Warp-in' });
export { ABILITIES };

export const RESOURCE_DEFS = {
  mineral: { name: 'Mineral Field', rtype: 'm', size: 2, amount: 1500, carry: 5, time: 2.6, desc: 'Blue lattice crystals. The primary resource.' },
  geyser: { name: 'Plasma Vent', rtype: 'p', size: 3, amount: 2250, carry: 4, time: 1.8, desc: 'Superheated plasma. Requires an extractor structure.' },
  exotic: { name: 'Exotic Rift', rtype: 'e', size: 2, amount: 900, carry: 2, time: 4.0, desc: 'Unstable exotic energy. Powers elite technology.' },
};

export const DEFS = {};
for (const fid of FACTION_IDS) {
  const f = FACTIONS[fid];
  for (const [k, d] of Object.entries(f.units)) {
    d.key = k; d.id = fid + '.' + k; d.faction = fid; d.cat = 'unit';
    d.cost = d.cost || {}; d.weapons = d.weapons || []; d.abil = d.abil || []; d.attrs = d.attrs || [];
    d.sh = d.sh || 0; d.energy = d.energy || 0; d.supply = d.supply ?? 1;
    DEFS[d.id] = d;
  }
  for (const [k, d] of Object.entries(f.buildings)) {
    d.key = k; d.id = fid + '.' + k; d.faction = fid; d.cat = 'building';
    d.cost = d.cost || {}; d.weapons = d.weapons || []; d.abil = d.abil || []; d.attrs = ['armored', 'structure', ...(f.bio ? ['bio'] : ['mech'])];
    d.sh = d.sh || 0; d.energy = d.energy || 0; d.r = d.size * 0.5;
    if (f.creep && !d.noCreep && d.key !== 'creep_node') d.needsCreep = true;
    if (f.power && !d.noPower) d.needsPower = true;
    DEFS[d.id] = d;
  }
  for (const [k, u] of Object.entries(f.upgrades)) { u.key = k; u.faction = fid; u.levels = u.levels || 1; }
  f.effUpgrades = Object.values(f.upgrades).filter(u => u.eff);
}

// Generic data-driven upgrade effects: returns the combined modifier for `stat`
// ('speed'|'atk'|'regen'|'grove'|'income' multiply; 'hp'|'range'|'armor'|'dmg'|'salvage'|'plunder' add).
const MULT = new Set(['speed', 'atk', 'regen', 'grove', 'income']);
export function upgEff(P, e, stat) {
  const mult = MULT.has(stat);
  let v = mult ? 1 : 0;
  if (!P || !P.F.effUpgrades.length) return v;
  for (const u of P.F.effUpgrades) {
    const x = u.eff; if (x[stat] === undefined || !P.upgrades[u.key]) continue;
    if (e) {
      if (x.keys && !x.keys.includes(e.key)) continue;
      if (x.air && !e.air) continue;
      if (x.ground && (e.air || e.cat !== 'unit')) continue;
    }
    if (mult) v *= x[stat]; else v += x[stat];
  }
  return v;
}
for (const [k, d] of Object.entries(RESOURCE_DEFS)) { d.key = k; d.id = 'res.' + k; d.cat = 'resource'; d.r = d.size / 2; d.attrs = []; d.weapons = []; d.abil = []; d.cost = {}; DEFS[d.id] = d; }

export const getDef = id => DEFS[id];
export const unitDef = (fid, key) => FACTIONS[fid].units[key];
export const buildingDef = (fid, key) => FACTIONS[fid].buildings[key];
export const upgradeDef = (fid, key) => FACTIONS[fid].upgrades[key];
export function findUpgrade(key) {
  for (const fid of FACTION_IDS) if (FACTIONS[fid].upgrades[key]) return FACTIONS[fid].upgrades[key];
  return null;
}

export function upgradeCost(u, level) {
  const c = { ...u.cost };
  if (u.costInc && level > 0) for (const k in u.costInc) c[k] = (c[k] || 0) + u.costInc[k] * level;
  return c;
}

// Where is an upgrade researched?
export function researchBuilding(fid, key) {
  for (const [bk, b] of Object.entries(FACTIONS[fid].buildings)) if (b.research && b.research.includes(key)) return bk;
  return null;
}

export const PLAYER_COLORS = [
  { name: 'Azure', hex: 0x2f8fff, css: '#2f8fff' },
  { name: 'Crimson', hex: 0xff3b30, css: '#ff3b30' },
  { name: 'Viridian', hex: 0x34e07a, css: '#34e07a' },
  { name: 'Amber', hex: 0xffb21f, css: '#ffb21f' },
  { name: 'Violet', hex: 0xb05cff, css: '#b05cff' },
];
