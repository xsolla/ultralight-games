// ============================================================================
// sfx.js — the sounds of the interface: the hover and the click of every button. They are the same two
// files the sibling games use, so the portal's games answer a press alike.
//
// These are files, so they are played the siblings' way: plain <audio>, no fetch and no Web Audio (every
// other sound of this game is synthesised: synth.js). So that a sound can overlap itself, each file has up
// to SFX.POOL copies: the first is made at once (preload), the rest on demand.
//
// It sounds while the sound button is not "off" (chrome.js), the page is visible and the player has
// already pressed something. Buttons are caught here by delegation from document, so a new button needs
// nothing added.
//
//   Sfx.init()        preload, first press, button sounds
//   Sfx.play(name)    play CONFIG.SFX.SOUNDS[name]
// ============================================================================

const Sfx = {
  pool: {},          // file name -> [Audio, ...]
  last: {},          // sound name -> when it last played (performance.now, ms)
  unlocked: false,

  init() {
    for (const s of Object.values(CONFIG.SFX.SOUNDS)) Sfx.copy(s.file);
    const unlock = () => { Sfx.unlocked = true; };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, true);

    // capture phase: chrome.js stops propagation on its buttons
    const button = e => e.target.closest && e.target.closest('button');
    document.addEventListener('pointerover', e => {
      const el = button(e);
      if (el && e.pointerType === 'mouse' && !el.contains(e.relatedTarget) && !el.disabled) Sfx.play('uiHover');
    }, true);
    document.addEventListener('click', e => { if (button(e)) Sfx.play('uiClick'); }, true);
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
    const list = Sfx.pool[file];
    return list.find(a => a.paused || a.ended) || (list.length < CONFIG.SFX.POOL ? Sfx.copy(file) : list[0]);
  },

  audible: () => Sfx.unlocked && Chrome.sound !== 'off' && !document.hidden,

  play(name) {
    const S = CONFIG.SFX, s = S.SOUNDS[name], now = performance.now();
    if (!s || !Sfx.audible()) return;
    if (s.gap && now - (Sfx.last[name] || -1e9) < s.gap * 1000) return;
    Sfx.last[name] = now;
    const a = Sfx.free(s.file);
    a.volume = Util.clamp(S.VOLUME * s.vol, 0, 1);
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) p.catch(() => {});
  },
};
