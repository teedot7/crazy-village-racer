// Pooled particles (tyre smoke, dust, grass, spray, flames, sparks, leaves) and skid marks.
import * as THREE from 'three';
import { fwd, rng } from './geo.js';

const MAX = 1500, SEGS = 3000, RANGE2 = 120 * 120, LIFT = 0.12;
const rand = rng(77);
const rr = (a, b) => a + (b - a) * rand();

function spriteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const VERT = `
attribute vec3 pColor;
attribute float pAlpha;
attribute float pSize;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = pAlpha > 0.0 ? min(pSize * uScale * projectionMatrix[1][1] / max(0.1, -mvPosition.z), 512.0) : 0.0;
  vColor = pColor;
  vAlpha = pAlpha;
  #include <fog_vertex>
}`;

const FRAG = `
uniform sampler2D map;
varying vec3 vColor;
varying float vAlpha;
#include <fog_pars_fragment>
void main() {
  float a = texture2D(map, gl_PointCoord).a * vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// size0 -> size1 over life, gravity (m/s^2, + = down), drag (1/s)
const kind = (color, alpha, life, size0, size1, grav, drag) =>
  ({ color: new THREE.Color(color), alpha, life, size0, size1, grav, drag });
const SMOKE = kind(0xd6d6d6, 0.42, 1.1, 0.5, 2.4, -0.6, 1.6);
const DUST = kind(0xa88c62, 0.45, 1.0, 0.45, 1.9, -0.2, 1.8);
const GRASS = kind(0x5f8a2e, 1.0, 0.7, 0.14, 0.1, 9, 0.5);
const SPRAY = kind(0xc4d2dc, 0.3, 0.6, 0.35, 1.7, 3, 1.2);
const FLAME = kind(0xff8a20, 0.95, 0.16, 0.55, 0.15, 0, 2);
const CORE = kind(0xfff0a8, 1.0, 0.09, 0.32, 0.12, 0, 2);
const SPARK = kind(0xffc445, 1.0, 0.45, 0.05, 0.02, 9.8, 0.6);
const LEAF = kind(0x55702a, 1.0, 1.3, 0.07, 0.06, 2.5, 1.5);

export function createEffects(scene, world) {
  // ---- particles ----
  const pos = new Float32Array(MAX * 3), col = new Float32Array(MAX * 3);
  const alpha = new Float32Array(MAX), size = new Float32Array(MAX);
  const vel = new Float32Array(MAX * 3);
  const age = new Float32Array(MAX), life = new Float32Array(MAX);
  const kinds = new Array(MAX).fill(SMOKE);
  let next = 0;

  const geo = new THREE.BufferGeometry();
  const dyn = (arr, n) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
  const attrs = [dyn(pos, 3), dyn(col, 3), dyn(alpha, 1), dyn(size, 1)];
  geo.setAttribute('position', attrs[0]);
  geo.setAttribute('pColor', attrs[1]);
  geo.setAttribute('pAlpha', attrs[2]);
  geo.setAttribute('pSize', attrs[3]);

  const tex = spriteTexture();
  const uniforms = THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  uniforms.map = { value: tex };
  uniforms.uScale = { value: 400 };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, fog: true
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 2;
  const bufSize = new THREE.Vector2();
  // half the drawing-buffer height: a world-unit size projects correctly at any resolution
  points.onBeforeRender = renderer => { const rt = renderer.getRenderTarget(); uniforms.uScale.value = (rt ? rt.height : renderer.getDrawingBufferSize(bufSize).y) * 0.5; };
  scene.add(points);

  let light = 1, density = 1, drawn = false;
  function emit(k, x, y, z, vx, vy, vz) {
    const i = next, j = i * 3;
    next = (next + 1) % MAX;
    kinds[i] = k;
    pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
    vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz;
    const shade = rr(0.85, 1.1) * (k.grav > 9 || k.drag === 2 ? 1 : light); // sparks and flames glow, the rest is lit
    col[j] = k.color.r * shade; col[j + 1] = k.color.g * shade; col[j + 2] = k.color.b * shade;
    age[i] = 0;
    life[i] = k.life * rr(0.7, 1.3);
    alpha[i] = k.alpha;
    size[i] = k.size0;
  }

  // ---- skid marks ----
  const sPos = new Float32Array(SEGS * 4 * 3);
  const sIdx = new Uint16Array(SEGS * 6);
  for (let i = 0; i < SEGS; i++) {
    const v = i * 4;
    sIdx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
  }
  const sGeo = new THREE.BufferGeometry();
  const sAttr = dyn(sPos, 3);
  sGeo.setAttribute('position', sAttr);
  sGeo.setIndex(new THREE.BufferAttribute(sIdx, 1));
  sGeo.setDrawRange(0, 0);
  const sMat = new THREE.MeshBasicMaterial({
    color: 0x0c0b0a, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4
  });
  const skids = new THREE.Mesh(sGeo, sMat);
  skids.frustumCulled = false;
  skids.renderOrder = 1;
  scene.add(skids);

  let sNext = 0, sCount = 0, dirtyFrom = 0, dirtyN = 0;

  // one wheel's ribbon: previous left/right edge points carry over so segments join
  const newTrail = () => ({ on: false, x: 0, z: 0, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, edge: false });

  function skid(t, x, z) {
    if (!t.on) { t.on = true; t.edge = false; t.x = x; t.z = z; return; }
    const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz);
    if (d > 3) { t.edge = false; t.x = x; t.z = z; return; }
    if (d < 0.3) return;
    const nx = -dz / d * 0.11, nz = dx / d * 0.11;
    if (!t.edge) {
      t.lx = t.x + nx; t.lz = t.z + nz; t.ly = world.heightAt(t.lx, t.lz) + LIFT;
      t.rx = t.x - nx; t.rz = t.z - nz; t.ry = world.heightAt(t.rx, t.rz) + LIFT;
      t.edge = true;
    }
    const lx = x + nx, lz = z + nz, ly = world.heightAt(lx, lz) + LIFT;
    const rx = x - nx, rz = z - nz, ry = world.heightAt(rx, rz) + LIFT;
    const o = sNext * 12;
    sPos[o] = t.lx; sPos[o + 1] = t.ly; sPos[o + 2] = t.lz;
    sPos[o + 3] = t.rx; sPos[o + 4] = t.ry; sPos[o + 5] = t.rz;
    sPos[o + 6] = lx; sPos[o + 7] = ly; sPos[o + 8] = lz;
    sPos[o + 9] = rx; sPos[o + 10] = ry; sPos[o + 11] = rz;
    if (dirtyN === 0) dirtyFrom = sNext;
    dirtyN++;
    sNext = (sNext + 1) % SEGS;
    if (sCount < SEGS) sCount++;
    t.lx = lx; t.ly = ly; t.lz = lz; t.rx = rx; t.ry = ry; t.rz = rz;
    t.x = x; t.z = z;
  }

  function flushSkids() {
    if (!dirtyN) return;
    sAttr.clearUpdateRanges();
    if (dirtyN >= SEGS) sAttr.addUpdateRange(0, SEGS * 12);
    else {
      const first = Math.min(dirtyN, SEGS - dirtyFrom);
      sAttr.addUpdateRange(dirtyFrom * 12, first * 12);
      if (dirtyN > first) sAttr.addUpdateRange(0, (dirtyN - first) * 12);
    }
    sAttr.needsUpdate = true;
    sGeo.setDrawRange(0, sCount * 6);
  }
  // ranges accumulate until a render has actually uploaded them
  skids.onAfterRender = () => { dirtyN = 0; };

  // ---- per car ----
  let memory = new WeakMap();   // state -> trails and emission accumulators
  function info(state) {
    let c = memory.get(state);
    if (!c) {
      c = { left: newTrail(), right: newTrail(), smoke: 0, grass: 0, spray: 0, flame: 0, hitWait: 0 };
      memory.set(state, c);
    }
    return c;
  }

  // fractional emission: returns how many to spawn this frame
  function due(c, key, rate, dt) {
    c[key] += rate * density * dt;
    const n = c[key] | 0;
    c[key] -= n;
    return n;
  }

  function carFx(state, dt, camera, wet) {
    const c = info(state);
    c.hitWait -= dt;
    const dxc = state.x - camera.position.x, dzc = state.z - camera.position.z;
    if (dxc * dxc + dzc * dzc > RANGE2) { c.left.on = c.right.on = false; return; }

    const f = fwd(state.heading), rx = -f.z, rz = f.x;
    const y = state.y, speed = Math.abs(state.speed), slip = state.slip;
    const onRoad = state.surface !== 'grass';
    const vx = state.vx, vz = state.vz;
    const bx = state.x - f.x * 1.3, bz = state.z - f.z * 1.3;   // rear axle

    if (slip > 0.35 && onRoad) {
      skid(c.left, bx - rx * 0.75, bz - rz * 0.75);
      skid(c.right, bx + rx * 0.75, bz + rz * 0.75);
    } else c.left.on = c.right.on = false;

    if (slip > 0.35 && onRoad && wet <= 0.6) {
      for (let n = due(c, 'smoke', 50 * slip * (1 - wet), dt); n > 0; n--) {
        const s = rand() < 0.5 ? -0.75 : 0.75;
        emit(SMOKE, bx + rx * s + rr(-0.2, 0.2), y + 0.25, bz + rz * s + rr(-0.2, 0.2),
          vx * 0.15 + rr(-0.6, 0.6), rr(0.2, 1), vz * 0.15 + rr(-0.6, 0.6));
      }
    }
    if (!onRoad && speed > 2) {
      for (let n = due(c, 'grass', Math.min(speed, 30) * 2, dt); n > 0; n--) {
        const s = rand() < 0.5 ? -0.75 : 0.75, x = bx + rx * s, z = bz + rz * s;
        if (rand() < 0.5 && wet < 0.5) {
          emit(DUST, x, y + 0.25, z, vx * 0.2 + rr(-0.8, 0.8), rr(0.3, 1.2), vz * 0.2 + rr(-0.8, 0.8));
        } else {
          emit(GRASS, x, y + 0.2, z, vx * 0.35 + rr(-1.5, 1.5), rr(1.5, 4), vz * 0.35 + rr(-1.5, 1.5));
        }
      }
    }
    if (wet > 0.3 && speed > 8 && onRoad) {
      for (let n = due(c, 'spray', Math.min(speed, 40) * 1.6 * wet, dt); n > 0; n--) {
        const s = rand() < 0.5 ? -0.75 : 0.75;
        emit(SPRAY, bx + rx * s - f.x * 0.4, y + 0.25, bz + rz * s - f.z * 0.4,
          vx * 0.45 + rr(-1, 1), rr(0.8, 2.6), vz * 0.45 + rr(-1, 1));
      }
    }
    if (state.boosting) {
      // exhaust sits behind the rear bumper; inherits car velocity so the flame stays attached
      const ex = state.x - f.x * 2.05, ez = state.z - f.z * 2.05;
      for (let n = due(c, 'flame', 110, dt); n > 0; n--) {
        const back = rr(2, 6);
        emit(rand() < 0.35 ? CORE : FLAME, ex + rx * rr(-0.1, 0.1), y + 0.45, ez + rz * rr(-0.1, 0.1),
          vx - f.x * back + rr(-0.4, 0.4), rr(-0.3, 0.5), vz - f.z * back + rr(-0.4, 0.4));
      }
    }
    // hit is strength for one frame; the cooldown stops a scrape flooding the pool
    if (state.hit > 0.15 && c.hitWait <= 0) {
      c.hitWait = 0.12;
      const power = Math.min(state.hit, 8);
      const n = (10 + Math.min(30, power * 8 | 0)) * density | 0;
      const hx = state.x + f.x * (state.speed >= 0 ? 1.6 : -1.6);
      const hz = state.z + f.z * (state.speed >= 0 ? 1.6 : -1.6);
      for (let i = 0; i < n; i++) {
        if (i & 1) {
          emit(SPARK, hx, y + 0.6, hz, vx * 0.4 + rr(-5, 5), rr(0.5, 5), vz * 0.4 + rr(-5, 5));
        } else {
          emit(LEAF, hx + rr(-0.6, 0.6), y + rr(0.6, 1.6), hz + rr(-0.6, 0.6),
            vx * 0.25 + rr(-3, 3), rr(0.5, 3.5), vz * 0.25 + rr(-3, 3));
        }
      }
    }
  }

  function update(dt, cars, camera, wet = 0) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    for (let i = 0; i < MAX; i++) {
      if (alpha[i] <= 0) continue;
      const k = kinds[i], j = i * 3;
      age[i] += dt;
      const t = age[i] / life[i];
      if (t >= 1) { alpha[i] = 0; continue; }
      const damp = Math.max(0, 1 - k.drag * dt);
      vel[j] *= damp; vel[j + 2] *= damp;
      vel[j + 1] = vel[j + 1] * damp - k.grav * dt;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      size[i] = k.size0 + (k.size1 - k.size0) * t;
      alpha[i] = k.alpha * (1 - t * t);
      // falling bits come to rest on the ground
      if (k.grav > 0) {
        const floor = world.heightAt(pos[j], pos[j + 2]) + 0.05;
        if (pos[j + 1] < floor) { pos[j + 1] = floor; vel[j] = vel[j + 1] = vel[j + 2] = 0; }
      }
    }
    for (let i = 0; i < cars.length; i++) carFx(cars[i].state, dt, camera, wet);
    // nothing to upload while the pool is empty (and has already been uploaded empty)
    let live = false;
    for (let i = 0; i < MAX && !live; i++) live = alpha[i] > 0;
    if (live || drawn) for (let i = 0; i < attrs.length; i++) attrs[i].needsUpdate = true;
    drawn = live;
    flushSkids();
  }

  function clear() {
    alpha.fill(0);
    attrs[2].needsUpdate = true;
    memory = new WeakMap();
    sNext = sCount = dirtyN = dirtyFrom = 0;
    sGeo.setDrawRange(0, 0);
  }

  /** 1 = daylight; lower dims smoke, dust and spray */
  return { update, clear, setLight(v) { light = v; }, setDensity(v) { density = v; } };
}
