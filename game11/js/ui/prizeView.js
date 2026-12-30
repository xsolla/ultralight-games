/* Rogue Dice Caves — the treasure: three cards turn over, the player takes one (GDD 6.6).
 *
 *   const v = new RDC.PrizeView({ frame, save, onDone() });     onDone: a card was taken and the player goes on
 *   v.show()   shows save.d.prize, over the open chest or over the title screen after a reload
 * The prize stays in the save until a card is taken, so closing the page loses nothing. */
(function (root) {
  'use strict';
  const RDC = root.RDC, t = RDC.t, W = 540, MIN_H = 900;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const name = (id) => RDC.TEXT.cards[id][0];

  class PrizeView {
    constructor(o) {
      this.o = o; this.frame = o.frame; this.save = o.save; this.timers = [];
      this.dim = el('div', 'pz-dim'); this.ui = el('div'); this.ui.id = 'pz';
      this.dim.hidden = this.ui.hidden = true;
      this.frame.append(this.dim, this.ui);
      // The cave behind must not react.
      for (const e of [this.dim, this.ui]) e.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      this.ui.addEventListener('click', (e) => { const b = e.target.closest('[data-pz]'); if (b) this.act(b.dataset.pz, b.dataset.arg); });
      root.addEventListener('keydown', (e) => {
        if (!this.on) return;
        const i = { Digit1: 0, Digit2: 1, Digit3: 2 }[e.code];
        if (i !== undefined && this.prize) this.pick(this.prize.ids[i]);
        else if (e.code === 'Enter' && this.sel && this.prize && !(e.target.closest && e.target.closest('button'))) this.take();
      });
    }
    get on() { return !this.ui.hidden; }

    show() {
      const p = this.prize = this.save.d.prize, d = this.save.d, C = RDC.Collection;
      this.sel = null;
      const note = (id) => { const n = C.owned(d, id); return n >= C.MAX ? '<span class="dust">' + t('prize.dust', { n: C.DUST[RDC.CARDS[id].rarity] }) + '</span>' : n ? t('prize.second') : '<span class="new">' + t('prize.new') + '</span>'; };
      const s = p.stats, x = p.extra;
      this.ui.innerHTML = '<div class="pz-box"><h2>' + t('explore.won') + '</h2>' + (s ? '<p class="pz-stats">' + t('prize.stats', s) + '</p>' : '') +
        '<h3 class="pz-ask">' + t('prize.choose') + '</h3><div class="pz-three"></div>' +
        (x ? '<div class="pz-extra"><div class="pz-slot"></div><p><b>' + t('prize.bonus') + '</b>' + t('prize.bonusText') + '<br><span class="pz-note">' + (x.dust ? '<span class="dust">' + t('prize.dustGot', { n: x.dust }) + '</span>' : x.n > 1 ? t('prize.secondGot') : '<span class="new">' + t('prize.new') + '</span>') + '</span></p></div>' : '') +
        '<div class="pz-btns"><button type="button" class="pz-go" data-pz="take" disabled>' + t('prize.pick') + '</button></div></div>';
      const three = this.ui.querySelector('.pz-three');
      p.ids.forEach((id) => {
        const b = this.flip(id, 'button');
        b.dataset.pz = 'pick'; b.dataset.arg = id;
        const col = el('div', 'pz-col'); col.append(b, el('p', 'pz-note', note(id)));
        three.append(col);
      });
      if (x) this.ui.querySelector('.pz-slot').append(this.flip(x.id, 'div'));
      this.dim.hidden = this.ui.hidden = false;
      this.layout();
      // One after another, the bonus last.
      this.timers.forEach(clearTimeout);
      const calm = document.body.classList.contains('calm');
      this.timers = [...this.ui.querySelectorAll('.pz-flip')].map((f, i) => setTimeout(() => {
        f.classList.add('up'); f.parentNode.classList.add('seen'); if (f.closest('.pz-extra')) f.closest('.pz-extra').classList.add('seen');
        RDC.sfx('card_reveal'); if (f.classList.contains('legendary')) RDC.sfx('card_legendary');
      }, calm ? 0 : 450 + i * 320));
    }
    // A card lying face down.
    flip(id, tag) {
      const b = el(tag, 'pz-flip ' + RDC.CARDS[id].rarity), inner = el('span', 'pz-in');
      if (tag === 'button') b.type = 'button';
      const c = RDC.CardFace.card(id, 'slot3');
      b.setAttribute('aria-label', c.getAttribute('aria-label') + '. ' + t('rarity.' + RDC.CARDS[id].rarity));
      c.insertAdjacentHTML('beforeend', '<span class="pz-rare">' + t('rarity.' + RDC.CARDS[id].rarity) + '</span>');
      inner.append(c, el('span', 'pz-back', RDC.CardFace.icon('dice')));
      b.append(inner);
      return b;
    }
    hide() { this.timers.forEach(clearTimeout); this.dim.hidden = this.ui.hidden = true; this.ui.innerHTML = ''; this.prize = null; }
    layout() { const w = this.frame.clientWidth, h = this.frame.clientHeight, k = Math.min(w / W, h / MIN_H); this.ui.style.transform = 'scale(' + k + ') translateX(-50%)'; this.ui.style.height = h / k + 'px'; }

    act(what, arg) {
      if (what === 'pick') this.pick(arg);
      else if (what === 'take') this.take();
      else if (what === 'home') { this.hide(); this.o.onDone(); }
    }
    pick(id) {
      const f = this.ui.querySelector('.pz-three [data-arg="' + id + '"]');
      if (!this.prize || !f || !f.classList.contains('up')) return;
      this.sel = id;
      for (const b of this.ui.querySelectorAll('.pz-three .pz-flip')) { b.classList.toggle('sel', b === f); b.setAttribute('aria-pressed', b === f); }
      const go = this.ui.querySelector('.pz-go');
      go.disabled = false; go.textContent = t('prize.take', { a: name(id) });
    }
    take() {
      const id = this.sel;
      if (!id || !this.prize) return;
      const r = RDC.Collection.take(this.save.d, id);
      if (r.dust) RDC.sfx('stardust'); else RDC.sfx('card_take');
      this.save.write();
      this.prize = null;
      for (const b of this.ui.querySelectorAll('.pz-three .pz-flip')) { b.disabled = true; b.parentNode.classList.add(b.dataset.arg === id ? 'mine' : 'gone'); }
      this.ui.querySelector('.pz-three .mine .pz-note').innerHTML = r.dust ? '<span class="dust">' + t('prize.dustGot', { n: r.dust }) + '</span>' : r.n > 1 ? t('prize.secondGot') : '<span class="new">' + t('prize.added') + '</span>';
      this.ui.querySelector('.pz-ask').textContent = r.dust ? t('prize.turned', { a: name(id) }) : t('prize.yours', { a: name(id) });
      this.ui.querySelector('.pz-btns').innerHTML = '<button type="button" class="pz-go" data-pz="home">' + t('prize.on') + '</button>';
    }
  }

  RDC.PrizeView = PrizeView;
})(typeof window !== 'undefined' ? window : globalThis);
