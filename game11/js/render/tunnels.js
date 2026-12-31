/* Rogue Dice Caves — what can be seen inside the open passages (GDD 10.2): crystals, mushrooms, lava cracks or
 * ice along the tunnel walls, the light they throw on the rock, and slow mist. The middle of the tunnel stays
 * free: the camera flies through it, and the eyes of waiting monsters show there.
 * fill() runs before the crystal and mushroom meshes are built and adds to their lists. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const V = (o) => new THREE.Vector3(o.x, o.y, o.z), UP = new THREE.Vector3(0, 1, 0);

  // The middle line of a tunnel from its mouth on: at(d) is the point d metres in, dir(d) the way it runs there.
  function line(s) {
    const pts = [V(s.mouth)], out = new THREE.Vector3(s.mouthDir.x, 0, s.mouthDir.z);
    for (const p of s.fullPath) if (V(p).sub(pts[0]).dot(out) > 0.3) pts.push(V(p));
    const at = (d) => {
      for (let i = 1; i < pts.length; i++) { const l = pts[i].distanceTo(pts[i - 1]); if (d <= l || i === pts.length - 1) return pts[i - 1].clone().lerp(pts[i], Math.min(1, d / l)); d -= l; }
      return pts[0].clone();
    };
    return { at, dir: (d) => at(d + 0.3).sub(at(Math.max(0, d - 0.3))).normalize() };
  }

  function fill(ctx, crystals) {
    const { shape, biome, theme } = ctx, kind = biome.decor || 'crystal', lights = ctx.lights.length, solids = ctx.solids.length;
    const veins = { pos: [], uv: [], idx: [] }, ice = [];
    if (kind === 'mushroom' && !ctx.flora) ctx.flora = RDC.Flora.lists();
    for (const s of shape.slots) {
      if (!s.open) continue;
      const rng = RDC.Rng.derive(ctx.seed, 'tunnel' + s.index), l = line(s);
      let side = rng.sign();
      for (let d = 0.45; d < 5.8; d += rng.range(0.4, 0.65) * (ctx.quality === 'low' ? 1.6 : 1), side = -side) {
        const c = l.at(d), dir = l.dir(d), across = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(side), pick = rng.next(), size = rng.range(0.3, 0.6), up = rng.range(-0.75, 0.35), n = rng.int(3, 6), seed = rng.next();
        const hit = (a) => { const h = shape.raycast(c, across.clone().multiplyScalar(Math.cos(a)).addScaledVector(UP, Math.sin(a)), 2.6); return h && { p: V(h.point), n: V(h.normal) }; };
        const h = hit(up);
        if (!h) continue;
        const hex = pick < 0.7 ? theme.crystal[0] : pick < 0.88 ? theme.crystal[1] : theme.accent, color = new THREE.Color(hex), own = new RDC.Rng(1 + Math.floor(seed * 1e9));
        // The mouth stays dark, so a way out is easy to see; the walls behind it are lit, and the far end is lost in the dark again.
        const glow = 0.12 + 1.5 * Math.exp(-(((d - 2.3) / 1.0) ** 2));
        let where = h.p.clone().addScaledVector(h.n, 0.3);
        if (kind === 'mushroom') {
          const colors = RDC.Flora.palette(ctx, own, pick);
          for (let i = 0; i < Math.ceil(n / 2); i++) {   // each of them has many faces
            const g = hit(up + own.range(-0.45, 0.45));
            if (!g) continue;
            const t = size * own.range(0.45, 1);
            g.p.addScaledVector(dir, own.range(-0.2, 0.2));
            if (g.n.y > 0.6) RDC.Flora.addMushroom(ctx.flora, own, g.p.addScaledVector(UP, -0.03), t, t * 0.5, colors, 0.25);
            else RDC.Flora.addWallMushroom(ctx.flora, own, g.p, g.n, t, t * 0.5, colors);
          }
          color.copy(colors.glow);
        } else if (kind === 'ember' && pick > 0.25) {
          // A crack that runs down the wall.
          const run = [];
          let a = own.range(0.7, 1.15), z = own.range(-0.15, 0.15);
          for (const end = own.range(-0.7, -0.2); a > end; a -= 0.09) {
            z += own.range(-0.07, 0.07);
            const o = shape.raycast(c.clone().addScaledVector(dir, z), across.clone().multiplyScalar(Math.cos(a)).addScaledVector(UP, Math.sin(a)), 2.6);
            if (o) run.push({ p: V(o.point).addScaledVector(V(o.normal), 0.015), n: V(o.normal) });
          }
          if (run.length > 3) RDC.Ember.addVeinRibbon(veins, run, own.range(0.09, 0.16));
          color.set(biome.lava.mid);
          where = (hit(0.1) || h).p.lerp(c, 0.25);
        } else {
          RDC.Props.addCluster(ctx, crystals, own, h.p, h.n, size, n, hex, { lean: 0.15 });
          ctx.glowSources.pop();
          if (kind === 'frozen') for (let i = 0; i < 4; i++) {
            const g = hit(own.range(0.9, 1.5));
            if (!g || g.n.y > -0.35) continue;
            const len = own.range(0.15, 0.5);
            ice.push({ p: g.p.addScaledVector(dir, own.range(-0.25, 0.25)).addScaledVector(UP, 0.05), q: new THREE.Quaternion().setFromAxisAngle(UP, own.range(0, 6.28)), s: new THREE.Vector3(len * 0.08 + 0.02, len, len * 0.08 + 0.02),
              c: new THREE.Color(0xffffff).lerp(color, 0.45) });
          }
        }
        ctx.glowSources.push({ p: where, color, intensity: glow * (biome.tunnelLight || 1), radius: 0.85, deep: true });
      }
      mist(ctx, l, rng);
    }
    if (veins.pos.length) RDC.Ember.veinMesh(ctx, veins);
    if (ice.length) RDC.Frozen.instancedIce(ctx, RDC.Frozen.icicleGeometry(RDC.hashSeed(ctx.seed, 'tunnelice')), RDC.Frozen.iceMaterial(biome), ice, 3);
    ctx.lights.length = lights;   // the few moving lights belong to the cave itself
    ctx.solids.length = solids;
  }

  // Slow mist, lit from deeper inside: a few veils across the tunnel. They fade when the camera flies through.
  function mist(ctx, l, rng) {
    const { biome } = ctx, depths = ctx.quality === 'low' ? [2.6] : [1.5, 2.9, 4.4];
    const geom = new THREE.PlaneGeometry(2.7, 3.3);
    ctx.disposables.push(geom);
    depths.forEach((d) => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: RDC.Mat.shared.uTime, uNoise: { value: RDC.Mat.noiseTexture() }, uColor: { value: new THREE.Color(biome.tunnelGlow) }, uSeed: { value: rng.range(0, 50) }, uK: { value: 0.055 } },
        vertexShader: 'varying vec2 vUv; varying float vD; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
        fragmentShader: `
          uniform float uTime; uniform sampler2D uNoise; uniform vec3 uColor; uniform float uSeed; uniform float uK; varying vec2 vUv; varying float vD;
          void main(){
            vec2 q = (vUv - 0.5) * 2.0;
            float t = uTime + uSeed;
            float n = texture2D(uNoise, vUv * 0.55 + vec2(t * 0.014, -t * 0.009) + uSeed).r * 0.6 + texture2D(uNoise, vUv * 1.1 - vec2(t * 0.011, t * 0.006)).r * 0.5;
            // Thicker near the floor.
            float a = smoothstep(0.3, 0.9, n + 0.12 - 0.22 * vUv.y) * (1.0 - smoothstep(0.35, 0.95, length(q)));
            gl_FragColor = vec4(uColor, a * uK * smoothstep(0.4, 1.8, vD));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
      const veil = new THREE.Mesh(geom, mat), p = l.at(d);
      veil.position.copy(p).setY(p.y + 0.05);
      veil.lookAt(p.clone().sub(l.dir(d)).setY(veil.position.y));
      veil.renderOrder = 8;
      ctx.group.add(veil);
      ctx.disposables.push(mat);
    });
  }

  RDC.Tunnels = { fill, line };
})(typeof window !== 'undefined' ? window : globalThis);
