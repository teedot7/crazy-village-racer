// Post processing: the scene goes into a half-float MSAA target, then small full-screen passes add bloom,
// speed blur, tone mapping + sRGB (exactly once, here), a light grade and vignette.
// Direct rendering is used when disabled, on 'low', or while the canvas is transparent (Street View).
import * as THREE from 'three';

const VERT = `varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// 13-ish tap downsample; the first level also isolates the highlights
const DOWN = `uniform sampler2D tMap; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
vec3 tap(float x, float y){ return texture2D(tMap, vUv + uTexel * vec2(x, y)).rgb; }
void main(){
  vec3 c = tap(0.0, 0.0) * 0.5 + (tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0)) * 0.125;
  if (uThreshold > 0.0) {
    c = min(max(c, 0.0), vec3(12.0));
    float l = max(c.r, max(c.g, c.b));
    c *= max(l - uThreshold, 0.0) / max(l, 1e-4);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const UP = `uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;
vec3 tap(float x, float y){ return texture2D(tMap, vUv + uTexel * vec2(x, y)).rgb; }
void main(){
  vec3 c = tap(0.0, 0.0) * 4.0 + (tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0)) * 2.0
         + tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;

const FINAL = `uniform sampler2D tScene, tBloom; uniform float uBloom, uBlur; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  vec2 from = vUv - vec2(0.5, 0.52);
  float amt = uBlur * smoothstep(0.22, 0.65, length(from));
  if (amt > 0.0005) {
    for (int i = 1; i < 8; i++) c += texture2D(tScene, vUv - from * amt * float(i) / 7.0).rgb;
    c /= 8.0;
  }
  c += texture2D(tBloom, vUv).rgb * uBloom;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // grade in display space: gentle contrast, a touch of warmth in the lights, cool shadows
  vec3 g = gl_FragColor.rgb;
  float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g = mix(vec3(l), g, 1.07);
  g = mix(g, g * g * (3.0 - 2.0 * g), 0.14);
  g *= mix(vec3(0.97, 0.99, 1.04), vec3(1.025, 1.005, 0.97), smoothstep(0.1, 0.8, l));
  vec2 v = vUv - 0.5;
  g *= 1.0 - 0.22 * smoothstep(0.18, 0.55, dot(v, v));
  g += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor.rgb = g;
}`;

const LEVELS = 4;
const QUALITY = {low: {post: false}, medium: {post: true, samples: 2, blur: 0}, high: {post: true, samples: 4, blur: 1}};

export function createGfx(renderer, scene, camera) {
  const quad = new THREE.PlaneGeometry(2, 2), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mesh = new THREE.Mesh(quad);
  mesh.frustumCulled = false;
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra});
  const down = pass(DOWN, {tMap: {value: null}, uTexel: {value: new THREE.Vector2()}, uThreshold: {value: 0}}, {toneMapped: false});
  const up = pass(UP, {tMap: {value: null}, uTexel: {value: new THREE.Vector2()}}, {toneMapped: false, blending: THREE.AdditiveBlending, transparent: true});
  const final = pass(FINAL, {tScene: {value: null}, tBloom: {value: null}, uBloom: {value: 0.09}, uBlur: {value: 0}});

  const makeTarget = (samples, depth) => new THREE.WebGLRenderTarget(4, 4, {type: THREE.HalfFloatType, samples, depthBuffer: depth, stencilBuffer: false});
  let main = null;
  const mips = [];
  for (let i = 0; i < LEVELS; i++) mips.push(makeTarget(0, false));

  let quality = QUALITY.high, width = 4, height = 4, blur = 0;
  const fogSave = new THREE.Color();

  function allocate() {
    main?.dispose();
    main = null;
    if (!quality.post) { for (const m of mips) m.dispose(); return; } // three re-creates them if post comes back
    main = makeTarget(quality.samples, true);
    main.setSize(width, height);
    let w = width, h = height;
    for (const m of mips) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); m.setSize(w, h); }
  }

  function draw(material, target) {
    mesh.material = material;
    renderer.setRenderTarget(target);
    renderer.render(mesh, quadCam);
  }

  const gfx = {
    enabled: true,
    resize(w, h, ratio = 1) {
      const nw = Math.max(4, Math.floor(w * ratio)), nh = Math.max(4, Math.floor(h * ratio));
      if (nw === width && nh === height && (main || !quality.post)) return;
      width = nw; height = nh;
      allocate();
    },
    setQuality(name) {
      const q = QUALITY[name];
      if (!q || q === quality) return;
      quality = q;
      allocate();
    },
    /** builds every shader ahead of the first frame, off the main thread where the browser can */
    async compile() {
      const post = gfx.enabled && quality.post;
      if (post && !main) allocate();
      renderer.setRenderTarget(post ? main : null); // the output format is part of the shader
      const ready = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      await ready;
    },
    render(dt = 1 / 60, {speed = 0, cockpit = false} = {}) {
      if (!gfx.enabled || !quality.post || renderer.getClearAlpha() < 1) {
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        return;
      }
      if (!main) allocate();
      const goal = quality.blur && !cockpit ? Math.min(1, Math.max(0, (Math.abs(speed) - 22) / 35)) * 0.035 : 0;
      blur += (goal - blur) * Math.min(1, dt * 5);

      const fog = scene.fog, hdr = fog?.hdr;
      if (hdr) { fogSave.copy(fog.color); fog.color.copy(hdr); }
      renderer.setRenderTarget(main);
      renderer.render(scene, camera);
      if (hdr) fog.color.copy(fogSave);

      let src = main;
      for (let i = 0; i < LEVELS; i++) {
        down.uniforms.tMap.value = src.texture;
        down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
        down.uniforms.uThreshold.value = i ? 0 : 1.25 / Math.max(0.5, renderer.toneMappingExposure);
        draw(down, mips[i]);
        src = mips[i];
      }
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      for (let i = LEVELS - 1; i > 0; i--) {
        up.uniforms.tMap.value = mips[i].texture;
        up.uniforms.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
        draw(up, mips[i - 1]);
      }
      renderer.autoClear = clear;

      final.uniforms.tScene.value = main.texture;
      final.uniforms.tBloom.value = mips[0].texture;
      final.uniforms.uBlur.value = blur;
      draw(final, null);
    },
    dispose() {
      main?.dispose();
      for (const m of mips) m.dispose();
      for (const m of [down, up, final]) m.dispose();
      quad.dispose();
    },
  };
  return gfx;
}
