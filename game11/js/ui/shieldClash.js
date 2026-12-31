/* Rogue Dice Caves — two shields ram each other when both sides only defended (GDD 5.8, 11.4).
 *
 *   const c = new RDC.ShieldClash(ui);      ui: the 540 units wide column of the battle screen
 *   c.begin({ player: 12, enemy: 8, k, calm, to: { x, y } })    the power of both; to: whom the rest hits (column units)
 *   c.at(sec)       shows the moment sec after the start: everything depends on this time only,
 *                   so the battle clock can run it at any speed
 *   c.hit           when they meet    c.land   when the rest of the stronger one hits (null when nothing is left)
 *   c.length        when all of it is gone      c.clear() removes everything
 * Reduced motion: the shields stand side by side, the numbers change and what is broken fades. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const TAU = Math.PI * 2, SIZE = 250, HIT = 0.92, BREAK = 1.12, FLY = 1.95, LAND = 2.25;
  const rnd = (a, b) => a + Math.random() * (b - a), clamp = (x) => Math.max(0, Math.min(1, x));
  const seg = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const mix = (a, b, k) => a + (b - a) * k;
  // The same outline as the shield that shows Block, 100 x 120.
  const LINE = 'M50 5L93 20V58C93 86 74 105 50 115C26 105 7 86 7 58V20Z', INNER = 'M50 15L84 27V58C84 80 69 96 50 104.500C31 96 16 80 16 58V27Z';
  const LOOK = {
    player: { rim: ['#f4fbff', '#8fb4d8', '#3d5f8c', '#c6e2f7'], left: ['#5aa4ff', '#1c4fae'], right: ['#2f6fd4', '#0e2c70'], glow: '90,170,255', sign: 'M50 30L63 50L50 88L37 50Z M37 50H63 M50 30V88', ink: 'rgba(190,230,255,0.55)' },
    enemy: { rim: ['#ffe6cf', '#b5774f', '#5a2c22', '#e0a27a'], left: ['#d2463c', '#6d1220'], right: ['#96202a', '#3d0814'], glow: '255,100,70', sign: 'M34 34L44 62L38 90 M50 30L52 60L48 96 M66 34L58 62L64 90', ink: 'rgba(255,190,150,0.5)' },
  };

  // One shield, drawn once: a beveled plate with a metal rim.
  function paint(look, px) {
    const c = document.createElement('canvas'), pad = 14, g = c.getContext('2d'), k = px / 120;
    c.width = Math.ceil((100 + pad * 2) * k); c.height = Math.ceil((120 + pad * 2) * k);
    g.scale(k, k); g.translate(pad, pad);
    const outer = new Path2D(LINE), inner = new Path2D(INNER), fill = (l, x0, y0, x1, y1) => { const f = g.createLinearGradient(x0, y0, x1, y1); l.forEach((s, i) => f.addColorStop(i / (l.length - 1), s)); return f; };
    g.save(); g.shadowColor = 'rgba(' + look.glow + ',0.9)'; g.shadowBlur = 9 * k; g.fillStyle = fill(look.rim, 10, 5, 90, 115); g.fill(outer); g.restore();
    g.lineWidth = 1.2; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.stroke(outer);
    g.save(); g.clip(inner);
    g.fillStyle = fill(look.left, 16, 20, 50, 104); g.fillRect(0, 0, 50, 120);
    g.fillStyle = fill(look.right, 50, 20, 84, 104); g.fillRect(50, 0, 50, 120);
    // Hammer marks, then the light from above.
    for (let i = 0; i < 70; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'; g.beginPath(); g.ellipse(rnd(14, 86), rnd(15, 105), rnd(2, 6), rnd(1.5, 4), rnd(0, 3), 0, TAU); g.fill(); }
    g.lineJoin = g.lineCap = 'round';
    g.lineWidth = 3.4; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.save(); g.translate(0.8, 1.2); g.stroke(new Path2D(look.sign)); g.restore();
    g.lineWidth = 2.4; g.strokeStyle = look.ink; g.stroke(new Path2D(look.sign));
    const top = g.createRadialGradient(34, 24, 0, 34, 24, 60); top.addColorStop(0, 'rgba(255,255,255,0.5)'); top.addColorStop(0.5, 'rgba(255,255,255,0.09)'); top.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = top; g.fillRect(0, 0, 100, 120);
    g.fillStyle = 'rgba(255,255,255,0.13)'; g.beginPath(); g.moveTo(20, 0); g.lineTo(38, 0); g.lineTo(10, 80); g.lineTo(0, 60); g.fill();
    g.lineWidth = 7; g.strokeStyle = 'rgba(0,0,0,0.3)'; g.stroke(inner);
    g.restore();
    g.lineWidth = 1.3; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.stroke(inner);
    g.lineWidth = 0.9; g.strokeStyle = 'rgba(255,255,255,0.75)'; g.save(); g.translate(0.4, 0.8); g.stroke(outer); g.restore();
    for (const [x, y] of [[50, 10], [88.500, 23.500], [11.500, 23.500], [88.500, 58], [11.500, 58], [74, 92.500], [26, 92.500], [50, 109.500]]) {
      const r = g.createRadialGradient(x - 0.8, y - 0.9, 0, x, y, 2.9); r.addColorStop(0, '#fff'); r.addColorStop(0.5, look.rim[1]); r.addColorStop(1, look.rim[2]);
      g.fillStyle = r; g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill();
    }
    return { c, pad, k };
  }
  // The pieces it breaks into: a web around the point where it was hit (100 x 120).
  function pieces(cx, cy) {
    const n = 9, rays = [], out = [], cracks = [], turn = rnd(0, TAU);
    const far = [0.34, 0.72, 2.4].map(f => f * 62);
    for (let i = 0; i < n; i++) { const a = turn + (i + rnd(-0.28, 0.28)) / n * TAU; rays.push(far.map(r => { const q = r * rnd(0.82, 1.18), b = a + rnd(-0.12, 0.12); return [cx + Math.cos(b) * q, cy + Math.sin(b) * q]; })); }
    for (let i = 0; i < n; i++) {
      const p = rays[i], q = rays[(i + 1) % n];
      out.push([[cx, cy], p[0], q[0]], [p[0], p[1], q[1], q[0]], [p[1], p[2], q[2], q[1]]);
      cracks.push([[cx, cy], ...p]); if (i % 2) cracks.push([p[1], q[1]]); else cracks.push([p[0], q[0]]);
    }
    const line = new Path2D(LINE), probe = document.createElement('canvas').getContext('2d');
    return { cracks, list: out.map(poly => { const x = poly.reduce((a, v) => a + v[0], 0) / poly.length, y = poly.reduce((a, v) => a + v[1], 0) / poly.length; return { poly, x, y, vx: (x - cx) * rnd(5, 9) + rnd(-40, 40), vy: (y - cy) * rnd(4, 8) + rnd(-170, 10), spin: rnd(-7, 7) }; })
      .filter(s => s.poly.some(v => probe.isPointInPath(line, v[0], v[1])) || probe.isPointInPath(line, s.x, s.y)) };
  }

  class ShieldClash {
    constructor(ui) {
      this.ui = ui; this.c = document.createElement('canvas'); this.c.className = 'cw sc'; this.art = {};
      ui.append(this.c); this.clear();
    }
    clear() { this.on = false; this.c.hidden = true; this.sparks = []; }

    begin(o) {
      const all = this.ui.parentNode;
      this.k = o.k; this.calm = o.calm; this.w = all.clientWidth / o.k; this.h = all.clientHeight / o.k; this.on = true;
      this.p = { player: o.player, enemy: o.enemy }; this.to = o.to || { x: 270, y: 0 };
      this.win = o.player > o.enemy ? 'player' : o.enemy > o.player ? 'enemy' : null; this.left = Math.abs(o.player - o.enemy);
      this.q = o.k * Math.min(2, root.devicePixelRatio || 1);
      const px = Math.round(SIZE * this.q);
      if (this.px !== px) { this.px = px; for (const s in LOOK) this.art[s] = paint(LOOK[s], px); }
      this.x = 270; this.y = this.h * 0.47;
      // They come from their own sides, a little apart, and meet with their edges.
      this.from = { player: [-118, this.h * 0.2], enemy: [118, -this.h * 0.2] };
      this.web = { player: pieces(74, 34), enemy: pieces(26, 84) };
      this.hit = this.calm ? 0.6 : HIT; this.land = !this.win ? null : this.calm ? 1.5 : LAND;
      this.length = this.calm ? 1.9 : this.win ? LAND + 0.5 : 2.1;
      this.sparks = [];
      if (!this.calm) {
        for (let i = 0; i < 130; i++) { const a = (i % 2 ? 0 : Math.PI) + rnd(-1, 1) * 0.9 + 0.62, v = Math.pow(Math.random(), 1.6) * 900 + 120; this.sparks.push({ t0: HIT, d: rnd(0.25, 0.85), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: rnd(1, 3), rgb: i % 3 ? '255,226,150' : '190,225,255' }); }
        for (const s of ['player', 'enemy']) if (this.win !== s) for (let i = 0; i < 40; i++) { const a = rnd(0, TAU), v = rnd(60, 420), f = this.from[s]; this.sparks.push({ t0: BREAK + rnd(0, 0.06), d: rnd(0.35, 0.9), ox: Math.sign(f[0]) * 50, oy: Math.sign(f[1]) * 45, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(1.5, 4), rgb: LOOK[s].glow }); }
      }
      this.at(0);
    }

    // Where a shield is: place, turn, size, seen.
    pose(s, t) {
      const f = this.from[s], d = Math.sign(f[0]), e = Math.sign(f[1]), lost = this.win !== s;
      if (this.calm) return { x: this.x + d * 118, y: this.y, a: 0, z: 0.86, o: seg(0, 0.25, t) * (1 - (lost ? seg(0.95, 1.3, t) : seg(1.5, 1.85, t))), sx: 1 };
      const come = seg(0, 0.3, t), back = seg(0.3, 0.68, t), rush = clamp((t - 0.68) / (HIT - 0.68)), go = rush * rush * rush;
      let far = mix(1 + 0.16 * back, 0, go), x = this.x + mix(d * 66, f[0], far), y = this.y + mix(e * 58, f[1], far), a = d * mix(0.1 + 0.1 * back, -0.24, go), z = mix(0.5, 1, 1 - Math.pow(1 - come, 3)) * (1 + 0.05 * back), sx = mix(1, 0.86, go);
      if (t > HIT) {
        // A short stop with a tremor, then the stronger one stands and the other one is gone.
        const u = t - HIT, shake = Math.exp(-u * 11) * 9, over = seg(0.05, 0.4, u);
        x += Math.sin(u * 95 + e) * shake + d * 14 * Math.sin(Math.PI * clamp(u / 0.3)); y += Math.cos(u * 83) * shake + e * 12 * Math.sin(Math.PI * clamp(u / 0.3));
        if (!lost) {
          x = mix(x, this.x, over); y = mix(y, this.y, over); a = mix(a, 0, over); sx = mix(sx, 1, over); z *= 1 + 0.12 * over;
          const w = seg(FLY - 0.3, FLY, t), g = clamp((t - FLY) / (LAND - FLY)), v = g * g, mine = s === 'player';
          x = mix(x, this.to.x, v); y = mix(y + (mine ? 26 : -26) * w, this.to.y, v); a += (mine ? -1 : 1) * (0.16 * w * (1 - v) + v * TAU); z = z * mix(1, mine ? 0.5 : 1.5, v);
        }
      }
      return { x, y, a, z, sx, o: come };
    }

    at(t) {
      if (!this.on) return;
      const c = this.c, W = Math.round(this.w * this.q), H = Math.round(this.h * this.q), left = (this.w - 540) / 2;
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      if (c.hidden) { c.hidden = false; c.style.cssText = 'left:' + -left + 'px;width:' + this.w + 'px;height:' + this.h + 'px'; }
      const g = c.getContext('2d'), q = this.q, base = () => g.setTransform(q, 0, 0, q, left * q, 0);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H); base();
      // The cave steps back, so the shields can be seen.
      const dim = g.createRadialGradient(this.x, this.y, 60, this.x, this.y, Math.max(420, this.h * 0.55)), dark = 0.62 * seg(0, 0.3, t) * (1 - seg(this.length - 0.45, this.length, t));
      dim.addColorStop(0, 'rgba(4,6,20,' + dark + ')'); dim.addColorStop(1, 'rgba(4,6,20,0)'); g.fillStyle = dim; g.fillRect(-left, 0, this.w, this.h);

      if (!this.calm) this.rays(g, t);
      for (const s of this.win === 'player' ? ['enemy', 'player'] : ['player', 'enemy']) this.shield(g, base, s, t);
      base();
      if (!this.calm) this.fire(g, t);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; base();
      for (const s of ['player', 'enemy']) this.digits(g, base, s, t);
      if (t >= this.length) this.clear();
    }

    shield(g, base, s, t) {
      const p = this.pose(s, t), lost = this.win !== s, art = this.art[s], web = this.web[s], u = SIZE / 120;
      const gone = lost ? (this.calm ? 0 : t - BREAK) : this.land !== null && !this.calm ? t - LAND : -1;
      const set = () => { base(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(p.z * p.sx * u, p.z * u); g.translate(-50, -60); };
      const draw = () => g.drawImage(art.c, -art.pad, -art.pad, 100 + art.pad * 2, 120 + art.pad * 2);
      if (gone <= 0) {
        set(); g.globalAlpha = p.o; draw();
        // Speed leaves a trace.
        if (!this.calm && !lost && t > FLY) for (let i = 1; i < 4; i++) { const was = this.pose(s, t - i * 0.028); base(); g.translate(was.x, was.y); g.rotate(was.a); g.scale(was.z * u, was.z * u); g.translate(-50, -60); g.globalAlpha = 0.2 / i; draw(); }
        const deep = this.calm ? 0 : seg(HIT, HIT + 0.14, t) * (lost ? 1 : 0.34);
        if (deep) {
          g.save(); set(); g.globalAlpha = 1; g.clip(new Path2D(LINE)); g.lineJoin = 'round';
          web.cracks.slice(0, lost ? 99 : 7).forEach(l => { g.beginPath(); l.forEach((v, i) => { const f = i ? deep : 1, a = l[0]; g[i ? 'lineTo' : 'moveTo'](a[0] + (v[0] - a[0]) * f, a[1] + (v[1] - a[1]) * f); }); g.lineWidth = 2; g.strokeStyle = 'rgba(5,8,20,0.85)'; g.stroke(); g.lineWidth = 0.7; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.stroke(); });
          g.restore();
        }
        return;
      }
      if (gone > 0.75) return;
      // Broken: every piece flies on its own way.
      const f = this.pose(s, lost ? BREAK : LAND), fade = 1 - seg(0.3, 0.75, gone), k = u * f.z;
      for (const m of web.list) {
        g.save(); base(); g.translate(f.x, f.y); g.rotate(f.a);
        g.translate((m.x - 50) * k + m.vx * gone * (lost ? 1 : 0.7), (m.y - 60) * k + m.vy * gone + 620 * gone * gone); g.rotate(m.spin * gone); g.scale(k * (1 - 0.25 * gone), k * (1 - 0.25 * gone)); g.translate(-m.x, -m.y);
        g.beginPath(); m.poly.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](v[0], v[1])); g.closePath(); g.clip();
        g.globalAlpha = fade; draw(); g.restore();
      }
    }

    rays(g, t) {
      const u = t - HIT;
      if (u < 0 || u > 0.6) return;
      g.save(); g.globalCompositeOperation = 'lighter'; g.translate(this.x, this.y);
      const a = Math.pow(1 - u / 0.6, 2), r = 120 + 520 * Math.sqrt(u / 0.6);
      for (let i = 0; i < 14; i++) { const b = i / 14 * TAU + 0.2 + (i % 3) * 0.13, w = 0.05 + 0.04 * (i % 2); const f = g.createRadialGradient(0, 0, 20, 0, 0, r); f.addColorStop(0, 'rgba(255,240,200,' + 0.55 * a + ')'); f.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(b - w) * r, Math.sin(b - w) * r); g.lineTo(Math.cos(b + w) * r, Math.sin(b + w) * r); g.fill(); }
      g.restore();
    }
    // The flash, the ring and the sparks.
    fire(g, t) {
      const u = t - HIT;
      if (u < 0) return;
      g.save(); g.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
      const glow = (x, y, r, rgb, a) => { if (a <= 0 || r <= 0) return; const f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, 'rgba(255,255,255,' + a + ')'); f.addColorStop(0.25, 'rgba(' + rgb + ',' + a * 0.7 + ')'); f.addColorStop(1, 'rgba(' + rgb + ',0)'); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); };
      const ring = (x, y, r, a, w, rgb) => { if (a <= 0) return; g.lineWidth = w; g.strokeStyle = 'rgba(' + rgb + ',' + a + ')'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); };
      glow(this.x, this.y, 130 + 260 * clamp(u / 0.3), '255,220,150', Math.pow(clamp(1 - u / 0.32), 1.5));
      const o = clamp(u / 0.5); ring(this.x, this.y, 30 + 330 * (1 - (1 - o) * (1 - o)), 0.75 * (1 - o), 16 * (1 - o) + 1, '255,236,190');
      if (this.win) { const v = t - LAND, z = clamp(v / 0.35), rgb = LOOK[this.win].glow; if (v >= 0) { glow(this.to.x, this.to.y, 80 + 160 * z, rgb, 1 - z); ring(this.to.x, this.to.y, 20 + 170 * z, 0.8 * (1 - z), 10 * (1 - z) + 1, rgb); } }
      g.lineCap = 'round';
      for (const s of this.sparks) {
        const v = t - s.t0, z = v / s.d;
        if (v <= 0 || z >= 1) continue;
        const at = (w) => { const e = (1 - Math.exp(-w * 3.2)) / 3.2; return [this.x + (s.ox || 0) + s.vx * e, this.y + (s.oy || 0) + s.vy * e + 420 * w * w]; }, a = at(v), b = at(Math.max(0, v - 0.045));
        g.lineWidth = s.r * 2 * (1 - z * 0.6); g.strokeStyle = 'rgba(' + s.rgb + ',' + (1 - z) + ')'; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(a[0], a[1]); g.stroke();
      }
      g.restore();
    }

    // The power of a shield, on it. At the hit it runs down to what is left.
    digits(g, base, s, t) {
      const lost = this.win !== s, end = lost ? (this.calm ? 1.3 : BREAK + 0.3) : this.land;
      if (t > end) return;
      const p = this.pose(s, t), run = clamp((t - this.hit - 0.02) / (lost ? 0.18 : 0.4)), n = Math.round(mix(this.p[s], lost ? 0 : this.left, run)), pop = 1 + 0.35 * Math.sin(Math.PI * clamp((t - this.hit) / 0.35));
      const far = lost && !this.calm ? 1 - seg(BREAK, BREAK + 0.3, t) : 1;
      base(); g.translate(p.x, p.y + 4); g.globalAlpha = p.o * far; g.scale(p.z * pop, p.z * pop);
      g.font = '900 92px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.lineWidth = 16; g.strokeStyle = 'rgba(3,6,22,0.85)'; g.strokeText(n, 0, 0); g.fillStyle = lost && t > this.hit ? '#ffb3a8' : '#fff'; g.fillText(n, 0, 0);
    }
  }

  ShieldClash.SIZE = SIZE;
  RDC.ShieldClash = ShieldClash;
})(typeof window !== 'undefined' ? window : globalThis);
