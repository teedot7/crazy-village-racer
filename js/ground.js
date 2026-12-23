// Terrain, land use, water, roads and the racing circuit ribbon.
import { tarmacOf } from './ashley.js';
import * as THREE from 'three';
import { rng, pointInPoly, clamp, lerp } from './geo.js';

const SEG = 3;
// terrain: cells per chunk, index strides, and the distance at which each gives way to the next
const CHUNK = 32, STRIDES = [1, 2, 4, 8], RANGE = [220, 500, 1100], BLOCK = 4;
// muted, late-summer English palette (sRGB)
const AREA_COL = { farmland: 0x9a8f5c, meadow: 0x72813f, grass: 0x647c3a, grassland: 0x7f8248, wood: 0x46502e, forest: 0x3d4829,
  scrub: 0x5c6838, residential: 0x6b7b40, school: 0x6d8140, farmyard: 0x84745a, parking: 0x77746b, bicycle_parking: 0x77746b,
  commercial: 0x858178, quarry: 0xa2977f, brownfield: 0x7e6e52, grave_yard: 0x586c3c, recreation_ground: 0x647f3a };
const GRASS = 0x6b7a3c;
// farmland: [colour, row type]  1 ploughed, 2 young crop in drills, 3 stubble, 0 ley/pasture
const FIELDS = [[0x7a5f43, 1], [0x6f5840, 1], [0x7c8444, 2], [0xa89656, 2], [0xb3a06a, 3], [0xa89868, 3], [0x71803e, 0], [0x8a8a4a, 0]];

// ---- procedural textures ----------------------------------------------------
const sharp = new Set(); // the textures filtered anisotropically, so quality can turn that down
function setup(t, srgb, nearest) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  t.minFilter = nearest ? THREE.NearestMipmapNearestFilter : THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = nearest ? 1 : 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  if (!nearest) sharp.add(t);
  return t;
}
const dataTex = (data, w, h, srgb, nearest) => setup(new THREE.DataTexture(data, w, h, THREE.RGBAFormat), srgb, nearest);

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
  return dataTex(d, N, N);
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
  return dataTex(d, N, N);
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
  return { map: dataTex(map, N, N, true), normalMap: normalTex(h, N, o.bump), roughnessMap: dataTex(rm, N, N) };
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
  return dataTex(d, N, N);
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
  return { map: dataTex(d, N, N), normalMap: normalTex(h, N, 1.6) };
}

const chevronTex = () => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 96;
  const g = c.getContext('2d'), fill = (col, x, y, w, h) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  fill('#eeeadd', 0, 0, 128, 96); fill('#191919', 4, 4, 120, 88);
  for (const x of [20, 68]) for (let y = 0; y < 68; y += 2) fill('#f2c11d', x + (34 - Math.abs(y - 34)), 14 + y, 18, 2);
  return setup(new THREE.CanvasTexture(c), true);
};

// ---- shaders -----------------------------------------------------------------
const VERT_DECL = `#include <common>
attribute vec2 rd;
varying vec2 vRd;
varying vec3 vWp;`;
const VERT_MAIN = `#include <begin_vertex>
vRd = rd;
vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;`;
const FRAG_DECL = `#include <common>
uniform float uWet;
uniform sampler2D uNoise;
varying vec2 vRd;
varying vec3 vWp;
float puddle = 0.0, gloss = 0.0, roughAdd = 0.0;
float bell(float x, float w) { x /= w; return exp(-x * x); }`;
// sky reflection on anything wet, scaled by the ambient light so it dims at night
const FRAG_REFLECT = `#include <lights_fragment_end>
#if defined( RE_IndirectDiffuse )
{
  float fres = 0.02 + 0.98 * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 5.0);
  reflectedLight.indirectSpecular += irradiance * RECIPROCAL_PI * fres * gloss * 1.3;
}
#endif`;

/** MeshStandardMaterial with a surface fragment in place of the colour map lookup */
function surface(key, params, shared, body, offset = 0, uniforms = {}, decl = '') {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...params });
  if (offset) { m.polygonOffset = true; m.polygonOffsetFactor = -offset; m.polygonOffsetUnits = -offset * 2; }
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_DECL).replace('#include <begin_vertex>', VERT_MAIN);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', FRAG_DECL + '\n' + decl)
      .replace('#include <map_fragment>', body)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(mix(roughnessFactor + roughAdd, (roughnessFactor + roughAdd) * 0.4, uWet), 0.04, 1.0);
roughnessFactor = mix(roughnessFactor, 0.04, puddle);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(mix(normal, nonPerturbedNormal, puddle));`)
      .replace('#include <lights_fragment_end>', FRAG_REFLECT);
  };
  m.customProgramCacheKey = () => 'ground-' + key;
  return m;
}

// asphalt: rd = (metres right of centre, half width)
const tarBody = circuit => `
vec2 wp = vWp.xz;
vec4 n1 = texture2D(uNoise, wp / 5.3), n2 = texture2D(uNoise, wp / 47.0);
float edge = vRd.y - abs(vRd.x);
float ragged = edge - ${circuit ? '0.16' : '0.34'} * smoothstep(0.35, 1.0, texture2D(uNoise, wp / 3.1).g) - 0.07 * texture2D(uNoise, wp / 0.9).a;
if (ragged < 0.0) discard;
vec3 col = texture2D(map, vMapUv).rgb;
col = mix(col, texture2D(map, vMapUv.yx * 0.31).rgb, 0.3);
col *= 0.86 + 0.28 * n2.r;
vec4 wear = texture2D(uWear, wp / 32.0 + (n2.gb - 0.5) * 0.12);
float amount = ${circuit ? '0.35' : '1.0'} * smoothstep(0.25, 0.6, texture2D(uNoise, wp / 131.0).g);
col *= 1.0 + (wear.r - 0.502) * 0.9 * amount;
float seam = wear.g * ${circuit ? '0.6' : 'max(amount, 0.35)'};
float crack = wear.b * ${circuit ? '0.25' : '(0.35 + 0.65 * smoothstep(0.4, 0.75, n2.a) + 0.6 * bell(edge, 0.5))'};
col = mix(col, vec3(0.018), saturate(seam) * 0.8);
col *= 1.0 - saturate(crack) * 0.65;
// polished wheel tracks, loose chippings between them
float lane = ${circuit ? 'abs(vRd.x)' : 'vRd.y > 2.2 ? abs(abs(vRd.x) - vRd.y * 0.5) : abs(vRd.x)'};
float track = bell(lane - 0.82, 0.3) * (0.65 + 0.5 * n1.g);
col *= 1.0 - ${circuit ? '0.22' : '0.14'} * track;
float loose = ${circuit ? 'smoothstep(1.4, 2.6, abs(vRd.x))' : 'bell(lane, 0.3)'} * smoothstep(0.55, 0.85, n1.a);
col = mix(col, col * vec3(1.35, 1.26, 1.1), loose * 0.6);
roughAdd = -0.2 * track - 0.3 * saturate(seam);
// grit and mud washed in from the verge
float dirt = ${circuit ? '0.45' : '1.0'} * (1.0 - smoothstep(0.02, 0.35 + 0.5 * n1.b, ragged));
vec3 mud = mix(vec3(0.085, 0.056, 0.030), vec3(0.24, 0.19, 0.12), step(0.62, texture2D(uNoise, wp / 0.55).a));
col = mix(col, mud, dirt * (0.45 + 0.5 * n1.r));
roughAdd += 0.08 * dirt;
puddle = smoothstep(0.66, 0.72, texture2D(uNoise, wp / 11.0).b + 0.13 * track + 0.12 * bell(edge - 0.3, 0.4)) * smoothstep(0.3, 0.9, uWet);
col *= mix(1.0, 0.52, uWet);
col *= 1.0 - 0.45 * puddle;
gloss = max(puddle, uWet * 0.3);
diffuseColor.rgb *= col;`;

// unsealed track: ruts, grass crown, soft ragged edges
const trackBody = (ruts, tint) => `
vec2 wp = vWp.xz;
vec4 n1 = texture2D(uNoise, wp / 4.1), n2 = texture2D(uNoise, wp / 37.0);
float edge = vRd.y - abs(vRd.x) - 0.5 * texture2D(uNoise, wp / 2.3).g - 0.12 * texture2D(uNoise, wp / 0.7).a + 0.22;
if (edge < 0.0) discard;
vec3 col = texture2D(map, vMapUv).rgb * ${tint} * (0.8 + 0.4 * n2.r);
vec3 cover = texture2D(uCover, wp / 3.3).rgb;
vec3 grass = mix(vec3(0.075, 0.105, 0.022), vec3(0.19, 0.18, 0.055), n1.r) * (0.35 + 1.3 * cover.r);
float rut = ${ruts ? 'bell(abs(vRd.x) - min(0.8, vRd.y * 0.55), 0.26)' : 'bell(vRd.x, vRd.y * 0.5)'};
float green = ${ruts ? 'bell(vRd.x, 0.28 + 0.2 * n1.g) * step(1.2, vRd.y) * smoothstep(0.2, 0.55, n2.g + cover.r * 0.3)' : '0.0'};
green = max(green, (1.0 - smoothstep(0.0, 0.45, edge)) * 0.9);
col = mix(col, col * vec3(0.62, 0.55, 0.47), rut * 0.7);
col = mix(col, grass, smoothstep(0.25, 0.75, green + (cover.r - 0.45) * 0.6));
roughAdd = 0.03;
puddle = smoothstep(0.6, 0.68, texture2D(uNoise, wp / 7.0).b + 0.24 * rut) * smoothstep(0.25, 0.8, uWet) * (1.0 - green);
col *= mix(1.0, 0.55, uWet);
col = mix(col, vec3(0.045, 0.032, 0.018), puddle * 0.75);
gloss = puddle;
diffuseColor.rgb *= col;`;

// soft shoulder under the tarmac: grit, then mud, then grass creeping in
const VERGE_BODY = `
vec2 wp = vWp.xz;
vec4 n1 = texture2D(uNoise, wp / 3.7);
float edge = vRd.y - abs(vRd.x);
vec3 cover = texture2D(uCover, wp / 3.1).rgb;
if (edge + (cover.r - 0.45) * 0.5 + (n1.g - 0.5) * 0.9 < 0.22) discard;
vec3 grit = texture2D(map, vMapUv).rgb;
vec3 mud = grit * vec3(0.66, 0.5, 0.34);
vec3 grass = mix(vec3(0.07, 0.10, 0.022), vec3(0.17, 0.17, 0.05), n1.r) * (0.35 + 1.3 * cover.r);
float t = edge + (n1.b - 0.5) * 0.5;
vec3 col = mix(mud, grit, smoothstep(0.55, 0.8, t));
col = mix(grass, col, smoothstep(0.28, 0.55, t + (0.5 - cover.r) * 0.4));
puddle = smoothstep(0.68, 0.75, texture2D(uNoise, wp / 5.0).b) * smoothstep(0.3, 0.9, uWet) * smoothstep(0.35, 0.6, t);
col *= mix(1.0, 0.58, uWet) * (1.0 - 0.4 * puddle);
gloss = puddle;
diffuseColor.rgb *= col;`;

const TERRAIN_DECL = `uniform sampler2D uLand;
uniform sampler2D uField;
uniform vec4 uBounds;`;
// rd.x = 0 on the map, towards 1 out on the skirt
const TERRAIN_BODY = `
vec2 wp = vWp.xz;
vec4 n1 = texture2D(uNoise, wp / 29.0), n2 = texture2D(uNoise, wp / 173.0 + 0.37), n3 = texture2D(uNoise, wp / 907.0 + 0.61);
vec2 q = (wp + (n1.rg - 0.5) * 9.0 - uBounds.xy) / uBounds.zw;
vec4 land = texture2D(uLand, q);
vec4 field = texture2D(uField, (wp + (n1.ba - 0.5) * 3.0 - uBounds.xy) / uBounds.zw);
vec3 cov = texture2D(map, vMapUv).rgb;
mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
vec3 cov2 = texture2D(map, rot * wp / 17.3).rgb;
float blade = mix(cov.r, cov2.r, smoothstep(0.3, 0.7, n1.a));
vec3 col = land.rgb * (0.45 + 1.15 * blade) * (0.72 + 0.56 * texture2D(uNoise, rot * wp / 11.0).a);
// drifts of lusher and drier growth at several sizes
col = mix(col, col * vec3(1.28, 1.12, 0.72), smoothstep(0.5, 0.82, n2.r) * 0.75);
col = mix(col, col * vec3(0.68, 0.82, 0.78), smoothstep(0.52, 0.85, n1.g) * 0.7);
col *= (0.82 + 0.36 * n3.b) * (0.88 + 0.24 * n2.g);
// woodland floor
float litter = land.a * smoothstep(0.15, 0.7, land.a + n1.r - 0.5);
vec3 leaf = mix(vec3(0.028, 0.019, 0.009), vec3(0.20, 0.105, 0.035), mix(cov.g, cov2.g, 0.35));
col = mix(col, mix(leaf, col, smoothstep(0.62, 0.85, n1.b)), litter);
// drilled and ploughed fields
float kind = floor(field.g * 255.0 / 80.0 + 0.5);
if (kind > 0.5) {
  float a = field.r * 3.14159265;
  float u = dot(wp, vec2(cos(a), sin(a)));
  float spacing = kind < 1.5 ? 0.9 : kind < 2.5 ? 0.6 : 0.75;
  float x = u / spacing;
  float keep = 1.0 - smoothstep(0.2, 0.6, fwidth(x));
  float row = sin(6.2831853 * x + (n1.r - 0.5) * 2.0);
  float tram = (1.0 - smoothstep(0.25, 0.55, abs(mod(u, 18.0) - 9.0) - 0.7)) * (1.0 - smoothstep(0.3, 1.5, fwidth(u)));
  if (kind < 1.5) {
    col = land.rgb * (0.4 + 1.2 * cov.b) * (0.85 + 0.3 * n2.g);
    col *= 1.0 + 0.42 * row * keep;
    roughAdd = -0.08 * keep * max(-row, 0.0);
  } else if (kind < 2.5) {
    vec3 soil = vec3(0.13, 0.085, 0.045) * (0.5 + cov.b);
    col = mix(col, soil, (0.5 - 0.5 * row) * keep * smoothstep(0.25, 0.75, n2.b + 0.25));
    col *= 1.0 - 0.3 * tram;
  } else {
    vec3 straw = land.rgb * (0.35 + 1.3 * blade);
    col = mix(straw, straw * vec3(0.62, 0.54, 0.42), (0.5 - 0.5 * row) * keep);
    col *= 1.0 + 0.3 * bell(mod(u, 7.0) - 3.5, 0.8) * (1.0 - smoothstep(0.3, 1.2, fwidth(u))) - 0.25 * tram;
  }
}
col = mix(col, vec3(0.30, 0.36, 0.22), saturate(vRd.x * 1.8));
col *= mix(1.0, 0.68, uWet);
diffuseColor.rgb *= col;`;

const WATER_BODY = `
vec2 wp = vWp.xz;
vec3 col = diffuseColor.rgb * (0.75 + 0.5 * texture2D(uNoise, wp / 23.0).r);
diffuseColor.rgb = col;
gloss = 1.0;`;
const LINE_BODY = `
float wornAway = texture2D(uNoise, vWp.xz / 2.7).a;
if (wornAway > 0.74) discard;
diffuseColor.rgb *= (0.7 + 0.4 * texture2D(uNoise, vWp.xz / 0.8).g) * mix(1.0, 0.65, uWet);
gloss = uWet * 0.3;`;

// ---- geometry ----------------------------------------------------------------
/** growable indexed geometry */
class Buf {
  constructor(world, col = false) { this.w = world; this.p = []; this.n = []; this.uv = []; this.rd = []; this.c = col ? [] : null; this.i = []; this.count = 0; this.lat = 0; this.half = 0; this.off = 0; this.ground = null; }
  vert(x, y, z, u = 0, v = 0, col, nx = 0, ny = 1, nz = 0) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); this.rd.push(this.lat, this.half);
    if (this.c) this.c.push(col.r, col.g, col.b);
    return this.count++;
  }
  /** vertex draped on the terrain with a matching normal; uv defaults to 4 m world tiles */
  drape(x, z, off, u = x / 4, v = z / 4, col) {
    this.off = off;
    const w = this.w, gx = (w.heightAt(x + 2, z) - w.heightAt(x - 2, z)) / 4, gz = (w.heightAt(x, z + 2) - w.heightAt(x, z - 2)) / 4, l = Math.hypot(gx, 1, gz);
    return this.vert(x, w.heightAt(x, z) + off, z, u, v, col, -gx / l, 1 / l, -gz / l);
  }
  /** cols+1 vertices from left to right across a road */
  row(lx, lz, rx, rz, off, half, cols) {
    const out = [];
    this.half = half;
    for (let k = 0; k <= cols; k++) { const f = k / cols; this.lat = half * (2 * f - 1); out.push(this.drape(lerp(lx, rx, f), lerp(lz, rz, f), off)); }
    return out;
  }
  strip(a, b) { for (let k = 0; k + 1 < a.length; k++) this.quad(a[k], a[k + 1], b[k], b[k + 1]); }
  /** raise draped corners wherever the terrain would show through between them */
  lift(a, b, c) {
    const p = this.p, clear = this.off / 2;
    for (const v of [[a, b], [b, c], [c, a], [a, b, c]]) {
      let x = 0, y = 0, z = 0;
      for (const i of v) { x += p[i * 3]; y += p[i * 3 + 1]; z += p[i * 3 + 2]; }
      const d = this.ground(x / v.length, z / v.length) + clear - y / v.length;
      if (d > 0) for (const i of v) p[i * 3 + 1] += d;
    }
  }
  tri(a, b, c) { this.i.push(a, b, c); if (this.ground) this.lift(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(b, d, c); } // a=left0 b=right0 c=left1 d=right1
  mesh(mat, name) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('rd', new THREE.Float32BufferAttribute(this.rd, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false;
    return m;
  }
  /** the same surface cut into square tiles sharing one set of vertices, so what is behind the camera is not drawn */
  tiles(mat, name, size = 320) {
    const whole = this.mesh(mat, name), all = whole.geometry, cells = new Map(), p = this.p, id = this.i;
    for (let k = 0; k < id.length; k += 3) {
      const key = Math.floor(p[id[k] * 3] / size) + ',' + Math.floor(p[id[k] * 3 + 2] / size);
      let c = cells.get(key); if (!c) cells.set(key, c = []);
      c.push(id[k], id[k + 1], id[k + 2]);
    }
    return [...cells.values()].map(index => {
      const g = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3();
      for (const n in all.attributes) g.setAttribute(n, all.attributes[n]);
      g.setIndex(index);
      for (const i of index) box.expandByPoint(v.fromArray(p, i * 3));
      g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat); m.name = name; m.receiveShadow = true; m.matrixAutoUpdate = false;
      return m;
    });
  }
}

function densify(pts, seg) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    if (i) {
      const b = pts[i - 1], n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / seg);
      for (let k = 1; k < n; k++) out.push([lerp(b[0], a[0], k / n), lerp(b[1], a[1], k / n)]);
      if (!n) continue;
    }
    out.push(a);
  }
  return out;
}

/** mitred, draped ribbon along a polyline */
function ribbon(buf, pts, width, off, seg = SEG) {
  const p = densify(pts, seg), n = p.length;
  if (n < 2) return;
  const closed = n > 3 && Math.hypot(p[0][0] - p[n - 1][0], p[0][1] - p[n - 1][1]) < .01;
  const dir = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
  const cols = width > 4.2 ? 2 * Math.ceil(width / 7) : 1;
  let prev;
  for (let i = 0; i < n; i++) {
    const d0 = i ? dir(p[i - 1], p[i]) : closed ? dir(p[n - 2], p[0]) : dir(p[0], p[1]);
    const d1 = i < n - 1 ? dir(p[i], p[i + 1]) : closed ? dir(p[0], p[1]) : d0;
    let mx = -(d0[1] + d1[1]), mz = d0[0] + d1[0];
    const l = Math.hypot(mx, mz);
    if (l < 1e-4) { mx = -d0[1]; mz = d0[0]; } else { mx /= l; mz /= l; }
    const k = width / 2 / Math.max(.5, mx * -d0[1] + mz * d0[0]);
    const row = buf.row(p[i][0] - mx * k, p[i][1] - mz * k, p[i][0] + mx * k, p[i][1] + mz * k, off, width / 2, cols);
    if (i) buf.strip(prev, row);
    prev = row;
  }
}

function dashes(buf, pts, off) {
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, nx = -dz * .07, nz = dx * .07;
    for (let s = Math.floor(d / 9) * 9; s < d + len; s += 9) {
      const s0 = Math.max(s, d) - d, s1 = Math.min(s + 3, d + len) - d;
      if (s1 - s0 < .2) continue;
      const q = [s0, (s0 + s1) / 2, s1].map(t => [-1, 1].map(e => buf.drape(a[0] + dx * t + nx * e, a[1] + dz * t + nz * e, off)));
      buf.strip(q[0], q[1]); buf.strip(q[1], q[2]);
    }
    d += len;
  }
}

/** land colour + woodland weight, and field row direction/type, rasterised over the map */
function landMaps(world) {
  const b = world.bounds, W = 1024, H = 768, sx = (b.x1 - b.x0) / W, sz = (b.z1 - b.z0) / H, r = rng(7);
  const land = new Uint8Array(W * H * 4), field = new Uint8Array(W * H * 4), c = new THREE.Color();
  const rgb = hex => { c.setHex(hex, THREE.LinearSRGBColorSpace); return [c.r * 255, c.g * 255, c.b * 255]; }; // raw sRGB bytes
  const base = rgb(GRASS);
  for (let i = 0; i < W * H; i++) { land[i * 4] = base[0]; land[i * 4 + 1] = base[1]; land[i * 4 + 2] = base[2]; field[i * 4 + 3] = 255; }
  const areas = world.areas.filter(a => AREA_COL[a.kind] !== undefined).map(a => {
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
  return { land: dataTex(land, W, H, true), field: dataTex(field, W, H, false, true) };
}

/** chunked, level-of-detail terrain. All chunks share one set of vertex attributes. */
function buildTerrain(world, mat) {
  const t = world.terrain, b = world.bounds;
  // coarse height grids are subdivided (whole steps, so grid lines coincide); fine ones are used as they are
  const sub = (span, n, want) => span / (n - 1) > 12 ? Math.max(1, Math.round(want / (n - 1))) : 1;
  const sx = sub(t.x1 - t.x0, t.nx, 160), sz = sub(t.z1 - t.z0, t.nz, 150);
  const dx = (t.x1 - t.x0) / (t.nx - 1) / sx, dz = (t.z1 - t.z0) / (t.nz - 1) / sz;
  const i0 = Math.floor((b.x0 - t.x0) / dx + 1e-6), i1 = Math.ceil((b.x1 - t.x0) / dx - 1e-6);
  const j0 = Math.floor((b.z0 - t.z0) / dz + 1e-6), j1 = Math.ceil((b.z1 - t.z0) / dz - 1e-6);
  const nx = i1 - i0 + 1, nz = j1 - j0 + 1, N = nx * nz, X0 = t.x0 + i0 * dx, Z0 = t.z0 + j0 * dz, X = i => X0 + i * dx, Z = j => Z0 + j * dz;
  const h = new Float32Array(N), sink = new Float32Array(N).fill(.05), y0 = new Float32Array(N), nrm = new Float32Array(N * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++)
    h[j * nx + i] = sx === 1 && sz === 1 ? t.h[clamp(j0 + j, 0, t.nz - 1) * t.nx + clamp(i0 + i, 0, t.nx - 1)] : world.heightAt(X(i), Z(j));
  // lower each corner by the worst triangle-vs-bilinear error of its cells
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const k = j * nx + i, e = .05 + Math.abs(h[k] - h[k + 1] - h[k + nx] + h[k + nx + 1]) / 4;
    if (e > sink[k]) sink[k] = e;
    if (e > sink[k + 1]) sink[k + 1] = e;
    if (e > sink[k + nx]) sink[k + nx] = e;
    if (e > sink[k + nx + 1]) sink[k + nx + 1] = e;
  }
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const gx = (h[i < nx - 1 ? k + 1 : k] - h[i ? k - 1 : k]) / (2 * dx), gz = (h[j < nz - 1 ? k + nx : k] - h[j ? k - nx : k]) / (2 * dz), l = Math.sqrt(gx * gx + gz * gz + 1);
    nrm[k * 3] = -gx / l; nrm[k * 3 + 1] = 1 / l; nrm[k * 3 + 2] = -gz / l;
    y0[k] = h[k] - sink[k];
  }
  /** the stride 1 surface */
  const heightAt = (x, z) => {
    const u = clamp((x - X0) / dx, 0, nx - 1.001), v = clamp((z - Z0) / dz, 0, nz - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * nx + i;
    return f + g <= 1 ? y0[k] + (y0[k + 1] - y0[k]) * f + (y0[k + nx] - y0[k]) * g
      : y0[k + nx + 1] + (y0[k + nx] - y0[k + nx + 1]) * (1 - f) + (y0[k + 1] - y0[k + nx + 1]) * (1 - g);
  };

  // nodes under roads and water: no coarser level may rise above stride 1 there
  const mask = new Uint8Array(N), step = Math.min(dx, dz) / 2;
  const mark = (x, z) => {
    const i = Math.floor((x - X0) / dx), j = Math.floor((z - Z0) / dz);
    if (i >= 0 && j >= 0 && i < nx - 1 && j < nz - 1) { const k = j * nx + i; mask[k] = mask[k + 1] = mask[k + nx] = mask[k + nx + 1] = 1; }
  };
  const along = (pts, half) => {
    const across = Math.ceil(half * 2 / step);
    for (let s = 1; s < pts.length; s++) {
      const [ax, az] = pts[s - 1], ex = pts[s][0] - ax, ez = pts[s][1] - az, l = Math.hypot(ex, ez), n = Math.ceil(l / step);
      for (let m = 0; m <= n && l; m++) for (let c = 0; c <= across; c++) {
        const f = m / n, o = half * (2 * c / across - 1);
        mark(ax + ex * f - ez / l * o, az + ez * f + ex / l * o);
      }
    }
  };
  for (const r of world.roads) along(r.pts, r.width / 2 + 1.5);
  for (const c of world.circuits) along([...c.pts, c.pts[0]], c.width / 2 + 1.5);
  for (const l of world.lines) if (l.kind === 'stream') along(l.pts, 2.5);
  for (const a of world.areas) if (a.kind === 'water' || a.kind === 'fountain') {
    along(a.poly, 1);
    const xs = a.poly.map(p => p[0]), zs = a.poly.map(p => p[1]);
    for (let z = Math.min(...zs); z < Math.max(...zs); z += dz) for (let x = Math.min(...xs); x < Math.max(...xs); x += dx) if (pointInPoly(x, z, a.poly)) mark(x, z);
  }

  // one node set per stride: coarse ones are pushed down where they would bury a road
  const nodes = (n, s) => { const a = []; for (let i = 0; i < n - 1; i += s) a.push(i); a.push(n - 1); return a; };
  let verts = 0;
  const levels = STRIDES.map(s => {
    const ix = nodes(nx, s), iz = nodes(nz, s), w = ix.length, d = iz.length, y = new Float32Array(w * d), base = verts;
    verts += w * d;
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) y[j * w + i] = y0[iz[j] * nx + ix[i]];
    if (s > 1) {
      const drop = new Float32Array(w * d);
      for (let q = 0; q < N; q++) {
        if (!mask[q]) continue;
        const i = q % nx, j = (q - i) / nx, ci = Math.min(i / s | 0, w - 2), cj = Math.min(j / s | 0, d - 2), k = cj * w + ci;
        const f = (i - ix[ci]) / (ix[ci + 1] - ix[ci]), g = (j - iz[cj]) / (iz[cj + 1] - iz[cj]), low = f + g <= 1;
        const e = (low ? y[k] + (y[k + 1] - y[k]) * f + (y[k + w] - y[k]) * g : y[k + w + 1] + (y[k + w] - y[k + w + 1]) * (1 - f) + (y[k + 1] - y[k + w + 1]) * (1 - g)) - y0[q];
        if (e <= 0) continue;
        for (const v of [low ? k : k + w + 1, k + 1, k + w]) if (e > drop[v]) drop[v] = e;
      }
      for (let k = 0; k < y.length; k++) y[k] -= drop[k];
    }
    return { s, ix, iz, w, d, y, base };
  });

  // chunk borders: how far down the vertical skirts must reach to close any pairing of levels
  const lines = new Map(), W8 = STRIDES[STRIDES.length - 1];
  const line = (vertical, at) => {
    const key = vertical ? at : -1 - at;
    let e = lines.get(key);
    if (e) return e;
    const n = vertical ? nz : nx, all = new Float32Array(n).fill(1e9), low = new Float32Array(n), bottom = new Float32Array(n);
    for (const { s, w, d, y, ix, iz } of levels) {
      const along = vertical ? iz : ix, c = at === (vertical ? nx : nz) - 1 ? (vertical ? w : d) - 1 : at / s;
      const Y = m => y[vertical ? m * w + c : c * w + m];
      for (let m = 0; m + 1 < along.length; m++) for (let u = along[m]; u <= along[m + 1]; u++) all[u] = Math.min(all[u], lerp(Y(m), Y(m + 1), (u - along[m]) / (along[m + 1] - along[m])));
    }
    for (let u = 0; u < n; u++) { let v = 1e9; for (let q = Math.max(0, u - W8); q <= Math.min(n - 1, u + W8); q++) v = Math.min(v, all[q]); low[u] = v; }
    for (let u = 0; u < n; u++) { const a = u - u % W8, c = Math.min(a + W8, n - 1); bottom[u] = Math.min(low[u], c > a ? lerp(low[a], low[c], (u - a) / (c - a)) : low[u]) - .1; }
    lines.set(key, e = { low, bottom });
    return e;
  };

  const cx = Math.ceil((nx - 1) / CHUNK), cz = Math.ceil((nz - 1) / CHUNK), chunks = [];
  for (let q = 0; q < cz; q++) for (let p = 0; p < cx; p++) {
    const lod = levels.map(L => {
      const a0 = p * CHUNK / L.s, a1 = Math.min(a0 + CHUNK / L.s, L.w - 1), b0 = q * CHUNK / L.s, b1 = Math.min(b0 + CHUNK / L.s, L.d - 1);
      const loop = []; // clockwise seen from above, so skirt faces point outwards
      for (let i = a0; i < a1; i++) loop.push([i, b0, false, L.iz[b0], L.ix[i]]);
      for (let j = b0; j < b1; j++) loop.push([a1, j, true, L.ix[a1], L.iz[j]]);
      for (let i = a1; i > a0; i--) loop.push([i, b1, false, L.iz[b1], L.ix[i]]);
      for (let j = b1; j > b0; j--) loop.push([a0, j, true, L.ix[a0], L.iz[j]]);
      const first = verts;
      verts += loop.length;
      return { L, a0, a1, b0, b1, loop, first };
    });
    chunks.push({ p, q, lod, level: 2 });
  }
  // the outer skirt, one strip per side
  const sides = [[false, 0], [true, nx - 1], [false, nz - 1], [true, 0]].map(([vertical, at], side) => {
    const us = nodes(vertical ? nz : nx, W8);
    if (side > 1) us.reverse();
    const first = verts;
    verts += us.length * 3;
    return { vertical, at, us, first };
  });

  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), rd = new Float32Array(verts * 2);
  const put = (v, x, y, z, q) => {
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    nor[v * 3] = nrm[q * 3]; nor[v * 3 + 1] = nrm[q * 3 + 1]; nor[v * 3 + 2] = nrm[q * 3 + 2];
    uv[v * 2] = x / 4; uv[v * 2 + 1] = z / 4;
  };
  for (const { ix, iz, w, d, y, base } of levels) for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) put(base + j * w + i, X(ix[i]), y[j * w + i], Z(iz[j]), iz[j] * nx + ix[i]);

  const attrs = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), uv: new THREE.BufferAttribute(uv, 2), rd: new THREE.BufferAttribute(rd, 2) };
  const geometry = (index, box) => {
    const g = new THREE.BufferGeometry();
    for (const k in attrs) g.setAttribute(k, attrs[k]);
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return g;
  };
  const object = new THREE.Group(); object.name = 'terrain'; object.matrixAutoUpdate = false;
  const add = g => { const m = new THREE.Mesh(g, mat); m.name = 'terrain'; m.receiveShadow = true; m.matrixAutoUpdate = false; object.add(m); return m; };

  for (const c of chunks) {
    let lo = 1e9, hi = -1e9;
    const indices = c.lod.map(({ L, a0, a1, b0, b1, loop, first }) => {
      const { w, base, y } = L, out = new Uint32Array((a1 - a0) * (b1 - b0) * 6 + loop.length * 6);
      let n = 0;
      for (let j = b0; j < b1; j++) for (let i = a0; i < a1; i++) {
        const k = base + j * w + i;
        out[n++] = k; out[n++] = k + w; out[n++] = k + 1; out[n++] = k + 1; out[n++] = k + w; out[n++] = k + w + 1;
      }
      loop.forEach(([i, j, vertical, at, u], m) => {
        const next = (m + 1) % loop.length, [i2, j2] = loop[next];
        let foot = line(vertical, at).bottom[u];
        if ((i === a0 || i === a1) && (j === b0 || j === b1)) foot = Math.min(foot, line(!vertical, u).bottom[at]); // corners serve two edges
        put(first + m, X(L.ix[i]), foot, Z(L.iz[j]), L.iz[j] * nx + L.ix[i]);
        const a = base + j * w + i, d = base + j2 * w + i2;
        out[n++] = a; out[n++] = d; out[n++] = first + m; out[n++] = d; out[n++] = first + next; out[n++] = first + m;
        lo = Math.min(lo, foot); hi = Math.max(hi, y[j * w + i]);
      });
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) { const v = y[j * w + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      return out;
    });
    const F = c.lod[0];
    c.box = new THREE.Box3(new THREE.Vector3(X(F.a0), lo, Z(F.b0)), new THREE.Vector3(X(F.a1), hi, Z(F.b1)));
    c.geo = indices.map(i => geometry(i, c.box));
    c.mesh = add(c.geo[c.level]);
  }

  // far away, a whole block of coarsest chunks is one draw call
  const blocks = [];
  for (let q = 0; q < cz; q += BLOCK) for (let p = 0; p < cx; p += BLOCK) {
    const own = chunks.filter(c => c.p >= p && c.p < p + BLOCK && c.q >= q && c.q < q + BLOCK), box = new THREE.Box3();
    const parts = own.map(c => c.geo[STRIDES.length - 1].index.array), index = new Uint32Array(parts.reduce((s, a) => s + a.length, 0));
    parts.reduce((at, a) => (index.set(a, at), at + a.length), 0);
    for (const c of own) box.union(c.box);
    const mesh = add(geometry(index, box));
    mesh.visible = false;
    blocks.push({ mesh, own });
  }

  const D = 1800;
  for (const { vertical, at, us, first } of sides) {
    const { low } = line(vertical, at), index = new Uint32Array((us.length - 1) * 12), box = new THREE.Box3(), v = new THREE.Vector3();
    us.forEach((u, m) => {
      const i = vertical ? at : u, j = vertical ? u : at, q = j * nx + i, ox = i === 0 ? -1 : i === nx - 1 ? 1 : 0, oz = j === 0 ? -1 : j === nz - 1 ? 1 : 0;
      [0, .25, 1].forEach((f, r) => {
        const k = first + m * 3 + r;
        put(k, X(i) + ox * D * f, low[u] - .05 - 14 * f, Z(j) + oz * D * f, q);
        if (f) { nor[k * 3] = nor[k * 3 + 2] = 0; nor[k * 3 + 1] = 1; rd[k * 2] = f; }
        box.expandByPoint(v.fromArray(pos, k * 3));
      });
    });
    for (let m = 0, n = 0; m < us.length - 1; m++) for (let r = 0; r < 2; r++) {
      const a = first + m * 3 + r, c = a + 3;
      index.set([a, c, a + 1, c, c + 1, a + 1], n); n += 6;
    }
    add(geometry(index, box));
  }

  let reach = 1;
  /** pick each chunk's stride from its distance to the camera (with hysteresis) */
  function update(eye) {
    for (let n = 0; n < blocks.length; n++) {
      const { mesh, own } = blocks[n];
      let far = true;
      for (let m = 0; m < own.length; m++) {
        const c = own[m], d = c.box.distanceToPoint(eye);
        let l = c.level;
        while (l < RANGE.length && d > RANGE[l] * reach * 1.08) l++;
        while (l > 0 && d < RANGE[l - 1] * reach * .92) l--;
        if (l !== c.level) { c.level = l; c.mesh.geometry = c.geo[l]; }
        if (l < RANGE.length) far = false;
      }
      mesh.visible = far;
      for (let m = 0; m < own.length; m++) own[m].mesh.visible = !far;
    }
  }
  return { object, update, heightAt, setReach(v) { reach = v; } };
}

/** polygon draped on the terrain, split until edges are short */
function drapedPoly(buf, poly, off) {
  const pts = poly.slice(0, -1).map(p => new THREE.Vector2(p[0], p[1])), seen = new Map();
  if (pts.length < 3) return;
  const vert = p => {
    const key = p.x.toFixed(2) + ',' + p.y.toFixed(2);
    if (!seen.has(key)) seen.set(key, buf.drape(p.x, p.y, off, p.x / 6, p.y / 6));
    return seen.get(key);
  };
  const mid = (p, q) => p.clone().add(q).multiplyScalar(.5);
  // whether an edge splits depends only on its length, so neighbours always agree
  const split = (a, b, c) => {
    const long = [a.distanceTo(b) > 6, b.distanceTo(c) > 6, c.distanceTo(a) > 6], n = long[0] + long[1] + long[2];
    if (!n) {
      const v = [vert(a), vert(b), vert(c)];
      if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) buf.tri(v[0], v[2], v[1]); else buf.tri(v[0], v[1], v[2]);
    } else if (n === 3) {
      const d = mid(a, b), e = mid(b, c), f = mid(c, a);
      split(a, d, f); split(d, b, e); split(f, e, c); split(d, e, f);
    } else if (n === 1) {
      const [p, q, o] = long[0] ? [a, b, c] : long[1] ? [b, c, a] : [c, a, b], m = mid(p, q);
      split(p, m, o); split(m, q, o);
    } else { // ab and bc long, ca short
      const [p, q, o] = !long[2] ? [a, b, c] : !long[0] ? [b, c, a] : [c, a, b], d = mid(p, q), e = mid(q, o);
      split(d, q, e); split(p, d, e); split(p, e, o);
    }
  };
  for (const f of THREE.ShapeUtils.triangulateShape(pts, [])) split(pts[f[0]], pts[f[1]], pts[f[2]]);
}

function buildCircuit(world, c, M, ground) {
  const g = new THREE.Group(); g.name = 'circuit:' + c.id;
  const verge = new Buf(world), tar = new Buf(world), paint = new Buf(world, true), sign = new Buf(world), gantry = new Buf(world, true);
  verge.ground = tar.ground = paint.ground = ground;
  const W = c.width / 2, L = c.length, n = Math.ceil(L / 3), ds = L / n;
  const red = new THREE.Color(0xa9271f), white = new THREE.Color(0xdcd8cc), black = new THREE.Color(0x15151a), wood = new THREE.Color(0x6b4a2c);
  const colours = [red, new THREE.Color(0xffc928), white, new THREE.Color(0x2c6fd1), new THREE.Color(0x2f9e5b)];
  let road, soft;
  for (let i = 0; i <= n; i++) {
    const s = i * ds, a = c.at(s, -W), b = c.at(s, W), p = c.at(s, -W - .8), q = c.at(s, W + .8);
    const top = tar.row(a.x, a.z, b.x, b.z, .09, W, 2 * Math.ceil(c.width / 7));
    // lower than any road, so it only shows beside the tarmac
    const under = verge.row(p.x, p.z, q.x, q.z, .036, W + .8, 2 * Math.ceil((c.width + 1.6) / 7));
    if (i) { tar.strip(road, top); verge.strip(soft, under); }
    road = top; soft = under;
  }
  const strip = (s0, s1, l0, l1, col, off) => paint.quad(...[s0, s1].flatMap(s => [l0, l1].map(l => { const p = c.at(s, l); return paint.drape(p.x, p.z, off, 0, 0, col); })));
  for (let row = 0; row < 3; row++) for (let k = 0; k < 10; k++)
    strip(-1.2 + row * .8, -.4 + row * .8, -W + k * W / 5, -W + (k + 1) * W / 5, (row + k) % 2 ? white : black, .11);
  for (let s = 0, k = 0; s < L; s += 1.5, k++) if (Math.abs(c.curvature(s + .75)) > .04)
    for (const side of [-1, 1]) { const e = [side * (W - .5), side * W].sort((p, q) => p - q); strip(s, s + 1.5, e[0], e[1], k % 2 ? white : red, .105); }

  // chevron boards on the outside of very tight bends
  const post = (buf, x, z, y0, y1, r, col) => {
    const id = [];
    for (let k = 0; k <= 4; k++) {
      const a = k * Math.PI / 2 + .785, nx = Math.cos(a), nz = Math.sin(a);
      id.push([buf.vert(x + nx * r, y0, z + nz * r, 0, 0, col, nx, 0, nz), buf.vert(x + nx * r, y1, z + nz * r, 0, 0, col, nx, 0, nz)]);
    }
    for (let k = 0; k < 4; k++) buf.i.push(id[k][0], id[k][1], id[k + 1][0], id[k + 1][0], id[k][1], id[k + 1][1]);
  };
  for (let s = 0, last = -99; s < L; s += 2) {
    const k = c.curvature(s);
    if (Math.abs(k) < .075 || s - last < 7) continue;
    const side = -Math.sign(k), p = c.at(s, side * (W + 1.8)), road = world.nearestRoad(p.x, p.z);
    if ((road && road.dist < road.road.width / 2 + .7) || c.project(p.x, p.z).dist < W + 1) continue;
    last = s;
    const h = c.at(s).heading, inX = -side * Math.cos(h), inZ = -side * Math.sin(h);
    let nx = inX - Math.sin(h), nz = inZ + Math.cos(h); const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    const rx = nz * .7, rz = -nx * .7, u0 = k > 0 ? 0 : 1; // viewer's right
    const v = [[-1, .55, u0, 0], [1, .55, 1 - u0, 0], [-1, 1.6, u0, 1], [1, 1.6, 1 - u0, 1]].map(([e, y, u, t]) => sign.vert(p.x + rx * e, p.y + y, p.z + rz * e, u, t, null, nx, 0, nz));
    sign.quad(...v);
    post(gantry, p.x - nx * .08, p.z - nz * .08, p.y - .2, p.y + 1.3, .08, wood);
  }

  // start gantry with bunting
  const A = c.at(0, -(W + 1.6)), B = c.at(0, W + 1.6), top = Math.max(A.y, B.y) + 5.2;
  const fx = Math.sin(A.heading), fz = -Math.cos(A.heading);
  for (const p of [A, B]) post(gantry, p.x, p.z, p.y - .3, top + .4, .22, white);
  const tri = (p0, p1, p2, col) => {
    for (const [q, m] of [[[p0, p1, p2], 1], [[p0, p2, p1], -1]]) gantry.tri(...q.map(p => gantry.vert(p[0], p[1], p[2], 0, 0, col, -fx * m, 0, -fz * m)));
  };
  const on = (f, y, sag = 0) => [lerp(A.x, B.x, f), top + y - sag * 4 * f * (1 - f), lerp(A.z, B.z, f)];
  for (let k = 0; k < 16; k++) { // chequered header banner
    for (let row = 0; row < 2; row++) {
      const col = (k + row) % 2 ? white : black, y = -row * .4;
      tri(on(k / 16, y), on((k + 1) / 16, y), on(k / 16, y - .4), col);
      tri(on((k + 1) / 16, y), on((k + 1) / 16, y - .4), on(k / 16, y - .4), col);
    }
  }
  for (let k = 0; k < 22; k++) tri(on(k / 22, -.85, .5), on((k + .9) / 22, -.85, .5), on((k + .45) / 22, -1.4, .5), colours[k % colours.length]);

  g.add(...verge.tiles(M.verge, 'circuit-verge'), ...tar.tiles(M.circuit, 'tarmac'), paint.mesh(M.paint, 'paint'), gantry.mesh(M.solid, 'gantry'));
  if (sign.count) g.add(sign.mesh(M.sign, 'chevrons'));
  return g;
}

export function createGround(world, circuit) {
  const group = new THREE.Group(); group.name = 'ground';
  const r = rng(11);
  const lam = o => new THREE.MeshLambertMaterial(o);
  const noise = noiseTex(r), wear = wearTex(r), cover = coverTex(r), maps = landMaps(world);
  const asphalt = stoneSet(r, { base: [88, 87, 86], count: 16000, min: 1.4, max: 4.6, vary: 30, bump: 2.2,
    tones: [[112, 110, 106], [96, 95, 94], [78, 78, 80], [128, 120, 108], [66, 66, 68], [104, 92, 84], [150, 146, 136]] });
  const gravel = stoneSet(r, { base: [132, 114, 88], count: 7000, min: 2, max: 9, vary: 36, bump: 3.5,
    tones: [[158, 142, 116], [134, 122, 104], [112, 98, 80], [176, 164, 140], [128, 96, 68], [100, 96, 90]] });
  const wet = { value: 0 };
  const shared = { uWet: wet, uNoise: { value: noise } };
  const b = world.bounds;
  const tar = { uWear: { value: wear } }, veg = { uCover: { value: cover.map } };
  const tarDecl = 'uniform sampler2D uWear;', vegDecl = 'uniform sampler2D uCover;';
  const M = {
    terrain: surface('terrain', { map: cover.map, normalMap: cover.normalMap, normalScale: new THREE.Vector2(.7, .7), roughness: .96 }, shared, TERRAIN_BODY, 0,
      { uLand: { value: maps.land }, uField: { value: maps.field }, uBounds: { value: new THREE.Vector4(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0) } }, TERRAIN_DECL),
    water: surface('water', { color: 0x33494a, roughness: .12, normalMap: normalTex(fbm(256, 8, 4, r), 256, 5), normalScale: new THREE.Vector2(.25, .25) }, shared, WATER_BODY, 1),
    dirt: surface('dirt', { ...gravel }, shared, trackBody(false, 'vec3(0.72, 0.56, 0.40)'), 1, veg, vegDecl),
    verge: surface('verge', { ...gravel }, shared, VERGE_BODY, 1, veg, vegDecl),
    gravel: surface('gravel', { ...gravel }, shared, trackBody(true, 'vec3(1.0)'), 2, veg, vegDecl),
    asphalt: surface('asphalt', { ...asphalt, normalScale: new THREE.Vector2(.8, .8) }, shared, tarBody(false), 3, tar, tarDecl),
    line: surface('line', { color: 0xc9c5b4, roughness: .7 }, shared, LINE_BODY, 4),
    circuit: surface('circuit', { ...asphalt, color: 0xcfd0d4, normalScale: new THREE.Vector2(.7, .7) }, shared, tarBody(true), 5, tar, tarDecl),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .65, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 }),
    solid: lam({ vertexColors: true }),
    sign: lam({ map: chevronTex(), side: THREE.DoubleSide }),
  };
  const terrain = buildTerrain(world, M.terrain);
  group.add(terrain.object);

  const water = new Buf(world);
  for (const a of world.areas) if (a.kind === 'water' || a.kind === 'fountain') drapedPoly(water, a.poly, .02);
  for (const l of world.lines) if (l.kind === 'stream') ribbon(water, l.pts, 2.2, .02);

  const dirt = new Buf(world), grit = new Buf(world), verge = new Buf(world), road = new Buf(world), line = new Buf(world);
  const PATHS = ['footway', 'path', 'bridleway', 'cycleway', 'steps'];
  for (const buf of [water, dirt, grit, verge, road, line]) buf.ground = terrain.heightAt;
  for (const w0 of world.roads) {
    const pts = tarmacOf(w0); if (!pts) continue;
    const w = pts === w0.pts ? w0 : { ...w0, pts };
    if (PATHS.includes(w.kind)) ribbon(dirt, w.pts, w.width + .3, .04);
    else if (w.kind === 'service' || w.kind === 'track') ribbon(grit, w.pts, w.width + .4, .045);
    else {
      ribbon(verge, w.pts, w.width + 1.6, .036);
      // wider roads sit a hair higher, so junctions overlap cleanly
      ribbon(road, w.pts, w.width, .056 + Math.min(w.width, 8) * .001);
      if (/^(primary|tertiary)/.test(w.kind)) dashes(line, w.pts, .075);
    }
  }
  for (const [buf, mat, name] of [[water, M.water, 'water'], [dirt, M.dirt, 'dirt'], [verge, M.verge, 'verge'], [grit, M.gravel, 'gravel'], [road, M.asphalt, 'asphalt'], [line, M.line, 'line']])
    if (buf.count) group.add(...buf.tiles(mat, name));

  let current = null, id = null;
  function setCircuit(c) {
    if (c && c === id) return;
    if (current) { group.remove(current); current.traverse(o => o.geometry?.dispose()); current = null; }
    id = c;
    if (c) group.add(current = buildCircuit(world, c, M, terrain.heightAt));
  }
  setCircuit(circuit);
  /** 0 = dry .. 1 = soaked: darker, shinier, standing water */
  function setWet(v) { wet.value = clamp(+v || 0, 0, 1); }
  function setQuality(q) {
    terrain.setReach(q.lod);
    for (const t of sharp) if (t.anisotropy !== q.aniso) { t.anisotropy = q.aniso; t.needsUpdate = true; }
  }
  return { group, setCircuit, setWet, setQuality, update: terrain.update };
}
