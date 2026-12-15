// Visual effects: CPU-simulated GPU particle pools (additive energy + alpha smoke),
// pooled beams, shockwave rings, shield-impact bubbles, flash lights and scorch decals.
import * as THREE from 'three';

const PVERT = `
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying float vA; varying vec3 vC;
uniform float uScale;
void main(){
  vA = aAlpha; vC = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PFRAG_ADD = `
varying float vA; varying vec3 vC;
void main(){
  vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0;
  float a = smoothstep(1.0, 0.0, r); a *= a;
  gl_FragColor = vec4(vC * a * vA, 1.0);
}`;
const PFRAG_SMOKE = `
varying float vA; varying vec3 vC;
void main(){
  vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0;
  float a = smoothstep(1.0, 0.2, r);
  gl_FragColor = vec4(vC, a * vA);
}`;

export class Particles {
  constructor(cap, additive) {
    this.cap = cap; this.n = 0;
    this.p = new Float32Array(cap * 3); this.v = new Float32Array(cap * 3); this.c = new Float32Array(cap * 3);
    this.size = new Float32Array(cap); this.life = new Float32Array(cap); this.max = new Float32Array(cap);
    this.grav = new Float32Array(cap); this.drag = new Float32Array(cap); this.grow = new Float32Array(cap); this.a0 = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('aColor', this.aCol); g.setAttribute('aSize', this.aSize); g.setAttribute('aAlpha', this.aAlpha);
    this.uniforms = { uScale: { value: 600 } };
    const m = new THREE.ShaderMaterial({
      vertexShader: PVERT, fragmentShader: additive ? PFRAG_ADD : PFRAG_SMOKE, uniforms: this.uniforms,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 10 : 9;
    this.density = 1;
  }
  emit(x, y, z, vx, vy, vz, r, g, b, size, life, grav = 0, drag = 0, grow = 0, alpha = 1) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.c[i * 3] = r; this.c[i * 3 + 1] = g; this.c[i * 3 + 2] = b;
    this.size[i] = size; this.life[i] = life; this.max[i] = life; this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow; this.a0[i] = alpha;
  }
  update(dt) {
    const { p, v, c, size, life, max, grav, drag, grow, a0 } = this;
    const P = this.aPos.array, C = this.aCol.array, Sz = this.aSize.array, A = this.aAlpha.array;
    let i = 0;
    while (i < this.n) {
      life[i] -= dt;
      if (life[i] <= 0) {
        const j = --this.n;
        if (i !== j) {
          p[i * 3] = p[j * 3]; p[i * 3 + 1] = p[j * 3 + 1]; p[i * 3 + 2] = p[j * 3 + 2];
          v[i * 3] = v[j * 3]; v[i * 3 + 1] = v[j * 3 + 1]; v[i * 3 + 2] = v[j * 3 + 2];
          c[i * 3] = c[j * 3]; c[i * 3 + 1] = c[j * 3 + 1]; c[i * 3 + 2] = c[j * 3 + 2];
          size[i] = size[j]; life[i] = life[j]; max[i] = max[j]; grav[i] = grav[j]; drag[i] = drag[j]; grow[i] = grow[j]; a0[i] = a0[j];
        }
        continue;
      }
      const d = Math.max(0, 1 - drag[i] * dt);
      v[i * 3] *= d; v[i * 3 + 1] = v[i * 3 + 1] * d - grav[i] * dt; v[i * 3 + 2] *= d;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      size[i] += grow[i] * dt;
      const t = life[i] / max[i];
      P[i * 3] = p[i * 3]; P[i * 3 + 1] = p[i * 3 + 1]; P[i * 3 + 2] = p[i * 3 + 2];
      C[i * 3] = c[i * 3]; C[i * 3 + 1] = c[i * 3 + 1]; C[i * 3 + 2] = c[i * 3 + 2];
      Sz[i] = size[i]; A[i] = a0[i] * Math.min(1, t * 2.5);
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = this.aAlpha.needsUpdate = true;
  }
}

// --------------------------------------------------------------------- pools
class Pool {
  constructor(n, make) { this.items = []; for (let i = 0; i < n; i++) this.items.push(make(i)); this.i = 0; }
  get() { const it = this.items[this.i]; this.i = (this.i + 1) % this.items.length; return it; }
}

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Effects {
  constructor(scene, map) {
    this.scene = scene; this.map = map;
    this.add = new Particles(9000, true);
    this.smoke = new Particles(3500, false);
    scene.add(this.add.points); scene.add(this.smoke.points);
    this.density = 1;
    // beams
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); beamGeo.translate(0, 0.5, 0);
    this.beams = new Pool(96, () => {
      const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.visible = false; m.frustumCulled = false; m.userData = { life: 0, max: 1, w: 0.1 }; scene.add(m); return m;
    });
    // rings
    const ringGeo = new THREE.RingGeometry(0.9, 1, 64); ringGeo.rotateX(-Math.PI / 2);
    this.rings = new Pool(24, () => {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.visible = false; m.userData = { life: 0 }; scene.add(m); return m;
    });
    // shield bubbles
    const shGeo = new THREE.SphereGeometry(1, 20, 14);
    this.shields = new Pool(24, () => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uCol: { value: new THREE.Color(0x52e2ff) }, uA: { value: 0 }, uDir: { value: new THREE.Vector3() } },
        vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 uCol; uniform float uA; uniform vec3 uDir; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.0); float hx = abs(sin(vP.x*14.0)*sin(vP.y*14.0)*sin(vP.z*14.0));
            float hit = smoothstep(0.2, 1.0, dot(normalize(vP), uDir)); float a = (f * 0.7 + hit * 0.8 + hx * 0.15) * uA; gl_FragColor = vec4(uCol * a * 2.0, a); }`,
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const m = new THREE.Mesh(shGeo, mat); m.visible = false; m.userData = { life: 0 }; scene.add(m); return m;
    });
    // lights
    this.lights = new Pool(6, () => { const l = new THREE.PointLight(0xffaa55, 0, 18, 1.6); l.userData = { life: 0, max: 1, i0: 0 }; scene.add(l); return l; });
    // decals
    const decTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.9)'); g.addColorStop(0.6, 'rgba(10,6,4,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const decGeo = new THREE.PlaneGeometry(1, 1); decGeo.rotateX(-Math.PI / 2);
    this.decals = new Pool(40, () => { const m = new THREE.Mesh(decGeo, new THREE.MeshBasicMaterial({ map: decTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.visible = false; m.renderOrder = 2; m.userData = { life: 0 }; scene.add(m); return m; });
    this.shake = 0;
  }

  h(x, z) { return this.map.heightAt(x, z); }

  beam(ax, ay, az, bx, by, bz, color, width = 0.06, life = 0.12) {
    const m = this.beams.get();
    _a.set(ax, ay, az); _b.set(bx, by, bz); _d.subVectors(_b, _a);
    const L = _d.length(); if (L < 0.01) return;
    m.position.copy(_a); _q.setFromUnitVectors(UP, _d.normalize()); m.quaternion.copy(_q);
    m.scale.set(width, L, width);
    m.material.color.set(color).multiplyScalar(2.5);
    m.material.opacity = 1; m.visible = true;
    m.userData.life = life; m.userData.max = life; m.userData.w = width;
  }
  ring(x, y, z, r, color, life = 0.5, grow = 1) {
    const m = this.rings.get();
    m.position.set(x, y + 0.15, z); m.scale.setScalar(0.1); m.visible = true;
    m.material.color.set(color).multiplyScalar(1.4); m.material.opacity = 0.8;
    m.userData = { life, max: life, r, grow };
  }
  shield(x, y, z, r, color, fromX, fromZ) {
    const m = this.shields.get();
    m.position.set(x, y, z); m.scale.setScalar(r); m.visible = true;
    m.material.uniforms.uCol.value.set(color); m.material.uniforms.uA.value = 1;
    m.material.uniforms.uDir.value.set(fromX - x, 0.3, fromZ - z).normalize();
    m.userData = { life: 0.35, max: 0.35 };
  }
  flash(x, y, z, color, intensity = 20, life = 0.25, dist = 16) {
    const l = this.lights.get();
    l.position.set(x, y + 1.5, z); l.color.set(color); l.intensity = intensity; l.distance = dist;
    l.userData = { life, max: life, i0: intensity };
  }
  decal(x, z, r, life = 25) {
    const m = this.decals.get();
    m.position.set(x, this.h(x, z) + 0.06, z); m.scale.set(r * 2, 1, r * 2); m.rotation.y = Math.random() * 6; m.visible = true;
    m.material.opacity = 1; m.userData = { life, max: life };
  }

  // ------------------------------------------------------------- composite effects
  sparks(x, y, z, n, color, speed = 6, size = 0.25, life = 0.35, grav = 9) {
    const c = new THREE.Color(color);
    n = Math.ceil(n * this.density);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, u = Math.random() * 2 - 0.5;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.add.emit(x, y, z, Math.cos(a) * s, u * s, Math.sin(a) * s, c.r * 2, c.g * 2, c.b * 2, size * (0.6 + Math.random() * 0.6), life * (0.6 + Math.random() * 0.8), grav, 2);
    }
  }
  smokePuff(x, y, z, n, size = 1.2, life = 2.5, dark = 0.12, rise = 1.2) {
    n = Math.ceil(n * this.density);
    for (let i = 0; i < n; i++) {
      const g = dark + Math.random() * 0.08;
      this.smoke.emit(x + (Math.random() - 0.5) * size, y + Math.random() * 0.5, z + (Math.random() - 0.5) * size, (Math.random() - 0.5) * 1.2, rise * (0.5 + Math.random()), (Math.random() - 0.5) * 1.2, g, g * 0.95, g * 0.9, size * (0.6 + Math.random() * 0.6), life * (0.6 + Math.random() * 0.6), -0.1, 0.8, size * 0.9, 0.75);
    }
  }
  fireball(x, y, z, r, color = 0xff7a20, n = 20) {
    const c = new THREE.Color(color);
    n = Math.ceil(n * this.density);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, b = Math.random() * 3.14, s = r * (1.5 + Math.random() * 3);
      const k = 0.6 + Math.random() * 0.8;
      this.add.emit(x, y, z, Math.cos(a) * Math.sin(b) * s, Math.abs(Math.cos(b)) * s * 0.8 + 1, Math.sin(a) * Math.sin(b) * s, c.r * 2.5 * k, c.g * 2 * k, c.b * 1.5 * k, r * (1.2 + Math.random()), 0.35 + Math.random() * 0.45, -1, 3.5, r * 1.5);
    }
    this.add.emit(x, y, z, 0, 0, 0, 3, 2.4, 1.6, r * 4, 0.12);
  }
  explosion(x, y, z, r, kind = 'mech', big = false) {
    if (kind === 'bio') {
      this.sparks(x, y, z, 18 * r, 0x9bff3a, 5 * r, 0.35, 0.6, 12);
      this.sparks(x, y, z, 14 * r, 0x8a2a5a, 4 * r, 0.45, 0.7, 12);
      this.smokePuff(x, y, z, 4 * r, r * 1.2, 1.6, 0.18, 0.5);
      for (let i = 0; i < 10 * r * this.density; i++) this.smoke.emit(x, y, z, (Math.random() - 0.5) * 6 * r, Math.random() * 5, (Math.random() - 0.5) * 6 * r, 0.25, 0.08, 0.18, 0.35, 0.9, 14, 1, 0, 1);
    } else if (kind === 'energy') {
      this.sparks(x, y, z, 26 * r, 0x52e2ff, 7 * r, 0.35, 0.6, 2);
      this.sparks(x, y, z, 10 * r, 0xffffff, 3 * r, 0.6, 0.4, 0);
      this.add.emit(x, y, z, 0, 0, 0, 1.5, 2.5, 3, r * 6, 0.25);
      this.ring(x, y - 0.3, z, r * 3, 0x52e2ff, 0.5);
      this.flash(x, y, z, 0x52e2ff, 15 * r, 0.3);
    } else {
      this.fireball(x, y, z, r * 0.6, 0xff7a20, 14 * r + 6);
      this.sparks(x, y, z, 16 * r, 0xffc070, 8 * r, 0.2, 0.7, 12);
      this.smokePuff(x, y, z, 6 * r + 2, r * 1.3, 3 * (big ? 2 : 1), 0.1, 1.5);
      // debris chunks
      for (let i = 0; i < 8 * r * this.density; i++) this.smoke.emit(x, y, z, (Math.random() - 0.5) * 8 * r, 3 + Math.random() * 6, (Math.random() - 0.5) * 8 * r, 0.06, 0.06, 0.07, 0.3 + Math.random() * 0.3, 1.1, 16, 0.5, 0, 1);
      this.flash(x, y, z, 0xff8a3a, 12 * r + (big ? 30 : 0), big ? 0.6 : 0.3, big ? 30 : 16);
      if (r > 0.8 || big) this.ring(x, this.h(x, z), z, r * (big ? 5 : 2.5), 0xffa050, big ? 0.8 : 0.45);
    }
    if (big) { this.decal(x, z, r * 1.6); this.shake = Math.max(this.shake, 0.35 + r * 0.1); }
  }
  nuke(x, z) {
    const y = this.h(x, z);
    this.flash(x, y + 4, z, 0xfff2c0, 400, 1.6, 90);
    this.ring(x, y, z, 14, 0xffd080, 1.4); this.ring(x, y, z, 9, 0xff6a20, 1.0);
    for (let i = 0; i < 160 * this.density; i++) { const a = Math.random() * 6.28, s = 4 + Math.random() * 12; this.add.emit(x, y + 1, z, Math.cos(a) * s, Math.random() * 3, Math.sin(a) * s, 3, 1.6, 0.6, 2.5 + Math.random() * 2, 1.2 + Math.random(), 0, 1.2, 2); }
    for (let i = 0; i < 90 * this.density; i++) this.add.emit(x + (Math.random() - 0.5) * 2, y + 1, z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 6 + Math.random() * 10, (Math.random() - 0.5) * 2, 3, 1.4, 0.5, 2.5 + Math.random() * 3, 2 + Math.random(), 2, 0.5, 2);
    for (let i = 0; i < 80 * this.density; i++) this.smoke.emit(x + (Math.random() - 0.5) * 8, y + Math.random() * 14, z + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.16, 0.12, 0.1, 4 + Math.random() * 4, 6 + Math.random() * 4, -0.2, 0.3, 1.5, 0.8);
    this.decal(x, z, 9, 60);
    this.shake = 1.4;
  }

  update(dt) {
    this.add.update(dt); this.smoke.update(dt);
    for (const m of this.beams.items) if (m.visible) {
      const u = m.userData; u.life -= dt;
      if (u.life <= 0) { m.visible = false; continue; }
      const t = u.life / u.max; m.material.opacity = t; m.scale.x = m.scale.z = u.w * (0.5 + t * 0.5);
    }
    for (const m of this.rings.items) if (m.visible) {
      const u = m.userData; u.life -= dt;
      if (u.life <= 0) { m.visible = false; continue; }
      const t = 1 - u.life / u.max; m.scale.setScalar(0.2 + u.r * (1 - (1 - t) * (1 - t))); m.material.opacity = (1 - t) * 0.8;
    }
    for (const m of this.shields.items) if (m.visible) {
      const u = m.userData; u.life -= dt;
      if (u.life <= 0) { m.visible = false; continue; }
      m.material.uniforms.uA.value = u.life / u.max;
    }
    for (const l of this.lights.items) if (l.intensity > 0) {
      const u = l.userData; u.life -= dt;
      l.intensity = u.life > 0 ? u.i0 * (u.life / u.max) : 0;
    }
    for (const m of this.decals.items) if (m.visible) {
      const u = m.userData; u.life -= dt;
      if (u.life <= 0) { m.visible = false; continue; }
      m.material.opacity = Math.min(1, u.life / 5);
    }
    this.shake = Math.max(0, this.shake - dt * 1.5);
  }
}
