/* Rogue Dice Caves — the deck and the collection (GDD 11.2). Lives in a dialog of the title screen.
 *
 *   const v = new RDC.DeckView({ save, onChange() });   box.append(v.el)   v.done() when the dialog closes
 * A press on a card shows its text. Then a press on a card of the other list swaps the two, in either order,
 * so the deck always has 4 Bases and 8 Modifiers. Every change is saved at once. */
(function (root) {
  'use strict';
  const RDC = root.RDC, t = RDC.t, C = RDC.Collection;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const name = (id) => RDC.TEXT.cards[id][0], TYPES = ['attack', 'defense', 'modifier'];

  class DeckView {
    constructor(o) {
      this.o = o; this.save = o.save;
      this.sel = null;      // { deck: place } or { id } from the collection
      this.filter = 'all';
      this.news = this.save.d.news.slice();
      this.el = el('div', 'dk', '<div class="dk-part"><h3></h3><div class="dk-grid bases"></div><h3></h3><div class="dk-grid mods"></div></div><div class="dk-text" aria-live="polite"></div>' +
        '<div class="dk-head"><h3></h3><span class="dk-dust"></span></div><div class="dk-filter"></div><div class="dk-all"><div class="dk-grid"></div></div>');
      const q = (s) => this.el.querySelector(s);
      this.bases = q('.bases'); this.mods = q('.mods'); this.text = q('.dk-text'); this.all = q('.dk-all .dk-grid'); this.filters = q('.dk-filter');
      const h = this.el.querySelectorAll('h3');
      h[0].textContent = t('deck.bases'); h[1].textContent = t('deck.mods'); this.count = h[2];
      this.el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-dk]');
        if (!b) return;
        const [what, arg] = b.dataset.dk.split(':');
        if (what === 'deck') this.press({ deck: +arg }); else if (what === 'own') this.press({ id: arg }); else { this.filter = arg; this.draw(); }
      });
      this.draw();
    }
    // The new cards have been seen.
    done() { this.save.d.news = []; this.save.write(); }

    idOf(s) { return s.deck !== undefined ? this.save.d.deck[s.deck] : s.id; }
    press(s) {
      const a = this.sel, d = this.save.d, same = a && a.deck === s.deck && a.id === s.id;
      this.said = null; this.put = -1;
      if (same) this.sel = null;
      // One from each list, and of the same kind: swap them.
      else if (a && (a.deck === undefined) !== (s.deck === undefined) && RDC.isBase(this.idOf(a)) === RDC.isBase(this.idOf(s))) {
        const i = a.deck !== undefined ? a.deck : s.deck, id = a.id || s.id, old = d.deck[i], why = C.swap(d, i, id);
        if (why) { RDC.sfx('ui_error'); this.said = { bad: true, text: t('deck.no.' + why, { a: name(id) }) }; this.sel = why === 'none' ? s : a; }
        else {
          RDC.sfx('deck_swap');
          this.save.write(); this.sel = null; this.put = i;
          this.said = { text: old === id ? t('deck.same') : t('deck.swapped', { a: name(id), b: name(old) }) };
          if (this.o.onChange) this.o.onChange();
        }
      } else this.sel = s;
      this.draw();
    }

    draw() {
      const d = this.save.d, s = this.sel, kind = s ? RDC.isBase(this.idOf(s)) : null, fromDeck = s && s.deck !== undefined;
      const card = (id, tag) => { const c = RDC.CardFace.card(id, 'deck'); c.dataset.dk = tag; return c; };
      const bases = [], mods = [];
      d.deck.forEach((id, i) => {
        const c = card(id, 'deck:' + i);
        if (s) { if (fromDeck && s.deck === i) c.classList.add('sel'); else if (!fromDeck) c.classList.add(RDC.isBase(id) === kind && C.free(d, s.id) > 0 ? 'fits' : 'dull'); }
        if (this.put === i) c.classList.add('put');
        (RDC.isBase(id) ? bases : mods).push(c);
      });
      this.bases.replaceChildren(...bases); this.mods.replaceChildren(...mods);

      // While a deck card waits for its replacement, only cards that can stand there are shown.
      const fits = (id) => (this.filter === 'all' || RDC.CARDS[id].type === this.filter) && (!fromDeck || RDC.isBase(id) === kind);
      const own = RDC.CARD_IDS.filter(id => C.owned(d, id));
      let list = own.filter(fits);
      if (!list.length) { this.filter = 'all'; list = own.filter(fits); }
      list.sort((a, b) => this.news.includes(b) - this.news.includes(a));
      this.all.replaceChildren(...list.map(id => {
        const c = card(id, 'own:' + id), n = C.owned(d, id), k = C.free(d, id);
        c.insertAdjacentHTML('beforeend', '<span class="dk-n">×' + n + '</span>' + (this.news.includes(id) ? '<span class="dk-new">' + t('title.new') + '</span>' : k < n ? '<span class="dk-in">' + t('deck.in') + '</span>' : ''));
        c.setAttribute('aria-label', c.getAttribute('aria-label') + '. ' + t('deck.copies', { n, k }));
        if (!k) c.classList.add('dull');
        if (s && !fromDeck && s.id === id) c.classList.add('sel');
        return c;
      }));
      this.filters.innerHTML = ['all'].concat(TYPES).map(f => '<button type="button" data-dk="filter:' + f + '" class="' + f + (f === this.filter ? ' on' : '') + '" aria-pressed="' + (f === this.filter) + '"' + (fromDeck && f !== 'all' && (f === 'modifier') === kind ? ' disabled' : '') + '>' + (f === 'all' ? '' : RDC.CardFace.icon(RDC.CardFace.TYPE_ICON[f])) + t('deck.filter.' + f) + '</button>').join('');
      this.count.textContent = t('deck.collection', { n: own.length, all: RDC.CARD_IDS.length });
      this.el.querySelector('.dk-dust').textContent = t('deck.dust', { n: d.dust });

      const id = s && this.idOf(s);
      this.text.className = 'dk-text' + (this.said && this.said.bad ? ' bad' : '');
      this.text.innerHTML = this.said ? '<p>' + this.said.text + '</p>' : !s ? '<p>' + t(d.run ? 'deck.hintRun' : 'deck.hint') + '</p>'
        : '<p><b>' + name(id) + '</b> · ' + t('rarity.' + RDC.CARDS[id].rarity) + '<br>' + RDC.TEXT.cards[id][1] + '</p><p class="do">' + t(fromDeck ? 'deck.pickNew' : C.free(d, id) > 0 ? 'deck.pickOld' : 'deck.allIn') + '</p>';
    }
  }

  RDC.DeckView = DeckView;
})(typeof window !== 'undefined' ? window : globalThis);
