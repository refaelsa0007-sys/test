// Special abilities and persistent area effects.
import { ABILITIES, getDef, upgEff } from '../data/index.js';
import { dist } from './util.js';
import { moveTo, next, issue, recomputeSupply, speedOf } from './units.js';
import * as Combat from './combat.js';

export function abilityAvailable(w, e, ab) {
  const A = ABILITIES[ab]; if (!A) return { ok: false };
  const P = w.players[e.owner];
  if (A.res && !P.upgrades[A.res] && !(ab === 'burrow' && e.key === 'lurker')) return { ok: false, why: 'Requires research: ' + (P.F.upgrades[A.res]?.name || A.res) };
  if (A.energy && e.en < A.energy) return { ok: false, why: 'Not enough energy' };
  if (A.cd && e.abCd[ab] > w.time) return { ok: false, why: 'Ability on cooldown' };
  if (A.needNuke && P.nukes < 1) return { ok: false, why: 'No nuke armed (build one at a Nuclear Silo)' };
  if (A.target === 'morph') {
    const into = P.F.units[A.into];
    if (!w.meetsReq(P.id, into.req)) return { ok: false, why: 'Requires ' + into.req.map(r => P.F.buildings[r].name).join(', ') };
  }
  return { ok: true };
}

export function orderAbility(w, P, ents, c) {
  const ab = c.ab; const A = ABILITIES[ab]; if (!A) return;
  const casters = ents.filter(e => e.def.abil.includes(ab) && !e.cocoon);
  if (!casters.length) return;
  // morph: cost check per unit
  if (A.target === 'morph') {
    const into = P.F.units[A.into];
    for (const e of casters) {
      const ok = abilityAvailable(w, e, ab); if (!ok.ok) { w.msg(P.id, ok.why, 'warn'); return; }
      const miss = w.missing(P.id, into.cost); if (miss) { w.msg(P.id, miss, 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
      const sup = into.supply - (e.def.supply || 0);
      if (sup > 0 && P.supply + sup > P.cap) { w.msg(P.id, 'Not enough supply', 'warn'); return; }
      w.pay(P.id, into.cost);
      startMorph(w, e, into);
    }
    recomputeSupply(w, P);
    return;
  }
  if (A.target === 'merge') {
    const ps = casters.filter(e => e.key === 'psion');
    for (let i = 0; i + 1 < ps.length; i += 2) { issue(ps[i], { type: 'follow', target: ps[i + 1].id }); issue(ps[i + 1], { type: 'follow', target: ps[i].id }); }
    if (ps.length < 2) w.msg(P.id, 'Select two Psions to merge', 'warn');
    return;
  }
  if (A.target === 'none' || A.target === 'toggle') {
    for (const e of casters) {
      const ok = abilityAvailable(w, e, ab); if (!ok.ok) { if (casters.length === 1) w.msg(P.id, ok.why, 'warn'); continue; }
      castInstant(w, e, ab);
    }
    return;
  }
  // targeted: pick the best caster (most energy / closest)
  const ready = casters.filter(e => abilityAvailable(w, e, ab).ok);
  if (!ready.length) { const why = abilityAvailable(w, casters[0], ab).why; w.msg(P.id, why || 'Unavailable', 'warn'); w.events.push({ t: 'error', player: P.id }); return; }
  let tx = c.x, tz = c.z;
  const tgt = c.targetId ? w.get(c.targetId) : null;
  if (A.target === 'unit' && !tgt) { w.msg(P.id, 'Must target a unit', 'warn'); return; }
  if (tgt) { tx = tgt.x; tz = tgt.z; }
  // blink: all selected striders blink; other spells: single best caster
  const list = (A.as || ab) === 'blink' ? ready : [ready.sort((a, b) => dist(a.x, a.z, tx, tz) - dist(b.x, b.z, tx, tz) - (b.en - a.en) * 0.05)[0]];
  for (const e of list) {
    const o = { type: 'ability', ab, x: tx, z: tz, target: tgt ? tgt.id : 0 };
    if (e.cat === 'building') { e.orders = [o]; updateAbilityOrder(w, e, o, 0); e.orders = []; }
    else issue(e, o, c.queue);
  }
}

function startMorph(w, e, into) {
  e.cocoon = { into: into.id, t: 0, total: into.time, morph: true, from: e.key };
  e.orders = []; e.path = null; e.burrowed = false;
  if (e.faction === 'veyr') {
    const egg = getDef('veyr.egg');
    e.def = egg; e.defId = egg.id; e.key = 'egg'; e.air = !!e.air; e.maxHp = 200; e.hp = Math.min(e.hp + 50, 200);
  }
  w.events.push({ t: 'morph', id: e.id, x: e.x, z: e.z });
}

export function doMerge(w, a, b) {
  const P = w.players[a.owner];
  const into = P.F.units.radiant;
  b.dead = true; w.events.push({ t: 'remove', id: b.id });
  a.cocoon = { into: into.id, t: 0, total: into.time, morph: true, from: 'psion' };
  a.orders = [];
  w.events.push({ t: 'merge', id: a.id, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  a.x = (a.x + b.x) / 2; a.z = (a.z + b.z) / 2;
}

function castInstant(w, e, ab) {
  const A = ABILITIES[ab];
  const t = w.time;
  switch (A.as || ab) {
    case 'stim': {
      const cost = e.key === 'breacher' ? 20 : 10;
      if (e.hp <= cost) return;
      e.hp -= cost; e.buffs.stim = t + 10;
      break;
    }
    case 'cloak': e.cloakOn = !e.cloakOn; if (e.cloakOn) e.en -= A.energy; break;
    case 'siege': case 'transform': {
      const tgtMode = e.mode ? null : A.mode;
      if (ab === 'transform' && !tgtMode && e.mode === 'ground') {
        // take off: fine anywhere
      } else if (ab === 'transform' && tgtMode === 'ground') {
        if (!w.map.passableW(e.x, e.z)) { w.msg(e.owner, 'Cannot land here', 'warn'); return; }
      }
      const fast = w.players[e.owner].upgrades.dom_siege_tech ? 0.4 : 1;
      if (A.as === 'siege' && e.mode && e.mode !== A.mode) return;
      e.transform = A.time * fast; e.transformTo = tgtMode; e.orders = []; e.path = null;
      w.events.push({ t: 'transform', id: e.id, to: tgtMode });
      break;
    }
    case 'burrow': {
      if (e.burrowed) { e.burrowed = false; w.events.push({ t: 'burrow', id: e.id, on: false, x: e.x, z: e.z }); }
      else { e.burrowed = true; e.orders = []; e.path = null; w.events.push({ t: 'burrow', id: e.id, on: true, x: e.x, z: e.z }); }
      break;
    }
    case 'guardian': {
      e.en -= A.energy;
      w.effects.push({ type: 'guardian', owner: e.owner, src: e.id, x: e.x, z: e.z, r: A.radius, end: t + A.duration });
      break;
    }
    case 'overcharge': e.buffs.overcharge = t + A.duration; e.abCd[ab] = t + A.cd; break;
    case 'alignment': e.buffs.align = t + A.duration; e.abCd[ab] = t + A.cd; break;
  }
  w.events.push({ t: 'ability', ab, id: e.id, x: e.x, z: e.z, owner: e.owner });
}

export function finishTransform(w, e) {
  e.mode = e.transformTo || null;
  const d = e.def;
  e.air = e.mode && d.modes?.[e.mode]?.air !== undefined ? d.modes[e.mode].air : !!d.air;
  e.cd = [0, 0, 0];
  if (!e.air && !w.map.passableW(e.x, e.z)) {
    const n = w.pf.nearestPassable(e.x | 0, e.z | 0, 6); if (n) { e.x = n[0] + 0.5; e.z = n[1] + 0.5; }
  }
}

export function updateAbilityOrder(w, e, o, dt) {
  const A = ABILITIES[o.ab];
  const P = w.players[e.owner];
  const chk = abilityAvailable(w, e, o.ab);
  if (!chk.ok) { w.msg(e.owner, chk.why, 'warn'); next(e); return; }
  let tx = o.x, tz = o.z, tgt = null;
  if (o.target) { tgt = w.get(o.target); if (!tgt) { next(e); return; } tx = tgt.x; tz = tgt.z; }
  const range = A.range || 6;
  const d = dist(e.x, e.z, tx, tz) - (tgt ? tgt.r : 0) - e.r;
  if (d > range) { if (speedOf(w, e) <= 0) { next(e); return; } moveTo(w, e, tx, tz, dt, range * 0.9); return; }
  e.facing = Math.atan2(tx - e.x, tz - e.z);
  const t = w.time;
  if (A.energy) e.en -= A.energy;
  if (A.cd) e.abCd[o.ab] = t + A.cd;
  next(e);
  w.events.push({ t: 'ability', ab: o.ab, id: e.id, x: tx, z: tz, sx: e.x, sz: e.z, owner: e.owner, tid: tgt?.id });
  switch (A.as || o.ab) {
    case 'blink': {
      const m = w.map;
      let bx = tx, bz = tz;
      if (!m.passableW(bx, bz)) { const n = w.pf.nearestPassable(bx | 0, bz | 0, 4); if (!n) return; bx = n[0] + 0.5; bz = n[1] + 0.5; }
      w.events.push({ t: 'blink', id: e.id, x: e.x, z: e.z, tx: bx, tz: bz });
      e.x = e.px = bx; e.z = e.pz = bz; e.path = null;
      break;
    }
    case 'scan': w.effects.push({ type: 'scan', owner: e.owner, x: tx, z: tz, r: A.radius, end: t + A.duration }); w.updateFog(); break;
    case 'nuke': {
      P.nukes--;
      e.channel = { ab: 'nuke', x: tx, z: tz, end: t + 14 };
      w.effects.push({ type: 'nuke', owner: e.owner, src: e.id, x: tx, z: tz, end: t + 14, r: 8 });
      for (const p of w.players) if (w.isEnemy(p.id, e.owner)) w.msg(p.id, 'Nuclear launch detected!', 'alert');
      w.events.push({ t: 'nuke_launch', x: tx, z: tz, owner: e.owner });
      break;
    }
    case 'sunfire': {
      e.channel = { ab: 'sunfire', target: tgt.id, end: t + A.channel };
      break;
    }
    case 'transfuse': if (tgt && tgt.owner === e.owner) { tgt.hp = Math.min(tgt.maxHp, tgt.hp + 75); tgt.regenT = t + 7; } break;
    case 'creep_node': {
      const cx = Math.floor(tx), cz = Math.floor(tz), i = w.map.idx(cx, cz);
      if (w.map.creep[i] !== e.owner + 1 || w.map.occ[i] || !w.map.build[i]) { w.msg(e.owner, 'Must be placed on your biomass', 'warn'); e.en += A.energy; return; }
      w.spawnBuilding(e.owner, 'creep_node', cx, cz, false);
      break;
    }
    case 'fungal': w.effects.push({ type: 'fungal', owner: e.owner, x: tx, z: tz, r: A.radius, end: t + 3, tick: 0 }); break;
    case 'barrier': {
      const cells = [];
      for (let z = Math.floor(tz - 2); z <= tz + 2; z++) for (let x = Math.floor(tx - 2); x <= tx + 2; x++) {
        if (!w.map.inside(x, z)) continue;
        if (Math.hypot(x + 0.5 - tx, z + 0.5 - tz) <= 1.8) { const i = w.map.idx(x, z); if (!w.map.temp[i]) { w.map.temp[i] = 1; cells.push(i); } }
      }
      w.effects.push({ type: 'barrier', owner: e.owner, x: tx, z: tz, r: 1.8, end: t + A.duration, cells });
      // push ground units out of the barrier
      for (const u of w.hash.query(tx, tz, 2.2)) if (u.cat === 'unit' && !u.air) { const a = Math.atan2(u.x - tx, u.z - tz); u.x = tx + Math.sin(a) * 2.6; u.z = tz + Math.cos(a) * 2.6; u.path = null; }
      break;
    }
    case 'tempest': w.effects.push({ type: 'storm', owner: e.owner, x: tx, z: tz, r: A.radius, end: t + 4, hit: {} }); break;
    case 'chrono': if (tgt && tgt.cat === 'building' && tgt.owner === e.owner) tgt.buffs.chrono = t + A.duration; break;
    case 'recall': {
      for (const u of w.hash.query(tx, tz, A.radius).slice()) {
        if (u.owner !== e.owner || u.cat !== 'unit' || u === e || u.cocoon) continue;
        const a = w.rng() * Math.PI * 2, r = 1 + w.rng() * 3;
        w.events.push({ t: 'blink', id: u.id, x: u.x, z: u.z, tx: e.x + Math.sin(a) * r, tz: e.z + Math.cos(a) * r });
        u.x = u.px = e.x + Math.sin(a) * r; u.z = u.pz = e.z + Math.cos(a) * r; u.orders = []; u.path = null;
      }
      break;
    }
    case 'timewarp': w.effects.push({ type: 'timewarp', owner: e.owner, x: tx, z: tz, r: A.radius, end: t + A.duration }); break;
  }
}

export function cancelChannel(w, e) {
  if (!e.channel) return;
  if (e.channel.ab === 'nuke') w.effects = w.effects.filter(f => !(f.type === 'nuke' && f.src === e.id));
  e.channel = null;
}

export function updateChannel(w, e, dt) {
  const c = e.channel;
  if (c.ab === 'sunfire') {
    const t = w.get(c.target);
    if (!t) { e.channel = null; return; }
    e.facing = Math.atan2(t.x - e.x, t.z - e.z);
    if (w.time >= c.end) {
      e.channel = null;
      w.events.push({ t: 'sunfire', id: e.id, tid: t.id, x: e.x, z: e.z, tx: t.x, tz: t.z });
      Combat.applyDamage(w, t, ABILITIES.sunfire.damage, e, { fx: 'sunfire', tg: 'ga' });
    }
    return;
  }
  if (c.ab === 'nuke' && w.time >= c.end) e.channel = null;
}

export function healerTick(w, e, dt) {
  const h = e.def.healer;
  if (e.en < 1) return;
  if ((w.tickN + e.id) % 4 !== 0 && !e.healTarget) return;
  let t = e.healTarget ? w.get(e.healTarget) : null;
  if (!t || t.hp >= t.maxHp || dist(e.x, e.z, t.x, t.z) > h.range + 1) {
    t = null;
    let best = 0;
    for (const u of w.hash.query(e.x, e.z, h.range)) {
      if (u.owner !== e.owner || u.cat !== 'unit' || u === e || !u.def.attrs.includes(h.attr || 'bio') || u.hp >= u.maxHp) continue;
      const miss = u.maxHp - u.hp; if (miss > best) { best = miss; t = u; }
    }
  }
  e.healTarget = t ? t.id : 0;
  if (!t) return;
  const amt = h.rate * dt * 4;
  const heal = Math.min(amt, t.maxHp - t.hp, e.en / h.cost);
  t.hp += heal; e.en -= heal * h.cost;
  e.healing = w.time;
  if ((w.tickN + e.id) % 4 === 0) w.events.push({ t: 'heal', id: e.id, tid: t.id });
}

// ------------------------------------------------------------ persistent area effects
export function updateEffects(w, dt) {
  const t = w.time;
  // clear per-tick aura flags
  const fx = w.effects;
  let n = 0;
  for (const f of fx) {
    if (t >= f.end) { onEffectEnd(w, f); continue; }
    switch (f.type) {
      case 'guardian': {
        const src = w.get(f.src); if (src) { f.x = src.x; f.z = src.z; }
        else { f.end = t; break; }
        for (const u of w.hash.query(f.x, f.z, f.r)) if (u.owner >= 0 && !w.isEnemy(u.owner, f.owner)) u.buffs.guardian = t + 0.2;
        break;
      }
      case 'storm': {
        for (const u of w.hash.query(f.x, f.z, f.r)) {
          if (u.cat !== 'unit' || u.owner < 0) continue;
          const last = f.hit[u.id] || 0;
          if (t - last >= 0.5) { f.hit[u.id] = t; Combat.applyDamage(w, u, 10, w.get(f.src) || { owner: f.owner, id: 0, x: f.x, z: f.z, def: { attrs: [] }, buffs: {}, cat: 'effect' }, { fx: 'psi', tg: 'ga' }); }
        }
        break;
      }
      case 'fungal': {
        f.tick -= dt;
        for (const u of w.hash.query(f.x, f.z, f.r)) {
          if (u.cat !== 'unit' || !w.isEnemy(u.owner, f.owner)) continue;
          u.buffs.root = t + 0.2;
          if (f.tick <= 0) Combat.applyDamage(w, u, 5, { owner: f.owner, id: 0, x: f.x, z: f.z, def: { attrs: [] }, buffs: {}, cat: 'effect' }, { fx: 'acid', tg: 'ga' });
        }
        if (f.tick <= 0) f.tick = 0.5;
        break;
      }
      case 'timewarp':
        for (const u of w.hash.query(f.x, f.z, f.r)) if (u.cat === 'unit' && w.isEnemy(u.owner, f.owner)) u.buffs.slow = t + 0.2;
        break;
      case 'nuke': {
        const src = w.get(f.src);
        if (!src || !src.channel) { f.end = t; f.cancelled = true; w.events.push({ t: 'nuke_cancel', x: f.x, z: f.z }); }
        break;
      }
    }
    fx[n++] = f;
  }
  fx.length = n;
  // oracle cloak field (every 10 ticks)
  if (w.tickN % 10 === 0) {
    for (const e of w.ents) if (e.fieldCloak) e.fieldCloak = false;
    for (const o of w.ents) {
      if (o.dead || !o.def.cloakField) continue;
      for (const u of w.hash.query(o.x, o.z, o.def.cloakField)) if (u.owner === o.owner && u !== o && u.cat === 'unit') u.fieldCloak = true;
    }
  }
}

function onEffectEnd(w, f) {
  if (f.type === 'barrier') for (const i of f.cells) w.map.temp[i] = 0;
  if (f.type === 'nuke' && !f.cancelled) {
    w.events.push({ t: 'nuke', x: f.x, z: f.z });
    const att = w.get(f.src) || { owner: f.owner, id: 0, x: f.x, z: f.z, def: { attrs: [] }, buffs: {}, cat: 'effect' };
    for (const u of w.hash.query(f.x, f.z, f.r).slice()) {
      if (u.dead || u.owner < 0) continue;
      const d = Math.hypot(u.x - f.x, u.z - f.z);
      const k = d < 4 ? 1 : d < 6 ? 0.5 : 0.25;
      Combat.applyDamage(w, u, (300 + (u.cat === 'building' ? 200 : 0)) * k, att, { fx: 'nuke', tg: 'ga' });
    }
  }
}
