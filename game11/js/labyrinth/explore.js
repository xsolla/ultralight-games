/* Rogue Dice Caves — the rules of exploring a labyrinth (GDD 3.5 and 4). No three.js.
 *
 *   const e = new RDC.Explore({ lab, hp })   or   new RDC.Explore({ state })     hp: the health the hero comes with
 *   Health lasts from level to level: Explore.REST is added after a finished one, and after a defeat
 *   the hero has what he came with again, but at least Explore.WAKE (js/game.js does both)
 *   e.kind(dir)      'open' | 'blasted' | 'door' | 'crack' | 'wall' (a cave is behind it) | 'rock'
 *   An opened door is an 'open' side that remembers its color: e.opened(dir).
 *   e.move(dir)  e.take(i)  e.drop(slot)  e.use(slot)  e.bomb(slot, dir)  e.smoke(slot, dir)  e.fight(won, cost)  e.openChest()
 * Meeting enemies is not a battle yet: potions and smoke bombs still work, everything else waits.
 * Every action returns { ok: true, ... } or { ok: false, why }. e.s is plain data and can be saved as it is. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const SLOTS = 4, HEAL = 25, REST = 10, WAKE = 50;
  const no = (why, more) => Object.assign({ ok: false, why }, more), yes = (more) => Object.assign({ ok: true }, more);

  class Explore {
    constructor(o) {
      if (o.state) { this.s = o.state; return; }
      const lab = o.lab, first = lab.caves[0];
      // Face a passage, with solid wall behind if possible.
      const open = [0, 1, 2, 3].filter(d => first.side[d] === 'open');
      const heading = open.find(d => !first.side[(d + 2) % 4]);
      this.s = { lab, at: 0, heading: heading === undefined ? open[0] : heading, from: null, hp: o.hp || 100, max: 100, weapon: null, armor: null,
        slots: [null, null, null, null], seen: { 0: true }, over: null, steps: 0, wins: 0 };
    }

    cave(id) { return this.s.lab.caves[id === undefined ? this.s.at : id]; }
    beside(dir, id) { return RDC.Labyrinth.beside(this.s.lab, id === undefined ? this.s.at : id, dir); }
    kind(dir, id) {
      const v = this.cave(id).side[dir];
      if (v === 'open' || v === 'blasted' || v === 'crack') return v;
      if (v && v.startsWith('open:')) return 'open';
      if (v && v.startsWith('door:')) return 'door';
      return this.beside(dir, id) ? 'wall' : 'rock';
    }
    color(dir, id) { return this.cave(id).side[dir].slice(5); }
    opened(dir, id) { const v = this.cave(id).side[dir]; return !!v && v.startsWith('open:'); }
    passable(dir, id) { const k = this.kind(dir, id); return k === 'open' || k === 'blasted'; }
    setSide(id, dir, v) { this.cave(id).side[dir] = v; this.beside(dir, id).side[(dir + 2) % 4] = v; }
    get seenCount() { return Object.keys(this.s.seen).length; }
    get percent() { return Math.floor(this.seenCount / this.s.lab.caves.length * 100); }
    get enemy() { return this.cave().enemy; }

    // --- Moving ---

    move(dir) {
      const s = this.s;
      if (s.over) return no('over');
      if (this.enemy) return no('enemy');
      const k = this.kind(dir);
      if (k === 'door') return no('door', { color: this.color(dir), slot: s.slots.findIndex(t => t && t.t === 'key' && t.color === this.color(dir)) });
      if (!this.passable(dir)) return no(k);
      return this.step(dir);
    }
    step(dir) {
      const s = this.s;
      const to = this.beside(dir).id, first = !s.seen[to];
      s.from = s.at; s.at = to; s.heading = dir; s.seen[to] = true; s.steps++;
      return yes({ first, enemy: this.enemy });
    }

    // The result of a battle; cost is the health lost in it.
    fight(won, cost) {
      if (!this.enemy) return no('nobody');
      if (!won) { this.s.hp = 0; this.s.over = 'lost'; return yes(); }
      this.s.hp = Math.max(1, this.s.hp - (cost || 0));
      this.cave().enemy = null;
      this.s.wins++;
      return yes();
    }

    // --- Smoke bombs (GDD 4.6) ---

    // Open passages out of here; back is the cave the player came from.
    exits() { return [0, 1, 2, 3].filter(d => this.passable(d)).map(d => ({ dir: d, back: this.beside(d).id === this.s.from })); }
    // Going back is free. In any other passage each enemy lands a hit of (die) + 1, less armor. It never kills.
    smoke(slot, dir) {
      const s = this.s, t = s.slots[slot], en = this.enemy, exit = this.exits().find(x => x.dir === dir);
      if (!t || t.t !== 'smoke' || !exit) return no('nothing');
      if (!en) return no('nosmoke');
      if (en.elite) return no('boss');
      const rng = RDC.Rng.derive(s.lab.seed || 1, 'smoke' + s.steps), g = s.armor ? RDC.GEAR[s.armor] : null;
      let hurt = 0;
      if (!exit.back) for (let i = 0; i < en.count; i++) hurt += Math.max(1, rng.int(1, 6) + 1 - ((g && g.armor) || 0));
      hurt = Math.min(hurt, s.hp - 1);
      s.hp -= hurt;
      s.slots[slot] = null;
      return Object.assign(this.step(dir), { hurt, back: exit.back });
    }

    // --- Things ---

    freeSlot() { return this.s.slots.indexOf(null); }
    take(i) {
      const s = this.s, c = this.cave(), t = c.things[i];
      if (!t) return no('nothing');
      if (this.enemy) return no('enemy');
      if (t.t === 'gear') {
        const slot = RDC.GEAR[t.id].slot, old = s[slot];
        s[slot] = t.id;
        // The old piece stays in the cave, in the same place.
        if (old) c.things[i] = { t: 'gear', id: old }; else c.things.splice(i, 1);
        return yes({ thing: t, old });
      }
      const slot = this.freeSlot();
      if (slot < 0) return no('full');
      c.things.splice(i, 1);
      s.slots[slot] = t;
      return yes({ thing: t, slot });
    }
    drop(slot) {
      const t = this.s.slots[slot];
      if (!t) return no('nothing');
      if (this.enemy) return no('enemy');
      this.cave().things.push(t);
      this.s.slots[slot] = null;
      return yes({ thing: t });
    }

    // Use what is in a slot. A bomb only answers where it can go: call bomb() with a direction.
    // A smoke bomb does the same: call smoke().
    use(slot) {
      const s = this.s, t = s.slots[slot];
      if (!t) return no('nothing');
      if (t.t === 'smoke') return !this.enemy ? no('nosmoke') : this.enemy.elite ? no('boss') : yes({ smoke: this.exits() });
      if (this.enemy && t.t !== 'potion') return no('enemy');
      if (t.t === 'potion') {
        if (s.hp >= s.max) return no('healthy');
        const was = s.hp;
        s.hp = Math.min(s.max, s.hp + HEAL);
        s.slots[slot] = null;
        return yes({ healed: s.hp - was });
      }
      if (t.t === 'key') {
        const dir = [0, 1, 2, 3].find(d => this.kind(d) === 'door' && this.color(d) === t.color);
        if (dir === undefined) return no('nodoor', { color: t.color });
        this.setSide(s.at, dir, 'open:' + t.color);
        s.slots[slot] = null;
        // A cracked wall may be behind this door, and its bomb already wasted.
        return yes({ opened: dir, charge: this.offerCharge() });
      }
      const targets = this.targets(slot);
      return targets.length ? yes({ targets }) : no(t.t === 'charge' ? 'nocrack' : 'nowall');
    }

    // Walls here that this bomb can break. The small charge works only on cracked walls.
    targets(slot) {
      const t = this.s.slots[slot];
      return [0, 1, 2, 3].filter(d => { const k = this.kind(d); return k === 'crack' || (k === 'wall' && t && t.t === 'bomb'); });
    }
    bomb(slot, dir) {
      const t = this.s.slots[slot];
      if (this.enemy) return no('enemy');
      if (!t || (t.t !== 'bomb' && t.t !== 'charge') || !this.targets(slot).includes(dir)) return no('nowall');
      this.setSide(this.s.at, dir, 'blasted');
      this.s.slots[slot] = null;
      return yes({ opened: dir, charge: this.offerCharge() });
    }

    // --- Protection from dead ends (GDD 3.5) ---

    reach() {
      const seen = new Set([this.s.at]), queue = [this.s.at];
      while (queue.length) { const id = queue.shift(); for (let d = 0; d < 4; d++) if (this.passable(d, id)) { const n = this.beside(d, id).id; if (!seen.has(n)) { seen.add(n); queue.push(n); } } }
      return seen;
    }
    // When no bomb is left and a cracked wall still closes the way, a small charge
    // appears where the bomb for that wall was found. Returns that cave, or null.
    offerCharge() {
      const s = this.s, open = this.reach(), blast = (t) => t && (t.t === 'bomb' || t.t === 'charge');
      if (s.slots.some(blast)) return null;
      for (const id of open) if (this.cave(id).things.some(blast)) return null;
      for (const c of s.lab.caves) {
        const d = c.side.indexOf('crack');
        if (d < 0 || !open.has(c.id) || open.has(this.beside(d, c.id).id)) continue;
        const home = this.home(this.beside(d, c.id).zone - 1);
        if (!open.has(home)) continue;
        this.cave(home).things.push({ t: 'charge' });
        return home;
      }
      return null;
    }
    // The last cave of a zone, where its key or bomb lay at the start: core caves of a zone are numbered along the path.
    home(zone) { return this.s.lab.caves.reduce((m, c) => (c.core && c.zone === zone && c.id > m ? c.id : m), -1); }

    openChest() {
      if (!this.cave().chest) return no('nothing');
      if (this.enemy) return no('enemy');
      this.s.over = 'won';
      return yes({ bonus: this.seenCount === this.s.lab.caves.length });
    }

    // --- What the screens need ---

    // Passages of this cave that lead to living enemies: [{ dir, id, count, elite }]
    danger() {
      const out = [];
      for (let d = 0; d < 4; d++) if (this.passable(d)) { const e = this.beside(d).enemy; if (e) out.push({ dir: d, id: e.id, count: e.count, elite: e.elite }); }
      return out;
    }
  }

  Object.assign(Explore, { SLOTS, REST, WAKE });
  RDC.Explore = Explore;
})(typeof window !== 'undefined' ? window : globalThis);
