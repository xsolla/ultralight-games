/* Rogue Dice Caves — the bomb and the smoke bomb (GDD 4.5, 4.6): fire, smoke, sparks, flying rock and light.
 *
 *   const fx = new RDC.CaveFx(caveRenderer, screenGlass)
 *   fx.bomb({ slot, small, boom() })    a bomb flies to the wall of that side, burns down and goes off after CaveFx.BOOM seconds;
 *                                       boom() is called at the brightest moment: swap the wall there. small: the blue little charge
 *   fx.smoke({ pop() })                 a smoke bomb bursts on the floor after CaveFx.POP seconds, the cloud swallows the cave
 *   fx.arrive()                         in the next cave: the last of the smoke comes along (nothing if there was none)
 *   fx.update(dt)   fx.busy   fx.clear()   fx.dispose()
 * Everything hangs in the scene and not in a cave, so the cave can be changed in the middle of an explosion.
 * Smoke and fire are one pool of soft balls ("puffs") with a shared noise picture: hot ones glow, cold ones are lit by the blast. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  const BOOM = 1.15, POP = 0.42;   // seconds from the throw
  const PUFFS = 190, SPARKS = 420, CHUNKS = 56, G = 9.8;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // Colours of the fire from cool to hot, of its sparks and of its light. Above 1 they bloom.
  const FIRE = {
    bomb: { cool: [0.75, 0.07, 0.012], mid: [2.1, 0.55, 0.05], hot: [3.5, 2.0, 0.6], spark: [5.5, 2.2, 0.5], light: '#ff9a48' },
    charge: { cool: [0.05, 0.1, 0.75], mid: [0.25, 1.0, 2.7], hot: [1.5, 2.8, 4.0], spark: [1.1, 2.8, 5.5], light: '#6ab4ff' },
  };

  // One picture with two cloudy noises (red, green) and the slope of the first one (blue, alpha). It repeats without a seam.
  let noise = null;
  function noisePicture() {
    if (noise) return noise;
    const N = 256, a = new Float32Array(N * N), b = new Float32Array(N * N);
    const layer = (out, cells, amp) => {
      const g = Float32Array.from({ length: cells * cells }, Math.random), s = cells / N;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x * s, fy = y * s, i = fx | 0, j = fy | 0, u = smooth(0, 1, fx - i), v = smooth(0, 1, fy - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells;
        out[y * N + x] += amp * ((g[j * cells + i] * (1 - u) + g[j * cells + i1] * u) * (1 - v) + (g[j1 * cells + i] * (1 - u) + g[j1 * cells + i1] * u) * v);
      }
    };
    for (const o of [a, b]) { layer(o, 6, 0.5); layer(o, 12, 0.27); layer(o, 24, 0.14); layer(o, 48, 0.06); layer(o, 96, 0.03); }
    const even = (o) => { let lo = 9, hi = -9; for (const v of o) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < o.length; i++) o[i] = (o[i] - lo) / (hi - lo); };
    even(a); even(b);
    const px = new Uint8Array(N * N * 4), at = (x, y) => a[((y + N) % N) * N + (x + N) % N];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4;
      px[k] = a[k / 4] * 255; px[k + 1] = b[k / 4] * 255;
      px[k + 2] = clamp(128 + (at(x + 2, y) - at(x - 2, y)) * 620, 0, 255); px[k + 3] = clamp(128 + (at(x, y + 2) - at(x, y - 2)) * 620, 0, 255);
    }
    noise = new THREE.DataTexture(px, N, N, THREE.RGBAFormat);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
    noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true;
    noise.needsUpdate = true;
    return noise;
  }

  function quads(max, attrs) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const k in attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(max * attrs[k]), attrs[k]).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    return g;
  }
  const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

  class CaveFx {
    constructor(cr, glass) {
      this.cr = cr; this.glass = glass; this.time = 0; this.act = null; this.puffs = []; this.chunks = []; this.cues = []; this.trash = []; this.model = null; this.glow = null; this.lamp = null; this.wave = null; this.smoky = 0; this.dirty = false;
      this.group = new THREE.Group();
      cr.scene.add(this.group);

      this.puffMat = new THREE.ShaderMaterial({
        uniforms: { tN: { value: noisePicture() }, uT: { value: 0 }, uFloor: { value: 0 }, uLight: { value: V(0, 0, 0) }, uLightC: { value: V(0, 0, 0) }, uAmb: { value: V(0.2, 0.2, 0.3) },
          uCool: { value: V(0, 0, 0) }, uMid: { value: V(0, 0, 0) }, uHot: { value: V(0, 0, 0) } },
        vertexShader: `
          attribute vec3 aPos, aTint; attribute vec4 aData; attribute vec2 aMore;   // size, alpha, heat, seed; turn, how far it has dissolved
          uniform float uFloor; uniform vec3 uLight;
          varying vec2 vP, vQ, vTurn; varying vec3 vTint, vL; varying vec4 vData; varying float vGone, vFade;
          void main() {
            float c = cos(aMore.x), s = sin(aMore.x);
            vP = position.xy; vTurn = vec2(c, s); vQ = vec2(c * vP.x - s * vP.y, s * vP.x + c * vP.y);
            vData = aData; vTint = aTint; vGone = aMore.y;
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            vec3 w = aPos + (right * vP.x + up * vP.y) * aData.x;
            vL = mat3(viewMatrix) * (uLight - aPos);
            vec4 mv = viewMatrix * vec4(w, 1.0);
            // No hard line where a ball meets the floor, none when it passes the eye.
            vFade = w.y - uFloor;
            vData.y *= smoothstep(0.2, 1.0, -mv.z);
            gl_Position = projectionMatrix * mv;
            // A flat picture of a round thing: its depth is that of its front, so walls and rocks do not cut it with a hard line.
            vec4 front = projectionMatrix * vec4(mv.xy, min(mv.z + aData.x * 0.95, -0.06), 1.0);
            gl_Position.z = front.z / front.w * gl_Position.w;
          }`,
        fragmentShader: `
          uniform sampler2D tN; uniform float uT; uniform vec3 uLightC, uAmb, uCool, uMid, uHot;
          varying vec2 vP, vQ, vTurn; varying vec3 vTint, vL; varying vec4 vData; varying float vGone, vFade;
          void main() {
            float r2 = dot(vP, vP);
            if (r2 > 1.0) discard;
            vec2 at = vec2(vData.w * 7.13, vData.w * 3.71);
            vec4 n = texture2D(tN, vQ * 0.21 + at + vec2(0.0, -uT * 0.035));
            vec4 m = texture2D(tN, vQ * 0.47 + at.yx + vec2(uT * 0.03, -uT * 0.05));
            float body = sqrt(1.0 - r2), d = body + (n.r * 0.6 + m.g * 0.4 - 0.5) * 1.7 - vGone * 1.15;
            float a = smoothstep(0.16, 0.72, d) * smoothstep(1.0, 0.7, r2) * vData.y * smoothstep(0.0, 0.65, vFade);
            if (a < 0.004) discard;
            vec2 g = (n.ba - 0.502) * 1.5 + (m.ba - 0.502) * 0.7;
            g = vec2(vTurn.x * g.x + vTurn.y * g.y, -vTurn.y * g.x + vTurn.x * g.y);
            vec3 N = normalize(vec3(vP * 0.8 - g, body * 0.8 + 0.3));
            float far = dot(vL, vL), lit = 0.5 + 0.5 * dot(N, vL / sqrt(far + 0.01));
            // Soft light from above shapes the billows; the fire inside shines through where they are thin.
            float sky = pow(0.5 + 0.5 * dot(N, vec3(-0.36, 0.8, 0.48)), 1.7), thin = 1.0 - smoothstep(0.2, 1.3, d);
            vec3 c = vTint * (uAmb * (0.24 + 1.25 * sky) * (0.5 + 0.8 * n.r) + uLightC * (lit * lit + 0.1 + 0.45 * thin) / (1.0 + 0.3 * far));
            float T = vData.z * (0.25 + 0.95 * clamp(d, 0.0, 1.25)), f = smoothstep(0.14, 0.42, T);
            vec3 fire = mix(mix(uCool, uMid, smoothstep(0.28, 0.62, T)), uHot, smoothstep(0.62, 1.12, T));
            // Without bloom the colour curve is applied right here: it wants the plain colour, so the see-through part comes after it.
            gl_FragColor = vec4(mix(c, fire, f), a * (1.0 - 0.4 * f));` + END.replace(/}$/, 'gl_FragColor.rgb *= a;\n}'),
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      this.puffMesh = new THREE.Mesh(quads(PUFFS, { aPos: 3, aTint: 3, aData: 4, aMore: 2 }), this.puffMat);
      this.puffMesh.renderOrder = 20;

      // Sparks fly by themselves: the card works out where each one is from its start.
      this.sparkMat = new THREE.ShaderMaterial({
        uniforms: { uT: this.puffMat.uniforms.uT, uFloor: this.puffMat.uniforms.uFloor },
        vertexShader: `
          attribute vec3 aPos, aV, aC, aK; attribute vec4 aI;   // aK: drag, weight, stretch; aI: born, life, width, seed
          uniform float uT, uFloor; varying vec2 vP; varying vec3 vC; varying float vRound;
          void main() {
            float t = uT - aI.x, k = aK.x, e = exp(-k * t), a = t / aI.y;
            if (t < 0.0 || a >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
            vec3 g = vec3(0.0, -aK.y, 0.0), p = aPos + aV * (1.0 - e) / k + g * (t - (1.0 - e) / k) / k, v = aV * e + g * (1.0 - e) / k;
            float loose = 1.0 - step(0.001, aK.z);
            p += loose * 0.16 * min(t, 1.0) * vec3(sin(t * 2.1 + aI.w * 40.0), 0.6 * sin(t * 1.7 + aI.w * 70.0), cos(t * 1.9 + aI.w * 55.0));
            if (p.y < uFloor + 0.03) { p.y = uFloor + 0.03; v *= 0.1; }
            vec4 mv = viewMatrix * vec4(p, 1.0);
            vec2 w = (mat3(viewMatrix) * v).xy; float len = length(w); vec2 dir = len > 0.01 ? w / len : vec2(0.0, 1.0);
            float wide = aI.z * (1.0 - 0.5 * a);
            mv.xy += dir * position.y * (wide + len * aK.z) + vec2(dir.y, -dir.x) * position.x * wide;
            vP = position.xy; vRound = loose;
            float blink = mix(1.0, 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * (6.0 + 9.0 * aI.w) + aI.w * 90.0), 3.0) * 1.6, loose);
            vC = aC * (1.0 - a * a) * mix(vec3(1.0), vec3(1.0, 0.55, 0.35), a * (1.0 - loose)) * blink * smoothstep(0.1, 0.5, -mv.z);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: 'varying vec2 vP; varying vec3 vC; varying float vRound; void main() { float x = 1.0 - vP.x * vP.x, y = 1.0 - vP.y * vP.y, r = max(0.0, 1.0 - dot(vP, vP)); gl_FragColor = vec4(vC * mix(x * x * y * y, r * r, vRound), 1.0);' + END,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      this.sparkMesh = new THREE.Mesh(quads(SPARKS, { aPos: 3, aV: 3, aC: 3, aK: 3, aI: 4 }), this.sparkMat);
      this.sparkMesh.geometry.instanceCount = SPARKS; this.sparkMesh.renderOrder = 21;
      this.nextSpark = 0; this.sparkEnd = -1;
      const born = this.sparkMesh.geometry.attributes.aI; for (let i = 0; i < SPARKS; i++) born.setXYZW(i, -99, 1, 0, 0);

      for (const m of [this.puffMesh, this.sparkMesh]) { m.frustumCulled = false; m.visible = false; this.group.add(m); }
    }

    // While true the big moments are still running: a bad time to build caves.
    get busy() { return !!this.act && this.act.t < this.act.calm; }
    get few() { return this.cr.quality === 'low' ? 0.5 : this.cr.quality === 'medium' ? 0.8 : 1; }
    floorAt(x, z) { const y = this.cr.view ? this.cr.view.shape.floorAt(x, z) : 0; return y === null || y === undefined ? null : y; }
    n(count) { return Math.round(count * this.few); }

    // --- Parts ---

    // o: p, v, drag, up (it rises that fast), size [from, to], life, heat, cool, alpha, tint, swirl + about (it circles that point)
    puff(o) {
      if (this.puffs.length >= PUFFS) return;
      this.puffs.push(Object.assign({ v: V(0, 0, 0), drag: 2.5, up: 0, heat: 0, cool: 2, alpha: 1, swirl: 0, t: 0, seed: Math.random(), turn: rnd(0, 6.3), spin: rnd(-0.35, 0.35) }, o));
    }
    spark(p, v, c, o) {
      const i = this.nextSpark, a = this.sparkMesh.geometry.attributes;
      this.nextSpark = (i + 1) % SPARKS;
      a.aPos.setXYZ(i, p.x, p.y, p.z); a.aV.setXYZ(i, v.x, v.y, v.z); a.aC.setXYZ(i, c[0], c[1], c[2]);
      a.aK.setXYZ(i, o.drag, o.weight, o.stretch); a.aI.setXYZW(i, this.time + (o.wait || 0), o.life, o.width, Math.random());
      for (const k in a) if (k !== 'position') a[k].needsUpdate = true;
      this.sparkEnd = Math.max(this.sparkEnd, this.time + (o.wait || 0) + o.life);
    }
    // The glow of what is burning, on the whole cave: one of the three lamps of the cave is borrowed for it.
    light(p, color, power, far) {
      if (!this.lamp) { const l = this.cr.view.lights; this.lamp = { i: l[2] ? 2 : l[1] ? 1 : 2, back: -1 }; }
      this.lamp.back = -1;
      Object.assign(this.lamp, { p, color, power, far: far || 11 });
    }
    lampStep(dt) {
      const m = this.lamp;
      if (!m || !this.cr.view) return;
      const l = this.cr.points[m.i], s = this.cr.view.lights[m.i];
      if (m.back < 0) { l.position.copy(m.p); l.color.set(m.color); l.distance = m.far; l.userData.base = m.power; if (m.power < 0.05) m.back = 0; return; }
      // Nothing burns any more: the cave gets its lamp back, slowly.
      m.back += dt / 0.8;
      if (s) { l.position.set(s.p.x, s.p.y, s.p.z); l.color.copy(s.color); l.distance = s.distance; l.userData.base = s.intensity * smooth(0, 1, m.back); } else { l.userData.base = 0; l.intensity = 0; }
      if (m.back >= 1) this.lamp = null;
    }
    item(type, scale) {
      const ctx = { disposables: [], updaters: [] }, m = RDC.GameStates.parts.buildItem(ctx, type);
      m.scale.setScalar(scale);
      this.group.add(m);
      this.model = { m, ctx };
      return m;
    }
    dropItem() { if (!this.model) return; this.group.remove(this.model.m); for (const d of this.model.ctx.disposables) d.dispose(); this.model = null; }
    flare(p, color, size) {
      if (!this.glow) { this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: RDC.Mat.glowTexture(), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false })); this.glow.renderOrder = 22; this.group.add(this.glow); }
      this.glow.visible = size > 0.01; this.glow.position.copy(p); this.glow.scale.setScalar(Math.max(0.01, size)); this.glow.material.color.setRGB(...color);
    }
    at(sec, fn) { this.cues.push({ t: sec, fn }); }

    begin(kind, calm) {
      this.stop();
      const v = this.cr.view, b = v.biome, U = this.puffMat.uniforms, sky = new THREE.Color(b.hemiSky), mist = new THREE.Color(b.mist || b.hemiSky);
      this.act = { kind, t: 0, calm };
      sky.lerp(mist, 0.4).multiplyScalar(Math.min(1.6, 0.55 * b.hemiIntensity + 0.35));
      U.uAmb.value.set(sky.r + 0.03, sky.g + 0.03, sky.b + 0.03);
      U.uLightC.value.set(0, 0, 0);
      this.floor = 0;
      return v;
    }

    // --- The bomb ---

    // The middle of the wall on that side, as the player sees it.
    wall(slot) {
      const sh = this.cr.view.shape, s = sh.slots[slot], hit = sh.raycast(sh.cam, V(s.mouth.x - sh.cam.x, s.mouth.y - sh.cam.y, s.mouth.z - sh.cam.z), 30);
      const p = hit ? V(hit.point.x, hit.point.y, hit.point.z) : V(s.mouth.x, s.mouth.y, s.mouth.z), out = V(-s.mouthDir.x, 0, -s.mouthDir.z).normalize();
      return { p, out };
    }

    bomb(o) {
      const v = this.begin('bomb', BOOM + 2.1), pal = FIRE[o.small ? 'charge' : 'bomb'], U = this.puffMat.uniforms, w = this.wall(o.slot), size = o.small ? 0.8 : 1;
      U.uCool.value.set(...pal.cool); U.uMid.value.set(...pal.mid); U.uHot.value.set(...pal.hot);
      const side = V(-w.out.z, 0, w.out.x), foot = w.p.clone().addScaledVector(w.out, 0.75);
      foot.y = this.floorAt(foot.x, foot.z) || 0; this.floor = foot.y - 0.05; U.uFloor.value = this.floor;
      const c = w.p.clone().addScaledVector(w.out, 0.3); c.y = clamp(w.p.y, foot.y + 0.75, foot.y + 1.35);
      const from = V(0.22, -0.55, -0.7).applyMatrix4(this.cr.camera.matrixWorld), model = this.item('bomb', o.small ? 0.9 : 1.4), tip = V(0, 0, 0), roll = side.clone().multiplyScalar(0.16);
      const act = Object.assign(this.act, { pal, w, side, foot, c, size, soot: new THREE.Color(v.biome.rock.dark).lerp(new THREE.Color(0x2a2422), 0.6), dust: new THREE.Color(v.biome.rock.light).lerp(new THREE.Color(0xb8a898), 0.45) });

      // The throw: a high arc, one bounce, and it rolls to the wall.
      act.step = (t, dt) => {
        if (t < BOOM) {
          const a = Math.min(1, t / 0.5), b = clamp((t - 0.5) / 0.26, 0, 1), m = model.position;
          m.copy(from).lerp(foot, a * 0.9 + 0.1 * smooth(0, 1, b)); m.addScaledVector(roll, 1 - smooth(0.4, 1, b));
          m.y = a < 1 ? from.y + (foot.y - from.y) * a + 3.6 * a * (1 - a) * 0.75 : foot.y + 0.75 * b * (1 - b);
          model.rotation.set(-a * 7.5 - b * 0.8 + (b >= 1 ? 0.25 : 0), 0, a * 2.2 * (1 - b));
          if (t > BOOM - 0.25) model.scale.setScalar((o.small ? 0.9 : 1.4) * (1 + 0.25 * smooth(BOOM - 0.25, BOOM, t)));   // it swells
          for (const u of this.model.ctx.updaters) u(this.time);
          model.updateMatrixWorld(); tip.set(0.06, 0.46, 0).applyMatrix4(model.matrixWorld);
          const hurry = 0.35 + 0.65 * t / BOOM, flick = 0.75 + 0.25 * Math.sin(t * 61) * Math.sin(t * 23);
          this.light(tip.clone().addScaledVector(w.out, 0.25), pal.light, 24 * hurry * flick * (a < 1 ? 0.5 : 1), 6);
          this.flare(tip, pal.mid.map(x => x * 0.5), (0.3 + 0.55 * hurry * hurry) * flick);
          act.owe = (act.owe || 0) + dt * 95 * hurry * this.few;
          for (; act.owe > 1; act.owe--) this.spark(tip, V(rnd(-1, 1), rnd(0.2, 1.9), rnd(-1, 1)), pal.spark, { drag: 2.5, weight: 6, stretch: 0.022, life: rnd(0.15, 0.4), width: 0.011 });
          act.haze = (act.haze || 0) + dt * 13;
          for (; act.haze > 1; act.haze--) this.puff({ p: tip.clone(), v: V(rnd(-0.1, 0.1), 0.35, rnd(-0.1, 0.1)), size: [0.05, 0.24], life: 0.8, alpha: 0.45, tint: act.dust });
          return;
        }
        const s = t - BOOM, fire = Math.exp(-3.2 * s) + 0.35 * Math.exp(-1.1 * s) * (0.75 + 0.25 * Math.sin(s * 31) * Math.sin(s * 13));
        const lit = new THREE.Color(pal.light);
        U.uLight.value.copy(c); U.uLightC.value.set(lit.r, lit.g, lit.b).multiplyScalar(8.5 * fire * size);
        this.light(c.clone().addScaledVector(w.out, 0.6), pal.light, s > 3 ? 0 : 150 * size * fire * (1 - smooth(2, 3, s)), 16);
        this.flare(c, pal.hot.map(x => x * Math.exp(-13 * s)), s < 0.4 ? 5.5 * size * (0.55 + smooth(0, 0.1, s)) : 0);
        this.cr.bloom.heat = 9 * smooth(0.05, 0.3, s) * (1 - smooth(0.8, 2.4, s));
        if (s >= 5) this.act = null;
      };
      this.at(BOOM, () => { this.dropItem(); this.explode(act); if (o.boom) o.boom(); });
      this.puffMesh.visible = this.sparkMesh.visible = true;
    }

    explode(a) {
      const { c, side, foot, pal, size: S } = a, out = a.w.out, up = V(0, 1, 0);
      const dir = (sx, sy, so) => V(0, 0, 0).addScaledVector(side, sx).addScaledVector(up, sy).addScaledVector(out, so);
      // The fireball: a tight white heart, then flames that roll outwards and turn into black smoke.
      for (let i = this.n(12); i--;) { const d = dir(rnd(-1, 1), rnd(-0.7, 1), rnd(0, 0.8)); this.puff({ p: c.clone().addScaledVector(d, 0.25), v: d.multiplyScalar(2.4 * S), drag: 5, size: [0.35 * S, rnd(0.8, 1.1) * S], life: rnd(0.45, 0.7), heat: 1.35, cool: 2.6, tint: a.soot }); }
      for (let i = this.n(30); i--;) {
        const an = rnd(0, 6.283), r = Math.sqrt(Math.random()), d = dir(Math.cos(an) * r, Math.sin(an) * r * 0.85 + 0.25, rnd(0.25, 1.15));
        this.puff({ p: c.clone().addScaledVector(d, 0.3 * S), v: d.multiplyScalar(rnd(3, 7.5) * S), drag: 4.2, up: rnd(0.25, 0.7), size: [0.28 * S, rnd(0.65, 1.15) * S], life: rnd(1.1, 2.3), heat: rnd(0.85, 1.25), cool: rnd(1.3, 2.2), alpha: 0.95, tint: a.soot.clone().lerp(a.dust, rnd(0, 0.3)), spin: rnd(-1, 1) });
      }
      // Dust races over the floor and falls from the ceiling.
      for (let i = this.n(26); i--;) {
        const an = rnd(-1.5, 1.5), d = dir(Math.sin(an), 0, Math.cos(an)), p = foot.clone().addScaledVector(d, 0.3); p.y += rnd(0.1, 0.35);
        this.puff({ p, v: d.multiplyScalar(rnd(3.5, 8) * S), drag: 2.6, up: rnd(0.05, 0.25), size: [0.25, rnd(0.6, 1.05)], life: rnd(1.4, 2.6), alpha: 0.62, tint: a.dust });
      }
      for (let i = this.n(16); i--;) this.puff({ p: c.clone().add(dir(rnd(-0.7, 0.7), rnd(-0.1, 0.7), rnd(0.2, 0.8))), v: dir(rnd(-0.3, 0.3), rnd(0.2, 0.6), rnd(0.3, 1)), drag: 0.9, up: 0.35, size: [0.4, rnd(0.9, 1.4)], life: rnd(2.2, 3.8), wait: rnd(0.15, 0.7), alpha: 0.55, tint: a.soot.clone().lerp(a.dust, rnd(0.25, 0.7)) });
      // Sparks: a fast fan, then embers that hang in the air.
      for (let i = this.n(150); i--;) { const an = rnd(0, 6.283), r = Math.sqrt(Math.random()); this.spark(c, dir(Math.cos(an) * r, Math.sin(an) * r + 0.35, rnd(0.2, 1.2)).multiplyScalar(rnd(4, 14) * S), pal.spark, { drag: rnd(1.4, 2.6), weight: 8, stretch: 0.028, life: rnd(0.45, 1.5), width: rnd(0.012, 0.028) }); }
      for (let i = this.n(80); i--;) this.spark(c.clone().add(dir(rnd(-1.2, 1.2), rnd(-0.5, 0.9), rnd(0, 1.4))), dir(rnd(-1, 1), rnd(0, 1.2), rnd(0, 1.8)), pal.spark.map(x => x * 0.7), { drag: 1.3, weight: -0.3, stretch: 0, life: rnd(1.6, 3.8), width: rnd(0.018, 0.04), wait: rnd(0.05, 0.6) });
      this.rocks(a, dir);
      this.wave = { t: 0, p: c.clone(), power: S };
      this.glass.kick(2.3 * S); this.at(BOOM + 0.16, () => this.glass.kick(1.2 * S)); this.at(BOOM + 0.42, () => this.glass.kick(0.6 * S));
    }

    // The wall itself: pieces of it fly into the cave, the burning ones trail smoke. Pebbles rain from the ceiling.
    rocks(a, dir) {
      const b = this.cr.view.biome, dark = new THREE.Color(b.rock.base), light = new THREE.Color(b.rock.light), count = Math.round(CHUNKS * (0.4 + 0.6 * this.few));
      const geom = RDC.Props.geometry.stoneGeometry(77, 1), mat = RDC.Mat.rock({ flatShading: true, roughness: 0.88, bumpScale: 0.03, bumpFreq: 4, tint: 0.3 });
      const mesh = this.rockMesh = new THREE.InstancedMesh(geom, mat, count);
      mesh.frustumCulled = false; this.group.add(mesh);
      this.trash.push(geom, mat, mesh);
      this.chunks = [];
      for (let i = 0; i < count; i++) {
        const rain = i > count * 0.78, big = i < 7, an = rnd(0, 6.283), r = Math.sqrt(Math.random()), x = Math.cos(an) * r, y = Math.sin(an) * r;
        const p = rain ? a.foot.clone().add(dir(rnd(-1.8, 1.8), 0, rnd(0.3, 3))).setY(this.floor + rnd(2.7, 3.2)) : a.c.clone().add(dir(x * 0.6, y * 0.75, rnd(-0.1, 0.25)));
        this.chunks.push({ p, v: rain ? V(0, 0, 0) : dir(x * rnd(1.5, 3.6), y * 1.6 + rnd(1, 3.8), rnd(1.6, big ? 4 : 6.5)).multiplyScalar(a.size), size: (rain ? rnd(0.025, 0.07) : big ? rnd(0.17, 0.27) : rnd(0.05, 0.16)) * a.size, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6))),
          axis: V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(), spin: rnd(4, 13), wait: rain ? rnd(0.15, 0.9) : 0, t: 0, stay: rnd(1.3, 2.4), hot: !rain && i < 8, owe: 0 });
        mesh.setColorAt(i, dark.clone().lerp(light, rnd(0.05, 0.6)));
      }
    }
    rockStep(dt) {
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(0, 0, 0);
      let left = 0;
      this.chunks.forEach((c, i) => {
        c.t += dt;
        const t = c.t - c.wait, k = t < 0 ? 0 : 1 - smooth(c.stay, c.stay + 0.6, t);
        if (k > 0 || t < 0) left++;
        if (t > 0 && k > 0) {
          c.v.y -= G * dt; c.p.addScaledVector(c.v, dt);
          const f = this.floorAt(c.p.x, c.p.z), low = (f === null ? this.floor : f) + c.size * 0.35;
          if (c.p.y < low) { c.p.y = low; if (c.v.y < -0.7) { c.v.y *= -0.34; c.spin *= 0.55; } else { c.v.y = 0; c.spin *= Math.exp(-9 * dt); } c.v.x *= 0.62; c.v.z *= 0.62; }
          c.q.premultiply(q.setFromAxisAngle(c.axis, c.spin * dt));
          if (c.hot && t < 0.75) for (c.owe += dt * 15 * this.few; c.owe > 1; c.owe--) this.puff({ p: c.p.clone(), v: c.v.clone().multiplyScalar(0.12), size: [c.size * 0.8, c.size * 1.9 + 0.08], life: rnd(0.45, 0.8), heat: 1.15 - t, cool: 3.4, alpha: 0.7, tint: this.act && this.act.soot || new THREE.Color(0x222222) });
        }
        mesh_set(this.rockMesh, i, m.compose(c.p, c.q, s.setScalar(Math.max(0.0001, c.size * k))));
      });
      this.rockMesh.instanceMatrix.needsUpdate = true;
      if (!left) this.dropRocks();
    }
    dropRocks() { if (this.rockMesh) this.group.remove(this.rockMesh); for (const x of this.trash) x.dispose(); this.trash = []; this.rockMesh = null; this.chunks = []; }

    // --- The smoke bomb ---

    // In a bright cave white smoke would be one flat white sheet: it gets no more light than keeps its billows visible.
    soften(c) { c.multiplyScalar(Math.min(1, 0.6 / Math.max(c.x, c.y, c.z))); }

    smoke(o) {
      const v = this.begin('smoke', POP + 2.4), U = this.puffMat.uniforms, cam = this.cr.pose, glow = new THREE.Color(v.theme.glow), accent = new THREE.Color(v.theme.accent || v.theme.glow);
      const to = V(0, 0, Math.min(-0.5, cam.z - 4)); to.y = this.floorAt(to.x, to.z) || 0; this.floor = to.y - 0.12; U.uFloor.value = this.floor;
      const from = V(0.2, -0.5, -0.7).applyMatrix4(this.cr.camera.matrixWorld), model = this.item('smoke', 1.2), core = to.clone().setY(to.y + 0.7);
      this.soften(U.uAmb.value.multiplyScalar(1.5).addScalar(0.1));
      const act = Object.assign(this.act, { to, core, tints: [new THREE.Color('#c3cbea'), new THREE.Color('#dfe5fa'), glow.clone().lerp(new THREE.Color('#e4e8ff'), 0.55), accent.clone().lerp(new THREE.Color('#dadff8'), 0.6)], star: [glow, accent, new THREE.Color('#ffffff')].map(c => [0.4 + c.r * 2.4, 0.4 + c.g * 2.4, 0.4 + c.b * 2.4]) });
      this.smoky = 0;
      act.step = (t, dt) => {
        if (t < POP) {
          const a = t / POP;
          model.position.copy(from).lerp(to, a); model.position.y += 2.6 * a * (1 - a) * 0.7;
          model.rotation.set(-a * 8, 0, a * 3);
          for (const u of this.model.ctx.updaters) u(this.time);
          act.haze = (act.haze || 0) + dt * 40;
          for (; act.haze > 1; act.haze--) this.puff({ p: model.position.clone().setY(model.position.y + 0.15), size: [0.06, 0.22], life: 0.6, alpha: 0.5, tint: act.tints[1] });
          return;
        }
        // Light from inside, with a few soft flickers, like a storm in a cloud.
        const s = t - POP, flick = Math.pow(Math.max(0, Math.sin(s * 9.5 + 0.6) * Math.sin(s * 4.1 + 1)), 3), k = Math.exp(-5 * s) * 4 + (1.5 + 3.2 * flick) * (1 - smooth(1.6, 3, s));
        U.uLight.value.copy(core).setY(core.y + 0.25 * Math.sin(s * 3)); U.uLightC.value.set(0.3 + glow.r, 0.3 + glow.g, 0.3 + glow.b).multiplyScalar(k);
        this.light(core, '#' + glow.clone().lerp(new THREE.Color(0xffffff), 0.35).getHexString(), s > 2.8 ? 0 : 8 * k, 9);
        this.flare(core, [2.4, 2.6, 3.4].map(x => x * Math.exp(-9 * s)), s < 0.5 ? 3.2 : 0);
        if (s >= 3.6) this.act = null;
      };
      this.at(POP, () => {
        this.dropItem(); this.smoky = 1;
        const T = act.tints, S = act.star, pick = (l) => l[Math.floor(Math.random() * l.length)];
        // A ring that rolls over the floor, a column that opens like a flower, and a wall of smoke toward the player.
        for (let i = this.n(26), n = i; i--;) { const an = i / n * 6.283 + rnd(-0.1, 0.1), d = V(Math.cos(an), 0, Math.sin(an)); this.puff({ p: to.clone().addScaledVector(d, 0.25).setY(to.y + rnd(0.2, 0.4)), v: d.multiplyScalar(rnd(4.5, 6.5)), drag: 2.3, up: 0.12, size: [0.25, rnd(0.8, 1.15)], life: rnd(2, 3), alpha: 0.85, tint: pick(T), about: to, swirl: 0.9 }); }
        for (let i = this.n(58); i--;) { const an = rnd(0, 6.283), r = Math.sqrt(Math.random()); this.puff({ p: core.clone().add(V(Math.cos(an) * r * 0.3, rnd(-0.3, 0.3), Math.sin(an) * r * 0.3)), v: V(Math.cos(an) * r * 4.6, rnd(0.2, 4.2), Math.sin(an) * r * 4.2), drag: 2.4, up: 0.15, size: [0.3, rnd(0.85, 1.35)], life: rnd(2, 3.2), wait: rnd(0, 0.35), alpha: 0.92, tint: pick(T), about: to, swirl: rnd(0.7, 1.5), spin: rnd(-0.8, 0.8) }); }
        for (let i = this.n(24); i--;) this.puff({ p: core.clone().add(V(rnd(-0.5, 0.5), rnd(-0.4, 0.4), 0)), v: V(rnd(-2, 2), rnd(-0.2, 1.7), rnd(4.5, 7.5)), drag: 1.7, size: [0.35, rnd(0.9, 1.3)], life: rnd(2, 2.8), wait: rnd(0.1, 0.5), alpha: 0.85, tint: pick(T), spin: rnd(-0.6, 0.6) });
        // Stardust: a burst, then glints that wander in the smoke.
        for (let i = this.n(70); i--;) { const an = rnd(0, 6.283); this.spark(core, V(Math.cos(an) * rnd(1, 6), rnd(0.5, 6), Math.sin(an) * rnd(1, 6)), pick(S), { drag: 2.6, weight: 3.5, stretch: 0.03, life: rnd(0.4, 1), width: rnd(0.008, 0.016) }); }
        for (let i = this.n(120); i--;) { const an = rnd(0, 6.283), r = rnd(0.3, 2.4); this.spark(core.clone().add(V(Math.cos(an) * r, rnd(-0.4, 1.4), Math.sin(an) * r + 0.5)), V(-Math.sin(an) * 0.8, rnd(0, 0.5), Math.cos(an) * 0.8), pick(S), { drag: 0.7, weight: -0.12, stretch: 0, life: rnd(1.2, 2.8), width: rnd(0.02, 0.05), wait: rnd(0.1, 0.9) }); }
        this.wave = { t: 0, p: core.clone(), power: 0.55 };
        this.glass.kick(0.7);
        if (o.pop) o.pop();
      });
      this.puffMesh.visible = this.sparkMesh.visible = true;
    }

    // The player comes out of the smoke in the next cave: a few wisps came along and drift apart in front of him.
    arrive() {
      const on = this.smoky, tints = on && this.act ? this.act.tints : [new THREE.Color('#c3cbea')], star = on && this.act ? this.act.star : [[2, 2, 3]];
      this.stop();
      if (!on || !this.cr.view) return;
      const v = this.begin('wisps', 0), cam = v.shape.cam, U = this.puffMat.uniforms;
      this.soften(U.uAmb.value.multiplyScalar(1.3).addScalar(0.06));
      this.floor = (this.floorAt(0, cam.z - 1.5) || 0) - 0.12; U.uFloor.value = this.floor;
      for (let i = this.n(26); i--;) { const x = rnd(-1, 1); this.puff({ p: V(x * 0.8, rnd(0.3, 2.1), cam.z - rnd(0.2, 2.6)), v: V(x * 1.6, rnd(-0.1, 0.5), -rnd(0.6, 2.4)), drag: 1.2, up: 0.12, size: [rnd(0.45, 0.7), rnd(0.8, 1.2)], life: rnd(0.9, 2), alpha: 0.6, tint: tints[i % tints.length] }); }
      for (let i = this.n(30); i--;) this.spark(V(rnd(-1, 1), rnd(0.4, 2.2), cam.z - rnd(0.6, 3)), V(rnd(-0.5, 0.5), rnd(0, 0.4), -rnd(0.3, 1.2)), star[i % star.length], { drag: 0.9, weight: -0.1, stretch: 0, life: rnd(1, 2.2), width: rnd(0.01, 0.022) });
      this.act.step = (t) => { if (t > 2.4) this.act = null; };
      this.puffMesh.visible = this.sparkMesh.visible = true;
    }

    // --- Time ---

    update(dt) {
      if (!this.act && !this.puffs.length && !this.chunks.length && !this.lamp && this.time > this.sparkEnd) { if (this.dirty) this.stop(); return; }
      if (!this.cr.view) return;
      this.dirty = true;
      this.time += dt; this.puffMat.uniforms.uT.value = this.time;
      if (this.act) {
        const a = this.act; a.t += dt;
        for (const c of this.cues.filter(c => c.t <= a.t)) { this.cues.splice(this.cues.indexOf(c), 1); c.fn(); }
        if (this.act === a) a.step(a.t, dt);
      }
      this.lampStep(dt);
      if (this.chunks.length) this.rockStep(dt);
      this.puffStep(dt);
      this.waveStep(dt);
    }

    puffStep(dt) {
      const cam = this.cr.camera.position, G4 = this.puffMesh.geometry, A = G4.attributes;
      for (const p of this.puffs) {
        if (p.wait > 0) { p.wait -= dt; continue; }
        p.t += dt;
        p.v.multiplyScalar(Math.exp(-p.drag * dt)); p.p.addScaledVector(p.v, dt); p.p.y += p.up * dt;
        if (p.swirl) { const w = p.swirl * dt * (1.2 - 0.6 * p.t / p.life), x = p.p.x - p.about.x, z = p.p.z - p.about.z, c = Math.cos(w), s = Math.sin(w); p.p.x = p.about.x + x * c - z * s; p.p.z = p.about.z + x * s + z * c; }
        p.turn += p.spin * dt;
        p.far = p.p.distanceToSquared(cam);
      }
      this.puffs = this.puffs.filter(p => p.t < p.life);
      // The far ones first, so the near ones cover them.
      const list = this.puffs.filter(p => !(p.wait > 0)).sort((a, b) => b.far - a.far);
      list.forEach((p, i) => {
        const a = p.t / p.life, size = p.size[0] + (p.size[1] - p.size[0]) * (1 - Math.exp(-4.5 * a)) * 1.011;
        A.aPos.setXYZ(i, p.p.x, p.p.y, p.p.z); A.aTint.setXYZ(i, p.tint.r, p.tint.g, p.tint.b);
        A.aData.setXYZW(i, size, p.alpha * smooth(0, 0.06, a) * (1 - smooth(0.55, 1, a)), p.heat * Math.exp(-p.cool * p.t), p.seed); A.aMore.setXY(i, p.turn, smooth(0.15, 1, a));
      });
      G4.instanceCount = list.length;
      for (const k in A) if (k !== 'position') A[k].needsUpdate = true;
    }

    // The shock wave bends the picture (postfx.js); without bloom there is none.
    waveStep(dt) {
      const w = this.wave, u = this.cr.bloom.wave;
      if (!w) return;
      w.t += dt;
      const k = w.t / 0.62;
      if (k >= 1 || this.glass.calm) { this.wave = null; u.w = 0; return; }
      const p = w.p.clone().project(this.cr.camera);
      if (p.z > 1) { u.w = 0; return; }
      u.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, 0.04 + 0.95 * (1 - (1 - k) * (1 - k)), w.power * (1 - k) * (1 - k));
    }

    // Everything vanishes at once; the cave has its own lamps again.
    stop() {
      this.act = null; this.cues = []; this.puffs = []; this.wave = null; this.smoky = 0; this.dirty = false;
      this.dropItem(); this.dropRocks();
      if (this.glow) this.glow.visible = false;
      if (this.lamp) { this.lamp.back = 1; this.lampStep(0); this.lamp = null; }
      this.cr.bloom.wave.w = 0; this.cr.bloom.heat = 0;
      const born = this.sparkMesh.geometry.attributes.aI;
      for (let i = 0; i < SPARKS; i++) born.setX(i, -99);
      born.needsUpdate = true; this.sparkEnd = -1;
      this.puffMesh.geometry.instanceCount = 0;
      this.puffMesh.visible = this.sparkMesh.visible = false;
    }
    clear() { this.stop(); }
    dispose() { this.stop(); this.cr.scene.remove(this.group); for (const m of [this.puffMesh, this.sparkMesh]) { m.geometry.dispose(); m.material.dispose(); } if (this.glow) this.glow.material.dispose(); }
  }
  const mesh_set = (mesh, i, m) => mesh.setMatrixAt(i, m);

  Object.assign(CaveFx, { BOOM, POP });
  RDC.CaveFx = CaveFx;
})(typeof window !== 'undefined' ? window : globalThis);
