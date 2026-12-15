// Economy: worker harvesting loop (travel -> harvest -> carry -> return to depot).
// Minerals & exotic rifts are mined in the open (one worker per node at a time);
// plasma requires a completed extractor that workers enter one at a time.
import { RESOURCE_DEFS } from '../data/index.js';
import { distToRect, dist } from './util.js';
import { moveTo, next, issue } from './units.js';

export function orderGather(w, u, t, queue) {
  if (t.cat === 'resource' && t.key === 'geyser') {
    const ex = t.extractor ? w.get(t.extractor) : null;
    if (!ex || ex.owner !== u.owner) { w.msg(u.owner, 'Build an extractor on the plasma vent first', 'warn'); return; }
    t = ex;
  }
  if (t.cat === 'building' && (!t.def.extractor || t.owner !== u.owner)) return;
  issue(u, { type: 'gather', target: t.id, phase: u.carry ? 'return' : 'go' }, queue);
}

function resInfo(t) {
  if (t.cat === 'building') return RESOURCE_DEFS.geyser;
  return RESOURCE_DEFS[t.key];
}

export function nearestDepot(w, u) {
  let best = null, bd = Infinity;
  for (const b of w.ents) {
    if (b.dead || b.owner !== u.owner || b.cat !== 'building' || !b.def.hq || !b.built) continue;
    const d = dist(u.x, u.z, b.x, b.z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function findAltNode(w, u, t) {
  let best = null, bd = Infinity;
  for (const r of w.ents) {
    if (r.dead || r.cat !== 'resource' || r.key !== t.key || r === t) continue;
    const d = dist(r.x, r.z, t.x, t.z); if (d > 10) continue;
    const busy = r.miner && w.time - r.minerT < 0.5;
    const score = dist(u.x, u.z, r.x, r.z) + (busy ? 6 : 0) + countTargeting(w, r) * 3;
    if (score < bd) { bd = score; best = r; }
  }
  return best;
}
function countTargeting(w, r) { return r.claims || 0; }

function approach(w, u, t, dt, margin = 0.35) {
  const half = t.size / 2;
  const d = distToRect(u.x, u.z, t.x, t.z, half) - u.r;
  if (d <= margin) { u.path = null; return true; }
  // target nearest point on rect boundary
  const px = Math.max(t.x - half - 0.5, Math.min(t.x + half + 0.5, u.x));
  const pz = Math.max(t.z - half - 0.5, Math.min(t.z + half + 0.5, u.z));
  moveTo(w, u, px, pz, dt, 0.05);
  const d2 = distToRect(u.x, u.z, t.x, t.z, half) - u.r;
  return d2 <= margin;
}

export function updateGather(w, u, o, dt) {
  let t = w.get(o.target);
  if (!t || (t.cat === 'building' && (t.depleted || !t.built))) {
    // node depleted: find another of the same kind nearby
    if (o.rkey) { const alt = w.ents.find(r => !r.dead && r.cat === 'resource' && r.key === o.rkey && dist(r.x, r.z, o.lx, o.lz) < 14); if (alt) { o.target = alt.id; return; } }
    if (u.carry) { u.orders[0] = { type: 'return' }; return; }
    next(u); return;
  }
  if (t.cat === 'resource') { o.rkey = t.key; o.lx = t.x; o.lz = t.z; }
  if (o.phase === 'return') { returnCargo(w, u, o, dt, t); return; }
  const info = resInfo(t);
  if (u.carry && u.carryType !== info.rtype) { o.phase = 'return'; return; }
  if (u.carry) { o.phase = 'return'; return; }
  if (o.phase === 'go') {
    if (approach(w, u, t, dt)) {
      // claim the node
      if (t.miner && t.miner !== u.id && w.time - t.minerT < 0.3) {
        if (t.cat === 'resource') { const alt = findAltNode(w, u, t); if (alt && !(alt.miner && w.time - alt.minerT < 0.3)) { o.target = alt.id; return; } }
        return; // wait for the node
      }
      t.miner = u.id; t.minerT = w.time; o.phase = 'mine'; o.timer = info.time;
      if (t.cat === 'building') { u.hidden = true; u.x = t.x; u.z = t.z; }
      u.facing = Math.atan2(t.x - u.x, t.z - u.z);
    }
    return;
  }
  if (o.phase === 'mine') {
    t.miner = u.id; t.minerT = w.time;
    u.mining = true;
    o.timer -= dt;
    if (o.timer > 0) return;
    u.mining = false;
    const node = t.cat === 'building' ? w.get(t.geyser) : t;
    if (!node) { u.hidden = false; next(u); return; }
    const amt = Math.min(info.carry, node.amount);
    node.amount -= amt;
    u.carry = amt; u.carryType = info.rtype;
    t.miner = 0;
    if (t.cat === 'building') {
      u.hidden = false;
      const s = t.size / 2 + u.r + 0.2;
      const dep = nearestDepot(w, u);
      const ang = dep ? Math.atan2(dep.x - t.x, dep.z - t.z) : 0;
      u.x = t.x + Math.sin(ang) * s; u.z = t.z + Math.cos(ang) * s;
      if (node.amount <= 0) { t.depleted = true; w.msg(t.owner, 'Plasma vent depleted', 'warn'); }
    } else if (node.amount <= 0) {
      w.kill(node, null);
      w.events.push({ t: 'depleted', x: node.x, z: node.z });
    }
    o.phase = 'return';
  }
}

function returnCargo(w, u, o, dt, src) {
  const dep = nearestDepot(w, u);
  if (!dep) { o.phase = 'go'; return; }
  if (approach(w, u, dep, dt, 0.4)) {
    deposit(w, u);
    o.phase = 'go';
  }
}

function deposit(w, u) {
  const p = w.players[u.owner];
  const amt = u.carry * (p.incomeMult || 1);
  p.res[u.carryType] += amt;
  p.stats.gathered[u.carryType] += amt;
  w.events.push({ t: 'deposit', id: u.id, rtype: u.carryType, amt, owner: u.owner });
  u.carry = 0; u.carryType = null;
}

export function updateReturn(w, u, o, dt) {
  if (!u.carry) { next(u); return; }
  const dep = nearestDepot(w, u);
  if (!dep) { next(u); return; }
  if (approach(w, u, dep, dt, 0.4)) { deposit(w, u); next(u); }
}

// Workers per resource site, used by AI and UI saturation display.
export function saturation(w, pid) {
  let minersM = 0, minersP = 0;
  for (const e of w.ents) {
    if (e.dead || e.owner !== pid || !e.def.worker) continue;
    const o = e.orders[0];
    if (!o || o.type !== 'gather') continue;
    const t = w.get(o.target);
    if (!t) continue;
    if (t.cat === 'building') minersP++; else minersM++;
  }
  return { m: minersM, p: minersP };
}
