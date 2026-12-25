// The drawn trail: real terrain, elevation and land cover, with invented trees. Shown wherever Street View has no imagery.
import * as THREE from '../vendor/three.module.min.js';
import { CLASS } from './trail.js';

const OLD_GROWTH = new Set(['avenue-of-the-giants', 'newton-b-drury', 'lady-bird-johnson', 'james-irvine', 'prairie-creek', 'bull-creek', 'trillium-falls']);
const N = 132, REACH = 3400, SNAP = 8;
const warp = u => REACH * (.028 * u + .972 * u ** 3);
const rnd = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const C = h => new THREE.Color(h);
const GROUND = { 0: C(0x6d7a4a), 1: C(0x4a4226), 2: C(0x66733c), 3: C(0x86904c), 4: C(0x737a45), 5: C(0x7d8168), 6: C(0x8d8677), 7: C(0x40606a) };
const TRAIL = { road: C(0x55565a), paved: C(0x77767a), dirt: C(0x7a5a3c), beach: C(0x6e675d) };

/** Merge simple parts into one vertex-coloured geometry. */
function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const [g0, color, shade] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, c = C(color);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const s = shade ? shade(p.getX(i), p.getY(i), p.getZ(i)) : 1; col.push(c.r * s, c.g * s, c.b * s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
function trunk(r, h, top, seg = 14) {
  const g = new THREE.CylinderGeometry(r * top, r, h, seg, 6), p = g.attributes.position;
  g.translate(0, h / 2, 0);
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i), k = 1 + .09 * Math.sin(a * 7) + .7 * Math.exp(-y / h * 32);
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals(); return g;
}
/** Whorls of drooping boughs, each folded along its spine so it catches light. */
function boughs(y0, y1, r0, whorls, per, seed) {
  const pos = [], nor = [];
  for (let i = 0; i < whorls; i++) {
    const t = i / (whorls - 1), R = r0 * (1 - t * .9) * (.75 + .25 * Math.sin(Math.min(1, t * 5 + .3) * 1.57)), n = Math.max(4, Math.round(per * (1 - t * .45)));
    for (let k = 0; k < n; k++) {
      const a = (k + rnd(i, k, seed)) / n * 6.283 + i, l = R * (.7 + .5 * rnd(k, i, seed + 1)), y = y0 + (y1 - y0) * (t + (rnd(k, i, seed + 2) - .5) / whorls), w = l * .3 + .12;
      const dx = Math.cos(a), dz = Math.sin(a), drop = l * (.28 + .3 * rnd(i, k, seed + 3)), at = (f, side, dy) => [dx * l * f - dz * w * side, y - drop * f * f + l * .12 * f + dy, dz * l * f + dx * w * side];
      const A = at(0, 0, 0), M = at(.5, 0, .1 * w), L = at(.55, 1, -.45 * w), Q = at(.55, -1, -.45 * w), T = at(1, 0, 0);
      for (const tri of [[A, L, M], [A, M, Q], [M, L, T], [M, T, Q]]) for (const v of tri) { pos.push(...v); const q = Math.hypot(v[0], .55 * l + .3, v[2]) || 1; nor.push(v[0] / q, (.55 * l + .3) / q, v[2] / q); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return [[g, 0x47663a, (x, y, z) => .42 + .75 * Math.min(1, Math.hypot(x, z) / r0) + .18 * Math.sin(y * 3)]];
}
function blades(n, len, width, arch, color, seed) {
  const pos = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.283 + rnd(i, 3, seed), l = len * (.7 + .5 * rnd(i, 4, seed)), dx = Math.cos(a), dz = Math.sin(a), px = -dz * width, pz = dx * width;
    const at = t => [dx * l * t * arch, l * (t * (1.25 - arch * .3) - t * t * arch * .85), dz * l * t * arch];
    for (let k = 0; k < 4; k++) {
      const A = at(k / 4), B = at((k + 1) / 4), w = 1 - k / 4 * .8, v = 1 - (k + 1) / 4 * .98;
      const a1 = [A[0] + px * w, A[1], A[2] + pz * w], a2 = [A[0] - px * w, A[1], A[2] - pz * w], b1 = [B[0] + px * v, B[1], B[2] + pz * v], b2 = [B[0] - px * v, B[1], B[2] - pz * v];
      pos.push(...a1, ...b1, ...a2, ...a2, ...b1, ...b2);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  return [[g, color, (x, y) => .55 + .6 * Math.min(1, y / len)]];
}
function lump(seed, squash, color) {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + .22 * Math.sin(x * 5 + seed) * Math.cos(z * 4.3 + y * 5);
    p.setXYZ(i, x * f, y * f * squash, z * f);
  }
  g.setAttribute('normal', p.clone()); return [[g, color, (x, y, z) => (.5 + .5 * Math.max(0, y + .5)) * (.85 + .3 * Math.sin(x * 11) * Math.sin(z * 13 + y * 9))]];
}
function house() {
  const b = new THREE.BoxGeometry(9, 3.4, 7); b.translate(0, 1.7, 0);
  const r = new THREE.CylinderGeometry(.1, 6.2, 2.4, 4); r.rotateY(Math.PI / 4); r.scale(1.15, 1, .9); r.translate(0, 4.6, 0);
  const w = new THREE.BoxGeometry(5, 1.1, 7.1); w.translate(0, 1.9, 0);
  return [[b, 0xb9b3a2], [r, 0x4c4a4d], [w, 0x39444c]];
}
const KIND = {
  redwood: { geo: () => merge([[trunk(1, 60, .32), 0x6b432c, (x, y) => .55 + .45 * Math.min(1, y / 9)], ...boughs(27, 61, 6.2, 17, 8, 1)]), max: 1500, shadow: true },
  spruce: { geo: () => merge([[trunk(.42, 24, .2, 8), 0x55463a], ...boughs(2.6, 24.5, 4, 14, 8, 7)]), max: 1500, shadow: true },
  fern: { geo: () => merge(blades(13, 1.25, .11, .95, 0x4e7a34, 5)), max: 1700 },
  tuft: { geo: () => merge(blades(12, .75, .035, .5, 0x9a9a55, 9)), max: 1700 },
  reed: { geo: () => merge(blades(14, 1.5, .03, .28, 0x8f9150, 11)), max: 1700 },
  bush: { geo: () => merge(lump(2, .7, 0x4a6635)), max: 1200 },
  rock: { geo: () => merge(lump(8, .55, 0x65625f)), max: 500 },
  house: { geo: () => merge(house()), max: 200, shadow: true },
};

export class World {
  constructor(canvas) {
    const lite = matchMedia('(pointer: coarse)').matches; this.lite = lite;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0xc4d2d0, .004);
    this.camera = new THREE.PerspectiveCamera(68, 1, .15, 9000);
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.hemi = new THREE.HemisphereLight(0xdfeef2, 0x5d5a42, 2.7); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe3b0, 2.9); this.scene.add(this.sun, this.sun.target);
    if (!lite) {
      this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -.0012; this.sun.shadow.normalBias = .15;
      Object.assign(this.sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 1, far: 420 });
    }
    this.sky(); this.terrain(); this.ribbon(); this.water();
    this.plants = {};
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    for (const k in KIND) {
      const m = new THREE.InstancedMesh(KIND[k].geo(), mat, KIND[k].max);
      m.frustumCulled = false; m.count = 0; m.castShadow = !!KIND[k].shadow; m.receiveShadow = !KIND[k].shadow;
      this.plants[k] = m; this.root.add(m);
    }
    this.cells = new Map(); this.fog = .004; this.fogColor = C(0xc4d2d0); this.look = { yaw: 0, pitch: 0 };
  }
  sky() {
    this.skyU = { top: { value: C(0x5d93b8) }, low: { value: C(0xc4d2d0) }, sun: { value: new THREE.Vector3(.45, .55, -.5).normalize() } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(8000, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 d;uniform vec3 top,low,sun;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
        void main(){vec3 v=normalize(d);float e=max(v.y,0.);vec3 c=mix(low,top,smoothstep(0.,.55,e));
        vec2 q=v.xz/(e+.18)*1.6;float k=n(q)*.5+n(q*2.1)*.3+n(q*4.7)*.2;c=mix(c,vec3(.95,.96,.95),smoothstep(.48,.8,k)*smoothstep(.03,.3,e)*.75);
        float s=max(dot(v,sun),0.);c+=vec3(1.,.85,.6)*(pow(s,350.)*1.2+pow(s,10.)*.22);gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }` }));
    this.dome.renderOrder = -1; this.scene.add(this.dome);
  }
  terrain() {
    const g = new THREE.BufferGeometry(), M = N + 1, idx = [];
    this.tp = new Float32Array(M * M * 3); this.tc = new Float32Array(M * M * 3);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * M + i; idx.push(a, a + M, a + 1, a + 1, a + M, a + M + 1); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(this.tp, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.tc, 3));
    this.origin = { value: new THREE.Vector2() };
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = s => {
      s.uniforms.origin = this.origin;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;uniform vec2 origin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=position.xz+origin;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vG;float gh(vec2 p){p=mod(p,512.);return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
        float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+1.),f.x),f.y);}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat q=gn(vG*.4)*.45+gn(vG*2.3)*.35+gn(vG*9.)*.3;diffuseColor.rgb*=.6+.75*q;');
    };
    this.land = new THREE.Mesh(g, m); this.land.frustumCulled = false; this.land.receiveShadow = true; this.root.add(this.land);
  }
  ribbon() {
    this.rn = 260; const g = new THREE.BufferGeometry(), idx = [];
    this.rp = new Float32Array(this.rn * 9); this.rc = new Float32Array(this.rn * 9);
    for (let i = 0; i < this.rn - 1; i++) for (const o of [0, 1]) { const a = i * 3 + o; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(this.rp, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.rc, 3));
    this.road = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    this.road.frustumCulled = false; this.road.receiveShadow = true; this.root.add(this.road);
    // centre line dashes, roads only
    this.dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(.13, 3).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xe0b93c, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -8 }), 40);
    this.dash.frustumCulled = false; this.root.add(this.dash);
  }
  water() {
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x3e6672, shininess: 60, specular: 0x9aa7a5, transparent: true, opacity: .93 }));
    this.time = { value: 0 };
    this.sea.material.onBeforeCompile = s => {
      s.uniforms.t = this.time; s.uniforms.origin = this.origin;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;uniform vec2 origin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=position.xz+origin;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;uniform float t;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(normal+vec3(sin(vG.x*.31+vG.y*.17+t)+sin(vG.y*.9-t*1.7)*.6,sin(vG.y*.27-vG.x*.13+t*.8)+sin(vG.x*1.1+t*1.3)*.6,0.)*.055);');
    };
    this.root.add(this.sea);
  }
  setTrail(t) {
    this.trail = t; this.cells.clear(); this.under = new Map(); this.ax = this.az = NaN; this.old = OLD_GROWTH.has(t.id); this.dash.visible = t.surface === 'road'; this.fogReady = false;
  }
  resize(w, h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w < h ? 78 : 66; this.camera.updateProjectionMatrix(); }

  /** Things standing in one cell of the world; the same every visit. */
  cell(map, size, i, j, fn) {
    const k = (i + 40000) * 100000 + j + 40000; let v = map.get(k);
    if (v === undefined) {
      if (map.size > 30000) map.clear();
      const x = (i + rnd(i, j, 1)) * size, y = (j + rnd(i, j, 2)) * size;
      v = fn.call(this, i, j, x, y); map.set(k, v);
    }
    return v;
  }
  tree(i, j, x, y) {
    const t = this.trail, c = t.coverAt(x, y), a = rnd(i, j, 3), b = rnd(i, j, 4), { d } = t.nearest(x, y);
    let kind, s = 1, r = 1;
    if (c === CLASS.FOREST) {
      const big = this.old || a < .25;
      if (a > (this.old ? .8 : .92)) { kind = 'spruce'; s = .5 + b * .8; r = s * 4.2; }
      else if (big) { kind = 'redwood'; s = this.old ? .55 + b * b * 1.15 : .4 + b * .35; r = s * 2.4; if (this.old && a > .42) return null; }
      else { kind = a < .6 ? 'spruce' : 'redwood'; s = kind === 'spruce' ? .8 + b * .7 : .3 + b * .2; r = kind === 'spruce' ? s * 3.6 : 2; }
    } else if (c === CLASS.SHRUB && a < .1) { kind = 'spruce'; s = .3 + b * .5; r = s * 4; }
    else if (c === CLASS.URBAN && a < .05) { kind = 'house'; s = .8 + b * .5; r = 11; }
    else if (c === CLASS.URBAN && a < .1) { kind = 'spruce'; s = .3 + b * .4; r = 2; }
    else return null;
    if (d < t.width / 2 + r + .9) return null;
    return { kind, x, y, z: t.ground(x, y) - .3 * s, s, w: s * (.85 + rnd(i, j, 6) * .4), a: rnd(i, j, 5) * 6.28 };
  }
  shrub(i, j, x, y) {
    const t = this.trail, c = t.coverAt(x, y), a = rnd(i, j, 7), b = rnd(i, j, 8), { d } = t.nearest(x, y);
    let kind, s;
    if (c === CLASS.FOREST) { if (a > .62) return null; kind = a < .55 ? 'fern' : 'bush'; s = kind === 'fern' ? .6 + b * .8 : .4 + b * .7; }
    else if (c === CLASS.WETLAND) { if (a > .9) return null; kind = 'reed'; s = .6 + b * .6; }
    else if (c === CLASS.BARREN) { if (a > .16) return null; kind = a < .1 ? 'rock' : 'tuft'; s = kind === 'rock' ? .12 + b * b * .9 : .6 + b * .5; }
    else if (c === CLASS.WATER) return null;
    else { if (a > .8) return null; kind = a < (c === CLASS.SHRUB ? .22 : .04) ? 'bush' : 'tuft'; s = kind === 'bush' ? .5 + b * 1.1 : .6 + b * .7; }
    if (d < t.width / 2 + (kind === 'bush' || kind === 'rock' ? s + .4 : .35)) return null;
    return { kind, x, y, z: t.ground(x, y) - (kind === 'rock' ? .1 : 0), s, w: s, a: b * 40 };
  }
  rebuild(s, x, y) {
    const t = this.trail, M = N + 1, P = this.tp, K = this.tc, dirt = TRAIL[t.surface];
    this.ax = Math.round(x / SNAP) * SNAP; this.az = Math.round(y / SNAP) * SNAP;
    const ax = this.ax, ay = this.az, ay0 = this.ah = t.elevation(s); // anchor
    this.root.position.set(ax, ay0, -ay); this.origin.value.set(((ax % 5120) + 5120) % 5120, ((-ay % 5120) + 5120) % 5120);
    for (let j = 0, n = 0; j < M; j++) for (let i = 0; i < M; i++, n += 3) {
      const dx = warp(i / N * 2 - 1), dy = -warp(j / N * 2 - 1), gx = ax + dx, gy = ay + dy, h = t.ground(gx, gy);
      P[n] = dx; P[n + 1] = h - ay0; P[n + 2] = -dy;
      let k = t.coverAt(gx, gy); if (k === CLASS.WATER && h > 2 || k !== CLASS.WATER && h < .6 && k !== CLASS.WETLAND) k = h > 2 ? CLASS.WATER : CLASS.BARREN;
      const c = GROUND[k], far = Math.min(1, Math.hypot(dx, dy) / 260), g = k === CLASS.FOREST ? far : 0;
      K[n] = c.r * (1 - g) + .045 * g; K[n + 1] = c.g * (1 - g) + .09 * g; K[n + 2] = c.b * (1 - g) + .04 * g;
    }
    const lg = this.land.geometry; lg.attributes.position.needsUpdate = lg.attributes.color.needsUpdate = true; lg.computeVertexNormals();
    for (let i = 0; i < this.rn; i++) {
      const d = i < 40 ? -60 + i * 1.5 : (i - 40) * (i < 140 ? 1.5 : 1.5 + (i - 140) * .03), q = Math.max(0, Math.min(t.length, s + d));
      const [cx, cy] = t.at(q, 3), a = t.heading(Math.max(0, q - 3), 6) * Math.PI / 180, hw = t.width / 2 * (t.surface === 'dirt' || t.surface === 'beach' ? 1 + .1 * Math.sin(q * .37) + .08 * Math.sin(q * .83) : 1), e = t.elevation(q) - ay0 + .02 + Math.abs(d) * .004;
      for (const o of [-1, 0, 1]) {
        const n = (i * 3 + o + 1) * 3; this.rp[n] = cx + Math.cos(a) * hw * o - ax; this.rp[n + 1] = e - (o ? .05 : 0); this.rp[n + 2] = -(cy - Math.sin(a) * hw * o - ay);
        const v = (t.surface === 'dirt' ? .8 + .3 * rnd(Math.round(q / 2), o, 4) : 1) * (o || t.surface === 'road' ? .92 : 1.12);
        this.rc[n] = dirt.r * v; this.rc[n + 1] = dirt.g * v; this.rc[n + 2] = dirt.b * v;
      }
    }
    const rg = this.road.geometry; rg.attributes.position.needsUpdate = rg.attributes.color.needsUpdate = true; rg.computeVertexNormals();
    const m = this.m4 ||= new THREE.Matrix4(), q4 = this.q4 ||= new THREE.Quaternion(), v3 = this.v3 ||= new THREE.Vector3(), s3 = this.s3 ||= new THREE.Vector3(), up = this.up ||= new THREE.Vector3(0, 1, 0);
    if (this.dash.visible) for (let i = 0, b = Math.floor(s / 12) * 12 - 24; i < 40; i++) {
      const q = Math.min(t.length, Math.max(0, b + i * 12)), [cx, cy] = t.at(q, 3);
      this.dash.setMatrixAt(i, m.compose(v3.set(cx - ax, t.elevation(q) - ay0 + .06 + Math.abs(q - s) * .0045, ay - cy), q4.setFromAxisAngle(up, -t.heading(q, 5) * Math.PI / 180), s3.set(1, 1, 1))); this.dash.instanceMatrix.needsUpdate = true;
    }
    for (const k in this.plants) this.plants[k].count = 0;
    const put = o => {
      if (!o) return; const p = this.plants[o.kind]; if (p.count >= KIND[o.kind].max) return;
      p.setMatrixAt(p.count++, m.compose(v3.set(o.x - ax, o.z - ay0, ay - o.y), q4.setFromAxisAngle(up, o.a), s3.set(o.w, o.s, o.w)));
    };
    const ring = (map, size, R, fn) => {
      const ci = Math.floor(ax / size), cj = Math.floor(ay / size), n = Math.ceil(R / size);
      for (let r = 0; r <= n; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : 2 * r || 1) if (a * a + b * b <= n * n) put(this.cell(map, size, ci + a, cj + b, fn));
    };
    ring(this.cells, 7.5, this.lite ? 170 : 230, this.tree); ring(this.under, 2.2, this.lite ? 34 : 46, this.shrub);
    for (const k in this.plants) this.plants[k].instanceMatrix.needsUpdate = true;
  }
  /** speed is in metres per second of real time, so views stay steady at hyper speed. */
  render(s, speed, now, dt, bob) {
    const t = this.trail; if (!t) return;
    const [x, y] = t.at(s, Math.max(3, speed * .12));
    if (!(Math.abs(x - this.ax) < SNAP * .75 && Math.abs(y - this.az) < SNAP * .75)) this.rebuild(s, x, y);
    const e = t.elevation(s), look = Math.max(14, speed * .45), [lx, ly] = t.at(Math.min(t.length, s + look), Math.max(3, look * .3));
    let hd = Math.atan2(lx - x, ly - y); if (t.length - s < 3) hd = this.hd ?? hd;
    if (this.hd === undefined) this.hd = hd;
    let dh = hd - this.hd; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.hd += dh * (Math.abs(dh) > 2 ? 1 : 1 - Math.exp(-dt * (4 + speed * .1)));
    const pitch = Math.atan((t.elevation(Math.min(t.length, s + look)) - e) / look) * .7 + .035;
    const yaw = this.hd + this.look.yaw, p = Math.max(-1.2, Math.min(1.35, pitch + this.look.pitch));
    const cam = this.camera; cam.position.set(x + Math.cos(this.hd) * bob.x, e + 1.68 + bob.y, -y + Math.sin(this.hd) * bob.x);
    cam.lookAt(cam.position.x + Math.sin(yaw) * Math.cos(p), cam.position.y + Math.sin(p), cam.position.z - Math.cos(yaw) * Math.cos(p));
    this.dome.position.copy(cam.position); this.time.value = now / 1000 % 6283;
    this.sea.position.y = -(this.ah || 0) + .15;
    this.sun.target.position.set(x, e, -y); this.sun.position.set(x, e, -y).addScaledVector(this.skyU.sun.value, 210);
    const forest = t.coverAt(x, y) === CLASS.FOREST, f = forest ? (this.old ? .0085 : .0065) : .00075, k = this.fogReady ? 1 - Math.exp(-dt * .8) : 1; this.fogReady = true;
    this.fog += (f - this.fog) * k; this.fogColor.lerp(C(forest ? 0xb3c4b2 : 0xc3d3d8), k);
    this.scene.fog.density = this.fog; this.scene.fog.color.copy(this.fogColor); this.skyU.low.value.copy(this.fogColor);
    this.renderer.render(this.scene, cam);
  }
}
