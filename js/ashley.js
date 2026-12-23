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
  [[[-1481.4, -595.9], [-1488.4, -584.5]], 1.35],
  [[[-1478.6, -598.4], [-1476, -605.4]], 1.35],
  [[[-1474.6, -615.2], [-1468.5, -619.6], [-1463, -625.5], [-1461.6, -632.5], [-1465.6, -644.5]], 1.45],
];
const RAILS = [[-1483.2, -597], [-1490.2, -585.6]];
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
  const cell = use(h.c[0], h.c[1]), mainRoof = C(h.roof), hung = C(h.hung), trim = C(h.trim), doorC = C(h.door ?? 0x3a2a20), dark = C(0x2a2624), soot = C(0xa09488), pot = C(0xb4603f), lead = C(0x55585c);
  const boards = C(0x7a5a40), WALL = { brick: ['brick', white], flint: ['flint', white], stock: ['stock', white], render: ['render', white], hung: ['tiles', hung], board: ['board', boards], orange: ['brick', new THREE.Color(1.22, 1.02, .82)], paint: ['render', C(0xf6f3ea)], cream: ['render', new THREE.Color(1, .9, .72)], wboard: ['board', C(0xf0ece0)], bboard: ['board', C(0x2f2b28)] };
  let roofC = mainRoof;
  const RT = h.thatch ? 'thatch' : 'tiles', edge = h.thatch ? roofC : trim;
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
  const window_ = (f, s, half, y0, y1, lights, wall, col, flush = false) => {
    if (kit.lite) return cell.pane(f.P, s - half, s + half, y0, y1, f.out);
    const a = s - half, b = s + half, d = flush ? .02 : wall === 'tiles' ? -.05 : -.11, F = d + .04, t = .07, lit = kit.R() < .5 ? .5 : 0;
    if (!flush) f.reveal(wall === 'tiles' ? 'trim' : wall, a, b, y0, y1, d, 0, wall === 'tiles' ? trim : col);
    cell.glass.quad(f.P(a, y0, d), f.P(b, y0, d), f.P(b, y1, d), f.P(a, y1, d), [lit + .01, 0], [lit + .49, 0], [lit + .49, 1], [lit + .01, 1], f.out, white);
    f.flat('trim', a, b, y1 - t, y1, F, trim); f.flat('trim', a, b, y0, y0 + t * 1.3, F, trim);
    f.flat('trim', a, a + t, y0, y1, F, trim); f.flat('trim', b - t, b, y0, y1, F, trim);
    const n = h.sashes ? 1 : lights;
    for (let k = 1; k < n; k++) { const m = lerp(a, b, k / n); f.flat('trim', m - .045, m + .045, y0 + t, y1 - t, F + .004, trim); }
    const cols = h.sashes ? lights + 1 : h.leaded ? 4 : 2, rows = h.sashes ? 4 : h.leaded ? 6 : 3; // glazing bars
    for (let k = 0; k < n; k++) for (let c = 1; c < cols; c++) { const m = lerp(a, b, (k + c / cols) / n); f.flat('trim', m - .011, m + .011, y0 + t, y1 - t, F - .02, trim); }
    for (let r = 1; r < rows; r++) { const y = lerp(y0, y1, r / rows), w = h.sashes && r === 2 ? .03 : .011; f.flat('trim', a + t, b - t, y - w, y + w, F - (w > .02 ? -.006 : .02), trim); }
    f.ledge('trim', a - .07, b + .07, y0 - .07, y0, .08, h.sashes ? white : trim);
    if (wall !== 'tiles' && wall !== 'render' && wall !== 'board') f.ledge('detail', a - .1, b + .1, y1, y1 + .22, .025, white);
  };
  const doorway = (f, s, half, y0, y1, wall, col, leaves) => {
    if (kit.lite) return cell.pane(f.P, s - half, s + half, y0, y1, f.out);
    f.reveal(wall, s - half, s + half, y0, y1, -.16, 0, col); f.flat('board', s - half, s + half, y0, y1, -.16, doorC);
    for (const x of leaves === 2 ? [s - half, s - .02, s + half - .06] : [s - half, s + half - .06]) f.flat('trim', x, x + .06, y0, y1, -.13, trim);
    f.flat('trim', s - half, s + half, y1 - .07, y1, -.13, trim);
    for (const x of leaves === 2 ? [s - .14, s + .1] : [s + half - .2]) f.flat('trim', x, x + .05, y0 + 1, y0 + 1.14, -.12, C(0xc9a24a));
    f.ledge('detail', s - half - .3, s + half + .3, y0 - .5, y0 + .02, .5, soot);
  };
  const shutter = (f, s, half, y0, y1, wall, col) => { // panelled garage door
    if (kit.lite) return cell.pane(f.P, s - half, s + half, y0, y1, f.out);
    const c = C(h.garageDoor ?? 0x2c211c);
    f.reveal(wall, s - half, s + half, y0, y1, -.2, 0, col); f.flat('board', s - half, s + half, y0, y1, -.2, c);
    for (const x of [s - half, s + half - .1]) f.flat('trim', x, x + .1, y0, y1, -.12, trim);
    f.flat('trim', s - half, s + half, y1 - .1, y1, -.12, trim);
    for (let k = 1; k < 8; k++) { const x = lerp(s - half, s + half, k / 8); f.flat('trim', x - .015, x + .015, y0, y1 - .1, -.19, c.clone().multiplyScalar(.5)); }
  };

  /** porches, laid out along a wall: s = metres along it */
  const porchAt = (f, s, type) => {
    if (kit.lite) return;
    const y = floor + 2.35, t = TILE.tiles, post = (q, d) => { const y0 = low - .3, w = .06; for (const e of [d + w, d - w]) f.flat('trim', q - w, q + w, y0, y, e, trim); for (const e of [-w, w]) cell.trim.quad(f.P(q + e, y0, d - w), f.P(q + e, y0, d + w), f.P(q + e, y, d + w), f.P(q + e, y, d - w), [0, 0], [1, 0], [1, 1], [0, 1], [f.ux * Math.sign(e), 0, f.uz * Math.sign(e)], trim); };
    const up = [f.out[0], 1, f.out[2]];
    if (type === 'hood' || type === 'leanto') {
      const w = type === 'hood' ? .95 : 1.7, d = type === 'hood' ? .8 : 1.35;
      cell.tiles.quad(f.P(s - w, y, d), f.P(s + w, y, d), f.P(s + w, y + .55, .02), f.P(s - w, y + .55, .02), [0, 0], [2 * w / t, 0], [2 * w / t, .7], [0, .7], up, type === 'hood' ? hung : roofC);
      f.flat('trim', s - w, s + w, y - .13, y + .01, d, trim);
      if (type === 'leanto') for (const q of [-1, 1]) post(s + q * (w - .12), d - .1); else for (const q of [-1, 1]) cell.trim.tri(f.P(s + q * .8, y, 0), f.P(s + q * .8, y - .55, 0), f.P(s + q * .8, y, .7), [0, 0], [0, 1], [1, 0], [f.ux * q, 0, f.uz * q], trim);
      return;
    }
    const ped = type === 'pediment', w = ped ? .95 : 1.15, d = ped ? .7 : 1.25, pk = y + (ped ? .5 : .85);
    for (const q of [-1, 1]) {
      post(s + q * (w - .14), d - .1);
      cell.tiles.quad(f.P(s + q * (w + .1), y - .03, 0), f.P(s + q * (w + .1), y - .03, d + .12), f.P(s, pk, d + .12), f.P(s, pk, 0), [0, 0], [d / t, 0], [d / t, w / t], [0, w / t], [f.ux * q, 1, f.uz * q], ped ? lead : roofC);
      cell.trim.quad(f.P(s + q * (w + .1), y - .17, d + .13), f.P(s, pk - .14, d + .13), f.P(s, pk, d + .13), f.P(s + q * (w + .1), y - .03, d + .13), [0, 0], [1, 0], [1, 1], [0, 1], f.out, trim);
    }
    cell.trim.tri(f.P(s - w, y - .02, d), f.P(s + w, y - .02, d), f.P(s, pk - .04, d), [0, 0], [1, 0], [.5, .4], f.out, trim); f.flat('trim', s - w, s + w, y - .16, y, d + .01, trim);
  };

  for (const w of h.wings) {
    const [u0, u1, v0, v1] = w.b, eaves = floor + w.e, ridge = floor + w.r, two = w.e > 4, wallOf = k => w.paint === undefined ? WALL[k] : [WALL[k][0], C(w.paint)], mid = two ? floor + w.e * .52 : eaves;
    roofC = w.roof === undefined ? mainRoof : C(w.roof);
    const SIDES = { f: [[u0, v1], [u1, v1], u0, 1], r: [[u1, v1], [u1, v0], v1, -1], b: [[u1, v0], [u0, v0], u1, -1], l: [[u0, v0], [u0, v1], v0, 1] };
    for (const side in SIDES) {
      const upper = [];
      const [a, b, s0, sg] = SIDES[side], f = kit.face(at(...a), at(...b), dir(...{ f: [0, 1], b: [0, -1], l: [-1, 0], r: [1, 0] }[side]));
      f.flat(WALL[w.low][0] === 'tiles' ? 'brick' : w.low === 'board' ? 'brick' : WALL[w.low][0], 0, f.l, low - .5, floor, 0, soot);
      for (const st of two ? [0, 1] : [0]) {
        const [mat, col] = wallOf(st ? w.up : w.low), y0 = st ? mid : floor, y1 = st ? eaves : mid, out = mat === 'tiles' && st ? .05 : 0, cuts = [];
        for (const [sd, pos, s, width, n] of w.win || []) if (sd === side && s === st) cuts.push({ s: (pos - s0) * sg, half: width / 2, h0: y0 + (st ? .75 : .85), h1: Math.min(y1 - .14, y0 + (st ? 1.95 : 2.12)), n });
        if (!st) for (const [sd, pos, leaves] of w.doors || []) if (sd === side) cuts.push({ s: (pos - s0) * sg, half: leaves === 2 ? .85 : .5, h0: y0, h1: y0 + 2.12, door: leaves });
        if (!st) for (const [sd, pos, width] of w.garage || []) if (sd === side) cuts.push({ s: (pos - s0) * sg, half: width / 2, h0: y0 - .05, h1: y0 + 2.2, shut: true });
        cuts.sort((p, q) => p.s - q.s);
        let from = 0;
        for (const c of cuts) {
          const p = c.s - c.half, q = c.s + c.half;
          if (p < from || q > f.l) continue;
          if (kit.lite) { cell.pane(f.P, p, q, c.h0, c.h1, f.out); continue; }
          f.flat(mat, from, p, y0, y1, out, col); if (c.h0 > y0) f.flat(mat, p, q, y0, c.h0, out, col); f.flat(mat, p, q, c.h1, y1, out, col); from = q;
          if (st) upper.push([p - .1, q + .1]);
          if (c.door) doorway(f, c.s, c.half, c.h0, c.h1, mat, col, c.door); else if (c.shut) shutter(f, c.s, c.half, c.h0, c.h1, mat, col); else window_(f, c.s, c.half, c.h0, c.h1, c.n, mat, col);
        }
        f.flat(mat, from, f.l, y0, y1, out, col);
        if (st && out) f.ledge('tiles', 0, f.l, y0 - .1, y0, .11, hung); // bell-cast bottom course
        if (st && w.band && side === 'f') f.ledge('detail', 0, f.l, y0 - .12, y0 + .12, .05, white);
        if (!kit.lite && h.quoins && mat !== 'tiles') for (const e of [0, 1]) for (let y = y0, k = e; y < y1 - .05; y += .3, k++) { const q = k % 2 ? .44 : .23; f.flat('detail', e ? f.l - q : -.012, e ? f.l + .012 : q, y, Math.min(y1, y + .3), .022, white); }
      }
      if ((w.timber === side || w.timber === 'all') && two) for (let s = .1; s < f.l; s += .75) if (!upper.some(q => s + .13 > q[0] && s < q[1])) f.flat('trim', s, s + .13, mid, eaves, .03, C(0x2b211b));
      if ((w.timber === side || w.timber === 'all') && two) for (const y of [mid, eaves - .16]) f.flat('trim', 0, f.l, y, y + .14, .034, C(0x2b211b));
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
      for (let i = 2; i < P.length; i++) cell[RT].tri(P[0], P[i - 1], P[i], T[0], T[i - 1], T[i], n, roofC);
      cell.trim.quad(X(A0 - over, s * E, lo - .2), X(A1 + over, s * E, lo - .2), X(A1 + over, s * E, lo), X(A0 - over, s * E, lo), [0, 0], [1, 0], [1, 1], [0, 1], D(0, s), edge); // fascia
      cell.trim.quad(X(A0 - over, s * E, lo - .2), X(A1 + over, s * E, lo - .2), X(A1 + over, s * W, lo - .2), X(A0 - over, s * W, lo - .2), [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], trim); // soffit
      const g = s * (E + .05), G = [[A0 - over, lo - .02], [A1 + over, lo - .02]]; // gutter
      cell.trim.quad(X(G[0][0], g, lo - .13), X(G[1][0], g, lo - .13), X(G[1][0], g, lo - .02), X(G[0][0], g, lo - .02), [0, 0], [1, 0], [1, 1], [0, 1], D(0, s), dark);
    }
    for (const [type, A, s, r, f] of [[w.ends[0], A0, -1, r0, f0], [w.ends[1], A1, 1, r1, f1]]) {
      const [mat, col] = wallOf(w.gab), tw = TILE[mat], yT = lerp(lo, top, f), cT = E * (1 - f), o = D(s, 0), Aw = A + s * (mat === 'tiles' ? .05 : 0);
      if (f > 0) { // gable wall up to the shoulder, then white barge boards
        const y1 = f === 1 ? ridge : eaves + rise * f, c1 = W * (1 - f), p = [[-W, eaves], [W, eaves], ...(f === 1 ? [[0, y1]] : [[c1, y1], [-c1, y1]])];
        for (let i = 2; i < p.length; i++) cell[mat].tri(X(Aw, ...p[0]), X(Aw, ...p[i - 1]), X(Aw, ...p[i]), ...[p[0], p[i - 1], p[i]].map(q => [q[0] / tw, q[1] / tw]), o, col);
        for (const q of [-1, 1]) {
          cell.trim.quad(X(A + s * over, q * E, lo - .22), X(A + s * over, q * cT, yT - .22), X(A + s * over, q * cT, yT), X(A + s * over, q * E, lo), [0, 0], [1, 0], [1, 1], [0, 1], o, edge);
          cell.trim.quad(X(A + s * over, q * E, lo - .02), X(A + s * over, q * cT, yT - .02), X(A, q * cT, yT - .02), X(A, q * E, lo - .02), [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0], trim);
        }
      }
      if (f < 1) { // the hipped part
        const n = D(s, 0); n[1] = .8; const e = E * (1 - f), len = Math.hypot(top - yT, A + s * over - r);
        cell[RT].tri(X(A + s * over, -e, yT), X(A + s * over, e, yT), X(r, 0, top), [-e / t, 0], [e / t, 0], [0, len / t], n, roofC);
        cell.trim.quad(X(A + s * over, -e, yT - .16), X(A + s * over, e, yT - .16), X(A + s * over, e, yT), X(A + s * over, -e, yT), [0, 0], [1, 0], [1, 1], [0, 1], o, trim);
        for (const q of [-1, 1]) cell.tiles.quad(X(A + s * over, q * e, yT + .02), X(A + s * (over - .22), q * e, yT + .1), X(r, q * .1, top + .1), X(r, 0, top + .02), [0, 0], [.1, 0], [.1, 2], [0, 2], UP, pot);
      }
    }
    for (const q of [-1, 1]) cell[RT].quad(X(r0, q * .2, top - .1), X(r1, q * .2, top - .1), X(r1, 0, top + .1), X(r0, 0, top + .1), [0, 0], [(r1 - r0) / t, 0], [(r1 - r0) / t, .1], [0, .1], UP, roofC);

    if (w.eyebrow && !kit.lite) { // low curved dormer: tile-hung face, arched window, tiles sweeping over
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
    for (const [side, pos, type] of w.porches || []) porchAt(kit.face(at(...SIDES[side][0]), at(...SIDES[side][1]), dir(0, 1)), (pos - SIDES[side][2]) * SIDES[side][3], type);
    for (const [side, pos, width] of w.attic || []) { const [a, b, s0, sg] = SIDES[side], f = kit.face(at(...a), at(...b), dir(...{ f: [0, 1], b: [0, -1], l: [-1, 0], r: [1, 0] }[side])), y = eaves + (ridge - eaves) * .18; window_(f, (pos - s0) * sg, width / 2, y, y + Math.min(1.1, (ridge - eaves) * .36), width > 1 ? 2 : 1, WALL[w.gab][0], WALL[w.gab][1], true); }
    const on = side => { const [a, b, s0, sg] = SIDES[side], f = kit.face(at(...a), at(...b), dir(...{ f: [0, 1], b: [0, -1], l: [-1, 0], r: [1, 0] }[side])); return [f, pos => (pos - s0) * sg]; }, black = C(0x231d1a);
    for (const [side, pos, st, width, n] of w.win || []) if (st === 2) { const [f, m] = on(side), y = eaves + .2; window_(f, m(pos), width / 2, y, y + Math.min(1.25, (ridge - eaves) * .42), n, wallOf(w.gab)[0], wallOf(w.gab)[1], true); }
    for (const [side, list] of w.studs || []) { const [f, m] = on(side); for (const q of list) f.flat('trim', m(q) - .08, m(q) + .08, floor, eaves, .035, black); f.flat('trim', 0, f.l, eaves - .18, eaves, .036, black); }
    if (w.timberGab) for (const side of along ? ['l', 'r'] : ['f', 'b']) {
      const [f] = on(side), top = p => eaves + (ridge - eaves) * (1 - Math.abs(p / f.l * 2 - 1)) - .1;
      for (let p = .35; p < f.l; p += .5) if (top(p) > eaves + .15) f.flat('trim', p - .06, p + .06, eaves, top(p), .03, black);
      for (const k of [0, .38]) { const y = eaves + (ridge - eaves) * k, in_ = f.l * k / 2 + .1; f.flat('trim', in_, f.l - in_, y, y + .15, .036, black); }
    }
    for (const [side, pos, sill, width, hh] of w.lancets || []) { // pointed arch, glazed in strips
      const [f, m] = on(side), N = 10, s = m(pos), y0 = floor + sill, rise = width * .95, top = k => y0 + hh - rise + rise * Math.pow(1 - Math.pow(Math.abs(k / N * 2 - 1), 1.6), .62), P = k => s - width / 2 + width * k / N, frame = C(h.trim === 0x1a332b ? 0xf1efe8 : h.trim);
      if (kit.lite) { cell.pane(f.P, s - width / 2, s + width / 2, y0, y0 + hh - rise * .4, f.out); continue; }
      for (let k = 0; k < N; k++) {
        cell.glass.quad(f.P(P(k), y0, .02), f.P(P(k + 1), y0, .02), f.P(P(k + 1), top(k + 1), .02), f.P(P(k), top(k), .02), [k / N * .48 + .01, 0], [(k + 1) / N * .48 + .01, 0], [(k + 1) / N * .48 + .01, 1], [k / N * .48 + .01, 1], f.out, white);
        cell.trim.quad(f.P(P(k), top(k) - .05, .05), f.P(P(k + 1), top(k + 1) - .05, .05), f.P(P(k + 1), top(k + 1) + .1, .05), f.P(P(k), top(k) + .1, .05), [0, 0], [1, 0], [1, 1], [0, 1], f.out, frame);
      }
      for (const q of [-1, 1]) f.flat('trim', s + q * width / 2 - .05, s + q * width / 2 + .05, y0, y0 + hh - rise, .05, frame);
      f.flat('trim', s - .03, s + .03, y0, y0 + hh - .1, .045, frame); f.ledge('trim', s - width / 2 - .1, s + width / 2 + .1, y0 - .1, y0, .1, frame);
    }
    if (w.rooflights && !along && !kit.lite) for (const [side, pos] of w.rooflights) { const q = side === 'l' ? -1 : 1, y = c => lo + (E - c) * pitch + .06, c1 = E * .62, c2 = E * .38, n = D(0, q * pitch); n[1] = 1; cell.glass.quad(X(pos - .4, q * c1, y(c1)), X(pos + .4, q * c1, y(c1)), X(pos + .4, q * c2, y(c2)), X(pos - .4, q * c2, y(c2)), [0.01, 0], [.49, 0], [.49, 1], [.01, 1], n, white); }
    if (h.extras) for (const s of [-1, 1]) box('trim', ...(along ? [s < 0 ? u0 + .12 : u1 - .2, s < 0 ? u0 + .2 : u1 - .12, v1, v1 + .09] : [u1, u1 + .09, s < 0 ? v0 + .12 : v1 - .2, s < 0 ? v0 + .2 : v1 - .12]), low, eaves - .1, dark); // downpipes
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
  if (h.turret) { // belfry or bellcote with a spire
    const T = h.turret, n = T.sides, r = T.w / 2 / Math.cos(Math.PI / n), [mat] = WALL[T.wall], col = T.wall === 'board' ? C(h.hung) : WALL[T.wall][1], t = TILE[mat], tip = V(T.u, T.v, floor + T.top), rc = C(T.roof), ring = (k, q) => { const a = (k + .5) / n * Math.PI * 2; return [T.u + Math.cos(a) * r * q, T.v + Math.sin(a) * r * q]; };
    for (let k = 0; k < n; k++) {
      const a = ring(k, 1), b = ring(k + 1, 1), o = dir((a[0] + b[0]) / 2 - T.u, (a[1] + b[1]) / 2 - T.v), l = Math.hypot(b[0] - a[0], b[1] - a[1]), y0 = floor + T.y0, y1 = floor + T.y1, y2 = T.open ? y0 + (y1 - y0) * .35 : y1, u = [o[0], .3, o[2]];
      cell[mat].quad(V(...a, y0), V(...b, y0), V(...b, y2), V(...a, y2), [0, y0 / t], [l / t, y0 / t], [l / t, y2 / t], [0, y2 / t], o, col);
      if (T.open) { const p = ring(k, .92); box('trim', p[0] - .06, p[0] + .06, p[1] - .06, p[1] + .06, y0, y1, C(0xf1efe8)); }
      else if (T.sides > 4 && !kit.lite) { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], e = [(b[0] - a[0]) / l * .22, (b[1] - a[1]) / l * .22], g = q => [m[0] + e[0] * q + (m[0] - T.u) * .03, m[1] + e[1] * q + (m[1] - T.v) * .03]; cell.trim.quad(V(...g(-1), y1 - 2.6), V(...g(1), y1 - 2.6), V(...g(1), y1 - .7), V(...g(-1), y1 - .7), [0, 0], [1, 0], [1, 1], [0, 1], o, dark); }
      cell.stone ? cell.stone.tri(V(...ring(k, 1.14), y1), V(...ring(k + 1, 1.14), y1), tip, [0, 0], [1, 0], [.5, 4], u, rc) : 0;
    }
  }
  if (!kit.lite && kit.plate) {
    if (h.sign) { const g = h.sign, W = Math.max(...h.wings.filter(w => ({ f: 1, b: 1 })[g.side] ? g.pos >= w.b[0] && g.pos <= w.b[1] : g.pos >= w.b[2] && g.pos <= w.b[3]).map(w => ({ f: w.b[3], b: -w.b[2], l: -w.b[0], r: w.b[1] })[g.side])) + .08, p = { f: [g.pos, W], b: [g.pos, -W], l: [-W, g.pos], r: [W, g.pos] }[g.side], o = dir(...{ f: [0, 1], b: [0, -1], l: [-1, 0], r: [1, 0] }[g.side]); kit.plate(g, V(...p, floor + g.y), o); }
    if (h.post) { const g = h.post, y = world.heightAt(g.x, g.z), l = Math.hypot(...g.face), o = [g.face[0] / l, 0, g.face[1] / l], s = g.legs === 1 ? 1.15 : 1.7, hh = g.legs === 1 ? 1.35 : .8; kit.plate({ ...g, w: s, h: hh }, [g.x + o[0] * .06, y + g.h - hh / 2, g.z + o[2] * .06], o, true);
      const c = [g.x - h.c[0], g.z - h.c[1]], U = c[0] * ux + c[1] * uz, Q = c[0] * vx + c[1] * vz; for (const e of g.legs === 1 ? [0] : [-.75, .75]) { const px = U + (-o[2] * ux + o[0] * uz) * e, pz = Q + (-o[2] * vx + o[0] * vz) * e; box('trim', px - .06, px + .06, pz - .06, pz + .06, y - .3, y + g.h + .1, trim); } }
  }
  for (const g of h.piers || []) { const dx = g.x - h.c[0], dz = g.z - h.c[1], U = dx * ux + dz * uz, Q = dx * vx + dz * vz, y = world.heightAt(g.x, g.z), r = g.w / 2, wc = C(0xf1efe8), b = (q, a, z, m, c) => box(m, U - r * q, U + r * q, Q - r * q, Q + r * q, y + a, y + z, c); b(1.08, -.4, .5, 'brick', soot); b(1, .5, g.h - 1.1, 'render', wc); b(1.15, g.h - 1.1, g.h - .85, 'stone', wc); b(.5, g.h - .85, g.h - .65, 'stone', wc); b(.36, g.h - .65, g.h, 'stone', wc); }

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
