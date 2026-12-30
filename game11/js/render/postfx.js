/* Rogue Dice Caves — small bloom post-process (three.js core has none).
 * Scene -> HDR target -> bright pass -> three blurred levels -> composite with
 * tone mapping, sRGB output and a soft vignette. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  class Bloom {
    constructor(renderer) {
      this.renderer = renderer;
      this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
      this.quad.frustumCulled = false;
      this.quadScene = new THREE.Scene();
      this.quadScene.add(this.quad);
      this.strength = 0.7;
      this.threshold = 1.0;
      this.samples = 4;
      this.targets = null;
      this.wave = new THREE.Vector4(0.5, 0.5, 0, 0);   // a shock wave (caveFx.js): x, y, radius in screen heights, strength
      this.heat = 0;                                   // a fire shakes the air around uWave.xy for a moment

      this.brightMat = new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, uThreshold: { value: this.threshold } },
        vertexShader: VERT,
        fragmentShader: `
          uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
          void main(){
            vec3 c = texture2D(tDiffuse, vUv).rgb;
            float l = max(c.r, max(c.g, c.b));
            float k = smoothstep(uThreshold, uThreshold + 0.6, l);
            gl_FragColor = vec4(min(max(c * k, vec3(0.0)), vec3(12.0)), 1.0);   // max first: a broken pixel must not glow
          }`,
        depthTest: false, depthWrite: false, toneMapped: false,
      });
      this.blurMat = new THREE.ShaderMaterial({
        uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } },
        vertexShader: VERT,
        fragmentShader: `
          uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
          void main(){
            vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
            c += texture2D(tDiffuse, vUv + uDir * 1.3846).rgb * 0.3162162;
            c += texture2D(tDiffuse, vUv - uDir * 1.3846).rgb * 0.3162162;
            c += texture2D(tDiffuse, vUv + uDir * 3.2308).rgb * 0.0702703;
            c += texture2D(tDiffuse, vUv - uDir * 3.2308).rgb * 0.0702703;
            gl_FragColor = vec4(c, 1.0);
          }`,
        depthTest: false, depthWrite: false, toneMapped: false,
      });
      this.compMat = new THREE.ShaderMaterial({
        uniforms: {
          tScene: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null },
          uStrength: { value: this.strength }, uVignette: { value: 0.32 },
          uHaze: { value: 0 }, uHeat: { value: 0 }, uTime: RDC.Mat ? RDC.Mat.shared.uTime : { value: 0 },
          tCrack: { value: null }, uCrack: { value: new THREE.Vector4() }, uWave: { value: this.wave }, uAspect: { value: 1 },
        },
        vertexShader: VERT,
        fragmentShader: `
          uniform sampler2D tScene, tB1, tB2, tB3; uniform float uStrength; uniform float uVignette;
          uniform float uHaze, uHeat; uniform float uTime;
          uniform sampler2D tCrack; uniform vec4 uCrack, uWave; uniform float uAspect;
          varying vec2 vUv;
          void main(){
            // Heat haze: a gentle shimmer, strongest near the floor (lower screen).
            vec2 uv = vUv;
            if (uHaze + uHeat > 0.0) {
              float w = uHaze * (1.0 - smoothstep(0.1, 0.6, vUv.y))
                + uHeat * (1.0 - smoothstep(0.12, 0.42, length((vUv - uWave.xy) * vec2(uAspect, 0.8))));
              uv.x += sin(vUv.y * 85.0 + uTime * 3.6 + sin(vUv.x * 23.0 + uTime * 1.7) * 2.0) * 0.0008 * w;
              uv.y += sin(vUv.x * 61.0 - uTime * 2.9) * 0.0006 * w;
            }
            // Cracked screen (screenGlass.js): every piece of glass shifts the picture a little.
            if (uCrack.w > 0.0) {
              float d = length((vUv - uCrack.xy) * vec2(uAspect, 1.0));
              uv += (texture2D(tCrack, vUv).gb - 0.50196) * vec2(1.0 / uAspect, 1.0) * 0.07 * uCrack.w * step(d, uCrack.z);
            }
            // Shock wave: a ring of thick air runs outwards.
            float rim = 0.0;
            if (uWave.w > 0.0) {
              vec2 p = (vUv - uWave.xy) * vec2(uAspect, 1.0); float d = length(p), o = (d - uWave.z) / 0.075;
              rim = exp(-o * o) * uWave.w;
              uv -= p / max(d, 0.001) * vec2(1.0 / uAspect, 1.0) * rim * 0.11 * -o;
            }
            vec3 c = texture2D(tScene, uv).rgb * (1.0 + 0.45 * rim);
            vec3 b = texture2D(tB1, vUv).rgb * 0.5 + texture2D(tB2, vUv).rgb * 0.75 + texture2D(tB3, vUv).rgb * 1.0;
            c += b * uStrength * 0.45;
            vec2 q = vUv - 0.5;
            c *= 1.0 - uVignette * smoothstep(0.25, 0.75, length(q * vec2(1.0, 0.85)));
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        depthTest: false, depthWrite: false,
      });
    }

    setSize(w, h, samples) {
      if (this.targets && this.targets.w === w && this.targets.h === h && this.targets.samples === samples) return;
      this.disposeTargets();
      const opt = { type: THREE.HalfFloatType, depthBuffer: false };
      const mk = (ww, hh) => new THREE.WebGLRenderTarget(Math.max(1, ww), Math.max(1, hh), opt);
      const levels = [];
      for (let i = 1; i <= 3; i++) {
        const lw = Math.round(w / Math.pow(2, i)), lh = Math.round(h / Math.pow(2, i));
        levels.push({ a: mk(lw, lh), b: mk(lw, lh), w: lw, h: lh });
      }
      this.targets = {
        w, h, samples,
        scene: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples }),
        levels,
      };
    }

    pass(mat, target) {
      this.quad.material = mat;
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.quadScene, this.camera);
    }

    render(scene, camera) {
      const r = this.renderer, T = this.targets;
      r.setRenderTarget(T.scene);
      r.render(scene, camera);

      // Bright pass into level 0, then blur; each level is fed by the one above.
      const L = T.levels;
      this.brightMat.uniforms.tDiffuse.value = T.scene.texture;
      this.brightMat.uniforms.uThreshold.value = this.threshold;
      this.pass(this.brightMat, L[0].a);
      for (let i = 0; i < L.length; i++) {
        const lv = L[i];
        if (i > 0) {
          this.blurMat.uniforms.tDiffuse.value = L[i - 1].a.texture;
          this.blurMat.uniforms.uDir.value.set(1 / lv.w, 0);
          this.pass(this.blurMat, lv.a);
        }
        this.blurMat.uniforms.tDiffuse.value = lv.a.texture;
        this.blurMat.uniforms.uDir.value.set(1 / lv.w, 0);
        this.pass(this.blurMat, lv.b);
        this.blurMat.uniforms.tDiffuse.value = lv.b.texture;
        this.blurMat.uniforms.uDir.value.set(0, 1 / lv.h);
        this.pass(this.blurMat, lv.a);
      }

      const u = this.compMat.uniforms;
      u.tScene.value = T.scene.texture;
      u.tB1.value = L[0].a.texture; u.tB2.value = L[1].a.texture; u.tB3.value = L[2].a.texture;
      u.uStrength.value = this.strength;
      u.uHaze.value = this.haze || 0; u.uHeat.value = this.heat;
      u.uAspect.value = T.w / T.h;
      const glass = this.glass;
      if (glass && glass.crackT >= 0) { u.tCrack.value = glass.texture; u.uCrack.value.copy(glass.crack); }
      else u.uCrack.value.w = 0;
      this.pass(this.compMat, null);
    }

    disposeTargets() {
      if (!this.targets) return;
      this.targets.scene.dispose();
      for (const l of this.targets.levels) { l.a.dispose(); l.b.dispose(); }
      this.targets = null;
    }
  }

  RDC.Bloom = Bloom;
})(typeof window !== 'undefined' ? window : globalThis);
