/* Rogue Dice Caves — the glass between the player and the cave.
 * Some attacks fly out of the scene and hit the screen itself. Every hit leaves
 * a splash of light and shakes the camera; a strong one cracks the glass. The
 * crack spreads in two jumps, bends the picture behind each piece (needs the
 * bloom pass, so not on low quality), then closes again by itself.
 *
 *   const glass = new RDC.ScreenGlass(caveRenderer);   // draws after the scene
 *   glass.hit({ x, y, color, power, crack })           // x, y: 0..1 from the bottom left
 *   glass.update(dt); glass.clear();
 * Nothing is drawn, and nothing costs time, while the glass is clean. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  const SPLASH = 0.6, CRACK = 2.7;      // seconds
  const REACH = 0.95;                   // how far cracks run, in screen heights
  const CHIPS = 16;
  const FLAT = 128 / 255;               // "no shift" in the crack picture
  const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  const smooth = (t) => t * t * (3 - 2 * t);
  const out = (t) => 1 - (1 - t) * (1 - t);
  const rnd = (a, b) => a + Math.random() * (b - a);

  class ScreenGlass {
    constructor(cr) {
      this.cr = cr;
      cr.glass = this;
      if (cr.bloom) cr.bloom.glass = this;
      this.calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
      this.shake = { x: 0, y: 0, r: 0 };
      this.kicks = [];
      this.hits = [0, 1].map(() => ({ v: new THREE.Vector4(0, 0, -1, 0), c: new THREE.Vector3(), t: -1 }));
      this.next = 0;
      this.crackT = -1;
      this.crack = new THREE.Vector4(0.5, 0.5, 0, 0);   // x, y, radius, strength (also read by the bloom pass)

      this.canvas = document.createElement('canvas');
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.generateMipmaps = false;
      this.texture.minFilter = THREE.LinearFilter;

      this.scene = new THREE.Scene();
      this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.mat = new THREE.ShaderMaterial({
        uniforms: {
          uHit: { value: this.hits.map(h => h.v) }, uHitColor: { value: this.hits.map(h => h.c) },
          tCrack: { value: this.texture }, uCrack: { value: this.crack }, uColor: { value: new THREE.Vector3(1, 1, 1) },
          uHeat: { value: 0 }, uAspect: { value: 1 },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        // Written straight to the screen, so colours here are display colours, premultiplied.
        fragmentShader: `
          uniform vec4 uHit[2]; uniform vec3 uHitColor[2]; uniform sampler2D tCrack; uniform vec4 uCrack;
          uniform vec3 uColor; uniform float uHeat, uAspect; varying vec2 vUv;
          void main() {
            vec3 c = vec3(0.0); float a = 0.0; vec2 k = vec2(uAspect, 1.0);
            for (int i = 0; i < 2; i++) {
              vec4 h = uHit[i];
              if (h.z < 0.0) continue;
              vec2 p = (vUv - h.xy) * k; float d = length(p), e = 1.0 - h.z, ang = atan(p.y, p.x);
              float r = 0.03 + 0.4 * (1.0 - e * e), w = 0.008 + 0.03 * h.z;
              float off = (d - r) / w, ring = exp(-off * off) * e * e;
              float blob = exp(-d * d / (0.006 + 0.03 * h.z)) * e * e * e;
              float rays = pow(0.5 + 0.5 * sin(ang * 9.0 + 2.0 * sin(ang * 4.0 + h.x * 30.0)), 5.0) * exp(-d * 9.0) * smoothstep(r + 0.03, r - 0.1, d) * e * e;
              c += (uHitColor[i] * (0.8 * ring + 0.7 * blob + 0.9 * rays) + vec3(0.7 * blob * e)) * h.w;
            }
            if (uCrack.w > 0.0) {
              vec4 t = texture2D(tCrack, vUv);
              float d = length((vUv - uCrack.xy) * k);
              float m = smoothstep(uCrack.z, uCrack.z - 0.05, d) * uCrack.w;
              float line = t.r * m;
              // A dark edge under each line keeps the crack readable on bright ice.
              float dark = texture2D(tCrack, vUv + vec2(-0.0022 / uAspect, 0.0022)).r * m;
              float facet = (t.g - ${FLAT.toFixed(5)}) * m;
              c += line * mix(vec3(0.82, 0.9, 0.96), uColor * 1.15 + 0.15, uHeat);
              c += uColor * uHeat * 0.35 * exp(-d * 7.0) * m;
              c += vec3(0.55, 0.65, 0.75) * max(0.0, facet) * 0.4;
              a = max(max(line * 0.8, 0.6 * dark * (1.0 - line)), max(0.0, -facet) * 0.6);
            }
            gl_FragColor = vec4(c, a);
          }`,
        transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
      quad.frustumCulled = false;
      this.scene.add(quad);

      // Splinters that drop out of the crack.
      this.chips = [];
      this.chipPos = new Float32Array(CHIPS * 9);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.chipPos, 3).setUsage(THREE.DynamicDrawUsage));
      this.chipMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.75,
        depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      this.chipMesh.frustumCulled = false; this.chipMesh.renderOrder = 1; this.chipMesh.visible = false;
      this.scene.add(this.chipMesh);
    }

    get active() { return this.crackT >= 0 || this.hits.some(h => h.t >= 0); }

    hit(o) {
      const h = this.hits[this.next = 1 - this.next], power = o.power === undefined ? 1 : o.power;
      const c = new THREE.Color(o.color || '#ffffff').convertLinearToSRGB(), top = Math.max(c.r, c.g, c.b, 0.01);
      h.t = 0; h.v.set(o.x, o.y, 0, power); h.c.set(c.r / top, c.g / top, c.b / top);
      this.kicks.push({ t: 0, p: o.crack ? 1.9 * power : power });
      if (!o.crack) return;
      this.mat.uniforms.uColor.value.copy(h.c);
      this.crack.set(o.x, o.y, 0, 1);
      this.crackT = 0; this.jumped = false;
      this.draw(o.x, o.y);
      this.chips = [];
      for (let i = 0; i < CHIPS; i++) {
        const a = rnd(0, 6.283), v = rnd(0.1, 0.5);
        this.chips.push({ x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.25, a, w: rnd(-9, 9), f: rnd(0, 6), s: rnd(0.006, 0.02), wait: i < 11 ? 0 : 0.32 });
      }
    }

    // Shake the camera without leaving a mark on the glass.
    kick(power) { this.kicks.push({ t: 0, p: power }); }

    clear() {
      for (const h of this.hits) { h.t = -1; h.v.z = -1; }
      this.crackT = -1; this.crack.w = 0; this.kicks.length = 0; this.chips.length = 0;
      this.shake.x = this.shake.y = this.shake.r = 0;
    }

    update(dt) {
      for (const h of this.hits) {
        if (h.t < 0) continue;
        h.t += dt;
        if (h.t >= SPLASH) h.t = -1;
        h.v.z = h.t < 0 ? -1 : h.t / SPLASH;
      }
      if (this.crackT >= 0) {
        const t = this.crackT += dt;
        if (t >= CRACK) { this.crackT = -1; this.crack.w = 0; this.chips.length = 0; }
        else {
          if (t > 0.34 && !this.jumped) { this.jumped = true; this.kicks.push({ t: 0, p: 0.6 }); }
          // Two jumps outward, a moment to enjoy it, then it closes toward the middle.
          const open = 0.55 * out(seg(t, 0, 0.09)) + 0.45 * out(seg(t, 0.34, 0.43)), heal = smooth(seg(t, 1.75, CRACK));
          this.crack.z = REACH * open * (1 - heal) + 0.05;
          this.crack.w = 1 - smooth(seg(t, 2.3, CRACK));
          this.mat.uniforms.uHeat.value = Math.max(Math.exp(-3 * t), smooth(seg(t, 1.55, 1.9)));
        }
      }
      for (const c of this.chips) {
        if ((c.wait -= dt) > 0) continue;
        c.vy -= 1.9 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.a += c.w * dt; c.f += 7 * dt;
      }
      const s = this.shake;
      s.x = s.y = s.r = 0;
      for (const k of this.kicks) {
        k.t += dt;
        const p = this.calm ? 0 : k.p * Math.exp(-8 * k.t);
        s.x += 0.011 * p * Math.sin(k.t * 61); s.y += 0.013 * p * Math.cos(k.t * 53); s.r += 0.012 * p * Math.sin(k.t * 43 + 1);
      }
      this.kicks = this.kicks.filter(k => k.t < 0.7);
    }

    // Called by the renderer after the scene is on the screen.
    render(renderer) {
      if (!this.active) return;
      const asp = this.cr.cssW / this.cr.cssH, P = this.chipPos;
      this.mat.uniforms.uAspect.value = asp;
      P.fill(0);
      this.chipMesh.visible = this.chips.length > 0;
      this.chips.forEach((c, i) => {
        if (c.wait > 0) return;
        for (let j = 0; j < 3; j++) {
          const a = c.a + j * 2.1 + (j === 1 ? 0.5 : 0), px = c.x + Math.cos(a) * c.s * Math.cos(c.f), py = c.y + Math.sin(a) * c.s * 1.5;
          P[i * 9 + j * 3] = (this.crack.x + px / asp) * 2 - 1; P[i * 9 + j * 3 + 1] = (this.crack.y + py) * 2 - 1;
        }
      });
      this.chipMesh.geometry.attributes.position.needsUpdate = true;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(null);
      renderer.render(this.scene, this.camera);
      renderer.autoClear = auto;
    }

    // Draw a new crack. Red: the lines. Green and blue: how far each piece of
    // glass shifts the picture behind it.
    draw(cx, cy) {
      const asp = this.cr.cssW / this.cr.cssH;
      const H = Math.round(asp < 1 ? 1400 : 1400 / asp), W = Math.round(H * asp), c = this.canvas, g = c.getContext('2d');
      if (c.width !== W || c.height !== H) { this.texture.dispose(); c.width = W; c.height = H; }
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = 'rgb(0,128,128)';
      g.fillRect(0, 0, W, H);
      g.translate(cx * W, (1 - cy) * H);

      const R = [0.02, 0.048, 0.088, 0.145, 0.22, 0.32, 0.45, 0.63, 0.9];
      const n = 11 + Math.floor(Math.random() * 4), spokes = [];
      for (let i = 0; i < n; i++) {
        // Uneven spacing and lengths: an even pattern reads as a spider web, not as broken glass.
        let a = (i + rnd(-0.42, 0.42)) / n * Math.PI * 2;
        const wide = rnd(0.72, 1.3);
        const pts = R.map((r, j) => { a += rnd(-0.09, 0.09) * (j > 0 ? 1 : 0); const q = r * wide * rnd(0.86, 1.14) * H; return [Math.cos(a) * q, Math.sin(a) * q]; });
        spokes.push({ pts, len: Math.random() < 0.4 ? 3 + Math.floor(Math.random() * 2) : 5 + Math.floor(Math.random() * 4) });
      }
      const rings = [], tint = (j) => { const s = 95 * (1 - j / 11), v = () => Math.round(128 + rnd(-s, s)); return 'rgb(0,' + v() + ',' + v() + ')'; };
      spokes.forEach((s, i) => {
        const q = spokes[(i + 1) % n], len = Math.min(s.len, q.len);
        g.fillStyle = tint(0);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(...s.pts[0]); g.lineTo(...q.pts[0]); g.fill();
        for (let j = 0; j < len; j++) {
          // No ring line here: both pieces are still one, so they shift together.
          if (Math.random() < (j < 3 ? 0.8 : 0.3)) { g.fillStyle = tint(j); rings.push([s.pts[j], q.pts[j], j]); }
          g.beginPath(); g.moveTo(...s.pts[j]); g.lineTo(...s.pts[j + 1]); g.lineTo(...q.pts[j + 1]); g.lineTo(...q.pts[j]); g.fill();
        }
        if (Math.random() < 0.5) rings.push([s.pts[len], q.pts[len], len]);
      });

      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      const u = H / 1400;
      const line = (a, b, w, v) => { g.strokeStyle = 'rgb(' + Math.round(255 * v) + ',0,0)'; g.lineWidth = Math.max(1, w * u); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
      for (const s of spokes) {
        line([0, 0], s.pts[0], 4, 0.9);
        for (let j = 0; j < s.len; j++) line(s.pts[j], s.pts[j + 1], 4.2 - 0.38 * j, 0.95 - 0.05 * j);
        // Small forks off the long cracks.
        for (let j = 2; j < s.len; j++) if (Math.random() < 0.4) {
          const [x, y] = s.pts[j], a = Math.atan2(y, x) + rnd(0.35, 0.8) * (Math.random() < 0.5 ? -1 : 1), l = rnd(0.03, 0.09) * H;
          line([x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l], 1.6, 0.6);
        }
      }
      for (const [a, b, j] of rings) line(a, b, 2.8 - 0.2 * j, 0.8 - 0.05 * j);
      // Crushed glass at the point of impact.
      for (let i = 0; i < 46; i++) {
        const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * 0.035 * H, b = rnd(0, 6.283), l = rnd(0.004, 0.016) * H;
        line([Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a) * r + Math.cos(b) * l, Math.sin(a) * r + Math.sin(b) * l], 1.8, 0.6);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      this.texture.needsUpdate = true;
    }

    dispose() {
      this.texture.dispose(); this.mat.dispose(); this.chipMesh.material.dispose();
      this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      if (this.cr.glass === this) this.cr.glass = null;
      if (this.cr.bloom && this.cr.bloom.glass === this) this.cr.bloom.glass = null;
    }
  }

  RDC.ScreenGlass = ScreenGlass;
})(typeof window !== 'undefined' ? window : globalThis);
