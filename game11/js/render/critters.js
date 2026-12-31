/* Rogue Dice Caves — small creatures that live in the caves (GDD 10.2): moths round the crystals, fireflies and snails
 * among the mushrooms, salamanders by the lava, ice butterflies in the snow. They only decorate: nothing can touch them.
 *
 *   const c = RDC.Critters.make(ctx)     called by the cave builder; the cave's update(t) moves them
 *   c.scare(from, hold)   they flee from a point; hold: they stay away until calm()
 *   c.calm()              they may come back, one after another
 *   c.like(other)         the same cave was built again: go on where they were there */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const V3 = THREE.Vector3, UP = new V3(0, 1, 0), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const AWAY = [7, 13];   // seconds until one dares to come back
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3(), _x = new V3(), _y = new V3(), _z = new V3(), _g = new V3();

  // Something that looks along `ahead` and stands on `up`.
  function pose(q, ahead, up) {
    _z.copy(ahead); _x.crossVectors(up, _z);
    if (_x.lengthSq() < 1e-5) _x.set(1, 0, 0);
    _x.normalize(); _y.crossVectors(_z.normalize(), _x).normalize();
    return q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  }

  // --- Places ---------------------------------------------------------------

  // A point in the air of the part of the cave that a phone shows too, clear of where monsters stand.
  function airSpot(ctx, rng, low, high) {
    const { shape, rules } = ctx, cam = shape.fork ? shape.forkCam : shape.cam;
    for (let i = 0; i < 40; i++) {
      const d = rng.range(2.6, cam.z + shape.D * 0.8), p = new V3(cam.x + rng.range(-1, 1) * (0.36 * d + 0.2), rng.range(low, high), cam.z - d);
      if (rules.inStage(p.x, p.z) && p.y < 2 && Math.abs(p.x) < 1.5) p.y = rng.range(2, 2.6);
      if (shape.sample(p.x, p.y, p.z) < -0.35) return p;
    }
    return new V3(0, 2.1, 0);
  }

  // Something to sit on near a point: { p, n } or null.
  function perch(ctx, rng, home) {
    for (let i = 0; i < 6; i++) {
      const a = rng.range(0, 6.283), d = { x: Math.cos(a), y: rng.range(-1.2, 0.15), z: Math.sin(a) }, h = ctx.shape.raycast(home, d, 3);
      if (!h || h.normal.y < -0.2 || ctx.rules.inPool(h.point.x, h.point.z, 0.1) || ctx.rules.nearMouth(h.point.x, h.point.z, 1.2)) continue;
      return { p: new V3(h.point.x, h.point.y, h.point.z), n: new V3(h.normal.x, h.normal.y, h.normal.z) };
    }
    return null;
  }

  // --- Soft lights: glow round the fliers, and the fireflies themselves ------

  function lights(ctx, n) {
    const geom = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geom.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geom.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: RDC.Mat.glowTexture() }, uScale: { value: 1 } },
      vertexShader: 'attribute vec3 aColor; attribute float aSize; uniform float uScale; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = aColor; ' +
        'gl_PointSize = min(160.0, aSize * projectionMatrix[1][1] * 450.0 * uScale / max(0.3, -mv.z)); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D uMap; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, texture2D(uMap, gl_PointCoord).a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geom, mat);
    pts.frustumCulled = false; pts.renderOrder = 7;
    ctx.group.add(pts);
    ctx.disposables.push(geom, mat);
    return {
      set(i, p, c, k) { pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k; },
      size(i, s) { size[i] = s; },
      done() { geom.attributes.position.needsUpdate = geom.attributes.aColor.needsUpdate = true; if (ctx.dustMaterial) mat.uniforms.uScale.value = ctx.dustMaterial.uniforms.uScale.value; },
    };
  }

  // --- Moths and butterflies --------------------------------------------------

  // One right wing pair, head side up, white on clear: each creature adds its own color. The lower left corner is solid, for the body.
  const wingTex = {};
  function wings(kind) {
    if (wingTex[kind]) return wingTex[kind];
    const S = 128, c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = S;
    const wing = (path, x, y, r) => {
      g.save(); g.beginPath(); path(); g.closePath(); g.clip();
      const f = g.createRadialGradient(4, 62, 4, 4, 62, r);
      f.addColorStop(0, 'rgba(255,255,255,.95)'); f.addColorStop(0.45, 'rgba(190,190,190,.78)'); f.addColorStop(0.8, 'rgba(120,120,120,.72)'); f.addColorStop(1, 'rgba(255,255,255,.95)');
      g.fillStyle = f; g.fillRect(0, 0, S, S);
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.3;
      for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(3, 62); g.quadraticCurveTo(x * 0.5, 62 + (y - 62) * 0.5 + i * 5, x + (kind === 'moth' ? 0 : 8), y + i * 13); g.stroke(); }
      if (kind === 'moth') for (const [r2, a] of [[9, 'rgba(40,40,40,.9)'], [6, '#fff'], [3, 'rgba(30,30,30,1)']]) { g.fillStyle = a; g.beginPath(); g.arc(x * 0.68, y, r2, 0, 7); g.fill(); }
      else { g.fillStyle = 'rgba(255,255,255,.95)'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x * 0.86 - i * 3, y - 18 + i * 9, 2.6, 0, 7); g.fill(); } }
      g.restore();
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.2; g.beginPath(); path(); g.closePath(); g.stroke();
    };
    if (kind === 'moth') {
      wing(() => { g.moveTo(3, 66); g.bezierCurveTo(30, 66, 62, 84, 74, 104); g.bezierCurveTo(64, 126, 22, 122, 3, 78); }, 60, 98, 78);
      wing(() => { g.moveTo(3, 50); g.bezierCurveTo(36, 18, 84, 4, 122, 14); g.bezierCurveTo(118, 44, 92, 74, 58, 74); g.bezierCurveTo(34, 74, 12, 70, 3, 66); }, 92, 38, 126);
    } else {
      wing(() => { g.moveTo(3, 64); g.bezierCurveTo(40, 62, 84, 76, 84, 98); g.bezierCurveTo(80, 116, 60, 106, 54, 126); g.bezierCurveTo(36, 122, 8, 104, 3, 72); }, 68, 92, 86);
      wing(() => { g.moveTo(3, 54); g.bezierCurveTo(18, 22, 62, 2, 118, 4); g.bezierCurveTo(124, 26, 104, 62, 74, 68); g.bezierCurveTo(40, 72, 14, 68, 3, 64); }, 92, 34, 126);
    }
    g.clearRect(0, 116, 12, 12); g.fillStyle = '#8a8a8a'; g.fillRect(0, 118, 10, 10);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return (wingTex[kind] = t);
  }

  // Head toward +z, wings as wide as 1 together; aWing: 1 on the wings, which the shader turns about the body.
  function flierGeometry() {
    const pos = [], uv = [], wing = [], idx = [];
    for (const sx of [1, -1]) {
      const b = pos.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(sx * (0.015 + 0.485 * u), 0, -0.26 + 0.52 * v); uv.push(0.02 + 0.97 * u, 0.12 + 0.88 * v); wing.push(1); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    // The body: a slim spindle; two thin feelers.
    const b = pos.length / 3, R = [[-0.2, 0.004], [-0.12, 0.024], [0, 0.03], [0.07, 0.036], [0.13, 0.026], [0.165, 0.02], [0.185, 0.003]];
    R.forEach(([z, r], i) => {
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; pos.push(Math.cos(a) * r, Math.sin(a) * r, z); uv.push(0.03, 0.03); wing.push(0); if (i) { const p = b + (i - 1) * 6, n = (k + 1) % 6; idx.push(p + k, p + 6 + k, p + n, p + n, p + 6 + k, p + 6 + n); } }
    });
    for (const sx of [1, -1]) { const q = pos.length / 3; pos.push(0, 0.01, 0.17, sx * 0.012, 0.01, 0.17, sx * 0.075, 0.05, 0.28); for (let i = 0; i < 3; i++) { uv.push(0.03, 0.03); wing.push(0); } idx.push(q, q + 1, q + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 1));
    g.setIndex(idx);
    return g;
  }

  function fliers(ctx, rng, kind, n, colors, homes) {
    const { shape } = ctx, geom = flierGeometry(), flap = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage), tame = kind === 'butterfly';
    geom.setAttribute('aFlap', flap);
    const mat = new THREE.MeshBasicMaterial({ map: wings(kind), transparent: true, depthWrite: false, side: THREE.DoubleSide, alphaTest: 0.02 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWing; attribute float aFlap;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (aWing > 0.5) transformed = vec3(position.x * cos(aFlap), abs(position.x) * sin(aFlap), position.z);');
    };
    mat.customProgramCacheKey = () => 'rdc-flier';
    const mesh = new THREE.InstancedMesh(geom, mat, n), glow = ctx.quality === 'low' ? null : lights(ctx, n), list = [];
    mesh.frustumCulled = false; mesh.renderOrder = 6;
    for (let i = 0; i < n; i++) {
      const color = new THREE.Color(colors[i % colors.length]).lerp(new THREE.Color(0xffffff), rng.range(0, 0.12)), home = homes[i % homes.length].clone(), size = rng.range(0.2, 0.3) * (tame ? 0.92 : 1);
      mesh.setColorAt(i, color.clone().multiplyScalar(tame ? 2.1 : 2.3));
      if (glow) glow.size(i, size * 2.6);
      const seat = tame && i % 3 === 0 ? perch(ctx, rng, home) : null;
      list.push({ p: seat ? seat.p.clone().addScaledVector(seat.n, 0.03) : home.clone().add(new V3(rng.range(-0.4, 0.4), rng.range(-0.2, 0.3), rng.range(-0.4, 0.4))), v: new V3(rng.range(-1, 1), 0, rng.range(-1, 1)).multiplyScalar(0.2), ahead: new V3(rng.range(-1, 1), 0, rng.range(-1, 1)).normalize(), up: seat ? seat.n.clone() : UP.clone(),
        home, color, size, seat, is: seat ? 'sit' : 'fly', t: rng.range(0, 5), left: rng.range(3, 9), a: rng.range(0, 6.3), turn: rng.sign() * rng.range(0.8, 1.4), r: rng.range(0.3, 0.65), phase: rng.range(0, 6), k: 1, wait: 0, q: new THREE.Quaternion() });
    }
    ctx.group.add(mesh);
    ctx.disposables.push(geom, mat, mesh);

    function step(b, i, dt, held) {
      b.t += dt;
      if (b.is === 'gone') {
        if (!held && (b.wait -= dt) <= 0) { b.is = 'fly'; b.t = 0; b.left = rng.range(6, 12); b.p.copy(b.home).add(_g.set(0, 0.9, -0.5)); if (shape.sample(b.p.x, b.p.y, b.p.z) > -0.2) b.p.copy(b.home); b.v.set(0, 0, 0); }
        return;
      }
      if (b.is === 'sit') {
        // Wings open and close slowly, with a quick shiver now and then.
        const beat = 0.5 + 0.5 * Math.sin(b.t * (tame ? 1.5 : 2.2) + b.a);
        flap.array[i] = tame ? 0.12 + 1.25 * beat * beat : 0.06 + 0.16 * beat;
        b.p.lerp(_g.copy(b.seat.p).addScaledVector(b.seat.n, 0.03), 1 - Math.exp(-dt * 10));
        b.up.lerp(b.seat.n, 1 - Math.exp(-dt * 6)).normalize();
        b.ahead.addScaledVector(b.up, -b.ahead.dot(b.up)).normalize();
        if (b.t > b.left) { b.is = 'fly'; b.t = 0; b.left = rng.range(6, 14); b.seat = null; b.v.copy(b.up).multiplyScalar(0.7); }
        return;
      }
      const flee = b.is === 'flee';
      b.a += dt * b.turn;
      if (flee) _g.copy(b.to).multiplyScalar(2.9);
      else {
        if (b.is === 'land') _g.copy(b.seat.p).addScaledVector(b.seat.n, 0.05);
        else _g.set(b.home.x + Math.cos(b.a) * b.r, b.home.y + 0.22 * Math.sin(b.a * 1.7 + b.phase), b.home.z + Math.sin(b.a) * b.r);
        _g.sub(b.p);
        if (b.is === 'land' && _g.length() < 0.07) { b.is = 'sit'; b.t = 0; b.left = rng.range(4, 10); return; }
        _g.multiplyScalar(2.2).clampLength(b.is === 'land' ? 0.18 : 0, 0.85);
      }
      // A crooked, fluttering way through the air.
      const w = b.t * (tame ? 5.2 : 6.4) + b.phase;
      _g.x += Math.sin(w) * 0.3; _g.y += Math.sin(w * 1.37 + 1) * 0.34; _g.z += Math.cos(w * 0.83) * 0.3;
      b.v.lerp(_g, 1 - Math.exp(-dt * (flee ? 6 : 3.2)));
      b.p.addScaledVector(b.v, dt);
      if (!flee && b.is !== 'land') {   // away from the rock
        const s = shape.sample(b.p.x, b.p.y, b.p.z);
        if (s > -0.16) { const m = shape.normalAt(b.p.x, b.p.y, b.p.z); b.p.addScaledVector(_g.set(m.x, m.y, m.z), Math.min(0.1, s + 0.16)); }
      }
      b.phase += dt * 0.3;
      const beat = b.t * (flee ? 72 : tame ? 36 : 48) + b.a;
      flap.array[i] = 0.25 + Math.sin(beat) * 0.95;
      _g.copy(b.v).setY(b.v.y * 0.4);
      if (_g.lengthSq() > 0.004) b.ahead.lerp(_g.normalize(), 1 - Math.exp(-dt * 7)).normalize();
      b.up.lerp(UP, 1 - Math.exp(-dt * 4)).normalize();
      if (flee) { b.k = clamp(2.1 - b.t * 1.5, 0, 1); if (b.k <= 0) { b.is = 'gone'; b.wait = rng.range(AWAY[0], AWAY[1]); } return; }
      b.k = Math.min(1, b.k + dt * 1.1);
      if (b.is === 'fly' && b.t > b.left) { b.t = 0; b.seat = perch(ctx, rng, b.home); if (b.seat) b.is = 'land'; else b.left = 5; }
      if (b.is === 'land' && b.t > 6) { b.is = 'fly'; b.t = 0; b.left = rng.range(5, 10); }
    }
    return {
      list,
      update(dt, held) {
        list.forEach((b, i) => {
          step(b, i, dt, held);
          const s = b.is === 'gone' ? 0 : b.k;
          pose(b.q, b.ahead, b.up);
          mesh.setMatrixAt(i, _m.compose(b.p, b.q, _s.setScalar(Math.max(1e-4, b.size * s))));
          if (glow) glow.set(i, b.p, b.color, 0.2 * s);
        });
        mesh.instanceMatrix.needsUpdate = true; flap.needsUpdate = true;
        if (glow) glow.done();
      },
      scare(from) {
        for (const b of list) {
          if (b.is === 'gone' || b.is === 'flee') continue;
          b.is = 'flee'; b.t = -rng.range(0, 0.25); b.seat = null;
          b.to = b.p.clone().sub(from).setY(0).normalize().add(new V3(rng.range(-0.4, 0.4), rng.range(0.5, 1.1), rng.range(-0.4, 0.4))).normalize();
        }
      },
    };
  }

  // --- Fireflies --------------------------------------------------------------

  function fireflies(ctx, rng, n, colors) {
    const L = lights(ctx, n * 2), list = [];
    for (let i = 0; i < n; i++) {
      const home = airSpot(ctx, rng, 0.35, 2.1);
      // It wanders only as far as there is air on all sides.
      let r = rng.range(0.4, 0.9);
      const shut = (dx, dy, dz) => ctx.shape.sample(home.x + dx * r, home.y + dy * r, home.z + dz * r) > -0.06;
      while (r > 0.05 && [-1, 0, 1].some(x => [-1, 0, 1].some(z => shut(x, 0.6, z) || (home.y > 0.6 && shut(x, -0.6, z))))) r *= 0.85;
      L.size(i * 2, 0.06); L.size(i * 2 + 1, 0.34);
      list.push({ p: home.clone(), home, a: [rng.range(0, 6.3), rng.range(0, 6.3), rng.range(0, 6.3)], w: rng.range(0.25, 0.5), r, beat: rng.range(2.4, 5), phase: rng.range(0, 5), color: new THREE.Color(colors[i % colors.length]), is: 'fly', k: 1, t: rng.range(0, 20), wait: 0 });
    }
    return {
      list,
      update(dt, held) {
        list.forEach((f, i) => {
          f.t += dt;
          if (f.is === 'gone') { f.k = 0; if (!held && (f.wait -= dt) <= 0) f.is = 'fly'; }
          else if (f.is === 'flee') { f.p.addScaledVector(f.to, dt * 1.9); f.k -= dt * 0.9; if (f.k <= 0) { f.is = 'gone'; f.wait = rng.range(AWAY[0], AWAY[1]); } }
          if (f.is === 'fly') {
            f.k = Math.min(1, f.k + dt * 0.5);
            const t = f.t * f.w;
            f.p.set(f.home.x + Math.sin(t * 1.9 + f.a[0]) * f.r, Math.max(0.12, f.home.y + Math.sin(t * 2.7 + f.a[1]) * Math.min(0.3, f.r * 0.6)), f.home.z + Math.cos(t * 1.5 + f.a[2]) * f.r);
          }
          // They light up slowly, one here, one there, and go out again.
          const x = (f.t + f.phase) % f.beat, on = f.is === 'flee' ? 1 : clamp(x * 2.2, 0, 1) * clamp((f.beat * 0.62 - x) * 1.4, 0, 1), k = f.k * (0.05 + 0.95 * on);
          L.set(i * 2, f.p, f.color, 3.2 * k); L.set(i * 2 + 1, f.p, f.color, 0.42 * k);
        });
        L.done();
      },
      scare(from) { for (const f of list) if (f.is === 'fly') { f.is = 'flee'; f.to = f.p.clone().sub(from).normalize().add(new V3(rng.range(-0.6, 0.6), rng.range(0.3, 1), rng.range(-0.6, 0.6))).normalize(); } },
    };
  }

  // --- Snails -------------------------------------------------------------------

  // A tube along points [x, y, z, radius]; a: extra numbers for each point.
  function tube(buf, pts, sides, squash) {
    const base = buf.pos.length / 3, t = new V3(), a = new V3(), b = new V3(), P = pts.map(p => new V3(p[0], p[1], p[2]));
    P.forEach((p, i) => {
      t.subVectors(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
      a.crossVectors(t, Math.abs(t.y) < 0.9 ? UP : new V3(1, 0, 0)).normalize(); b.crossVectors(t, a).normalize();
      for (let k = 0; k < sides; k++) {
        const g = k / sides * Math.PI * 2, u = Math.cos(g), v = Math.sin(g) * (squash || 1), r = pts[i][3];
        buf.pos.push(p.x + (a.x * u + b.x * v) * r, p.y + (a.y * u + b.y * v) * r, p.z + (a.z * u + b.z * v) * r);
        buf.tag.push(i / (P.length - 1), pts[i][4] || 0);
        if (i) { const q = base + (i - 1) * sides, n = (k + 1) % sides; buf.idx.push(q + k, q + n, q + sides + k, q + n, q + sides + n, q + sides + k); }
      }
    });
  }
  function solid(buf) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3)); g.setAttribute('aTag', new THREE.Float32BufferAttribute(buf.tag, 2)); g.setIndex(buf.idx);
    g.computeVertexNormals();
    return g;
  }
  const empty = () => ({ pos: [], tag: [], idx: [] });

  function snails(ctx, rng, n) {
    // The best places are the tops of mushrooms that are neither above the player's eyes nor behind the player.
    const { shape } = ctx, caps = ((ctx.flora && ctx.flora.cap) || []).filter(c => c.s.x > 0.24 && c.p.y < 1.5 && c.p.z < shape.cam.z - 1.6 && shape.chamberDist(c.p.x, c.p.y, c.p.z) < 0.3)
      .sort((a, b) => Math.abs(a.p.x) / (shape.cam.z - a.p.z) - Math.abs(b.p.x) / (shape.cam.z - b.p.z)).slice(0, 7);
    if (!caps.length) return null;
    const sh = empty(), coil = [], bd = empty();
    // The shell: a tube that winds in a little more than twice, getting thinner, and sticks out to one side.
    for (let i = 0; i <= 34; i++) { const k = i / 34, a = -0.6 + k * 14.5, r = 0.5 * Math.pow(1 - k, 0.9) + 0.02; coil.push([0.1 + 0.3 * k * k, 0.62 + Math.sin(a) * r * 0.9, Math.cos(a) * r * 0.9, 0.3 * Math.pow(1 - k, 0.85) + 0.035]); }
    tube(sh, coil, 9);
    tube(bd, [[0, 0.03, -0.85, 0.02], [0, 0.07, -0.6, 0.1], [0, 0.1, -0.2, 0.2], [0, 0.12, 0.25, 0.22], [0, 0.18, 0.62, 0.19], [0, 0.32, 0.86, 0.17], [0, 0.38, 1.02, 0.1], [0, 0.38, 1.07, 0.01]], 9, 0.7);
    for (const s of [1, -1]) {
      tube(bd, [[s * 0.07, 0.4, 0.9, 0.03], [s * 0.14, 0.66, 1.02, 0.022], [s * 0.17, 0.78, 1.06, 0.018]], 5);
      tube(bd, [[s * 0.17, 0.75, 1.055, 0.01, 1], [s * 0.172, 0.79, 1.065, 0.045, 1], [s * 0.175, 0.83, 1.075, 0.01, 1]], 6);
    }
    const shellGeom = solid(sh), bodyGeom = solid(bd), t = ctx.theme;
    const glowing = (color, code) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.35 });
      m.onBeforeCompile = (s) => {
        s.uniforms.uTime = RDC.Mat.shared.uTime; s.uniforms.uGlow = { value: new THREE.Color(t.crystal[1]) };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aTag; varying vec2 vTag;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTag = aTag;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vTag; uniform vec3 uGlow; uniform float uTime;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + code);
      };
      m.customProgramCacheKey = () => 'rdc-snail' + code.length;
      return m;
    };
    // Bands of light run along the coil.
    const shellMat = glowing(new THREE.Color('#6a4a34').lerp(new THREE.Color(t.crystal[1]), 0.25), 'float band = smoothstep(0.35, 0.95, sin(vTag.x * 58.0)); totalEmissiveRadiance += uGlow * (0.1 + band * (0.55 + 0.25 * sin(uTime * 1.3 - vTag.x * 9.0)) + smoothstep(0.75, 1.0, vTag.x));');
    const bodyMat = glowing(new THREE.Color('#d8c8a0').lerp(new THREE.Color(t.crystal[2]), 0.35), 'totalEmissiveRadiance += diffuseColor.rgb * 0.16 + uGlow * vTag.y * 1.8;');
    ctx.disposables.push(shellGeom, bodyGeom, shellMat, bodyMat);
    // The outline of a cap (see capGeometry in flora.js): height and slope at a distance from the middle.
    const top = (r) => 0.56 - 0.38 * r * r - 0.08 * r;
    const list = [], used = new Set();
    for (let i = 0; i < n && used.size < caps.length; i++) {
      let j; do j = rng.int(0, caps.length - 1); while (used.has(j)); used.add(j);
      const g = new THREE.Group(), shell = new THREE.Mesh(shellGeom, shellMat), body = new THREE.Mesh(bodyGeom, bodyMat), cap = caps[j];
      g.add(shell, body); g.scale.setScalar(Math.min(0.14, 0.075 + cap.s.x * 0.09)); ctx.group.add(g);
      list.push({ g, body, cap, a: rng.range(0, 6.3), r: rng.range(0.35, 0.6), w: rng.sign() * rng.range(0.03, 0.05), hide: 0, wait: 0, t: rng.range(0, 9) });
    }
    const at = (s, a, out) => { const x = Math.cos(a) * s.r, z = Math.sin(a) * s.r; return out.set(x * s.cap.s.x, (top(s.r) + 0.02) * s.cap.s.y, z * s.cap.s.z).applyQuaternion(s.cap.q).add(s.cap.p); };
    const p = new V3(), q = new V3(), up = new V3();
    return {
      list,
      update(dt, held) {
        for (const s of list) {
          s.t += dt;
          // Frightened, a snail pulls itself into its shell and looks out later.
          if (s.wait > 0) { if (!held) s.wait -= dt; s.hide = Math.min(1, s.hide + dt * 5); } else s.hide = Math.max(0, s.hide - dt * 0.5);
          const go = 0.5 + 0.5 * Math.sin(s.t * 1.8);
          if (s.hide < 0.05) s.a += s.w * dt * (0.4 + go);
          at(s, s.a, p); at(s, s.a + Math.sign(s.w) * 0.12, q);
          const x = Math.cos(s.a) * s.r, z = Math.sin(s.a) * s.r;
          up.set(x * 0.95 * s.cap.s.y / s.cap.s.x, 1, z * 0.95 * s.cap.s.y / s.cap.s.z).normalize().applyQuaternion(s.cap.q);
          s.g.position.copy(p); pose(s.g.quaternion, q.sub(p), up);
          const out = 1 - s.hide;
          s.body.visible = out > 0.02; s.body.scale.set(0.5 + 0.5 * out, 0.4 + 0.6 * out, Math.max(0.05, out * (0.96 + 0.06 * go)));
        }
      },
      scare() { for (const s of list) s.wait = rng.range(3, 7); },
    };
  }

  // --- Salamanders ----------------------------------------------------------------

  function salamanders(ctx, rng, n) {
    const { shape, rules } = ctx, buf = empty(), cam = shape.fork ? shape.forkCam : shape.cam;
    // Nose at +z, 1 long. The second tag number marks legs (1 to 4) and eyes (9).
    tube(buf, [[0, 0.05, 0.5, 0.004], [0, 0.055, 0.485, 0.035], [0, 0.065, 0.44, 0.062], [0, 0.07, 0.38, 0.072], [0, 0.065, 0.31, 0.052], [0, 0.065, 0.22, 0.066], [0, 0.068, 0.08, 0.078], [0, 0.064, -0.05, 0.066], [0, 0.058, -0.14, 0.046], [0, 0.05, -0.27, 0.034], [0, 0.044, -0.4, 0.02], [0, 0.04, -0.5, 0.003]], 10, 0.72);
    [[1, 0.22], [-1, 0.22], [1, -0.07], [-1, -0.07]].forEach(([s, z], i) => {
      const f = z > 0 ? 0.05 : -0.04;
      tube(buf, [[s * 0.04, 0.06, z, 0.024, i + 1], [s * 0.115, 0.07, z + f * 0.4, 0.019, i + 1], [s * 0.15, 0.014, z + f, 0.013, i + 1], [s * 0.185, 0.008, z + f * 1.7, 0.02, i + 1], [s * 0.2, 0.006, z + f * 2, 0.003, i + 1]], 6, 0.9);
    });
    for (const s of [1, -1]) tube(buf, [[s * 0.045, 0.1, 0.4, 0.003, 9], [s * 0.05, 0.106, 0.415, 0.016, 9], [s * 0.055, 0.108, 0.435, 0.003, 9]], 6);
    const geom = solid(buf), sway = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage), L = ctx.biome.lava;
    geom.setAttribute('aSway', sway);
    const mat = new THREE.MeshStandardMaterial({ color: '#1c1210', roughness: 0.32 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = RDC.Mat.shared.uTime; s.uniforms.uHot = { value: new THREE.Color(L.hot) }; s.uniforms.uMid = { value: new THREE.Color(L.mid) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aTag; attribute vec2 aSway; varying vec2 vTag; varying vec3 vP; varying float vId;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vTag = aTag; vP = position; vId = instanceMatrix[0][0] * 0.0 + float(gl_InstanceID) * 3.7;
          if (aTag.y > 0.5 && aTag.y < 4.5) {   // legs: opposite corners step together
            float side = (aTag.y < 1.5 || aTag.y > 3.5) ? 0.0 : 3.1416, st = sin(aSway.x + side) * aSway.y, reach = smoothstep(0.04, 0.2, abs(position.x));
            transformed.z += st * 0.075 * reach; transformed.y += max(0.0, cos(aSway.x + side)) * aSway.y * 0.035 * reach;
          }
          // The body winds from side to side, the tail most of all.
          transformed.x += sin(position.z * 7.5 + aSway.x) * (0.012 + 0.05 * smoothstep(0.1, -0.5, position.z)) * (0.35 + aSway.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#define RDC_OCT 1\nvarying vec2 vTag; varying vec3 vP; varying float vId; uniform vec3 uHot; uniform vec3 uMid; uniform float uTime;\n' + RDC.Mat.glsl.NOISE_GLSL)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float back = smoothstep(0.045, 0.085, vP.y) * step(vTag.y, 0.5);
          float n = rdcNoise(vec3(vP.x * 15.0, vId, vP.z * 13.0));
          float spot = smoothstep(0.54, 0.62, n) * back, core = smoothstep(0.62, 0.76, n) * back;
          float beat = 0.8 + 0.2 * sin(uTime * 1.7 + vId - vP.z * 5.0);
          totalEmissiveRadiance += (uMid * spot * 1.5 + uHot * core * 1.1) * beat + uHot * step(8.0, vTag.y) * 2.2;
          totalEmissiveRadiance += uMid * 0.35 * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);`);
    };
    mat.customProgramCacheKey = () => 'rdc-salamander';
    const list = [], mesh = new THREE.InstancedMesh(geom, mat, n);
    mesh.frustumCulled = false;
    ctx.group.add(mesh); ctx.disposables.push(geom, mat, mesh);

    const clear = (x, z, near) => !rules.inPool(x, z, 0.2) && !ctx.solids.some(s => Math.hypot(x - s.x, z - s.z) < s.r + near) && shape.chamberDist(x, 0.4, z) < -0.35;
    const free = (a, b) => { const k = Math.ceil(a.distanceTo(b) / 0.15); for (let i = 1; i <= k; i++) if (!clear(a.x + (b.x - a.x) * i / k, a.z + (b.z - a.z) * i / k, 0.09)) return false; return true; };
    // A place on the floor: mostly in view, not where monsters and things stand.
    const spot = (from, far) => {
      for (let i = 0; i < 30; i++) {
        const d = rng.range(1.9, cam.z + shape.D * 0.85), p = new V3(cam.x + rng.range(-1, 1) * (0.42 * d + 0.3), 0, cam.z - d);
        if ((Math.abs(p.x) < 1.35 && p.z > -3 && p.z < -0.9) || !clear(p.x, p.z, 0.16) || list.some(o => o.p !== from && (o.p.distanceTo(p) < 0.7 || (o.to && o.to.distanceTo(p) < 0.7))) || (from && (from.distanceTo(p) > far || from.distanceTo(p) < 0.4 || !free(from, p)))) continue;
        return p;
      }
      return null;
    };
    for (let i = 0; i < n; i++) {
      const p = spot() || new V3(1.6, 0, -1);
      list.push({ p, home: p.clone(), yaw: rng.range(0, 6.3), size: rng.range(0.42, 0.56), is: 'rest', t: 0, left: rng.range(1, 4), step: rng.range(0, 6), go: 0, k: 1, wait: 0, up: UP.clone(), y: null, q: new THREE.Quaternion() });
    }
    const f = new V3(), h = new V3();
    const floor = (x, z, was) => { const y = shape.floorAt(x, z); return y === null || y > 0.7 ? was || 0 : y; };
    return {
      list,
      update(dt, held) {
        list.forEach((s, i) => {
          s.t += dt;
          let speed = 0;
          if (s.is === 'gone') {
            if (!held && (s.wait -= dt) <= 0) { const p = spot(); s.p.copy(p || s.home); s.is = 'rest'; s.t = 0; s.left = rng.range(1, 3); s.y = null; }
          } else if (s.is === 'rest') {
            s.k = Math.min(1, s.k + dt * 1.5);
            if (s.t > s.left) { s.to = spot(s.p, 2.6); s.t = 0; if (s.to) s.is = 'run'; else s.left = 1.5; }
          } else {
            const flee = s.is === 'flee';
            f.subVectors(s.to, s.p).setY(0);
            const left = f.length();
            // Little runs with short stops, as lizards do; frightened ones do not stop.
            speed = flee ? 2.5 : Math.sin(s.t * 3.1) > -0.45 ? 0.75 : 0;
            let turn = Math.atan2(f.x, f.z) - s.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            s.yaw += clamp(turn, -dt * (flee ? 14 : 6), dt * (flee ? 14 : 6));
            speed *= clamp(1.4 - Math.abs(turn), 0.1, 1);
            s.p.x += Math.sin(s.yaw) * speed * dt; s.p.z += Math.cos(s.yaw) * speed * dt;
            if (flee) { s.k = clamp((2.0 - s.t) * 2.2, 0, 1) * Math.min(1, left * 2.5 + 0.15); if (left < 0.12 || s.t > 2) { s.is = 'gone'; s.k = 0; s.wait = rng.range(AWAY[0], AWAY[1]); } }
            else if (left < 0.08 || s.t > 9) { s.is = 'rest'; s.t = 0; s.left = rng.range(1.5, 6); }
          }
          s.go += ((speed > 0 ? 1 : 0) - s.go) * (1 - Math.exp(-dt * 10));
          s.step += dt * (0.8 + speed * 15);
          if (s.y === null || speed > 0) {
            // It lies on the floor as the floor runs.
            const c = Math.sin(s.yaw) * 0.16, d = Math.cos(s.yaw) * 0.16, y = floor(s.p.x, s.p.z, s.y), a = floor(s.p.x + c, s.p.z + d, y), b = floor(s.p.x - c, s.p.z - d, y), l = floor(s.p.x + d, s.p.z - c, y), r = floor(s.p.x - d, s.p.z + c, y);
            h.set(-(Math.sin(s.yaw) * (a - b) + Math.cos(s.yaw) * (l - r)), 0.32, -(Math.cos(s.yaw) * (a - b) - Math.sin(s.yaw) * (l - r))).normalize();
            if (s.y === null) s.up.copy(h); else s.up.lerp(h, 1 - Math.exp(-dt * 12)).normalize();
            s.y = Math.max(y, (a + b) / 2);
          }
          pose(s.q, f.set(Math.sin(s.yaw), 0, Math.cos(s.yaw)).addScaledVector(s.up, -(Math.sin(s.yaw) * s.up.x + Math.cos(s.yaw) * s.up.z)), s.up);
          mesh.setMatrixAt(i, _m.compose(h.set(s.p.x, s.y, s.p.z), s.q, _s.setScalar(Math.max(1e-4, s.is === 'gone' ? 0 : s.size * s.k))));
          sway.setXY(i, s.step, s.go);
        });
        mesh.instanceMatrix.needsUpdate = true; sway.needsUpdate = true;
      },
      scare(from) {
        for (const s of list) {
          if (s.is === 'gone' || s.is === 'flee') continue;
          // To the wall, away from the noise.
          const a = Math.atan2(s.p.x - from.x, s.p.z - from.z) + rng.range(-0.5, 0.5), to = s.p.clone();
          for (let d = 0; d < 4 && shape.chamberDist(to.x, 0.3, to.z) < -0.25; d += 0.15) { to.x += Math.sin(a) * 0.15; to.z += Math.cos(a) * 0.15; }
          s.to = to; s.is = 'flee'; s.t = -rng.range(0, 0.15);
        }
      },
    };
  }

  // --- All of a cave -----------------------------------------------------------

  function make(ctx) {
    const { biome, theme, rules } = ctx, rng = RDC.Rng.derive(ctx.seed, 'critters'), few = ctx.quality === 'low', all = [];
    if (biome.decor === 'mushroom') {
      all.push(fireflies(ctx, rng, few ? 9 : rng.int(15, 21), ['#d8ff5a', '#ffe86a', '#a8ff7a']));
      const s = snails(ctx, rng, few ? 1 : rng.int(2, 4));
      if (s) all.push(s);
    } else if (biome.decor === 'ember') all.push(salamanders(ctx, rng, few ? 1 : rng.int(2, 3)));
    else {
      const ice = biome.decor === 'frozen', n = few ? 3 : rng.int(5, 7), homes = [];
      // Every second one circles a crystal, if there is one ahead; the others fly free in view.
      const lit = ice ? [] : ctx.glowSources.filter(s => !s.deep && !s.tunnel && s.p.y > 0.2 && s.p.y < 3 && s.p.z < 0.5 && !rules.inPool(s.p.x, s.p.z, 0) && Math.abs(s.p.x) < 3.4);
      for (let i = 0; i < n; i++) {
        if (i % 2 && lit.length) { const p = lit[(i >> 1) % lit.length].p, c = new V3(0, 1.7, -0.8).sub(p).normalize(); homes.push(new V3(p.x, p.y, p.z).addScaledVector(c, 0.45)); }
        else homes.push(airSpot(ctx, rng, 0.8, 2.3));
      }
      all.push(fliers(ctx, rng, ice ? 'butterfly' : 'moth', n, ice ? ['#8fd4ff', '#ffb0e2', '#c8c0ff'] : [theme.crystal[2], theme.crystal[1], theme.accent], homes));
    }
    let last = null, held = false;
    const api = {
      all,
      update(t) { const dt = last === null ? 0 : clamp(t - last, 0, 0.05); last = t; for (const a of all) a.update(dt, held); },
      scare(from, hold) { if (hold) held = true; const p = new V3(from.x, from.y === undefined ? 1 : from.y, from.z); for (const a of all) a.scare(p); },
      calm() { held = false; },
      like(o) {
        if (!o || o.all.length !== all.length) return;
        held = o.held;
        all.forEach((a, i) => { const b = o.all[i]; if (a.list.length === b.list.length) a.list.forEach((x, j) => {
          const y = b.list[j];
          for (const k in x) { const v = y[k]; if (k === 'g' || k === 'body' || k === 'cap') continue; x[k] = v && v.clone && typeof v.clone === 'function' ? v.clone() : v && v.p ? { p: v.p.clone(), n: v.n.clone() } : Array.isArray(v) ? v.slice() : v; }
          if (y.to) x.to = y.to.clone();
        }); });
      },
      get held() { return held; },
    };
    api.update(0); last = null;
    ctx.updaters.push(api.update);
    return api;
  }

  RDC.Critters = { make };
})(typeof window !== 'undefined' ? window : globalThis);
