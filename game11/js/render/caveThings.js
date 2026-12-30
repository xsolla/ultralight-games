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

  function layer(view, o) {
    const P = RDC.GameStates.parts, group = new THREE.Group();
    const ctx = { seed: view.seed, biome: view.biome, theme: view.theme, shape: view.shape, group, disposables: [], updaters: [], glowSources: [], rules: view.ctx.rules, states: {} };
    const spots = [];
    (o.things || []).forEach((t, i) => {
      if (i >= SPOTS.length) return;
      const [x, z] = SPOTS[i], hex = t.t === 'key' ? P.keyHex(t.color) : t.t === 'potion' ? '#ff4a6a' : t.t === 'gear' ? RARITY[RDC.GEAR[t.id].rarity] : t.t === 'charge' ? '#7ab8ff' : t.t === 'smoke' ? '#b8c6ff' : '#ffb36b';
      const hl = P.floorHighlight(ctx, x, z, new THREE.Color(hex), 0.55);
      const m = t.t === 'gear' ? RDC.GearModels.build(t.id) : P.buildItem(ctx, t.t === 'charge' ? 'bomb' : t.t, t.color);
      if (t.t === 'charge') m.scale.setScalar(0.65);
      m.position.set(x, hl.y, z);
      group.add(m);
      if (t.t === 'gear') {   // its rarity shines behind it, away from the camera, so the light never cuts through the model
        const back = P.glowSprite(ctx, new THREE.Color(hex), 1, 0.34); m.scale.setScalar(1.12);
        back.position.set(x * 1.1, hl.y + 0.36, z - 0.42); group.add(back);
      }
      spots.push(new THREE.Vector3(x, hl.y + 0.25, z));
      ctx.updaters.push((time) => { m.position.y = hl.y + 0.06 + Math.sin(time * 2 + i) * 0.03; const a = time * 0.8 + i; m.rotation.y = t.t === 'gear' ? a - 0.36 * Math.sin(2 * a) : a;   // gear shows its front and back longer than its thin side
        hl.mat.opacity = 0.28 + 0.1 * Math.sin(time * 2 + i); });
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
