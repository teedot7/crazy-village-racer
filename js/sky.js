// Sky dome, sun/moon + following shadow camera, clouds, stars, fog and rain.
import * as THREE from 'three';
import {clamp, rng} from './geo.js';

const SUN_DIST = 180;
const RAIN_N = 3000, RAIN_W = 50, RAIN_H = 28;
const BLEND = 1.5; // seconds

// sunAz: heading (0 = north, clockwise). sunEl: elevation in radians.
const TIMES = {
  day:    {zenith: 0x2f6fc4, horizon: 0xbdd3e6, sun: 0xffe9c4, sunI: 3.1, hemiSky: 0xbcd6ff, hemiGround: 0x6b6248, hemiI: 0.55, exposure: 1.0, sunAz: 4.15, sunEl: 0.55, disc: 1, night: 0, cloud: 0xfffaf2},
  sunset: {zenith: 0x35538f, horizon: 0xe9a878, sun: 0xff9a48, sunI: 3.0, hemiSky: 0xa9a6d8, hemiGround: 0x6a4c38, hemiI: 0.55, exposure: 1.08, sunAz: 4.85, sunEl: 0.17, disc: 1, night: 0.08, cloud: 0xffc9a4},
  night:  {zenith: 0x071027, horizon: 0x1d2b4a, sun: 0x9fb8ff, sunI: 0.75, hemiSky: 0x5670b0, hemiGround: 0x2a2c34, hemiI: 0.7, exposure: 1.25, sunAz: 2.4, sunEl: 0.72, disc: 0, night: 1, cloud: 0x38476a},
};
// density: FogExp2 (clear: ~1.5km to 90% fogged). grey: pull sky toward overcast. haze: horizon band up the dome.
const WEATHERS = {
  clear: {density: 0.0012, grey: 0,    sunMul: 1,    hemiMul: 1,    cover: 0.42, haze: 0,    rain: 0},
  rain:  {density: 0.0038, grey: 0.75, sunMul: 0.22, hemiMul: 1.05, cover: 0.95, haze: 0.45, rain: 1},
  fog:   {density: 0.0140, grey: 0.65, sunMul: 0.35, hemiMul: 1.1,  cover: 0.6,  haze: 0.92, rain: 0},
};

const COLOR_KEYS = ['zenith', 'horizon', 'sun', 'hemiSky', 'hemiGround', 'cloud'];
const TIME_NUMS = ['sunI', 'hemiI', 'exposure', 'sunAz', 'sunEl', 'disc', 'night'];
const WEATHER_NUMS = ['density', 'grey', 'sunMul', 'hemiMul', 'cover', 'haze', 'rain'];

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

// Analytic single-scattering look: Rayleigh gradient by air mass, forward-peaked Mie haze round the sun,
// reddened horizon on the sun's side, then a high cirrus veil and a self-shadowed cumulus layer.
// Built twice: once for the dome, once with ENV defined for the reflection map (no sun disc, dark ground).
const SKY_FRAG = /* glsl */`
uniform vec3 uZenith, uHorizon, uSunColor, uSunDir, uCloud;
uniform float uDisc, uNight, uCover, uHaze, uTime, uGrey;
uniform sampler2D uNoise;
varying vec3 vDir;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return texture2D(uNoise, (i + f + 0.5) / 256.0).r;
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < OCTAVES; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3; a *= 0.52; }
  return s;
}
float hg(float c, float g){ return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float mu = dot(d, uSunDir), sd = max(mu, 0.0);
  float clearSun = 1.0 - uGrey;
  float low = 1.0 - smoothstep(0.05, 0.5, uSunDir.y);

  // optical depth grows towards the horizon
  float air = exp(-h * 4.2);
  vec3 col = mix(uZenith, uHorizon, air);
  col *= 1.0 + 0.16 * (mu * mu - 0.35) * (1.0 - air) * clearSun;        // Rayleigh phase
  float toSun = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0);
  float warm = air * pow(toSun, 3.0) * low * clearSun * (1.0 - uNight);
  col = mix(col, col * 0.55 + uSunColor * 0.75, warm * 0.6);
  float mie = (hg(mu, 0.76) * 0.035 + hg(mu, 0.96) * 0.004) * (0.6 + 0.8 * air);
  col += uSunColor * min(mie, 1.4) * clearSun * (1.0 - uNight * 0.75);
  #ifndef ENV
    float disc = smoothstep(0.99986, 0.99993, mu);
    col = mix(col, uSunColor * 14.0, disc * uDisc * clearSun);
    if (uNight > 0.01) {
      vec3 q = d * 140.0, c = floor(q);
      float r = hash(c.xy + c.z * 17.13);
      float star = step(0.985, r) * smoothstep(0.45, 0.1, length(fract(q) - 0.5));
      col += vec3(0.85, 0.9, 1.0) * star * uNight * clearSun * smoothstep(0.02, 0.2, d.y) * 1.3;
      vec3 side = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
      vec3 up = cross(side, uSunDir);
      vec2 m = vec2(dot(d, side), dot(d, up)) / 0.022;
      float moon = smoothstep(1.0, 0.92, length(m)) * step(0.0, mu);
      float shade = 0.8 + 0.35 * noise(m * 2.5 + 7.0);
      col = mix(col, vec3(0.92, 0.94, 1.0) * shade * 1.2, moon * uNight * clearSun);
    }
  #endif

  if (d.y > 0.0) {
    vec2 wind = vec2(uTime * 0.008, uTime * 0.003);
    vec2 base = d.xz / (d.y + 0.12);

    // cirrus: stretched, thin
    float ci = fbm(base * vec2(0.55, 2.6) + wind * 0.4 + 31.0);
    ci = smoothstep(0.52, 0.85, ci) * 0.38 * smoothstep(0.03, 0.3, d.y) * clearSun;
    col = mix(col, uCloud * 0.92 + uSunColor * pow(sd, 6.0) * 0.4, ci);

    // cumulus
    vec2 uv = base * 1.25 + wind;
    uv += (vec2(noise(uv * 2.0), noise(uv * 2.0 + 19.0)) - 0.5) * 0.45;
    float lo = mix(0.74, 0.27, uCover);
    float n = fbm(uv);
    float a = smoothstep(lo, lo + 0.13, n) * smoothstep(0.0, 0.14, d.y);
    if (a > 0.001) {
      float n2 = fbm(uv + normalize(uSunDir.xz + 1e-5) * 0.16);
      float lit = clamp(0.55 + (n - n2) * 4.5, 0.0, 1.0);
      float core = smoothstep(lo + 0.06, lo + 0.34, n);
      vec3 shadeC = uCloud * 0.5 + uZenith * 0.28 + uHorizon * 0.12;
      vec3 litC = uCloud * 0.98 + uSunColor * 0.22 * clearSun;
      vec3 cc = mix(shadeC, litC, lit * (1.0 - core * 0.45));
      cc += uSunColor * pow(sd, 10.0) * (1.0 - core) * 0.9 * clearSun;   // silver lining
      cc = mix(cc, uHorizon * (0.6 + 0.45 * lit - 0.15 * core), uGrey);
      cc = mix(cc, uHorizon, air * 0.55);                                // aerial perspective
      col = mix(col, cc, a * 0.96);
    }
  }

  // horizon (and below) is exactly the fog colour
  float band = 1.0 - smoothstep(0.0, 0.045 + uHaze * 0.95, d.y);
  col = mix(col, uHorizon, clamp(band + uHaze * 0.5, 0.0, 1.0));
  #ifdef ENV
    vec3 ground = mix(vec3(0.085, 0.085, 0.045), uHorizon * 0.12, 0.3) * (1.0 - uNight * 0.85);
    col = mix(col, ground, smoothstep(0.02, -0.06, d.y));
  #endif
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// tileable random field sampled by the cloud noise
function makeNoise() {
  const rand = rng(1234), data = new Uint8Array(256 * 256 * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = rand() * 256 | 0; data[i + 3] = 255; }
  const t = new THREE.DataTexture(data, 256, 256);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const RAIN_VERT = /* glsl */`
uniform vec3 uCam;
uniform float uTime;
attribute float aEnd;
varying float vA;
void main(){
  vec3 box = vec3(${RAIN_W}.0, ${RAIN_H}.0, ${RAIN_W}.0);
  vec3 vel = vec3(1.6, -22.0, 0.7);
  vec3 p = position * box + vel * uTime * (0.85 + 0.3 * fract(position.x * 7.31));
  p = mod(p - uCam, box) - box * 0.5 + uCam;
  p -= vel * 0.035 * aEnd;
  vA = (1.0 - aEnd) * (1.0 - smoothstep(0.3, 0.5, length(p.xz - uCam.xz) / box.x));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const RAIN_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity;
varying float vA;
void main(){
  gl_FragColor = vec4(uColor, uOpacity * (0.25 + 0.75 * vA));
  #include <colorspace_fragment>
}`;

// Same maths as three's ACESFilmicToneMapping. three mixes fog in AFTER tone mapping,
// so the fog colour has to be tone mapped here to meet the dome at the horizon.
function acesFilmic(c, exposure) {
  const e = exposure / 0.6, r = c.r * e, g = c.g * e, b = c.b * e;
  const fit = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  const x = fit(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const y = fit(0.07600 * r + 0.90834 * g + 0.01566 * b);
  const z = fit(0.02840 * r + 0.13383 * g + 0.83777 * b);
  return c.setRGB(
    clamp(1.60475 * x - 0.53108 * y - 0.07367 * z, 0, 1),
    clamp(-0.10208 * x + 1.10813 * y - 0.00605 * z, 0, 1),
    clamp(-0.00327 * x - 0.07276 * y + 1.07602 * z, 0, 1));
}

function makeRain() {
  const rand = rng(77), pos = new Float32Array(RAIN_N * 6), end = new Float32Array(RAIN_N * 2);
  for (let i = 0; i < RAIN_N; i++) {
    const x = rand(), y = rand(), z = rand();
    pos.set([x, y, z, x, y, z], i * 6);
    end[i * 2 + 1] = 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG, transparent: true, depthWrite: false, fog: false,
    uniforms: {uCam: {value: new THREE.Vector3()}, uTime: {value: 0}, uColor: {value: new THREE.Color()}, uOpacity: {value: 0}},
  });
  const mesh = new THREE.LineSegments(geo, mat);
  mesh.name = 'rain'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 10;
  return mesh;
}

export function createSky(scene, renderer) {
  const state = {time: 'day', weather: 'clear', wet: 0};

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const uniforms = {
    uZenith: {value: new THREE.Color()}, uHorizon: {value: new THREE.Color()}, uSunColor: {value: new THREE.Color()},
    uSunDir: {value: new THREE.Vector3(0, 1, 0)}, uCloud: {value: new THREE.Color()},
    uDisc: {value: 1}, uNight: {value: 0}, uCover: {value: 0}, uHaze: {value: 0}, uTime: {value: 0}, uGrey: {value: 0},
    uNoise: {value: makeNoise()},
  };
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 20),
    new THREE.ShaderMaterial({uniforms, defines: {OCTAVES: 5}, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false})
  );
  // drawn after the opaque scene so only visible sky pixels are shaded
  dome.name = 'sky'; dome.frustumCulled = false; dome.renderOrder = 1000;

  // reflection / ambient environment, baked from the same sky
  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20),
    new THREE.ShaderMaterial({uniforms, defines: {ENV: 1, OCTAVES: 5}, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false}));
  envScene.add(envDome);
  let pmrem = null, envTarget = null, envDirty = true;
  function makeEnv(r = renderer) {
    if (envTarget && !envDirty) return envTarget.texture;
    if (!r?.isWebGLRenderer) return null;
    pmrem ||= new THREE.PMREMGenerator(r);
    const prevTarget = r.getRenderTarget(), next = pmrem.fromScene(envScene, 0.02);
    r.setRenderTarget(prevTarget);
    envTarget?.dispose();
    envTarget = next;
    envDirty = false;
    scene.environment = next.texture;
    return next.texture;
  }

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  const sc = sun.shadow.camera;
  let shadowHalf = 60, shadowSize = 2048;
  function frameShadow(size, half) {
    if (size !== shadowSize) { sun.shadow.map?.dispose(); sun.shadow.map = null; }
    shadowSize = size; shadowHalf = half;
    sun.shadow.mapSize.set(size, size);
    sc.left = sc.bottom = -half; sc.right = sc.top = half;
    sc.updateProjectionMatrix();
  }
  sc.near = 20; sc.far = SUN_DIST + 160;
  frameShadow(shadowSize, shadowHalf);
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  const fog = new THREE.FogExp2(0xffffff, 0.001);
  scene.fog = fog;
  // gfx.js renders in linear HDR, where fog is mixed before tone mapping: it swaps this colour in
  fog.hdr = uniforms.uHorizon.value;
  scene.environmentIntensity = 0.55;
  const rain = makeRain();
  scene.add(dome, sun, sun.target, hemi, rain);

  // blend endpoints: cur = lerp(from, to, smoothstep(k))
  const snapshot = (src, colors, nums) => {
    const o = {};
    for (const k of colors) o[k] = new THREE.Color(src[k]);
    for (const k of nums) o[k] = src[k];
    return o;
  };
  const channel = (table, key, colors, nums) => {
    const from = snapshot(table[key], colors, nums), cur = snapshot(table[key], colors, nums), to = snapshot(table[key], colors, nums);
    let k = 1;
    return {
      cur,
      set(name) {
        const src = table[name];
        for (const c of colors) { from[c].copy(cur[c]); to[c].set(src[c]); }
        for (const n of nums) { from[n] = cur[n]; to[n] = src[n]; }
        k = 0;
      },
      settled: () => k >= 1,
      step(dt) {
        if (k >= 1) return;
        k = Math.min(1, k + dt / BLEND);
        const e = k * k * (3 - 2 * k);
        for (const c of colors) cur[c].lerpColors(from[c], to[c], e);
        for (const n of nums) cur[n] = from[n] + (to[n] - from[n]) * e;
      },
    };
  };
  const time = channel(TIMES, state.time, COLOR_KEYS, TIME_NUMS);
  const weather = channel(WEATHERS, state.weather, [], WEATHER_NUMS);

  const dir = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), centre = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0), grey = new THREE.Color(), lum = c => c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
  let clock = 0;

  function overcast(out, src, amount) {
    const l = lum(src);
    grey.setRGB(l * 0.95, l, l * 1.06);
    out.copy(src).lerp(grey, amount);
  }

  function apply(camPos) {
    const t = time.cur, w = weather.cur;
    const ce = Math.cos(t.sunEl);
    dir.set(Math.sin(t.sunAz) * ce, Math.sin(t.sunEl), -Math.cos(t.sunAz) * ce);
    uniforms.uSunDir.value.copy(dir);
    overcast(uniforms.uZenith.value, t.zenith, w.grey);
    overcast(uniforms.uHorizon.value, t.horizon, w.grey);
    uniforms.uSunColor.value.copy(t.sun);
    uniforms.uCloud.value.copy(t.cloud);
    uniforms.uDisc.value = t.disc;
    uniforms.uNight.value = t.night;
    uniforms.uCover.value = w.cover;
    uniforms.uHaze.value = w.haze;
    uniforms.uGrey.value = w.grey;
    uniforms.uTime.value = clock;

    acesFilmic(fog.color.copy(uniforms.uHorizon.value), t.exposure);
    fog.density = w.density;
    renderer.toneMappingExposure = t.exposure;

    sun.color.copy(t.sun);
    sun.intensity = t.sunI * w.sunMul;
    overcast(hemi.color, t.hemiSky, w.grey * 0.6);
    hemi.groundColor.copy(t.hemiGround);
    hemi.intensity = t.hemiI * w.hemiMul;

    // snap the shadow frustum centre to whole texels in light space to stop edges crawling
    right.crossVectors(Y, dir).normalize();
    up.crossVectors(dir, right);
    const texel = 2 * shadowHalf / shadowSize;
    const a = Math.round(camPos.dot(right) / texel) * texel, b = Math.round(camPos.dot(up) / texel) * texel, c = camPos.dot(dir);
    centre.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(dir, SUN_DIST);

    dome.position.copy(camPos);

    const ru = rain.material.uniforms;
    rain.visible = w.rain > 0.01;
    ru.uCam.value.copy(camPos);
    ru.uTime.value = clock;
    ru.uOpacity.value = 0.55 * w.rain;
    ru.uColor.value.copy(fog.color).multiplyScalar(1.5).addScalar(0.08);
  }

  const origin = new THREE.Vector3();
  apply(origin);
  makeEnv();

  return {
    state,
    envScene,
    makeEnv,
    /** a tier from quality.js; safe to call at any time */
    setQuality(q) {
      frameShadow(q.shadowMap, q.shadowHalf);
      const type = q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
      if (type !== renderer.shadowMap.type) {
        renderer.shadowMap.type = type;
        scene.traverse(o => { for (const m of [].concat(o.material || [])) m.needsUpdate = true; });
      }
      rain.geometry.setDrawRange(0, q.rain * 2);
      if (dome.material.defines.OCTAVES !== q.octaves) { dome.material.defines.OCTAVES = q.octaves; dome.material.needsUpdate = true; }
    },
    /** after a lost WebGL context the baked reflection map is blank */
    restore() { pmrem = envTarget = null; envDirty = true; },
    update(dt, camPos) {
      clock = (clock + dt) % 3600;
      time.step(dt);
      weather.step(dt);
      // soak in ~3s, dry out more slowly
      const goal = state.weather === 'rain' ? 1 : 0;
      state.wet = clamp(state.wet + clamp(goal - state.wet, -dt / 6, dt / 3), 0, 1);
      apply(camPos || origin);
      if (envDirty && time.settled() && weather.settled()) makeEnv();
    },
    setTime(name) {
      if (!TIMES[name] || name === state.time) return;
      state.time = name;
      time.set(name);
      envDirty = true;
    },
    setWeather(name) {
      if (!WEATHERS[name] || name === state.weather) return;
      state.weather = name;
      weather.set(name);
      envDirty = true;
    },
  };
}
