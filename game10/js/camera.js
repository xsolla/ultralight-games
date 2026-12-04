// ============================================================================
// camera.js — the rig that carries the three.js camera.
//
// At rest it stands in the cave's entrance (CONFIG.CAMERA.POS, LOOK), drifts a little so the cave has
// depth, and leans with the mouse. The crystals are placed for the rest pose (crystals.js), so the drift
// must stay small.
//
// In the finale the game takes the camera over: it sets Rig.held and moves Rig.pos and Rig.look itself.
// When it lets go, the rig eases back to rest from wherever it was left, so there is no jump.
//
//   Rig.init() / snap()
//   Rig.update(dt, t)
// ============================================================================

const Rig = {
  px: 0, py: 0,      // the mouse lean, eased
  pos: null, look: null,
  held: false,

  init() {
    Rig.pos = new THREE.Vector3(); Rig.look = new THREE.Vector3();
    Rig.snap();
  },

  // At rest, at once
  snap() {
    const C = CONFIG.CAMERA;
    Rig.px = 0; Rig.py = 0; Rig.held = false;
    Rig.pos.set(C.POS[0], C.POS[1], C.POS[2]); Rig.look.set(C.LOOK[0], C.LOOK[1], C.LOOK[2]);
  },

  update(dt, t) {
    const C = CONFIG.CAMERA, cam = Stage.camera, k = 1 - Math.exp(-C.SETTLE * dt);
    if (!Rig.held) {
      Rig.px = Util.damp(Rig.px, Input.px, C.PARALLAX_RATE, dt);
      Rig.py = Util.damp(Rig.py, Input.py, C.PARALLAX_RATE, dt);
      const x = C.POS[0] + Math.sin(t * C.SWAY_RATE[0]) * C.SWAY[0] + Rig.px * C.PARALLAX[0];
      const y = C.POS[1] + Math.sin(t * C.SWAY_RATE[1] + 1.3) * C.SWAY[1] + Rig.py * C.PARALLAX[1];
      Rig.pos.x += (x - Rig.pos.x) * k; Rig.pos.y += (y - Rig.pos.y) * k; Rig.pos.z += (C.POS[2] - Rig.pos.z) * k;
      Rig.look.x += (C.LOOK[0] - Rig.look.x) * k; Rig.look.y += (C.LOOK[1] - Rig.look.y) * k; Rig.look.z += (C.LOOK[2] - Rig.look.z) * k;
    }
    // shake: two sines that never line up, so it reads as a tremor and not as a wobble
    const s = Fx.shake * CONFIG.FX.SHAKE;
    cam.position.set(Rig.pos.x + Math.sin(t * 67) * s, Rig.pos.y + Math.sin(t * 83 + 1.9) * s, Rig.pos.z);
    cam.lookAt(Rig.look);
  },
};
