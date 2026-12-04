// ============================================================================
// hud.js — the in-game interface, all DOM over the scene: the cave number, the notes (the run's lives), the
// hint and the messages that take its place, the strip's own display (the light under the finger, the marks
// of the notes found, the clock) and the end-of-run card. Sizes come from css in --u units (stage.js), so
// the HUD scales with the game.
//
// The notes: one glyph per life along the top, lit while the life is there, an empty outline once it is
// lost. The glyph is injected from here (index.html may hold no <svg>).
//
// The hint is shown for the first UI.HINT_CAVES caves of a run. After that it is hidden and the ? button
// under the fullscreen button brings it back or hides it again (Hud.toggleHint). Messages (what the mistake
// was, the cave opening) always show, hint or no hint.
//
// The strip shows only what the rules allow (game.js, DIFFICULTY.marks): a mark for each note in
// Game.state.marks, at its place and in its crystal's colour, as wide as the tolerance. The light under
// the finger takes the crystal's colour only while the wanted note is being held, never for another
// crystal's note: that would give the notes away. The clock is a line along the top of the strip that
// runs out while the player is between notes.
//
// Played with the voice (mic.js; Game.state.voice) the strip is a display only: a microphone glyph while it
// listens, and a light at the note that is sung. A voice is heard in every octave, so its note may lie on
// the strip twice: then there are two lights (Game.state.lights). The hint and the "let go" message
// change their words (Hud.text).
//
// The DOM is touched only when a shown value changes (Hud.last), not every frame.
//
//   Hud.init()
//   Hud.setScreen(screen)             'title' | 'game': which dressing #wrap wears
//   Hud.startRun(S) / endRun()
//   Hud.newCave(fade)                 the next cave of a run has appeared
//   Hud.say(text)                     a message in place of the hint, for UI.SAY_TIME seconds
//   Hud.toggleHint()                  the ? button
//   Hud.curtain(k) / finale(on)       the finale: the dark between two caves; the strip steps back
//   Hud.flyNote(from, slot) / gained(slot)   the bonus bubble's note flies to the notes and lands
//   Hud.showOver(S) / overShown()     the end-of-run card
//   Hud.update(dt)
//   Hud.showError(msg)
// ============================================================================

const Hud = {
  el: {}, last: {},
  glows: [],         // the strip's two lights
  lightAt: [-1, -1], // where each is, 0..1; -1: out
  sayT: 0,
  hintShown: false,  // the player has asked for the hint with the ? button

  TEXT: {
    hint: 'Tap the cave to hear its melody  ·  Hold each note on the strip, then slide to the next',
    slow: 'Too slow: reach the next note sooner',
    wrong: 'That was another crystal\'s note',
    release: 'Keep your finger on the strip between the notes',
    win: 'The cave opens',
    over: 'The choir falls silent',
    record: 'New record!',
    noMic: 'No microphone: play on the strip',
    // said instead when the run is played with the voice (Hud.text)
    voice: {
      hint: 'Tap the cave to hear its melody  ·  Sing each note and hold it, then glide to the next',
      release: 'Keep singing between the notes',
    },
  },

  // A line by its name, in the words that fit how the run is played
  text: key => (Game.state.voice && Hud.TEXT.voice[key]) || Hud.TEXT[key],

  // An eighth note in a 24 x 24 box: head, stem and flag. css fills the head while the note is lit.
  NOTE: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="8.6" cy="17.7" rx="4" ry="2.9" transform="rotate(-22 8.6 17.7)"/>' +
        '<path d="M12.3 16.9 V4.3 c0.5 2.5 2.2 3.5 3.9 4.8 c1.7 1.3 2.3 3 1.5 5"/></svg>',

  init() {
    const R = CONFIG.RULES, id = n => document.getElementById(n);
    for (const n of ['wrap', 'hud-cave', 'hud-notes', 'hud-hint', 'scale', 'scale-track', 'scale-marks', 'scale-clock', 'scale-glow', 'scale-glow2', 'scale-mic', 'curtain',
      'over', 'over-kicker', 'over-title', 'over-score', 'over-label', 'over-best', 'err']) Hud.el[n] = id(n);
    Hud.glows = [Hud.el['scale-glow'], Hud.el['scale-glow2']];
    Hud.el['scale-mic'].innerHTML = Chrome.svg(Chrome.ICONS.mic);
    // a mark is as wide as the stretch of the strip that counts as its note
    Hud.el['scale-track'].style.setProperty('--band', (2 * R.TOLERANCE / CONFIG.MELODY.RANGE * 100).toFixed(3) + '%');
    id('over-again').addEventListener('click', () => Game.start(Game.state.level));
    id('over-menu').addEventListener('click', () => Game.stop());
  },

  setScreen(screen) {
    const w = Hud.el.wrap;
    w.classList.toggle('on-title', screen === 'title');
    w.classList.toggle('on-game', screen === 'game');
  },

  startRun(S) {
    Hud.el.wrap.querySelectorAll('.note-fly').forEach(el => el.remove());
    Title.hide();
    Hud.setScreen('game');
    Chrome.setScreen('game');
    Hud.el.over.classList.remove('show');
    Hud.el['hud-notes'].innerHTML = `<i class="note on">${Hud.NOTE}</i>`.repeat(S.notesMax);
    Hud.hintShown = false;
    Hud.newCave();
  },

  endRun() {
    Hud.el.wrap.querySelectorAll('.note-fly').forEach(el => el.remove());
    Hud.setScreen('title');
    Chrome.setScreen('title');
    Hud.el.over.classList.remove('show');
    Hud.curtain(0);
    Hud.finale(false);
  },

  // fade: a quick fade from black hides the cut to the new cave. The finale passes false: it draws its own
  // dark with the curtain.
  newCave(fade = true) {
    const e = Hud.el;
    Hud.last = {};
    Hud.sayT = 0;
    e['hud-hint'].textContent = Hud.text('hint');
    e['hud-hint'].classList.remove('say');
    e.wrap.classList.remove('fade-in');
    if (fade) { Hud.curtain(0); Hud.finale(false); void e.wrap.offsetWidth; e.wrap.classList.add('fade-in'); }
  },

  say(text) {
    const el = Hud.el['hud-hint'];
    el.textContent = text;
    el.classList.remove('say'); void el.offsetWidth; el.classList.add('say');
    Hud.sayT = CONFIG.UI.SAY_TIME;
  },

  toggleHint() { Hud.hintShown = !Hud.hintShown; },

  // The dark between two caves: 0 clear .. 1 black
  curtain(k) { Hud.el.curtain.style.opacity = k.toFixed(3); },

  // While a cave is opening, and once the run is over, the strip and the hint step back (css: #wrap.in-finale)
  finale(on) { Hud.el.wrap.classList.toggle('in-finale', on); },

  // The bonus bubble's note flies from `from` (px in #wrap) to the note at `slot` along the top, on game time.
  // Resolves when it gets there (never, if the run is left meanwhile: endRun takes the note away).
  async flyNote(from, slot) {
    const B = CONFIG.BUBBLE, w = Hud.el.wrap, el = document.createElement('i');
    el.className = 'note on note-fly';
    el.innerHTML = Hud.NOTE;
    w.appendChild(el);
    const box = w.getBoundingClientRect(), to = Hud.el['hud-notes'].children[slot].getBoundingClientRect();
    const tx = to.left + to.width / 2 - box.left, ty = to.top + to.height / 2 - box.top, arc = B.NOTE_ARC * Stage.h;
    await Tween.run(B.NOTE_FLY, (e, k) => {
      const x = Util.lerp(from.x, tx, e), y = Util.lerp(from.y, ty, e) - arc * 4 * e * (1 - e), s = Util.lerp(2.2, 1, e);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${s.toFixed(3)}) rotate(${((1 - k) * -25).toFixed(1)}deg)`;
    }, Util.easeInOut);
    el.remove();
  },

  // A note came back: it flares where it landed
  gained(slot) {
    const el = Hud.el['hud-notes'].children[slot];
    if (!el) return;
    el.classList.remove('lost', 'gained'); void el.offsetWidth; el.classList.add('gained');
    el.addEventListener('animationend', () => el.classList.remove('gained'), { once: true });   // then it shines like the others
  },

  showOver(S) {
    const e = Hud.el, opened = S.cave - 1;
    e['over-kicker'].textContent = S.diff.label + ' run';
    e['over-title'].textContent = S.record ? Hud.TEXT.record : Hud.TEXT.over;
    e.over.classList.toggle('record', S.record);
    e['over-score'].textContent = Util.fmt(opened);
    e['over-label'].textContent = opened === 1 ? 'cave opened' : 'caves opened';
    e['over-best'].textContent = `Deepest on ${S.diff.label}: ${Util.fmt(Results.best(S.level))}`;
    e.over.classList.add('show');
  },

  overShown: () => Hud.el.over.classList.contains('show'),

  update(dt) {
    const S = Game.state, e = Hud.el, L = Hud.last, P = S.perf;
    if (S.mode === 'title') return;
    if (S.cave !== L.cave) { e['hud-cave'].textContent = S.cave; L.cave = S.cave; }

    // the notes: lit while the life is there. One that has just been lost flares and drops (css: .lost).
    if (S.notes !== L.notes) {
      [...e['hud-notes'].children].forEach((el, i) => {
        if (i >= S.notes && L.notes !== undefined && el.classList.contains('on')) el.classList.add('lost');
        el.classList.toggle('on', i < S.notes);
      });
      L.notes = S.notes;
    }

    // played with the voice or on the strip: the strip's dressing (css: #scale.voice) and the hint's words
    if (S.voice !== L.voice) {
      e.scale.classList.toggle('voice', S.voice);
      if (Hud.sayT <= 0) e['hud-hint'].textContent = Hud.text('hint');
      L.voice = S.voice;
    }

    // the hint, or the message standing in for it
    if (Hud.sayT > 0 && (Hud.sayT -= dt) <= 0) { e['hud-hint'].textContent = Hud.text('hint'); e['hud-hint'].classList.remove('say'); }
    const help = S.mode === 'play' && S.cave > CONFIG.UI.HINT_CAVES, shown = Hud.sayT > 0 || (S.mode === 'play' && (!help || Hud.hintShown));
    const hint = (help ? 1 : 0) + (shown ? 2 : 0) + (Hud.hintShown ? 4 : 0);
    if (hint !== L.hint) {
      e['hud-hint'].classList.toggle('off', !shown);
      Chrome.setHelp(help, Hud.hintShown);
      L.hint = hint;
    }

    // the light under the finger, or the lights of the sung note (S.lights: none, one, or two for a voice)
    const n = S.lights.length;
    if (n !== L.lights) { e.scale.classList.toggle('down', n > 0); L.lights = n; }
    Hud.placeLights(S.lights);
    const right = P.on ? S.order[P.idx] : -1;
    if (right !== L.right) {
      for (const g of Hud.glows) {
        if (right >= 0) g.style.setProperty('--c', Util.css(Crystals.list[right].color));
        g.classList.toggle('right', right >= 0);
      }
      L.right = right;
    }

    // the marks
    const marks = S.marks.join(',');
    if (marks !== L.marks) {
      e['scale-marks'].innerHTML = S.marks.map(i => {
        const c = Crystals.list[i];
        return `<i style="left: ${(Melody.uOf(S.tune, c.midi) * 100).toFixed(2)}%; --c: ${Util.css(c.color)}"></i>`;
      }).join('');
      L.marks = marks;
    }

    // the clock: full when the pitch leaves a note, empty when the time is up
    const left = P.clock < 0 ? -1 : Math.max(0, 1 - P.clock / S.rules.transit), ticks = left < 0 ? -1 : Math.round(left * 60);
    if (ticks !== L.clock) {
      e['scale-clock'].style.transform = `scaleX(${left < 0 ? 0 : left.toFixed(3)})`;
      e.scale.classList.toggle('timed', left >= 0);
      L.clock = ticks;
    }
  },

  // Which of the two lights shows which place (places: none, one or two, 0..1). A light keeps to its note
  // while the notes move: as a sung note climbs past the octave, a second light comes in at the low end of
  // the strip and the first carries on, later leaving at the high end. So each place goes to the light
  // that is nearest to it already.
  placeLights(places) {
    const at = Hud.lightAt, n = places.length, far = (g, u) => at[g] < 0 ? 0.5 : Math.abs(at[g] - u);
    let first = 0;                                   // the light that takes places[0]; the other takes places[1]
    if (n === 1) first = at[1] >= 0 && (at[0] < 0 || far(1, places[0]) < far(0, places[0])) ? 1 : 0;
    else if (n === 2) first = far(1, places[0]) + far(0, places[1]) < far(0, places[0]) + far(1, places[1]) ? 1 : 0;
    for (let g = 0; g < 2; g++) {
      const k = g === first ? 0 : 1, u = k < n ? places[k] : -1;
      if (u === at[g]) continue;
      if ((u >= 0) !== (at[g] >= 0)) Hud.glows[g].classList.toggle('on', u >= 0);
      if (u >= 0) Hud.glows[g].style.left = (u * 100).toFixed(2) + '%';
      at[g] = u;
    }
  },

  showError(msg) { const el = Hud.el.err; el.textContent = msg; el.style.display = 'block'; },
};
