// Paints every procedural texture as plain pixels: no three.js and no DOM, so it can run in a worker (see painting.js).
import { rng } from './rng.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* ---------- walls and roofs: colour, normal and roughness painted from a height field ---------- */
const pick = (R, a) => a[(R() * a.length) | 0];
const SIZE = 512;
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
/** fn(x, y, out) sets out = [r, g, b, height 0..1, roughness 0..1]; row 0 is the bottom. `skip` 2 paints every other pixel each way */
function surface(fn, strength, skip) {
  const N = SIZE / skip; strength /= skip;
  const col = new Uint8Array(N * N * 4), nor = new Uint8Array(N * N * 4), rou = new Uint8Array(N * N * 4), H = new Float32Array(N * N), o = [0, 0, 0, 0, 0];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    fn(x * skip, y * skip, o);
    const k = y * N + x, q = k * 4;
    col[q] = Math.min(255, o[0]); col[q + 1] = Math.min(255, o[1]); col[q + 2] = Math.min(255, o[2]); col[q + 3] = 255;
    H[k] = o[3];
    rou[q] = rou[q + 1] = rou[q + 2] = o[4] * 255; rou[q + 3] = 255;
  }
  const M = N - 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const nx = (H[y * N + ((x - 1) & M)] - H[y * N + ((x + 1) & M)]) * strength, ny = (H[((y - 1) & M) * N + x] - H[((y + 1) & M) * N + x]) * strength;
    const l = Math.hypot(nx, ny, 1), q = (y * N + x) * 4;
    nor[q] = 127.5 + nx / l * 127.5; nor[q + 1] = 127.5 + ny / l * 127.5; nor[q + 2] = 127.5 + 127.5 / l; nor[q + 3] = 255;
  }
  return { size: N, map: col, normalMap: nor, roughnessMap: rou };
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
/** one building material as {size, map, normalMap, roughnessMap} */
export function wall(name, seed, skip = 1) {
  const [fn, strength] = PAINTERS[name](rng(seed));
  return surface(fn, strength, skip);
}

// ---------- foliage atlas (painted in memory, coverage-preserving mipmaps) ----------
const ATLAS = 1024, CELL = 256, CUT = 0.45; // CUT: the alpha test in nature.js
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
export const foliage = () => mipChain(paintAtlas());

/* ---------- ground: each texture is {data, w, h, srgb?, nearest?} ---------- */
// muted, late-summer English palette (sRGB)
const AREA_COL = { farmland: 0x9a8f5c, meadow: 0x72813f, grass: 0x647c3a, grassland: 0x7f8248, wood: 0x46502e, forest: 0x3d4829,
  scrub: 0x5c6838, residential: 0x6b7b40, school: 0x6d8140, farmyard: 0x84745a, parking: 0x77746b, bicycle_parking: 0x77746b,
  commercial: 0x858178, quarry: 0xa2977f, brownfield: 0x7e6e52, grave_yard: 0x586c3c, recreation_ground: 0x647f3a };
const GRASS = 0x6b7a3c;
// farmland: [colour, row type]  1 ploughed, 2 young crop in drills, 3 stubble, 0 ley/pasture
const FIELDS = [[0x7a5f43, 1], [0x6f5840, 1], [0x7c8444, 2], [0xa89656, 2], [0xb3a06a, 3], [0xa89868, 3], [0x71803e, 0], [0x8a8a4a, 0]];

/** tileable fractal value noise, stretched to 0..1 */
function fbm(N, cells, octaves, r) {
  const out = new Float32Array(N * N);
  for (let o = 0, amp = 1; o < octaves; o++, amp *= .55) {
    const c = cells << o, g = new Float32Array(c * c);
    for (let i = 0; i < c * c; i++) g[i] = r() * amp;
    const i0 = new Int32Array(N), i1 = new Int32Array(N), f = new Float32Array(N);
    for (let x = 0; x < N; x++) { const u = x * c / N, k = u | 0, t = u - k; i0[x] = k; i1[x] = (k + 1) % c; f[x] = t * t * (3 - 2 * t); }
    for (let y = 0; y < N; y++) {
      const a = i0[y] * c, b = i1[y] * c, fy = f[y];
      for (let x = 0; x < N; x++) {
        const p = i0[x], q = i1[x], fx = f[x], top = g[a + p] + (g[a + q] - g[a + p]) * fx, bot = g[b + p] + (g[b + q] - g[b + p]) * fx;
        out[y * N + x] += top + (bot - top) * fy;
      }
    }
  }
  let lo = 1e9, hi = -1e9;
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
  return out;
}

/** four independent noise channels */
function noiseTex(r) {
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let c = 0; c < 4; c++) { const f = fbm(N, c === 3 ? 32 : 8, c === 3 ? 3 : 5, r); for (let i = 0; i < N * N; i++) d[i * 4 + c] = f[i] * 255; }
  return { data: d, w: N, h: N };
}

/** visit the pixels of a wrapped, slightly irregular disc; q = 0 at centre, 1 at rim */
function disc(N, cx, cy, rad, squash, fn) {
  const R = Math.ceil(rad);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const q = (x * x + y * y * squash) / (rad * rad);
    if (q <= 1) fn((((cy + y) | 0) + N) % N * N + (((cx + x) | 0) + N) % N, q);
  }
}

function normalTex(h, N, strength) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const gx = (h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N]) * strength, gy = (h[(y + 1) % N * N + x] - h[(y + N - 1) % N * N + x]) * strength;
    const l = 127 / Math.sqrt(gx * gx + gy * gy + 1);
    d[i * 4] = 128 - gx * l; d[i * 4 + 1] = 128 - gy * l; d[i * 4 + 2] = 128 + l; d[i * 4 + 3] = 255;
  }
  return { data: d, w: N, h: N };
}

/** a bed of stones: {map, normalMap, roughnessMap} covering about 4 m */
function stoneSet(r, o) {
  const N = 512, col = new Float32Array(N * N * 3), h = new Float32Array(N * N), rough = new Float32Array(N * N);
  const grain = fbm(N, 128, 2, r), blot = fbm(N, 6, 3, r);
  for (let i = 0; i < N * N; i++) {
    const v = (grain[i] - .5) * 30 + (blot[i] - .5) * 14;
    for (let c = 0; c < 3; c++) col[i * 3 + c] = o.base[c] + v;
    h[i] = grain[i] * .25; rough[i] = .93;
  }
  for (let s = 0; s < o.count; s++) {
    const k = r(), rad = o.min + (o.max - o.min) * k * k * k, tone = o.tones[r() * o.tones.length | 0], sh = (r() - .5) * o.vary, top = .4 + r() * .6, sm = .7 + r() * .22;
    disc(N, r() * N, r() * N, rad, .6 + r(), (i, q) => {
      const hh = top * (1 - q * q * .7);
      if (hh < h[i]) return;
      h[i] = hh; rough[i] = sm;
      const e = 1 - q * .18;
      for (let c = 0; c < 3; c++) col[i * 3 + c] = (tone[c] + sh) * e;
    });
  }
  const map = new Uint8Array(N * N * 4), rm = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    for (let c = 0; c < 3; c++) map[i * 4 + c] = clamp(col[i * 3 + c], 0, 255);
    map[i * 4 + 3] = 255;
    rm[i * 4] = rm[i * 4 + 1] = rm[i * 4 + 2] = rough[i] * 255; rm[i * 4 + 3] = 255;
  }
  return { map: { data: map, w: N, h: N, srgb: true }, normalMap: normalTex(h, N, o.bump), roughnessMap: { data: rm, w: N, h: N } };
}

/** road repairs over 32 m: R patch tone (128 = none), G tar seams, B cracks */
function wearTex(r) {
  const N = 512, d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { d[i * 4] = 128; d[i * 4 + 3] = 255; }
  const put = (x, y, c, v) => { d[((((y | 0) % N) + N) % N * N + (((x | 0) % N) + N) % N) * 4 + c] = v; };
  /** wandering line */
  const walk = (x, y, a, len, c, v, wide, jitter, branch) => {
    for (let k = 0; k < len; k++) {
      a += (r() - .5) * jitter; x += Math.cos(a); y += Math.sin(a);
      for (let w = 0; w < wide; w++) put(x + w * Math.sin(a), y - w * Math.cos(a), c, v);
      if (branch && r() < .025) walk(x, y, a + (r() < .5 ? 1.2 : -1.2), len * .25, c, v * .8, 1, jitter, false);
    }
  };
  for (let n = 0; n < 9; n++) {
    const x = r() * N | 0, y = r() * N | 0, w = 14 + r() * 50 | 0, h = 20 + r() * 90 | 0, tone = r() < .6 ? 70 + r() * 35 : 150 + r() * 30;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, 0, tone);
    for (let i = 0; i <= w; i++) { put(x + i, y, 1, 230); put(x + i, y + h, 1, 230); }
    for (let j = 0; j <= h; j++) { put(x, y + j, 1, 230); put(x + w, y + j, 1, 230); }
  }
  for (let n = 0; n < 9; n++) walk(r() * N, r() * N, r() * 6.3, 60 + r() * 220, 1, 255, 2, .25, false);
  for (let n = 0; n < 26; n++) walk(r() * N, r() * N, r() * 6.3, 30 + r() * 120, 2, 255, 1, .9, true);
  for (let n = 0; n < 7; n++) { const x = r() * N, y = r() * N; for (let k = 0; k < 22; k++) walk(x + r() * 30, y + r() * 30, r() * 6.3, 8 + r() * 12, 2, 200, 1, 1.2, false); } // crazing
  return { data: d, w: N, h: N };
}

/** ground cover detail, about 4 m: R grass blades, G leaf litter, B soil clods */
function coverTex(r) {
  const N = 512, d = new Uint8Array(N * N * 4), h = new Float32Array(N * N);
  const tuft = fbm(N, 24, 3, r), clod = fbm(N, 40, 3, r);
  for (let i = 0; i < N * N; i++) { d[i * 4] = 70 + tuft[i] * 70; d[i * 4 + 1] = 90; d[i * 4 + 2] = clod[i] * 255; d[i * 4 + 3] = 255; h[i] = tuft[i] * .6 + clod[i] * .25; }
  for (let n = 0; n < 9000; n++) { // blades
    let x = r() * N, y = r() * N;
    const a = r() * 6.3, dx = Math.cos(a), dy = Math.sin(a), len = 5 + r() * 11, v = 80 + r() * 175;
    for (let k = 0; k < len; k++, x += dx, y += dy) {
      const i = (((y | 0) + N) % N) * N + (((x | 0) + N) % N);
      d[i * 4] = v * (.7 + .3 * k / len); h[i] += .18;
    }
  }
  for (let n = 0; n < 2600; n++) { const v = 30 + r() * 225; disc(N, r() * N, r() * N, 2 + r() * 5, 1 + r() * 3, (i, q) => { d[i * 4 + 1] = v * (1 - q * .35); }); }
  return { map: { data: d, w: N, h: N }, normalMap: normalTex(h, N, 1.6) };
}

/** land colour + woodland weight, and field row direction/type, rasterised over the map */
export function landMaps(b, all) {
  const W = 1024, H = 768, sx = (b.x1 - b.x0) / W, sz = (b.z1 - b.z0) / H, r = rng(7);
  const land = new Uint8Array(W * H * 4), field = new Uint8Array(W * H * 4);
  const rgb = hex => [16, 8, 0].map(s => (hex >> s & 255) / 255 * 255); // raw sRGB bytes
  const base = rgb(GRASS);
  for (let i = 0; i < W * H; i++) { land[i * 4] = base[0]; land[i * 4 + 1] = base[1]; land[i * 4 + 2] = base[2]; field[i * 4 + 3] = 255; }
  const areas = all.filter(a => AREA_COL[a.kind] !== undefined).map(a => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, long = 0, angle = 0;
    for (let i = 0; i < a.poly.length; i++) {
      const [x, z] = a.poly[i];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      if (i) { const dx = x - a.poly[i - 1][0], dz = z - a.poly[i - 1][1], l = Math.hypot(dx, dz); if (l > long) { long = l; angle = Math.atan2(dz, dx); } }
    }
    return { a, z0, z1, angle, size: (x1 - x0) * (z1 - z0) };
  }).sort((p, q) => q.size - p.size);
  const xs = [];
  for (const { a, z0, z1, angle } of areas) {
    const wood = a.kind === 'wood' || a.kind === 'forest' ? 255 : a.kind === 'scrub' ? 110 : 0;
    let hex = AREA_COL[a.kind], type = 0;
    if (a.kind === 'farmland') [hex, type] = FIELDS[r() * FIELDS.length | 0];
    const col = rgb(hex), shade = .93 + r() * .14, P = a.poly;
    // rows run along the longest side: store the direction across them
    const across = ((angle + Math.PI / 2) % Math.PI + Math.PI) % Math.PI / Math.PI * 255;
    for (let j = Math.max(0, Math.ceil((z0 - b.z0) / sz - .5)); j < H; j++) {
      const z = b.z0 + (j + .5) * sz;
      if (z > z1) break;
      xs.length = 0;
      for (let i = 0, k = P.length - 1; i < P.length; k = i++) if ((P[i][1] > z) !== (P[k][1] > z)) xs.push(P[i][0] + (P[k][0] - P[i][0]) * (z - P[i][1]) / (P[k][1] - P[i][1]));
      xs.sort((p, q) => p - q);
      for (let s = 0; s + 1 < xs.length; s += 2) {
        const e = Math.min(W - 1, Math.floor((xs[s + 1] - b.x0) / sx - .5));
        for (let i = Math.max(0, Math.ceil((xs[s] - b.x0) / sx - .5)); i <= e; i++) {
          const k = (j * W + i) * 4;
          land[k] = col[0] * shade; land[k + 1] = col[1] * shade; land[k + 2] = col[2] * shade; land[k + 3] = wood;
          field[k] = across; field[k + 1] = type * 80;
        }
      }
    }
  }
  // headland: no rows right at a field edge
  const kind = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) kind[i] = field[i * 4 + 1];
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const k = j * W + i, v = kind[k];
    if (v && (kind[k - 1] !== v || kind[k + 1] !== v || kind[k - W] !== v || kind[k + W] !== v)) field[k * 4 + 1] = 0;
  }
  // soften the joins between land uses (separable 1-2-1)
  const tmp = new Uint8Array(land.length);
  for (const [from, to, step] of [[land, tmp, 4], [tmp, land, W * 4]]) {
    const n = from.length;
    for (let i = 0; i < n; i++) to[i] = (from[i < step ? i : i - step] + 2 * from[i] + from[i + step < n ? i + step : i] + 2) >> 2;
  }
  return { land: { data: land, w: W, h: H, srgb: true }, field: { data: field, w: W, h: H, nearest: true } };
}


/** everything that lies on the ground, drawn from one random sequence */
export function ground() {
  const r = rng(11), noise = noiseTex(r), wear = wearTex(r), cover = coverTex(r);
  const asphalt = stoneSet(r, { base: [88, 87, 86], count: 16000, min: 1.4, max: 4.6, vary: 30, bump: 2.2,
    tones: [[112, 110, 106], [96, 95, 94], [78, 78, 80], [128, 120, 108], [66, 66, 68], [104, 92, 84], [150, 146, 136]] });
  const gravel = stoneSet(r, { base: [132, 114, 88], count: 7000, min: 2, max: 9, vary: 36, bump: 3.5,
    tones: [[158, 142, 116], [134, 122, 104], [112, 98, 80], [176, 164, 140], [128, 96, 68], [100, 96, 90]] });
  return { noise, wear, cover, asphalt, gravel, water: normalTex(fbm(256, 8, 4, r), 256, 5) };
}
