/* Rogue Dice Caves — works out one strike (GDD 5.7). No three.js, no randomness:
 * three cards, a die on each and the gear always give the same result.
 *
 *   RDC.Strike.resolve(['A01', 'M17', 'M04'], [5, 6, 3], gear)
 * Cards are in the order they were placed, the Base first. A die may be null
 * (not placed yet): that card does nothing, so the screen can show a live result.
 * Returns {
 *   type, dice            the dice after dice cards and gear
 *   value                 the Base value of a normal trigger
 *   triggers: [..]        value of each trigger: hits of an attack, Block of a defense
 *   target, pierceAll     for an attack
 *   block                 all Block gained by this strike
 *   sides: [{ to, amount, card }]   damage that is not the Base
 *   pierce, reflect, keep
 *   notes: [[..],[..],[..]]         what each card did, for the screen } */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});

  function calc(f, x) {
    if (typeof f === 'number') return f;
    let v = (f.from !== undefined ? f.from - x : x) * (f.m || 1);
    if (f.d) v = Math.max(1, Math.floor(v / f.d));
    return v + (f.a || 0);
  }
  const halfOf = (v) => Math.max(1, Math.floor(v / 2));

  // Conditions: x = the card's die, i = its place, d = all dice of the strike.
  const count = (d, v) => d.filter(n => n === v).length;
  const all = (d) => d.every(n => n !== null);
  const sum = (d) => d.reduce((a, b) => a + b, 0);
  const kinds = (d) => new Set(d).size;
  const IF = {
    even: x => x % 2 === 0, odd: x => x % 2 === 1, six: x => x === 6, notSix: x => x !== 6,
    high: x => x >= 5, four: x => x >= 4, low: x => x <= 2,
    baseLow: (x, d) => d[0] !== null && d[0] <= 3,
    pair: (x, d) => count(d, x) > 1,
    stairs: (x, d) => { if (!all(d)) return false; const s = d.slice().sort((a, b) => a - b); return s[1] === s[0] + 1 && s[2] === s[1] + 1; },
    sum12: (x, d) => all(d) && sum(d) >= 12, sum9: (x, d) => all(d) && sum(d) <= 9,
    triple: (x, d) => all(d) && kinds(d) === 1, twoMatch: (x, d) => all(d) && kinds(d) === 2,
  };

  function dieEffect(op, d, i) {
    const x = d[i], b = d[0];
    if (op === 'level') { const top = Math.max(...d.filter(n => n !== null)); for (let j = 0; j < d.length; j++) if (d[j] !== null) d[j] = top; return top; }
    if (b === null) return null;
    if (op === 'nudge') d[0] = Math.min(6, b + (x >= 4 ? 2 : 1));
    else if (op === 'grip') d[0] = Math.max(b, x);
    else if (op === 'flip') d[0] = Math.max(b, 7 - b);
    else if (op === 'six') d[0] = 6;
    return d[0];
  }

  function resolve(cards, placed, gear) {
    const CARDS = RDC.CARDS, base = CARDS[cards[0]], attack = base.type === 'attack';
    const items = [gear && gear.weapon, gear && gear.armor].filter(Boolean).map(id => RDC.GEAR[id]);
    const d = placed.slice(), notes = cards.map(() => []);
    while (d.length < 3) d.push(null);

    // Gear that changes dice, then dice cards in the order they were placed.
    for (const g of items) if (g.ones && g.ones.base === base.type) for (let i = 0; i < d.length; i++) if (d[i] === 1) d[i] = g.ones.as;
    for (let i = 1; i < cards.length; i++) {
      if (d[i] === null) continue;
      for (const e of CARDS[cards[i]].fx) if (e.k === 'die') { const v = dieEffect(e.op, d, i); if (v !== null) notes[i].push({ k: 'die', v }); }
    }

    const r = { type: base.type, dice: d, value: 0, triggers: [], target: base.target || null, pierceAll: !!base.pierceAll,
      block: 0, sides: [], pierce: 0, reflect: !!base.reflect && d[0] !== null, keep: !!base.keep && d[0] !== null, notes };
    let bonus = 0, twice = 1, extra = 0;
    const special = [];
    for (let i = 1; i < cards.length; i++) {
      const x = d[i], n = notes[i];
      if (x === null || x === undefined) continue;
      for (const e of CARDS[cards[i]].fx) {
        if (e.k === 'die') continue;
        const ok = !e.if || IF[e.if](x, d);
        if (!ok && e.else === undefined) continue;
        const v = e.f === undefined ? 0 : calc(ok ? e.f : e.else, x);
        if (e.k === 'base') { bonus += v; n.push({ k: 'base', v }); }
        else if (e.k === 'block') { r.block += v; n.push({ k: 'block', v }); }
        else if (e.k === 'dmg') { r.sides.push({ to: e.to, amount: v, card: cards[i] }); n.push({ k: 'dmg', v, to: e.to }); }
        else if (e.k === 'pierce') { r.pierce += v; n.push({ k: 'pierce', v }); }
        else if (e.k === 'double') { twice *= 2; n.push({ k: 'double' }); }
        else if (e.k === 'times') {
          const more = Math.max(1, v) - 1;
          if (e.half) for (let j = 0; j < more; j++) special.push(val => halfOf(val)); else extra += more;
          n.push({ k: 'times', v: more });
        } else if (e.k === 'extra') {
          const more = e.per ? count(d, 6) : e.n;
          if (e.plus) { const p = calc(e.plus, x); special.push(val => val + p); } else extra += more;
          if (more) n.push({ k: 'times', v: more });
        }
      }
    }

    if (d[0] !== null) {
      let v = Math.max(1, calc(base.f, d[0]) + bonus) * twice;
      if (attack) for (const g of items) v += g.damage || 0;
      r.value = v;
      for (let j = 0; j < base.hits + extra; j++) r.triggers.push(v);
      for (const f of special) r.triggers.push(f(v));
      if (!attack) r.block += r.triggers.reduce((a, b) => a + b, 0);
      if (base.side) r.sides.unshift({ to: base.side.to, amount: calc(base.side.f, d[0]), card: cards[0] });
      notes[0].push({ k: attack ? 'hit' : 'block', v, n: r.triggers.length });
    }
    return r;
  }

  RDC.Strike = { resolve, calc };
})(typeof window !== 'undefined' ? window : globalThis);
