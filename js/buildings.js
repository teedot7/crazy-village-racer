// Village buildings: real OSM footprints plus procedural cottages, merged into a handful of meshes.
import * as THREE from 'three';
import { rng, pointInPoly, clamp } from './geo.js';
import { createGarages } from './garage.js';
import { houseFor, buildHouse, buildClose } from './ashley.js';
import { createVillage, layDrives } from './village.js';
import { LANDMARKS } from './landmarks.js';
import { buildBoundaries } from './boundaries.js';

const FOOT = new Set(['footway', 'bridleway', 'path', 'steps', 'cycleway', 'pedestrian']);
const FARM = new Set(['barn', 'stable', 'farm_auxiliary', 'farm', 'shed', 'garage', 'warehouse', 'industrial', 'roof']);
const ROOFS = [0xb5533a, 0xa4472f, 0x8e4a38, 0x6d6f78, 0x585c66, 0xbc6b43];
const WIDE = new Set(['service', 'track', 'bridleway']);
const BAY = 3.2, STOREY = 2.7, TAN = 0.82, OVER = 0.35;
const CHUNK = 250, DETAIL = 420; // beyond DETAIL metres a block of houses becomes one plain coloured mesh
const PLAIN = { brick: 0x9c5a43, flint: 0x6f6e6a, stock: 0xb08a5a, render: 0xe2dccb, board: 0xd2cec4, tiles: 0xb8aea4, thatch: 0xa08558, stone: 0xc8c4bc, detail: 0x9c5a43 };
const UP = [0, 1, 0];

/* ---------- textures: colour, normal and roughness painted from a height field ---------- */
const pick = (R, a) => a[(R() * a.length) | 0];
const SIZE = 512;
/** metres covered by one repeat of each texture */
const TILE = { stock: 1.8, paving: 1.6, gravel: 1.5, stone: 1, brick: 1.8, flint: 1.6, render: 2.4, board: 2.4, tiles: 1.6, thatch: 2 };
function data(px, size, srgb) {
  const t = new THREE.DataTexture(px, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** smooth tiling value noise in 0..1 */
function noise(R, cells) {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = R();
  const k = cells / SIZE;
  return (x, y) => {
    const u = x * k, v = y * k, i = u | 0, j = v | 0, f = u - i, h = v - j, i1 = (i + 1) % cells, j1 = (j + 1) % cells;
    const a = g[j * cells + i] + (g[j * cells + i1] - g[j * cells + i]) * f, b = g[j1 * cells + i] + (g[j1 * cells + i1] - g[j1 * cells + i]) * f;
    return a + (b - a) * h;
  };
}
/** fn(x, y, out) sets out = [r, g, b, height 0..1, roughness 0..1]; row 0 is the bottom */
function surface(fn, strength) {
  const col = new Uint8Array(SIZE * SIZE * 4), nor = new Uint8Array(SIZE * SIZE * 4), rou = new Uint8Array(SIZE * SIZE * 4), H = new Float32Array(SIZE * SIZE), o = [0, 0, 0, 0, 0];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    fn(x, y, o);
    const k = y * SIZE + x, q = k * 4;
    col[q] = Math.min(255, o[0]); col[q + 1] = Math.min(255, o[1]); col[q + 2] = Math.min(255, o[2]); col[q + 3] = 255;
    H[k] = o[3];
    rou[q] = rou[q + 1] = rou[q + 2] = o[4] * 255; rou[q + 3] = 255;
  }
  const M = SIZE - 1;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const nx = (H[y * SIZE + ((x - 1) & M)] - H[y * SIZE + ((x + 1) & M)]) * strength, ny = (H[((y - 1) & M) * SIZE + x] - H[((y + 1) & M) * SIZE + x]) * strength;
    const l = Math.hypot(nx, ny, 1), q = (y * SIZE + x) * 4;
    nor[q] = 127.5 + nx / l * 127.5; nor[q + 1] = 127.5 + ny / l * 127.5; nor[q + 2] = 127.5 + 127.5 / l; nor[q + 3] = 255;
  }
  return { map: data(col, SIZE, true), normalMap: data(nor, SIZE, false), roughnessMap: data(rou, SIZE, false) };
}
const set = (o, c, k, h, r) => { o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = h; o[4] = r; };
const BRICKS = [[166, 72, 48], [180, 84, 56], [150, 62, 44], [172, 78, 50], [128, 60, 50], [188, 104, 68]];
const PAINTERS = {
  stock: R => PAINTERS.brick(R, [[196, 160, 104], [182, 142, 88], [206, 172, 118], [168, 124, 80], [150, 108, 72], [190, 134, 92]]), // yellow stocks
  paving(R) { // clay block paving, 200 x 100 mm in herringbone
    const U = SIZE / 16, fine = noise(R, 128), broad = noise(R, 7), tone = [];
    for (let i = 0; i < 256; i++) tone.push(pick(R, [[170, 150, 136], [158, 138, 126], [178, 160, 142], [148, 132, 122], [164, 140, 122]]));
    return [(x, y, o) => {
      const i = (x / U) | 0, j = (y / U) | 0, k = ((i - j) % 4 + 4) % 4, u = x / U - i, v = y / U - j, n = fine(x, y); // k 0,1: laid across; 2,3: laid along
      const L = k === 0 ? 0 : 1, a = k < 2 ? [Math.min(k === 0 ? u : 1, k === 1 ? 1 - u : 1), Math.min(v, 1 - v)] : [Math.min(u, 1 - u), Math.min(k === 3 ? v : 1, k === 2 ? 1 - v : 1)], e = Math.min(a[0], a[1]) + (n - .5) * .05;
      const bi = k === 1 ? i - 1 : i, bj = k === 2 ? j : k === 3 ? j - 0 : j, id = (((bi + 16) % 16) * 16 + ((k === 3 ? bj + 15 : bj) % 16) + (k > 1 ? 7 : 0) * 1) & 255;
      if (e < .07) set(o, [104, 92, 80], .8 + n * .3, .1, .98); else set(o, tone[id], .8 + n * .2 + broad(x, y) * .16, .75 + L * 0 + n * .15, .9);
    }, 2.2];
  },
  gravel(R) { // pale pea shingle
    const G = 44, S = SIZE / G, st = [], fine = noise(R, 200), broad = noise(R, 6);
    for (let i = 0; i < G * G; i++) st.push([R(), R(), pick(R, [[214, 200, 172], [198, 180, 150], [226, 216, 194], [184, 168, 144], [206, 186, 160]]), .8 + R() * .3]);
    return [(x, y, o) => {
      const gi = (x / S) | 0, gj = (y / S) | 0; let a = 1e9, b;
      for (let j = gj - 1; j <= gj + 1; j++) for (let i = gi - 1; i <= gi + 1; i++) { const q = st[((j + G) % G) * G + (i + G) % G], d = Math.hypot(x / S - i - q[0], y / S - j - q[1]); if (d < a) { a = d; b = q; } }
      set(o, b[2], b[3] * (a > .55 ? .6 : 1) * (.86 + broad(x, y) * .16 + fine(x, y) * .1), Math.max(0, 1 - a * 1.4), .95);
    }, 2.6];
  },
  stone(R) { const fine = noise(R, 200), mid = noise(R, 30); return [(x, y, o) => { const n = fine(x, y), m = mid(x, y); set(o, [226, 222, 214], .8 + n * .2 + m * .12, n * .6, .95); }, 1.5]; },
  brick(R, colours = BRICKS) { // stretcher bond: 225 x 75 mm with lime mortar
    const fine = noise(R, 128), broad = noise(R, 9), W = SIZE / 8, C = SIZE / 24, tones = [];
    for (let i = 0; i < 192; i++) tones.push(pick(R, colours));
    return [(x, y, o) => {
      const row = (y / C) | 0, sx = x + (row % 2) * W / 2, col = ((sx / W) | 0) % 8, u = sx % W, v = y - row * C, n = fine(x, y);
      const edge = Math.min(u - 3, W - 3 - u, v - 2, C - 2 - v) + (n - .5) * 2.4;
      if (edge < 0) set(o, [190, 178, 158], .86 + n * .25, .12 + n * .12, .97);
      else set(o, tones[row * 8 + col], .82 + n * .24 + broad(x, y) * .14, Math.min(1, .45 + edge * .16) + (n - .5) * .18, .82);
    }, 3.2];
  },
  flint(R) { // knapped flints bedded in mortar
    const G = 14, S = SIZE / G, stones = [], fine = noise(R, 160), mid = noise(R, 40);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) stones.push([(i + .15 + R() * .7) * S, (j + .15 + R() * .7) * S, pick(R, [[62, 64, 70], [88, 90, 96], [44, 46, 52], [128, 122, 110], [84, 74, 64], [168, 162, 148]]), .8 + R() * .5]);
    return [(x, y, o) => {
      const gi = (x / S) | 0, gj = (y / S) | 0;
      let a = 1e9, b = 1e9, best;
      for (let j = gj - 1; j <= gj + 1; j++) for (let i = gi - 1; i <= gi + 1; i++) {
        const st = stones[((j + G) % G) * G + (i + G) % G];
        const dx = x - st[0] - (i < 0 ? -SIZE : i >= G ? SIZE : 0), dy = y - st[1] - (j < 0 ? -SIZE : j >= G ? SIZE : 0), d = Math.sqrt(dx * dx + dy * dy * 1.35);
        if (d < a) { b = a; a = d; best = st; } else if (d < b) b = d;
      }
      const n = fine(x, y), m = mid(x, y), edge = b - a + (m - .5) * 8;
      if (edge < 6 || a > S * .68) set(o, [182, 172, 150], .82 + n * .3, .2 + n * .15, .97);
      else set(o, best[2], best[3] * (.8 + m * .45), Math.min(1, .5 + edge * .03) + (m - .5) * .5, .38 + n * .2);
    }, 3];
  },
  render(R) {
    const fine = noise(R, 220), mid = noise(R, 44), broad = noise(R, 6);
    return [(x, y, o) => { const n = fine(x, y), m = mid(x, y); set(o, [234, 228, 212], .9 + n * .08 + broad(x, y) * .09, n * .5 + m * .5, .93); }, 1.6];
  },
  board(R) { // feather-edged weatherboard, 150 mm courses; neutral so vertex colour paints it
    const B = SIZE / 16, grain = noise(R, 256), broad = noise(R, 8), tone = [];
    for (let i = 0; i < 16; i++) tone.push(.86 + R() * .2);
    return [(x, y, o) => {
      const r = (y / B) | 0, v = (y - r * B) / B, g = grain((x * .12) % SIZE, y);
      set(o, [226, 222, 214], tone[r] * (.82 + g * .25 + broad(x, y) * .1) * (v > .9 ? .5 : 1), 1 - v * .8, .78);
    }, 4];
  },
  tiles(R) { // plain clay tiles with rounded tails
    const C = SIZE / 16, W = SIZE / 10, fine = noise(R, 160), moss = noise(R, 11), tone = [];
    for (let i = 0; i < 160; i++) tone.push(.72 + R() * .38);
    return [(x, y, o) => {
      let row = (y / C) | 0, v = y / C - row;
      const u = ((x + (row % 2) * W / 2) % W) / W, tail = (u - .5) * (u - .5) * .7;
      if (v < tail) { row = (row + 15) % 16; v += 1; } // the course below shows under the curve
      const col = (((x + (row % 2) * W / 2) / W) | 0) % 10, n = fine(x, y), gap = u < .035 || u > .965, m = Math.max(0, moss(x, y) - .68) * 1.1;
      const k = tone[row * 10 + col] * (.85 + n * .25) * (gap ? .55 : 1) * (v > .92 && v < 1.2 ? .62 : 1);
      set(o, [222 - m * 130, 212 - m * 50, 200 - m * 140], k, (1 - Math.min(v, 1.2) * .65) * (gap ? .5 : 1), .72 + m * .4);
    }, 4];
  },
  thatch(R) {
    const straw = noise(R, 256), clump = noise(R, 64), broad = noise(R, 7), C = SIZE / 5;
    return [(x, y, o) => {
      const s = straw(x, (y * .09) % SIZE), c = clump(x, (y * .3) % SIZE), v = ((y + c * 30) % C) / C, k = (.55 + s * .65) * (.8 + broad(x, y) * .35) * (v < .08 ? .68 : 1);
      set(o, [176, 144, 92], k, s * .6 + c * .3 + (1 - v) * .2, .98);
    }, 4];
  },
};
function material(name, seed, extra) {
  const [fn, strength] = PAINTERS[name](rng(seed));
  return new THREE.MeshStandardMaterial({ ...surface(fn, strength), vertexColors: true, metalness: 0, ...extra });
}
/** a small sky for the window panes to reflect */
function skyReflection() {
  const w = 64, h = 32, px = new Uint8Array(w * h * 4), R = rng(5);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const t = y / (h - 1), o = (y * w + x) * 4, cloud = t > .55 && R() < .2 ? 25 : 0;
    const c = t < .5 ? [62 + t * 60, 74 + t * 50, 44 + t * 30] : [236 - (t - .5) * 260, 214 - (t - .5) * 120, 196 + (t - .5) * 80];
    px[o] = Math.min(255, c[0] + cloud); px[o + 1] = Math.min(255, c[1] + cloud); px[o + 2] = Math.min(255, c[2] + cloud); px[o + 3] = 255;
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
/** left half: unlit room, right half: curtained lamp-lit room */
function glassMaterial() {
  const w = 64, h = 32, col = new Uint8Array(w * h * 4), lit = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, u = (x % 32) / 31, v = y / 31, curtain = u < .2 || u > .8 || v > .86;
    col.set(curtain ? [150, 140, 128, 255] : [70 + v * 30, 84 + v * 34, 100 + v * 40, 255], o);
    lit.set(x < 32 ? [0, 0, 0, 255] : curtain ? [150, 80, 40, 255] : [255, 196 - v * 40, 106, 255], o);
  }
  const tex = px => { const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  return new THREE.MeshStandardMaterial({ map: tex(col), emissiveMap: tex(lit), emissive: 0xffffff, emissiveIntensity: 0, metalness: .75, roughness: .06, envMap: skyReflection(), envMapIntensity: 1.3 });
}

/* ---------- geometry ---------- */
class Batch {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  /** one triangle, wound so that its normal agrees with `hint` */
  tri(a, b, c, ta, tb, tc, hint, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (!(l > 1e-7)) return;
    nx /= l; ny /= l; nz /= l;
    if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { [b, c] = [c, b]; [tb, tc] = [tc, tb]; nx = -nx; ny = -ny; nz = -nz; }
    this.p.push(...a, ...b, ...c); this.u.push(...ta, ...tb, ...tc);
    for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.c.push(col.r, col.g, col.b); }
  }
  quad(a, b, c, d, ta, tb, tc, td, hint, col) { this.tri(a, b, c, ta, tb, tc, hint, col); this.tri(a, c, d, ta, tc, td, hint, col); }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    this.p = this.n = this.u = this.c = []; // free the working copy
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false;
    return m;
  }
}
/** wall panel from a to b between heights y0..y1, textured at real size; u0 = metres already used along the wall */
function panel(B, tile, a, b, y0, y1, out, col, u0 = 0) {
  const u1 = u0 + Math.hypot(b[0] - a[0], b[1] - a[1]);
  B.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]],
    [u0 / tile, y0 / tile], [u1 / tile, y0 / tile], [u1 / tile, y1 / tile], [u0 / tile, y1 / tile], out, col);
}
const area2 = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
/** open ring with positive signed area, duplicates removed */
function ring(poly) {
  const p = [];
  for (const q of poly) { const l = p[p.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.15) p.push(q); }
  if (p.length > 1 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) <= 0.15) p.pop();
  if (area2(p) < 0) p.reverse();
  return p;
}
const outward = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dz / l, 0, -dx / l]; };
/** minimum-area oriented box; u is the long axis */
function obb(p) {
  let best = null;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.2) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const q of p) { const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (!best || A < best.A) best = { A, ux, uz, u0, u1, v0, v1 };
  }
  const { ux, uz, u0, u1, v0, v1 } = best, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
  const o = { A: best.A, x: cu * ux - cv * uz, z: cu * uz + cv * ux, ux, uz, L: u1 - u0, W: v1 - v0 };
  if (o.W > o.L) { [o.L, o.W] = [o.W, o.L]; o.ux = -uz; o.uz = ux; }
  return o;
}
const at = (o, u, v) => [o.x + u * o.ux - v * o.uz, o.z + u * o.uz + v * o.ux];
const rect = (o, L = o.L, W = o.W) => [at(o, -L / 2, -W / 2), at(o, L / 2, -W / 2), at(o, L / 2, W / 2), at(o, -L / 2, W / 2)];

/** polygon shrunk by d, or null when the result would fold over */
function inset(p, d) {
  const n = p.length, q = [];
  for (let i = 0; i < n; i++) {
    const a = outward(p[(i + n - 1) % n], p[i]), b = outward(p[i], p[(i + 1) % n]), k = 1 + a[0] * b[0] + a[2] * b[2];
    if (k < 0.35) return null;
    const v = [p[i][0] - d * (a[0] + b[0]) / k, p[i][1] - d * (a[2] + b[2]) / k];
    if (!pointInPoly(v[0], v[1], p)) return null;
    q.push(v);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if ((q[j][0] - q[i][0]) * (p[j][0] - p[i][0]) + (q[j][1] - q[i][1]) * (p[j][1] - p[i][1]) <= 0) return null;
  }
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = q[i], b = q[i + 1], c = q[j], e = q[(j + 1) % n];
    if (side(a, b, c) * side(a, b, e) < 0 && side(c, e, a) * side(c, e, b) < 0) return null;
  }
  return q;
}

/* ---------- road / circuit clearance ---------- */
class Clearance {
  constructor() { this.g = new Map(); }
  add(a, b, half) {
    const s = [a[0], a[1], b[0] - a[0], b[1] - a[1], half], m = 30 + half;
    for (let i = Math.floor((Math.min(a[0], b[0]) - m) / 40); i <= Math.floor((Math.max(a[0], b[0]) + m) / 40); i++)
      for (let j = Math.floor((Math.min(a[1], b[1]) - m) / 40); j <= Math.floor((Math.max(a[1], b[1]) + m) / 40); j++) {
        const k = i + ',' + j; let l = this.g.get(k); if (!l) this.g.set(k, l = []); l.push(s);
      }
  }
  /** distance to the nearest carriageway edge (exact below 30 m, otherwise >= 30) */
  at(x, z) {
    let best = 30, px = 0, pz = 0;
    for (const s of this.g.get(Math.floor(x / 40) + ',' + Math.floor(z / 40)) || []) {
      const t = clamp(((x - s[0]) * s[2] + (z - s[1]) * s[3]) / (s[2] * s[2] + s[3] * s[3] || 1), 0, 1);
      const qx = s[0] + s[2] * t, qz = s[1] + s[3] * t, d = Math.hypot(x - qx, z - qz) - s[4];
      if (d < best) { best = d; px = qx; pz = qz; }
    }
    this.px = px; this.pz = pz; this.found = best < 30;
    return best;
  }
}

/** Map outlines and lane widths disagree by a metre or two in places: slide buildings that stand in the carriageway back to its edge. */
function clearRoads(world) {
  const lane = new Clearance(), GAP = .6, left = [];
  let moved = 0;
  for (const r of world.roads) if (!FOOT.has(r.kind) || WIDE.has(r.kind)) for (let i = 1; i < r.pts.length; i++) lane.add(r.pts[i - 1], r.pts[i], r.width / 2);
  for (const c of world.circuits) for (let i = 0; i < c.pts.length; i++) lane.add(c.pts[i], c.pts[(i + 1) % c.pts.length], c.width / 2);
  const worst = (p, dx, dz) => {
    let w = null;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .7));
      for (let k = 0; k < n; k++) { const x = a[0] + (b[0] - a[0]) * k / n + dx, z = a[1] + (b[1] - a[1]) * k / n + dz, d = lane.at(x, z); if (!w || d < w.d) w = { d, px: lane.px, pz: lane.pz }; }
    }
    return w;
  };
  for (const b of world.buildings) {
    const p = b.poly, c = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
    if (houseFor(c[0], c[1])) continue;
    let dx = 0, dz = 0, w = worst(p, 0, 0);
    if (w.d > .5) continue;
    const first = w.d;
    for (let n = 0; n < 25 && w.d < GAP - .05; n++) {
      const cd = lane.at(c[0] + dx, c[1] + dz), near = cd < 30 && Math.hypot(lane.px - w.px, lane.pz - w.pz) < 25;
      let ux = c[0] + dx - (near ? lane.px : w.px), uz = c[1] + dz - (near ? lane.pz : w.pz); const l = Math.hypot(ux, uz) || 1;
      ux /= l; uz /= l; dx += ux * (GAP - w.d); dz += uz * (GAP - w.d); w = worst(p, dx, dz);
    }
    const far = Math.hypot(dx, dz);
    if (w.d < 0 || far > 8) { // hemmed in between two lanes: trim it instead
      let k = .95, q; for (; k > .55; k -= .05) { q = p.map(v => [c[0] + (v[0] - c[0]) * k, c[1] + (v[1] - c[1]) * k]); if (worst(q, 0, 0).d >= .1) break; }
      if (k > .55) { b.poly = q; b.trimmed = true; moved++; } else left.push({ id: b.id, x: c[0], z: c[1], depth: -first, far });
      continue;
    }
    b.poly = p.map(q => [q[0] + dx, q[1] + dz]); b.slid = [dx, dz]; moved++;
  }
  return { moved, left };
}

export function createBuildings(world) {
  const slid = clearRoads(world);
  const drive = new Clearance(), all = new Clearance();
  const addRoad = (c, r, half) => { for (let i = 1; i < r.pts.length; i++) c.add(r.pts[i - 1], r.pts[i], half); };
  for (const r of world.roads) {
    addRoad(all, r, r.width / 2);
    if (!FOOT.has(r.kind) || WIDE.has(r.kind)) addRoad(drive, r, WIDE.has(r.kind) ? Math.max(r.width / 2, 3.5) : r.width / 2);
  }
  for (const c of world.circuits) for (let i = 0; i < c.pts.length; i++) {
    const a = c.pts[i], b = c.pts[(i + 1) % c.pts.length];
    drive.add(a, b, c.width / 2); all.add(a, b, c.width / 2);
  }
  const garages = (world._garageList ||= createGarages(world).list).map(g => {
    const n = world.nearestRoad(g.x, g.z, r => !FOOT.has(r.kind)) || g;
    return [g.x, g.z, n.x - g.x, n.z - g.z];
  });
  /** true if a disc of radius r keeps 6 m off every garage and its run to the road */
  const open = (x, z, r = 0) => garages.every(g => {
    const t = clamp(((x - g[0]) * g[2] + (z - g[1]) * g[3]) / (g[2] * g[2] + g[3] * g[3] || 1), 0, 1);
    return Math.hypot(x - g[0] - g[2] * t, z - g[1] - g[3] * t) >= 6 + r;
  });

  // the walls and fences were placed by eye: keep them off garage forecourts
  if (world.looks?.edges) world.looks.edges = world.looks.edges.filter(e => e.pts.every((p, i) => {
    const q = e.pts[i + 1] || p, n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3) || 1;
    for (let k = 0; k <= n; k++) if (!open(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n, 9)) return false;
    return true;
  }));

  const colliders = [], sign = new Batch(), cells = new Map(), far = new Map();
  const col = new THREE.Color(), roofCol = new THREE.Color(), trim = new THREE.Color(), doorCol = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  const dark = new THREE.Color(0x232120), sill = new THREE.Color(0xd8cfbc), lead = new THREE.Color(0x3b3d40), pot = new THREE.Color(0xb4603f), soot = new THREE.Color(0x8c8c8c);
  let cell; // batches of the chunk being built; trim and detail live in small chunks that drop out with distance
  const chunkOf = (map, size, names, x, z) => {
    const i = Math.floor(x / size), j = Math.floor(z / size), k = i + ',' + j;
    let c = map.get(k);
    if (!c) { map.set(k, c = { i, j }); for (const n of names) c[n] = new Batch(); }
    return c;
  };
  let lite = false;
  const tint = Object.fromEntries(Object.entries(PLAIN).map(([n, c]) => [n, new THREE.Color(c)])), paneCol = new THREE.Color(0x3d4650);
  const use = (x, z) => {
    if (lite) { // every material goes into one mesh, tinted with its average colour; joinery is dropped
      const B = chunkOf(far, CHUNK, ['all'], x, z).all; cell = {};
      for (const [n, c] of Object.entries(tint)) { const k = (col, o = B.tmp ||= new THREE.Color()) => o.copy(c).multiply(col); cell[n] = { tri: (a, b, d, ta, tb, td, h, col) => B.tri(a, b, d, ta, tb, td, h, k(col)), quad: (a, b, d, e, ta, tb, td, te, h, col) => B.quad(a, b, d, e, ta, tb, td, te, h, k(col)) }; }
      cell.trim = cell.glass = cell.paving = cell.gravel = { tri() {}, quad() {} };
      cell.pane = (P, s0, s1, y0, y1, out) => B.quad(P(s0, y0, .12), P(s1, y0, .12), P(s1, y1, .12), P(s0, y1, .12), [0, 0], [0, 0], [0, 0], [0, 0], out, paneCol);
      return cell;
    }
    cell = { ...chunkOf(cells, CHUNK, ['brick', 'flint', 'render', 'board', 'tiles', 'thatch', 'glass', 'stock', 'paving', 'gravel', 'stone', 'trim', 'detail'], x, z) };
    return cell;
  };

  function collider(x, z, r) { if (r >= 0.25 && open(x, z, r)) colliders.push({ x, z, r }); }
  function collide(p) {
    if (lite) return;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 1.5)), o = outward(a, b);
      for (let k = 0; k < n; k++) {
        const t = k / n, x = a[0] + (b[0] - a[0]) * t - o[0] * 0.6, z = a[1] + (b[1] - a[1]) * t - o[2] * 0.6, d = drive.at(x, z);
        if (d <= 25) collider(x, z, Math.min(1, d - 0.8));
      }
    }
  }
  function box(name, o, L, W, y0, y1, colr, top = true) {
    const B = cell[name], tile = TILE[name] || (name === 'detail' ? TILE.brick : 1), q = rect(o, L, W);
    for (let i = 0; i < 4; i++) panel(B, tile, q[i], q[(i + 1) % 4], y0, y1, outward(q[i], q[(i + 1) % 4]), colr);
    if (top) B.quad(...q.map(v => [v[0], y1, v[1]]), ...q.map(v => [v[0] / tile, v[1] / tile]), UP, colr);
  }
  /** a frame local to one wall: s = metres along it, d = metres out from its face */
  function face(a, b, facing = null) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, out = facing || outward(a, b);
    const P = (s, y, d = 0) => [a[0] + ux * s + out[0] * d, y, a[1] + uz * s + out[2] * d];
    const at2 = (s, d = 0) => [a[0] + ux * s + out[0] * d, a[1] + uz * s + out[2] * d];
    /** flat rectangle facing out */
    const flat = (name, s0, s1, y0, y1, d, colr) => {
      const tile = TILE[name] || TILE.brick;
      cell[name].quad(P(s0, y0, d), P(s1, y0, d), P(s1, y1, d), P(s0, y1, d), [s0 / tile, y0 / tile], [s1 / tile, y0 / tile], [s1 / tile, y1 / tile], [s0 / tile, y1 / tile], out, colr);
    };
    /** the four sides of an opening between depths d0 and d1 */
    const reveal = (name, s0, s1, y0, y1, d0, d1, colr) => {
      const B = cell[name], t = TILE[name] || TILE.brick, w = (d1 - d0) / t;
      const side = (p, q, r, s, len, hint) => B.quad(p, q, r, s, [0, 0], [len / t, 0], [len / t, w], [0, w], hint, colr);
      side(P(s0, y0, d0), P(s0, y1, d0), P(s0, y1, d1), P(s0, y0, d1), y1 - y0, [ux, 0, uz]);
      side(P(s1, y0, d0), P(s1, y1, d0), P(s1, y1, d1), P(s1, y0, d1), y1 - y0, [-ux, 0, -uz]);
      side(P(s0, y1, d0), P(s1, y1, d0), P(s1, y1, d1), P(s0, y1, d1), s1 - s0, [0, -1, 0]);
      side(P(s0, y0, d0), P(s1, y0, d0), P(s1, y0, d1), P(s0, y0, d1), s1 - s0, UP);
    };
    /** a ledge or lintel: front, top and underside */
    const ledge = (name, s0, s1, y0, y1, d, colr) => {
      flat(name, s0, s1, y0, y1, d, colr);
      for (const [y, hint] of [[y1, UP], [y0, [0, -1, 0]]]) cell[name].quad(P(s0, y, 0), P(s1, y, 0), P(s1, y, d), P(s0, y, d), [0, 0], [1, 0], [1, .1], [0, .1], hint, colr);
    };
    return { l, ux, uz, out, P, at2, flat, reveal, ledge };
  }

  /** sash window: brick reveal, stone sill, painted frame, meeting rail, glazing bars */
  function sash(f, wall, s0, s1, y0, y1, lit, surround) {
    if (lite) return;
    const d = -0.13, u = lit ? .5 : 0;
    f.reveal(surround === 'brick' ? 'detail' : surround, s0, s1, y0, y1, d, 0, surround === wall ? col : white);
    cell.glass.quad(f.P(s0, y0, d), f.P(s1, y0, d), f.P(s1, y1, d), f.P(s0, y1, d), [u + .01, 0], [u + .49, 0], [u + .49, 1], [u + .01, 1], f.out, white);
    const m = (s0 + s1) / 2, ym = (y0 + y1) / 2, F = d + .035, t = .065;
    f.flat('trim', s0, s0 + t, y0, y1, F, trim); f.flat('trim', s1 - t, s1, y0, y1, F, trim);
    f.flat('trim', s0 + t, s1 - t, y1 - t, y1, F, trim); f.flat('trim', s0 + t, s1 - t, y0, y0 + t * 1.4, F, trim);
    f.flat('trim', s0 + t, s1 - t, ym - .032, ym + .032, F + .012, trim);
    f.flat('trim', m - .016, m + .016, y0 + t, y1 - t, F - .006, trim);
    f.ledge('trim', s0 - .08, s1 + .08, y0 - .08, y0, .07, sill);
    f.ledge('detail', s0 - .12, s1 + .12, y1, y1 + .17, .02, white);
  }
  /** plank door set back in its reveal, with a step and (usually) a gabled porch */
  function door(f, wall, m, y0, farm, porch, roofName) {
    const w = farm ? 1.25 : .5, top = y0 + (farm ? 2.3 : 2.1), d = -0.15;
    f.reveal(wall === 'brick' ? 'detail' : wall, m - w, m + w, y0, top, d, 0, col);
    f.flat('board', m - w, m + w, y0, top, d, doorCol);
    f.ledge('trim', m - w - .1, m + w + .1, top, top + .1, .06, trim);
    if (farm) return;
    f.flat('trim', m + w - .2, m + w - .13, y0 + 1, y0 + 1.07, d + .03, pot);
    f.ledge('detail', m - .8, m + .8, y0 - .6, y0 + .03, .45, soot);
    if (!porch) return;
    for (const s of [m - .85, m + .85]) {
      const [x, z] = f.at2(s, 1);
      box('trim', { x, z, ux: f.ux, uz: f.uz }, .1, .1, y0 - .4, y0 + 2.25, trim, false);
    }
    const eave = y0 + 2.22, ridge = y0 + 2.8, t = TILE[roofName];
    for (const side of [-1, 1]) {
      const a = f.P(m + side * 1.1, eave, 0), b = f.P(m + side * 1.1, eave, 1.2), c = f.P(m, ridge, 1.2), e = f.P(m, ridge, 0);
      cell[roofName].quad(a, b, c, e, [0, 0], [1.2 / t, 0], [1.2 / t, 1.25 / t], [0, 1.25 / t], UP, roofCol);
    }
    cell.board.tri(f.P(m - .95, eave + .06, 1.08), f.P(m + .95, eave + .06, 1.08), f.P(m, ridge - .05, 1.08), [0, 0], [1, 0], [.5, .4], f.out, trim);
  }
  /** brick corner stones on flint walls */
  function quoins(p, y0, y1) {
    if (lite) return;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i + p.length - 1) % p.length], v = p[i], b = p[(i + 1) % p.length];
      for (const [from, to] of [[a, v], [v, b]]) {
        const f = face(from, to), atEnd = to === v;
        if (f.l < 1.2) continue;
        for (let y = y0, k = atEnd ? 0 : 1; y < y1 - .05; y += .3, k++) {
          const w = k % 2 ? .45 : .24;
          f.flat('detail', atEnd ? f.l - w : -.012, atEnd ? f.l + .012 : w, y, Math.min(y1, y + .3), .025, white);
        }
      }
    }
  }
  /** walls with real window and door openings; returns the index of the wall facing the road */
  function walling(style, p, base, floor, eaves, R, farm, porch, roofName) {
    let front = 0, fd = 1e9;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1.8) return;
      const o = outward(a, b), d = drive.at((a[0] + b[0]) / 2 + o[0] * 2, (a[1] + b[1]) / 2 + o[2] * 2) - Math.min(l, 8) * 0.2;
      if (d < fd) { fd = d; front = i; }
    });
    const storeys = Math.max(1, Math.round((eaves - floor) / STOREY)), sh = (eaves - floor) / storeys;
    const surround = style === 'flint' ? 'brick' : style;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], f = face(a, b), l = f.l;
      const bays = Math.max(1, Math.round(l / BAY)), bw = l / bays, dk = i === front ? (bays >> 1) : -1;
      f.flat(farm ? style : 'brick', 0, l, base, floor, 0, farm ? col : soot); // plinth
      for (let s = 0; s < storeys; s++) {
        const y0 = floor + s * sh, y1 = y0 + sh;
        let from = 0; // start of the uncut stretch of this storey
        for (let k = 0; k < bays; k++) {
          const m = (k + .5) * bw, isDoor = s === 0 && k === dk && l >= 1.8;
          let h0, h1, half;
          if (isDoor) { half = farm ? 1.25 : .5; h0 = y0; h1 = y0 + (farm ? 2.3 : 2.1); }
          else {
            if (l < 1.8 || bw < 1.5 || (farm && R() < .85) || (i !== front && R() < .5)) continue;
            half = Math.min(.55, bw / 2 - .35); h0 = y0 + .85; h1 = Math.min(y1 - .22, h0 + (s ? 1.05 : 1.2));
          }
          if (h1 > y1 - .05 || bw / 2 < half + .1) continue;
          if (lite) { cell.pane(f.P, m - half, m + half, h0, h1, f.out); continue; }
          if (m - half > from) f.flat(style, from, m - half, y0, y1, 0, col);
          if (h0 > y0) f.flat(style, m - half, m + half, y0, h0, 0, col);
          f.flat(style, m - half, m + half, h1, y1, 0, col);
          from = m + half;
          if (isDoor) door(f, surround, m, y0, farm, porch, roofName);
          else sash(f, style, m - half, m + half, h0, h1, R() < .55, surround);
        }
        if (l > from) f.flat(style, from, l, y0, y1, 0, col);
      }
    });
    return front;
  }
  function gable(style, o, eaves, rise, roofName) {
    const thatch = roofName === 'thatch', over = thatch ? .55 : OVER, B = cell[roofName], t = TILE[roofName];
    const L = o.L / 2 + over, W = o.W / 2 + over, pitch = rise / (o.W / 2), lo = eaves - over * pitch + 0.06, hi = eaves + rise + 0.06, deep = thatch ? .32 : .09;
    const V = (u, v, y) => { const q = at(o, u, v); return [q[0], y, q[1]]; };
    const len = Math.hypot(W, hi - lo);
    for (const s of [-1, 1]) {
      const hint = [-o.uz * s, 0, o.ux * s];
      B.quad(V(-L, s * W, lo), V(L, s * W, lo), V(L, 0, hi), V(-L, 0, hi), [-L / t, 0], [L / t, 0], [L / t, len / t], [-L / t, len / t], UP, roofCol);
      // eaves edge and barge boards give the roof thickness
      B.quad(V(-L, s * W, lo - deep), V(L, s * W, lo - deep), V(L, s * W, lo), V(-L, s * W, lo), [0, 0], [L, 0], [L, deep], [0, deep], hint, roofCol);
      for (const e of [-1, 1]) cell[thatch ? 'thatch' : 'trim'].quad(V(e * L, s * W, lo - deep), V(e * L, 0, hi - deep), V(e * L, 0, hi), V(e * L, s * W, lo), [0, 0], [len / t, 0], [len / t, deep], [0, deep], [e * o.ux, 0, e * o.uz], thatch ? roofCol : trim);
      if (!thatch) { // gutter and downpipes
        const g = { ...o }, [x, z] = at(o, 0, s * (W + .04));
        g.x = x; g.z = z;
        box('trim', g, L * 2, .12, lo - .13, lo - .02, dark);
        const [px, pz] = at(o, s * (o.L / 2 - .15), s * (o.W / 2 + .07));
        box('trim', { ...o, x: px, z: pz }, .09, .09, eaves - 4.6, lo - .1, dark, false);
      }
    }
    for (const e of [-1, 1]) { // ridge
      const a = V(-L, e * .18, hi - .09), b = V(L, e * .18, hi - .09);
      B.quad(a, b, V(L, 0, hi + (thatch ? .18 : .09)), V(-L, 0, hi + (thatch ? .18 : .09)), [0, 0], [L, 0], [L, .1], [0, .1], UP, thatch ? trim.clone().setRGB(.55, .5, .45) : pot);
    }
    for (const s of [-1, 1]) {
      const u = s * o.L / 2, w = TILE[style];
      cell[style].tri(V(u, -o.W / 2, eaves), V(u, o.W / 2, eaves), V(u, 0, eaves + rise), [0, eaves / w], [o.W / w, eaves / w], [o.W / 2 / w, (eaves + rise) / w],
        [s * o.ux, 0, s * o.uz], col);
    }
  }
  function flatRoof(p, eaves, rise, short) {
    const d = Math.min(1.4, short * 0.2), q = d > 0.4 ? inset(p, d) : null;
    const top = q || p, y = q ? eaves + Math.min(rise, d) : eaves, B = cell.tiles, t = TILE.tiles;
    if (q) p.forEach((a, i) => {
      const j = (i + 1) % p.length, b = p[j], o = outward(a, b), l = Math.hypot(b[0] - a[0], b[1] - a[1]) / t;
      B.quad([a[0], eaves, a[1]], [b[0], eaves, b[1]], [q[j][0], y, q[j][1]], [q[i][0], y, q[i][1]], [0, 0], [l, 0], [l, 2 / t], [0, 2 / t], [o[0], 1, o[2]], roofCol);
    });
    for (const f of THREE.ShapeUtils.triangulateShape(top.map(v => new THREE.Vector2(v[0], v[1])), [])) {
      const [a, b, c] = f.map(i => top[i]);
      B.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [a[0] / t, a[1] / t], [b[0] / t, b[1] / t], [c[0] / t, c[1] / t], UP, roofCol);
    }
  }
  function pyramid(o, size, y, h) {
    const q = rect(o, size + 0.5, size + 0.5), tip = [o.x, y + h, o.z], t = TILE.tiles;
    q.forEach((a, i) => {
      const b = q[(i + 1) % 4], n = outward(a, b);
      cell.tiles.tri([a[0], y, a[1]], [b[0], y, b[1]], tip, [0, 0], [size / t, 0], [size / 2 / t, h / t], [n[0], 0.5, n[2]], roofCol);
    });
  }
  function chimney(c, y0, y1) {
    box('brick', c, .6, 1, y0, y1, white);
    box('brick', c, .72, 1.12, y1, y1 + .14, soot);
    for (const v of [-.25, .25]) {
      const [x, z] = at(c, 0, v), ring = [0, 1, 2, 3, 4, 5].map(i => [Math.cos(i * 1.047), Math.sin(i * 1.047)]);
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % 6];
        cell.trim.quad([x + a[0] * .14, y1 + .14, z + a[1] * .14], [x + b[0] * .14, y1 + .14, z + b[1] * .14], [x + b[0] * .1, y1 + .6, z + b[1] * .1], [x + a[0] * .1, y1 + .6, z + a[1] * .1],
          [0, 0], [1, 0], [1, 1], [0, 1], [a[0] + b[0], 0, a[1] + b[1]], pot);
      });
    }
  }

  function build(p, kind, height, seed, scan = null) { // scan: laser-measured {eaves, ridge}
    const R = rng(seed), o = obb(p), A = Math.abs(area2(p)) / 2;
    use(o.x, o.z);
    let lo = 1e9, hi = -1e9;
    for (const v of p) { const h = world.heightAt(v[0], v[1]); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const base = lo - 0.5, farm = FARM.has(kind), church = kind === 'church';
    const style = church ? 'flint' : kind === 'school' || kind === 'chimney' ? 'brick' : farm ? 'board' : ((r => r < 0.5 ? 'brick' : r < 0.76 ? 'flint' : r < .93 ? 'render' : 'board')(R()));
    const shade = 0.9 + R() * 0.1;
    col.setRGB(shade, shade, shade);
    if (style === 'board') farm && R() < .65 ? col.setHex(pick(R, [0x3a322c, 0x4a3b2e, 0x2c2a29])) : col.setHex(pick(R, [0xf0ece0, 0xd9d6c8, 0x6a5646]));
    roofCol.setHex(church ? ROOFS[3] : ROOFS[(R() * ROOFS.length) | 0]);
    trim.setHex(R() < .75 ? 0xf1eee2 : pick(R, [0xc9d3c0, 0xe8dcb8, 0xb9c6cf]));
    doorCol.setHex(farm ? 0x5a4636 : pick(R, [0x2f5d50, 0x7a2b2b, 0x2c3e66, 0x2b2b2b, 0x8a6a45]));
    if (kind === 'chimney') {
      const s = Math.max(1.2, Math.min(o.W, 3));
      box('brick', o, s, s, base, hi + Math.min(height, 20), col);
      collide(rect(o, s, s));
      return { o, p: rect(o, s, s), front: 0, eaves: hi + height, base, hi };
    }
    let eh = church ? 5 : farm ? (A < 45 ? 2.5 : 3.4) : A < 35 ? 2.8 : height > 6.5 ? 6 : 4.8 + R() * 0.5;
    if (scan?.eaves) eh = clamp(scan.eaves, 2.1, church ? 9 : 12);
    const eaves = hi + eh;
    const gabled = o.W > 1.5 && A / o.A > 0.82 && o.W < 16;
    const thatched = gabled && !farm && !church && kind !== 'school' && style !== 'board' && A < 120 && o.W < 8 && R() < .22;
    const roofName = thatched ? 'thatch' : 'tiles';
    if (thatched) roofCol.setRGB(shade, shade, shade);
    const q = gabled ? rect(o) : p;
    const porch = !farm && !church && A > 30 && R() < .7;
    const front = walling(style, q, base, hi, eaves, R, farm, porch, roofName);
    if (style === 'flint') quoins(q, hi, eaves);
    if (gabled) {
      const rise = scan?.ridge ? clamp(scan.ridge - eh, o.W * .16, o.W * .62) : Math.min(o.W / 2 * (church ? 1.2 : thatched ? 1.1 : TAN), church ? 5 : 3.8);
      gable(style, o, eaves, rise, roofName);
      if (!farm && !church && o.L > 4) {
        for (const s of R() < 0.45 ? [-1, 1] : [R() < 0.5 ? -1 : 1]) {
          const [x, z] = at(o, s * (o.L / 2 - 0.55), 0);
          chimney({ ...o, x, z }, eaves + rise * 0.4, eaves + rise + .9);
        }
      }
    } else flatRoof(p, eaves, o.W * 0.3, o.W);
    if (church) {
      const size = clamp(o.W * 0.6, 2.5, 4.8), s = o.ux > 0 ? -1 : 1; // west end
      const [x, z] = at(o, s * (o.L / 2 - size / 2 + 0.3), 0), t = { ...o, x, z }, top = hi + Math.max(11, eh + 6);
      box('flint', t, size, size, base, top, col);
      quoins(rect(t, size, size), hi, top);
      for (let i = 0, fr = rect(t, size + 0.04, size + 0.04); i < 4; i++) {
        const f = face(fr[i], fr[(i + 1) % 4]), m = f.l / 2;
        cell.glass.quad(f.P(m - .5, top - 2.6), f.P(m + .5, top - 2.6), f.P(m + .5, top - .8), f.P(m - .5, top - .8), [.51, 0], [.99, 0], [.99, 1], [.51, 1], f.out, white);
        for (const sx of [m - .62, m - .06, m + .5]) f.flat('trim', sx, sx + .12, top - 2.7, top - .7, .03, sill);
        f.ledge('detail', m - .75, m + .75, top - .7, top - .45, .08, white);
      }
      roofCol.setHex(ROOFS[4]);
      pyramid(t, size, top, size * 0.9);
      collide(rect(t, size, size));
    }
    collide(q);
    return { o, p: q, front, eaves, base, hi, home: !farm && !church && kind !== 'school' };
  }

  /* ---- mapped buildings ---- */
  const mapped = [], specFor = createVillage(world), detailed = [], marks = new Map(), part = new Set();
  for (const m of LANDMARKS) { const [a, ...rest] = m.ids.filter(id => world.buildings.some(b => b.id === id)); if (a === undefined) continue; marks.set(a, m); rest.forEach(id => part.add(id)); }
  const HR = rng(77), kit = { THREE, world, use, face, collide, TILE, R: HR, extra: new THREE.Group() };
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  /** a painted sign board */
  kit.plate = (g, pos, out, both) => {
    const cv = document.createElement('canvas'), W = cv.width = 256, H = cv.height = Math.round(256 * g.h / g.w), c = cv.getContext('2d'), words = g.text.split(' '), lines = [];
    const n = Math.max(1, Math.min(words.length, Math.round(Math.sqrt(g.text.length * H / W / 1.7)))), per = g.text.length / n;
    for (const w of words) lines.length && (lines[lines.length - 1] + ' ' + w).length <= per + 2 ? lines[lines.length - 1] += ' ' + w : lines.push(w);
    c.fillStyle = hex(g.bg); c.fillRect(0, 0, W, H); c.strokeStyle = c.fillStyle = hex(g.fg); c.lineWidth = 5; c.strokeRect(7, 7, W - 14, H - 14); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `bold ${Math.min(54, H * .72 / lines.length)}px Georgia,serif`; lines.forEach((t, i) => c.fillText(t, W / 2, H / 2 + (i - (lines.length - 1) / 2) * H * .8 / lines.length, W - 34));
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    for (const s of both ? [1, -1] : [1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(g.w, g.h), new THREE.MeshStandardMaterial({ map: t, roughness: .6 })); m.position.set(pos[0] - (s < 0 ? out[0] * .14 : 0), pos[1], pos[2] - (s < 0 ? out[2] * .14 : 0)); m.rotation.y = Math.atan2(out[0] * s, out[2] * s); kit.extra.add(m); }
  };
  for (const b of world.buildings) {
    const mid = b.poly.slice(0, -1).reduce((s, q, i, a) => [s[0] + q[0] / a.length, s[1] + q[1] / a.length], [0, 0]), special = houseFor(mid[0], mid[1]) || marks.get(b.id) || specFor(b);
    if (part.has(b.id)) continue; // drawn with its landmark
    if (special) {
      kit.R = special.seed || HR; if (special.extras) detailed.push({ h: special, b });
      const { p, floor } = buildHouse(special, kit), q = ring(p);
      lite = true; buildHouse(special, { ...kit, lite }); lite = false;
      const front = q.reduce((m, a, i) => { const o = outward(a, q[(i + 1) % 4]), d = o[0] * special.v[0] + o[2] * special.v[1]; return d > m[1] ? [i, d] : m; }, [0, -2])[0];
      mapped.push({ o: obb(q), p: q, front, signed: !!(special.sign || special.post), eaves: floor + 5, base: floor - .5, hi: floor, home: false, b });
      continue;
    }
    const p = ring(b.poly);
    if (p.length < 3 || Math.abs(area2(p)) < 4) continue;
    lite = true; build(p, b.kind, b.height || 5.5, b.id || mapped.length + 1, b); lite = false;
    const info = build(p, b.kind, b.height || 5.5, b.id || mapped.length + 1, b);
    info.b = b;
    mapped.push(info);
  }

  layDrives(world, kit, detailed);
  const close = buildClose(kit), bounds = buildBoundaries(kit, world.looks?.edges || [], world.looks?.misc || []);
  colliders.push(...bounds.colliders);

  /* ---- procedural cottages where the map has a residential area but no buildings ---- */
  const homes = world.buildings.some(b => b.source) ? [] : (world.areas || []).filter(a => a.kind === 'residential').filter(a => !mapped.some(m => pointInPoly(m.o.x, m.o.z, a.poly)));
  const taken = mapped.map(m => ({ x: m.o.x, z: m.o.z, r: Math.hypot(m.o.L, m.o.W) / 2 }));
  const R = rng(4711), cands = [];
  for (const road of world.roads) {
    if (FOOT.has(road.kind)) continue;
    let carry = 6;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1], b = road.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!l) continue;
      const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      for (; carry < l; carry += 7) for (const side of [-1, 1]) for (const extra of [8, 16, 28]) {
        const L = 7 + R() * 3, W = 5 + R() * 1.5, off = road.width / 2 + W / 2 + extra + R() * 1.5;
        const x = a[0] + ux * carry - uz * off * side, z = a[1] + uz * carry + ux * off * side;
        if (homes.some(h => pointInPoly(x, z, h.poly))) cands.push({ x, z, ux, uz, L, W, k: R() + extra * 0.02 });
      }
      carry -= l;
    }
  }
  cands.sort((a, b) => a.k - b.k);
  let procedural = 0;
  const cottages = [];
  for (const c of cands) {
    if (procedural >= 120) break;
    const r = Math.hypot(c.L, c.W) / 2;
    if (taken.some(t => Math.hypot(t.x - c.x, t.z - c.z) < t.r + r + 1.5)) continue;
    const q = rect(c);
    const clear = q.every((a, i) => {
      const b = q[(i + 1) % 4];
      for (let k = 0; k < 8; k++) if (all.at(a[0] + (b[0] - a[0]) * k / 8, a[1] + (b[1] - a[1]) * k / 8) < 7.05) return false;
      return true;
    });
    if (!clear || all.at(c.x, c.z) < 7 || !open(c.x, c.z, r + .5)) continue;
    taken.push({ x: c.x, z: c.z, r });
    const made = build(q, 'house', 5.5, 90001 + procedural++);
    made.b = {};
    cottages.push(made);
  }

  /* ---- garden walls and picket fences in front of houses, where there is room ---- */
  const footprints = [...mapped, ...cottages].map(m => m.p);
  const inside = (x, z) => footprints.some(p => Math.abs(p[0][0] - x) < 60 && Math.abs(p[0][1] - z) < 60 && pointInPoly(x, z, p));
  const G = rng(808);
  for (const h of [...mapped, ...cottages]) {
    if (!h.home || G() < .4) continue;
    const a = h.p[h.front], b = h.p[(h.front + 1) % h.p.length], out = outward(a, b), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 3) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, D = 2.6 + G() * 1.6, from = -1 - G(), to = l + 1 + G();
    const spot = s => [a[0] + ux * s + out[0] * D, a[1] + uz * s + out[2] * D];
    const room = s => { const [x, z] = spot(s); return drive.at(x, z) > 1.1 && open(x, z, .4) && !inside(x, z); };
    use(h.o.x, h.o.z);
    const kind = G(), rail = G() < .8 ? 0xefece0 : 0x8a6a48;
    for (let s = from; s < to - .3; s += 1.4) {
      const e = Math.min(to, s + 1.4), m = (s + e) / 2;
      if (Math.abs(m - l / 2) < 1 || !room(s) || !room(m) || !room(e)) continue; // gateway, or no space
      const [x, z] = spot(m), y = world.heightAt(x, z), o = { x, z, ux, uz };
      if (kind < .55) {
        box(kind < .3 ? 'brick' : 'flint', o, e - s, .24, y - .35, y + .85, white, false);
        box('detail', o, e - s, .32, y + .85, y + .97, soot);
      } else {
        trim.setHex(rail);
        for (const v of [.3, .72]) box('trim', o, e - s, .04, y + v, y + v + .07, trim, false);
        const f = face(spot(s), spot(e));
        for (let k = .12; k < f.l; k += .32) {
          const [px, pz] = f.at2(k, .045), py = world.heightAt(px, pz);
          cell.trim.quad(f.P(k - .05, py, .045), f.P(k + .05, py, .045), f.P(k + .05, py + .95, .045), f.P(k - .05, py + .95, .045), [0, 0], [1, 0], [1, 1], [0, 1], f.out, trim);
        }
      }
      for (const k of [s + .35, e - .35]) { const [px, pz] = spot(k), d = drive.at(px, pz); if (d <= 25) collider(px, pz, Math.min(.3, d - .8)); }
    }
  }

  /* ---- signs ---- */
  const nearest = p => mapped.reduce((m, i) => { const d = Math.hypot(i.o.x - p[0], i.o.z - p[1]); return !m || d < m.d ? { i, d } : m; }, null)?.i;
  const signs = new Map();
  for (const poi of world.pois || []) if (poi.kind === 'pub' || poi.kind === 'school') {
    const i = nearest(poi.p);
    if (i && !i.signed && Math.hypot(i.o.x - poi.p[0], i.o.z - poi.p[1]) < 80) signs.set(i, { name: poi.name || i.b.name, pub: poi.kind === 'pub' });
  }
  for (const i of mapped) {
    if (!i.signed && !signs.has(i) && /\b(inn|arms)\b|the horns|royal oak/i.test(i.b.name || '')) signs.set(i, { name: i.b.name, pub: true });
  }
  const atlas = document.createElement('canvas'); atlas.width = atlas.height = 1024;
  const g = atlas.getContext('2d');
  [...signs].slice(0, 8).forEach(([i, s], n) => {
    const y = n * 128;
    g.fillStyle = s.pub ? '#1f4034' : '#1d3567'; g.fillRect(0, y, 512, 128);
    g.strokeStyle = '#e8c76a'; g.lineWidth = 8; g.strokeRect(8, y + 8, 496, 112);
    g.fillStyle = '#f7ecc8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = String(s.name).split(' '), cut = words.length > 3 ? Math.ceil(words.length / 2) : 0;
    const lines = cut ? [words.slice(0, cut).join(' '), words.slice(cut).join(' ')] : [String(s.name)];
    g.font = `bold ${cut ? 42 : 56}px Georgia, serif`;
    lines.forEach((t, k) => g.fillText(t, 256, y + 64 + (k - (lines.length - 1) / 2) * 48, 470));
    const v0 = 1 - (y + 128) / 1024, v1 = 1 - y / 1024;
    const face = (a, b, y0, y1, out) => sign.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]],
      [0, v0], [0.5, v0], [0.5, v1], [0, v1], out, white);
    const a = i.p[i.front], b = i.p[(i.front + 1) % i.p.length], out = outward(a, b);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    // `right` = reading direction for someone facing the wall
    const right = [-out[2], out[0]];
    const rx = right[0] * ux + right[1] * uz < 0 ? -ux : ux, rz = right[0] * ux + right[1] * uz < 0 ? -uz : uz;
    const P = (along, away) => [(a[0] + b[0]) / 2 + rx * along + out[0] * away, (a[1] + b[1]) / 2 + rz * along + out[2] * away];
    const top = i.hi + 3.4;
    if (s.pub) {
      // hanging sign perpendicular to the wall beside the door, readable from both ways along the road
      const along = Math.min(l / 2 - 0.3, 1.8), x = out[0], z = out[2];
      for (const side of [1, -1]) {
        const at0 = P(along + side * 0.04, side > 0 ? 1.6 : 0.2), at1 = P(along + side * 0.04, side > 0 ? 0.2 : 1.6);
        face(at0, at1, top - 0.85, top - 0.1, [rx * side, 0, rz * side]);
      }
      const [cx, cz] = P(along, 0.85);
      use(i.o.x, i.o.z);
      box('trim', { x: cx, z: cz, ux: x, uz: z }, 1.7, 0.08, top, top + 0.1, dark);
    } else {
      const w = Math.min(l / 2, 2.6);
      face(P(-w, 0.08), P(w, 0.08), top - 0.35, top + w / 2 - 0.35, out);
    }
  });

  /* ---- assemble: one mesh per material per chunk; fine joinery drops out with distance ---- */
  const group = new THREE.Group(); group.name = 'buildings'; group.userData.slid = slid; group.add(close, bounds.group, kit.extra);
  const glass = glassMaterial();
  const mats = {
    brick: material('brick', 11), flint: material('flint', 12, { envMapIntensity: .5 }), stock: material('stock', 17), paving: material('paving', 18, { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 }), gravel: material('gravel', 19, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), stone: material('stone', 20), render: material('render', 13), board: material('board', 14),
    tiles: material('tiles', 15, { side: THREE.DoubleSide }), thatch: material('thatch', 16, { side: THREE.DoubleSide }), glass,
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: 0, side: THREE.DoubleSide }),
  };
  mats.detail = mats.brick;
  const lods = [], plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0, side: THREE.DoubleSide });
  for (const k of new Set([...cells.keys(), ...far.keys()])) {
    const c = cells.get(k) || far.get(k), x = (c.i + .5) * CHUNK, z = (c.j + .5) * CHUNK, lod = new THREE.LOD(), near = new THREE.Group(), y = world.heightAt(x, z);
    lod.position.set(x, y, z); near.position.set(-x, -y, -z);
    for (const [name, mat] of Object.entries(mats)) {
      if (!cells.get(k)?.[name]?.p.length) continue;
      const mesh = c[name].mesh(mat); mesh.name = name;
      if (name === 'trim' || name === 'detail') mesh.castShadow = false;
      near.add(mesh);
    }
    const B = far.get(k)?.all, away = B?.p.length ? B.mesh(plain) : new THREE.Object3D();
    away.name = 'far'; away.castShadow = false; away.position.copy(near.position); away.updateMatrix();
    lod.addLevel(near, 0, .04); lod.addLevel(away, DETAIL, .04); lods.push(lod);
    group.add(lod);
  }
  if (sign.p.length) {
    const t = new THREE.CanvasTexture(atlas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const mesh = sign.mesh(new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: .5 })); mesh.name = 'sign';
    group.add(mesh);
  }
  const setNight = on => { glass.emissiveIntensity = on ? 1.3 : 0; };

  /** quality tier from quality.js: how far off houses keep their full detail */
  const setQuality = q => { for (const l of lods) l.levels[1].distance = DETAIL * (q.lod ?? 1); };

  return { group, colliders, setNight, setQuality, procedural };
}
