// ============================================================================
// tilt.js — steering by tilting the device (CONFIG.TILT), an option switched on from the title screen.
//
// The phone is held like a steering wheel: turning it moves the glider sideways (measured from level),
// tipping its top away or toward the player makes it dive or climb (measured from the angle it was held at
// when the run started, or when it was resumed from pause). Input.js copies Tilt.nx / Tilt.ny into its
// target while tilt is active; touch is then free for the boost, anywhere on the screen.
//
// Readings come from 'deviceorientation'. Its angles belong to the device in portrait, so they are turned
// into a gravity vector and rotated into the screen's frame (screen.orientation.angle): that works in either
// landscape and has no jump when the phone is held upright.
//
// Where the switch shows up:
//   - Where the browser wants the player to allow motion access first (iOS Safari, and recent Chromium on
//     desktops too), nothing arrives until it is asked, and only from a tap. The switch is offered on any
//     touch device that can ask (a handheld PC with a gyroscope included); turning it on asks. A saved "on"
//     asks again on the first tap of a later visit (the permission may be forgotten when the page closes).
//     On a touch screen without a sensor the switch shows too, and turning it on finds no readings.
//   - Wherever readings arrive by themselves (Android), the switch appears with the first real one. A
//     desktop without a touch screen that sends none (or only empty ones) never sees the switch.
// Readings reach only secure pages (https or localhost), and a cross-origin iframe needs
// allow="accelerometer; gyroscope".
//
//   Tilt.init()
//   Tilt.toggle()           the title switch
//   Tilt.update(dt)         smoothing (input.js)
//   Tilt.recenter()         the current tip is the new neutral (start of a run, resume)
//   Tilt.active()           on, and readings are arriving
//   Tilt.chosen()           on, and offered on this device
// ============================================================================

const Tilt = {
  supported: false,  // the switch is offered
  on: false,         // the player's choice (remembered)
  ask: false,        // iOS: readings need permission, asked from a tap
  granted: false,
  denied: false,
  pending: false,    // a permission request is open
  live: false,       // a real reading has arrived
  roll: 0, pitch: 0, // degrees in the screen's frame
  zero: 0, needZero: true,
  nx: 0, ny: 0,

  init() {
    try { Tilt.on = localStorage.getItem(CONFIG.TILT.KEY) === 'on'; } catch (e) { /* no storage: off */ }
    if (typeof DeviceOrientationEvent === 'undefined') return;
    Tilt.ask = typeof DeviceOrientationEvent.requestPermission === 'function';
    if (Tilt.ask && navigator.maxTouchPoints > 0) Tilt.supported = true;
    addEventListener('deviceorientation', Tilt.read);
    // a saved "on" on iOS: ask on the first tap (a tap is the only moment Safari allows it)
    const again = e => {
      if (e.target.closest && e.target.closest('#title-tilt')) return;       // the switch handles its own tap
      if (Tilt.on && Tilt.ask && !Tilt.granted && !Tilt.denied) Tilt.request();
    };
    for (const ev of ['click', 'touchend']) addEventListener(ev, again, true);
  },

  chosen: () => Tilt.on && Tilt.supported,
  active: () => Tilt.on && Tilt.live,

  save() { try { localStorage.setItem(CONFIG.TILT.KEY, Tilt.on ? 'on' : 'off'); } catch (e) { /* not remembered, still works */ } },

  // iOS only. Resolves true when readings are allowed. A refusal turns the option off.
  request() {
    if (Tilt.pending) return Promise.resolve(false);
    Tilt.pending = true;
    let p;
    try { p = DeviceOrientationEvent.requestPermission(); } catch (e) { p = Promise.reject(e); }
    return Promise.resolve(p).then(r => {
      Tilt.pending = false;
      Tilt.granted = r === 'granted';
      if (!Tilt.granted) { Tilt.denied = true; Tilt.on = false; Tilt.save(); }
      Title.refresh();
      return Tilt.granted;
    }, () => { Tilt.pending = false; return false; });       // not inside a tap: try again on the next one
  },

  toggle() {
    if (Tilt.on) { Tilt.on = false; Tilt.save(); Title.refresh(); return; }
    Tilt.denied = false;
    if (Tilt.ask && !Tilt.granted) {
      Tilt.request().then(ok => { if (ok) { Tilt.on = true; Tilt.save(); Title.refresh(); } });
      return;
    }
    Tilt.on = true; Tilt.save(); Title.refresh();
  },

  angle() {
    const o = screen.orientation;
    if (o && typeof o.angle === 'number') return o.angle;
    return typeof window.orientation === 'number' ? window.orientation : 0;
  },

  read(e) {
    if (e.beta === null || e.gamma === null || e.beta === undefined || e.gamma === undefined) return;
    if (Tilt.ask) Tilt.granted = true;                       // readings arriving means access was allowed
    if (!Tilt.live) { Tilt.live = true; Tilt.supported = true; Title.refresh(); }

    // "up" in the device's own frame (x right, y to the top edge, z out of the screen), from beta and gamma
    const R = Util.RAD, b = e.beta * R, g = e.gamma * R;
    const ux = -Math.sin(g) * Math.cos(b), uy = Math.sin(b), uz = Math.cos(g) * Math.cos(b);
    // ...turned into the frame of the screen as it is shown
    const a = Tilt.angle() * R, ca = Math.cos(a), sa = Math.sin(a);
    const sx = ux * ca - uy * sa, sy = ux * sa + uy * ca;
    Tilt.roll = Math.asin(Util.clamp(-sx, -1, 1)) / R;        // right edge down: positive
    Tilt.pitch = Math.atan2(sy, uz) / R;                     // 0 flat on a table, 90 upright facing the player
    if (Tilt.needZero) { Tilt.zero = Tilt.pitch; Tilt.needZero = false; }
  },

  recenter() { Tilt.needZero = true; },

  update(dt) {
    const T = CONFIG.TILT;
    const shape = (v, range) => Util.clamp(Math.sign(v) * Math.max(0, Math.abs(v) - T.DEAD) / (range - T.DEAD), -1, 1);
    const tip = ((Tilt.pitch - Tilt.zero + 540) % 360) - 180;
    Tilt.nx = Util.damp(Tilt.nx, shape(Tilt.roll, T.RANGE_X), T.SMOOTH, dt);
    Tilt.ny = Util.damp(Tilt.ny, shape(T.INVERT_Y ? -tip : tip, T.RANGE_Y), T.SMOOTH, dt);
  },
};
