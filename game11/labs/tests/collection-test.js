// Checks the treasure, the collection, deck swaps and the save (GDD 6.1, 6.6, 6.7, 13.4).
// node labs/tests/collection-test.js
'use strict';
for (const f of ['core/rng', 'data/cards', 'data/gear', 'data/enemies', 'labyrinth/generator', 'core/collection', 'core/save']) require('../../js/' + f + '.js');
const RDC = globalThis.RDC, C = RDC.Collection;
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) { bad++; console.log('FAIL', what, info === undefined ? '' : JSON.stringify(info)); } };
const store = (text) => ({ text, getItem() { return this.text || null; }, setItem(k, v) { this.text = v; } });
const fresh = () => new RDC.Save(store()).d;

// Rarity chances, three different cards, the same labyrinth holds the same cards.
// Level 1 has its own offer: two common Bases, a common Modifier, and a rare bonus.
{
  const seen = new Set(), bonus = new Set(), rare = (id) => RDC.CARDS[id].rarity;
  for (let i = 1; i <= 2000; i++) {
    const p = C.award(fresh(), { level: 1, seed: i, all: true });
    if (p.ids.length !== 3 || new Set(p.ids).size !== 3 || p.ids.some(id => rare(id) !== 'common') || p.ids.map(id => +RDC.isBase(id)).join() !== '1,1,0' || rare(p.extra.id) !== 'rare') check('the offer of level 1', false, p);
    p.ids.forEach(id => seen.add(id)); bonus.add(p.extra.id);
  }
  const all = (r) => RDC.CARD_IDS.filter(id => rare(id) === r).length;
  check('level 1: every common and every rare card can come', seen.size === all('common') && bonus.size === all('rare'), [seen.size, bonus.size]);
  check('level 1: no bonus without every cave', C.award(fresh(), { level: 1, seed: 5, all: false }).extra === null);
  // The rare card comes once: with the first full visit, even after a win without one.
  for (let i = 1; i <= 300; i++) {
    const d = fresh(), go = (seed, all) => C.award(d, { level: 1, seed, all }).extra;
    const none = go(i, false), first = go(i + 1000, true), later = [go(i + 2000, true), go(i + 3000, true)], ids = d.prize.ids.concat(d.prize.extra.id);
    if (none || rare(first.id) !== 'rare' || later.some(x => rare(x.id) !== 'common') || new Set(ids).size !== 4) check('level 1: a rare card once, then common ones', false, [first, later, ids]);
  }
  done++;
  const s = store(), a = new RDC.Save(s); C.award(a.d, { level: 1, seed: 1, all: true }); a.write();
  check('level 1: the save remembers it', new RDC.Save(s).d.rare1 === true);
  a.reset(); check('level 1: a reset forgets it', a.d.rare1 === false);
}
for (const [level, want] of [[2, [70, 25, 5, 0]], [8, [50, 35, 13, 2]], [13, [35, 38, 22, 5]], [30, [25, 38, 28, 9]]]) {
  const n = {}, N = 6000;
  for (let i = 1; i <= N; i++) {
    const p = C.award(fresh(), { level, seed: i, all: false });
    if (new Set(p.ids).size !== 3 || p.extra) check('three different cards, no bonus', false, p);
    for (const id of p.ids) n[RDC.CARDS[id].rarity] = (n[RDC.CARDS[id].rarity] || 0) + 100 / N / 3;
  }
  check('chances on level ' + level, RDC.RARITIES.every((r, i) => Math.abs((n[r] || 0) - want[i]) < 2.5), n);
}
check('the same cards again', JSON.stringify(C.award(fresh(), { level: 4, seed: 9 })) === JSON.stringify(C.award(fresh(), { level: 4, seed: 9 })));

// Taking cards.
{
  const d = fresh(), p = C.award(d, { level: 3, seed: 5, all: true });
  check('the bonus is given at once', p.extra && !p.ids.includes(p.extra.id) && d.news.includes(p.extra.id));
  check('only an offered card', C.take(d, RDC.CARD_IDS.find(id => !p.ids.includes(id))) === null && d.prize);
  const id = p.ids[0], had = C.owned(d, id), r = C.take(d, id);
  check('the card is added', r.dust === 0 ? C.owned(d, id) === had + 1 : d.dust === r.dust);
  check('only one of three', d.prize === null && C.take(d, p.ids[1]) === null);
}
for (const [id, dust] of [['A01', 5], ['A05', 10], ['A08', 25], ['A10', 100]]) {
  const d = fresh();
  d.cards[id] = 2;
  check('third copy of ' + id, C.add(d, id).dust === dust && d.dust === dust && d.cards[id] === 2);
}

// Swapping.
{
  const d = fresh();
  d.cards.A05 = 1; d.cards.D05 = 2; d.cards.M18 = 1;
  check('a Base is no Modifier', C.swap(d, 0, 'M18') === 'type');
  check('not owned', C.swap(d, 0, 'A10') === 'none');
  check('all copies in the deck', C.swap(d, 7, 'M01') === 'none');
  check('swap', C.swap(d, 0, 'A05') === null && d.deck[0] === 'A05' && C.free(d, 'A01') === 1 && C.free(d, 'A05') === 0);
  check('one attack may go', C.swap(d, 0, 'D05') === null);
  check('the last attack stays', C.swap(d, 1, 'D05') === 'attack' && d.deck[1] === 'A02');
  check('back again', C.swap(d, 0, 'A01') === null);
}
// A thousand random players never get an impossible deck or collection.
{
  const rng = new RDC.Rng(3);
  for (let k = 0; k < 1000; k++) {
    const d = fresh();
    for (let i = 0; i < 40; i++) {
      const p = C.award(d, { level: rng.int(1, 25), seed: rng.int(1, 1e9), all: rng.chance(0.5) });
      C.take(d, rng.pick(p.ids));
      C.swap(d, rng.int(0, 11), rng.pick(RDC.CARD_IDS));
    }
    if (RDC.deckProblem(d.deck) || RDC.CARD_IDS.some(id => C.free(d, id) < 0 || C.owned(d, id) > 2)) check('player ' + k, false, d);
  }
  done++;
}

// Saving.
{
  const s = store(), a = new RDC.Save(s);
  C.award(a.d, { level: 2, seed: 7, all: true, stats: {} }); a.write();
  check('a waiting prize survives a reload', JSON.stringify(new RDC.Save(s).d) === JSON.stringify(a.d));
  check('an old save gets the first cards', new RDC.Save(store('{"v":1,"done":4,"played":true}')).d.cards.M05 === 2);
  const cheat = fresh(); cheat.deck[0] = 'A10';
  check('a deck of cards not owned is refused', new RDC.Save(store(JSON.stringify(cheat))).d.deck[0] === 'A01');
  check('a broken save starts over', new RDC.Save(store('{oops')).d.done === 0);
  a.reset(); check('reset', a.d.prize === null && a.d.dust === 0 && Object.keys(a.d.cards).length === 10, Object.keys(a.d.cards).length);
}

// The progress as a file.
{
  const a = new RDC.Save(store()), b = new RDC.Save(store());
  C.award(a.d, { level: 6, seed: 7, all: true, stats: {} }); a.d.done = 6; a.d.dust = 40; a.d.hints.move = true;
  a.d.run = { state: { lab: RDC.Labyrinth.generate(5, 7), at: 0, seen: { 0: true }, slots: [null, null, null, null], over: null }, deck: a.d.deck.slice() };
  b.d.settings.quality = 'low';
  b.load(RDC.Save.unpack(a.pack()));
  check('a file brings everything back', JSON.stringify(Object.assign({}, b.d, { settings: 0 })) === JSON.stringify(Object.assign({}, a.d, { settings: 0 })));
  check('settings stay with the device', b.d.settings.quality === 'low');
  check('and it is saved', new RDC.Save(b.store).d.done === 6);
  for (const text of ['', 'hello', '[]', 'null', '{"v":1}', '{"game":"other","save":{"v":1}}', '{"game":"rogue-dice-caves"}', '{"game":"rogue-dice-caves","save":{"v":99}}']) check('no save: ' + text, RDC.Save.unpack(text) === null);
  const odd = RDC.Save.unpack('{"game":"rogue-dice-caves","save":{"v":1,"done":3,"cards":{"A01":99,"X9":1},"deck":["X9"],"news":7,"dust":"a","hints":[],"prize":{"ids":["X9"]},"run":{"state":{"lab":{}}}}}');
  check('a damaged file is repaired', odd.done === 3 && odd.cards.A01 === 2 && !odd.cards.X9 && !RDC.deckProblem(odd.deck) && odd.deck.every(id => C.free(odd, id) >= 0) && odd.dust === 0 && odd.run === null && odd.prize === null && odd.news.length === 0, odd);
}
console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed');
process.exit(bad ? 1 : 0);
