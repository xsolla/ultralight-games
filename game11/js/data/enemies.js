/* Rogue Dice Caves — enemy health, groups and decks (GDD 8). Pure data.
 * The ids match the monsters in js/monsters.
 * The player chooses the biome, so health depends on the level and not on the biome: a monster is light or heavy,
 * and HEALTH says what that means on levels 1-5, 6-10, 11-15 and from 16. might evens out strong and weak decks. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  // Health of one monster when it is alone, in a pair, in three: a lone one is tougher, so its battle is not over at once.
  const HEALTH = {
    light: [[15, 9, 7], [20, 12, 9], [30, 18, 13], [34, 21, 15]],
    heavy: [[22, 13], [26, 16], [32, 19], [38, 23]],
    golem: [[32]],
    spirit: [[34]],
  };
  const E = (biome, kind, might, group, deck, elite) => ({ biome, kind, might, group, deck: deck.split(' '), elite: !!elite });
  const ENEMIES = {
    slime:  E('crystal', 'light', 1.3, [1, 3], 'A02 A04 D01 D04 M05 M05 M13 M14 M01 M06 M08 M09'),
    spider: E('crystal', 'heavy', 1.05, [1, 2], 'A01 A02 A03 D04 M01 M02 M06 M06 M07 M10 M11 M12'),
    lizard: E('crystal', 'heavy', 0.95, [1, 2], 'A05 A01 D06 D04 M28 M05 M05 M11 M09 M06 M02 M12'),
    puff:   E('mushroom', 'light', 1.25, [1, 3], 'A02 A02 D02 D04 M05 M13 M13 M14 M14 M08 M24 M09'),
    shaman: E('mushroom', 'heavy', 1.15, [1, 2], 'A04 A05 D01 D05 M16 M15 M02 M20 M05 M27 M07 M01'),
    witch:  E('mushroom', 'heavy', 1.2, [1, 2], 'A04 A02 D05 D04 M24 M26 M13 M14 M09 M20 M01 M08'),
    bat:    E('ember', 'light', 0.85, [1, 3], 'A01 A02 A07 D04 M11 M12 M22 M10 M06 M02 M07 M14'),
    hound:  E('ember', 'heavy', 0.95, [1, 2], 'A03 A05 A04 D02 M18 M02 M15 M20 M06 M12 M01 M28'),
    cobra:  E('ember', 'heavy', 0.76, [1, 2], 'A07 A03 A05 D02 M11 M10 M01 M15 M05 M06 M02 M22'),
    wisp:   E('frozen', 'light', 0.75, [1, 3], 'A01 A07 D07 D04 M17 M22 M26 M09 M05 M08 M13 M12'),
    crab:   E('frozen', 'heavy', 0.85, [1, 2], 'A04 A05 A03 D06 M20 M05 M05 M18 M16 M25 M02 M28'),
    gremlin: E('frozen', 'light', 1.35, [1, 3], 'A01 A02 D04 D06 M06 M06 M14 M07 M05 M12 M09 M13'),
    golem:  E('crystal', 'golem', 1, [1, 1], 'A03 A04 D05 D02 M01 M02 M20 M05 M18 M11 M16 M13', true),
    spirit: E('crystal', 'spirit', 1, [1, 1], 'A05 A04 D07 D08 M17 M05 M24 M28 M20 M27 M02 M22', true),
  };
  for (const id in ENEMIES) ENEMIES[id].id = id;
  RDC.ENEMIES = ENEMIES;

  // GDD 2.3: +4% a level up to level 20, then +8% a level.
  RDC.enemyHealth = (id, level, count) => {
    const e = ENEMIES[id], tiers = HEALTH[e.kind], h = tiers[Math.min(tiers.length - 1, Math.floor((level - 1) / 5))];
    return Math.max(1, Math.round(h[Math.min(count || 1, h.length) - 1] * e.might * (1 + 0.04 * (Math.min(level, 20) - 1) + 0.08 * Math.max(0, level - 20))));
  };
})(typeof window !== 'undefined' ? window : globalThis);
