// ============================================================================
// ambiance.js — the starfield behind everything. Purely decorative; none of it
// affects game state or is collided against. Copied from game6's Stars, with
// the scroll slowed to a faint drift: game6 flew upward through space, and here
// the camera holds station over a planet.
//
// Three parallax layers. Far layers are dim single-pixel dots; the nearest is
// brighter, larger, and mostly four-armed crosses so it reads as "close"
// without any size cue.
// ============================================================================

// ---- Tunable layers (far to near) ------------------------------------------
// speed is logical px/s; cross is the fraction of the layer drawn as crosses
// rather than dots; twinkle is how much of the alpha is modulated.
const STAR_LAYERS = [
  { count: 80, speed: 0.6, size: 1.0, alpha: 0.30, cross: 0.00, twinkle: 0.25 },
  { count: 44, speed: 1.4, size: 1.6, alpha: 0.55, cross: 0.18, twinkle: 0.40 },
  { count: 20, speed: 3.0, size: 2.4, alpha: 0.95, cross: 0.60, twinkle: 0.55 },
];

const STAR_TWINKLE_RATE = 0.0022;  // radians per ms
const STAR_WARM_CHANCE  = 0.18;    // rest split between cool and neutral white
const STAR_WRAP         = 4;       // logical px past the bottom before a star recycles

// Positions are FRACTIONS of the field (0..1 on each axis), not logical px: the
// field grows in fill mode (CLAUDE.md §5), and fractions keep the sky covering
// it at any size with no reshuffle.
const Stars = {
  list: [],

  init() {
    this.list = [];
    STAR_LAYERS.forEach((layer, li) => {
      for (let i = 0; i < layer.count; i++) {
        this.list.push({
          li,
          x: Math.random(),
          y: Math.random(),
          cross: Math.random() < layer.cross,
          // Size jitter keeps a layer from looking like a printed pattern.
          size: layer.size * (0.75 + Math.random() * 0.5),
          phase: Math.random() * Math.PI * 2,
          tint: Math.random() < STAR_WARM_CHANCE ? COLORS.starWarm
              : Math.random() < 0.35 ? COLORS.starCool
              : COLORS.star,
        });
      }
    });
  },

  update(dt) {
    const sec = dt / 1000;
    const wrap = STAR_WRAP / CANVAS_H;
    for (const s of this.list) {
      s.y += STAR_LAYERS[s.li].speed * sec / CANVAS_H;
      if (s.y > 1 + wrap) {
        // Recycle off the top at a fresh x so the field never visibly repeats.
        s.y -= 1 + 2 * wrap;
        s.x = Math.random();
      }
    }
  },

  draw(ctx, time) {
    for (const s of this.list) {
      const x = s.x * CANVAS_W, y = s.y * CANVAS_H;
      // The planet is opaque, so stars below the horizon would only be overdrawn.
      if (y > LAYOUT.HORIZON + 4) continue;
      const layer = STAR_LAYERS[s.li];
      const tw = 1 - layer.twinkle + layer.twinkle *
        (0.5 + 0.5 * Math.sin(time * STAR_TWINKLE_RATE + s.phase));
      ctx.fillStyle = `rgba(${s.tint}, ${(layer.alpha * tw).toFixed(3)})`;

      if (s.cross) {
        // Four short arms plus a hot centre. Axis-aligned fillRects rather than
        // strokes: no lineWidth rounding, so the arms stay 1px crisp at any
        // backing-store scale.
        const arm = s.size * 1.9;
        const t = Math.max(0.7, s.size * 0.45);   // arm thickness
        ctx.fillRect(x - arm, y - t / 2, arm * 2, t);
        ctx.fillRect(x - t / 2, y - arm, t, arm * 2);
        ctx.fillStyle = `rgba(${s.tint}, ${Math.min(1, layer.alpha * tw * 1.6).toFixed(3)})`;
        ctx.fillRect(x - s.size / 2, y - s.size / 2, s.size, s.size);
      } else {
        ctx.fillRect(x - s.size / 2, y - s.size / 2, s.size, s.size);
      }
    }
  },
};
