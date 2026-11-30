// ============================================================================
// sky.js — the sky dome. One box drawn from the inside at the far plane; all the work is in the fragment
// shader (GLSL.sky): gradient, sun or moon, clouds, stars and the aurora. Colours and amounts come from the
// shared uniforms that theme.js cross-fades, so the mesh itself never changes.
// ============================================================================

const Sky = {
  mesh: null,

  init() {
    Sky.mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), GLSL.sky());
    Sky.mesh.frustumCulled = false;
    Sky.mesh.renderOrder = 10;                   // after the opaque landscape: hidden pixels are skipped
    Stage.scene.add(Sky.mesh);
  },
};
