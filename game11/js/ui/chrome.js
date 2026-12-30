/* Rogue Dice Caves — shared HUD chrome from branding.md (DOM flavour).
 * Markup is injected from JS so the HTML stays <svg>-free (branding.md §5).
 * Stage 1 uses only the fullscreen button; sound and exit come with the game. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});

  const SVG_OPEN = '<svg viewBox="0 0 30 30" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  const FS_ENTER = SVG_OPEN +
    '<path d="M11.96 8.6 H8.6 V11.96"/><path d="M18.04 8.6 H21.4 V11.96"/>' +
    '<path d="M18.04 21.4 H21.4 V18.04"/><path d="M11.96 21.4 H8.6 V18.04"/></svg>';
  const FS_EXIT = SVG_OPEN +
    '<path d="M8.6 11.96 H11.96 V8.6"/><path d="M21.4 11.96 H18.04 V8.6"/>' +
    '<path d="M21.4 18.04 H18.04 V21.4"/><path d="M8.6 18.04 H11.96 V21.4"/></svg>';

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function toggleFullscreen() {
    if (isFullscreen()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) { const p = exit.call(document); if (p && p.catch) p.catch(() => {}); }
      return;
    }
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    // Rejects when the embedding page withholds allow="fullscreen".
    if (req) { const p = req.call(el); if (p && p.catch) p.catch(() => {}); }
  }

  // Creates the fullscreen button inside `parent`. onChange runs after every
  // fullscreen change (twice: now and after layout settles).
  function fullscreenButton(parent, onChange) {
    const b = document.createElement('button');
    b.className = 'hud-btn';
    b.type = 'button';
    b.setAttribute('aria-label', 'Fullscreen');
    const sync = () => { b.innerHTML = isFullscreen() ? FS_EXIT : FS_ENTER; };
    sync();
    b.addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
    const changed = () => {
      sync();
      if (onChange) { onChange(); requestAnimationFrame(onChange); }
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('webkitfullscreenchange', changed);
    parent.appendChild(b);
    return b;
  }

  // The power symbol; shown only in the game, never on the title screen.
  function exitButton(parent, onExit) {
    const b = document.createElement('button');
    b.className = 'hud-btn';
    b.type = 'button';
    b.setAttribute('aria-label', 'Exit');
    b.innerHTML = SVG_OPEN + '<path d="M19.282 10.244 A6.4 6.4 0 1 1 10.718 10.244"/><path d="M15 6.6 L15 14.6"/></svg>';
    b.addEventListener('click', (e) => { e.stopPropagation(); onExit(); });
    parent.appendChild(b);
    return b;
  }

  // The speaker. All of these buttons show the same state; onToggle(on) stores it.
  const SPEAKER = SVG_OPEN.replace('1.8', '1.6') + '<path fill="currentColor" d="M8.2 13H11L14.6 10.2V19.8L11 17H8.2Z"/>';
  const speakers = [];
  function soundButton(parent, onToggle) {
    const b = document.createElement('button');
    b.className = 'hud-btn sound';
    b.type = 'button';
    b.setAttribute('aria-label', 'Sound');
    b.addEventListener('click', (e) => { e.stopPropagation(); onToggle(!RDC.Sfx.on); });
    speakers.push(b);
    parent.appendChild(b);
    syncSound();
    return b;
  }
  function syncSound() {
    const on = RDC.Sfx.on;
    for (const b of speakers) {
      b.innerHTML = SPEAKER + (on ? '<path d="M17.97 12.17A4.4 4.4 0 0 1 17.97 17.83M20.41 10.1A7.6 7.6 0 0 1 20.41 19.9"/>' : '<path d="M16.6 11L22.2 19M22.2 11L16.6 19"/>') + '</svg>';
      b.setAttribute('aria-pressed', on);
    }
  }

  RDC.Chrome = { fullscreenButton, exitButton, soundButton, syncSound, isFullscreen, toggleFullscreen };
})(typeof window !== 'undefined' ? window : globalThis);
