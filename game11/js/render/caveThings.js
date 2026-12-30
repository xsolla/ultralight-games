/* Rogue Dice Caves — everything in a cave that can change while you are in it:
 * things on the floor, the chest, eyes in the passages, the glow of breakable walls.
 * It is a separate layer over a finished cave, so picking something up never
 * rebuilds the cave.
 *
 *   const layer = RDC.CaveThings.layer(view, { things, chest, eyes: [{ slot, count, elite, style }], glow: [slots] })
 *   layer.update(t)   layer.spots[i] = Vector3 of things[i]   layer.chest = Vector3 or null   layer.dispose() */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  // Places on the floor, nearest free one first; the middle stays clear for the chest and monsters.
  const SPOTS = [[-0.8, -1.3], [0.8, -1.3], [0, -1.0], [-1.35, -2.2], [1.35, -2.2], [-0.45, -1.9], [0.45, -1.9]];
  const RARITY = { common: '#c9d4ea', uncommon: '#5fe191', rare: '#ffc23c', legendary: '#b56cff' };   // the same code as on the cards
  const LOOK = {
    dagger: ['blade', '#d8e4f4', 1], luckDagger: ['blade', '#7fe0ff', 1], lemurianDagger: ['blade', '#ffd06a', 1.12], dragonglass: ['blade', '#b58cff', 1.35],
    pick: ['pick', '#cfd8e6', 1], hammer: ['hammer', '#9fb0c8', 1],
    vest: ['plate', '#9a6a42', 1], crystalMail: ['plate', '#8fd0ff', 1], cuirass: ['plate', '#ffc860', 1],
    gamblerCoat: ['cloak', '#b8405a', 1], chanceCloak: ['cloak', '#4a8a78', 1], deepMantle: ['cloak', '#5a48b8', 1],
  };

  function gearModel(ctx, id) {
    const { own, glowSprite } = RDC.GameStates.parts, [form, hex, size] = LOOK[id], g = new THREE.Group(), color = new THREE.Color(hex);
    const metal = own(ctx, new THREE.MeshStandardMaterial({ color, roughness: 0.28, metalness: 0.75, emissive: color, emissiveIntensity: 0.28, flatShading: true }));
    const wood = own(ctx, new THREE.MeshStandardMaterial({ color: 0x6a4630, roughness: 0.8 })), gold = own(ctx, new THREE.MeshStandardMaterial({ color: 0xd8a84a, roughness: 0.35, metalness: 0.9, emissive: 0x7a4a10, emissiveIntensity: 0.3 }));
    const add = (geom, mat, x, y, z, rz) => { const m = new THREE.Mesh(own(ctx, geom), mat); m.position.set(x, y, z || 0); m.rotation.z = rz || 0; g.add(m); return m; };
    if (form === 'blade') {
      const b = add(new THREE.ConeGeometry(0.06, 0.38, 4), metal, 0, 0.38); b.scale.z = 0.35;
      add(new THREE.BoxGeometry(0.2, 0.035, 0.05), gold, 0, 0.18);
      add(new THREE.CylinderGeometry(0.022, 0.026, 0.14, 8), wood, 0, 0.1);
      add(new THREE.SphereGeometry(0.032, 10, 8), gold, 0, 0.03);
    } else if (form === 'pick') {
      add(new THREE.CylinderGeometry(0.022, 0.026, 0.5, 8), wood, 0, 0.27);
      const head = add(new THREE.TorusGeometry(0.24, 0.032, 6, 14, Math.PI * 0.62), metal, 0, 0.29, 0, Math.PI * 0.19); head.scale.z = 0.8;
    } else if (form === 'hammer') {
      add(new THREE.CylinderGeometry(0.024, 0.028, 0.46, 8), wood, 0, 0.24);
      add(new THREE.BoxGeometry(0.32, 0.17, 0.17), metal, 0, 0.47); add(new THREE.BoxGeometry(0.05, 0.185, 0.185), gold, 0, 0.47);
    } else if (form === 'plate') {
      const s = new THREE.Shape([[-0.13, 0], [0.13, 0], [0.18, 0.2], [0.2, 0.36], [0.1, 0.42], [0.06, 0.35], [-0.06, 0.35], [-0.1, 0.42], [-0.2, 0.36], [-0.18, 0.2]].map(p => new THREE.Vector2(...p)));
      const geom = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2 });
      geom.translate(0, 0.06, -0.05); add(geom, metal, 0, 0);
      add(new THREE.OctahedronGeometry(0.045), gold, 0, 0.28, 0.09);
    } else {
      const cloth = own(ctx, new THREE.MeshStandardMaterial({ color, roughness: 0.75, emissive: color, emissiveIntensity: 0.25, side: THREE.DoubleSide, flatShading: true }));
      const geom = new THREE.CylinderGeometry(0.09, 0.22, 0.44, 14, 4, true), p = geom.attributes.position;
      for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.16 * Math.sin(a * 7) * (0.25 - p.getY(i)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
      geom.computeVertexNormals(); add(geom, cloth, 0, 0.27);
      add(new THREE.TorusGeometry(0.095, 0.03, 8, 18), gold, 0, 0.49).rotation.x = Math.PI / 2;
    }
    g.scale.setScalar(size * 1.1);
    const glow = glowSprite(ctx, new THREE.Color(RARITY[RDC.GEAR[id].rarity]), 0.85, 0.42);
    glow.position.y = 0.25; g.add(glow);
    return g;
  }

  function layer(view, o) {
    const P = RDC.GameStates.parts, group = new THREE.Group();
    const ctx = { seed: view.seed, biome: view.biome, theme: view.theme, shape: view.shape, group, disposables: [], updaters: [], glowSources: [], rules: view.ctx.rules, states: {} };
    const spots = [];
    (o.things || []).forEach((t, i) => {
      if (i >= SPOTS.length) return;
      const [x, z] = SPOTS[i], hex = t.t === 'key' ? P.keyHex(t.color) : t.t === 'potion' ? '#ff4a6a' : t.t === 'gear' ? RARITY[RDC.GEAR[t.id].rarity] : t.t === 'charge' ? '#7ab8ff' : t.t === 'smoke' ? '#b8c6ff' : '#ffb36b';
      const hl = P.floorHighlight(ctx, x, z, new THREE.Color(hex), 0.55);
      const m = t.t === 'gear' ? gearModel(ctx, t.id) : P.buildItem(ctx, t.t === 'charge' ? 'bomb' : t.t, t.color);
      if (t.t === 'charge') m.scale.setScalar(0.65);
      m.position.set(x, hl.y, z);
      group.add(m);
      spots.push(new THREE.Vector3(x, hl.y + 0.25, z));
      ctx.updaters.push((time) => { m.position.y = hl.y + 0.06 + Math.sin(time * 2 + i) * 0.03; m.rotation.y = time * 0.8 + i; hl.mat.opacity = 0.28 + 0.1 * Math.sin(time * 2 + i); });
    });
    const box = o.chest ? P.chest(ctx, o.chest) : null;   // true, or the name of a color set
    for (const e of o.eyes || []) P.eyes(ctx, e.slot, e.count, e.elite, e.style);
    if (o.glow && o.glow.length) P.bombGlow(ctx, null, o.glow);
    if (view.ctx.states) view.ctx.states.bombGlow = !!(o.glow && o.glow.length);   // light inside the cracks
    view.group.add(group);
    return {
      group, spots, chest: o.chest ? new THREE.Vector3(0, (view.shape.floorAt(0, -2.7) || 0) + 0.4, -2.7) : null,
      update(t) { for (const u of ctx.updaters) u(t); },
      openChest(k) { if (box) box.open(k); },   // 0 closed … 1 open
      look: box && box.name,
      dispose() { view.group.remove(group); for (const d of ctx.disposables) if (d && d.dispose) d.dispose(); },
    };
  }

  RDC.CaveThings = { layer, RARITY };
})(typeof window !== 'undefined' ? window : globalThis);
