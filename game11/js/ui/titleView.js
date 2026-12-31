/* Rogue Dice Caves — the title screen: a live cave, the name in stone, two dice to play with,
 * one big button that depends on the progress, My Deck and the settings. Monsters come by (titleGuests.js),
 * and between them four cards that the wind takes (titleCards.js).
 *
 *   const v = new RDC.TitleView({ frame, fade, cr, save, onPlay(level), onSettings(), onLoad() });
 *   v.show()   v.update(dt) before cr.render(dt)   v.layout() after a resize   v.hide() once the game has its own cave
 * onPlay gets a level, or null to continue the unfinished labyrinth. It is called in the dark of the passage. */
(function (root) {
  'use strict';
  const RDC = root.RDC, t = RDC.t;
  const W = 540, MIN_H = 900, ITEM = 84;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const LOGO = ['M73.6664 4.53827C84.0077 4.53827 92.1272 12.6598 92.1272 22.9991C92.1272 33.3383 84.0077 41.4599 73.6664 41.4599C63.3271 41.4599 55.2078 33.3383 55.2078 22.9991C55.2078 12.6598 63.3272 4.53829 73.6664 4.53827ZM73.6664 11.6001C67.4629 11.6001 62.7728 16.4937 62.7728 22.9991C62.7728 29.5065 67.4629 34.398 73.6664 34.398C79.872 34.398 84.5622 29.5065 84.5622 22.9991C84.5622 16.4937 79.872 11.6001 73.6664 11.6001Z',
    'M18.0542 16.6417L26.3277 5.34541H35.0034L22.2521 22.2765L36.0119 40.6531H26.884L17.7546 28.3332L8.725 40.6531H0.00012207L13.5575 22.6895L0.605567 5.34541H9.68396L18.0542 16.6417Z',
    'M42.9917 15.4836L49.9509 24.2107C51.4643 26.1266 52.1706 27.9419 52.1706 29.9091C52.1706 31.8763 51.4643 33.6917 49.9509 35.6097L45.9669 40.6531H36.9893L45.1088 30.2622L38.1987 21.5865C36.7367 19.7712 36.0304 18.005 36.0304 16.1404C36.0304 14.2225 36.7367 12.4584 38.1987 10.6925L42.7391 5.34541H51.5156L42.9917 15.4836Z',
    'M118.379 40.6531H109.502L90.5358 5.34541H99.4151L118.379 40.6531Z', 'M116.976 5.34541L131.944 33.2089L146.393 5.34541H151.688L169.997 40.6531H127.065L108.101 5.34541H116.976ZM139.348 34.0962H158.385L148.875 15.1397L139.348 34.0962Z'];
  const GEAR = (() => {
    let d = '';
    for (let i = 0; i < 8; i++) for (const [a, r] of [[-0.29, 7.6], [-0.19, 10.4], [0.19, 10.4], [0.29, 7.6]]) { const w = (i / 8) * Math.PI * 2 + a; d += (d ? 'L' : 'M') + (12 + Math.cos(w) * r).toFixed(2) + ' ' + (12 + Math.sin(w) * r).toFixed(2); }
    return '<svg class="tt-gearicon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="' + d + 'ZM12 8.4a3.600 3.600 0 1 0 0 7.200a3.600 3.600 0 0 0 0-7.200z"/></svg>';
  })();
  const CROSS = '<button type="button" class="tt-x" data-do="close" aria-label="' + t('title.close') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';

  class TitleView {
    constructor(o) {
      this.o = o; this.frame = o.frame; this.cr = o.cr; this.save = o.save; this.on = false;
      // The logo and the fullscreen button keep to the corners of the window, the rest is a portrait column.
      this.corner = el('div', 'tt-corner', '<svg class="tt-logo" viewBox="0 4.538 170 36.922" role="img" aria-label="Xsolla">' + LOGO.map(d => '<path fill="#80EAFF" fill-rule="evenodd" d="' + d + '"/>').join('') + '</svg><div class="tt-fs"></div>');
      this.ui = el('div'); this.ui.id = 'tt';
      this.ui.innerHTML = '<h1 aria-label="Rogue Dice Caves"><canvas class="tt-name"></canvas></h1><div class="tt-low"></div><div class="tt-modal" hidden></div>';
      this.name = this.ui.querySelector('.tt-name'); this.low = this.ui.querySelector('.tt-low'); this.modal = this.ui.querySelector('.tt-modal');
      this.ui.hidden = this.corner.hidden = true;
      this.tease = new RDC.TitleCards(this.frame);
      this.frame.append(this.ui, this.corner);
      if (o.onSound) RDC.Chrome.soundButton(this.corner.querySelector('.tt-fs'), o.onSound);
      RDC.Chrome.fullscreenButton(this.corner.querySelector('.tt-fs'), o.onResize);
      this.ui.addEventListener('click', (e) => {
        const b = e.target.closest('[data-do]');
        if (b) this.act(b.dataset.do, b.dataset.arg);
        else if (e.target === this.modal) this.close();
      });
      this.frame.addEventListener('pointerdown', (e) => {
        if (!this.on || this.out || this.ui.hidden || !this.modal.hidden || e.target.closest('button')) return;
        if (this.nearDice(e.clientX, e.clientY)) { this.roll(); RDC.sfx('dice_roll'); }
        else this.guests.tap(e.clientX, e.clientY, 85 * Math.max(0.7, this.k));
      });
      root.addEventListener('keydown', (e) => this.key(e));
      this.file = el('input'); this.file.type = 'file'; this.file.accept = '.txt,.json,text/plain,application/json'; this.file.hidden = true;
      this.file.addEventListener('change', () => { const f = this.file.files[0]; if (f) f.text().then(s => this.opened(s)); this.file.value = ''; });
      this.ui.append(this.file);
    }

    // --- The cave behind the title ---

    // Also what the player sees through the ways after the treasure (forkView.js).
    static cave(level, biome, quality) { return { seed: RDC.hashSeed(level, 'title'), biome, slots: ['passage', 'passage', 'wall', 'passage'], states: {}, quality }; }
    // Old saves above level 20 have not chosen yet, so nothing is promised.
    biomeName(level) { const b = this.save.biomeFor(level); return b ? RDC.BIOMES[b].name : t('title.anyBiome'); }

    show() {
      const d = this.save.d, level = d.run ? d.run.state.lab.level : this.save.next;
      const biome = d.run ? d.run.state.lab.biome : this.save.biomeFor(level) || RDC.Rng.derive(level, 'title').pick(RDC.Labyrinth.BIOMES);
      this.drop();
      const v = this.view = RDC.CaveBuilder.build(TitleView.cave(level, biome, this.cr.quality));
      this.cr.setView(v); this.cr.resetPose(); this.cr.idle = true;
      const foe = Object.values(RDC.Monsters.defs).find(m => m.biome === biome && !m.elite);
      this.eyes = RDC.CaveThings.layer(v, { eyes: [{ slot: 0, count: 1, style: foe.eyes }] });
      this.dice = new RDC.Dice3D(v.group, v.shape.floorAt);
      const face = () => 1 + Math.floor(Math.random() * 6);
      this.guests = new RDC.TitleGuests({ cr: this.cr, view: v, dice: () => this.dice, kick: () => { this.dice.kick('player', [{ slot: 0, value: face() }, { slot: 2, value: face() }]); RDC.sfx('dice_roll', 0.5); } });
      this.tease.clear(); this.teaseIn = d.played ? 8 + Math.random() * 16 : 1.6;   // a new player sees the cards first
      this.time = 0; this.out = null; this.on = true;
      this.ui.hidden = this.corner.hidden = false; this.ui.classList.remove('gone'); this.corner.classList.remove('gone');
      RDC.stoneText(this.name, [{ text: 'ROGUE DICE', size: 68 }, { text: 'CAVES', size: 112 }], { width: W, glow: v.theme.glow, accent: v.theme.crystal[2] });
      this.close(); this.draw(); this.layout();   // layout also rolls the dice
    }
    // The cave goes; call it when another one is on the screen.
    drop() {
      if (!this.view) return;
      this.guests.dispose(); this.eyes.dispose(); this.dice.dispose();
      if (this.cr.view === this.view) this.cr.setView(null);
      this.view.dispose(); this.view = null;
    }
    hide() { this.drop(); this.tease.clear(); this.on = false; this.out = null; this.ui.hidden = this.corner.hidden = true; }

    layout() {
      const w = this.frame.clientWidth, h = this.frame.clientHeight, k = this.k = Math.min(w / W, h / MIN_H);
      this.ui.style.transform = 'scale(' + k + ') translateX(-50%)';
      this.ui.style.height = h / k + 'px';
      if (this.tease.on) this.tease.clear();   // their places are for the old size
      this.placeDice();
    }
    // The dice lie just above the buttons; in a wide window, where the floor ends too low for that, beside them.
    placeDice() {
      const main = this.low.querySelector('.tt-main');
      if (!this.on || this.out || !main) return;
      const cr = this.cr, top = this.frame.getBoundingClientRect(), low = main.getBoundingClientRect(), limit = low.top - top.top - 46 * this.k, p = cr.camera.position.clone(), was = this.dice.shift + this.dice.spread * 10;
      cr.applyPose(); cr.camera.updateMatrixWorld();
      const at = (x, z) => p.set(x, this.view.shape.floorAt(x, z) || 0, z).project(cr.camera);
      let shift = -0.35, spread = 0.4;
      if (top.width > top.height * 1.1) {
        shift = -0.8;
        while (spread < 2.2 && at(spread, -0.88 + shift).x * 0.5 * top.width < low.width / 2 + 75 * this.k) spread += 0.05;
      } else while (shift > -2.4 && (-at(0, -0.88 + shift).y * 0.5 + 0.5) * top.height >= limit) shift -= 0.1;
      this.dice.shift = shift; this.dice.spread = spread;
      if (Math.abs(was - shift - spread * 10) > 0.05) this.roll();
    }

    roll() { const r = () => 1 + Math.floor(Math.random() * 6); this.dice.throw('player', [{ slot: 0, value: r() }, { slot: 2, value: r() }]); }
    nearDice(cx, cy) {
      const r = this.frame.getBoundingClientRect();
      return [0, 2].some(i => { const p = this.dice.dice.player[i].mesh.position.clone().project(this.cr.camera); return Math.hypot((p.x * 0.5 + 0.5) * r.width - (cx - r.left), (-p.y * 0.5 + 0.5) * r.height - (cy - r.top)) < 62 * Math.max(0.7, this.k); });
    }

    update(dt) {
      if (!this.on) return;
      this.time += dt;
      this.dice.update(dt); this.eyes.update(this.cr.time);
      this.cardsCome(dt);
      this.guests.update(dt);
      const s = this.time % 13;
      this.eyes.group.visible = !this.guests.busy && ((s > 4 && s < 8.5) || (s > 8.7 && s < 10.5));
      const o = this.out, p = this.cr.pose;
      if (!o) { this.cr.targetYaw = this.cr.calm ? 0 : Math.sin(this.time * 0.22) * 0.07; return; }
      // Fly into the passage; the game starts in the dark.
      o.t = Math.min(1, o.t + dt / 0.95);
      const u = o.t * o.t * (1.6 - 0.6 * o.t), a = o.curve.getPointAt(u), b = o.curve.getPointAt(Math.min(1, u + 0.08)), turn = Math.min(1, o.t / 0.35);
      p.x = a.x; p.y = a.y; p.z = a.z;
      if (a.distanceTo(b) > 0.01) p.yaw = o.yaw * (1 - turn) + Math.atan2(a.x - b.x, a.z - b.z) * turn;
      this.o.fade.style.opacity = Math.max(0, Math.min(1, (o.t - 0.6) / 0.38));
      if (o.t >= 1) { this.out = null; this.on = false; this.o.onPlay(o.level); }
    }
    // The cards and the monsters take turns: each would hide the other.
    cardsCome(dt) {
      const c = this.tease, g = this.guests;
      this.teaseIn -= dt;
      if (!c.on && this.teaseIn <= 0 && !this.out && !g.busy && !g.gen && !this.ui.hidden && this.modal.hidden) {
        const f = this.frame.getBoundingClientRect(), y = (v) => (v - f.top) / this.k;
        c.start({ k: this.k, top: y(this.name.getBoundingClientRect().bottom), bottom: y(this.low.getBoundingClientRect().top), calm: this.cr.calm });
        this.teaseIn = 30 + Math.random() * 25;
      }
      c.update(dt);
      if (c.on) g.pause = Math.max(g.pause, 1);
    }
    play(level) {
      if (this.out || !this.on) return;
      this.close();
      this.ui.classList.add('gone'); this.corner.classList.add('gone');
      RDC.sfx('cave_whoosh');
      this.guests.scatter(); this.tease.leave();
      this.cr.idle = false;
      this.out = { t: 0, level, yaw: this.cr.pose.yaw, curve: RDC.Flight.outPath(this.view.shape, 0) };
    }

    // --- Buttons ---

    draw() {
      const d = this.save.d;
      let main, hint, what = 'play', arg = '';
      if (d.run) {
        const e = new RDC.Explore({ state: d.run.state });
        main = t('title.continue'); hint = t('title.continueHint', { n: e.s.lab.level, p: e.percent, hp: e.s.hp }); what = 'continue';
      } else if (!d.done) { main = t('title.play'); hint = t('title.playHint'); arg = 1; }
      else { main = t('title.next'); hint = t('title.nextHint', { a: this.biomeName(this.save.next), n: this.save.next }) + (d.hp < 100 ? ' · ' + t('title.nextHp', { hp: d.hp }) : ''); what = 'levels'; }
      this.low.innerHTML = '<button type="button" class="tt-main" data-do="' + what + '" data-arg="' + arg + '"><b>' + main + '</b><span>' + hint + '</span></button>' +
        '<div class="tt-row">' + (d.played ? '<button type="button" class="tt-deck" data-do="deck">' + RDC.CardFace.icon('cards') + t('title.deck') + (d.news.length ? '<span class="tt-badge">' + t('title.newCards', { n: d.news.length }) + '</span>' : '') + '</button>' : '') +
        '<button type="button" class="tt-gear" data-do="settings" aria-label="' + t('title.settings') + '">' + GEAR + '</button></div>';
    }
    act(what, arg) {
      if (!this.on || this.out) return;
      if (what === 'play') this.play(+arg);
      else if (what === 'continue') this.play(null);
      else if (what === 'levels') this.levels();
      else if (what === 'level') this.spin(+arg);
      else if (what === 'go') this.play(this.save.next - this.sel);
      else if (what === 'deck') this.deck();
      else if (what === 'settings') this.settings();
      else if (what === 'quality') { this.save.d.settings.quality = arg; this.changed(); }
      else if (what === 'calm') { this.save.d.settings.calm = !this.cr.calm; this.changed(); }
      else if (what === 'sound') { this.o.onSound(arg); this.settings(); }
      else if (what === 'hints') { const s = this.save.d.settings; s.hints = !s.hints; if (s.hints) this.save.d.hints = {}; this.changed(); }
      else if (what === 'export') this.keep();
      else if (what === 'import') this.file.click();
      else if (what === 'importYes') { this.save.load(this.loaded); this.loaded = null; this.o.onLoad(); }
      else if (what === 'reset') this.settings(true);
      else if (what === 'resetYes') { this.save.reset(); this.show(); }
      else if (what === 'close') this.close();
    }
    changed() { this.save.write(); this.o.onSettings(); this.settings(); }
    key(e) {
      if (!this.on || this.out || this.frame.querySelector('#pz:not([hidden])')) return;
      const wheel = this.modal.querySelector('.tt-wheel');
      if (e.code === 'Escape' && !this.modal.hidden) this.close();
      else if (wheel && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) { e.preventDefault(); this.spin(this.sel + (e.code === 'ArrowDown' ? 1 : -1)); }
      else if (e.code === 'Enter' && !(e.target && e.target.closest && e.target.closest('button'))) { e.preventDefault(); const b = wheel ? this.modal.querySelector('[data-do=go]') : this.modal.hidden && this.low.querySelector('.tt-main'); if (b) b.click(); }
    }

    open(title, html, cls) { this.modal.innerHTML = '<div class="tt-box ' + (cls || '') + '" role="dialog" aria-label="' + title + '"><h2>' + title + '</h2>' + CROSS + html + '</div>'; this.modal.hidden = false; this.ui.classList.add('covered'); }
    close() {
      this.modal.hidden = true; this.modal.innerHTML = ''; this.ui.classList.remove('covered');
      if (this.cards) { this.cards.done(); this.cards = null; this.draw(); }
    }

    // The wheel of levels: the next one on top, every lower one below it.
    levels() {
      const n = this.save.next;
      let list = '';
      for (let i = 0; i < n; i++) list += '<button type="button" tabindex="-1" class="tt-level" data-do="level" data-arg="' + i + '"><b>' + t('explore.level', { n: n - i }) + (i ? '' : '<i>' + t('title.new') + '</i>') + '</b><span>' + this.biomeName(n - i) + '</span></button>';
      this.open(t('title.choose'), '<div class="tt-wheelbox"><div class="tt-wheel">' + list + '</div></div><p class="tt-info"></p><button type="button" class="tt-go" data-do="go">' + t('title.go') + '</button>', 'levels');
      const w = this.wheel = this.modal.querySelector('.tt-wheel');
      w.style.setProperty('--item', ITEM + 'px');
      const mark = () => {
        const i = Math.max(0, Math.min(n - 1, Math.round(w.scrollTop / ITEM)));
        if (i === this.sel && w.children[i].classList.contains('on')) return;
        this.sel = i;
        for (const c of w.children) c.classList.toggle('on', +c.dataset.arg === i);
        const p = RDC.Labyrinth.plan(n - i);
        this.modal.querySelector('.tt-info').textContent = t('title.levelInfo', { caves: p.caves, battles: p.battles });
      };
      w.addEventListener('scroll', mark);
      // Fingers scroll by themselves; a mouse may drag the wheel too.
      let down = null;
      w.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') down = { y: e.clientY, top: w.scrollTop, moved: false }; });
      w.addEventListener('pointermove', (e) => {
        if (!down) return;
        if (!down.moved && Math.abs(e.clientY - down.y) > 5) { down.moved = true; w.style.scrollSnapType = 'none'; w.setPointerCapture(e.pointerId); }
        if (down.moved) w.scrollTop = down.top - (e.clientY - down.y) / this.k;
      });
      const up = () => { if (down && down.moved) { this.dragged = performance.now(); this.spin(Math.round(w.scrollTop / ITEM)); setTimeout(() => { w.style.scrollSnapType = ''; }, 350); } down = null; };
      w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
      w.addEventListener('click', (e) => { if (performance.now() - (this.dragged || -999) < 60) e.stopPropagation(); }, true);
      this.sel = -1; w.scrollTop = 0; mark();
    }
    spin(i) { const n = this.save.next; this.wheel.scrollTo({ top: Math.max(0, Math.min(n - 1, i)) * ITEM, behavior: this.cr.calm ? 'auto' : 'smooth' }); }

    deck() {
      this.open(t('title.deck'), '', 'deck');
      this.cards = new RDC.DeckView({ save: this.save });
      this.modal.querySelector('.tt-box').append(this.cards.el);
    }

    // --- The progress as a file ---

    keep() {
      const now = new Date(), two = (n) => String(n).padStart(2, '0'), name = 'rogue-dice-caves-' + now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + '.txt';
      const a = el('a'), url = URL.createObjectURL(new Blob([this.save.pack()], { type: 'text/plain' }));
      a.href = url; a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this.settings(false, t('title.exported', { a: name }));
    }
    opened(text) {
      if (!this.on || this.out) return;
      const d = this.loaded = RDC.Save.unpack(text);
      if (!d) { RDC.sfx('ui_error'); this.settings(false, t('title.badFile'), true); return; }
      const cards = Object.values(d.cards).reduce((a, n) => a + n, 0);
      this.open(t('title.importQ'), '<p class="tt-text">' + t('title.importFile', { n: d.done, c: cards }) + (d.run ? ' ' + t('title.importRun', { n: d.run.state.lab.level }) : '') + '</p><p class="tt-text">' + t('title.importText') +
        '</p><div class="tt-two"><button type="button" class="tt-go bad" data-do="importYes">' + t('title.importYes') + '</button><button type="button" class="tt-go alt" data-do="settings">' + t('title.importNo') + '</button></div>');
    }

    settings(ask, note, bad) {
      if (ask) {
        this.open(t('title.resetQ'), '<p class="tt-text">' + t('title.resetText') + '</p><div class="tt-two"><button type="button" class="tt-go bad" data-do="resetYes">' + t('title.resetYes') + '</button><button type="button" class="tt-go alt" data-do="settings">' + t('title.resetNo') + '</button></div>');
        return;
      }
      const q = this.save.d.settings.quality, flip = (what, on) => '<button type="button" class="tt-switch' + (on ? ' on' : '') + '" role="switch" aria-checked="' + !!on + '" data-do="' + what + '"><span><b>' + t('title.' + what) + '</b>' + t('title.' + what + 'Hint') + '</span><i></i></button>';
      this.open(t('title.settings'), '<h3>' + t('title.quality') + '</h3><div class="tt-pick">' + ['auto', 'low', 'medium', 'high'].map(k => '<button type="button" data-do="quality" data-arg="' + k + '" class="' + (k === q ? 'on' : '') + '" aria-pressed="' + (k === q) + '">' + t('quality.' + k) + '</button>').join('') + '</div>' +
        '<h3>' + t('title.sound') + '</h3><div class="tt-pick three">' + ['on', 'musicoff', 'off'].map(k => { const on = k === RDC.Chrome.soundMode(); return '<button type="button" data-do="sound" data-arg="' + k + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + t('sound.' + k) + '</button>'; }).join('') + '</div>' +
        flip('calm', this.cr.calm) + flip('hints', this.save.d.settings.hints) +
        '<h3>' + t('title.progress') + '</h3><div class="tt-two tt-file"><button type="button" class="tt-go alt" data-do="export">' + t('title.export') + '</button><button type="button" class="tt-go alt" data-do="import">' + t('title.import') + '</button></div>' +
        (note ? '<p class="tt-note' + (bad ? ' bad' : '') + '" role="status">' + note + '</p>' : '') +
        '<button type="button" class="tt-go bad" data-do="reset">' + t('title.reset') + '</button>');
    }
  }

  RDC.TitleView = TitleView;
})(typeof window !== 'undefined' ? window : globalThis);
