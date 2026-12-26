// Procedural model library. Every unit/structure is assembled from primitive parts,
// merged per animation group into single vertex-coloured geometries (2 draw calls per
// group: lit surfaces + emissive glow), cached per (model, team colour).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EXT_PALETTES, EXT_MATS, registerExtModels } from './models_ext.js';

// ------------------------------------------------------------ palettes
export const PALETTES = {
  dominion: { hull: 0x6a737d, hull2: 0x4a525b, dark: 0x23282e, metal: 0x9aa4ae, glow: 0xffa040, glow2: 0xff4a1a, visor: 0x6fd6ff, white: 0xd8dde2, rust: 0x6b4a33, warn: 0xd8a420 },
  veyr: { hull: 0x6b3a4e, hull2: 0x4c2a3d, dark: 0x1d1220, metal: 0xc9b79a, glow: 0x9bff3a, glow2: 0xff3fa0, visor: 0xffe14a, white: 0xd9c7a8, flesh: 0x8a4a5e, chitin: 0x2f2236 },
  astral: { hull: 0xe2dccb, hull2: 0xb9b29e, dark: 0x262b42, metal: 0xd1a648, glow: 0x52e2ff, glow2: 0xb07bff, visor: 0x9ff3ff, white: 0xf4f0e6, gold: 0xd4a64a },
  neutral: { hull: 0x555a60, hull2: 0x3a3e44, dark: 0x1a1c1f, metal: 0x8c9196, glow: 0x46b7ff, glow2: 0x9b5cff, visor: 0x9ff3ff, white: 0xdddddd, rock: 0x4b4640, rock2: 0x37332f },
};
Object.assign(PALETTES, EXT_PALETTES);
const GLOW_KEYS = new Set(['glow', 'glow2', 'visor', 'tglow']);

// ------------------------------------------------------------ part helpers
const P = (t, a, p, c, g = 'body', r, s) => ({ t, a, p: p || [0, 0, 0], c, g, r: r || [0, 0, 0], s });
const box = (w, h, d, x, y, z, c, g, r) => P('box', [w, h, d], [x, y, z], c, g, r);
const cyl = (rt, rb, h, x, y, z, c, g, r, seg = 10) => P('cyl', [rt, rb, h, seg], [x, y, z], c, g, r);
const sph = (rad, x, y, z, c, g, s, r) => P('sph', [rad], [x, y, z], c, g, r, s);
const cone = (rad, h, x, y, z, c, g, r, seg = 8) => P('cone', [rad, h, seg], [x, y, z], c, g, r);
const oct = (rad, x, y, z, c, g, s, r) => P('oct', [rad], [x, y, z], c, g, r, s);
const ico = (rad, x, y, z, c, g, s, r) => P('ico', [rad], [x, y, z], c, g, r, s);
const tor = (rad, tube, x, y, z, c, g, r) => P('tor', [rad, tube], [x, y, z], c, g, r);
const D90 = Math.PI / 2;

// mirrored pair helper
const pair = (fn) => [fn(1), fn(-1)];

// ------------------------------------------------------------ geometry
const geoCache = new Map();
function baseGeo(t, a) {
  const k = t + a.join(',');
  if (geoCache.has(k)) return geoCache.get(k);
  let g;
  switch (t) {
    case 'box': g = new THREE.BoxGeometry(a[0], a[1], a[2]); break;
    case 'cyl': g = new THREE.CylinderGeometry(a[0], a[1], a[2], a[3] || 10); break;
    case 'sph': g = new THREE.SphereGeometry(a[0], 12, 9); break;
    case 'cone': g = new THREE.ConeGeometry(a[0], a[1], a[2] || 8); break;
    case 'oct': g = new THREE.OctahedronGeometry(a[0], 0); break;
    case 'ico': g = new THREE.IcosahedronGeometry(a[0], 0); break;
    case 'tor': g = new THREE.TorusGeometry(a[0], a[1], 6, 18); break;
  }
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  geoCache.set(k, g);
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function partGeo(part, color) {
  const g = baseGeo(part.t, part.a).clone();
  _e.set(part.r[0], part.r[1], part.r[2]);
  _q.setFromEuler(_e);
  _s.set(...(part.s || [1, 1, 1]));
  _m.compose(_v.set(...part.p), _q, _s);
  g.applyMatrix4(_m);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  // subtle per-vertex shading variation by height for richer look
  const pos = g.attributes.position.array;
  for (let i = 0; i < n; i++) {
    const k = 0.86 + Math.min(0.2, Math.max(-0.1, pos[i * 3 + 1] * 0.05));
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// ------------------------------------------------------------ materials
export const MATS = {};
export function initMaterials() {
  for (const f of ['dominion', 'veyr', 'astral', 'neutral']) {
    MATS[f] = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: f === 'veyr' ? 0.75 : f === 'astral' ? 0.35 : 0.5, metalness: f === 'veyr' ? 0.05 : f === 'astral' ? 0.55 : 0.6, flatShading: f !== 'veyr' });
  }
  for (const [f, m] of Object.entries(EXT_MATS)) MATS[f] = new THREE.MeshStandardMaterial({ vertexColors: true, ...m });
  MATS.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  MATS.glow.color.setScalar(2.4);
  MATS.ghostOk = new THREE.MeshBasicMaterial({ color: 0x40ff80, transparent: true, opacity: 0.45, depthWrite: false });
  MATS.ghostBad = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.45, depthWrite: false });
  MATS.holo = new THREE.MeshBasicMaterial({ color: 0x66ccff, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
  MATS.cloak = new THREE.MeshStandardMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.18, roughness: 0.1, metalness: 0.9, depthWrite: false });
}

// ------------------------------------------------------------ model specs
// Each spec: { parts, piv: {group: [x,y,z]}, anim, scale, h (bar height) }
const S = {};

// ===================== IRON DOMINION =====================
function trooperBody(o = {}) {
  const sc = o.sc || 1;
  const parts = [
    box(0.42, 0.42, 0.28, 0, 0.82, 0, o.armor || 'hull'),
    box(0.36, 0.14, 0.26, 0, 0.56, 0, 'dark'),
    ...pair(s => box(0.16, 0.14, 0.3, s * 0.27, 0.98, 0, o.pad || 'team')),
    ...pair(s => box(0.11, 0.34, 0.12, s * 0.3, 0.76, 0.06, 'hull2')),
    sph(0.15, 0, 1.13, 0.01, o.helm || 'hull2', 'body', [1, 1.05, 1.1]),
    box(0.2, 0.05, 0.05, 0, 1.13, 0.13, o.visor || 'visor'),
    box(0.3, 0.32, 0.16, 0, 0.84, -0.2, 'hull2'),
    P('box', [0.13, 0.38, 0.15], [0, -0.2, 0], 'hull2', 'legL'), P('box', [0.13, 0.38, 0.15], [0, -0.2, 0], 'hull2', 'legR'),
    P('box', [0.15, 0.08, 0.22], [0, -0.4, 0.04], 'dark', 'legL'), P('box', [0.15, 0.08, 0.22], [0, -0.4, 0.04], 'dark', 'legR'),
  ];
  return { parts, piv: { legL: [0.11, 0.48, 0], legR: [-0.11, 0.48, 0] }, anim: 'infantry', scale: sc, h: 1.4 };
}
S['dominion.engineer'] = () => { const m = trooperBody({ pad: 'warn', armor: 'hull' }); m.parts.push(box(0.36, 0.42, 0.26, 0, 0.88, -0.25, 'team'), cyl(0.05, 0.05, 0.4, 0.3, 0.78, 0.25, 'metal', 'body', [D90, 0, 0]), sph(0.06, 0.3, 0.78, 0.47, 'glow'), cyl(0.03, 0.03, 0.4, -0.12, 1.25, -0.3, 'metal')); m.carry = true; return m; };
S['dominion.trooper'] = () => { const m = trooperBody(); m.parts.push(box(0.08, 0.1, 0.62, 0.17, 0.82, 0.3, 'dark'), box(0.04, 0.04, 0.12, 0.17, 0.82, 0.66, 'glow')); return m; };
S['dominion.breacher'] = () => { const m = trooperBody({ sc: 1.3, armor: 'hull2', pad: 'team' }); m.parts.push(box(0.5, 0.2, 0.34, 0, 1.0, 0, 'hull'), cyl(0.09, 0.09, 0.7, -0.3, 1.12, 0.1, 'dark', 'body', [D90, 0, 0]), cyl(0.06, 0.06, 0.04, -0.3, 1.12, 0.46, 'glow2', 'body', [D90, 0, 0]), box(0.1, 0.14, 0.4, 0.25, 0.8, 0.25, 'dark')); return m; };
S['dominion.medic'] = () => { const m = trooperBody({ armor: 'white', helm: 'white', pad: 'team' }); m.parts.push(box(0.26, 0.08, 0.02, 0, 0.86, 0.15, 'glow2'), box(0.08, 0.26, 0.02, 0, 0.86, 0.15, 'glow2'), box(0.3, 0.34, 0.2, 0, 0.88, -0.24, 'white'), sph(0.08, 0, 1.12, -0.32, 'glow')); return m; };
S['dominion.spectre'] = () => { const m = trooperBody({ armor: 'dark', helm: 'dark', pad: 'team', visor: 'visor' }); m.parts.push(box(0.05, 0.08, 1.0, 0.18, 0.84, 0.35, 'metal'), box(0.06, 0.06, 0.16, 0.18, 0.92, 0.2, 'visor'), box(0.24, 0.02, 0.02, 0, 1.15, 0.14, 'visor')); return m; };
S['dominion.hellrunner'] = () => ({
  parts: [
    box(0.9, 0.22, 1.6, 0, 0.42, 0, 'hull'), box(0.8, 0.16, 0.6, 0, 0.6, -0.3, 'team'), box(0.7, 0.05, 0.5, 0, 0.75, 0.2, 'dark'),
    ...pair(s => box(0.05, 0.4, 0.05, s * 0.3, 0.78, 0.0, 'metal')), box(0.65, 0.05, 0.05, 0, 0.97, 0.0, 'metal'),
    ...[[0.5, 0.55], [-0.5, 0.55], [0.5, -0.55], [-0.5, -0.55]].map(([x, z]) => cyl(0.24, 0.24, 0.18, x, 0.26, z, 'dark', 'body', [0, 0, D90], 10)),
    cyl(0.1, 0.14, 0.6, 0, 0.62, 0.85, 'metal', 'body', [D90, 0, 0]), cyl(0.09, 0.09, 0.05, 0, 0.62, 1.15, 'glow2', 'body', [D90, 0, 0]),
    ...pair(s => cyl(0.07, 0.07, 0.4, s * 0.25, 0.5, -0.85, 'dark', 'body', [D90, 0, 0])), ...pair(s => sph(0.06, s * 0.25, 0.5, -1.06, 'glow')),
  ], anim: 'vehicle', h: 1.3,
});
S['dominion.bastion'] = () => ({
  parts: [
    box(1.15, 0.38, 1.9, 0, 0.42, 0, 'hull'), box(1.0, 0.16, 1.5, 0, 0.68, -0.05, 'hull2'),
    ...pair(s => box(0.34, 0.42, 2.0, s * 0.68, 0.3, 0, 'dark')), ...pair(s => box(0.36, 0.06, 1.9, s * 0.68, 0.54, 0, 'team')),
    box(0.8, 0.36, 0.9, 0, 0.18, 0, 'hull', 'turret'), box(0.5, 0.18, 0.4, 0, 0.42, -0.25, 'team', 'turret'),
    ...pair(s => cyl(0.07, 0.07, 1.3, s * 0.15, 0.2, 0.95, 'dark', 'turret', [D90, 0, 0])), ...pair(s => cyl(0.05, 0.05, 0.04, s * 0.15, 0.2, 1.6, 'glow', 'turret', [D90, 0, 0])),
    box(0.1, 0.1, 0.1, 0.3, 0.42, 0.2, 'visor', 'turret'),
    ...[[0.75, 0.75], [-0.75, 0.75], [0.75, -0.75], [-0.75, -0.75]].map(([x, z]) => box(0.18, 0.5, 0.18, x * 1.1, 0.0, z * 1.1, 'metal', 'siege', [z > 0 ? -0.5 : 0.5, 0, x > 0 ? 0.5 : -0.5])),
  ], piv: { turret: [0, 0.78, 0], siege: [0, 0.3, 0] }, anim: 'tank', h: 1.6,
});
S['dominion.warhound'] = () => ({
  parts: [
    box(1.0, 0.6, 0.8, 0, 0, 0, 'hull'), box(0.6, 0.3, 0.5, 0, 0.4, 0.05, 'hull2'), box(0.4, 0.1, 0.08, 0, 0.42, 0.32, 'visor'),
    ...pair(s => box(0.36, 0.42, 0.7, s * 0.7, 0.15, 0, 'team')), ...pair(s => [0.12, -0.12].map(z => cyl(0.06, 0.06, 0.06, s * 0.7, 0.2 + z, 0.36, 'glow2', 'body', [D90, 0, 0]))).flat(),
    cyl(0.08, 0.08, 0.7, 0, -0.2, 0.55, 'dark', 'body', [D90, 0, 0]),
    P('box', [0.22, 0.7, 0.28], [0, -0.35, 0], 'hull2', 'legL'), P('box', [0.3, 0.12, 0.45], [0, -0.75, 0.05], 'dark', 'legL'),
    P('box', [0.22, 0.7, 0.28], [0, -0.35, 0], 'hull2', 'legR'), P('box', [0.3, 0.12, 0.45], [0, -0.75, 0.05], 'dark', 'legR'),
  ], piv: { body: [0, 1.25, 0], legL: [0.32, 0.85, 0], legR: [-0.32, 0.85, 0] }, anim: 'walker', h: 2.0,
});
S['dominion.juggernaut'] = () => ({
  parts: [
    box(1.8, 0.6, 2.4, 0, 0.55, 0, 'hull'), ...pair(s => box(0.5, 0.65, 2.6, s * 1.05, 0.38, 0, 'dark')), ...pair(s => box(0.52, 0.08, 2.5, s * 1.05, 0.72, 0, 'team')),
    box(1.6, 0.25, 1.8, 0, 0.95, -0.1, 'hull2'), ...pair(s => sph(0.12, s * 0.6, 1.05, -1.15, 'glow')),
    box(1.3, 0.6, 1.2, 0, 0.25, 0, 'hull', 'turret'), box(0.9, 0.2, 0.6, 0, 0.62, -0.2, 'team', 'turret'),
    ...pair(s => cyl(0.16, 0.2, 1.4, s * 0.45, 0.25, 1.1, 'hull2', 'turret', [D90, 0, 0])), ...pair(s => cyl(0.12, 0.12, 0.06, s * 0.45, 0.25, 1.82, 'glow', 'turret', [D90, 0, 0])),
    box(0.4, 0.3, 0.4, 0, 0.7, 0.3, 'dark', 'turret'), ...pair(s => cyl(0.05, 0.05, 0.5, s * 0.12, 0.8, 0.6, 'metal', 'turret', [D90, 0, 0])),
  ], piv: { turret: [0, 1.15, 0] }, anim: 'tank', h: 2.4,
});
S['dominion.valkyr'] = () => ({
  parts: [
    box(0.5, 0.35, 1.8, 0, 0, 0, 'hull', 'air'), cone(0.28, 0.7, 0, 0, 1.25, 'hull2', 'air', [D90, 0, 0]), box(0.3, 0.15, 0.4, 0, 0.22, 0.45, 'visor', 'air'),
    ...pair(s => box(1.1, 0.06, 0.7, s * 0.75, 0, -0.2, 'team', 'air', [0, 0, s * 0.08])), ...pair(s => cyl(0.14, 0.12, 0.8, s * 0.38, -0.05, -0.75, 'dark', 'air', [D90, 0, 0])),
    ...pair(s => cyl(0.1, 0.1, 0.05, s * 0.38, -0.05, -1.17, 'glow', 'air', [D90, 0, 0])), ...pair(s => box(0.05, 0.4, 0.4, s * 0.3, 0.25, -0.8, 'hull2', 'air')),
    box(0.8, 0.6, 0.7, 0, 1.2, 0, 'hull', 'ground'), box(0.5, 0.2, 0.3, 0, 1.6, 0.2, 'visor', 'ground'), ...pair(s => box(0.25, 0.25, 0.9, s * 0.55, 1.25, 0.3, 'team', 'ground')),
    ...pair(s => cyl(0.06, 0.06, 0.6, s * 0.55, 1.15, 0.85, 'dark', 'ground', [D90, 0, 0])),
    P('box', [0.22, 0.9, 0.26], [0, -0.45, 0], 'hull2', 'legL'), P('box', [0.22, 0.9, 0.26], [0, -0.45, 0], 'hull2', 'legR'),
  ], piv: { legL: [0.25, 0.9, 0], legR: [-0.25, 0.9, 0] }, anim: 'air', modes: true, h: 1.6,
});
S['dominion.raptor'] = () => ({
  parts: [
    box(0.7, 0.45, 1.6, 0, 0, 0, 'hull'), cone(0.35, 0.6, 0, -0.02, 1.08, 'hull2', 'body', [D90, 0, 0]), box(0.45, 0.2, 0.4, 0, 0.18, 0.55, 'visor'),
    ...pair(s => box(0.9, 0.08, 0.5, s * 0.75, 0.05, -0.1, 'team')), ...pair(s => cyl(0.26, 0.26, 0.45, s * 1.25, 0.05, -0.1, 'dark', 'body')),
    ...pair(s => cyl(0.22, 0.22, 0.04, s * 1.25, -0.2, -0.1, 'glow')), ...pair(s => box(0.18, 0.18, 0.7, s * 0.45, -0.25, 0.2, 'hull2')),
    box(0.1, 0.5, 0.5, 0, 0.3, -0.7, 'team'),
  ], anim: 'air', h: 1.5,
});
S['dominion.dreadnought'] = () => ({
  parts: [
    box(1.6, 0.8, 4.6, 0, 0, 0, 'hull'), box(1.2, 0.5, 1.6, 0, 0.1, 2.9, 'hull2'), cone(0.6, 1.0, 0, 0.1, 4.2, 'hull', 'body', [D90, 0, 0], 4),
    box(0.7, 0.9, 1.0, 0, 0.8, -0.8, 'hull2'), box(0.6, 0.12, 0.3, 0, 1.1, -0.35, 'visor'), ...pair(s => box(1.0, 0.3, 2.6, s * 1.1, -0.1, -0.2, 'team')),
    ...[-0.6, 0, 0.6].map(x => cyl(0.25, 0.3, 0.5, x, 0, -2.45, 'dark', 'body', [D90, 0, 0])), ...[-0.6, 0, 0.6].map(x => cyl(0.22, 0.22, 0.05, x, 0, -2.72, 'glow', 'body', [D90, 0, 0])),
    ...pair(s => box(0.3, 0.2, 0.6, s * 0.6, 0.48, 1.2, 'dark')), ...pair(s => box(0.12, 0.12, 0.12, s * 1.6, -0.1, 0.8, 'glow2')),
    box(0.08, 0.4, 3.6, 0, 0.45, 0.3, 'metal'),
  ], anim: 'air', h: 2.2,
});
// --- Dominion structures
S['dominion.command_hub'] = () => ({
  parts: [
    cyl(2.5, 2.6, 0.7, 0, 0.35, 0, 'hull2', 'body', null, 8), cyl(2.1, 2.3, 1.4, 0, 1.4, 0, 'hull', 'body', null, 8), cyl(1.4, 1.7, 0.8, 0, 2.5, 0, 'hull2', 'body', null, 8),
    cyl(2.32, 2.32, 0.12, 0, 1.6, 0, 'team', 'body', null, 8), box(1.4, 0.8, 0.2, 0, 0.9, 2.15, 'dark'), box(1.2, 0.08, 0.05, 0, 1.25, 2.27, 'glow'),
    ...[0, 1, 2, 3].map(i => box(0.5, 0.5, 0.5, Math.sin(i * D90 + 0.78) * 2.0, 2.1, Math.cos(i * D90 + 0.78) * 2.0, 'dark')),
    ...[0, 1, 2, 3].map(i => sph(0.1, Math.sin(i * D90 + 0.78) * 2.2, 2.4, Math.cos(i * D90 + 0.78) * 2.2, 'glow')),
    cyl(0.12, 0.12, 1.4, 0.7, 3.2, 0.3, 'metal'), cyl(0.04, 0.04, 1.0, -0.8, 3.3, -0.4, 'metal'), sph(0.08, -0.8, 3.85, -0.4, 'glow2'),
    cyl(0.7, 0.05, 0.3, 0, 0.3, 0, 'metal', 'spin', [0.5, 0, 0]), box(0.1, 0.4, 0.1, 0, 0.1, 0, 'metal', 'spin'),
  ], piv: { spin: [0.7, 3.9, 0.3] }, anim: 'building', h: 4.2,
});
S['dominion.supply_depot'] = () => ({ parts: [box(1.8, 0.7, 1.8, 0, 0.35, 0, 'hull'), box(1.5, 0.25, 1.5, 0, 0.82, 0, 'hull2'), ...pair(s => box(1.82, 0.12, 0.2, 0, 0.5, s * 0.6, 'warn')), box(0.5, 0.1, 0.5, 0, 0.98, 0, 'glow'), ...pair(s => box(0.15, 0.4, 0.15, s * 0.7, 1.0, s * 0.7, 'dark'))], anim: 'building', h: 1.6 });
S['dominion.refinery'] = () => ({ parts: [cyl(1.4, 1.5, 0.5, 0, 0.25, 0, 'hull2', 'body', null, 8), ...pair(s => cyl(0.5, 0.5, 1.8, s * 0.75, 1.3, 0, 'hull')), ...pair(s => cyl(0.52, 0.52, 0.12, s * 0.75, 1.7, 0, 'team')), box(1.6, 0.18, 0.2, 0, 2.0, 0, 'metal'), cyl(0.12, 0.12, 1.2, 0, 1.0, 0.9, 'metal'), sph(0.22, 0, 1.0, 0, 'glow')], anim: 'building', h: 2.6 });
S['dominion.barracks'] = () => ({ parts: [box(2.8, 1.5, 2.6, 0, 0.75, 0, 'hull'), box(2.9, 0.25, 2.7, 0, 1.6, 0, 'hull2'), box(1.2, 1.0, 0.1, 0, 0.6, 1.32, 'dark'), box(1.0, 0.06, 0.06, 0, 1.15, 1.36, 'glow'), ...pair(s => box(0.3, 1.8, 0.3, s * 1.3, 0.9, 1.2, 'team')), box(0.8, 0.6, 0.8, 0.7, 2.0, -0.6, 'hull2'), cyl(0.05, 0.05, 1.2, -1.0, 2.2, -0.8, 'metal'), box(0.5, 0.3, 0.02, -0.75, 2.6, -0.8, 'team')], anim: 'building', h: 2.4 });
S['dominion.engineering_bay'] = () => ({ parts: [box(2.8, 1.2, 2.8, 0, 0.6, 0, 'hull'), sph(1.1, 0, 1.2, 0, 'hull2', 'body', [1, 0.6, 1]), box(2.85, 0.15, 0.3, 0, 1.1, 1.0, 'team'), box(0.6, 0.6, 0.1, 0, 0.5, 1.42, 'glow'), cyl(0.06, 0.06, 1.2, 0.9, 1.8, 0.9, 'metal'), sph(0.1, 0.9, 2.4, 0.9, 'glow2')], anim: 'building', h: 2.4 });
S['dominion.sentinel_turret'] = () => ({ parts: [cyl(0.85, 1.0, 0.7, 0, 0.35, 0, 'hull2', 'body', null, 8), cyl(0.9, 0.9, 0.1, 0, 0.72, 0, 'warn', 'body', null, 8), box(0.9, 0.55, 0.9, 0, 0, 0, 'hull', 'turret'), ...pair(s => cyl(0.08, 0.08, 1.1, s * 0.25, 0, 0.7, 'dark', 'turret', [D90, 0, 0])), ...pair(s => cyl(0.06, 0.06, 0.05, s * 0.25, 0, 1.25, 'glow', 'turret', [D90, 0, 0])), box(0.3, 0.12, 0.12, 0, 0.2, 0.46, 'visor', 'turret')], piv: { turret: [0, 1.05, 0] }, anim: 'tank', h: 1.7 });
S['dominion.war_factory'] = () => ({ parts: [box(2.9, 1.9, 2.7, 0, 0.95, 0, 'hull'), box(1.6, 1.4, 0.12, 0, 0.75, 1.36, 'dark'), box(1.6, 0.1, 0.1, 0, 1.5, 1.42, 'warn'), box(3.0, 0.2, 0.6, 0, 2.0, -0.6, 'team'), ...pair(s => box(0.15, 1.2, 0.15, s * 1.2, 2.5, 0.6, 'metal')), box(2.6, 0.15, 0.15, 0, 3.05, 0.6, 'metal'), box(0.3, 0.5, 0.3, 0.4, 2.7, 0.6, 'warn'), cyl(0.3, 0.3, 0.8, -1.0, 2.3, -0.8, 'hull2'), sph(0.1, -1.0, 2.8, -0.8, 'glow')], anim: 'building', h: 3.2 });
S['dominion.armory'] = () => ({ parts: [box(2.7, 1.3, 2.7, 0, 0.65, 0, 'hull'), box(2.4, 0.7, 1.6, 0, 1.6, -0.4, 'hull2'), ...[[-0.8, 0.9], [0.1, 0.9], [0.9, 0.9]].map(([x, z]) => box(0.6, 0.5, 0.6, x, 1.55, z, 'team')), box(1.2, 0.06, 0.06, 0, 0.9, 1.37, 'glow'), cyl(0.08, 0.08, 1.4, -1.0, 2.3, -1.0, 'metal')], anim: 'building', h: 2.4 });
S['dominion.aerodrome'] = () => ({ parts: [box(2.9, 0.5, 2.9, 0, 0.25, 0, 'hull2'), cyl(1.1, 1.1, 0.06, 0, 0.53, 0.2, 'warn', 'body', null, 16), cyl(0.9, 0.9, 0.08, 0, 0.54, 0.2, 'dark', 'body', null, 16), box(0.8, 2.4, 0.8, -1.0, 1.4, -1.0, 'hull'), box(1.0, 0.5, 1.0, -1.0, 2.8, -1.0, 'visor'), ...[[1.3, 1.3], [-1.3, 1.3], [1.3, -1.3]].map(([x, z]) => sph(0.08, x, 0.6, z, 'glow')), box(0.5, 0.1, 0.5, -1.0, 3.1, -1.0, 'team')], anim: 'building', h: 3.4 });
S['dominion.fusion_core'] = () => ({ parts: [box(2.8, 0.6, 2.8, 0, 0.3, 0, 'hull2'), ...[0, 1, 2, 3].map(i => box(0.4, 1.8, 0.4, Math.sin(i * D90 + 0.78) * 1.1, 1.2, Math.cos(i * D90 + 0.78) * 1.1, 'hull')), sph(0.7, 0, 1.5, 0, 'glow2'), tor(1.0, 0.08, 0, 0, 0, 'team', 'spin', [D90, 0, 0]), tor(0.85, 0.06, 0, 0, 0, 'metal', 'spin2', [0.3, 0, 0])], piv: { spin: [0, 1.5, 0], spin2: [0, 1.5, 0] }, anim: 'building', h: 2.6 });
S['dominion.nuclear_silo'] = () => ({ parts: [cyl(0.9, 1.0, 0.6, 0, 0.3, 0, 'hull', 'body', null, 10), cyl(0.7, 0.7, 0.1, 0, 0.65, 0, 'warn', 'body', null, 10), box(0.6, 0.06, 1.3, 0.32, 0.72, 0, 'dark'), box(0.6, 0.06, 1.3, -0.32, 0.72, 0, 'dark'), sph(0.1, 0.7, 0.9, 0.7, 'glow2'), cyl(0.04, 0.04, 0.6, 0.7, 0.6, 0.7, 'metal')], anim: 'building', h: 1.2 });

// ===================== VEYR COLLECTIVE =====================
function insectLegs(n, len, spread, y, c = 'chitin', thick = 0.06) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * spread;
    out.push(P('box', [len, thick, thick], [len / 2, 0, z], c, 'legL', [0, 0, -0.5]));
    out.push(P('box', [len, thick, thick], [-len / 2, 0, z], c, 'legR', [0, 0, 0.5]));
  }
  return out;
}
S['veyr.drone'] = () => ({ parts: [sph(0.3, 0, 0.35, 0, 'flesh', 'body', [1, 0.8, 1.3]), sph(0.28, 0, 0.45, -0.05, 'chitin', 'body', [1.05, 0.6, 1.2]), sph(0.15, 0, 0.35, 0.38, 'hull2'), ...pair(s => cone(0.05, 0.25, s * 0.08, 0.3, 0.55, 'white', 'body', [D90, 0, s * 0.3])), ...pair(s => sph(0.04, s * 0.09, 0.42, 0.48, 'visor')), sph(0.08, 0, 0.62, -0.2, 'glow'), ...insectLegs(3, 0.35, 0.22, 0)], piv: { legL: [0.18, 0.28, 0], legR: [-0.18, 0.28, 0] }, anim: 'beast', h: 0.9, carry: true });
S['veyr.vesicle'] = () => ({ parts: [sph(0.85, 0, 0, 0, 'flesh', 'body', [1, 0.8, 1.15]), sph(0.6, 0, 0.35, 0, 'chitin', 'body', [1.2, 0.6, 1.3]), ...[0, 1, 2, 3, 4].map(i => sph(0.12, Math.sin(i * 1.25) * 0.7, 0.1, Math.cos(i * 1.25) * 0.75, 'glow')), ...[0, 1, 2, 3, 4, 5].map(i => cone(0.08, 0.9, Math.sin(i * 1.05) * 0.4, -0.9, Math.cos(i * 1.05) * 0.4, 'hull2', 'tent', [Math.PI, 0, 0])), sph(0.12, 0, -0.1, 0.95, 'visor')], piv: { tent: [0, 0, 0] }, anim: 'floater', h: 1.6 });
S['veyr.swarmling'] = () => ({ parts: [sph(0.22, 0, 0.32, 0, 'flesh', 'body', [0.9, 0.8, 1.6]), sph(0.15, 0, 0.36, 0.33, 'chitin', 'body', [1, 0.8, 1.2]), ...[0, 1, 2].map(i => cone(0.05, 0.25, 0, 0.5, -0.1 + i * 0.15, 'team', 'body', [-0.5, 0, 0])), ...pair(s => cone(0.03, 0.2, s * 0.08, 0.32, 0.5, 'white', 'body', [D90, 0, 0])), ...pair(s => sph(0.03, s * 0.07, 0.4, 0.45, 'glow')), ...insectLegs(2, 0.28, 0.3, 0)], piv: { legL: [0.12, 0.25, 0], legR: [-0.12, 0.25, 0] }, anim: 'beast', h: 0.7 });
S['veyr.bloater'] = () => ({ parts: [sph(0.42, 0, 0.55, -0.05, 'glow', 'body', [1, 0.9, 1.1]), sph(0.44, 0, 0.5, 0, 'hull2', 'body', [0.6, 0.6, 1.0]), sph(0.15, 0, 0.35, 0.4, 'chitin'), ...insectLegs(2, 0.25, 0.3, 0)], piv: { legL: [0.15, 0.22, 0], legR: [-0.15, 0.22, 0] }, anim: 'beast', h: 1.1 });
S['veyr.spitter'] = () => ({ parts: [sph(0.3, 0, 0.35, -0.15, 'flesh', 'body', [1, 0.7, 1.4]), cyl(0.16, 0.22, 0.8, 0, 0.8, 0.1, 'flesh', 'body', [0.3, 0, 0]), sph(0.4, 0, 1.25, 0.25, 'team', 'body', [1.2, 0.9, 0.3], [0.4, 0, 0]), sph(0.17, 0, 1.15, 0.38, 'chitin'), ...pair(s => sph(0.04, s * 0.08, 1.2, 0.52, 'glow')), ...[0, 1, 2, 3].map(i => cone(0.04, 0.3, (i - 1.5) * 0.15, 1.35, 0.1, 'white', 'body', [-0.6, 0, 0])), ...insectLegs(2, 0.3, 0.35, 0)], piv: { legL: [0.2, 0.25, -0.15], legR: [-0.2, 0.25, -0.15] }, anim: 'beast', h: 1.5 });
S['veyr.lurker'] = () => ({ parts: [sph(0.5, 0, 0.45, 0, 'chitin', 'body', [1.2, 0.6, 1.4]), sph(0.3, 0, 0.4, 0.55, 'flesh'), ...[0, 1, 2, 3, 4].map(i => cone(0.08, 0.7, Math.sin(i * 1.3) * 0.3, 0.8, Math.cos(i * 1.3) * 0.3 - 0.1, 'white', 'body', [Math.cos(i * 1.3) * -0.5, 0, Math.sin(i * 1.3) * 0.5])), ...pair(s => sph(0.05, s * 0.12, 0.5, 0.8, 'glow')), ...insectLegs(3, 0.45, 0.3, 0)], piv: { legL: [0.35, 0.3, 0], legR: [-0.35, 0.3, 0] }, anim: 'beast', h: 1.2 });
S['veyr.crusher'] = () => ({ parts: [sph(0.6, 0, 0.7, 0, 'flesh', 'body', [1, 0.8, 1.4]), sph(0.62, 0, 0.85, -0.1, 'chitin', 'body', [1.1, 0.6, 1.3]), sph(0.32, 0, 0.6, 0.85, 'chitin'), ...pair(s => cone(0.1, 0.6, s * 0.2, 0.75, 1.2, 'white', 'body', [1.2, 0, 0])), ...[0, 1, 2].map(i => box(0.8, 0.1, 0.3, 0, 1.25 - i * 0.05, -0.4 + i * 0.35, 'team', 'body', [0, 0, 0])), ...pair(s => sph(0.05, s * 0.15, 0.7, 1.1, 'glow')), ...insectLegs(2, 0.45, 0.8, 0, 'chitin', 0.14)], piv: { legL: [0.4, 0.45, 0], legR: [-0.4, 0.45, 0] }, anim: 'beast', h: 1.6 });
S['veyr.matriarch'] = () => ({ parts: [sph(0.45, 0, 0.6, -0.3, 'flesh', 'body', [1, 0.8, 1.3]), cyl(0.2, 0.3, 1.0, 0, 1.2, 0.05, 'flesh', 'body', [0.2, 0, 0]), sph(0.5, 0, 1.85, 0.2, 'team', 'body', [1.3, 0.9, 0.35], [0.3, 0, 0]), sph(0.2, 0, 1.75, 0.35, 'chitin'), ...pair(s => sph(0.05, s * 0.1, 1.78, 0.52, 'glow')), ...pair(s => cone(0.07, 0.8, s * 0.4, 1.2, 0.45, 'white', 'body', [1.0, 0, s * 0.3])), ...[0, 1, 2].map(i => cone(0.06, 0.5, (i - 1) * 0.25, 2.2, 0.1, 'white', 'body', [-0.4, 0, 0])), ...insectLegs(3, 0.5, 0.35, 0, 'chitin', 0.08)], piv: { legL: [0.3, 0.45, -0.3], legR: [-0.3, 0.45, -0.3] }, anim: 'beast', h: 2.3 });
S['veyr.plaguebearer'] = () => ({ parts: [sph(0.55, 0, 0.45, 0, 'flesh', 'body', [1, 0.7, 1.5]), ...[0, 1, 2, 3, 4, 5].map(i => sph(0.12, Math.sin(i * 1.7) * 0.35, 0.75, Math.cos(i * 1.7) * 0.5, 'glow')), sph(0.25, 0, 0.55, 0.75, 'chitin'), ...[0, 1, 2, 3].map(i => cone(0.04, 0.5, (i - 1.5) * 0.15, 0.3, 0.95, 'hull2', 'tent', [1.4, 0, 0]))], piv: { tent: [0, 0, 0] }, anim: 'floater', ground: true, h: 1.3 });
S['veyr.wyvern'] = () => ({ parts: [sph(0.3, 0, 0, 0, 'flesh', 'body', [0.8, 0.6, 1.8]), sph(0.18, 0, 0.05, 0.55, 'chitin'), ...pair(s => sph(0.04, s * 0.08, 0.08, 0.7, 'glow')), cone(0.12, 0.9, 0, 0, -0.9, 'hull2', 'body', [-D90, 0, 0]), sph(0.08, 0, 0, -1.35, 'glow2'), P('box', [1.1, 0.04, 0.6], [0.55, 0, 0], 'team', 'wingL', [0, 0, 0]), P('box', [1.1, 0.04, 0.6], [-0.55, 0, 0], 'team', 'wingR', [0, 0, 0]), P('box', [0.06, 0.06, 0.6], [0.9, 0.04, 0.1], 'white', 'wingL'), P('box', [0.06, 0.06, 0.6], [-0.9, 0.04, 0.1], 'white', 'wingR')], piv: { wingL: [0.2, 0.05, 0.1], wingR: [-0.2, 0.05, 0.1] }, anim: 'flyer', h: 1.2 });
S['veyr.devourer'] = () => ({ parts: [sph(0.5, 0, 0, 0, 'chitin', 'body', [1.1, 0.7, 1.3]), sph(0.35, 0, -0.1, 0.5, 'flesh'), ...pair(s => cone(0.1, 0.6, s * 0.25, -0.1, 0.95, 'white', 'body', [D90, 0, s * -0.2])), ...pair(s => sph(0.06, s * 0.12, 0, 0.8, 'glow')), P('box', [1.0, 0.05, 0.8], [0.5, 0, 0], 'team', 'wingL'), P('box', [1.0, 0.05, 0.8], [-0.5, 0, 0], 'team', 'wingR'), sph(0.15, 0, 0.35, -0.2, 'glow2')], piv: { wingL: [0.4, 0.1, -0.1], wingR: [-0.4, 0.1, -0.1] }, anim: 'flyer', h: 1.4 });
S['veyr.leviathan'] = () => ({ parts: [sph(1.0, 0, 0, 0, 'flesh', 'body', [1, 0.7, 1.8]), sph(0.95, 0, 0.35, -0.1, 'chitin', 'body', [1.05, 0.5, 1.7]), ...[0, 1, 2, 3].map(i => sph(0.25, (i % 2 ? 0.5 : -0.5), -0.55, -0.6 + Math.floor(i / 2) * 0.9, 'glow')), sph(0.4, 0, 0, 1.6, 'hull2'), ...pair(s => sph(0.07, s * 0.2, 0.1, 1.95, 'visor')), P('box', [1.6, 0.06, 1.2], [0.8, 0, 0], 'team', 'wingL'), P('box', [1.6, 0.06, 1.2], [-0.8, 0, 0], 'team', 'wingR'), ...[0, 1, 2].map(i => cone(0.1, 0.9, (i - 1) * 0.3, -0.7, -1.2, 'hull2', 'tent', [Math.PI, 0, 0]))], piv: { wingL: [0.8, 0.2, 0], wingR: [-0.8, 0.2, 0], tent: [0, 0, 0] }, anim: 'flyer', slowFlap: true, h: 2.2 });
S['veyr.behemoth'] = () => ({ parts: [sph(0.9, 0, 1.2, 0, 'flesh', 'body', [1, 0.85, 1.5]), sph(0.95, 0, 1.45, -0.2, 'chitin', 'body', [1.05, 0.6, 1.4]), sph(0.45, 0, 1.1, 1.25, 'chitin'), ...pair(s => cone(0.12, 1.6, s * 0.55, 1.6, 1.3, 'white', 'body', [1.3, 0, s * -0.4])), ...pair(s => cone(0.1, 1.2, s * 0.8, 1.9, 0.7, 'white', 'body', [0.9, 0, s * -0.9])), ...[0, 1, 2, 3].map(i => cone(0.12, 0.6, 0, 2.2 - i * 0.1, -0.6 + i * 0.4, 'team', 'body', [-0.4, 0, 0])), ...pair(s => sph(0.07, s * 0.2, 1.2, 1.65, 'glow')), ...insectLegs(2, 0.7, 1.2, 0, 'chitin', 0.22)], piv: { legL: [0.6, 0.75, 0], legR: [-0.6, 0.75, 0] }, anim: 'beast', h: 2.8 });
S['veyr.egg'] = () => ({ parts: [sph(0.42, 0, 0.45, 0, 'flesh', 'body', [1, 1.25, 1]), sph(0.3, 0, 0.6, 0, 'glow', 'body', [1, 1.3, 1]), ...[0, 1, 2, 3].map(i => box(0.04, 0.8, 0.04, Math.sin(i * D90) * 0.4, 0.45, Math.cos(i * D90) * 0.4, 'chitin', 'body', [Math.cos(i * D90) * 0.3, 0, -Math.sin(i * D90) * 0.3]))], anim: 'egg', h: 1.1 });
S['veyr.broodling'] = () => ({ parts: [sph(0.18, 0, 0.25, 0, 'flesh', 'body', [1, 0.7, 1.4]), sph(0.04, 0, 0.3, 0.25, 'glow'), ...insectLegs(2, 0.2, 0.2, 0)], piv: { legL: [0.1, 0.2, 0], legR: [-0.1, 0.2, 0] }, anim: 'beast', h: 0.5 });
// --- Veyr structures
const mound = (r, h, c = 'flesh') => sph(r, 0, 0, 0, c, 'body', [1, h / r, 1]);
S['veyr.hive'] = () => ({ parts: [mound(2.6, 1.6), sph(2.2, 0, 0.6, 0, 'chitin', 'body', [1, 0.6, 1]), ...[0, 1, 2, 3, 4].map(i => cone(0.35, 2.4, Math.sin(i * 1.26) * 1.4, 1.8, Math.cos(i * 1.26) * 1.4, 'hull2', 'body', [Math.cos(i * 1.26) * 0.3, 0, -Math.sin(i * 1.26) * 0.3])), ...[0, 1, 2, 3, 4].map(i => sph(0.18, Math.sin(i * 1.26) * 1.55, 3.0, Math.cos(i * 1.26) * 1.55, 'glow')), sph(0.6, 0, 1.6, 1.6, 'glow2', 'body', [1, 0.7, 0.4]), sph(0.9, 0, 2.0, 0, 'team', 'body', [1, 0.6, 1]), cone(0.3, 1.6, 0, 2.9, 0, 'white')], anim: 'organic', h: 3.6 });
S['veyr.extractor'] = () => ({ parts: [mound(1.4, 0.8, 'flesh'), sph(0.9, 0, 0.6, 0, 'chitin', 'body', [1, 0.9, 1]), sph(0.5, 0, 1.2, 0, 'glow', 'body', [1, 0.7, 1]), ...[0, 1, 2].map(i => cone(0.12, 0.8, Math.sin(i * 2.1) * 0.9, 0.8, Math.cos(i * 2.1) * 0.9, 'white', 'body', [Math.cos(i * 2.1) * 0.5, 0, -Math.sin(i * 2.1) * 0.5]))], anim: 'organic', h: 1.8 });
S['veyr.spawning_pit'] = () => ({ parts: [mound(1.5, 0.5), cyl(1.1, 1.0, 0.2, 0, 0.42, 0, 'glow', 'body', null, 14), ...[0, 1, 2, 3, 4, 5].map(i => cone(0.12, 0.7, Math.sin(i * 1.05) * 1.25, 0.5, Math.cos(i * 1.05) * 1.25, 'white', 'body', [Math.cos(i * 1.05) * -0.4, 0, Math.sin(i * 1.05) * 0.4]))], anim: 'organic', h: 1.3 });
S['veyr.evolution_chamber'] = () => ({ parts: [mound(1.4, 0.7), sph(0.9, 0, 0.9, 0, 'team', 'body', [1, 1.1, 1]), sph(0.6, 0, 1.0, 0.4, 'glow', 'body', [1, 0.8, 0.5]), cone(0.2, 1.0, 0.6, 1.4, -0.4, 'white')], anim: 'organic', h: 2.0 });
S['veyr.spine_crawler'] = () => ({ parts: [mound(0.9, 0.5, 'flesh'), sph(0.5, 0, 0.35, 0, 'chitin', 'body', [1, 0.8, 1]), cone(0.18, 1.5, 0, 0.5, 0.3, 'white', 'turret', [0.5, 0, 0]), sph(0.08, 0, 0.3, 0.25, 'glow', 'turret')], piv: { turret: [0, 0.5, 0] }, anim: 'tank', organic: true, h: 1.4 });
S['veyr.spore_tower'] = () => ({ parts: [mound(0.9, 0.5), cyl(0.18, 0.3, 1.6, 0, 1.0, 0, 'flesh'), sph(0.5, 0, 2.0, 0, 'chitin'), ...[0, 1, 2, 3, 4].map(i => sph(0.12, Math.sin(i * 1.26) * 0.42, 2.1, Math.cos(i * 1.26) * 0.42, 'glow'))], anim: 'organic', h: 2.6 });
S['veyr.spitter_den'] = () => ({ parts: [mound(1.4, 0.8), ...[0, 1, 2].map(i => cyl(0.2, 0.3, 1.4, Math.sin(i * 2.1) * 0.6, 1.0, Math.cos(i * 2.1) * 0.6, 'team', 'body', [Math.cos(i * 2.1) * 0.3, 0, -Math.sin(i * 2.1) * 0.3])), ...[0, 1, 2].map(i => sph(0.15, Math.sin(i * 2.1) * 0.85, 1.7, Math.cos(i * 2.1) * 0.85, 'glow'))], anim: 'organic', h: 2.0 });
S['veyr.crusher_warren'] = () => ({ parts: [mound(1.45, 0.9, 'chitin'), sph(0.8, 0, 0.8, 0.4, 'flesh'), ...pair(s => cone(0.25, 1.4, s * 0.8, 1.0, 0.2, 'white', 'body', [0.5, 0, s * -0.4])), sph(0.25, 0, 0.9, 1.15, 'glow')], anim: 'organic', h: 2.0 });
S['veyr.lurker_pit'] = () => ({ parts: [mound(1.45, 0.5), sph(1.0, 0, 0.35, 0, 'dark', 'body', [1, 0.3, 1]), ...[0, 1, 2, 3, 4, 5, 6].map(i => cone(0.1, 0.9, Math.sin(i * 0.9) * 1.0, 0.6, Math.cos(i * 0.9) * 1.0, 'white', 'body', [Math.cos(i * 0.9) * 0.4, 0, -Math.sin(i * 0.9) * 0.4])), sph(0.3, 0, 0.45, 0, 'glow2')], anim: 'organic', h: 1.4 });
S['veyr.spire'] = () => ({ parts: [mound(1.0, 0.5), cone(0.5, 3.4, 0, 1.9, 0, 'flesh', 'body', null, 6), cone(0.3, 2.0, 0.3, 2.6, 0.2, 'chitin', 'body', [0.15, 0, -0.1], 5), ...[0, 1, 2].map(i => sph(0.15, Math.sin(i * 2) * 0.35, 1.2 + i * 0.7, Math.cos(i * 2) * 0.35, 'glow')), sph(0.2, 0, 3.6, 0, 'team')], anim: 'organic', h: 3.8 });
S['veyr.plague_pit'] = () => ({ parts: [mound(1.45, 0.6), cyl(0.9, 0.8, 0.2, 0, 0.5, 0, 'glow2', 'body', null, 14), ...[0, 1, 2, 3].map(i => sph(0.25, Math.sin(i * D90) * 1.0, 0.65, Math.cos(i * D90) * 1.0, 'team'))], anim: 'organic', h: 1.3 });
S['veyr.mutation_cradle'] = () => ({ parts: [mound(1.5, 1.0), sph(1.0, 0, 1.3, 0, 'chitin', 'body', [1, 1.2, 1]), sph(0.6, 0, 1.4, 0, 'glow2', 'body', [1, 1.2, 1]), ...[0, 1, 2, 3].map(i => cone(0.15, 1.6, Math.sin(i * D90 + 0.7) * 1.0, 1.6, Math.cos(i * D90 + 0.7) * 1.0, 'white', 'body', [Math.cos(i * D90 + 0.7) * -0.35, 0, Math.sin(i * D90 + 0.7) * 0.35])), sph(0.3, 0, 2.6, 0, 'team')], anim: 'organic', h: 3.0 });
S['veyr.creep_node'] = () => ({ parts: [mound(0.45, 0.3), sph(0.18, 0, 0.25, 0, 'glow')], anim: 'organic', h: 0.6 });

// ===================== ASTRAL ASCENDANCY =====================
S['astral.acolyte'] = () => ({ parts: [oct(0.32, 0, 0, 0, 'hull', 'body', [1, 1.2, 1]), oct(0.16, 0, 0, 0.1, 'glow'), tor(0.4, 0.04, 0, 0, 0, 'gold', 'spin', [D90, 0, 0]), cone(0.08, 0.25, 0, -0.42, 0, 'gold', 'body', [Math.PI, 0, 0])], piv: { spin: [0, 0, 0] }, anim: 'hover', h: 1.0, carry: true });
function astralHumanoid(o = {}) {
  return [
    box(0.42, 0.5, 0.28, 0, 0.95, 0, o.armor || 'hull'), box(0.3, 0.2, 0.22, 0, 0.62, 0, 'dark'),
    ...pair(s => cone(0.2, 0.4, s * 0.32, 1.18, 0, o.pad || 'gold', 'body', [0, 0, s * -D90 * 0.6], 4)),
    cone(0.16, 0.35, 0, 1.35, 0, 'gold', 'body', null, 4), box(0.18, 0.05, 0.05, 0, 1.33, 0.12, 'glow'),
    box(0.32, 0.05, 0.3, 0, 0.75, 0.02, 'team'),
    P('box', [0.14, 0.5, 0.16], [0, -0.25, 0], 'hull2', 'legL'), P('box', [0.14, 0.5, 0.16], [0, -0.25, 0], 'hull2', 'legR'),
    P('cone', [0.1, 0.2, 4], [0, -0.55, 0.05], 'gold', 'legL', [Math.PI, 0, 0]), P('cone', [0.1, 0.2, 4], [0, -0.55, 0.05], 'gold', 'legR', [Math.PI, 0, 0]),
  ];
}
S['astral.blademaster'] = () => ({ parts: [...astralHumanoid(), ...pair(s => box(0.1, 0.4, 0.12, s * 0.32, 0.88, 0.05, 'hull2')), ...pair(s => box(0.04, 0.06, 0.75, s * 0.36, 0.72, 0.45, 'glow', 'body', [0.3, 0, 0]))], piv: { legL: [0.11, 0.55, 0], legR: [-0.11, 0.55, 0] }, anim: 'infantry', h: 1.5 });
S['astral.phase_strider'] = () => ({ parts: [sph(0.42, 0, 0, 0, 'hull', 'body', [1, 0.7, 1.2]), sph(0.2, 0, 0.05, 0.38, 'glow'), cone(0.1, 0.5, 0, 0.1, 0.65, 'gold', 'body', [D90, 0, 0], 4), tor(0.32, 0.04, 0, 0.12, 0, 'team', 'body', [D90, 0, 0]), ...pair(s => P('box', [0.06, 0.9, 0.06], [0, -0.45, 0.3], 'hull2', 'legL', [0.3, 0, s * 0.3])), ...pair(s => P('box', [0.06, 0.9, 0.06], [0, -0.45, -0.3], 'hull2', 'legR', [-0.3, 0, s * 0.3]))], piv: { body: [0, 1.0, 0], legL: [0, 0.95, 0], legR: [0, 0.95, 0] }, anim: 'walker', h: 1.6 });
S['astral.warden'] = () => ({ parts: [cyl(0.5, 0.3, 0.15, 0, 0, 0, 'hull', 'body', null, 6), oct(0.25, 0, 0.35, 0, 'glow', 'body', [1, 1.6, 1]), tor(0.45, 0.04, 0, 0.05, 0, 'gold', 'spin', [D90, 0, 0]), cyl(0.06, 0.12, 0.3, 0, -0.25, 0, 'team')], piv: { spin: [0, 0, 0] }, anim: 'hover', h: 1.3 });
S['astral.psion'] = () => ({ parts: [cone(0.4, 1.1, 0, 0.55, 0, 'dark', 'body', null, 8), cone(0.42, 0.2, 0, 0.85, 0, 'team', 'body', null, 8), box(0.4, 0.3, 0.24, 0, 1.2, 0, 'hull'), sph(0.14, 0, 1.45, 0.02, 'hull2'), sph(0.24, 0, 1.5, 0, 'glow2', 'body', [1, 0.15, 1]), ...pair(s => sph(0.08, s * 0.35, 1.05, 0.2, 'glow2')), tor(0.35, 0.03, 0, 1.8, 0, 'gold', 'spin', [D90, 0, 0])], piv: { spin: [0, 0, 0] }, anim: 'hover', h: 1.9 });
S['astral.radiant'] = () => ({ parts: [sph(0.65, 0, 0, 0, 'glow2'), sph(0.4, 0, 0, 0, 'white'), tor(0.9, 0.05, 0, 0, 0, 'glow', 'spin', [D90, 0, 0]), tor(0.8, 0.05, 0, 0, 0, 'team', 'spin2', [0.5, 0, 0]), ...[0, 1, 2].map(i => oct(0.12, Math.sin(i * 2.1) * 1.1, 0, Math.cos(i * 2.1) * 1.1, 'glow', 'spin'))], piv: { spin: [0, 0, 0], spin2: [0, 0, 0] }, anim: 'hover', h: 2.0 });
S['astral.aegis_walker'] = () => ({ parts: [box(1.1, 0.5, 1.2, 0, 0, 0, 'hull'), box(0.8, 0.3, 0.8, 0, 0.35, -0.1, 'gold'), ...pair(s => cyl(0.12, 0.15, 0.9, s * 0.4, 0.05, 0.75, 'hull2', 'body', [D90, 0, 0])), ...pair(s => sph(0.1, s * 0.4, 0.05, 1.22, 'glow')), ...pair(s => box(0.1, 0.7, 0.9, s * 0.65, 0.1, 0.1, 'team', 'body', [0, 0, s * 0.3])), ...pair(s => P('box', [0.16, 1.0, 0.16], [0, -0.5, 0.35], 'hull2', 'legL', [0.2, 0, s * 0.35])), ...pair(s => P('box', [0.16, 1.0, 0.16], [0, -0.5, -0.35], 'hull2', 'legR', [-0.2, 0, s * 0.35]))], piv: { body: [0, 1.15, 0], legL: [0, 1.0, 0], legR: [0, 1.0, 0] }, anim: 'walker', h: 1.9 });
S['astral.lancer'] = () => ({ parts: [box(1.2, 0.5, 1.0, 0, 0, 0, 'hull'), box(0.8, 0.3, 0.8, 0, 0.35, 0, 'gold'), ...pair(s => cyl(0.1, 0.1, 0.9, s * 0.7, -0.1, 0.4, 'hull2', 'body', [D90, 0, 0])), ...pair(s => sph(0.12, s * 0.7, -0.1, 0.9, 'glow')), ...pair(s => box(0.05, 0.6, 0.6, s * 0.4, 0.55, 0, 'team')), ...pair(s => P('box', [0.1, 3.0, 0.1], [0, -1.5, 0.4], 'hull2', 'legL', [0.15, 0, s * 0.2])), ...pair(s => P('box', [0.1, 3.0, 0.1], [0, -1.5, -0.4], 'hull2', 'legR', [-0.15, 0, s * 0.2]))], piv: { body: [0, 3.2, 0], legL: [0, 3.0, 0], legR: [0, 3.0, 0] }, anim: 'walker', h: 3.8 });
S['astral.seer'] = () => ({ parts: [sph(0.35, 0, 0, 0, 'hull'), sph(0.2, 0, 0, 0.22, 'glow2'), tor(0.45, 0.04, 0, 0, 0, 'gold', 'spin', [0.3, 0, 0])], piv: { spin: [0, 0, 0] }, anim: 'hover', h: 0.9 });
S['astral.lightwing'] = () => ({ parts: [cone(0.22, 1.5, 0, 0, 0.2, 'hull', 'body', [D90, 0, 0], 6), ...pair(s => box(1.2, 0.04, 0.4, s * 0.6, 0, -0.1, 'team', 'body', [0, s * 0.4, 0])), ...pair(s => box(0.9, 0.05, 0.06, s * 0.7, 0.02, 0.15, 'glow', 'body', [0, s * 0.4, 0])), ...pair(s => sph(0.1, s * 0.25, 0, -0.5, 'glow')), sph(0.12, 0, 0.1, 0.3, 'gold')], anim: 'air', h: 0.9 });
S['astral.prism_ray'] = () => ({ parts: [oct(0.8, 0, 0, 0, 'hull', 'body', [1.2, 0.35, 1.5]), oct(0.35, 0, 0, 0.3, 'glow2', 'body', [1, 1, 1.4]), ...pair(s => box(0.06, 0.1, 1.6, s * 0.9, 0, -0.2, 'gold', 'body', [0, s * -0.3, 0])), ...pair(s => sph(0.1, s * 1.0, 0, -0.9, 'glow')), box(1.2, 0.04, 0.3, 0, 0.15, -0.3, 'team')], anim: 'air', h: 1.2 });
S['astral.sovereign'] = () => ({ parts: [sph(1.0, 0, 0, 0, 'hull', 'body', [1, 0.45, 2.0]), sph(0.7, 0, 0.25, -0.3, 'gold', 'body', [1, 0.4, 1.6]), ...pair(s => box(0.9, 0.12, 2.2, s * 1.2, -0.05, -0.3, 'hull2', 'body', [0, s * 0.15, s * 0.1])), ...pair(s => box(0.85, 0.05, 0.2, s * 1.2, 0.05, 0.6, 'team', 'body', [0, s * 0.15, 0])), ...[-0.8, -0.3, 0.3, 0.8].map(x => sph(0.12, x, -0.15, -1.9, 'glow')), oct(0.25, 0, 0.5, 0.6, 'glow')], anim: 'air', h: 2.0 });
S['astral.oracle'] = () => ({ parts: [cyl(1.6, 0.6, 0.4, 0, 0, 0, 'hull', 'body', null, 12), cyl(1.0, 1.4, 0.3, 0, 0.3, 0, 'gold', 'body', null, 12), oct(0.5, 0, 0.9, 0, 'glow', 'body', [1, 1.6, 1]), tor(1.9, 0.08, 0, 0, 0, 'team', 'spin', [D90, 0, 0]), tor(2.2, 0.05, 0, 0, 0, 'glow2', 'spin2', [D90 + 0.2, 0, 0]), ...[0, 1, 2, 3, 4, 5].map(i => oct(0.15, Math.sin(i * 1.05) * 1.9, 0, Math.cos(i * 1.05) * 1.9, 'glow', 'spin')), cone(0.4, 0.8, 0, -0.55, 0, 'hull2', 'body', [Math.PI, 0, 0], 12)], piv: { spin: [0, 0, 0], spin2: [0, 0, 0] }, anim: 'air', h: 2.6 });
// --- Astral structures
const plinth = (s, h = 0.35) => [cyl(s * 0.5, s * 0.55, h, 0, h / 2, 0, 'hull2', 'base', null, 6), cyl(s * 0.52, s * 0.52, 0.06, 0, h, 0, 'gold', 'base', null, 6)];
S['astral.nexus'] = () => ({ parts: [...plinth(5, 0.6), cone(1.9, 2.6, 0, 1.9, 0, 'hull', 'body', null, 4), ...[0, 1, 2, 3].map(i => box(0.3, 1.6, 0.3, Math.sin(i * D90) * 2.0, 1.4, Math.cos(i * D90) * 2.0, 'gold')), ...[0, 1, 2, 3].map(i => sph(0.15, Math.sin(i * D90) * 2.0, 2.3, Math.cos(i * D90) * 2.0, 'glow')), oct(0.6, 0, 0, 0, 'glow', 'bob', [1, 1.6, 1]), tor(1.0, 0.06, 0, 0, 0, 'team', 'spin', [D90, 0, 0]), tor(1.25, 0.04, 0, 0, 0, 'gold', 'spin2', [D90 + 0.3, 0, 0])], piv: { bob: [0, 4.2, 0], spin: [0, 4.2, 0], spin2: [0, 4.2, 0] }, anim: 'building', h: 5.2 });
S['astral.conduit'] = () => ({ parts: [...plinth(2), cone(0.4, 1.4, 0, 1.0, 0, 'hull', 'body', null, 4), oct(0.35, 0, 0, 0, 'glow', 'bob', [1, 1.8, 1]), tor(0.5, 0.03, 0, 0, 0, 'team', 'spin', [D90, 0, 0])], piv: { bob: [0, 2.3, 0], spin: [0, 2.3, 0] }, anim: 'building', h: 2.8 });
S['astral.assimilator'] = () => ({ parts: [...plinth(3, 0.4), sph(1.1, 0, 0.4, 0, 'hull', 'body', [1, 0.7, 1]), sph(0.5, 0, 1.15, 0, 'glow', 'body', [1, 0.6, 1]), ...[0, 1, 2].map(i => box(0.15, 1.2, 0.15, Math.sin(i * 2.1) * 1.2, 0.9, Math.cos(i * 2.1) * 1.2, 'gold'))], anim: 'building', h: 1.8 });
S['astral.gateway'] = () => ({ parts: [...plinth(3), ...pair(s => box(0.4, 2.4, 0.6, s * 1.0, 1.4, 0, 'hull')), box(2.4, 0.4, 0.7, 0, 2.7, 0, 'gold'), box(1.5, 2.0, 0.1, 0, 1.4, 0, 'glow', 'body'), ...pair(s => sph(0.15, s * 1.0, 2.95, 0, 'glow2')), box(1.0, 0.1, 0.8, 0, 2.95, 0, 'team')], anim: 'building', h: 3.2 });
S['astral.forge'] = () => ({ parts: [...plinth(3), box(1.8, 1.1, 1.6, 0, 0.9, 0, 'hull'), box(1.9, 0.12, 1.7, 0, 1.5, 0, 'gold'), oct(0.35, 0, 0, 0, 'glow2', 'bob'), box(0.6, 0.6, 0.1, 0, 0.8, 0.82, 'glow')], piv: { bob: [0, 2.2, 0] }, anim: 'building', h: 2.6 });
S['astral.prism_cannon'] = () => ({ parts: [...plinth(2, 0.5), cyl(0.3, 0.5, 0.6, 0, 0.8, 0, 'gold', 'body', null, 6), sph(0.38, 0, 0, 0, 'hull', 'turret'), sph(0.2, 0, 0, 0.25, 'glow', 'turret'), tor(0.45, 0.04, 0, 0, 0, 'team', 'turret', [0, 0, 0])], piv: { turret: [0, 1.5, 0] }, anim: 'tank', h: 2.0 });
S['astral.resonance_core'] = () => ({ parts: [...plinth(3), box(1.0, 1.0, 1.0, 0, 0, 0, 'hull', 'spin', [0.6, 0, 0.6]), box(0.5, 0.5, 0.5, 0, 0, 0, 'glow', 'spin2', [0.6, 0.6, 0]), tor(1.0, 0.05, 0, 0, 0, 'team', 'spin2', [D90, 0, 0]), ...[0, 1, 2, 3].map(i => box(0.2, 1.0, 0.2, Math.sin(i * D90 + 0.78) * 1.1, 0.8, Math.cos(i * D90 + 0.78) * 1.1, 'gold'))], piv: { spin: [0, 1.6, 0], spin2: [0, 1.6, 0] }, anim: 'building', h: 2.4 });
S['astral.construct_foundry'] = () => ({ parts: [...plinth(3), box(2.4, 1.4, 2.0, 0, 1.0, -0.2, 'hull'), box(2.5, 0.15, 2.1, 0, 1.75, -0.2, 'gold'), box(1.2, 1.0, 0.1, 0, 0.9, 0.85, 'glow'), ...pair(s => cyl(0.25, 0.25, 0.8, s * 0.8, 2.2, -0.4, 'team', 'body', null, 6)), ...pair(s => sph(0.12, s * 0.8, 2.7, -0.4, 'glow'))], anim: 'building', h: 2.9 });
S['astral.celestial_gate'] = () => ({ parts: [...plinth(3), tor(1.2, 0.18, 0, 0, 0, 'hull', 'body', [0, 0, 0]), tor(1.0, 0.06, 0, 0, 0, 'gold'), cyl(0.95, 0.95, 0.05, 0, 0, 0, 'glow2', 'body', [D90, 0, 0], 18), ...pair(s => box(0.3, 1.2, 0.3, s * 1.1, -1.0, 0, 'hull2')), sph(0.15, 0, 1.4, 0, 'team')], piv: { body: [0, 1.8, 0] }, anim: 'building', h: 3.2 });
S['astral.psionic_archive'] = () => ({ parts: [...plinth(3), sph(1.0, 0, 0.5, 0, 'hull', 'body', [1, 0.8, 1]), sph(0.5, 0, 1.3, 0, 'glow2'), ...[0, 1, 2].map(i => box(0.5, 0.7, 0.06, Math.sin(i * 2.1) * 1.3, 0, Math.cos(i * 2.1) * 1.3, 'glow', 'spin', [0, i * 2.1, 0])), cone(0.3, 0.8, 0, 2.0, 0, 'gold', 'body', null, 4)], piv: { spin: [0, 1.9, 0] }, anim: 'building', h: 2.6 });
S['astral.astral_beacon'] = () => ({ parts: [...plinth(3), cone(0.6, 4.0, 0, 2.3, 0, 'hull', 'body', null, 4), cone(0.3, 0.8, 0, 4.4, 0, 'gold', 'body', null, 4), ...[0, 1, 2, 3].map(i => oct(0.25, Math.sin(i * D90) * 1.2, 0, Math.cos(i * D90) * 1.2, 'glow', 'spin')), tor(1.2, 0.04, 0, 0, 0, 'team', 'spin', [D90, 0, 0])], piv: { spin: [0, 3.0, 0] }, anim: 'building', h: 4.8 });

// ===================== RESOURCES =====================
S['res.mineral'] = () => ({ parts: [...[[0, 0, 0, 1.2], [0.4, 0.2, 0.3, 0.8], [-0.45, -0.1, 0.25, 0.9], [0.2, 0.3, -0.45, 0.85], [-0.3, 0, -0.35, 0.7], [0.55, -0.4, -0.1, 0.6]].map(([x, z, r, h], i) => oct(0.32, x, h * 0.55, z, i % 2 ? 'glow' : 'mineral', 'body', [0.7, h * 2.2, 0.7], [r, i, -r])), ico(0.7, 0, 0.05, 0, 'rock', 'body', [1.4, 0.3, 1.4])], anim: 'static', h: 1.4 });
S['res.geyser'] = () => ({ parts: [cyl(1.4, 1.6, 0.4, 0, 0.1, 0, 'rock', 'body', null, 9), cyl(0.7, 1.0, 0.5, 0, 0.3, 0, 'rock2', 'body', null, 9), cyl(0.6, 0.6, 0.06, 0, 0.56, 0, 'plasma', 'body', null, 12)], anim: 'static', h: 0.8 });
S['res.exotic'] = () => ({ parts: [ico(0.6, 0, 0.1, 0, 'rock2', 'body', [1.3, 0.35, 1.3]), oct(0.35, 0, 0, 0, 'exotic', 'spin', [1, 2.2, 1]), ...[0, 1, 2].map(i => oct(0.15, Math.sin(i * 2.1) * 0.6, 0.2 * i, Math.cos(i * 2.1) * 0.6, 'exotic', 'spin', [1, 2, 1]))], piv: { spin: [0, 1.1, 0] }, anim: 'static', h: 1.6 });

const RES_COLORS = { mineral: 0x3fa9ff, plasma: 0x5dff6a, exotic: 0xc067ff, rock: 0x4a4440, rock2: 0x2c2825 };

// ------------------------------------------------------------ build / cache
const modelCache = new Map();
export function getModelData(defId, teamHex) {
  const key = defId + '|' + teamHex;
  if (modelCache.has(key)) return modelCache.get(key);
  const fn = S[defId];
  if (!fn) return null;
  const spec = fn();
  const fac = defId.split('.')[0];
  const pal = PALETTES[fac === 'res' ? 'neutral' : fac] || PALETTES.neutral;
  const groups = {};
  for (const part of spec.parts) {
    let ckey = part.c, color, glow = GLOW_KEYS.has(ckey);
    if (ckey === 'team') color = teamHex;
    else if (ckey === 'tglow') color = teamHex;
    else if (RES_COLORS[ckey] !== undefined) { color = RES_COLORS[ckey]; glow = ckey !== 'rock' && ckey !== 'rock2'; }
    else color = pal[ckey] ?? pal.hull;
    const g = groups[part.g] || (groups[part.g] = { solid: [], glow: [] });
    (glow ? g.glow : g.solid).push(partGeo(part, color));
  }
  const out = { spec, fac: fac === 'res' ? 'neutral' : fac, groups: {} };
  let maxY = 0;
  for (const [name, g] of Object.entries(groups)) {
    out.groups[name] = {
      solid: g.solid.length ? mergeGeometries(g.solid) : null,
      glow: g.glow.length ? mergeGeometries(g.glow) : null,
    };
    for (const geo of [out.groups[name].solid, out.groups[name].glow]) if (geo) { geo.computeBoundingBox(); geo.computeVertexNormals(); }
  }
  modelCache.set(key, out);
  return out;
}

// Instantiate a model as an Object3D hierarchy.
export function createModel(defId, teamHex, opts = {}) {
  const data = getModelData(defId, teamHex);
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  root.userData.groups = {};
  if (!data) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), MATS.neutral);
    inner.add(m); return root;
  }
  const spec = data.spec;
  const mat = opts.material || MATS[data.fac];
  const piv = spec.piv || {};
  for (const [name, g] of Object.entries(data.groups)) {
    const grp = new THREE.Group();
    grp.name = name;
    if (piv[name]) grp.position.set(...piv[name]);
    if (g.solid) { const m = new THREE.Mesh(g.solid, mat); m.castShadow = opts.shadows !== false; m.receiveShadow = false; grp.add(m); }
    if (g.glow) { const m = new THREE.Mesh(g.glow, opts.material || MATS.glow); grp.add(m); }
    inner.add(grp);
    root.userData.groups[name] = grp;
  }
  // body pivot: other groups (legs) stay in inner; turret is parented to body so it inherits bob
  const G = root.userData.groups;
  if (G.body && G.turret) { G.body.add(G.turret); }
  if (G.body && G.siege) { G.body.add(G.siege); }
  root.userData.spec = spec;
  root.userData.inner = inner;
  return root;
}

registerExtModels(S, { P, box, cyl, sph, cone, oct, ico, tor, D90, pair });

export function hasModel(defId) { return !!S[defId]; }
export const MODEL_SPECS = S;
