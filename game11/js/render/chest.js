/* Rogue Dice Caves — the treasure chest. One model in eight color sets; the cave's seed picks the set,
 * so a labyrinth keeps its chest after a reload.
 *
 *   const box = RDC.Chest.build(ctx, look)   look (optional) = a name from RDC.Chest.LOOKS
 *   ctx.group.add(box.group)                 stands on y = 0 and faces +z
 *   box.open(k)    0 closed … 1 open         box.update(t)    light of the gems and the sparkles
 * ctx is a cave or a layer over it, see gameStates.js. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  // wood: lacquer of the planks   metal: bands and lock   gem: the stones   cloth: lining of the lid
  const LOOKS = {
    walnut:   { wood: '#8a4a22', metal: '#e8b04a', gem: '#2fe08a', cloth: '#7a1628' },
    ruby:     { wood: '#a5152e', metal: '#f0bc58', gem: '#5fd8ff', cloth: '#2a1a5e' },
    sapphire: { wood: '#1f4fc0', metal: '#f2c462', gem: '#ff5a6e', cloth: '#8a1f3a' },
    emerald:  { wood: '#0f7d4c', metal: '#eebc50', gem: '#c67bff', cloth: '#5a1650' },
    amethyst: { wood: '#8a2ab8', metal: '#d9dcee', gem: '#ffd257', cloth: '#1c4a6e' },
    obsidian: { wood: '#23263c', metal: '#f0a83c', gem: '#ff4a2e', cloth: '#7a1420' },
    pearl:    { wood: '#d9d2ec', metal: '#e79a7c', gem: '#4aa8ff', cloth: '#3a2a80' },
    lagoon:   { wood: '#0f8a96', metal: '#dfe4ee', gem: '#ff8adf', cloth: '#3a1a66' },
  };
  const W = 1.1, D = 0.68, H = 0.5, FOOT = 0.07, RY = 0.3, RZ = D / 2, PI = Math.PI;

  // Grain of wood in gray; the lacquer color is multiplied over it.
  let grain = null;
  function grainTexture() {
    if (grain) return grain;
    const c = document.createElement('canvas'), rng = new RDC.Rng(11);
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 120; i++) {
      const y = rng.range(0, 128), v = Math.round(rng.range(90, 255)), a = rng.range(1, 5), p = rng.range(0, 6.3);
      g.strokeStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.35)'; g.lineWidth = rng.range(0.6, 2.4);
      g.beginPath();
      for (let x = 0; x <= 256; x += 16) g.lineTo(x, y + Math.sin(x / 256 * 2 * PI + p) * a);
      g.stroke();
    }
    grain = new THREE.CanvasTexture(c);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.repeat.set(1.1, 3);
    grain.colorSpace = THREE.SRGBColorSpace;
    return grain;
  }

  // What the gold and the lacquer reflect: a dark warm room with bright windows. In a cave there is nothing to shine with.
  let room = null;
  function roomTexture() {
    if (room) return room;
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 128);
    for (const [k, col] of [[0, '#fff4dc'], [0.22, '#d8b98a'], [0.42, '#a98a66'], [0.54, '#c2a27a'], [0.62, '#5a4038'], [0.75, '#2c1d28'], [1, '#4a3324']]) sky.addColorStop(k, col);
    g.fillStyle = sky; g.fillRect(0, 0, 256, 128);
    for (const [x, w, a] of [[18, 16, 0.95], [74, 9, 0.6], [128, 22, 0.9], [186, 8, 0.7], [226, 14, 0.8]]) {
      const l = g.createLinearGradient(x, 0, x + w, 0);
      l.addColorStop(0, 'rgba(255,248,230,0)'); l.addColorStop(0.5, 'rgba(255,248,230,' + a + ')'); l.addColorStop(1, 'rgba(255,248,230,0)');
      g.fillStyle = l; g.fillRect(x, 14, w, 62);
    }
    room = new THREE.CanvasTexture(c);
    room.mapping = THREE.EquirectangularReflectionMapping;
    room.colorSpace = THREE.SRGBColorSpace;
    return room;
  }

  // Everything under root that never moves becomes one mesh per material.
  function bake(ctx, root, skip) {
    root.updateWorldMatrix(true, true);
    const inv = root.matrixWorld.clone().invert(), sets = new Map(), old = [];
    const visit = (o) => {
      if (skip.includes(o)) return;
      if (o.isMesh && !o.isInstancedMesh) { if (!sets.has(o.material)) sets.set(o.material, []); sets.get(o.material).push(o); old.push(o); }
      o.children.forEach(visit);
    };
    visit(root);
    for (const [mat, list] of sets) {
      const parts = list.map((o) => {
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(), m = inv.clone().multiply(o.matrixWorld);
        g.applyMatrix4(m);
        // A mirrored part is inside out: turn its triangles.
        if (m.determinant() < 0) for (const n of ['position', 'normal', 'uv']) { const a = g.attributes[n], s = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < s; k++) { const p = (i + 1) * s + k, q = (i + 2) * s + k, x = a.array[p]; a.array[p] = a.array[q]; a.array[q] = x; } }
        return g;
      });
      const geom = new THREE.BufferGeometry();
      for (const n of ['position', 'normal', 'uv']) {
        const s = parts[0].attributes[n].itemSize, all = new Float32Array(parts.reduce((a, g) => a + g.attributes[n].array.length, 0));
        let at = 0;
        for (const g of parts) { all.set(g.attributes[n].array, at); at += g.attributes[n].array.length; }
        geom.setAttribute(n, new THREE.BufferAttribute(all, s));
      }
      ctx.disposables.push(geom);
      root.add(new THREE.Mesh(geom, mat));
    }
    for (const o of old) o.removeFromParent();
  }

  // A box with cut edges, centred.
  function block(w, h, d, b) {
    const s = new THREE.Shape(), x = w / 2 - b, y = h / 2 - b;
    s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.lineTo(-x, -y);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1 });
    g.translate(0, 0, b - d / 2);
    return g;
  }
  // A slice of the vault, w wide along x: from "inner" to "outer" beyond its curve. inner = null fills it.
  function arch(w, outer, inner) {
    const s = new THREE.Shape(), b = 0.008;
    s.moveTo(RZ + outer, 0);
    s.absellipse(0, 0, RZ + outer, RY + outer, 0, PI, false, 0);
    if (inner === null) s.lineTo(RZ + outer, 0);
    else { s.lineTo(-RZ - inner, 0); s.absellipse(0, 0, RZ + inner, RY + inner, PI, 0, true, 0); }
    const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: 20 });
    g.translate(0, 0, b - w / 2);
    g.rotateY(PI / 2);
    return g;
  }
  // A scroll in the shape of an S.
  function scroll() {
    const half = [];
    for (let i = 0; i <= 26; i++) { const q = 1 - i / 26, r = 0.068 - 0.056 * q, a = -PI / 2 + q * 3.4 * PI; half.push(new THREE.Vector3(r * Math.cos(a), 0.069 + r * Math.sin(a), 0)); }
    const pts = half.concat(half.slice(0, -1).reverse().map(p => new THREE.Vector3(-p.x, -p.y, 0)));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.0085, 5);
  }
  function plate(w, h) {
    const s = new THREE.Shape(), x = w / 2;
    s.moveTo(0, -h * 0.55);
    s.quadraticCurveTo(x * 0.95, -h * 0.3, x, 0);
    s.quadraticCurveTo(x * 0.75, h * 0.16, x * 1.05, h * 0.36);
    s.quadraticCurveTo(x * 0.5, h * 0.36, 0, h * 0.5);
    s.quadraticCurveTo(-x * 0.5, h * 0.36, -x * 1.05, h * 0.36);
    s.quadraticCurveTo(-x * 0.75, h * 0.16, -x, 0);
    s.quadraticCurveTo(-x * 0.95, -h * 0.3, 0, -h * 0.55);
    return new THREE.ExtrudeGeometry(s, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 8 });
  }

  function build(ctx, look) {
    const { own, glowSprite } = RDC.GameStates.parts, rng = RDC.Rng.derive(ctx.seed, 'chest');
    const L = LOOKS[look] || LOOKS[rng.pick(Object.keys(LOOKS))], C = (hex) => new THREE.Color(hex), gemColor = C(L.gem), gold = C('#ffc35a');
    const std = (o) => own(ctx, new THREE.MeshStandardMaterial(Object.assign({ envMap: roomTexture() }, o)));
    const wood = std({ color: C(L.wood).multiplyScalar(0.7), map: grainTexture(), roughness: 0.3, metalness: 0.05, emissive: C(L.wood), emissiveIntensity: 0.42, emissiveMap: grainTexture(), envMapIntensity: 0.8 });
    const dark = std({ color: C(L.wood).multiplyScalar(0.25), roughness: 0.9, emissive: C(L.wood), emissiveIntensity: 0.03 });   // between the planks
    const metal = std({ color: C(L.metal), roughness: 0.22, metalness: 1, emissive: C(L.metal), emissiveIntensity: 0.07, envMapIntensity: 1.7 });
    const cloth = std({ color: C(L.cloth), roughness: 0.95, emissive: C(L.cloth), emissiveIntensity: 0.35, side: THREE.BackSide });
    const gemMat = std({ color: gemColor, roughness: 0.08, metalness: 0.1, emissive: gemColor, emissiveIntensity: 0.9, flatShading: true });
    const black = own(ctx, new THREE.MeshBasicMaterial({ color: 0x07050a }));

    const g = new THREE.Group(), hinge = new THREE.Group(), vault = new THREE.Group();
    // The lid turns around its back edge; vault has its own zero in the middle of the lid's floor.
    hinge.position.set(0, FOOT + H, -RZ); vault.position.z = RZ;
    hinge.add(vault); g.add(hinge);
    const put = (to, geom, mat, x, y, z) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); to.add(m); return m; };
    const G = (geom) => own(ctx, geom);

    // --- Body: a dark core, planks around it, a plinth and a moulding of metal ---
    put(g, G(new THREE.BoxGeometry(W - 0.06, H - 0.03, D - 0.06)), dark, 0, FOOT + H / 2 - 0.01, 0);
    const n = 4, ph = (H - 0.1) / n, front = G(block(W - 0.03, ph - 0.006, 0.05, 0.01)), end = G(block(D - 0.03, ph - 0.006, 0.05, 0.01));
    for (let i = 0; i < n; i++) {
      const y = FOOT + 0.05 + ph * (i + 0.5);
      for (const s of [-1, 1]) { put(g, front, wood, 0, y, s * (RZ - 0.035)); put(g, end, wood, s * (W / 2 - 0.035), y, 0).rotation.y = PI / 2; }
    }
    const longBar = G(block(W + 0.05, 0.06, 0.07, 0.014)), shortBar = G(block(D + 0.05, 0.06, 0.07, 0.014));
    for (const y of [FOOT + 0.03, FOOT + H - 0.03]) for (const s of [-1, 1]) { put(g, longBar, metal, 0, y, s * (RZ - 0.01)); put(g, shortBar, metal, s * (W / 2 - 0.01), y, 0).rotation.y = PI / 2; }
    const post = G(block(0.085, H - 0.06, 0.085, 0.014)), foot = G(new THREE.SphereGeometry(0.07, 16, 12)), toe = G(new THREE.SphereGeometry(0.026, 10, 8));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      put(g, post, metal, sx * (W / 2 - 0.028), FOOT + H / 2, sz * (RZ - 0.028));
      const x = sx * (W / 2 - 0.04), z = sz * (RZ - 0.04);
      put(g, foot, metal, x, 0.055, z).scale.set(1, 0.85, 1);
      if (sz > 0) for (const k of [-1, 0, 1]) put(g, toe, metal, x + k * 0.038, 0.024, z + 0.058 - Math.abs(k) * 0.014);   // a paw
    }
    const strap = G(block(0.075, H - 0.06, 0.03, 0.008));
    for (const sx of [-0.37, 0.37]) put(g, strap, metal, sx, FOOT + H / 2, RZ - 0.002);
    // Scrolls between the straps and the lock, a ring on each end.
    const curl = G(scroll());
    for (const sx of [-1, 1]) {
      const c = put(g, curl, metal, sx * 0.235, FOOT + H / 2, RZ - 0.004);
      c.scale.x = sx;
      put(g, G(new THREE.TorusGeometry(0.085, 0.014, 8, 26)), metal, sx * (W / 2 + 0.022), FOOT + H * 0.5, 0).rotation.set(0.0, PI / 2 - sx * 0.22, 0);
      put(g, toe, metal, sx * (W / 2 + 0.01), FOOT + H * 0.5 + 0.085, 0);
    }
    put(g, G(plate(0.23, 0.32)), metal, 0, FOOT + H / 2 - 0.02, RZ - 0.008);
    put(g, G(new THREE.CircleGeometry(0.022, 16)), black, 0, FOOT + 0.2, RZ + 0.0215);
    put(g, G(new THREE.PlaneGeometry(0.018, 0.055)), black, 0, FOOT + 0.17, RZ + 0.0215);

    // --- Lid: staves on a vault, closed ends, arched bands ---
    const staves = 7, at = (a, up) => { const ny = Math.sin(a) / RY, nz = Math.cos(a) / RZ, k = up / Math.hypot(ny, nz); return [Math.sin(a) * RY + ny * k, Math.cos(a) * RZ + nz * k, -Math.atan2(ny, nz)]; };
    for (let i = 0; i < staves; i++) {
      const a0 = PI * i / staves, a1 = PI * (i + 1) / staves, chord = Math.hypot((Math.sin(a1) - Math.sin(a0)) * RY, (Math.cos(a1) - Math.cos(a0)) * RZ), [y, z, r] = at((a0 + a1) / 2, -0.012);
      put(vault, G(block(W - 0.03, chord + 0.006, 0.05, 0.01)), wood, 0, y, z).rotation.x = r;
    }
    const side = G(arch(0.04, -0.02, null)), edge = G(arch(0.075, 0.026, -0.05)), band = G(arch(0.075, 0.028, -0.03));
    for (const s of [-1, 1]) { put(vault, side, wood, s * (W / 2 - 0.035), 0, 0); put(vault, edge, metal, s * (W / 2 - 0.02), 0, 0); put(vault, band, metal, s * 0.37, 0, 0); }
    for (const s of [-1, 1]) { put(vault, longBar, metal, 0, 0.03, s * (RZ - 0.002)); put(vault, shortBar, metal, s * (W / 2 - 0.01), 0.03, 0).rotation.y = PI / 2; }
    const lining = G(new THREE.CylinderGeometry(1, 1, W - 0.1, 24, 1, true, 0, PI));
    lining.rotateZ(PI / 2); lining.scale(1, RY - 0.045, RZ - 0.045);
    put(vault, lining, cloth, 0, 0, 0);

    // --- Stones: on the clasp, on the bands, a big one in a setting on top ---
    const cut = G(new THREE.OctahedronGeometry(1, 0)), brilliant = G(new THREE.IcosahedronGeometry(1, 0)), cup = G(new THREE.TorusGeometry(1, 0.26, 8, 20));
    const stone = (to, geom, r, x, y, z, rx) => { const h = new THREE.Group(); h.position.set(x, y, z); h.rotation.x = rx; to.add(h); const a = put(h, geom, gemMat, 0, 0, 0); a.scale.set(r, r, r * 0.7); put(h, cup, metal, 0, 0, 0).scale.setScalar(r * 0.98); return h; };
    put(vault, G(plate(0.17, 0.2)), metal, 0, 0.0, RZ + 0.022);
    stone(vault, cut, 0.045, 0, 0.005, RZ + 0.056, 0);
    for (const sx of [-0.37, 0.37]) for (const a of [0.75, PI / 2]) { const [y, z, r] = at(a, 0.036); stone(vault, cut, a < 1 ? 0.03 : 0.024, sx, y, z, r); }
    { const [y, z, r] = at(PI / 2, 0.022); stone(vault, brilliant, 0.066, 0, y + 0.01, z, r); for (const sx of [-1, 1]) { const c = put(vault, curl, metal, sx * 0.19, y + 0.006, z); c.rotation.set(-PI / 2, 0, PI / 2); c.scale.set(0.8, 0.8 * sx, 0.8); } }
    { const [y, z, r] = at(0.8, 0.03); for (const sx of [-1, 1]) { const c = put(vault, curl, metal, sx * 0.17, y - 0.004, z); c.rotation.set(r, 0, 0); c.rotateZ(PI / 2); c.scale.set(0.62, 0.95 * sx, 0.6); } }

    // --- Rivets ---
    const rivet = G(new THREE.SphereGeometry(0.0125, 8, 6)), m4 = new THREE.Matrix4();
    const rivets = (to, list) => { const im = new THREE.InstancedMesh(rivet, metal, list.length); list.forEach((p, i) => im.setMatrixAt(i, m4.makeTranslation(p[0], p[1], p[2]))); im.frustumCulled = false; own(ctx, im); to.add(im); };
    const low = [], high = [];
    for (const sx of [-0.37, 0.37]) for (const y of [0.12, 0.25, 0.38]) low.push([sx, FOOT + y, RZ + 0.014]);
    for (const sx of [-1, 1]) for (const y of [0.1, 0.18, 0.32, 0.4]) low.push([sx * (W / 2 - 0.028), FOOT + y, RZ + 0.015], [sx * (W / 2 + 0.015), FOOT + y, RZ - 0.028]);
    for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1 && Math.abs(i) !== 4) { low.push([i * 0.092, FOOT + 0.03, RZ + 0.026]); high.push([i * 0.092, 0.03, RZ + 0.034]); }
    for (const sx of [-0.37, 0.37, -W / 2 + 0.02, W / 2 - 0.02]) for (const a of [0.42, 1.1, 1.36]) { const [y, z] = at(a, 0.03); high.push([sx, y, z]); }
    rivets(g, low); rivets(vault, high);

    // --- Light through the gap under the lid ---
    const seamMat = own(ctx, new THREE.MeshBasicMaterial({ color: gold.clone().multiplyScalar(2.6) }));
    const seam = put(g, G(new THREE.BoxGeometry(W - 0.01, 0.014, D + 0.02)), seamMat, 0, FOOT + H, 0);

    // --- Treasure: coins, stones of every color and a goblet; the closed lid hides it ---
    const heap = new THREE.Group(), N = 130, q = new THREE.Quaternion(), eu = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    const coinMat = std({ color: 0xffc648, roughness: 0.25, metalness: 1, emissive: 0xff9a18, emissiveIntensity: 0.22, envMapIntensity: 1.9 });
    const coins = new THREE.InstancedMesh(G(new THREE.CylinderGeometry(0.042, 0.042, 0.011, 16)), coinMat, N);
    const top = (r) => 0.02 + 0.15 * (1 - r * r);
    const wideX = (a) => Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.55), wideZ = (a) => Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.55);   // fills the corners too
    for (let i = 0; i < N; i++) {
      const a = i * 2.4, r = Math.sqrt((i + 0.5) / N);
      coins.setMatrixAt(i, m4.compose(v.set(wideX(a) * r * (W / 2 - 0.09), top(r) + 0.012, wideZ(a) * r * (RZ - 0.08)), q.setFromEuler(eu.set(Math.sin(i * 1.7) * 0.5, i, Math.cos(i * 2.9) * 0.5)), one));
    }
    coins.frustumCulled = false; own(ctx, coins);
    heap.add(coins);
    // Solid gold under the coins.
    const mound = new THREE.PlaneGeometry(W - 0.1, D - 0.1, 14, 10), mp = mound.attributes.position;
    mound.rotateX(-PI / 2);
    for (let i = 0; i < mp.count; i++) { const r = Math.min(1, Math.hypot(mp.getX(i) / (W / 2 - 0.05), mp.getZ(i) / (RZ - 0.05))); mp.setY(i, top(r) - 0.004 + 0.008 * Math.sin(i * 5.3)); }
    mound.computeVertexNormals();
    put(heap, G(mound), std({ color: 0xd89a2c, roughness: 0.45, metalness: 1, emissive: 0xb86408, emissiveIntensity: 0.3, flatShading: true, envMapIntensity: 1.3 }), 0, 0, 0);
    const hues = ['#ff3b5c', '#3f8cff', '#35e08a', '#c07bff', '#ffffff', L.gem];
    hues.map(C).forEach((c, k) => {
      const mat = std({ color: c, roughness: 0.08, metalness: 0.1, emissive: c, emissiveIntensity: 0.65, flatShading: true });
      for (let j = 0; j < 2; j++) { const a = k * 1.05 + j * 2.6, r = 0.3 + 0.45 * ((k * 0.37 + j * 0.5) % 1), s = 0.03 + 0.012 * ((k + j) % 3); const m = put(heap, j ? cut : brilliant, mat, Math.cos(a) * r * (W / 2 - 0.09), top(r) + 0.025, Math.sin(a) * r * (RZ - 0.08)); m.scale.setScalar(s); m.rotation.set(k, a, j); }
    });
    const goblet = put(heap, G(new THREE.LatheGeometry([[0, 0], [0.05, 0], [0.045, 0.012], [0.012, 0.025], [0.012, 0.075], [0.03, 0.09], [0.055, 0.125], [0.058, 0.17], [0.05, 0.17], [0.045, 0.128], [0, 0.105]].map(p => new THREE.Vector2(...p)), 18)), metal, -0.24, 0.1, -0.05);
    goblet.rotation.set(0.35, 0, 0.5);
    heap.position.y = FOOT + H - 0.005; heap.visible = false;
    g.add(heap);
    bake(ctx, vault, []); bake(ctx, heap, []); bake(ctx, g, [hinge, seam, heap]);

    // --- Glow and sparkles ---
    const glow = glowSprite(ctx, gold, 1.8, 0.4), gemGlow = glowSprite(ctx, gemColor, 0.42, 0.5), sparks = [];
    glow.position.y = 0.65; gemGlow.position.set(0, 0.005, RZ + 0.07);
    g.add(glow); vault.add(gemGlow);
    for (let i = 0; i < 12; i++) { const s = glowSprite(ctx, i % 3 ? gold : gemColor, 0.08, 0.9); g.add(s); sparks.push(s); }
    let wide = 0;
    return {
      group: g, name: Object.keys(LOOKS).find(k => LOOKS[k] === L),
      open(k) {
        wide = k; heap.visible = k > 0; seam.visible = k < 0.6;   // then the gold itself is in sight
        seam.scale.set(1 - 0.1 * k, 1, 1 - 0.16 * k);
        hinge.rotation.x = -1.8 * k;
        glow.scale.setScalar(1.8 * (1 + 0.6 * k));
      },
      update(t) {
        const k = 0.8 + 0.2 * Math.sin(t * 1.8);
        seamMat.color.copy(gold).multiplyScalar(2 + k);
        glow.material.opacity = 0.22 + 0.12 * k + 0.12 * wide;
        gemMat.emissiveIntensity = 0.6 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.3));
        gemGlow.material.opacity = (0.25 + 0.3 * (0.5 + 0.5 * Math.sin(t * 2.3))) * (1 - wide);
        sparks.forEach((s, i) => {
          const ph = (t * (0.25 + 0.2 * wide) + i / sparks.length) % 1;
          s.position.set(Math.sin(i * 2.3 + t * 0.5) * 0.5, 0.55 + ph * (1.1 + 0.4 * wide), Math.cos(i * 1.7) * 0.32);
          s.material.opacity = Math.sin(ph * PI) * 0.9;
        });
      },
    };
  }

  RDC.Chest = { build, LOOKS };
})(typeof window !== 'undefined' ? window : globalThis);
