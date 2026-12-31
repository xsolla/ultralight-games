/* Rogue Dice Caves — first-time hints on level 1 (GDD 11.5). Each one is shown once.
 *
 *   const h = new RDC.Hints(save);
 *   h.explore(view), h.battle(view)   after every draw(): shows, changes or hides the hint of that screen
 *   h.done(id)   the player already did it      h.skip()   a press on the hint      h.clear()   another labyrinth
 * A hint never stops the game: it goes away when the player does what it says, walks on or presses it.
 * It comes DELAY after everything else on the screen (the animation is in css/explore.css), so the eye catches it.
 * One that was gone before it came into sight does not count as shown. The map hint has its own box beside the map.
 * save.d.hints = { id: true } holds the hints already shown, save.d.settings.hints switches them all. */
(function (root) {
  'use strict';
  const RDC = root.RDC, t = RDC.t;
  const BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path fill="rgba(255,208,106,.3)" d="M9 17c0-2.500-3-3.800-3-7.500a6 6 0 0 1 12 0c0 3.700-3 5-3 7.500z"/><path d="M9.500 20.500h5"/></svg>';
  const CROSS = '<svg class="x" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  const DELAY = 900;   // ms, the same as --tip-wait in css/explore.css

  class Hints {
    constructor(save) { this.save = save; this.clear(); }
    clear() { this.now = null; this.box = null; this.mapFrom = null; this.saw = false; this.since = 0; }

    on(level) { return level === 1 && this.save.d.settings.hints; }
    fresh(id) { return !this.save.d.hints[id]; }
    done(id) {
      if (this.now === id) { this.now = null; this.put(this.box, ''); }
      if (this.fresh(id)) { this.save.d.hints[id] = true; this.save.write(); }
    }
    skip() { if (this.now) this.done(this.now); }
    // Has the current hint been in sight?
    seen() { return this.saw || !!(this.box && this.box.dataset.text) && performance.now() - this.since > DELAY; }

    put(box, text) {
      if (!box || box.dataset.text === text) return;
      if (box === this.box && this.seen()) this.saw = true;
      box.dataset.text = text;
      box.hidden = true;
      box.innerHTML = text ? BULB + '<span>' + text + '</span>' + CROSS : '';
      if (!text) return;
      void box.offsetWidth; box.hidden = false; this.since = performance.now();   // the animation starts again
      const since = this.since;
      setTimeout(() => { if (this.since === since && !box.hidden && box.dataset.text === text) RDC.sfx('hint_show'); }, DELAY);
    }
    // The hint for this moment, or null. One that was on the screen and is no longer needed never returns.
    set(box, id, text) {
      if (this.now !== id) {
        if (this.now && this.seen()) this.done(this.now);
        this.put(this.box, '');
        this.saw = false;
      }
      this.now = id; this.box = box;
      this.put(box, id ? text || t('hint.' + id) : '');
    }

    explore(v) {
      const e = v.e, s = e.s, busy = v.fighting || v.lock || v.aim || s.over || v.flight.busy;
      let id = null, text;
      if (busy || !this.on(s.lab.level)) { this.put(v.tip, ''); this.put(v.mapTip, ''); }
      else {
        const c = e.cave(), door = [0, 1, 2, 3].find(d => e.kind(d) === 'door');
        if (s.steps && this.fresh('move')) this.done('move');
        if (c.enemy) id = null;
        else if (this.fresh('move')) id = 'move';
        else if (this.fresh('key') && c.things.some(x => x.t === 'key')) id = 'key';
        else if (this.fresh('gear') && c.things.some(x => x.t === 'gear')) id = 'gear';
        else if (this.fresh('door') && door !== undefined) {
          id = 'door';
          text = t(s.slots.some(x => x && x.t === 'key' && x.color === e.color(door)) ? 'hint.doorKey' : 'hint.door');
        } else if (this.fresh('map') && s.steps >= 2) {
          // It stays for the cave where it was first seen and the next one.
          if (this.now === 'map' && this.mapFrom === null && this.saw) this.mapFrom = s.steps;
          if (this.mapFrom === null || s.steps <= this.mapFrom) id = 'map';
        }
        this.set(id === 'map' ? v.mapTip : v.tip, id, text);
      }
      v.ui.classList.toggle('tip-map', id === 'map');
    }

    battle(v) {
      if (!this.on(v.last.level)) { this.put(v.tip, ''); return; }
      const b = v.b, first = !v.busy && v.phase === 'cards' && b.turn() === 'player' && !b.s.player.strike.length;
      let id = null;
      if (first && this.fresh('cards')) id = 'cards';
      // After the first dice: in round 2, or in the next battle if the first one ended at once.
      else if (first && (b.s.round > 1 || !this.fresh('dice')) && this.fresh('block')) id = 'block';
      else if (v.placing && this.fresh('dice')) id = 'dice';
      else if (v.placing && b.mayClash() && this.fresh('clash')) id = 'clash';
      this.set(v.tip, id);
    }
  }

  RDC.Hints = Hints;
})(typeof window !== 'undefined' ? window : globalThis);
