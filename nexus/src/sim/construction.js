// Construction & production: placement rules (biomass, power fields, extractors, HQ
// spacing), three faction construction styles, production queues, larva, research,
// repair, rally points and biomass (creep) spread.
import { getDef, upgradeCost, researchBuilding, upgEff } from '../data/index.js';
import { dist, distToRect } from './util.js';
import { moveTo, next, issue, recomputeSupply, applyUnitUpgrades, isFlying } from './units.js';
import * as Combat from './combat.js';
import { orderGather } from './economy.js';

// ------------------------------------------------------------ placement
export function powered(w, pid, x, z) {
  for (const e of w.ents) if (!e.dead && e.owner === pid && e.def.power && e.built && dist(e.x, e.z, x, z) <= e.def.power) return true;
  return false;
}

export function canPlace(w, pid, key, cx, cz, builderId) {
  const P = w.players[pid];
  const def = P.F.buildings[key];
  if (!def) return { ok: false, why: 'Unknown structure' };
  const m = w.map, s = def.size;
  const x = cx + s / 2, z = cz + s / 2;
  if (def.extractor) {
    const g = w.ents.find(r => !r.dead && r.cat === 'resource' && r.key === 'geyser' && Math.abs(r.x - x) < 0.6 && Math.abs(r.z - z) < 0.6);
    if (!g) return { ok: false, why: 'Must be placed on a plasma vent' };
    if (g.extractor) return { ok: false, why: 'Vent already has an extractor' };
    if (!w.visibleTo(P.team, g) && !w.fog[P.team].explored(g.x, g.z)) return { ok: false, why: 'Location unexplored' };
    return { ok: true, geyser: g };
  }
  const bad = [];
  for (let zz = cz; zz < cz + s; zz++) for (let xx = cx; xx < cx + s; xx++) {
    if (!m.inside(xx, zz)) return { ok: false, why: 'Out of bounds', bad };
    const i = m.idx(xx, zz);
    if (!m.build[i] || m.occ[i] || m.temp[i]) bad.push(i);
    else if (def.needsCreep && m.creep[i] !== pid + 1) bad.push(i);
  }
  if (bad.length) return { ok: false, why: def.needsCreep ? 'Must be built on your biomass' : 'Cannot build there', bad };
  if (!w.fog[P.team].explored(x, z)) return { ok: false, why: 'Location unexplored' };
  if (def.needsPower && !powered(w, pid, x, z)) return { ok: false, why: 'Must be placed in a Conduit power field' };
  if (def.hq) {
    for (const r of w.ents) if (!r.dead && r.cat === 'resource' && distToRect(r.x, r.z, x, z, s / 2) < 3 + r.size / 2) return { ok: false, why: 'Too close to resources' };
  } else if (!def.extractor) {
    for (const r of w.ents) if (!r.dead && r.cat === 'resource' && r.key !== 'geyser' && distToRect(r.x, r.z, x, z, s / 2) < 1.2 + r.size / 2) return { ok: false, why: 'Too close to resources' };
  }
  // enemy ground units block placement
  for (const u of w.hash.query(x, z, s * 0.75)) {
    if (u.cat === 'unit' && !u.air && u.id !== builderId && w.isEnemy(pid, u.owner) && distToRect(u.x, u.z, x, z, s / 2) < u.r * 0.5) return { ok: false, why: 'Location blocked' };
  }
  return { ok: true };
}

export function pushUnitsOut(w, b) {
  if (b.def.extractor) return;
  const half = b.size / 2;
  for (const u of w.hash.query(b.x, b.z, half + 1.5)) {
    if (u.cat !== 'unit' || isFlying(u) || u.hidden) continue;
    if (distToRect(u.x, u.z, b.x, b.z, half) > u.r) continue;
    const n = w.pf.nearestPassable(Math.floor(u.x), Math.floor(u.z), 8);
    if (n) { u.x = u.px = n[0] + 0.5; u.z = u.pz = n[1] + 0.5; u.path = null; }
  }
}

// ------------------------------------------------------------ build orders
export function orderBuild(w, P, units, c) {
  const def = P.F.buildings[c.key];
  if (!def || def.internal) return;
  const workers = units.filter(u => u.def.worker);
  if (!workers.length) return;
  if (!w.meetsReq(P.id, def.req)) { w.msg(P.id, 'Requirements not met', 'warn'); return; }
  const miss = w.missing(P.id, def.cost);
  if (miss) { w.msg(P.id, miss, 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
  const chk = canPlace(w, P.id, c.key, c.cx, c.cz, workers[0].id);
  if (!chk.ok) { w.msg(P.id, chk.why, 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
  // closest worker
  const s = def.size; const x = c.cx + s / 2, z = c.cz + s / 2;
  let best = workers[0], bd = Infinity;
  for (const u of workers) { const d = dist(u.x, u.z, x, z); if (d < bd) { bd = d; best = u; } }
  const prevGather = best.orders[0]?.type === 'gather' ? best.orders[0].target : null;
  issue(best, { type: 'build', key: c.key, cx: c.cx, cz: c.cz, prevGather }, c.queue);
  w.events.push({ t: 'cmd', kind: 'build', x, z });
}

export function updateBuildOrder(w, u, o, dt) {
  const P = w.players[u.owner];
  const def = P.F.buildings[o.key];
  const s = def.size, x = o.cx + s / 2, z = o.cz + s / 2;
  const d = distToRect(u.x, u.z, x, z, s / 2);
  const reach = def.extractor ? 1.2 : 0.9;
  if (d > reach + u.r) {
    // walk to nearest point next to the footprint
    const px = Math.max(x - s / 2 - 0.6, Math.min(x + s / 2 + 0.6, u.x));
    const pz = Math.max(z - s / 2 - 0.6, Math.min(z + s / 2 + 0.6, u.z));
    if (moveTo(w, u, px, pz, dt, 0.1) && distToRect(u.x, u.z, x, z, s / 2) > reach + u.r + 1.5) { w.msg(u.owner, 'Cannot reach build site', 'warn'); next(u); }
    return;
  }
  const chk = canPlace(w, u.owner, o.key, o.cx, o.cz, u.id);
  if (!chk.ok) { w.msg(u.owner, chk.why, 'warn'); next(u); return; }
  const miss = w.missing(u.owner, def.cost);
  if (miss) { w.msg(u.owner, miss, 'warn'); next(u); return; }
  w.pay(u.owner, def.cost);
  const b = w.spawnBuilding(u.owner, o.key, o.cx, o.cz, false);
  P.stats.built++;
  w.events.push({ t: 'build_start', id: b.id, x: b.x, z: b.z, owner: u.owner, faction: P.faction, key: o.key, cost: def.cost });
  const style = P.F.build;
  if (style === 'stay') {
    b.builderId = u.id;
    u.orders[0] = { type: 'construct', target: b.id, prevGather: o.prevGather };
  } else if (style === 'consume') {
    b.builderId = 0;
    w.events.push({ t: 'consume', id: u.id, x: u.x, z: u.z });
    u.dead = true; // consumed (not a kill)
    w.events.push({ t: 'remove', id: u.id });
    recomputeSupply(w, P);
  } else {
    b.builderId = 0;
    w.events.push({ t: 'warp', x: b.x, z: b.z, size: s, owner: u.owner });
    next(u);
    if (!u.orders.length && o.prevGather) { const t = w.get(o.prevGather); if (t) orderGather(w, u, t, false); }
  }
}

export function updateConstruct(w, u, o, dt) {
  const b = w.get(o.target);
  if (!b || b.built) {
    next(u);
    if (!u.orders.length && o.prevGather) { const t = w.get(o.prevGather); if (t) orderGather(w, u, t, false); }
    return;
  }
  const d = distToRect(u.x, u.z, b.x, b.z, b.size / 2);
  if (d > u.r + 0.9) {
    const px = Math.max(b.x - b.size / 2 - 0.6, Math.min(b.x + b.size / 2 + 0.6, u.x));
    const pz = Math.max(b.z - b.size / 2 - 0.6, Math.min(b.z + b.size / 2 + 0.6, u.z));
    moveTo(w, u, px, pz, dt, 0.1);
    return;
  }
  if (b.builderId && b.builderId !== u.id && w.get(b.builderId)?.orders[0]?.target === b.id) { next(u); return; }
  b.builderId = u.id; b.buildActive = w.time;
  u.facing = Math.atan2(b.x - u.x, b.z - u.z);
  u.working = w.time;
}

export function updateRepair(w, u, o, dt) {
  const t = w.get(o.target);
  if (!t || t.hp >= t.maxHp || t.owner !== u.owner || (t.cat === 'building' && !t.built)) { next(u); return; }
  const d = t.cat === 'unit' ? dist(u.x, u.z, t.x, t.z) - u.r - t.r : distToRect(u.x, u.z, t.x, t.z, t.size / 2) - u.r;
  if (d > 0.9) { moveTo(w, u, t.x, t.z, dt, 0.5 + t.r); return; }
  const time = t.def.time || 30;
  const heal = t.maxHp / time * dt;
  const frac = heal / t.maxHp * 0.25;
  const cost = { m: (t.def.cost.m || 0) * frac, p: (t.def.cost.p || 0) * frac };
  const P = w.players[u.owner];
  if (P.res.m < cost.m || P.res.p < cost.p) { w.msg(u.owner, 'Not enough resources to repair', 'warn'); next(u); return; }
  P.res.m -= cost.m; P.res.p -= cost.p;
  t.hp = Math.min(t.maxHp, t.hp + heal);
  u.facing = Math.atan2(t.x - u.x, t.z - u.z);
  u.working = w.time;
  if (w.tickN % 6 === 0) w.events.push({ t: 'repair', id: t.id, x: t.x, z: t.z });
}

// ------------------------------------------------------------ production
export function refund(P, cost, f = 1) { P.res.m += (cost.m || 0) * f; P.res.p += (cost.p || 0) * f; P.res.e += (cost.e || 0) * f; }

export function trainable(w, P, b, key) {
  if (key === '$nuke') return { ok: true, def: { name: 'Tactical Nuke', cost: { m: 100, p: 100, e: 25 }, time: 43 } };
  const def = P.F.units[key];
  if (!def) return { ok: false };
  if (!w.meetsReq(P.id, def.req)) return { ok: false, why: 'Requires ' + def.req.map(r => P.F.buildings[r].name).join(', ') };
  if (def.unique && w.ents.some(e => !e.dead && e.owner === P.id && (e.key === key || e.queue?.some(q => q.key === key)))) return { ok: false, why: 'Only one may exist' };
  return { ok: true, def };
}

export function orderTrain(w, P, ents, key) {
  // choose the producer: larva hives for larva units, else least busy matching building
  const blds = ents.filter(b => b.cat === 'building' && b.built);
  const def = P.F.units[key];
  if (key !== '$nuke' && !def) return;
  const tr = trainable(w, P, blds[0], key);
  if (!tr.ok) { w.msg(P.id, tr.why || 'Unavailable', 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
  const cost = tr.def.cost;
  if (def && def.larva) {
    const hives = blds.filter(b => b.def.larva && b.larva > 0).sort((a, b) => b.larva - a.larva);
    if (!hives.length) { w.msg(P.id, 'No larva available', 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
    const sup = (def.supply || 0) * (def.pair ? 2 : 1);
    if (sup > 0 && P.supply + sup > P.cap) { w.msg(P.id, P.cap >= 200 ? 'Supply limit reached' : 'Spawn more Vesicles', 'warn'); w.events.push({ t: 'error', player: P.id, kind: 'supply' }); return; }
    const miss = w.missing(P.id, cost); if (miss) { w.msg(P.id, miss, 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
    const h = hives[0];
    w.pay(P.id, cost); h.larva--;
    const a = w.rng() * Math.PI * 2;
    const egg = w.spawnUnit(P.id, 'veyr.egg', h.x + Math.sin(a) * (h.size / 2 + 0.8), h.z + Math.cos(a) * (h.size / 2 + 0.8));
    egg.cocoon = { into: def.id, t: 0, total: def.time, pair: !!def.pair, rally: h.rally };
    egg.hp = egg.maxHp = 200;
    P.supply += sup;
    w.events.push({ t: 'purchase', player: P.id, kind: 'unit', key, cost, x: egg.x, z: egg.z, bid: h.id, time: def.time });
    return;
  }
  const prods = blds.filter(b => b.def.produce?.includes(key)).sort((a, b) => a.queue.length - b.queue.length);
  if (!prods.length) return;
  const b = prods[0];
  if (b.queue.length >= 5) { w.msg(P.id, 'Production queue is full', 'warn'); return; }
  const sup = def ? def.supply : 0;
  if (sup > 0 && P.supply + sup > P.cap) { w.msg(P.id, P.cap >= 200 ? 'Supply limit reached' : `Build more ${(P.F.buildings[P.F.supply] || P.F.units[P.F.supply] || { name: "supply" }).name}s`, 'warn'); w.events.push({ t: 'error', player: P.id, kind: 'supply' }); return; }
  if (key === '$nuke' && (P.nukes >= 1 || b.queue.length)) { w.msg(P.id, 'A nuke is already armed', 'warn'); return; }
  const miss = w.missing(P.id, cost); if (miss) { w.msg(P.id, miss, 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
  w.pay(P.id, cost);
  let time = tr.def.time;
  if (b.key === 'gateway' && P.upgrades.ast_warp) time *= 0.7;
  b.queue.push({ kind: key === '$nuke' ? 'nuke' : 'unit', key, t: 0, total: time, cost, supply: sup });
  P.supply += sup;
  w.events.push({ t: 'purchase', player: P.id, kind: key === '$nuke' ? 'nuke' : 'unit', key, cost, x: b.x, z: b.z, bid: b.id, time, queued: b.queue.length });
}

export function orderResearch(w, P, ents, key) {
  const u = P.F.upgrades[key]; if (!u) return;
  const lvl = P.upgrades[key] || 0;
  if (lvl >= u.levels || P.researching[key]) return;
  if (!w.meetsReq(P.id, u.req)) { w.msg(P.id, 'Requires ' + u.req.map(r => P.F.buildings[r].name).join(', '), 'warn'); return; }
  if (lvl >= 1 && !(P.faction === 'dominion' ? w.hasBuilding(P.id, 'armory') || !['dom_inf_weapons', 'dom_inf_armor'].includes(key) : true)) { w.msg(P.id, 'Level 2+ requires an Armory', 'warn'); return; }
  const b = ents.find(b => b.cat === 'building' && b.built && b.def.research?.includes(key) && b.queue.length < 5);
  if (!b) return;
  const cost = upgradeCost(u, lvl);
  const miss = w.missing(P.id, cost); if (miss) { w.msg(P.id, miss, 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
  w.pay(P.id, cost);
  P.researching[key] = true;
  b.queue.push({ kind: 'research', key, t: 0, total: u.time * (1 + lvl * 0.15), cost, supply: 0, level: lvl + 1 });
  w.events.push({ t: 'purchase', player: P.id, kind: 'research', key, cost, x: b.x, z: b.z, bid: b.id, time: u.time * (1 + lvl * 0.15), level: lvl + 1 });
}

export function cancelQueue(w, P, b, index) {
  if (!b || !b.queue || !b.queue[index]) return;
  const q = b.queue.splice(index, 1)[0];
  refund(P, q.cost, 1);
  if (q.kind === 'research') delete P.researching[q.key];
  P.supply -= q.supply;
}

export function cancelConstruction(w, P, b) {
  if (!b || b.built || b.cat !== 'building') return;
  refund(P, b.def.cost, 0.75);
  if (P.F.build === 'consume') { const u = w.spawnUnit(P.id, P.F.worker, b.x, b.z); }
  b.hp = 0; w.kill(b, null);
  P.stats.lost--;
}

export function sendToRally(w, u, rally) {
  if (!rally) return;
  if (rally.target) {
    const t = w.get(rally.target);
    if (t && u.def.worker && (t.cat === 'resource' || t.def.extractor)) { orderGather(w, u, t, false); return; }
  }
  issue(u, { type: 'move', x: rally.x + (w.rng() - 0.5) * 1.5, z: rally.z + (w.rng() - 0.5) * 1.5 }, false);
}

function spawnProduced(w, b, key) {
  const P = w.players[b.owner];
  const def = P.F.units[key];
  // spawn point: edge of building towards rally
  let tx = b.rally ? b.rally.x : b.x + 3, tz = b.rally ? b.rally.z : b.z + 3;
  let x, z;
  const warpIn = b.key === 'gateway' && P.upgrades.ast_warp && b.rally && powered(w, b.owner, b.rally.x, b.rally.z) && w.fog[P.team].visible(b.rally.x, b.rally.z);
  if (warpIn) { x = tx; z = tz; }
  else {
    const a = Math.atan2(tx - b.x, tz - b.z);
    const r = b.size / 2 + def.r + 0.4;
    x = b.x + Math.sin(a) * r; z = b.z + Math.cos(a) * r;
  }
  const u = w.spawnUnit(b.owner, key, x, z);
  u.facing = Math.atan2(tx - b.x, tz - b.z);
  P.stats.produced++;
  w.events.push({ t: 'produced', id: u.id, owner: b.owner, x: u.x, z: u.z, warp: warpIn || P.faction === 'astral', key });
  if (b.rally && !warpIn) sendToRally(w, u, b.rally);
  else if (u.def.worker && !b.rally) {
    // auto-mine nearest mineral
    const m = nearestMineral(w, u);
    if (m) orderGather(w, u, m, false);
  }
  return u;
}

export function nearestMineral(w, u, maxD = 14) {
  let best = null, bd = maxD;
  for (const r of w.ents) {
    if (r.dead || r.cat !== 'resource' || r.key !== 'mineral') continue;
    const d = dist(u.x, u.z, r.x, r.z); if (d < bd) { bd = d; best = r; }
  }
  return best;
}

export function updateBuilding(w, b, dt) {
  const P = w.players[b.owner];
  const def = b.def;
  if (!P) return;
  // construction
  if (!b.built) {
    let rate = 1;
    if (P.F.build === 'stay') rate = (b.builderId && b.buildActive && w.time - b.buildActive < 0.2) ? 1 : 0;
    if (w.instantBuild && P.human) rate = 20;
    if (rate > 0) {
      const dp = dt / def.time * rate;
      b.progress = Math.min(1, b.progress + dp);
      b.hp = Math.min(b.maxHp, b.hp + def.hp * 0.9 * dp);
      if (def.sh) b.sh = Math.min(b.maxSh, b.sh + def.sh * 0.9 * dp);
      if (b.progress >= 1) {
        b.built = true; b.builderId = 0;
        w.events.push({ t: 'build_done', id: b.id, x: b.x, z: b.z, owner: b.owner, key: b.key, faction: b.faction });
        if (b.key === 'creep_node') b.hp = b.maxHp;
        recomputeSupply(w, P);
      }
    }
    return;
  }
  if (b.maxEn) b.en = Math.min(b.maxEn, b.en + 0.7875 * dt);
  if (b.maxSh && b.sh < b.maxSh && w.time - b.lastHit > 7) b.sh = Math.min(b.maxSh, b.sh + 2.2 * dt);
  if (b.faction === 'veyr' && b.hp < b.maxHp) b.hp = Math.min(b.maxHp, b.hp + 0.6 * dt);
  else if (P.F.regen && b.hp < b.maxHp && w.time - (b.lastHit || 0) > P.F.regen.delay) b.hp = Math.min(b.maxHp, b.hp + P.F.regen.rate * 2 * upgEff(P, null, 'regen') * dt);
  b.unpowered = def.needsPower && !(w.tickN % 10 === b.id % 10 ? (b._pw = powered(w, b.owner, b.x, b.z)) : b._pw ?? true);
  // larva
  if (def.larva && b.larva < 3) { b.larvaT += dt; if (b.larvaT >= 11) { b.larvaT = 0; b.larva++; } }
  // turrets
  if (def.weapons.length) {
    for (let i = 0; i < b.cd.length; i++) if (b.cd[i] > 0) b.cd[i] -= dt;
    if (!b.unpowered) {
      let t = b.turretT ? w.get(b.turretT) : null;
      if (t) { const wi = Combat.pickWeapon(w, b, t); if (wi < 0 || !Combat.inRange(w, b, t, def.weapons[wi]) || !Combat.canSee(w, b, t)) t = null; }
      if (!t && (w.tickN + b.id) % 4 === 0) { const rng = Combat.rangeOf(w, b, def.weapons[0]); t = Combat.findTarget(w, b, rng); }
      b.turretT = t ? t.id : 0;
      if (t) Combat.tryFire(w, b, t, Combat.pickWeapon(w, b, t));
    }
  }
  // production
  if (b.queue.length && !b.unpowered) {
    const q = b.queue[0];
    let speed = 1;
    if (b.buffs.chrono > w.time) speed = 1.5;
    if (w.instantBuild && P.human) speed = 20;
    q.t += dt * speed;
    if (q.t >= q.total) {
      if (q.kind === 'unit') {
        b.queue.shift();
        const u = spawnProduced(w, b, q.key);
        recomputeSupply(w, P);
      } else if (q.kind === 'research') {
        b.queue.shift();
        P.upgrades[q.key] = q.level;
        delete P.researching[q.key];
        for (const e of w.ents) if (e.owner === P.id && e.cat === 'unit' && !e.dead) applyUnitUpgrades(w, e);
        w.events.push({ t: 'research_done', player: P.id, key: q.key, level: q.level });
        w.msg(P.id, `Research complete: ${P.F.upgrades[q.key].name}${q.level > 1 || P.F.upgrades[q.key].levels > 1 ? ' L' + q.level : ''}`, 'good');
      } else if (q.kind === 'nuke') {
        b.queue.shift(); P.nukes++; w.msg(P.id, 'Nuclear warhead armed', 'good');
        w.events.push({ t: 'nuke_ready', player: P.id });
      }
    }
  }
}

// ------------------------------------------------------------ biomass spread
export function updateCreep(w) {
  const m = w.map, S = m.w;
  const target = w._creepTarget || (w._creepTarget = new Uint8Array(S * S));
  target.fill(0);
  let any = false;
  for (const e of w.ents) {
    if (e.dead || e.cat !== 'building' || !e.def.creep) continue;
    if (!e.built && e.key !== 'hive') { if (e.progress < 0.3) continue; }
    any = true;
    const r = e.def.creep * (e.built ? 1 : 0.5), o = e.owner + 1;
    const x0 = Math.max(0, Math.floor(e.x - r)), x1 = Math.min(S - 1, Math.ceil(e.x + r));
    const z0 = Math.max(0, Math.floor(e.z - r)), z1 = Math.min(S - 1, Math.ceil(e.z + r));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * S + x;
      if (!m.walk[i] && !m.occ[i]) continue;
      const dx = x + 0.5 - e.x, dz = z + 0.5 - e.z;
      if (dx * dx + dz * dz <= r * r) target[i] = o;
    }
  }
  if (!any && !w._hadCreep) return;
  w._hadCreep = any;
  const c = m.creep;
  let changed = false;
  const nc = w._creepTmp || (w._creepTmp = new Uint8Array(S * S));
  nc.set(c);
  for (let z = 1; z < S - 1; z++) for (let x = 1; x < S - 1; x++) {
    const i = z * S + x;
    const t = target[i];
    if (t) {
      if (c[i] === t) continue;
      // grow from neighbours or from source cells (first cell under building)
      if (c[i - 1] === t || c[i + 1] === t || c[i - S] === t || c[i + S] === t || m.occ[i]) { nc[i] = t; changed = true; }
    } else if (c[i] && w.rng() < 0.12) { nc[i] = 0; changed = true; }
  }
  if (changed) { c.set(nc); w.creepVersion = (w.creepVersion || 0) + 1; }
}
