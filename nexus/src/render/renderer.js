// Rendering engine: scene graph, RTS camera, entity synchronisation with interpolation,
// procedural animation, fog-of-war textures, event-driven combat FX, selection visuals,
// placement previews, health-bar overlay, 3D unit portraits and generated icons.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createModel, initMaterials, MATS, getModelData, PALETTES } from './models.js';
import { buildTerrain, buildDecorations, buildSky, createFogTexture, FOG_UNIFORMS } from './terrain.js';
import { Effects } from './effects.js';
import { getDef, FACTIONS, ABILITIES } from '../data/index.js';
const FK = f => FACTIONS[f]?.fxKind || 'mech';
const isBioF = f => !!FACTIONS[f]?.bio;
import { isCloaked } from '../sim/units.js';

const FX_COL = { dominion: 0xffb347, veyr: 0x9bff3a, astral: 0x52e2ff, synthara: 0x4dffd2, ashen: 0xff7a1a, verdant: 0x9dff6a };
const PROJ_COL = { rocket: 0xffa050, missile: 0xffd080, shell: 0xffc060, artillery: 0xff9a40, plasma: 0x66d9ff, spine: 0xe0d0a0, acid: 0x9bff3a, glaive: 0xd070ff, brood: 0xb0ff60 };

export class GameRenderer {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, settings.quality === 'high' ? 2 : 1.25));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
    r.shadowMap.enabled = settings.quality !== 'low'; r.shadowMap.type = THREE.PCFShadowMap;
    initMaterials();
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0b0d16, 0.0042);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 2000);
    this.cam = { x: 40, z: 40, dist: 42, tdist: 42, pitch: 0.98, yaw: 0 };
    // lights
    this.hemi = new THREE.HemisphereLight(0xa8bcff, 0x4a3a30, 1.25);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe2c0, 2.6);
    this.sun.castShadow = true;
    const ss = settings.quality === 'high' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(ss, ss);
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.rim = new THREE.DirectionalLight(0x6a8cff, 0.6); this.rim.position.set(60, 40, -80); this.scene.add(this.rim);
    this.sky = buildSky(); this.scene.add(this.sky);
    // post
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.45, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.bloom.enabled = settings.quality !== 'low';
    // portrait scene
    this.pScene = new THREE.Scene();
    this.pScene.add(new THREE.HemisphereLight(0xbfd0ff, 0x302020, 1.4));
    const pl = new THREE.DirectionalLight(0xffffff, 2.5); pl.position.set(2, 3, 4); this.pScene.add(pl);
    const pl2 = new THREE.DirectionalLight(0x66aaff, 1.5); pl2.position.set(-3, 1, -2); this.pScene.add(pl2);
    this.pCam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.portrait = null; this.portraitKey = '';
    this.iconCache = new Map();
    this.objs = new Map(); this.dying = []; this.ghosts = new Map();
    this.selected = new Set(); this.hover = 0;
    this.t = 0;
    this.overlay = null;
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 40); this.ringGeo.rotateX(-Math.PI / 2);
    this.ringPool = [];
    this.markers = [];
    this.areaFx = new Map();
    this.resize();
  }

  setOverlay(canvas) { this.overlay = canvas; this.octx = canvas.getContext('2d'); canvas.width = window.innerWidth; canvas.height = window.innerHeight; }

  applySettings(s) {
    this.settings = s;
    this.bloom.enabled = s.quality !== 'low';
    this.renderer.shadowMap.enabled = s.quality !== 'low';
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, s.quality === 'high' ? 2 : 1.25));
    if (this.fx) this.fx.density = s.quality === 'low' ? 0.5 : 1;
    this.resize();
  }

  // ------------------------------------------------------------------ world setup
  setWorld(world, pid) {
    // clear previous
    if (this.terrain) { this.scene.remove(this.terrain); this.terrain.geometry.dispose(); }
    if (this.decor) this.scene.remove(this.decor);
    for (const o of this.objs.values()) this.scene.remove(o.root);
    for (const o of this.dying) this.scene.remove(o.root);
    for (const o of this.ghosts.values()) this.scene.remove(o.root);
    if (this.fx) { for (const k of ['beams', 'rings', 'shields', 'decals']) for (const m of this.fx[k].items) this.scene.remove(m); for (const l of this.fx.lights.items) this.scene.remove(l); this.scene.remove(this.fx.add.points); this.scene.remove(this.fx.smoke.points); }
    for (const m of this.areaFx.values()) this.scene.remove(m);
    this.areaFx.clear();
    this.objs.clear(); this.dying = []; this.ghosts.clear(); this.selected.clear();
    this.world = world; this.pid = pid; this.team = world.players[pid]?.team ?? 0;
    const S = world.map.w;
    this.fogTex = createFogTexture(S);
    FOG_UNIFORMS.uFog.value = this.fogTex; FOG_UNIFORMS.uWorld.value.set(S, S);
    this.terrain = buildTerrain(world.map); this.scene.add(this.terrain);
    this.decor = buildDecorations(world.map); this.scene.add(this.decor);
    this.fx = new Effects(this.scene, world.map);
    this.fx.density = this.settings.quality === 'low' ? 0.5 : 1;
    this.fogVer = -1; this.creepVer = -1;
    const st = world.players[pid]?.start || { x: S / 2, z: S / 2 };
    this.cam.x = st.x; this.cam.z = st.z + 6;
    this.updateFogTexture(true);
  }

  updateFogTexture(force) {
    const w = this.world; if (!w) return;
    const fog = w.fog[this.team] || w.fog[w.teams[0]];
    const cv = w.creepVersion || 0;
    if (!force && fog.version === this.fogVer && cv === this.creepVer) return;
    this.fogVer = fog.version; this.creepVer = cv;
    const d = this.fogTex.image.data, vis = fog.vis, cr = w.map.creep, N = vis.length;
    const revealAll = this.spectate;
    for (let i = 0; i < N; i++) {
      const v = revealAll ? 2 : vis[i];
      d[i * 4] = v === 2 ? 255 : v === 1 ? 100 : 0;
      d[i * 4 + 1] = cr[i] && v ? 255 : 0;
    }
    this.fogTex.needsUpdate = true;
  }

  // ------------------------------------------------------------------ camera
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.fxScale = h * this.renderer.getPixelRatio() * 0.9;
    if (this.overlay) { this.overlay.width = w; this.overlay.height = h; }
  }
  updateCamera(dt) {
    const c = this.cam;
    c.dist += (c.tdist - c.dist) * Math.min(1, dt * 8);
    const S = this.world ? this.world.map.w : 192;
    c.x = Math.max(4, Math.min(S - 4, c.x)); c.z = Math.max(4, Math.min(S + 10, c.z));
    const gh = this.world ? this.world.map.heightAt(c.x, Math.min(S - 1, c.z)) : 0;
    this.camGH = (this.camGH ?? gh) + (gh - (this.camGH ?? gh)) * Math.min(1, dt * 3);
    const p = c.pitch - (70 - c.dist) * 0.002;
    let sx = 0, sy = 0;
    if (this.fx && this.fx.shake > 0) { sx = (Math.random() - 0.5) * this.fx.shake; sy = (Math.random() - 0.5) * this.fx.shake; }
    this.camera.position.set(c.x + sx, this.camGH + Math.sin(p) * c.dist + sy, c.z + Math.cos(p) * c.dist);
    this.camera.lookAt(c.x, this.camGH, c.z);
    // sun follows view
    const sd = Math.max(40, c.dist * 1.3);
    this.sun.position.set(c.x - 35, this.camGH + 70, c.z - 25);
    this.sun.target.position.set(c.x, this.camGH, c.z - 4);
    const sc = this.sun.shadow.camera;
    sc.left = -sd; sc.right = sd; sc.top = sd; sc.bottom = -sd; sc.near = 10; sc.far = 220; sc.updateProjectionMatrix();
    this.sky.position.copy(this.camera.position);
  }

  // Screen -> ground point via ray marching the height field.
  screenToGround(mx, my) {
    const ndc = new THREE.Vector2((mx / window.innerWidth) * 2 - 1, -(my / window.innerHeight) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const o = ray.ray.origin, d = ray.ray.direction, m = this.world.map;
    let t = 0, prev = 0;
    for (let i = 0; i < 600; i++) {
      t += 0.5;
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      const h = (x >= 0 && z >= 0 && x < m.w && z < m.h) ? m.heightAt(x, z) : 0;
      if (y <= h) {
        // refine
        let a = prev, b = t;
        for (let k = 0; k < 10; k++) { const mid = (a + b) / 2; const yy = o.y + d.y * mid, xx = o.x + d.x * mid, zz = o.z + d.z * mid; if (yy <= m.heightAt(xx, zz)) b = mid; else a = mid; }
        return { x: o.x + d.x * b, z: o.z + d.z * b };
      }
      prev = t;
      if (y < -20) break;
    }
    // fallback: plane y=0
    const tt = -o.y / d.y; return { x: o.x + d.x * tt, z: o.z + d.z * tt };
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight, z: v.z };
  }

  // Corners of view on ground for minimap
  viewQuad() { return [[0, 0], [window.innerWidth, 0], [window.innerWidth, window.innerHeight], [0, window.innerHeight]].map(([x, y]) => this.screenToGround(x, y)); }

  // ------------------------------------------------------------------ picking
  pick(mx, my) {
    let best = null, bd = Infinity;
    for (const o of this.objs.values()) {
      if (!o.root.visible || !o.e || o.e.dead) continue;
      const e = o.e;
      const sp = this.project(o.root.position.x, o.root.position.y + (o.h || 1) * 0.5, o.root.position.z);
      if (sp.z > 1) continue;
      const rad = Math.max(14, (e.r || 0.5) * 900 / this.cam.dist) + (e.cat === 'building' ? 10 : 0);
      const d = Math.hypot(sp.x - mx, sp.y - my);
      if (d < rad && d - (e.cat === 'unit' ? 6 : 0) < bd) { bd = d - (e.cat === 'unit' ? 6 : 0); best = e; }
    }
    return best;
  }
  inRect(x0, y0, x1, y1) {
    const out = [];
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    for (const o of this.objs.values()) {
      if (!o.root.visible || !o.e || o.e.dead) continue;
      const sp = this.project(o.root.position.x, o.root.position.y + 0.4, o.root.position.z);
      if (sp.x >= ax && sp.x <= bx && sp.y >= ay && sp.y <= by) out.push(o.e);
    }
    return out;
  }
  onScreen(e) {
    const o = this.objs.get(e.id); if (!o || !o.root.visible) return false;
    const sp = this.project(o.root.position.x, o.root.position.y, o.root.position.z);
    return sp.x >= 0 && sp.y >= 0 && sp.x <= window.innerWidth && sp.y <= window.innerHeight - 150 && sp.z < 1;
  }

  // ------------------------------------------------------------------ entity sync
  baseY(e, x, z) {
    const m = this.world.map;
    if (e.cat === 'building' || e.cat === 'resource') {
      const s = (e.size || 2) / 2;
      return Math.min(m.heightAt(x, z), m.heightAt(x - s, z - s), m.heightAt(x + s, z + s), m.heightAt(x - s, z + s), m.heightAt(x + s, z - s));
    }
    return m.heightAt(x, z);
  }

  makeObj(e) {
    const teamHex = e.owner >= 0 ? this.world.players[e.owner].color.hex : 0x888888;
    const root = createModel(e.defId, teamHex, { shadows: this.settings.quality !== 'low' });
    const spec = root.userData.spec || {};
    const o = { root, e, defId: e.defId, spec, h: spec.h || 1.5, groups: root.userData.groups, y: null, face: e.facing, turret: 0, mode: e.mode, phase: Math.random() * 10, teamHex, cloak: false, owner: e.owner };
    if (e.cat === 'building' && FACTIONS[e.faction] && FACTIONS[e.faction].build !== 'consume') {
      const s = e.size;
      const holo = new THREE.Mesh(new THREE.BoxGeometry(s * 0.95, spec.h || 2, s * 0.95, 3, 3, 3), MATS.holo);
      holo.position.y = (spec.h || 2) / 2; holo.visible = false; root.add(holo); o.holo = holo;
    }
    root.position.set(e.x, this.baseY(e, e.x, e.z), e.z);
    root.rotation.y = e.facing;
    this.scene.add(root);
    this.objs.set(e.id, o);
    return o;
  }

  setCloakMat(o, on) {
    if (o.cloak === on) return;
    o.cloak = on;
    o.root.traverse(m => { if (m.isMesh && m !== o.holo) { if (on) { m.userData.orig = m.material; m.material = MATS.cloak; } else if (m.userData.orig) m.material = m.userData.orig; } });
  }

  sync(alpha, dt) {
    const w = this.world, team = this.team, pid = this.pid;
    this.t += dt;
    const t = this.t;
    const seen = this.frameStamp = (this.frameStamp || 0) + 1;
    for (const e of w.ents) {
      if (e.dead) continue;
      let o = this.objs.get(e.id);
      const own = e.owner === pid || (e.owner >= 0 && w.players[e.owner].team === team);
      const vis = this.spectate || own || w.visibleTo(team, e);
      if (!vis) {
        if (o) {
          if (e.cat === 'building' && o.seen) { o.stamp = seen; o.root.visible = true; continue; } // remembered structure
          o.root.visible = false; o.stamp = seen;
        }
        continue;
      }
      if (!o) o = this.makeObj(e);
      else if (o.defId !== e.defId) { this.scene.remove(o.root); this.objs.delete(e.id); o = this.makeObj(e); }
      o.stamp = seen; o.seen = true; o.e = e;
      this.animate(o, e, alpha, dt, t, own);
    }
    for (const [id, o] of this.objs) if (o.stamp !== seen) {
      // entity gone (consumed/merged/removed) without death event
      if (o.e && o.e.dead && o.e.cat === 'building' && !this.spectate && o.owner !== pid && !w.fog[team]?.visible(o.e.x, o.e.z)) { o.stamp = seen; continue; }
      this.scene.remove(o.root); this.objs.delete(id);
    }
    // dying animations
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i]; d.t += dt;
      const k = d.t / d.dur;
      if (d.kind === 'air') { d.vy -= 18 * dt; d.root.position.y += d.vy * dt; d.root.rotation.z += dt * 3; d.root.rotation.x += dt * 1.5; if (d.root.position.y <= d.gy) { this.fx.explosion(d.root.position.x, d.gy + 0.3, d.root.position.z, d.r, 'mech', true); d.t = d.dur; } }
      else if (d.kind === 'bio') { d.root.scale.y = Math.max(0.05, 1 - k * 1.2); d.root.position.y -= dt * 0.3; }
      else if (d.kind === 'building') { d.root.position.y -= dt * (d.h * 0.45); d.root.rotation.z = Math.sin(d.t * 30) * 0.02; if (Math.random() < 0.4) this.fx.fireball(d.root.position.x + (Math.random() - 0.5) * d.r * 2, d.gy + Math.random() * d.h, d.root.position.z + (Math.random() - 0.5) * d.r * 2, 0.5); }
      else if (d.kind === 'energy') { d.root.scale.setScalar(Math.max(0.01, 1 - k)); d.root.position.y += dt * 0.5; }
      else { d.root.rotation.x = Math.min(1.4, k * 3); d.root.position.y -= dt * 0.5; }
      if (d.t >= d.dur) { this.scene.remove(d.root); this.dying.splice(i, 1); }
    }
  }

  animate(o, e, alpha, dt, t, own) {
    const w = this.world;
    const x = e.px + (e.x - e.px) * alpha, z = e.pz + (e.z - e.pz) * alpha;
    const root = o.root, G = o.groups, spec = o.spec;
    const def = e.def;
    root.visible = !e.hidden;
    let gy = this.baseY(e, x, z);
    let ty = gy;
    const moved = Math.hypot(e.x - e.px, e.z - e.pz) > 0.002 || e.moving;
    if (e.cat === 'unit') {
      if (e.air) ty = gy + (def.flyH || 6) + Math.sin(t * 1.6 + o.phase) * 0.18;
      else if (spec.anim === 'hover' || spec.anim === 'floater' && !spec.ground) ty = gy + (def.hoverH ?? 0.5) + Math.sin(t * 2 + o.phase) * 0.08;
      if (e.burrowed) ty = gy - (o.h * 0.7);
      if (e.cocoon && e.cocoon.morph && e.faction === 'astral') ty = gy + 0.6;
    }
    o.y = o.y === null ? ty : o.y + (ty - o.y) * Math.min(1, dt * (e.air ? 2.5 : 12));
    root.position.set(x, o.y, z);
    // facing
    let df = e.facing - o.face; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
    o.face += df * Math.min(1, dt * 10);
    root.rotation.y = o.face;
    const inner = root.userData.inner;
    // cloak / burrow visuals
    const cloaked = e.cat === 'unit' && isCloaked(w, e);
    this.setCloakMat(o, cloaked);
    // generic groups
    if (G.spin) G.spin.rotation.y += dt * 1.2;
    if (G.spin2) G.spin2.rotation.y -= dt * 0.8;
    if (G.bob) G.bob.position.y = (spec.piv?.bob?.[1] || 0) + Math.sin(t * 1.5 + o.phase) * 0.2;
    // construction
    if (e.cat === 'building') {
      const built = e.built;
      if (!built) {
        if (FACTIONS[e.faction]?.build === 'consume') inner.scale.setScalar(0.25 + e.progress * 0.75);
        else inner.scale.set(1, Math.max(0.05, e.progress), 1);
        if (o.holo) o.holo.visible = true;
        if (Math.random() < dt * 8) {
          const c = e.faction === 'dominion' ? 0xffc060 : FX_COL[e.faction] || 0xffc060;
          this.fx.sparks(x + (Math.random() - 0.5) * e.size, gy + o.h * e.progress, z + (Math.random() - 0.5) * e.size, 3, c, 3, 0.2, 0.4, 4);
        }
      } else if (o.wasBuilding !== built) { inner.scale.setScalar(1); if (o.holo) o.holo.visible = false; }
      o.wasBuilding = built;
      if (spec.anim === 'organic' && built) { const b = 1 + Math.sin(t * 1.8 + o.phase) * 0.025; inner.scale.set(b, 1 + Math.sin(t * 1.8 + o.phase + 1) * 0.03, b); }
      if (e.queue && e.queue.length && built && Math.random() < dt * 2) this.fx.sparks(x, gy + o.h * 0.7, z, 2, FX_COL[e.faction] || 0xffffff, 2, 0.25, 0.6, -1);
      if (e.hp < e.maxHp * 0.5 && built && Math.random() < dt * (e.hp < e.maxHp * 0.25 ? 10 : 4)) {
        const fxX = x + (Math.random() - 0.5) * e.size * 0.6, fxZ = z + (Math.random() - 0.5) * e.size * 0.6;
        if (isBioF(e.faction)) this.fx.sparks(fxX, gy + o.h * 0.5, fxZ, 1, FX_COL[e.faction], 1, 0.3, 0.8, 3);
        else { this.fx.smokePuff(fxX, gy + o.h * 0.8, fxZ, 1, 0.8, 2.5, 0.08, 1.8); if (e.hp < e.maxHp * 0.3) this.fx.fireball(fxX, gy + o.h * 0.6, fxZ, 0.25, 0xff6a20, 2); }
      }
      if (G.turret) this.aimTurret(o, e, dt);
      return;
    }
    if (e.cat === 'resource') {
      if (e.key === 'geyser' && !e.extractor && Math.random() < dt * 6) this.fx.add.emit(x + (Math.random() - 0.5) * 0.8, gy + 0.6, z + (Math.random() - 0.5) * 0.8, 0, 1.5 + Math.random(), 0, 0.3, 1.6, 0.4, 0.8, 1.2, -0.5, 0.5, 0.5);
      if (e.key === 'geyser' && e.extractor && Math.random() < dt * 2) this.fx.smokePuff(x, gy + 2.5, z, 1, 0.6, 2, 0.25, 1);
      const sc = 0.6 + 0.4 * Math.min(1, (e.amount || 1) / (e.maxAmount || 1));
      if (e.key !== 'geyser') inner.scale.set(1, sc, 1);
      return;
    }
    // ---------------- units
    if (e.cocoon) {
      if (e.faction === 'astral') { inner.scale.setScalar(1 + Math.sin(t * 8) * 0.05); if (Math.random() < dt * 20) this.fx.sparks(x, o.y + 0.8, z, 2, 0xb07bff, 3, 0.3, 0.4, 0); }
      else inner.scale.setScalar(1 + Math.sin(t * 4 + o.phase) * 0.06);
      return;
    }
    const anim = spec.anim;
    const walk = moved ? t * (anim === 'beast' ? 16 : anim === 'walker' ? 7 : 11) + o.phase : 0;
    switch (anim) {
      case 'infantry':
        if (G.legL) { G.legL.rotation.x = moved ? Math.sin(walk) * 0.7 : G.legL.rotation.x * 0.8; G.legR.rotation.x = moved ? -Math.sin(walk) * 0.7 : G.legR.rotation.x * 0.8; }
        inner.position.y = moved ? Math.abs(Math.sin(walk)) * 0.05 : 0;
        if (e.lastFire && w.time - e.lastFire < 0.12) inner.position.z = -0.05; else inner.position.z *= 0.8;
        break;
      case 'walker':
        if (G.legL) { G.legL.rotation.x = moved ? Math.sin(walk) * 0.45 : 0; G.legR.rotation.x = moved ? -Math.sin(walk) * 0.45 : 0; }
        if (G.body) G.body.position.y = (spec.piv?.body?.[1] || 0) + (moved ? Math.abs(Math.cos(walk)) * 0.08 : Math.sin(t * 2) * 0.02);
        break;
      case 'beast':
        if (G.legL) { G.legL.rotation.x = moved ? Math.sin(walk) * 0.5 : Math.sin(t * 2 + o.phase) * 0.05; G.legR.rotation.x = moved ? -Math.sin(walk) * 0.5 : -Math.sin(t * 2 + o.phase) * 0.05; }
        if (G.body) { const b = 1 + Math.sin(t * 3 + o.phase) * 0.03; G.body.scale.set(b, 1 / b, b); }
        break;
      case 'vehicle': inner.position.y = moved ? Math.sin(t * 30) * 0.02 : 0; break;
      case 'tank': this.aimTurret(o, e, dt); inner.position.y = moved ? Math.sin(t * 25) * 0.015 : 0; break;
      case 'air': {
        inner.rotation.z += ((-df * 3) - inner.rotation.z) * Math.min(1, dt * 4);
        if (spec.modes) {
          const ground = e.mode === 'ground';
          const tr = e.transform > 0;
          if (G.air) G.air.visible = !ground || tr && Math.sin(t * 30) > 0;
          if (G.ground) G.ground.visible = ground || tr && Math.sin(t * 30) <= 0;
          if (G.legL) { G.legL.visible = G.legR.visible = ground; if (ground) { G.legL.rotation.x = moved ? Math.sin(walk) * 0.5 : 0; G.legR.rotation.x = moved ? -Math.sin(walk) * 0.5 : 0; } }
          if (G.ground) G.ground.position.y = 0;
          if (ground) inner.rotation.z = 0;
        }
        if (e.air && Math.random() < dt * 10) {
          const bx = x - Math.sin(o.face) * o.h * 0.6, bz = z - Math.cos(o.face) * o.h * 0.6;
          const c = new THREE.Color(FX_COL[e.faction]);
          this.fx.add.emit(bx, o.y, bz, 0, 0, 0, c.r * 1.5, c.g * 1.5, c.b * 1.5, 0.5, 0.25);
        }
        break;
      }
      case 'flyer': {
        const f = spec.slowFlap ? 2.5 : 7;
        if (G.wingL) { const a = Math.sin(t * f + o.phase) * 0.55; G.wingL.rotation.z = a; G.wingR.rotation.z = -a; }
        if (G.tent) G.tent.rotation.x = Math.sin(t * 2 + o.phase) * 0.2;
        inner.rotation.z += ((-df * 3) - inner.rotation.z) * Math.min(1, dt * 4);
        break;
      }
      case 'floater': if (G.tent) { G.tent.rotation.x = Math.sin(t * 1.5 + o.phase) * 0.15; G.tent.rotation.z = Math.cos(t * 1.3 + o.phase) * 0.15; } break;
      case 'hover': inner.rotation.z = Math.sin(t * 1.3 + o.phase) * 0.05; break;
    }
    if (G.siege) {
      const target = e.mode && e.mode !== 'ground' ? 1 : 0;
      o.siegeK = (o.siegeK ?? target) + (target - (o.siegeK ?? target)) * Math.min(1, dt * 2);
      G.siege.visible = o.siegeK > 0.05; G.siege.scale.setScalar(Math.max(0.01, o.siegeK));
      if (G.turret) G.turret.children.forEach(c => c.rotation.x = -o.siegeK * 0.25);
    }
    // carried resource
    if (spec.carry) {
      if (e.carry && !o.carryMesh) {
        const col = e.carryType === 'm' ? 0x3fa9ff : e.carryType === 'p' ? 0x5dff6a : 0xc067ff;
        o.carryMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.5), toneMapped: false }));
        o.carryMesh.position.set(0, o.h * 0.75, -0.25); inner.add(o.carryMesh);
      } else if (!e.carry && o.carryMesh) { inner.remove(o.carryMesh); o.carryMesh = null; }
    }
    // working (mining / building) sparks
    if ((e.mining || (e.working && w.time - e.working < 0.2)) && Math.random() < dt * 12) {
      const fx = x + Math.sin(o.face) * (e.r + 0.3), fz = z + Math.cos(o.face) * (e.r + 0.3);
      this.fx.sparks(fx, o.y + 0.5, fz, 2, e.faction === 'veyr' ? 0x9bff3a : e.faction === 'astral' ? 0x52e2ff : 0xffd080, 2.5, 0.18, 0.3, 6);
    }
    if (e.buffs.stim > w.time && Math.random() < dt * 8) this.fx.sparks(x, o.y + 0.8, z, 1, 0xff3030, 1, 0.2, 0.4, -2);
    if (e.healing && w.time - e.healing < 0.2 && Math.random() < dt * 6) this.fx.sparks(x, o.y + 1, z, 1, 0x60ff90, 1, 0.3, 0.6, -2);
    if (e.rank >= 1 && Math.random() < dt * 0.6 * e.rank) this.fx.sparks(x, o.y + o.h, z, 1, 0xffd34a, 0.6, 0.15, 0.6, -1);
  }

  aimTurret(o, e, dt) {
    const G = o.groups; if (!G.turret) return;
    const target = e.aim !== null && e.aim !== undefined ? e.aim - o.face : (e.cat === 'building' ? G.turret.rotation.y + dt * 0.3 : 0);
    let d = target - G.turret.rotation.y; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    G.turret.rotation.y += d * Math.min(1, dt * 8);
  }

  // ------------------------------------------------------------------ events -> FX
  posOf(id, fallbackX, fallbackZ, air) {
    const o = this.objs.get(id);
    if (o && o.root.visible) return { x: o.root.position.x, y: o.root.position.y + (o.h || 1) * 0.5, z: o.root.position.z, o };
    const gy = this.world.map.heightAt(fallbackX, fallbackZ);
    return { x: fallbackX, y: gy + (air ? 6 : 0.8), z: fallbackZ };
  }
  visibleAt(x, z) { return this.spectate || this.world.fog[this.team]?.visible(x, z); }

  handleEvents(events, audio) {
    const fx = this.fx;
    for (const ev of events) {
      switch (ev.t) {
        case 'fire': {
          if (!this.visibleAt(ev.x, ev.z) && !this.visibleAt(ev.tx, ev.tz)) break;
          const a = this.posOf(ev.id, ev.x, ev.z, ev.air), b = this.posOf(ev.tid, ev.tx, ev.tz, ev.tair);
          if (a.o) { const yaw = Math.atan2(b.x - a.x, b.z - a.z); a.x += Math.sin(yaw) * 0.5; a.z += Math.cos(yaw) * 0.5; a.y += 0.2; }
          const col = ev.col || FX_COL[ev.faction] || 0xffffff;
          this.fireFx(ev, a, b, col);
          if (audio) audio.weapon(ev.fx, this.audioPos(ev.x, ev.z), ev.faction);
          break;
        }
        case 'hit': {
          if (!this.visibleAt(ev.x, ev.z)) break;
          const p = this.posOf(ev.id, ev.x, ev.z, ev.air);
          if (ev.shield) { const o = p.o; const r = o ? Math.max(0.7, (o.e?.r || 0.5) * 1.5) : 1; fx.shield(p.x, p.y, p.z, r, 0x52e2ff, p.x + (Math.random() - 0.5) * 2, p.z + (Math.random() - 0.5) * 2); }
          else if (ev.fx !== 'flame' && ev.fx !== 'drone') fx.sparks(p.x, p.y, p.z, ev.big ? 4 : 2, p.o?.e?.faction === 'veyr' ? 0x9bff3a : 0xffc080, 3, 0.15, 0.25, 6);
          break;
        }
        case 'impact': {
          if (!this.visibleAt(ev.x, ev.z)) break;
          const y = this.world.map.heightAt(ev.x, ev.z) + (ev.air ? 6 : 0.4);
          this.impactFx(ev, ev.x, y, ev.z);
          if (audio && (ev.fx === 'artillery' || ev.fx === 'shell' || ev.fx === 'rocket' || ev.fx === 'brood' || ev.fx === 'plasma')) audio.explosion(this.audioPos(ev.x, ev.z), 0.35);
          break;
        }
        case 'death': this.onDeath(ev, audio); break;
        case 'build_start': if (ev.owner === this.pid && audio) audio.ui('build'); break;
        case 'warp': if (this.visibleAt(ev.x, ev.z)) { const y = this.world.map.heightAt(ev.x, ev.z); fx.ring(ev.x, y, ev.z, ev.size, 0x52e2ff, 0.8); fx.sparks(ev.x, y + 1, ev.z, 30, 0x52e2ff, 4, 0.35, 0.8, -1); fx.flash(ev.x, y, ev.z, 0x52e2ff, 20, 0.5); } break;
        case 'produced': if (ev.warp && this.visibleAt(ev.x, ev.z)) { const y = this.world.map.heightAt(ev.x, ev.z); fx.sparks(ev.x, y + 0.8, ev.z, 16, 0x52e2ff, 2.5, 0.3, 0.6, 0); fx.ring(ev.x, y, ev.z, 1.5, 0x52e2ff, 0.5); } if (ev.owner === this.pid && audio) audio.ui('ready'); break;
        case 'hatch': if (this.visibleAt(ev.x, ev.z)) { const y = this.world.map.heightAt(ev.x, ev.z); fx.sparks(ev.x, y + 0.5, ev.z, 14, 0x9bff3a, 3, 0.3, 0.6, 8); } break;
        case 'build_done': if (ev.owner === this.pid && audio) audio.ui('complete'); if (this.visibleAt(ev.x, ev.z)) fx.ring(ev.x, this.world.map.heightAt(ev.x, ev.z), ev.z, 4, FX_COL[ev.faction] || 0xffffff, 0.7); break;
        case 'blink': { const g1 = this.world.map.heightAt(ev.x, ev.z), g2 = this.world.map.heightAt(ev.tx, ev.tz); if (this.visibleAt(ev.x, ev.z)) fx.sparks(ev.x, g1 + 0.8, ev.z, 18, 0x52e2ff, 3, 0.3, 0.4, 0); if (this.visibleAt(ev.tx, ev.tz)) { fx.sparks(ev.tx, g2 + 0.8, ev.tz, 18, 0xb07bff, 3, 0.3, 0.4, 0); fx.flash(ev.tx, g2, ev.tz, 0x52e2ff, 8, 0.2); } if (audio) audio.sfx('blink', this.audioPos(ev.tx, ev.tz)); break; }
        case 'nuke_launch': if (audio) audio.alert('nuke'); break;
        case 'nuke': fx.nuke(ev.x, ev.z); if (audio) audio.explosion(this.audioPos(ev.x, ev.z), 3); break;
        case 'sunfire': { const a = this.posOf(ev.id, ev.x, ev.z, true), b = this.posOf(ev.tid, ev.tx, ev.tz, false); fx.beam(a.x, a.y, a.z, b.x, b.y, b.z, 0xffd080, 0.5, 0.5); fx.explosion(b.x, b.y, b.z, 1.5, 'mech', true); if (audio) audio.explosion(this.audioPos(ev.tx, ev.tz), 1.5); break; }
        case 'heal': { const a = this.posOf(ev.id, 0, 0), b = this.posOf(ev.tid, 0, 0); if (a.o && b.o) fx.beam(a.x, a.y + 0.2, a.z, b.x, b.y, b.z, 0x60ff90, 0.04, 0.15); break; }
        case 'rankup': if (this.visibleAt(ev.x, ev.z)) fx.sparks(ev.x, this.world.map.heightAt(ev.x, ev.z) + 1, ev.z, 20, 0xffd34a, 2, 0.3, 0.9, -2); break;
        case 'burrow': if (this.visibleAt(ev.x, ev.z)) this.fx.smokePuff(ev.x, this.world.map.heightAt(ev.x, ev.z), ev.z, 4, 0.8, 1.2, 0.2, 0.5); break;
        case 'merge': case 'morph': if (this.visibleAt(ev.x, ev.z)) fx.sparks(ev.x, this.world.map.heightAt(ev.x, ev.z) + 1, ev.z, 20, ev.t === 'merge' ? 0xb07bff : 0x9bff3a, 3, 0.3, 0.7, 0); break;
        case 'transform': if (audio) audio.sfx('transform', this.audioPos(0, 0)); break;
        case 'ability': this.abilityFx(ev, audio); break;
      }
    }
  }
  audioPos(x, z) { return { x, z, cx: this.cam.x, cz: this.cam.z, dist: this.cam.dist, vis: this.visibleAt(x, z) }; }

  fireFx(ev, a, b, col) {
    const fx = this.fx;
    switch (ev.fx) {
      case 'bullet': {
        for (let k = 0; k < (ev.multi || 1); k++) {
          const ox = (Math.random() - 0.5) * 0.3;
          fx.beam(a.x + ox, a.y, a.z, b.x + (Math.random() - 0.5) * 0.4, b.y + (Math.random() - 0.5) * 0.3, b.z, 0xffd27a, 0.025, 0.06);
        }
        fx.add.emit(a.x, a.y, a.z, 0, 0, 0, 3, 2.2, 1.2, 0.6, 0.05);
        fx.sparks(b.x, b.y, b.z, 2, 0xffd080, 3, 0.12, 0.2, 5);
        break;
      }
      case 'laser': for (let k = 0; k < (ev.multi || 1); k++) fx.beam(a.x + k * 0.2, a.y, a.z, b.x, b.y, b.z, col, 0.05, 0.12); fx.add.emit(b.x, b.y, b.z, 0, 0, 0, 2, 2, 2, 0.8, 0.08); break;
      case 'beam': fx.beam(a.x, a.y, a.z, b.x, b.y, b.z, col, ev.key === 'prism_ray' ? 0.12 : 0.07, 0.38); fx.sparks(b.x, b.y, b.z, 2, col, 2, 0.2, 0.3, 0); break;
      case 'flame': {
        const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
        for (let i = 0; i < 26 * fx.density; i++) { const s = 7 + Math.random() * 4; const sp = (Math.random() - 0.5) * 0.35; fx.add.emit(a.x, a.y - 0.1, a.z, (dx / L + sp * dz / L) * s, Math.random(), (dz / L - sp * dx / L) * s, 2.8, 1.2, 0.3, 0.5 + Math.random() * 0.6, L / s * (0.8 + Math.random() * 0.4), -1, 0.5, 2.2); }
        break;
      }
      case 'melee': fx.sparks(b.x, b.y, b.z, 4, ev.faction === 'veyr' ? 0xff4aa0 : 0xffffff, 3, 0.15, 0.2, 5); break;
      case 'psiblade': fx.beam(b.x - 0.4, b.y + 0.4, b.z, b.x + 0.4, b.y - 0.3, b.z + 0.2, 0x52e2ff, 0.06, 0.15); fx.sparks(b.x, b.y, b.z, 5, 0x52e2ff, 3, 0.2, 0.25, 0); break;
      case 'psi': { // jagged arc
        let px = a.x, py = a.y, pz = a.z; const n = 4;
        for (let i = 1; i <= n; i++) { const t = i / n; const nx = a.x + (b.x - a.x) * t + (i < n ? (Math.random() - 0.5) * 0.8 : 0), ny = a.y + (b.y - a.y) * t + (i < n ? (Math.random() - 0.5) * 0.8 : 0), nz = a.z + (b.z - a.z) * t + (i < n ? (Math.random() - 0.5) * 0.8 : 0); fx.beam(px, py, pz, nx, ny, nz, 0xb07bff, 0.07, 0.2); px = nx; py = ny; pz = nz; }
        fx.sparks(b.x, b.y, b.z, 8, 0xd0a0ff, 3, 0.3, 0.4, 0); break;
      }
      case 'eruption': {
        const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
        for (let s = 0; s < L; s += 0.8) { const px = a.x + dx / L * s, pz = a.z + dz / L * s; const gy = this.world.map.heightAt(px, pz); fx.smoke.emit(px, gy, pz, 0, 4 + Math.random() * 2, 0, 0.75, 0.7, 0.55, 0.5, 0.35, 14, 0, 0, 1); fx.smokePuff(px, gy, pz, 1, 0.5, 0.8, 0.25, 0.4); }
        break;
      }
      case 'lance': {
        const px = -(b.z - a.z), pz = b.x - a.x, L = Math.hypot(px, pz) || 1;
        for (const s of [-1, 1]) { const ox = px / L * 0.9 * s, oz = pz / L * 0.9 * s; fx.beam(a.x + s * 0.5, a.y + 1.5, a.z, b.x + ox, b.y - 0.4, b.z + oz, 0xff5a2a, 0.08, 0.25); fx.fireball(b.x + ox, b.y - 0.4, b.z + oz, 0.25, 0xff6a20, 3); }
        break;
      }
      case 'drone': {
        const n = 3;
        for (let i = 0; i < n; i++) { const ox = (Math.random() - 0.5) * 2, oy = (Math.random() - 0.5), oz = (Math.random() - 0.5) * 2; const tt = 0.35; fx.add.emit(a.x + ox, a.y + oy, a.z + oz, (b.x - a.x - ox) / tt, (b.y - a.y - oy) / tt, (b.z - a.z - oz) / tt, 1, 2.5, 3, 0.45, tt); }
        fx.sparks(b.x, b.y, b.z, 2, 0x9fefff, 2, 0.15, 0.2, 0);
        break;
      }
      case 'explode': this.fx.explosion(b.x, b.y, b.z, 1.4, 'bio', false); this.fx.sparks(b.x, b.y, b.z, 30, 0x9bff3a, 7, 0.5, 0.8, 10); break;
      default: // projectiles spawn from sim; muzzle flash
        fx.add.emit(a.x, a.y, a.z, 0, 0, 0, 2.5, 2, 1.5, 0.9, 0.08);
        if (ev.fx === 'artillery') fx.smokePuff(a.x, a.y, a.z, 3, 0.8, 1.2, 0.3, 0.8);
    }
  }

  impactFx(ev, x, y, z) {
    const fx = this.fx;
    switch (ev.fx) {
      case 'artillery': fx.explosion(x, y, z, 1.0, 'mech', false); break;
      case 'shell': case 'rocket': fx.explosion(x, y, z, 0.5, 'mech', false); break;
      case 'missile': fx.fireball(x, y, z, 0.35, 0xffb060, 6); fx.sparks(x, y, z, 6, 0xffd080, 4, 0.2, 0.3, 4); break;
      case 'plasma': fx.sparks(x, y, z, 12, ev.col || 0x66d9ff, 4, 0.3, 0.35, 2); fx.add.emit(x, y, z, 0, 0, 0, 1.5, 2.2, 3, 1.8, 0.15); break;
      case 'acid': case 'brood': fx.sparks(x, y, z, 10, 0x9bff3a, 3, 0.3, 0.5, 8); break;
      case 'spine': fx.sparks(x, y, z, 4, 0xe0d0a0, 2.5, 0.15, 0.3, 6); break;
      case 'glaive': fx.sparks(x, y, z, 6, 0xd070ff, 3, 0.2, 0.3, 2); break;
    }
  }

  abilityFx(ev, audio) {
    const fx = this.fx, w = this.world;
    const y = w.map.heightAt(ev.x, ev.z);
    if (!this.visibleAt(ev.x, ev.z) && ev.owner !== this.pid) return;
    switch (ABILITIES[ev.ab]?.as || ev.ab) {
      case 'stim': fx.sparks(ev.x, y + 1, ev.z, 12, 0xff3030, 2, 0.25, 0.4, 0); break;
      case 'scan': fx.ring(ev.x, y, ev.z, 13, 0x6fd6ff, 1.2); fx.flash(ev.x, y + 6, ev.z, 0x6fd6ff, 30, 0.8, 30); break;
      case 'tempest': case 'fungal': case 'timewarp': case 'guardian': case 'barrier': fx.ring(ev.x, y, ev.z, (ABILITIES[ev.ab]?.as || ev.ab) === 'timewarp' ? 3.5 : 2.5, (ABILITIES[ev.ab]?.as || ev.ab) === 'fungal' ? 0x9bff3a : (ABILITIES[ev.ab]?.as || ev.ab) === 'barrier' ? 0x88ffcc : 0xb07bff, 0.5); break;
      case 'transfuse': fx.sparks(ev.x, y + 1, ev.z, 20, 0x9bff3a, 2, 0.3, 0.7, -2); break;
      case 'chrono': fx.ring(ev.x, y + 2, ev.z, 3, 0x52e2ff, 0.8); break;
      case 'recall': fx.ring(ev.sx, w.map.heightAt(ev.sx, ev.sz), ev.sz, 6.5, 0x52e2ff, 0.8); break;
      case 'overcharge': case 'alignment': fx.sparks(ev.x, y + 6, ev.z, 15, 0x52e2ff, 2, 0.3, 0.5, 0); break;
    }
    if (audio) audio.sfx('ability', this.audioPos(ev.x, ev.z));
  }

  onDeath(ev, audio) {
    const o = this.objs.get(ev.id);
    const visible = this.visibleAt(ev.x, ev.z);
    if (!visible) { return; }
    const gy = this.world.map.heightAt(ev.x, ev.z);
    const r = Math.max(0.5, ev.r || 0.5);
    const kind = ev.cat === 'building' ? 'building' : ev.air ? 'air' : FK(ev.faction) !== 'mech' ? FK(ev.faction) : getDef(ev.defId)?.attrs.includes('bio') ? 'inf' : ev.defId?.includes('trooper') || ev.defId?.includes('breacher') || ev.defId?.includes('medic') || ev.defId?.includes('spectre') || ev.defId?.includes('engineer') ? 'inf' : 'mech';
    if (ev.cat === 'resource') { if (o) { this.scene.remove(o.root); this.objs.delete(ev.id); } return; }
    if (o) {
      this.objs.delete(ev.id);
      this.dying.push({ root: o.root, t: 0, dur: kind === 'building' ? 2.2 : kind === 'air' ? 3 : 1.2, kind, vy: 0, gy, r, h: o.h });
      if (o.holo) o.holo.visible = false;
    }
    const y = o ? o.root.position.y + o.h * 0.4 : gy + 0.5;
    if (kind === 'building') {
      this.fx.explosion(ev.x, gy + 1, ev.z, r * 0.9, FK(ev.faction), true);
      if (ev.faction !== 'dominion') this.fx.explosion(ev.x, gy + 1, ev.z, r * 0.8, 'mech', true);
      if (audio) audio.explosion(this.audioPos(ev.x, ev.z), 1.4);
    } else if (kind === 'air') {
      this.fx.explosion(ev.x, y, ev.z, r * 0.8, FK(ev.faction) === 'bio' ? 'bio' : 'mech', false);
      if (audio) audio.explosion(this.audioPos(ev.x, ev.z), 0.7);
    } else {
      this.fx.explosion(ev.x, y, ev.z, r * (kind === 'inf' ? 0.5 : 1), kind === 'inf' ? 'bio' : kind, r > 0.9);
      if (kind === 'inf') this.fx.sparks(ev.x, y, ev.z, 6, 0xff2020, 2, 0.2, 0.5, 8);
      if (audio) { if (kind === 'mech' || kind === 'energy') audio.explosion(this.audioPos(ev.x, ev.z), 0.5 + r * 0.3); else audio.sfx('squish', this.audioPos(ev.x, ev.z)); }
    }
  }

  // persistent area effects (storms, fields...) & projectiles
  drawWorldFx(alpha, dt) {
    const w = this.world, fx = this.fx;
    for (const p of w.projectiles) {
      if (p.delay > 0) continue;
      const dx = p.tx - p.x, dz = p.tz - p.z, D = Math.hypot(dx, dz) || 1;
      const adv = Math.min(D, p.spd * alpha * 0.05);
      const x = p.x + dx / D * adv, z = p.z + dz / D * adv;
      if (!this.visibleAt(x, z)) continue;
      const total = Math.hypot(p.tx - p.sx, p.tz - p.sz) || 1, prog = Math.min(1, 1 - (D - adv) / total);
      const m = w.map;
      const y0 = m.heightAt(p.sx, p.sz) + (p.air ? 6 : 1), y1 = m.heightAt(p.tx, p.tz) + (p.tair ? 6 : 0.6);
      let y = y0 + (y1 - y0) * prog;
      if (p.fx === 'artillery' || p.fx === 'brood') y += Math.sin(prog * Math.PI) * total * 0.3;
      else if (p.fx === 'shell') y += Math.sin(prog * Math.PI) * 0.5;
      else if (p.fx === 'missile' || p.fx === 'rocket') y += Math.sin(prog * Math.PI) * 1.2;
      const c = new THREE.Color(p.col || PROJ_COL[p.fx] || 0xffffff);
      const sz = p.fx === 'plasma' ? 1.1 : p.fx === 'artillery' ? 0.9 : p.fx === 'brood' ? 1.0 : 0.6;
      fx.add.emit(x, y, z, 0, 0, 0, c.r * 3, c.g * 3, c.b * 3, sz, 0.035);
      if (p.fx === 'rocket' || p.fx === 'missile') fx.smoke.emit(x, y, z, 0, 0.2, 0, 0.5, 0.5, 0.5, 0.35, 0.6, -0.2, 0.5, 1, 0.6);
      else if (p.fx === 'plasma' || p.fx === 'glaive') fx.add.emit(x, y, z, 0, 0, 0, c.r, c.g, c.b, sz * 0.7, 0.12);
      else if (p.fx === 'artillery') fx.add.emit(x, y, z, 0, 0, 0, 1.5, 0.8, 0.3, 0.5, 0.2);
    }
    // area effects
    const live = new Set();
    for (const f of w.effects) {
      live.add(f);
      const vis = this.visibleAt(f.x, f.z) || f.owner === this.pid;
      const gy = w.map.heightAt(f.x, f.z);
      let mesh = this.areaFx.get(f);
      if (f.type === 'storm' && vis) {
        for (let i = 0; i < 6 * fx.density; i++) { const a = Math.random() * 6.28, r = Math.random() * f.r; fx.add.emit(f.x + Math.cos(a) * r, gy + 0.5 + Math.random() * 2, f.z + Math.sin(a) * r, -Math.sin(a) * 3, 0, Math.cos(a) * 3, 1.2, 0.6, 2.5, 0.6, 0.4); }
        if (Math.random() < dt * 10) { const a = Math.random() * 6.28; fx.beam(f.x, gy + 3, f.z, f.x + Math.cos(a) * f.r, gy, f.z + Math.sin(a) * f.r, 0xd0a0ff, 0.05, 0.1); }
      } else if (f.type === 'fungal' && vis) {
        for (let i = 0; i < 4 * fx.density; i++) { const a = Math.random() * 6.28, r = Math.random() * f.r; fx.add.emit(f.x + Math.cos(a) * r, gy + 0.3, f.z + Math.sin(a) * r, 0, 1 + Math.random(), 0, 0.6, 2, 0.4, 0.5, 0.6); }
      } else if (f.type === 'scan' && Math.random() < dt * 3) fx.ring(f.x, gy, f.z, f.r, 0x6fd6ff, 1);
      else if ((f.type === 'guardian' || f.type === 'timewarp' || f.type === 'barrier') && vis) {
        if (!mesh) {
          const col = f.type === 'guardian' ? 0x52e2ff : f.type === 'timewarp' ? 0xb07bff : 0x88ffcc;
          const geo = f.type === 'barrier' ? new THREE.CylinderGeometry(f.r, f.r, 2.5, 24, 1, true) : new THREE.SphereGeometry(f.r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
          mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(0.8), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
          this.scene.add(mesh); this.areaFx.set(f, mesh);
        }
        mesh.position.set(f.x, gy + (f.type === 'barrier' ? 1.25 : 0), f.z);
        mesh.material.opacity = 0.16 + Math.sin(this.t * 6) * 0.05;
        mesh.rotation.y += dt * 0.5;
      } else if (f.type === 'nuke') {
        if (!mesh) { mesh = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.45, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2020).multiplyScalar(3), toneMapped: false, transparent: true })); this.scene.add(mesh); this.areaFx.set(f, mesh); }
        mesh.position.set(f.x, gy + 0.12, f.z); mesh.material.opacity = 0.5 + Math.sin(this.t * 12) * 0.5;
        const src = w.get(f.src);
        if (src && Math.random() < dt * 30) { const o = this.objs.get(src.id); if (o) fx.beam(o.root.position.x, o.root.position.y + 1.1, o.root.position.z, f.x, gy + 0.1, f.z, 0xff2020, 0.015, 0.05); }
      }
    }
    for (const [f, m] of this.areaFx) if (!live.has(f)) { this.scene.remove(m); this.areaFx.delete(f); }
  }

  // ------------------------------------------------------------------ selection visuals
  getRing(i) {
    if (!this.ringPool[i]) {
      const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0x40ff60, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
      m.renderOrder = 3; this.scene.add(m); this.ringPool[i] = m;
    }
    return this.ringPool[i];
  }
  drawSelection() {
    let i = 0;
    const show = (e, col, op = 0.9) => {
      const o = this.objs.get(e.id); if (!o || !o.root.visible) return;
      const m = this.getRing(i++);
      const gy = this.baseY(e, o.root.position.x, o.root.position.z);
      m.position.set(o.root.position.x, (e.air ? o.root.position.y - 0.4 : gy) + 0.12, o.root.position.z);
      const r = e.cat === 'unit' ? e.r * 1.35 + 0.15 : e.size * 0.72;
      m.scale.setScalar(r); m.material.color.set(col).multiplyScalar(1.6); m.material.opacity = op; m.visible = true;
    };
    for (const id of this.selected) {
      const e = this.world.get(id); if (!e) continue;
      show(e, e.owner === this.pid ? 0x40ff60 : e.owner < 0 ? 0xffe040 : this.world.isEnemy(this.pid, e.owner) ? 0xff4030 : 0x40a0ff);
    }
    if (this.hover && !this.selected.has(this.hover)) { const e = this.world.get(this.hover); if (e) show(e, e.owner === this.pid ? 0x40ff60 : e.owner < 0 ? 0xffe040 : 0xff4030, 0.35); }
    for (; i < this.ringPool.length; i++) this.ringPool[i].visible = false;
  }

  // floating command markers
  marker(x, z, kind) {
    const col = kind === 'attack' ? 0xff3020 : kind === 'gather' ? 0xffe040 : kind === 'rally' ? 0x40c0ff : 0x40ff60;
    this.fx.ring(x, this.world.map.heightAt(x, z), z, 1.2, col, 0.45);
  }

  // building placement ghost
  setPlacement(p) {
    if (!p) { if (this.ghost) this.ghost.visible = false; if (this.ghostCells) this.ghostCells.visible = false; if (this.powerRings) this.powerRings.forEach(r => r.visible = false); return; }
    if (!this.ghost || this.ghostKey !== p.defId) {
      if (this.ghost) this.scene.remove(this.ghost);
      this.ghost = createModel(p.defId, p.teamHex, { material: MATS.ghostOk, shadows: false });
      this.ghostKey = p.defId; this.scene.add(this.ghost);
      if (!this.ghostCells) {
        const g = new THREE.PlaneGeometry(0.92, 0.92); g.rotateX(-Math.PI / 2);
        this.ghostCells = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }), 36);
        this.ghostCells.renderOrder = 4; this.scene.add(this.ghostCells);
      }
    }
    const s = p.size, x = p.cx + s / 2, z = p.cz + s / 2;
    const m = this.world.map;
    const gy = this.baseY({ cat: 'building', size: s }, x, z);
    this.ghost.position.set(x, gy, z); this.ghost.visible = true;
    this.ghost.traverse(c => { if (c.isMesh) c.material = p.ok ? MATS.ghostOk : MATS.ghostBad; });
    const bad = new Set(p.bad || []);
    const mat4 = new THREE.Matrix4(); const col = new THREE.Color();
    let k = 0;
    for (let zz = p.cz; zz < p.cz + s; zz++) for (let xx = p.cx; xx < p.cx + s; xx++) {
      if (k >= 36) break;
      mat4.makeTranslation(xx + 0.5, (m.inside(xx, zz) ? m.heightAt(xx + 0.5, zz + 0.5) : 0) + 0.1, zz + 0.5);
      this.ghostCells.setMatrixAt(k, mat4);
      col.set(bad.has(m.idx(xx, zz)) || !p.ok && !p.bad ? 0xff3030 : 0x30ff70);
      this.ghostCells.setColorAt(k, col); k++;
    }
    this.ghostCells.count = k; this.ghostCells.instanceMatrix.needsUpdate = true; if (this.ghostCells.instanceColor) this.ghostCells.instanceColor.needsUpdate = true;
    this.ghostCells.visible = true;
    // power fields
    this.showPowerFields(p.power);
  }
  showPowerFields(on) {
    this.powerRings = this.powerRings || [];
    let i = 0;
    if (on) for (const e of this.world.ents) {
      if (e.dead || e.owner !== this.pid || !e.def.power || !e.built) continue;
      let r = this.powerRings[i];
      if (!r) { r = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3fb8ff, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false })); this.scene.add(r); this.powerRings[i] = r; }
      r.position.set(e.x, this.world.map.heightAt(e.x, e.z) + 0.2, e.z); r.scale.setScalar(e.def.power); r.visible = true; i++;
    }
    for (; i < this.powerRings.length; i++) this.powerRings[i].visible = false;
  }
  // AoE targeting circle
  setTargetCircle(x, z, r, col = 0x52e2ff) {
    if (!this.tCircle) { this.tCircle = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false })); this.scene.add(this.tCircle); }
    if (r === null) { this.tCircle.visible = false; return; }
    this.tCircle.visible = true; this.tCircle.position.set(x, this.world.map.heightAt(x, z) + 0.2, z); this.tCircle.scale.setScalar(r); this.tCircle.material.color.set(col).multiplyScalar(2);
  }
  // rally lines
  drawRally() {
    if (!this.rallyLine) {
      this.rallyLine = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0x40ff80, dashSize: 0.6, gapSize: 0.4, toneMapped: false }));
      this.rallyLine.frustumCulled = false; this.scene.add(this.rallyLine);
      const fg = new THREE.Group(); fg.add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6), new THREE.MeshBasicMaterial({ color: 0xcccccc })));
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x40ff80).multiplyScalar(2), side: THREE.DoubleSide, toneMapped: false })); fl.position.set(0.3, 0.6, 0); fg.add(fl);
      this.rallyFlags = []; this.flagProto = fg;
    }
    const pts = []; let fi = 0;
    for (const id of this.selected) {
      const b = this.world.get(id);
      if (!b || b.cat !== 'building' || b.owner !== this.pid || !b.rally) continue;
      const m = this.world.map;
      pts.push(b.x, m.heightAt(b.x, b.z) + 0.3, b.z, b.rally.x, m.heightAt(b.rally.x, b.rally.z) + 0.3, b.rally.z);
      let f = this.rallyFlags[fi]; if (!f) { f = this.flagProto.clone(); this.scene.add(f); this.rallyFlags[fi] = f; }
      f.position.set(b.rally.x, m.heightAt(b.rally.x, b.rally.z) + 0.8, b.rally.z); f.visible = true; fi++;
    }
    for (; fi < this.rallyFlags.length; fi++) this.rallyFlags[fi].visible = false;
    this.rallyLine.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.rallyLine.computeLineDistances();
    this.rallyLine.visible = pts.length > 0;
  }

  // ------------------------------------------------------------------ overlay (health bars)
  drawOverlay(showAll) {
    const ctx = this.octx; if (!ctx) return;
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    const w = this.world;
    for (const o of this.objs.values()) {
      const e = o.e;
      if (!o.root.visible || !e || e.dead || e.cat === 'resource') continue;
      const sel = this.selected.has(e.id) || this.hover === e.id;
      const dmg = e.hp < e.maxHp || (e.maxSh && e.sh < e.maxSh);
      if (!sel && !(showAll && (dmg || showAll === 'all')) && !(e.cat === 'building' && !e.built && e.owner === this.pid)) continue;
      const sp = this.project(o.root.position.x, o.root.position.y + o.h + 0.25, o.root.position.z);
      if (sp.z > 1 || sp.x < -50 || sp.y < -20 || sp.x > window.innerWidth + 50 || sp.y > window.innerHeight) continue;
      const scale = 42 / this.cam.dist;
      const bw = Math.max(18, (e.cat === 'building' ? e.size * 14 : 10 + e.r * 22) * scale);
      const bh = Math.max(3, 4 * scale);
      const x0 = sp.x - bw / 2; let y0 = sp.y;
      const own = e.owner === this.pid;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      if (e.maxSh) { ctx.fillRect(x0 - 1, y0 - bh - 2, bw + 2, bh + 1); ctx.fillStyle = '#4fc8ff'; ctx.fillRect(x0, y0 - bh - 1.5, bw * e.sh / e.maxSh, bh - 1); ctx.fillStyle = 'rgba(0,0,0,0.7)'; }
      ctx.fillRect(x0 - 1, y0 - 1, bw + 2, bh + 2);
      const f = e.hp / e.maxHp;
      ctx.fillStyle = !own && w.isEnemy(this.pid, e.owner) ? (f > 0.5 ? '#ff5040' : '#ff2a20') : f > 0.6 ? '#3cff60' : f > 0.3 ? '#ffd23c' : '#ff4030';
      ctx.fillRect(x0, y0, bw * f, bh);
      // segment ticks
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      const seg = e.maxHp > 300 ? 100 : e.maxHp > 80 ? 25 : 10;
      for (let k = seg; k < e.maxHp; k += seg) ctx.fillRect(x0 + bw * k / e.maxHp, y0, 1, bh);
      if (e.maxEn && own) { ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x0 - 1, y0 + bh + 1, bw + 2, bh - 1); ctx.fillStyle = '#d070ff'; ctx.fillRect(x0, y0 + bh + 1.5, bw * e.en / e.maxEn, bh - 2); }
      if (e.cat === 'building' && !e.built) { ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x0 - 1, y0 + bh + 2, bw + 2, bh); ctx.fillStyle = '#ffd34a'; ctx.fillRect(x0, y0 + bh + 2.5, bw * e.progress, bh - 1); }
      if (e.rank) { ctx.fillStyle = '#ffd34a'; ctx.font = `bold ${Math.round(10 * Math.max(0.8, scale))}px sans-serif`; ctx.fillText('▲'.repeat(e.rank), x0 + bw + 3, y0 + bh); }
    }
    if (!this.spectate) { this.drawOrderLines(ctx); this.drawProduction(ctx); }
    this.drawFloaters(ctx);
  }

  // ------------------------------------------------------------------ action feedback
  // Floating world-space text: purchases, plunder, salvage, units ready.
  addFloat(x, z, text, color = '#ffd34a', opts = {}) {
    this.floaters = this.floaters || [];
    if (this.floaters.length > 60) this.floaters.shift();
    this.floaters.push({ x, z, y: opts.y ?? 2.5, text, color, t: 0, dur: opts.dur || 1.8, big: !!opts.big, img: opts.img || null });
  }
  drawFloaters(ctx) {
    if (!this.floaters || !this.floaters.length) return;
    const now = performance.now() / 1000, dt = Math.min(0.1, now - (this._flT || now)); this._flT = now;
    const m = this.world.map;
    this.floaters = this.floaters.filter(f => (f.t += dt) < f.dur);
    ctx.textAlign = 'center';
    for (const f of this.floaters) {
      const k = f.t / f.dur;
      const sp = this.project(f.x, m.heightAt(f.x, f.z) + f.y + k * 2.2, f.z);
      if (sp.z > 1) continue;
      ctx.globalAlpha = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.6) / 0.4);
      const fs = f.big ? 17 : 14;
      ctx.font = `bold ${fs}px "Segoe UI", sans-serif`;
      let tx = sp.x;
      if (f.img && f.img.complete) { const iw = fs + 6, tw = ctx.measureText(f.text).width; ctx.drawImage(f.img, sp.x - (tw + iw) / 2 - 2, sp.y - fs - 2, iw, iw); tx = sp.x + iw / 2; }
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(f.text, tx, sp.y);
      ctx.fillStyle = f.color; ctx.fillText(f.text, tx, sp.y);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }
  iconImg(defId, teamHex) {
    this._iconImgs = this._iconImgs || new Map();
    const k = defId + '|' + teamHex;
    let im = this._iconImgs.get(k);
    if (!im) { im = new Image(); im.src = this.icon(defId, teamHex); this._iconImgs.set(k, im); }
    return im;
  }
  // Order lines from each selected own unit through its queued waypoints.
  drawOrderLines(ctx) {
    const w = this.world, m = w.map;
    const COL = { move: '#40ff70', amove: '#ff5040', attack: '#ff5040', patrol: '#ffd040', gather: '#ffe040', return: '#ffe040', build: '#40c8ff', construct: '#40c8ff', repair: '#40c8ff', follow: '#40ff70', ability: '#d070ff' };
    let n = 0;
    ctx.lineWidth = 1.6;
    for (const id of this.selected) {
      const e = w.get(id);
      if (!e || e.cat !== 'unit' || e.owner !== this.pid || !e.orders || !e.orders.length) continue;
      if (++n > 80) break;
      const o0 = this.objs.get(e.id); if (!o0) continue;
      let p = this.project(o0.root.position.x, o0.root.position.y + 0.15, o0.root.position.z);
      for (const o of e.orders.slice(0, 6)) {
        let x, z;
        if (o.target) { const t = w.get(o.target); if (!t) break; x = t.x; z = t.z; }
        else if (o.x !== undefined) { x = o.x; z = o.z; }
        else if (o.cx !== undefined) { const d = e.def && o.key ? w.players[e.owner].F.buildings[o.key] : null; const s = d ? d.size : 2; x = o.cx + s / 2; z = o.cz + s / 2; }
        else break;
        const q = this.project(x, m.heightAt(x, z) + 0.15, z);
        if (q.z > 1 || p.z > 1) { p = q; continue; }
        ctx.strokeStyle = COL[o.type] || '#40ff70'; ctx.globalAlpha = 0.75;
        ctx.setLineDash([7, 5]); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(q.x, q.y, 3.2, 0, 7); ctx.fill();
        p = q;
      }
    }
    ctx.globalAlpha = 1; ctx.setLineDash([]);
  }
  // Production badges over own structures: what is being built/trained/researched and progress.
  drawProduction(ctx) {
    const w = this.world, P = w.players[this.pid]; if (!P) return;
    const scale = Math.max(0.7, Math.min(1.3, 42 / this.cam.dist));
    for (const o of this.objs.values()) {
      const b = o.e;
      if (!b || b.dead || b.owner !== this.pid || b.cat !== 'building' || !o.root.visible) continue;
      const q = b.queue && b.queue[0];
      if (!q || !b.built) continue;
      const sp = this.project(o.root.position.x, o.root.position.y + o.h + 0.9, o.root.position.z);
      if (sp.z > 1 || sp.x < -40 || sp.y < -40 || sp.x > window.innerWidth + 40 || sp.y > window.innerHeight) continue;
      const s = Math.round(26 * scale), x0 = sp.x - s / 2, y0 = sp.y - s - 6;
      ctx.fillStyle = 'rgba(6,14,26,0.82)'; ctx.fillRect(x0 - 3, y0 - 3, s + 6, s + 12);
      ctx.strokeStyle = q.kind === 'research' ? '#d070ff' : '#ffd34a'; ctx.lineWidth = 1.5; ctx.strokeRect(x0 - 3, y0 - 3, s + 6, s + 12);
      if (q.kind === 'unit' && P.F.units[q.key]) { const im = this.iconImg(P.F.units[q.key].id, P.color.hex); if (im.complete) ctx.drawImage(im, x0, y0, s, s); }
      else { ctx.fillStyle = q.kind === 'research' ? '#d070ff' : '#ff6040'; ctx.font = `bold ${Math.round(s * 0.6)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(q.kind === 'research' ? '⚗' : '☢', sp.x, y0 + s * 0.72); ctx.textAlign = 'left'; }
      ctx.fillStyle = 'rgba(0,0,0,.8)'; ctx.fillRect(x0, y0 + s + 2, s, 4);
      ctx.fillStyle = q.kind === 'research' ? '#d070ff' : '#ffd34a'; ctx.fillRect(x0, y0 + s + 2, s * Math.min(1, q.t / q.total), 4);
      if (b.queue.length > 1) { ctx.font = `bold ${Math.round(11 * scale)}px sans-serif`; ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; const t = '+' + (b.queue.length - 1); ctx.strokeText(t, x0 + s + 5, y0 + 11); ctx.fillText(t, x0 + s + 5, y0 + 11); }
    }
  }

  // ------------------------------------------------------------------ portraits & icons
  renderPortrait(defId, teamHex, rect) {
    if (!defId || !rect) { return; }
    const key = defId + teamHex;
    if (key !== this.portraitKey) {
      if (this.portrait) this.pScene.remove(this.portrait);
      this.portrait = createModel(defId, teamHex, { shadows: false });
      this.pScene.add(this.portrait);
      this.portraitKey = key;
      const box = new THREE.Box3().setFromObject(this.portrait);
      const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const r = Math.max(size.x, size.y, size.z) * 0.55;
      this.pCam.position.set(c.x + r * 1.2, c.y + r * 1.1, c.z + r * 4.2); this.pCam.lookAt(c.x, c.y * 0.95, c.z);
      this.pCam.near = 0.05; this.pCam.far = r * 20; this.pCam.updateProjectionMatrix();
    }
    this.portrait.rotation.y = Math.sin(this.t * 0.6) * 0.6 + 0.4;
    const G = this.portrait.userData.groups;
    if (G.spin) G.spin.rotation.y += 0.02; if (G.wingL) { const a = Math.sin(this.t * 6) * 0.5; G.wingL.rotation.z = a; G.wingR.rotation.z = -a; }
    // dedicated small WebGL context so the portrait can live inside the HTML panel
    if (!this.pRenderer) {
      this.pRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      this.pRenderer.outputColorSpace = THREE.SRGBColorSpace;
      this.pRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.pRenderer.setClearColor(0x050a12, 1);
    }
    const pr = this.pRenderer;
    if (pr.domElement.parentNode !== rect.host) rect.host.prepend(pr.domElement);
    const W = Math.round(rect.w), Hh = Math.round(rect.h);
    if (this.pSize !== W + 'x' + Hh) { this.pSize = W + 'x' + Hh; pr.setPixelRatio(Math.min(2, window.devicePixelRatio)); pr.setSize(W, Hh, false); this.pCam.aspect = W / Hh; this.pCam.updateProjectionMatrix(); }
    pr.render(this.pScene, this.pCam);
  }

  icon(defId, teamHex = 0x2f8fff) {
    const key = defId + teamHex;
    if (this.iconCache.has(key)) return this.iconCache.get(key);
    const N = 96;
    if (!this.iconRT) { this.iconRT = new THREE.WebGLRenderTarget(N, N); this.iconBuf = new Uint8Array(N * N * 4); this.iconCanvas = document.createElement('canvas'); this.iconCanvas.width = this.iconCanvas.height = N; }
    const model = createModel(defId, teamHex, { shadows: false });
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xd0dcff, 0x504030, 2.6)); const rl = new THREE.DirectionalLight(0x88bbff, 2.0); rl.position.set(-3, 2, -2); sc.add(rl);
    const dl = new THREE.DirectionalLight(0xffffff, 3.6); dl.position.set(2, 4, 3); sc.add(dl);
    sc.add(model);
    model.rotation.y = 0.6;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const rr = Math.max(size.x, size.y, size.z) * 0.62;
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
    cam.position.set(c.x + rr * 1.4, c.y + rr * 1.5, c.z + rr * 2.6); cam.lookAt(c);
    const r = this.renderer;
    const prevTone = r.toneMapping;
    r.setRenderTarget(this.iconRT); r.setClearColor(0x000000, 0); r.clear(); r.render(sc, cam);
    r.readRenderTargetPixels(this.iconRT, 0, 0, N, N, this.iconBuf);
    r.setRenderTarget(null); r.toneMapping = prevTone;
    const ctx = this.iconCanvas.getContext('2d');
    const img = ctx.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const si = ((N - 1 - y) * N + x) * 4, di = (y * N + x) * 4;
      // linear -> sRGB approx
      for (let k = 0; k < 3; k++) img.data[di + k] = Math.min(255, Math.pow(this.iconBuf[si + k] / 255, 1 / 2.2) * 255 * 1.05);
      img.data[di + 3] = this.iconBuf[si + 3];
    }
    ctx.clearRect(0, 0, N, N); ctx.putImageData(img, 0, 0);
    const url = this.iconCanvas.toDataURL();
    this.iconCache.set(key, url);
    return url;
  }

  // ------------------------------------------------------------------ frame
  frame(alpha, dt, opts = {}) {
    if (!this.world) return;
    FOG_UNIFORMS.uTime.value += dt;
    FOG_UNIFORMS.uFogOn.value = this.world.fogEnabled && !this.spectate ? 1 : 0;
    MATS.glow.color.setScalar(2.2 + Math.sin(this.t * 2.2) * 0.35);
    this.updateCamera(dt);
    this.updateFogTexture();
    this.sync(alpha, dt);
    this.drawWorldFx(alpha, dt);
    this.fx.add.uniforms.uScale.value = this.fxScale; this.fx.smoke.uniforms.uScale.value = this.fxScale;
    this.fx.update(dt);
    this.drawSelection();
    this.drawRally();
    if (this.bloom.enabled) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    this.drawOverlay(opts.bars);
  }
}
