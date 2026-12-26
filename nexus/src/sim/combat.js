// Combat engine: targeting, ranges, weapon fire, projectiles, damage model
// (shields -> armour -> health, bonus vs attributes, splash/line splash, bounce,
// hardened shields, guardian field), retaliation and veterancy hooks.
import { upgEff } from '../data/index.js';
import { dist, distToRect } from './util.js';
import { weaponsOf, atkSpeedMult, isCloaked } from './units.js';

const INSTANT = new Set(['melee', 'laser', 'beam', 'flame', 'psi', 'psiblade', 'eruption', 'lance', 'explode', 'drone', 'bullet']);
const PROJ_SPEED = { rocket: 16, missile: 13, shell: 26, artillery: 22, plasma: 20, spine: 22, acid: 14, glaive: 16, brood: 9 };
const MELEE = new Set(['melee', 'psiblade', 'explode']);

export function edgeDist(a, t) {
  if (t.cat !== 'unit') return Math.max(0, distToRect(a.x, a.z, t.x, t.z, t.size / 2) - a.r);
  return Math.max(0, Math.hypot(a.x - t.x, a.z - t.z) - a.r - t.r);
}
export function hitsAir(wp) { return wp.tg.includes('a'); }
export function hitsGround(wp) { return wp.tg.includes('g'); }
export function canHit(wp, t) {
  const isAir = t.air;
  if (t.def.tall) return true;
  return isAir ? hitsAir(wp) : hitsGround(wp);
}
export function canSee(w, e, t) { return w.visibleTo(w.team(e.owner), t); }

export function pickWeapon(w, e, t) {
  if (!t || t.cat === 'resource' || t.owner === e.owner) return -1;
  if (e.cocoon) return -1;
  const W = weaponsOf(e);
  for (let i = 0; i < W.length; i++) {
    const wp = W[i];
    if (wp.burrowedOnly && !e.burrowed) continue;
    if (canHit(wp, t)) return i;
  }
  return -1;
}

export function rangeOf(w, e, wp) {
  let r = wp.rng;
  const up = w.players[e.owner]?.upgrades || {};
  if (e.key === 'spitter' && up.veyr_grooved) r += 1;
  if (e.key === 'lancer' && up.ast_lance) r += 2;
  if (e.cat === 'building' && up.dom_hisec) r += 1;
  if (e.cat === 'unit') r += upgEff(w.players[e.owner], e, 'range');
  return r;
}
export function inRange(w, e, t, wp) {
  if (!wp) return false;
  const d = edgeDist(e, t);
  if (wp.min && d < wp.min) return false;
  return d <= rangeOf(w, e, wp) + (MELEE.has(wp.fx) ? 0.35 : 0.05);
}

// Choose the best target within range. Prefers armed threats, then units, then structures.
export function findTarget(w, e, range) {
  const team = w.team(e.owner);
  const cands = w.hash.query(e.x, e.z, range + 3);
  let best = null, bestS = Infinity;
  for (let i = 0; i < cands.length; i++) {
    const t = cands[i];
    if (t.dead || t.owner < 0 || !w.isEnemy(e.owner, t.owner)) continue;
    if (t.def.internal && t.key === 'creep_node') { if (!w.visibleTo(team, t)) continue; }
    const wi = pickWeapon(w, e, t); if (wi < 0) continue;
    const d = edgeDist(e, t); if (d > range) continue;
    if (!w.visibleTo(team, t)) continue;
    let s = d;
    const armed = t.def.weapons.length > 0 || t.def.abil?.length > 0 && t.def.energy;
    if (t.cat === 'building') s += armed ? 3 : 14;
    else if (!armed) s += t.def.worker ? 4 : 6;
    if (t.cocoon) s += 8;
    s += (t.hp + t.sh) / (t.maxHp + t.maxSh) * 2;
    if (s < bestS) { bestS = s; best = t; }
  }
  return best;
}

export function armorOf(w, t) {
  let a = t.def.armor || 0;
  const p = w.players[t.owner]; if (!p) return a;
  const up = p.upgrades;
  if (t.def.upg?.a) a += up[t.def.upg.a] || 0;
  if (t.cat === 'building' && up.dom_hisec) a += 2;
  if (t.key === 'crusher' && up.veyr_chitin) a += 2;
  if (t.key === 'behemoth' && up.veyr_behemoth_armor) a += 2;
  if (t.cat === 'unit') a += upgEff(p, t, 'armor');
  return a;
}

export function weaponDamage(w, e, wp, t) {
  let d = wp.d;
  const p = w.players[e.owner];
  if (p && e.def.upg?.w) d += (p.upgrades[e.def.upg.w] || 0) * (wp.d >= 20 ? 2 : 1);
  if (wp.b) for (const k in wp.b) if (t.def.attrs.includes(k)) d += wp.b[k];
  if (e.key === 'hellrunner' && p?.upgrades.dom_igniters && t.def.attrs.includes('light')) d += 8;
  if (e.buffs.align > w.time && t.def.attrs.includes('armored')) d += 10;
  if (wp.ramp) d += Math.min(3, e.rampStacks || 0) * 3;
  if (p && e.cat === 'unit') d += upgEff(p, e, 'dmg');
  d *= 1 + 0.1 * (e.rank || 0);
  return d;
}

export function tryFire(w, e, t, wi) {
  if (wi < 0) return;
  const W = weaponsOf(e); const wp = W[wi];
  const ang = Math.atan2(t.x - e.x, t.z - e.z);
  e.aim = ang; e.aimT = w.time + 0.6;
  const turret = e.def.anim === 'tank' || e.cat === 'building';
  if (!turret) e.facing = ang;
  e.lastFire = w.time;
  if (e.cd[wi] > 0) return;
  // prism ray ramp
  if (wp.ramp) { if (e.rampTarget === t.id) e.rampStacks = Math.min(3, (e.rampStacks || 0) + 0.1); else { e.rampTarget = t.id; e.rampStacks = 0; } }
  e.cd[wi] = wp.cd / atkSpeedMult(w, e) * (0.95 + w.rng() * 0.1);
  if (e.cloakOn && e.key !== 'spectre') e.cloakOn = false;
  const multi = wp.multi || 1;
  const dmg = weaponDamage(w, e, wp, t);
  w.events.push({ t: 'fire', id: e.id, tid: t.id, fx: wp.fx, col: wp.col, owner: e.owner, x: e.x, z: e.z, tx: t.x, tz: t.z, air: e.air, tair: t.air, multi, faction: e.faction, key: e.key, wi });
  if (wp.suicide) {
    splash(w, t.x, t.z, wp.splash, wp, e, null, dmg, t);
    applyDamage(w, t, dmg, e, wp);
    w.kill(e, null);
    return;
  }
  if (INSTANT.has(wp.fx)) {
    for (let k = 0; k < multi; k++) hit(w, e, wp, t, t.x, t.z, dmg);
  } else {
    for (let k = 0; k < multi; k++) {
      w.projectiles.push({
        x: e.x, z: e.z, sx: e.x, sz: e.z, tx: t.x, tz: t.z, tid: t.id, fx: wp.fx, col: wp.col, spd: PROJ_SPEED[wp.fx] || 18,
        att: e.id, owner: e.owner, wp, dmg, air: e.air, tair: t.air, t0: w.time, k, bounce: wp.bounce ? wp.bounce - 1 : 0, hitIds: [t.id], faction: e.faction,
        delay: k * 0.12,
      });
    }
  }
}

function hit(w, att, wp, t, x, z, dmg) {
  if (t && !t.dead) applyDamage(w, t, dmg, att, wp);
  if (wp.splash) splash(w, x, z, wp.splash, wp, att, t, dmg, t);
}

export function splash(w, x, z, r, wp, att, primary, dmg, toward) {
  const owner = att ? att.owner : -1;
  const list = w.hash.query(x, z, r + 1);
  const line = wp.line && att;
  let lx = 0, lz = 0, L = 0;
  if (line) { lx = x - att.x; lz = z - att.z; L = Math.hypot(lx, lz) || 1; lx /= L; lz /= L; }
  const cands = line ? w.hash.query((att.x + x) / 2, (att.z + z) / 2, L / 2 + 2).slice() : list.slice();
  for (const t of cands) {
    if (t === primary || t.dead || t.owner < 0) continue;
    if (!wp.ff && !w.isEnemy(owner, t.owner)) continue;
    if (t === att) continue;
    if (!canHit(wp, t)) continue;
    let f;
    if (line) {
      const rx = t.x - att.x, rz = t.z - att.z;
      const along = rx * lx + rz * lz, side = Math.abs(-rx * lz + rz * lx);
      if (along < 0 || along > L + 1 || side > r + t.r * 0.5) continue;
      f = 1;
    } else {
      const d = Math.hypot(t.x - x, t.z - z) - t.r * 0.5;
      if (d > r) continue;
      f = d < r * 0.5 ? 1 : 0.5;
    }
    applyDamage(w, t, dmg * f, att, wp);
  }
}

export function applyDamage(w, t, dmg, att, wp, opts) {
  if (!t || t.dead || t.cat === 'resource') return;
  if (t.invuln) return;
  const ranged = wp && !MELEE.has(wp.fx);
  const hits = wp?.hits || 1;
  let shieldHit = false, total = 0;
  for (let h = 0; h < hits; h++) {
    let d = dmg; // per-hit damage (multi-hit weapons strike several times, armour applies to each)
    if (ranged && t.buffs.guardian > w.time) d = Math.max(0.5, d - 2);
    if (t.sh > 0) {
      const sa = w.players[t.owner]?.upgrades.ast_shields || 0;
      let sd = Math.max(0.5, d - sa);
      if (t.def.hardened) sd = Math.min(sd, t.def.hardened);
      shieldHit = true;
      if (sd <= t.sh) { t.sh -= sd; total += sd; d = 0; }
      else { d = sd - t.sh; total += t.sh; t.sh = 0; }
    }
    if (d > 0) {
      const hd = Math.max(0.5, d - armorOf(w, t));
      t.hp -= hd; total += hd;
    }
  }
  t.lastHit = w.time;
  if (att && att.owner !== t.owner) t.lastAttacker = att.id;
  w.events.push({ t: 'hit', id: t.id, x: t.x, z: t.z, air: t.air, shield: shieldHit, fx: wp?.fx, dmg: total, owner: t.owner, big: t.cat === 'building' });
  if (t.hp <= 0) { w.kill(t, att); return; }
  // alerts
  if (t.owner >= 0 && att && att.owner !== t.owner) {
    w.lastAlert = w.lastAlert || {};
    const k = t.owner;
    if (!w.lastAlert[k] || w.time - w.lastAlert[k] > 12) {
      w.lastAlert[k] = w.time;
      w.events.push({ t: 'alert', player: t.owner, x: t.x, z: t.z, kind: t.def.worker ? 'workers' : t.cat === 'building' ? 'base' : 'army' });
    }
    retaliate(w, t, att);
  }
}

function retaliate(w, t, att) {
  if (!att || att.dead || (att.cat !== 'unit' && att.cat !== 'building')) return;
  const cands = w.hash.query(t.x, t.z, 6);
  for (const u of cands) {
    if (u.owner !== t.owner || u.cat !== 'unit' || u.def.worker || u.cocoon) continue;
    if (u.orders.length) continue;
    if (pickWeapon(w, u, att) < 0) continue;
    if (!w.visibleTo(w.team(u.owner), att)) continue;
    u.orders = [{ type: 'attack', target: att.id, auto: true, lx: u.x, lz: u.z }];
  }
}

export function updateProjectiles(w, dt) {
  const P = w.projectiles;
  let n = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p.delay > 0) { p.delay -= dt; P[n++] = p; continue; }
    const t = w.byId.get(p.tid);
    const homing = p.fx !== 'artillery' && p.fx !== 'shell' && p.fx !== 'brood';
    if (t && !t.dead && homing) { p.tx = t.x; p.tz = t.z; }
    const dx = p.tx - p.x, dz = p.tz - p.z; const D = Math.hypot(dx, dz);
    const step = p.spd * dt;
    if (D <= step + 0.05) {
      p.x = p.tx; p.z = p.tz;
      const att = w.byId.get(p.att) || { owner: p.owner, x: p.sx, z: p.sz, r: 0, id: p.att, def: { attrs: [] }, buffs: {}, dead: true, cat: 'unit', key: '' };
      const tgtOk = t && !t.dead && Math.hypot(t.x - p.x, t.z - p.z) < t.r + 1.2;
      if (tgtOk) applyDamage(w, t, p.dmg, att, p.wp);
      if (p.wp.splash) splash(w, p.x, p.z, p.wp.splash, p.wp, att, tgtOk ? t : null, p.dmg, null);
      w.events.push({ t: 'impact', x: p.x, z: p.z, fx: p.fx, air: p.tair, col: p.col, faction: p.faction });
      if (p.fx === 'brood' && w.players[p.owner]?.alive) {
        const b = w.spawnUnit(p.owner, 'veyr.broodling', p.x, p.z);
        if (t && !t.dead) b.orders = [{ type: 'attack', target: t.id, auto: true }];
      }
      if (p.bounce > 0 && tgtOk) {
        const next = w.hash.query(p.x, p.z, 3.2).find(c => !c.dead && c.owner >= 0 && w.isEnemy(p.owner, c.owner) && !p.hitIds.includes(c.id) && canHit(p.wp, c) && w.visibleTo(w.team(p.owner), c));
        if (next) { P[n++] = { ...p, sx: p.x, sz: p.z, tid: next.id, tx: next.x, tz: next.z, dmg: p.dmg / 3, bounce: p.bounce - 1, hitIds: [...p.hitIds, next.id], tair: next.air }; }
      }
      continue;
    }
    p.x += dx / D * step; p.z += dz / D * step;
    if (w.time - p.t0 > 6) continue;
    P[n++] = p;
  }
  P.length = n;
}

export { isCloaked };
