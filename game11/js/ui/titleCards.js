/* Rogue Dice Caves — four cards that float in on the title screen, one of every rarity, until the wind of the battle
 * (cardWind.js) takes them. They show what can be found in the caves.
 *
 *   const c = new RDC.TitleCards(frame);     its layer lies above the cave and below the buttons
 *   c.start({ k, top, bottom, calm })        between top and bottom (units of the title column, k pixels each)
 *   c.update(dt)   c.on   they are here      c.leave()   the player goes, they fade      c.clear()   away at once
 * In a wide window they stand in a row, on a phone two by two. Reduced motion: they only appear, shine and fade. */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const CW = 168, CH = 182, GAP = 26, COME = 0.75, LATE = 0.2, STAY = 5.2, TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a), any = (list) => list[Math.floor(Math.random() * list.length)];
  const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

  class TitleCards {
    constructor(frame) {
      this.frame = frame; this.el = document.createElement('div'); this.el.id = 'tc'; this.el.setAttribute('aria-hidden', 'true');
      frame.append(this.el);
      this.wind = new RDC.CardWind(this.el);
      this.last = []; this.clear();
    }
    clear() { this.wind.clear(); for (const c of this.cards || []) c.e.remove(); this.cards = []; this.on = false; this.el.className = ''; this.el.hidden = true; }
    leave() { this.el.className = 'gone'; }

    start(o) {
      this.clear();
      const free = o.bottom - o.top, wide = this.frame.clientWidth / o.k;
      // The bigger way wins: four in a row or two by two.
      const row = Math.min(1, wide / (4 * CW + 3 * GAP + 70), free / (CH + 40)), two = Math.min(1, wide / (2 * CW + GAP + 50), free / (2 * CH + GAP + 30));
      const n = row >= two ? 4 : 2, s = Math.max(row, two), mid = (o.top + free / 2) / s;
      this.k = o.k * s; this.calm = o.calm; this.t = 0; this.blown = this.blew = false; this.on = true;
      this.cy = n === 4 ? mid - 60 : mid;
      this.el.style.transform = 'scale(' + this.k + ') translateX(-50%)'; this.el.hidden = false;
      this.cards = RDC.RARITIES.map((r, i) => {
        const id = any(RDC.CARD_IDS.filter(x => RDC.CARDS[x].rarity === r && !this.last.includes(x))), e = document.createElement('div'), card = RDC.CardFace.card(id, 'slot3');
        card.removeAttribute('title'); card.append(RDC.CardFace.el('b', 'tc-rare', RDC.t('rarity.' + r)));
        e.className = 'slot'; e.append(card); this.el.append(e);
        const col = i % n - (n - 1) / 2, line = n === 4 ? 0 : (i < 2 ? -0.5 : 0.5);
        e.style.cssText = 'opacity:0;width:' + CW + 'px;left:' + (270 + col * (CW + GAP) - CW / 2) + 'px;top:' + (mid + line * (CH + GAP) - CH / 2) + 'px';
        // Every card has its own slow way of floating.
        return { e, id, r, i, said: false, tilt: (n === 4 ? col * 3 : col * line * 14) + rnd(-1.5, 1.5), a: rnd(0, TAU), b: rnd(0, TAU), v: rnd(0.85, 1.15) };
      });
      this.last = this.cards.map(c => c.id);
      this.float();
    }

    // Floating uses translate and rotate, which add to the transform that the wind gives them; it fades as they lift off.
    float() {
      if (this.calm) return;
      const over = this.t - STAY, k = 1 - smooth((over - 0.45) / 0.8), sway = 1 - smooth((over + 0.6) / 0.6);
      for (const c of this.cards) {
        const t = this.t * c.v, come = Math.min(1, Math.max(0, (this.t - c.i * LATE) / COME)), up = 1 - Math.pow(1 - come, 3);
        c.e.style.translate = (Math.sin(t * 1.1 + c.a) * 5 * k).toFixed(2) + 'px ' + (Math.sin(t * 1.7 + c.b) * 8 * k + (1 - up) * 90).toFixed(2) + 'px';
        c.e.style.rotate = ((c.tilt + Math.sin(t * 1.3 + c.a) * 2.2) * k).toFixed(2) + 'deg';
        if (this.blown) continue;
        c.e.style.opacity = smooth(come * 2);
        c.e.style.transform = 'perspective(700px) rotateY(' + ((1 - up) * -110 + Math.sin(t * 1.25 + c.b) * 13 * sway).toFixed(2) + 'deg) rotateX(' + (Math.sin(t * 1.5 + c.a) * 8 * sway).toFixed(2) + 'deg) scale(' + (0.55 + 0.45 * up).toFixed(3) + ')';
      }
    }

    update(dt) {
      if (!this.on) return;
      this.t += dt;
      for (const c of this.cards) if (!c.said && this.t > c.i * LATE) { c.said = true; RDC.sfx('card_reveal', 0.25); }
      if (this.calm && !this.blown) for (const c of this.cards) c.e.style.opacity = smooth(this.t / 0.6);
      if (!this.blown && this.t >= STAY) {
        this.blown = true;
        // The wind measures where they lie, so they are straight for a moment that nobody sees.
        for (const c of this.cards) c.e.style.translate = c.e.style.rotate = c.e.style.transform = 'none';
        this.wind.begin({ slots: this.cards.map(c => c.e), side: 'player', k: this.k, calm: this.calm, cy: this.cy });
        RDC.sfx('card_shine', 0.5);
      }
      this.float();
      if (!this.blown) return;
      const t = this.t - STAY;
      if (!this.calm && !this.blew && t > 0.35) { this.blew = true; RDC.sfx('card_wind', 0.6); }
      this.wind.at(t);
      if (t >= this.wind.length) this.clear();
    }
  }

  RDC.TitleCards = TitleCards;
})(typeof window !== 'undefined' ? window : globalThis);
