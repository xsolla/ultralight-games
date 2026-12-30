/* Rogue Dice Caves — the player's progress in the browser's local storage (GDD 13.4). No three.js.
 *
 *   const save = new RDC.Save();      save.d is plain data; change it, then save.write()
 *   save.d = { v, played, done, hp, rest, biome, fork, run, deck, hints, settings: { quality, calm, hints, sound, music } }
 *     played  the player entered a labyrinth at least once
 *     done    the highest level finished, 0 for none
 *     hp      the health the hero enters the next labyrinth with, or entered the unfinished one with
 *     rest    a level was finished, so he rests before the next one
 *     biome   the way he chose after the last finished level, null before the first choice
 *     fork    the treasure cave while that choice waits: { cave: seed, biome, slots, doors, ways: [3 biomes] } or null
 *     run     the unfinished labyrinth: { state, deck } or null; state is RDC.Explore's e.s
 *             (a battle is not saved: it starts again)
 *     hints   the first-time hints already shown, see js/ui/hints.js
 *     cards, dust, news, prize    the collection, see js/core/collection.js
 *   save.next    the level after the last finished one     save.reset() forgets everything
 *   save.biomeFor(level)    the caves it will be in; null means nobody knows (an old save above level 20)
 *   save.pack()  the progress as text for a file           save.load(d) replaces the progress with
 *   RDC.Save.unpack(text)                                  what was read from a file, or null if it is no save
 * Without local storage the game still works, it only forgets when the page closes. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const KEY = 'rogue-dice-caves', VERSION = 1;
  const fresh = () => ({ v: VERSION, played: false, done: 0, hp: 100, rest: false, biome: null, fork: null, run: null, deck: RDC.STARTER_DECK.slice(), cards: RDC.Collection.starter(), dust: 0, news: [], prize: null, rare1: false, hints: {}, settings: { quality: 'auto', calm: null, hints: true, sound: true, music: true } });
  const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const goodDeck = (deck) => Array.isArray(deck) && deck.every(id => RDC.CARDS[id]) && !RDC.deckProblem(deck);

  // Saved data made safe to play with; null if it is not a save of this game.
  function read(old) {
    if (!plain(old) || old.v !== VERSION) return null;
    const d = Object.assign(fresh(), old, { settings: Object.assign(fresh().settings, old.settings) });
    if (!plain(d.cards)) d.cards = RDC.Collection.starter();
    for (const id in d.cards) if (!RDC.CARDS[id] || !Number.isInteger(d.cards[id]) || d.cards[id] < 0) delete d.cards[id]; else d.cards[id] = Math.min(RDC.Collection.MAX, d.cards[id]);
    if (!goodDeck(d.deck) || d.deck.some(id => RDC.Collection.free(d, id) < 0)) {
      d.deck = RDC.STARTER_DECK.slice();
      const first = RDC.Collection.starter();
      for (const id in first) d.cards[id] = Math.max(first[id], d.cards[id] || 0);
    }
    d.news = Array.isArray(d.news) ? d.news.filter(id => RDC.CARDS[id]) : [];
    if (!Number.isInteger(d.dust) || d.dust < 0) d.dust = 0;
    if (!plain(d.hints)) d.hints = {};
    if (d.prize && !(Array.isArray(d.prize.ids) && d.prize.ids.every(id => RDC.CARDS[id]))) d.prize = null;
    if (!Number.isInteger(d.done) || d.done < 0) d.done = 0;
    if (!Number.isInteger(d.hp) || d.hp < 1 || d.hp > 100) d.hp = 100;
    d.rest = d.rest === true;
    const known = (b) => RDC.Labyrinth.BIOMES.includes(b), f = d.fork;
    if (!known(d.biome)) d.biome = null;
    if (!(plain(f) && Number.isInteger(f.cave) && known(f.biome) && Array.isArray(f.slots) && f.slots.length === 4 && Array.isArray(f.doors) && Array.isArray(f.ways) && f.ways.length === 3 && f.ways.every(known))) d.fork = null;
    const s = d.run && d.run.state;
    if (!(s && !s.over && plain(s.lab) && Array.isArray(s.lab.caves) && s.lab.caves[s.at] && plain(s.seen) && Array.isArray(s.slots) && goodDeck(d.run.deck))) d.run = null;
    return d;
  }

  class Save {
    constructor(store) {
      try { this.store = store || root.localStorage; } catch (e) { this.store = null; }
      this.d = null;
      try { this.d = read(JSON.parse(this.store.getItem(KEY))); } catch (e) { /* nothing saved, or it cannot be read */ }
      if (!this.d) this.d = fresh();
    }
    get next() { return this.d.done + 1; }
    biomeFor(level) { return level === 1 ? 'crystal' : this.d.biome || RDC.Labyrinth.plan(level).biome; }
    write() { try { this.store.setItem(KEY, JSON.stringify(this.d)); return true; } catch (e) { return false; } }
    // Settings belong to the device, not to the adventure, so they stay.
    reset() { this.d = Object.assign(fresh(), { settings: this.d.settings }); this.write(); }
    pack() { return JSON.stringify({ game: KEY, save: this.d }); }
    load(d) { this.d = Object.assign(d, { settings: this.d.settings }); this.write(); }
    static unpack(text) { try { const f = JSON.parse(text); return f.game === KEY ? read(f.save) : null; } catch (e) { return null; } }
  }

  Save.KEY = KEY;
  RDC.Save = Save;
})(typeof window !== 'undefined' ? window : globalThis);
