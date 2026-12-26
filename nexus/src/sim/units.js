// Unit behaviour: command execution, order state machine, movement & steering,
// collision separation, supply, veterancy, unit stat modifiers.
import { getDef, ABILITIES, upgEff } from '../data/index.js';
import { dist, angleLerp, clamp, distToRect } from './util.js';
import * as Combat from './combat.js';
import * as Eco from './economy.js';
import * as Build from './construction.js';
import * as Abil from './abilities.js';

const RANKS = [0, 120, 350, 800];
export const RANK_NAMES = ['Recruit', 'Veteran', 'Elite', 'Hero'];

// ------------------------------------------------------------ stats
export function isFlying(e) { return e.air || e.def.cliffwalk; }
export function isCloaked(w, e) { return !!(e.def.cloaked || e.cloakOn || e.burrowed || e.fieldCloak); }

export function speedOf(w, e) {
  const d = e.def;
  let s = (e.mode && d.modes?.[e.mode]?.speed !== undefined) ? d.modes[e.mode].speed : d.speed;
  if (!s || e.burrowed && e.key !== 'lurker_x') { if (e.burrowed) return 0; return s || 0; }
  const up = w.players[e.owner]?.upgrades || {};
  if (e.key === 'swarmling' && up.veyr_metabolic) s *= 1.6;
  if (e.key === 'vesicle' && up.veyr_vesicle_speed) s *= 2.5;
  if (e.faction === 'dominion' && e.air && up.dom_servos) s *= 1.2;
  if (e.key === 'blademaster' && up.ast_dash) s *= 1.25;
  if (e.faction === 'astral' && e.air && up.ast_flux) s *= 1.2;
  s *= upgEff(w.players[e.owner], e, 'speed');
  const b = e.buffs, t = w.time;
  if (b.stim > t) s *= 1.5;
  if (b.dash > t) s *= 2.2;
  if (b.slow > t) s *= 0.5;
  if (b.root > t) return 0;
  if (b.align > t) s *= 0.75;
  if (e.faction === 'veyr' && !e.air) {
    const m = w.map, i = m.idx(e.x | 0, e.z | 0);
    if (m.creep[i] === e.owner + 1) s *= 1.3;
  }
  return s;
}
export function atkSpeedMult(w, e) {
  let m = 1; const b = e.buffs, t = w.time;
  if (b.stim > t) m *= 1.5;
  if (b.overcharge > t) m *= 2;
  if (b.slow > t) m *= 0.5;
  const P = w.players[e.owner];
  if (e.key === 'swarmling' && P?.upgrades.veyr_adrenal) m *= 1.4;
  if (P) {
    m *= upgEff(P, e, 'atk');
    if (P.F.rage && e.hp < e.maxHp * P.F.rage.below) m *= P.F.rage.mult;
  }
  return m;
}
export function weaponsOf(e) {
  const d = e.def;
  if (e.mode && d.modes?.[e.mode]?.weapons) return d.modes[e.mode].weapons;
  return d.weapons;
}

export function applyUnitUpgrades(w, e) {
  const p = w.players[e.owner]; if (!p) return;
  let mh = e.def.hp;
  if (e.key === 'trooper' && p.upgrades.dom_combat_shields) mh += 15;
  mh += upgEff(p, e, 'hp');
  mh *= 1 + 0.1 * e.rank;
  if (mh !== e.maxHp) { const r = e.hp / e.maxHp; e.maxHp = mh; e.hp = Math.min(mh, Math.max(1, r * mh)); }
}

export function checkRank(w, e) {
  let r = 0; for (let i = 0; i < RANKS.length; i++) if (e.xp >= RANKS[i]) r = i;
  if (r > e.rank) {
    e.rank = r; applyUnitUpgrades(w, e); e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.25);
    w.events.push({ t: 'rankup', id: e.id, rank: r, x: e.x, z: e.z, owner: e.owner });
  }
}

export function recomputeSupply(w, p) {
  let used = 0, cap = 0;
  for (const e of w.ents) {
    if (e.dead || e.owner !== p.id) continue;
    if (e.cat === 'unit') {
      if (e.cocoon) { const into = getDef(e.cocoon.into); used += (into?.supply || 0) * (e.cocoon.pair ? 2 : 1); if (e.cocoon.from) used += 0; }
      else used += e.def.supply || 0;
      if (e.def.provides && !e.cocoon) cap += e.def.provides;
    } else if (e.cat === 'building') {
      if (e.built && e.def.provides) cap += e.def.provides;
      if (e.queue) for (const q of e.queue) if (q.kind === 'unit') used += q.supply;
    }
  }
  p.supply = used; p.cap = Math.min(200, cap);
}

// ------------------------------------------------------------ commands
export function executeCommand(w, pid, c) {
  const P = w.players[pid];
  if (!P || !P.alive || w.over) return;
  const ents = (c.ids || []).map(id => w.get(id)).filter(e => e && e.owner === pid);
  const units = ents.filter(e => e.cat === 'unit' && !e.cocoon);
  const q = !!c.queue;
  switch (c.type) {
    case 'move': case 'attack': case 'patrol': {
      const target = c.targetId ? w.get(c.targetId) : null;
      if (c.type === 'attack' && target) {
        for (const u of units) if (Combat.pickWeapon(w, u, target) >= 0) issue(u, { type: 'attack', target: target.id }, q);
        else issue(u, { type: 'follow', target: target.id }, q);
        return;
      }
      if (target && c.type === 'move') { for (const u of units) issue(u, { type: 'follow', target: target.id }, q); return; }
      const slots = formation(w, units, c.x, c.z);
      units.forEach((u, i) => {
        const [x, z] = slots[i];
        if (c.type === 'move') issue(u, { type: 'move', x, z }, q);
        else if (c.type === 'attack') issue(u, { type: 'amove', x, z }, q);
        else issue(u, { type: 'patrol', x, z, ax: u.x, az: u.z }, q);
      });
      return;
    }
    case 'stop': for (const u of units) { u.orders = []; u.path = null; if (u.channel) Abil.cancelChannel(w, u); } return;
    case 'hold': for (const u of units) { u.orders = [{ type: 'hold' }]; u.path = null; } return;
    case 'smart': return smart(w, P, units, ents, c);
    case 'gather': { const t = w.get(c.targetId); if (!t) return; for (const u of units) if (u.def.worker) Eco.orderGather(w, u, t, q); return; }
    case 'return': for (const u of units) if (u.def.worker && u.carry) issue(u, { type: 'return' }, q); return;
    case 'build': return Build.orderBuild(w, P, units, c);
    case 'train': return Build.orderTrain(w, P, ents, c.key);
    case 'research': return Build.orderResearch(w, P, ents, c.key);
    case 'cancel': return Build.cancelQueue(w, P, ents[0], c.index);
    case 'cancelBuild': return Build.cancelConstruction(w, P, ents[0]);
    case 'rally': for (const b of ents) if (b.cat === 'building') b.rally = c.targetId ? { x: c.x, z: c.z, target: c.targetId } : { x: c.x, z: c.z }; return;
    case 'ability': return Abil.orderAbility(w, P, units.length ? units : ents, c);
    case 'repair': { const t = w.get(c.targetId); if (!t) return; for (const u of units) if (u.def.abil.includes('repair')) issue(u, { type: 'repair', target: t.id }, q); return; }
  }
}

export function issue(u, o, queue) {
  if (u.channel) return;
  if (u.transform > 0) return;
  if (u.burrowed && (o.type === 'move' || o.type === 'amove' || o.type === 'patrol' || o.type === 'follow' || o.type === 'gather')) {
    // auto unburrow for movement
    u.burrowed = false; u.unburrowAt = 0;
  }
  if (u.mode === 'siege' && (o.type === 'move' || o.type === 'follow' || o.type === 'patrol')) return; // sieged tanks can't move
  if (queue && u.orders.length && u.orders[0].type !== 'hold') u.orders.push(o);
  else { u.orders = [o]; u.path = null; u.stuck = 0; }
}

function smart(w, P, units, ents, c) {
  const t = c.targetId ? w.get(c.targetId) : null;
  const q = !!c.queue;
  // building rally
  const blds = ents.filter(e => e.cat === 'building');
  if (!units.length && blds.length) { for (const b of blds) if (b.def.produce || b.def.larva) b.rally = { x: c.x, z: c.z, target: t && t.cat === 'resource' ? t.id : 0 }; w.events.push({ t: 'rally', x: c.x, z: c.z }); return; }
  const visibleTarget = t && w.visibleTo(P.team, t);
  if (t && visibleTarget && t.owner >= 0 && w.isEnemy(P.id, t.owner)) {
    for (const u of units) {
      if (Combat.pickWeapon(w, u, t) >= 0) issue(u, { type: 'attack', target: t.id }, q);
      else issue(u, { type: 'follow', target: t.id }, q);
    }
    w.events.push({ t: 'cmd', kind: 'attack', x: t.x, z: t.z, id: t.id });
    return;
  }
  if (t && (t.cat === 'resource' || (t.cat === 'building' && t.def.extractor && t.owner === P.id && t.built))) {
    const others = [];
    for (const u of units) { if (u.def.worker) Eco.orderGather(w, u, t, q); else others.push(u); }
    if (others.length) moveGroup(w, others, c.x, c.z, q);
    w.events.push({ t: 'cmd', kind: 'gather', x: t.x, z: t.z, id: t.id });
    return;
  }
  if (t && t.owner === P.id) {
    const others = [];
    for (const u of units) {
      if (u === t) continue;
      if (u.def.worker && t.cat === 'building' && t.def.hq && u.carry) { issue(u, { type: 'return' }, q); continue; }
      if (u.def.worker && P.F.build === 'stay' && t.cat === 'building' && !t.built) { issue(u, { type: 'construct', target: t.id }, q); continue; }
      if (u.def.abil.includes('repair') && t.hp < t.maxHp && (t.cat === 'building' || t.def.attrs.includes('mech')) && t.built !== false) { issue(u, { type: 'repair', target: t.id }, q); continue; }
      if (t.cat === 'unit' && u.key === 'psion' && t.key === 'psion') { issue(u, { type: 'follow', target: t.id }, q); continue; }
      others.push(u);
    }
    if (others.length) { if (t.cat === 'unit') for (const u of others) issue(u, { type: 'follow', target: t.id }, q); else moveGroup(w, others, c.x, c.z, q); }
    w.events.push({ t: 'cmd', kind: 'move', x: c.x, z: c.z });
    return;
  }
  moveGroup(w, units, c.x, c.z, q);
  w.events.push({ t: 'cmd', kind: 'move', x: c.x, z: c.z });
}

function moveGroup(w, units, x, z, q) {
  const slots = formation(w, units, x, z);
  units.forEach((u, i) => issue(u, { type: 'move', x: slots[i][0], z: slots[i][1] }, q));
}

// Group formation: keep relative offsets ("magic box") when the group is compact and the
// target is outside it; otherwise arrange into ranks facing the move direction.
export function formation(w, units, x, z) {
  const n = units.length;
  if (n <= 1) return units.map(() => [x, z]);
  let cx = 0, cz = 0; for (const u of units) { cx += u.x; cz += u.z; } cx /= n; cz /= n;
  let spread = 0; for (const u of units) spread = Math.max(spread, Math.hypot(u.x - cx, u.z - cz));
  const D = Math.hypot(x - cx, z - cz);
  if (spread < 7 && D > spread + 2) {
    return units.map(u => clampPassable(w, u, x + clamp(u.x - cx, -5, 5) * 0.85, z + clamp(u.z - cz, -5, 5) * 0.85));
  }
  // rank formation: melee/tanky in front, ranged behind
  const dirx = D > 0.1 ? (x - cx) / D : 0, dirz = D > 0.1 ? (z - cz) / D : 1;
  const px = -dirz, pz = dirx;
  const sorted = units.map((u, i) => ({ u, i, k: frontScore(u) })).sort((a, b) => b.k - a.k);
  const maxR = Math.max(...units.map(u => u.r));
  const sp = Math.max(1.0, maxR * 2.3);
  const cols = Math.max(2, Math.ceil(Math.sqrt(n * 2)));
  const out = new Array(n);
  sorted.forEach((s, k) => {
    const row = Math.floor(k / cols), col = k % cols;
    const rowCount = Math.min(cols, n - row * cols);
    const off = (col - (rowCount - 1) / 2) * sp;
    const fx = x + px * off - dirx * row * sp, fz = z + pz * off - dirz * row * sp;
    out[s.i] = clampPassable(w, s.u, fx, fz);
  });
  return out;
}
function frontScore(u) { const w = u.def.weapons[0]; const rng = w ? w.rng : 3; return u.hp / 100 + (rng < 1.5 ? 3 : 0) - rng * 0.2; }
function clampPassable(w, u, x, z) {
  x = clamp(x, 3, w.map.w - 3); z = clamp(z, 3, w.map.h - 3);
  if (isFlying(u) || w.map.passableW(x, z)) return [x, z];
  const n = w.pf.nearestPassable(Math.floor(x), Math.floor(z), 6);
  return n ? [n[0] + 0.5, n[1] + 0.5] : [x, z];
}

// ------------------------------------------------------------ per-tick update
export function updateUnit(w, e, dt) {
  const d = e.def;
  if (e.lifeEnd && w.time > e.lifeEnd) { w.kill(e, null); return; }
  for (let i = 0; i < e.cd.length; i++) if (e.cd[i] > 0) e.cd[i] -= dt;
  if (e.maxEn) e.en = Math.min(e.maxEn, e.en + 0.7875 * dt);
  if (e.maxSh && e.sh < e.maxSh && w.time - e.lastHit > 7) e.sh = Math.min(e.maxSh, e.sh + 2.2 * dt);
  if (e.faction === 'veyr' && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + (e.burrowed ? 3 : 0.4) * dt);
  else if (e.hp < e.maxHp) { const F = w.players[e.owner]?.F; if (F?.regen && w.time - (e.lastHit || 0) > F.regen.delay) e.hp = Math.min(e.maxHp, e.hp + F.regen.rate * upgEff(w.players[e.owner], e, 'regen') * dt); }
  if (e.rank >= 2 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + 0.3 * e.rank * dt);
  if (e.regenT > w.time) e.hp = Math.min(e.maxHp, e.hp + 7 * dt);
  if (e.cloakOn) { e.en -= 0.9 * dt; if (e.en <= 0) { e.en = 0; e.cloakOn = false; } }

  if (e.cocoon) { updateCocoon(w, e, dt); return; }
  if (e.transform > 0) {
    e.transform -= dt;
    if (e.transform <= 0) Abil.finishTransform(w, e);
    return;
  }
  if (e.channel) { Abil.updateChannel(w, e, dt); return; }
  if (e.hidden) {
    if (e.orders[0]?.type === 'gather') { Eco.updateGather(w, e, e.orders[0], dt); return; }
    // re-ordered while inside an extractor: pop out
    e.hidden = false; e.mining = false;
    const n = w.pf.nearestPassable(e.x | 0, e.z | 0, 6);
    if (n) { e.x = e.px = n[0] + 0.5; e.z = e.pz = n[1] + 0.5; }
  }

  // ground units stuck inside blockers get nudged out
  if (!isFlying(e) && !w.map.passableW(e.x, e.z)) {
    const n = w.pf.nearestPassable(e.x | 0, e.z | 0, 6);
    if (n) { e.x += (n[0] + 0.5 - e.x) * 0.3; e.z += (n[1] + 0.5 - e.z) * 0.3; }
  }

  if (d.healer) Abil.healerTick(w, e, dt);

  const o = e.orders[0];
  e.moving = false;
  if (!o) { idle(w, e, dt); }
  else switch (o.type) {
    case 'move': if (moveTo(w, e, o.x, o.z, dt, 0.25)) next(e); break;
    case 'follow': {
      const t = w.get(o.target);
      if (!t || (t.owner !== e.owner && !w.visibleTo(w.team(e.owner), t))) { next(e); break; }
      if (e.key === 'psion' && t.key === 'psion' && t.owner === e.owner && dist(e.x, e.z, t.x, t.z) < 1.6) { Abil.doMerge(w, e, t); break; }
      if (dist(e.x, e.z, t.x, t.z) > e.r + t.r + 1.5) moveTo(w, e, t.x, t.z, dt, e.r + t.r + 1.2);
      break;
    }
    case 'attack': attackOrder(w, e, o, dt); break;
    case 'amove': amoveOrder(w, e, o, dt); break;
    case 'patrol': {
      if (amoveOrder(w, e, o, dt, true)) { const tx = o.x, tz = o.z; o.x = o.ax; o.z = o.az; o.ax = tx; o.az = tz; e.path = null; }
      break;
    }
    case 'hold': holdOrder(w, e, dt); break;
    case 'gather': Eco.updateGather(w, e, o, dt); break;
    case 'return': Eco.updateReturn(w, e, o, dt); break;
    case 'build': Build.updateBuildOrder(w, e, o, dt); break;
    case 'construct': Build.updateConstruct(w, e, o, dt); break;
    case 'repair': Build.updateRepair(w, e, o, dt); break;
    case 'ability': Abil.updateAbilityOrder(w, e, o, dt); break;
    default: next(e);
  }
  if (e.aim !== null && e.aimT < w.time) e.aim = null;
}

export function next(e) { e.orders.shift(); e.path = null; e.stuck = 0; }

function scanTime(w, e, period) { return ((w.tickN + e.id) % period) === 0; }

function acquireRange(e) {
  let r = 0; for (const wp of weaponsOf(e)) r = Math.max(r, wp.rng);
  return Math.max(r + 0.5, Math.min((e.def.sight || 8) - 1, r + 4.5));
}

function idle(w, e, dt) {
  if (e.def.worker) return;
  const W = weaponsOf(e); if (!W.length) return;
  if (e.key === 'lurker' && !e.burrowed) return;
  if (!scanTime(w, e, 5)) return;
  const sieged = speedOf(w, e) === 0;
  const t = Combat.findTarget(w, e, sieged ? maxRange(e) : acquireRange(e));
  if (t) e.orders = [{ type: 'attack', target: t.id, auto: true, lx: e.x, lz: e.z }];
}
function maxRange(e) { let r = 0; for (const wp of weaponsOf(e)) r = Math.max(r, wp.rng); return r; }

function holdOrder(w, e, dt) {
  if (!scanTime(w, e, 3) && !(e.holdT && w.get(e.holdT))) return;
  let t = e.holdT ? w.get(e.holdT) : null;
  if (t) { const wi = Combat.pickWeapon(w, e, t); if (wi < 0 || !Combat.inRange(w, e, t, weaponsOf(e)[wi]) || !Combat.canSee(w, e, t)) t = null; }
  if (!t) { t = Combat.findTarget(w, e, maxRange(e)); if (t && !Combat.inRange(w, e, t, weaponsOf(e)[Combat.pickWeapon(w, e, t)])) t = null; }
  e.holdT = t ? t.id : 0;
  if (t) Combat.tryFire(w, e, t, Combat.pickWeapon(w, e, t));
}

function attackOrder(w, e, o, dt) {
  const t = w.get(o.target);
  if (!t || !Combat.canSee(w, e, t)) { next(e); return; }
  const wi = Combat.pickWeapon(w, e, t);
  if (wi < 0) { next(e); return; }
  const wp = weaponsOf(e)[wi];
  if (Combat.inRange(w, e, t, wp)) {
    e.path = null;
    Combat.tryFire(w, e, t, wi);
    // auto-attacks on structures re-evaluate for more threatening targets
    if (o.auto && t.cat === 'building' && scanTime(w, e, 10)) {
      const better = Combat.findTarget(w, e, acquireRange(e));
      if (better && better.cat === 'unit') o.target = better.id;
    }
    return;
  }
  if (wp.min && Combat.edgeDist(e, t) < wp.min) { next(e); return; }
  if (speedOf(w, e) <= 0) { next(e); return; }
  if (o.auto && o.lx !== undefined && dist(e.x, e.z, o.lx, o.lz) > 11) { e.orders = [{ type: 'move', x: o.lx, z: o.lz }]; e.path = null; return; }
  if (e.key === 'blademaster' && w.players[e.owner].upgrades.ast_dash && !(e.abCd.dash > w.time)) {
    const dd = Combat.edgeDist(e, t); if (dd < 5 && dd > 1.2) { e.buffs.dash = w.time + 1.0; e.abCd.dash = w.time + 8; w.events.push({ t: 'ability', ab: 'dash', id: e.id, x: e.x, z: e.z }); }
  }
  moveTo(w, e, t.x, t.z, dt, 0.05);
}

// returns true when destination reached
function amoveOrder(w, e, o, dt, patrol) {
  if (!weaponsOf(e).length || e.def.worker) { if (moveTo(w, e, o.x, o.z, dt, 0.4)) { if (!patrol) next(e); return true; } return false; }
  let t = o.engage ? w.get(o.engage) : null;
  if (t && !Combat.canSee(w, e, t)) t = null;
  if (scanTime(w, e, t && t.cat === 'unit' ? 10 : 4)) {
    const nt = Combat.findTarget(w, e, acquireRange(e));
    if (nt && (!t || (t.cat === 'building' && nt.cat === 'unit'))) t = nt;
  }
  o.engage = t ? t.id : 0;
  if (t) {
    const wi = Combat.pickWeapon(w, e, t);
    if (wi >= 0) {
      const wp = weaponsOf(e)[wi];
      if (Combat.inRange(w, e, t, wp)) { e.path = null; Combat.tryFire(w, e, t, wi); return false; }
      if (speedOf(w, e) > 0) { moveTo(w, e, t.x, t.z, dt, 0.05); return false; }
    }
    o.engage = 0;
  }
  if (e.key === 'lurker' && e.burrowed) return false;
  if (moveTo(w, e, o.x, o.z, dt, 0.5)) { if (!patrol) next(e); return true; }
  return false;
}

// ------------------------------------------------------------ movement
export function moveTo(w, e, gx, gz, dt, arrive = 0.3) {
  const dx0 = gx - e.x, dz0 = gz - e.z;
  const D = Math.hypot(dx0, dz0);
  if (D <= arrive) { e.path = null; e.stuck = 0; return true; }
  const spd = speedOf(w, e);
  if (spd <= 0) return false;
  let tx = gx, tz = gz;
  if (!isFlying(e)) {
    if (!e.path || Math.abs(e.pathGX - gx) + Math.abs(e.pathGZ - gz) > 1.2) {
      if (!e.pathPending || Math.abs(e.pathReqGX - gx) + Math.abs(e.pathReqGZ - gz) > 1.2) {
        if (D < 2.5 && w.pf.los(e.x, e.z, gx, gz)) { e.path = [gx, gz]; e.pathI = 0; e.pathGX = gx; e.pathGZ = gz; }
        else w.requestPath(e, gx, gz);
      }
      if (!e.path) {
        if (e.pathFail > 2) { e.pathFail = 0; return true; }
        return false;
      }
    }
    const n = e.path.length >> 1;
    while (e.pathI < n - 1 && Math.hypot(e.path[e.pathI * 2] - e.x, e.path[e.pathI * 2 + 1] - e.z) < 0.7) e.pathI++;
    tx = e.path[e.pathI * 2]; tz = e.path[e.pathI * 2 + 1];
    if (e.pathI === n - 1) {
      const endD = Math.hypot(tx - e.x, tz - e.z);
      const goalGap = Math.hypot(tx - gx, tz - gz);
      if (goalGap > arrive + 0.3 && endD < 0.5) { e.path = null; e.stuck = 0; return true; } // partial path: as close as possible
    }
  }
  let dx = tx - e.x, dz = tz - e.z; const L = Math.hypot(dx, dz) || 1;
  const step = Math.min(spd * dt, L);
  dx = dx / L * step; dz = dz / L * step;
  const ox = e.x, oz = e.z;
  if (isFlying(e)) { e.x = clamp(e.x + dx, 1, w.map.w - 1); e.z = clamp(e.z + dz, 1, w.map.h - 1); }
  else {
    const m = w.map;
    if (!m.passableW(e.x, e.z) || m.passableW(e.x + dx, e.z + dz)) { e.x += dx; e.z += dz; }
    else if (m.passableW(e.x + dx, e.z)) e.x += dx;
    else if (m.passableW(e.x, e.z + dz)) e.z += dz;
    else { e.path = null; }
  }
  e.moving = true;
  if (step > 0.0001) e.facing = angleLerp(e.facing, Math.atan2(dx, dz), Math.min(1, dt * 12));
  // stuck detection (crowding at destination)
  const moved = Math.hypot(e.x - ox, e.z - oz);
  if (moved < spd * dt * 0.3) e.stuck += dt; else e.stuck = Math.max(0, e.stuck - dt * 0.5);
  if (e.stuck > 0.8) {
    if (D < 3 + Math.sqrt(countNear(w, gx, gz, 4)) * 0.8) { e.stuck = 0; e.path = null; return true; }
    if (e.stuck > 2.0) { e.path = null; e.stuck = 0; e.stuckN = (e.stuckN || 0) + 1; if (e.stuckN > 4) { e.stuckN = 0; return true; } }
  }
  return false;
}
function countNear(w, x, z, r) { return w.hash.query(x, z, r).length; }

// ------------------------------------------------------------ collision separation
function mobility(w, e) {
  if (e.cocoon || e.burrowed || e.mode === 'siege' || e.channel) return 0;
  const o = e.orders[0];
  if (!o) return 1;
  if (o.type === 'hold') return 0.1;
  if (!e.moving) return 0.25;
  return 0.6;
}
function ghostWorker(e) { const o = e.orders[0]; return e.def.worker && o && (o.type === 'gather' || o.type === 'return'); }

export function separate(w, dt) {
  const m = w.map;
  for (const e of w.ents) {
    if (e.dead || e.cat !== 'unit' || e.hidden || e.burrowed) continue;
    const ge = ghostWorker(e);
    const near = w.hash.query(e.x, e.z, e.r + 1.6);
    for (let k = 0; k < near.length; k++) {
      const n = near[k];
      if (n === e || n.id < e.id || n.cat !== 'unit' || n.hidden || n.burrowed) continue;
      if (isFlying(n) !== isFlying(e)) continue;
      if (ge || ghostWorker(n)) continue;
      let dx = n.x - e.x, dz = n.z - e.z; let d = Math.hypot(dx, dz);
      const min = (e.r + n.r) * (e.air ? 0.75 : 1);
      if (d >= min) continue;
      if (d < 1e-4) { dx = Math.sin(e.id) * 0.01; dz = Math.cos(e.id) * 0.01; d = 0.01; }
      let we = mobility(w, e), wn = mobility(w, n);
      if (e.owner !== n.owner) { we = Math.max(we, 0.3); wn = Math.max(wn, 0.3); }
      const tot = we + wn; if (tot <= 0) continue;
      const push = (min - d) * (e.air ? 0.25 : 0.5);
      const ux = dx / d, uz = dz / d;
      const ex = e.x - ux * push * we / tot * 2, ez = e.z - uz * push * we / tot * 2;
      const nx = n.x + ux * push * wn / tot * 2, nz = n.z + uz * push * wn / tot * 2;
      if (isFlying(e) || m.passableW(ex, ez)) { e.x = ex; e.z = ez; }
      if (isFlying(n) || m.passableW(nx, nz)) { n.x = nx; n.z = nz; }
    }
  }
}

// ------------------------------------------------------------ cocoons (eggs, morphs, merges)
function updateCocoon(w, e, dt) {
  const c = e.cocoon;
  c.t += dt;
  if (c.t < c.total) return;
  const P = w.players[e.owner];
  const def = getDef(c.into);
  const n = c.pair ? 2 : 1;
  e.cocoon = null;
  // the cocoon entity itself becomes the first unit
  const hpFrac = 1;
  e.def = def; e.defId = def.id; e.key = def.key; e.air = !!def.air; e.r = def.r;
  e.maxHp = def.hp; e.hp = def.hp * hpFrac; e.maxSh = def.sh || 0; e.sh = e.maxSh; e.maxEn = def.energy || 0; e.en = Math.min(50, e.maxEn);
  e.orders = []; e.mode = null; e.burrowed = false;
  applyUnitUpgrades(w, e);
  w.events.push({ t: 'hatch', id: e.id, x: e.x, z: e.z, owner: e.owner, morph: !!c.morph });
  const spawned = [e];
  for (let i = 1; i < n; i++) spawned.push(w.spawnUnit(e.owner, def.key, e.x + 0.4, e.z + 0.3));
  P.stats.produced += n;
  if (c.rally) for (const u of spawned) Build.sendToRally(w, u, c.rally);
}
