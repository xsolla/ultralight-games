// ============================================================================
// bend.js — the canyon's turns, as a purely visual layer.
//
// The rules live in a straight canyon: x across, s along (s grows ahead). What the player sees is that
// canyon sheared sideways by a curve c(s), three sine waves with random phases per run:
//
//     x_screen = x + c(s) - c(dist) - (s - dist) * c'(dist)
//
// i.e. the curve minus its tangent at the glider, so right at the glider the canyon is straight and
// centred, and it winds away in the distance. The landscape shaders evaluate the same formula in the
// vertex shader (GLSL.BEND); Bend.x / Bend.dx are its JS twin for objects placed from JS (rings).
//
// c'(dist) is the canyon's heading. The sky, the sun and the lighting swing with it (Bend.heading), and
// its rate of change is the curvature that leans the glider and rolls the camera (Bend.curvature).
// Turn it all off with CONFIG.BEND.AMP = [0, 0, 0].
//
//   Bend.reset(rand)      new phases
//   Bend.update(dist)     once per frame, before anything is placed
//   Bend.x(sRel)          sideways shear at sRel metres ahead of the glider
//   Bend.dx(sRel)         its slope there (for yawing objects along the canyon)
// ============================================================================

const Bend = {
  A: [0, 0, 0], K: [0, 0, 0], PHI: [0, 0, 0],
  P: [0, 0, 0], sinP: [0, 0, 0], cosP: [0, 0, 0],
  heading: 0, curvature: 0,

  reset(rand) {
    const B = CONFIG.BEND;
    for (let i = 0; i < 3; i++) {
      Bend.A[i] = B.AMP[i];
      Bend.K[i] = Util.TAU / B.LEN[i];
      Bend.PHI[i] = rand() * Util.TAU;
    }
    Bend.update(0);
  },

  update(dist) {
    let slope = 0, curv = 0;
    for (let i = 0; i < 3; i++) {
      const p = (dist * Bend.K[i] + Bend.PHI[i]) % Util.TAU;     // wrapped in double precision for the shader
      Bend.P[i] = p; Bend.sinP[i] = Math.sin(p); Bend.cosP[i] = Math.cos(p);
      slope += Bend.A[i] * Bend.K[i] * Bend.cosP[i];
      curv -= Bend.A[i] * Bend.K[i] * Bend.K[i] * Bend.sinP[i];
    }
    Bend.heading = Math.atan(slope);
    Bend.curvature = curv;
    const U = GLSL.U;
    U.uBendA.value.set(Bend.A[0], Bend.A[1], Bend.A[2]);
    U.uBendK.value.set(Bend.K[0], Bend.K[1], Bend.K[2]);
    U.uBendP.value.set(Bend.P[0], Bend.P[1], Bend.P[2]);
  },

  x(s) {
    let v = 0;
    for (let i = 0; i < 3; i++) v += Bend.A[i] * (Math.sin(Bend.K[i] * s + Bend.P[i]) - Bend.sinP[i] - Bend.K[i] * s * Bend.cosP[i]);
    return v;
  },

  dx(s) {
    let v = 0;
    for (let i = 0; i < 3; i++) v += Bend.A[i] * Bend.K[i] * (Math.cos(Bend.K[i] * s + Bend.P[i]) - Bend.cosP[i]);
    return v;
  },
};
