/* Rogue Dice Caves — the game's name in carved stone letters, drawn in code.
 *   RDC.stoneText(canvas, [{ text, size }], { glow, accent, width })     size: height of the letters
 * Every letter is a set of straight-edged outlines 14 units high. Outer rings run
 * clockwise and holes the other way round, so each edge knows which side is stone. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const P = (s) => s.split(' ').map(p => p.split(',').map(Number));
  const O = '2.2,0 7.8,0 10,2.2 10,11.8 7.8,14 2.2,14 0,11.8 0,2.2';
  const GLYPH = {
    R: [10.5, '0,0 8,0 10,2 10,6.5 8.2,8.3 10.5,14 6.8,14 5,9 3.4,9 3.4,14 0,14', '3.4,3 3.4,6.2 6.2,6.2 6.8,5.6 6.8,3.6 6.2,3'],
    O: [10, O, '4,3 3.4,3.6 3.4,10.4 4,11 6,11 6.6,10.4 6.6,3.6 6,3'],
    G: [10, '2.2,0 7.8,0 10,2.2 10,4.6 6.6,4.6 6.6,3.6 6,3 4,3 3.4,3.6 3.4,10.4 4,11 6,11 6.6,10.4 6.6,9 5.2,9 5.2,6.4 10,6.4 10,11.8 7.8,14 2.2,14 0,11.8 0,2.2'],
    U: [10, '0,0 3.4,0 3.4,10.4 4,11 6,11 6.6,10.4 6.6,0 10,0 10,11.8 7.8,14 2.2,14 0,11.8'],
    E: [8.4, '0,0 8,0 8.4,3 3.4,3 3.4,5.5 7.2,5.5 7.2,8.3 3.4,8.3 3.4,11 8.4,11 8,14 0,14'],
    D: [10, '0,0 7.2,0 10,2.8 10,11.2 7.2,14 0,14', '3.4,3 3.4,11 5.9,11 6.6,10.3 6.6,3.7 5.9,3'],
    I: [3.8, '0,0 3.8,0 3.5,7 3.8,14 0,14 .3,7'],
    C: [10, '2.2,0 7.8,0 10,2.2 10,4.8 6.6,4.8 6.6,3.6 6,3 4,3 3.4,3.6 3.4,10.4 4,11 6,11 6.6,10.4 6.6,9.2 10,9.2 10,11.8 7.8,14 2.2,14 0,11.8 0,2.2'],
    A: [11, '3.6,0 7.4,0 11,14 7.4,14 6.9,11.6 4.1,11.6 3.6,14 0,14', '5.5,4.2 4.7,8.8 6.3,8.8'],
    V: [11, '0,0 3.7,0 5.5,8.6 7.3,0 11,0 7.4,14 3.6,14'],
    S: [9.6, '2.2,0 7.6,0 9.6,2 9.6,4.4 6.3,4.4 6.3,3.4 5.9,3 3.8,3 3.3,3.5 3.3,4.7 3.9,5.3 7.6,5.6 9.6,7.6 9.6,11.9 7.5,14 2,14 0,12 0,9.4 3.3,9.4 3.3,10.6 3.7,11 5.8,11 6.3,10.5 6.3,9 5.7,8.4 2.1,8.1 0,6.1 0,2.2'],
  };
  const GAP = 1.1, SPACE = 4.4, LIGHT = [-0.45, -0.89];

  function stoneText(canvas, lines, o) {
    const K = 2, PAD = 26, W = o.width, H = lines.reduce((h, l) => h + l.size + 14, PAD * 2 - 14), rng = new RDC.Rng(77);
    canvas.width = W * K; canvas.height = H * K;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    const g = canvas.getContext('2d'), letters = [];
    let y = PAD;
    for (const line of lines) {
      const u = line.size / 14, chars = [...line.text];
      const wide = chars.reduce((w, c) => w + (c === ' ' ? SPACE : GLYPH[c][0] + GAP), -GAP) * u;
      let x = (W - wide) / 2;
      for (const c of chars) {
        if (c === ' ') { x += SPACE * u; continue; }
        const [w, ...rings] = GLYPH[c], a = rng.range(-0.018, 0.018), dy = rng.range(-1.5, 1.5), cx = x + w * u / 2, cy = y + line.size / 2 + dy;
        // Every corner is a little off, as if cut by hand.
        letters.push({ u, rings: rings.map(r => P(r).map(([px, py]) => {
          const qx = (px - w / 2 + rng.range(-0.13, 0.13)) * u, qy = (py - 7 + rng.range(-0.13, 0.13)) * u;
          return [cx + qx * Math.cos(a) - qy * Math.sin(a), cy + qx * Math.sin(a) + qy * Math.cos(a)];
        })) });
        x += (w + GAP) * u;
      }
      y += line.size + 14;
    }
    const path = (l) => { g.beginPath(); for (const r of l.rings) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath(); } };
    g.scale(K, K);
    g.lineJoin = 'round';

    // Light of the crystals behind the stone, then its thickness.
    for (const [blur, alpha] of [[26, 0.75], [9, 0.9]]) {
      g.save(); g.shadowColor = o.glow; g.shadowBlur = blur * K; g.globalAlpha = alpha; g.fillStyle = o.glow;
      for (const l of letters) { path(l); g.fill('evenodd'); }
      g.restore();
    }
    for (const l of letters) {
      const deep = Math.round(l.u * 0.95);
      for (let i = deep; i > 0; i--) { g.save(); g.translate(0, i); path(l); g.fillStyle = i === deep ? '#05060f' : '#1a1d36'; g.strokeStyle = g.fillStyle; g.lineWidth = 1.5; g.fill('evenodd'); g.stroke(); g.restore(); }
      const ys = l.rings[0].map(p => p[1]), top = Math.min(...ys), low = Math.max(...ys), xs = l.rings[0].map(p => p[0]), left = Math.min(...xs), right = Math.max(...xs);
      g.save();
      path(l); g.clip('evenodd');
      const face = g.createLinearGradient(0, top, 0, low);
      face.addColorStop(0, '#dfe5f6'); face.addColorStop(0.5, '#a3adcf'); face.addColorStop(1, '#666e9a');
      g.fillStyle = face; g.fillRect(left - 4, top - 4, right - left + 8, low - top + 8);
      // Grain and chips of the rock.
      for (let i = 0, n = (right - left) * (low - top) / 9; i < n; i++) {
        g.fillStyle = rng.chance(0.55) ? 'rgba(30,34,72,' + rng.range(0.05, 0.25) + ')' : 'rgba(255,255,255,' + rng.range(0.05, 0.25) + ')';
        const s = rng.range(0.4, 1.8);
        g.fillRect(rng.range(left, right), rng.range(top, low), s * rng.range(1, 2.4), s);
      }
      // Cut edges: each one is lit by where it looks.
      for (const r of l.rings) r.forEach((p, i) => {
        const q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1, nx = dy / len, ny = -dx / len, lit = nx * LIGHT[0] + ny * LIGHT[1], b = l.u * 0.62;
        g.fillStyle = lit > 0 ? 'rgba(255,255,255,' + (0.18 + 0.6 * lit) + ')' : 'rgba(18,20,58,' + (0.22 - 0.5 * lit) + ')';
        const ex = dx / len * b, ey = dy / len * b;
        g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.lineTo(q[0] - nx * b - ex, q[1] - ny * b - ey); g.lineTo(p[0] - nx * b + ex, p[1] - ny * b + ey); g.fill();
      });
      // One or two cracks with the light shining through.
      for (let k = rng.int(1, 2); k > 0; k--) {
        let x = rng.range(left, right), y2 = rng.chance(0.5) ? top : low;
        const dir = y2 === top ? 1 : -1, pts = [[x, y2]];
        for (let i = rng.int(3, 5); i > 0; i--) pts.push([x += rng.range(-1, 1) * l.u * 0.9, y2 += dir * rng.range(0.7, 1.5) * l.u]);
        for (const [w, c] of [[2.6, 'rgba(12,14,42,0.8)'], [1.1, o.accent]]) { g.strokeStyle = c; g.lineWidth = w * l.u / 6; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.stroke(); }
      }
      g.restore();
    }
  }

  RDC.stoneText = stoneText;
})(typeof window !== 'undefined' ? window : globalThis);
