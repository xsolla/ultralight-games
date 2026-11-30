// ============================================================================
// music.js — background music (CONFIG.MUSIC). The title screen has its own track; in a run each stage's
// theme has one (Theme.current), all looping. When the screen or the stage changes, the old track fades
// out and the new one fades in (FADE); the new one starts from the top if it had gone fully quiet.
//
// Plain <audio> only (new Audio), no fetch and no Web Audio, so music also works when the page is opened
// as file://, like the sibling games.
//
// It sounds only while the sound button is "on" (chrome.js), the tab is visible and the player has
// already pressed something: browsers give no sound before the first gesture. Otherwise everything is
// paused and resumes from the same place.
//
//   Music.init()       first-gesture and tab-visibility listeners
//   Music.update(dt)   every frame, in real time (it keeps running while the game is paused)
//   Music.sync()       start or stop according to the state (the sound button calls it)
// ============================================================================

const Music = {
  tracks: {},        // file name -> { name, audio, k }: k is the fade level 0..1
  current: null,
  unlocked: false,

  init() {
    const unlock = () => { Music.unlocked = true; Music.sync(); };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, true);
    document.addEventListener('visibilitychange', Music.sync);
  },

  track(name) {
    if (!Music.tracks[name]) {
      const audio = new Audio();
      audio.loop = true; audio.preload = 'auto'; audio.volume = 0;
      audio.src = encodeURI(CONFIG.MUSIC.DIR + name);
      Music.tracks[name] = { name, audio, k: 0 };
    }
    return Music.tracks[name];
  },

  // In a run (and on its results) the track of the current stage's theme; on the title screen the menu track
  wanted() {
    const M = CONFIG.MUSIC;
    return Game.state.mode !== 'title' && M.THEMES[Theme.current] || M.MENU;
  },

  audible: () => Music.unlocked && Chrome.sound === 'on' && !document.hidden,

  update(dt) {
    const name = Music.wanted();
    if (!Music.current || Music.current.name !== name) {
      const t = Music.track(name);
      if (t.k === 0) t.audio.currentTime = 0;
      Music.current = t;
      Music.sync();
    }
    const M = CONFIG.MUSIC, step = dt / M.FADE;
    for (const t of Object.values(Music.tracks)) {
      t.k = Util.clamp(t.k + (t === Music.current ? step : -step), 0, 1);
      t.audio.volume = M.VOLUME * t.k;
      if (t.k === 0 && t !== Music.current && !t.audio.paused) t.audio.pause();
    }
  },

  sync() {
    const on = Music.audible();
    for (const t of Object.values(Music.tracks)) {
      const play = on && (t === Music.current || t.k > 0);
      if (play && t.audio.paused) { const p = t.audio.play(); if (p && p.catch) p.catch(() => {}); }
      else if (!play && !t.audio.paused) t.audio.pause();
    }
  },
};
