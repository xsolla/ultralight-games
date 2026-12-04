// ============================================================================
// tween.js — a minimal animation engine. Timed sequences (the crash, the run intro) go through it rather
// than setTimeout, so time advances frame by frame and pauses together with the game.
//
//   await Tween.run(0.4, k => { ... });     // k goes 0..1 through the chosen easing
//   await Tween.wait(0.12);                  // just a pause, seconds
//   Tween.clear();                           // drop everything (a run was abandoned)
//
// Tween.update(dt) is called once per frame from main.js.
// ============================================================================

const Tween = {
  list: [],

  // fn(kEased, kRaw). Returns a Promise resolved when the tween ends (never, if it is cleared first).
  run(duration, fn, ease = Util.easeOut) {
    return new Promise(resolve => Tween.list.push({ t: 0, dur: duration, fn, ease, resolve }));
  },

  wait(seconds) { return Tween.run(seconds, () => {}, Util.linear); },

  clear() { Tween.list.length = 0; },

  update(dt) {
    const list = Tween.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const tw = list[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(tw.ease(k), k);
      if (k >= 1) { const at = list.indexOf(tw); if (at >= 0) list.splice(at, 1); tw.resolve(); }
    }
  },
};
