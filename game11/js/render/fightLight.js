/* Rogue Dice Caves — the light of a fight (GDD 10.2). When a battle starts the cave dims and its three point lights
 * move to the monsters and play one of several schemes; strong hits flash on the walls; afterwards all goes back.
 * No light is added: the renderer's own three are borrowed, so nothing is compiled again and a frame costs the same.
 *
 *   const f = cr.fight;                 made by RDC.CaveRenderer, which also calls f.update(dt)
 *   f.begin({ seed, enemy, scheme })    the bosses have their own schemes; scheme: a name, for tests
 *   f.mood(me, foe)                     health left of both sides, 0..1; some schemes follow it
 *   f.flash({ p, color, power, sec })   a burst of light at a point
 *   f.end()                             the light of the cave comes back;  f.cut() at once */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const IN = 1.5, OUT = 1.1, PAST = 4;   // seconds to change the light and back; how many of the last schemes are not used again
  const clamp = (v) => Math.max(0, Math.min(1, v)), smooth = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
  // Black basalt needs more light than snow. other: a color that is rare in this biome, so the fight stands out.
  const LAND = { crystal: { power: 1, other: '#ff8a4a' }, mushroom: { power: 1, other: '#c25cff' }, ember: { power: 1.5, other: '#4a86ff' }, frozen: { power: 0.3, other: '#ff6fae' } };

  // hemi: strength of the light from all around, and its color (mixed in by tint). glow: strength of the light that crystals
  // and lava throw on the rock. lamps: [x, y, z, color, power, reach]; the monsters stand at z = -2.4, the player at z > 1.
  // Colors: main, accent = the crystals of this cave; other = see LAND. wall: a color over that
  // light, as strong as walls says. move(t, L, o) changes the lamps every frame.
  // Pale bodies turn white in a light that suits the others.
  const PALE = { witch: 0.3, puff: 0.6, slime: 0.8, golem: 0.8 };

  const SCHEMES = {
    // One pale light from above; the rest of the cave falls back into the dark.
    spot: { hemi: 0.16, glow: 0.22, tint: 0.3, color: '#5a6a9a', lamps: [[0, 2.5, -2.0, '#ffe2b4', 85, 4.4], [0, 0.7, -4.4, 'main', 7, 6], [0, 1.6, 0.6, '#ffd9b0', 2.5, 4]] },
    // Two colors meet on the monsters, one from each side.
    duel: { hemi: 0.22, glow: 0.3, tint: 0.2, color: 'main', lamps: [[-2.2, 1.6, -1.2, 'other', 62, 8], [2.2, 1.6, -1.2, 'main', 40, 8], [0, 2.6, 0.2, '#fff0dc', 5, 7]] },
    // A strong light behind the monsters: bright edges and a glowing back wall.
    back: { hemi: 0.24, glow: 0.35, tint: 0.35, color: 'main', wall: 'accent', walls: 0.4, lamps: [[0, 1.7, -4.0, 'main', 75, 8], [0, 3.0, -3.0, 'accent', 45, 7], [0, 1.9, 0.6, '#ffeeda', 7, 6]] },
    // A torch in the player's hand: warm, near and never still.
    torch: { hemi: 0.2, glow: 0.4, tint: 0.5, color: '#8a5230', wall: '#ff8a3c', walls: 0.75, lamps: [[-0.8, 1.5, -0.5, '#ff8f3a', 46, 7.5], [1.7, 0.7, -3.4, 'main', 9, 6], [0, 2.8, -2.0, '#ffa860', 14, 6]],
      move(t, L, o) { const k = 0.86 + 0.09 * Math.sin(t * 9.1) + 0.07 * Math.sin(t * 14.7 + 2) + 0.05 * Math.sin(t * 23.3); L[0].k = k; L[2].k = k; L[0].x += 0.12 * Math.sin(t * 2.3); L[0].y += 0.07 * Math.sin(t * 5.1); o.pulse = 0.4 * (k - 0.86); } },
    // Two colored lights circle the monsters, and shadows wander over the walls.
    orbit: { hemi: 0.2, glow: 0.28, tint: 0.25, color: 'accent', lamps: [[0, 1.6, -2.2, 'main', 36, 8], [0, 1.6, -2.2, 'other', 54, 8], [0, 2.7, -0.4, '#fff0e0', 8, 7]],
      move(t, L) { for (let i = 0; i < 2; i++) { const a = t * 0.75 + i * Math.PI; L[i].x += Math.cos(a) * 2.1; L[i].z += Math.sin(a) * 1.6; L[i].y += 0.5 * Math.sin(a * 2 + 1); } } },
    // Light from the floor, as from a crack in the ground: the shadows point up.
    floor: { hemi: 0.18, glow: 0.35, tint: 0.35, color: 'main', wall: 'accent', walls: 0.5, lamps: [[-1.2, 0.5, -1.35, 'main', 13, 8], [1.2, 0.5, -1.35, 'accent', 16, 8], [0, 2.4, -3.7, 'other', 26, 7]],
      move(t, L) { L[0].k = 0.85 + 0.15 * Math.sin(t * 1.3); L[1].k = 0.85 + 0.15 * Math.sin(t * 1.3 + 2.6); } },
    // Cold and dim, with soft far lightning every few seconds.
    storm: { hemi: 0.26, glow: 0.3, tint: 0.8, color: '#6a7ea6', wall: '#9ab4e0', walls: 0.85, lamps: [[0.6, 2.9, -1.0, '#b4c8f0', 38, 7], [-2.0, 2.7, -3.0, '#dfe9ff', 5, 9], [0, 1.0, -4.3, '#7f9cd8', 9, 6]],
      move(t, L, o) {
        const n = Math.floor(t / 4.6), at = t - n * 4.6 - 1.2 - 2 * o.rnd(n), b = at < 0 ? 0 : Math.min(1, at / 0.05) * Math.exp(-at * 4) + (at > 0.3 ? 0.7 * Math.min(1, (at - 0.3) / 0.05) * Math.exp(-(at - 0.3) * 3.5) : 0);
        if (o.rnd(n + 50) < 0.5) L[1].x = -L[1].x;
        L[1].k = 14 * b; o.sky = 0.8 * b; o.pulse = 1.1 * b;
      } },
    // A red heart beats in the cave; faster when one side is close to its end.
    heart: { hemi: 0.24, glow: 0.4, tint: 0.7, color: '#a02840', wall: '#ff3048', walls: 0.85, lamps: [[0, 1.4, -3.9, '#ff2f45', 60, 8], [0, 2.7, -0.4, '#ffd0b8', 20, 7], [0, 0.6, -0.6, '#ff3a50', 9, 6]],
      move(t, L, o) { const p = o.beat % 1, b = Math.min(1, p / 0.05) * Math.exp(-p * 7) + 0.7 * Math.exp(-Math.abs(p - 0.27) * 14); L[0].k = 0.5 + 0.7 * b; L[2].k = 0.4 + 0.9 * b; o.pulse = 0.5 * b; } },
    // The bosses color the whole cave, and more so the weaker they are.
    golem: { boss: true, hemi: 0.3, glow: 0.7, tint: 0.85, color: '#c0502a', wall: '#ff6a2c', walls: 0.8, lamps: [[-1.9, 0.7, -1.5, '#ff6a24', 28, 8], [1.9, 0.7, -1.5, '#ff8a34', 28, 8], [0, 3.0, -0.8, '#ffdcb4', 20, 8]],
      move(t, L, o) { const b = 0.5 + 0.5 * Math.sin(t * 1.5), a = 0.7 + 0.8 * o.rage; L[0].k = a * (0.75 + 0.35 * b); L[1].k = a * (1.1 - 0.35 * b); o.pulse = 0.6 * o.rage * b; } },
    spirit: { boss: true, hemi: 0.26, glow: 0.7, tint: 0.85, color: '#5a34c8', wall: '#9a50ff', walls: 0.8, lamps: [[0, 1.7, -4.0, '#8a4cff', 60, 9], [0, 1.4, -2.2, '#2fffd0', 34, 7], [0, 2.8, -0.3, '#d8ccff', 15, 7]],
      move(t, L, o) { L[1].x += 2.0 * Math.cos(o.turn); L[1].z += 1.5 * Math.sin(o.turn); L[0].k = 0.8 + 0.6 * o.rage + 0.15 * Math.sin(t * 1.4); o.pulse = 0.5 * o.rage; } },
  };
  const NAMES = Object.keys(SCHEMES).filter(n => !SCHEMES[n].boss);

  class FightLight {
    constructor(cr) {
      this.cr = cr; this.on = false; this.k = 0; this.t = 0; this.name = null; this.past = []; this.hit = null; this.v = new THREE.Vector3();
      this.sky = new THREE.Color(); this.tone = new THREE.Color(); this.wall = new THREE.Color(); this.white = new THREE.Color(1, 1, 1);
    }

    begin(o) {
      const view = this.cr.view, own = SCHEMES[o.enemy] && SCHEMES[o.enemy].boss ? o.enemy : null, rng = RDC.Rng.derive(o.seed >>> 0, 'fightLight');
      const name = this.name = SCHEMES[o.scheme] ? o.scheme : own || rng.pick(NAMES.filter(n => !this.past.includes(n)));
      if (!own) { this.past.push(name); if (this.past.length > PAST) this.past.shift(); }
      const s = this.s = SCHEMES[name], land = LAND[view.biome.id] || LAND.crystal, th = view.theme;
      this.power = land.power * (PALE[o.enemy] || 1);
      const color = (c) => new THREE.Color(c === 'main' ? th.crystal[0] : c === 'accent' ? th.accent : c === 'other' ? land.other : c);
      this.lamps = s.lamps.map(l => { const at = this.free(l[0], l[1], l[2]); return { at, x: at.x, y: at.y, z: at.z, color: color(l[3]), power: l[4] * this.power, far: l[5], k: 1 }; });
      this.color = color(s.color); this.wallTo = s.wall ? color(s.wall) : this.white;
      const salt = rng.int(1, 1e6);
      this.o = { sky: 0, pulse: 0, rage: 0, beat: 0, turn: 0, rnd: n => RDC.Rng.derive(salt, 'n' + n).next() };
      if (this.seed !== view.seed) this.k = 0;
      this.seed = view.seed; this.on = true; this.t = 0; this.me = this.foe = 1; this.hit = null;
    }
    end() { this.on = false; }
    cut() { this.on = false; if (this.k > 0) this.restore(); }
    mood(me, foe) { this.me = clamp(me); this.foe = clamp(foe); }

    flash(o) {
      if (!this.on) return;
      const p = this.free(o.p.x, o.p.y, o.p.z);
      this.hit = { p, color: new THREE.Color(o.color), power: (o.power || 1) * (this.cr.calm ? 0.35 : 1), sec: o.sec || 0.5, t: 0 };
    }

    // A lamp inside the rock would light nothing: bring it toward the middle until there is air around it.
    free(x, y, z) {
      const sh = this.cr.view.shape, p = new THREE.Vector3(x, y, z), mid = new THREE.Vector3(0, 1.4, -1.5);
      for (let i = 0; i < 14 && sh.sample(p.x, p.y, p.z) > -0.3; i++) p.lerp(mid, 0.12);
      return p;
    }

    update(dt) {
      const cr = this.cr, view = cr.view;
      if (!this.on && this.k <= 0) return;
      // The same cave built anew (the monsters are gone) goes on with the light it had; any other has its own.
      if (!view) return;
      if (view.seed !== this.seed) { this.cut(); return; }
      this.k = clamp(this.k + (this.on ? dt / IN : -dt / OUT));
      const own = cr.points.map(p => (p.userData.base ? p.intensity : 0));   // the lights of the cave as they are now
      if (this.k <= 0) { this.restore(); own.forEach((v, i) => { cr.points[i].intensity = v; }); return; }
      const s = this.s, o = this.o, b = view.biome, L = this.lamps, k = smooth(this.k), still = cr.calm;
      this.t += dt;
      // How far the fight is, moving slowly so that nothing jumps.
      const near = Math.min(this.me, this.foe);
      o.rage += (1 - this.foe - o.rage) * (1 - Math.exp(-dt * 1.5)); o.beat += dt / (0.95 + 0.75 * near); o.turn += dt * (0.5 + 0.5 * o.rage);
      o.sky = o.pulse = 0;
      for (const l of L) { l.x = l.at.x; l.y = l.at.y; l.z = l.at.z; l.k = 1; }
      if (s.move && !still) s.move(this.t, L, o);
      // The burst of a hit: at once there, then fading. It borrows the third lamp, which comes back softly.
      let h = this.hit, burst = 0, third = 1;
      if (h) {
        h.t += dt; const q = h.t / h.sec;
        burst = q < 1 ? h.power * (1 - q) * (1 - q) * Math.min(1, h.t / 0.03) : 0; third = q < 1 ? 0 : smooth((q - 1) * 1.6);
        if (third >= 1) h = this.hit = null;
      }
      // First half of the change: the lights of the cave go down where they are. Second half: they come up at the monsters.
      const cave = Math.max(0, 1 - 2 * k), lamp = Math.max(0, 2 * k - 1);
      for (let i = 0; i < 3; i++) {
        const p = cr.points[i], c = view.lights[i], l = L[i];
        if (i === 2 && burst > 0) { p.position.copy(h.p); p.color.copy(h.color); p.distance = 11; p.intensity = 60 * burst * this.power; }
        else if (lamp > 0) { p.position.set(l.x, l.y, l.z); p.color.copy(l.color); p.distance = l.far; p.intensity = l.power * l.k * lamp * (i === 2 ? third : 1); }
        else if (c) { p.position.set(c.p.x, c.p.y, c.p.z); p.color.copy(c.color); p.distance = c.distance; p.intensity = own[i] * cave; }
        else p.intensity = 0;
      }
      this.tone.copy(this.color);
      if (burst > 0) this.tone.lerp(h.color, Math.min(0.7, burst * 0.6));
      const tint = Math.max(s.tint, burst * 0.6) * k;
      cr.hemi.color.set(b.hemiSky).lerp(this.tone, tint);
      cr.hemi.groundColor.set(b.hemiGround).lerp(this.tone, tint * 0.5);
      cr.hemi.intensity = b.hemiIntensity * (1 + (s.hemi + o.sky + 0.3 * burst - 1) * k);
      // The light of the crystals on the rock (baked in the rock) dims, takes the color of a boss and answers to hits.
      const g = RDC.Mat.shared;
      g.uGlowPulse.value *= 1 + (s.glow + o.pulse + 0.5 * burst - 1) * k;
      g.uGlowTint.value.copy(this.white).lerp(this.wallTo, k * (s.boss ? s.walls + 0.2 * o.rage : s.walls || 0));
    }

    // Everything as setView() left it.
    restore() {
      const cr = this.cr, view = cr.view;
      RDC.Mat.shared.uGlowTint.value.copy(this.white);
      this.hit = null; this.k = 0;
      if (view) cr.caveLights(view);
    }
  }
  FightLight.SCHEMES = SCHEMES; FightLight.NAMES = NAMES;
  RDC.FightLight = FightLight;
})(typeof window !== 'undefined' ? window : globalThis);
