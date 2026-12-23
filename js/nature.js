// Vegetation and roadside furniture. createNature(world, circuit) -> {group, colliders, update}
import * as THREE from 'three';
import { rng, pointInPoly, headingOf, clamp } from './geo.js';
import { createGarages } from './garage.js';
import { HEDGES, onPaving, isClose } from './ashley.js';

const SOFT = new Set(['footway', 'path', 'steps', 'cycleway', 'bridleway']);
const CHUNK = 400, BIG = 800;
const WIDE = new Set(['service', 'track', 'bridleway']);
const key = (i, j) => (i + 2000) * 4096 + (j + 2000);
function bucket(map, k) { let a = map.get(k); if (!a) map.set(k, a = []); return a; }
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

// ---------- spatial queries ----------
function makeQueries(world) {
  const C = 20, PAD = 16, segs = new Map(), builds = new Map();
  const addBox = (map, x0, z0, x1, z1, item) => {
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++)
      for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) bucket(map, key(i, j)).push(item);
  };
  const addLine = (pts, half, loop) => {
    for (let i = 1; i < pts.length + (loop ? 1 : 0); i++) {
      const a = pts[i - 1], b = pts[i % pts.length];
      addBox(segs, Math.min(a[0], b[0]) - PAD, Math.min(a[1], b[1]) - PAD, Math.max(a[0], b[0]) + PAD, Math.max(a[1], b[1]) + PAD,
        [a[0], a[1], b[0], b[1], half + 0.8]);
    }
  };
  const drivable = world.roads.filter(r => !SOFT.has(r.kind));
  for (const r of world.roads) if (!SOFT.has(r.kind) || WIDE.has(r.kind)) addLine(r.pts, WIDE.has(r.kind) ? Math.max(r.width / 2, 3.5) : r.width / 2, false);
  for (const d of world._drives || []) addLine([d.a, d.b], d.half - .3, false);
  // garage forecourts and the straight run from each to its nearest road
  const garages = [...(world._garageList ||= createGarages(world).list), ...(world._pumps || [])].map(g => {
    const n = world.nearestRoad(g.x, g.z, r => !SOFT.has(r.kind)) || g;
    return [g.x, g.z, n.x, n.z];
  });
  const open = (x, z, r = 0) => {
    for (const g of garages) if (segDist(x, z, g[0], g[1], g[2], g[3]) < 6 + r) return false;
    return true;
  };
  for (const c of world.circuits) addLine(c.pts, c.width / 2, true);
  for (const b of world.buildings) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const [x, z] of b.poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    addBox(builds, x0 - 4, z0 - 4, x1 + 4, z1 + 4, b.poly);
  }
  /** true if a disc of radius r respects every road/circuit clearance (r <= 10) */
  const clear = (x, z, r = 0) => {
    if (!open(x, z, r)) return false;
    const a = segs.get(key(Math.floor(x / C), Math.floor(z / C)));
    if (a) for (const s of a) if (segDist(x, z, s[0], s[1], s[2], s[3]) < s[4] + r + 0.01) return false;
    return true;
  };
  /** true if inside (or within m <= 4 of) a building */
  const built = (x, z, m = 0.5) => {
    const a = builds.get(key(Math.floor(x / C), Math.floor(z / C)));
    if (a) for (const p of a) {
      if (pointInPoly(x, z, p)) return true;
      for (let i = 1; i < p.length; i++) if (segDist(x, z, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]) < m) return true;
    }
    return false;
  };
  return { clear, built, drivable, open };
}

/** coarse distance-to-nearest-circuit field */
function circuitField(world) {
  const S = 8, R = 208, map = new Map();
  const done = new Set();
  for (const c of world.circuits) for (let s = 0; s < c.length; s += 8) {
    const p = c.at(s), ci = Math.round(p.x / S), cj = Math.round(p.z / S), n = R / S;
    if (done.has(key(ci, cj))) continue;
    done.add(key(ci, cj));
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const d = Math.hypot((ci + i) * S - p.x, (cj + j) * S - p.z);
      if (d > R) continue;
      const k = key(ci + i, cj + j), o = map.get(k);
      if (o === undefined || d < o) map.set(k, d);
    }
  }
  return (x, z) => map.get(key(Math.round(x / S), Math.round(z / S))) ?? 999;
}

// ---------- geometry ----------
const tmpC = new THREE.Color();
function paint(g, color) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  tmpC.set(color);
  for (let i = 0; i < n; i++) tmpC.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
/** merge to a non-indexed position/normal/color geometry */
function merge(list) {
  const flat = list.map(g => g.index ? g.toNonIndexed() : g);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    let len = 0; for (const g of flat) len += g.attributes[name].array.length;
    const a = new Float32Array(len); let o = 0;
    for (const g of flat) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(a, 3));
  }
  return out;
}
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (r0, r1, h, n, x, y, z, c, open = true) => paint(new THREE.CylinderGeometry(r0, r1, h, n, 1, open).translate(x, y, z), c);
const blob = (r, x, y, z, c, sy = 1) => paint(new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z), c);
const cone = (r, h, y, c) => paint(new THREE.ConeGeometry(r, h, 7, 1, true).translate(0, y, 0), c);

function gateGeo() {
  const c = '#9a7a55', l = [];
  for (const x of [-1.55, 1.55]) l.push(box(.18, 1.5, .18, x, .65, 0, c));
  for (let i = 0; i < 5; i++) l.push(box(3, .09, .06, 0, .28 + i * .23, 0, c));
  const brace = paint(new THREE.BoxGeometry(3.1, .08, .05).rotateZ(.31).translate(0, .74, .04), c);
  return merge([...l, brace]);
}
// ---------- foliage atlas (painted in memory, coverage-preserving mipmaps) ----------
const ATLAS = 1024, CELL = 256, CUT = 0.45;
function paintAtlas() {
  const px = new Uint8Array(ATLAS * ATLAS * 4), R = rng(77);
  let ox = 0, oy = 0;
  const cell = i => { ox = (i % 4) * CELL; oy = Math.floor(i / 4) * CELL; };
  const dot = (x, y, r, g, b) => {
    if (x < 3 || y < 3 || x >= CELL - 3 || y >= CELL - 3) return;
    const o = ((oy + y) * ATLAS + ox + x) * 4;
    px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255;
  };
  /** pointed leaf with midrib; y is up */
  const leaf = (x, y, len, wid, ang, col, k = 1, lobes = 0) => {
    const c = Math.cos(ang), s = Math.sin(ang), m = Math.ceil(len);
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) {
      const u = (i * c + j * s) / len, v = -i * s + j * c;
      if (u < -1 || u > 1) continue;
      const w = wid * (1 - u * u) * (lobes ? 0.82 + 0.3 * Math.abs(Math.sin(u * lobes)) : 1);
      if (Math.abs(v) > w) continue;
      const t = k * (Math.abs(v) < 0.8 ? 1.22 : v > 0 ? 1.04 : 0.86);
      dot((x + i) | 0, (y + j) | 0, Math.min(255, col[0] * t), Math.min(255, col[1] * t), Math.min(255, col[2] * t));
    }
  };
  const line = (x0, y0, x1, y1, w0, w1, col) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, w = w0 + (w1 - w0) * t;
      for (let i = -Math.floor(w / 2); i <= w / 2; i++) dot((x + i) | 0, y | 0, col[0], col[1], col[2]);
    }
  };
  const TWIG = [92, 72, 50];
  /** ragged disc of leaves on twigs */
  const cluster = (n, len, wid, col, radius, lobes) => {
    for (let t = 0; t < 9; t++) { const a = t * 0.7 + R(); line(128, 128, 128 + Math.cos(a) * radius * 0.85, 128 + Math.sin(a) * radius * 0.85, 4, 1, TWIG); }
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * radius, k = 0.62 + 0.55 * (i / n) + R() * 0.12;
      leaf(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, len * (0.75 + R() * 0.5), wid * (0.8 + R() * 0.4), a + (R() - 0.5) * 1.6, col, k, lobes);
    }
  };
  cell(0); cluster(230, 17, 9, [104, 142, 54], 105, 9);
  cell(1); cluster(250, 11, 7, [142, 170, 66], 108, 0);
  cell(2); // conifer spray
  line(128, 6, 128, 244, 6, 2, TWIG);
  for (let y = 14; y < 240; y += 5) for (const side of [-1, 1]) {
    const L = (250 - y) * 0.45 + 8, ex = 128 + side * L * (0.8 + R() * 0.3), ey = y + L * 0.35;
    line(128, y, ex, ey, 2, 1, TWIG);
    for (let t = 0.1; t < 1; t += 0.09) {
      const x = 128 + (ex - 128) * t, yy = y + (ey - y) * t, k = 0.7 + R() * 0.5;
      for (const d of [-1, 1]) line(x, yy, x + side * 6, yy + d * 9, 2, 1, [52 * k, 98 * k, 68 * k]);
    }
  }
  cell(3); cluster(340, 13, 8, [92, 132, 48], 112, 5);
  cell(4); // dense opaque hedge interior
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) { const o = ((oy + y) * ATLAS + ox + x) * 4; px[o] = 34; px[o + 1] = 50; px[o + 2] = 22; px[o + 3] = 255; }
  for (let i = 0; i < 700; i++) leaf(R() * 256, R() * 256, 11, 6.5, R() * 6.28, [84, 120, 45], 0.55 + R() * 0.65);
  cell(5); // grass tuft
  for (let i = 0; i < 90; i++) {
    const x = 128 + (R() - 0.5) * 120, h = 90 + R() * 155, lean = (R() - 0.5) * 130, k = 0.75 + R() * 0.45;
    const col = R() < 0.14 ? [184 * k, 168 * k, 100 * k] : [118 * k, 148 * k, 58 * k];
    line(x, 3, x + lean * 0.4, h * 0.65, 6, 4, col); line(x + lean * 0.4, h * 0.65, x + lean, h, 4, 1, col);
  }
  cell(6); // nettles
  for (let s = 0; s < 6; s++) {
    const x = 40 + s * 35 + R() * 14, h = 160 + R() * 80;
    line(x, 3, x, h, 5, 2, [90, 112, 52]);
    for (let y = 40; y <= h; y += 26) for (const d of [-1, 1]) leaf(x + d * 18, y - 5, 21 * (1.25 - y / 500), 10, d > 0 ? -0.35 : 3.5, [78, 118, 46], 0.75 + R() * 0.45, 22);
    leaf(x, h + 6, 12, 7, 1.57, [96, 138, 52]);
  }
  cell(7); // cow parsley
  for (let s = 0; s < 5; s++) {
    const x = 45 + s * 42 + R() * 12, h = 150 + R() * 85;
    line(128 + (x - 128) * 0.3, 3, x, h, 4, 2, [112, 138, 70]);
    for (let k = -2; k <= 2; k++) {
      const ux = x + k * 13 + R() * 6, uy = h + 14 - Math.abs(k) * 4 + R() * 6;
      line(x, h - 14, ux, uy, 2, 1, [130, 150, 90]);
      for (let i = 0; i < 16; i++) leaf(ux + (R() - 0.5) * 17, uy + (R() - 0.5) * 7, 3, 2.6, 0, [236, 236, 214], 0.9 + R() * 0.15);
    }
  }
  for (let i = 0; i < 60; i++) leaf(50 + R() * 156, 14 + R() * 80, 13, 5, R() * 3.14, [88, 128, 50], 0.8 + R() * 0.4, 18);
  cell(8); // ivy
  for (let i = 0; i < 190; i++) {
    const x = 24 + R() * 208, y = 10 + R() * 236 * (0.55 + 0.45 * R()), k = 0.65 + R() * 0.6;
    for (const a of [1.57, 0.4, 2.74]) leaf(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 9, 5, a, [56, 96, 44], k);
  }
  cell(9); // bark, neutral so vertex colour sets the species
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) { const o = ((oy + y) * ATLAS + ox + x) * 4; px[o] = px[o + 1] = 186; px[o + 2] = 180; px[o + 3] = 255; }
  for (let i = 0; i < 520; i++) {
    const x = 4 + R() * 248, y = R() * 250, k = 80 + R() * 160;
    line(x, y, x + (R() - 0.5) * 5, y + 8 + R() * 36, 1 + R() * 4, 1, [k, k * 0.97, k * 0.93]);
  }
  // whole-tree silhouettes for the far version
  const bough = (cx, cy, rx, ry, n, col) => {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()), y = cy + Math.sin(a) * d * ry;
      leaf(cx + Math.cos(a) * d * rx, y, 9, 5.5, R() * 6.28, col, 0.5 + 0.55 * (y - cy + ry) / (2 * ry) + R() * 0.25);
    }
  };
  cell(10);
  line(128, 0, 128, 120, 22, 12, [88, 68, 48]); line(128, 70, 80, 140, 9, 4, TWIG); line(128, 80, 180, 150, 9, 4, TWIG);
  for (const [x, y, rx, ry, n] of [[128, 158, 100, 82, 620], [66, 130, 54, 46, 150], [192, 134, 54, 48, 150], [108, 205, 60, 44, 170], [170, 196, 55, 44, 140]]) bough(x, y, rx, ry, n, [100, 138, 52]);
  cell(11);
  line(128, 0, 128, 236, 18, 3, [78, 58, 42]);
  for (let y = 46; y < 244; y += 6) { const w = (252 - y) * 0.47 + 6; for (let i = 0; i < w * 0.8; i++) { const t = R() * 2 - 1; leaf(128 + t * w, y - Math.abs(t) * 14 + R() * 8, 8, 3.2, t < 0 ? 3.5 : -0.35, [50, 94, 66], 0.65 + R() * 0.55); } }
  cell(12);
  line(128, 0, 128, 190, 13, 4, [208, 204, 190]);
  for (let y = 14; y < 150; y += 19) line(123, y, 133, y + 2, 3, 3, [60, 55, 48]);
  for (const [x, y, rx, ry, n] of [[128, 170, 62, 70, 360], [98, 128, 40, 36, 90], [160, 135, 40, 40, 100], [132, 215, 40, 34, 90]]) bough(x, y, rx, ry, n, [138, 168, 66]);
  return px;
}

/** box-filtered mip chain whose alpha is rescaled per cell so that leaves do not thin out with distance */
function mipChain(base) {
  const levels = [{ data: base, width: ATLAS, height: ATLAS }];
  const coverage = (d, size, cx, cy, c, scale) => {
    let n = 0;
    for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) if (d[((cy * c + y) * size + cx * c + x) * 4 + 3] * scale > CUT * 255) n++;
    return n / (c * c);
  };
  const want = [];
  for (let i = 0; i < 16; i++) want.push(coverage(base, ATLAS, i % 4, i >> 2, CELL, 1));
  // bleed leaf colour into transparent texels so edges do not turn black
  for (let i = 0; i < 16; i++) {
    let r = 0, g = 0, b = 0, n = 0;
    const each = f => { for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) f((((i >> 2) * CELL + y) * ATLAS + (i % 4) * CELL + x) * 4); };
    each(o => { if (base[o + 3]) { r += base[o]; g += base[o + 1]; b += base[o + 2]; n++; } });
    if (n) each(o => { if (!base[o + 3]) { base[o] = r / n; base[o + 1] = g / n; base[o + 2] = b / n; } });
  }
  let src = base, size = ATLAS;
  while (size > 1) {
    const s = size >> 1, d = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const o = (y * s + x) * 4, a = (y * 2 * size + x * 2) * 4, b = a + 4, c = a + size * 4, e = c + 4;
      const wa = src[a + 3] + 1, wb = src[b + 3] + 1, wc = src[c + 3] + 1, we = src[e + 3] + 1, w = wa + wb + wc + we;
      for (let k = 0; k < 3; k++) d[o + k] = (src[a + k] * wa + src[b + k] * wb + src[c + k] * wc + src[e + k] * we) / w;
      d[o + 3] = (w - 4) / 4;
    }
    const out = d.slice(), c = CELL * s / ATLAS;
    if (c >= 4) for (let i = 0; i < 16; i++) {
      if (!want[i] || want[i] > 0.999) continue;
      let lo = 0.5, hi = 4;
      for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; if (coverage(d, s, i % 4, i >> 2, c, m) < want[i]) lo = m; else hi = m; }
      for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) { const o = (((i >> 2) * c + y) * s + (i % 4) * c + x) * 4 + 3; out[o] = Math.min(255, d[o] * hi); }
    }
    levels.push({ data: out, width: s, height: s });
    src = d; size = s;
  }
  return levels;
}
function foliageTexture() {
  const mips = mipChain(paintAtlas());
  const t = new THREE.DataTexture(mips[0].data, ATLAS, ATLAS, THREE.RGBAFormat);
  t.mipmaps = mips; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return t;
}

// ---------- plant geometry ----------
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
class Mesher {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  vert(p, n, u, v, c) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.c.push(c.r, c.g, c.b); return this.p.length / 3 - 1; }
  /** quad a,b (bottom) c,d (top) showing atlas cell `cell`; normal(p) gives the soft lighting normal */
  quad(a, b, c, d, cell, normal, color, shade = 1, flip = false) {
    const u0 = (cell % 4) / 4 + 0.006, v0 = (cell >> 2) / 4 + 0.006, s = 0.25 - 0.012;
    const col = new THREE.Color(color).multiplyScalar(shade);
    const ids = [[a, 0, 0], [b, 1, 0], [c, 1, 1], [d, 0, 1]].map(([p, u, v]) => this.vert(p, normal(p), u0 + (flip ? 1 - u : u) * s, v0 + v * s, col));
    this.i.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
  }
  /** card centred at p spanned by half vectors r (right) and h (up) */
  card(p, r, h, cell, normal, color, shade, flip) {
    this.quad(p.clone().sub(r).sub(h), p.clone().add(r).sub(h), p.clone().add(r).add(h), p.clone().sub(r).add(h), cell, normal, color, shade, flip);
  }
  /** tapered tube through [point, radius] rings */
  tube(rings, sides, color) {
    const col = new THREE.Color(color), rows = [];
    const u0 = 0.25 + 0.006, v0 = 0.5 + 0.006, s = 0.238;
    rings.forEach(([p, r], k) => {
      const dir = (rings[k + 1]?.[0] || p).clone().sub(rings[k - 1]?.[0] || p).normalize();
      const x = v3(1, 0, 0).addScaledVector(dir, -dir.x).normalize(), z = x.clone().cross(dir);
      const row = [];
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
        row.push(this.vert(p.clone().addScaledVector(n, r), n, u0 + j / sides * s, v0 + k / (rings.length - 1) * s, col));
      }
      rows.push(row);
    });
    for (let k = 1; k < rows.length; k++) for (let j = 0; j < sides; j++) {
      const a = rows[k - 1][j], b = rows[k - 1][j + 1], c = rows[k][j + 1], d = rows[k][j];
      this.i.push(a, b, c, a, c, d);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.i);
    return g;
  }
}
const up = () => v3(0, 1, 0);
const outFrom = (cy, lift = 0.35) => p => v3(p.x, p.y - cy, p.z).normalize().add(v3(0, lift, 0)).normalize();
/** leaf cards filling an ellipsoid crown */
function crown(M, R, n, cy, rx, ry, size, cell, color) {
  const normal = outFrom(cy);
  for (let i = 0; i < n; i++) {
    const y = 1 - 2 * (i + 0.5) / n, q = Math.sqrt(1 - y * y), a = i * 2.39996, d = 0.55 + R() * 0.42;
    const p = v3(Math.cos(a) * q * rx * d, cy + y * ry * d, Math.sin(a) * q * rx * d);
    const face = v3(p.x + (R() - 0.5) * 2, (p.y - cy) * 0.6 + (R() - 0.3), p.z + (R() - 0.5) * 2).normalize();
    const r = v3(0, 1, 0).cross(face).normalize(), h = face.clone().cross(r).normalize();
    r.applyAxisAngle(face, R() - 0.5); h.applyAxisAngle(face, R() - 0.5);
    const s = size * (0.8 + R() * 0.4) / 2;
    M.card(p, r.multiplyScalar(s), h.multiplyScalar(s), cell, normal, color, 0.68 + 0.4 * (y + 1) / 2 + R() * 0.1, R() < 0.5);
  }
}
function limbs(M, R, n, y0, y1, reach, cy, r0, color) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + R() * 0.5, y = y0 + (y1 - y0) * i / n, d = reach * (0.7 + R() * 0.4);
    const end = v3(Math.cos(a) * d, cy - 0.6 + R() * 1.6, Math.sin(a) * d);
    const mid = v3(end.x * 0.45, y + (end.y - y) * 0.7, end.z * 0.45);
    M.tube([[v3(0, y, 0), r0], [mid, r0 * 0.6], [end, 0.025]], 3, color);
  }
}
function treeGeos() {
  const R = rng(31);
  const oak = new Mesher();
  oak.tube([[v3(0, 0, 0), .52], [v3(0, .45, 0), .34], [v3(.06, 2.2, .03), .27], [v3(-.04, 4, -.02), .12]], 7, '#8a7158');
  limbs(oak, R, 6, 2, 3.6, 2.1, 4.7, .15, '#806a52');
  crown(oak, R, 56, 4.7, 2.8, 2.2, 1.75, 0, '#dfe8cc');
  const pine = new Mesher();
  pine.tube([[v3(0, 0, 0), .36], [v3(0, .4, 0), .24], [v3(0, 4, 0), .15], [v3(0, 7.2, 0), .03]], 6, '#97705a');
  for (let w = 0; w < 7; w++) {
    const y = 1.9 + w * .74, len = 2.35 - w * .26;
    for (let k = 0; k < 7; k++) {
      const a = (k + w * .5) / 7 * 6.283 + R() * .3, d = v3(Math.cos(a), 0, Math.sin(a)), side = v3(-d.z, 0, d.x).multiplyScalar(len * .34);
      const root = v3(0, y + .42, 0), tip = d.clone().multiplyScalar(len).setY(y - .2 + R() * .2);
      pine.quad(root.clone().sub(side), root.clone().add(side), tip.clone().add(side), tip.clone().sub(side), 2, outFrom(y - .8, .5), '#e4eee4', .72 + w * .05);
    }
  }
  for (const a of [0, 1.571]) pine.card(v3(0, 7.2, 0), v3(Math.cos(a) * .4, 0, Math.sin(a) * .4), v3(0, .75, 0), 2, outFrom(6.6, .5), '#e4eee4', 1.1);
  const birch = new Mesher();
  birch.tube([[v3(0, 0, 0), .24], [v3(0, .35, 0), .17], [v3(.1, 2.4, 0), .14], [v3(-.05, 4.6, .06), .09], [v3(.05, 6.2, 0), .03]], 6, '#f4f1e8');
  limbs(birch, R, 5, 2.8, 4.8, 1.2, 5.1, .06, '#a59c8e');
  crown(birch, R, 46, 5.1, 1.75, 2.3, 1.25, 1, '#eef2d4');
  return [oak.geometry(), pine.geometry(), birch.geometry()];
}
/** three crossed whole-tree cards; the instance picks the species cell */
function farTree() {
  const M = new Mesher();
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI / 3;
    M.card(v3(0, 3.5, 0), v3(Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2), v3(0, 3.55, 0), 10, outFrom(2.5, .7), '#e6ead6');
  }
  return M.geometry();
}
/** unit-length (x) hedge body with a ragged top, about 1.45 wide and 1.25 tall */
function hedgeGeo() {
  const slices = [[-.5, 0, 0], [0, .2, .07], [.5, 0, 0]].map(([x, dy, dz]) =>
    [[-.6, -.3], [-.62 - dz, .9 + dy], [.62 + dz, .9 - dy * .4], [.6, -.3]].map(([z, y]) => v3(x, y, z)));
  const M = new Mesher(), nrm = p => v3(0, p.y - .4, p.z * 1.4).normalize();
  for (let s = 1; s < 3; s++) for (let i = 1; i < 4; i++)
    M.quad(slices[s - 1][i - 1], slices[s][i - 1], slices[s][i], slices[s - 1][i], 4, nrm, i !== 2 ? '#c4ccb4' : '#eef4da');
  for (const [s, e] of [[0, -1], [2, 1]]) {
    const q = slices[s], n = () => v3(e, .4, 0).normalize();
    M.quad(q[0], q[3], q[2], q[1], 4, n, '#c4ccb4');
  }
  return M.geometry();
}
/** leafy sprigs over the hedge body */
function hedgeCards() {
  const M = new Mesher(), R = rng(8), nrm = p => v3(0, p.y - .35, p.z * 1.6).normalize();
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) for (const y of [.36, .92]) {
    const x = -.34 + i * .34 + (R() - .5) * .1 + (y > .5 ? .08 : -.06), a = (R() - .5) * .5;
    M.card(v3(x, y + (R() - .5) * .16, side * (.72 + R() * .1)), v3(.21, 0, a * .5), v3((R() - .5) * .05, .39, -side * (y > .5 ? .2 : .02)), 3, nrm, '#eef2d8', y > .5 ? 1.08 : .82, R() < .5);
  }
  for (let i = 0; i < 5; i++) {
    const x = -.4 + i * .2 + (R() - .5) * .08, h = .26 + R() * .22, across = i % 2;
    M.card(v3(x, 1.12 + h * .45, (R() - .5) * .4), across ? v3(.02, 0, .46) : v3(.2, 0, (R() - .5) * .3), v3((R() - .5) * .08, h, (R() - .5) * .2), 3, nrm, '#f2f6da', 1.14, R() < .5);
  }
  return M.geometry();
}
/** crossed upright cards: verge grass, nettles, cow parsley */
function tuftGeo(cards, w, h, cell, color) {
  const M = new Mesher();
  for (let k = 0; k < cards; k++) {
    const a = k * Math.PI / cards, c = Math.cos(a), s = Math.sin(a);
    M.card(v3(-s * .07, h / 2 - .03, c * .07), v3(c * w / 2, 0, s * w / 2), v3(-s * .06, h / 2, c * .06), cell, up, color);
  }
  return M.geometry();
}
/** ivy sleeve for a trunk */
function ivyGeo() {
  const M = new Mesher();
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, o = v3(Math.cos(a) * .37, 0, Math.sin(a) * .37), r = v3(-Math.sin(a) * .4, 0, Math.cos(a) * .4);
    M.card(o.clone().setY(1.25), r, v3(-o.x * .12, 1.3, -o.z * .12), 8, () => o.clone().normalize().setY(.4).normalize(), '#dce4cc');
  }
  return M.geometry();
}

const sheepGeo = () => merge([blob(.55, 0, .72, 0, '#e8e2d0', .85).scale(.85, 1, 1.15), blob(.24, 0, .98, -.7, '#2f2a27'),
  ...[[-.22, -.3], [.22, -.3], [-.22, .3], [.22, .3]].map(([x, z]) => box(.1, .5, .1, x, .22, z, '#3a332e'))]);
const cowGeo = () => merge([box(.8, .8, 1.7, 0, 1.05, 0, '#ece8e0'), box(.82, .5, .65, 0, 1.2, .2, '#2b2624'), box(.45, .45, .55, 0, 1.3, -1.05, '#2b2624'),
  box(.3, .2, .12, 0, 1.15, -1.37, '#d9a79a'), ...[[-.28, -.65], [.28, -.65], [-.28, .65], [.28, .65]].map(([x, z]) => box(.18, .75, .18, x, .36, z, '#ded8ce'))]);

// ---------- materials ----------
/** alpha-tested foliage with wind sway. `lod` collapses instances that the near pool is drawing instead */
function foliageMat(map, time, amp, base, lod = null) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: CUT, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = time;
    if (lod) sh.uniforms.uLod = lod;
    sh.vertexShader = 'uniform float uTime;\n' + (lod ? 'uniform vec3 uLod;\nattribute vec2 aCell;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  float sw = max(position.y - ${base.toFixed(2)}, 0.0) * ${amp.toFixed(3)};
  float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
  transformed.x += (sin(uTime * 1.6 + ph) + 0.3 * sin(uTime * 4.3 + ph + position.x * 3.0)) * sw;
  transformed.z += sin(uTime * 1.1 + ph * 1.3) * sw * 0.7;
  ${lod ? 'if (distance(instanceMatrix[3].xz, uLod.xy) < uLod.z) transformed = vec3(0.0);' : ''}
#endif`);
    if (lod) sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vMapUv += aCell;');
    // cards are lit by their bent normals from both sides
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => 'foliage' + amp + '_' + base + (lod ? 'lod' : '');
  return m;
}

// ---------- camera-following detail ----------
/** items stored once; only the nearest `cap` are copied into the instanced meshes around the camera */
class Pool {
  constructor(group, cap, range, types) {
    this.cap = this.max = cap; this.range = range; this.cells = new Map(); this.m = []; this.col = []; this.type = []; this.pos = [];
    this.meshes = types.map(([name, geo, mat, cast]) => {
      const mesh = new THREE.InstancedMesh(geo, mat, cap);
      mesh.name = name; mesh.count = 0; mesh.castShadow = cast; mesh.receiveShadow = !cast; mesh.matrixAutoUpdate = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.boundingSphere = new THREE.Sphere();
      group.add(mesh);
      return mesh;
    });
  }
  add(type, matrix, color) {
    const i = this.type.length, x = matrix.elements[12], z = matrix.elements[14], k = key(Math.floor(x / 32), Math.floor(z / 32));
    bucket(this.cells, k).push(i);
    this.type.push(type); this.pos.push(x, matrix.elements[13], z); this.m.push(...matrix.elements); this.col.push(...color);
  }
  seal() {
    this.m = new Float32Array(this.m); this.col = new Float32Array(this.col);
    const n = this.type.length;
    this.ids = new Int32Array(n); this.d = new Float32Array(n); this.sorted = new Float32Array(n);
  }
  /** returns the radius actually covered */
  fill(cx, cz) {
    const R = this.range, R2 = R * R, { pos, ids, d, meshes } = this;
    let n = 0, limit = R2, y = 0;
    for (let i = Math.floor((cx - R) / 32); i <= Math.floor((cx + R) / 32); i++) for (let j = Math.floor((cz - R) / 32); j <= Math.floor((cz + R) / 32); j++) {
      const list = this.cells.get(key(i, j));
      if (list) for (let k = 0; k < list.length; k++) {
        const t = list[k], dx = pos[t * 3] - cx, dz = pos[t * 3 + 2] - cz, q = dx * dx + dz * dz;
        if (q < R2) { ids[n] = t; d[n++] = q; }
      }
    }
    if (n > this.cap) { const s = this.sorted.subarray(0, n); s.set(d.subarray(0, n)); s.sort(); limit = s[this.cap]; }
    for (let k = 0; k < meshes.length; k++) meshes[k].count = 0;
    for (let k = 0; k < n; k++) {
      if (d[k] >= limit) continue;
      const t = ids[k], mesh = meshes[this.type[t]], o = mesh.count++, ma = mesh.instanceMatrix.array, ca = mesh.instanceColor.array;
      for (let e = 0; e < 16; e++) ma[o * 16 + e] = this.m[t * 16 + e];
      for (let e = 0; e < 3; e++) ca[o * 3 + e] = this.col[t * 3 + e];
      y = pos[t * 3 + 1];
    }
    const radius = Math.sqrt(limit);
    for (let k = 0; k < meshes.length; k++) {
      const m = meshes[k];
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
      m.boundingSphere.center.set(cx, y, cz); m.boundingSphere.radius = radius + 20;
    }
    return radius;
  }
}

// ---------- sign atlas ----------
function makeAtlas() {
  const W = 1024, H = 1024, SW = 256, SH = 48;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), slots = new Map();
  const uv = (i) => { const x = (i % 4) * SW, y = Math.floor(i / 4) * SH; return [x / W, 1 - (y + SH) / H, (x + SW) / W, 1 - y / H]; };
  const slot = (text, style = 'finger') => {
    const id = style + ':' + text;
    if (slots.has(id)) return uv(slots.get(id));
    const i = Math.min(slots.size, 83); slots.set(id, i);
    const x = (i % 4) * SW, y = Math.floor(i / 4) * SH, cx = x + SW / 2, cy = y + SH / 2;
    g.fillStyle = style === 'village' ? '#1f4d36' : '#f5f1e4'; g.fillRect(x, y, SW, SH);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (style === 'limit') { // square cell, shown on a square quad
      g.fillStyle = '#c4161c'; g.beginPath(); g.arc(cx, cy, 23, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 17, 0, 7); g.fill();
      g.fillStyle = '#111'; g.font = 'bold 22px sans-serif'; g.fillText('30', cx, cy + 1);
    } else {
      g.strokeStyle = style === 'village' ? '#f5f1e4' : '#222'; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, SW - 6, SH - 6);
      g.fillStyle = style === 'village' ? '#fff' : '#161616'; g.font = 'bold 26px Georgia, serif'; g.fillText(text, cx, cy + 1, SW - 18);
    }
    return uv(i);
  };
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { slot, mat: new THREE.MeshLambertMaterial({ map: tex, alphaTest: .5 }) };
}

export function createNature(world, circuit) {
  const R = rng(4242), { clear, built, drivable, open } = makeQueries(world), dCirc = circuitField(world);
  const group = new THREE.Group(); group.name = 'nature';
  const colliders = [], chunks = [], time = { value: 0 };
  const Y = (x, z) => world.heightAt(x, z);
  const addCollider = (x, z, r) => { if (dCirc(x, z) < 90 && clear(x, z, r)) colliders.push({ x, z, r }); };
  const nearRoad = (x, z) => { const n = world.nearestRoad(x, z, r => !SOFT.has(r.kind)); return !!n && n.dist < 15; };
  const register = (mesh, cx, cz, size, range) => {
    mesh.matrixAutoUpdate = false; group.add(mesh);
    chunks.push({ mesh, x: cx, z: cz, range: range + size * .71 });
  };

  // ---------- instance collection ----------
  const kinds = new Map();
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YZX');
  function kind(name, geo, mat, { size = CHUNK, range = 1e5, cast = false, receive = false } = {}) {
    kinds.set(name, { name, geo, mat, size, range, cast, receive, cells: new Map() });
  }
  function put(name, x, y, z, rotY, sx = 1, sy = sx, sz = sx, color = null, pitch = 0, cell = null) {
    if (cell) pending = cell;
    const k = kinds.get(name), i = Math.floor(x / k.size), j = Math.floor(z / k.size);
    let c = k.cells.get(key(i, j)); if (!c) k.cells.set(key(i, j), c = { i, j, m: [], c: [], uv: [] });
    M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, rotY, pitch)), S.set(sx, sy, sz));
    c.m.push(...M.elements);
    c.c.push(...(color || [1, 1, 1]));
    if (cell) c.uv.push(...pending);
  }
  let pending = null;
  const vary = (spread = .28) => { const v = 1 - spread / 2 + R() * spread; return [v * (.92 + R() * .2), v, v * (.85 + R() * .2)]; };

  const vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const leaves = foliageTexture(), lod = { value: new THREE.Vector3(0, 0, 0) };
  const treeMat = foliageMat(leaves, time, .012, 1.8);
  const farMat = foliageMat(leaves, time, .01, 1.8, lod);
  const hedgeMat = foliageMat(leaves, time, .012, .7);
  const bodyMat = foliageMat(leaves, time, 0, 0);
  const lowMat = foliageMat(leaves, time, .1, .05);
  const trees = new Pool(group, 420, 170, treeGeos().map((g, i) => ['tree' + i, g, treeMat, true]));
  const ivy = new Pool(group, 90, 90, [['ivy', ivyGeo(), treeMat, false]]);
  const sprigs = new Pool(group, 950, 110, [['hedgeLeaves', hedgeCards(), hedgeMat, false]]);
  const grass = new Pool(group, 2600, 75, [['grass', tuftGeo(3, .8, .5, 5, '#e8ecc8'), lowMat, false]]);
  const weeds = new Pool(group, 800, 90, [['nettle', tuftGeo(3, .75, .8, 6, '#dce6cc'), lowMat, false], ['parsley', tuftGeo(2, .9, 1.15, 7, '#ffffff'), lowMat, false]]);
  kind('far', farTree(), farMat, { size: BIG * 2, range: 2200 });
  kind('hedge', hedgeGeo(), bodyMat, { range: 1100, cast: true, receive: true });
  kind('gate', gateGeo(), vmat, { size: BIG, range: 200 });
  kind('sheep', sheepGeo(), vmat, { size: BIG, range: 250 });
  kind('cow', cowGeo(), vmat, { size: BIG, range: 250 });
  const stash = (pool, type, x, y, z, rotY, sx, sy = sx, sz = sx, color = [1, 1, 1], pitch = 0) =>
    pool.add(type, M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, rotY, pitch)), S.set(sx, sy, sz)), color);
  const FARCELL = [[0, 0], [.25, 0], [-.5, .25]];
  /** every tree has a cheap card version; the pool swaps in the detailed one nearby */
  const tree = (sp, x, z, s, sy, color) => {
    const y = Y(x, z) - .15, rot = R() * 6.28;
    stash(trees, sp, x, y, z, rot, s, sy, s, color);
    const w = sp === 1 ? .78 : sp === 2 ? .82 : 1;
    put('far', x, y, z, rot, s * w, sy * (sp === 1 ? 1.14 : 1.05), s * w, color, 0, FARCELL[sp]);
    if (sp !== 1 && R() < .16) stash(ivy, 0, x, y, z, rot, s * (sp ? .62 : 1), sy * (.6 + R() * .5), s * (sp ? .62 : 1));
  };

  // ---------- woods ----------
  const cand = [[], []], seen = new Set(), scan = world.trees; // scan = laser-measured trees: x, z, height*10, crown radius*10
  if (scan) for (let i = 0; i < scan.length; i += 4) {
    const x = scan[i], z = scan[i + 1], h = scan[i + 2] / 10, r = scan[i + 3] / 10;
    if (!clear(x, z, 1.1) || built(x, z, 1.5)) continue;
    const patch = Math.sin(x * .013 + 2) + Math.sin(z * .017) + R() * .9; // species change from wood to wood
    const lane = dCirc(x, z) < 60 || (world.nearestRoad(x, z, r => !SOFT.has(r.kind))?.dist ?? 99) < 25;
    cand[lane ? 0 : 1].push([x, z, h > 9 && h > r * 4.5 && patch > .3 ? 1 : patch < -.6 ? 2 : 0, h, r]);
  }
  if (!scan) for (const a of world.areas) {
    if (a.kind !== 'wood' && a.kind !== 'forest') continue;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const [x, z] of a.poly) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    const G = 7, species = Math.floor(R() * 3);
    for (let i = Math.floor(x0 / G); i <= x1 / G; i++) for (let j = Math.floor(z0 / G); j <= z1 / G; j++) {
      const x = (i + .1 + R() * .8) * G, z = (j + .1 + R() * .8) * G, d = dCirc(x, z);
      if (d >= 60 && R() > (d < 200 ? .16 : .045)) continue;
      const k = key(i, j);
      if (seen.has(k) || !pointInPoly(x, z, a.poly) || !clear(x, z, 1.7) || built(x, z, 3)) continue;
      seen.add(k);
      cand[d < 60 ? 0 : 1].push([x, z, R() < .65 ? species : Math.floor(R() * 3)]);
    }
  }
  // tree rows and scattered field trees along lanes
  if (!scan) for (const l of world.lines) {
    if (l.kind !== 'tree_row') continue;
    for (let i = 1; i < l.pts.length; i++) {
      const a = l.pts[i - 1], b = l.pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9);
      for (let k = 0; k < n; k++) {
        const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
        if (clear(x, z, 1.7) && !built(x, z, 3)) cand[dCirc(x, z) < 60 ? 0 : 1].push([x, z, 0]);
      }
    }
  }
  if (!scan) for (const c of world.circuits) for (let s = 0; s < c.length; s += 45) {
    const p = c.at(s, (R() < .5 ? -1 : 1) * (10 + R() * 22));
    if (clear(p.x, p.z, 2) && !built(p.x, p.z, 3)) cand[0].push([p.x, p.z, R() < .7 ? 0 : 2]);
  }
  // budget: every tree costs 6 triangles on the map; detail comes from the pool
  const thin = (list, max) => { const keep = Math.min(1, max / (list.length || 1)); let acc = 0; return list.filter(() => (acc += keep) >= 1 && (acc -= 1, true)); };
  const nearT = thin(cand[0], scan ? 16000 : 6200), farT = thin(cand[1], scan ? 30000 - nearT.length : Math.min(5500, 8900 - nearT.length));
  /** scanned tree: exact height, crown from the scan but kept to natural proportions */
  const real = (sp, x, z, h, r) => { const sy = h / (sp === 1 ? 7.9 : 7.1), [rad, thin, fat] = SHAPE[sp]; tree(sp, x, z, Math.min(2.1, Math.max(sy / thin, Math.min(sy / fat, r / rad))), sy, vary()); };
  const SHAPE = [[3.1, 1.45, .8], [2.4, 2.8, 2], [2.6, 1.8, 1.1]]; // crown radius, slimmest and widest height:width
  for (const [x, z, sp, h, r] of nearT) {
    const s = .75 + R() * .6;
    if (h) real(sp, x, z, h, r); else tree(sp, x, z, s, s * (.85 + R() * .35), vary());
    if (dCirc(x, z) < 45 && nearRoad(x, z)) addCollider(x, z, .5);
  }
  for (const [x, z, sp, h, r] of farT) {
    const s = .9 + R() * .65;
    if (h) { real(sp, x, z, h, r); continue; }
    tree(sp, x, z, s, s * (.9 + R() * .3), vary());
  }

  // ---------- hedgerows ----------
  const hedged = new Map(), SEG = 3.2, clampH = v => Math.min(3.2, Math.max(.75, v));
  const taken = (x, z, road, r = 2.2) => {
    const i = Math.floor(x / 4), j = Math.floor(z / 4);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++)
      for (const h of hedged.get(key(i + a, j + b)) || []) if (h.road !== road && Math.hypot(h.x - x, h.z - z) < r) return true;
    return false;
  };
  // clipped garden hedges laid by hand or seen from the lane; a wall or fence seen there replaces the hedge
  const noted = (world.looks?.edges || []).filter(e => e.pts?.length > 1);
  for (const e of noted) if (e.type !== 'hedge') for (let i = 1; i < e.pts.length; i++) {
    const [a, b] = [e.pts[i - 1], e.pts[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
    for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; bucket(hedged, key(Math.floor(x / 4), Math.floor(z / 4))).push({ x, z, road: -3 }); }
  }
  const own = world.roads.some(r => r.id === 'ahp0') ? HEDGES : [], byHand = own.length;
  for (const [ri, [pts, h]] of [...own, ...noted.filter(e => e.type === 'hedge').map(e => [e.pts, Math.min(2.6, Math.max(.7, e.h || 1.5))])].entries()) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / 2.4), rot = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let k = 0; k < n; k++) {
      const x = a[0] + (b[0] - a[0]) * (k + .5) / n, z = a[1] + (b[1] - a[1]) * (k + .5) / n, tint = vary(.1);
      if (ri >= byHand && (!clear(x, z, .8) || built(x, z, .6))) continue;
      bucket(hedged, key(Math.floor(x / 4), Math.floor(z / 4))).push({ x, z, road: -2 });
      put('hedge', x, Y(x, z), z, rot, l / n + .3, h / 1.1, .8, tint); stash(sprigs, 0, x, Y(x, z), z, rot, l / n + .3, h / 1.35, .82, tint);
    }
  }
  let sinceGate = 0;
  drivable.forEach((road, ri) => {
    if (isClose(road)) return; // laid by hand and from the scan
    const base = (WIDE.has(road.kind) ? Math.max(road.width / 2, 3.5) : road.width / 2) + .8 + .9 + .12;
    for (const side of [-1, 1]) {
      let prev = null, carry = 0;
      for (let i = 1; i < road.pts.length; i++) {
        const a = road.pts[i - 1], b = road.pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < .01) continue;
        const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
        for (; carry < len; carry += SEG) {
          const rx = a[0] + ux * carry, rz = a[1] + uz * carry;
          let pt = null;
          if (world.hedges || dCirc(rx, rz) < 80) for (let off = base; off < base + 2.2; off += .55) {
            const x = rx - uz * off * side, z = rz + ux * off * side;
            if (clear(x, z, .9)) { pt = [x, z]; break; }
          }
          const p0 = prev; prev = pt;
          if (!p0 || !pt) continue;
          const dx = pt[0] - p0[0], dz = pt[1] - p0[1], L = Math.hypot(dx, dz), x = (p0[0] + pt[0]) / 2, z = (p0[1] + pt[1]) / 2;
          if (L > SEG * 1.7 || L < 1 || !clear(x, z, .9) || !open(p0[0], p0[1], 1.1) || !open(pt[0], pt[1], 1.1) || !open(x, z, 1.1) ||
            !clear(p0[0] + dx * .25, p0[1] + dz * .25, .9) || !clear(p0[0] + dx * .75, p0[1] + dz * .75, .9) || built(x, z, 1.2) || built(pt[0], pt[1], 1) || built(p0[0], p0[1], 1) || taken(x, z, ri)) continue;
          const veg = world.canopyAt?.(x, z, 2.2) ?? null; // scanned height here; null = no scan
          if (veg !== null && veg < .6) continue; // an open verge in real life
          bucket(hedged, key(Math.floor(x / 4), Math.floor(z / 4))).push({ x, z, road: ri });
          const y0 = Y(p0[0], p0[1]), y1 = Y(pt[0], pt[1]), rot = -Math.atan2(dz, dx), slope = Math.atan2(y1 - y0, L);
          if (++sinceGate > 55 && R() < .12) {
            sinceGate = 0;
            put('gate', x, (y0 + y1) / 2, z, rot, L / 3.3, 1, 1, null, slope);
            for (const t of [p0, pt]) addCollider(t[0], t[1], .25);
            continue;
          }
          const w = .88 + R() * .12;
          const h = veg === null || veg > 4 ? .85 + R() * .5 : clampH(veg) / 1.25, tint = vary(.3), turn = R() < .5;
          const ry = turn ? rot + Math.PI : rot, rp = turn ? -slope : slope;
          put('hedge', x, (y0 + y1) / 2, z, ry, L + .35, h, w, tint, rp);
          stash(sprigs, 0, x, (y0 + y1) / 2, z, ry, L + .35, h, w, tint, rp);
          const n = Math.max(1, Math.round(L / 1.6));
          for (let k = 0; k < n; k++) { const t = (k + .5) / n; addCollider(p0[0] + dx * t, p0[1] + dz * t, .9); }
        }
        carry -= len;
      }
    }
  });

  // field and garden hedges traced from the laser scans: x, z, direction in degrees, height*10
  let traced = 0;
  for (let i = 0, H = world.hedges || []; i < H.length; i += 4) {
    const x = H[i], z = H[i + 1], a = H[i + 2] * Math.PI / 180, top = H[i + 3] / 10, L = 3.7, dx = Math.cos(a) * L / 2, dz = Math.sin(a) * L / 2;
    if (onPaving(x, z) || onPaving(x - dx, z - dz) || onPaving(x + dx, z + dz) || !clear(x, z, .9) || !clear(x - dx, z - dz, .7) || !clear(x + dx, z + dz, .7) || built(x, z, .9) || built(x - dx, z - dz, .3) || built(x + dx, z + dz, .3) || taken(x, z, -1, 3)) continue;
    const y0 = Y(x - dx, z - dz), y1 = Y(x + dx, z + dz), turn = R() < .5;
    const h = top > 4 ? 1 + R() * .7 : clampH(top) / 1.25, w = .8 + R() * .25, tint = vary(.3); // over 4 m it is a tree with hedge under it
    const ry = turn ? Math.PI - a : -a, rp = Math.atan2(y1 - y0, L) * (turn ? -1 : 1);
    put('hedge', x, (y0 + y1) / 2, z, ry, L, h, w, tint, rp);
    stash(sprigs, 0, x, (y0 + y1) / 2, z, ry, L, h, w, tint, rp);
    traced++;
  }
  group.userData.hedges = traced;

  // ---------- verges ----------
  const tufted = new Set();
  /** grass, nettles and cow parsley at distance `off` beside the point (x,z) */
  const verge = (x, z, nx, nz, half) => {
    let px, pz;
    for (let row = 0; row < 2; row++) {
      const off = half + .15 + row * .75 + R() * .6;
      px = x + nx * off; pz = z + nz * off;
      const k = key(Math.floor(px / .75), Math.floor(pz / .75));
      if (!tufted.has(k) && clear(px, pz, .12) && !built(px, pz, .4)) {
        tufted.add(k);
        const sc = .65 + R() * .7 + row * .15;
        stash(grass, 0, px, Y(px, pz), pz, R() * 6.28, sc, sc * (.75 + R() * .6), sc, vary());
      }
    }
    const patch = Math.sin(px * .11) + Math.sin(pz * .137);
    if (R() < .3) {
      const off = half + .6 + R() * .9;
      px = x + nx * off; pz = z + nz * off;
      if (clear(px, pz, .2) && !built(px, pz, .4)) stash(weeds, patch > 0 ? 1 : 0, px, Y(px, pz), pz, R() * 6.28, .7 + R() * .6, undefined, undefined, vary(.2));
    }
  };
  for (const c of world.circuits) {
    for (let s = 0; s < c.length; s += 1.2) {
      const p = c.at(s + R()), rx = Math.cos(p.heading), rz = Math.sin(p.heading);
      for (const side of [-1, 1]) verge(p.x, p.z, rx * side, rz * side, c.width / 2 + .8);
    }
  }
  for (const road of drivable) {
    const half = (WIDE.has(road.kind) ? Math.max(road.width / 2, 3.5) : road.width / 2) + .8;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1], b = road.pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < .01) continue;
      const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
      for (let s = R(); s < len; s += 1.3) {
        const x = a[0] + ux * s, z = a[1] + uz * s;
        if (dCirc(x, z) < 70) for (const side of [-1, 1]) verge(x, z, -uz * side, ux * side, half);
      }
    }
  }
  group.userData.trees = [cand[0].length, nearT.length, cand[1].length, farT.length];
  trees.seal(); ivy.seal(); sprigs.seal(); grass.seal(); weeds.seal();

  // ---------- livestock ----------
  let sheep = 0, cows = 0, field = 0;
  for (const a of world.areas) {
    if (a.kind !== 'meadow' && a.kind !== 'grassland') continue;
    const near = a.poly.filter(([x, z]) => dCirc(x, z) < 90);
    if (!near.length) continue;
    const cow = field++ % 3 === 2, centre = near[Math.floor(R() * near.length)];
    let n = cow ? 6 : 11;
    for (let t = 0; t < 90 && n > 0 && (cow ? cows < 70 : sheep < 180); t++) {
      const x = centre[0] + (R() - .5) * 90, z = centre[1] + (R() - .5) * 90;
      if (dCirc(x, z) > 110 || !pointInPoly(x, z, a.poly) || !clear(x, z, 3) || built(x, z, 3)) continue;
      put(cow ? 'cow' : 'sheep', x, Y(x, z), z, R() * 6.28, .85 + R() * .25);
      n--; cow ? cows++ : sheep++;
    }
  }

  // ---------- props ----------
  const atlas = makeAtlas();
  const solids = new Map(), faces = new Map();
  const cellOf = (map, x, z) => { const i = Math.floor(x / BIG), j = Math.floor(z / BIG); let c = map.get(key(i, j)); if (!c) map.set(key(i, j), c = { i, j, list: [] }); return c.list; };
  /** place a locally-built geometry: yaw then translate to terrain */
  const solid = (geo, x, z, rot = 0, dy = 0) => cellOf(solids, x, z).push(geo.rotateY(rot).translate(x, Y(x, z) + dy, z));
  /** double-sided lettered board; local +x runs from `from` to `from+w` */
  const board = (uv, x, y, z, rot, from, w, h) => {
    const list = cellOf(faces, x, z);
    for (const flip of [0, 1]) {
      const g = new THREE.PlaneGeometry(w, h).translate(flip ? -from - w / 2 : from + w / 2, 0, .035);
      if (flip) g.rotateY(Math.PI);
      const a = g.attributes.uv;
      for (let i = 0; i < 4; i++) a.setXY(i, a.getX(i) ? uv[2] : uv[0], a.getY(i) ? uv[3] : uv[1]);
      list.push(g.rotateY(rot).translate(x, y, z));
    }
  };
  /** nearest free spot around (x,z) with clearance r */
  const spot = (x, z, r, max = 30) => {
    for (let d = 0; d <= max; d += 1) for (let k = 0, n = d ? 16 : 1; k < n; k++) {
      const a = k / n * 6.283, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (clear(px, pz, r) && !built(px, pz, r + .2)) return [px, pz];
    }
    return null;
  };

  // fingerposts at junctions of named lanes
  const nodes = new Map();
  for (const r of drivable) r.pts.forEach((p, i) => {
    const k = Math.round(p[0]) + ',' + Math.round(p[1]);
    let n = nodes.get(k); if (!n) nodes.set(k, n = { p, arms: [] });
    for (const q of [r.pts[i - 1], r.pts[i + 1]]) if (q) n.arms.push({ name: r.name, h: headingOf(q[0] - p[0], q[1] - p[1]) });
  });
  const posts = [];
  for (const { p, arms } of nodes.values()) {
    if (posts.length >= 26) break;
    if (arms.length < 3 || dCirc(p[0], p[1]) > 40) continue;
    const named = [];
    for (const a of arms) if (a.name && a.name.length > 3 && !named.some(n => n.name === a.name)) named.push(a);
    if (!named.length || posts.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 60)) continue;
    const at = spot(p[0], p[1], 1.6, 22);
    if (!at) continue;
    posts.push(at);
    const [x, z] = at, y = Y(x, z);
    solid(merge([cyl(.08, .1, 3, 6, 0, 1.5, 0, '#f1eee2'), blob(.14, 0, 3.08, 0, '#1c1c1c')]), x, z);
    named.slice(0, 3).forEach((a, i) => board(atlas.slot(a.name), x, y + 2.75 - i * .3, z, Math.PI / 2 - a.h, .08, 1.35, .25));
    addCollider(x, z, .25);
  }

  // village and speed-limit signs beside the circuit, on the left
  const roadside = (c, s, extra, r) => {
    for (let k = 0; k < 40; k++) {
      const q = c.at(s + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 3, -(c.width / 2 + .8 + extra));
      if (clear(q.x, q.z, r) && !built(q.x, q.z, r + .3)) return q;
    }
    return null;
  };
  const signAt = (c, s, name) => {
    const q = roadside(c, s, 1.6, 1.25);
    if (!q) return;
    const y = Y(q.x, q.z), rot = -q.heading;
    solid(merge([box(.1, 1.5, .1, -.95, .75, 0, '#e9e5da'), box(.1, 1.5, .1, .95, .75, 0, '#e9e5da'), box(2.3, .5, .05, 0, 1.55, 0, '#1f4d36')]), q.x, q.z, rot);
    board(atlas.slot(name, 'village'), q.x, y + 1.55, q.z, rot, -1.1, 2.2, .42);
    for (const d of [-.95, .95]) addCollider(q.x + Math.cos(rot) * d, q.z - Math.sin(rot) * d, .25);
    const t = roadside(c, s - 14, .8, .5);
    if (t) {
      solid(cyl(.05, .05, 2.2, 6, 0, 1.1, 0, '#8d9296'), t.x, t.z);
      const uv = atlas.slot('30', 'limit'), du = (uv[2] - uv[0]) * (1 - 48 / 256) / 2; // square crop
      board([uv[0] + du, uv[1], uv[2] - du, uv[3]], t.x, Y(t.x, t.z) + 2.3, t.z, -t.heading, -.38, .76, .76);
      addCollider(t.x, t.z, .25);
    }
  };
  const block = world.circuits.find(c => c.id === 'block') || circuit;
  const tour = world.circuits.find(c => c.id === 'tour') || circuit;
  signAt(block, 30, 'Cockpole Green');
  const hill = world.pois.find(p => p.name === 'Crazies Hill' && p.kind === 'village');
  if (hill) signAt(tour, tour.project(hill.p[0], hill.p[1]).s, 'Crazies Hill');

  // post boxes, phone box, benches
  const postBox = () => merge([cyl(.27, .27, 1.3, 10, 0, .65, 0, '#b5161c'), cyl(.05, .33, .2, 10, 0, 1.4, 0, '#c01a20'), box(.28, .05, .04, 0, 1.05, .27, '#171717'), cyl(.3, .3, .14, 10, 0, .07, 0, '#1b1b1b')]);
  const phoneBox = () => {
    const red = '#b8151b', l = [box(.98, .12, .98, 0, .06, 0, red), box(.86, 2.1, .86, 0, 1.15, 0, '#9fc0c4'), box(1, .3, 1, 0, 2.35, 0, red), cyl(.15, .7, .2, 4, 0, 2.6, 0, red)];
    for (const x of [-.45, .45]) for (const z of [-.45, .45]) l.push(box(.1, 2.2, .1, x, 1.1, z, red));
    for (const h of [.55, .95, 1.35, 1.75]) l.push(box(.9, .05, .9, 0, h, 0, red));
    return merge(l);
  };
  const bench = () => merge([box(1.7, .08, .5, 0, .48, 0, '#8a6038'), box(1.7, .4, .07, 0, .85, .24, '#8a6038'),
    box(.1, .48, .45, -.75, .24, 0, '#3b3b3b'), box(.1, .48, .45, .75, .24, 0, '#3b3b3b')]);
  const furnish = (geo, x, z, r, col) => {
    const at = spot(x, z, r);
    if (!at) return;
    const n = world.nearestRoad(at[0], at[1], rd => !SOFT.has(rd.kind));
    // local -z faces the road (bench seat); post box slot (+z) is turned round
    const rot = n ? -headingOf(n.x - at[0], n.z - at[1]) : 0;
    solid(geo.fn(), at[0], at[1], rot + (geo.turn || 0));
    addCollider(at[0], at[1], col);
  };
  for (const p of world.pois) {
    const [x, z] = p.p;
    if (p.kind === 'post_box') furnish({ fn: postBox, turn: Math.PI }, x, z, .5, .25);
    else if (p.kind === 'telephone') furnish({ fn: phoneBox }, x, z, .8, .5);
    else if (p.kind === 'bench') furnish({ fn: bench }, x, z, 1, .5);
  }
  if (hill) {
    furnish({ fn: phoneBox }, hill.p[0] + 6, hill.p[1] + 4, .8, .5);
    furnish({ fn: postBox, turn: Math.PI }, hill.p[0] - 7, hill.p[1], .5, .25);
    furnish({ fn: bench }, hill.p[0], hill.p[1] + 9, 1, .5);
  }

  // telegraph poles and wires
  const wires = new Map(), poled = new Map();
  for (const c of [block, tour]) {
    let prev = null;
    for (let s = 12; s < c.length; s += 36) {
      const q = c.at(s, c.width / 2 + 3.4);
      const k = key(Math.floor(q.x / 30), Math.floor(q.z / 30));
      if (dCirc(q.x, q.z) > 40 || !clear(q.x, q.z, .4) || built(q.x, q.z, 1) || poled.get(k) === (c === block ? tour : block)) { prev = null; continue; }
      poled.set(k, c);
      solid(merge([cyl(.09, .15, 7.4, 6, 0, 3.5, 0, '#5e4a38'), box(1.1, .09, .09, 0, 6.9, 0, '#4b3b2d')]), q.x, q.z, -q.heading);
      addCollider(q.x, q.z, .25);
      const tips = [-.45, .45].map(d => [q.x + Math.cos(q.heading) * d, Y(q.x, q.z) + 7, q.z + Math.sin(q.heading) * d]);
      if (prev && Math.hypot(tips[0][0] - prev[0][0], tips[0][2] - prev[0][2]) < 50) {
        const list = cellOf(wires, q.x, q.z);
        for (let w = 0; w < 2; w++) for (let k = 0; k < 4; k++) for (const t of [k / 4, (k + 1) / 4])
          list.push(prev[w][0] + (tips[w][0] - prev[w][0]) * t, prev[w][1] + (tips[w][1] - prev[w][1]) * t - 1.6 * t * (1 - t), prev[w][2] + (tips[w][2] - prev[w][2]) * t);
      }
      prev = tips;
    }
  }

  // ---------- build meshes ----------
  for (const k of kinds.values()) for (const c of k.cells.values()) {
    const n = c.m.length / 16;
    let geo = k.geo;
    if (c.uv.length) { // per-instance atlas cell, vertex data shared between chunks
      geo = new THREE.BufferGeometry();
      for (const name in k.geo.attributes) geo.setAttribute(name, k.geo.attributes[name]);
      geo.setIndex(k.geo.index);
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(c.uv), 2));
    }
    const mesh = new THREE.InstancedMesh(geo, k.mat, n);
    mesh.instanceMatrix.array.set(c.m);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(c.c), 3);
    mesh.castShadow = k.cast; mesh.receiveShadow = k.receive; mesh.name = k.name;
    mesh.computeBoundingSphere();
    register(mesh, (c.i + .5) * k.size, (c.j + .5) * k.size, k.size, k.range);
  }
  const place = (mesh, c, range) => register(mesh, (c.i + .5) * BIG, (c.j + .5) * BIG, BIG, range);
  for (const c of solids.values()) { const m = new THREE.Mesh(merge(c.list), vmat); m.name = 'props'; m.castShadow = true; place(m, c, 600); }
  for (const c of faces.values()) {
    const g = new THREE.BufferGeometry(), flat = c.list.map(x => x.toNonIndexed());
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const a = [];
      for (const f of flat) a.push(...f.attributes[name].array);
      g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
    }
    const m = new THREE.Mesh(g, atlas.mat); m.name = 'signs'; place(m, c, 500);
  }
  const wireMat = new THREE.LineBasicMaterial({ color: '#2b2724' });
  for (const c of wires.values()) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(c.list, 3));
    const m = new THREE.LineSegments(g, wireMat); m.name = 'wires'; place(m, c, 350);
  }

  let lx = 1e9, lz = 1e9, reach = 1;
  return {
    group, colliders,
    /** only what is drawn changes: every plant is still placed, and every collider stays */
    setQuality(q) {
      for (const [name, pool] of Object.entries({ trees, ivy, sprigs, grass, weeds })) {
        const [cap, range] = q.pools[name];
        pool.cap = Math.min(cap, pool.max); pool.range = range;
      }
      reach = q.reach; lx = lz = 1e9;
    },
    update(dt, t, camPos) {
      time.value = t;
      if (!camPos) return;
      if (Math.hypot(camPos.x - lx, camPos.z - lz) > 8) {
        lx = camPos.x; lz = camPos.z;
        lod.value.set(lx, lz, trees.fill(lx, lz));
        ivy.fill(lx, lz); sprigs.fill(lx, lz); grass.fill(lx, lz); weeds.fill(lx, lz);
      }
      for (let i = 0; i < chunks.length; i++) {
        const c = chunks[i], dx = camPos.x - c.x, dz = camPos.z - c.z;
        const far = c.range * reach;
        c.mesh.visible = dx * dx + dz * dz < far * far;
      }
    },
  };
}
