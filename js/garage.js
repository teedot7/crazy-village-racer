// Drive-in garages at real village landmarks, plus the garage car-picker overlay.
import * as THREE from 'three';
import { clamp, lerp, pointInPoly, headingOf } from './geo.js';

const WANTED = [
  ['horns', n => n === 'The Horns'],
  ['school', n => /Crazies Hill.*Primary School/i.test(n)],
  ['church', (n, kind) => kind === 'church'],
  ['dewdrop', n => /Dew Drop/i.test(n)],
  ['royaloak', n => /^Royal Oak/i.test(n)],
  ['hall', n => /Knowl Hill Village Hall/i.test(n)],
  ['gulf', (n, kind) => n === 'Gulf' && kind === 'fuel'],
];
const DRIVABLE = /^(primary|secondary|tertiary|unclassified|residential|service|living_street)(_link)?$/;
const HALF_W = 2.5, HALF_L = 2.6, RADIUS = 3.2;

function centroid(poly) {
  let x = 0, z = 0; const n = Math.max(1, poly.length - 1);
  for (let i = 0; i < n; i++) { x += poly[i][0]; z += poly[i][1]; }
  return [x / n, z / n];
}

function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  const ex = x - a[0] - dx * t, ez = z - a[1] - dz * t;
  return Math.sqrt(ex * ex + ez * ez);
}

/** all candidate landmarks: POIs first, then named buildings (pubs are only buildings in this data) */
function landmarks(world) {
  const all = world.pois.filter(p => p.name).map(p => ({ name: p.name, kind: p.kind, p: p.p }));
  for (const b of world.buildings) if (b.name) all.push({ name: b.name, kind: b.kind, p: centroid(b.poly) });
  const home = all.find(l => l.name === 'The Horns')?.p || [0, 0];
  const out = [];
  for (const [id, match] of WANTED) {
    const found = all.filter(l => match(l.name, l.kind))
      .sort((a, b) => Math.hypot(a.p[0] - home[0], a.p[1] - home[1]) - Math.hypot(b.p[0] - home[0], b.p[1] - home[1]))[0];
    if (found) out.push({ id, name: found.name === 'Gulf' ? 'Gulf Garage' : found.name, p: found.p });
  }
  return out;
}

/** the roads, circuits and buildings that could touch a garage at one of the candidate spots */
function around(world, cands) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const c of cands) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z); }
  x0 -= 25; z0 -= 25; x1 += 25; z1 += 25; // more than half a garage and half a road
  const lines = [], add = (a, b, half, road) => { if (Math.max(a[0], b[0]) >= x0 && Math.min(a[0], b[0]) <= x1 && Math.max(a[1], b[1]) >= z0 && Math.min(a[1], b[1]) <= z1) lines.push({ a, b, half, road }); };
  for (const r of world.roads) for (let i = 1; i < r.pts.length; i++) add(r.pts[i - 1], r.pts[i], r.width / 2, true);
  for (const c of world.circuits) for (let i = 0; i < c.pts.length; i++) add(c.pts[i], c.pts[(i + 1) % c.pts.length], c.width / 2, false);
  return { lines, buildings: world.buildings.filter(b => b.poly.some(q => q[0] >= x0 - 120 && q[0] <= x1 + 120 && q[1] >= z0 - 120 && q[1] <= z1 + 120)) };
}

/** true if a garage (or bare lay-by) can stand at x,z facing h */
function fits(near, x, z, h, solid, taken) {
  const sn = Math.sin(h), cs = Math.cos(h);
  const local = (lx, lz) => [x + cs * lx + sn * -lz, z + sn * lx - cs * -lz];
  const pts = [[x, z]];
  if (solid) for (const lx of [-HALF_W - 0.4, 0, HALF_W + 0.4]) for (const lz of [-HALF_L - 0.4, 0, HALF_L + 0.4]) pts.push(local(lx, lz));
  for (const g of taken) if (Math.hypot(g.x - x, g.z - z) < 16) return false;
  for (const { a, b, half, road } of near.lines) {
    if (segDist(x, z, a, b) <= half + (solid ? 2.55 : 0)) return false;
    // corners (and so posts) stay off the tarmac
    if (road && solid) for (let k = 1; k < pts.length; k++) if (segDist(pts[k][0], pts[k][1], a, b) < half + 0.2) return false;
  }
  for (const b of near.buildings) {
    const q = b.poly;
    if (Math.abs(q[0][0] - x) > 120 || Math.abs(q[0][1] - z) > 120) continue;
    for (const p of pts) if (pointInPoly(p[0], p[1], q)) return false;
    for (let i = 1; i < q.length; i++) { // walls crossing the footprint between samples
      const a = q[i - 1], c = q[i], n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.5) || 1;
      for (let k = 0; k <= n; k++) {
        const dx = lerp(a[0], c[0], k / n) - x, dz = lerp(a[1], c[1], k / n) - z;
        const lx = dx * cs + dz * sn, lz = -dx * sn + dz * cs;
        if (Math.abs(lx) < (solid ? HALF_W + 0.3 : 1) && Math.abs(lz) < (solid ? HALF_L + 0.3 : 1)) return false;
      }
    }
  }
  return true;
}

function findSpot(world, p, taken) {
  const cands = [];
  for (const reach of [150, 500]) {
    for (const r of world.roads) {
      if (!DRIVABLE.test(r.kind)) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        if (segDist(p[0], p[1], a, b) > reach) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        const n = Math.ceil(len / 2), h = headingOf(dx, dz);
        for (let k = 0; k <= n; k++) for (const side of [-1, 1]) {
          const ax = a[0] + dx * k / n, az = a[1] + dz * k / n;
          for (const off of [3.6, 4.5, 6, 8, 11]) {
            const d = r.width / 2 + off, x = ax + Math.cos(h) * d * side, z = az + Math.sin(h) * d * side;
            // drive on the left: face so that the garage is on our left
            const heading = side < 0 ? h : h + Math.PI;
            cands.push({ x, z, heading: Math.atan2(Math.sin(heading), Math.cos(heading)), ax, az, road: r, score: Math.hypot(x - p[0], z - p[1]) + off });
          }
        }
      }
    }
    if (cands.length) break;
  }
  cands.sort((a, b) => a.score - b.score);
  const near = around(world, cands);
  for (const c of cands) if (fits(near, c.x, c.z, c.heading, true, taken)) return { ...c, solid: true };
  // lay-by touching the road edge, nothing solid
  cands.sort((a, b) => Math.hypot(a.ax - p[0], a.az - p[1]) - Math.hypot(b.ax - p[0], b.az - p[1]));
  for (const c of cands) {
    const nx = c.x - c.ax, nz = c.z - c.az, l = Math.hypot(nx, nz), d = c.road.width / 2 + 1;
    return { ...c, x: c.ax + nx / l * d, z: c.az + nz / l * d, solid: false };
  }
  return null;
}

// ---------- geometry ----------
function pushGeo(acc, geo, matrix, color) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(matrix);
  const p = g.attributes.position.array, n = g.attributes.normal.array, c = new THREE.Color(color);
  for (let i = 0; i < p.length; i += 3) { acc.p.push(p[i], p[i + 1], p[i + 2]); acc.n.push(n[i], n[i + 1], n[i + 2]); acc.c.push(c.r, c.g, c.b); }
  g.dispose();
}

function buildGeo(p, extra) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  for (const [name, arr, size] of extra) g.setAttribute(name, new THREE.Float32BufferAttribute(arr, size));
  g.computeBoundingSphere();
  return g;
}

function addTimber(acc, base) {
  const box = new THREE.BoxGeometry(1, 1, 1), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const add = (x, y, z, w, h, d, color, rz = 0) => {
    m.compose(v.set(x, y, z), q.setFromEuler(e.set(0, 0, rz)), s.set(w, h, d)).premultiply(base);
    pushGeo(acc, box, m, color);
  };
  for (const x of [-HALF_W, HALF_W]) {
    for (const z of [-HALF_L, HALF_L]) add(x, 1.1, z, 0.22, 4.2, 0.22, 0x6b4a2b);
    add(x, 3.15, 0, 0.2, 0.2, HALF_L * 2 + 0.4, 0x7a5533);
  }
  for (const z of [-HALF_L, HALF_L]) add(0, 3.15, z, HALF_W * 2, 0.18, 0.18, 0x7a5533);
  const rise = 0.95, run = HALF_W + 0.35, a = Math.atan2(rise, run), len = Math.hypot(rise, run);
  for (const side of [-1, 1]) add(side * run / 2, 3.22 + rise / 2, 0, len, 0.12, HALF_L * 2 + 0.8, 0x8d3b2c, -side * a);
  add(0, 4.22, 0, 0.24, 0.16, HALF_L * 2 + 0.86, 0x4a2a1e);
  // slatted far wall (away from the road); the road side and both ends stay open
  for (let y = 0.5; y < 2.9; y += 0.45) add(-HALF_W, y, 0, 0.08, 0.32, HALF_L * 2, 0xa57a4c);
  box.dispose();
}

function signAtlas(names) {
  const W = 512, H = 112, cv = document.createElement('canvas');
  cv.width = W; cv.height = H * names.length;
  const g = cv.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  names.forEach((name, i) => {
    const y = i * H;
    g.fillStyle = '#f3ead2'; g.fillRect(0, y, W, H);
    g.fillStyle = '#1f4a34'; g.fillRect(7, y + 7, W - 14, H - 14);
    g.fillStyle = '#f3ead2';
    const words = name.split(' ');
    let lines = [name];
    if (name.length > 22) { const half = Math.ceil(words.length / 2); lines = [words.slice(0, half).join(' '), words.slice(half).join(' ')]; }
    let size = lines.length > 1 ? 40 : 56;
    do { g.font = `bold ${size}px Georgia, serif`; size -= 2; } while (size > 16 && lines.some(l => g.measureText(l).width > W - 40));
    lines.forEach((l, k) => g.fillText(l, W / 2, y + H / 2 + (lines.length > 1 ? (k - 0.5) * 42 : 0)));
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function spannerGeometry() {
  const s = new THREE.Shape();
  // open-ended spanner, pointing up: handle, then a C-shaped jaw
  s.moveTo(-0.2, -1.2); s.lineTo(0.2, -1.2); s.lineTo(0.2, 0.3);
  s.lineTo(0.62, 0.62); s.lineTo(0.62, 1.15); s.lineTo(0.28, 1.4); s.lineTo(0.24, 0.85);
  s.lineTo(-0.24, 0.85); s.lineTo(-0.28, 1.4); s.lineTo(-0.62, 1.15); s.lineTo(-0.62, 0.62);
  s.lineTo(-0.2, 0.3); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false });
  g.translate(0, 0, -0.11); g.rotateZ(-0.6);
  return g;
}

export function createGarages(world) {
  const group = new THREE.Group(); group.name = 'garages';
  const list = [], solids = [];
  const villages = world.pois.filter(p => (p.kind === 'village' || p.kind === 'hamlet') && p.name);
  for (const lm of landmarks(world)) {
    const s = findSpot(world, lm.p, list);
    if (!s) continue;
    let place = '', best = Infinity;
    for (const v of villages) { const d = Math.hypot(v.p[0] - s.x, v.p[1] - s.z); if (d < best) { best = d; place = v.name; } }
    list.push({ id: lm.id, name: lm.name, place, x: s.x, z: s.z, heading: s.heading, r: RADIUS });
    solids.push(s.solid);
  }
  const nothing = () => {};
  if (!list.length) return { group, list, update: nothing, nearest: () => null, setNight: nothing };

  const timber = { p: [], n: [], c: [] }, sign = { p: [], uv: [] }, ring = { p: [] };
  const base = new THREE.Matrix4(), v = new THREE.Vector3(), N = list.length;
  list.forEach((g, i) => {
    const y = world.heightAt(g.x, g.z);
    base.makeRotationY(-g.heading).setPosition(g.x, y, g.z);
    if (solids[i]) addTimber(timber, base);
    // signs on both gable ends, each readable from outside
    const top = 1 - i / N, bot = 1 - (i + 1) / N;
    for (const end of [-1, 1]) for (const face of [end, -end]) {
      const z = end * (HALF_L + 0.2) + face * 0.01, x = 1.8 * face;
      for (const [px, py, u, t] of [[-x, 2.98, 0, bot], [x, 2.98, 1, bot], [x, 3.77, 1, top], [-x, 2.98, 0, bot], [x, 3.77, 1, top], [-x, 3.77, 0, top]]) {
        v.set(px, py, z).applyMatrix4(base); sign.p.push(v.x, v.y, v.z); sign.uv.push(u, t);
      }
    }
    // floor ring draped on the terrain
    const seg = 32;
    const at = (a, r) => { const x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r; ring.p.push(x, world.heightAt(x, z) + 0.13, z); };
    for (let k = 0; k < seg; k++) {
      const a = k / seg * Math.PI * 2, b = (k + 1) / seg * Math.PI * 2;
      for (const [r0, r1] of [[1.9, 2.3], [0.7, 0.9]]) { at(a, r0); at(b, r1); at(a, r1); at(a, r0); at(b, r0); at(b, r1); }
    }
  });

  const wood = new THREE.Mesh(buildGeo(timber.p, [['normal', timber.n, 3], ['color', timber.c, 3]]), new THREE.MeshLambertMaterial({ vertexColors: true }));
  wood.castShadow = true; wood.receiveShadow = true;
  const atlas = signAtlas(list.map(g => g.name));
  const signMat = new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0.2 });
  const signGeo = buildGeo(sign.p, [['uv', sign.uv, 2]]); signGeo.computeVertexNormals();
  const signs = new THREE.Mesh(signGeo, signMat);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc43d, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const rings = new THREE.Mesh(buildGeo(ring.p, []), ringMat);
  const spanMat = new THREE.MeshBasicMaterial({ color: 0xffd34d, fog: false });
  const spanners = new THREE.InstancedMesh(spannerGeometry(), spanMat, N);
  const beamGeo = new THREE.CylinderGeometry(0.12, 0.35, 14, 8, 1, true); beamGeo.translate(0, 13, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd34d, fog: false, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, N);
  const baseY = list.map(g => world.heightAt(g.x, g.z) + 6);
  const m = new THREE.Matrix4();
  list.forEach((g, i) => { beams.setMatrixAt(i, m.makeTranslation(g.x, baseY[i] - 6, g.z)); });
  spanners.frustumCulled = false; beams.frustumCulled = false;
  group.add(wood, signs, rings, spanners, beams);

  function update(dt, t) {
    for (let i = 0; i < N; i++) {
      m.makeRotationY(t * 1.4 + i);
      m.setPosition(list[i].x, baseY[i] + Math.sin(t * 2 + i) * 0.25, list[i].z);
      spanners.setMatrixAt(i, m);
    }
    spanners.instanceMatrix.needsUpdate = true;
    ringMat.opacity = 0.65 + Math.sin(t * 3) * 0.2;
  }
  update(0, 0);

  const hit = { garage: null, dist: 0 };
  function nearest(x, z) {
    let best = Infinity, k = 0;
    for (let i = 0; i < N; i++) { const dx = list[i].x - x, dz = list[i].z - z, d = dx * dx + dz * dz; if (d < best) { best = d; k = i; } }
    hit.garage = list[k]; hit.dist = Math.sqrt(best);
    return hit; // reused object
  }
  function setNight(b) {
    signMat.emissiveIntensity = b ? 0.75 : 0.2;
    beamMat.opacity = b ? 0.45 : 0.22;
  }
  return { group, list, update, nearest, setNight };
}

// ---------- UI ----------
const CSS = `
.vg{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;background:rgba(10,22,15,.6);font-family:system-ui,"Segoe UI",sans-serif;color:#f3ead2;pointer-events:auto}
.vg.open{display:flex}
.vg-panel{box-sizing:border-box;width:min(960px,96vw);max-height:94vh;display:flex;flex-direction:column;background:#1f4a34;border:4px solid #f3ead2;border-radius:16px;box-shadow:0 0 0 4px #1f4a34,0 18px 50px rgba(0,0,0,.5);padding:14px 18px}
.vg h2{margin:0;font-size:clamp(18px,3.4vw,30px);letter-spacing:.02em}
.vg p{margin:2px 0 10px;opacity:.85;font-size:13px}
.vg-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;overflow-y:auto;padding:4px;min-height:0;touch-action:pan-y}
.vg-card{font:inherit;text-align:left;cursor:pointer;background:#f3ead2;color:#17271d;border:3px solid transparent;border-radius:10px;padding:8px 10px}
.vg-card.sel{border-color:#c8102e;box-shadow:0 0 0 3px #c8102e}
.vg-card b{display:block;font-size:16px}
.vg-card small{display:block;font-size:11px;min-height:28px;opacity:.75}
.vg-stat{display:flex;align-items:center;gap:6px;font-size:11px}
.vg-stat span{width:58px}
.vg-stat i{flex:1;height:7px;background:#d6cbad;border-radius:4px;overflow:hidden}
.vg-stat u{display:block;height:100%;background:#1f4a34}
.vg-foot{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px}
.vg-sw{display:flex;flex-wrap:wrap;gap:6px;flex:1}
.vg-sw button{width:30px;height:30px;border-radius:50%;border:3px solid rgba(243,234,210,.35);cursor:pointer;padding:0}
.vg-sw button.sel{border-color:#fff;box-shadow:0 0 0 3px #c8102e}
.vg-btn{font:bold 16px system-ui,sans-serif;cursor:pointer;border:3px solid #f3ead2;border-radius:8px;padding:10px 20px;background:transparent;color:#f3ead2}
.vg-btn.go{background:#c8102e}
body.touch .vg{-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
body.touch .vg-panel{width:calc(100% - 16px - env(safe-area-inset-left) - env(safe-area-inset-right));max-width:960px;max-height:calc(100% - 16px - env(safe-area-inset-top) - env(safe-area-inset-bottom))}
body.touch .vg-cards{overscroll-behavior:contain}
body.touch .vg-sw button{width:44px;height:44px}
body.touch .vg-btn{min-height:44px;touch-action:manipulation}
@media (max-width:500px){body.touch .vg-panel{padding:10px}body.touch .vg-cards{grid-template-columns:repeat(2,minmax(0,1fr))}body.touch .vg-foot .vg-btn{flex:1}body.touch .vg-sw{flex-basis:100%}}
@media (max-height:500px){body.touch .vg-panel{padding:8px 10px}body.touch .vg p,body.touch .vg-card small{display:none}body.touch .vg h2{margin-bottom:4px}body.touch .vg-foot{margin-top:8px;gap:8px}body.touch .vg-sw{gap:4px}body.touch .vg-sw button{width:40px;height:44px;border-radius:12px}}
`;
const COLORS = ['#c8102e', '#1d4e89', '#1f6b45', '#f2b705', '#f3ead2', '#222629', '#e8641b', '#7a3e9d'];
const STATS = [
  ['Speed', c => c.topSpeed],
  ['Accel', c => c.accel],
  ['Tarmac', c => c.phys?.tarmacGrip ?? c.grip],
  ['Off-road', c => c.phys ? (c.phys.grassGrip ?? c.grip) * (c.phys.grassSpeed ?? 0.6) : c.grip * 0.6],
];
const css = c => typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c;

export function createGarageUI(root, { carTypes }) {
  if (!document.getElementById('vg-style')) {
    const st = document.createElement('style'); st.id = 'vg-style'; st.textContent = CSS; document.head.appendChild(st);
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const wrapEl = el('div', 'vg'), panel = el('div', 'vg-panel'), title = el('h2'), sub = el('p'), cards = el('div', 'vg-cards');
  const foot = el('div', 'vg-foot'), sw = el('div', 'vg-sw'), leave = el('button', 'vg-btn', 'Leave'), drive = el('button', 'vg-btn go', 'Drive this');
  wrapEl.setAttribute('role', 'dialog'); wrapEl.setAttribute('aria-modal', 'true');
  foot.append(sw, leave, drive); panel.append(title, sub, cards, foot); wrapEl.appendChild(panel); root.appendChild(wrapEl);

  const handlers = { pick: [], close: [] };
  const emit = (type, data) => { for (const fn of handlers[type]) fn(data); };
  let isOpen = false, car = 0, color = COLORS[0], colors = COLORS;

  const scale = STATS.map(([, f]) => Math.max(...carTypes.map(c => f(c) || 0), 1e-6));
  const cardEls = carTypes.map((c, i) => {
    const b = el('button', 'vg-card'); b.type = 'button';
    b.append(el('b', null, c.name), el('small', null, c.blurb || ''));
    STATS.forEach(([label, f], k) => {
      const row = el('div', 'vg-stat'), track = el('i'), fill = el('u');
      fill.style.width = Math.round(clamp((f(c) || 0) / scale[k], 0.06, 1) * 100) + '%';
      track.appendChild(fill); row.append(el('span', null, label), track); b.appendChild(row);
    });
    b.addEventListener('click', () => select(i));
    b.addEventListener('dblclick', () => { select(i); pick(); });
    cards.appendChild(b);
    return b;
  });

  let swatches = [];
  function paint(value) {
    color = value;
    swatches.forEach((b, i) => b.classList.toggle('sel', colors[i] === value));
  }
  function select(i) {
    car = (i + carTypes.length) % carTypes.length;
    cardEls.forEach((b, k) => b.classList.toggle('sel', k === car));
    cardEls[car]?.scrollIntoView?.({ block: 'nearest' });
  }
  function buildSwatches(current) {
    colors = current != null && !COLORS.includes(css(current)) ? [css(current), ...COLORS] : COLORS;
    sw.textContent = '';
    swatches = colors.map(c => {
      const b = el('button'); b.type = 'button'; b.style.background = c; b.setAttribute('aria-label', 'Colour ' + c);
      b.addEventListener('click', () => paint(c)); sw.appendChild(b); return b;
    });
    paint(current != null ? css(current) : colors[0]);
  }

  function onKey(e) {
    if (e.code === 'ArrowLeft') select(car - 1);
    else if (e.code === 'ArrowRight') select(car + 1);
    else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') paint(colors[(colors.indexOf(color) + (e.code === 'ArrowUp' ? 1 : -1) + colors.length) % colors.length]);
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') { if (!e.repeat) pick(); }
    else if (e.code === 'Escape') { if (!e.repeat) close(); }
    else if (e.code === 'Tab') { e.stopImmediatePropagation(); return; }
    e.preventDefault(); e.stopImmediatePropagation(); // keep driving keys and pause away while open
  }

  let numeric = false;
  function pick() {
    if (!isOpen || !carTypes[car]) return;
    emit('pick', { carId: carTypes[car].id, color: numeric ? parseInt(color.slice(1), 16) : color });
    close();
  }
  function open({ garage, currentId, color: current } = {}) {
    numeric = typeof current === 'number';
    title.textContent = garage?.name || 'Village Garage';
    const tap = document.body.classList?.contains('touch');
    sub.textContent = (garage?.place ? garage.place + ' garage. ' : '') + (tap ? 'Pick your motor, then tap Drive this.' : 'Pick your motor. Arrows choose, Enter drives, Escape leaves.');
    buildSwatches(current);
    if (!isOpen) window.addEventListener('keydown', onKey, true);
    isOpen = true; wrapEl.classList.add('open');
    select(Math.max(0, carTypes.findIndex(c => c.id === currentId)));
  }
  function close() {
    if (!isOpen) return;
    isOpen = false; wrapEl.classList.remove('open');
    window.removeEventListener('keydown', onKey, true);
    document.activeElement?.blur?.();
    emit('close');
  }
  leave.addEventListener('click', close);
  drive.addEventListener('click', pick);
  // touches and mouse drags on the overlay must not reach the game
  for (const t of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) wrapEl.addEventListener(t, e => e.stopPropagation(), { passive: true });

  return { open, close, get isOpen() { return isOpen; }, on(type, fn) { handlers[type]?.push(fn); } };
}
