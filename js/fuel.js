// Village fuel pumps: placement, the pump models, the fuel gauge logic and the fill-up prompt.
// update(dt, state, {mode, active, interact}): `interact` is true while F is held; the on-screen button is handled here.
// spec.phys.tank = litres (or kWh), spec.phys.consumption = burn multiplier (1 = about 15 minutes of hard driving).
import * as THREE from 'three';
import { clamp, pointInPoly, headingOf } from './geo.js';

const DRIVABLE = /^(primary|secondary|tertiary|unclassified|residential|service|living_street)(_link)?$/;
const TANKS = { f1: 110, wrc: 80, groupb: 90, gt: 90, muscle: 75, rally: 60, hatch: 45, classic: 36, tractor: 100, van: 70, buggy: 30, kart: 9, milkfloat: 40 };
const FULL_SECONDS = 900, HARD_LOAD = 0.75, FILL_SECONDS = 5, LOW = 0.15, PRICE = 1.45, KWH_PRICE = 0.45;
const BAY_HW = 1.3, BAY_HL = 2.7, PUMP_OUT = 1.95, TRIGGER = 2.4;
const SEG = 20, RAD = 6, HOSE_R = 0.032;

// ---------- placement ----------
function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  const ex = x - a[0] - dx * t, ez = z - a[1] - dz * t;
  return Math.sqrt(ex * ex + ez * ez);
}

/** bay + pump footprint sample points for a bay centre, road direction (tx,tz) and outward normal (ox,oz) */
function footprint(x, z, tx, tz, ox, oz) {
  const pts = [], add = (a, o) => pts.push([x + tx * a + ox * o, z + tz * a + oz * o]);
  for (const a of [-BAY_HL, -BAY_HL / 2, 0, BAY_HL / 2, BAY_HL]) for (const o of [-BAY_HW, 0, BAY_HW]) add(a, o);
  for (const a of [-0.8, 0, 0.8]) for (const o of [PUMP_OUT - 0.4, PUMP_OUT + 0.45]) add(a, o);
  return pts;
}

function clear(world, near, pts, garages) {
  for (const [x, z] of pts) {
    for (const g of garages) if (Math.hypot(g.x - x, g.z - z) < (g.r || 3.2) + 1.6) return false;
    for (const s of near.roads) if (segDist(x, z, s[0], s[1]) < s[2] + 0.15) return false;
    for (const s of near.tracks) if (segDist(x, z, s[0], s[1]) < s[2] + 0.15) return false;
    for (const q of near.polys) {
      if (pointInPoly(x, z, q)) return false;
      for (let i = 1; i < q.length; i++) if (segDist(x, z, q[i - 1], q[i]) < 0.9) return false;
    }
  }
  return true;
}

/** everything within `reach` of p that could be in the way */
function surroundings(world, p, reach) {
  const roads = [], tracks = [], polys = [];
  const push = (out, a, b, half) => { if (segDist(p[0], p[1], a, b) < reach) out.push([a, b, half]); };
  for (const r of world.roads) for (let i = 1; i < r.pts.length; i++) push(roads, r.pts[i - 1], r.pts[i], r.width / 2);
  for (const c of world.circuits) for (let i = 0; i < c.pts.length; i++) push(tracks, c.pts[i], c.pts[(i + 1) % c.pts.length], c.width / 2);
  const close = q => q.some((a, i) => i && segDist(p[0], p[1], q[i - 1], a) < reach);
  for (const b of world.buildings) if (close(b.poly)) polys.push(b.poly);
  for (const a of world.areas || []) if (/water|pond|reservoir/i.test(a.kind) && close(a.poly)) polys.push(a.poly);
  return { roads, tracks, polys };
}

function findBay(world, p, garages) {
  for (const reach of [70, 220]) {
    const near = surroundings(world, p, reach + 20), cands = [];
    for (const r of world.roads) {
      if (!DRIVABLE.test(r.kind)) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        if (segDist(p[0], p[1], a, b) > reach) continue;
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 0.01) continue;
        const tx = dx / len, tz = dz / len, n = Math.ceil(len / 1.5);
        for (let k = 0; k <= n; k++) for (const side of [-1, 1]) {
          const ax = a[0] + dx * k / n, az = a[1] + dz * k / n, ox = -tz * side, oz = tx * side;
          for (const gap of [0.25, 0.8, 1.6, 2.6, 4, 6]) {
            const off = r.width / 2 + BAY_HW + gap, x = ax + ox * off, z = az + oz * off;
            const slope = Math.abs(world.heightAt(x, z) - world.heightAt(ax, az));
            cands.push({ x, z, tx, tz, ox, oz, side, ax, az, road: r, gap, score: Math.hypot(x - p[0], z - p[1]) + gap * 3 + slope * 12 });
          }
        }
      }
    }
    cands.sort((a, b) => a.score - b.score);
    for (const c of cands) if (clear(world, near, footprint(c.x, c.z, c.tx, c.tz, c.ox, c.oz), garages)) return c;
  }
  return null;
}

// ---------- geometry and textures ----------
const hasDoc = () => typeof document !== 'undefined';

function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); if (g) draw(g, w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** merge coloured primitives into one geometry: parts = [[geo, x,y,z, colour, rx,ry,rz]] */
function merge(parts) {
  const P = [], N = [], C = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  for (const [geo, x, y, z, colour, rx = 0, ry = 0, rz = 0] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one));
    col.set(colour);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { P.push(p[i], p[i + 1], p[i + 2]); N.push(n[i], n[i + 1], n[i + 2]); C.push(col.r, col.g, col.b); }
    g.dispose(); geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return out;
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r0, r1, h, n = 12) => new THREE.CylinderGeometry(r0, r1, h, n);

/** pump cabinet, local +X faces the bay. y = 0 is the ground. */
function cabinetGeometry(body) {
  const cream = 0xf1e6c8, chrome = 0xc9ced3, dark = 0x23272b, stone = 0x9a9a93;
  const parts = [
    [box(0.9, 0.46, 1.5), 0, -0.09, 0, stone],                  // plinth, sunk into the ground
    [box(0.98, 0.04, 1.58), 0, 0.12, 0, 0x7d7d77],
    [box(0.44, 0.1, 0.62), 0, 0.19, 0, dark],
    [box(0.38, 1.28, 0.54), 0, 0.88, 0, body],                  // cabinet
    [box(0.42, 0.07, 0.6), 0, 1.54, 0, chrome],
    [box(0.36, 0.34, 0.52), 0, 1.74, 0, body],                  // dial head
    [cyl(0.26, 0.26, 0.36, 20), 0, 1.89, 0, body, 0, 0, Math.PI / 2],
    [box(0.02, 0.46, 0.46), 0.192, 1.77, 0, chrome],
    [box(0.02, 0.5, 0.36), 0.195, 0.82, 0, cream],
    [box(0.025, 0.04, 0.3), 0.21, 0.98, 0, dark],
    [box(0.025, 0.04, 0.3), 0.21, 0.9, 0, dark],
    [cyl(0.045, 0.06, 0.16), 0, 2.2, 0, chrome],                // globe neck
    [box(0.14, 0.2, 0.08), 0, 1.16, 0.3, dark],                 // nozzle holster
    [cyl(0.05, 0.05, 0.08), 0, 0.42, -0.3, chrome, Math.PI / 2],// hose outlet
    [box(0.4, 0.03, 0.56), 0, 0.3, 0, chrome],
  ];
  for (const z of [-0.29, 0.29]) parts.push([cyl(0.018, 0.018, 1.62, 8), 0.18, 0.99, z * 0.96, chrome]);
  return merge(parts);
}

function nozzleGeometry() {
  return merge([
    [box(0.07, 0.11, 0.09), 0, 0, 0, 0xb3202a],
    [cyl(0.018, 0.022, 0.2, 8), 0, 0.01, -0.14, 0xc9ced3, Math.PI / 2],
    [box(0.025, 0.02, 0.11), 0, -0.085, -0.01, 0x23272b],
    [box(0.025, 0.08, 0.02), 0, -0.065, -0.07, 0x23272b],
    [box(0.04, 0.05, 0.09), 0, 0, 0.08, 0x23272b],
  ]);
}

function globeTexture(name) {
  return canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#fbf4dc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b3202a'; g.fillRect(0, 62, w, 8); g.fillRect(0, 186, w, 8);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 56;
    do { g.font = `bold ${size}px Georgia, serif`; size -= 2; } while (size > 16 && g.measureText(name).width > w / 2 - 30);
    g.fillText(name, w * 0.25, h / 2); g.fillText(name, w * 0.75, h / 2);
  });
}

function bayTexture() {
  return canvasTexture(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#7dffb0'; g.lineWidth = 14; g.strokeRect(14, 14, w - 28, h - 28);
    g.lineWidth = 4; g.strokeRect(34, 34, w - 68, h - 68);
    g.fillStyle = '#7dffb0'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 66px system-ui, sans-serif'; g.fillText('FUEL', w / 2, h / 2 + 90);
    g.beginPath(); g.moveTo(w / 2, h / 2 - 110); // a drop
    g.bezierCurveTo(w / 2 + 80, h / 2 - 20, w / 2 + 62, h / 2 + 34, w / 2, h / 2 + 34);
    g.bezierCurveTo(w / 2 - 62, h / 2 + 34, w / 2 - 80, h / 2 - 20, w / 2, h / 2 - 110);
    g.fill();
  });
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
/** mechanical drum counter: four digits with two decimals; the last drum rolls smoothly */
function drawDrums(g, value, y) {
  const v = Math.max(0, value) * 100, whole = Math.floor(v), frac = v - whole;
  let p = 1000, carry = true;
  for (let i = 0; i < 4; i++) {
    const place = p, d = Math.floor(whole / place) % 10, x = 30 + i * 46 + (i > 1 ? 14 : 0);
    carry = place === 1 || whole % place === place - 1;
    const roll = carry ? frac : 0;
    g.fillStyle = '#141414'; g.fillRect(x, y, 42, 56);
    g.save(); g.beginPath(); g.rect(x, y, 42, 56); g.clip();
    g.fillStyle = '#f7f2e2';
    g.fillText(DIGITS[d], x + 21, y + 29 - roll * 56);
    g.fillText(DIGITS[(d + 1) % 10], x + 21, y + 85 - roll * 56);
    g.restore();
    p /= 10;
  }
  g.fillStyle = '#141414'; g.fillRect(122, y + 44, 8, 8);
}

function makeDisplay() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  function draw(litres, price, electric) {
    if (!g) return;
    g.fillStyle = '#efe6c9'; g.fillRect(0, 0, 256, 256);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#23272b';
    g.font = 'bold 22px system-ui, sans-serif';
    g.fillText('POUNDS', 128, 24); g.fillText(electric ? 'KILOWATT HOURS' : 'LITRES', 128, 126);
    g.font = 'bold 44px ui-monospace, Consolas, monospace';
    drawDrums(g, price, 42);
    g.font = 'bold 44px ui-monospace, Consolas, monospace';
    drawDrums(g, litres, 144);
    g.fillStyle = '#23272b'; g.font = '17px system-ui, sans-serif';
    g.fillText(electric ? '45p per kWh' : '145p per litre', 128, 228);
    tex.needsUpdate = true;
  }
  draw(0, 0, false);
  return { tex, draw };
}

// ---------- hose ----------
function makeHose() {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((SEG + 1) * (RAD + 1) * 3), nor = new Float32Array(pos.length), index = [];
  for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
    const a = i * (RAD + 1) + j, b = a + RAD + 1;
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  geo.setIndex(index);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  const t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(0.577, 0.577, 0.577);
  /** cubic bezier from a to d through b and c */
  function shape(a, b, c, d, floor) {
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG, r = 1 - s, k0 = r * r * r, k1 = 3 * r * r * s, k2 = 3 * r * s * s, k3 = s * s * s;
      const x = k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x, y = Math.max(floor, k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y), z = k0 * a.z + k1 * b.z + k2 * c.z + k3 * d.z;
      t.set(0, 0, 0).addScaledVector(a, -r * r).addScaledVector(b, r * r - 2 * r * s).addScaledVector(c, 2 * r * s - s * s).addScaledVector(d, s * s).normalize();
      u.crossVectors(t, Math.abs(t.y) > 0.95 ? side : up).normalize(); w.crossVectors(t, u);
      for (let j = 0; j <= RAD; j++) {
        const q = j / RAD * Math.PI * 2, cs = Math.cos(q), sn = Math.sin(q), o = (i * (RAD + 1) + j) * 3;
        const nx = u.x * cs + w.x * sn, ny = u.y * cs + w.y * sn, nz = u.z * cs + w.z * sn;
        pos[o] = x + nx * HOSE_R; pos[o + 1] = y + ny * HOSE_R; pos[o + 2] = z + nz * HOSE_R;
        nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
  }
  return { geo, shape };
}

// ---------- UI ----------
const CSS = `
.vf{position:fixed;left:50%;bottom:max(120px,18vh);transform:translateX(-50%);z-index:30;display:none;flex-direction:column;align-items:center;gap:8px;padding:10px 18px 12px;min-width:230px;box-sizing:border-box;max-width:94vw;background:rgba(31,74,52,.94);color:#f3ead2;border:3px solid #f3ead2;border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.4);font-family:system-ui,"Segoe UI",sans-serif;text-align:center;pointer-events:none}
.vf.on{display:flex}
.vf-title{font-weight:700;font-size:17px}
.vf-read{display:flex;gap:18px;font:700 22px ui-monospace,Consolas,monospace;font-variant-numeric:tabular-nums}
.vf-bar{width:100%;height:10px;border-radius:5px;background:rgba(243,234,210,.25);overflow:hidden}
.vf-bar i{display:block;height:100%;width:100%;background:#7dffb0;transform-origin:left}
.vf-btn{pointer-events:auto;font:700 15px system-ui,sans-serif;background:#c8102e;color:#fff;border:2px solid #f3ead2;border-radius:10px;padding:10px 24px;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
body.touch .vf{bottom:calc(10px + env(safe-area-inset-bottom));min-width:0;width:270px;gap:4px;padding:6px 12px 8px}
body.touch .vf-btn{min-height:44px;padding:8px 24px}
body.touch .vf-title{font-size:14px}
body.touch .vf-read{font-size:17px}
body.street.touch .vf{bottom:calc(34px + env(safe-area-inset-bottom))}
@media (orientation:portrait) and (max-width:600px){body.touch .vf{bottom:calc(184px + env(safe-area-inset-bottom))}body.street.touch .vf{bottom:calc(204px + env(safe-area-inset-bottom))}}
body.touch #ui:has(.vr-menu:not(.vr-hidden),.vr-overlay:not(.vr-hidden)) .vf{display:none}
`;

function makePrompt(root) {
  if (!hasDoc() || !root) return null;
  if (!document.getElementById('vf-style')) {
    const st = document.createElement('style'); st.id = 'vf-style'; st.textContent = CSS; document.head.appendChild(st);
  }
  const el = (tag, cls) => { const e = document.createElement(tag); e.className = cls; return e; };
  const box_ = el('div', 'vf'), title = el('div', 'vf-title'), read = el('div', 'vf-read'), litres = el('span', ''), price = el('span', '');
  const bar = el('div', 'vf-bar'), fill = el('i', ''), btn = el('button', 'vf-btn');
  btn.type = 'button';
  read.append(litres, price); bar.appendChild(fill); box_.append(title, read, bar, btn); root.appendChild(box_);
  const ui = { el: box_, title, litres, price, fill, btn, held: false, shown: false, key: -1, state: '' };
  let finger = null;
  const down = e => { e.preventDefault(); e.stopPropagation(); ui.held = true; finger = e.pointerId; };
  const up = e => { if (e?.pointerId === undefined || e.pointerId === finger) ui.held = false; }; // lifting a steering thumb must not stop the pump
  const stop = e => e.stopPropagation();
  const listen = [[btn, 'pointerdown', down], [btn, 'pointerup', up], [btn, 'pointercancel', up], [btn, 'pointerleave', up], [btn, 'contextmenu', down], [btn, 'mousedown', stop], [btn, 'touchstart', stop]];
  if (typeof window !== 'undefined' && window.addEventListener) listen.push([window, 'pointerup', up], [window, 'blur', up]);
  for (const [t, type, fn] of listen) t.addEventListener(type, fn);
  ui.dispose = () => { for (const [t, type, fn] of listen) t.removeEventListener(type, fn); box_.remove(); };
  return ui;
}

// ---------- module ----------
export function createFuel(root, world, garages) {
  const group = new THREE.Group(); group.name = 'fuel';
  const pumps = [], units = [], clearance = [];
  const list = garages?.list || [];
  const sites = [];
  const horns = list.find(g => g.id === 'horns') || list.find(g => g.name === 'The Horns');
  if (horns) sites.push({ id: 'horns', name: 'The Horns', p: [horns.x, horns.z], body: 0xb3202a });
  const gulf = world.pois.find(p => p.kind === 'fuel' && p.name === 'Gulf');
  if (gulf) sites.push({ id: 'gulf', name: 'Gulf', p: gulf.p, body: 0x1d5c8f });

  const draw = hasDoc();
  const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const hoseMat = new THREE.MeshLambertMaterial({ color: 0x17181a });
  const bayMap = draw ? bayTexture() : null;
  const bayMat = new THREE.MeshBasicMaterial({ map: bayMap, color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 });
  const glowMap = draw ? canvasTexture(128, 128, g => {
    const r = g.createRadialGradient?.(64, 64, 4, 64, 64, 64); if (!r) return;
    r.addColorStop(0, 'rgba(255,226,160,1)'); r.addColorStop(1, 'rgba(255,200,110,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  }) : null;
  const glowMat = new THREE.MeshBasicMaterial({ map: glowMap, color: 0xffd48a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
  const faceMats = [], globeMats = [];

  /** flat grid draped on the terrain, centred at (x,z), axes t (length, v) and o (width, u) */
  function drape(x, z, tx, tz, ox, oz, hw, hl, lift) {
    const nu = 4, nv = 8, P = [], UV = [], index = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = (j / nv * 2 - 1) * hl, b = (i / nu * 2 - 1) * hw, px = x + tx * a + ox * b, pz = z + tz * a + oz * b;
      P.push(px, world.heightAt(px, pz) + lift, pz); UV.push(i / nu, j / nv);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + nu + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    g.computeBoundingSphere();
    return g;
  }

  for (const site of sites) {
    const c = findBay(world, site.p, list);
    if (!c) continue;
    const { x, z, tx, tz, ox, oz } = c;
    const px = x + ox * PUMP_OUT, pz = z + oz * PUMP_OUT, py = world.heightAt(px, pz);
    const holder = new THREE.Group();
    holder.position.set(px, py, pz); holder.rotation.y = Math.atan2(oz, -ox); // local +X faces the bay
    const cab = new THREE.Mesh(cabinetGeometry(site.body), paintMat); cab.castShadow = true; cab.receiveShadow = true;

    const display = draw ? makeDisplay() : null;
    const faceMat = new THREE.MeshLambertMaterial({ map: display?.tex || null, emissive: 0xffffff, emissiveMap: display?.tex || null, emissiveIntensity: 0.25 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), faceMat);
    face.position.set(0.205, 1.77, 0); face.rotation.y = Math.PI / 2;
    faceMats.push(faceMat);

    const gtex = draw ? globeTexture(site.name.toUpperCase()) : null;
    const globeMat = new THREE.MeshLambertMaterial({ map: gtex, emissive: 0xffffff, emissiveMap: gtex, emissiveIntensity: 0.3 });
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), globeMat);
    globe.position.set(0, 2.47, 0); // the name shows towards the bay and away from it
    globeMats.push(globeMat);

    const hose = makeHose(), hoseMesh = new THREE.Mesh(hose.geo, hoseMat); hoseMesh.frustumCulled = false;
    const nozzle = new THREE.Mesh(nozzleGeometry(), paintMat); nozzle.rotation.order = 'YXZ';
    holder.add(cab, face, globe, hoseMesh, nozzle);

    const bay = new THREE.Mesh(drape(x, z, tx, tz, ox, oz, BAY_HW - 0.05, BAY_HL - 0.1, 0.13), bayMat);
    const glow = new THREE.Mesh(drape(px - ox * 0.8, pz - oz * 0.8, tx, tz, ox, oz, 3, 3.4, 0.14), glowMat);
    glow.visible = false;
    group.add(holder, bay, glow);
    holder.updateMatrixWorld(true);

    const pump = { id: site.id, name: site.name, x, z, r: TRIGGER };
    pumps.push(pump);
    clearance.push({ x, z, r: 3.2 }, { x: px, z: pz, r: 1.6 });
    for (const a of [-3, 3]) clearance.push({ x: x + tx * a, z: z + tz * a, r: 2 });
    for (let d = BAY_HW + 1; d <= BAY_HW + c.gap; d += 2) clearance.push({ x: x - ox * d, z: z - oz * d, r: 2.5 });

    const unit = {
      pump, holder, display, hose, nozzle, glow, px, py, pz,
      out: new THREE.Vector3(0, 0.42, -0.34), rest: new THREE.Vector3(0.02, 1.2, 0.35),
      a: new THREE.Vector3(), b: new THREE.Vector3(), end: new THREE.Vector3(), attached: false, litres: 0, electric: false,
    };
    stow(unit);
    units.push(unit);
  }

  /** hose looped back on the cabinet with the nozzle in its holster */
  function stow(u) {
    u.attached = false;
    u.nozzle.position.copy(u.rest); u.nozzle.rotation.set(-Math.PI / 2, 0, 0);
    u.end.copy(u.rest); u.end.y -= 0.11;
    u.a.set(0.02, 0.16, -0.75); u.b.set(0.3, 0.12, 0.75);
    u.hose.shape(u.out, u.a, u.b, u.end, 0.17);
  }

  /** run the hose from the pump to the filler on the near side of the car */
  function attach(u, state) {
    const phys = state.spec?.phys || {}, h = state.heading, cs = Math.cos(h), sn = Math.sin(h);
    const side = (u.px - state.x) * cs + (u.pz - state.z) * sn >= 0 ? 1 : -1;
    const lat = side * ((phys.width || 1.7) / 2 + 0.02), back = (phys.length || 3.8) * 0.27;
    const wx = state.x + cs * lat - sn * back, wz = state.z + sn * lat + cs * back, wy = (Number.isFinite(state.y) ? state.y : world.heightAt(wx, wz)) + 0.75;
    // nozzle sits just outboard of the filler, spout pointing in
    const nx = wx + cs * side * 0.2, nz = wz + sn * side * 0.2;
    u.holder.worldToLocal(u.nozzle.position.set(nx, wy, nz));
    u.holder.worldToLocal(u.end.set(nx + cs * side * 0.12, wy, nz + sn * side * 0.12));
    u.nozzle.rotation.set(0, side * Math.PI / 2 - h - u.holder.rotation.y, 0);
    u.holder.worldToLocal(u.a.set(nx + cs * side * 0.8, wy - 0.3, nz + sn * side * 0.8));
    u.b.set(u.a.x * 0.35 + 0.35, 0.05, u.a.z * 0.35 - 0.6);
    u.hose.shape(u.out, u.b, u.a, u.end, 0.17);
    u.attached = true;
  }

  const handlers = { filled: [], low: [], empty: [], start: [], stop: [] };
  const emit = (type, data) => { for (const fn of handlers[type]) fn(data); };
  const prompt = makePrompt(root);
  const info = { pump: null, fuel: 1, litres: 0, electric: false }; // reused event payload
  const hit = { pump: null, dist: 0 };
  let filling = null, visit = null, low = false, empty = false, drawT = 0, t = 0, night = false;

  function nearest(x, z) {
    let best = Infinity, k = -1;
    for (let i = 0; i < pumps.length; i++) { const d = (pumps[i].x - x) ** 2 + (pumps[i].z - z) ** 2; if (d < best) { best = d; k = i; } }
    if (k < 0) return null;
    hit.pump = pumps[k]; hit.dist = Math.sqrt(best);
    return hit;
  }

  function report(type, u, state) {
    info.pump = u.pump; info.fuel = state ? state.fuel : info.fuel; info.litres = u.litres; info.electric = u.electric;
    emit(type, info);
  }

  function stopFilling(state) {
    if (!filling) return;
    const u = filling; filling = null;
    stow(u);
    u.display?.draw(u.litres, u.litres * (u.electric ? KWH_PRICE : PRICE), u.electric);
    report('stop', u, state);
  }

  function hidePrompt() {
    if (!prompt) return;
    prompt.held = false;
    if (prompt.shown) { prompt.shown = false; prompt.el.classList.remove('on'); document.body?.classList?.remove('vr-atpump'); }
  }

  function showPrompt(u, state) {
    if (!prompt) return;
    if (!prompt.shown) { prompt.shown = true; prompt.key = -1; prompt.state = ''; prompt.el.classList.add('on'); document.body?.classList?.add('vr-atpump'); }
    const tap = document.body?.classList?.contains('touch');
    const e = u.electric, full = state.fuel >= 0.999 && !filling;
    const mode = (filling ? 'fill' : full ? 'full' : 'ready') + (e ? 'e' : '') + (tap ? 't' : '');
    if (mode !== prompt.state) {
      prompt.state = mode;
      prompt.title.textContent = filling ? (e ? 'Charging…' : 'Filling up…') : full ? (e ? 'Battery full' : 'Tank full') : tap ? (e ? 'Hold the button to charge' : 'Hold the button to fill up') : e ? 'Hold F to charge' : 'Hold F to fill up';
      prompt.btn.textContent = e ? 'Hold to charge' : 'Hold to fill';
      prompt.btn.style.display = full ? 'none' : '';
    }
    const key = Math.round(u.litres * 100) * 2000 + Math.round(state.fuel * 1000);
    if (key !== prompt.key) {
      prompt.key = key;
      prompt.litres.textContent = u.litres.toFixed(2) + (e ? ' kWh' : ' L');
      prompt.price.textContent = '£' + (u.litres * (e ? KWH_PRICE : PRICE)).toFixed(2);
      prompt.fill.style.transform = 'scaleX(' + state.fuel.toFixed(3) + ')';
    }
  }

  const off = { mode: '', active: false, interact: false };
  function update(dt, state, opts = off) {
    t += dt;
    bayMat.opacity = (night ? 0.85 : 0.6) + Math.sin(t * 3) * 0.14;
    if (!state) { stopFilling(); hidePrompt(); return; }
    if (!Number.isFinite(state.fuel)) state.fuel = 1;
    if (opts.mode !== 'free') { state.fuel = 1; low = empty = false; visit = null; stopFilling(state); hidePrompt(); return; }
    if (opts.active === false) { stopFilling(state); hidePrompt(); return; }

    const spec = state.spec || {}, speed = Math.abs(state.speed || 0);
    const n = nearest(state.x, state.z);
    const u = n && n.dist < n.pump.r && speed < 0.8 ? units[pumps.indexOf(n.pump)] : null;

    if (!u) {
      stopFilling(state); hidePrompt(); visit = null;
    } else if (u !== visit) { // fresh visit: zero the counter
      stopFilling(state); visit = u; u.litres = 0;
      u.electric = spec.id === 'milkfloat';
      u.display?.draw(0, 0, u.electric);
    }

    if (u) {
      const electric = spec.id === 'milkfloat';
      if (electric !== u.electric) { u.electric = electric; u.litres = 0; u.display?.draw(0, 0, electric); }
      const want = (opts.interact || prompt?.held) && state.fuel < 0.999;
      if (want) {
        if (!filling) { filling = u; drawT = 0; attach(u, state); report('start', u, state); }
        const add = Math.min(1 - state.fuel, dt / FILL_SECONDS);
        state.fuel += add;
        u.litres += add * (spec.phys?.tank || TANKS[spec.id] || 45);
        if (state.fuel >= 0.999) {
          state.fuel = 1; filling = null; stow(u);
          u.display?.draw(u.litres, u.litres * (u.electric ? KWH_PRICE : PRICE), u.electric);
          report('filled', u, state);
        } else if ((drawT -= dt) <= 0) {
          drawT = 0.05;
          u.display?.draw(u.litres, u.litres * (u.electric ? KWH_PRICE : PRICE), u.electric);
        }
      } else stopFilling(state);
      showPrompt(u, state);
    }

    if (!u && state.fuel > 0) { // engine off while parked at the pump
      // no throttle in the state, so engine load is estimated from revs and road speed
      const load = clamp(0.1 + 0.55 * clamp(state.rpm || 0, 0, 1) + 0.45 * clamp(speed / (spec.topSpeed || 40), 0, 1), 0, 1) * (state.boosting ? 1.25 : 1);
      state.fuel = Math.max(0, state.fuel - dt * load * (spec.phys?.consumption ?? 1) / (FULL_SECONDS * HARD_LOAD));
    }

    if (state.fuel > LOW) low = false;
    else if (!low) { low = true; info.pump = null; info.fuel = state.fuel; info.litres = 0; info.electric = spec.id === 'milkfloat'; emit('low', info); }
    if (state.fuel > 0) empty = false;
    else if (!empty) { empty = true; info.pump = null; info.fuel = 0; info.litres = 0; info.electric = spec.id === 'milkfloat'; emit('empty', info); }
  }

  function setNight(b) {
    night = !!b;
    for (const m of faceMats) m.emissiveIntensity = night ? 0.85 : 0.25;
    for (const m of globeMats) m.emissiveIntensity = night ? 1 : 0.3;
    glowMat.opacity = night ? 0.5 : 0;
    for (const u of units) u.glow.visible = night;
  }

  function on(type, fn) { handlers[type]?.push(fn); }

  function dispose() {
    filling = visit = null;
    prompt?.dispose();
    const mats = new Set([paintMat, hoseMat, bayMat, glowMat, ...faceMats, ...globeMats]);
    group.traverse(o => o.geometry?.dispose());
    for (const m of mats) { m.map?.dispose(); m.dispose(); }
    group.removeFromParent(); group.clear();
    for (const k in handlers) handlers[k].length = 0;
  }

  return { group, update, pumps, nearest, setNight, on, clearance, dispose };
}
