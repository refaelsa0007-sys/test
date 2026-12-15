// Grid A* (8-connected, no corner cutting) with a binary heap, generation-stamped
// scratch buffers (no per-search clearing), partial paths for unreachable goals,
// and line-of-sight string pulling.

export class Pathfinder {
  constructor(map) {
    this.map = map;
    const N = map.w * map.h;
    this.g = new Float32Array(N);
    this.came = new Int32Array(N);
    this.stamp = new Uint32Array(N);
    this.closed = new Uint32Array(N);
    this.gen = 1;
    this.heap = new Int32Array(N * 2);
    this.heapF = new Float32Array(N * 2);
    this.hsize = 0;
    this.expansions = 0;
  }

  push(node, f) {
    let i = this.hsize++;
    const h = this.heap, hf = this.heapF;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hf[p] <= f) break;
      h[i] = h[p]; hf[i] = hf[p]; i = p;
    }
    h[i] = node; hf[i] = f;
  }
  pop() {
    const h = this.heap, hf = this.heapF;
    const top = h[0];
    const n = --this.hsize;
    if (n > 0) {
      const node = h[n], f = hf[n];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && hf[c + 1] < hf[c]) c++;
        if (hf[c] >= f) break;
        h[i] = h[c]; hf[i] = hf[c]; i = c;
      }
      h[i] = node; hf[i] = f;
    }
    return top;
  }

  // Nearest passable cell to (cx,cz) by expanding rings.
  nearestPassable(cx, cz, maxR = 12, fromX, fromZ) {
    const m = this.map;
    if (m.passable(cx, cz)) return [cx, cz];
    let best = null, bestD = Infinity;
    for (let r = 1; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const x = cx + dx, z = cz + dz;
        if (!m.passable(x, z)) continue;
        const d = fromX !== undefined ? Math.hypot(x - fromX, z - fromZ) * 0.35 + Math.hypot(dx, dz) : Math.hypot(dx, dz);
        if (d < bestD) { bestD = d; best = [x, z]; }
      }
      if (best && r >= 2) return best;
    }
    return best;
  }

  // Returns array of world points [x,z,...] (flat) or null.
  find(sx, sz, gx, gz, maxExp = this.map.w * this.map.h) {
    const m = this.map, W = m.w;
    let scx = Math.floor(sx), scz = Math.floor(sz);
    let gcx = Math.floor(gx), gcz = Math.floor(gz);
    if (!m.inside(gcx, gcz)) { gcx = Math.max(0, Math.min(W - 1, gcx)); gcz = Math.max(0, Math.min(m.h - 1, gcz)); }
    if (!m.passable(scx, scz)) { const n = this.nearestPassable(scx, scz, 4); if (!n) return null; scx = n[0]; scz = n[1]; }
    let goalExact = true;
    if (!m.passable(gcx, gcz)) { const n = this.nearestPassable(gcx, gcz, 14, scx, scz); if (!n) return null; gcx = n[0]; gcz = n[1]; goalExact = false; }
    const start = scz * W + scx, goal = gcz * W + gcx;
    if (start === goal) return goalExact ? [gx, gz] : [gcx + 0.5, gcz + 0.5];
    // Direct line of sight shortcut
    if (this.los(sx, sz, gcx + 0.5, gcz + 0.5)) return goalExact ? [gx, gz] : [gcx + 0.5, gcz + 0.5];

    const gen = ++this.gen;
    const G = this.g, came = this.came, stamp = this.stamp, closed = this.closed;
    this.hsize = 0;
    G[start] = 0; stamp[start] = gen; came[start] = -1;
    const hx = (i) => { const x = i % W, z = (i / W) | 0; const dx = Math.abs(x - gcx), dz = Math.abs(z - gcz); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
    this.push(start, hx(start));
    let best = start, bestH = hx(start), exp = 0;
    const walk = m.walk, occ = m.occ, temp = m.temp;
    const pass = (i) => walk[i] === 1 && occ[i] === 0 && temp[i] === 0;
    while (this.hsize > 0) {
      const cur = this.pop();
      if (closed[cur] === gen) continue;
      closed[cur] = gen;
      if (cur === goal) { best = cur; break; }
      if (++exp > maxExp) break;
      const cx = cur % W, cz = (cur / W) | 0;
      const h = hx(cur); if (h < bestH) { bestH = h; best = cur; }
      const gc = G[cur];
      for (let d = 0; d < 8; d++) {
        const dx = DX[d], dz = DZ[d];
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= m.h) continue;
        const ni = nz * W + nx;
        if (!pass(ni) || closed[ni] === gen) continue;
        if (dx !== 0 && dz !== 0 && (!pass(cz * W + nx) || !pass(nz * W + cx))) continue;
        const ng = gc + (dx !== 0 && dz !== 0 ? 1.4142 : 1);
        if (stamp[ni] !== gen || ng < G[ni]) {
          stamp[ni] = gen; G[ni] = ng; came[ni] = cur;
          this.push(ni, ng + hx(ni) * 1.15);
        }
      }
    }
    this.expansions += exp;
    // reconstruct
    const cells = [];
    for (let c = best; c !== -1 && c !== undefined; c = came[c]) { cells.push(c); if (c === start) break; }
    cells.reverse();
    if (cells.length < 1) return null;
    // string pulling
    const pts = [];
    let ax = sx, az = sz;
    let i = 0;
    while (i < cells.length - 1) {
      let j = cells.length - 1;
      for (; j > i + 1; j--) {
        const c = cells[j]; const px = (c % W) + 0.5, pz = ((c / W) | 0) + 0.5;
        if (this.los(ax, az, px, pz)) break;
      }
      const c = cells[j]; const px = (c % W) + 0.5, pz = ((c / W) | 0) + 0.5;
      pts.push(px, pz); ax = px; az = pz; i = j;
    }
    if (best === goal && goalExact) { pts[pts.length - 2] = gx; pts[pts.length - 1] = gz; }
    return pts;
  }

  // Thick line-of-sight check across passable cells.
  los(ax, az, bx, bz) {
    const m = this.map;
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    if (L < 0.01) return true;
    const steps = Math.ceil(L / 0.35);
    const nx = -dz / L * 0.3, nz = dx / L * 0.3;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, x = ax + dx * t, z = az + dz * t;
      if (!m.passableW(x, z) || !m.passableW(x + nx, z + nz) || !m.passableW(x - nx, z - nz)) return false;
    }
    return true;
  }
}
const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];
