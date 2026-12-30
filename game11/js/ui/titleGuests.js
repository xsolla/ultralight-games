/* Rogue Dice Caves — monsters that visit the title screen and do as they please.
 *
 *   const g = new RDC.TitleGuests({ cr, view, dice(): the Dice3D, kick(): someone hit the dice });
 *   g.update(dt) every frame   g.tap(x, y, r) true if a monster was there (pixels, r: how near)   g.scatter() the player leaves   g.dispose()
 *   g.start('duel', ['bat', 'slime'])   a certain scene now    g.hold = true   nobody comes by itself (for tests)
 *   g.busy   someone is here
 * One scene at a time, with one or two monsters. A scene is a generator: every yield waits for the next frame and
 * gives its dt, so a scene that is dropped halfway simply never goes on. */
(function (root) {
  'use strict';
  const RDC = root.RDC, THREE = root.THREE, PI = Math.PI;
  // How each one gets about. Golem, Shaman and Witch stand where they appear.
  const MOVE = { slime: 'hop', spider: 'walk', hound: 'walk', crab: 'side', puff: 'fly', bat: 'fly', wisp: 'fly', spirit: 'fly', lizard: 'walk', cobra: 'walk', gremlin: 'walk' };
  const SPEED = { slime: 0.75, spider: 0.8, hound: 1.15, crab: 0.8, puff: 0.7, bat: 1.4, wisp: 1.0, spirit: 0.8, lizard: 0.75, cobra: 0.8, gremlin: 0.95 };
  const REACH = { slime: 1.2, spider: 0.85, golem: 1.6, puff: 1.0, shaman: 1.5, bat: 1.0, hound: 1.3, wisp: 1.4, crab: 1.2, spirit: 1.5, lizard: 1.5, witch: 1.5, cobra: 1.2, gremlin: 1.5 };   // metres in front of it that an attack lands
  const HOP = 0.62;
  let Z = -2.6;   // how far they come; farther in a wide window, where the big button is in the way
  const ALL = new Proxy({}, { get: () => true });   // "every one-time effect has already happened"
  const rnd = (a, b) => a + Math.random() * (b - a), chance = (p) => Math.random() < p, any = (list) => list[Math.floor(Math.random() * list.length)];
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function* wait(sec) { while (sec > 0) sec -= yield; }
  function* all(...list) {
    list = list.filter(g => !g.next(0).done);
    while (list.length) { const dt = yield; list = list.filter(g => !g.next(dt).done); }
  }
  function* after(sec, gen) { yield* wait(sec); yield* gen; }

  class TitleGuests {
    constructor(o) {
      this.o = o; this.cr = o.cr; this.view = o.view; this.shape = o.view.shape;
      this.list = []; this.gen = null; this.pause = 2; this.hold = false; this.last = '';
      this.v3 = new THREE.Vector3();
      this.env = null;
      for (const m of this.view.envMaterials) if (m.envMap) { this.env = m.envMap; break; }
      this.floor = this.sampleFloor();
    }
    get busy() { return this.list.length > 0; }

    // The floor as a grid measured once: asking the cave for every step would be slow.
    sampleFloor() {
      const S = 0.2, X0 = -4.4, Z0 = -this.shape.D - 2.6, nx = 45, nz = Math.ceil((1.4 - Z0) / S) + 1, g = new Float32Array(nx * nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = this.shape.floorAt(X0 + i * S, Z0 + j * S) || 0;
      return (x, z) => {
        const fx = Math.max(0, Math.min(nx - 1.001, (x - X0) / S)), fz = Math.max(0, Math.min(nz - 1.001, (z - Z0) / S)), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, k = j * nx + i;
        return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + nx] * (1 - a) + g[k + nx + 1] * a) * b;
      };
    }

    // --- Where ---

    // Half of what the camera sees at this depth, in metres.
    half(z) { const c = this.cr.camera; return (this.shape.cam.z - z) * Math.tan(c.fov * PI / 360) * c.aspect; }
    range(z) { return Math.max(0.5, Math.min(1.6, this.half(z) - 0.75)); }
    // Just outside the picture, or 0 when the walls are in sight and nobody can come from there.
    edge(z) { const x = this.half(z) + 0.95; return x < this.shape.halfWidth(z, 0.4) + 0.5 ? x : 0; }
    toCam(x, z) { return Math.atan2(this.shape.cam.x - x, this.shape.cam.z - z); }

    // --- Who ---

    pick(ok) {
      const pool = Object.values(RDC.Monsters.defs).filter(d => d.id !== this.last && (!ok || ok(d.id)));
      const w = pool.map(d => (d.elite ? 0.7 : d.biome === this.view.biome.id ? 3 : 1));
      let r = Math.random() * w.reduce((a, b) => a + b, 0);
      return pool[Math.max(0, w.findIndex(k => (r -= k) < 0))].id;
    }
    add(id, index) {
      const m = RDC.Monsters.create(id, { parent: this.view.group, position: new THREE.Vector3(0, this.floor(0, Z), Z), faceTo: this.shape.cam, biome: this.view.biome, theme: this.view.theme,
        seed: 1 + Math.floor(Math.random() * 9999), index: index || 0, envMap: this.env, floorAt: this.floor, quality: this.cr.quality });
      const g = { id, m, move: MOVE[id], x: 0, z: Z, yaw: 0, hop: 0, pokes: 0, turn: m.turn || 0, ready: false, gone: 0, dead: false };
      // It moves about, so the floor is looked up where it is now.
      m.floorHeight = (x, z) => { const c = Math.cos(g.yaw), s = Math.sin(g.yaw), p = m.group.position; return this.floor(p.x + x * c + z * s, p.z - x * s + z * c) - p.y; };
      m.group.visible = false;
      // Its shaders are prepared in the background, so the picture does not stop when it comes in.
      const T = this.cr.bloom && RDC.CaveRenderer.QUALITY[this.cr.quality].bloom && this.cr.bloom.targets, r = this.cr.renderer;
      try { if (T) r.setRenderTarget(T.scene); g.compiled = r.compileAsync(m.group, this.cr.camera, this.cr.scene); } catch (e) { g.compiled = Promise.resolve(); }
      if (T) r.setRenderTarget(null);
      const done = () => { g.ready = true; };
      g.compiled.then(done, done);
      this.list.push(g);
      return g;
    }
    remove(g) {
      const i = this.list.indexOf(g);
      if (i >= 0) this.list.splice(i, 1);
      g.m.group.removeFromParent();
      const end = () => g.m.dispose();   // not while its shaders are still being prepared
      g.compiled.then(end, end);
    }

    // --- Moving: feet that stand on the floor stay there while the body goes on; the legs then step by themselves ---

    put(g, x, z, yaw) { g.x = x; g.z = z; g.yaw = yaw; this.place(g); }
    place(g) { g.m.group.position.set(g.x, this.floor(g.x, g.z) + g.hop, g.z); g.m.group.rotation.y = g.yaw; }
    go(g, x, z, yaw) {
      const p = g.m.group.position, k = g.m.size || 1, a = g.yaw, x0 = p.x, y0 = p.y, z0 = p.z;
      this.put(g, x, z, yaw);
      const c = Math.cos(a), s = Math.sin(a), d = Math.cos(yaw), e = Math.sin(yaw), dy = (y0 - p.y) / k;
      const fix = (v) => {
        const wx = x0 + (v.x * c + v.z * s) * k - x, wz = z0 + (v.z * c - v.x * s) * k - z;
        v.x = (wx * d - wz * e) / k; v.z = (wx * e + wz * d) / k;
        if (v.y !== undefined) v.y += dy;
      };
      const w = g.m.walker;
      if (w) { fix(w); for (const f of w.feet) { fix(f.p); if (f.k < 1) fix(f.from); } }
      if (g.id === 'spider') for (const l of g.m.legs) { fix(l.foot); l.foot.y = Math.max(0, l.foot.y); if (l.step) { fix(l.step.from); fix(l.step.to); } }
    }
    *walk(g, x, z, fast) {
      const speed = SPEED[g.id] * (fast || 1);
      let v = 0, t = 0;
      if (Math.hypot(x - g.x, z - g.z) < 0.25) return;   // not worth turning around for
      if (g.m.turn !== undefined) g.m.turn = 0;   // the Hound stands at an angle but runs straight
      for (;;) {
        const dt = yield, dx = x - g.x, dz = z - g.z, left = Math.hypot(dx, dz);
        if (left < 0.04) break;
        if (g.m.anim !== 'idle') { v = 0; g.hop = 0; this.place(g); continue; }   // someone poked it
        let to = Math.atan2(dx, dz);
        // A crab goes sideways and keeps its eyes on the player.
        if (g.move === 'side') { const cam = this.toCam(g.x, g.z); to = Math.abs(wrap(to - PI / 2 - cam)) < Math.abs(wrap(to + PI / 2 - cam)) ? to - PI / 2 : to + PI / 2; }
        const off = wrap(to - g.yaw), rate = 5 * (fast || 1) * dt, yaw = g.yaw + Math.max(-rate, Math.min(rate, off));
        let want = Math.abs(off) > 0.9 ? 0 : speed * Math.min(1, 0.25 + left / 0.5);
        if (g.move === 'hop') {
          // Jumps: moves only in the air.
          t = (t + dt * Math.min(1.5, fast || 1) / HOP) % 1;
          const k = Math.min(1, t / 0.62);
          g.hop = 0.2 * Math.sin(PI * k); g.stretch = t < 0.62 ? 1 + 0.14 * Math.sin(PI * k) : 1 - 0.2 * Math.sin(PI * (t - 0.62) / 0.38);
          want = t < 0.62 ? want / 0.62 : 0; v = want;
        } else v += (want - v) * (1 - Math.exp(-dt * 8));
        const step = Math.min(left, v * dt);
        this.go(g, g.x + dx / left * step, g.z + dz / left * step, yaw);
      }
      g.hop = 0; g.stretch = 1; this.place(g);
      if (g.m.turn !== undefined) g.m.turn = g.turn;
    }
    *face(g, yaw, rate) {
      for (;;) {
        const dt = yield, off = wrap(yaw - g.yaw), r = (rate || 4) * dt;
        this.go(g, g.x, g.z, g.yaw + Math.max(-r, Math.min(r, off)));
        if (Math.abs(off) <= r) return;
      }
    }
    *faceCam(g) { yield* this.face(g, this.toCam(g.x, g.z)); }
    *play(g, name) { if (g.dead) return; g.m.play(name); yield* wait(g.m.duration(name)); }

    // --- Coming and going ---

    *come(g, x, z, how) {
      const e = this.edge(z), side = x ? Math.sign(x) : any([-1, 1]);
      if (!how) how = g.move && e && chance(0.55) ? 'side' : g.move === 'fly' && chance(0.6) ? 'front' : 'pop';
      if (how === 'side' && !e) how = 'pop';
      if (how === 'side') { this.put(g, side * e, z, -side * PI / 2); g.m.group.visible = true; yield* this.walk(g, x, z); }
      else if (how === 'front') { this.put(g, 0, -this.shape.D - 2.2, 0); g.m.group.visible = true; yield* this.walk(g, 0, -this.shape.D + 0.6, 1.3); yield* this.walk(g, x, z); }
      else { this.put(g, x, z, this.toCam(x, z)); g.m.group.visible = true; yield* this.play(g, 'appear'); }
      yield* this.faceCam(g);
    }
    *leave(g, how, fast) {
      if (g.dead) { yield* wait(2.6); this.remove(g); return; }
      const e = this.edge(g.z);
      if (!how) how = g.move && e && chance(0.5) ? 'side' : g.move === 'fly' && chance(0.6) ? 'front' : 'pop';
      if (how === 'side' && !e) how = 'pop';
      if (how === 'side') yield* this.walk(g, (g.x ? Math.sign(g.x) : any([-1, 1])) * e, g.z, fast);
      else if (how === 'front') { yield* this.walk(g, 0, -this.shape.D + 0.6, fast); yield* this.walk(g, 0, -this.shape.D - 2.2, 1.3); }
      else yield* this.vanish(g);
      this.remove(g);
    }
    // Appearing, backwards.
    *vanish(g, rate) {
      while (g.m.anim !== 'idle' && !rate) yield;
      const D = g.m.duration('appear');
      g.gone = 0.001;
      while (g.gone < D) g.gone += (yield) * (rate || 1.25);
      g.m.group.visible = false; g.gone = 0;
    }

    // --- Scenes ---

    *ready() { while (!this.list.every(g => g.ready)) yield; }
    spot() { const z = Math.max(-3.8, Z + rnd(-0.5, Z < -3 ? 0 : 0.25)), r = this.range(z); return [rnd(-r, r), z]; }

    *solo(ids) {
      const g = this.add(ids[0] || this.pick());
      yield* this.ready();
      yield* this.come(g, ...this.spot());
      const tricks = ['boast', 'spin', 'dice', 'hide'].concat(g.move ? ['stroll', 'stroll'] : []);
      let was = '';
      for (let n = any([1, 2, 2, 3]); n > 0; n--) { was = any(tricks.filter(t => t !== was)); yield* wait(rnd(0.6, 1.6)); yield* this.trick(g, was); }
      yield* wait(rnd(0.5, 1.4));
      yield* this.leave(g);
    }
    *trick(g, what) {
      if (what === 'boast') { yield* this.play(g, 'attack'); if (chance(0.4)) yield* this.play(g, 'block'); }
      else if (what === 'spin') { yield* this.face(g, g.yaw + PI, 5); yield* wait(rnd(0.3, 0.9)); yield* this.face(g, g.yaw + PI, 5); yield* this.faceCam(g); }
      else if (what === 'stroll') { yield* this.walk(g, ...this.spot()); yield* this.faceCam(g); }
      else if (what === 'hide') {
        yield* this.vanish(g); yield* wait(rnd(0.5, 1.1));
        const [x, z] = this.spot(); this.put(g, x, z, this.toCam(x, z)); g.m.group.visible = true; yield* this.play(g, 'appear');
      } else if (what === 'dice') yield* this.kickDice(g);
    }
    // Goes up to a die, hits it and is startled when it jumps.
    *kickDice(g) {
      const d = any([0, 2]), p = this.o.dice().dice.player[d].to, z = Math.max(-3.8, p.z - REACH[g.id]), x = p.x;   // where the die lies, even if it still rolls
      if (g.move) yield* this.walk(g, x, z);
      else if (Math.hypot(g.x - x, g.z - z) > 0.3) { yield* this.vanish(g); this.put(g, x, z, this.toCam(x, z)); g.m.group.visible = true; yield* this.play(g, 'appear'); }
      yield* this.face(g, Math.atan2(p.x - g.x, p.z - g.z));
      yield* wait(0.4);
      if (g.dead) return;
      g.m.play('attack');
      yield* wait(RDC.BattleView.IMPACT[g.id]);
      this.o.kick();
      yield* wait(Math.max(0, g.m.duration('attack') - RDC.BattleView.IMPACT[g.id]));
      if (chance(0.6)) yield* this.play(g, 'block');
      yield* this.faceCam(g);
    }

    // Two of a kind do the same thing side by side.
    *dance(ids) {
      const id = ids[0] || this.pick(k => !RDC.Monsters.defs[k].elite), a = this.add(id, 0), b = this.add(id, 1), r = Math.min(0.85, this.range(Z));
      yield* this.ready();
      const how = MOVE[id] && this.edge(Z) && chance(0.6) ? 'side' : 'pop';
      yield* all(this.come(a, -r, Z, how), this.come(b, r, Z, how));
      yield* wait(0.5);
      const both = (f) => all(f(a), f(b));
      yield* both(g => this.play(g, 'block'));
      yield* both(g => this.face(g, g.yaw + PI, 6)); yield* both(g => this.face(g, g.yaw + PI, 6));
      yield* all(this.play(a, 'attack'), after(0.35, this.play(b, 'attack')));
      if (MOVE[id]) { yield* all(this.walk(a, r, Math.max(-3.8, Z - 0.45)), this.walk(b, -r, Z + 0.35)); yield* both(g => this.faceCam(g)); }
      yield* both(g => this.play(g, 'block'));
      yield* wait(0.5);
      yield* all(this.leave(a, how), this.leave(b, how));
    }

    // One runs across the cave, the other is after it.
    *chase(ids) {
      const runs = (k) => !!MOVE[k] && k !== 'crab', a = this.add(ids[0] || this.pick(runs)), b = this.add(ids[1] || this.pick(k => runs(k) && k !== a.id), 1), side = any([-1, 1]);
      yield* this.ready();
      const cross = function* (me, g, z, from) {
        const e = me.edge(z);
        me.put(g, from * e, z, -from * PI / 2); g.m.group.visible = true;
        yield* me.walk(g, -from * e, z, 1.9 / SPEED[g.id]);
      };
      yield* all(cross(this, a, Z, side), after(0.8, cross(this, b, Z - 0.15, side)));
      // And back, with the roles changed.
      if (chance(0.6)) { yield* wait(0.7); yield* all(cross(this, b, Z - 0.1, -side), after(0.7, cross(this, a, Z + 0.1, -side))); }
      this.remove(a); this.remove(b);
    }

    // They quarrel until one has had enough.
    *duel(ids) {
      const a = this.add(ids[0] || this.pick()), b = this.add(ids[1] || this.pick(k => k !== a.id), 1), r = Math.min(1, this.range(Z));
      yield* this.ready();
      yield* all(this.come(a, -r, Z), after(rnd(0.2, 0.9), this.come(b, r, Z)));
      yield* all(this.face(a, PI / 2), this.face(b, -PI / 2));
      yield* wait(0.5);
      let from = a, to = b;
      if (chance(0.5)) [from, to] = [to, from];
      const n = any([2, 3, 3]);
      for (let i = 1; i <= n && !a.dead && !b.dead; i++) {
        from.m.play('attack');
        yield* wait(RDC.BattleView.IMPACT[from.id]);
        const end = i === n && chance(0.35);
        if (to.dead) break;
        if (end) { to.dead = true; to.m.play('death'); RDC.sfx('monster_death', 0.4); }
        else if (chance(0.35)) { to.m.play('block'); RDC.sfx('block_hit', 0.4); }
        else { to.m.play('hit'); RDC.sfx('hit_light', 0.4); }
        yield* wait(Math.max(0.6, from.m.duration('attack') - RDC.BattleView.IMPACT[from.id]) + 0.25);
        [from, to] = [to, from];
      }
      // Whoever was hit last runs away.
      const loser = from, winner = to;
      yield* all(this.leave(loser, loser.move ? 'side' : 'pop', 1.8), after(0.4, this.faceCam(winner)));
      yield* this.play(winner, 'block');
      yield* wait(0.4);
      yield* this.leave(winner);
    }

    start(act, ids) {
      for (const g of this.list.slice()) this.remove(g);
      Z = this.cr.camera.aspect > 1.1 ? -3.75 : -2.6;
      this.act = act; this.gen = this[act](ids || []);
      this.gen.next(0);
      if (this.list.length) this.last = this.list[0].id;
    }
    next() {
      const acts = ['solo', 'solo', 'solo', 'duel', 'duel', 'dance'].concat(this.edge(Z) ? ['chase', 'chase'] : []);
      this.start(any(acts.filter(a => a === 'solo' || a !== this.act)));
    }

    // --- The player ---

    tap(cx, cy, r) {
      const el = this.cr.canvas.getBoundingClientRect();
      let best = null, near = r;
      for (const g of this.list) {
        if (g.dead || g.gone || !g.m.group.visible || g.m.anim === 'appear') continue;
        const p = this.v3.copy(g.m.tapCenter()).project(this.cr.camera), d = Math.hypot((p.x * 0.5 + 0.5) * el.width + el.left - cx, (-p.y * 0.5 + 0.5) * el.height + el.top - cy);
        if (p.z < 1 && d < near) { near = d; best = g; }
      }
      if (!best) return false;
      if (++best.pokes < 3) { best.m.play('hit'); RDC.sfx('hit_light'); return true; }
      best.dead = true; best.hop = 0; this.place(best); best.m.play('death'); RDC.sfx('monster_death');
      this.gen = all(...this.list.map(g => this.leave(g, g === best ? '' : 'pop')));
      this.gen.next(0);
      return true;
    }
    // The camera is about to fly through: everyone gets out of the way.
    scatter() { this.hold = true; this.gen = all(...this.list.filter(g => !g.dead).map(g => this.vanish(g, 4))); this.gen.next(0); }

    update(dt) {
      if (this.gen) { if (this.gen.next(dt).done) { this.gen = null; for (const g of this.list.slice()) this.remove(g); this.pause = rnd(1.5, 4); } }
      else if (!this.hold && (this.pause -= dt) <= 0) this.next();
      for (const g of this.list) {
        const m = g.m;
        if (!m.group.visible) continue;
        if (g.gone) { m.anim = 'appear'; m.queued = null; m.fired = ALL; m.animT = Math.max(0, m.duration('appear') - g.gone - 0.001) - dt; }
        m.update(dt);
        if (g.stretch && m.anim === 'idle') { m.rig.scale.y *= g.stretch; m.rig.scale.x /= Math.sqrt(g.stretch); m.rig.scale.z /= Math.sqrt(g.stretch); }
      }
    }
    dispose() { this.gen = null; for (const g of this.list.slice()) this.remove(g); }
  }

  RDC.TitleGuests = TitleGuests;
})(typeof window !== 'undefined' ? window : globalThis);
