/* Rogue Dice Caves — the rules of a battle (GDD 5). No three.js and no timing:
 * the screen calls these methods one by one and plays what they return.
 *
 *   const b = new RDC.Battle({ seed, level, enemy: 'slime', count: 2, deck, gear: { weapon, armor }, hp })
 *   while (b.turn()) b.place(b.turn(), cardIndex)       // six cards, one at a time
 *   b.roll()                                            // both sides, both visible
 *   b.reroll('player', 'weapon')  b.throwAgain()        // rerolls and extra enemy throws
 *   b.assign(side, [2, 0, 1])                           // which rolled die goes on card 1, 2, 3
 *   b.resolve(target)                                   // list of events, in order
 *   b.nextRound()
 * b.s is plain data (random state included), so it can be saved as it is. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const OTHER = { player: 'enemy', enemy: 'player' };

  class Battle {
    constructor(o) {
      if (o.state) { this.s = o.state; this.rng = new RDC.Rng(1); this.rng.state = this.s.rng; return; }
      this.rng = new RDC.Rng(o.seed || 1);
      const max = RDC.enemyHealth(o.enemy, o.level || 1, o.count);
      const side = (deck) => ({ deck: deck.map(id => ({ id, used: false })), strike: [], dice: null, order: null, block: 0, keep: false, absorbed: 0 });
      this.s = {
        level: o.level || 1, enemy: o.enemy, round: 1, first: this.rng.chance(0.5) ? 'player' : 'enemy', over: null,
        player: Object.assign(side(o.deck || RDC.STARTER_DECK), { hp: o.hp || 100, max: 100, gear: Object.assign({ weapon: null, armor: null }, o.gear), spent: {} }),
        foe: Object.assign(side(RDC.ENEMIES[o.enemy].deck), { throws: 0,
          units: Array.from({ length: o.count || 1 }, () => ({ hp: max, max })) }),
        rng: 0,
      };
      this.s.rng = this.rng.state;
    }

    side(name) { return name === 'player' ? this.s.player : this.s.foe; }
    get second() { return OTHER[this.s.first]; }
    living() { return this.s.foe.units.map((u, i) => (u.hp > 0 ? i : -1)).filter(i => i >= 0); }
    gear(slot) { const id = this.s.player.gear[slot]; return id ? RDC.GEAR[id] : null; }
    save() { this.s.rng = this.rng.state; }

    // --- Placing cards ---

    // Whose turn it is to place a card, or null when all six are down.
    turn() {
      const f = this.side(this.s.first).strike.length, n = this.side(this.second).strike.length;
      if (f === 3 && n === 3) return null;
      return f <= n ? this.s.first : this.second;
    }
    canPlace(name, i) {
      const s = this.side(name), c = s.deck[i];
      return !!c && !c.used && this.turn() === name && RDC.isBase(c.id) === (s.strike.length === 0);
    }
    place(name, i) {
      if (!this.canPlace(name, i)) return false;
      const s = this.side(name);
      s.deck[i].used = true;
      s.strike.push(i);
      this.save();
      return true;
    }
    cards(name) { const s = this.side(name); return s.strike.map(i => s.deck[i].id); }

    // --- Dice ---

    // On level 1 the player's dice show only 4, 5 and 6 (GDD 2.4).
    get lowest() { return this.s.level === 1 ? 4 : 1; }
    throw3(low) { low = low || 1; return [this.rng.int(low, 6), this.rng.int(low, 6), this.rng.int(low, 6)]; }
    roll() {
      const p = this.s.player, f = this.s.foe, mantle = this.gear('armor');
      p.dice = this.throw3(this.lowest); f.dice = this.throw3();
      p.order = f.order = null;
      p.spent = {};
      // One throw per living enemy; the first one is spent now.
      f.throws = Math.max(1, this.living().length - ((mantle && mantle.jam) || 0)) - 1;
      this.save();
      return { player: p.dice.slice(), enemy: f.dice.slice() };
    }
    throwAgain() {
      const f = this.s.foe;
      if (f.throws <= 0 || f.order) return null;
      f.throws--;
      f.dice = this.throw3();
      this.save();
      return f.dice.slice();
    }
    canReroll(slot) { const g = this.gear(slot), p = this.s.player; return !!(g && g.reroll && p.dice && !p.order && !p.spent[slot]); }
    // slot: 'weapon' or 'armor'; die: which one, for gear that rerolls a single die.
    reroll(slot, die) {
      if (!this.canReroll(slot)) return null;
      const p = this.s.player, g = this.gear(slot);
      if (g.reroll === 1 && !(die >= 0 && die < 3)) return null;
      p.spent[slot] = true;
      if (g.reroll === 3) p.dice = this.throw3(this.lowest); else p.dice[die] = this.rng.int(this.lowest, 6);
      this.save();
      return p.dice.slice();
    }

    // The strike with dice on cards; order[k] = index of the rolled die on card k, or null.
    strike(name, order) {
      const s = this.side(name), use = order || s.order || [null, null, null];
      return RDC.Strike.resolve(this.cards(name), use.map(k => (k === null || k === undefined ? null : s.dice[k])), name === 'player' ? s.gear : null);
    }
    assign(name, order) {
      if (order.slice().sort().join() !== '0,1,2') return false;
      this.side(name).order = order.slice();
      this.save();
      return true;
    }

    // --- The strikes land ---

    // target: index of the enemy the player chose. Returns events:
    //   { t: 'block', side, amount, total }          { t: 'pierce', side, amount, total }
    //   { t: 'hit', side, unit, amount, armor, absorbed, damage, hp, block, dead, src, card }
    //   { t: 'clash', player, enemy, winner, left }  both only defended: the Block of each, who has some left, how much
    //        (winner null: both are gone); the hit that follows has src 'clash'
    //   { t: 'strike', side }  { t: 'end', winner }  side = who acts (for block: who gains it)
    resolve(target) {
      const ev = [], S = this.s, r = { player: this.strike('player'), enemy: this.strike('enemy') };
      for (const name of [S.first, this.second]) {
        const s = this.side(name);
        s.absorbed = 0; s.keep = r[name].keep;
        if (r[name].block) { s.block += r[name].block; ev.push({ t: 'block', side: name, amount: r[name].block, total: s.block }); }
      }
      const clash = this.mayClash();
      for (const name of [S.first, this.second]) {
        this.strikeOf(name, r[name], target, ev);   // in a clash it can only break Block
        if (this.finished(ev)) break;
        const foe = OTHER[name], a = this.side(foe).absorbed;
        if (r[foe].reflect && a > 0) {
          this.deal(foe, this.randomUnit(foe), Math.max(1, Math.floor(a / 2)), ev, 'reflect');
          if (this.finished(ev)) break;
        }
      }
      if (clash) this.clash(target, ev);
      this.save();
      return ev;
    }

    // --- Shield clash (GDD 5.8): neither side played anything that deals damage ---

    // Nothing but a shield in this strike so far. Mirror Shield counts: it only answers an attack.
    onlyShield(name) {
      const c = this.cards(name).map(id => RDC.CARDS[id]);
      return c.length > 0 && c[0].type === 'defense' && !c[0].side && c.slice(1).every(m => !m.fx.some(f => f.k === 'dmg'));
    }
    mayClash() { return this.onlyShield('player') && this.onlyShield('enemy') && this.cards('player').length === 3 && this.cards('enemy').length === 3; }
    // What a clash would bring with all dice in place, for the screen: { winner, left } or null.
    clashOf(p, f) {
      if (!this.mayClash()) return null;
      const a = Math.max(0, this.s.player.block + p.block - f.pierce), b = Math.max(0, this.s.foe.block + f.block - p.pierce);
      return { winner: a > b ? 'player' : b > a ? 'enemy' : null, left: Math.abs(a - b) };
    }
    // Each shield takes the power of the other one; what is left of the stronger one hits the other side and is used up.
    clash(target, ev) {
      const p = this.s.player, f = this.s.foe, a = p.block, b = f.block, left = Math.abs(a - b), winner = a > b ? 'player' : b > a ? 'enemy' : null;
      if (!a && !b) return;
      p.block = f.block = 0;
      ev.push({ t: 'clash', player: a, enemy: b, winner, left });
      if (!winner) return;
      this.deal(winner, winner === 'enemy' ? 0 : this.living().includes(target) ? target : this.weakest(), left, ev, 'clash');
      this.finished(ev);
    }

    randomUnit(by) { return by === 'enemy' ? 0 : this.rng.pick(this.living()); }
    weakest() { const u = this.s.foe.units; return this.living().reduce((m, i) => (m < 0 || u[i].hp < u[m].hp ? i : m), -1); }

    strikeOf(name, r, target, ev) {
      ev.push({ t: 'strike', side: name, type: r.type });
      const foe = this.side(OTHER[name]), hit = new Set(), me = name === 'player';
      if (r.pierce && foe.block) {
        const n = Math.min(foe.block, r.pierce);
        foe.block -= n;
        ev.push({ t: 'pierce', side: OTHER[name], amount: n, total: foe.block });
      }
      const alive = () => (me ? this.living().length > 0 : this.s.player.hp > 0);
      if (r.type === 'attack') for (const v of r.triggers) {
        if (!alive()) return;
        let to;
        if (!me) to = [0];
        else if (r.target === 'all') to = this.living();
        else if (r.target === 'lowest') to = [this.weakest()];
        else if (r.target === 'chosen') to = [this.living().includes(target) ? target : this.weakest()];
        else to = [this.randomUnit(name)];
        for (const u of to) { hit.add(u); this.deal(name, u, v, ev, 'base', this.cards(name)[0], r.pierceAll); }
      }
      for (const s of r.sides) {
        if (!alive()) return;
        let to = [0];
        if (me) to = s.to === 'random' ? [this.randomUnit(name)] : this.living().filter(i => s.to === 'all' || !hit.has(i));
        else if (s.to === 'others' && hit.has(0)) to = [];
        for (const u of to) this.deal(name, u, s.amount, ev, 'side', s.card);
      }
    }

    deal(by, unit, amount, ev, src, card, pierceAll) {
      const foe = this.side(OTHER[by]), body = by === 'player' ? foe.units[unit] : foe;
      const g = by === 'enemy' ? this.gear('armor') : null, armor = g && g.armor ? Math.min(g.armor, amount - 1) : 0;
      const left = amount - armor, absorbed = pierceAll ? 0 : Math.min(foe.block, left), damage = left - absorbed;
      foe.block -= absorbed; foe.absorbed += absorbed;
      body.hp = Math.max(0, body.hp - damage);
      ev.push({ t: 'hit', side: by, unit, amount, armor, absorbed, damage, hp: body.hp, block: foe.block, dead: body.hp === 0, src, card });
    }

    finished(ev) {
      if (this.s.over) return true;
      if (this.s.player.hp <= 0) this.s.over = 'enemy';
      else if (!this.living().length) this.s.over = 'player';
      if (this.s.over) ev.push({ t: 'end', winner: this.s.over });
      return !!this.s.over;
    }

    // Returns { returned: true } when the whole deck comes back.
    nextRound() {
      let returned = false;
      for (const name of ['player', 'enemy']) {
        const s = this.side(name);
        if (!s.keep) s.block = 0;
        s.keep = false; s.strike = []; s.dice = null; s.order = null;
        if (s.deck.every(c => c.used)) { for (const c of s.deck) c.used = false; returned = true; }
      }
      this.s.round++;
      this.save();
      return { returned };
    }
  }

  RDC.Battle = Battle;
})(typeof window !== 'undefined' ? window : globalThis);
