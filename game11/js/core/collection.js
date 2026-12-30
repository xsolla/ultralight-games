/* Rogue Dice Caves — the card collection, the treasure and Stardust (GDD 6.1, 6.6, 6.7). No three.js.
 * All functions work on the saved data (RDC.Save's d):
 *   d.cards = { id: copies }, d.dust, d.news = [ids not looked at yet], d.deck = [12 ids]
 *   d.prize = { level, ids: [3], extra: { id, dust, n } or null, stats } while a card waits to be chosen
 *
 *   d.rare1 = the rare bonus of level 1 was already given
 *   award(d, o)     the chest is open: draws the cards, gives the bonus card at once
 *   take(d, id)     the player's choice; returns { dust, n }: dust is 0, or n copies were already there
 *   swap(d, i, id)  put a card in place i of the deck; returns null, or why not: 'type' | 'none' | 'attack' */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const MAX = 2, DUST = { common: 5, uncommon: 10, rare: 25, legendary: 100 };

  function starter() { const c = {}; for (const id of RDC.STARTER_DECK) c[id] = (c[id] || 0) + 1; return c; }
  const owned = (d, id) => d.cards[id] || 0;
  const inDeck = (d, id) => d.deck.filter(x => x === id).length;
  const free = (d, id) => owned(d, id) - inDeck(d, id);

  // n different cards by the rarity chances of the level.
  function offer(level, rng, n) {
    const p = RDC.Labyrinth.plan(level).rarity, out = [];
    while (out.length < n) {
      const r = RDC.RARITIES[rng.weighted(p)], id = rng.pick(RDC.CARD_IDS.filter(x => RDC.CARDS[x].rarity === r));
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }
  // Level 1 always offers two common Bases and a common Modifier. Its bonus is a rare card once, then a common one (GDD 2.4).
  function firstOffer(rng, again) {
    const pick = (rarity, ok) => rng.pick(RDC.CARD_IDS.filter(id => RDC.CARDS[id].rarity === rarity && ok(id)));
    const a = pick('common', RDC.isBase), b = pick('common', id => RDC.isBase(id) && id !== a), c = pick('common', id => !RDC.isBase(id));
    return [a, b, c, again ? pick('common', id => id !== a && id !== b && id !== c) : pick('rare', () => true)];
  }

  // A third copy turns into Stardust.
  function add(d, id) {
    const n = owned(d, id);
    if (n >= MAX) { const dust = DUST[RDC.CARDS[id].rarity]; d.dust += dust; return { dust, n }; }
    d.cards[id] = n + 1;
    if (!d.news.includes(id)) d.news.push(id);
    return { dust: 0, n: n + 1 };
  }

  // o: { level, seed, all: every cave was visited, stats }. The same labyrinth always holds the same cards.
  function award(d, o) {
    const rng = RDC.Rng.derive(o.seed, 'prize' + o.level), ids = o.level === 1 ? firstOffer(rng, d.rare1) : offer(o.level, rng, 4), extra = ids.pop();
    if (o.level === 1 && o.all) d.rare1 = true;
    d.prize = { level: o.level, ids, extra: o.all ? Object.assign({ id: extra }, add(d, extra)) : null, stats: o.stats || null };
    return d.prize;
  }
  function take(d, id) {
    if (!d.prize || !d.prize.ids.includes(id)) return null;
    d.prize = null;
    return add(d, id);
  }

  function swap(d, i, id) {
    const old = d.deck[i];
    if (old === id) return null;
    if (RDC.isBase(old) !== RDC.isBase(id)) return 'type';
    if (free(d, id) < 1) return 'none';
    const deck = d.deck.slice();
    deck[i] = id;
    if (RDC.deckProblem(deck)) return RDC.deckProblem(deck);
    d.deck = deck;
    return null;
  }

  RDC.Collection = { MAX, DUST, starter, owned, inDeck, free, offer, add, award, take, swap };
})(typeof window !== 'undefined' ? window : globalThis);
