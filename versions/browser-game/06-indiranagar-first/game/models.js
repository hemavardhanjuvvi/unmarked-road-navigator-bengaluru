import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Every road user, modelled in code. x forward, y up, z to the right; origin on the ground at the middle. */
const paint = (g, colour) => {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const c = new THREE.Color(colour), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz); g.translate(x, y, z); return g; };
const box = (c, w, h, d, x, y, z, rz = 0) => at(paint(new THREE.BoxGeometry(w, h, d), c), x, y, z, 0, 0, rz);
const ball = (c, r, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = paint(new THREE.SphereGeometry(r, 12, 9), c); g.scale(sx, sy, sz); return at(g, x, y, z); };
const limb = (c, r, len, x, y, z, rz = 0, rx = 0) => at(paint(new THREE.CapsuleGeometry(r, len, 3, 8), c), x, y, z, rx, 0, rz);
/** A side outline given width, with rounded edges. */
const side = (c, pts, width, bevel = 0.05, z = 0) => {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  return paint(at(g, 0, 0, z - width / 2 + bevel), c);
};
const wheel = (r, w, x, z) => [at(paint(new THREE.CylinderGeometry(r, r, w, 18), '#17171a'), x, r, z, Math.PI / 2), at(paint(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 10), '#8d9196'), x, r, z, Math.PI / 2)];
const wheels = (r, w, xs, z) => xs.flatMap((x) => [...wheel(r, w, x, z), ...wheel(r, w, x, -z)]);
const SKIN = '#8a5a3c', HAIR = '#15100e', GLASS = '#1b2830', W = '#ffffff';

const rider = (x, y, helmet, z = 0) => [
  limb('#2b3140', 0.09, 0.34, x + 0.2, y + 0.02, z + 0.13, Math.PI / 2 - 0.2), limb('#2b3140', 0.09, 0.34, x + 0.2, y + 0.02, z - 0.13, Math.PI / 2 - 0.2),
  limb('#2b3140', 0.07, 0.34, x + 0.36, y - 0.24, z + 0.15, 0.2), limb('#2b3140', 0.07, 0.34, x + 0.36, y - 0.24, z - 0.15, 0.2),
  limb(SKIN, 0.05, 0.42, x + 0.3, y + 0.36, z + 0.21, 1.05), limb(SKIN, 0.05, 0.42, x + 0.3, y + 0.36, z - 0.21, 1.05),
  ball(SKIN, 0.12, x + 0.08, y + 0.78, z), ball(helmet, 0.145, x + 0.05, y + 0.83, z)];
const shirt = (x, y, z = 0) => limb(W, 0.17, 0.3, x + 0.03, y + 0.36, z, -0.15);

/** [parts that take the paint colour, parts that keep their own] and lamp positions [x, y, z] front, rear. */
export const MODELS = {
  auto: { tints: ['#1f7a3c', '#23803f', '#1b6e36', '#2a8a45'], paint: [
    side(W, [[-1.25, 0.32], [0.55, 0.32], [1.1, 0.42], [1.25, 0.75], [0.95, 1.02], [0.55, 0.62], [-0.45, 0.62], [-0.55, 1.02], [-1.3, 1.02]], 1.24)],
  own: [side('#f2c21a', [[-1.32, 1.0], [-0.95, 1.0], [-0.9, 1.45], [0.62, 1.5], [0.98, 1.0], [1.04, 1.02], [0.72, 1.62], [0.4, 1.76], [-0.95, 1.74], [-1.3, 1.5]], 1.3),
    side(GLASS, [[0.98, 1.03], [1.0, 1.03], [0.7, 1.56], [0.68, 1.56]], 1.1, 0.01), box('#3a2a22', 0.45, 0.35, 1.05, -0.62, 0.78, 0), box('#3a2a22', 0.3, 0.3, 0.5, 0.2, 0.72, 0),
    limb('#a8906a', 0.17, 0.3, 0.2, 1.06, 0), ball(SKIN, 0.12, 0.24, 1.42, 0), ball(HAIR, 0.125, 0.21, 1.46, 0), box('#d9d9d9', 0.03, 0.12, 0.45, -1.33, 0.5, 0),
    ball('#e8e8e8', 0.1, 1.2, 0.78, 0), ...wheels(0.24, 0.12, [-0.85], 0.56), ...wheel(0.24, 0.12, 0.98, 0)], lamps: [[1.28, 0.78, 0], [-1.35, 0.72, 0.5]] },
  bike: { tints: ['#8f2b2b', '#2f4d80', '#d8d8d4', '#3c5a4a', '#22242a', '#6f7680', '#b9a27a'], paint: [side(W, [[0.0, 0.62], [0.5, 0.74], [0.42, 0.92], [0.05, 0.86]], 0.26, 0.05), shirt(-0.2, 0.86)],
  own: [box('#15161a', 0.75, 0.1, 0.26, -0.38, 0.84, 0), box('#3b3d42', 0.42, 0.32, 0.24, 0.08, 0.45, 0), limb('#9a9da3', 0.035, 0.62, 0.62, 0.66, 0.08, 0.42), limb('#9a9da3', 0.035, 0.62, 0.62, 0.66, -0.08, 0.42),
    limb('#1a1a1a', 0.025, 0.6, 0.45, 1.05, 0, 0, Math.PI / 2), limb('#b9bcc2', 0.045, 0.6, -0.42, 0.36, 0.17, 1.5), ball('#eeeeee', 0.1, 0.6, 0.92, 0), box('#a11', 0.05, 0.08, 0.16, -0.8, 0.82, 0),
    ...wheel(0.3, 0.1, 0.7, 0), ...wheel(0.3, 0.12, -0.62, 0), ...rider(-0.2, 0.86, '#23262e')], lamps: [[0.7, 0.92, 0], [-0.84, 0.82, 0]] },
  scooter: { tints: ['#dcdcd8', '#9c2a2a', '#34557f', '#4a4f57', '#26282c', '#8b9095'], paint: [side(W, [[-0.75, 0.42], [-0.05, 0.36], [0.02, 0.72], [-0.72, 0.8], [-0.85, 0.65]], 0.36, 0.08), side(W, [[0.42, 0.3], [0.62, 0.3], [0.5, 0.98], [0.36, 0.95]], 0.4, 0.06), shirt(-0.2, 0.86)],
  own: [box('#1b1b1e', 0.75, 0.1, 0.3, -0.36, 0.84, 0), box('#2a2b2e', 0.5, 0.06, 0.34, 0.2, 0.33, 0), limb('#1a1a1a', 0.03, 0.55, 0.42, 1.08, 0, 0, Math.PI / 2), ball('#f4f4ee', 0.09, 0.56, 0.86, 0), box('#a11', 0.05, 0.08, 0.2, -0.87, 0.7, 0),
    ...wheel(0.23, 0.1, 0.62, 0), ...wheel(0.23, 0.11, -0.6, 0), ...rider(-0.2, 0.86, '#8d9299')], lamps: [[0.64, 0.86, 0], [-0.9, 0.7, 0]] },
  pillion: { tints: ['#d9405f', '#e89b2c', '#3fa07a', '#f1efe6', '#8d5bb5'], paint: [shirt(-0.52, 0.9)], own: rider(-0.52, 0.9, HAIR) },
  car: { tints: ['#f2f2f0', '#f2f2f0', '#c3c6ca', '#a9adb2', '#4a4e54', '#2b2d31', '#7e1d20', '#27426b', '#ecebe6'], paint: [
    side(W, [[-1.92, 0.3], [1.9, 0.3], [1.95, 0.55], [1.85, 0.78], [0.95, 0.94], [-1.75, 0.96], [-1.95, 0.8]], 1.66, 0.09), side(W, [[-1.45, 1.42], [-0.1, 1.46], [0.12, 1.42], [-0.1, 1.5], [-1.35, 1.49]], 1.36, 0.06)],
  own: [side(GLASS, [[-1.72, 0.94], [0.92, 0.94], [0.18, 1.43], [-1.42, 1.44]], 1.44, 0.06), box('#141518', 3.7, 0.16, 1.58, 0, 0.27, 0), box('#141518', 0.06, 0.16, 1.0, 1.96, 0.5, 0),
    box('#eef4f8', 0.12, 0.13, 0.34, 1.86, 0.7, 0.6), box('#eef4f8', 0.12, 0.13, 0.34, 1.86, 0.7, -0.6), box('#a01313', 0.08, 0.18, 0.3, -1.94, 0.76, 0.62), box('#a01313', 0.08, 0.18, 0.3, -1.94, 0.76, -0.62),
    box('#f0f0ea', 0.03, 0.11, 0.46, -2.0, 0.52, 0), box('#222', 0.12, 0.12, 0.2, 0.62, 1.0, 0.9), box('#222', 0.12, 0.12, 0.2, 0.62, 1.0, -0.9), ...wheels(0.3, 0.2, [1.22, -1.22], 0.76)], lamps: [[1.98, 0.7, 0.6], [-2.0, 0.76, 0.62]] },
  bus: { tints: ['#c5281c', '#1d6fb0', '#2c8a4b', '#d8741a'], paint: [side(W, [[-4.95, 0.45], [4.85, 0.45], [4.98, 1.3], [4.9, 1.45], [-4.95, 1.45]], 2.48, 0.08), side(W, [[-4.95, 2.45], [4.78, 2.45], [4.6, 2.95], [-4.85, 2.98]], 2.48, 0.1)],
  own: [side(GLASS, [[-4.86, 1.4], [4.86, 1.4], [4.72, 2.5], [-4.86, 2.5]], 2.38, 0.03), ...[-4, -2.8, -1.6, -0.4, 0.8, 2, 3.2].map((x) => box('#e8e2d0', 0.1, 1.05, 2.46, x, 1.95, 0)), box('#e8c33a', 9.8, 0.14, 2.52, 0, 1.2, 0),
    box('#f5e9b8', 0.06, 0.32, 1.7, 4.76, 2.68, 0), box('#141518', 9.6, 0.25, 2.3, 0, 0.42, 0), box('#eef4f8', 0.08, 0.2, 0.32, 4.98, 0.85, 0.9), box('#eef4f8', 0.08, 0.2, 0.32, 4.98, 0.85, -0.9),
    box('#a01313', 0.06, 0.3, 0.2, -5.0, 1.0, 1.05), box('#a01313', 0.06, 0.3, 0.2, -5.0, 1.0, -1.05), box('#b9b9b9', 6, 0.06, 1.6, -0.6, 3.1, 0), ...wheels(0.5, 0.32, [3.2, -2.9], 1.05)], lamps: [[5.05, 0.85, 0.9], [-5.05, 1.0, 1.05]] },
  truck: { tints: ['#d8561c', '#2467a8', '#e0a91e', '#b02a2a'], paint: [side(W, [[2.05, 0.6], [3.65, 0.6], [3.72, 1.5], [2.05, 1.5]], 2.3, 0.08), side(W, [[2.0, 2.3], [3.5, 2.3], [3.95, 2.75], [2.0, 2.75]], 2.36, 0.08), ...[-3.6, -2.4, -1.2, 0, 1.2].map((x) => box(W, 0.14, 1.5, 2.42, x, 1.85, 0)), box(W, 5.6, 0.16, 2.42, -0.95, 1.15, 0), box(W, 5.6, 0.16, 2.42, -0.95, 2.58, 0)],
  own: [side(GLASS, [[2.1, 1.48], [3.68, 1.48], [3.52, 2.34], [2.1, 2.34]], 2.2, 0.03), box('#6e4a2b', 5.6, 1.4, 2.3, -0.95, 1.85, 0), box('#e9d24b', 0.04, 0.3, 1.9, -3.78, 1.5, 0), box('#cc2f2f', 0.05, 0.12, 2.2, -3.78, 1.15, 0), box('#2a8f55', 0.05, 0.12, 2.2, -3.78, 2.3, 0),
    limb('#97804f', 0.75, 3.6, -0.95, 2.45, 0, Math.PI / 2), box('#141518', 7.0, 0.3, 1.2, -0.1, 0.75, 0), box('#e9d24b', 0.05, 0.28, 1.8, 3.98, 2.55, 0), box('#ddd', 0.1, 0.22, 2.2, 3.74, 0.72, 0),
    box('#eef4f8', 0.08, 0.2, 0.3, 3.76, 1.05, 0.85), box('#eef4f8', 0.08, 0.2, 0.3, 3.76, 1.05, -0.85), ...wheels(0.5, 0.34, [2.75, -1.9, -3.0], 0.98)], lamps: [[3.82, 1.05, 0.85], [-3.82, 0.95, 1.0]] },
  cycle: { tints: ['#eee', '#7a93b8', '#caa06a', '#8fb08a'], paint: [shirt(-0.2, 0.92)], own: [limb('#222', 0.025, 0.6, 0.05, 0.6, 0, 0.7), limb('#222', 0.025, 0.55, 0.1, 0.8, 0, 1.5), limb('#222', 0.025, 0.55, 0.5, 0.65, 0, 0.35), limb('#222', 0.02, 0.4, 0.42, 1.0, 0, 0, Math.PI / 2),
    ...[0.55, -0.5].map((x) => at(paint(new THREE.TorusGeometry(0.31, 0.022, 6, 20), '#111'), x, 0.33, 0)), ...rider(-0.2, 0.92, HAIR)] },
  cart: { tints: ['#2f7fb5', '#3a9a5b', '#b5452f'], paint: [box(W, 1.7, 0.12, 1.0, 0, 0.8, 0), box(W, 1.7, 0.08, 1.15, 0, 2.05, 0)], own: [...[[0.8, 0.45], [0.8, -0.45], [-0.8, 0.45], [-0.8, -0.45]].map(([x, z]) => box('#6b4a2c', 0.05, 1.25, 0.05, x, 1.42, z)),
    ...[...Array(18)].map((_, i) => ball(['#e8641b', '#e6b422', '#6fa53a', '#c22f2f'][i % 4], 0.13, -0.62 + (i % 6) * 0.25, 0.94 + (i % 2) * 0.05, -0.32 + Math.floor(i / 6) * 0.32)), ...wheels(0.36, 0.06, [0.5, -0.5], 0.54)] },
};
MODELS.tea = { tints: ['#2f6fb0', '#c8452f', '#3a8a57'], paint: [box(W, 1.8, 0.85, 0.9, 0, 0.45, 0), at(paint(new THREE.BoxGeometry(2.3, 0.05, 1.7), W), 0, 2.15, 0, 0.12)],
  own: [...[[0.85, 0.42], [0.85, -0.42], [-0.85, 0.42], [-0.85, -0.42]].map(([x, z]) => box('#5d5148', 0.05, 1.3, 0.05, x, 1.5, z)), box('#b9bdc0', 1.84, 0.05, 0.96, 0, 0.9, 0), box('#2b2b2b', 0.4, 0.1, 0.4, -0.5, 0.97, 0),
    at(paint(new THREE.CylinderGeometry(0.15, 0.19, 0.22, 12), '#c9ced2'), -0.5, 1.13, 0), limb('#c9ced2', 0.02, 0.14, -0.3, 1.17, 0, -0.9), ...[0, 1, 2, 3, 4].map((i) => at(paint(new THREE.CylinderGeometry(0.035, 0.028, 0.09, 8), '#b5713a'), 0.05 + i * 0.11, 0.97, 0.25)),
    ...[0, 1, 2].map((i) => at(paint(new THREE.CylinderGeometry(0.09, 0.09, 0.24, 10), ['#d9a441', '#c96a3a', '#e7d9b4'][i]), 0.2 + i * 0.24, 1.05, -0.2)), box('#8a6a4a', 0.32, 0.4, 0.32, 1.35, 0.2, 0.3)] };
MODELS.ambulance = { tints: ['#fbfbf8'], paint: [side(W, [[-2.45, 0.4], [2.4, 0.4], [2.48, 0.95], [1.75, 1.2], [1.05, 2.05], [-2.4, 2.2], [-2.5, 1.9]], 1.84, 0.08)],
  own: [side(GLASS, [[1.66, 1.22], [1.08, 1.96], [0.98, 1.96], [1.4, 1.22]], 1.7, 0.03), side(GLASS, [[0.2, 1.25], [1.25, 1.25], [0.9, 1.85], [0.2, 1.88]], 1.87, 0.02), box(GLASS, 0.04, 0.55, 1.3, -2.52, 1.6, 0),
    box('#c81e1e', 4.6, 0.2, 1.9, -0.1, 1.02, 0), box('#e8b51c', 4.6, 0.07, 1.905, -0.1, 0.84, 0), box('#1f4fa8', 0.45, 0.45, 1.9, -1.2, 1.55, 0), box('#ffffff', 0.12, 0.36, 1.92, -1.2, 1.55, 0), box('#ffffff', 0.36, 0.12, 1.92, -1.2, 1.55, 0),
    box('#222', 0.3, 0.14, 1.3, 0.75, 2.22, 0), box('#141518', 4.7, 0.2, 1.7, 0, 0.36, 0), box('#eef4f8', 0.1, 0.16, 0.34, 2.45, 0.8, 0.66), box('#eef4f8', 0.1, 0.16, 0.34, 2.45, 0.8, -0.66), box('#a01313', 0.06, 0.3, 0.16, -2.52, 0.9, 0.78), box('#a01313', 0.06, 0.3, 0.16, -2.52, 0.9, -0.78),
    ...wheels(0.33, 0.22, [1.55, -1.5], 0.83)], lamps: [[2.5, 0.8, 0.66], [-2.55, 0.9, 0.78]] };
MODELS.police = { tints: ['#f5f5f2'], paint: MODELS.car.paint, own: [...MODELS.car.own, box('#d81e1e', 0.25, 0.14, 0.5, -0.6, 1.58, 0.32), box('#1b3fd0', 0.25, 0.14, 0.5, -0.6, 1.58, -0.32), box('#1d3f8f', 3.3, 0.16, 1.7, 0, 0.62, 0), box('#c8202a', 3.3, 0.07, 1.7, 0, 0.5, 0)], lamps: MODELS.car.lamps };

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), E3 = new THREE.Euler(), C = new THREE.Color();

/** Draws all road users with one instanced mesh per kind and part. */
export class Crowd {
  constructor(scene, people) {
    this.kinds = {}; this.people = people; this.last = 0;
    const add = (g, mat, n) => { const m = new THREE.InstancedMesh(g, mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    for (const [kind, k] of Object.entries(MODELS)) {
      const n = 90;
      this.kinds[kind] = { ...k, tints: k.tints.map((c) => new THREE.Color(c)),
        paint: add(mergeGeometries(k.paint), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }), n),
        own: add(mergeGeometries(k.own), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05 }), n) };
    }
    // a pothole is a painted patch: loose gravel round it, a broken edge, dark on the sunny side, wet mud in the middle
    const disc = new THREE.PlaneGeometry(1, 1); disc.rotateX(-Math.PI / 2);
    const pit = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const edge = (g, r, k) => { g.beginPath(); for (let i = 0; i <= 60; i++) { const t = i / 60 * Math.PI * 2, f = r * (1 + k * (0.09 * Math.sin(3 * t + 1) + 0.06 * Math.sin(7 * t) + 0.035 * Math.sin(17 * t + 2))); g.lineTo(128 + Math.cos(t) * f, 128 + Math.sin(t) * f); } g.closePath(); };
    const speck = (g, n, r, tones) => { for (let i = 0; i < n; i++) { const t = i * 2.39996, d = r * Math.sqrt(((i * 7919) % n) / n); g.fillStyle = tones[i % tones.length]; g.fillRect(128 + Math.cos(t) * d, 128 + Math.sin(t) * d, 1.5 + (i % 4), 1.5 + (i % 3)); } };
    const hole = pit((g) => { edge(g, 108, 1); g.fillStyle = '#3d352d'; g.fill(); g.clip(); speck(g, 900, 120, ['#4d443a', '#2c2620', '#6a5d4e', '#38312a']); g.filter = 'blur(7px)'; edge(g, 58, 2); g.fillStyle = '#231e1acc'; g.fill(); g.lineWidth = 16; g.strokeStyle = '#120f0ddd'; g.beginPath(); g.arc(128, 128, 110, Math.PI * 0.95, Math.PI * 1.75); g.stroke(); g.filter = 'none'; edge(g, 107, 1); g.lineWidth = 3; g.strokeStyle = '#8a7f72'; g.stroke(); });
    const rim = pit((g) => { const q = g.createRadialGradient(128, 128, 60, 128, 128, 126); q.addColorStop(0, '#6f6252cc'); q.addColorStop(0.6, '#6f625277'); q.addColorStop(1, '#6f625200'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); speck(g, 420, 118, ['#8b7f70', '#57504a', '#a39684']); });
    this.holeMat = new THREE.MeshStandardMaterial({ map: hole, transparent: true, depthWrite: false, roughness: 0.95 });
    this.holes = add(disc, this.holeMat, 260); this.holes.renderOrder = 2;
    this.rims = add(disc.clone(), new THREE.MeshStandardMaterial({ map: rim, transparent: true, depthWrite: false, roughness: 1 }), 260); this.rims.renderOrder = 1;
    this.holes.castShadow = this.rims.castShadow = false;
    this.lamps = add(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), 400);
    this.lamps.castShadow = false;
  }
  update(world, alpha, time, night) {
    const { ego } = world, n = {}, gone = Math.min(0.1, Math.max(0, time - this.last)); this.last = time;
    this.people.begin();
    let holes = 0, lamps = 0;
    for (const a of world.walker ? [world.walker, ...world.near] : world.near) {
      if (a.away > 175) continue;
      const f = a.px === undefined || Math.hypot(a.x - a.px, a.y - a.py) > 2 ? 1 : alpha;
      const x = a.px === undefined ? a.x : a.px + (a.x - a.px) * f, y = a.py === undefined ? a.y : a.py + (a.y - a.py) * f;
      const h = a.ph === undefined ? a.heading : a.ph + Math.atan2(Math.sin(a.heading - a.ph), Math.cos(a.heading - a.ph)) * f;
      if (a.kind === 'pothole') {
        if (holes >= 260) continue;
        Q.setFromAxisAngle(Y, h);
        this.rims.setMatrixAt(holes, M.compose(P.set(x, 0.035, -y), Q, new THREE.Vector3(a.L * 1.7, 1, a.W * 1.7)));
        this.holes.setMatrixAt(holes++, M.compose(P.set(x, 0.05, -y), Q, new THREE.Vector3(a.L * 1.15, 1, a.W * 1.15)));
        continue;
      }
      if (a.kind === 'pedestrian' || a.kind === 'cow') {
        const v = Math.hypot(a.vx || 0, a.vy || 0), down = a.kind === 'pedestrian' && a.down > 0 ? Math.min(1, a.down) : 0;
        a.walked = (a.walked ?? (a.phase || 0)) + v * gone;
        E3.set(0, h, -1.45 * down, 'YXZ'); Q.setFromEuler(E3);
        const beast = a.animal || 'cow', size = beast === 'dog' ? 1.05 + 0.2 * ((a.tint * 7) % 1) : beast === 'calf' ? 0.55 : a.kind === 'cow' ? 0.95 + 0.12 * ((a.tint * 7) % 1) : 0.92 + 0.08 * ((a.tint * 13) % 1);
        this.people.add(a.kind !== 'cow' ? 'person' : beast === 'calf' ? 'cow' : beast, a.tint || 0, M.compose(P.set(x, 0.12 * down, -y), Q, new THREE.Vector3(size, size, size)), a.walked / (beast === 'calf' ? 0.55 : 1), v > 0.15 && !down);
        continue;
      }
      const kind = a.police ? 'police' : a.ambulance ? 'ambulance' : a.kind === 'cart' && a.tint < 0.45 ? 'tea' : a.scooter ? 'scooter' : a.kind, k = this.kinds[kind], i = n[kind] || 0, speed = Math.hypot(a.vx || 0, a.vy || 0);
      if (!k || i >= k.paint.instanceMatrix.count) continue;
      n[kind] = i + 1;
      E3.set(a.kind === 'bike' || a.kind === 'cycle' ? clampLean((a.vd || 0) * 0.12) : 0, h, 0, 'YXZ');
      const reach = (a.L || 2) * 0.32, cx = Math.cos(h) * reach, cy = Math.sin(h) * reach, front = a.parked ? 0 : world.street.lift(x + cx, y + cy), back = a.parked ? 0 : world.street.lift(x - cx, y - cy);
      E3.z = Math.atan2(front - back, reach * 2);                         // over a speed breaker the front goes up first
      Q.setFromEuler(E3);
      M.compose(P.set(x, (front + back) / 2, -y), Q, ONE);
      k.paint.setMatrixAt(i, M); k.own.setMatrixAt(i, M);
      k.paint.setColorAt(i, k.tints[Math.floor(a.tint * k.tints.length)]);
      if (a.kind === 'bike') for (let r = 1; r < +a.riders; r++) {
        const pk = this.kinds.pillion, j = n.pillion || 0; if (j >= 90) break; n.pillion = j + 1;
        const T = new THREE.Matrix4().makeTranslation(-(r - 1) * 0.28, 0, 0).premultiply(M);
        pk.paint.setMatrixAt(j, T); pk.own.setMatrixAt(j, T); pk.paint.setColorAt(j, pk.tints[Math.floor(a.tint * 97 + r) % 5]);
      }
      if ((a.police || a.ambulance) && lamps < 396) for (const s of [1, -1]) if ((Math.floor(time * 5) % 2 ? 1 : -1) === s) {
        P.set(a.police ? -0.6 : 0.75, a.police ? 1.68 : 2.36, (a.police ? 0.32 : 0.5) * s).applyMatrix4(M); this.lamps.setColorAt(lamps, C.set(s > 0 ? '#ff1c10' : '#2050ff').multiplyScalar(9)); this.lamps.setMatrixAt(lamps++, new THREE.Matrix4().makeScale(2, 2, 2).setPosition(P));
      }
      if (night && k.lamps && !a.parked && lamps < 392) k.lamps.forEach(([lx, ly, lz], j) => { for (const s of lz ? [1, -1] : [1]) {
        P.set(lx, ly, lz * s).applyMatrix4(M);
        this.lamps.setColorAt(lamps, C.set(j ? '#ff2418' : '#fff0c8').multiplyScalar(j ? 2 : 5));
        this.lamps.setMatrixAt(lamps++, new THREE.Matrix4().makeTranslation(P.x, P.y, P.z));
      } });
    }
    if (world.stopped) { // the officer stands at the driver's window (right-hand drive)
      const c = Math.cos(ego.heading), t = Math.sin(ego.heading);
      Q.setFromAxisAngle(Y, ego.heading + Math.PI / 2);
      this.people.add('officer', 0, M.compose(P.set(ego.x + c * 0.4 + t * 1.65, 0, -(ego.y + t * 0.4 - c * 1.65)), Q, ONE), 0, false);
    }
    this.people.end();
    for (const kind in this.kinds) for (const m of [this.kinds[kind].paint, this.kinds[kind].own]) { m.count = n[kind] || 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    for (const [m, c] of [[this.holes, holes], [this.rims, holes], [this.lamps, lamps]]) { m.count = c; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
}
const clampLean = (x) => Math.max(-0.35, Math.min(0.35, x));

/** The player's car, from the model in cad/ (see tools/make_car.py). No logos. */
export async function loadCar(url) {
  const data = await (await fetch(url)).json();
  const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  const look = [
    new THREE.MeshPhysicalMaterial({ color: '#a80f1c', metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: '#0d0d0f', roughness: 0.6 }), new THREE.MeshPhysicalMaterial({ color: '#06090c', roughness: 0.04, metalness: 0.2, clearcoat: 1 }),
    new THREE.MeshStandardMaterial({ color: '#111113', roughness: 0.85 }), new THREE.MeshStandardMaterial({ color: '#8b9097', metalness: 0.85, roughness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#eaf3ff', emissiveIntensity: 1.2 }), new THREE.MeshStandardMaterial({ color: '#7a0808', emissive: '#ff1410', emissiveIntensity: 0.35 }),
    new THREE.MeshStandardMaterial({ color: '#101418', roughness: 0.2 }), new THREE.MeshStandardMaterial({ color: '#224422' })];
  const car = new THREE.Group(), body = new THREE.Group(), wheel = new THREE.Group();
  for (const g of data.groups) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(bytes(g.p)), (v) => v / 1000), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bytes(g.n)), 3, true));
    geo.setIndex(new THREE.BufferAttribute(g.wide ? new Uint32Array(bytes(g.i)) : new Uint16Array(bytes(g.i)), 1));
    const m = new THREE.Mesh(geo, look[g.colour]);
    m.castShadow = m.receiveShadow = true;
    (g.part === 'wheel' ? wheel : body).add(m);
  }
  car.add(body);
  const hubs = [[1.445, -0.818], [1.445, 0.818], [-1.445, -0.818], [-1.445, 0.818]].map(([x, z]) => {
    const hub = new THREE.Group(), w = wheel.clone();
    hub.position.set(x, 0.356, z); if (z > 0) w.rotation.y = Math.PI;
    const spin = new THREE.Group(); spin.add(w); hub.add(spin); car.add(hub);
    return { hub, spin, front: x > 0 };
  });
  return { car, body, hubs, look };
}
