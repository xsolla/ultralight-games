/* Rogue Dice Caves — builds one cave view from a seed.
 * The same seed, biome and passage set always give the same cave.
 *
 * build({ seed, biome, slots, states, fork, quality }) returns a CaveView. fork is for the treasure cave: {} keeps its front
 * wall free for the three ways, { ways: [biomes] } opens them (see crossroads.js).
 *   group      THREE.Group with everything in the cave
 *   shape      the CaveShape (camera spot, slots, mouths, tunnel paths)
 *   lights     up to 3 point light settings for the renderer
 *   envMaterials materials that want the cave's reflection map
 *   doors      { slot: { total, open(sec), ... } }, see door() in gameStates.js
 *   critters   the small creatures, see critters.js
 *   update(t)  animation
 *   dispose()
 */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smoothstep(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  function build(opts) {
    const t0 = performance.now();
    const biome = RDC.BIOMES[opts.biome] || RDC.BIOMES.crystal;
    const seed = opts.seed >>> 0;
    const theme = RDC.Rng.derive(seed, 'theme').pick(biome.themes);
    const st = opts.states || {}, doors = (st.doors || [st.door]).filter(d => d && d.color && d.color !== 'none');
    const shape = RDC.CaveShape(seed, biome, { slots: opts.slots, doorSlots: doors.map(d => d.slot), fork: opts.fork ? (opts.fork.ways ? 'open' : 'closed') : null });
    shape.buildField();
    const t1 = performance.now();

    const group = new THREE.Group();
    group.name = 'cave-' + seed;
    const ctx = {
      seed, biome, theme, shape, group, quality: opts.quality || 'high',
      disposables: [], updaters: [], glowSources: [], lights: [], envMaterials: [], solids: [],   // solids: { x, z, r } things on the floor that small animals walk around
      rules: RDC.Props.makeRules(shape), landmarkPlaced: null, states: null,
    };

    // Decoration first, so every glow source is known before the rock is lit.
    const lists = RDC.Props.crystals(ctx);
    if (shape.landmark === 'giantCrystal') RDC.Props.giantCrystal(ctx, lists);
    if (biome.decor === 'mushroom') {
      RDC.Flora.mushrooms(ctx);
      if (shape.landmark === 'giantMushroom') RDC.Flora.giantMushroom(ctx);
    }
    RDC.Tunnels.fill(ctx, lists);
    RDC.Props.buildCrystalMeshes(ctx, lists);
    RDC.Flora.buildMushroomMeshes(ctx);
    RDC.Props.stones(ctx);
    RDC.Props.spikes(ctx);
    if (biome.roots) RDC.Flora.roots(ctx);
    if (biome.icicleClusters) RDC.Frozen.icicles(ctx);
    if (biome.lava) RDC.Ember.lavaPool(ctx);
    else if (biome.ice) RDC.Frozen.icePool(ctx);
    else RDC.Props.pool(ctx);
    if (biome.lavaStreams) RDC.Ember.lavaStreams(ctx);
    if (biome.wallVeins) RDC.Ember.wallVeins(ctx);
    if (biome.hotStones) RDC.Ember.hotStones(ctx);
    if (shape.landmark === 'waterfall') { RDC.Props.poolStones(ctx); if (biome.ice) RDC.Frozen.iceFall(ctx); else RDC.Props.waterfall(ctx); }
    if (shape.landmark === 'ruins') RDC.Props.ruins(ctx);
    RDC.Atmosphere.tunnelGlows(ctx);
    RDC.Atmosphere.mist(ctx);
    RDC.Atmosphere.dust(ctx);
    if (biome.spore) RDC.Flora.spores(ctx);
    if (biome.spark) RDC.Ember.sparks(ctx);
    if (biome.snow) RDC.Frozen.snowfall(ctx);
    RDC.Atmosphere.rays(ctx);
    RDC.GameStates.apply(ctx, Object.assign({}, st, { doors }));
    const critters = RDC.Critters.make(ctx);
    // Light of the caves behind the three ways.
    if (opts.fork && opts.fork.ways) shape.fork.forEach((w, i) => ctx.glowSources.push({ p: new THREE.Vector3(w.mouth.x + w.mouthDir.x * 0.7, 1.1, w.mouth.z + w.mouthDir.z * 0.7),
      color: new THREE.Color(RDC.BIOMES[opts.fork.ways[i]].tunnelGlow), intensity: 1.1, radius: 1.5, tunnel: true }));
    const t2 = performance.now();

    const rockMesh = buildRock(ctx);
    group.add(rockMesh);
    const t3 = performance.now();

    // Strongest light sources get the dynamic lights (GDD 13.6: at most 4).
    const lights = ctx.lights.slice().sort((a, b) => b.priority - a.priority).slice(0, 3);

    const view = {
      seed, biome, theme, shape, group, lights, ctx,
      envMaterials: ctx.envMaterials,
      water: ctx.water || null,
      dustMaterial: ctx.dustMaterial || null,
      landmark: ctx.landmarkPlaced || 'none',
      doors: ctx.doors || {},
      stats: {
        fieldMs: Math.round(t1 - t0), propsMs: Math.round(t2 - t1), rockMs: Math.round(t3 - t2),
        totalMs: Math.round(t3 - t0), vertices: rockMesh.geometry.attributes.position.count,
      },
      critters,
      update(t) { for (const u of ctx.updaters) u(t); },
      dispose() {
        for (const d of ctx.disposables) if (d && d.dispose) d.dispose();
        ctx.disposables.length = 0;
      },
    };
    return view;
  }

  // The cave shell: surface nets mesh with baked color, occlusion and glow.
  function buildRock(ctx) {
    const { shape, biome, seed } = ctx;
    const g = shape.grid;
    const mesh = RDC.surfaceNets(shape.field, g.nx, g.ny, g.nz, g.origin, g.h);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    geom.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    geom.computeVertexNormals();

    const pos = geom.attributes.position.array;
    const nor = geom.attributes.normal.array;
    const count = pos.length / 3;

    // Safety: the floor under the camera must face up. If not, flip winding.
    {
      let best = -1, bestD = 1e9;
      for (let i = 0; i < count; i++) {
        const dx = pos[i * 3] - shape.cam.x, dz = pos[i * 3 + 2] - (shape.cam.z - 1.5), dy = pos[i * 3 + 1];
        const d = dx * dx + dz * dz + dy * dy * 4;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0 && nor[best * 3 + 1] < 0) {
        const idx = geom.index.array;
        for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
        geom.computeVertexNormals();
      }
    }

    const r = biome.rock;
    const C = {
      dark: new THREE.Color(r.dark), base: new THREE.Color(r.base), light: new THREE.Color(r.light),
      floor: new THREE.Color(r.floor), sand: new THREE.Color(r.sand), wet: new THREE.Color(r.wet),
      tint: new THREE.Color(ctx.theme.glow),
      moss: r.moss ? new THREE.Color(r.moss) : null,
    };
    const nC = new RDC.Noise3(RDC.hashSeed(seed, 'rockcolor'));
    const colors = new Float32Array(count * 3);
    const glow = new Float32Array(count * 3);
    const col = new THREE.Color(), tmp = new THREE.Color();
    const sources = ctx.glowSources;
    const blasted = shape.slots.filter(s => s.kind === 'blasted').map(s => s.mouth);
    const pool = shape.pool;
    const AO_D = [0.25, 0.6, 1.25], AO_W = [0.5, 0.32, 0.18];

    for (let i = 0; i < count; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2];

      // Ambient occlusion: how open is the air in front of this point?
      let occ = 0;
      for (let k = 0; k < 3; k++) {
        const d = AO_D[k];
        const open = -shape.sample(x + nx * d, y + ny * d, z + nz * d);
        occ += clamp((d - open) / d, 0, 1) * AO_W[k];
      }
      const ao = clamp(1 - 0.85 * occ, 0.22, 1);

      // Layered rock with mineral veins.
      const strata = nC.noise(x * 0.18, y * 1.4 + nC.noise(x * 0.3, z * 0.3, 3.3) * 1.3, z * 0.18);
      const mineral = nC.noise(x * 1.6 + 11, y * 1.6, z * 1.6);
      col.copy(C.dark).lerp(C.base, clamp(0.55 + 0.5 * strata, 0, 1));
      col.lerp(C.light, smoothstep(0.25, 0.75, mineral) * 0.38);
      // Floor: sandier and flatter in color.
      const floorF = smoothstep(0.45, 0.85, ny) * (1 - smoothstep(0.5, 1.3, y));
      if (floorF > 0) {
        tmp.copy(C.floor).lerp(C.sand, clamp(0.5 + 0.6 * nC.noise(x * 0.7, 5.5, z * 0.7), 0, 1));
        col.lerp(tmp, floorF * 0.85);
      }
      // Moss on surfaces that face up, in soft patches.
      if (C.moss) {
        const patch = smoothstep(-0.1, 0.45, nC.noise(x * 0.45 + 7, y * 0.6, z * 0.45));
        const mossF = patch * smoothstep(-0.15, 0.55, ny) * r.mossAmount * (1 - smoothstep(2.5, 4.5, y) * 0.6);
        col.lerp(C.moss, clamp(mossF, 0, 0.85));
      }
      // Wet rim around the pool.
      if (pool) {
        const dp = Math.hypot(x - pool.x, z - pool.z);
        if (dp < pool.r + 0.5) col.lerp(C.wet, 0.6 * (1 - smoothstep(pool.r - 0.2, pool.r + 0.5, dp)));
      }
      // Soot around blasted openings.
      for (const m of blasted) {
        const dm = Math.hypot(x - m.x, y - m.y, z - m.z);
        if (dm < 2.4) col.lerp(C.wet, 0.75 * (1 - dm / 2.4) * (0.6 + 0.4 * nC.noise(x * 3, y * 3, z * 3)));
      }
      // Tunnels fade into darkness.
      const dark = smoothstep(0.0, 2.4, shape.chamberDist(x, y, z));
      col.multiplyScalar((1 - 0.88 * dark) * ao);
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;

      // Light thrown on the rock by crystals and other glowing things.
      let gr = 0, gg = 0, gb = 0;
      for (let k = 0; k < sources.length; k++) {
        const s = sources[k];
        const dx = s.p.x - x, dy = s.p.y - y, dz = s.p.z - z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4;
        const ndl = Math.max(0, (dx * nx + dy * ny + dz * nz) / d) * 0.85 + 0.15;
        const q = d / s.radius;
        let a = s.intensity * ndl / (1 + q * q * q);
        a *= s.deep ? 1 : s.tunnel ? 0.5 : 1 - 0.85 * dark;
        gr += s.color.r * a; gg += s.color.g * a; gb += s.color.b * a;
      }
      const gk = 0.13 * Math.sqrt(ao) * (biome.rockGlow || 1);
      // A whisper of the cave's main color everywhere, so shadows are never dead black.
      const amb = biome.rockAmbient ? biome.rockAmbient * (1 - 0.6 * dark) : 0.012 * (1 - dark);
      glow[i * 3] = gr * gk + C.tint.r * amb;
      glow[i * 3 + 1] = gg * gk + C.tint.g * amb;
      glow[i * 3 + 2] = gb * gk + C.tint.b * amb;
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aGlow', new THREE.BufferAttribute(glow, 3));
    geom.computeBoundingSphere();

    const mat = RDC.Mat.rock({ vertexColors: true, glow: true, roughness: biome.rockRoughness || 0.88, bumpScale: 0.07, bumpFreq: 2.0,
      tint: 0.35, heat: biome.rockRim, glitter: biome.glitter });
    ctx.disposables.push(geom, mat);
    const m = new THREE.Mesh(geom, mat);
    m.name = 'rock';
    return m;
  }

  RDC.CaveBuilder = { build };
})(typeof window !== 'undefined' ? window : globalThis);
