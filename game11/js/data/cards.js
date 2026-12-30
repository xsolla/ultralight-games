/* Rogue Dice Caves — the 60 cards (GDD 6). Pure data, no three.js.
 *
 * Formula: a number, or { from, m, d, a } read with X = the die on the card:
 *   v = X (or from - X);  v *= m;  v = max(1, floor(v / d));  v += a
 * Base:     { type, rarity, f, target: random|chosen|all|lowest, hits, pierceAll, side, reflect, keep }
 * Modifier: { rarity, fx: [effects] }
 *   base    add to the Base value        block   gain Block
 *   dmg     damage to: random|all|others times   trigger the Base f times in total (half: added ones at half)
 *   extra   n more triggers (plus: that trigger gets +f; per: 'six' = one for each 6)
 *   double  double the Base value        pierce  destroy enemy Block first
 *   die     change dice: nudge, grip, flip, six, level
 *   if / else: the condition by name (see strike.js), and the value when it fails */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const X = {}, half = { d: 2 }, third = { d: 3 };
  const C = 'common', U = 'uncommon', R = 'rare', L = 'legendary';
  const A = (rarity, f, target, o) => Object.assign({ type: 'attack', rarity, f, target, hits: 1 }, o);
  const D = (rarity, f, o) => Object.assign({ type: 'defense', rarity, f, hits: 1 }, o);
  const M = (rarity, ...fx) => ({ type: 'modifier', rarity, fx });

  const CARDS = {
    A01: A(C, { a: 2 }, 'random'),
    A02: A(C, { a: 1 }, 'chosen'),
    A03: A(C, { m: 2, a: -1 }, 'random'),
    A04: A(C, { d: 2, a: 3 }, 'chosen'),
    A05: A(U, { a: 4 }, 'chosen'),
    A06: A(U, { a: 1 }, 'all'),
    A07: A(U, X, 'random', { hits: 2 }),
    A08: A(R, { m: 2, a: 2 }, 'lowest'),
    A09: A(R, { a: 4 }, 'all'),
    A10: A(L, { m: 3 }, 'chosen', { pierceAll: true }),

    D01: D(C, { a: 2 }),
    D02: D(C, { d: 2, a: 4 }),
    D03: D(C, { m: 2, a: -1 }),
    D04: D(C, { from: 8 }),
    D05: D(U, { a: 5 }),
    D06: D(U, { a: 2 }, { side: { to: 'random', f: 3 } }),
    D07: D(U, X, { hits: 2 }),
    D08: D(R, { a: 4 }, { reflect: true }),
    D09: D(R, { m: 2, a: 4 }),
    D10: D(L, { m: 3, a: 3 }, { keep: true }),

    M01: M(C, { k: 'base', f: half }),
    M02: M(C, { k: 'base', if: 'high', f: 4, else: 1 }),
    M03: M(C, { k: 'base', if: 'baseLow', f: 4 }, { k: 'block', if: 'six', f: 1 }),
    M04: M(C, { k: 'dmg', to: 'others', f: third }),
    M05: M(C, { k: 'block', f: half }),
    M06: M(C, { k: 'dmg', to: 'random', f: half }),
    M07: M(C, { k: 'base', if: 'even', f: 3 }),
    M08: M(C, { k: 'block', if: 'odd', f: 4 }),
    M09: M(C, { k: 'base', f: { from: 7, d: 2 } }),
    M10: M(C, { k: 'base', if: 'six', f: 6 }),
    M11: M(C, { k: 'extra', if: 'high', n: 1 }),
    M12: M(C, { k: 'base', if: 'pair', f: 4 }),
    M13: M(C, { k: 'block', if: 'low', f: 5, else: 1 }),
    M14: M(C, { k: 'dmg', to: 'all', if: 'four', f: 2, else: 1 }),
    M15: M(C, { k: 'die', op: 'nudge' }),
    M16: M(C, { k: 'die', op: 'grip' }),

    M17: M(U, { k: 'times', f: half }),
    M18: M(U, { k: 'base', f: X }),
    M19: M(U, { k: 'dmg', to: 'others', f: { d: 2, a: 1 } }),
    M20: M(U, { k: 'block', f: { a: 1 } }),
    M21: M(U, { k: 'dmg', to: 'random', f: { a: 1 } }),
    M22: M(U, { k: 'extra', if: 'pair', n: 1 }),
    M23: M(U, { k: 'base', if: 'stairs', f: 10 }),
    M24: M(U, { k: 'base', f: { from: 7 } }),
    M25: M(U, { k: 'base', if: 'sum12', f: 8 }),
    M26: M(U, { k: 'block', if: 'sum9', f: 8 }),
    M27: M(U, { k: 'die', op: 'flip' }, { k: 'base', f: third }),
    M28: M(U, { k: 'pierce', f: { a: 2 } }, { k: 'base', f: 1 }),

    M29: M(R, { k: 'times', f: { d: 3, a: 1 } }),
    M30: M(R, { k: 'double', if: 'six' }, { k: 'base', if: 'notSix', f: 3 }),
    M31: M(R, { k: 'base', if: 'triple', f: 20 }, { k: 'base', if: 'twoMatch', f: 5 }),
    M32: M(R, { k: 'block', f: { m: 2 } }),
    M33: M(R, { k: 'dmg', to: 'all', f: X }),
    M34: M(R, { k: 'die', op: 'six' }, { k: 'base', f: half }),
    M35: M(R, { k: 'base', if: 'four', f: 10, else: -2 }),
    M36: M(R, { k: 'extra', n: 1, plus: X }),

    M37: M(L, { k: 'times', f: X, half: true }),
    M38: M(L, { k: 'die', op: 'level' }, { k: 'base', f: X }),
    M39: M(L, { k: 'base', f: X }, { k: 'block', f: X }, { k: 'dmg', to: 'random', f: X }),
    M40: M(L, { k: 'base', f: 3 }, { k: 'extra', per: 'six' }),
  };
  for (const id in CARDS) CARDS[id].id = id;

  RDC.CARDS = CARDS;
  RDC.CARD_IDS = Object.keys(CARDS);
  RDC.RARITIES = [C, U, R, L];
  RDC.STARTER_DECK = ['A01', 'A02', 'D01', 'D02', 'M17', 'M01', 'M01', 'M04', 'M05', 'M05', 'M07', 'M11'];
  RDC.isBase = (id) => CARDS[id].type !== 'modifier';
  // What is wrong with a deck (GDD 5.1), or null: 'cards' not 12 cards, 'bases' not 4 Bases,
  // 'attack' no attack Base: such a deck may never win, so the battle would never end.
  RDC.deckProblem = (deck) => (deck.length !== 12 || !deck.every(id => CARDS[id]) ? 'cards' : deck.filter(RDC.isBase).length !== 4 ? 'bases'
    : deck.some(id => CARDS[id].type === 'attack') ? null : 'attack');
})(typeof window !== 'undefined' ? window : globalThis);
