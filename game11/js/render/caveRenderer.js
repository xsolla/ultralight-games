/* Rogue Dice Caves — renderer, camera, lights and quality levels.
 * The light set is fixed (one hemisphere + three point lights) so changing
 * caves never forces shaders to recompile. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  const QUALITY = {
    low:    { maxPixelRatio: 1.0, bloom: false, samples: 0, env: 64 },
    medium: { maxPixelRatio: 1.5, bloom: true,  samples: 0, env: 128 },
    high:   { maxPixelRatio: 2.0, bloom: true,  samples: 4, env: 256 },
  };
  const BASE_PITCH = -0.07;

  class CaveRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.0;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(75, 9 / 16, 0.05, 80);
      this.camera.rotation.order = 'YXZ';

      this.hemi = new THREE.HemisphereLight(0x6a7fd0, 0x1d1838, 2.6);
      this.scene.add(this.hemi);
      this.points = [];
      for (let i = 0; i < 3; i++) {
        const l = new THREE.PointLight(0xffffff, 0, 8, 2);
        this.scene.add(l);
        this.points.push(l);
      }
      this.scene.fog = new THREE.Fog(0x060818, 5, 28);
      this.scene.background = new THREE.Color(0x060818);

      this.bloom = new RDC.Bloom(this.renderer);
      this.view = null;
      this.fight = new RDC.FightLight(this);   // borrows the lights during a battle
      this.quality = 'high';
      this.cssW = 1; this.cssH = 1;
      // Camera pose in cave space: yaw 0 looks along -Z.
      this.pose = { x: 0, y: 1.6, z: 4, yaw: 0, pitch: BASE_PITCH };
      this.targetYaw = 0;   // turning in place eases pose.yaw toward this
      this.idle = true;
      this.time = 0;
    }

    setQuality(q) {
      if (!QUALITY[q]) return;
      this.quality = q;
      RDC.Mat.setQuality(q);
      this.resize(this.cssW, this.cssH);
    }

    // FOV rule: 75° vertical in portrait; never narrower than 9:16 horizontally,
    // and no wider than 90° horizontally on wide screens.
    static fovFor(aspect) {
      const minHalfH = Math.atan(Math.tan(37.5 * Math.PI / 180) * 9 / 16);
      if (aspect < 9 / 16) return 2 * Math.atan(Math.tan(minHalfH) / aspect) * 180 / Math.PI;
      if (aspect > 1) return Math.min(75, 2 * Math.atan(Math.tan(Math.PI / 4) / aspect) * 180 / Math.PI);
      return 75;
    }

    resize(cssW, cssH) {
      this.cssW = Math.max(1, cssW); this.cssH = Math.max(1, cssH);
      const q = QUALITY[this.quality];
      const pr = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio);
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(this.cssW, this.cssH, false);
      const aspect = this.cssW / this.cssH;
      this.camera.aspect = aspect;
      this.camera.fov = CaveRenderer.fovFor(aspect);
      this.camera.updateProjectionMatrix();
      if (q.bloom) {
        const v = this.renderer.getDrawingBufferSize(new THREE.Vector2());
        this.bloom.setSize(v.x, v.y, q.samples);
      }
    }

    // Show a cave. The previous cave group is removed but not disposed;
    // the caller owns view lifetimes (views are cached for quick returns).
    setView(view) {
      if (this.view) this.scene.remove(this.view.group);
      this.view = view;
      if (!view) return;
      this.scene.add(view.group);
      const b = view.biome;
      RDC.Mat.shared.uGlowTint.value.setRGB(1, 1, 1);
      this.scene.fog.color.set(b.fog);
      this.scene.background.set(b.fog);
      if (this.bloom) this.bloom.haze = b.haze || 0;
      this.caveLights(view);
      if (view.dustMaterial) view.dustMaterial.uniforms.uScale.value = this.renderer.getPixelRatio() * this.cssH / 900;
      if (!view.envReady) this.captureEnv(view);
    }

    // The cave's own light.
    caveLights(view) {
      const b = view.biome;
      this.hemi.color.set(b.hemiSky);
      this.hemi.groundColor.set(b.hemiGround);
      this.hemi.intensity = b.hemiIntensity;
      for (let i = 0; i < 3; i++) {
        const l = this.points[i], s = view.lights[i];
        if (s) {
          l.position.set(s.p.x, s.p.y, s.p.z);
          l.color.copy(s.color);
          l.distance = s.distance;
          l.userData.base = s.intensity;
          l.userData.phase = i * 2.1;
          l.intensity = s.intensity;
        } else {
          l.userData.base = 0; l.intensity = 0;
        }
      }
    }

    // One reflection map per cave, from the pool (or the middle of the chamber).
    captureEnv(view) {
      if (!view.envMaterials.length) { view.envReady = true; return; }
      const size = QUALITY[this.quality].env;
      const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
      const cc = new THREE.CubeCamera(0.05, 40, rt);
      const p = view.shape.pool;
      if (p) cc.position.set(p.x, p.level + 0.05, p.z); else cc.position.set(0, 1.6, -1);
      view.group.add(cc);
      if (view.water) view.water.visible = false;
      cc.update(this.renderer, this.scene);
      rt.texture.needsPMREMUpdate = false;   // drawn only once; with this flag three.js r160 never frees its blurred copy
      if (view.water) view.water.visible = true;
      view.group.remove(cc);
      for (const m of view.envMaterials) { m.envMap = rt.texture; m.needsUpdate = true; }
      view.ctx.disposables.push(rt.texture, rt);   // the texture too: three.js keeps a blurred copy of it until then
      view.envReady = true;
    }

    // Compile a view's shaders ahead of time (used while prebuilding neighbours).
    warm(view) {
      // three.js makes other shaders for the screen than for the bloom's picture: compile for the one that will be drawn into.
      const r = this.renderer, was = r.getRenderTarget(), T = QUALITY[this.quality].bloom && this.bloom.targets;
      try { r.setRenderTarget(T ? T.scene : null); r.compile(view.group, this.camera, this.scene); } catch (e) { /* not fatal */ }
      r.setRenderTarget(was);
    }

    applyPose() {
      const c = this.camera, p = this.pose;
      let bob = 0, sway = 0;
      if (this.idle && !this.calm) {   // calm: reduced motion
        bob = Math.sin(this.time * 0.9) * 0.012;
        sway = Math.sin(this.time * 0.37) * 0.006;
      }
      c.position.set(p.x, p.y + bob, p.z);
      c.rotation.set(p.pitch + bob * 0.3, p.yaw + sway, 0);
      const s = this.glass && this.glass.shake;   // something hit the screen
      if (s) { c.rotation.x += s.y; c.rotation.y += s.x; c.rotation.z += s.r; }
    }

    resetPose() {
      const s = this.view ? this.view.shape : null;
      this.pose.x = 0; this.pose.y = s ? s.cam.y : 1.6; this.pose.z = s ? s.cam.z : 4;
      this.pose.yaw = 0; this.targetYaw = 0; this.pose.pitch = BASE_PITCH;
    }

    render(dt) {
      this.time += dt;
      RDC.Mat.shared.uTime.value = this.time;
      RDC.Mat.shared.uGlowPulse.value = 1 + 0.06 * Math.sin(this.time * 0.8);
      for (const l of this.points) {
        if (!l.userData.base) continue;
        l.intensity = l.userData.base * (0.9 + 0.1 * Math.sin(this.time * 1.3 + l.userData.phase));
      }
      this.fight.update(dt);
      if (this.view) this.view.update(this.time);
      if (this.idle) {
        let d = this.targetYaw - this.pose.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.pose.yaw += d * (1 - Math.exp(-dt * 9));
      }
      this.applyPose();
      if (QUALITY[this.quality].bloom && this.bloom.targets) this.bloom.render(this.scene, this.camera);
      else { this.renderer.setRenderTarget(null); this.renderer.render(this.scene, this.camera); }
      if (this.glass) this.glass.render(this.renderer);
    }
  }

  CaveRenderer.QUALITY = QUALITY;
  CaveRenderer.BASE_PITCH = BASE_PITCH;
  RDC.CaveRenderer = CaveRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
