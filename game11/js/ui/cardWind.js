/* Rogue Dice Caves — the cards of a strike are used (GDD 11.4): they shine, then a wind carries them
 * along a spiral to the center of the screen, where they disappear.
 *
 *   const w = new RDC.CardWind(ui);       ui: the 540 units wide column of the battle screen
 *   w.begin({ slots, side, k, calm })     takes the card boxes out of their row   side 'player' | 'enemy' (turns the other way)
 *                                         cy: another height for the center of the wind (titleCards.js)
 *   w.at(sec)                             shows the moment sec after the start: everything depends on this time only,
 *                                         so the battle clock can run it at any speed
 *   w.used                                when the last card is gone and its effects may begin
 *   w.length                              when the last of the wind is gone     w.clear() removes everything
 * Reduced motion: the cards shine and fade where they are, without wind. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const TAU = Math.PI * 2, SHINE = 0.12, LIFT = 0.6, GAP = 0.09, FLY = 1.1;
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = (x) => Math.max(0, Math.min(1, x));
  const seg = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const TINT = { player: ['255,238,196', '205,230,255'], enemy: ['255,206,178', '226,214,255'] };

  function glow(rgb) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), l = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    l.addColorStop(0, 'rgba(255,255,255,1)'); l.addColorStop(0.18, 'rgba(' + rgb + ',0.75)'); l.addColorStop(0.5, 'rgba(' + rgb + ',0.2)'); l.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = l; g.fillRect(0, 0, 64, 64);
    return c;
  }
  const add = (tag, cls, to) => { const e = document.createElement(tag); e.className = cls; to.append(e); return e; };

  class CardWind {
    constructor(ui) {
      this.ui = ui; this.cards = []; this.glows = {};
      this.back = add('canvas', 'cw', ui); this.fly = add('div', '', ui); this.front = add('canvas', 'cw', ui);
      ui.prepend(this.back);
      this.clear();
    }
    clear() {
      this.cards = []; this.bands = []; this.sparks = [];
      this.fly.innerHTML = ''; this.back.hidden = this.front.hidden = this.fly.hidden = true;
    }

    begin(o) {
      this.clear();
      const f = this.ui.getBoundingClientRect(), k = this.k = o.k, all = this.ui.parentNode, W = all.clientWidth / k, H = all.clientHeight / k;
      this.calm = o.calm; this.dir = o.side === 'player' ? 1 : -1; this.tint = TINT[o.side];
      this.glow = this.glows[o.side] || (this.glows[o.side] = glow(this.tint[0]));
      this.w = W; this.h = H; this.cx = 270; this.cy = o.cy || H / 2;
      // The boxes keep their look: the layer has the class of the row they came from.
      this.fly.className = 'cw-fly ' + (o.side === 'player' ? 'bt-me' : 'bt-foe'); this.fly.hidden = false;
      const at = o.slots.map(e => e.getBoundingClientRect());
      this.cards = o.slots.map((e, i) => {
        const r = at[i], x = (r.left - f.left) / k, y = (r.top - f.top) / k, w = r.width / k, h = r.height / k;
        e.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px';
        const halo = document.createElement('i'), sheen = document.createElement('i');
        halo.className = 'cw-halo'; sheen.className = 'cw-sheen';
        e.prepend(halo); (e.querySelector('.card') || e).append(sheen);
        this.fly.append(e);
        const px = x + w / 2 - this.cx, py = y + h / 2 - this.cy;
        return { e, halo, sheen, x: x + w / 2, y: y + h / 2, w, h, r: Math.hypot(px, py), a: Math.atan2(py, px), t0: LIFT + i * GAP, on: i * SHINE, tip: rnd(-1, 1) };
      });
      // On a narrow screen the spiral is narrow too, so the cards stay in sight.
      const n = this.cards.length, c0 = this.cards[0];
      this.tall = 0.86;
      this.wide = Math.max(0.4, Math.min(1, (W / 2 - c0.w * 0.62) / Math.max(...this.cards.map(c => c.r))));
      this.used = this.calm ? 0.85 + (n - 1) * SHINE : LIFT + (n - 1) * GAP + FLY;
      this.length = this.used + (this.calm ? 0.05 : 0.4);
      if (!this.calm) this.makeWind();
      this.at(0);
    }

    // The way of everything in the wind: u 0..1 from radius r and angle a to the center, turning faster near it.
    // from: the way starts as a true circle around the center (where the card lies) and gets its shape on the way.
    spiral(r, a, u, turns, from) {
      const q = r * (1 - Math.pow(u, 1.55)) * (1 + 0.12 * Math.sin(Math.PI * Math.min(1, u * 1.6))), b = a + this.dir * turns * TAU * Math.pow(u, 1.45);
      const s = from ? seg(0, 0.34, u) : 1, wide = 1 - (1 - this.wide) * s, tall = 1 - (1 - this.tall) * s;
      return [this.cx + Math.cos(b) * q * wide, this.cy + Math.sin(b) * q * tall, b];
    }

    makeWind() {
      const far = Math.max(...this.cards.map(c => c.r)), from = LIFT - 0.28, to = this.used;
      // Long streaks of air. A few wide, faint ones give the wind its body.
      for (let i = 0; i < 90; i++) {
        const wide = i < 20, t0 = rnd(from, to - 0.62), d = Math.min(rnd(0.6, 1.0), to + 0.1 - t0);
        this.bands.push({ t0, d, r: far * rnd(0.45, 1.3), a: rnd(0, TAU), turns: rnd(0.85, 1.45), len: rnd(0.2, 0.42), wide: wide ? rnd(18, 40) : rnd(2, 5.5), alpha: wide ? rnd(0.07, 0.13) : rnd(0.4, 0.9), rgb: this.tint[i % 3 ? 1 : 0], front: i % 2 });
      }
      // Sparks come off the cards along their way and follow them in.
      for (let i = 0; i < 120; i++) {
        const c = this.cards[i % this.cards.length], u = Math.pow(Math.random(), 1.3) * 0.75, d = rnd(0.35, 0.6);
        this.sparks.push({ c, u, t0: c.t0 + u * FLY, d, ox: rnd(-0.5, 0.5) * c.w, oy: rnd(-0.5, 0.5) * c.h, big: rnd(4, 13), turns: rnd(0.4, 0.8) });
      }
    }

    at(t) {
      for (const c of this.cards) {
        const on = t - c.on, lit = seg(0, 0.2, on), u = clamp((t - c.t0) / FLY);
        const beat = Math.sin(Math.PI * clamp(on / 0.42));
        c.halo.style.opacity = lit * (0.72 + 0.28 * beat);
        c.sheen.style.opacity = clamp(1 - (on - 0.5) / 0.15) * lit;
        c.sheen.style.backgroundPosition = 130 - 260 * clamp(on / 0.5) + '% 0';
        const big = 1 + 0.05 * lit + 0.05 * beat;
        if (this.calm) { c.e.style.transform = 'scale(' + (1 + 0.04 * lit) + ')'; c.e.style.opacity = 1 - seg(this.used - 0.35, this.used, t); continue; }
        if (u >= 1) { c.e.style.visibility = 'hidden'; continue; }
        const p = this.spiral(c.r, c.a, u, 1.3, true), turn = p[2] - c.a, rock = Math.sin(Math.PI * Math.min(1, u * 1.15));
        c.e.style.transform = 'translate(' + (p[0] - c.x) + 'px,' + (p[1] - c.y) + 'px) perspective(700px) rotateZ(' + turn * 0.8 + 'rad) rotateX(' + rock * 48 * Math.cos(turn * 1.7 + c.tip) + 'deg) rotateY(' + rock * 52 * Math.sin(turn * 1.7 + c.tip) + 'deg) scale(' + big * (1 - 0.93 * Math.pow(u, 1.5)) + ')';
        c.e.style.opacity = 1 - seg(0.84, 1, u);
      }
      if (!this.calm) this.paint(t);
      if (t >= this.length) this.clear();
    }

    paint(t) {
      const q = this.k * Math.min(1.5, root.devicePixelRatio || 1), W = Math.round(this.w * q), H = Math.round(this.h * q), left = (this.w - 540) / 2;
      const gs = [this.back, this.front].map((c) => {
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        if (c.hidden) { c.hidden = false; c.style.cssText = 'left:' + -left + 'px;width:' + this.w + 'px;height:' + this.h + 'px'; }
        const g = c.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
        g.setTransform(q, 0, 0, q, left * q, 0);
        g.globalCompositeOperation = 'lighter';
        return g;
      });
      const N = 22;
      for (const b of this.bands) {
        const u = (t - b.t0) / b.d;
        if (u <= 0 || u >= 1 + b.len) continue;
        const g = gs[b.front], a = b.alpha * seg(0, 0.18, u) * (1 - seg(0.9, 1 + b.len, u));
        const way = [];
        for (let i = 0; i <= N; i++) way.push(this.spiral(b.r, b.a, clamp(u - b.len * (1 - i / N)), b.turns));
        // A long blade: thin at both ends, widest behind the head. The narrow core over the wide edge makes it soft.
        for (const [part, dim] of b.wide > 10 ? [[1, 0.4], [0.72, 0.4], [0.4, 0.5]] : [[1, 0.35], [0.45, 0.9]]) {
          const one = [], two = [];
          for (let i = 0; i <= N; i++) {
            const p = way[i], q0 = way[Math.max(0, i - 1)], q1 = way[Math.min(N, i + 1)], dx = q1[0] - q0[0], dy = q1[1] - q0[1], l = Math.hypot(dx, dy) || 1;
            const h = b.wide * part * 0.5 * Math.sin(Math.PI * Math.pow(i / N, 1.6)) * (1 - 0.6 * clamp(u));
            one.push([p[0] - dy / l * h, p[1] + dx / l * h]); two.unshift([p[0] + dy / l * h, p[1] - dx / l * h]);
          }
          g.fillStyle = 'rgba(' + b.rgb + ',' + Math.min(1, a * dim).toFixed(3) + ')';
          g.beginPath(); for (const p of one.concat(two)) g.lineTo(p[0], p[1]);
          g.fill();
        }
      }
      const g = gs[1], dot = (x, y, r, a, on) => { if (a <= 0.004 || r <= 0) return; (on || g).globalAlpha = Math.min(1, a); (on || g).drawImage(this.glow, x - r, y - r, r * 2, r * 2); };
      for (const s of this.sparks) {
        const v = (t - s.t0) / s.d;
        if (v <= 0 || v >= 1) continue;
        const p = this.spiral(s.c.r, s.c.a, s.u, 1.3, true), k = 1 - 0.93 * Math.pow(s.u, 1.5), x = p[0] + s.ox * k - this.cx, y = p[1] + s.oy * k - this.cy;
        const e = this.spiral(Math.hypot(x / this.wide, y / this.tall), Math.atan2(y / this.tall, x / this.wide), v * 0.96, s.turns);
        dot(e[0], e[1], s.big * (1 - 0.5 * v), Math.sin(Math.PI * Math.min(1, v * 1.2 + 0.12)));
      }
      // The eye of the wind glows as it takes the cards in, then flares and is gone.
      const pull = seg(LIFT + 0.35, this.used, t), out = clamp((t - this.used + 0.06) / 0.4);
      dot(this.cx, this.cy, 95 * pull * (1 - 0.7 * out), 0.55 * pull * (1 - out), gs[0]);
      dot(this.cx, this.cy, 34 * pull + 190 * Math.sin(Math.PI * Math.sqrt(out)) * (1 - out * 0.4), (out > 0 ? 0.8 : 0.5 * pull) * (1 - out));
      if (out > 0 && out < 1) {
        const r = 20 + 190 * (1 - (1 - out) * (1 - out));
        g.globalAlpha = 1; g.strokeStyle = 'rgba(' + this.tint[0] + ',' + (0.5 * (1 - out) * (1 - out)).toFixed(3) + ')'; g.lineWidth = 7 * (1 - out) + 0.5;
        g.beginPath(); g.ellipse(this.cx, this.cy, r, r, 0, 0, TAU); g.stroke();
      }
      gs[0].globalAlpha = g.globalAlpha = 1;
    }
  }

  RDC.CardWind = CardWind;
})(typeof window !== 'undefined' ? window : globalThis);
