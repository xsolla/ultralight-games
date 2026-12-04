// ============================================================================
// input.js — what the player does, reduced to the values the game reads.
//
//   The scale   press the strip and slide: Input.down, and Input.u, the place along it (0 left .. 1 right).
//               The press is captured, so the finger may wander off the strip; only its x counts.
//               Played with the voice (mic.js) the strip takes no presses (css: #scale.voice): they pass
//               through to the cave, and game.js reads the microphone in place of down and u.
//   The cave    a press anywhere on the scene plays the cave's melody (Game.tapCave).
//   Mouse       its position over the game leans the camera a little (Input.px, py: -1..1).
//   Keyboard    Enter starts a run from the title screen, and another one from the end-of-run card.
//
//   Input.init()
// ============================================================================

const Input = {
  down: false, u: 0,
  id: null,          // the pointer holding the scale
  px: 0, py: 0,

  init() {
    const wrap = Stage.wrap, track = document.getElementById('scale-track');

    const place = e => { const r = track.getBoundingClientRect(); Input.u = Util.clamp((e.clientX - r.left) / r.width, 0, 1); };
    track.addEventListener('pointerdown', e => {
      if (Input.id !== null) return;                 // one finger sings; others are ignored
      Input.id = e.pointerId; Input.down = true;
      place(e);
      track.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    track.addEventListener('pointermove', e => { if (e.pointerId === Input.id) place(e); });
    const release = e => { if (e.pointerId === Input.id) { Input.id = null; Input.down = false; } };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) track.addEventListener(ev, release);

    Stage.view.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button === 0) Game.tapCave(); });

    wrap.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || Input.down) return;       // the camera holds still while the player sings
      const r = wrap.getBoundingClientRect();
      Input.px = Util.clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1);
      Input.py = Util.clamp(1 - (e.clientY - r.top) / r.height * 2, -1, 1);
    });
    wrap.addEventListener('pointerleave', () => { Input.px = 0; Input.py = 0; });
    wrap.addEventListener('contextmenu', e => e.preventDefault());

    addEventListener('keydown', e => {
      if (e.repeat) return;
      if (e.code !== 'Enter') return;
      if (Game.state.mode === 'title' && Title.shown()) Game.start(Title.level);
      else if (Hud.overShown()) Game.start(Game.state.level);
    });
    addEventListener('blur', () => { Input.id = null; Input.down = false; });
  },
};
