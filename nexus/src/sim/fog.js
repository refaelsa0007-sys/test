// Per-team fog of war: 0 = unexplored, 1 = explored (fogged), 2 = visible.
// Also tracks detection coverage (detectors, scans) for cloaked/burrowed units.
// Ground units below high ground cannot see onto plateaus (air units can).
export class Fog {
  constructor(map) {
    this.map = map;
    this.w = map.w; this.h = map.h;
    this.vis = new Uint8Array(this.w * this.h);
    this.det = new Uint8Array(this.w * this.h);
    this.version = 0;
  }
  visible(x, z, elevated) {
    const cx = x | 0, cz = z | 0;
    if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return false;
    return this.vis[cz * this.w + cx] === 2;
  }
  explored(x, z) {
    const cx = x | 0, cz = z | 0;
    if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return false;
    return this.vis[cz * this.w + cx] >= 1;
  }
  detected(x, z) {
    const cx = x | 0, cz = z | 0;
    if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return false;
    return this.det[cz * this.w + cx] === 1;
  }
  revealAll() { this.vis.fill(2); }

  stamp(x, z, r, viewerLevel, ignoreLevel) {
    const W = this.w, H = this.h, vis = this.vis, lvl = this.map.level;
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(W - 1, Math.ceil(x + r));
    const z0 = Math.max(0, Math.floor(z - r)), z1 = Math.min(H - 1, Math.ceil(z + r));
    for (let cz = z0; cz <= z1; cz++) {
      const dz = cz + 0.5 - z, dz2 = dz * dz, row = cz * W;
      for (let cx = x0; cx <= x1; cx++) {
        const dx = cx + 0.5 - x;
        if (dx * dx + dz2 > r2) continue;
        const i = row + cx;
        if (!ignoreLevel && lvl[i] === 2 && viewerLevel < 2) continue;
        vis[i] = 2;
      }
    }
  }
  stampDet(x, z, r) {
    const W = this.w, H = this.h, det = this.det, r2 = r * r;
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(W - 1, Math.ceil(x + r));
    const z0 = Math.max(0, Math.floor(z - r)), z1 = Math.min(H - 1, Math.ceil(z + r));
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const dx = cx + 0.5 - x, dz = cz + 0.5 - z;
      if (dx * dx + dz * dz <= r2) det[cz * W + cx] = 1;
    }
  }

  update(world, team) {
    const vis = this.vis;
    for (let i = 0; i < vis.length; i++) if (vis[i] === 2) vis[i] = 1;
    this.det.fill(0);
    if (!world.fogEnabled) vis.fill(2);
    const map = this.map;
    for (const e of world.ents) {
      if (e.dead || e.owner < 0) continue;
      if (world.players[e.owner].team !== team) continue;
      if (e.cat === 'building' && !e.built && e.progress < 0.05) { this.stamp(e.x, e.z, 3, 2, true); continue; }
      let sight = e.def.sight || 8;
      if (e.cocoon) sight = 5;
      if (e.burrowed) sight = Math.min(sight, 5);
      const lv = (e.air || e.def.tall) ? 3 : map.levelAt(e.x, e.z);
      this.stamp(e.x, e.z, sight, lv, e.air || e.def.tall);
      const det = e.def.detector;
      if (det && (e.cat !== 'building' || e.built)) this.stampDet(e.x, e.z, det);
    }
    for (const fx of world.effects) {
      if (fx.type === 'scan' && world.players[fx.owner].team === team) { this.stamp(fx.x, fx.z, fx.r, 3, true); this.stampDet(fx.x, fx.z, fx.r); }
      if (fx.type === 'nuke' && world.players[fx.owner].team === team) this.stamp(fx.x, fx.z, 3, 3, true);
    }
    this.version++;
  }
}
