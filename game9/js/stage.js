// ============================================================================
// stage.js — the empty three.js stage: renderer, scene, camera, the two real lights (they only light the
// glider and the pickups; the landscape lights itself in glsl.js) and the resize logic.
//
// Layout: on a landscape screen #wrap is the whole window and the camera simply takes its shape; on a
// portrait screen #wrap is a 4:3 box (css). Narrower than 16:9, the vertical angle of view is widened so
// the horizontal one stays the same and the canyon is never cropped at the sides.
//
// The interface is drawn in --u units: one design pixel of a 1280 x 720 layout, set here on #wrap.
// ============================================================================

const Stage = {
  renderer: null, scene: null, camera: null,
  view: null, wrap: null,
  hemi: null, sun: null,
  w: 1, h: 1, u: 1,
  baseFov: 58,       // vertical angle for the current shape of the view, before the boost kick

  init(view) {
    const C = CONFIG.CAMERA;
    Stage.view = view;
    Stage.wrap = document.getElementById('wrap');

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(0x05070d, 1);
    view.appendChild(renderer.domElement);
    Stage.renderer = renderer;

    Stage.scene = new THREE.Scene();
    Stage.camera = new THREE.PerspectiveCamera(C.FOV, C.BASE_ASPECT, C.NEAR, C.FAR);
    Stage.camera.rotation.order = 'YXZ';

    Stage.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    Stage.sun = new THREE.DirectionalLight(0xffffff, 1);
    Stage.scene.add(Stage.hemi, Stage.sun, Stage.sun.target);

    new ResizeObserver(Stage.resize).observe(Stage.wrap);
    Stage.resize();
  },

  resize() {
    const L = CONFIG.LAYOUT, R = CONFIG.RENDER, C = CONFIG.CAMERA;
    const w = Stage.wrap.clientWidth, h = Stage.wrap.clientHeight;
    if (!w || !h) return;
    Stage.w = w; Stage.h = h;

    Stage.u = Util.clamp(Math.min(w / L.BASE_W, h / L.BASE_H), L.U_MIN, L.U_MAX);
    Stage.wrap.style.setProperty('--u', Stage.u + 'px');

    const dpr = Math.min(window.devicePixelRatio || 1, R.MAX_DPR, Math.sqrt(R.MAX_PIXELS / (w * h)));
    Stage.renderer.setPixelRatio(dpr);
    Stage.renderer.setSize(w, h, false);

    const cam = Stage.camera, aspect = w / h;
    cam.aspect = aspect;
    // keep the horizontal angle of the 16:9 design when the view is narrower
    const half = Math.tan(C.FOV * Util.RAD / 2);
    Stage.baseFov = aspect >= C.BASE_ASPECT ? C.FOV : Math.min(C.FOV_MAX, 2 * Math.atan(half * C.BASE_ASPECT / aspect) / Util.RAD);
    Stage.setFov(Stage.baseFov);
  },

  // Also refreshes the point-sprite scale, which depends on the angle of view and the buffer height
  setFov(fov) {
    const cam = Stage.camera;
    cam.fov = fov;
    cam.updateProjectionMatrix();
    if (GLSL.U) GLSL.U.uPointScale.value = Stage.renderer.domElement.height / (2 * Math.tan(fov * Util.RAD / 2));
  },

  render() { Stage.renderer.render(Stage.scene, Stage.camera); },
};
