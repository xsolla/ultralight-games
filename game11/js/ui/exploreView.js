/* Rogue Dice Caves — the exploration screen (GDD 4 and 11.3). Shows an RDC.Explore in real caves:
 * walking, the map, things on the floor, slots, doors, bombs and the chest.
 * Meeting monsters is a standoff first: the camera waits farther back, potions and smoke bombs work,
 * and Fight! hands the same cave and monsters to RDC.BattleView. Elites start the battle themselves.
 * All rules are in js/labyrinth; this file only shows them.
 *
 *   const v = new RDC.ExploreView({ frame, fade, cr, onNew, onNext });
 *   v.start({ seed, level, biome, reveal, deck, hp, rest })     hp: the health the hero comes with; rest: how much of it is from resting
 *   v.update(dt) every frame before cr.render(dt);  v.layout() after a resize
 *   v.start({ state, deck }) goes on with a saved labyrinth;  v.leave() closes it
 * The game also passes onChange(e) after every change, onAgain(), onMenu(), onWon() for the treasure and wake(), the health after
 * a defeat or giving up; the lab page does without.
 * The rules change health at once; the bar on the screen follows as red particles reach it (this.owe is the difference).
 * onFight(on) when a battle starts or ends, and onChest() when the chest is open, are for the music; onChest returns true if music plays.
 * hints is an RDC.Hints for level 1, also only in the game.
 * A "slot" is a side of the cave as you entered it: 0 forward, 1 right, 2 back, 3 left. */
(function (root) {
  'use strict';
  const RDC = root.RDC, THREE = root.THREE, t = RDC.t;
  const W = 540, MIN_H = 900, YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
  const BACK = 1.4;   // before a battle the camera stands this many metres behind the usual spot
  const SPOTS = { 1: [[0, -2.55]], 2: [[-0.72, -2.4], [0.72, -2.4]], 3: [[-1.05, -2.3], [0, -2.75], [1.05, -2.3]] };
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const hex = (id) => RDC.KEY_COLORS.find(c => c.id === id).hex;
  const gem = (id) => t('key.' + id);

  // --- Icons (24 × 24) ---
  const svg = (body, more) => '<svg class="xi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' + (more || '') + '>' + body + '</svg>';
  const I = {
    heart: svg('<path fill="currentColor" stroke="none" d="M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6z"/>'),
    key: (c) => svg('<circle cx="8" cy="8" r="4.500"/><path d="M11.300 11.300 20 20M16.500 16.500l3-2.500M13.500 13.500l2.500-2"/>', 'style="color:' + hex(c) + '"'),
    bomb: svg('<circle cx="10.500" cy="14" r="7" fill="#2b2b48" stroke="#ffb36b"/><path stroke="#ffb36b" d="m15.500 8.500 2-2.500"/><path stroke="#ffe08a" d="M19 3v2M21.500 5.500h-2M20.500 8l-1.200-1"/>'),
    charge: svg('<circle cx="11" cy="14.500" r="4.500" fill="#22365c" stroke="#7ab8ff"/><path stroke="#7ab8ff" d="m14.300 11 2-2.500"/><path stroke="#cfe6ff" d="M18 5v1.500M20 7.500h-1.500"/>'),
    smoke: svg('<circle cx="9" cy="16" r="5" fill="#39406a" stroke="#b8c6ff"/><path stroke="#dfe6ff" d="M12.500 11.500c0-2 3-1.500 3-3.500s-2.500-2-1.500-4.500M16.500 13c.5-1.500 3.500-1.500 3.500-3.500s-1.500-2-1-3.500"/>'),
    potion: svg('<path fill="#ff4a6a" stroke="#ffc2cc" d="M9.500 3h5M10.500 3v5.500L6 15.500A3.700 3.700 0 0 0 9.300 21h5.400a3.700 3.700 0 0 0 3.300-5.500l-4.500-7V3"/>'),
    weapon: svg('<path d="M20 4 9 15M6 12l6 6M8 16l-4 4M20 4l-1 5-8 8-4-4 8-8z"/>'),
    armor: svg('<path d="M8 3 4 6l1.500 5H7v9h10v-9h1.500L20 6l-4-3a4 4 0 0 1-8 0z"/>'),
    lock: svg('<rect x="5" y="11" width="14" height="9" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
    crack: svg('<path d="m13 2-4 6 5 3-6 5 4 6M14 11l5 1M9 8 5 7"/>'),
    chest: svg('<path fill="#6b4326" stroke="#ffc35a" d="M4 11a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v8H4z"/><path stroke="#ffc35a" d="M4 12h16M12 11v3"/>'),
    back: svg('<path d="M12 5v13M6 13l6 6 6-6" stroke-width="2.500"/>'),
  };
  function thingIcon(x) { return x.t === 'key' ? I.key(x.color) : x.t === 'gear' ? '<span style="color:' + RDC.CaveThings.RARITY[RDC.GEAR[x.id].rarity] + '">' + I[RDC.GEAR[x.id].slot] + '</span>' : I[x.t]; }
  function thingName(x) { return x.t === 'key' ? t('thing.key', { gem: gem(x.color) }) : x.t === 'gear' ? RDC.TEXT.gear[x.id][0] : t('thing.' + x.t); }
  function thingText(x) { return x.t === 'key' ? t('thing.keyText', { gem: gem(x.color) }) : x.t === 'gear' ? RDC.TEXT.gear[x.id][1] : t('thing.' + x.t + 'Text'); }

  // --- The map: north is up, only visited caves (GDD 4.4) ---
  function mapSvg(e, o) {
    const s = e.s, lab = s.lab, here = e.cave(), DX = RDC.Labyrinth.DX, DY = RDC.Labyrinth.DY, shown = lab.caves.filter(c => o.reveal || s.seen[c.id]);
    let x0 = here.x - 2, y0 = here.y - 2, n = 5;
    if (!o.mini) {
      const xs = shown.map(c => c.x), ys = shown.map(c => c.y), ax = Math.min(...xs) - 1, bx = Math.max(...xs) + 1, ay = Math.min(...ys) - 1, by = Math.max(...ys) + 1;
      n = Math.max(6, bx - ax + 1, by - ay + 1); x0 = (ax + bx + 1 - n) / 2; y0 = (ay + by + 1 - n) / 2;
    }
    let ways = '', marks = '', boxes = '';
    const glyph = (x, y, k) => (k.t === 'key' ? `<g stroke="${hex(k.color)}" stroke-width=".55" fill="none"><circle cx="${x - 0.4}" cy="${y - 0.4}" r=".75"/><path d="M${x + 0.1} ${y + 0.1}l1.100 1.100M${x + 0.8} ${y + 0.8}l.5-.5"/></g>`
      : k.t === 'bomb' ? `<circle cx="${x}" cy="${y}" r=".95" fill="#2b2b48" stroke="#ffb36b" stroke-width=".5"/>` : k.t === 'charge' ? `<circle cx="${x}" cy="${y}" r=".75" fill="#22365c" stroke="#7ab8ff" stroke-width=".5"/>`
      : k.t === 'smoke' ? `<path d="M${x - 0.8} ${y + 1.1}a.7.7 0 0 1 .2-1.300a1 1 0 0 1 1.900-.4a.85.85 0 0 1 .5 1.700z" fill="#b8c6ff"/>`
      : k.t === 'potion' ? `<path d="M${x} ${y - 1.2}q1.900 2.200 0 2.400q-1.900-.2 0-2.400" fill="#ff4a6a" stroke="#ffc2cc" stroke-width=".25"/>` : `<path d="M${x} ${y - 1.1}l1.100 1.100-1.100 1.100-1.100-1.100z" fill="#ffe08a"/>`);
    for (const c of shown) {
      const x = c.x * 10 + 5, y = c.y * 10 + 5;
      for (let d = 0; d < 4; d++) {
        const k = e.kind(d, c.id);
        if (k === 'wall' || k === 'rock') continue;
        const known = o.reveal || s.seen[e.beside(d, c.id).id], ex = x + DX[d] * 5, ey = y + DY[d] * 5, px = DY[d], py = DX[d];
        ways += known ? `<path class="way" d="M${x} ${y}L${ex} ${ey}"/>`
          : `<path class="stub" d="M${x + DX[d] * 3.9} ${y + DY[d] * 3.9}l${DX[d] * 3.6} ${DY[d] * 3.6}"/><circle class="new" cx="${x + DX[d] * 8.4}" cy="${y + DY[d] * 8.4}" r="1"/>`;
        if (k === 'door') marks += `<path d="M${ex - px * 1.9} ${ey - py * 1.9}L${ex + px * 1.9} ${ey + py * 1.9}" stroke="${hex(e.color(d, c.id))}" stroke-width="1.300" stroke-linecap="round"/>`;
        if (k === 'crack') marks += `<path d="M${ex - px * 2} ${ey - py * 2}l${px * 1 + DX[d] * 0.8} ${py * 1 + DY[d] * 0.8}l${px * 1 - DX[d] * 1.6} ${py * 1 - DY[d] * 1.6}l${px * 1 + DX[d] * 1.6} ${py * 1 + DY[d] * 1.6}l${px * 1 - DX[d] * 0.8} ${py * 1 - DY[d] * 0.8}" stroke="#ffb36b" stroke-width=".6" fill="none"/>`;
      }
      const at = c === here;
      boxes += `<rect class="cave${at ? ' at' : ''}${s.seen[c.id] ? '' : ' dark'}" x="${x - 3.6}" y="${y - 3.6}" width="7.200" height="7.200" rx="1.800"/>`;
      if (c.id === 0) marks += `<path d="M${x - 2.9} ${y + 3}v-1.700a1.100 1.100 0 0 1 2.200 0v1.700z" fill="#9fe3ff"/>`;
      if (c.chest) marks += at ? `<rect x="${x + 0.9}" y="${y - 2.9}" width="2" height="1.500" rx=".4" fill="#ffc35a"/>` : `<rect x="${x - 1.6}" y="${y - 1.2}" width="3.200" height="2.400" rx=".7" fill="#ffc35a"/><path d="M${x - 1.6} ${y}h3.200" stroke="#6b4326" stroke-width=".5"/>`;
      const spots = [[-2, -2], [2, -2], [2, 2], [-2, 2]].filter((p, i) => !(c.id === 0 && i === 3) && !(c.chest && at && i === 1));
      c.things.slice(0, spots.length).forEach((k, i) => { marks += glyph(x + spots[i][0], y + spots[i][1], k); });
    }
    const dir = (s.heading + o.facing) % 4;
    marks += `<path transform="translate(${here.x * 10 + 5} ${here.y * 10 + 5}) rotate(${dir * 90})" d="M0-2 1.500 1.600 0 .8-1.500 1.600z" fill="#fff" stroke="#0a1030" stroke-width=".4"/>`;
    return `<svg viewBox="${x0 * 10} ${y0 * 10} ${n * 10} ${n * 10}" class="ex-mapsvg" aria-hidden="true">${ways}${boxes}${marks}</svg>`;
  }

  class ExploreView {
    constructor(o) {
      this.o = o; this.frame = o.frame; this.cr = o.cr;
      this.flight = new RDC.Flight(this.cr, o.fade);
      this.glass = new RDC.ScreenGlass(this.cr);
      this.fx = new RDC.CaveFx(this.cr, this.glass);
      this.blood = new RDC.Blood(this.frame); this.owe = 0; this.hpRun = 0;
      this.views = new Map(); this.waits = []; this.tweens = []; this.monsters = [];
      this.flash = el('div'); this.flash.id = 'exFlash';
      this.ui = el('div'); this.ui.id = 'ex';
      this.ui.innerHTML = '<div class="ex-top"><div class="ex-hp"><i></i><b></b></div><span class="ex-chip lv"></span><span class="ex-chip seen"></span></div><div class="ex-rest" aria-live="polite"></div><button type="button" class="ex-mini" data-do="map"></button><div class="ex-toast" aria-live="polite"></div><button type="button" class="tip map" data-do="tip" aria-live="polite" hidden></button>' +
        '<div class="ex-low"><button type="button" class="tip" data-do="tip" aria-live="polite" hidden></button><div class="ex-panel"></div><div class="ex-gear"></div><div class="ex-slots"></div></div><div class="ex-modal" hidden></div>';
      const q = (s) => this.ui.querySelector(s);
      this.top = q('.ex-top'); this.mini = q('.ex-mini'); this.toastEl = q('.ex-toast'); this.low = q('.ex-low');
      this.panel = q('.ex-panel'); this.gearEl = q('.ex-gear'); this.slotsEl = q('.ex-slots'); this.modal = q('.ex-modal'); this.tip = q('.ex-low .tip'); this.mapTip = q('.tip.map');
      this.hpEl = q('.ex-hp'); this.restEl = q('.ex-rest');
      this.mini.setAttribute('aria-label', t('explore.map'));
      this.frame.append(this.flash, this.ui);
      this.battle = new RDC.BattleView({ frame: this.frame, cr: this.cr, glass: this.glass, blood: this.blood, hints: o.hints, onMap: () => this.toggleMap(), onNew: o.onNew, onExit: o.onMenu ? () => this.askLeave() : null });
      this.ui.addEventListener('click', (e) => {
        const b = e.target.closest('[data-do]');
        if (b) this.act(b.dataset.do, b.dataset.arg);
        else if (this.map && e.target.closest('.ex-modal')) this.closeModal();
      });
      this.look(); this.keys();
      this.v3 = new THREE.Vector3();
    }

    // --- Set up ---

    start(o) {
      this.last = o; this.reveal = !!o.reveal;
      if (this.o.hints) this.o.hints.clear();
      this.battle.close(); this.fighting = false;
      this.waits = []; this.tweens = []; this.lock = false; this.queued = null; this.open = null; this.aim = null; this.map = false;
      this.flight.active = null; this.cr.idle = true; this.o.fade.style.opacity = '0';
      this.settleHp();
      this.clearCave(); this.fx.clear();
      this.cr.setView(null);
      for (const v of this.views.values()) v.dispose();
      this.views.clear();
      this.quality = this.cr.quality;
      this.e = new RDC.Explore(o.state ? { state: o.state } : { lab: RDC.Labyrinth.generate(o.seed, o.level, o.biome), hp: o.hp });
      this.closeModal();
      this.enter(this.getView());
      this.cr.resetPose();
      this.layout(); this.settle();
      this.toast(t('explore.start', { level: this.e.s.lab.level, biome: RDC.BIOMES[this.e.s.lab.biome].name }), 3.2);
      this.quiet = 3; this.listen();
      if (o.rest && !o.state) this.rested(o.rest);
      if (this.e.enemy && this.e.enemy.elite) this.fight();
    }

    layout() {
      const w = this.frame.clientWidth, h = this.frame.clientHeight, k = this.k = Math.min(w / W, h / MIN_H);
      this.ui.style.transform = 'scale(' + k + ') translateX(-50%)';
      this.ui.style.height = h / k + 'px';
      this.battle.layout();
    }

    // Back to the title screen: nothing of the labyrinth stays on the screen.
    leave() {
      this.battle.close(); this.fighting = false; this.lock = false;
      this.waits = []; this.tweens = []; this.toBuild = null;
      this.flight.active = null; this.cr.idle = true;
      this.settleHp();
      this.clearCave(); this.fx.clear(); this.closeModal(); this.glass.clear(); this.toastEl.classList.remove('show');
      this.cr.setView(null);
      for (const v of this.views.values()) v.dispose();
      this.views.clear();
      this.frame.style.cursor = '';
      this.e = null;
    }
    askLeave(sure) {
      if (!this.e || (this.lock && !this.fighting) || this.flight.busy || (!this.modal.hidden && !sure)) return;
      this.showModal(sure ? '<h2>' + t('explore.giveUpQ') + '</h2><p>' + t('explore.giveUpText') + (this.o.wake ? ' ' + t('explore.giveUpHp', { n: this.o.wake() }) : '') + '</p><div class="ex-btns"><button type="button" class="hit" data-do="giveup">' + t('explore.giveUp') + '</button><button type="button" class="alt" data-do="close">' + t('explore.openNo') + '</button></div>'
        : '<h2>' + t('explore.leaveQ') + '</h2><p>' + t(this.fighting ? 'explore.leaveBattle' : 'explore.leaveText') + '</p><div class="ex-btns"><button type="button" data-do="menu">' + t('explore.menu') + '</button><button type="button" class="alt" data-do="close">' + t(this.fighting ? 'explore.keepFighting' : 'explore.openNo') + '</button></div><div class="ex-btns"><button type="button" class="hit" data-do="sure">' + t('explore.giveUp') + '</button></div>');
    }
    changed() { if (this.e && this.o.onChange) this.o.onChange(this.e); }

    // --- Health: the rules know the new value at once, the bar takes it little by little ---

    drawHp() {
      const s = this.e.s, n = Math.max(0, Math.min(s.max, s.hp + this.owe));
      this.hpEl.classList.toggle('low', n <= 30); this.hpEl.classList.toggle('flow', Math.abs(this.owe) > 0.01);
      this.hpEl.firstChild.style.width = n / s.max * 100 + '%';
      this.hpEl.lastChild.innerHTML = I.heart + Math.round(n) + ' / ' + s.max;
    }
    // The bar shows n too much (a loss) or too little (n below 0, a gain). Returns give(share), which makes up for it.
    owing(n) {
      const run = this.hpRun;
      let left = 1;
      this.owe += n;
      return (share) => {
        if (run !== this.hpRun || !this.e) return;
        const k = Math.min(left, share);
        left -= k; this.owe -= n * k;
        if (Math.abs(this.owe) < 0.001) this.owe = 0;
        this.drawHp();
      };
    }
    // Show the real value now and forget whatever is still flying.
    settleHp() { this.hpRun++; this.owe = 0; this.blood.clear(); this.restEl.classList.remove('show'); if (this.e) this.drawHp(); }
    ease(give, sec) { let was = 0; this.tween(sec, (k) => { give(k >= 1 ? 1 : k - was); was = k; }); }
    // A picture on the screen turns into red particles that fly into the bar.
    flow(rect, draw, give) {
      if (this.cr.calm) { this.ease(give, 0.6); return; }
      this.blood.pour({ rect, draw, give, to: () => { const r = this.blood.rect(this.hpEl), s = this.e.s; return { x: r.x + Math.max(r.h / 2, Math.min(r.w - r.h / 2, r.w * (s.hp + this.owe) / s.max)), y: r.y + r.h / 2 }; } });
    }
    // Health lost outside a battle: the lost part breaks out of the bar.
    lose(n) {
      const s = this.e.s, r = this.blood.rect(this.hpEl);
      if (!this.cr.calm) this.blood.spill({ x: r.x + r.w * s.hp / s.max, y: r.y, w: r.w * n / s.max, h: r.h }, Math.min(46, 10 + n * 2));
      this.ease(this.owing(n), 0.5);
    }
    // A new level after a finished one: the words "You had a good rest" become health.
    async rested(n) {
      const give = this.owing(-n), run = this.hpRun, text = t('explore.rest');
      this.drawHp();
      await this.wait(0.9);
      if (run !== this.hpRun) return;
      this.restEl.textContent = text; this.restEl.classList.add('show');
      await this.wait(1.9);
      if (run !== this.hpRun) return;
      const r = this.blood.rect(this.restEl);
      this.restEl.classList.remove('show');
      RDC.sfx('potion', 0.6);
      this.flow(r, RDC.Blood.text(text, 40 * this.k, '#ffe9e2'), give);
    }

    // --- Sounds of the cave ---

    // On arrival: monsters here growl, monsters in the next caves are heard from afar.
    listen() {
      const growl = (e, k) => { if (e.elite) RDC.sfx('growl_elite', k); else RDC.sfx('growl_small', k); }, en = this.e.enemy, near = this.e.danger();
      if (en) growl(en, 1); else if (near.length) growl(near.find(x => x.elite) || near[0], 0.3);
    }
    // Now and then a drop, a puff of spores, a bubble of lava or a gust of wind.
    ambience(dt) {
      if ((this.quiet -= dt) > 0) return;
      this.quiet = 5 + Math.random() * 9;
      RDC.sfx({ crystal: 'amb_drips', mushroom: 'amb_spores', ember: 'amb_lava', frozen: 'amb_wind' }[this.e.s.lab.biome], 0.5 + Math.random() * 0.5);
    }

    // --- Caves: the current one, its neighbours and a few recent ones stay built (GDD 13.6) ---

    dir(slot) { return (this.e.s.heading + slot) % 4; }
    slotOf(dir) { return (dir - this.e.s.heading + 4) % 4; }
    plan(id, heading) {
      const e = this.e, doors = [], slots = [0, 1, 2, 3].map(i => {
        const d = (heading + i) % 4, k = e.kind(d, id);
        if (k === 'door' || e.opened(d, id)) doors.push({ slot: i, color: e.color(d, id), open: k !== 'door' });
        return k === 'open' || k === 'door' ? 'passage' : k === 'blasted' ? 'blasted' : k === 'crack' ? 'niche' : 'wall';
      });
      return { slots, doors, key: [id, heading, slots.join(), JSON.stringify(doors)].join(':') };
    }
    caveSeed(id) { const lab = this.e.s.lab; return RDC.hashSeed(lab.seed, lab.level, id, 'cave'); }
    getView(id, heading) {
      const s = this.e.s;
      if (id === undefined) { id = s.at; heading = s.heading; }
      const p = this.plan(id, heading);
      let v = this.views.get(p.key);
      if (!v) { v = RDC.CaveBuilder.build({ seed: this.caveSeed(id), biome: s.lab.biome, slots: p.slots, states: { doors: p.doors }, fork: this.e.cave(id).chest ? {} : null, quality: this.quality }); v.key = p.key; }
      this.views.delete(p.key); this.views.set(p.key, v);   // most recent last
      return v;
    }
    near() { const e = this.e; return [0, 1, 2, 3].filter(d => e.passable(d)).map(d => [e.beside(d).id, d]); }
    // After arriving: forget old caves and build the neighbours while the player looks around.
    settle() {
      const keep = new Set(this.near().map(([id, d]) => this.plan(id, d).key));
      const old = [...this.views.values()].filter(v => v !== this.cr.view && !keep.has(v.key));
      for (const v of old.slice(0, Math.max(0, old.length - 3))) { this.views.delete(v.key); v.dispose(); }
      this.toBuild = this.near().filter(([id, d]) => !this.views.has(this.plan(id, d).key)); this.pause = 0.3;
      // Then the gear that lies in this labyrinth, nearest first: a model and its shaders take a moment to make.
      const at = this.e.cave(), far = c => Math.abs(c.x - at.x) + Math.abs(c.y - at.y);
      this.toForge = this.e.s.lab.caves.filter(c => c.things.some(t => t.t === 'gear')).sort((a, b) => far(a) - far(b)).flatMap(c => c.things.filter(t => t.t === 'gear').map(t => t.id));
    }
    prebuild(dt) {
      if (!this.toBuild || this.flight.busy || this.fx.busy || this.tweens.length || (this.pause -= dt) > 0) return;
      if (this.toBuild.length) {
        const [id, d] = this.toBuild.shift();
        this.cr.warm(this.getView(id, d));
        this.pause = 0.12;
      } else if (RDC.GearModels.warm(this.toForge, this.cr)) this.pause = 0.12;
    }

    enter(v) {
      this.clearCave();
      this.cr.setView(v);
      this.facing = 0;
      this.closeUp = 0;   // metres the camera stands nearer than usual
      this.step = null;   // { x, z }: metres the camera stands away from the usual spot
      this.dress();
      const en = this.e.enemy;
      if (en) {
        let env = null;
        for (const m of v.envMaterials) if (m.envMap) { env = m.envMap; break; }
        this.monsters = SPOTS[en.count].map(([x, z], i) => {
          const m = RDC.Monsters.create(en.id, { parent: v.group, position: new THREE.Vector3(x, v.shape.floorAt(x, z) || 0, z), faceTo: v.shape.cam, biome: v.biome, theme: v.theme,
            seed: v.seed, index: i, envMap: env, floorAt: v.shape.floorAt, camera: this.cr.camera, quality: this.cr.quality, onScreenHit: h => { this.glass.hit(h); if (h.crack) RDC.sfx('glass_crack'); } });
          m.play('appear');
          return m;
        });
      }
      this.draw();
    }
    clearCave() {
      if (this.layer) { this.layer.dispose(); this.layer = null; }
      for (const m of this.monsters) m.dispose();
      this.monsters = [];
    }
    // Things, chest, eyes and glowing walls of the current cave.
    dress() {
      if (this.layer) this.layer.dispose();
      const c = this.e.cave();
      this.layer = RDC.CaveThings.layer(this.cr.view, { things: c.things, chest: c.chest,
        eyes: this.e.danger().map(d => ({ slot: this.slotOf(d.dir), count: d.count, elite: d.elite, style: RDC.Monsters.defs[d.id].eyes })),
        glow: this.aim && !this.aim.smoke ? this.aim.targets.map(d => this.slotOf(d)) : [] });
      this.layer.update(this.cr.time);
    }
    // The walls changed: build the cave again and keep looking the same way.
    rebuild() {
      const f = this.facing, pitch = this.cr.pose.pitch, was = this.cr.view.critters;
      this.enter(this.getView());
      this.cr.view.critters.like(was);
      this.cr.resetPose();
      this.facing = f; this.cr.pose.yaw = this.cr.targetYaw = YAW[f]; this.cr.pose.pitch = pitch;
      this.settle(); this.draw();
    }

    // The same in the middle of an explosion: the player keeps standing where he is.
    swapWall() {
      const p = Object.assign({}, this.cr.pose), yaw = this.cr.targetYaw, f = this.facing, step = this.step, was = this.cr.view.critters;
      this.enter(this.getView());
      this.cr.view.critters.like(was);
      Object.assign(this.cr.pose, p); this.cr.targetYaw = yaw; this.facing = f; this.step = step;
      this.settle(); this.draw();
    }

    // --- Time ---

    wait(sec) { return new Promise(r => this.waits.push({ t: sec, r })); }
    tween(dur, fn) { return new Promise(r => this.tweens.push({ t: 0, dur, fn, r })); }
    // One longer action at a time; the player cannot do anything else meanwhile.
    async busy(fn) { if (this.lock) return; this.lock = true; this.draw(); await fn(); this.lock = false; this.draw(); }

    update(dt) {
      if (!this.e) return;
      this.blood.update(dt);
      for (const w of this.waits.slice()) if ((w.t -= dt) <= 0) { this.waits.splice(this.waits.indexOf(w), 1); w.r(); }
      for (const w of this.tweens.slice()) { w.t += dt; const k = Math.min(1, w.t / w.dur); w.fn(k); if (k >= 1) { this.tweens.splice(this.tweens.indexOf(w), 1); w.r(); } }
      if (this.toastLeft > 0 && (this.toastLeft -= dt) <= 0) this.toastEl.classList.remove('show');
      this.ambience(dt);
      this.fx.update(dt);
      if (this.fighting) { this.battle.update(dt); return; }
      this.flight.update(dt);
      this.prebuild(dt);
      for (const m of this.monsters) m.update(dt);
      if (this.layer) this.layer.update(this.cr.time);
      this.glass.update(dt);
      const c = this.e.cave(), p = this.cr.pose;
      if (this.cr.idle) {
        // Look a little down when something lies or stands in front.
        const to = this.facing === 0 && !this.dragging && (c.things.length || c.chest || c.enemy) ? -0.2 : RDC.CaveRenderer.BASE_PITCH;
        p.pitch += (to - p.pitch) * (1 - Math.exp(-dt * 5));
        p.z += (this.cr.view.shape.cam.z + (c.enemy ? BACK : 0) - this.closeUp + (this.step ? this.step.z : 0) - p.z) * (1 - Math.exp(-dt * 5));
        p.x += ((this.step ? this.step.x : 0) - p.x) * (1 - Math.exp(-dt * 5));
      }
    }
    screen(p) { p.project(this.cr.camera); return { x: (p.x * 0.5 + 0.5) * this.frame.clientWidth, y: (-p.y * 0.5 + 0.5) * this.frame.clientHeight, z: p.z }; }

    // --- Walking ---

    go(slot) {
      const e = this.e;
      if (!e || this.lock || !this.modal.hidden || e.s.over) return;
      if (this.flight.busy) { this.queued = slot; return; }
      const dir = this.dir(slot), r = e.move(dir);
      if (!r.ok) { this.refused(r, dir); return; }
      this.open = this.aim = null;
      this.fly(slot, r.first);
    }
    // The rules already moved the player; show the way there.
    fly(slot, first) {
      const e = this.e;
      RDC.sfx('cave_whoosh', first ? 1 : 0.6);
      this.flight.start({ slot, revisit: !first, toView: this.getView(), short: e.enemy ? BACK : 0,
        onSwap: (v) => { this.swapped = true; this.enter(v); this.fx.arrive(); },
        onDone: () => {
          this.facing = 0; this.settle(); this.draw();
          RDC.sfx('step_stone'); this.listen();
          const q = this.queued; this.queued = null;
          if (e.enemy && e.enemy.elite) this.fight(); else if (q !== null && !e.enemy) this.go(q);
        } });
      this.swapped = false;
      this.draw();
    }
    refused(r, dir) {
      const e = this.e;
      if (r.why === 'door' && r.slot >= 0) { this.unlock(r.slot); return; }
      if (r.why === 'crack') {
        const slot = e.s.slots.findIndex(x => x && (x.t === 'bomb' || x.t === 'charge'));
        if (slot >= 0) { this.useSlot(slot); return; }
      }
      this.no(r.why === 'door' ? t('explore.locked', { gem: gem(r.color) }) : t('explore.no.' + (r.why === 'rock' ? 'wall' : r.why)), r.why === 'door' ? 'door_locked' : '');
      if (r.why === 'door' || r.why === 'crack') this.face(this.slotOf(dir));
    }
    face(slot) { this.facing = slot; let d = YAW[slot] - this.cr.targetYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.cr.targetYaw += d; this.draw(); }
    turn(step) { if (this.lock || this.flight.busy || !this.modal.hidden) return; this.face((this.facing + step + 4) % 4); }

    unlock(slot) {
      const color = this.e.s.slots[slot].color, dir = [0, 1, 2, 3].find(d => this.e.kind(d) === 'door' && this.e.color(d) === color), at = this.slotOf(dir);
      this.busy(async () => {
        const v = this.cr.view, door = v.doors[at], m = v.shape.slots[at].mouth, cam = v.shape.cam;
        this.open = null; this.face(at);
        // Stand where the whole door is in view.
        const dx = m.x - cam.x, dz = m.z - cam.z, far = Math.hypot(dx, dz), go = Math.max(-0.8, Math.min(2.4, far - 5));
        if (!this.cr.calm) this.step = { x: dx / far * go, z: dz / far * go };
        await this.wait(0.45);
        const r = this.e.use(slot), from = new THREE.Vector3(0, -0.45, -0.8).applyMatrix4(this.cr.camera.matrixWorld);
        // The same cave goes on, now with an open door.
        this.views.delete(v.key); v.key = this.plan(this.e.s.at, this.e.s.heading).key; this.views.set(v.key, v);
        this.dress(); this.draw();
        const cues = [[door.unlock, () => RDC.sfx('door_unlock')], [door.swing, () => { RDC.sfx('door_open'); this.glass.kick(0.3); }], [door.stop, () => this.glass.kick(0.5)]];
        await this.tween(door.total, k => { const sec = k * door.total; while (cues.length && sec >= cues[0][0]) cues.shift()[1](); door.open(sec, from); });
        this.step = null; this.settle();
        this.toast(t(r.charge !== null && r.charge !== undefined ? 'explore.charge' : 'explore.opened', { gem: gem(color) }), r.charge ? 4 : 2);
      });
    }

    // --- Slots, things, bombs ---

    useSlot(slot) {
      const x = this.e.s.slots[slot];
      if (!x || this.lock || this.flight.busy) return;
      if (x.t === 'key') {
        if (this.e.enemy) { this.no(t('explore.no.enemy')); return; }
        if (![0, 1, 2, 3].some(d => this.e.kind(d) === 'door' && this.e.color(d) === x.color)) { this.no(t('explore.no.nodoor', { gem: gem(x.color) })); return; }
        this.unlock(slot); return;
      }
      const box = this.blood.rect(this.slotsEl.children[slot]), r = this.e.use(slot);
      if (!r.ok) { this.no(t('explore.no.' + r.why)); return; }
      this.open = null;
      if (r.healed) { const a = 46 * this.k; this.flow({ x: box.x + (box.w - a) / 2, y: box.y + (box.h - a) / 2, w: a, h: a }, RDC.Blood.potion, this.owing(-r.healed)); RDC.sfx('potion'); this.toast(t('explore.healed', { n: r.healed })); this.flash.className = ''; void this.flash.offsetWidth; this.flash.className = 'heal'; }
      if (r.smoke) this.aim = { slot, targets: r.smoke.map(x => x.dir), exits: r.smoke, smoke: true };
      if (r.targets) { this.aim = { slot, targets: r.targets }; this.dress(); }
      this.draw();
    }
    stopAim() { if (!this.aim) return; this.aim = null; this.dress(); this.draw(); }
    burst(cls) { this.flash.className = ''; void this.flash.offsetWidth; this.flash.className = cls; }
    // Past the monsters in a cloud of smoke. Going back is free, any other way costs some health.
    async slip(dir) {
      const item = this.aim.slot, back = this.aim.exits.find(x => x.dir === dir).back, slot = this.slotOf(dir);
      if (this.lock) return;
      let r;
      await this.busy(async () => {
        this.aim = null; this.face(0);
        const icon = this.slotsEl.children[item].querySelector('svg'); if (icon) icon.remove();   // it has left the hand
        this.fx.smoke({ pop: () => { RDC.sfx('smoke'); this.cr.view.critters.scare({ x: 0, y: 0.5, z: -1.5 }); } });
        await this.wait(RDC.CaveFx.POP + 0.45);
        // The monsters strike blindly into the cloud.
        if (!back) { for (const m of this.monsters) m.play('attack'); await this.wait(0.55); }
        r = this.e.smoke(item, dir);
        if (r.hurt) { this.burst('hurt'); this.glass.kick(1); RDC.sfx('player_hurt'); this.lose(r.hurt); await this.wait(0.3); }
        else await this.wait(0.3);
      });
      this.toast(t(r.back ? 'explore.retreated' : 'explore.slipped', { n: r.hurt }), 2.6);
      this.fly(slot, r.first);
    }
    blast(dir) {
      const slot = this.aim.slot, side = this.slotOf(dir), small = this.e.s.slots[slot].t === 'charge';
      this.busy(async () => {
        this.aim = null; this.face(side); this.dress();
        // Stand where the whole explosion is in view.
        const was = this.cr.view, cam = was.shape.cam, p = this.fx.wall(side).p, dx = p.x - cam.x, dz = p.z - cam.z, far = Math.hypot(dx, dz), go = Math.max(-0.8, Math.min(1.6, far - 4.8));
        if (!this.cr.calm) this.step = { x: dx / far * go, z: dz / far * go };
        await this.wait(0.6);
        const r = this.e.bomb(slot, dir);
        // Build the cave with the hole now, while nothing moves: at the explosion there is no time for it.
        const next = this.getView();
        this.cr.warm(next); this.cr.setView(next); this.cr.setView(was);
        if (was.ctx.states) was.ctx.states.bombGlow = true;   // light in the cracks while the fuse burns
        this.fx.bomb({ slot: side, small, boom: () => { RDC.sfx('bomb'); this.burst('boom'); this.swapWall(); this.cr.view.critters.scare(p); } });
        this.draw();
        await this.wait(RDC.CaveFx.BOOM + 1.5);
        this.step = null;
        if (r.charge !== null) this.toast(t('explore.charge'), 4.5);
      });
    }
    take(i) {
      if (this.lock || this.flight.busy) return;
      const r = this.e.take(i);
      if (!r.ok) { this.no(t('explore.no.' + r.why)); return; }
      this.open = null;
      if (r.thing.t === 'gear') RDC.sfx('gear_equip'); else if (r.thing.t === 'key') RDC.sfx('key_pickup'); else RDC.sfx('item_pickup');
      this.toast(r.old ? t('explore.swapped', { a: thingName(r.thing), b: RDC.TEXT.gear[r.old][0] }) : t(r.thing.t === 'gear' ? 'explore.worn' : 'explore.taken', { a: thingName(r.thing) }));
      this.dress(); this.draw();
    }
    drop(slot) {
      const r = this.e.drop(slot);
      if (!r.ok) { this.no(t('explore.no.' + r.why)); return; }
      this.open = null; this.aim = null;
      RDC.sfx('item_drop');
      this.toast(t('explore.dropped', { a: thingName(r.thing) }));
      this.dress(); this.draw();
    }

    // --- The battle: same cave, same monsters, the battle screen takes over ---

    fight() {
      const e = this.e, s = e.s, en = e.enemy;
      if (!en || this.lock || this.flight.busy || !this.modal.hidden) return;
      if (!en.elite) RDC.sfx('battle_start');   // an elite has just roared
      this.busy(async () => {
        this.open = this.aim = null; this.fighting = true; this.dragging = false;
        this.settleHp();
        this.frame.style.cursor = '';
        this.layer.group.visible = false;
        this.draw();
        if (this.o.onFight) this.o.onFight(true);
        const r = await new Promise(done => this.battle.start({ seed: RDC.randomSeed(), enemy: en.id, count: en.count, level: s.lab.level,
          deck: this.last.deck, gear: { weapon: s.weapon, armor: s.armor }, hp: s.hp, scene: { view: this.cr.view, monsters: this.monsters }, onEnd: done }));
        this.fighting = false; this.facing = 0;
        this.cr.view.critters.calm();
        if (this.o.onFight) this.o.onFight(false);
        const was = s.hp;
        e.fight(r.won, was - r.hp);
        if (!r.won) { this.finish(false); return; }
        // The bar of the battle falls apart and brings the news to the bar up here.
        this.flow(r.bar, RDC.Blood.bar(s.hp / s.max, s.hp, this.k), this.owing(was - s.hp));
        for (const m of this.monsters) m.dispose();
        this.monsters = [];
        this.dress();
      });
    }

    chest() {
      if (this.lock || this.flight.busy) return;
      const e = this.e, left = e.s.lab.caves.length - e.seenCount;
      if (left && this.modal.hidden) {
        this.showModal('<h2>' + t('explore.openQ') + '</h2><p>' + t('explore.openText', { p: e.percent }) + '</p><div class="ex-btns"><button type="button" data-do="chest">' + t('explore.openYes') +
          '</button><button type="button" class="alt" data-do="close">' + t('explore.openNo') + '</button></div>');
        return;
      }
      this.closeModal();
      e.openChest();
      this.changed();   // the treasure is safe before the chest is even open
      this.busy(async () => {
        this.open = this.aim = null; this.face(0);
        this.closeUp = 1.3;
        await this.wait(0.45);
        const layer = this.layer;
        RDC.sfx('chest_open');
        await this.tween(0.8, k => layer.openChest(k * k * (3 - 2 * k)));
        this.burst('gold');
        if (!(this.o.onChest && this.o.onChest())) RDC.sfx('sting_treasure');
        await this.wait(0.35);
      }).then(() => { if (this.e === e) this.finish(true, !left); });
    }
    finish(won, bonus) {
      const s = this.e.s;
      this.changed();
      if (!won) RDC.sfx('sting_defeat');
      if (won && this.o.onWon) { this.o.onWon(); return; }
      this.showModal('<h2 class="' + (won ? 'good' : 'bad') + '">' + t(won ? 'explore.won' : 'explore.lost') + '</h2><p>' + (won ? t(bonus ? 'explore.bonus' : 'explore.noBonus') : t('explore.lostText') + (this.o.wake ? '<br>' + t('explore.wake', { n: this.o.wake() }) : '')) + '</p>' +
        '<div class="ex-stats">' + [['visited', this.e.percent + '%'], ['wins', s.wins + ' / ' + s.lab.battles], ['steps', s.steps]].map(([k, v]) => '<div><b>' + v + '</b>' + t('explore.stat.' + k) + '</div>').join('') + '</div>' +
        '<div class="ex-btns">' + (this.o.onMenu ? (won ? '' : '<button type="button" data-do="again">' + t('explore.again') + '</button>') + '<button type="button" class="' + (won ? '' : 'alt') + '" data-do="menu">' + t('explore.menu') + '</button>'
          : (won ? '<button type="button" data-do="next">' + t('explore.next') + '</button>' : '<button type="button" data-do="again">' + t('explore.again') + '</button>') + '<button type="button" class="alt" data-do="new">' + t('explore.new') + '</button>') + '</div>');
    }

    // --- Input ---

    act(what, arg) {
      const n = +arg;
      if (what === 'map') this.toggleMap();
      else if (what === 'close') this.closeModal();
      else if (what === 'next') { this.closeModal(); this.o.onNext(); }
      else if (what === 'new') { this.closeModal(); this.o.onNew(); }
      else if (what === 'again') { if (this.o.onAgain) this.o.onAgain(); else this.start(Object.assign({}, this.last)); }
      else if (what === 'menu') this.o.onMenu();
      else if (what === 'sure') this.askLeave(true);
      else if (what === 'giveup') { this.e.s.over = 'left'; this.changed(); this.o.onMenu(); }
      else if (what === 'chest') this.chest();
      else if (what === 'tip') { this.o.hints.skip(); this.draw(); }
      else if (this.lock || !this.modal.hidden) return;
      else if (what === 'go') this.go(n);
      else if (what === 'aim') { if (this.aim) this[this.aim.smoke ? 'slip' : 'blast'](n); }
      else if (what === 'noaim') this.stopAim();
      else if (what === 'take') this.take(n);
      else if (what === 'use') this.useSlot(n);
      else if (what === 'drop') this.drop(n);
      else if (what === 'fight') this.fight();
      else if (what === 'shut') { this.open = null; this.draw(); }
      else if (what === 'open') this.toggle(arg);
    }
    toggle(what) {
      if (this.flight.busy || this.lock || !this.modal.hidden) return;
      if (this.aim) this.stopAim();
      const has = what === 'weapon' || what === 'armor' ? this.e.s[what] : this.e.s.slots[+what];
      this.open = has && this.open !== what ? what : null;
      this.draw();
    }
    keys() {
      root.addEventListener('keydown', (ev) => {
        if (!this.e || /INPUT|SELECT|TEXTAREA/.test((ev.target && ev.target.tagName) || '') || this.frame.querySelector('#setup:not([hidden])')) return;
        const c = ev.code, turn = { ArrowRight: 1, KeyD: 1, KeyE: 1, ArrowLeft: -1, KeyA: -1, KeyQ: -1 }[c];
        if (turn) { ev.preventDefault(); this.turn(turn); }
        else if (c === 'ArrowUp' || c === 'KeyW') { ev.preventDefault(); this.go(this.flight.busy ? 0 : this.facing); }
        else if (c === 'ArrowDown' || c === 'KeyS') { ev.preventDefault(); this.go(2); }
        else if (c === 'KeyM') this.toggleMap();
        else if (c === 'KeyF') this.fight();
        else if (c === 'Escape') { if (this.map || this.modal.querySelector('[data-do=close]')) this.closeModal(); else if (this.aim) this.stopAim(); else if (this.open !== null) { this.open = null; this.draw(); } }
        else if (/^Digit[1-4]$/.test(c)) this.toggle(String(+c[5] - 1));
      });
    }
    // Drag sideways to look around, tap a passage or a thing, swipe down to go back.
    look() {
      let down = null;
      const f = this.frame, ok = () => this.e && !this.lock && !this.flight.busy && this.modal.hidden;
      f.addEventListener('pointerdown', (ev) => {
        if (!ok() || ev.target.closest('button, .ex-panel, .ex-modal, #setup')) return;
        down = { x: ev.clientX, y: ev.clientY, yaw: this.cr.targetYaw, id: ev.pointerId, drag: false };
        try { f.setPointerCapture(ev.pointerId); } catch (err) { /* not fatal */ }
      });
      f.addEventListener('pointermove', (ev) => {
        if (!down && ev.pointerType === 'mouse') { const p = ok() && !ev.target.closest('button, .ex-panel') && this.pick(ev.clientX, ev.clientY); f.style.cursor = p ? 'pointer' : ''; }
        if (!down || ev.pointerId !== down.id || !ok()) return;
        const dx = ev.clientX - down.x, dy = ev.clientY - down.y;
        if (!down.drag && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) down.drag = this.dragging = true;
        if (down.drag) this.cr.pose.yaw = this.cr.targetYaw = down.yaw + dx * (Math.PI * 0.9 / Math.max(240, f.clientWidth));
      });
      const end = (ev) => {
        if (!down || ev.pointerId !== down.id) return;
        const dx = ev.clientX - down.x, dy = ev.clientY - down.y, drag = down.drag;
        down = null; this.dragging = false;
        if (!ok()) return;
        if (drag) { const k = Math.round(this.cr.targetYaw / (Math.PI / 2)); this.cr.targetYaw = k * Math.PI / 2; this.facing = ((-k % 4) + 4) % 4; this.draw(); return; }
        if (ev.type === 'pointercancel') return;
        if (dy > 60 && dy > Math.abs(dx) * 1.5) { this.go(2); return; }
        if (Math.hypot(dx, dy) < 14) this.tap(ev.clientX, ev.clientY);
      };
      f.addEventListener('pointerup', end); f.addEventListener('pointercancel', end);
    }
    tap(cx, cy) {
      if (!this.aim && this.open !== null) { this.open = null; this.draw(); return; }
      const p = this.pick(cx, cy);
      if (p) this[p[0]](p[1]);
    }
    // What a press here would do: [method, argument] or null.
    pick(cx, cy) {
      this.cr.applyPose(); this.cr.camera.updateMatrixWorld();   // the pose may have changed since the last frame
      const r = this.frame.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, near = (p, lim) => { const s = this.screen(this.v3.copy(p)); return s.z < 1 && Math.hypot(s.x - x, s.y - y) < lim * this.k; };
      if (!this.layer) return null;
      if (this.aim) { const s = this.slotAt(x, y, this.aim.targets.map(d => this.slotOf(d))); return s >= 0 ? [this.aim.smoke ? 'slip' : 'blast', this.dir(s)] : null; }
      if (!this.e.enemy) {
        const i = this.layer.spots.findIndex(p => near(p, 48));
        if (i >= 0) return ['take', i];
        if (this.layer.chest && near(this.layer.chest, 90)) return ['chest'];
      }
      const s = this.slotAt(x, y, [0, 1, 2, 3].filter(i => this.cr.view.shape.slots[i].kind !== 'wall'));
      return s >= 0 ? ['go', s] : null;
    }
    // The side of the cave under this point of the screen.
    slotAt(x, y, slots) {
      const cam = this.cr.camera, fwd = cam.getWorldDirection(new THREE.Vector3()), shape = this.cr.view.shape;
      let best = -1, bestD = Math.min(this.frame.clientWidth, this.frame.clientHeight) * 0.16 + 40;
      for (const i of slots) {
        const m = shape.slots[i].mouth, v = new THREE.Vector3(m.x - cam.position.x, 0, m.z - cam.position.z).normalize();
        if (v.dot(fwd) < 0.3) continue;
        const p = this.screen(v.set(m.x, shape.tunnel.y, m.z)), d = Math.hypot(p.x - x, (p.y - y) * 0.7);
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    }

    // --- Drawing ---

    toast(text, sec) { this.toastEl.innerHTML = '<span>' + text + '</span>'; this.toastEl.classList.add('show'); this.toastLeft = sec || 2; }
    no(text, sound) { RDC.sfx(sound || 'ui_error'); this.toast(text); this.frame.classList.remove('shake'); void this.frame.offsetWidth; this.frame.classList.add('shake'); }
    showModal(html, map) { this.map = !!map; this.modal.innerHTML = html; this.modal.hidden = false; this.ui.classList.add('covered'); }
    closeModal() { this.modal.hidden = true; this.modal.innerHTML = ''; this.map = false; this.ui.classList.remove('covered'); }
    toggleMap() {
      if (this.map) { this.closeModal(); return; }
      if (!this.modal.hidden || (this.lock && !this.fighting)) return;
      if (this.o.hints) this.o.hints.done('map');
      RDC.sfx('map_open');
      this.ui.classList.remove('tip-map');
      const e = this.e, seen = Object.keys(e.s.seen).map(id => e.cave(+id)), has = (k) => seen.some(c => c.things.some(x => x.t === k)), leg = [['here', '<b class="g-here"></b>'], ['entrance', '<b class="g-in"></b>'], ['unknown', '<b class="g-new"></b>']];
      if (seen.some(c => [0, 1, 2, 3].some(d => e.kind(d, c.id) === 'door'))) leg.push(['door', I.lock]);
      if (seen.some(c => c.side.includes('crack'))) leg.push(['crack', '<span style="color:#ffb36b">' + I.crack + '</span>']);
      if (seen.some(c => c.chest)) leg.push(['chest', I.chest]);
      for (const k of ['bomb', 'charge', 'smoke', 'potion']) if (has(k)) leg.push([k, I[k]]);
      if (has('key')) leg.push(['key', svg('<circle cx="8" cy="8" r="4.500"/><path d="M11.300 11.300 20 20M16.500 16.500l3-2.500"/>')]);
      if (has('gear')) leg.push(['gear', '<b class="g-gear"></b>']);
      this.showModal('<div class="ex-maphead"><b>' + t('explore.level', { n: e.s.lab.level }) + '</b><span>' + t('explore.visited', { p: e.percent }) + '</span></div><div class="ex-map"><i class="n">' + t('explore.north') + '</i>' +
        mapSvg(e, { facing: this.facing, reveal: this.reveal }) + '</div><div class="ex-legend">' + leg.map(([k, i]) => '<span>' + i + t('legend.' + k) + '</span>').join('') + '</div><button type="button" class="ex-close" data-do="map">' + t('explore.close') + '</button>', true);
    }

    draw() {
      if (!this.e) return;
      this.changed();
      const e = this.e, s = e.s, moving = this.flight.busy && !this.swapped;
      this.drawHp();
      this.top.children[1].textContent = t('explore.level', { n: s.lab.level }); this.top.children[2].textContent = t('explore.visited', { p: e.percent });
      this.mini.innerHTML = mapSvg(e, { mini: true, facing: this.facing, reveal: this.reveal }) + '<span>' + t('explore.map') + '</span>';
      const gear = (slot) => { const id = s[slot]; return '<button type="button" class="ex-wear' + (id ? '' : ' none') + (this.open === slot ? ' on' : '') + '" data-do="open" data-arg="' + slot + '"' + (id ? '' : ' disabled') + '>' +
        (id ? thingIcon({ t: 'gear', id }) + '<span><b>' + RDC.TEXT.gear[id][0] + '</b>' + RDC.TEXT.gear[id][1] + '</span>' : I[slot] + '<span>' + t('explore.no' + slot) + '</span>') + '</button>'; };
      this.gearEl.innerHTML = gear('weapon') + gear('armor');
      const back = !e.enemy && e.passable(this.dir(2));
      this.slotsEl.innerHTML = s.slots.map((x, i) => '<button type="button" class="ex-slot' + (x ? '' : ' none') + (this.open === String(i) || (this.aim && this.aim.slot === i) ? ' on' : '') + '" data-do="open" data-arg="' + i + '"' + (x ? ' aria-label="' + thingName(x) + '"' : ' disabled aria-label="' + t('explore.empty') + '"') + '>' + (x ? thingIcon(x) : '') + '<small>' + (i + 1) + '</small></button>').join('') +
        '<button type="button" class="ex-back" data-do="go" data-arg="2"' + (back ? '' : ' disabled') + '>' + I.back + '<span>' + t('explore.back') + '</span></button>';
      this.panel.innerHTML = moving || s.over ? '' : this.panelHtml();
      this.ui.classList.toggle('locked', !!this.lock && !this.fighting);
      this.ui.classList.toggle('fighting', !!this.fighting);
      if (this.o.hints) this.o.hints.explore(this);
    }
    panelHtml() {
      const e = this.e, s = e.s, en = e.enemy, btn = (what, arg, text, cls) => '<button type="button" class="' + (cls || '') + '" data-do="' + what + '" data-arg="' + arg + '">' + text + '</button>';
      if (this.lock || (en && en.elite)) return '';
      const side = (d) => (this.slotOf(d) - this.facing + 4) % 4, way = (d) => t('way.' + ['ahead', 'right', 'behind', 'left'][side(d)]), order = (a, b) => [1, 2, 3, 0][side(a)] - [1, 2, 3, 0][side(b)];
      if (this.aim && this.aim.smoke) {
        const g = s.armor ? RDC.GEAR[s.armor].armor || 0 : 0, hit = (v) => en.count * Math.max(1, v - g);
        return '<div class="ex-box"><p><b>' + t('explore.smokeAim') + '</b></p><div class="ex-btns two">' + this.aim.exits.slice().sort((a, b) => order(a.dir, b.dir)).map(x => btn('aim', x.dir, x.back ? t('explore.retreat') + '<small>' + t('explore.free') + '</small>'
          : way(x.dir) + '<small>' + I.heart + '−' + hit(2) + '…' + hit(7) + '</small>', x.back ? 'free' : 'hit')).join('') + btn('noaim', '', t('explore.cancel'), 'alt') + '</div></div>';
      }
      if (this.aim) return '<div class="ex-box"><p><b>' + t('explore.aim') + '</b></p><div class="ex-btns">' + this.aim.targets.slice().sort(order).map(d => btn('aim', d, way(d))).join('') + btn('noaim', '', t('explore.cancel'), 'alt') + '</div></div>';
      if (this.open !== null) {
        const worn = this.open === 'weapon' || this.open === 'armor', x = worn ? { t: 'gear', id: s[this.open] } : s.slots[+this.open];
        if (en) {
          const now = x.t === 'potion' || x.t === 'smoke';
          return '<div class="ex-box foe"><p><b>' + thingName(x) + '</b><br>' + thingText(x) + (now || worn ? '' : '. ' + t('explore.notNow')) + '</p><div class="ex-btns">' + (now ? btn('use', this.open, t('explore.use.' + x.t)) : '') + btn('shut', '', t('explore.' + (now ? 'cancel' : 'ok')), 'alt') + '</div></div>';
        }
        return '<div class="ex-box"><p><b>' + thingName(x) + '</b><br>' + thingText(x) + '</p>' + (worn ? '' : '<div class="ex-btns">' + btn('use', this.open, t('explore.use.' + x.t)) + btn('drop', this.open, t('explore.drop'), 'alt') + '</div>') + '</div>';
      }
      const c = e.cave();
      if (en) return '<div class="ex-box foe"><p><b>' + t('enemy.' + en.id) + (en.count > 1 ? ' × ' + en.count : '') + '</b> <span class="life">' + I.heart + RDC.enemyHealth(en.id, s.lab.level, en.count) + (en.count > 1 ? ' ' + t('explore.each') : '') + '</span><br>' + t('explore.standoff') + '</p><div class="ex-btns">' + btn('fight', '', t('explore.fight'), 'fight') + '</div></div>';
      return (c.chest ? '<button type="button" class="ex-row gold" data-do="chest">' + I.chest + '<span><b>' + t('explore.chest') + '</b>' + t('explore.chestText') + '</span><i>' + t('explore.open') + '</i></button>' : '') + c.things.map((x, i) => {
        const old = x.t === 'gear' && s[RDC.GEAR[x.id].slot];
        return '<button type="button" class="ex-row" data-do="take" data-arg="' + i + '">' + thingIcon(x) + '<span><b>' + thingName(x) + '</b>' + thingText(x) + (old ? '<br>' + t('explore.instead', { a: RDC.TEXT.gear[old][0] }) : '') + '</span><i>' + t(old ? 'explore.swap' : 'explore.take') + '</i></button>';
      }).join('');
    }
  }

  RDC.ExploreView = ExploreView;
})(typeof window !== 'undefined' ? window : globalThis);
