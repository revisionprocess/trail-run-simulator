// A trail: route geometry, elevation, terrain grid and land cover, in local metres (x east, y north).
const HASH = 30;
export const CLASS = { NONE: 0, FOREST: 1, SHRUB: 2, GRASS: 3, WETLAND: 4, URBAN: 5, BARREN: 6, WATER: 7 };

async function inflate(b64) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function loadTrail(id) {
  const res = await fetch(`data/${id}.json`);
  if (!res.ok) throw new Error(`Trail data failed to load (${res.status})`);
  const d = await res.json();
  const { w, h } = d.grid, n = w * h, raw = await inflate(d.grid.z);
  const height = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0, acc = 0; x < w; x++) {
    const i = y * w + x;
    acc += (raw[i] | raw[i + n] << 8) << 16 >> 16; // rows are stored as int16 differences, in decimetres
    acc = acc << 16 >> 16;
    height[i] = acc / 10;
  }
  d.grid.z = null;
  return new Trail(d, height, raw.subarray(2 * n));
}

export class Trail {
  constructor(d, height, cover) {
    Object.assign(this, { id: d.id, name: d.name, surface: d.surface, width: d.width, loop: d.loop, ele: d.ele });
    this.d = d; this.height = height; this.cover = cover; this.g = d.grid;
    const p = d.pts, cum = [0];
    for (let i = 2; i < p.length; i += 2) cum.push(cum.at(-1) + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]));
    this.pts = p; this.cum = cum; this.length = cum.at(-1);
    // 4 m samples, bucketed so "how far is this spot from the trail" is one lookup
    this.step = 4; this.n = Math.ceil(this.length / this.step) + 1;
    this.sx = new Float32Array(this.n); this.sy = new Float32Array(this.n);
    this.near = new Map();
    for (let i = 0; i < this.n; i++) {
      const [x, y] = this.raw(i * this.step); this.sx[i] = x; this.sy[i] = y;
      const cx = Math.floor(x / HASH), cy = Math.floor(y / HASH);
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
        const k = (cx + a + 5000) * 10000 + cy + b + 5000;
        const l = this.near.get(k); l ? l.push(i) : this.near.set(k, [i]);
      }
    }
  }
  raw(s) {
    s = Math.max(0, Math.min(this.length, s));
    let lo = 0, hi = this.cum.length - 1;
    while (hi - lo > 1) { const m = lo + hi >> 1; this.cum[m] <= s ? lo = m : hi = m; }
    const u = (s - this.cum[lo]) / (this.cum[hi] - this.cum[lo] || 1), p = this.pts;
    return [p[lo * 2] + u * (p[hi * 2] - p[lo * 2]), p[lo * 2 + 1] + u * (p[hi * 2 + 1] - p[lo * 2 + 1])];
  }
  /** Position at s metres, corners rounded over r metres. */
  at(s, r = 3) {
    let x = 0, y = 0;
    for (let i = -2; i <= 2; i++) { const q = this.raw(s + i * r / 2); x += q[0]; y += q[1]; }
    return [x / 5, y / 5];
  }
  elevation(s) {
    const e = this.ele, f = Math.max(0, Math.min(1, s / this.length)) * (e.length - 1), i = Math.min(e.length - 2, f | 0);
    return e[i] + (f - i) * (e[i + 1] - e[i]);
  }
  grade(s) { const a = Math.max(0, s - 12), b = Math.min(this.length, s + 12); return (this.elevation(b) - this.elevation(a)) / (b - a || 1); }
  heading(s, look = 12) {
    const a = Math.min(s, this.length - 1), p = this.at(a), q = this.at(Math.min(this.length, a + look));
    return (Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI + 360) % 360;
  }
  latLng(s) { const [x, y] = this.raw(s); return { lat: this.d.lat0 + y / this.d.ky, lng: this.d.lon0 + x / this.d.kx }; }
  coverAt(x, y) {
    const g = this.g, i = Math.round((x - g.x0) / g.cell), j = Math.round((y - g.y0) / g.cell);
    return i < 0 || j < 0 || i >= g.w || j >= g.h ? 0 : this.cover[j * g.w + i];
  }
  dem(x, y) {
    const g = this.g, H = this.height;
    const fx = Math.max(0, Math.min(g.w - 1.001, (x - g.x0) / g.cell)), fy = Math.max(0, Math.min(g.h - 1.001, (y - g.y0) / g.cell));
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * g.w + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + g.w] * (1 - u) + H[k + g.w + 1] * u) * v;
  }
  /** Distance to the trail and the metre mark there; {d: Infinity} beyond ~30 m. */
  nearest(x, y) {
    const l = this.near.get((Math.floor(x / HASH) + 5000) * 10000 + Math.floor(y / HASH) + 5000);
    let best = Infinity, s = 0;
    if (l) for (const i of l) {
      const j = Math.min(i + 1, this.n - 1), ax = this.sx[i], ay = this.sy[i], dx = this.sx[j] - ax, dy = this.sy[j] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const q = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
      if (q < best) { best = q; s = (i + t) * this.step; }
    }
    return { d: Math.sqrt(best), s };
  }
  /** Ground height, graded so the trail sits on it. */
  ground(x, y) {
    let h = this.dem(x, y);
    if (this.coverAt(x, y) === CLASS.WATER && h < 2) h = Math.min(h, -1.2);
    const { d, s } = this.nearest(x, y);
    if (d < 28) {
      const a = this.width / 2 + 1.2, t = Math.max(0, Math.min(1, (d - a) / (28 - a))), k = t * t * (3 - 2 * t);
      h = h * k + (this.elevation(s) - .12) * (1 - k);
    }
    return h;
  }
}
