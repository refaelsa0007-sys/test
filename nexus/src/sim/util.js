// Small deterministic math helpers shared by the simulation (no rendering deps).

export function mulberry32(seed) {
  // state lives on the function object so save/load can persist it (f.s)
  const f = function () {
    let a = f.s | 0; a = (a + 0x6d2b79f5) | 0; f.s = a;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.s = seed >>> 0;
  return f;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
export const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
export const angleTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);

export function angleLerp(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

// Hash-based value noise, deterministic given seed.
export function hash2(x, z, seed = 0) {
  let h = (x * 374761393 + z * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

export function valueNoise(x, z, seed = 0) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, z, seed = 0, oct = 4) {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += amp * valueNoise(x * f, z * f, seed + i * 17); f *= 2; amp *= 0.5; }
  return s;
}

// Distance from point to axis-aligned rect (center cx,cz, half size h).
export function distToRect(px, pz, cx, cz, hw, hh = hw) {
  const dx = Math.max(Math.abs(px - cx) - hw, 0);
  const dz = Math.max(Math.abs(pz - cz) - hh, 0);
  return Math.hypot(dx, dz);
}

export function costStr(c) {
  const p = [];
  if (c.m) p.push(c.m + 'm');
  if (c.p) p.push(c.p + 'p');
  if (c.e) p.push(c.e + 'e');
  return p.join(' ');
}
