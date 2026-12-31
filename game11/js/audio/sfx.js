/* Rogue Dice Caves — sound effects (GDD 12.2). Every sound is one file: assets/sfx/<name>.mp3.
 * To replace a sound, put another file under the same name. If it is too loud or too quiet, change vol below.
 *
 *   RDC.sfx('dice_roll')          plays it; an optional second argument makes it quieter: RDC.sfx('growl_small', 0.3)
 *   RDC.Sfx.on = false            silence (the sound button and the settings)
 * Plain <audio>, no fetch and no Web Audio, so it also works when the page is opened from disk.
 * Browsers give no sound before the first press. A press on any button plays ui_tap,
 * unless the button has already made a sound of its own. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const DIR = document.currentScript ? new URL('../../assets/sfx/', document.currentScript.src).href : 'assets/sfx/';
  const COPIES = 4;   // how many times one sound may overlap itself

  // vol: 0..1, set from the measured loudness of the files    pitch: how much each play may differ, so repeats do not
  // sound alike    gap: seconds before the same sound may start again
  const SOUNDS = {
    cave_whoosh: { vol: 0.31, pitch: 0.06 }, step_stone: { vol: 0.9, pitch: 0.08 },
    amb_drips: { vol: 0.3, pitch: 0.25 }, amb_spores: { vol: 0.3, pitch: 0.2 }, amb_lava: { vol: 0.2, pitch: 0.2 }, amb_wind: { vol: 0.08, pitch: 0.2 },
    growl_small: { vol: 0.6, pitch: 0.12 }, growl_elite: { vol: 0.42 },
    item_pickup: { vol: 0.8 }, key_pickup: { vol: 1 }, item_drop: { vol: 0.7 }, gear_equip: { vol: 0.3 }, potion: { vol: 0.8 }, smoke: { vol: 0.3 }, bomb: { vol: 0.45 },
    door_locked: { vol: 0.75 }, door_unlock: { vol: 0.6 }, door_open: { vol: 0.6 },
    card_place: { vol: 0.35, pitch: 0.06 }, card_trigger: { vol: 0.18, pitch: 0.08 }, card_shine: { vol: 0.35, pitch: 0.04 }, card_wind: { vol: 0.4, pitch: 0.05 }, deck_return: { vol: 0.7 }, deck_swap: { vol: 1 },
    dice_roll: { vol: 0.3, pitch: 0.08, gap: 0.2 }, dice_place: { vol: 0.6, pitch: 0.06 }, dice_reroll: { vol: 1 }, coin_toss: { vol: 0.25 },
    battle_start: { vol: 0.25 }, monster_attack: { vol: 0.22, pitch: 0.1 }, hit_light: { vol: 0.7, pitch: 0.1 }, hit_heavy: { vol: 0.4, pitch: 0.06 },
    block_gain: { vol: 1 }, block_hit: { vol: 0.6, pitch: 0.08 }, shield_break: { vol: 1, gap: 0.1 }, shield_clash: { vol: 0.7, pitch: 0.05 }, player_hurt: { vol: 0.4, pitch: 0.06 }, glass_crack: { vol: 0.4, gap: 0.3 }, monster_death: { vol: 0.3, pitch: 0.08 },
    sting_victory: { vol: 0.5 }, sting_treasure: { vol: 0.45 }, sting_defeat: { vol: 0.4 },
    chest_open: { vol: 0.7 }, card_reveal: { vol: 1, pitch: 0.06, gap: 0.1 }, card_legendary: { vol: 1 }, card_take: { vol: 1 }, stardust: { vol: 1 },
    ui_tap: { vol: 0.4, gap: 0.05 }, ui_error: { vol: 0.2, gap: 0.2 }, map_open: { vol: 1 }, hint_show: { vol: 0.8 },
  };

  const Sfx = { SOUNDS, DIR, on: true, unlocked: false, log: [], last: -1e9, pool: {}, at: {} };

  function copy(name) {
    const a = new Audio();
    a.preload = 'auto'; a.src = DIR + name + '.mp3';
    a.preservesPitch = a.webkitPreservesPitch = false;
    (Sfx.pool[name] = Sfx.pool[name] || []).push(a);
    return a;
  }

  Sfx.play = (name, k) => {
    const s = SOUNDS[name], now = performance.now();
    if (!s) { console.error('no such sound: ' + name); return; }
    if (now - (Sfx.at[name] || -1e9) < (s.gap || 0.03) * 1000) return;
    Sfx.at[name] = Sfx.last = now;
    Sfx.log.push(name); if (Sfx.log.length > 300) Sfx.log.shift();   // for the tests
    if (!Sfx.on || !Sfx.unlocked || document.hidden) return;
    const list = Sfx.pool[name] || [], a = list.find(x => x.paused || x.ended) || (list.length < COPIES ? copy(name) : list[0]);
    a.volume = Math.max(0, Math.min(1, s.vol * (k === undefined ? 1 : k)));
    a.playbackRate = 1 + (Math.random() * 2 - 1) * (s.pitch || 0);
    try { a.currentTime = 0; } catch (e) { /* not loaded yet */ }
    const p = a.play();
    if (p && p.catch) p.catch(() => {});   // no file, or the browser does not allow it yet
  };
  Sfx.set = (on) => {
    Sfx.on = on;
    if (!on) for (const name in Sfx.pool) for (const a of Sfx.pool[name]) a.pause();
  };

  for (const name in SOUNDS) copy(name);
  const unlock = () => { Sfx.unlocked = true; };
  for (const ev of ['pointerdown', 'keydown', 'touchend']) root.addEventListener(ev, unlock, true);
  // Seen before the button acts; decided after it.
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('button')) setTimeout(() => { if (performance.now() - Sfx.last > 150) Sfx.play('ui_tap'); }, 0);
  }, true);

  RDC.Sfx = Sfx;
  RDC.sfx = Sfx.play;
})(window);
