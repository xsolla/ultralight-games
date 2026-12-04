// ============================================================================
// chrome.js — what every game of the portal shares: the Xsolla wordmark (title screen only) and the
// column of icon buttons in the top right corner: sound, exit, fullscreen. The values are copied from
// ../branding.md and ../buttons.md (a copy, not an import: games deploy as standalone folders, and those
// two files are what keeps the copies identical).
//
// All SVG is injected from JS; index.html holds no <svg> (the mini-app validator treats <svg> next to
// <script> as XSS).
//
//   Sound: three states on -> musicoff -> off -> on (music and effects / effects only / silence). One
//          setting for the title screen and the HUD, remembered in localStorage (CONFIG.SOUND_KEY).
//          The synthesiser (synth.js) sounds in "on" and "musicoff" alike: the game has no music yet.
//   Exit:  in a run only; back to the title screen (Game.stop). Hidden on the title screen, and fullscreen
//          moves up into its slot (the column is a flex box, so the gap closes by itself).
//   Fullscreen: toggles <html>; the state is read live from document.fullscreenElement, so Esc and F11
//          keep the glyph in sync.
//   Help "?": this game's own fourth button, under fullscreen (not in ../buttons.md; ../game8 has one too).
//          It appears in a run once the hint has stopped showing by itself and toggles it (hud.js).
//
// Deviation from the spec: the sizes are in --u units so the buttons scale with the game (the spec's
// 30 px at a 640-high portrait layout is 56 design px at this game's 1280, floored at 28 px), and in a
// run the column gets a dark backing because a lit cave is bright behind it (css: #chrome.on-scene). The
// glyphs are as specified.
// ============================================================================

const Chrome = {
  LOGO_FILL: '#80EAFF',
  LOGO_PATHS: [
    // 1 (the O) and 5 (the A) have holes; all five are filled evenodd
    'M73.6664 4.53827C84.0077 4.53827 92.1272 12.6598 92.1272 22.9991C92.1272 33.3383 84.0077 41.4599 73.6664 41.4599C63.3271 41.4599 55.2078 33.3383 55.2078 22.9991C55.2078 12.6598 63.3272 4.53829 73.6664 4.53827ZM73.6664 11.6001C67.4629 11.6001 62.7728 16.4937 62.7728 22.9991C62.7728 29.5065 67.4629 34.398 73.6664 34.398C79.872 34.398 84.5622 29.5065 84.5622 22.9991C84.5622 16.4937 79.872 11.6001 73.6664 11.6001Z',
    'M18.0542 16.6417L26.3277 5.34541H35.0034L22.2521 22.2765L36.0119 40.6531H26.884L17.7546 28.3332L8.725 40.6531H0.00012207L13.5575 22.6895L0.605567 5.34541H9.68396L18.0542 16.6417Z',
    'M42.9917 15.4836L49.9509 24.2107C51.4643 26.1266 52.1706 27.9419 52.1706 29.9091C52.1706 31.8763 51.4643 33.6917 49.9509 35.6097L45.9669 40.6531H36.9893L45.1088 30.2622L38.1987 21.5865C36.7367 19.7712 36.0304 18.005 36.0304 16.1404C36.0304 14.2225 36.7367 12.4584 38.1987 10.6925L42.7391 5.34541H51.5156L42.9917 15.4836Z',
    'M118.379 40.6531H109.502L90.5358 5.34541H99.4151L118.379 40.6531Z',
    'M116.976 5.34541L131.944 33.2089L146.393 5.34541H151.688L169.997 40.6531H127.065L108.101 5.34541H116.976ZM139.348 34.0962H158.385L148.875 15.1397L139.348 34.0962Z',
  ],

  // Icons: a 30 x 30 viewBox where one unit is one pixel of the spec (../buttons.md, section 3)
  ICONS: {
    on: '<path d="M8.2 13 H11 L14.6 10.2 V19.8 L11 17 H8.2 Z" fill="currentColor"/>' +
        '<path d="M17.965 12.165 A4.4 4.4 0 0 1 17.965 17.835" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
        '<path d="M20.413 10.104 A7.6 7.6 0 0 1 20.413 19.896" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    off: '<path d="M8.2 13 H11 L14.6 10.2 V19.8 L11 17 H8.2 Z" fill="currentColor"/>' +
         '<path d="M16.6 11 L22.2 19 M22.2 11 L16.6 19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    musicoff: '<ellipse cx="11.56" cy="19" rx="2.4" ry="1.76" transform="rotate(-22.918 11.56 19)" fill="currentColor"/>' +
              '<path d="M13.8 19 L13.8 10.2 L17.8 11.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
              '<path d="M7.8 22.2 L22.2 7.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    exit: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' +
          '<path d="M19.282 10.244 A6.4 6.4 0 1 1 10.718 10.244"/><path d="M15 6.6 L15 14.6"/></g>',
    fsEnter: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
             '<path d="M11.96 8.6 H8.6 V11.96"/><path d="M18.04 8.6 H21.4 V11.96"/><path d="M18.04 21.4 H21.4 V18.04"/><path d="M11.96 21.4 H8.6 V18.04"/></g>',
    fsExit: '<g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M8.6 11.96 H11.96 V8.6"/><path d="M21.4 11.96 H18.04 V8.6"/><path d="M21.4 18.04 H18.04 V21.4"/><path d="M8.6 18.04 H11.96 V21.4"/></g>',
    // this game's own fourth button (the glyph is ../game8's): a question mark at the weight of the others
    help: '<path d="M11.6 11.8 A3.4 3.4 0 1 1 16.6 14.8 C15.5 15.4 15 16.1 15 17.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<circle cx="15" cy="21" r="1.15" fill="currentColor"/>',
    // not a button: the microphone of "Play with voice", on the title screen's switch and on the strip
    mic: '<rect x="12.2" y="6.4" width="5.6" height="10.6" rx="2.8" fill="currentColor"/>' +
         '<path d="M9.4 14.2 A5.6 5.6 0 0 0 20.6 14.2 M15 19.8 V23.2 M12 23.2 H18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  },
  SOUND_NEXT: { on: 'musicoff', musicoff: 'off', off: 'on' },
  SOUND_LABEL: { on: 'Sound: music and effects', musicoff: 'Sound: effects only', off: 'Sound off' },

  sound: 'on',
  btn: {},           // sound, exit, fullscreen, help

  init() {
    try { const s = localStorage.getItem(CONFIG.SOUND_KEY); if (Chrome.SOUND_NEXT[s]) Chrome.sound = s; } catch (e) { /* no storage: the default */ }

    const logo = document.getElementById('title-logo');
    if (logo) logo.innerHTML = `<svg viewBox="0 4.53857 169.997 36.9211" fill="none" aria-label="Xsolla" role="img">` +
      Chrome.LOGO_PATHS.map(d => `<path fill-rule="evenodd" clip-rule="evenodd" d="${d}" fill="${Chrome.LOGO_FILL}"/>`).join('') + '</svg>';

    const col = document.getElementById('chrome');
    for (const [name, action] of [['sound', Chrome.cycleSound], ['exit', () => Game.stop()], ['fullscreen', Chrome.toggleFullscreen], ['help', () => Hud.toggleHint()]]) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chrome-btn';
      b.addEventListener('click', e => { action(); b.blur(); e.stopPropagation(); });
      col.appendChild(b);
      Chrome.btn[name] = b;
    }
    Chrome.btn.exit.innerHTML = Chrome.svg(Chrome.ICONS.exit);          // never changes: drawn once
    Chrome.label(Chrome.btn.exit, 'Exit to menu');
    Chrome.btn.help.innerHTML = Chrome.svg(Chrome.ICONS.help);
    Chrome.label(Chrome.btn.help, 'Show or hide the hint');
    Chrome.btn.help.hidden = true;
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, Chrome.drawFullscreen);
    Chrome.drawSound(); Chrome.drawFullscreen();
    Chrome.setScreen('title');
  },

  label(b, text) { b.title = text; b.setAttribute('aria-label', text); },
  svg: inner => `<svg viewBox="0 0 30 30" aria-hidden="true">${inner}</svg>`,

  // Exit exists only in a run (there is nothing to exit to from the title screen)
  setScreen(screen) {
    Chrome.btn.exit.hidden = screen !== 'game';
    if (screen !== 'game') Chrome.btn.help.hidden = true;        // in a run hud.js decides (Chrome.setHelp)
    document.getElementById('chrome').classList.toggle('on-scene', screen === 'game');
  },

  // The ? button: there once the hint has stopped showing by itself; lit while the player has the hint up
  setHelp(visible, active) {
    Chrome.btn.help.hidden = !visible;
    Chrome.btn.help.classList.toggle('active', active);
  },

  cycleSound() {
    Chrome.sound = Chrome.SOUND_NEXT[Chrome.sound];
    try { localStorage.setItem(CONFIG.SOUND_KEY, Chrome.sound); } catch (e) { /* not remembered, still works */ }
    Chrome.drawSound();
    Synth.sync();                                        // silent in "off"
  },

  drawSound() {
    const b = Chrome.btn.sound;
    b.innerHTML = Chrome.svg(Chrome.ICONS[Chrome.sound]);
    b.classList.toggle('bright', Chrome.sound === 'on');           // the bright glyph marks "on" only
    Chrome.label(b, Chrome.SOUND_LABEL[Chrome.sound]);
  },

  isFullscreen: () => !!(document.fullscreenElement || document.webkitFullscreenElement),

  toggleFullscreen() {
    if (Chrome.isFullscreen()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { const p = exit.call(document); if (p && p.catch) p.catch(() => {}); }
      return;
    }
    const el = document.documentElement, req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) { const p = req.call(el); if (p && p.catch) p.catch(() => {}); }     // silently fails in an iframe without allow="fullscreen"
  },

  drawFullscreen() {
    const b = Chrome.btn.fullscreen, on = Chrome.isFullscreen();
    b.innerHTML = Chrome.svg(on ? Chrome.ICONS.fsExit : Chrome.ICONS.fsEnter);
    Chrome.label(b, on ? 'Exit fullscreen' : 'Fullscreen');
  },
};
