/* Rogue Dice Caves — weapons and armor (GDD 7). Pure data.
 * damage: added to every trigger of an attack Base     armor: taken off every incoming hit
 * ones: with this kind of Base, 1s count as this value  reroll: 1 = one die, 3 = all three, once a round
 * jam: enemy groups lose this many throws (never the last one) */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const GEAR = {
    dagger:         { slot: 'weapon', rarity: 'common', damage: 1 },
    pick:           { slot: 'weapon', rarity: 'uncommon', damage: 2 },
    hammer:         { slot: 'weapon', rarity: 'rare', ones: { base: 'attack', as: 3 } },
    luckDagger:     { slot: 'weapon', rarity: 'rare', reroll: 3 },
    lemurianDagger: { slot: 'weapon', rarity: 'legendary', damage: 1, reroll: 1 },
    dragonglass:    { slot: 'weapon', rarity: 'legendary', damage: 2, reroll: 3 },

    vest:           { slot: 'armor', rarity: 'common', armor: 1 },
    crystalMail:    { slot: 'armor', rarity: 'uncommon', armor: 2 },
    gamblerCoat:    { slot: 'armor', rarity: 'rare', ones: { base: 'defense', as: 4 } },
    chanceCloak:    { slot: 'armor', rarity: 'rare', reroll: 1 },
    cuirass:        { slot: 'armor', rarity: 'legendary', armor: 1, reroll: 1 },
    deepMantle:     { slot: 'armor', rarity: 'legendary', armor: 1, jam: 1 },
  };
  for (const id in GEAR) GEAR[id].id = id;
  RDC.GEAR = GEAR;
})(typeof window !== 'undefined' ? window : globalThis);
