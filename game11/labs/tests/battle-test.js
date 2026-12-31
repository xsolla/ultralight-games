// Automatic test of the battle rules: every card, every piece of gear, the
// round flow, and thousands of whole battles. No graphics needed.
// node labs/tests/battle-test.js          checks only
// node labs/tests/battle-test.js sim      also prints battle length and win rate per enemy
'use strict';
for (const f of ['core/rng', 'data/cards', 'data/gear', 'data/enemies', 'i18n/en', 'battle/strike', 'battle/battle', 'battle/ai']) require('../../js/' + f + '.js');
const RDC = globalThis.RDC, R = RDC.Strike.resolve;
let done = 0, bad = 0;
const covered = new Set(), geared = new Set();
function eq(what, got, want) {
  done++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, '\n   got ', JSON.stringify(got), '\n   want', JSON.stringify(want)); }
}

// --- Bases: value for X = 1..6, worked out by hand from the GDD tables ---
const BASE = {
  A01: [3, 4, 5, 6, 7, 8], A02: [2, 3, 4, 5, 6, 7], A03: [1, 3, 5, 7, 9, 11], A04: [4, 4, 4, 5, 5, 6], A05: [5, 6, 7, 8, 9, 10],
  A06: [2, 3, 4, 5, 6, 7], A07: [1, 2, 3, 4, 5, 6], A08: [4, 6, 8, 10, 12, 14], A09: [5, 6, 7, 8, 9, 10], A10: [3, 6, 9, 12, 15, 18],
  D01: [3, 4, 5, 6, 7, 8], D02: [5, 5, 5, 6, 6, 7], D03: [1, 3, 5, 7, 9, 11], D04: [7, 6, 5, 4, 3, 2], D05: [6, 7, 8, 9, 10, 11],
  D06: [3, 4, 5, 6, 7, 8], D07: [1, 2, 3, 4, 5, 6], D08: [5, 6, 7, 8, 9, 10], D09: [6, 8, 10, 12, 14, 16], D10: [6, 9, 12, 15, 18, 21],
};
const TARGET = { A01: 'random', A02: 'chosen', A03: 'random', A04: 'chosen', A05: 'chosen', A06: 'all', A07: 'random', A08: 'lowest', A09: 'all', A10: 'chosen' };
for (const id in BASE) {
  covered.add(id);
  const twice = id === 'A07' || id === 'D07' ? 2 : 1;
  for (let x = 1; x <= 6; x++) {
    const r = R([id], [x]), v = BASE[id][x - 1];
    eq(`${id} X=${x}`, [r.value, r.triggers.length, r.block], [v, twice, id[0] === 'D' ? v * twice : 0]);
  }
  const r = R([id], [4]);
  eq(id + ' target', r.target, TARGET[id] || null);
  eq(id + ' special', [r.pierceAll, r.reflect, r.keep, r.sides.map(s => [s.to, s.amount])], [id === 'A10', id === 'D08', id === 'D10', id === 'D06' ? [['random', 3]] : []]);
}

// --- Modifiers, on Stone Throw with a 4 (value 6). Third card: none.
// Per X = 1..6: [Base value, number of triggers, Block, [side damage], pierce] ---
const mod = (id, rows, base = 4) => {
  covered.add(id);
  rows.forEach((want, i) => {
    const r = R(['A01', id], [base, i + 1]);
    eq(`${id} X=${i + 1}`, [r.value, r.triggers.length, r.block, r.sides.map(s => s.to + s.amount), r.pierce], [want[0], want[1], want[2] || 0, want[3] || [], want[4] || 0]);
  });
};
const add = (...n) => n.map(v => [6 + v, 1]);
const blk = (...n) => n.map(v => [6, 1, v]);
const dmg = (to, ...n) => n.map(v => [6, 1, 0, [to + v]]);
mod('M01', add(1, 1, 1, 2, 2, 3));
mod('M02', add(1, 1, 1, 1, 4, 4));
mod('M03', [[6, 1], [6, 1], [6, 1], [6, 1], [6, 1], [6, 1, 1]]);
mod('M03', [[9, 1], [9, 1], [9, 1], [9, 1], [9, 1], [9, 1, 1]], 3);
mod('M04', dmg('others', 1, 1, 1, 1, 1, 2));
mod('M05', blk(1, 1, 1, 2, 2, 3));
mod('M06', dmg('random', 1, 1, 1, 2, 2, 3));
mod('M07', add(0, 3, 0, 3, 0, 3));
mod('M08', blk(4, 0, 4, 0, 4, 0));
mod('M09', add(3, 2, 2, 1, 1, 1));
mod('M10', add(0, 0, 0, 0, 0, 6));
mod('M11', [[6, 1], [6, 1], [6, 1], [6, 1], [6, 2], [6, 2]]);
mod('M12', add(0, 0, 0, 4, 0, 0));
mod('M13', blk(5, 5, 1, 1, 1, 1));
mod('M14', dmg('all', 1, 1, 1, 2, 2, 2));
mod('M15', [[7, 1], [7, 1], [7, 1], [8, 1], [8, 1], [8, 1]]);
mod('M15', [[8, 1], [8, 1], [8, 1], [8, 1], [8, 1], [8, 1]], 6);
mod('M16', [[6, 1], [6, 1], [6, 1], [6, 1], [7, 1], [8, 1]]);
mod('M17', [[6, 1], [6, 1], [6, 1], [6, 2], [6, 2], [6, 3]]);
mod('M18', add(1, 2, 3, 4, 5, 6));
mod('M19', dmg('others', 2, 2, 2, 3, 3, 4));
mod('M20', blk(2, 3, 4, 5, 6, 7));
mod('M21', dmg('random', 2, 3, 4, 5, 6, 7));
mod('M22', [[6, 1], [6, 1], [6, 1], [6, 2], [6, 1], [6, 1]]);
mod('M24', add(6, 5, 4, 3, 2, 1));
mod('M27', add(1, 1, 1, 1, 1, 2));
mod('M27', [[9, 1], [9, 1], [9, 1], [9, 1], [9, 1], [10, 1]], 1);
mod('M28', [3, 4, 5, 6, 7, 8].map(p => [7, 1, 0, [], p]));
mod('M29', [[6, 2], [6, 2], [6, 2], [6, 2], [6, 2], [6, 3]]);
mod('M30', [[9, 1], [9, 1], [9, 1], [9, 1], [9, 1], [12, 1]]);
mod('M32', blk(2, 4, 6, 8, 10, 12));
mod('M33', dmg('all', 1, 2, 3, 4, 5, 6));
mod('M34', add(3, 3, 3, 4, 4, 5));
mod('M35', add(-2, -2, -2, 10, 10, 10));
mod('M37', [[6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [6, 6]]);
mod('M38', [[10, 1], [10, 1], [10, 1], [10, 1], [12, 1], [14, 1]]);
mod('M39', [1, 2, 3, 4, 5, 6].map(x => [6 + x, 1, x, ['random' + x]]));
mod('M40', [[9, 1], [9, 1], [9, 1], [9, 1], [9, 1], [9, 2]]);

// Cards that look at all three dice; the third card is Buckler (only gives Block).
const three = (id, d) => { covered.add(id); return R(['A01', id, 'M05'], d); };
eq('M23 2-3-4', three('M23', [3, 2, 4]).value, 15);
eq('M23 no sequence', three('M23', [3, 3, 4]).value, 5);
eq('M25 total 12', three('M25', [4, 4, 4]).value, 14);
eq('M25 total 11', three('M25', [4, 4, 3]).value, 6);
eq('M26 total 9', three('M26', [3, 3, 3]).block, 9);
eq('M26 total 10', three('M26', [3, 3, 4]).block, 2);
eq('M31 triple', three('M31', [2, 2, 2]).value, 24);
eq('M31 two match', three('M31', [2, 5, 5]).value, 9);
eq('M31 none', three('M31', [2, 4, 5]).value, 4);
covered.add('M36');
eq('M36 triggers', R(['A01', 'M36'], [4, 5]).triggers, [6, 11]);
eq('M37 half value', R(['A01', 'M37'], [5, 4]).triggers, [7, 3, 3, 3]);
eq('M37 on a defense', R(['D01', 'M37'], [5, 4]).block, 7 + 9);
eq('M40 counts every 6', R(['A01', 'M40', 'M05'], [6, 6, 6]).triggers.length, 4);

// --- Order inside a strike ---
eq('GDD 5.9 example', (r => [r.triggers, r.sides.map(s => s.to + s.amount)])(R(['A01', 'M17', 'M04'], [5, 6, 3])), [[7, 7, 7], ['others1']]);
eq('extra triggers add up', R(['A01', 'M17', 'M11'], [4, 6, 6]).triggers.length, 4);
eq('Twin Fangs + Echo', R(['A07', 'M17'], [3, 6]).triggers, [3, 3, 3, 3]);
eq('dice cards in placing order: grip, nudge', R(['A01', 'M16', 'M15'], [1, 3, 4]).dice[0], 5);
eq('dice cards in placing order: nudge, grip', R(['A01', 'M15', 'M16'], [1, 4, 3]).dice[0], 3);
eq('later checks use new dice', R(['A01', 'M15', 'M12'], [3, 1, 4]).value, 4 + 2 + 4);
eq('bonus before doubling', R(['A01', 'M30', 'M18'], [4, 6, 3]).value, 18);
eq('Base value is never below 1', R(['A03', 'M35'], [1, 1]).value, 1);
eq('a die not placed yet', (r => [r.value, r.block])(R(['A01', 'M18', 'M05'], [null, 6, 4])), [0, 2]);

// --- Gear ---
const G = (weapon, armor) => { geared.add(weapon); geared.add(armor); return { weapon: weapon || null, armor: armor || null }; };
eq('dagger, every trigger', R(['A01', 'M17'], [4, 6], G('dagger')).triggers, [7, 7, 7]);
eq('dagger, not side damage', R(['A01', 'M06'], [4, 6], G('dagger')).sides[0].amount, 3);
eq('dagger, not a defense', R(['D01'], [4], G('dagger')).block, 6);
eq('weapon bonus after doubling', R(['A01', 'M30'], [4, 6], G('pick')).value, 14);
eq('hammer: 1 counts as 3', R(['A01', 'M18'], [1, 1], G('hammer')).value, 8);
eq('hammer: not on a defense', R(['D01'], [1], G('hammer')).block, 3);
eq('coat: 1 counts as 4', R(['D01', 'M20'], [1, 1], G(null, 'gamblerCoat')).block, 11);
eq('coat: not on an attack', R(['A01'], [1], G(null, 'gamblerCoat')).value, 3);

const fight = (o) => new RDC.Battle(Object.assign({ seed: 5, enemy: 'slime', count: 3 }, o));
const hits = (b, by, v, n) => { const ev = []; for (let i = 0; i < n; i++) b.deal(by, 0, v, ev, 'base'); return ev.map(e => e.damage); };
eq('vest', hits(fight({ gear: G(null, 'vest') }), 'enemy', 5, 2), [4, 4]);
eq('crystal mail, minimum 1', hits(fight({ gear: G(null, 'crystalMail') }), 'enemy', 2, 1), [1]);
eq('armor before Block', (b => { b.s.player.block = 3; return hits(b, 'enemy', 5, 1); })(fight({ gear: G(null, 'crystalMail') })), [0]);
const rolled = (o) => { const b = fight(o); for (let w = b.turn(); w; w = b.turn()) b.place(w, RDC.AI.card(b, w)); b.roll(); return b; };
eq('three enemies, three throws', (b => [!!b.throwAgain(), !!b.throwAgain(), !!b.throwAgain()])(rolled()), [true, true, false]);
eq('mantle takes one throw', (b => [!!b.throwAgain(), !!b.throwAgain()])(rolled({ gear: G(null, 'deepMantle') })), [true, false]);
eq('mantle never takes the last throw', rolled({ count: 1, gear: G(null, 'deepMantle') }).s.foe.dice.length, 3);
for (const [w, a, slot, n] of [['luckDagger', null, 'weapon', 3], ['dragonglass', null, 'weapon', 3], ['lemurianDagger', null, 'weapon', 1], [null, 'chanceCloak', 'armor', 1], [null, 'cuirass', 'armor', 1]]) {
  const b = rolled({ gear: G(w, a) }), was = b.s.player.dice.slice();
  const now = b.reroll(slot, 1);
  eq(`${w || a} rerolls ${n}`, [now.length, n === 1 ? now[0] === was[0] && now[2] === was[2] : true, b.reroll(slot, 1)], [3, true, null]);
}
eq('two rerolls in one round', (b => [!!b.reroll('weapon'), !!b.reroll('armor', 0)])(rolled({ gear: G('luckDagger', 'chanceCloak') })), [true, true]);

// --- Set battles: hand-made strikes with chosen dice ---
{
  // Which numbers come up in 400 battles, rerolls of all dice and of one die included.
  const faces = (level) => {
    const me = new Set(), foe = new Set();
    for (let i = 1; i <= 400; i++) {
      const b = new RDC.Battle({ seed: i, enemy: 'slime', count: 2, level, gear: G('luckDagger', 'chanceCloak') }), see = () => { b.s.player.dice.forEach(v => me.add(v)); b.s.foe.dice.forEach(v => foe.add(v)); };
      b.roll(); see(); b.reroll('weapon'); see(); b.reroll('armor', i % 3); see(); b.throwAgain(); see();
    }
    return [...me].sort().join('') + ' ' + [...foe].sort().join('');
  };
  eq('level 1: the player rolls 4, 5 and 6 only', faces(1), '456 123456');
  eq('level 2: normal dice', faces(2), '123456 123456');
}
function set(o) {
  const b = new RDC.Battle({ seed: 3, enemy: 'slime', count: o.hp ? o.hp.length : 1, gear: o.gear });
  b.s.first = o.first || 'player';
  if (o.hp) o.hp.forEach((h, i) => { b.s.foe.units[i].hp = h; });
  const put = (s, cards, dice) => { s.deck = cards.map(id => ({ id, used: true })); s.strike = cards.map((c, i) => i); s.dice = dice; s.order = [0, 1, 2]; };
  put(b.s.player, o.me, o.dice); put(b.s.foe, o.foe, o.foeDice);
  const ev = b.resolve(o.target);
  return { b, ev, hp: b.s.foe.units.map(u => u.hp), me: b.s.player.hp };
}
const idle = { foe: ['D04', 'M07', 'M07'], foeDice: [6, 1, 1] };   // 2 Block and nothing else
eq('Block works before attacks, whoever is first', set({ me: ['A01', 'M07', 'M07'], dice: [6, 1, 1], ...idle, hp: [20] }).hp, [14]);
eq('shared Block', set({ me: ['A06', 'M07', 'M07'], dice: [4, 1, 1], ...idle, hp: [9, 9, 9] }).hp, [6, 4, 4]);
eq('Heart of the Mountain ignores Block', set({ me: ['A10', 'M07', 'M07'], dice: [4, 1, 1], ...idle, hp: [20] }).hp, [8]);
eq('Piercing Shard breaks Block', set({ me: ['A01', 'M28', 'M07'], dice: [4, 1, 1], ...idle, hp: [20] }).hp, [13]);
eq('chosen target', set({ me: ['A02', 'M07', 'M07'], dice: [4, 1, 1], ...idle, hp: [9, 9, 9], target: 2 }).hp, [9, 9, 6]);
eq('chosen target dies, next trigger moves on', set({ me: ['A02', 'M17', 'M07'], dice: [4, 6, 1], ...idle, hp: [3, 9], target: 0 }).hp, [0, 0]);
eq('weakest target', set({ me: ['A08', 'M07', 'M07'], dice: [1, 1, 1], ...idle, hp: [9, 7, 8] }).hp, [9, 5, 8]);
eq('others = not hit by the Base', set({ me: ['A02', 'M19', 'M07'], dice: [6, 6, 1], ...idle, hp: [20, 9, 9], target: 0 }).hp, [15, 5, 5]);
eq('others = everyone on a defense', set({ me: ['D01', 'M19', 'M07'], dice: [6, 6, 1], ...idle, hp: [9, 9, 9] }).hp.reduce((a, b) => a + b), 27 - 10);
eq('killing the last enemy stops its strike', set({ me: ['A01', 'M07', 'M07'], dice: [6, 1, 1], foe: ['A05', 'M07', 'M07'], foeDice: [6, 1, 1], hp: [8] }).me, 100);
eq('enemy first: its strike lands even if it dies', set({ first: 'enemy', me: ['A01', 'M07', 'M07'], dice: [6, 1, 1], foe: ['A05', 'M07', 'M07'], foeDice: [6, 1, 1], hp: [8] }).me, 90);
eq('one survivor strikes in full', set({ me: ['A02', 'M07', 'M07'], dice: [6, 1, 1], foe: ['A05', 'M07', 'M07'], foeDice: [6, 1, 1], hp: [2, 9], target: 0 }).me, 90);
eq('Mirror Shield returns half of what it absorbed', set({ me: ['D08', 'M07', 'M07'], dice: [6, 1, 1], foe: ['A05', 'M07', 'M07'], foeDice: [5, 1, 1], hp: [20] }).hp, [16]);
eq('Spiked Guard', set({ me: ['D06', 'M07', 'M07'], dice: [2, 1, 1], ...idle, hp: [9] }).hp, [8]);
eq('enemy Shrapnel misses a player already hit', set({ me: ['D04', 'M07', 'M07'], dice: [6, 1, 1], foe: ['A05', 'M19', 'M07'], foeDice: [6, 6, 1], hp: [9] }).me, 92);
const sanctuary = set({ me: ['D10', 'M07', 'M07'], dice: [2, 1, 1], foe: ['A05', 'M07', 'M07'], foeDice: [1, 1, 1], hp: [20] }).b;
sanctuary.nextRound();
eq('Sanctuary keeps unused Block', sanctuary.s.player.block, 4);
sanctuary.s.player.keep = false; sanctuary.nextRound();
eq('other Block disappears', sanctuary.s.player.block, 0);

// --- Shield clash: neither side played anything that deals damage ---
{
  const S = (base, die, more, dice) => ({ cards: [base].concat(more || ['M10', 'M10']), dice: [die].concat(dice || [4, 4]) });   // the usual Modifiers do nothing
  const meet = (me, foe, o) => { const r = set(Object.assign({ me: me.cards, dice: me.dice, foe: foe.cards, foeDice: foe.dice, hp: [30] }, o)), c = r.ev.find(e => e.t === 'clash'); return { r, c, out: [c ? c.player + ':' + c.enemy : null, r.hp.join(), r.me] }; };
  const twelve = S('D09', 4), eight = S('D08', 4);
  eq('clash: 12 against 8 deals 4', meet(twelve, eight).out, ['12:8', '26', 100]);
  eq('clash: both shields are used up', (b => [b.s.player.block, b.s.foe.block])(meet(twelve, eight).r.b), [0, 0]);
  eq('clash: the enemy may win it', meet(eight, twelve).out, ['8:12', '30', 96]);
  eq('clash: whoever goes first', meet(eight, twelve, { first: 'enemy' }).out, ['8:12', '30', 96]);
  eq('clash: equal shields hurt nobody', meet(eight, eight).out, ['8:8', '30', 100]);
  eq('clash: armor helps', meet(eight, twelve, { gear: G(null, 'crystalMail') }).out, ['8:12', '30', 98]);
  eq('clash: it hits the chosen enemy', meet(twelve, eight, { hp: [9, 9, 9], target: 1 }).out, ['12:8', '9,5,9', 100]);
  eq('clash: a wrong choice hits the weakest', meet(twelve, eight, { hp: [9, 0, 6], target: 1 }).out, ['12:8', '9,0,2', 100]);
  eq('clash: it may win the battle', (m => [m.r.b.s.over, m.r.ev[m.r.ev.length - 1].t])(meet(twelve, eight, { hp: [4] })), ['player', 'end']);
  eq('clash: Block from Modifiers counts', meet(S('D08', 4, ['M20', 'M10']), eight).out, ['13:8', '25', 100]);
  eq('clash: Piercing Shard breaks Block first', meet(S('D08', 4, ['M28', 'M10']), eight).out, ['9:2', '23', 100]);
  eq('clash: Sanctuary does not keep what was used', (b => { b.nextRound(); return b.s.player.block; })(meet(S('D10', 4), eight).r.b), 0);
  eq('no clash with Spiked Guard', meet(S('D06', 4), eight).out, [null, '30', 100]);
  eq('no clash with a Modifier that deals damage', meet(twelve, S('D08', 4, ['M06', 'M10'])).c, undefined);
  eq('no clash against an attack', meet(twelve, S('A01', 4)).c, undefined);
  const now = meet(twelve, eight).r.b;
  eq('the screen can tell the result before', (() => { const b = set({ me: twelve.cards, dice: twelve.dice, foe: eight.cards, foeDice: eight.dice, hp: [30] }).b; b.s.player.block = b.s.foe.block = 0; return b.clashOf(b.strike('player'), b.strike('enemy')); })(), { winner: 'player', left: 4 });
  now.nextRound(); eq('nothing to clash in a new round', now.mayClash(), false);
}

// --- The card set itself ---
const by = (f) => RDC.CARD_IDS.filter(id => f(RDC.CARDS[id])).length;
eq('60 cards by rarity', RDC.RARITIES.map(r => by(c => c.rarity === r)), [24, 18, 12, 6]);
eq('Bases by rarity', RDC.RARITIES.map(r => by(c => c.rarity === r && c.type !== 'modifier')), [8, 6, 4, 2]);
eq('attacks, defenses, modifiers', ['attack', 'defense', 'modifier'].map(t => by(c => c.type === t)), [10, 10, 40]);
eq('every card has texts', RDC.CARD_IDS.filter(id => (RDC.TEXT.cards[id] || []).length !== 3), []);
eq('every gear has texts', Object.keys(RDC.GEAR).filter(id => (RDC.TEXT.gear[id] || []).length !== 2), []);
eq('every card is tested', RDC.CARD_IDS.filter(id => !covered.has(id)), []);
eq('every gear is tested', Object.keys(RDC.GEAR).filter(id => !geared.has(id)), []);
eq('all built-in decks follow the rules', [RDC.STARTER_DECK, ...Object.values(RDC.ENEMIES).map(e => e.deck)].filter(d => RDC.deckProblem(d)), []);
eq('a deck without an attack Base is refused', RDC.deckProblem(['D01', 'D02', 'D03', 'D04', ...RDC.STARTER_DECK.slice(4)]), 'attack');
eq('a deck with 3 Bases is refused', RDC.deckProblem(['A01', 'D02', 'D03', 'M01', ...RDC.STARTER_DECK.slice(4)]), 'bases');
eq('a deck with 11 cards is refused', RDC.deckProblem(RDC.STARTER_DECK.slice(1)), 'cards');

// --- Round flow, saving, and whole battles with random decks and gear ---
{
  const b = fight({ seed: 11 }), who = [];
  for (let w = b.turn(); w; w = b.turn()) { who.push(w === b.s.first ? 1 : 2); b.place(w, RDC.AI.card(b, w)); }
  eq('cards are placed in turns', who, [1, 2, 1, 2, 1, 2]);
  const c = fight({ seed: 11 }), mod1 = c.s.player.deck.findIndex(x => !RDC.isBase(x.id));
  c.s.first = 'player';
  eq('the first card must be a Base', c.place('player', mod1), false);
  const copy = new RDC.Battle({ state: JSON.parse(JSON.stringify(b.s)) });
  eq('a saved battle goes on the same way', RDC.AI.playOut(copy).s, RDC.AI.playOut(b).s);
}
const rng = new RDC.Rng(777), pick = (n, f) => Array.from({ length: n }, () => rng.pick(RDC.CARD_IDS.filter(f)));
const gearIds = (slot) => [null, ...Object.keys(RDC.GEAR).filter(id => RDC.GEAR[id].slot === slot)];
let broken = 0;
for (let n = 0; n < 400; n++) {
  const enemy = rng.pick(Object.keys(RDC.ENEMIES)), g = RDC.ENEMIES[enemy].group;
  const b = new RDC.Battle({ seed: n + 1, enemy, count: rng.int(g[0], g[1]), level: rng.int(1, 25), deck: pick(1, id => RDC.CARDS[id].type === 'attack').concat(pick(3, RDC.isBase), pick(8, id => !RDC.isBase(id))),
    gear: { weapon: rng.pick(gearIds('weapon')), armor: rng.pick(gearIds('armor')) } });
  const old = b.nextRound.bind(b);
  b.nextRound = () => { const r = old(); if (r.returned !== (b.s.round % 4 === 1)) broken++; return r; };
  RDC.AI.playOut(b, 200);
  const s = b.s, nums = [s.player.hp, s.player.block, s.foe.block, ...s.foe.units.map(u => u.hp)];
  if (!s.over || nums.some(v => !Number.isInteger(v) || v < 0) || (s.over === 'player') !== (b.living().length === 0)) { broken++; console.log('broken battle', n, enemy, nums, s.over, s.round, s.player.deck.map(c => c.id).join(' ')); }
}
eq('400 random battles end correctly', broken, 0);

// Not a battle, but this is the test that is always run: phones must not mix old and new files.
eq('index.html has the codes of the files as they are now (node labs/tests/stamp.js)', require('./stamp.js').stamp(false).join(), '');

console.log(bad ? `${bad} of ${done} checks FAILED` : `all ${done} checks passed`);
if (bad) process.exitCode = 1;

if (process.argv[2] === 'sim') {
  console.log('\nStarter deck, no gear, 100 health. Both sides on autopilot, 200 battles each.');
  console.log('enemy     group level  rounds (avg, 10–90%)   won   health lost');
  const LEVEL = { slime: 1, spider: 2, golem: 3, puff: 6, shaman: 7, bat: 11, hound: 12, wisp: 16, crab: 17, spirit: 11, lizard: 2, witch: 7, cobra: 12, gremlin: 16 };
  for (const id in RDC.ENEMIES) for (let c = RDC.ENEMIES[id].group[0]; c <= RDC.ENEMIES[id].group[1]; c++) {
    const rounds = [], N = 200; let won = 0, lost = 0;
    for (let i = 0; i < N; i++) { const b = RDC.AI.playOut(new RDC.Battle({ seed: i * 31 + 7, enemy: id, count: c, level: LEVEL[id] }), 100); rounds.push(b.s.round); if (b.s.over === 'player') won++; lost += 100 - b.s.player.hp; }
    rounds.sort((a, b) => a - b);
    console.log(id.padEnd(10), String(c).padEnd(5), String(LEVEL[id]).padEnd(6), (rounds.reduce((a, b) => a + b) / N).toFixed(1).padEnd(6), `${rounds[N * 0.1]}–${rounds[N * 0.9]}`.padEnd(15), (won / N * 100).toFixed(0).padStart(4) + '%', (lost / N).toFixed(0).padStart(6));
  }
}
