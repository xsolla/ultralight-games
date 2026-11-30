// ============================================================================
// camera.js — the rig that carries the three.js camera.
//
// Chase view (a run): the camera sits BACK metres behind the glider and follows only part of its motion.
// The share is chosen so that when the glider reaches the edge of the flight window it is also near the
// edge of the screen, at any window shape: the glider ends up under the pointer, which is the whole
// control scheme. The view rolls a little with the glider's bank and with the canyon's curvature, widens
// while boosting and shakes on impact.
//
// Title view: a slow drift off to one side, looking past the glider down the canyon.
//
//   Rig.init() / snap()
//   Rig.update(dt, t, boostK, title)
// ============================================================================

const Rig = {
  x: 0, y: 18, roll: 0, fov: 58, side: 0,

  init() { Rig.fov = Stage.baseFov; Rig.snap(); },

  // Where the chase camera wants to be for the current glider position
  target(out) {
    const C = CONFIG.CAMERA, F = CONFIG.FLIGHT;
    const vHalf = Math.tan(Stage.baseFov * Util.RAD / 2) * C.BACK, hHalf = vHalf * Stage.camera.aspect;
    const yMid = (F.Y_MIN + F.Y_MAX) / 2, yHalf = (F.Y_MAX - F.Y_MIN) / 2;
    const fx = 1 - Math.min(0.95, hHalf * C.SCREEN_X / F.X_RANGE), fy = 1 - Math.min(0.95, vHalf * C.SCREEN_Y / yHalf);
    out.x = Glider.x * fx;
    out.y = yMid + (Glider.y - yMid) * fy + C.DROP + Math.tan(C.PITCH) * C.BACK;
    return out;
  },

  snap() {
    const t = Rig.target({ x: 0, y: 0 });
    Rig.x = t.x; Rig.y = t.y; Rig.roll = 0; Rig.side = 0;
  },

  update(dt, t, boostK, title) {
    const C = CONFIG.CAMERA, cam = Stage.camera, T = C.TITLE;

    const fov = Stage.baseFov + C.BOOST_FOV * boostK;
    Rig.fov = Util.damp(Rig.fov, fov, C.FOV_RATE, dt);
    if (Math.abs(Rig.fov - cam.fov) > 0.01) Stage.setFov(Rig.fov);

    const sh = Fx.shake, sx = sh * Math.sin(t * C.SHAKE_FREQ) * 0.6, sy = sh * Math.sin(t * C.SHAKE_FREQ * 1.31 + 1.7) * 0.6;
    Rig.side = Util.damp(Rig.side, title ? 1 : 0, T.LAG, dt);
    const k = Rig.side;

    const want = Rig.target(Rig._t || (Rig._t = { x: 0, y: 0 }));
    Rig.x = Util.damp(Rig.x, want.x, C.LAG, dt);
    Rig.y = Util.damp(Rig.y, want.y, C.LAG, dt);
    const roll = -Glider.roll * C.ROLL - Bend.curvature * C.TURN_ROLL;
    Rig.roll = Util.damp(Rig.roll, roll, C.ROLL_RATE, dt);

    // chase pose, blended toward the title drift by k
    const sway = Math.sin(t * T.SWAY);
    const px = Util.lerp(Rig.x, Glider.x + T.SIDE * (0.85 + 0.15 * sway), k);         // always off to one side: the glider sits left of the title
    const py = Util.lerp(Rig.y, Glider.y + T.UP + Math.sin(t * T.SWAY * 1.7) * 1.2, k);
    const pz = Util.lerp(C.BACK, T.BACK, k);
    cam.position.set(px + sx, py + sy, pz);

    const yaw = k * Math.atan2(px - Glider.x, pz + T.LOOK_AHEAD);
    const pitch = Util.lerp(C.PITCH, Math.atan2(py - Glider.y - 0.5, pz + T.LOOK_AHEAD), k);
    cam.rotation.set(-pitch, yaw, Rig.roll * (1 - k * 0.6) + sh * 0.012 * Math.sin(t * 23));
  },
};
