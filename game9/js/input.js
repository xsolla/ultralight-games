// ============================================================================
// input.js — steering and boost from the mouse, the keyboard and touch, reduced to three values the game
// reads: Input.nx, Input.ny (where to fly, -1..1 across the view, y up) and Input.boost.
//
//   Mouse     the pointer position IS the target: the glider flies to where the pointer is.
//             Hold the left button to boost.
//   Keyboard  arrows or WASD move the target, Space or Shift boosts, P or Esc pauses,
//             Enter starts a run from the title screen or the results.
//   Touch     dragging moves the target relative to where the finger went down (so the finger does not
//             have to cover the glider); a second finger, or the BOOST button, boosts.
//   Tilt      (an option, tilt.js) turning and tipping the device moves the target; dragging is off and
//             a finger anywhere on the screen boosts.
//
//   Input.init()
//   Input.center()      forget keyboard / touch offsets at the start of a run
//   Input.update(dt)
// ============================================================================

const Input = {
  nx: 0, ny: 0, boost: false,
  touch: false,                    // a touch has been seen: show the BOOST button and touch hints
  keys: {},
  mouseBoost: false, btnBoost: false,
  steerId: null, lastX: 0, lastY: 0, touches: new Set(),

  STEER: { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1] },

  init() {
    const wrap = Stage.wrap, btn = document.getElementById('boost-btn');

    wrap.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') {
        if (e.pointerId !== Input.steerId || Tilt.active()) return;
        const r = wrap.getBoundingClientRect(), G = CONFIG.FLIGHT.TOUCH_GAIN;
        Input.nx = Util.clamp(Input.nx + (e.clientX - Input.lastX) / (r.width / 2) * G, -1, 1);
        Input.ny = Util.clamp(Input.ny - (e.clientY - Input.lastY) / (r.height / 2) * G, -1, 1);
        Input.lastX = e.clientX; Input.lastY = e.clientY;
      } else Input.point(e);
    });

    wrap.addEventListener('pointerdown', e => {
      const onButton = e.target.closest('button');
      if (e.pointerType === 'touch') {
        if (!Input.touch) { Input.touch = true; btn.hidden = false; Title.refresh(); }
        if (onButton) return;
        Input.touches.add(e.pointerId);
        if (Input.steerId === null) { Input.steerId = e.pointerId; Input.lastX = e.clientX; Input.lastY = e.clientY; }
      } else {
        Input.point(e);
        if (e.button === 0 && !onButton) Input.mouseBoost = true;
      }
    });

    const up = e => {
      if (e.pointerType === 'touch') {
        Input.touches.delete(e.pointerId);
        if (e.pointerId === Input.steerId) Input.steerId = null;
      } else if (e.button === 0 || e.type !== 'pointerup') Input.mouseBoost = false;
    };
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, up);
    wrap.addEventListener('contextmenu', e => e.preventDefault());

    btn.addEventListener('pointerdown', e => { Input.btnBoost = true; btn.setPointerCapture(e.pointerId); e.preventDefault(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, () => { Input.btnBoost = false; });

    addEventListener('keydown', e => {
      if (e.repeat) return;
      Input.keys[e.code] = true;
      const S = Game.state;
      if (e.code === 'KeyP' || e.code === 'Escape') { if (S.mode === 'play') Game.pause(!S.paused); }
      else if (e.code === 'Enter') {
        if (S.mode === 'title' && Title.shown()) Game.start(Title.level);
        else if (S.mode === 'over') Game.start(S.level);
        else if (S.paused) Game.pause(false);
      }
      if (Input.STEER[e.code] || e.code === 'Space') e.preventDefault();          // no page scrolling in an iframe
    });
    addEventListener('keyup', e => { Input.keys[e.code] = false; });
    addEventListener('blur', () => { Input.keys = {}; Input.mouseBoost = Input.btnBoost = false; Input.touches.clear(); Input.steerId = null; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) Game.pause(true); });
  },

  // Pointer position inside the game -> -1..1
  point(e) {
    const r = Stage.wrap.getBoundingClientRect();
    Input.nx = Util.clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1);
    Input.ny = Util.clamp(1 - (e.clientY - r.top) / r.height * 2, -1, 1);
  },

  center() {
    if (Input.touch) { Input.nx = 0; Input.ny = 0; }
    Tilt.recenter();
  },

  update(dt) {
    const tilt = Tilt.active();
    if (Tilt.live) Tilt.update(dt);
    if (tilt) { Input.nx = Tilt.nx; Input.ny = Tilt.ny; }
    else {
      const rate = CONFIG.FLIGHT.KEY_RATE * dt;
      for (const code in Input.STEER) {
        if (!Input.keys[code]) continue;
        Input.nx = Util.clamp(Input.nx + Input.STEER[code][0] * rate, -1, 1);
        Input.ny = Util.clamp(Input.ny + Input.STEER[code][1] * rate, -1, 1);
      }
    }
    // with tilt steering no finger is needed to steer, so any finger on the screen boosts
    Input.boost = Input.mouseBoost || Input.btnBoost || Input.touches.size > (tilt ? 0 : 1) || !!Input.keys.Space || !!Input.keys.ShiftLeft || !!Input.keys.ShiftRight;
  },
};
