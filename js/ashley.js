// Ashley Hill Place, Cockpole Green: hand-laid houses, drives, hedges and street furniture.
// Layouts come from the laser scan and Ordnance Survey outlines; materials and openings were matched by eye.
//
// House frame: origin `c`, `v` points at the front, `u` to the right of someone facing the front. Metres.
// wing: {b:[u0,u1,v0,v1], e: eaves, r: ridge, ax: ridge direction 'u'|'v', ends: [neg, pos] of 'gable'|'half'|'hip',
//        low, up, gab: wall materials (ground floor, upper floor, gable), win: [[side f|b|l|r, position, storey, width, lights], ...]}

export const DRIVES = [ // gravel: also added to the road network, so they can be driven
  [[-1467.6, -653.7], [-1463, -662], [-1458.5, -672], [-1457.5, -681]],
  [[-1463, -662], [-1450, -663.5], [-1439.5, -661]],
  [[-1467.6, -653.7], [-1458.5, -655], [-1452.5, -649.5]],
  [[-1480.9, -609.6], [-1470, -611], [-1463, -616]],
  [[-1496.2, -581.8], [-1487.5, -583.5], [-1480, -587.5]],
  [[-1484, -603.5], [-1491.5, -606.5], [-1498.5, -604.5]],
];
export const HEDGES = [ // clipped garden hedges: points, height
  [[[-1500.8, -587], [-1494, -598.5]], 1.9],
  [[[-1482.6, -596.6], [-1490.6, -584.8]], 1.35],
  [[[-1478.6, -598.4], [-1476, -605.4]], 1.35],
  [[[-1474.6, -615.2], [-1468.5, -619.6], [-1463, -625.5], [-1461.6, -632.5], [-1465.6, -644.5]], 1.45],
];
const RAILS = [[-1483.4, -597.2], [-1491.4, -585.3]];
const OLD_WALL = [[-1519, -536.5], [-1512, -556], [-1505.8, -573], [-1502.6, -584]];
const FENCES = [[[-1492.8, -570], [-1497, -556.5], [-1504.6, -537]], [[-1530, -531.5], [-1524.5, -538], [-1520.2, -537]]];

const CIRCLE = [-1471.6, -631, 7.6];
const YARDS = [[-1499, -604.5, 4.6], [-1481, -585.5, 4.6], [-1464, -614.5, 4.2], [-1453, -650, 4.2], [-1457.5, -680, 5], [-1441, -662, 4.2]];
/** true where plants would stand on paving, gravel or against the old wall */
export const onPaving = (x, z) => {
  if (x < -1540 || x > -1410 || z < -720 || z > -500) return false;
  if ([CIRCLE, ...YARDS].some(c => Math.hypot(x - c[0], z - c[1]) < c[2] + 1)) return true;
  for (let i = 1; i < OLD_WALL.length; i++) { const [a, b] = [OLD_WALL[i - 1], OLD_WALL[i]], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 1.3) return true; }
  return false;
};
/** the stretch of a road that ground.js should surface: the close is block-paved and its drives are gravel, both laid here */
export const tarmacOf = w => String(w.id).startsWith('ahp') ? null : w.id === 151627215 ? [[-1503.3, -563.4], ...w.pts.filter(p => p[1] > -563)] : w.pts;
export const isClose = w => w.id === 151627215 || String(w.id).startsWith('ahp');

/** gives the close its drives before the world is built */
export function addDrives(d) {
  if (d.roads.some(r => r.id === 'ahp0') || !d.roads.some(r => r.id === 151627215)) return;
  DRIVES.forEach((pts, i) => d.roads.push({ id: 'ahp' + i, name: 'Ashley Hill Place', kind: 'service', width: 3.4, pts }));
}

const RED = { roof: 0x75483a, hung: 0xa65f48, trim: 0xf4f2ec };
const garage = (c, v, b, ax, wall, side, door, extra = {}) => ({
  c, v, ...RED, ...extra,
  wings: [{ b, e: 2.55, r: 4.9, ax, ends: ['half', 'half'], low: wall, up: wall, gab: wall, garage: [[side, 0, 4.7]] }], garageDoor: door,
});
const HOUSES = [
  { // flint gable, tile-hung sides, dormer over the low wing
    c: [-1463.6, -601.85], v: [-.875, -.4842], ...RED, door: 0x33271f, quoins: true,
    wings: [
      { b: [-4.8, 8.6, -4, 4], e: 4.9, r: 8.5, ax: 'u', ends: ['half', 'half'], low: 'brick', up: 'hung', gab: 'hung',
        win: [['f', -3.4, 1, 1.3, 2], ['f', -.9, 1, 1.3, 2], ['f', -3.3, 0, 1.6, 3], ['f', -.9, 0, 1.2, 2], ['f', 6.3, 1, 1.5, 3], ['f', 6.3, 0, 1.8, 3], ['r', 0, 1, 1.1, 2], ['b', -2, 0, 2.4, 4], ['b', 3, 0, 1.8, 3], ['b', -2, 1, 1.5, 3], ['b', 4, 1, 1.5, 3]] },
      { b: [-9.4, -4.6, -4.2, 4.9], e: 3, r: 8, ax: 'u', ends: ['half', 'gable'], low: 'brick', up: 'brick', gab: 'brick', win: [['f', -7, 0, 2.7, 4], ['l', 2.6, 0, 1, 1]], dormer: [[-7, 1.7]] },
      { b: [-.1 + .2, 4.5, 2, 6.3], e: 4.9, r: 8.1, ax: 'v', ends: ['gable', 'gable'], low: 'flint', up: 'flint', gab: 'flint', band: true, win: [['f', 2.3, 1, 1.9, 4], ['f', 3.5, 0, .9, 1]], doors: [['f', 1.5, 1]] },
    ],
    stacks: [[-9.7, -.6, .9, 1.5, 9.9], [5.2, -.4, 1, .7, 10]],
  },
  garage([-1457.45, -617.5], [-.972, -.2352], [-3.2, 3.2, -3.5, 3.5], 'v', 'flint', 'f', 0x2c211c, { quoins: true }),
  { // yellow stock brick, twin gables, columned porch
    c: [-1471.78, -577.31], v: [-.8188, -.5741], ...RED, roof: 0x84503c, door: 0x1d2947, sashes: true, quoins: true, head: true,
    wings: [
      { b: [-7, 6, -4.4, 3.2], e: 4.9, r: 8.4, ax: 'u', ends: ['gable', 'gable'], low: 'stock', up: 'stock', gab: 'stock',
        win: [['f', -2.6, 1, .75, 2], ['f', -.6, 1, 1.05, 2], ['f', 1.4, 1, .75, 2], ['f', -2.7, 0, .75, 2], ['f', 1.5, 0, .75, 2], ['b', -4, 0, 1.8, 3], ['b', 0, 0, 2.4, 4], ['b', -4, 1, 1.2, 2], ['b', 0, 1, 1.2, 2]], doors: [['f', -.6, 2]] },
      { b: [-8.6, -3.9, -4.6, 5], e: 4.9, r: 7.9, ax: 'v', ends: ['gable', 'gable'], low: 'stock', up: 'stock', gab: 'stock', win: [['f', -7.4, 1, 1, 2], ['f', -5.1, 1, 1, 2], ['f', -7.4, 0, 1, 2], ['f', -5.1, 0, 1, 2], ['l', 1, 0, 1, 2]] },
      { b: [2.6, 8.1, -5.4, 5.2], e: 4.9, r: 8.1, ax: 'v', ends: ['gable', 'gable'], low: 'stock', up: 'stock', gab: 'stock', win: [['f', 3.9, 1, 1, 2], ['f', 6.7, 1, 1.05, 2], ['f', 3.9, 0, 1, 2], ['f', 6.7, 0, 1.05, 2], ['r', 1.5, 0, 1, 2], ['r', 1.5, 1, 1, 2]] },
    ],
    porch: [-3.8, 2.5, 3.2, 1.7, -.6], stacks: [[-8.2, -1, .6, 1.2, 9.3], [2.6, -1.4, .7, 1.1, 9.4]],
  },
  garage([-1487.34, -572.86], [.2169, -.9762], [-3.4, 3.4, -3.3, 3.3], 'v', 'stock', 'f', 0x1f3d78, { quoins: true }),
  { // red brick, half-hipped end with the tall chimney, tile-hung link, eyebrow window over the garage
    c: [-1448.13, -642.18], v: [-.9231, .3846], ...RED, door: 0x3a2a20,
    wings: [
      { b: [.4, 8.9, -1.2, 8.9], e: 4.7, r: 8.9, ax: 'v', ends: ['half', 'half'], low: 'brick', up: 'brick', gab: 'brick', timber: 'l',
        win: [['f', 2.6, 1, .7, 1], ['f', 7, 1, .7, 1], ['l', 5.4, 1, 1.3, 3], ['l', 2.4, 1, 1.1, 2], ['l', 5.4, 0, 1.8, 3], ['r', 2, 0, 2.2, 4], ['r', 6, 0, 1.6, 3], ['r', 2, 1, 1.4, 3], ['r', 6, 1, 1.4, 3]], doors: [['l', 2.3, 1]] },
      { b: [-2.6, 2, -6.6, .4], e: 4.6, r: 7.5, ax: 'v', ends: ['half', 'half'], low: 'brick', up: 'hung', gab: 'hung', win: [['f', -1.5, 1, .9, 2], ['f', -1.4, 0, 1, 2]] },
      { b: [-9.2, -2.2, -7.2, -1.4], e: 2.7, r: 6.7, ax: 'u', ends: ['half', 'gable'], low: 'brick', up: 'brick', gab: 'hung', garage: [['f', -5.7, 4.8]], eyebrow: [-5.7, 5.4, 1.75] },
    ],
    stacks: [[5.4, 9.2, 1.35, .85, 10.3], [-4, -4.4, .6, .6, 7.9]], garageDoor: 0xe9e6dd,
  },
  { // its mirror image across the road: all tile-hung upstairs
    c: [-1504.24, -599.06], v: [.8764, .4816], ...RED, door: 0x3a2a20,
    wings: [
      { b: [-8.9, -.4, -3.6, 8.2], e: 4.7, r: 8.6, ax: 'v', ends: ['half', 'half'], low: 'brick', up: 'hung', gab: 'hung',
        win: [['f', -6.4, 1, 1.3, 2], ['f', -2.8, 1, 1.3, 2], ['f', -4.6, 0, 2.4, 4], ['r', 5.8, 1, 1.5, 2], ['r', 5.8, 0, 1.7, 3], ['l', 0, 0, 2, 4], ['l', 5, 0, 2, 4], ['l', 0, 1, 1.4, 3], ['l', 5, 1, 1.4, 3]] },
      { b: [-1.6, 2.2, -6.6, 2.4], e: 4.7, r: 7.4, ax: 'v', ends: ['half', 'half'], low: 'brick', up: 'hung', gab: 'hung', win: [['f', 1, 1, 1.2, 2], ['r', .6, 1, .8, 1]], doors: [['f', 1, 1]] },
      { b: [2, 9.1, -7.4, -1.2], e: 2.7, r: 6.6, ax: 'u', ends: ['gable', 'half'], low: 'brick', up: 'brick', gab: 'hung', garage: [['f', 5.6, 4.8]], eyebrow: [5.6, 5.4, 1.75] },
    ],
    stacks: [[-9.1, 3.4, .85, 1.4, 10], [4.6, -4.4, .6, .6, 7.7]], garageDoor: 0xe9e6dd,
  },
  { // north end, red tile-hung with a front and a back gable
    c: [-1435.72, -675.32], v: [-.6396, .7687], ...RED, roof: 0x8d4a38, door: 0x24443a,
    wings: [
      { b: [-9, 7, -3, 4.8], e: 4.9, r: 8.6, ax: 'u', ends: ['half', 'half'], low: 'brick', up: 'hung', gab: 'hung',
        win: [['f', -7, 1, 1.4, 3], ['f', -4, 1, 1.4, 3], ['f', 5, 1, 1.4, 3], ['f', -7, 0, 1.8, 3], ['f', -4, 0, 1.4, 3], ['f', 5, 0, 1.8, 3], ['l', 1, 0, 1.2, 2], ['r', 1, 1, 1.2, 2], ['b', 3, 0, 2.2, 4], ['b', 3, 1, 1.4, 3]] },
      { b: [-2.2, 2.5, 3, 7.3], e: 4.9, r: 7.9, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'hung', gab: 'hung', win: [['f', .1, 1, 1.9, 4]], doors: [['f', .1, 1]] },
      { b: [-5, .2, -6.9, -1], e: 4.9, r: 7.8, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'hung', gab: 'hung', win: [['b', -2.4, 1, 1.8, 3], ['b', -2.4, 0, 2.4, 4]] },
    ],
    stacks: [[-5, .9, .7, 1.1, 10.1]],
  },
  garage([-1430.23, -658.09], [-.974, -.2267], [-2.9, 3.6, -1.2, 5.8], 'v', 'brick', 'f', 0x2c211c),
  { // the largest, at the head of the drive
    c: [-1459.4, -692.67], v: [-.1503, .9886], ...RED, door: 0x26303e, quoins: true, head: true,
    wings: [
      { b: [-6, 7.3, -4, 5], e: 5, r: 9, ax: 'u', ends: ['gable', 'hip'], low: 'brick', up: 'brick', gab: 'brick',
        win: [['f', -3.4, 1, 1.4, 3], ['f', -.4, 1, 1.4, 3], ['f', 2.6, 1, 1.2, 2], ['f', -3.4, 0, 1.8, 3], ['f', 2.8, 0, 1.6, 3], ['r', 0, 0, 1.4, 3], ['r', 0, 1, 1.2, 2], ['b', -1, 0, 2.4, 4], ['b', 3, 0, 1.8, 3], ['b', -1, 1, 1.4, 3], ['b', 3, 1, 1.4, 3]], doors: [['f', -.4, 1]] },
      { b: [-11, -4.6, -6.3, 5.8], e: 5, r: 8.2, ax: 'v', ends: ['half', 'gable'], low: 'brick', up: 'flint', gab: 'flint', band: true, win: [['f', -7.8, 1, 2, 4], ['f', -7.8, 0, 2.4, 4], ['l', -2, 0, 1.4, 3], ['l', 2.6, 1, 1.2, 2]] },
      { b: [4.2, 8, 1.5, 6.1], e: 5, r: 7.4, ax: 'v', ends: ['gable', 'gable'], low: 'brick', up: 'hung', gab: 'hung', win: [['f', 6.1, 1, 1.4, 3], ['f', 6.1, 0, 1.8, 3]] },
    ],
    stacks: [[-3, -2, .7, 1.2, 10.4], [7.6, -1.6, .7, 1.2, 9.6]], porch: [-1.9, 1.1, 5, 1.3, -.4],
  },
  garage([-1471, -678.7], [.9902, .1399], [-3.6, 3.6, -4.6, 4.6], 'v', 'brick', 'f', 0x2c211c),
  { // timber outbuilding behind the fence
    c: [-1484.33, -557.54], v: [-.9452, -.3265], ...RED, hung: 0x6b4a34, door: 0x4a3626,
    wings: [{ b: [-3.6, 3.6, -5.6, 5.6], e: 2.4, r: 4.3, ax: 'v', ends: ['gable', 'gable'], low: 'board', up: 'board', gab: 'board', win: [['f', 1.4, 0, 1, 2], ['r', 0, 0, 1, 2]], doors: [['f', -1.2, 1]] }],
  },
  ...[ // white rendered cottage row on Culham Lane: brown hipped roof, small gables, tall chimneys
    { c: [-1491.95, -528.85], v: [-.7247, .689], n: 9.8, g: [-3.4, 4.6], s: [-7.2, -2, 2.4, 6.6] },
    { c: [-1474.11, -510.8], v: [-.7361, .6769], n: 11.2, g: [-5.4, 0, 5.4], s: [-8.6, -2.8, 2.8, 8.6] },
  ].map(({ c, v, n, g, s }) => ({
    c, v, roof: 0x6b4c3e, hung: 0xc4603f, trim: 0xf7f5ee, door: 0x5c2323,
    wings: [
      { b: [-n, n, -4.2, 3.9], e: 4.4, r: 7.6, ax: 'u', ends: ['hip', 'hip'], low: 'render', up: 'render', gab: 'render',
        win: [...[-n + 1.8, -.8, n - 1.8].flatMap(u => [['f', u, 1, 1.3, 3], ['f', u, 0, 1.5, 3]]), ['l', 0, 1, 1.8, 4], ['l', 1.5, 0, 1.5, 3], ['r', 0, 1, 1.8, 4], ['r', 0, 0, 1.5, 3], ...[-n + 2, 0, n - 2].flatMap(u => [['b', u, 1, 1.2, 2], ['b', u, 0, 1.4, 3]])] },
      ...g.map(u => ({ b: [u - 1.8, u + 1.8, 1, 5], e: 4.4, r: 6.7, ax: 'v', ends: ['gable', 'gable'], low: 'render', up: 'render', gab: 'render', win: [['f', u, 1, 1.3, 3]], doors: [['f', u, 1]], hood: true })),
    ],
    stacks: s.map(u => [u, -.4, .75, 1.1, 9.6]),
  })),
];

/** the hand-made house whose plot this mapped building stands on */
export const houseFor = (x, z) => HOUSES.find(h => Math.hypot(h.c[0] - x, h.c[1] - z) < 3.5);

/* ---------- building ---------- */
const lerp = (a, b, t) => a + (b - a) * t;
export function buildHouse(h, kit) {
  const { THREE, world, use, face, collide, TILE } = kit, C = x => new THREE.Color(x), UP = [0, 1, 0], white = C(0xffffff);
  const [vx, vz] = h.v, ux = vz, uz = -vx, at = (u, v) => [h.c[0] + ux * u + vx * v, h.c[1] + uz * u + vz * v];
  const cell = use(h.c[0], h.c[1]), roofC = C(h.roof), hung = C(h.hung), trim = C(h.trim), doorC = C(h.door ?? 0x3a2a20), dark = C(0x2a2624), soot = C(0xa09488), pot = C(0xb4603f), lead = C(0x55585c);
  const boards = C(0x7a5a40), WALL = { brick: ['brick', white], flint: ['flint', white], stock: ['stock', white], render: ['render', white], hung: ['tiles', hung], board: ['board', boards] };
  let floor = -1e9, low = 1e9;
  for (const w of h.wings) for (const u of [w.b[0], w.b[1]]) for (const v of [w.b[2], w.b[3]]) { const y = world.heightAt(...at(u, v)); floor = Math.max(floor, y); low = Math.min(low, y); }
  floor = Math.min(floor, low + .9);
  const V = (u, v, y) => { const p = at(u, v); return [p[0], y, p[1]]; }, dir = (u, v) => [ux * u + vx * v, 0, uz * u + vz * v];

  const box = (name, u0, u1, v0, v1, y0, y1, col) => {
    const t = TILE[name] || 1, B = cell[name];
    for (const [a, b, n] of [[[u0, v1], [u1, v1], [0, 1]], [[u1, v1], [u1, v0], [1, 0]], [[u1, v0], [u0, v0], [0, -1]], [[u0, v0], [u0, v1], [-1, 0]]]) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) / t;
      B.quad(V(...a, y0), V(...b, y0), V(...b, y1), V(...a, y1), [0, y0 / t], [l, y0 / t], [l, y1 / t], [0, y1 / t], dir(...n), col);
    }
    B.quad(V(u0, v0, y1), V(u1, v0, y1), V(u1, v1, y1), V(u0, v1, y1), [0, 0], [(u1 - u0) / t, 0], [(u1 - u0) / t, (v1 - v0) / t], [0, (v1 - v0) / t], UP, col);
  };
  /** casement (or sash) window set in a real opening */
  const window_ = (f, s, half, y0, y1, lights, wall, col) => {
    const a = s - half, b = s + half, d = wall === 'tiles' ? -.05 : -.11, F = d + .04, t = .07, lit = kit.R() < .5 ? .5 : 0;
    f.reveal(wall === 'tiles' ? 'trim' : wall, a, b, y0, y1, d, 0, wall === 'tiles' ? trim : col);
    cell.glass.quad(f.P(a, y0, d), f.P(b, y0, d), f.P(b, y1, d), f.P(a, y1, d), [lit + .01, 0], [lit + .49, 0], [lit + .49, 1], [lit + .01, 1], f.out, white);
    f.flat('trim', a, b, y1 - t, y1, F, trim); f.flat('trim', a, b, y0, y0 + t * 1.3, F, trim);
    f.flat('trim', a, a + t, y0, y1, F, trim); f.flat('trim', b - t, b, y0, y1, F, trim);
    const n = h.sashes ? 1 : lights;
    for (let k = 1; k < n; k++) { const m = lerp(a, b, k / n); f.flat('trim', m - .045, m + .045, y0 + t, y1 - t, F + .004, trim); }
    const cols = h.sashes ? lights + 1 : 2, rows = h.sashes ? 4 : 3; // glazing bars
    for (let k = 0; k < n; k++) for (let c = 1; c < cols; c++) { const m = lerp(a, b, (k + c / cols) / n); f.flat('trim', m - .011, m + .011, y0 + t, y1 - t, F - .02, trim); }
    for (let r = 1; r < rows; r++) { const y = lerp(y0, y1, r / rows), w = h.sashes && r === 2 ? .03 : .011; f.flat('trim', a + t, b - t, y - w, y + w, F - (w > .02 ? -.006 : .02), trim); }
    f.ledge('trim', a - .07, b + .07, y0 - .07, y0, .08, h.sashes ? white : trim);
    if (wall !== 'tiles' && wall !== 'render' && wall !== 'board') f.ledge('detail', a - .1, b + .1, y1, y1 + .22, .025, white);
  };
  const doorway = (f, s, half, y0, y1, wall, col, leaves) => {
    f.reveal(wall, s - half, s + half, y0, y1, -.16, 0, col); f.flat('board', s - half, s + half, y0, y1, -.16, doorC);
    for (const x of leaves === 2 ? [s - half, s - .02, s + half - .06] : [s - half, s + half - .06]) f.flat('trim', x, x + .06, y0, y1, -.13, trim);
    f.flat('trim', s - half, s + half, y1 - .07, y1, -.13, trim);
    for (const x of leaves === 2 ? [s - .14, s + .1] : [s + half - .2]) f.flat('trim', x, x + .05, y0 + 1, y0 + 1.14, -.12, C(0xc9a24a));
    f.ledge('detail', s - half - .3, s + half + .3, y0 - .5, y0 + .02, .5, soot);
  };
  const shutter = (f, s, half, y0, y1, wall, col) => { // panelled garage door
    const c = C(h.garageDoor ?? 0x2c211c);
    f.reveal(wall, s - half, s + half, y0, y1, -.2, 0, col); f.flat('board', s - half, s + half, y0, y1, -.2, c);
    for (const x of [s - half, s + half - .1]) f.flat('trim', x, x + .1, y0, y1, -.12, trim);
    f.flat('trim', s - half, s + half, y1 - .1, y1, -.12, trim);
    for (let k = 1; k < 8; k++) { const x = lerp(s - half, s + half, k / 8); f.flat('trim', x - .015, x + .015, y0, y1 - .1, -.19, c.clone().multiplyScalar(.5)); }
  };

  for (const w of h.wings) {
    const [u0, u1, v0, v1] = w.b, eaves = floor + w.e, ridge = floor + w.r, two = w.e > 4, mid = two ? floor + w.e * .52 : eaves;
    const SIDES = { f: [[u0, v1], [u1, v1], u0, 1], r: [[u1, v1], [u1, v0], v1, -1], b: [[u1, v0], [u0, v0], u1, -1], l: [[u0, v0], [u0, v1], v0, 1] };
    for (const side in SIDES) {
      const [a, b, s0, sg] = SIDES[side], f = kit.face(at(...a), at(...b), dir(...{ f: [0, 1], b: [0, -1], l: [-1, 0], r: [1, 0] }[side]));
      f.flat(WALL[w.low][0] === 'tiles' ? 'brick' : w.low === 'board' ? 'brick' : WALL[w.low][0], 0, f.l, low - .5, floor, 0, soot);
      for (const st of two ? [0, 1] : [0]) {
        const [mat, col] = WALL[st ? w.up : w.low], y0 = st ? mid : floor, y1 = st ? eaves : mid, out = mat === 'tiles' && st ? .05 : 0, cuts = [];
        for (const [sd, pos, s, width, n] of w.win || []) if (sd === side && s === st) cuts.push({ s: (pos - s0) * sg, half: width / 2, h0: y0 + (st ? .75 : .85), h1: Math.min(y1 - .14, y0 + (st ? 1.95 : 2.12)), n });
        if (!st) for (const [sd, pos, leaves] of w.doors || []) if (sd === side) cuts.push({ s: (pos - s0) * sg, half: leaves === 2 ? .85 : .5, h0: y0, h1: y0 + 2.12, door: leaves });
        if (!st) for (const [sd, pos, width] of w.garage || []) if (sd === side) cuts.push({ s: (pos - s0) * sg, half: width / 2, h0: y0 - .05, h1: y0 + 2.2, shut: true });
        cuts.sort((p, q) => p.s - q.s);
        let from = 0;
        for (const c of cuts) {
          const p = c.s - c.half, q = c.s + c.half;
          if (p < from || q > f.l) continue;
          f.flat(mat, from, p, y0, y1, out, col); if (c.h0 > y0) f.flat(mat, p, q, y0, c.h0, out, col); f.flat(mat, p, q, c.h1, y1, out, col); from = q;
          if (c.door) doorway(f, c.s, c.half, c.h0, c.h1, mat, col, c.door); else if (c.shut) shutter(f, c.s, c.half, c.h0, c.h1, mat, col); else window_(f, c.s, c.half, c.h0, c.h1, c.n, mat, col);
        }
        f.flat(mat, from, f.l, y0, y1, out, col);
        if (st && out) f.ledge('tiles', 0, f.l, y0 - .1, y0, .11, hung); // bell-cast bottom course
        if (st && w.band && side === 'f') f.ledge('detail', 0, f.l, y0 - .12, y0 + .12, .05, white);
        if (h.quoins && mat !== 'tiles') for (const e of [0, 1]) for (let y = y0, k = e; y < y1 - .05; y += .3, k++) { const q = k % 2 ? .44 : .23; f.flat('detail', e ? f.l - q : -.012, e ? f.l + .012 : q, y, Math.min(y1, y + .3), .022, white); }
      }
      if (w.timber === side) for (let s = .1; s < f.l; s += .75) f.flat('trim', s, s + .13, mid, eaves, .03, C(0x2b211b));
      if (w.timber === side) for (const y of [mid, eaves - .16]) f.flat('trim', 0, f.l, y, y + .14, .034, C(0x2b211b));
    }
    // roof, worked out along (a) and across (c) the ridge
    const along = w.ax === 'u', A0 = along ? u0 : v0, A1 = along ? u1 : v1, c0 = along ? (v0 + v1) / 2 : (u0 + u1) / 2, W = (along ? v1 - v0 : u1 - u0) / 2, over = .4, rise = ridge - eaves, pitch = rise / W;
    const X = (a, c, y) => along ? V(a, c0 + c, y) : V(c0 + c, a, y), D = (a, c) => along ? dir(a, c) : dir(c, a), lo = eaves - over * pitch + .07, t = TILE.tiles, sl = Math.hypot(1, pitch), HALF = .5;
    const endOf = (type, A, s) => { // [ridge end, shoulder height fraction]
      if (type === 'gable') return [A + s * over, 1];
      const f = type === 'half' ? HALF : 0; return [A + s * over - s * (1 - f) * (W + over) * .82, f];
    };
    const [r0, f0] = endOf(w.ends[0], A0, -1), [r1, f1] = endOf(w.ends[1], A1, 1), top = ridge + .07, E = W + over, H = top - lo;
    for (const s of [-1, 1]) {
      const pts = [[A0 - over, E, lo], [A1 + over, E, lo]];
      if (f1 < 1 && f1 > 0) pts.push([A1 + over, E * (1 - f1), lo + H * f1]);
      pts.push([r1, 0, top], [r0, 0, top]);
      if (f0 < 1 && f0 > 0) pts.push([A0 - over, E * (1 - f0), lo + H * f0]);
      const P = pts.map(([a, c, y]) => X(a, c * s, y)), T = pts.map(([a, c]) => [a / t, (E - c) * sl / t]), n = D(0, s * pitch); n[1] = 1;
      for (let i = 2; i < P.length; i++) cell.tiles.tri(P[0], P[i - 1], P[i], T[0], T[i - 1], T[i], n, roofC);
      cell.trim.quad(X(A0 - over, s * E, lo - .2), X(A1 + over, s * E, lo - .2), X(A1 + over, s * E, lo), X(A0 - over, s * E, lo), [0, 0], [1, 0], [1, 1], [0, 1], D(0, s), trim); // fascia
      cell.trim.quad(X(A0 - over, s * E, lo - .2), X(A1 + over, s * E, lo - .2), X(A1 + over, s * W, lo - .2), X(A0 - over, s * W, lo - .2), [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], trim); // soffit
      const g = s * (E + .05), G = [[A0 - over, lo - .02], [A1 + over, lo - .02]]; // gutter
      cell.trim.quad(X(G[0][0], g, lo - .13), X(G[1][0], g, lo - .13), X(G[1][0], g, lo - .02), X(G[0][0], g, lo - .02), [0, 0], [1, 0], [1, 1], [0, 1], D(0, s), dark);
    }
    for (const [type, A, s, r, f] of [[w.ends[0], A0, -1, r0, f0], [w.ends[1], A1, 1, r1, f1]]) {
      const [mat, col] = WALL[w.gab], tw = TILE[mat], yT = lerp(lo, top, f), cT = E * (1 - f), o = D(s, 0), Aw = A + s * (mat === 'tiles' ? .05 : 0);
      if (f > 0) { // gable wall up to the shoulder, then white barge boards
        const y1 = f === 1 ? ridge : eaves + rise * f, c1 = W * (1 - f), p = [[-W, eaves], [W, eaves], ...(f === 1 ? [[0, y1]] : [[c1, y1], [-c1, y1]])];
        for (let i = 2; i < p.length; i++) cell[mat].tri(X(Aw, ...p[0]), X(Aw, ...p[i - 1]), X(Aw, ...p[i]), ...[p[0], p[i - 1], p[i]].map(q => [q[0] / tw, q[1] / tw]), o, col);
        for (const q of [-1, 1]) {
          cell.trim.quad(X(A + s * over, q * E, lo - .22), X(A + s * over, q * cT, yT - .22), X(A + s * over, q * cT, yT), X(A + s * over, q * E, lo), [0, 0], [1, 0], [1, 1], [0, 1], o, trim);
          cell.trim.quad(X(A + s * over, q * E, lo - .02), X(A + s * over, q * cT, yT - .02), X(A, q * cT, yT - .02), X(A, q * E, lo - .02), [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], trim);
        }
      }
      if (f < 1) { // the hipped part
        const n = D(s, 0); n[1] = .8; const e = E * (1 - f), len = Math.hypot(top - yT, A + s * over - r);
        cell.tiles.tri(X(A + s * over, -e, yT), X(A + s * over, e, yT), X(r, 0, top), [-e / t, 0], [e / t, 0], [0, len / t], n, roofC);
        cell.trim.quad(X(A + s * over, -e, yT - .16), X(A + s * over, e, yT - .16), X(A + s * over, e, yT), X(A + s * over, -e, yT), [0, 0], [1, 0], [1, 1], [0, 1], o, trim);
        for (const q of [-1, 1]) cell.tiles.quad(X(A + s * over, q * e, yT + .02), X(A + s * (over - .22), q * e, yT + .1), X(r, q * .1, top + .1), X(r, 0, top + .02), [0, 0], [.1, 0], [.1, 2], [0, 2], UP, pot);
      }
    }
    for (const q of [-1, 1]) cell.tiles.quad(X(r0, q * .2, top - .1), X(r1, q * .2, top - .1), X(r1, 0, top + .1), X(r0, 0, top + .1), [0, 0], [(r1 - r0) / t, 0], [(r1 - r0) / t, .1], [0, .1], UP, roofC);

    if (w.eyebrow) { // low curved dormer: tile-hung face, arched window, tiles sweeping over
      const [uc, wide, hi] = w.eyebrow, N = 18, vf = v1 - .15, y0 = lo + .55, curve = (k, W2, Hh) => { const s = k / N * 2 - 1; return [uc + s * W2 / 2, Hh * Math.pow(Math.cos(s * Math.PI / 2), .8)]; };
      const back = y => c0 + W + over - (y - lo) / pitch;
      for (let k = 0; k < N; k++) {
        const [a, ha] = curve(k, wide, hi), [b, hb] = curve(k + 1, wide, hi), ya = y0 + ha, yb = y0 + hb;
        cell.tiles.quad(V(a, vf, y0 - .5), V(b, vf, y0 - .5), V(b, vf, yb), V(a, vf, ya), [a / t, 0], [b / t, 0], [b / t, (hb + .5) / t], [a / t, (ha + .5) / t], dir(0, 1), hung);
        cell.tiles.quad(V(a, vf + .3, ya + .04), V(b, vf + .3, yb + .04), V(b, Math.min(vf, back(yb)), yb + .06), V(a, Math.min(vf, back(ya)), ya + .06), [a / t, 0], [b / t, 0], [b / t, (vf + .3 - back(yb)) / t], [a / t, (vf + .3 - back(ya)) / t], UP, roofC);
        cell.trim.quad(V(a, vf + .3, ya - .09), V(b, vf + .3, yb - .09), V(b, vf + .3, yb + .04), V(a, vf + .3, ya + .04), [0, 0], [1, 0], [1, 1], [0, 1], dir(0, 1), roofC);
        const [c, hc] = curve(k, wide * .62, hi * .66), [d, hd] = curve(k + 1, wide * .62, hi * .66), z = y0 + .14, g = vf + .03;
        cell.glass.quad(V(c, g, z), V(d, g, z), V(d, g, z + hd), V(c, g, z + hc), [.01 + k / N * .48, 0], [.01 + (k + 1) / N * .48, 0], [.01 + (k + 1) / N * .48, hd / hi], [.01 + k / N * .48, hc / hi], dir(0, 1), white);
        cell.trim.quad(V(c, g + .03, z + hc - .03), V(d, g + .03, z + hd - .03), V(d, g + .03, z + hd + .08), V(c, g + .03, z + hc + .08), [0, 0], [1, 0], [1, 1], [0, 1], dir(0, 1), trim);
      }
      const ww = wide * .62;
      box('trim', uc - ww / 2, uc + ww / 2, vf, vf + .12, y0 + .04, y0 + .15, trim);
      for (let k = 1; k < 6; k++) { const x = lerp(uc - ww / 2, uc + ww / 2, k / 6), s = k / 6 * 2 - 1, hh = hi * .66 * Math.pow(Math.cos(s * Math.PI / 2), .8), q = k % 2 ? .015 : .035; box('trim', x - q, x + q, vf, vf + .07, y0 + .14, y0 + .14 + hh, trim); }
    }
    for (const [uc, wide] of w.dormer || []) { // gabled dormer
      const vf = v1 - .9, y0 = lo + (E - (vf - c0)) * pitch - .1, y1 = y0 + 1.35, hw = wide / 2 + .15, pk = y1 + hw * .9, f = kit.face(at(uc - hw, vf), at(uc + hw, vf), dir(0, 1)), bk = y => c0 + E - (y - lo) / pitch;
      window_(f, hw, wide / 2, y0 + .2, y1 - .05, 3, 'tiles', hung);
      f.flat('trim', 0, .15, y0, y1, 0, trim); f.flat('trim', 2 * hw - .15, 2 * hw, y0, y1, 0, trim); f.flat('trim', 0, 2 * hw, y0, y0 + .2, 0, trim); f.flat('trim', 0, 2 * hw, y1 - .05, y1 + .05, 0, trim);
      cell.tiles.tri(V(uc - hw, vf, y1), V(uc + hw, vf, y1), V(uc, vf, pk), [0, 0], [hw * 2 / t, 0], [hw / t, .5], dir(0, 1), hung);
      for (const s of [-1, 1]) {
        cell.tiles.tri(V(uc + s * hw, vf, y0), V(uc + s * hw, vf, y1), V(uc + s * hw, bk(y1), y1), [0, 0], [0, 1], [1, 1], dir(s, 0), hung);
        const e = hw + .22, ye = y1 - .2;
        cell.tiles.quad(V(uc + s * e, vf + .25, ye), V(uc, vf + .25, pk + .06), V(uc, bk(pk), pk + .06), V(uc + s * e, bk(ye), ye), [0, 0], [0, 1], [2, 1], [2, 0], [ux * s, 1, uz * s], roofC);
        cell.trim.quad(V(uc + s * e, vf + .26, ye - .16), V(uc, vf + .26, pk - .1), V(uc, vf + .26, pk + .06), V(uc + s * e, vf + .26, ye), [0, 0], [1, 0], [1, 1], [0, 1], dir(0, 1), trim);
      }
    }
    if (w.hood) { // tiled hood over a cottage door
      const m = (u0 + u1) / 2, y = floor + 2.3;
      cell.tiles.quad(V(m - 1, v1 + .9, y), V(m + 1, v1 + .9, y), V(m + .8, v1, y + .55), V(m - .8, v1, y + .55), [0, 0], [2 / t, 0], [2 / t, 1 / t], [0, 1 / t], [vx, 1, vz], hung);
      for (const s of [-1, 1]) box('trim', m + s * .85 - .05, m + s * .85 + .05, v1, v1 + .75, y - .1, y, C(0x4a3626));
    }
    collide([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]);
  }
  if (h.porch) { // lean-to between the gables with a white pediment on posts
    const [a, b, v, d, m] = h.porch, y = floor + 2.45, t = TILE.tiles;
    cell.tiles.quad(V(a, v + d, y), V(b, v + d, y), V(b, v, y + .75), V(a, v, y + .75), [0, 0], [(b - a) / t, 0], [(b - a) / t, 1], [0, 1], [vx, 1, vz], roofC);
    box('trim', a, b, v + d - .08, v + d, y - .18, y, trim);
    for (const u of [a + .1, m - 1.1, m + 1.1, b - .1]) box('trim', u - .07, u + .07, v + d - .2, v + d - .06, low - .3, y - .15, trim);
    cell.trim.tri(V(m - 1.35, v + d + .12, y), V(m + 1.35, v + d + .12, y), V(m, v + d + .12, y + .95), [0, 0], [1, 0], [.5, .4], dir(0, 1), trim);
    for (const s of [-1, 1]) cell.tiles.quad(V(m + s * 1.5, v + d + .2, y - .05), V(m, v + d + .2, y + 1.02), V(m, v - .2, y + 1.02), V(m + s * 1.5, v + .1, y - .05), [0, 0], [0, 1], [1, 1], [1, 0], [ux * s, 1, uz * s], roofC);
  }
  for (const [u, v, a, b, y] of h.stacks || []) { // chimneys: stack, corbelled head, clay pots
    const T = floor + y;
    box('brick', u - a / 2, u + a / 2, v - b / 2, v + b / 2, low - .4, T, white);
    box('brick', u - a / 2 - .06, u + a / 2 + .06, v - b / 2 - .06, v + b / 2 + .06, T - .42, T - .3, soot);
    box('brick', u - a / 2 - .1, u + a / 2 + .1, v - b / 2 - .1, v + b / 2 + .1, T - .12, T + .06, soot);
    for (const k of Math.max(a, b) > 1 ? [-.24, .24] : [0]) { const [pu, pv] = a > b ? [u + k, v] : [u, v + k]; box('trim', pu - .11, pu + .11, pv - .11, pv + .11, T + .06, T + .55, pot); }
  }
  const all = h.wings.map(w => w.b), B = [Math.min(...all.map(b => b[0])), Math.max(...all.map(b => b[1])), Math.min(...all.map(b => b[2])), Math.max(...all.map(b => b[3]))];
  return { floor, p: [at(B[0], B[2]), at(B[1], B[2]), at(B[1], B[3]), at(B[0], B[3])] };
}

/** paving, gravel, kerbs, wall, fences, lamp and sign */
export function buildClose(kit) {
  const { THREE, world, use, TILE } = kit, road = world.roads.find(r => r.id === 151627215), group = new THREE.Group();
  if (!road) return group;
  const C = x => new THREE.Color(x), UP = [0, 1, 0], white = C(0xffffff), Y = (x, z) => world.heightAt(x, z), cell = use(-1480, -600);
  /** points every `step` metres with the left-hand normal */
  const walk = (pts, step) => {
    const out = []; let s = 0;
    for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / step)); for (let k = i > 1 ? 1 : 0; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, s + l * k / n]); s += l; }
    return out.map((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [...p, -(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  };
  const strip = (name, pts, w0, w1, lift, col = white, drop = 0) => {
    const q = walk(pts, 1), t = TILE[name], n = Math.max(1, Math.round((w1 - w0) / 1.2));
    for (let i = 1; i < q.length; i++) for (let k = 0; k < n; k++) {
      const P = (p, w) => { const x = p[0] + p[3] * w, z = p[1] + p[4] * w; return [x, Y(x, z) + lift, z]; }, a = lerp(w0, w1, k / n), b = lerp(w0, w1, (k + 1) / n), v = [P(q[i - 1], a), P(q[i], a), P(q[i], b), P(q[i - 1], b)];
      cell[name].quad(...v, ...v.map(p => [p[0] / t, p[2] / t]), UP, col);
    }
    if (drop) for (const [w, s] of [[w0, -1], [w1, 1]]) for (let i = 1; i < q.length; i++) { const P = (p, l) => { const x = p[0] + p[3] * w, z = p[1] + p[4] * w; return [x, Y(x, z) + l, z]; }; cell[name].quad(P(q[i - 1], -.05), P(q[i], -.05), P(q[i], lift), P(q[i - 1], lift), [0, 0], [1, 0], [1, .1], [0, .1], [q[i][3] * s, 0, q[i][4] * s], col); }
  };
  const disc = (name, x, z, r, lift) => { const t = TILE[name], N = 24, K = 6; for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const P = (j, m) => { const a = j / N * 6.2832, px = x + Math.cos(a) * r * m / K, pz = z + Math.sin(a) * r * m / K; return [px, Y(px, pz) + lift, pz]; }, v = [P(i, k), P(i + 1, k), P(i + 1, k + 1), P(i, k + 1)]; cell[name].quad(...v, ...v.map(p => [p[0] / t, p[2] / t]), UP, white); } };
  // OSM draws the lane from the head of the close down to Culham Lane; block paving stops part-way
  const paved = [[-1468.6, -651.5], ...road.pts.filter(p => p[1] > -651 && p[1] < -573), [-1503.5, -562.8]], half = road.width / 2;
  DRIVES.forEach(d => strip('gravel', d, -1.9, 1.9, .1));
  for (const [x, z, r] of YARDS) disc('gravel', x, z, r, .095);
  strip('paving', paved, -half, half, .112); disc('paving', -1471.6, -631, 7.6, .115);
  const kerb = C(0x9a948a), gaps = DRIVES.map(d => d[0]);
  for (const s of [-1, 1]) { // kerbs, left open at the drives
    let run = [];
    const flush = () => { if (run.length > 1) strip('stone', run, s > 0 ? 0 : -.14, s > 0 ? .14 : 0, .2, kerb, 1); run = []; };
    for (const p of walk(road.pts, 1)) {
      const x = p[0] + p[3] * half * s, z = p[1] + p[4] * half * s;
      if (Math.hypot(x + 1471.6, z + 631) < 7.8 || z < -648 || z > -523 || gaps.some(g => Math.hypot(g[0] - x, g[1] - z) < 4.6)) flush(); else run.push([x, z]);
    }
    flush();
  }
  { const ring = []; for (let a = -1.35; a < 1.2; a += .12) ring.push([-1471.6 + Math.cos(a) * 7.7, -631 + Math.sin(a) * 7.7]); strip('stone', ring, 0, .14, .2, kerb, 1); }

  const boxAt = (name, x, z, dx, dz, L, W, y0, y1, col) => {
    const t = TILE[name] || 1, c = [[-L, -W], [L, -W], [L, W], [-L, W]].map(([a, b]) => [x + dx * a / 2 - dz * b / 2, z + dz * a / 2 + dx * b / 2]);
    c.forEach((a, i) => { const b = c[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]) / t; cell[name].quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [0, y0 / t], [l, y0 / t], [l, y1 / t], [0, y1 / t], [(a[0] + b[0]) / 2 - x, 0, (a[1] + b[1]) / 2 - z], col); });
    cell[name].quad(...c.map(p => [p[0], y1, p[1]]), [0, 0], [L / t, 0], [L / t, W / t], [0, W / t], UP, col);
  };
  const along = (pts, step, fn) => { const q = walk(pts, step); for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > .05) fn((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, l, i); } };
  along(OLD_WALL, 2, (x, z, dx, dz, l) => { const y = Y(x, z); boxAt('brick', x, z, dx, dz, l, .33, y - .4, y + 1.75, white); boxAt('brick', x, z, dx, dz, l, .42, y + 1.75, y + 1.86, C(0x9c8f86)); });
  const wood = [0x8d8272, 0x9a8d7b, 0x7f7566].map(C);
  for (const f of FENCES) along(f, 1.8, (x, z, dx, dz, l, i) => { const y = Y(x, z); boxAt('board', x, z, dx, dz, l, .05, y - .1, y + 1.7, wood[i % 3]); boxAt('trim', x - dx * l / 2, z - dz * l / 2, dx, dz, .11, .11, y - .3, y + 1.8, wood[2]); boxAt('trim', x, z, dx, dz, l, .09, y + 1.7, y + 1.75, wood[0]); });
  along(RAILS, 2.4, (x, z, dx, dz, l) => { const y = Y(x, z); boxAt('trim', x - dx * l / 2, z - dz * l / 2, dx, dz, .13, .1, y - .3, y + 1.05, wood[2]); for (const h of [.42, .84]) boxAt('trim', x, z, dx, dz, l, .05, y + h, y + h + .11, wood[1]); });
  { const x = -1507.6, z = -539.5, y = Y(x, z), g = C(0x7c93a3); boxAt('trim', x, z, 1, 0, .16, .16, y - .3, y + 1, g); boxAt('trim', x, z, 1, 0, .1, .1, y + 1, y + 5, g); boxAt('trim', x - .4, z + .12, -.95, .3, .9, .08, y + 4.95, y + 5.03, g); boxAt('trim', x - .9, z + .27, -.95, .3, .5, .2, y + 4.88, y + 5, C(0xe8e6da)); } // street lamp
  { const x = -1497.6, z = -585.6, y = Y(x, z); boxAt('trim', x + 3.6, z - .6, 1, 0, .09, .09, y - .2, y + 1, C(0x2b2b2b)); boxAt('trim', x + 3.6, z - .6, 1, 0, .28, .36, y + 1, y + 1.4, C(0x23272b)); } // letter box
  // name plate
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160; const g = cv.getContext('2d');
  g.fillStyle = '#17231f'; g.fillRect(0, 0, 512, 160); g.strokeStyle = '#e9e7dc'; g.lineWidth = 7; g.strokeRect(9, 9, 494, 142); g.fillStyle = '#f3f1e6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 58px Georgia,serif'; g.fillText('ASHLEY HILL', 256, 52, 460); g.fillText('PLACE', 256, 112);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  for (const [x, z, a] of [[-1512.6, -524.6, -.95], [-1521.5, -535.6, -.55]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, .36), new THREE.MeshStandardMaterial({ map: tex, roughness: .6 })), y = Y(x, z); m.position.set(x, y + .78, z); m.rotation.y = a; m.translateZ(.05); group.add(m);
    for (const s of [-.42, .42]) boxAt('trim', x + Math.cos(a) * s, z - Math.sin(a) * s, Math.cos(a), -Math.sin(a), .07, .07, y - .2, y + 1.02, C(0x17231f));
    boxAt('trim', x, z, Math.cos(a), -Math.sin(a), 1.17, .04, y + .59, y + .97, C(0x17231f));
  }
  return group;
}
