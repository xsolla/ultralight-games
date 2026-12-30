/* Rogue Dice Caves — camera flight through a passage into the next cave
 * (GDD 4.1). The camera flies into the tunnel, the view switches to the next
 * cave inside the dark part of the tunnel, and the camera flies out of that
 * cave's back passage to its standing spot, facing the direction of travel.
 * First visits take about 1.2 s, returns about 0.5 s. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smoothstep(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function yawOf(d) { return Math.atan2(-d.x, -d.z); }

  // Camera path from the standing spot into the tunnel of one slot.
  function outPath(shape, slotIndex) {
    const s = shape.slots[slotIndex];
    const cam = new THREE.Vector3(shape.cam.x, shape.cam.y, shape.cam.z);
    const ty = shape.tunnel.y + 0.05;
    const mouth = new THREE.Vector3(s.mouth.x, ty, s.mouth.z);
    const pts = [cam];
    if (slotIndex === 2) pts.push(new THREE.Vector3(cam.x, cam.y, cam.z + 0.5));
    else pts.push(cam.clone().lerp(mouth, 0.4).setY((cam.y + ty) / 2));
    pts.push(mouth);
    // Follow the tunnel for about 4.5 m past the mouth.
    let travelled = 0, prev = mouth.clone();
    const fp = s.fullPath;
    let started = false;
    for (let i = 0; i < fp.length && travelled < 4.5; i++) {
      const p = new THREE.Vector3(fp[i].x, ty, fp[i].z);
      if (!started) {
        // Skip path points that are still inside the chamber (behind the mouth).
        const toP = p.clone().sub(mouth), dir = new THREE.Vector3(s.mouthDir.x, 0, s.mouthDir.z);
        if (toP.dot(dir) < 0.4) continue;
        started = true;
      }
      const seg = p.distanceTo(prev);
      if (seg < 0.05) continue;
      if (travelled + seg > 4.5) { p.copy(prev.clone().lerp(p, (4.5 - travelled) / seg)); travelled = 4.5; }
      else travelled += seg;
      pts.push(p); prev = p;
    }
    return new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  }

  class Flight {
    constructor(caveRenderer, fadeEl) {
      this.r = caveRenderer;
      this.fade = fadeEl;
      this.active = null;
    }

    get busy() { return !!this.active; }

    /**
     * @param {object} o { slot, revisit, toView, onSwap(view), onDone(), short }
     * short: stop this many metres before the standing spot (someone is in the cave).
     */
    start(o) {
      const shape = this.r.view.shape;
      const total = o.revisit ? 0.5 : 1.2;
      // Leave from where the camera is, which may be behind the usual spot.
      const curve = outPath(shape, o.slot), pose = this.r.pose;
      curve.points[0].set(pose.x, pose.y, pose.z);
      if (o.slot === 2 && pose.z > shape.cam.z + 0.3) curve.points.splice(1, 1);
      this.active = {
        o, phase: 0, t: 0, half: total / 2,
        curve,
        turn: o.slot === 2 && Math.abs(wrap(Math.PI - this.r.pose.yaw)) > 1.0,
        yaw0: this.r.pose.yaw,
        pitch0: this.r.pose.pitch,
      };
      this.r.idle = false;
    }

    update(dt) {
      const a = this.active;
      if (!a) return;
      a.t += dt;
      const s = clamp(a.t / a.half, 0, 1);
      const pose = this.r.pose;

      if (a.phase === 0) {
        // Out: accelerate into the tunnel. When going back, turn around first.
        let u = a.turn ? clamp((s - 0.38) / 0.62, 0, 1) : s;
        u = u * u * (1.6 - 0.6 * u);
        const p = a.curve.getPointAt(u);
        const ahead = a.curve.getPointAt(Math.min(1, u + 0.08));
        const d = ahead.clone().sub(p);
        if (d.lengthSq() < 1e-6) d.set(0, 0, a.turn ? 1 : -1);
        let target = yawOf(d);
        let diff = wrap(target - a.yaw0);
        if (a.turn && Math.abs(diff) > 2.4) diff = Math.abs(diff);   // always turn the same way
        const b = a.turn ? smoothstep(0, 0.42, s) : smoothstep(0, 0.35, s);
        pose.x = p.x; pose.y = p.y; pose.z = p.z;
        pose.yaw = a.yaw0 + diff * b;
        pose.pitch = a.pitch0 * (1 - b) + clamp(Math.asin(clamp(d.y / (d.length() || 1), -1, 1)), -0.25, 0.25) * b;
        if (this.fade) this.fade.style.opacity = smoothstep(0.6, 1.0, s).toFixed(3);
        if (s >= 1) {
          a.o.onSwap(a.o.toView);
          // In: the same path shape in the new cave, reversed, through its back slot.
          const back = outPath(this.r.view.shape, 2);
          const pts = back.points.slice().reverse();
          if (a.o.short) { const c = this.r.view.shape.cam; pts.splice(-2, 2, new THREE.Vector3(c.x, c.y, c.z + a.o.short)); }
          a.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
          a.phase = 1; a.t = 0;
        }
      } else {
        const u = 1 - (1 - s) * (1 - s) * (1 - 0.2 * s);
        const p = a.curve.getPointAt(clamp(u, 0, 1));
        const ahead = a.curve.getPointAt(Math.min(1, u + 0.08));
        const d = ahead.clone().sub(p);
        const b = smoothstep(0.55, 1.0, s);
        const yawT = d.lengthSq() > 1e-6 ? yawOf(d) : 0;
        pose.x = p.x; pose.y = p.y; pose.z = p.z;
        pose.yaw = yawT * (1 - b);
        const pitchT = d.lengthSq() > 1e-6 ? clamp(Math.asin(clamp(d.y / d.length(), -1, 1)), -0.25, 0.25) : 0;
        pose.pitch = pitchT * (1 - b) + RDC.CaveRenderer.BASE_PITCH * b;
        if (this.fade) this.fade.style.opacity = (1 - smoothstep(0.0, 0.45, s)).toFixed(3);
        if (s >= 1) {
          this.r.resetPose();
          pose.z += a.o.short || 0;
          this.r.idle = true;
          if (this.fade) this.fade.style.opacity = '0';
          const done = a.o.onDone;
          this.active = null;
          if (done) done();
        }
      }
    }
  }

  RDC.Flight = Flight;
  RDC.Flight.outPath = outPath;
})(typeof window !== 'undefined' ? window : globalThis);
