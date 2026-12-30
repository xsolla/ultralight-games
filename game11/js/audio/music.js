/* Rogue Dice Caves — music (GDD 12.1). One file for each place: assets/bgm.
 *
 *   RDC.Music.title()            the title screen
 *   RDC.Music.travel('ember')    walking through these caves; goes on from where a fight or the treasure stopped it
 *   RDC.Music.fight('ember')     a battle there, always from the start
 *   RDC.Music.treasure()         the chest is open: at full volume at once, played one time, then travel again.
 *                                Returns false if the music is off, then nothing changes
 *   RDC.Music.set(false)         silence (the sound button and the settings)
 * Tracks change with a short cross-fade and repeat. A new labyrinth, after the title screen, starts its music anew.
 * Plain <audio>, like sfx.js, so it also works from disk. Browsers allow no music before the first press,
 * so what should be playing starts then. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const DIR = document.currentScript ? new URL('../../assets/bgm/', document.currentScript.src).href : 'assets/bgm/';
  const VOLUME = 0.5;   // of all music, next to the sound effects
  const FADE = 0.8;     // seconds of a cross-fade

  // vol evens out the measured loudness of the files
  const TRACKS = {
    title: { file: 'Rogue Caves Title Screen', vol: 0.98 },
    treasure: { file: 'Rogue Caves Treasure Opened', vol: 1, once: true },
    'crystal.travel': { file: 'Rogue Caves Crystal Travel', vol: 0.72 }, 'crystal.fight': { file: 'Rogue Caves Crystal Fight', vol: 1 },
    'mushroom.travel': { file: 'Rogue Caves Mushroom Walk', vol: 0.79 }, 'mushroom.fight': { file: 'Rogue Caves Mushroom Fight', vol: 0.9 },
    'ember.travel': { file: 'Rogue Caves Fire Travel', vol: 0.75 }, 'ember.fight': { file: 'Rogue Caves Fire Fight', vol: 0.99 },
    'frozen.travel': { file: 'Rogue Caves Ice Travel', vol: 0.6 }, 'frozen.fight': { file: 'Rogue Caves Ice Fight', vol: 0.8 },
  };

  // now: the track that should be heard    biome: whose travel music comes after the treasure
  // live: { name: { a: <audio>, k: 0..1 how far it is faded in } }
  const Music = { TRACKS, DIR, FADE, on: true, now: null, biome: null, live: {} };
  let timer = 0, last = 0, anew = false, steady = false;

  function get(name) {
    if (Music.live[name]) return Music.live[name];
    const a = new Audio(), t = Music.live[name] = { a, k: 0 };
    a.preload = 'auto'; a.loop = !TRACKS[name].once; a.src = DIR + encodeURIComponent(TRACKS[name].file) + '.mp3';
    a.volume = 0;
    steady = a.volume !== 0;   // iPhones do not let a page change the volume, so nothing can fade there
    if (TRACKS[name].once) for (const ev of ['ended', 'error']) a.addEventListener(ev, () => { if (Music.now === name) Music.travel(Music.biome); });
    return t;
  }

  function loud(name, t) { t.a.volume = Math.sin(t.k * Math.PI / 2) * TRACKS[name].vol * VOLUME; }
  function start() {
    if (!Music.now || !Music.on || document.hidden) return;
    const a = get(Music.now).a;
    if (!a.paused) return;
    fade();
    const p = a.play();
    if (p && p.catch) p.catch(() => {});   // before the first press, or no such file
  }
  // One step of the cross-fade; the clock stops when there is nothing left to change.
  function step() {
    const t = performance.now(), d = steady ? 1 : (t - last) / 1000 / FADE;
    let busy = false;
    last = t;
    for (const name in Music.live) {
      const m = Music.live[name], up = name === Music.now && Music.on;
      if (up && m.a.paused) continue;   // it fades in once it really plays
      if (up && m.a.readyState < 3 && !m.a.error) { busy = true; continue; }   // still loading
      m.k = Math.max(0, Math.min(1, m.k + (up ? d : -d)));
      loud(name, m);
      if (!up && !m.k && !m.a.paused) m.a.pause();   // it keeps its place
      if (m.k !== (up ? 1 : 0)) busy = true;
    }
    if (!busy) { clearInterval(timer); timer = 0; }
  }
  function fade() { if (!timer) { last = performance.now(); timer = setInterval(step, 30); } }

  function play(name, o) {
    if (Music.now === name) return;
    const m = get(name);
    Music.now = name;
    if (o.top) m.a.currentTime = 0;
    if (o.full) { m.k = 1; loud(name, m); }
    start(); fade();
  }

  Music.title = () => { anew = true; play('title', { top: true }); };
  Music.travel = (biome) => {
    Music.biome = biome;
    play(biome + '.travel', { top: anew });
    anew = false;
    get(biome + '.fight');   // loads in advance, so a battle starts with its music
  };
  Music.fight = (biome) => { Music.biome = biome; play(biome + '.fight', { top: true }); };
  Music.treasure = () => { if (!Music.on) return false; play('treasure', { top: true, full: true }); return true; };
  Music.set = (on) => {
    if (on === Music.on) return;
    Music.on = on;
    if (!on && Music.now === 'treasure') Music.travel(Music.biome);   // its moment is over
    start(); fade();
  };

  // The first press lets the music in. A phone counts a touch only when the finger goes up.
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) root.addEventListener(ev, start, true);
  // No music from a page nobody sees.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) for (const name in Music.live) Music.live[name].a.pause();
    else start();
  });

  RDC.Music = Music;
})(window);
