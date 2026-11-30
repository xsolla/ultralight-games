// ============================================================================
// sfx.js — sound effects (CONFIG.SFX). A sound is a list of variant files; one is picked at random each
// time (never the same twice in a row). Modules call Sfx.play('ringPass') at the moment of the event.
//
// Like the music, plain <audio> only, no fetch and no Web Audio. So that the same sound can overlap
// itself, each file has up to SFX.POOL copies: the first is created at once (preload), the rest on demand.
//
// It sounds while the sound button is "on" or "musicoff" (chrome.js), the tab is visible and the player
// has already pressed something. Interface sounds (hover and click on any button) are caught here by
// delegation from document, so new buttons need nothing added.
//
//   Sfx.init()        preload, first gesture, button sounds
//   Sfx.play(name)    play CONFIG.SFX.SOUNDS[name]
// ============================================================================

const Sfx = {
  pool: {},          // file name -> [Audio, ...]
  last: {},          // sound name -> { file, at }: the previous variant and when (performance.now, ms)
  unlocked: false,

  init() {
    const S = CONFIG.SFX;
    for (const s of Object.values(S.SOUNDS)) for (const f of s.files) Sfx.copy(f);
    const unlock = () => { Sfx.unlocked = true; };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, true);

    // capture phase: chrome.js stops propagation on its buttons
    const ui = e => e.target.closest && e.target.closest('button');
    document.addEventListener('pointerover', e => {
      const el = ui(e);
      if (el && e.pointerType === 'mouse' && !el.contains(e.relatedTarget) && !el.disabled) Sfx.play('uiHover');
    }, true);
    document.addEventListener('click', e => { if (ui(e)) Sfx.play('uiClick'); }, true);
  },

  copy(file) {
    const a = new Audio();
    a.preload = 'auto';
    a.src = encodeURI(CONFIG.SFX.DIR + file);
    (Sfx.pool[file] = Sfx.pool[file] || []).push(a);
    return a;
  },

  // A copy that is not playing; all busy: a new one while the pool has room, else the oldest from the top
  free(file) {
    const list = Sfx.pool[file] || [];
    return list.find(a => a.paused || a.ended) || (list.length < CONFIG.SFX.POOL ? Sfx.copy(file) : list[0]);
  },

  audible: () => Sfx.unlocked && Chrome.sound !== 'off' && !document.hidden,

  play(name) {
    const S = CONFIG.SFX, s = S.SOUNDS[name];
    if (!s || !Sfx.audible()) return;
    const now = performance.now(), prev = Sfx.last[name];
    if (prev && s.gap && now - prev.at < s.gap * 1000) return;
    const choices = s.files.length > 1 && prev ? s.files.filter(f => f !== prev.file) : s.files;
    const file = choices[Math.random() * choices.length | 0];
    Sfx.last[name] = { file, at: now };
    const a = Sfx.free(file);
    a.volume = Util.clamp(S.VOLUME * (s.vol == null ? 1 : s.vol), 0, 1);
    a.currentTime = 0;
    const p = a.play(); if (p && p.catch) p.catch(() => {});
  },
};
