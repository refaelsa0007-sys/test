// Procedural, deterministic battlefield generation from symmetric templates.
// Produces height field, walkability, buildability, biomes, resource layout and decorations.
import { mulberry32, fbm, clamp, hash2 } from './util.js';

const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

export const MAPS = {
  expanse: {
    id: 'expanse', name: 'Shattered Expanse', players: 4, size: 192, sym: 4, seed: 1337,
    desc: 'A vast four-way battlefield of crystal plateaus, alien forests and the ruins of a fallen civilisation. Exotic rifts glow in the contested crater.',
    // features given for player 0's quadrant; rotated 4-fold around the centre
    start: [30, 30], natural: [64, 34], third: [96, 18, 'exotic'], extraBase: [50, 77],
    plateaus: [{ x: 30, z: 30, r: 23, ramp: [1, 0.35] }, { x: 70, z: 70, r: 7, ramp: [0.7, 0.7] }],
    centerPod: { r: 9 }, basins: [{ x: 96, z: 96, r: 40 }],
    exoticSpots: [[96, 70]],
    mountains: [[44, 60, 30, 82, 4], [80, 40, 86, 22, 3], [118, 58, 126, 44, 3]],
    forests: [[40, 100, 9], [74, 56, 4], [112, 36, 5]],
    ruins: [[82, 82, 6], [128, 66, 5]],
    biomes: [[40, 100, 16, 1], [82, 82, 14, 2], [96, 96, 24, 3]],
  },
  rifts: {
    id: 'rifts', name: 'Twin Rifts', players: 2, size: 160, sym: 2, seed: 4242,
    desc: 'Two fortified plateaus face each other across a scarred industrial valley. Tight chokepoints reward careful positioning.',
    start: [28, 30], natural: [30, 66], third: [70, 22, 'exotic'], extraBase: [24, 112],
    plateaus: [{ x: 28, z: 30, r: 21, ramp: [0.25, 1] }, { x: 58, z: 58, r: 6, ramp: [1, 0.6] }],
    centerPod: { r: 8 }, basins: [{ x: 80, z: 80, r: 30 }],
    exoticSpots: [[66, 92]],
    mountains: [[48, 50, 60, 36, 3], [44, 80, 56, 96, 3], [96, 30, 110, 40, 3]],
    forests: [[16, 90, 7], [86, 50, 5], [110, 18, 6]],
    ruins: [[64, 76, 6], [40, 126, 5]],
    biomes: [[16, 90, 14, 1], [64, 76, 14, 2], [80, 80, 20, 3]],
  },
  crucible: {
    id: 'crucible', name: 'The Crucible', players: 1, size: 144, sym: 4, seed: 777, survival: true,
    desc: 'A lone fortress plateau in the middle of a hostile wasteland. Designed for Survival: hold out against endless assault waves.',
    start: [72, 72], natural: [72, 104], third: [110, 110, 'exotic'], extraBase: null,
    plateaus: [{ x: 72, z: 72, r: 20, ramp: [0, 1] }],
    centerPod: null, basins: [{ x: 20, z: 20, r: 22 }],
    exoticSpots: [], mountains: [[40, 110, 30, 124, 3]], forests: [[30, 60, 8]], ruins: [[110, 72, 6]],
    biomes: [[30, 60, 14, 1], [110, 72, 12, 2]],
    centerStartOnly: true,
  },
};

function rotations(sym, S) {
  const r = [(x, z) => [x, z]];
  if (sym === 2) r.push((x, z) => [S - x, S - z]);
  if (sym === 4) { r.push((x, z) => [S - z, x]); r.push((x, z) => [S - x, S - z]); r.push((x, z) => [z, S - x]); }
  return r;
}
const rotDir = (f, S, dx, dz) => { const a = f(0, 0), b = f(dx, dz); return [b[0] - a[0], b[1] - a[1]]; };

export class GameMap {
  constructor(id) {
    const T = MAPS[id] || MAPS.expanse;
    this.T = T; this.id = T.id; this.name = T.name;
    const S = this.w = this.h = T.size;
    const N = S * S;
    this.height = new Float32Array(N);
    this.walk = new Uint8Array(N);
    this.ramp = new Uint8Array(N);
    this.build = new Uint8Array(N);
    this.level = new Uint8Array(N);
    this.mountain = new Uint8Array(N);
    this.biome = new Uint8Array(N);
    this.occ = new Int32Array(N);       // entity id occupying cell (buildings/resources/blockers)
    this.temp = new Uint8Array(N);      // temporary blockers (barriers)
    this.creep = new Uint8Array(N);     // 0 none, else owner+1
    this.deco = { trees: [], rocks: [], ruins: [], crystals: [], lamps: [], pylons: [] };
    this.bases = []; this.starts = []; this.exotics = [];
    this.generate();
  }

  idx(cx, cz) { return cz * this.w + cx; }
  inside(cx, cz) { return cx >= 0 && cz >= 0 && cx < this.w && cz < this.h; }
  passable(cx, cz) { if (!this.inside(cx, cz)) return false; const i = cz * this.w + cx; return this.walk[i] === 1 && this.occ[i] === 0 && this.temp[i] === 0; }
  passableW(x, z) { return this.passable(Math.floor(x), Math.floor(z)); }
  heightAt(x, z) {
    const S = this.w;
    let fx = x - 0.5, fz = z - 0.5;
    fx = clamp(fx, 0, S - 1.001); fz = clamp(fz, 0, S - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const h = this.height, i = iz * S + ix;
    const a = h[i], b = h[i + 1], c = h[i + S], d = h[i + S + 1];
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  }
  levelAt(x, z) { const cx = clamp(Math.floor(x), 0, this.w - 1), cz = clamp(Math.floor(z), 0, this.h - 1); return this.level[cz * this.w + cx]; }

  generate() {
    const T = this.T, S = this.w, rng = mulberry32(T.seed);
    const R = rotations(T.sym, S);
    const nPlayers = T.sym;
    const H = this.height;
    const plateau = new Float32Array(S * S);
    const seed = T.seed;

    // ---- base height: gentle rolling mid-ground
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      H[z * S + x] = 2.2 + (fbm(x * 0.05, z * 0.05, seed, 3) - 0.5) * 0.8;
    }
    const addCircle = (cx, cz, r, fn) => {
      const r2 = Math.ceil(r + 8);
      for (let z = Math.max(0, Math.floor(cz - r2)); z < Math.min(S, cz + r2); z++)
        for (let x = Math.max(0, Math.floor(cx - r2)); x < Math.min(S, cx + r2); x++) {
          const n = (fbm(x * 0.15, z * 0.15, seed + 9, 2) - 0.5) * 5;
          fn(z * S + x, Math.hypot(x + 0.5 - cx, z + 0.5 - cz) + n * 0.6, x, z);
        }
    };
    // ---- basins: smooth low craters
    const basinPts = [];
    for (const f of R) for (const b of T.basins) {
      const [bx, bz] = f(b.x, b.z);
      if (basinPts.some(p => Math.hypot(p[0] - bx, p[1] - bz) < 2)) continue;
      basinPts.push([bx, bz]);
      addCircle(bx, bz, b.r, (i, d) => { H[i] -= 2.2 * smooth(b.r, b.r - 10, d); });
    }
    // dedupe rotations producing identical points (e.g. centre basin)
    // (applying the same basin 4 times would deepen it) -> normalise
    for (let i = 0; i < S * S; i++) H[i] = Math.max(H[i], -0.4);

    // ---- plateaus (sharp cliffs)
    const plateauList = [];
    for (const f of R) for (const p of T.plateaus) {
      const [px, pz] = f(p.x, p.z);
      const rd = rotDir(f, S, p.ramp[0], p.ramp[1]);
      plateauList.push({ x: px, z: pz, r: p.r, ramp: rd });
    }
    if (T.centerPod) plateauList.push({ x: S / 2, z: S / 2, r: T.centerPod.r, ramps: [[1, 0], [-1, 0], [0, 1], [0, -1]] });
    for (const p of plateauList) {
      addCircle(p.x, p.z, p.r, (i, d) => { plateau[i] = Math.max(plateau[i], smooth(p.r + 0.6, p.r - 0.6, d)); });
    }
    for (let i = 0; i < S * S; i++) if (plateau[i] > 0) H[i] = H[i] * (1 - plateau[i]) + (5.6 + (H[i] - 2.2) * 0.3) * plateau[i];

    // ---- bases (flatten)
    const baseSpots = [];
    for (let pi = 0; pi < R.length; pi++) {
      const f = R[pi];
      const s = f(T.start[0], T.start[1]);
      baseSpots.push({ x: s[0], z: s[1], start: true, player: pi, main: true });
      if (T.natural) { const n = f(T.natural[0], T.natural[1]); baseSpots.push({ x: n[0], z: n[1], natural: pi }); }
      if (T.third) { const t = f(T.third[0], T.third[1]); baseSpots.push({ x: t[0], z: t[1], exotic: T.third[2] === 'exotic' }); }
      if (T.extraBase) { const t = f(T.extraBase[0], T.extraBase[1]); baseSpots.push({ x: t[0], z: t[1] }); }
    }
    // dedupe close spots
    const bases = [];
    for (const b of baseSpots) if (!bases.some(o => Math.hypot(o.x - b.x, o.z - b.z) < 6)) bases.push(b);
    const baseZone = this.baseZone = new Uint8Array(S * S);
    for (const b of bases) {
      const bh = this._hAtRaw(b.x, b.z);
      b.h = bh;
      addCircle(b.x, b.z, 12, (i, d) => { const t = smooth(14, 9, d); H[i] = H[i] * (1 - t) + bh * t; });
      for (let z = Math.floor(b.z - 12); z <= b.z + 12; z++) for (let x = Math.floor(b.x - 12); x <= b.x + 12; x++)
        if (x >= 0 && z >= 0 && x < S && z < S && Math.hypot(x + 0.5 - b.x, z + 0.5 - b.z) < 12) baseZone[z * S + x] = 1;
    }

    // ---- ramps
    const rampCells = [];
    const makeRamp = (px, pz, r, dx, dz) => {
      const L = Math.hypot(dx, dz); dx /= L; dz /= L;
      const topX = px + dx * (r - 3.5), topZ = pz + dz * (r - 3.5);
      const len = 8, wid = 3.2;
      const topH = this._hAtRaw(topX, topZ);
      const botX = px + dx * (r + 4.5), botZ = pz + dz * (r + 4.5);
      const botH = this._hAtRaw(botX + dx * 2, botZ + dz * 2);
      for (let z = Math.floor(pz - r - 12); z < pz + r + 12; z++) for (let x = Math.floor(px - r - 12); x < px + r + 12; x++) {
        if (x < 0 || z < 0 || x >= S || z >= S) continue;
        const rx = x + 0.5 - topX, rz = z + 0.5 - topZ;
        const along = rx * dx + rz * dz, side = -rx * dz + rz * dx;
        if (along >= -0.5 && along <= len && Math.abs(side) <= wid) {
          const i = z * S + x; const t = clamp(along / len, 0, 1);
          H[i] = topH + (botH - topH) * t; this.ramp[i] = 1; rampCells.push(i);
        }
      }
    };
    for (const p of plateauList) {
      if (p.ramp) makeRamp(p.x, p.z, p.r, p.ramp[0], p.ramp[1]);
      if (p.ramps) for (const rr of p.ramps) makeRamp(p.x, p.z, p.r, rr[0], rr[1]);
    }

    // ---- mountains
    for (const f of R) for (const m of T.mountains) {
      const [x1, z1] = f(m[0], m[1]); const [x2, z2] = f(m[2], m[3]); const w = m[4];
      const minx = Math.floor(Math.min(x1, x2) - w - 4), maxx = Math.ceil(Math.max(x1, x2) + w + 4);
      const minz = Math.floor(Math.min(z1, z2) - w - 4), maxz = Math.ceil(Math.max(z1, z2) + w + 4);
      const vx = x2 - x1, vz = z2 - z1, L2 = vx * vx + vz * vz;
      for (let z = Math.max(0, minz); z < Math.min(S, maxz); z++) for (let x = Math.max(0, minx); x < Math.min(S, maxx); x++) {
        const t = clamp(((x + 0.5 - x1) * vx + (z + 0.5 - z1) * vz) / L2, 0, 1);
        const d = Math.hypot(x + 0.5 - (x1 + vx * t), z + 0.5 - (z1 + vz * t));
        const n = fbm(x * 0.2, z * 0.2, seed + 31, 3);
        const ww = w * (0.7 + n * 0.7);
        if (d < ww && !baseZone[z * S + x]) {
          const i = z * S + x;
          this.mountain[i] = 1;
          H[i] = Math.max(H[i], H[i] + (7 + n * 6) * smooth(ww, ww * 0.3, d) + 1.5);
        }
      }
    }
    // map border mountains
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const e = Math.min(x, z, S - 1 - x, S - 1 - z);
      if (e < 3) { const i = z * S + x; this.mountain[i] = 1; H[i] += (3 - e) * 2.5 + fbm(x * 0.3, z * 0.3, seed + 3, 2) * 3; }
    }

    // ---- biomes
    for (const f of R) for (const b of T.biomes) {
      const [bx, bz] = f(b[0], b[1]);
      addCircle(bx, bz, b[2], (i, d) => { if (d < b[2]) this.biome[i] = b[3]; });
    }

    // ---- walkability from slope
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) {
      const i = z * S + x;
      if (this.mountain[i]) { this.walk[i] = 0; continue; }
      if (this.ramp[i]) { this.walk[i] = 1; continue; }
      let maxd = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= S || nz >= S) continue;
        const j = nz * S + nx; if (this.ramp[j] && Math.abs(H[j] - H[i]) < 1.2) continue;
        maxd = Math.max(maxd, Math.abs(H[j] - H[i]));
      }
      this.walk[i] = maxd < 1.0 ? 1 : 0;
      if (!this.walk[i]) H[i] += (hash2(x, z, seed) - 0.5) * 0.6; // rocky cliff jitter
    }

    // ---- resources around bases
    const C = S / 2;
    this.resources = [];
    const blockedForDeco = new Uint8Array(S * S);
    const markArea = (x, z, r) => { for (let zz = Math.floor(z - r); zz <= z + r; zz++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) if (this.inside(xx, zz) && Math.hypot(xx + 0.5 - x, zz + 0.5 - z) <= r) blockedForDeco[zz * S + xx] = 1; };
    for (const b of bases) {
      // minerals sit "behind" the base: away from map centre
      let ax = b.x - C, az = b.z - C; let L = Math.hypot(ax, az);
      if (L < 1) { ax = 0; az = -1; L = 1; }
      ax /= L; az /= L;
      const baseAng = Math.atan2(ax, az);
      b.hx = Math.round(b.x - 2.5) + 2.5; b.hz = Math.round(b.z - 2.5) + 2.5; // HQ centre on grid (size 5)
      b.res = [];
      const nMin = b.exotic ? 6 : 8;
      for (let k = 0; k < nMin; k++) {
        const a = baseAng + (k - (nMin - 1) / 2) * 0.27;
        const rr = 8.2 + (k % 2) * 1.1;
        b.res.push({ type: 'mineral', x: Math.round(b.hx + Math.sin(a) * rr - 1) + 1, z: Math.round(b.hz + Math.cos(a) * rr - 1) + 1 });
      }
      if (b.exotic) for (const s of [-1, 1]) {
        const a = baseAng + s * 1.25; b.res.push({ type: 'exotic', x: Math.round(b.hx + Math.sin(a) * 8.6 - 1) + 1, z: Math.round(b.hz + Math.cos(a) * 8.6 - 1) + 1 });
      }
      for (const s of [-1, 1]) {
        const a = baseAng + s * (b.exotic ? 2.0 : 1.55);
        b.res.push({ type: 'geyser', x: Math.round(b.hx + Math.sin(a) * 9 - 1.5) + 1.5, z: Math.round(b.hz + Math.cos(a) * 9 - 1.5) + 1.5 });
      }
      markArea(b.hx, b.hz, 13);
      for (const r of b.res) this.resources.push(r);
    }
    // standalone exotic rifts
    for (const f of R) for (const e of T.exoticSpots) {
      const [ex, ez] = f(e[0], e[1]);
      for (const o of [[-1.5, 0], [1.5, 0.5]]) this.resources.push({ type: 'exotic', x: Math.round(ex + o[0] - 1) + 1, z: Math.round(ez + o[1] - 1) + 1 });
      markArea(ex, ez, 5);
    }
    this.bases = bases;
    this.starts = bases.filter(b => b.start).map(b => ({ x: b.hx, z: b.hz, base: b }));
    for (const i of rampCells) blockedForDeco[i] = 1;
    for (let i = 0; i < S * S; i++) if (baseZone[i]) blockedForDeco[i] = 1;

    // ---- forests (impassable tree clusters)
    for (const f of R) for (const fo of T.forests) {
      const [fx, fz] = f(fo[0], fo[1]); const r = fo[2];
      for (let z = Math.floor(fz - r); z <= fz + r; z++) for (let x = Math.floor(fx - r); x <= fx + r; x++) {
        if (!this.inside(x, z)) continue; const i = z * S + x;
        const d = Math.hypot(x + 0.5 - fx, z + 0.5 - fz);
        const n = fbm(x * 0.25, z * 0.25, seed + 55, 2);
        if (d < r * (0.55 + n * 0.6) && this.walk[i] && !blockedForDeco[i]) {
          this.walk[i] = 0;
          if (hash2(x, z, seed + 1) < 0.75) this.deco.trees.push({ x: x + 0.5 + (hash2(x, z, 3) - 0.5) * 0.6, z: z + 0.5 + (hash2(x, z, 4) - 0.5) * 0.6, s: 0.8 + hash2(x, z, 5) * 0.9, k: Math.floor(hash2(x, z, 6) * 3) });
        }
      }
    }
    // ---- ruins: broken walls
    for (const f of R) for (const ru of T.ruins) {
      const [rx, rz] = f(ru[0], ru[1]); const r = ru[2];
      const nSeg = 4 + Math.floor(rng() * 3);
      for (let k = 0; k < nSeg; k++) {
        const a = rng() * Math.PI * 2, d = rng() * r;
        const cx = Math.floor(rx + Math.sin(a) * d), cz = Math.floor(rz + Math.cos(a) * d);
        const horiz = rng() < 0.5, len = 2 + Math.floor(rng() * 4);
        for (let j = 0; j < len; j++) {
          const x = cx + (horiz ? j : 0), z = cz + (horiz ? 0 : j);
          if (!this.inside(x, z)) continue; const i = z * S + x;
          if (!this.walk[i] || blockedForDeco[i]) continue;
          this.walk[i] = 0;
          this.deco.ruins.push({ x: x + 0.5, z: z + 0.5, h: 0.8 + rng() * 2.2, k: rng() < 0.25 ? 1 : 0, rot: horiz ? 0 : Math.PI / 2 });
        }
      }
      for (let k = 0; k < 4; k++) { const a = rng() * 6.28, d = rng() * r; this.deco.lamps.push({ x: rx + Math.sin(a) * d, z: rz + Math.cos(a) * d }); }
    }
    // ---- scattered rocks & decorative crystals (non-blocking)
    for (let k = 0; k < S * S / 90; k++) {
      const x = rng() * S, z = rng() * S; const i = Math.floor(z) * S + Math.floor(x);
      if (blockedForDeco[i]) continue;
      if (!this.walk[i] && !this.mountain[i]) continue;
      if (this.mountain[i] || rng() < 0.4) this.deco.rocks.push({ x, z, s: 0.3 + rng() * (this.mountain[i] ? 2.2 : 0.7), r: rng() * 6.28 });
      else if (this.biome[i] === 3 || rng() < 0.1) this.deco.crystals.push({ x, z, s: 0.3 + rng() * 0.6, r: rng() * 6.28 });
    }
    // sparse lone trees in forest biome (blocking single cells)
    for (let k = 0; k < S * 2; k++) {
      const x = Math.floor(rng() * S), z = Math.floor(rng() * S), i = z * S + x;
      if (this.biome[i] !== 1 || !this.walk[i] || blockedForDeco[i]) continue;
      this.walk[i] = 0; this.deco.trees.push({ x: x + 0.5, z: z + 0.5, s: 0.7 + rng() * 0.6, k: Math.floor(rng() * 3) });
    }

    // ---- level classification (for high-ground vision)
    for (let i = 0; i < S * S; i++) this.level[i] = H[i] > 4.3 ? 2 : H[i] > 1.0 ? 1 : 0;
    this.plateau = plateau;

    // ---- buildable
    for (let z = 1; z < S - 1; z++) for (let x = 1; x < S - 1; x++) {
      const i = z * S + x;
      if (!this.walk[i] || this.ramp[i]) continue;
      let ok = true;
      for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) { const j = i + dz * S + dx; if (Math.abs(H[j] - H[i]) > 0.45 || this.ramp[j]) { ok = false; break; } }
      this.build[i] = ok ? 1 : 0;
    }
    // resource cells must be walk-able ground for occupancy bookkeeping
    for (const r of this.resources) {
      const sz = r.type === 'geyser' ? 3 : 2;
      for (let z = Math.floor(r.z - sz / 2); z < r.z + sz / 2; z++) for (let x = Math.floor(r.x - sz / 2); x < r.x + sz / 2; x++) if (this.inside(x, z)) { const i = z * S + x; this.walk[i] = 1; }
    }
    this.ensureConnectivity();
  }

  _hAtRaw(x, z) { const cx = clamp(Math.floor(x), 0, this.w - 1), cz = clamp(Math.floor(z), 0, this.h - 1); return this.height[cz * this.w + cx]; }

  // Flood-fill from the first start; carve corridors to unreachable bases, close isolated pockets.
  ensureConnectivity() {
    const S = this.w;
    const flood = () => {
      const seen = new Uint8Array(S * S);
      const s = this.starts[0] || { x: S / 2, z: S / 2 };
      const q = [Math.floor(s.z + 4) * S + Math.floor(s.x)];
      seen[q[0]] = 1;
      while (q.length) {
        const i = q.pop(); const x = i % S, z = (i / S) | 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz; if (nx < 0 || nz < 0 || nx >= S || nz >= S) continue;
          const j = nz * S + nx; if (seen[j] || !this.walk[j]) continue; seen[j] = 1; q.push(j);
        }
      }
      return seen;
    };
    let seen = flood();
    for (const b of this.bases) {
      const bi = Math.floor(b.hz) * S + Math.floor(b.hx);
      if (seen[bi]) continue;
      // carve towards map centre until reaching reachable region
      let x = b.hx, z = b.hz; const C = S / 2;
      for (let k = 0; k < S; k++) {
        const dx = C - x, dz = C - z, L = Math.hypot(dx, dz) || 1;
        x += dx / L; z += dz / L;
        let hit = false;
        for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
          const cx = Math.floor(x) + ox, cz = Math.floor(z) + oz; if (!this.inside(cx, cz)) continue;
          const i = cz * S + cx; if (seen[i]) hit = true;
          this.walk[i] = 1; this.ramp[i] = 1; this.mountain[i] = 0; this.build[i] = 0;
        }
        if (hit) break;
      }
      seen = flood();
    }
    for (let i = 0; i < S * S; i++) if (this.walk[i] && !seen[i]) { this.walk[i] = 0; this.build[i] = 0; }
  }
}
