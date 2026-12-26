import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Pigeons that feed on the road and fly up when something comes near, and kites circling overhead. Only for looks. */
const FLOCKS = 6, EACH = 16, KITES = 7, CELL = 55;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
const chance = (a, b, c = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };

export class Birds {
  constructor(scene, city) {
    this.city = city; this.flown = new Map();
    const body = new THREE.SphereGeometry(0.075, 8, 6); body.scale(1.9, 1, 1); body.translate(0, 0.13, 0);
    const head = new THREE.SphereGeometry(0.042, 7, 5); head.translate(0.14, 0.21, 0);
    const tail = new THREE.BoxGeometry(0.13, 0.015, 0.07); tail.translate(-0.18, 0.12, 0);
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0.09, 0, 0, -0.09, 0, 0, -0.03, 0, 0.3, 0.09, 0, 0, -0.03, 0, 0.3, 0.05, 0, 0.25], 3)); wing.computeVertexNormals();
    const n = FLOCKS * EACH + KITES, look = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: THREE.DoubleSide });
    const add = (g, count) => { const m = new THREE.InstancedMesh(g, look, count); m.count = 0; m.frustumCulled = false; scene.add(m); return m; };
    this.body = add(mergeGeometries([body, head, tail]), n); this.wings = add(wing, n * 2);
    this.grey = ['#6d7480', '#8b929c', '#565c68', '#a9a39c'].map((c) => new THREE.Color(c)); this.brown = new THREE.Color('#4a3526');
  }
  update(world, time) {
    const eye = world.walker || world.ego, movers = [world.ego, ...world.near.filter((a) => a.away < 90 && a.route)];
    let n = 0, w = 0;
    const bird = (x, y, z, h, size, flap, colour) => {
      Q.setFromEuler(E.set(0, h, 0)); M.compose(P.set(x, y, z), Q, S.setScalar(size));
      this.body.setMatrixAt(n, M); this.body.setColorAt(n++, colour);
      for (const side of [1, -1]) {
        if (flap === null) continue;
        const T = new THREE.Matrix4().makeRotationX(-side * flap); T.multiply(new THREE.Matrix4().makeScale(1, 1, side)); T.setPosition(0, 0.16, 0);
        this.wings.setMatrixAt(w, T.premultiply(M)); this.wings.setColorAt(w++, colour);
      }
    };
    // A flock belongs to a spot of the map; it is found again whenever you come back.
    const cx = Math.round(eye.x / CELL), cy = Math.round(eye.y / CELL);
    let flocks = 0;
    for (let i = cx - 2; i <= cx + 2; i++) for (let j = cy - 2; j <= cy + 2; j++) {
      if (chance(i, j) > 0.42 || flocks >= FLOCKS) continue;
      const key = i + ',' + j;
      let f = this.flown.get(key);
      if (!f) {
        const q = this.city.nearest(i * CELL, j * CELL); if (Math.abs(q.d) > 40) continue;
        const side = Math.sign(q.d) || 1, c = q.st.pose(q.s, side * (q.st.halfWidth(q.s, side) - 0.6)); this.flown.set(key, f = { x: c.x, y: c.y, since: -1 });
      }
      flocks++;
      if (f.since > time) f.since = -1;
      if (f.since < 0 && movers.some((o) => Math.hypot(o.x - f.x, o.y - f.y) < 5 + Math.abs(o.v || 0) * 0.9 && Math.abs(o.v || 0) > 1)) f.since = time;
      const t = f.since < 0 ? -1 : time - f.since;
      if (t > 14) { if (Math.hypot(eye.x - f.x, eye.y - f.y) > 45) f.since = -1; continue; }
      for (let k = 0; k < EACH; k++) {
        const a = chance(i, j, k + 1) * 6.283, r = 0.4 + 2.4 * chance(j, i, k + 9), late = chance(k, i, j) * 0.5, colour = this.grey[k % 4];
        const x = f.x + Math.cos(a) * r, y = f.y + Math.sin(a) * r, u = Math.max(0, t - late);
        if (t < 0 || u === 0) { bird(x, Math.max(0, Math.sin(time * 3 + k * 2)) * 0.02, -y, a + Math.floor(time * 0.4 + k) * 1.3, 1, null, colour); continue; }
        const go = chance(i, j, 77) * 6.283 + 0.12 * u * (k % 2 ? 1 : 0.6), far = 1.5 * u + 0.42 * u * u;
        bird(x + Math.cos(go) * far, Math.min(26, 2.9 * u + 0.1 * k * Math.min(1, u)), -(y + Math.sin(go) * far), go, 1, Math.sin(time * 34 + k) * 0.95, colour);
      }
    }
    for (let k = 0; k < KITES; k++) {
      const r = 22 + k * 9, a = time * (0.16 + 0.02 * k) * (k % 2 ? 1 : -1) + k * 2.1, x = Math.round(eye.x / 260) * 260 + 60 * Math.cos(k * 2.4), y = Math.round(eye.y / 260) * 260 + 60 * Math.sin(k * 2.4);
      bird(x + Math.cos(a) * r, 44 + k * 5, -(y + Math.sin(a) * r), a + (k % 2 ? 1.571 : -1.571), 4.2, 0.12 + 0.1 * Math.sin(time * 0.9 + k), this.brown);
    }
    for (const [m, c] of [[this.body, n], [this.wings, w]]) { m.count = c; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
