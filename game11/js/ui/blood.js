/* Rogue Dice Caves — health as red particles, over everything in the game window (GDD 11.6).
 *
 *   const b = new RDC.Blood(frame);
 *   b.rect(element)      where an element is, in the pixels of the window: { x, y, w, h }
 *   b.pour({ rect, draw(ctx, w, h), to(), give(share) })
 *       the picture drawn inside rect falls apart into particles that fly to the point to() = { x, y };
 *       give(share) is called for everything that arrives, the shares add up to 1
 *   b.spill(rect, n)     n drops break out of rect and fall
 *   b.update(dt)         every frame     b.clear() stops everything; give is not called any more */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const MOST = 900;   // particles in one picture
  const rnd = (a, b) => a + Math.random() * (b - a);

  function glowSprite() {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), l = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    l.addColorStop(0, 'rgba(255,190,170,1)'); l.addColorStop(0.22, 'rgba(255,70,64,0.85)'); l.addColorStop(0.6, 'rgba(200,20,40,0.25)'); l.addColorStop(1, 'rgba(160,0,30,0)');
    g.fillStyle = l; g.fillRect(0, 0, 32, 32);
    return c;
  }

  class Blood {
    constructor(frame) {
      this.frame = frame; this.pours = []; this.drops = [];
      this.cv = document.createElement('canvas'); this.cv.id = 'blood'; this.cv.hidden = true;
      this.g = this.cv.getContext('2d'); this.glow = glowSprite();
      frame.append(this.cv);
    }
    get busy() { return this.pours.length > 0 || this.drops.length > 0; }
    rect(e) { const f = this.frame.getBoundingClientRect(), r = e.getBoundingClientRect(); return { x: r.left - f.left, y: r.top - f.top, w: r.width, h: r.height }; }
    clear() { this.pours = []; this.drops = []; this.cv.hidden = true; }

    pour(o) {
      const r = o.rect, w = Math.max(1, Math.ceil(r.w)), h = Math.max(1, Math.ceil(r.h)), c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      o.draw(g, w, h);
      const px = g.getImageData(0, 0, w, h).data;
      let full = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 110) full++;
      const size = Math.max(2, Math.sqrt(full / MOST)), list = [], up = Math.min(150, this.frame.clientHeight * 0.16);
      for (let y = size / 2; y < h; y += size) for (let x = size / 2; x < w; x += size) {
        const i = ((y | 0) * w + (x | 0)) * 4;
        if (px[i + 3] <= 110) continue;
        const wait = 0.1 + 0.35 * x / w + rnd(0, 0.55);
        list.push({ x: r.x + x, y: r.y + y, col: 'rgb(' + px[i] + ',' + px[i + 1] + ',' + px[i + 2] + ')', wait, dur: rnd(0.65, 1.05),
          bx: rnd(-0.5, 0.5) * up, by: rnd(-0.6, 0.5) * up, tx: rnd(-7, 7), ty: rnd(-7, 7), big: rnd(4, 9) });
      }
      if (!list.length) { o.give(1); return; }
      this.pours.push({ o, list, size, all: list.length, t: 0 });
    }

    spill(r, n) {
      for (let i = 0; i < n; i++) this.drops.push({ x: r.x + Math.random() * r.w, y: r.y + Math.random() * r.h, vx: rnd(-70, 70), vy: rnd(-150, 10), t: 0, life: rnd(0.5, 0.95), big: rnd(3.5, 8) });
    }

    update(dt) {
      if (!this.busy) { if (!this.cv.hidden) this.cv.hidden = true; return; }
      const f = this.frame, dpr = Math.min(2, root.devicePixelRatio || 1), W = Math.round(f.clientWidth * dpr), H = Math.round(f.clientHeight * dpr), g = this.g;
      if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
      this.cv.hidden = false;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const dot = (x, y, big, a) => { g.globalAlpha = a; g.drawImage(this.glow, x - big, y - big, big * 2, big * 2); };
      for (const p of this.pours.slice()) {
        p.t += dt;
        const to = p.o.to(), s = p.size;
        let came = 0;
        // What still stands is the picture itself; it glows red just before it lets go.
        g.globalCompositeOperation = 'source-over';
        for (const q of p.list) if (p.t < q.wait) { g.globalAlpha = 1; g.fillStyle = q.wait - p.t < 0.09 ? '#ff5a50' : q.col; g.fillRect(q.x - s / 2, q.y - s / 2, s + 0.4, s + 0.4); }
        g.globalCompositeOperation = 'lighter';
        p.list = p.list.filter((q) => {
          const u = (p.t - q.wait) / q.dur;
          if (u < 0) return true;
          if (u >= 1) { came++; return false; }
          // Drift away from the picture first, then be drawn to the bar.
          const e = u * u * (1.7 - 0.7 * u), a = (1 - e) * (1 - e), b = 2 * e * (1 - e), c = e * e, out = Math.min(1, u * 3);
          const x = a * q.x + b * (q.x + (to.x - q.x) * 0.25 + q.bx * 2) + c * (to.x + q.tx) + q.bx * 0.18 * out * (1 - e), y = a * q.y + b * (q.y + (to.y - q.y) * 0.25 + q.by * 2) + c * (to.y + q.ty) + q.by * 0.18 * out * (1 - e);
          dot(x, y, q.big * (1 - 0.35 * e), 0.9);
          return true;
        });
        if (!p.list.length) this.pours.splice(this.pours.indexOf(p), 1);
        if (came) p.o.give(p.list.length ? came / p.all : 1);
      }
      g.globalCompositeOperation = 'lighter';
      this.drops = this.drops.filter((q) => {
        q.t += dt; q.vy += 620 * dt; q.x += q.vx * dt; q.y += q.vy * dt;
        if (q.t >= q.life) return false;
        dot(q.x, q.y, q.big * (1 - 0.5 * q.t / q.life), 1 - (q.t / q.life) ** 2);
        return true;
      });
      g.globalAlpha = 1;
    }
  }

  // The filled part of a health bar with its number, as pour() wants it.
  Blood.bar = (part, text, k) => (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h), r = h / 2;
    l.addColorStop(0, '#ff7b78'); l.addColorStop(1, '#b8283a');
    g.beginPath(); g.moveTo(r, 0); g.arcTo(w, 0, w, h, r); g.arcTo(w, h, 0, h, r); g.arcTo(0, h, 0, 0, r); g.arcTo(0, 0, w, 0, r); g.clip();
    g.fillStyle = l; g.fillRect(0, 0, w * part, h);
    Blood.text(text, 17 * k, '#fff', 700)(g, w, h);
  };
  Blood.text = (text, size, color, weight) => (g, w, h) => { g.font = (weight || 800) + ' ' + size + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(text, w / 2, h / 2); };
  // A potion, from the icon in the slot.
  Blood.potion = (g, w, h) => { g.scale(w / 24, h / 24); g.fillStyle = '#ff4a6a'; g.fill(new Path2D('M10 3h4v5.500l4.500 7A3.700 3.700 0 0 1 14.700 21H9.300A3.700 3.700 0 0 1 5.700 15.500L10 8.500z')); };

  RDC.Blood = Blood;
})(typeof window !== 'undefined' ? window : globalThis);
