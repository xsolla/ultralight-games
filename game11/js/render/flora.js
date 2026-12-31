/* Rogue Dice Caves — living decoration for the Mushroom Grottoes (GDD 10.3):
 * glowing mushrooms on the floor, shelf fungi on the walls, hanging roots with
 * glowing tips, floating spores and the giant mushroom landmark.
 * Same rules as props.js: everything comes from the cave seed and keeps the
 * stage, the camera spot and the lines of sight to the passages clear. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  const UP = new THREE.Vector3(0, 1, 0);
  const _m = new THREE.Matrix4();

  function vec(o) { return new THREE.Vector3(o.x, o.y, o.z); }

  function instanced(ctx, geom, mat, items, renderOrder) {
    if (!items.length) { geom.dispose(); return null; }
    const mesh = new THREE.InstancedMesh(geom, mat, items.length);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      _m.compose(it.p, it.q, it.s);
      mesh.setMatrixAt(i, _m);
      if (it.c) mesh.setColorAt(i, it.c);
    }
    mesh.frustumCulled = false;
    if (renderOrder !== undefined) mesh.renderOrder = renderOrder;
    ctx.group.add(mesh);
    ctx.disposables.push(geom);
    return mesh;
  }

  // ---------------------------------------------------------------------------
  // Geometry

  // Stem: unit height, base radius about 0.16, slightly bent toward +x.
  const BEND = 0.12;
  function stemGeometry() {
    const prof = [[0.0, -0.05], [0.17, -0.05], [0.15, 0.04], [0.11, 0.18], [0.09, 0.5], [0.085, 0.85], [0.1, 0.98], [0.0, 1.0]];
    const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + BEND * y * y); }
    g.computeVertexNormals();
    return g;
  }

  // Cap: unit radius dome with a lip that curls under.
  function capGeometry(seed) {
    const n = new RDC.Noise3(seed);
    const prof = [[0.0, 0.56], [0.3, 0.53], [0.58, 0.44], [0.8, 0.3], [0.95, 0.13], [1.0, 0.03], [0.96, -0.03], [0.86, -0.02]];
    const g = new THREE.LatheGeometry(prof.reverse().map(([r, y]) => new THREE.Vector2(r, y)), 20);   // from the lip up, or the cap is inside out
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.07 * n.noise(x * 2.2, y * 2.2, z * 2.2);
      p.setXYZ(i, x * k, y + 0.03 * n.noise(x * 3, 0.5, z * 3), z * k);
    }
    g.computeVertexNormals();
    return g;
  }

  // Gills: a shallow cone under the cap, facing down.
  function gillGeometry() {
    const g = new THREE.ConeGeometry(0.9, 0.2, 24, 1, true);
    g.translate(0, 0.08, 0);
    g.rotateX(Math.PI);
    g.translate(0, 0.1, 0);
    return g;
  }

  // Radial gill lines, drawn once on a canvas.
  let gillTex = null;
  function gillTexture() {
    if (gillTex) return gillTex;
    const S = 128, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 64; i++) {
      const x = (i / 64) * S;
      const grd = g.createLinearGradient(0, 0, 0, S);
      grd.addColorStop(0, 'rgba(255,255,255,0.15)');
      grd.addColorStop(0.6, 'rgba(255,255,255,0.9)');
      grd.addColorStop(1, 'rgba(255,255,255,0.3)');
      g.fillStyle = grd;
      g.fillRect(x, 0, i % 2 ? 0.8 : 1.4, S);
    }
    gillTex = new THREE.CanvasTexture(c);
    gillTex.wrapS = THREE.RepeatWrapping;
    gillTex.colorSpace = THREE.SRGBColorSpace;
    return gillTex;
  }

  // Tapered tube along a list of points (used for roots).
  function addTube(buf, pts, r0, r1, sides) {
    const base = buf.pos.length / 3;
    const n = pts.length;
    const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      t.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      a.crossVectors(t, Math.abs(t.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0)).normalize();
      b.crossVectors(t, a).normalize();
      const r = r0 + (r1 - r0) * (i / (n - 1));
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2;
        const nx = a.x * Math.cos(ang) + b.x * Math.sin(ang);
        const ny = a.y * Math.cos(ang) + b.y * Math.sin(ang);
        const nz = a.z * Math.cos(ang) + b.z * Math.sin(ang);
        buf.pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
        buf.nor.push(nx, ny, nz);
      }
      if (i < n - 1) {
        for (let k = 0; k < sides; k++) {
          const q0 = base + i * sides + k, q1 = base + i * sides + (k + 1) % sides;
          buf.idx.push(q0, q0 + sides, q1, q1, q0 + sides, q1 + sides);
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Materials

  // Cap: dark velvet top with glowing spots and a glowing rim.
  function capMaterial() {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = RDC.Mat.shared.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLoc;\nvarying float vPhase;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position;\n' +
          '#ifdef USE_INSTANCING\nvPhase = dot(instanceMatrix[3].xyz, vec3(1.3, 2.1, 0.7));\n#else\nvPhase = 0.0;\n#endif');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n#define RDC_OCT 1\nvarying vec3 vLoc;\nvarying float vPhase;\nuniform float uTime;\n' + RDC.Mat.glsl.NOISE_GLSL)
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 rdcBase = diffuseColor.rgb;\ndiffuseColor.rgb *= 0.32;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          'float rdcSpot = smoothstep(0.66, 0.74, rdcNoise(vLoc * 7.0 + vPhase));\n' +
          'float rdcTop = smoothstep(0.05, 0.35, vLoc.y);\n' +
          'float rdcLip = 1.0 - smoothstep(0.0, 0.14, vLoc.y);\n' +
          'float rdcPulse = 0.75 + 0.25 * sin(uTime * 1.1 + vPhase);\n' +
          'totalEmissiveRadiance += rdcBase * (0.12 + rdcSpot * rdcTop * 1.3 + rdcLip * 0.9) * rdcPulse;');
    };
    m.customProgramCacheKey = () => 'rdc-mushroom-cap';
    return m;
  }

  function gillMaterial() {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, map: gillTexture(), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = RDC.Mat.shared.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vPhase;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' +
          '#ifdef USE_INSTANCING\nvPhase = dot(instanceMatrix[3].xyz, vec3(1.3, 2.1, 0.7));\n#else\nvPhase = 0.0;\n#endif');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vPhase;\nuniform float uTime;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.6 * (0.75 + 0.25 * sin(uTime * 1.1 + vPhase));');
    };
    m.customProgramCacheKey = () => 'rdc-mushroom-gill';
    return m;
  }

  // ---------------------------------------------------------------------------
  // Mushrooms

  function lists() { return { stem: [], cap: [], gill: [] }; }

  // One mushroom standing on the floor at `base`.
  function addMushroom(L, rng, base, height, capR, colors, tilt) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      rng.range(-tilt, tilt), rng.range(0, Math.PI * 2), rng.range(-tilt, tilt)));
    const top = new THREE.Vector3(BEND * capR, height, 0).applyQuaternion(q).add(base);
    const capQ = q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -rng.range(0.05, 0.25))));
    const flat = rng.range(0.75, 1.15);
    L.stem.push({ p: base.clone(), q, s: new THREE.Vector3(capR * rng.range(0.85, 1.2), height, capR * rng.range(0.85, 1.2)), c: colors.stem.clone() });
    L.cap.push({ p: top.clone(), q: capQ, s: new THREE.Vector3(capR, capR * flat, capR), c: colors.cap.clone() });
    L.gill.push({ p: top.clone(), q: capQ, s: new THREE.Vector3(capR, capR, capR), c: colors.gill.clone() });
  }

  // Small mushroom growing out of a wall and curving up toward the light.
  function addWallMushroom(L, rng, at, normal, height, capR, colors) {
    const dir = vec(normal).lerp(UP, rng.range(0.45, 0.7)).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir)
      .multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng.range(0, 6.28)));
    const base = vec(at).addScaledVector(vec(normal), -0.03);
    const top = new THREE.Vector3(BEND * capR, height, 0).applyQuaternion(q).add(base);
    // The cap turns back toward level so it reads as a mushroom, not a disc.
    const capQ = new THREE.Quaternion().slerpQuaternions(q, new THREE.Quaternion().setFromAxisAngle(UP, rng.range(0, 6.28)), 0.6);
    L.stem.push({ p: base, q, s: new THREE.Vector3(capR, height, capR), c: colors.stem.clone() });
    L.cap.push({ p: top.clone(), q: capQ, s: new THREE.Vector3(capR, capR * rng.range(0.8, 1.1), capR), c: colors.cap.clone() });
    L.gill.push({ p: top.clone(), q: capQ, s: new THREE.Vector3(capR, capR, capR), c: colors.gill.clone() });
  }

  // Bracket fungus growing flat out of a wall (kept for later biomes).
  function addShelf(L, rng, at, normal, capR, colors) {
    const out = vec(normal).setY(0).normalize();
    // Half of the shelf sits inside the rock, so it reads as growing from it.
    const p = vec(at).addScaledVector(out, capR * 0.05);
    // Tip the outer edge slightly down, like a real bracket fungus.
    const tiltAxis = new THREE.Vector3().crossVectors(UP, out).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(tiltAxis, rng.range(0.08, 0.22))
      .multiply(new THREE.Quaternion().setFromAxisAngle(UP, rng.range(0, 6.28)));
    L.cap.push({ p: p.clone(), q, s: new THREE.Vector3(capR * 1.1, capR * 0.55, capR * 1.1), c: colors.cap.clone() });
    L.gill.push({ p: p.clone().add(new THREE.Vector3(0, -0.015, 0)), q, s: new THREE.Vector3(capR, capR * 0.6, capR), c: colors.gill.clone() });
  }

  function palette(ctx, rng, pick) {
    const t = ctx.theme;
    const capHex = pick < 0.65 ? t.crystal[0] : pick < 0.88 ? t.crystal[1] : t.accent;
    const cap = new THREE.Color(capHex);
    const hsl = {}; cap.getHSL(hsl);
    cap.setHSL(hsl.h + rng.range(-0.03, 0.03), hsl.s, hsl.l * rng.range(0.85, 1.1));
    return {
      cap,
      gill: new THREE.Color(t.crystal[2]).lerp(cap, 0.35),
      stem: new THREE.Color(ctx.biome.stem).lerp(cap, 0.12),
      glow: cap.clone(),
    };
  }

  function glowAt(ctx, p, color, strength, size) {
    ctx.glowSources.push({ p: p.clone(), color: color.clone(), intensity: strength, radius: 1.2 + size });
    ctx.lights.push({ p: p.clone(), color: color.clone(), intensity: 4 + 11 * strength, distance: 6 + size * 2.5, priority: strength });
  }

  function mushrooms(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'mushrooms');
    const L = ctx.flora || (ctx.flora = lists());
    const density = rng.range(0.7, 1.3);

    // Clusters on the floor near the walls.
    const target = Math.round(rng.int(biome.mushroomClusters[0], biome.mushroomClusters[1]) * density);
    let placed = 0;
    for (let attempt = 0; attempt < 80 && placed < target; attempt++) {
      // Two of every three tries land inside the narrow portrait view ahead,
      // so the mushrooms are actually seen; the rest go anywhere near a wall.
      const front = attempt % 3 !== 2;
      let pt;
      if (front) {
        const d = rng.range(2.4, shape.cam.z + shape.D * 0.95);
        pt = { x: shape.cam.x + rng.range(-1, 1) * (0.4 * d + 0.3), z: shape.cam.z - d, u: 1 };
      } else {
        pt = rules.chamberPoint(rng);
      }
      const count = rng.int(3, 9), big = rng.range(0.45, 1.15), pick = rng.next(), sub = RDC.hashSeed(ctx.seed, 'mc', attempt);
      if (pt.u < 0.5) continue;
      if (rules.inStage(pt.x, pt.z) || rules.inCorridor(pt.x, pt.z, 1.0) || rules.nearMouth(pt.x, pt.z, 1.4)) continue;
      if (rules.nearCamera(pt.x, pt.z, 1.5) || rules.inPool(pt.x, pt.z, 0.3)) continue;
      const fy = shape.floorAt(pt.x, pt.z);
      if (fy === null) continue;
      const crng = new RDC.Rng(sub);
      const colors = palette(ctx, crng, pick);
      for (let i = 0; i < count; i++) {
        const h = i === 0 ? big : big * crng.range(0.25, 0.75);
        const r = h * crng.range(0.38, 0.55);
        const a = crng.range(0, 6.28), d = i === 0 ? 0 : crng.range(0.15, 0.55) * (0.5 + big);
        const x = pt.x + Math.cos(a) * d, z = pt.z + Math.sin(a) * d;
        if (i > 0 && (rules.inStage(x, z) || rules.nearCamera(x, z, 1.3))) continue;
        const y = shape.floorAt(x, z);
        if (y === null) continue;
        addMushroom(L, crng, new THREE.Vector3(x, y - 0.03, z), h, r, colors, 0.22);
      }
      glowAt(ctx, new THREE.Vector3(pt.x, fy + big * 0.8, pt.z), colors.glow, 0.35 + big * count * 0.07, big);
      placed++;
    }

    // Shelf fungi on the lower walls.
    const O = new THREE.Vector3(0, 1.4, -0.2 * shape.D);
    const mouthDirs = shape.mouths.map(s => new THREE.Vector3(s.mouth.x - O.x, s.mouth.y - O.y, s.mouth.z - O.z).normalize());
    const shelves = rng.int(biome.shelfClusters[0], biome.shelfClusters[1]);
    let made = 0;
    for (let attempt = 0; attempt < 40 && made < shelves; attempt++) {
      const yaw = rng.range(0, Math.PI * 2), pitch = rng.range(-0.25, 0.45), count = rng.int(2, 5);
      const size = rng.range(0.18, 0.4), pick = rng.next(), sub = RDC.hashSeed(ctx.seed, 'sh', attempt);
      const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      let bad = false;
      for (const md of mouthDirs) if (dir.angleTo(md) < 0.45) bad = true;
      if (bad) continue;
      const hit = shape.raycast(O, dir, 20);
      if (!hit || Math.abs(hit.normal.y) > 0.45) continue;
      const p = hit.point;
      if (p.y > 3.2 || shape.chamberDist(p.x, p.y, p.z) > 0.9 || rules.nearMouth(p.x, p.z, 1.4) || rules.nearCamera(p.x, p.z, 1.6)) continue;
      const crng = new RDC.Rng(sub);
      const colors = palette(ctx, crng, pick);
      const nrm = vec(hit.normal);
      const side = new THREE.Vector3(-nrm.z, 0, nrm.x).normalize();
      for (let i = 0; i < count; i++) {
        const at = vec(p).addScaledVector(side, crng.range(-0.3, 0.3)).add(new THREE.Vector3(0, i * size * 0.7 - 0.2, 0));
        const h = shape.raycast(vec(at).addScaledVector(nrm, 0.6), nrm.clone().negate(), 1.5);
        if (!h) continue;
        const hh = size * crng.range(0.6, 1.3);
        addWallMushroom(L, crng, h.point, h.normal, hh, hh * crng.range(0.4, 0.55), colors);
      }
      glowAt(ctx, vec(p).addScaledVector(nrm, 0.35), colors.glow, 0.3 + count * size * 0.25, size);
      made++;
    }
  }

  function giantMushroom(ctx) {
    const { shape, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'giantmush');
    const L = ctx.flora || (ctx.flora = lists());
    const O = new THREE.Vector3(0, 0.8, -0.15 * shape.D);
    const mouthDirs = shape.mouths.map(s => new THREE.Vector3(s.mouth.x - O.x, s.mouth.y - O.y, s.mouth.z - O.z).normalize());
    for (let attempt = 0; attempt < 30; attempt++) {
      const side = rng.sign(), yaw = side * rng.range(0.5, 0.85), h = rng.range(2.3, 3.3), pick = rng.next();
      const dir = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
      let bad = false;
      for (const md of mouthDirs) if (dir.angleTo(md) < 0.55) bad = true;
      if (bad) continue;
      const hit = shape.raycast(O, dir, 20);
      if (!hit) continue;
      // Stand a little away from the wall so the cap has room.
      const x = hit.point.x * 0.72, z = hit.point.z * 0.85;
      if (rules.inStage(x, z) || rules.nearMouth(x, z, 2.0) || rules.inPool(x, z, 0.8) || rules.nearCamera(x, z, 2.2)) continue;
      const fy = shape.floorAt(x, z);
      if (fy === null) continue;
      const up = shape.raycast({ x, y: fy + 0.5, z }, { x: 0, y: 1, z: 0 }, 10);
      const ceil = up ? up.point.y : fy + 6;
      const capR = h * 0.5;
      const height = Math.min(h, ceil - fy - capR * 0.6 - 0.25);
      if (height < 1.4) continue;
      const colors = palette(ctx, rng, pick);
      addMushroom(L, rng, new THREE.Vector3(x, fy - 0.05, z), height, capR, colors, 0.08);
      // A ring of small ones at its foot.
      for (let i = 0; i < 7; i++) {
        const a = rng.range(0, 6.28), d = rng.range(0.5, 1.2);
        const xx = x + Math.cos(a) * d, zz = z + Math.sin(a) * d;
        if (rules.inStage(xx, zz)) continue;
        const yy = shape.floorAt(xx, zz);
        if (yy === null) continue;
        const sh = rng.range(0.15, 0.45);
        addMushroom(L, rng, new THREE.Vector3(xx, yy - 0.03, zz), sh, sh * 0.5, colors, 0.25);
      }
      glowAt(ctx, new THREE.Vector3(x, fy + height * 0.85, z), colors.glow, 1.6, 2.0);
      ctx.lights[ctx.lights.length - 1].priority += 3;
      ctx.landmarkPlaced = 'giantMushroom';
      return;
    }
  }

  function buildMushroomMeshes(ctx) {
    const L = ctx.flora;
    if (!L) return;
    const stemMat = RDC.Mat.rock({ roughness: 0.75, bumpScale: 0.012, bumpFreq: 9, tint: 0.2 });
    const capMat = capMaterial(), gillMat = gillMaterial();
    ctx.disposables.push(stemMat, capMat, gillMat);
    instanced(ctx, stemGeometry(), stemMat, L.stem);
    instanced(ctx, capGeometry(RDC.hashSeed(ctx.seed, 'capgeo')), capMat, L.cap);
    instanced(ctx, gillGeometry(), gillMat, L.gill, 3);
  }

  // ---------------------------------------------------------------------------
  // Roots hanging from the ceiling, with small glowing tips.

  function roots(ctx) {
    const { shape, biome, rules } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'roots');
    const buf = { pos: [], nor: [], idx: [] };
    const tips = [];
    const tipColor = new THREE.Color(ctx.theme.crystal[0]).lerp(new THREE.Color(ctx.theme.crystal[2]), 0.4);
    const want = rng.int(biome.roots[0], biome.roots[1]);
    let made = 0;
    for (let attempt = 0; attempt < 120 && made < want; attempt++) {
      const pt = rules.chamberPoint(rng);
      const len = rng.range(0.6, 2.2), r0 = rng.range(0.025, 0.055), strands = rng.int(1, 3), seed = rng.next() * 100;
      if (rules.nearMouth(pt.x, pt.z, 1.2) || rules.nearCamera(pt.x, pt.z, 0.6)) continue;
      const hit = shape.raycast({ x: pt.x, y: 1.6, z: pt.z }, { x: 0, y: 1, z: 0 }, 9);
      if (!hit || hit.normal.y > -0.3) continue;
      // Long roots only near the walls; over the middle they stay above the flight path.
      const maxLen = pt.u > 0.7 ? hit.point.y - 0.8 : hit.point.y - 2.6;
      const L = Math.min(len, maxLen);
      if (L < 0.35) continue;
      for (let s = 0; s < strands; s++) {
        const pts = [];
        const sx = pt.x + (s ? rng.range(-0.15, 0.15) : 0), sz = pt.z + (s ? rng.range(-0.15, 0.15) : 0);
        const ls = L * (s ? rng.range(0.5, 0.9) : 1);
        const N = 10;
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const w = Math.sin(t * 4.0 + seed + s) * 0.12 * t + Math.sin(t * 9 + seed * 2) * 0.03;
          pts.push(new THREE.Vector3(sx + w, hit.point.y + 0.15 - ls * t, sz + Math.cos(t * 3.3 + seed + s) * 0.1 * t));
        }
        addTube(buf, pts, r0 * (s ? 0.7 : 1), 0.006, 6);
        const end = pts[pts.length - 1];
        tips.push({ p: end.clone(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1.4, 1).multiplyScalar(rng.range(0.012, 0.024)), c: tipColor.clone() });
      }
      made++;
    }
    if (!buf.pos.length) return;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(buf.nor, 3));
    geom.setIndex(buf.idx);
    const mat = RDC.Mat.rock({ color: biome.rootColor, roughness: 0.8, bumpScale: 0.01, bumpFreq: 12, tint: 0.3 });
    ctx.disposables.push(geom, mat);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.frustumCulled = false;
    ctx.group.add(mesh);
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    ctx.disposables.push(tipMat);
    instanced(ctx, new THREE.SphereGeometry(1, 8, 6), tipMat, tips.map(t => Object.assign(t, { c: t.c.multiplyScalar(1.4) })));
  }

  // ---------------------------------------------------------------------------
  // Spores: bigger, softer and slower than dust; they rise and fade.

  function spores(ctx) {
    const { shape, biome } = ctx;
    const rng = RDC.Rng.derive(ctx.seed, 'spores');
    const count = ctx.quality === 'low' ? 60 : ctx.quality === 'medium' ? 120 : 200;
    const pos = new Float32Array(count * 3), seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rng.range(-shape.W, shape.W) * 0.85;
      pos[i * 3 + 1] = rng.range(0, 1);
      pos[i * 3 + 2] = rng.range(-shape.D, shape.DB) * 0.85;
      seeds[i] = rng.next();
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uColorA: { value: new THREE.Color(biome.spore[0]) },
        uColorB: { value: new THREE.Color(biome.spore[1]) },
        uHeight: { value: Math.min(shape.H * 0.85, 4.5) },
        uScale: { value: (window.devicePixelRatio || 1) * window.innerHeight / 900 },
      }]),
      vertexShader: `
        attribute float aSeed;
        uniform float uTime; uniform float uHeight; uniform float uScale;
        varying float vAlpha; varying float vMix;
        #include <fog_pars_vertex>
        void main() {
          vec3 p = position;
          float life = fract(p.y + uTime * (0.012 + aSeed * 0.018));
          p.y = 0.1 + life * uHeight;
          p.x += sin(uTime * 0.3 + aSeed * 30.0) * 0.35 + sin(life * 9.0 + aSeed * 7.0) * 0.12;
          p.z += cos(uTime * 0.25 + aSeed * 21.0) * 0.35;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = uScale * (3.0 + aSeed * 5.0) * (6.0 / -mvPosition.z);
          vAlpha = smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.7, 1.0, life)) * (0.6 + 0.4 * sin(uTime * 2.0 + aSeed * 50.0));
          vMix = aSeed;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform vec3 uColorA; uniform vec3 uColorB;
        varying float vAlpha; varying float vMix;
        #include <fog_pars_fragment>
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          vec3 c = mix(uColorA, uColorB, vMix) * (1.2 + a);
          gl_FragColor = vec4(c, a * a * vAlpha * 0.85);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
    });
    mat.uniforms.uTime = RDC.Mat.shared.uTime;
    const pts = new THREE.Points(geom, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 6;
    ctx.group.add(pts);
    ctx.disposables.push(geom, mat);
  }

  RDC.Flora = { lists, palette, addMushroom, addWallMushroom, mushrooms, giantMushroom, buildMushroomMeshes, roots, spores };
})(typeof window !== 'undefined' ? window : globalThis);
