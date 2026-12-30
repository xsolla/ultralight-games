/* Rogue Dice Caves — choosing the next caves after the treasure (GDD 3.6): three ways, the middle one stays in this biome.
 *
 *   const v = new RDC.ForkView({ frame, fade, cr, glass, save, onStart(), onChosen() });
 *   v.prepare(sec)   builds everything for save.d.fork in small steps, sec from now, while the treasure is on the screen
 *   v.show()         the cave with the ways still blocked   v.go()   the wall falls apart, then the player chooses
 *   v.update(dt)     every frame, also while preparing      v.layout() after a resize      v.hide() forgets everything
 * onStart: the labyrinth can go, its last cave is here now. onChosen: in the dark of the way, save.d.biome is set.
 * The choice waits in the save, so closing the page loses nothing. */
(function (root) {
  'use strict';
  const RDC = root.RDC, THREE = root.THREE, t = RDC.t, W = 540, MIN_H = 900;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const smooth = (x) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

  class ForkView {
    constructor(o) {
      this.o = o; this.frame = o.frame; this.cr = o.cr; this.save = o.save; this.jobs = []; this.on = false; this.scene = null;
      this.ui = el('div', '', '<div class="fk-head"><b>' + t('fork.title') + '</b><span>' + t('fork.text') + '</span></div>'); this.ui.id = 'fk'; this.ui.hidden = true;
      this.labels = [0, 1, 2].map((i) => { const b = el('button', 'fk-way'); b.type = 'button'; b.dataset.fk = i; this.ui.append(b); return b; });
      this.flash = el('div'); this.flash.id = 'fkFlash';
      this.frame.append(this.flash, this.ui);
      this.ui.addEventListener('click', (e) => { const b = e.target.closest('[data-fk]'); if (b) this.choose(+b.dataset.fk); });
      this.frame.addEventListener('pointerup', (e) => { if (this.ready && !e.target.closest('button')) { const i = this.at(e.clientX, e.clientY); if (i >= 0) this.choose(i); } });
      this.frame.addEventListener('pointermove', (e) => {
        if (!this.ready || e.pointerType !== 'mouse') return;
        const b = e.target.closest('[data-fk]'), i = b ? +b.dataset.fk : this.at(e.clientX, e.clientY);
        this.scene.light(i); this.frame.style.cursor = i < 0 ? '' : 'pointer';
      });
      root.addEventListener('keydown', (e) => {
        const i = { Digit1: 0, ArrowLeft: 0, KeyA: 0, Digit2: 1, ArrowUp: 1, KeyW: 1, Digit3: 2, ArrowRight: 2, KeyD: 2 }[e.code];
        if (this.ready && i !== undefined) { e.preventDefault(); this.choose(i); }
      });
      this.v = new THREE.Vector3();
    }
    get ready() { return this.on && this.phase === 'choose'; }

    prepare(sec) {
      this.hide();
      const f = this.save.d.fork;
      this.pause = sec || 0;
      this.jobs = [() => { this.scene = new RDC.Crossroads(this.cr, f); this.cr.warm(this.scene.view); }]
        .concat([1, 0, 2].map(i => () => this.scene.look(i, RDC.TitleView.cave(this.save.next, f.ways[i], this.cr.quality))));
    }
    show() {
      const f = this.save.d.fork, cr = this.cr, was = cr.view ? Object.assign({}, cr.pose) : null;
      while (this.jobs.length) this.jobs.shift()();
      this.o.onStart();
      cr.setView(this.scene.view); cr.resetPose(); cr.idle = true;
      this.from = was || Object.assign({}, cr.pose);
      this.on = true; this.phase = 'blocked'; this.time = 0;
      this.labels.forEach((b, i) => {
        const foes = Object.values(RDC.ENEMIES).filter(e => e.biome === f.ways[i] && !e.elite).map(e => t('enemy.' + e.id));
        b.innerHTML = '<b>' + RDC.BIOMES[f.ways[i]].name + '</b><span>' + foes.join('<br>') + '</span>';
        b.style.setProperty('--c', RDC.BIOMES[f.ways[i]].tunnelGlow);
        b.disabled = true;
      });
      this.ui.hidden = false; this.ui.className = '';
      this.layout(); this.pose(); this.place();
    }
    // The chest goes in a flash of gold, the wall behind it falls apart.
    go() {
      if (!this.on) this.show();
      this.phase = 'open'; this.time = 0;
      this.flash.className = ''; void this.flash.offsetWidth; this.flash.className = 'on';
      RDC.sfx('stardust');
      this.cues = [[0.3, () => { RDC.sfx('door_open'); this.o.glass.kick(0.6); }], [0.95, () => { RDC.sfx('bomb', 0.3); this.o.glass.kick(0.5); }], [1.45, () => { RDC.sfx('bomb', 0.3); this.o.glass.kick(0.5); }]];
    }
    choose(i) {
      if (!this.ready) return;
      const d = this.save.d;
      d.biome = d.fork.ways[i]; d.fork = null;
      this.save.write();
      const w = this.scene.ways[i], p = this.cr.pose, a = new THREE.Vector3(p.x, p.y, p.z), end = w.at.clone().addScaledVector(w.dir, 1.1).setY(1.25);
      this.scene.light(i); this.frame.style.cursor = '';
      this.phase = 'walk'; this.time = 0; this.yaw = Math.atan2(-w.dir.x, -w.dir.z);
      this.path = new THREE.CatmullRomCurve3([a, w.at.clone().addScaledVector(w.dir, -2.2).setY(1.45), w.at.clone().setY(1.3), end], false, 'centripetal');
      this.start = { yaw: p.yaw, pitch: p.pitch };
      this.labels.forEach((b, k) => { b.disabled = true; b.classList.toggle('mine', k === i); });
      this.ui.className = 'gone';
      this.cr.idle = false;
      RDC.sfx('cave_whoosh');
    }

    update(dt) {
      if (this.jobs.length && !this.on) { if ((this.pause -= dt) <= 0) { this.jobs.shift()(); this.pause = 0.2; } return; }
      if (!this.on) return;
      this.time += dt;
      this.o.glass.update(dt);
      if (this.phase === 'open') {
        while (this.cues.length && this.time >= this.cues[0][0]) this.cues.shift()[1]();
        this.scene.open(Math.max(0, this.time - 0.15));
        if (this.time > this.scene.total - 0.6) { this.phase = 'choose'; this.ui.className = 'choose'; this.labels.forEach((b) => { b.disabled = false; }); this.late = this.scene.total - 0.6; }
      } else if (this.phase === 'choose' && this.late < this.scene.total) this.scene.open(this.late += dt);   // the last pebbles
      this.scene.update(this.cr.time, dt);
      this.pose();
      this.place();
      if (this.phase === 'walk' && this.time >= 1.15) { this.phase = 'done'; this.o.onChosen(); }
    }
    pose() {
      const p = this.cr.pose, far = this.scene.view.shape.forkCam;
      if (this.phase === 'walk') {
        const k = Math.min(1, this.time / 1.1), u = k * k * (1.6 - 0.6 * k), a = this.path.getPointAt(u), b = smooth(k / 0.4);
        p.x = a.x; p.y = a.y; p.z = a.z; p.yaw = this.cr.targetYaw = this.start.yaw + (this.yaw - this.start.yaw) * b; p.pitch = this.start.pitch * (1 - b);
        this.o.fade.style.opacity = Math.max(0, Math.min(1, (k - 0.6) / 0.38));
        return;
      }
      // Step back until all three ways are in sight.
      const k = this.phase === 'blocked' ? 0 : this.phase === 'open' ? smooth(this.time / 1.3) : 1, a = this.from;
      p.x = a.x * (1 - k); p.y = a.y; p.z = a.z + (far.z - a.z) * k; p.pitch = a.pitch + (-0.09 - a.pitch) * k; p.yaw = a.yaw * (1 - k); this.cr.targetYaw = p.yaw;
    }

    screen(p) { const c = this.cr.camera; this.v.copy(p).project(c); return { x: (this.v.x * 0.5 + 0.5) * this.frame.clientWidth, y: (0.5 - this.v.y * 0.5) * this.frame.clientHeight }; }
    // Every label hangs below its way, all on one line, none outside the window.
    place() {
      this.cr.applyPose(); this.cr.camera.updateMatrixWorld();
      if (this.phase === 'walk' || this.phase === 'done') return;
      const w = this.frame.clientWidth, half = w / this.k / 2 - 90, at = this.scene.ways.map(o => this.screen(o.foot)).map((s, i) => ({ x: (i - 1) * Math.min(half, Math.max(178, Math.abs(s.x - w / 2) / this.k)), y: s.y / this.k })), y = Math.max(...at.map(s => s.y)) + 14;
      at.forEach((s, i) => { this.labels[i].style.transform = 'translate(' + (s.x + W / 2).toFixed(1) + 'px,' + y.toFixed(1) + 'px) translateX(-50%)'; });
    }
    // The way under this point of the screen, or -1.
    at(cx, cy) {
      const r = this.frame.getBoundingClientRect(), p = this.scene.ways.map(o => this.screen(o.at)), gap = (p[2].x - p[0].x) / 4, x = cx - r.left, y = cy - r.top;
      return p.findIndex(s => Math.abs(s.x - x) < gap && Math.abs(s.y - y) < gap * 1.7);
    }

    layout() {
      const w = this.frame.clientWidth, h = this.frame.clientHeight, k = this.k = Math.min(w / W, h / MIN_H);
      this.ui.style.transform = 'scale(' + k + ') translateX(-50%)'; this.ui.style.height = h / k + 'px';
    }
    hide() {
      this.jobs = []; this.on = false; this.phase = null; this.ui.hidden = true; this.flash.className = ''; this.frame.style.cursor = '';
      if (this.scene) { this.scene.dispose(); this.scene = null; }
    }
  }

  RDC.ForkView = ForkView;
})(typeof window !== 'undefined' ? window : globalThis);
