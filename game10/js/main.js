// ============================================================================
// main.js — entry point: builds everything and runs the main loop. Loads last.
//
// Init order matters: shaders and stage -> the world (cave, crystals, dust) -> camera -> interface and
// sound -> the cave behind the title screen.
// ============================================================================

const Main = {
  t: 0,              // world time, seconds
  last: 0,
  frozen: false,     // debug: the world stands still but frames are drawn

  boot() {
    // testing hook: ?fill shows the fullscreen-on-a-portrait-screen layout without real fullscreen (css)
    if (/[?&]fill\b/.test(location.search)) document.documentElement.classList.add('fill-preview');
    Hud.init();
    Results.init();
    Chrome.init();
    if (typeof THREE === 'undefined') {
      Hud.showError('Could not load three.js (lib/three.module.min.js). Make sure the page is served over http, not opened as a file, and reload.');
      return;
    }
    GLSL.init();
    Stage.init(document.getElementById('view'));
    Cave.init();
    Crystals.init();
    Fx.init();
    Bubble.init();
    Rig.init();
    Input.init();
    Mic.init();                                      // before the title screen, which shows its switch
    Title.init();
    Synth.init();                                    // audible after the player's first press
    Sfx.init();                                      // the buttons' click and hover
    Game.init();                                     // the cave behind the title screen
    Hud.setScreen('title');
    Title.show();

    Main.last = performance.now();
    requestAnimationFrame(Main.frame);
    if (CONFIG.DEBUG.EXPOSE) window.__dbg = Main.debugApi();
  },

  frame(now) {
    requestAnimationFrame(Main.frame);
    const dt = Math.min(0.05, (now - Main.last) / 1000);
    Main.last = now;
    if (!Main.frozen) Main.update(dt);
    Stage.render();
  },

  // One step of the world, dt seconds long
  update(dt) {
    Main.t += dt;
    GLSL.U.uTime.value = Main.t;
    Tween.update(dt);                                // the finale's sequence moves things first
    Mic.update(dt);                                  // played with the voice: what is sung, before the rules read it
    Game.update(dt);
    Crystals.update(dt);                             // glow, and the light it casts on everything else
    Cave.update(dt);                                 // the plug cracking and bursting
    Bubble.update(dt);                               // the bonus bubble: reads the crystals' glow
    Fx.update(dt);                                   // sparks, the wisp, the shake
    Rig.update(dt, Main.t);                          // the camera reads the shake
    Hud.update(dt);
    Title.update();                                  // its switch shows what the microphone hears
  },

  // Debugging from the browser console: window.__dbg. A preview pane may stop requestAnimationFrame,
  // so step(n) runs frames by hand.
  debugApi() {
    return {
      CONFIG, Game, Cave, Crystals, Fx, Bubble, Rig, Melody, Synth, Sfx, Mic, Hud, Title, Results, Chrome, Input, Stage, GLSL,
      get S() { return Game.state; },
      freeze: v => { Main.frozen = v; },
      step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) Main.update(dt); Stage.render(); },
      cave() { Game.newCave(); return Game.state.seed; },                // another cave, same mode
      light(i, on = true) { Crystals.light(i, on); },
      all(on = true) { Crystals.list.forEach(c => Crystals.light(c.i, on)); },
      charge(i, v) { Crystals.charge(i, v); },
      bubble(n = 3) { Bubble.spawn(n); },                               // a bonus bubble with this number
      // play with a pretended voice: a pitch as a MIDI number (any octave), 0 for silence, null to end it
      voice(midi) { Mic.pretend(midi); },
      // open the cave as if its melody had just been sung, without touching the records
      open() { if (Game.playing()) { Game.state.won = 0; Game.finale(); } },
    };
  },
};

Main.boot();
