/* Rogue Dice Caves — the battle screen (GDD 11.4). Shows an RDC.Battle in a cave:
 * asks the player for cards and dice, lets the AI answer, plays what happens.
 * All rules are in js/battle; this file only shows them.
 *
 *   const v = new RDC.BattleView({ frame, cr, onNew });
 *   v.start({ seed, enemy, count, level, deck, gear, hp, biome, quality })
 *   In a labyrinth: also scene: { view, monsters } (the cave and monsters already there) and
 *   onEnd({ won, hp, rounds, bar }); the camera moves up to the monsters first. v.close() hides everything.
 *   bar is where the player's health bar was; the labyrinth lets it flow into its own.
 *   v.update(dt) every frame before cr.render(dt);  v.layout() after a resize
 *   v.auto: 0 the player plays, 1 cards are chosen for them, 2 everything is */
(function (root) {
  'use strict';
  const RDC = root.RDC;
  const THREE = root.THREE;
  const { card, die, icon, el } = RDC.CardFace;
  const t = RDC.t, W = 540, MIN_H = 900;
  const SPOTS = { 1: [[0, -2.55]], 2: [[-0.72, -2.4], [0.72, -2.4]], 3: [[-1.05, -2.3], [0, -2.75], [1.05, -2.3]] };
  // When an attack animation reaches the player, in seconds from its start.
  const IMPACT = { slime: 0.62, spider: 0.52, golem: 1.5, puff: 0.7, shaman: 1.0, bat: 0.62, hound: 0.77, wisp: 0.62, crab: 0.88, spirit: 1.41,
    lizard: 1.1, witch: 1.0, cobra: 0.72, gremlin: 0.95 };
  const HEAD = { slime: 0.62, spider: 0.8, golem: 1.75, puff: 1.05, shaman: 1.35, bat: 1.45, hound: 1.05, wisp: 1.25, crab: 0.85, spirit: 2.05,
    lizard: 1.28, witch: 1.42, cobra: 1.3, gremlin: 1.05 };

  // Body of each monster as the camera sees it, for the shield outline: bottom, top, width.
  // The bottom can be below the floor: the camera looks down, so the near side of a body is lower on the screen.
  const BODY = { slime: [-0.25, 0.4, 0.85], spider: [-0.6, 0.62, 1.5], golem: [-0.5, 1.2, 1.6], puff: [-0.25, 0.38, 0.65], shaman: [-0.4, 0.6, 0.75],
    bat: [0.3, 1.24, 1.35], hound: [-0.42, 0.86, 0.95], wisp: [0, 0.97, 0.55], crab: [-0.25, 0.41, 1.35], spirit: [-0.35, 1.65, 1.1],
    lizard: [-0.35, 0.85, 1.3], witch: [-0.3, 1.1, 0.95], cobra: [-0.4, 1.0, 0.95], gremlin: [-0.3, 0.75, 0.7] };

  // Two shields that touch.
  const CLASH = '<svg class="ic" viewBox="0 0 32 24" style="width:1.65em" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M8 6l6 2.200v4.500c0 3.500-3 5.800-6 6.800-3-1-6-3.300-6-6.800V8.200z"/><path d="M24 6l6 2.200v4.500c0 3.500-3 5.800-6 6.800-3-1-6-3.300-6-6.800V8.200z"/><path d="M16 1v3M12.500 2.500l1.200 2M19.500 2.500l-1.200 2"/></svg>';

  class BattleView {
    constructor(o) {
      this.o = o; this.frame = o.frame; this.cr = o.cr; this.auto = 0; this.autoPlace = false;
      this.glass = o.glass || new RDC.ScreenGlass(this.cr);
      this.blood = o.blood || new RDC.Blood(this.frame);
      this.waits = []; this.tweens = []; this.monsters = []; this.speed = 1; this.busy = false;
      this.over = el('div'); this.over.id = 'btOver';
      this.flash = el('div'); this.flash.id = 'btFlash';
      this.ui = el('div'); this.ui.id = 'bt'; this.ui.hidden = true;
      this.ui.innerHTML = '<div class="bt-top"></div><div class="bt-foe"><div class="row3"></div><div class="line"></div></div>' +
        '<button type="button" class="tip tap" aria-live="polite" hidden></button><div class="bt-low"><div class="bt-hint" aria-live="polite"></div><div class="line"></div><div class="bt-me row3"></div><div class="bt-status"></div>' +
        '<div class="bt-deck"></div><div class="bt-tray"><div class="dice"></div><button type="button" class="go tap"></button></div></div>' +
        '<div class="bt-banner" hidden></div><div class="bt-modal" hidden></div>';
      const q = (s) => this.ui.querySelector(s);
      this.top = q('.bt-top'); this.foeRow = q('.bt-foe .row3'); this.foeLine = q('.bt-foe .line');
      this.hintEl = q('.bt-hint'); this.meLine = q('.bt-low > .line'); this.meRow = q('.bt-me'); this.status = q('.bt-status');
      this.deckEl = q('.bt-deck'); this.trayDice = q('.dice'); this.go = q('.go'); this.banner = q('.bt-banner'); this.modal = q('.bt-modal');
      this.go.innerHTML = t('battle.strike');
      this.tip = q('.tip');
      this.tip.addEventListener('click', () => { this.o.hints.skip(); this.draw(); });
      this.go.addEventListener('click', () => { if (this.onGo) this.onGo(); });
      this.frame.append(this.over, this.flash, this.ui);
      this.clash = new RDC.ShieldClash(this.ui);
      this.wind = new RDC.CardWind(this.ui); this.gone = {};   // gone: whose cards of this round are used already
      // A tap on the cave: choose a target, or speed up what is playing.
      this.frame.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.tap, .bt-modal, button')) return;
        if (!this.view) return;
        if (this.busy) { this.speed = 3; return; }
        const i = this.unitAt(e.clientX, e.clientY);
        if (i >= 0) { this.target = i; this.draw(); }
      });
      root.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeModal(); });
      this.v3 = new THREE.Vector3();
    }

    // --- Set up ---

    start(o) {
      this.last = o;
      this.stop();
      const def = RDC.ENEMIES[o.enemy], biome = o.biome || def.biome, scene = o.scene;
      this.b = new RDC.Battle(o);
      if (this.view && this.own) { this.cr.setView(null); this.view.dispose(); }
      this.own = !scene; this.ui.hidden = false;
      this.view = scene ? scene.view : RDC.CaveBuilder.build({ seed: o.seed, biome, slots: ['wall', 'passage', 'wall', 'wall'], states: {}, quality: this.cr.quality });
      this.from = null;
      if (scene) { const p = this.cr.pose; this.from = { z: p.z, pitch: p.pitch, yaw: Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw)) }; this.near = 0; }
      else { this.cr.setView(this.view); this.cr.resetPose(); }
      this.glass.clear();
      const shape = this.view.shape, n = this.b.s.foe.units.length;
      let env = null;
      for (const m of this.view.envMaterials) if (m.envMap) { env = m.envMap; break; }
      this.view.critters.scare({ x: 0, y: 0.8, z: -2.4 }, true);   // small animals keep out of a fight
      this.cr.fight.begin({ seed: o.seed, enemy: o.enemy, scheme: o.light });
      this.monsters = scene ? scene.monsters : SPOTS[n].map(([x, z], i) => {
        const m = RDC.Monsters.create(o.enemy, { parent: this.view.group, position: new THREE.Vector3(x, shape.floorAt(x, z) || 0, z), faceTo: shape.cam,
          biome: this.view.biome, theme: this.view.theme, seed: o.seed, index: i, envMap: env, floorAt: shape.floorAt, camera: this.cr.camera, quality: this.cr.quality, onScreenHit: h => { this.glass.hit(h); if (h.crack) RDC.sfx('glass_crack'); } });
        m.play('appear');
        return m;
      });
      this.dice = new RDC.Dice3D(this.view.group, shape.floorAt);
      // Tall monsters need a higher look, so the dice land a bit farther to stay above the cards.
      this.dice.shift = HEAD[o.enemy] > 1.3 ? -0.26 : 0;
      this.bars = this.monsters.map(() => { const e = el('div', 'foeHp', '<div class="mark">▼</div><div class="bar"><i></i><b></b></div>'); this.over.append(e); return e; });
      const s = this.b.s;
      this.vis = { hp: s.foe.units.map(u => u.hp), foeBlock: 0, me: s.player.hp, block: 0 };
      this.shown = { hp: this.vis.hp.slice(), me: this.vis.me };   // the bars follow vis little by little
      this.phase = 'cards'; this.place = [null, null, null]; this.sel = null; this.rolled = { player: false, enemy: false }; this.target = 0; this.fresh = null;
      this.closeModal(); this.banner.hidden = true; this.hint('');
      this.layout(); this.draw();
      this.run();
    }

    stop() {
      // Whatever was waiting belongs to the old battle and never goes on.
      this.waits = []; this.tweens = []; this.shields = {}; this.pick = this.onGo = null; this.busy = false; this.speed = 1;
      this.clash.clear(); this.wind.clear(); this.windEnd = null; this.gone = {};
      this.clearTable(false);
      if (this.own) for (const m of this.monsters) m.dispose();
      this.monsters = [];
      if (this.dice) { this.dice.dispose(); this.dice = null; }
      if (this.bolt) this.bolt.removeFromParent();
      this.over.innerHTML = '';
      this.flash.className = '';
      this.cr.fight.end();
    }

    // Light bursts on the walls. A stronger hit is brighter and longer.
    glow(p, color, power, sec) { this.cr.fight.flash({ p, color, power, sec }); }

    close() {
      this.stop();
      if (this.view && this.own) { this.cr.setView(null); this.view.dispose(); }
      this.view = null; this.keepModal = false;
      this.modal.hidden = this.banner.hidden = this.ui.hidden = true;
    }

    layout() {
      const w = this.frame.clientWidth, h = this.frame.clientHeight, k = Math.min(w / W, h / MIN_H);
      this.k = k;
      this.ui.style.transform = 'scale(' + k + ') translateX(-50%)';
      this.ui.style.height = h / k + 'px';
      this.over.style.fontSize = 16 * k + 'px';
    }

    // --- Time: waits and moves run on the battle clock, so a tap can speed them up ---

    wait(sec) { return new Promise(r => this.waits.push({ t: sec, r })); }
    tween(dur, fn) { return new Promise(r => this.tweens.push({ t: 0, dur, fn, r })); }

    update(dt) {
      if (!this.view) return;
      const d = dt * this.speed;
      for (const w of this.waits.slice()) if ((w.t -= d) <= 0) { this.waits.splice(this.waits.indexOf(w), 1); w.r(); }
      for (const w of this.tweens.slice()) { w.t += d; const k = Math.min(1, w.t / w.dur); w.fn(k); if (k >= 1) { this.tweens.splice(this.tweens.indexOf(w), 1); w.r(); } }
      for (const m of this.monsters) m.update(d);
      if (this.dice) this.dice.update(d);
      const units = this.b.s.foe.units, sum = (l) => l.reduce((a, v) => a + v, 0);
      this.cr.fight.mood(this.vis.me / this.b.s.player.max, sum(this.vis.hp) / sum(units.map(u => u.max)));
      this.glass.update(d);
      this.updateShields(d);
      this.easeBars(d);
      if (!this.o.blood) this.blood.update(d);
      const c = this.view.shape.cam, p = this.cr.pose;
      p.x = c.x; p.y = c.y; p.z = c.z; p.yaw = this.cr.targetYaw = 0;
      // Look a little down: the monsters stand above the player's cards.
      p.pitch = HEAD[this.b.s.enemy] > 1.3 ? -0.31 : -0.4;
      if (this.from) {
        // Step up to the monsters.
        this.near = Math.min(1, this.near + d / 0.9);
        const f = this.from, k = 1 - this.near * this.near * (3 - 2 * this.near);
        p.z += (f.z - p.z) * k; p.pitch += (f.pitch - p.pitch) * k; p.yaw = this.cr.targetYaw = f.yaw * k;
        if (this.near >= 1) this.from = null;
      }
      this.bars.forEach((e, i) => {
        const m = this.monsters[i], at = this.screen(this.v3.copy(m.group.position).setY(m.group.position.y + HEAD[this.b.s.enemy]));
        e.style.left = at.x + 'px'; e.style.top = Math.max(at.y - 46 * this.k, 186 * this.k) + 'px';
      });
    }

    screen(p) { p.project(this.cr.camera); return { x: (p.x * 0.5 + 0.5) * this.frame.clientWidth, y: (-p.y * 0.5 + 0.5) * this.frame.clientHeight }; }
    unitAt(cx, cy) {
      const r = this.frame.getBoundingClientRect();
      let best = -1, near = 75 * this.k;
      for (const i of this.b.living()) { const p = this.screen(this.monsters[i].tapCenter()), d = Math.hypot(p.x - cx + r.left, p.y - cy + r.top); if (d < near) { near = d; best = i; } }
      return best;
    }

    // --- The course of a battle ---

    async run() {
      const b = this.b;
      this.busy = true;
      await this.wait(1.0);
      RDC.sfx('coin_toss');
      await this.say('<span class="coin">' + icon(b.s.first === 'player' ? 'sword' : 'skull') + '</span>' + t(b.s.first === 'player' ? 'battle.youFirst' : 'battle.enemyFirst'), 1.5);
      while (!b.s.over) {
        this.phase = 'cards'; this.place = [null, null, null]; this.sel = null; this.rolled = { player: false, enemy: false }; this.gone = {};
        this.target = b.weakest();
        for (let who = b.turn(); who; who = b.turn()) {
          let i;
          if (who === 'enemy') {
            this.busy = true; this.hint(t('battle.enemyPicks')); this.draw();
            await this.wait(0.75);
            i = RDC.AI.card(b, who);
          } else if (this.auto) { await this.wait(0.3); i = RDC.AI.card(b, who); }
          else {
            this.busy = false; this.speed = 1;
            this.hint(b.s.player.strike.length ? t('battle.pickMod', { n: 3 - b.s.player.strike.length }) : t('battle.pickBase'));
            this.draw();
            i = await new Promise(r => { this.pick = r; });
            this.pick = null;
          }
          b.place(who, i);
          RDC.sfx('card_place', who === 'enemy' ? 0.6 : 1);
          this.fresh = who + (b.side(who).strike.length - 1);
          this.draw(); this.fresh = null;
        }
        this.busy = true;
        await this.wait(0.6);
        await this.diceRound();
        await this.playEvents(b.resolve(this.target));
        if (b.s.over) break;
        const r = b.nextRound();
        this.vis.block = b.s.player.block; this.vis.foeBlock = b.s.foe.block;
        if (r.returned) { RDC.sfx('deck_return'); await this.say(t('battle.deckBack'), 1.3, 20); }
      }
      this.busy = false; this.speed = 1;
      this.finish();
    }

    async throwDice(side, slots) {
      const values = this.b.side(side).dice;
      RDC.sfx('dice_roll');
      await this.wait(this.dice.throw(side, slots.map(slot => ({ slot, value: values[slot] }))) + 0.25);
    }
    // While the player's dice roll, their cards and the hint fade out so that nothing covers the throw.
    clearTable(on) { this.ui.classList.toggle('rolling', on); }

    async diceRound() {
      const b = this.b;
      b.roll();
      this.phase = 'dice'; this.hint(t('battle.rolling')); this.draw();
      this.clearTable(true);
      await Promise.all([this.throwDice('player', [0, 1, 2]), this.throwDice('enemy', [0, 1, 2])]);
      this.rolled = { player: true, enemy: true };
      this.draw();
      await this.wait(0.55);
      this.dice.clear('player'); this.dice.clear('enemy');
      this.clearTable(false);
      await this.wait(0.25);
      for (const side of [b.s.first, b.second]) await (side === 'enemy' ? this.enemyDice() : this.playerDice());
      this.hint('');
      this.draw();
      await this.wait(0.7);
    }

    async enemyDice() {
      const b = this.b;
      this.busy = true;
      while (RDC.AI.again(b, 'enemy')) {
        this.hint(t('battle.enemyReroll')); this.draw();
        await this.wait(0.7);
        b.throwAgain(); this.rolled.enemy = false; this.draw();
        await this.throwDice('enemy', [0, 1, 2]);
        this.rolled.enemy = true; this.draw(); this.dice.clear('enemy');
        await this.wait(0.4);
      }
      this.hint(t('battle.enemyDice')); this.draw();
      await this.wait(0.6);
      b.assign('enemy', RDC.AI.order(b, 'enemy'));
      RDC.sfx('dice_place', 0.6);
      this.draw();
      await this.wait(1.0);
    }

    async playerDice() {
      const b = this.b, p = b.s.player;
      this.busy = false; this.speed = 1; this.placing = true; this.one = null;
      this.sel = 0;
      const put = () => { this.place = RDC.AI.order(b, 'player'); this.sel = null; };
      if (this.auto > 1 || this.autoPlace) put();
      this.draw();
      if (this.auto > 1) await this.wait(0.8);
      else await new Promise((r) => {
        this.onGo = () => { if (!this.place.includes(null)) r(); };
        this.reroll = async (slot, dieIndex) => {
          const g = b.gear(slot), slots = g.reroll === 3 ? [0, 1, 2] : [dieIndex];
          if (!b.reroll(slot, dieIndex)) return;
          RDC.sfx('dice_reroll');
          this.one = null; this.placing = false;
          this.place = this.place.map(k => (slots.includes(k) ? null : k));
          this.rolling = slots; this.sel = null; this.draw();
          this.clearTable(true);
          await this.throwDice('player', slots);
          await this.wait(0.35);
          this.dice.clear('player', slots);
          this.clearTable(false);
          this.rolling = null; this.placing = true; this.sel = this.freeDie(); this.draw();
        };
      });
      this.onGo = this.reroll = null; this.placing = false; this.sel = null; this.one = null;
      b.assign('player', this.place);
      this.busy = true;
      this.draw();
      await this.wait(0.4);
    }

    freeDie() { const i = [0, 1, 2].find(k => !this.place.includes(k)); return i === undefined ? null : i; }

    // Put a die on a card; whatever lay there goes back where the new die came from.
    setDie(k, d) {
      const old = this.place.indexOf(d), was = this.place[k];
      if (old >= 0) this.place[old] = was;
      this.place[k] = d;
      RDC.sfx('dice_place');
      this.sel = this.freeDie();
      this.draw();
    }
    tapSlot(k) {
      if (!this.placing) return;
      if (this.sel !== null) this.setDie(k, this.sel);
      else if (this.place[k] !== null) this.tapDie(this.place[k]);
    }
    tapDie(d) {
      if (!this.placing) return;
      if (this.one) { this.reroll(this.one, d); return; }
      this.sel = this.sel === d ? null : d;
      this.draw();
    }

    finish() {
      const s = this.b.s, won = s.over === 'player';
      if (won) RDC.sfx('sting_victory'); else if (!this.last.onEnd) RDC.sfx('sting_defeat');   // a labyrinth plays its own
      if (this.last.onEnd) {
        const end = () => { const done = this.last.onEnd, bar = this.blood.rect(this.hpEl); this.close(); done({ won, hp: s.player.hp, rounds: s.round, bar }); };
        if (won) this.say(t('battle.win'), 1.1).then(end); else end();
        return;
      }
      this.showModal('<h2 style="color:' + (won ? '#ffe08a' : '#ff9088') + '">' + t(won ? 'battle.win' : 'battle.lose') + '</h2><p>' +
        t(won ? 'battle.winText' : 'battle.loseText', { rounds: s.round, hp: s.player.hp }) + '</p><div class="btns"><button type="button" data-do="again">' + t('battle.again') +
        '</button><button type="button" class="alt" data-do="new">' + t('battle.new') + '</button></div>', true);
      this.modal.querySelector('[data-do=again]').addEventListener('click', () => this.start(Object.assign({}, this.last, { seed: 1 + Math.floor(Math.random() * 999999) })));
      this.modal.querySelector('[data-do=new]').addEventListener('click', () => { this.closeModal(true); this.o.onNew(); });
    }

    // --- Playing the result ---

    async playEvents(ev) {
      for (let i = 0; i < ev.length; i++) {
        const e = ev[i];
        // Each side's cards are used up right before the first thing they do ('pierce' always follows a 'strike').
        if ((e.t === 'block' || e.t === 'strike' || e.t === 'hit') && !this.gone[e.side]) await this.useCards(e.side);
        if (e.t === 'block') {
          if (e.side === 'player') this.vis.block = e.total; else this.vis.foeBlock = e.total;
          this.drawBars(); this.number('+' + e.amount + ' ' + icon('shield'), 'guard', e.side === 'player' ? 'me' : 'foe');
          RDC.sfx('block_gain', e.side === 'player' ? 1 : 0.6);
          await this.wait(0.55);
        } else if (e.t === 'pierce') {
          if (e.side === 'player') this.vis.block = e.total; else this.vis.foeBlock = e.total;
          this.drawBars();
          for (const w of e.side === 'player' ? ['me'] : this.monsters.map((m, j) => j).filter(j => this.vis.hp[j] > 0)) this.shield(w, e.total + e.amount, e.total);
          await this.wait(0.8);
        } else if (e.t === 'hit') {
          if (e.side === 'player') { await this.hitFoe(e); continue; }
          const list = [e];
          if (e.src !== 'reflect') while (ev[i + 1] && ev[i + 1].t === 'hit' && ev[i + 1].side === 'enemy' && ev[i + 1].src !== 'reflect') list.push(ev[++i]);
          await this.hitMe(list);
        } else if (e.t === 'clash') {
          await this.shieldClash(e, e.winner ? ev[++i] : null);   // the hit of the stronger shield belongs to it
        } else if (e.t === 'end') await this.wait(e.winner === 'player' ? 1.7 : 0.8);
      }
      await this.wait(0.5);
    }

    // The three cards shine, and a wind takes them away; ends when they are gone.
    async useCards(side) {
      const w = this.wind, row = side === 'enemy' ? this.foeRow : this.meRow;
      await this.windEnd;   // the last of the other side's wind
      w.begin({ slots: [...row.children], side, k: this.k, calm: this.cr.calm });
      this.gone[side] = true;
      this.drawStrike(side, row, side === 'enemy' ? this.foeLine : this.meLine);   // the empty place keeps its size
      RDC.sfx('card_shine', side === 'enemy' ? 0.6 : 1);
      const len = w.length;
      this.windEnd = this.tween(len, k => w.at(k * len));
      if (!this.cr.calm) this.wait(0.35).then(() => RDC.sfx('card_wind'));
      await this.wait(w.used);
    }

    // Both sides only defended: the shields ram each other, and what is left of one hits the other side.
    async shieldClash(e, hit) {
      const c = this.clash, f = this.frame, k = this.k, all = f.clientWidth / k;
      await this.windEnd;
      let to = { x: 270, y: f.clientHeight / k * 0.72 };
      if (e.winner === 'player') { const p = this.screen(this.monsters[hit.unit].tapCenter()); to = { x: p.x / k - (all - 540) / 2, y: p.y / k }; }
      this.banner.innerHTML = t('battle.clash'); this.banner.style.fontSize = '32px'; this.banner.hidden = false; this.banner.classList.add('high');
      c.begin({ player: e.player, enemy: e.enemy, k, calm: this.cr.calm, to });
      const len = c.length, end = this.tween(len, u => c.at(u * len));
      await this.wait(c.hit);
      RDC.sfx('shield_clash');
      if (!this.cr.calm) this.glass.kick(0.9);
      this.glow({ x: 0, y: 1.6, z: -0.6 }, '#cfe2ff', 1.1, 0.8);
      this.vis.block = e.winner === 'player' ? e.left : 0; this.vis.foeBlock = e.winner === 'enemy' ? e.left : 0; this.drawBars();
      if (e.winner) {
        await this.wait(c.land - c.hit);
        this.banner.hidden = true;
        this.vis.block = this.vis.foeBlock = 0;
        if (e.winner === 'player') this.landFoe(hit); else this.impact(hit);
        if (this.cr.calm) await this.wait(0.4);
      }
      await end;
      this.banner.hidden = true; this.banner.classList.remove('high');
      await this.wait(0.35);
    }

    async hitFoe(e) {
      const m = this.monsters[e.unit], cam = this.cr.camera;
      if (!this.boltTex) this.boltTex = new THREE.SpriteMaterial({ map: RDC.Mat.glowTexture(), color: '#ffe2a0', transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
      const s = this.bolt = new THREE.Sprite(this.boltTex), to = m.tapCenter(), from = new THREE.Vector3((Math.random() - 0.5) * 0.5, -0.45, -0.9);
      s.renderOrder = 20;
      this.boltTex.color.set(e.src === 'base' ? '#ffd58a' : e.src === 'reflect' ? '#9fd0ff' : '#ffb0e0');
      cam.updateMatrixWorld(); cam.localToWorld(from);
      this.view.group.add(s);
      RDC.sfx('card_trigger');
      await this.tween(0.24, (k) => { s.position.lerpVectors(from, to, k * k); s.position.y += 0.25 * Math.sin(Math.PI * k); s.scale.setScalar(0.32 + 0.5 * Math.sin(Math.PI * k)); });
      s.removeFromParent(); this.bolt = null;
      this.landFoe(e);
      await this.wait(e.absorbed ? 0.8 : e.dead ? 0.55 : 0.42);
    }
    landFoe(e) {
      const m = this.monsters[e.unit];
      if (e.damage) this.bleed(this.bars[e.unit].querySelector('.bar'), this.vis.hp[e.unit], e.hp, this.b.s.foe.units[e.unit].max);
      this.vis.hp[e.unit] = e.hp; this.vis.foeBlock = e.block;
      m.play(e.dead ? 'death' : e.damage ? 'hit' : 'block');
      if (e.damage) { if (e.damage >= 10) RDC.sfx('hit_heavy'); else RDC.sfx('hit_light'); }
      if (e.dead) RDC.sfx('monster_death');
      const at = m.tapCenter();
      at.z += 0.7; at.y += 0.35;   // in front of the monster, so it is lit too
      if (e.dead) this.glow(at, '#fff0c8', 1.3, 1.0);
      else if (e.damage) this.glow(at, e.src === 'base' ? '#ffb65a' : e.src === 'reflect' ? '#8cc4ff' : '#ff8ad8', Math.min(1.2, 0.4 + e.damage / 14), Math.min(0.8, 0.4 + e.damage / 40));
      else this.glow(at, '#6aa8ff', 0.4, 0.4);
      if (e.absorbed) this.shield(e.unit, e.block + e.absorbed, e.block);
      // Beside the shield, on the side with more room.
      const side = this.screen(m.tapCenter()).x > this.frame.clientWidth * 0.6 ? -3.6 : 3.6;
      if (e.damage) this.number('−' + e.damage, 'hurt' + (e.damage >= 10 ? ' big' : ''), e.unit, e.absorbed ? side : 0);
      this.drawBars();
    }

    async hitMe(list) {
      const id = this.b.s.enemy;
      if (list[0].src === 'reflect') { this.impact(list[0]); await this.wait(0.6); return; }
      // The hits are shared between the living monsters, one attack each.
      const live = this.monsters.map((m, i) => i).filter(i => this.vis.hp[i] > 0), n = Math.min(live.length, list.length), gap = 0.5;
      const times = list.map((e, j) => (j % n) * gap + IMPACT[id] + Math.floor(j / n) * 0.35).sort((a, b) => a - b);
      // After a blocked hit, leave time to read the new number on the shield.
      for (let j = 1; j < times.length; j++) if (list[j - 1].absorbed) times[j] = Math.max(times[j], times[j - 1] + 0.5);
      let now = 0;
      const plan = live.slice(0, n).map((m, j) => ({ t: j * gap, go: () => this.monsters[m].play('attack') }))
        .concat(live.slice(0, n).map((m, j) => ({ t: j * gap + Math.max(0, IMPACT[id] - 0.4), go: () => RDC.sfx('monster_attack') })))   // the swing just before the hit
        .concat(list.map((e, j) => ({ t: times[j], go: () => this.impact(e) }))).sort((a, b) => a.t - b.t);
      for (const s of plan) { if (s.t > now) await this.wait(s.t - now); now = Math.max(now, s.t); s.go(); }
      await this.wait(list[list.length - 1].absorbed ? 1.0 : 0.75);
    }

    impact(e) {
      if (e.damage) this.bleed(this.hpEl, this.vis.me, e.hp, this.b.s.player.max);
      this.vis.me = e.hp; this.vis.block = e.block;
      if (e.damage) RDC.sfx('player_hurt');
      this.flash.className = ''; void this.flash.offsetWidth;
      this.flash.className = e.damage ? 'hurt' : 'guard';
      this.glass.kick(e.damage ? Math.min(1.6, 0.5 + e.damage / 10) : 0.3);
      this.glow({ x: 0, y: 1.7, z: 1.2 }, e.damage ? '#ff3a30' : '#5a9cff', e.damage ? Math.min(1.2, 0.45 + e.damage / 16) : 0.45, e.damage ? 0.6 : 0.4);
      if (e.absorbed) this.shield('me', e.block + e.absorbed, e.block);
      if (e.damage) this.number('−' + e.damage, 'hurt big', 'me', e.absorbed ? 7.6 : 0);
      this.drawBars();
    }

    // An attack used up Block: a shield outline with the old number replaced by the new one.
    // A second hit in a row changes the number on the same shield. At 0 the shield splits.
    // where: a monster's index or 'me' (center of the screen, larger).
    shield(where, from, to) {
      if (to) RDC.sfx('block_hit'); else RDC.sfx('shield_break');
      let s = this.shields[where];
      if (!s) {
        const half = '<svg viewBox="0 0 100 120" aria-hidden="true"><path d="M50 5L93 20V58C93 86 74 105 50 115C26 105 7 86 7 58V20Z"/></svg>';
        const e = el('div', 'shield' + (where === 'me' ? ' mine' : ''), '<i>' + half + '</i><i>' + half + '</i><b></b><b></b>');
        this.over.append(e);
        s = this.shields[where] = { e, where, age: 0, delay: 0.3, parts: e.querySelectorAll('i'), old: e.querySelectorAll('b')[0], now: e.querySelectorAll('b')[1] };
      } else s.delay = 0.1;
      s.old.textContent = from; s.now.textContent = to;
      s.now.className = to ? '' : 'none';
      s.gone = to === 0; s.t = 0;
      this.placeShield(s, 0);
    }
    placeShield(s, d) {
      const f = this.frame, k = this.k, seg = (a, b) => Math.max(0, Math.min(1, (s.t - a) / (b - a)));
      s.age += d; s.t += d;
      let x = f.clientWidth / 2, y = f.clientHeight * 0.45, h = 330 * k;
      if (s.where !== 'me') {
        const [low, high, wide] = BODY[this.b.s.enemy], g = this.monsters[s.where].group.position;
        const top = this.screen(this.v3.set(g.x, g.y + high, g.z)).y, p = this.screen(this.v3.set(g.x, g.y + low, g.z)), tall = p.y - top;
        x = p.x; y = (p.y + top) / 2; h = Math.min(285 * k, Math.max(tall * 1.35, wide * tall / (high - low) * 1.32));
      }
      const swap = seg(s.delay, s.delay + 0.2), pop = Math.min(1, s.age / 0.13), split = s.gone ? seg(s.delay + 0.22, s.delay + 0.6) : 0, end = s.delay + 0.85;
      s.e.style.cssText = 'left:' + x + 'px;top:' + y + 'px;height:' + h + 'px;width:' + h / 1.2 + 'px;font-size:' + h * 0.36 + 'px;opacity:' + pop * (1 - seg(end, end + 0.2)) +
        ';transform:translate(-50%,-50%) scale(' + (1.3 - 0.3 * pop) + ')';
      s.parts.forEach((e, i) => { const a = i ? 1 : -1; e.style.transform = 'translate(' + a * 26 * split + '%,' + 16 * split * split + '%) rotate(' + a * 16 * split + 'deg)'; e.style.opacity = 1 - split; });
      s.old.style.cssText = 'opacity:' + (1 - swap) + ';transform:translate(-50%,-50%) translateY(' + -95 * swap + '%) scale(' + (1 - 0.35 * swap) + ')';
      s.now.style.cssText = 'opacity:' + swap + ';transform:translate(-50%,-50%) translateY(' + 95 * (1 - swap) + '%) scale(' + (1 + 0.35 * Math.sin(Math.PI * seg(s.delay + 0.08, s.delay + 0.4))) + ')';
      return s.t < end + 0.2;
    }
    updateShields(d) { for (const w in this.shields) if (!this.placeShield(this.shields[w], d)) { this.shields[w].e.remove(); delete this.shields[w]; } }

    // where: a monster's index, 'me' or 'foe'
    number(html, cls, where, dx) {
      const e = el('div', 'num ' + cls, html), f = this.frame;
      let x = f.clientWidth / 2, y = f.clientHeight * 0.56;
      if (where === 'foe') y = f.clientHeight * 0.27;
      else if (where !== 'me') { const p = this.screen(this.monsters[where].tapCenter()); x = p.x; y = p.y; }
      e.style.left = x + (dx || 0) * 24 * this.k + 'px'; e.style.top = y + 'px';
      this.over.append(e);
      e.addEventListener('animationend', () => e.remove());
    }

    async say(html, sec, size) {
      this.banner.innerHTML = html; this.banner.style.fontSize = (size || 32) + 'px'; this.banner.hidden = false;
      await this.wait(sec);
      this.banner.hidden = true;
    }
    hint(s) { this.hintEl.innerHTML = ''; if (s) { const e = el('span'); e.textContent = s; this.hintEl.append(e); } }

    showModal(html, keep) { this.modal.innerHTML = html; this.modal.hidden = false; this.keepModal = !!keep; 
      // Letting go after a long press also counts as a click here, so only a tap that began on the window closes it.
      let began = false;
      this.modal.onpointerdown = () => { began = true; };
      this.modal.onclick = (e) => { if (began && !e.target.closest('button')) this.closeModal(); };
    }
    closeModal(force) { if (this.keepModal && !force && !this.modal.hidden && this.b && this.b.s.over) return; this.keepModal = false; this.modal.hidden = true; }
    showCard(id) { this.showModal(''); this.modal.append(card(id, 'big')); }

    // --- Drawing ---

    draw() {
      const b = this.b, s = b.s, dicePhase = this.phase === 'dice';
      this.ui.classList.toggle('phase-dice', dicePhase);

      this.top.innerHTML = '';
      this.top.append(el('span', 'chip', t('battle.round', { n: s.round })), this.foeBlockChip = el('span', 'chip block'));
      if (dicePhase && s.foe.units.length > 1) this.top.append(el('span', 'chip', icon('dice') + t('battle.throws', { n: s.foe.throws })));
      const deck = el('button', 'chip tap', icon('cards') + t('battle.enemyDeck'));
      deck.type = 'button';
      deck.addEventListener('click', () => this.showFoeDeck());
      const map = this.o.onMap, menu = el('button', 'chip tap' + (map ? '' : ' round'), map ? t('explore.map') : icon('cog'));
      menu.type = 'button'; menu.setAttribute('aria-label', t(map ? 'explore.map' : 'battle.new'));
      menu.addEventListener('click', () => (map || this.o.onNew)());
      this.top.append(deck, el('span', 'space'), menu);
      if (this.o.onExit) {
        if (!this.exit) { this.exit = RDC.Chrome.exitButton(el('span'), this.o.onExit); this.exit.className = 'chip tap round'; }
        this.top.append(this.exit);
      }
      RDC.Chrome.fullscreenButton && this.top.append(this.fs || (this.fs = this.makeFs()));

      this.drawStrike('enemy', this.foeRow, this.foeLine);
      this.drawStrike('player', this.meRow, this.meLine);

      // The deck: always all 12 cards.
      this.deckEl.innerHTML = '';
      const my = !!this.pick || (!this.busy && b.turn() === 'player');
      s.player.deck.forEach((c, i) => {
        const e = card(c.id, 'deck');
        e.classList.add('tap', c.used ? 'used' : my && b.canPlace('player', i) ? 'can' : 'wait');
        this.touch(e, { hold: () => this.showCard(c.id), tap: () => { if (this.pick && b.canPlace('player', i)) this.pick(i); else if (!this.pick || c.used) this.showCard(c.id); },
          drag: () => !!this.pick && b.canPlace('player', i), drop: (x, y) => { if (y < this.deckEl.getBoundingClientRect().top && this.pick) this.pick(i); } });
        this.deckEl.append(e);
      });

      // The dice not on cards yet.
      this.trayDice.innerHTML = '';
      for (let d = 0; d < 3; d++) {
        const cup = el('span', 'cup');
        if (this.rolled.player && !this.place.includes(d) && !(this.rolling && this.rolling.includes(d))) cup.append(this.dieEl(d));
        this.trayDice.append(cup);
      }
      this.go.disabled = !this.placing || this.place.includes(null);
      if (this.placing) this.hint(this.one ? t('battle.rerollOne') : this.place.includes(null) ? t('battle.place') : this.picksTarget() ? t('battle.target') : t(b.mayClash() ? 'battle.clashHint' : 'battle.confirmHint'));

      this.status.innerHTML = '';
      this.status.append(this.hpEl = el('div', 'hp', '<i></i><b></b>'), this.blockChip = el('span', 'chip block'));
      for (const slot of ['weapon', 'armor']) {
        const g = b.gear(slot);
        if (!g) continue;
        const [name, text] = RDC.TEXT.gear[g.id], can = this.placing && b.canReroll(slot);
        const e = el('button', 'chip tap gearbtn ' + (can ? 'on' : 'off') + (this.one === slot ? ' armed' : ''), icon(slot === 'weapon' ? 'sword' : 'mail') + (can ? icon('again') : ''));
        e.type = 'button'; e.title = name + ': ' + text; e.setAttribute('aria-label', e.title);
        this.touch(e, { hold: () => this.showGear(name, text), tap: () => {
          if (!can) this.showGear(name, text);
          else if (g.reroll === 3) this.reroll(slot); else { this.one = this.one === slot ? null : slot; this.sel = null; this.draw(); }
        } });
        this.status.append(e);
      }
      this.drawBars();
      if (this.o.hints) this.o.hints.battle(this);
    }

    makeFs() { const box = el('span'), btn = RDC.Chrome.fullscreenButton(box, () => {}); btn.className = 'chip tap round'; return btn; }
    picksTarget() { const c = this.b.cards('player')[0]; return !!c && (RDC.CARDS[c].target === 'chosen' || this.b.mayClash()) && this.b.living().length > 1; }

    dieEl(d) {
      const e = die(this.b.s.player.dice[d], 'player');
      if (!this.placing) return e;
      e.classList.add('tap'); if (this.sel === d) e.classList.add('sel');
      this.touch(e, { tap: () => this.tapDie(d), drag: () => !this.one, drop: (x, y) => {
        const slots = [...this.meRow.children], k = slots.findIndex((s) => { const r = s.getBoundingClientRect(); return x > r.left - 5 && x < r.right + 5 && y > r.top - 20 && y < r.bottom + 20; });
        if (k >= 0) this.setDie(k, d); else { const o = this.place.indexOf(d); if (o >= 0) { this.place[o] = null; this.sel = d; this.draw(); } }
      } });
      return e;
    }

    drawStrike(side, row, line) {
      const b = this.b, me = side === 'player', cards = b.cards(side), s = b.side(side);
      const order = me ? (s.order || this.place) : s.order, shown = this.rolled[side];
      const r = cards.length && shown && order ? b.strike(side, order) : null;
      row.innerHTML = '';
      row.classList.toggle('gone', !!this.gone[side]);
      for (let k = 0; k < 3; k++) {
        const id = cards[k], next = !me ? false : k === cards.length && !this.busy && b.turn() === 'player';
        const box = el('div', 'slot tap' + (id ? '' : ' empty') + (next ? ' next' : '') + (this.fresh === side + k ? ' pop' : ''));
        if (!id) { box.textContent = t(k ? 'type.modifier' : 'type.attack').replace('Attack ', ''); row.append(box); continue; }
        const c = card(id, me ? 'slot' : 'enemy');
        if (me) c.classList.add('slot3'), c.classList.remove('slot');
        box.append(c);
        const hole = el('span', 'hole');
        if (order && shown && order[k] !== null) { hole.classList.add('full'); hole.append(me ? this.dieEl(order[k]) : die(s.dice[order[k]], 'enemy')); }
        c.append(hole);
        if (r && r.dice[k] !== null) c.append(this.did(r, k));
        if (me && this.placing && this.sel !== null) box.classList.add('ready');
        this.touch(box, { hold: () => this.showCard(id), tap: () => { if (me && this.placing) this.tapSlot(k); else this.showCard(id); } });
        row.append(box);
      }
      // One line under the cards: the enemy's loose dice, or what the strike does in total.
      line.innerHTML = '';
      if (!me && shown && !order) { const p = el('span', 'pool'); for (const v of s.dice) p.append(die(v, 'enemy')); line.append(p); }
      else if (r && r.dice[0] !== null) line.innerHTML = this.total(r, side);
      else if (r && (r.block || r.sides.length)) line.innerHTML = this.total(r, side);
    }

    // What one card did with its die, as a badge on the card.
    did(r, k) {
      const e = el('span', 'did');
      const say = (n) => {
        if (n.k === 'die') return icon('dice') + '→ ' + n.v;
        if (n.k === 'hit') return icon('sword') + n.v;
        if (n.k === 'block') return icon('shield') + (n.n > 1 ? n.v : n.v);
        if (n.k === 'base') return (n.v >= 0 ? '+' : '−') + Math.abs(n.v);
        if (n.k === 'dmg') return icon('pebble') + n.v;
        if (n.k === 'pierce') return icon('drill') + n.v;
        if (n.k === 'double') return '×2';
        return n.v ? icon('again') + '+' + n.v : '';
      };
      const list = r.notes[k].map(say).filter(Boolean);
      e.innerHTML = list.length ? list.slice(0, 3).map(s => '<span>' + s + '</span>').join('') : '<span class="none">—</span>';
      return e;
    }

    total(r, side) {
      const me = side === 'player', out = [], group = (l) => { const m = []; for (const v of l) { const x = m.find(y => y[0] === v); if (x) x[1]++; else m.push([v, 1]); } return m.map(([v, n]) => (n > 1 ? n + ' × ' + v : v)).join(' + '); };
      const many = me && this.b.s.foe.units.length > 1, to = (k) => (many ? ' <small>' + t('out.' + k) + '</small>' : '');
      if (r.type === 'attack' && r.triggers.length) out.push('<span class="hurt">' + icon('sword') + ' ' + group(r.triggers) + to(r.target) + '</span>');
      for (const s of r.sides) if (many || s.to !== 'others' || r.type !== 'attack') out.push('<span class="side">' + icon('pebble') + ' ' + s.amount + to(s.to) + '</span>');
      if (r.pierce) out.push('<span class="side">' + icon('drill') + ' ' + r.pierce + '</span>');
      if (r.block) out.push('<span class="guard">' + icon('shield') + ' ' + r.block + '</span>');
      // Once the enemy strike is known, say what is left of it.
      if (me && this.b.s.foe.order) {
        const f = this.b.strike('enemy'), g = this.b.gear('armor'), a = (g && g.armor) || 0, hits = f.triggers.filter(() => f.type === 'attack').concat(f.sides.filter(s => s.to !== 'others' || f.type !== 'attack').map(s => s.amount));
        const sum = hits.reduce((n, v) => n + Math.max(1, v - a), 0), loss = Math.max(0, sum - Math.max(0, this.b.s.player.block + r.block - f.pierce));
        // Two shields and nothing else: one of them will hit the other side.
        const c = this.b.clashOf(r, f), mine = c && c.winner === 'player' ? c.left : 0, hurt = c && c.winner === 'enemy' ? Math.max(1, c.left - a) : 0;
        if (c) out.push('<span class="clash">' + CLASH + ' ' + mine + '</span>');
        out.push('<span class="' + (hurt || loss ? 'loss' : 'safe') + '">' + icon('heart') + (hurt || loss ? ' −' + (hurt || loss) : ' 0') + '</span>');
      }
      return out.join('');
    }

    drawBars() {
      const v = this.vis;
      this.drawHealth();
      this.blockChip.innerHTML = icon('shield') + v.block; this.blockChip.classList.toggle('zero', !v.block);
      this.foeBlockChip.innerHTML = icon('shield') + v.foeBlock; this.foeBlockChip.classList.toggle('zero', !v.foeBlock);
      this.bars.forEach((e, i) => {
        e.classList.toggle('dead', v.hp[i] <= 0);
        e.classList.toggle('target', this.picksTarget() && this.target === i && !this.busy);
      });
    }
    drawHealth() {
      const s = this.b.s, n = this.shown;
      this.hpEl.querySelector('i').style.width = n.me / s.player.max * 100 + '%';
      this.hpEl.querySelector('b').innerHTML = icon('heart') + Math.round(n.me);
      this.bars.forEach((e, i) => { e.querySelector('i').style.width = n.hp[i] / s.foe.units[i].max * 100 + '%'; e.querySelector('b').textContent = Math.round(n.hp[i]); });
    }
    easeBars(d) {
      const n = this.shown, v = this.vis, go = (a, b) => { const gap = b - a, step = Math.max(10, Math.abs(gap) * 7) * d; return Math.abs(gap) <= step ? b : a + Math.sign(gap) * step; };
      if (n.me === v.me && n.hp.every((h, i) => h === v.hp[i])) return;
      n.me = go(n.me, v.me); n.hp = n.hp.map((h, i) => go(h, v.hp[i]));
      this.drawHealth();
    }
    // The lost part of a health bar breaks out of it as red drops.
    bleed(e, was, now, max) {
      if (this.cr.calm || was <= now) return;
      const r = this.blood.rect(e);
      this.blood.spill({ x: r.x + r.w * now / max, y: r.y, w: r.w * (was - now) / max, h: r.h }, Math.min(46, 10 + (was - now) * 2));
    }

    showFoeDeck() {
      const d = this.b.s.foe.deck, left = d.filter(c => !c.used), bases = left.filter(c => RDC.isBase(c.id)).length;
      this.showModal('<p><b>' + t('enemy.' + this.b.s.enemy) + '</b><br>' + t('battle.left', { bases, mods: left.length - bases }) + '</p><div class="grid"></div>');
      const g = this.modal.querySelector('.grid');
      for (const c of d) if (c.used) { const e = card(c.id, 'deck'); g.append(e); }
    }
    showGear(name, text) { this.showModal('<h2 style="font-size:30px">' + name + '</h2><p>' + text + '</p>'); }

    // Tap, long press and drag on one element, for finger and mouse alike.
    touch(e, o) {
      let p = null, timer = 0;
      const end = () => { clearTimeout(timer); if (p && p.ghost) p.ghost.remove(); p = null; };
      e.addEventListener('pointerdown', (ev) => {
        if (ev.button) return;
        ev.stopPropagation();
        p = { x: ev.clientX, y: ev.clientY, held: false };
        if (o.drag && o.drag()) { p.can = true; try { e.setPointerCapture(ev.pointerId); } catch (x) { /* not fatal */ } }
        timer = setTimeout(() => { if (p && !p.ghost && o.hold) { p.held = true; o.hold(); } }, 420);
      });
      e.addEventListener('pointermove', (ev) => {
        if (!p || p.held) return;
        if (!p.ghost && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 9) {
          clearTimeout(timer);
          if (!p.can) { p = null; return; }
          const r = e.getBoundingClientRect();
          p.dx = p.x - r.left; p.dy = p.y - r.top;
          p.ghost = e.cloneNode(true); p.ghost.classList.add('ghost'); p.ghost.style.width = e.offsetWidth + 'px'; p.ghost.style.height = e.offsetHeight + 'px';
          p.ghost.style.margin = 0;
          const host = el('div'); host.id = 'bt'; host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:50'; host.append(p.ghost);
          document.body.append(host); p.ghost.remove = () => host.remove();
        }
        if (p && p.ghost) p.ghost.style.transform = 'translate(' + (ev.clientX - p.dx) + 'px,' + (ev.clientY - p.dy) + 'px) scale(' + this.k + ')';
      });
      e.addEventListener('pointerup', (ev) => {
        const was = p;
        end();
        if (!was || was.held) return;
        if (was.ghost) o.drop(ev.clientX, ev.clientY); else o.tap();
      });
      e.addEventListener('pointercancel', end);
      if (o.hold) e.addEventListener('contextmenu', ev => ev.preventDefault());
      // Keyboard: Enter or Space on a focused button.
      e.addEventListener('click', (ev) => { if (ev.detail === 0) o.tap(); });
    }
  }

  BattleView.IMPACT = IMPACT;
  RDC.BattleView = BattleView;
})(typeof window !== 'undefined' ? window : globalThis);
