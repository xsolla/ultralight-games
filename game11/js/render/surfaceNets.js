/* Rogue Dice Caves — naive surface nets mesher.
 * Turns a sampled distance field (negative = air, positive = rock) into a
 * smooth indexed triangle mesh whose faces point into the air.
 * Pure data, no three.js, so it can be tested without graphics. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});

  // Corner b of a cell sits at offset (b&1, (b>>1)&1, (b>>2)&1).
  const EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7],   // along x
    [0, 2], [1, 3], [4, 6], [5, 7],   // along y
    [0, 4], [1, 5], [2, 6], [3, 7],   // along z
  ];

  /**
   * @param {Float32Array} field  values at grid points, index = i + nx*(j + ny*k)
   * @param {number} nx, ny, nz   grid point counts
   * @param {number[]} origin     world position of point (0,0,0)
   * @param {number} h            grid spacing
   * @returns {{positions: Float32Array, indices: Uint32Array}}
   */
  function surfaceNets(field, nx, ny, nz, origin, h) {
    const cx = nx - 1, cy = ny - 1, cz = nz - 1;
    const cellIndex = new Int32Array(cx * cy * cz).fill(-1);
    let pos = new Float32Array(65536 * 3);
    let vcount = 0;
    const sx = 1, sy = nx, sz = nx * ny;
    const corner = new Float32Array(8);

    for (let k = 0; k < cz; k++) {
      for (let j = 0; j < cy; j++) {
        for (let i = 0; i < cx; i++) {
          const base = i + nx * (j + ny * k);
          let mask = 0;
          for (let b = 0; b < 8; b++) {
            const v = field[base + (b & 1) * sx + ((b >> 1) & 1) * sy + ((b >> 2) & 1) * sz];
            corner[b] = v;
            if (v < 0) mask |= 1 << b;
          }
          if (mask === 0 || mask === 255) continue;

          let ax = 0, ay = 0, az = 0, n = 0;
          for (let e = 0; e < 12; e++) {
            const a = EDGES[e][0], b = EDGES[e][1];
            const inA = (mask >> a) & 1, inB = (mask >> b) & 1;
            if (inA === inB) continue;
            const va = corner[a], vb = corner[b];
            const t = va / (va - vb);
            const ox = a & 1, oy = (a >> 1) & 1, oz = (a >> 2) & 1;
            const px = b & 1, py = (b >> 1) & 1, pz = (b >> 2) & 1;
            ax += ox + (px - ox) * t;
            ay += oy + (py - oy) * t;
            az += oz + (pz - oz) * t;
            n++;
          }
          if (vcount * 3 + 3 > pos.length) {
            const grown = new Float32Array(pos.length * 2);
            grown.set(pos); pos = grown;
          }
          pos[vcount * 3] = origin[0] + (i + ax / n) * h;
          pos[vcount * 3 + 1] = origin[1] + (j + ay / n) * h;
          pos[vcount * 3 + 2] = origin[2] + (k + az / n) * h;
          cellIndex[i + cx * (j + cy * k)] = vcount++;
        }
      }
    }

    let idx = new Uint32Array(vcount * 6 + 64);
    let icount = 0;
    function cell(i, j, k) {
      if (i < 0 || j < 0 || k < 0 || i >= cx || j >= cy || k >= cz) return -1;
      return cellIndex[i + cx * (j + cy * k)];
    }
    function quad(a, b, c, d, flip) {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (icount + 6 > idx.length) {
        const grown = new Uint32Array(idx.length * 2);
        grown.set(idx); idx = grown;
      }
      if (flip) { const t = b; b = d; d = t; }
      idx[icount++] = a; idx[icount++] = b; idx[icount++] = c;
      idx[icount++] = a; idx[icount++] = c; idx[icount++] = d;
    }

    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const p = i + nx * (j + ny * k);
          const air0 = field[p] < 0;
          // x edge: cells ordered (y-,z-), (y+,z-), (y+,z+), (y-,z+) wind toward +x.
          if (i < nx - 1 && (field[p + sx] < 0) !== air0) {
            quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), air0);
          }
          // y edge: (z-,x-), (z+,x-), (z+,x+), (z-,x+) wind toward +y.
          if (j < ny - 1 && (field[p + sy] < 0) !== air0) {
            quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), air0);
          }
          // z edge: (x-,y-), (x+,y-), (x+,y+), (x-,y+) wind toward +z.
          if (k < nz - 1 && (field[p + sz] < 0) !== air0) {
            quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), air0);
          }
        }
      }
    }

    return { positions: pos.slice(0, vcount * 3), indices: idx.slice(0, icount) };
  }

  RDC.surfaceNets = surfaceNets;
})(typeof window !== 'undefined' ? window : globalThis);
