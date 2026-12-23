// Garden walls, fences and street furniture from the Street View survey (hedges are planted in nature.js).
const SOFT = new Set(['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'bridleway']);
const HEIGHT = { brick_wall: 1.5, flint_wall: 1.5, close_board: 1.7, picket: .95, post_rail: 1.15, iron_rail: 1.1 };
const BAY = { brick_wall: 3, flint_wall: 3, close_board: 2.4, picket: 2.4, post_rail: 2.2, iron_rail: 2.4 };
/** metres beyond the edge of a carriageway that anything solid must keep */
const KEEP = .7, RAD = .4, GRID = 32, UP = [0, 1, 0], DOWN = [0, -1, 0];
const num = Number.isFinite;

function seeded(a) {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** distance to the nearest drivable edge (negative on the carriageway) and the nearest point on its centreline */
function roadIndex(world) {
  const grid = new Map();
  const add = (a, b, half) => {
    if (!a || !b || !num(a[0] + a[1] + b[0] + b[1])) return;
    const m = half + 8, s = { a, b, half };
    for (let i = Math.floor((Math.min(a[0], b[0]) - m) / GRID); i <= Math.floor((Math.max(a[0], b[0]) + m) / GRID); i++)
      for (let j = Math.floor((Math.min(a[1], b[1]) - m) / GRID); j <= Math.floor((Math.max(a[1], b[1]) + m) / GRID); j++) {
        const k = i + ',' + j;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(s);
      }
  };
  for (const r of world?.roads || []) if (!SOFT.has(r.kind)) for (let i = 1; i < (r.pts?.length || 0); i++) add(r.pts[i - 1], r.pts[i], (r.width || 5) / 2);
  for (const c of world?.circuits || []) for (let i = 0, n = c.pts?.length || 0; i < n; i++) add(c.pts[i], c.pts[(i + 1) % n], (c.width || 7) / 2);
  return (x, z) => {
    let d = Infinity, px = x, pz = z - 1;
    for (const { a, b, half } of grid.get(Math.floor(x / GRID) + ',' + Math.floor(z / GRID)) || []) {
      const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      const qx = a[0] + dx * t, qz = a[1] + dz * t, e = Math.hypot(x - qx, z - qz) - half;
      if (e < d) { d = e; px = qx; pz = qz; }
    }
    return { d, px, pz };
  };
}

/** drop vertices that stray less than `tol` from the line (keeps the vertex budget on dense input) */
function simplify(p, tol) {
  if (p.length < 3) return p;
  const a = p[0], b = p[p.length - 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  let worst = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const t = l2 ? Math.max(0, Math.min(1, ((p[i][0] - a[0]) * dx + (p[i][1] - a[1]) * dz) / l2)) : 0, d = Math.hypot(p[i][0] - a[0] - dx * t, p[i][1] - a[1] - dz * t);
    if (d > worst) { worst = d; at = i; }
  }
  return worst > tol ? [...simplify(p.slice(0, at + 1), tol).slice(0, -1), ...simplify(p.slice(at), tol)] : [a, b];
}

/** the parts of a polyline that stay off the roads; cut0/cut1 mark ends made by a road */
function clearRuns(pts, clear) {
  const runs = [];
  let run = null, blocked = false;
  const push = p => { const l = run.pts[run.pts.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > .05) run.pts.push(p); };
  const end = cut => { if (run) { run.cut1 = cut; if (run.pts.length > 1) runs.push(run); run = null; } };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / .25));
    let last = null;
    for (let k = i > 1 ? 1 : 0; k <= n; k++) {
      const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n];
      if (clear(p[0], p[1]).d >= KEEP) {
        if (!run) { run = { pts: [], cut0: blocked }; push(p); }
        last = p;
        if (k === n) push(p);
        blocked = false;
      } else {
        if (run && last) push(last);
        end(true); blocked = true; last = null;
      }
    }
  }
  end(false);
  return runs.filter(r => r.pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0, 0) > .5);
}

export function buildBoundaries(kit, edges, misc) {
  const { THREE, world, use, TILE = {} } = kit, group = new THREE.Group(), colliders = [];
  group.name = 'boundaries';
  const C = x => new THREE.Color(x), Y = (x, z) => { const y = world.heightAt(x, z); return num(y) ? y : 0; };
  const clear = roadIndex(world);
  const collide = (x, z, r = RAD) => { if (clear(x, z).d >= r + .3 - 1e-6) colliders.push({ x, z, r }); };
  const white = C(0xffffff), coping = C(0x9c8f86), band = C(0xd8c4b8), iron = C(0x1d1f20), red = C(0xb3141b), black = C(0x17181a), cream = C(0xe9e6da), glass = C(0x2a3538), oakDark = C(0x4a3a2a), wire = C(0x222222), steel = C(0x8d9295);
  const WOOD = [0x8d8272, 0x9a8d7b, 0x7f7566, 0x8c745a, 0x776a58].map(C), OAK = [0x9b8c74, 0x8a7a62, 0xa59880, 0x7e715e].map(C), PAINT = [0xf1efe6, 0xe8e6dc, 0xecebe4].map(C);

  let cell;
  const at = (x, z) => (cell = use(x, z));
  const tileOf = name => TILE[name] || (name === 'detail' ? TILE.brick || 1.8 : 1);
  /** quad from four [x,y,z]; UVs are planar metres, or turned a quarter so weatherboard courses stand upright */
  const quad = (name, a, b, c, d, hint, col, turned = false) => {
    const t = tileOf(name), flat = Math.abs(hint[1]) > .5, along = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? 0 : 2;
    const uv = p => flat ? [p[0] / t, p[2] / t] : turned ? [p[1] / t, p[along] / t] : [p[along] / t, p[1] / t];
    cell[name].quad(a, b, c, d, uv(a), uv(b), uv(c), uv(d), hint, col);
  };
  /**
   * Oriented box: centre (x,z), axis (ux,uz), length L, width W, from y0 to y1. rise0/rise1 lift either end (sloping rails).
   * o.ends=false leaves the end faces off, o.top=false the top, o.under adds the underside.
   */
  const box = (name, x, z, ux, uz, L, W, y0, y1, col, o = {}) => {
    const hx = ux * L / 2, hz = uz * L / 2, wx = -uz * W / 2, wz = ux * W / 2, r0 = o.rise0 || 0, r1 = o.rise1 || 0;
    const c = [[x - hx - wx, r0, z - hz - wz], [x + hx - wx, r1, z + hz - wz], [x + hx + wx, r1, z + hz + wz], [x - hx + wx, r0, z - hz + wz]];
    const P = (i, y) => [c[i][0], y + c[i][1], c[i][2]], side = (i, j, hint) => quad(name, P(i, y0), P(j, y0), P(j, y1), P(i, y1), hint, col, o.turned);
    side(0, 1, [uz, 0, -ux]); side(2, 3, [-uz, 0, ux]);
    if (o.ends !== false) { side(1, 2, [ux, 0, uz]); side(3, 0, [-ux, 0, -uz]); }
    if (o.top !== false) quad(name, P(0, y1), P(1, y1), P(2, y1), P(3, y1), UP, col);
    if (o.under) quad(name, P(0, y0), P(1, y0), P(2, y0), P(3, y0), DOWN, col);
  };
  /** upright square post */
  const post = (name, x, z, ux, uz, w, y0, y1, col, o) => box(name, x, z, ux, uz, w, w, y0, y1, col, o);
  const pyramid = (name, x, z, ux, uz, w, y, h, col) => {
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + (ux * a - uz * b) * w / 2, y, z + (uz * a + ux * b) * w / 2]), tip = [x, y + h, z];
    c.forEach((a, i) => { const b = c[(i + 1) % 4]; cell[name].tri(a, b, tip, [0, 0], [1, 0], [.5, 1], [(a[0] + b[0]) / 2 - x, w / 2, (a[2] + b[2]) / 2 - z], col); });
  };
  /** n-sided upright drum, with a lid */
  const drum = (name, x, z, r0, r1, y0, y1, n, col, lid = true) => {
    const P = (i, r, y) => [x + Math.cos(i / n * 6.2832) * r, y, z + Math.sin(i / n * 6.2832) * r];
    for (let i = 0; i < n; i++) {
      const a = (i + .5) / n * 6.2832;
      cell[name].quad(P(i, r0, y0), P(i + 1, r0, y0), P(i + 1, r1, y1), P(i, r1, y1), [0, 0], [1, 0], [1, 1], [0, 1], [Math.cos(a), 0, Math.sin(a)], col);
      if (lid) cell[name].tri(P(i, r1, y1), P(i + 1, r1, y1), [x, y1, z], [0, 0], [1, 0], [.5, 1], UP, col);
    }
  };

  /* ---- walls and fences ---- */
  function boundary(type, run, h, R) {
    // nodes: run vertices, long stretches split into bays, more of them on steep ground
    const nodes = [run.pts[0]];
    for (let i = 1; i < run.pts.length; i++) {
      const a = run.pts[i - 1], b = run.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(1, Math.ceil(l / BAY[type] - .1), Math.min(Math.ceil(l / 1), Math.ceil(Math.abs(Y(...b) - Y(...a)) / .35)));
      for (let k = 1; k <= n; k++) nodes.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    const bays = [];
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1], b = nodes[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < .05) continue;
      const ya = Y(...a), yb = Y(...b), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, ym = Y(x, z);
      bays.push({ a, b, l, x, z, ux: (b[0] - a[0]) / l, uz: (b[1] - a[1]) / l, ya, yb, low: Math.min(ya, yb, ym), mid: Math.max((ya + yb) / 2, ym) });
    }
    if (!bays.length) return;
    const wall = type === 'brick_wall' || type === 'flint_wall';
    // solid bays: a level top that steps with the ground
    for (const s of bays) {
      at(s.x, s.z);
      const { x, z, ux, uz, l, low, mid, ya, yb } = s, top = mid + h;
      if (wall) {
        const brick = type === 'brick_wall', capH = brick ? .1 : .16;
        box(brick ? 'brick' : 'flint', x, z, ux, uz, l, brick ? .24 : .34, low - .35, top - capH, white, { top: false, ends: false });
        box(brick ? 'brick' : 'brick', x, z, ux, uz, l, brick ? .34 : .4, top - capH, top, brick ? coping : band, { ends: true, top: true });
      } else if (type === 'close_board') {
        const col = WOOD[(R() * WOOD.length) | 0];
        box('board', x, z, ux, uz, l, .05, low + .12, top - .05, col, { top: false, turned: true, ends: false });
        box('trim', x, z, ux, uz, l, .06, low - .15, mid + .18, WOOD[2], { ends: false }); // gravel board
        box('trim', x, z, ux, uz, l, .1, top - .06, top, WOOD[0]); // capping
      } else if (type === 'picket') {
        const col = PAINT[(R() * PAINT.length) | 0], nx = -uz, nz = ux, slope = { rise0: ya - mid, rise1: yb - mid, ends: false };
        for (const v of [.22, .7]) box('trim', x - nx * .035, z - nz * .035, ux, uz, l, .035, mid + h * v, mid + h * v + .075, col, slope);
        const n = Math.max(1, Math.round(l / .15));
        for (let k = 0; k < n; k++) {
          const t = (k + .5) / n, px = s.a[0] + ux * l * t, pz = s.a[1] + uz * l * t, py = Y(px, pz);
          const P = (d, y) => [px + ux * d, y, pz + uz * d], a = P(-.038, py - .02), b = P(.038, py - .02), c = P(.038, py + h - .08), d = P(-.038, py + h - .08);
          const hint = [nx, 0, nz];
          cell.trim.quad(a, b, c, d, [0, 0], [1, 0], [1, 1], [0, 1], hint, col);
          cell.trim.tri(d, c, P(0, py + h), [0, 0], [1, 0], [.5, 1], hint, col);
        }
      } else if (type === 'post_rail') {
        for (const v of h > 1 ? [.36, .64, .9] : [.45, .85]) {
          const j0 = (R() - .5) * .07, j1 = (R() - .5) * .07;
          box('trim', x, z, ux, uz, l, .05 + R() * .02, mid + h * v - .05, mid + h * v + .05, OAK[(R() * OAK.length) | 0], { rise0: ya - mid + j0, rise1: yb - mid + j1, ends: false, under: true });
        }
      } else {
        const slope = { rise0: ya - mid, rise1: yb - mid, ends: false };
        for (const v of [.15, h - .14]) box('trim', x, z, ux, uz, l, .035, mid + v, mid + v + .035, iron, slope);
        const n = Math.max(1, Math.round(l / .13));
        for (let k = 0; k < n; k++) {
          const t = (k + .5) / n, px = s.a[0] + ux * l * t, pz = s.a[1] + uz * l * t, py = ya + (yb - ya) * t;
          quad('trim', [px - ux * .011, py - .1, pz - uz * .011], [px + ux * .011, py - .1, pz + uz * .011], [px + ux * .011, py + h, pz + uz * .011], [px - ux * .011, py + h, pz - uz * .011], [-uz, 0, ux], iron);
        }
      }
    }
    // piers and posts at every bay joint; heavier ones where a road or drive cuts the line
    for (let i = 0; i <= bays.length; i++) {
      const p = bays[i - 1], q = bays[i], s = q || p, [x, z] = q ? q.a : p.b, gate = (i === 0 && run.cut0) || (i === bays.length && run.cut1);
      const y = Y(x, z), low = Math.min(y, p?.low ?? y, q?.low ?? y), high = Math.max(p ? p.mid : -Infinity, q ? q.mid : -Infinity), { ux, uz } = s;
      at(x, z);
      if (wall) {
        const w = gate ? .48 : .38, top = high + h + (gate ? .25 : .1);
        post('brick', x, z, ux, uz, w, low - .35, top, white, { top: false });
        post('brick', x, z, ux, uz, w + .09, top, top + .09, coping);
        if (gate) pyramid('brick', x, z, ux, uz, w + .02, top + .09, .14, coping);
      } else if (type === 'close_board') {
        const w = gate ? .17 : .11;
        post('trim', x, z, ux, uz, w, low - .3, high + h + (gate ? .18 : .08), WOOD[2]);
        if (gate) pyramid('trim', x, z, ux, uz, w + .04, high + h + .18, .09, WOOD[0]);
      } else if (type === 'picket') {
        const w = gate ? .13 : .085;
        post('trim', x, z, ux, uz, w, low - .3, y + h + (gate ? .14 : .01), PAINT[0]);
        if (gate) pyramid('trim', x, z, ux, uz, w + .03, y + h + .14, .08, PAINT[0]);
      } else if (type === 'post_rail') {
        const w = gate ? .18 : .11 + R() * .035, a = R() - .5;
        post('trim', x, z, ux * Math.cos(a * .5) - uz * Math.sin(a * .5), uz * Math.cos(a * .5) + ux * Math.sin(a * .5), w, low - .3, y + h + (gate ? .2 : .02 + R() * .08), OAK[(R() * OAK.length) | 0]);
      } else {
        const w = gate ? .09 : .045;
        post('trim', x, z, ux, uz, w, low - .3, y + h + (gate ? .15 : .04), iron);
        if (gate) pyramid('trim', x, z, ux, uz, w + .03, y + h + .15, .1, iron);
      }
    }
    // colliders, evenly along the run
    for (let i = 0; i < bays.length; i++) {
      const s = bays[i], n = Math.max(1, Math.ceil(s.l / 1.2));
      for (let k = i ? 1 : 0; k <= n; k++) collide(s.a[0] + (s.b[0] - s.a[0]) * k / n, s.a[1] + (s.b[1] - s.a[1]) * k / n);
    }
  }

  for (const e of Array.isArray(edges) ? edges : []) {
    const type = e?.type;
    if (!Object.hasOwn(HEIGHT, type) || !Array.isArray(e.pts)) continue;
    const pts = e.pts.filter(p => Array.isArray(p) && num(p[0]) && num(p[1]));
    if (pts.length < 2) continue;
    const h = num(e.h) && e.h > 0 ? Math.max(.4, Math.min(3.5, e.h)) : HEIGHT[type];
    const R = seeded(Math.round(pts[0][0] * 13 + pts[0][1] * 7919));
    for (const run of clearRuns(simplify(pts, .1), clear)) boundary(type, run, h, R);
  }

  /* ---- street furniture ---- */
  const items = (Array.isArray(misc) ? misc : []).filter(m => m && num(m.x) && num(m.z) && clear(m.x, m.z).d >= KEEP);
  const signs = [];
  /** forward and right vectors: heading if given, otherwise facing the nearest road */
  const frame = m => {
    let fx, fz;
    if (num(m.heading)) { const a = m.heading * Math.PI / 180; fx = Math.sin(a); fz = -Math.cos(a); }
    else { const n = clear(m.x, m.z), l = Math.hypot(n.px - m.x, n.pz - m.z) || 1; fx = (n.px - m.x) / l; fz = (n.pz - m.z) / l; }
    return { fx, fz, rx: -fz, rz: fx };
  };
  const poles = items.filter(m => m.type === 'telegraph_pole');
  /** unit vector across the wires at a pole */
  const armDir = new Map();
  for (let i = 0; i < poles.length; i++) {
    const near = [poles[i - 1], poles[i + 1]].filter(p => p && Math.hypot(p.x - poles[i].x, p.z - poles[i].z) < 70);
    if (!near.length) continue;
    const a = near[0], b = near[1] || poles[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    armDir.set(poles[i], [-(b.z - a.z) / l, (b.x - a.x) / l]);
  }

  for (const m of items) {
    const { x, z } = m, { fx, fz, rx, rz } = frame(m), y = Y(x, z);
    /** point `f` metres forward and `r` right of the item */
    const P = (f, r = 0) => [x + fx * f + rx * r, z + fz * f + rz * r];
    /** box set in the item's frame: width across, depth front to back */
    const part = (name, f, r, width, depth, y0, y1, col, o) => box(name, ...P(f, r), rx, rz, width, depth, y + y0, y + y1, col, o);
    at(x, z);
    if (m.type === 'lamp') {
      drum('trim', x, z, .09, .08, y - .3, y + 1, 6, iron);
      drum('trim', x, z, .055, .04, y + 1, y + 5, 6, iron);
      part('trim', .35, 0, .05, .8, 4.94, 5.01, iron, { under: true });
      part('trim', .8, 0, .2, .46, 4.86, 5, steel);
      part('trim', .82, 0, .15, .32, 4.81, 4.86, cream, { under: true });
      collide(x, z);
    } else if (m.type === 'postbox') {
      if (/lamp|wall|small/i.test(m.text || '')) {
        drum('trim', x, z, .05, .05, y - .2, y + 1, 6, black);
        part('trim', 0, 0, .28, .34, 1, 1.45, red, { under: true });
        drum('trim', x, z, .2, .02, y + 1.45, y + 1.55, 8, red);
        part('trim', .172, 0, .18, .008, 1.33, 1.355, black);
        part('trim', .172, 0, .14, .008, 1.1, 1.22, cream);
      } else {
        drum('trim', x, z, .27, .27, y - .2, y + .22, 12, black, false);
        drum('trim', x, z, .25, .25, y + .22, y + 1.35, 12, red, false);
        drum('trim', x, z, .31, .31, y + 1.35, y + 1.44, 12, red);
        drum('trim', x, z, .29, .04, y + 1.44, y + 1.58, 12, red);
        part('trim', .25, 0, .22, .03, 1.14, 1.18, black);
        part('trim', .25, 0, .16, .025, .78, 1, cream);
      }
      collide(x, z);
    } else if (m.type === 'phonebox') {
      part('trim', 0, 0, 1, 1, -.2, .14, black);
      part('trim', 0, 0, .9, .9, .14, 2.3, red, { top: false });
      // glazing on all four sides, with red glazing bars
      for (const [ax, az] of [[fx, fz], [-fx, -fz], [rx, rz], [-rx, -rz]]) {
        const sx = -az, sz = ax, pane = (name, off, w, y0, y1, col) => quad(name, ...[[-w, y0], [w, y0], [w, y1], [-w, y1]].map(([s, v]) => [x + ax * off + sx * s, y + v, z + az * off + sz * s]), [ax, 0, az], col);
        pane('trim', .455, .3, .5, 1.98, glass);
        for (let v = .71; v < 1.9; v += .21) pane('trim', .459, .3, v, v + .025, red);
        for (const s of [-.1, .1]) quad('trim', ...[[s - .012, .5], [s + .012, .5], [s + .012, 1.98], [s - .012, 1.98]].map(([q, v]) => [x + ax * .46 + sx * q, y + v, z + az * .46 + sz * q]), [ax, 0, az], red);
        pane('trim', .455, .3, 2.08, 2.22, cream); // TELEPHONE lamp
      }
      part('trim', 0, 0, .96, .96, 2.3, 2.38, red, { under: true });
      pyramid('trim', x, z, rx, rz, .9, y + 2.38, .24, red);
      for (const r of [-.25, .25]) for (const f of [-.25, .25]) collide(...P(f, r));
    } else if (m.type === 'bus_stop') {
      drum('trim', x, z, .04, .04, y - .3, y + 2.7, 6, steel);
      part('trim', 0, .22, .42, .04, 2.28, 2.68, C(0x1d4f9c), { under: true });
      part('trim', .023, .22, .28, .008, 2.42, 2.54, cream);
      part('trim', .05, 0, .26, .05, 1.15, 1.55, cream);
      collide(x, z);
    } else if (m.type === 'bench') {
      for (const r of [-.68, .68]) {
        part('trim', .17, r, .07, .07, -.2, .43, oakDark);
        part('trim', -.2, r, .07, .07, -.2, .9, oakDark);
        part('trim', 0, r, .07, .44, .6, .65, oakDark, { under: true });
      }
      for (const f of [-.12, .02, .16]) part('trim', f, 0, 1.55, .11, .43, .47, OAK[1], { under: true });
      for (const v of [.58, .75]) part('trim', -.2, 0, 1.55, .04, v, v + .11, OAK[0], { under: true });
      for (const r of [-.5, .5]) collide(...P(0, r));
    } else if (m.type === 'telegraph_pole') {
      const [ax, az] = armDir.get(m) || [rx, rz];
      drum('trim', x, z, .14, .09, y - .5, y + 8, 7, oakDark);
      box('trim', x, z, ax, az, 1.3, .08, y + 7.6, y + 7.7, oakDark, { under: true });
      for (const s of [-.55, -.3, .3, .55]) post('trim', x + ax * s, z + az * s, ax, az, .05, y + 7.7, y + 7.8, cream);
      collide(x, z);
    } else if (m.type === 'noticeboard') {
      for (const r of [-.65, .65]) { part('trim', 0, r, .09, .09, -.3, 1.75, oakDark); collide(...P(0, r)); }
      part('trim', 0, 0, 1.24, .08, .8, 1.68, OAK[1], { under: true });
      for (const f of [.043, -.043]) part('trim', f, 0, 1.08, .006, .88, 1.6, C(0x2f4a3a));
      for (const [r, v, w, t] of [[-.32, 1.14, .24, .34], [0, 1.24, .28, .26], [.32, 1.08, .22, .38], [.02, .94, .3, .2]]) part('trim', .05, r, w, .006, v, v + t, cream);
      part('trim', 0, 0, 1.5, .22, 1.73, 1.8, oakDark, { under: true });
    } else if (m.type === 'sign') {
      for (const r of [-.45, .45]) part('trim', 0, r, .07, .07, -.3, 1.45, black);
      part('trim', 0, 0, 1.16, .03, .9, 1.42, black, { under: true });
      signs.push({ text: String(m.text ?? '').trim().slice(0, 80), x, z, y, fx, fz, rx, rz });
      for (const r of [-.45, .45]) collide(...P(0, r));
    }
  }

  // wires, with a little sag
  for (let i = 1; i < poles.length; i++) {
    const a = poles[i - 1], b = poles[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l >= 70 || l < 1) continue;
    const u = armDir.get(a), v = armDir.get(b), flip = u[0] * v[0] + u[1] * v[1] < 0 ? -1 : 1, ya = Y(a.x, a.z) + 7.78, yb = Y(b.x, b.z) + 7.78;
    for (const s of [-.55, .55]) {
      const p = [a.x + u[0] * s, a.z + u[1] * s], q = [b.x + v[0] * s * flip, b.z + v[1] * s * flip];
      const P = t => [p[0] + (q[0] - p[0]) * t, ya + (yb - ya) * t - l * .012 * 4 * t * (1 - t), p[1] + (q[1] - p[1]) * t];
      for (let k = 0; k < 5; k++) {
        const c = P(k / 5), d = P((k + 1) / 5);
        at((c[0] + d[0]) / 2, (c[2] + d[2]) / 2);
        quad('trim', c, d, [d[0], d[1] + .018, d[2]], [c[0], c[1] + .018, c[2]], [u[0], 0, u[1]], wire);
      }
    }
  }

  signPlates(THREE, group, signs);
  return { group, colliders };
}

/** all sign faces share one canvas atlas and one mesh */
function signPlates(THREE, group, signs) {
  const texts = [...new Set(signs.map(s => s.text))].slice(0, 64);
  if (!texts.length || typeof document === 'undefined') return;
  const cols = texts.length > 16 ? 4 : 2, W = cols * 512, H = W, rows = H / 128;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return;
  texts.forEach((text, n) => {
    const x = (n % cols) * 512, y = Math.floor(n / cols) * 128;
    g.fillStyle = '#17231f'; g.fillRect(x, y, 512, 128);
    g.strokeStyle = '#e9e7dc'; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, 496, 112);
    g.fillStyle = '#f3f1e6'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const words = text.split(/\s+/), cut = text.length > 16 && words.length > 1 ? Math.ceil(words.length / 2) : 0;
    const lines = cut ? [words.slice(0, cut).join(' '), words.slice(cut).join(' ')] : [text];
    g.font = `bold ${cut ? 40 : 54}px Georgia,serif`;
    lines.forEach((t, k) => g.fillText(t, x + 256, y + 64 + (k - (lines.length - 1) / 2) * 46, 470));
  });
  const pos = [], nor = [], uv = [];
  for (const s of signs) {
    const n = texts.indexOf(s.text);
    if (n < 0) continue;
    const u0 = (n % cols) / cols, u1 = u0 + 1 / cols, v1 = 1 - Math.floor(n / cols) / rows, v0 = v1 - 1 / rows;
    for (const side of [1, -1]) {
      // a viewer facing this side reads from their left (+right of the item) to their right
      const P = (k, y) => [s.x + s.fx * .022 * side + s.rx * k * side * .55, s.y + y, s.z + s.fz * .022 * side + s.rz * k * side * .55];
      const a = P(1, .93), b = P(-1, .93), c = P(-1, 1.39), d = P(1, 1.39);
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      for (let i = 0; i < 6; i++) nor.push(s.fx * side, 0, s.fz * side);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeBoundingSphere();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: .55 }));
  mesh.name = 'boundary-signs'; mesh.matrixAutoUpdate = false;
  group.add(mesh);
}
