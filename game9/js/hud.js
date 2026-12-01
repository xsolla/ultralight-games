// ============================================================================
// hud.js — the in-game interface, all DOM over the scene: score and distance, the streak multiplier, hull
// and boost, the stage banner, floating pop-ups, the steering reticle, and the pause and results windows.
// Sizes come from css in --u units (stage.js), so the HUD scales with the game.
//
// The DOM is touched only when a shown value changes (Hud.last), not every frame.
//
//   Hud.init()
//   Hud.startRun(S) / endRun()        switch between game and title dressing
//   Hud.update(dt)
//   Hud.pop(text, cls)                a label floating up from the glider
//   Hud.banner(top, name)             "Stage 2 / Sunlit Mesa"
//   Hud.multUp(mult) / hullHit()      small reactions
//   Hud.showPause(on) / showOver(S, place) / showError(msg)
// ============================================================================

const Hud = {
  el: {}, last: {},
  shownScore: 0, hintT: 0, bannerT: 0, popSlot: 0, popAt: 0,
  _v: null,

  TEXT: {
    hintMouse: 'Move the pointer to steer  ·  When the BOOST gauge is full, hold the mouse button or Space',
    hintTouch: 'Drag to steer  ·  When the BOOST gauge is full, hold the BOOST button',
    hintTilt: 'Tilt to steer  ·  When the BOOST gauge is full, touch and hold anywhere',
    pause: 'Move the pointer to steer. Fly through every ring: each one builds your streak, and a missed ring costs a hull point, just like touching the rock. Rings and motes fill the boost gauge. When it is full and pulsing, hold the mouse button or Space to burn it for double points. It has to fill up completely again before the next boost.',
  },

  init() {
    const id = n => document.getElementById(n);
    for (const n of ['wrap', 'hud-score', 'hud-dist', 'hud-streak', 'hud-mult', 'hud-pips', 'hud-hull', 'hud-boost', 'hud-boost-fill', 'boost-btn', 'hud-stage',
      'hud-hint', 'pops', 'reticle', 'banner', 'banner-top', 'banner-name', 'pause', 'pause-text', 'over', 'over-kicker', 'over-title', 'over-score',
      'over-stats', 'over-best', 'err']) Hud.el[n] = id(n);
    id('pause-resume').addEventListener('click', () => Game.pause(false));
    id('pause-menu').addEventListener('click', () => Game.stop());
    id('over-again').addEventListener('click', () => Game.start(Game.state.level));
    id('over-menu').addEventListener('click', () => Game.stop());
    Hud.el['pause-text'].textContent = Hud.TEXT.pause;
  },

  setScreen(screen) {
    const w = Hud.el.wrap;
    w.classList.toggle('on-title', screen === 'title');
    w.classList.toggle('on-game', screen === 'game');
  },

  startRun(S) {
    const e = Hud.el;
    Title.hide();
    Hud.setScreen('game');
    Chrome.setScreen('game');
    e.over.classList.remove('show'); e.pause.classList.remove('show');
    e.pops.textContent = '';
    e['hud-hull'].innerHTML = '<i></i>'.repeat(S.hullMax);
    e['hud-pips'].innerHTML = '<i></i>'.repeat(CONFIG.SCORE.STREAK_STEP);
    e['hud-hint'].textContent = Tilt.chosen() ? Hud.TEXT.hintTilt : Input.touch ? Hud.TEXT.hintTouch : Hud.TEXT.hintMouse;
    e['hud-hint'].classList.remove('gone');
    Hud.hintT = CONFIG.UI.HINT_TIME;
    Hud.shownScore = 0; Hud.last = {};
    // a quick fade from black hides the cut to the new canyon
    e.wrap.classList.remove('fade-in'); void e.wrap.offsetWidth; e.wrap.classList.add('fade-in');
  },

  endRun() {
    const e = Hud.el;
    Hud.setScreen('title');
    Chrome.setScreen('title');
    e.over.classList.remove('show'); e.pause.classList.remove('show'); e.banner.classList.remove('show');
    e.pops.textContent = '';
  },

  update(dt) {
    const S = Game.state, e = Hud.el, L = Hud.last, C = CONFIG.SCORE;
    if (S.mode === 'title') return;

    Hud.shownScore = S.score - Hud.shownScore < 1 ? S.score : Util.damp(Hud.shownScore, S.score, CONFIG.UI.SCORE_ROLL, dt);
    const score = Math.round(Hud.shownScore);
    if (score !== L.score) { e['hud-score'].textContent = Util.fmt(score); L.score = score; }
    const dist = Math.floor(S.dist);
    if (dist !== L.dist) { e['hud-dist'].textContent = Util.fmt(dist) + ' m'; L.dist = dist; }

    if (S.mult !== L.mult) { e['hud-mult'].textContent = 'x' + S.mult; e['hud-streak'].dataset.mult = S.mult; L.mult = S.mult; }
    const pips = S.mult >= C.MULT_MAX ? C.STREAK_STEP : S.streak % C.STREAK_STEP;
    if (pips !== L.pips) { [...e['hud-pips'].children].forEach((p, i) => p.classList.toggle('on', i < pips)); L.pips = pips; }

    if (S.hull !== L.hull) { [...e['hud-hull'].children].forEach((p, i) => p.classList.toggle('on', i < S.hull)); L.hull = S.hull; }
    const energy = Math.round(S.energy * 100);
    if (energy !== L.energy) { e['hud-boost-fill'].style.width = energy + '%'; L.energy = energy; }
    // the gauge is muted while it charges, pulses once it is full (the only time the boost can be switched
    // on) and turns gold while it burns; the touch button mirrors it
    const boost = S.boosting ? 'burn' : S.energy >= CONFIG.BOOST.START_AT ? 'full' : '';
    if (boost !== L.boost) {
      e['hud-boost'].className = boost;
      e['hud-boost'].parentNode.classList.toggle('ready', boost === 'full');
      e['boost-btn'].className = boost;
      L.boost = boost;
    }

    const stage = S.stage + '|' + Theme.current;
    if (stage !== L.stage) { e['hud-stage'].textContent = `Stage ${S.stage + 1}  ·  ${Theme.name(Theme.current)}`; L.stage = stage; }

    if (Hud.hintT > 0 && (Hud.hintT -= dt) <= 0) e['hud-hint'].classList.add('gone');
    if (Hud.bannerT > 0 && (Hud.bannerT -= dt) <= 0) e.banner.classList.remove('show');

    // the reticle marks where the glider is heading: the pointer, or the keyboard / touch equivalent
    e.reticle.style.transform = `translate(${((Input.nx * 0.5 + 0.5) * Stage.w).toFixed(1)}px, ${((0.5 - Input.ny * 0.5) * Stage.h).toFixed(1)}px)`;
  },

  pop(text, cls) {
    const box = Hud.el.pops;
    while (box.children.length >= CONFIG.UI.POPS) box.firstChild.remove();
    const v = (Hud._v || (Hud._v = new THREE.Vector3())).set(Glider.x, Glider.y + 2.6, 0).project(Stage.camera);
    const now = performance.now();
    Hud.popSlot = now - Hud.popAt < 500 ? (Hud.popSlot + 1) % 4 : 0;      // quick successive labels stack upward
    Hud.popAt = now;
    const d = document.createElement('div');
    d.className = 'pop ' + (cls || '');
    d.textContent = text;
    d.style.left = ((v.x * 0.5 + 0.5) * Stage.w) + 'px';
    d.style.top = ((0.5 - v.y * 0.5) * Stage.h - Hud.popSlot * 30 * Stage.u) + 'px';
    d.addEventListener('animationend', () => d.remove());
    box.appendChild(d);
  },

  banner(top, name) {
    const e = Hud.el, b = e.banner;
    e['banner-top'].textContent = top; e['banner-name'].textContent = name;
    b.style.setProperty('--accent', CONFIG.THEMES[Theme.current].accent);
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
    Hud.bannerT = CONFIG.UI.BANNER_TIME;
  },

  bump(el) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); },

  multUp(mult) {
    Hud.bump(Hud.el['hud-streak']);
    Hud.pop(mult >= CONFIG.SCORE.MULT_MAX ? `x${mult} aurora streak!` : `x${mult} streak`, 'mult');
  },

  hullHit() { Hud.bump(Hud.el['hud-hull']); },

  showPause(on) { Hud.el.pause.classList.toggle('show', on); },

  showOver(S, place) {
    const e = Hud.el, best = Results.data.levels[S.level].best;
    e['over-kicker'].textContent = `${S.diff.label} run  ·  ${Theme.name(Theme.current)}`;
    e['over-title'].textContent = place === 0 ? 'New record!' : 'Run over';
    e.over.classList.toggle('record', place === 0);
    e['over-score'].textContent = Util.fmt(S.score);
    const stat = (label, value) => `<div><span>${label}</span><b>${value}</b></div>`;
    e['over-stats'].innerHTML = stat('Distance', Util.fmt(Math.floor(S.dist)) + ' m') + stat('Rings', S.rings) + stat('Perfect', S.perfects) +
      stat('Best streak', 'x' + S.bestMult) + stat('Stage', S.stage + 1);
    e['over-best'].innerHTML = best.map((r, i) =>
      `<li class="${i === place ? 'me' : ''}"><b>${Util.fmt(r.score)}</b><span>${Util.fmt(r.dist)} m</span></li>`).join('');
    e.over.classList.add('show');
  },

  showError(msg) { const el = Hud.el.err; el.textContent = msg; el.style.display = 'block'; },
};
