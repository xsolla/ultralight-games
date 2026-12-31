/* Rogue Dice Caves — decisions of the enemy (GDD 5.10). It sees what the player
 * sees and nothing else: cards on the table, both rolls, the first side's result.
 * The same code can play the player's side, for tests and balance simulation.
 *
 *   RDC.AI.card(battle, side)    index of the card to place
 *   RDC.AI.again(battle, side)   true when another throw is worth it
 *   RDC.AI.order(battle, side)   where to put the dice
 *   RDC.AI.reroll(battle, slot)  the player's gear reroll: die index, true for all, or null */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const OTHER = { player: 'enemy', enemy: 'player' };
  const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];

  // Every possible roll of three dice once, with its weight out of 216.
  const ROLLS = [];
  for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) for (let c = b; c <= 6; c++) ROLLS.push({ d: [a, b, c], w: a === b && b === c ? 1 : a === b || b === c ? 3 : 6 });
  // A spread of rolls that is quick to try, for choosing cards.
  const FEW = [[1, 2, 5], [2, 4, 6], [1, 3, 4], [3, 5, 6], [2, 2, 3], [4, 5, 5], [1, 1, 6], [3, 4, 5], [2, 3, 6], [1, 5, 6], [4, 4, 2], [6, 6, 3]].map(d => ({ d, w: 1 }));

  // Strikes do not depend on the battle, so they are worked out once.
  let cache = new Map();
  function results(cards, gear, rolls) {
    const key = cards.join() + '|' + (gear ? gear.weapon + ',' + gear.armor : '') + '|' + rolls.length;
    let r = cache.get(key);
    if (!r) {
      if (cache.size > 6000) cache = new Map();
      const n = cards.length;
      r = rolls.map(({ d, w }) => ({ w, all: PERMS.map(p => RDC.Strike.resolve(cards, [d[p[0]], n > 1 ? d[p[1]] : null, n > 2 ? d[p[2]] : null], gear)) }));
      cache.set(key, r);
    }
    return r;
  }

  // Damage a strike would do, without rolling for random targets.
  function damage(r, foe) {
    let block = Math.max(0, foe.block - r.pierce), done = 0;
    const hp = foe.hp.slice(), hit = new Set();
    let turn = 0;
    const live = () => hp.map((h, i) => (h > 0 ? i : -1)).filter(i => i >= 0);
    const deal = (i, v, through) => {
      let n = Math.max(1, v - foe.armor);
      if (!through) { const a = Math.min(block, n); block -= a; n -= a; }
      done += Math.min(hp[i], n); hp[i] -= n;
    };
    const weakest = (l) => l.reduce((m, i) => (hp[i] < hp[m] ? i : m), l[0]);
    if (r.type === 'attack') for (const v of r.triggers) {
      const l = live();
      if (!l.length) break;
      for (const i of r.target === 'all' ? l : [r.target === 'random' ? l[turn++ % l.length] : weakest(l)]) { hit.add(i); deal(i, v, r.pierceAll); }
    }
    for (const s of r.sides) {
      const l = live();
      if (!l.length) break;
      for (const i of s.to === 'random' ? [l[turn++ % l.length]] : l.filter(j => s.to === 'all' || !hit.has(j))) deal(i, s.amount);
    }
    const left = live().length;
    return { done, kills: foe.hp.length - left, over: left === 0 };
  }

  function foeOf(b, side) {
    if (side === 'enemy') { const g = b.gear('armor'); return { hp: [b.s.player.hp], block: b.s.player.block, armor: (g && g.armor) || 0 }; }
    return { hp: b.living().map(i => b.s.foe.units[i].hp), block: b.s.foe.block, armor: 0 };
  }

  // How sure it is that the other side only defends, by the number of its cards on the table.
  const SURE = [0, 0.45, 0.75, 1];

  // What this side knows about the strike coming at it: expected damage and Block, and the chance of a shield clash.
  function threat(b, side) { const o = OTHER[side]; return Object.assign(guess(b, side), { clash: b.onlyShield(o) ? SURE[b.cards(o).length] : 0 }); }
  function guess(b, side) {
    const o = OTHER[side], s = b.side(o), cards = b.cards(o), gear = o === 'player' ? s.gear : null, me = foeOf(b, o);
    me.block = 0;
    if (s.order) { const r = b.strike(o); return { damage: damage(r, me).done, block: r.block, known: true }; }
    if (!cards.length) return { damage: 6, block: 3 };
    let dmg = 0, block = 0, w = 0;
    if (s.dice) {   // the roll is on the table: expect a good placement
      let best = -1;
      for (const p of PERMS) { const r = b.strike(o, p), v = damage(r, me).done; if (v + r.block * 0.8 > best) { best = v + r.block * 0.8; dmg = v; block = r.block; } }
      return { damage: dmg, block };
    }
    for (const e of results(cards, gear, FEW)) {
      let v = 0, bl = 0;
      for (const r of e.all) { v = Math.max(v, damage(r, me).done); bl = Math.max(bl, r.block); }
      dmg += v * e.w; block += bl * e.w; w += e.w;
    }
    return { damage: dmg / w * 0.9, block: block / w * 0.9 };
  }

  function score(b, side, r, foe, th) {
    const d = damage(r, foe), hp = side === 'player' ? b.s.player.hp : b.living().reduce((n, i) => n + b.s.foe.units[i].hp, 0);
    let v = d.done + d.kills * 3;
    // Both only defend: the shields clash, and the difference hurts one side.
    if (th.clash && r.type === 'defense' && !r.sides.length) {
      const more = b.side(side).block + r.block - Math.max(0, foe.block - r.pierce), most = Math.max(...foe.hp);
      const gain = more > 0 ? Math.min(more, most) + (more >= most ? (foe.hp.length === 1 ? (side === 'enemy' ? 60 : 25) : 3) : 0) : more * (-more >= hp ? 2.5 : 0.9);
      v += gain * th.clash;
    }
    if (d.over) v += side === 'enemy' ? 60 : 25;
    // My strike comes first and ends the fight: Block is worth nothing.
    if (d.over && b.s.first === side) return v;
    const used = Math.min(r.block + b.side(side).block, th.damage);
    v += used * (th.damage >= hp ? 2.5 : 0.9);
    if (r.reflect) v += used / 2;
    if (r.keep) v += Math.max(0, r.block - th.damage) * 0.4;
    return v;
  }

  function average(b, side, cards, foe, th, rolls) {
    const gear = side === 'player' ? b.s.player.gear : null;
    let sum = 0, w = 0;
    for (const e of results(cards, gear, rolls)) {
      let best = -1;
      for (const r of e.all) best = Math.max(best, score(b, side, r, foe, th));
      sum += best * e.w; w += e.w;
    }
    return sum / w;
  }

  // The enemy makes visible mistakes on levels 1–3, small ones later.
  function mistakes(b, side) { return side === 'player' ? 0.05 : b.s.level <= 3 ? 0.45 : 0.15; }

  function situation(b, side) {
    const th = threat(b, side), foe = foeOf(b, side);
    foe.block += th.block;
    return { th, foe };
  }

  function card(b, side) {
    const s = b.side(side), down = b.cards(side), { th, foe } = situation(b, side), noise = mistakes(b, side);
    const rng = b.rng, seen = new Map();
    const free = (base) => s.deck.map((c, i) => i).filter(i => !s.deck[i].used && RDC.isBase(s.deck[i].id) === base);
    const mods = free(false);
    let best = -1, bestV = -Infinity;
    const consider = (i, cards) => {
      const key = cards.join();
      if (!seen.has(key)) seen.set(key, average(b, side, cards, foe, th, FEW));
      const v = seen.get(key) * (1 + noise * (rng.next() - 0.5) * 2);
      if (v > bestV) { bestV = v; best = i; }
    };
    if (down.length === 0) {
      for (const i of free(true)) for (let m = 0; m < mods.length; m++) for (let n = m + 1; n < mods.length; n++) consider(i, [s.deck[i].id, s.deck[mods[m]].id, s.deck[mods[n]].id]);
    } else if (down.length === 1) {
      for (const m of mods) for (const n of mods) if (n !== m) consider(m, down.concat(s.deck[m].id, s.deck[n].id));
    } else for (const m of mods) consider(m, down.concat(s.deck[m].id));
    b.save();
    return best;
  }

  function bestOrder(b, side) {
    const { th, foe } = situation(b, side);
    let best = null, v = -Infinity;
    for (const p of PERMS) { const n = score(b, side, b.strike(side, p), foe, th); if (n > v) { v = n; best = p; } }
    return { order: best, v, th, foe };
  }

  function again(b, side) {
    if (b.s.foe.throws <= 0) return false;
    const now = bestOrder(b, side);
    return now.v < average(b, side, b.cards(side), now.foe, now.th, ROLLS);
  }

  function reroll(b, slot) {
    if (!b.canReroll(slot)) return null;
    const now = bestOrder(b, 'player'), g = b.gear(slot), p = b.s.player;
    if (g.reroll === 3) return now.v < average(b, 'player', b.cards('player'), now.foe, now.th, ROLLS) ? true : null;
    const keep = p.dice.slice();
    let best = null, bestV = now.v;
    for (let i = 0; i < 3; i++) {
      let sum = 0;
      for (let f = 1; f <= 6; f++) { p.dice[i] = f; sum += bestOrder(b, 'player').v; }
      p.dice[i] = keep[i];
      if (sum / 6 > bestV) { bestV = sum / 6; best = i; }
    }
    return best;
  }

  // Plays a whole battle with both sides on autopilot; returns the battle.
  function playOut(b, limit) {
    while (!b.s.over && b.s.round <= (limit || 60)) {
      for (let who = b.turn(); who; who = b.turn()) b.place(who, card(b, who));
      b.roll();
      for (const side of [b.s.first, b.second]) {
        if (side === 'enemy') while (again(b, side)) b.throwAgain();
        else for (const slot of ['weapon', 'armor']) { const d = reroll(b, slot); if (d !== null) b.reroll(slot, d); }
        b.assign(side, bestOrder(b, side).order);
      }
      b.resolve(b.weakest());
      if (!b.s.over) b.nextRound();
    }
    return b;
  }

  RDC.AI = { card, again, reroll, order: (b, side) => bestOrder(b, side).order, playOut };
})(typeof window !== 'undefined' ? window : globalThis);
