/* Rogue Dice Caves — the treasure cave after the treasure: the front wall crumbles into three ways (GDD 3.6).
 * Each way shows a glimpse of the real cave behind it: that cave is built, painted into a picture and thrown away.
 *
 *   const c = new RDC.Crossroads(cr, { cave, biome, slots, doors, ways: [biome, biome, biome] })   the ways are still blocked
 *   c.look(i, caveOptions)   paints the cave behind way i; one at a time, because each takes a moment
 *   c.open(sec)              the wall at that second of falling apart, 0 … c.total
 *   c.update(time)   c.light(i)   makes one way brighter, -1 for none   c.view   the cave   c.dispose() */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const AT = [0.75, 0.2, 1.2], TOTAL = 3.2, ROCKS = 19, PUFFS = 9, MOTES = 15, FALL = 4.4, DEPTH = 1.45, W = 288, H = 352;
  const seg = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

  class Crossroads {
    constructor(cr, f) {
      this.cr = cr; this.total = TOTAL; this.sec = 0; this.lit = -1; this.trash = [];
      this.view = RDC.CaveBuilder.build({ seed: f.cave, biome: f.biome, slots: f.slots, states: { doors: f.doors }, fork: { ways: f.ways }, quality: cr.quality });
      const { shape, group, biome } = this.view, rng = RDC.Rng.derive(f.cave, 'crossroads'), own = (x) => { this.trash.push(x); return x; };
      const rockGeom = own(RDC.Props.geometry.stoneGeometry(RDC.hashSeed(f.cave, 'plug'), 1)), rockMat = own(RDC.Mat.rock({ flatShading: true, roughness: 0.88, bumpScale: 0.03, bumpFreq: 4, tint: 0.3 }));
      const dark = new THREE.Color(biome.rock.base), light = new THREE.Color(biome.rock.light), dust = new THREE.Color(biome.rock.light).lerp(new THREE.Color(0xffffff), 0.3);
      this.ways = shape.fork.map((w, i) => {
        const dir = new THREE.Vector3(w.mouthDir.x, 0, w.mouthDir.z), side = new THREE.Vector3(-dir.z, 0, dir.x), at = new THREE.Vector3(w.mouth.x, w.mouth.y, w.mouth.z), next = RDC.BIOMES[f.ways[i]];
        const spot = (x, y, d) => at.clone().addScaledVector(side, x).addScaledVector(dir, d).setY(y);
        const floor = (p) => { const y = shape.floorAt(p.x, p.z); return y === null ? 0 : y; };

        // The picture hangs a little inside the way; the rock around it is its frame.
        const mat = own(new THREE.ShaderMaterial({
          uniforms: { tMap: { value: null }, uK: { value: 0 } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `
            uniform sampler2D tMap; uniform float uK; varying vec2 vUv;
            void main() {
              vec2 q = (vUv - vec2(0.5, 0.48)) * vec2(2.2, 2.0);
              float edge = 1.0 - smoothstep(0.35, 1.05, length(q));
              gl_FragColor = vec4(min(max(texture2D(tMap, vUv).rgb, vec3(0.0)), vec3(4.0)) * edge * uK, 1.0);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`,
        }));
        const pane = new THREE.Mesh(own(new THREE.PlaneGeometry(2.5, 3.05)), mat);
        pane.position.copy(spot(0, w.mouth.y + 0.15, DEPTH));
        pane.lookAt(pane.position.clone().sub(dir));
        pane.visible = false;
        group.add(pane);

        // Rocks that fill the opening until it falls apart.
        const rocks = new THREE.InstancedMesh(rockGeom, rockMat, ROCKS), list = [];
        rocks.frustumCulled = false;
        for (let k = 0; k < ROCKS; k++) {
          const r = Math.sqrt((k + 0.5) / ROCKS) * w.size / 0.7, a = k * 2.4 + i, x = Math.cos(a) * r, y = w.mouth.y + 0.05 + Math.sin(a) * r * 1.2, size = rng.range(0.34, 0.46), p = spot(x, y, rng.range(-0.1, 0.15));
          const fly = side.clone().multiplyScalar((x < 0 ? -1 : 1) * rng.range(0.5, 1.1)).addScaledVector(dir, -rng.range(0.3, 1.1)), land = p.clone().addScaledVector(fly, Math.sqrt(Math.max(0, y) / FALL));
          list.push({ p, fly, size, floor: Math.min(y, floor(land) + size * 0.16), wait: 0.1 + 0.55 * (1 - Math.max(0, y) / 2.4) + rng.range(0, 0.3), turn: new THREE.Euler(rng.range(-3, 3), rng.range(-3, 3), rng.range(-3, 3)), spin: rng.range(-4, 4), flat: rng.range(0.75, 1) });
          rocks.setColorAt(k, dark.clone().lerp(light, rng.range(0.1, 0.55)));
        }
        group.add(rocks);

        const glow = own(RDC.Mat.glowTexture ? new THREE.SpriteMaterial({ map: RDC.Mat.glowTexture(), color: dust, transparent: true, depthWrite: false, opacity: 0 }) : new THREE.SpriteMaterial());
        const puffs = [];
        for (let k = 0; k < PUFFS; k++) {
          const s = new THREE.Sprite(own(glow.clone()));
          s.visible = false; s.renderOrder = 9;
          group.add(s);
          puffs.push({ s, p: spot(rng.range(-1, 1), rng.range(0.1, 1.9), -rng.range(0.2, 0.7)), up: rng.range(-0.3, 0.5), out: rng.range(0.2, 0.9), at: rng.range(0, 0.9), life: rng.range(0.9, 1.5), size: rng.range(0.8, 1.5) });
        }

        // What floats in the air over there drifts out of the way.
        const pos = new Float32Array(MOTES * 3), geom = own(new THREE.BufferGeometry()), seeds = [];
        geom.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
        for (let k = 0; k < MOTES; k++) seeds.push([rng.next(), rng.range(-0.75, 0.75), rng.range(0.1, 1.9), rng.range(0, 6.3)]);
        const air = own(new THREE.PointsMaterial({ map: RDC.Mat.glowTexture(), color: new THREE.Color(next.spark || (next.spore && next.spore[0]) || next.snow || next.ray).multiplyScalar(1.6), size: 0.085, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }));
        const motes = new THREE.Points(geom, air);
        motes.frustumCulled = false; motes.renderOrder = 9;
        group.add(motes);
        return { at, dir, side, pane, mat, rocks, list, puffs, motes, air, pos, geom, seeds, k: 0, foot: new THREE.Vector3(at.x, floor(at) - 0.05, at.z) };
      });
      this.open(0);
    }

    // Build the cave behind way i, take its picture from the player's place in it, and throw the cave away.
    look(i, o) {
      const cr = this.cr, r = cr.renderer, was = cr.view, v = RDC.CaveBuilder.build(o), cam = new THREE.PerspectiveCamera(66, W / H, 0.05, 80);
      const pic = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: cr.quality === 'high' ? 4 : 0 });
      cr.setView(v);
      if (v.dustMaterial) v.dustMaterial.uniforms.uScale.value = 0.45;
      cam.position.set(0, v.shape.cam.y, v.shape.cam.z + 0.4); cam.rotation.x = -0.05;
      v.update(cr.time);
      r.setRenderTarget(pic); r.render(cr.scene, cam); r.setRenderTarget(null);
      cr.setView(was);
      v.dispose();
      this.trash.push(pic);
      this.ways[i].mat.uniforms.tMap.value = pic.texture; this.ways[i].pane.visible = true;
    }

    open(sec) {
      if (sec > 0 && !this.sec) this.view.critters.scare({ x: 0, y: 1, z: -4 }, true);
      this.sec = sec;
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), size = new THREE.Vector3();
      this.ways.forEach((w, i) => {
        const s = sec - AT[i];
        w.list.forEach((r, k) => {
          // Down, a small bounce, and only pebbles are left beside the way.
          const f = Math.max(0, s - r.wait), hit = Math.sqrt(Math.max(0, r.p.y - r.floor) / FALL), after = Math.max(0, f - hit), go = Math.min(f, hit + 0.12);
          p.copy(r.p).addScaledVector(r.fly, go);
          p.y = after > 0 ? r.floor + 0.12 * Math.max(0, Math.sin(Math.min(Math.PI, after * 10))) : r.p.y - FALL * f * f;
          if (s > -0.35 && !f) p.x += Math.sin(sec * 70 + k * 2) * 0.012;   // it trembles first
          e.set(r.turn.x + r.spin * go, r.turn.y, r.turn.z + r.spin * 0.6 * go);
          const left = r.size * (1 - 0.6 * seg(hit * 0.5, hit + 0.35, f));
          m.compose(p, q.setFromEuler(e), size.set(left, left * r.flat, left));
          w.rocks.setMatrixAt(k, m);
        });
        w.rocks.instanceMatrix.needsUpdate = true;
        for (const u of w.puffs) {
          const a = (s - 0.1 - u.at) / u.life, on = a > 0 && a < 1;
          u.s.visible = on;
          if (!on) continue;
          u.s.position.copy(u.p).addScaledVector(w.dir, -u.out * a); u.s.position.y += u.up * a;
          u.s.scale.setScalar(u.size * (0.5 + a));
          u.s.material.opacity = 0.34 * Math.sin(Math.PI * Math.sqrt(a));
        }
        w.shown = seg(0.15, 1.3, s);
      });
    }

    light(i) { this.lit = i; }
    update(time, dt) {
      this.ways.forEach((w, i) => {
        w.k += ((this.lit === i ? 1.75 : this.lit < 0 ? 1.3 : 1) - w.k) * (1 - Math.exp(-(dt || 0.1) * 7));
        w.mat.uniforms.uK.value = w.shown * w.k * (1 + 0.04 * Math.sin(time * 1.3 + i * 2));
        w.air.opacity = w.shown * 0.85;
        w.motes.visible = w.shown > 0.01;
        if (!w.motes.visible) return;
        w.seeds.forEach(([a, x, y, ph], k) => {
          const u = (time * 0.07 + a) % 1, d = DEPTH - 0.1 - u * 2.1, wide = x * (1 + 0.5 * u) + Math.sin(time * 0.6 + ph) * 0.12;
          w.pos[k * 3] = w.at.x + w.dir.x * d + w.side.x * wide; w.pos[k * 3 + 1] = y * (1 - 0.15 * u) + Math.sin(time * 0.8 + ph * 2) * 0.12; w.pos[k * 3 + 2] = w.at.z + w.dir.z * d + w.side.z * wide;
        });
        w.geom.attributes.position.needsUpdate = true;
      });
    }

    dispose() {
      if (this.cr.view === this.view) this.cr.setView(null);
      this.view.dispose();
      for (const x of this.trash) x.dispose();
      for (const w of this.ways) w.rocks.dispose();
    }
  }

  RDC.Crossroads = Crossroads;
})(typeof window !== 'undefined' ? window : globalThis);
