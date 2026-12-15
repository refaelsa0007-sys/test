// Terrain rendering: height-field mesh with biome vertex colouring, procedural detail
// texture, crevice shading, fog-of-war + biomass shader patch, instanced decorations
// (alien forests, industrial ruins, rocks, crystals, lamps) and a procedural sky dome.
import * as THREE from 'three';
import { fbm, hash2, valueNoise } from '../sim/util.js';

export const FOG_UNIFORMS = {
  uFog: { value: null },
  uWorld: { value: new THREE.Vector2(192, 192) },
  uTime: { value: 0 },
  uFogOn: { value: 1 },
};

// Inject world-space varying + fog-of-war darkening (+ optional biomass) into a standard material.
export function patchFog(mat, opts = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FOG_UNIFORMS);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          fwp = instanceMatrix * fwp;
        #endif
        vWPos = (modelMatrix * fwp).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos;
        uniform sampler2D uFog; uniform vec2 uWorld; uniform float uTime; uniform float uFogOn;
        float fhash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float fnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
          return mix(mix(fhash(i),fhash(i+vec2(1,0)),u.x), mix(fhash(i+vec2(0,1)),fhash(i+vec2(1,1)),u.x), u.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 fogS = texture2D(uFog, vWPos.xz / uWorld);
        ${opts.creep ? `
        float cr = fogS.g;
        if (cr > 0.01) {
          float n1 = fnoise(vWPos.xz * 1.3), n2 = fnoise(vWPos.xz * 4.0 + 7.0);
          float veins = smoothstep(0.42, 0.5, n1) * smoothstep(0.58, 0.5, n1);
          vec3 cc = mix(vec3(0.20,0.06,0.16), vec3(0.42,0.13,0.30), n2);
          cc += vec3(0.25, 0.9, 0.2) * veins * (0.5 + 0.5 * sin(uTime * 2.0 + n1 * 20.0)) * 0.6;
          float edge = smoothstep(0.0, 0.6, cr + (n2 - 0.5) * 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, cc, edge * 0.92);
        }` : ''}`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uFogOn > 0.5) {
          float v = fogS.r;
          float lit = v < 0.25 ? mix(0.04, 0.38, v / 0.25) : mix(0.38, 1.0, (v - 0.25) / 0.75);
          gl_FragColor.rgb *= lit;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.012, 0.016, 0.03), (1.0 - smoothstep(0.0, 0.3, v)) * 0.85);
        }`);
  };
  mat.customProgramCacheKey = () => 'fog' + (opts.creep ? 'c' : '');
  return mat;
}

function detailTexture() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = fbm(x / 16, y / 16, 3, 4) * 0.6 + valueNoise(x / 3, y / 3, 9) * 0.25 + hash2(x, y, 1) * 0.15;
    // tile seamlessly by blending mirrored noise
    const v = Math.floor(150 + (n - 0.5) * 120);
    const i = (y * N + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v)); img.data[i + 3] = 255;
  }
  // crack lines
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = 'rgba(40,40,40,0.35)'; ctx.lineWidth = 1;
  for (let k = 0; k < 18; k++) {
    ctx.beginPath(); let x = Math.random() * N, y = Math.random() * N; ctx.moveTo(x, y);
    for (let j = 0; j < 8; j++) { x += (Math.random() - 0.5) * 30; y += (Math.random() - 0.5) * 30; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const COL = {
  low: new THREE.Color(0x5c5049), mid: new THREE.Color(0x726c62), high: new THREE.Color(0x9e8f7c),
  cliff: new THREE.Color(0x4a3c34), cliff2: new THREE.Color(0x7a6656), mountain: new THREE.Color(0x5a504a), peak: new THREE.Color(0xb3a79c),
  forest: new THREE.Color(0x2e5e50), forest2: new THREE.Color(0x4c3874), industrial: new THREE.Color(0x515861), industrial2: new THREE.Color(0x6e6c62),
  crystal: new THREE.Color(0x40628c), ramp: new THREE.Color(0x8c8072), dust: new THREE.Color(0x9c805e), rust: new THREE.Color(0x7c5242), slate: new THREE.Color(0x4c5866),
};

export function buildTerrain(map) {
  const S = map.w, RES = 2; // vertices per world unit
  const N = S * RES + 1;
  const pos = new Float32Array(N * N * 3), col = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2);
  const c = new THREE.Color();
  const hAt = (x, z) => map.heightAt(x, z);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i / RES, z = j / RES;
    const cx = Math.min(S - 1, Math.floor(x)), cz = Math.min(S - 1, Math.floor(z)), ci = cz * S + cx;
    let h = hAt(x, z);
    const mtn = map.mountain[ci], walk = map.walk[ci];
    // detail displacement on unwalkable rock
    if (mtn) h += (fbm(x * 0.4, z * 0.4, 5, 3) - 0.5) * 2.2;
    else if (!walk) h += (fbm(x * 0.9, z * 0.9, 6, 2) - 0.5) * 0.5;
    else h += (valueNoise(x * 1.7, z * 1.7, 2) - 0.5) * 0.06;
    const k = (j * N + i);
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    uv[k * 2] = x / 6; uv[k * 2 + 1] = z / 6;
    // colour
    const n = fbm(x * 0.08, z * 0.08, 11, 3), n2 = valueNoise(x * 0.6, z * 0.6, 13);
    const lv = map.level[ci], bi = map.biome[ci];
    if (mtn) { c.copy(COL.mountain).lerp(COL.peak, Math.max(0, Math.min(1, (h - 7) / 8)) * 0.7 + n2 * 0.15); }
    else if (!walk && !map.occ[ci]) {
      // cliff / forest floor / ruins floor
      const strata = 0.5 + 0.5 * Math.sin(h * 6.0 + n * 4);
      c.copy(COL.cliff).lerp(COL.cliff2, strata * 0.6);
      if (bi === 1) c.lerp(COL.forest, 0.6);
      if (bi === 2) c.lerp(COL.industrial, 0.5);
    } else {
      c.copy(lv === 0 ? COL.low : lv === 1 ? COL.mid : COL.high);
      c.lerp(COL.dust, n * 0.35);
      const big = fbm(x * 0.025, z * 0.025, 21, 2);
      if (big > 0.55) c.lerp(COL.rust, (big - 0.55) * 1.4); else if (big < 0.42) c.lerp(COL.slate, (0.42 - big) * 1.6);
      if (bi === 1) c.lerp(n2 > 0.5 ? COL.forest : COL.forest2, 0.65);
      else if (bi === 2) c.lerp(((Math.floor(x / 4) + Math.floor(z / 4)) % 2) ? COL.industrial : COL.industrial2, 0.6);
      else if (bi === 3) c.lerp(COL.crystal, 0.45 + n2 * 0.2);
      if (map.ramp[ci]) c.lerp(COL.ramp, 0.35);
    }
    const v = 0.85 + (n2 - 0.5) * 0.25;
    col[k * 3] = c.r * v; col[k * 3 + 1] = c.g * v; col[k * 3 + 2] = c.b * v;
  }
  // crevice ambient occlusion
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    const h = pos[k * 3 + 1];
    const avg = (pos[(k - 1) * 3 + 1] + pos[(k + 1) * 3 + 1] + pos[(k - N) * 3 + 1] + pos[(k + N) * 3 + 1]) / 4;
    const ao = Math.max(0.55, Math.min(1.15, 1 + (h - avg) * 0.9));
    col[k * 3] *= ao; col[k * 3 + 1] *= ao; col[k * 3 + 2] *= ao;
  }
  const idx = new Uint32Array((N - 1) * (N - 1) * 6);
  let p = 0;
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = j * N + i, b = a + 1, d = a + N, e = d + 1;
    idx[p++] = a; idx[p++] = d; idx[p++] = b; idx[p++] = b; idx[p++] = d; idx[p++] = e;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTexture(), roughness: 0.92, metalness: 0.05 });
  patchFog(mat, { creep: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

// ------------------------------------------------------------ decorations (instanced)
export function buildDecorations(map) {
  const group = new THREE.Group();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
  const col = new THREE.Color();
  const H = (x, z) => map.heightAt(x, z);
  const mk = (geo, mat, list, setter, shadow = true) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((d, i) => { setter(d, i); im.setMatrixAt(i, m4); if (im.instanceColor || mat.vertexColors === false) im.setColorAt(i, col); });
    im.castShadow = shadow; im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im); return im;
  };
  const fogMat = (o) => patchFog(new THREE.MeshStandardMaterial(o));
  // --- alien trees: twisted trunk + bulbous glowing canopy
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.3, 2.6, 6); trunkGeo.translate(0, 1.3, 0);
  const capGeo = new THREE.SphereGeometry(0.9, 9, 7); capGeo.scale(1, 0.55, 1); capGeo.translate(0, 2.7, 0);
  const podGeo = new THREE.SphereGeometry(0.16, 6, 5); podGeo.translate(0.5, 2.35, 0.2);
  const trunkMat = fogMat({ color: 0x3a2a33, roughness: 0.9 });
  const capMat = fogMat({ color: 0xffffff, roughness: 0.6, emissive: 0x112a28, emissiveIntensity: 1 });
  const podMat = patchFog(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const trees = map.deco.trees;
  const TREE_COLS = [0x2a8f86, 0x7a3fa8, 0x3d6fb0];
  const POD_COLS = [0x7dffcf, 0xff7df2, 0x8fd8ff];
  const tset = (d) => { e.set((hash2(d.x * 10, d.z, 3) - 0.5) * 0.3, d.x * 3.1, (hash2(d.x, d.z * 10, 4) - 0.5) * 0.3); q.setFromEuler(e); s.setScalar(d.s); m4.compose(v.set(d.x, H(d.x, d.z) - 0.1, d.z), q, s); };
  mk(trunkGeo, trunkMat, trees, (d) => { tset(d); col.set(0xffffff); });
  mk(capGeo, capMat, trees, (d) => { tset(d); col.set(TREE_COLS[d.k]); });
  mk(podGeo, podMat, trees, (d) => { tset(d); col.set(POD_COLS[d.k]).multiplyScalar(2.2); }, false);
  // --- rocks
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rp = rockGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i); const k = 0.75 + hash2(Math.round(x * 50), Math.round(z * 50 + y * 30), 7) * 0.5; rp.setXYZ(i, x * k, y * k * 0.7, z * k); }
  rockGeo.computeVertexNormals();
  const rockMat = fogMat({ color: 0xffffff, roughness: 0.95, flatShading: true });
  mk(rockGeo, rockMat, map.deco.rocks, (d) => { e.set(d.r, d.r * 2, 0); q.setFromEuler(e); s.set(d.s, d.s * 0.8, d.s * 1.1); m4.compose(v.set(d.x, H(d.x, d.z) + d.s * 0.1, d.z), q, s); col.setHSL(0.07, 0.08, 0.22 + hash2(d.x * 9, d.z * 9, 2) * 0.12); });
  // --- ruins: broken pillars & wall segments with neon strips
  const ruinGeo = new THREE.BoxGeometry(1, 1, 1); ruinGeo.translate(0, 0.5, 0);
  const ruinMat = fogMat({ color: 0xffffff, roughness: 0.7, metalness: 0.6 });
  mk(ruinGeo, ruinMat, map.deco.ruins, (d) => { e.set(0, d.rot + (hash2(d.x, d.z, 5) - 0.5) * 0.2, (hash2(d.x, d.z, 8) - 0.5) * 0.15); q.setFromEuler(e); s.set(d.k ? 0.7 : 1.0, d.h, d.k ? 0.7 : 0.45); m4.compose(v.set(d.x, H(d.x, d.z) - 0.2, d.z), q, s); col.setHSL(0.6, 0.06, 0.25 + hash2(d.x, d.z, 1) * 0.15); });
  const stripGeo = new THREE.BoxGeometry(1.02, 0.06, 0.5); stripGeo.translate(0, 0, 0);
  const stripMat = patchFog(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  mk(stripGeo, stripMat, map.deco.ruins.filter((d, i) => i % 3 === 0 && d.h > 1.2), (d) => { e.set(0, d.rot, 0); q.setFromEuler(e); s.set(d.k ? 0.72 : 1, 1, d.k ? 1.45 : 1); m4.compose(v.set(d.x, H(d.x, d.z) + d.h * 0.6, d.z), q, s); col.set(hash2(d.x, d.z, 2) > 0.5 ? 0xff7a2a : 0x2ad4ff).multiplyScalar(2); }, false);
  // --- decorative crystals
  const crGeo = new THREE.OctahedronGeometry(0.5, 0); crGeo.scale(0.5, 1.6, 0.5); crGeo.translate(0, 0.6, 0);
  const crMat = patchFog(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  mk(crGeo, crMat, map.deco.crystals, (d) => { e.set((hash2(d.x, d.z, 1) - 0.5) * 0.8, d.r, (hash2(d.x, d.z, 2) - 0.5) * 0.8); q.setFromEuler(e); s.setScalar(d.s); m4.compose(v.set(d.x, H(d.x, d.z) - 0.1, d.z), q, s); col.set(hash2(d.x, d.z, 3) > 0.6 ? 0x9a5cff : 0x3fa9ff).multiplyScalar(1.4); }, false);
  // --- lamps
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.1, 2.4, 6); poleGeo.translate(0, 1.2, 0);
  mk(poleGeo, ruinMat, map.deco.lamps, (d) => { m4.compose(v.set(d.x, H(d.x, d.z), d.z), q.identity(), s.setScalar(1)); col.setHSL(0.6, 0.05, 0.3); });
  const lampGeo = new THREE.SphereGeometry(0.16, 8, 6); lampGeo.translate(0, 2.45, 0);
  mk(lampGeo, stripMat, map.deco.lamps, (d) => { m4.compose(v.set(d.x, H(d.x, d.z), d.z), q.identity(), s.setScalar(1)); col.set(0xffb060).multiplyScalar(2.5); }, false);
  return group;
}

// ------------------------------------------------------------ sky dome
export function buildSky() {
  const geo = new THREE.SphereGeometry(900, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uTime: FOG_UNIFORMS.uTime },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform float uTime;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){
        float y = vDir.y;
        vec3 col = mix(vec3(0.05,0.04,0.09), vec3(0.01,0.015,0.04), smoothstep(-0.1, 0.6, y));
        col += vec3(0.35,0.18,0.12) * pow(1.0 - abs(y), 6.0) * 0.6;
        float neb = n3(vDir * 3.0) * 0.6 + n3(vDir * 7.0) * 0.4;
        col += vec3(0.35,0.12,0.45) * smoothstep(0.55, 0.9, neb) * 0.35 * smoothstep(-0.1, 0.4, y);
        col += vec3(0.1,0.3,0.5) * smoothstep(0.6, 0.95, n3(vDir * 4.0 + 3.0)) * 0.25 * smoothstep(0.0, 0.5, y);
        float st = step(0.9975, h(floor(vDir * 400.0)));
        col += vec3(st) * (0.6 + 0.4 * sin(uTime * 3.0 + h(floor(vDir * 400.0)) * 50.0)) * smoothstep(0.0, 0.3, y);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

// Fog/biomass data texture (R = visibility, G = biomass)
export function createFogTexture(S) {
  const data = new Uint8Array(S * S * 4);
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
