// Node check of the cave shape and mesher (no graphics).
// Run: node labs/tests/shape-test.js [seedCount]
'use strict';
const path = require('path');
const root = path.join(__dirname, '..', '..', 'js');
for (const f of ['core/rng.js', 'core/noise.js', 'render/biomes.js', 'render/surfaceNets.js', 'render/caveShape.js']) {
  require(path.join(root, f));
}
const RDC = globalThis.RDC;
const n = parseInt(process.argv[2] || '8', 10);
const combos = [];
for (let m = 0; m < 8; m++) combos.push([m & 1 ? 'passage' : 'wall', m & 2 ? 'passage' : 'wall', 'passage', m & 4 ? 'passage' : 'wall']);
let worst = 0, total = 0;
for (let s = 0; s < n; s++) {
  const seed = 1000 + s * 7919;
  const slots = combos[s % 8];
  const t0 = Date.now();
  const shape = RDC.CaveShape(seed, RDC.BIOMES.crystal, { slots });
  const field = shape.buildField();
  const t1 = Date.now();
  const g = shape.grid;
  const mesh = RDC.surfaceNets(field, g.nx, g.ny, g.nz, g.origin, g.h);
  const t2 = Date.now();
  const camAir = shape.sample(shape.cam.x, shape.cam.y, shape.cam.z);
  const fl = shape.floorAt(0, 0);
  // Check that each open passage mouth is reachable in a straight line from the camera.
  const blocked = [];
  for (const sl of shape.slots) {
    if (!sl.open || sl.index === 2) continue;
    const d = RDC.ShapeMath.sub(sl.mouth, shape.cam);
    const hit = shape.raycast(shape.cam, d, 40);
    const L = RDC.ShapeMath.len(d);
    if (hit && hit.t < L - 0.3) blocked.push(sl.name + '@' + hit.t.toFixed(2) + '/' + L.toFixed(2));
  }
  const ms = t2 - t0; worst = Math.max(worst, ms); total += ms;
  console.log(`seed ${seed} slots ${slots.map(k => k[0]).join('')} grid ${g.nx}x${g.ny}x${g.nz}=${g.nx * g.ny * g.nz} field ${t1 - t0}ms mesh ${t2 - t1}ms verts ${mesh.positions.length / 3} tris ${mesh.indices.length / 3} camAir ${camAir.toFixed(2)} floor ${fl && fl.toFixed(2)} pool ${!!shape.pool} lm ${shape.landmark} ${blocked.length ? 'BLOCKED ' + blocked.join(',') : ''}`);
}
console.log(`avg ${(total / n).toFixed(0)}ms worst ${worst}ms`);
