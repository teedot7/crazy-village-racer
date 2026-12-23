// Turns the measured roof shapes (data/houses.json) and the by-eye notes on each house (data/looks.json)
// into the same detailed house description that ashley.js uses, for every mapped house in the village.
import { rng, pointInPoly } from './geo.js';

const WALLS = {
  red_brick: ['brick'], orange_brick: ['orange'], yellow_brick: ['stock'], painted_brick: ['paint'], flint: ['flint'],
  render_white: ['render'], render_cream: ['cream'], hung_tile: ['hung'], board_white: ['wboard'], board_black: ['bboard'], timber_frame: ['render', true],
};
const ROOF = { red_tile: [0x8d4a38, 0x9a5240, 0x84503c], brown_tile: [0x6b4c3e, 0x75483a, 0x5f463b], slate: [0x585c66, 0x636873, 0x50545e], grey_tile: [0x6d6f72, 0x77756f], thatch: [0xf6ecd6, 0xe9dcc0], metal: [0x5d6a62, 0x6f7478] };
const FRAME = { white: 0xf4f2ec, cream: 0xe8dfc4, black: 0x2a2826, brown: 0x5a3d2a, grey: 0x7d8387, green: 0x3e5a48 };
const DOORS = [0x2f5d50, 0x7a2b2b, 0x2c3e66, 0x2b2b2b, 0x8a6a45, 0x5c2323, 0x26303e];
const pick = (R, a) => a[(R() * a.length) | 0];
const MIX = [ // what an unseen house probably looks like here
  { low: 'red_brick', up: 'red_brick', roof: 'red_tile' }, { low: 'red_brick', up: 'hung_tile', roof: 'brown_tile' }, { low: 'red_brick', up: 'red_brick', roof: 'brown_tile', quoins: true },
  { low: 'render_white', up: 'render_white', roof: 'brown_tile' }, { low: 'flint', up: 'flint', roof: 'red_tile', quoins: true }, { low: 'orange_brick', up: 'orange_brick', roof: 'brown_tile' }, { low: 'red_brick', up: 'render_cream', roof: 'slate' },
];

export function createVillage(world) {
  const shapes = world.shapes || {}, looks = world.looks?.houses || {}, cells = new Map(), K = 24, seen = [];
  for (const b of world.buildings) {
    const xs = b.poly.map(p => p[0]), zs = b.poly.map(p => p[1]);
    for (let i = Math.floor(Math.min(...xs) / K); i <= Math.floor(Math.max(...xs) / K); i++) for (let j = Math.floor(Math.min(...zs) / K); j <= Math.floor(Math.max(...zs) / K); j++) { const k = i + ',' + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); }
    if (looks[b.id]?.low && (looks[b.id].sure ?? 1) >= .4) seen.push([b.poly[0][0], b.poly[0][1], looks[b.id]]);
  }
  const neighbour = (x, z, self) => (cells.get(Math.floor(x / K) + ',' + Math.floor(z / K)) || []).some(b => b !== self && pointInPoly(x, z, b.poly));
  const lookOf = (b, R) => {
    const own = looks[b.id];
    if (own?.low || own?.up) return own;
    const near = seen.map(s => [Math.hypot(s[0] - b.poly[0][0], s[1] - b.poly[0][1]), s[2]]).filter(s => s[0] < 260).sort((p, q) => p[0] - q[0]).slice(0, 5);
    const base = near.length && R() < .75 ? pick(R, near)[1] : pick(R, MIX);
    return { ...base, door: undefined, porch: undefined, note: undefined, ...own };
  };

  /** the description for one mapped building, or null when there is no measured shape */
  return function specFor(b) {
    const s = shapes[b.id];
    if (!s || !s.w?.length || b.trimmed) return null;
    const R = rng(Math.abs(b.id) % 1e9 + 5), [sx, sz] = b.slid || [0, 0], c = [s.c[0] + sx, s.c[1] + sz], v = s.v;
    const total = s.w.reduce((t, w) => t + (w[1] - w[0]) * (w[3] - w[2]), 0), out = b.kind === 'garage' || b.kind === 'shed' || (total < 48 && s.w[0][4] < 3.4), barn = b.kind === 'barn' || b.kind === 'stable' || b.kind === 'farm_auxiliary';
    const k = lookOf(b, R), low = WALLS[k.low || k.up] || WALLS.red_brick, up = WALLS[k.up || k.low] || low, gab = WALLS[k.gab || k.up || k.low] || up, roof = barn && !looks[b.id] ? 'brown_tile' : ROOF[k.roof] ? k.roof : 'red_tile';
    const h = {
      c, v, roof: pick(R, ROOF[roof]), thatch: roof === 'thatch', hung: pick(R, [0xa65f48, 0x9c5843, 0xb0674e]), trim: FRAME[k.trim] ?? (R() < .8 ? FRAME.white : FRAME.cream), door: k.door ? parseInt(String(k.door).replace('#', ''), 16) || 0x3a2a20 : pick(R, DOORS),
      sashes: k.win === 'sash', leaded: k.win === 'leaded', quoins: k.quoins ?? false, head: true, wings: [], stacks: [], seed: R, extras: !out && !barn,
    };
    const at = (U, V) => [c[0] + v[1] * U + v[0] * V, c[1] - v[0] * U + v[1] * V], W = s.w, bay = 2.9 + R() * .5, ww = h.sashes ? 1 : 1.3;
    const free = (i, side) => { // stretches of one wall not buried in another wing or a neighbour
      const [u0, u1, v0, v1, e] = W[i], along = side === 'f' || side === 'b', a = along ? u0 : v0, z = along ? u1 : v1, runs = [];
      let from = null;
      for (let q = a + .2; q <= z - .1; q += .4) {
        const p = side === 'f' ? [q, v1 + .5] : side === 'b' ? [q, v0 - .5] : side === 'l' ? [u0 - .5, q] : [u1 + .5, q];
        const hid = W.some((w, j) => j !== i && w[4] >= Math.min(e, 4) - .8 && p[0] > w[0] && p[0] < w[1] && p[1] > w[2] && p[1] < w[3]) || neighbour(...at(p[0], p[1]), b);
        if (!hid && from === null) from = q; if ((hid || q + .4 > z - .1) && from !== null) { if (q - from > 1.1) runs.push([from - .2, hid ? q - .2 : z]); from = null; }
      }
      return runs;
    };
    // the door goes on the longest open stretch furthest forward
    let door = null;
    W.forEach((w, i) => { for (const r of free(i, 'f')) { const score = Math.min(r[1] - r[0], 7) + w[3] * .5 + (i === 0 ? 2 : 0); if (r[1] - r[0] > 1.6 && (!door || score > door.score)) door = { i, r, score }; } });
    W.forEach((w, i) => {
      const [u0, u1, v0, v1, e, r, ax, e0, e1] = w, two = e > 4, kinds = ['gable', 'half', 'hip'], area = (u1 - u0) * (v1 - v0);
      const g = { b: [u0, u1, v0, v1], e, r: Math.max(r, e + .05), ax: ax ? 'v' : 'u', ends: [kinds[e0] || 'gable', kinds[e1] || 'gable'], low: barn ? 'bboard' : low[0], up: barn ? 'bboard' : up[0], gab: barn ? 'bboard' : gab[0], win: [], doors: [], garage: [], porches: [], attic: [], timber: (up[1] || low[1]) && !barn ? 'all' : undefined };
      if (out || barn) {
        const f = free(i, 'f')[0], wide = f ? f[1] - f[0] : 0;
        if (i === 0 && wide > 2.6) g.garage.push(['f', (f[0] + f[1]) / 2, Math.min(barn ? 3.4 : wide > 5.4 ? 4.6 : 2.4, wide - .5)]);
        else if (i === 0 && f) g.doors.push(['f', (f[0] + f[1]) / 2, 1]);
        if (!barn) for (const sd of ['l', 'r']) for (const q of free(i, sd).slice(0, 1)) if (q[1] - q[0] > 3 && R() < .6) g.win.push([sd, (q[0] + q[1]) / 2, 0, 1, 2]);
        h.wings.push(g); return;
      }
      // a low side wing with a wide front is usually the garage
      const garage = k.garage !== false && i > 0 && !two && u1 - u0 > 2.9 && u1 - u0 < 7.5 && free(i, 'f').some(q => q[1] - q[0] > 2.8) && (k.garage || R() < .55) && !h.wings.some(x => x.garage.length);
      for (const side of ['f', 'b', 'l', 'r']) for (const run of free(i, side)) {
        const L = run[1] - run[0], n = Math.max(1, Math.round(L / bay)), bw = L / n;
        if (side === 'f' && garage && L > 2.8) { g.garage.push(['f', (run[0] + run[1]) / 2, Math.min(4.7, L - .5)]); continue; }
        const dk = door && door.i === i && side === 'f' && door.r[0] === run[0] ? (n >> 1) : -1;
        for (let q = 0; q < n; q++) {
          const pos = run[0] + (q + .5) * bw, room = bw - .7;
          if (room < .55) continue;
          if (q === dk) {
            g.doors.push(['f', pos, 1]);
            const porch = k.porch || (R() < .55 ? pick(R, ['hood', 'gable', 'leanto']) : 'none'); if (porch !== 'none') g.porches.push(['f', pos, porch]);
          } else if (side === 'f' || side === 'b' || R() < .6) { const x = Math.min(room, side === 'f' || side === 'b' ? ww + .3 : 1); g.win.push([side, pos, 0, x, x > 1.4 ? 3 : x > .8 ? 2 : 1]); }
          if (side === 'b' && i === 0 && q === n - 1 && n > 1) { g.win.pop(); g.win.push(['b', pos, 0, Math.min(room, 2.1), 3]); }
          if (two && (side === 'f' || side === 'b' || R() < .6)) { const x = Math.min(room, side === 'f' || side === 'b' ? ww : .9); g.win.push([side, pos, 1, x, x > 1.1 && !h.sashes ? 3 : x > .7 ? 2 : 1]); }
        }
      }
      // rooms in the roof
      const rise = r - e, across = ax ? u1 - u0 : v1 - v0;
      if (rise > 2.9) for (const [en, sd] of ax ? [[e0, 'b'], [e1, 'f']] : [[e0, 'l'], [e1, 'r']]) if (!en && free(i, sd).some(q => q[1] - q[0] > across * .8)) g.attic.push([sd, (ax ? u0 + u1 : v0 + v1) / 2, two ? .8 : 1.3]);
      if (!two && !ax && rise > 2.6 && area > 40 && free(i, 'f').length) { const L = u1 - u0, n = L > 11 ? 2 : 1; g.dormer = Array.from({ length: n }, (_, q) => [u0 + L * (q + .5) / n + (n > 1 ? (q ? .4 : -.4) : 0), 1.5]); }
      h.wings.push(g);
    });
    if (!out && !barn) for (const [u, w, y] of (s.s || []).slice(0, k.stacks ?? 9)) { const m = W[0], a = !!m[6]; h.stacks.push([u, w, a ? .95 : .65, a ? .65 : .95, y]); }
    return h;
  };
}

/** gravel drives to garages and paved paths to front doors; they are remembered in world._drives so that hedges leave a gap */
export function layDrives(world, kit, houses) {
  const FOOT = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'bridleway', 'track']), out = world._drives = [], UP = [0, 1, 0], white = new kit.THREE.Color(0xffffff);
  const blocked = (near, x, z, self) => near.some(b => b !== self && Math.abs(b.poly[0][0] - x) < 60 && Math.abs(b.poly[0][1] - z) < 60 && pointInPoly(x, z, b.poly));
  for (const { h, b } of houses) {
    const near = world.buildings.filter(o => Math.abs(o.poly[0][0] - h.c[0]) < 160 && Math.abs(o.poly[0][1] - h.c[1]) < 160); // a drive is at most 32 m long
    const at = (U, V) => [h.c[0] + h.v[1] * U + h.v[0] * V, h.c[1] - h.v[0] * U + h.v[1] * V];
    for (const kind of ['garage', 'doors']) {
      const w = h.wings.find(w => w[kind]?.some(q => q[0] === 'f')); if (!w) continue;
      const pos = w[kind].find(q => q[0] === 'f')[1], a = at(pos, w.b[3] + .3), n = world.nearestRoad(a[0], a[1], r => !FOOT.has(r.kind)); if (!n) continue;
      const d = Math.hypot(n.x - a[0], n.z - a[1]), half = (n.road?.width || n.r?.width || 5) / 2, len = d - half;
      if (len < 2 || len > (kind === 'garage' ? 32 : 18)) continue;
      const ux = (n.x - a[0]) / d, uz = (n.z - a[1]) / d;
      if (ux * h.v[0] + uz * h.v[1] < .45) continue; // the road is not in front
      const W = kind === 'garage' ? 1.5 : .55, N = Math.max(1, Math.round(len / 1.5)), mat = kind === 'garage' ? 'gravel' : 'paving', t = kit.TILE[mat], px = -uz * W, pz = ux * W;
      let ok = true; for (let i = 0; i <= N && ok; i++) if (blocked(near, a[0] + ux * len * i / N, a[1] + uz * len * i / N, b)) ok = false;
      if (!ok) continue;
      const cell = kit.use(a[0], a[1]), P = (i, s) => { const x = a[0] + ux * len * i / N + px * s, z = a[1] + uz * len * i / N + pz * s; return [x, world.heightAt(x, z) + .07, z]; };
      for (let i = 0; i < N; i++) { const q = [P(i, -1), P(i + 1, -1), P(i + 1, 1), P(i, 1)]; cell[mat].quad(...q, ...q.map(p => [p[0] / t, p[2] / t]), UP, white); }
      out.push({ a, b: [a[0] + ux * len, a[1] + uz * len], half: W });
    }
  }
}
