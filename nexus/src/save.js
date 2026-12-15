// Save / load: the map is regenerated deterministically from its key, everything mutable
// (entities, players, fog memory, biomass, effects, projectiles, RNG state, mode state) is serialised.
import { World } from './sim/world.js';
import { getDef, FACTIONS } from './data/index.js';
import { AIPlayer } from './sim/ai.js';

const KEY = 'nexus_saves_v1';
const enc = arr => { let s = ''; for (let i = 0; i < arr.length; i++) s += String.fromCharCode(48 + arr[i]); return s; };
const dec = (s, arr) => { for (let i = 0; i < s.length; i++) arr[i] = s.charCodeAt(i) - 48; };

export function serialize(w, meta) {
  const ents = w.ents.filter(e => !e.dead).map(e => { const o = { ...e }; delete o.def; return o; });
  const players = w.players.map(p => { const o = { ...p }; delete o.F; return o; });
  const fog = {}; for (const t of w.teams) fog[t] = enc(w.fog[t].vis.map(v => v ? 1 : 0));
  const ai = w.ai.map(a => ({ pid: a.pid, state: a.state, attacks: a.attacks, retreatUntil: a.retreatUntil, next: a.next }));
  return JSON.stringify({
    v: 1, meta, opts: w.opts, time: w.time, tickN: w.tickN, nextId: w.nextId, rng: w.rng.s,
    ents, players, teams: w.teams, effects: w.effects, projectiles: w.projectiles,
    creep: enc(w.map.creep), temp: enc(w.map.temp), fog, ai, survival: w.survival || null, sandbox: !!w.sandbox, instantBuild: !!w.instantBuild,
    creepVersion: w.creepVersion || 0,
  });
}

export function deserialize(json) {
  const S = JSON.parse(json);
  const w = new World(S.opts); // regenerates the map, AI objects and mode logic
  w.time = S.time; w.tickN = S.tickN; w.nextId = S.nextId; w.rng.s = S.rng;
  // replace entities
  w.ents = []; w.byId = new Map();
  w.map.occ.fill(0);
  for (const o of S.ents) {
    o.def = getDef(o.defId);
    if (!o.def) continue;
    w.ents.push(o); w.byId.set(o.id, o);
  }
  for (const e of w.ents) if ((e.cat === 'resource' || (e.cat === 'building' && !e.def.extractor)) && e.cx !== undefined) w.occupy(e, e.id);
  // players
  S.players.forEach((p, i) => { if (w.players[i]) Object.assign(w.players[i], p, { F: FACTIONS[p.faction] }); else w.players[i] = { ...p, F: FACTIONS[p.faction] }; });
  w.teams = S.teams;
  dec(S.creep, w.map.creep); dec(S.temp, w.map.temp);
  w.creepVersion = (S.creepVersion || 0) + 1;
  for (const t of w.teams) { if (!w.fog[t]) continue; const tmp = new Uint8Array(w.fog[t].vis.length); dec(S.fog[t], tmp); w.fog[t].vis.set(tmp); }
  w.effects = S.effects || []; w.projectiles = S.projectiles || [];
  if (S.survival) w.survival = S.survival;
  w.sandbox = S.sandbox; w.instantBuild = S.instantBuild;
  w.ai = w.players.filter(p => p.ai && !p.horde).map(p => { const a = new AIPlayer(w, p, p.ai); const sa = S.ai.find(x => x.pid === p.id); if (sa) Object.assign(a, sa); return a; });
  w.pathQueue = []; w.cmdQueue = []; w.events = [];
  for (const e of w.ents) { e.path = null; e.pathPending = false; }
  w.updateFog(true);
  return { world: w, meta: S.meta };
}

export function listSaves() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
export function saveGame(w, meta, name) {
  const data = serialize(w, meta);
  const list = listSaves().filter(s => s.name !== name);
  list.unshift({ name, date: Date.now(), time: w.time, desc: meta.desc, size: data.length });
  try {
    localStorage.setItem('nexus_save_' + name, data);
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 8)));
    for (const s of list.slice(8)) localStorage.removeItem('nexus_save_' + s.name);
    return true;
  } catch (err) { console.warn('save failed', err); return false; }
}
export function loadGame(name) { const d = localStorage.getItem('nexus_save_' + name); return d ? deserialize(d) : null; }
export function deleteSave(name) { localStorage.removeItem('nexus_save_' + name); localStorage.setItem(KEY, JSON.stringify(listSaves().filter(s => s.name !== name))); }
