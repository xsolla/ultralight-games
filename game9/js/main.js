// ============================================================================
// main.js — entry point: builds everything and runs the main loop. Loads last.
//
// Init order matters: shaders and stage -> world (sky, terrain, weather, theme) -> things in the world
// -> camera -> interface -> the canyon behind the title screen.
// Frame order matters too (Main.update): the game moves the glider along, the turn is recomputed for the
// new distance, and only then is everything placed, lit and filmed.
// ============================================================================

const Main = {
  t: 0,              // world time, seconds: stops while the game is paused
  last: 0,
  frozen: false,     // debug: the world stands still but frames are drawn

  boot() {
    Hud.init();
    Results.init();
    Chrome.init();
    if (typeof THREE === 'undefined') {
      Hud.showError('Could not load three.js (lib/three.module.min.js). Make sure the page is served over http, not opened as a file, and reload.');
      return;
    }
    GLSL.init();
    Stage.init(document.getElementById('view'));
    Sky.init();
    Terrain.init();
    Weather.init();
    Theme.init();
    Obstacles.init();
    Pickups.init();
    Glider.init();
    Fx.init();
    Rig.init();
    Input.init();
    Title.init();
    Tilt.init();                                     // after Title: a first reading shows the switch
    Music.init();                                    // audible after the player's first gesture
    Sfx.init();
    Game.init();                                     // the canyon behind the title screen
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
    if (!Main.frozen && !Game.state.paused) Main.update(dt);
    Music.update(dt);                                // music keeps going while the world is paused
    Stage.render();
  },

  // One step of the world, dt seconds long
  update(dt) {
    Main.t += dt;
    const t = Main.t, S = Game.state;
    GLSL.U.uTime.value = t;
    Input.update(dt);
    Tween.update(dt);
    Game.update(dt, t);                              // distance, flight, collisions, score
    Bend.update(S.dist);                             // the turn at the new distance
    Theme.update(dt);                                // palette, sun and sky (they follow the heading)
    Terrain.update(S.dist);
    Obstacles.update(S.dist);
    Pickups.update(S.dist, dt, t, Glider.shown ? Glider.x : null, Glider.y);
    Glider.update(dt, t, S.dist, S.boostK, S.invuln > 0);
    Rig.update(dt, t, S.boostK, S.mode === 'title');
    Fx.update(dt, S.dist);
    Weather.update(dt, S.speed, S.boostK);
    Hud.update(dt);
  },

  // Debugging from the browser console: window.__dbg. A preview pane may stop requestAnimationFrame,
  // so step(n) runs frames by hand.
  debugApi() {
    return {
      CONFIG, Game, Track, Bend, Terrain, Theme, Level, Obstacles, Pickups, Glider, Rig, Fx, Weather, Hud, Title, Results, Chrome, Music, Sfx, Input, Tilt, Stage, GLSL,
      get S() { return Game.state; },
      freeze: v => { Main.frozen = v; },
      theme: (id, instant = true) => Theme.set(id, instant),
      step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) Main.update(dt); Stage.render(); },
    };
  },
};

Main.boot();
