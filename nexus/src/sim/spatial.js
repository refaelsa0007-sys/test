// Uniform-grid spatial hash rebuilt every tick. Used for neighbour queries
// (collision separation, target acquisition, splash damage, auras).
export class SpatialHash {
  constructor(w, h, cell = 4) {
    this.cell = cell;
    this.cw = Math.ceil(w / cell); this.ch = Math.ceil(h / cell);
    this.heads = new Int32Array(this.cw * this.ch).fill(-1);
    this.next = new Int32Array(4096);
    this.items = [];
    this.out = [];
  }
  clear() { this.heads.fill(-1); this.items.length = 0; }
  insert(e) {
    const n = this.items.length;
    if (n >= this.next.length) { const nn = new Int32Array(this.next.length * 2); nn.set(this.next); this.next = nn; }
    this.items.push(e);
    const cx = Math.min(this.cw - 1, Math.max(0, (e.x / this.cell) | 0));
    const cz = Math.min(this.ch - 1, Math.max(0, (e.z / this.cell) | 0));
    const b = cz * this.cw + cx;
    this.next[n] = this.heads[b]; this.heads[b] = n;
  }
  // Returns a shared array (copy if you need to keep it). Filters by true circle distance + radius.
  query(x, z, r, out = this.out) {
    out.length = 0;
    const c = this.cell;
    const x0 = Math.max(0, ((x - r - 2) / c) | 0), x1 = Math.min(this.cw - 1, ((x + r + 2) / c) | 0);
    const z0 = Math.max(0, ((z - r - 2) / c) | 0), z1 = Math.min(this.ch - 1, ((z + r + 2) / c) | 0);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      for (let i = this.heads[cz * this.cw + cx]; i !== -1; i = this.next[i]) {
        const e = this.items[i];
        const dx = e.x - x, dz = e.z - z, rr = r + e.r;
        if (dx * dx + dz * dz <= rr * rr) out.push(e);
      }
    }
    return out;
  }
}
