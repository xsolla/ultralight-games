/* Rogue Dice Caves — 3D dice that roll on the cave floor (GDD 10.5).
 * The game decides the numbers first; the roll is played backwards from the
 * final face, so every die rolls without sliding and stops on its number.
 *
 *   const dice = new RDC.Dice3D(parent, floorAt);
 *   dice.throw('player', [{ slot: 0, value: 5 }, ...])   // returns how long it takes
 *   dice.update(dt); dice.clear('player'); dice.dispose(); */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const THREE = root.THREE;
  const SIZE = 0.2, ROUND = 0.17;
  const UP = new THREE.Vector3(0, 1, 0);
  // Which way each face looks; opposite faces add up to 7.
  const FACE = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [1, 0, 0], 5: [-1, 0, 0], 3: [0, 0, 1], 4: [0, 0, -1] };
  const ORDER = [2, 5, 1, 6, 3, 4];   // +x -x +y -y +z -z, the order of a box's materials
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const LOOK = {
    player: { body: ['#f4fbff', '#a9d8f2'], pip: '#0e2a52', glow: 0, row: -0.88, from: 1.9 },
    enemy: { body: ['#5a1420', '#2a0810'], pip: '#ffb27a', glow: 1.5, row: -1.36, from: -1.1 },
  };

  function face(v, look, pipsOnly) {
    const S = 128, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    if (pipsOnly) g.fillStyle = '#000';
    else { g.fillStyle = g.createRadialGradient(S / 2, S / 2, 8, S / 2, S / 2, S * 0.72); g.fillStyle.addColorStop(0, look.body[0]); g.fillStyle.addColorStop(1, look.body[1]); }
    g.fillRect(0, 0, S, S);
    for (const p of PIPS[v]) {
      g.fillStyle = look.pip;
      g.beginPath(); g.arc(S * (0.25 + 0.25 * (p % 3)), S * (0.25 + 0.25 * Math.floor(p / 3)), v === 1 ? 17 : 12.5, 0, Math.PI * 2); g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function box() {
    const g = new THREE.BoxGeometry(1, 1, 1, 8, 8, 8), p = g.attributes.position, n = g.attributes.normal;
    const a = new THREE.Vector3(), q = new THREE.Vector3(), m = 0.5 - ROUND;
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i);
      q.set(Math.max(-m, Math.min(m, a.x)), Math.max(-m, Math.min(m, a.y)), Math.max(-m, Math.min(m, a.z)));
      a.sub(q).normalize();
      n.setXYZ(i, a.x, a.y, a.z);
      p.setXYZ(i, q.x + a.x * ROUND, q.y + a.y * ROUND, q.z + a.z * ROUND);
    }
    return g;
  }

  class Dice3D {
    constructor(parent, floorAt) {
      this.floorAt = floorAt;
      this.shift = 0;   // moves both rows away from the camera (negative) or closer
      this.spread = 0.4;   // metres between neighbours in a row
      this.group = new THREE.Group();
      parent.add(this.group);
      this.trash = [this.geom = box()];
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const shade = new THREE.CanvasTexture(c), flat = new THREE.PlaneGeometry(1, 1);
      this.trash.push(shade, flat);
      this.dice = {};
      for (const side in LOOK) {
        const look = LOOK[side];
        const mats = ORDER.map((v) => {
          const map = face(v, look, false), m = new THREE.MeshStandardMaterial({ map, roughness: 0.28, metalness: 0.05, emissive: '#ffffff', emissiveIntensity: look.glow || 0.22, emissiveMap: look.glow ? face(v, look, true) : map });
          this.trash.push(m, map, m.emissiveMap);
          return m;
        });
        this.dice[side] = [0, 1, 2].map((slot) => {
          const mesh = new THREE.Mesh(this.geom, mats);
          mesh.scale.setScalar(SIZE); mesh.visible = false;
          const sm = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
          this.trash.push(sm);
          const shadow = new THREE.Mesh(flat, sm);
          shadow.rotation.x = -Math.PI / 2; shadow.visible = false; shadow.renderOrder = 2;
          this.group.add(mesh, shadow);
          return { mesh, shadow, slot, t: -1, dur: 1, end: new THREE.Quaternion(), from: new THREE.Vector3(), to: new THREE.Vector3(), axis: new THREE.Vector3(), out: -1 };
        });
      }
      this.q = new THREE.Quaternion(); this.v = new THREE.Vector3();
    }

    throw(side, list) {
      const look = LOOK[side];
      let longest = 0;
      for (const { slot, value } of list) {
        const d = this.dice[side][slot];
        d.t = -0.07 * slot; d.dur = 1.05 + Math.random() * 0.2; d.out = -1;
        d.to.set((slot - 1) * this.spread + (Math.random() - 0.5) * 0.1, 0, look.row + this.shift + (Math.random() - 0.5) * 0.1);
        d.from.set(d.to.x * 0.4 + (Math.random() - 0.5) * 0.9, 0, look.row + this.shift + look.from);
        this.settle(d, value);
        longest = Math.max(longest, d.dur - d.t);
      }
      return longest;
    }
    // The final face up, and the axis it rolls around.
    settle(d, value) {
      this.v.fromArray(FACE[value]);
      d.end.setFromUnitVectors(this.v, UP);
      if (value === 6) d.end.setFromAxisAngle(this.v.set(1, 0, 0), Math.PI);
      d.end.premultiply(this.q.setFromAxisAngle(UP, Math.random() * 6.283));
      this.v.subVectors(d.to, d.from).normalize();
      d.axis.crossVectors(UP, this.v).normalize();
    }
    // Dice that lie on the floor jump and roll a little: outwards, the next time back in.
    kick(side, list) {
      const out = this.kicked = !this.kicked;
      for (const { slot, value } of list) {
        const d = this.dice[side][slot];
        d.t = -0.05 * Math.random(); d.dur = 0.95 + Math.random() * 0.2; d.out = -1;
        d.from.copy(d.mesh.position).setY(0);
        d.to.set((slot - 1) * (this.spread + (out ? 0.4 : 0)), 0, LOOK[side].row + this.shift + (Math.random() - 0.5) * 0.14);
        this.settle(d, value);
      }
    }

    // Shrink the dice away once their numbers are on the screen.
    clear(side, slots) { for (const d of this.dice[side]) if (d.mesh.visible && (!slots || slots.includes(d.slot))) d.out = 0; }

    update(dt) {
      for (const side in this.dice) for (const d of this.dice[side]) {
        if (d.out >= 0) {
          d.out += dt / 0.25;
          const s = Math.max(0, 1 - d.out);
          d.mesh.scale.setScalar(SIZE * s + 1e-4); d.shadow.material.opacity = s;
          if (d.out >= 1) { d.mesh.visible = d.shadow.visible = false; d.out = -1; d.t = -1; }
          continue;
        }
        if (d.t < 0 && d.mesh.visible === false && d.t <= -1) continue;
        if (d.t >= d.dur) continue;
        d.t += dt;
        if (d.t < 0) continue;
        d.mesh.visible = d.shadow.visible = true;
        d.mesh.scale.setScalar(SIZE); d.shadow.material.opacity = 1;
        const k = Math.min(1, d.t / d.dur), left = Math.pow(1 - k, 2.1), dist = d.from.distanceTo(d.to);
        const m = d.mesh;
        m.position.lerpVectors(d.to, d.from, left);
        m.quaternion.setFromAxisAngle(d.axis, -left * dist / (SIZE * 0.62)).multiply(d.end);
        // Rest on the lowest corner, whatever the angle, plus a few dying bounces.
        const e = this.v.set(0, 1, 0).applyQuaternion(this.q.copy(m.quaternion).invert()), c = 0.5 - ROUND;
        const low = (Math.abs(e.x) + Math.abs(e.y) + Math.abs(e.z)) * c + ROUND;
        const f = this.floorAt(m.position.x, m.position.z), floor = f === null || f === undefined ? 0 : f;
        const hop = 0.55 * Math.abs(Math.cos(k * Math.PI * 2.5)) * Math.pow(1 - k, 1.8);
        m.position.y = floor + low * SIZE + hop;
        d.shadow.position.set(m.position.x, floor + 0.012, m.position.z);
        d.shadow.scale.setScalar(SIZE * (1.7 + hop * 2)); d.shadow.material.opacity = 1 - Math.min(0.7, hop * 1.5);
      }
    }

    dispose() { if (this.group.parent) this.group.parent.remove(this.group); for (const x of this.trash) x.dispose(); }
  }

  RDC.Dice3D = Dice3D;
})(typeof window !== 'undefined' ? window : globalThis);
