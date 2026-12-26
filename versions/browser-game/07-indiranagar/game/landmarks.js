import * as THREE from 'three';
import { MODELS } from './models.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Places people know, in simple shapes of our own on the mapped outlines: not surveyed models. */
const col = (c) => new THREE.Color(c);
const NAMES = ['KRISHNA RAJENDRA MARKET', 'KSR BENGALURU', 'KEMPEGOWDA BUS STATION', 'TOWN HALL'];
const LOCAL = ['ಕೃಷ್ಣರಾಜೇಂದ್ರ ಮಾರುಕಟ್ಟೆ', 'ಕೆಎಸ್‌ಆರ್ ಬೆಂಗಳೂರು', 'ಕೆಂಪೇಗೌಡ ಬಸ್ ನಿಲ್ದಾಣ', 'ಪುರಭವನ'];

/** Local axes of a building's longest side: x along it, z across. */
const axes = ({ h, u, v }) => { const c = Math.cos(h), n = Math.sin(h); return (x, y, z) => [u * c - v * n + x * c + z * n, y, -(u * n + v * c + x * n - z * c)]; };
const turned = (at) => (x, y, z) => at(z, y, -x);
const ring = (q, at, x, z, y0, r0, y1, r1, n, tone) => { for (let i = 0; i < n; i++) { const p = (t, r, y) => at(x + Math.cos(t) * r, y, z + Math.sin(t) * r), a = i / n * 6.2832, b = (i + 1) / n * 6.2832; q.quad(p(b, r0, y0), p(a, r0, y0), p(a, r1, y1), p(b, r1, y1), undefined, tone); } };
const onion = (q, at, x, z, y, r, tone, tip) => { const f = (t) => r * (t < 0.35 ? 0.82 + 0.26 * Math.sin(t / 0.35 * 1.57) : 1.08 * Math.cos((t - 0.35) / 0.65 * 1.54) ** 0.8); ring(q, at, x, z, y - r * 0.5, r * 0.85, y, r * 0.85, 20, tone); for (let k = 0; k < 12; k++) ring(q, at, x, z, y + r * 1.6 * k / 12, f(k / 12), y + r * 1.6 * (k + 1) / 12, f((k + 1) / 12), 20, tone); q.box(at, r * 0.08, r * 0.6, r * 0.08, x, y + r * 1.55, z, tip); };
const gable = (q, at, L, H, y, x0, z, d, roof, wall) => { const p = (x, yy, zz) => at(x0 + x, yy, z + zz); q.quad(p(-L / 2, y, d / 2), p(L / 2, y, d / 2), p(L / 2, y + H, 0), p(-L / 2, y + H, 0), undefined, roof); q.quad(p(L / 2, y, -d / 2), p(-L / 2, y, -d / 2), p(-L / 2, y + H, 0), p(L / 2, y + H, 0), undefined, roof); q.tri(p(L / 2, y, d / 2), p(L / 2, y, -d / 2), p(L / 2, y + H, 0), [0, 0], [0, 0], [0, 0], wall); q.tri(p(-L / 2, y, -d / 2), p(-L / 2, y, d / 2), p(-L / 2, y + H, 0), [0, 0], [0, 0], [0, 0], wall); };
const arches = (q, at, L, z, s, y, h, step, dark, trim) => { for (let x = -L / 2 + step / 2; x < L / 2; x += step) { q.box(at, step * 0.6, h * 0.72, 0.2, x, y, z + s * 0.06, dark); for (let k = 0; k < 4; k++) q.box(at, step * 0.6 * Math.cos((k + 0.5) / 4 * 1.5), h * 0.07, 0.2, x, y + h * (0.72 + k * 0.07), z + s * 0.06, dark); q.box(at, step * 0.18, h + 0.4, 0.5, x + step / 2, y, z + s * 0.2, trim); } q.box(at, L, 0.35, 0.8, 0, y + h + 0.3, z + s * 0.25, trim); };

/** A building with its own shape, or false for the ordinary ones. */
export function landmark(b, q, plates, frameOf, stand) {
  const n = b.name, board = (at, i, x, y, z, w, s) => { const v = 1 - (i + 1) / 4; plates.quad(at(x - w / 2 * s, y, z), at(x + w / 2 * s, y, z), at(x + w / 2 * s, y + w / 5, z), at(x - w / 2 * s, y + w / 5, z), [0, v, 1, v + 0.25]); };
  if (n === 'City Market') {                                                 // the old market: cream and brick red, arcades, corner towers with steep roofs
    const f = frameOf(b), { L, W } = f, at = axes(f), cream = col('#e6d3a8'), red = col('#a5482f'), dark = col('#33291f'), tile = col('#8d3d28');
    q.box(at, L - 6, 10.5, W - 6, 0, 0, 0, cream); q.box(at, L - 5, 0.6, W - 5, 0, 10.5, 0, red);
    for (const s of [1, -1]) { arches(q, at, L - 16, s * (W / 2 - 3), s, 0.2, 4.2, 4.4, dark, red); arches(q, at, L - 16, s * (W / 2 - 3), s, 5.6, 3.4, 4.4, dark, cream); gable(q, at, L - 10, 4, 11.1, 0, s * (W / 4), W / 2 - 6, tile, cream); }
    for (const x of [-1, 0, 1]) for (const z of [1, -1]) { const X = x * (L / 2 - 5), Z = z * (W / 2 - 4.5), h = x ? 16 : 19; q.box(at, 8.5, h, 8.5, X, 0, Z, cream); for (let k = 0; k < 3; k++) { q.box(at, 9, 0.5, 9, X, 4.8 + k * 4.8, Z, red); for (const e of [-1.9, 1.9]) q.box(at, 1.6, 2.6, 8.7, X + e, 1.6 + k * 4.8, Z, dark); } q.box(at, 9.4, 0.6, 9.4, X, h, Z, red); ring(q, at, X, Z, h + 0.6, 6.4, h + 7, 0.1, 4, tile); }
    for (const s of [1, -1]) board(at, 0, 0, 12.1, s * (W / 2 + 0.1), 15, s);
    return true;
  }
  if (/Town Hall/.test(n)) {                                                 // a columned porch with a triangular front, on wide steps
    const f = frameOf(b), { L, W } = f, at = axes(f), white = col('#efe9da'), stone = col('#d2c9b4'), dark = col('#4a4a48');
    q.box(at, L, 1.6, W, 0, 0, 0, stone); q.box(at, L - 5, 10, W - 6, -1, 1.6, 0, white); gable(q, at, L - 5, 3.2, 11.6, -1, 0, W - 5, col('#a65a43'), white);
    for (const s of [1, -1]) for (let x = -L / 2 + 6; x < L / 2 - 5; x += 4) { q.box(at, 1.5, 4.8, 0.3, x, 3.2, s * (W / 2 - 3), dark); q.box(at, 0.6, 10, 0.6, x + 2, 1.6, s * (W / 2 - 2.8), stone); }
    for (const e of [1, -1]) { for (let i = 0; i < 8; i++) { const z = -W / 2 + 2.5 + (W - 5) * i / 7; ring(q, at, e * (L / 2 + 1.2), z, 1.6, 0.62, 10, 0.5, 14, white); q.box(at, 1.5, 0.5, 1.5, e * (L / 2 + 1.2), 10, z, white); } q.box(at, 4.4, 1.3, W - 2, e * (L / 2), 10.5, 0, white); const p = (y, z) => at(e * (L / 2 + 2.2), y, z); q.tri(e > 0 ? p(11.8, W / 2 - 1) : p(11.8, 1 - W / 2), e > 0 ? p(11.8, 1 - W / 2) : p(11.8, W / 2 - 1), p(16, 0), [0, 0], [0, 0], [0, 0], stone); for (let k = 0; k < 6; k++) q.box(at, 0.5, 1.6 - k * 0.27, W - 2, e * (L / 2 + 2 + k * 0.5), 0, 0, stone); }
    return true;
  }
  if (/Jamia Masjid/.test(n)) {                                              // white marble, arcades, domes and tall minarets
    const f = frameOf(b), L = f.L * 0.8, W = f.W * 0.8, at = axes(f), white = col('#f3f1ea'), grey = col('#d9d6cc'), dark = col('#54605f'), gold = col('#d5a63a');
    q.box(at, L, 14, W, 0, 0, 0, white); q.box(at, L + 1, 0.8, W + 1, 0, 14, 0, grey);
    for (const s of [1, -1]) for (let k = 0; k < 3; k++) { arches(q, at, L - 6, s * W / 2, s, 0.4 + k * 4.5, 3.4, 4, dark, white); arches(q, turned(at), W - 6, s * L / 2, s, 0.4 + k * 4.5, 3.4, 4, dark, white); }
    onion(q, at, 0, 0, 18, 7, white, gold); for (const x of [-1, 1]) for (const z of [-1, 1]) { onion(q, at, x * L * 0.28, z * W * 0.28, 16.5, 3.2, white, gold); const X = x * (L / 2 - 1), Z = z * (W / 2 - 1); ring(q, at, X, Z, 0, 1.6, 30, 1.2, 12, white); for (const y of [12, 21, 29]) ring(q, at, X, Z, y, 2.1, y + 0.6, 2.1, 12, grey); onion(q, at, X, Z, 31, 1.6, white, gold); }
    return true;
  }
  if (n === 'Bangalore Junction') {                                          // the railway station: a long cream front with a deep porch
    const f = frameOf(b), { L, W } = f, at = axes(f), cream = col('#ead9b6'), red = col('#9b4a34'), dark = col('#38342f'), side = at(0, 0, 1)[0] > at(0, 0, -1)[0] ? 1 : -1;
    q.box(at, L, 11, W - 8, 0, 0, -side * 4, cream); q.box(at, L + 1, 0.8, W - 7, 0, 11, -side * 4, red); q.box(at, 34, 16, W - 6, 0, 0, -side * 3, cream); q.box(at, 35, 0.9, W - 5, 0, 16, -side * 3, red);
    for (let k = 0; k < 2; k++) arches(q, at, L - 4, side * (W / 2 - 8), side, 0.3 + k * 5.2, 4, 5, dark, cream); q.box(at, 60, 0.7, 11, 0, 5.4, side * (W / 2 - 3), red); for (let x = -28; x <= 28; x += 8) q.box(at, 0.7, 5.4, 0.7, x, 0, side * (W / 2 + 1.6), cream);
    board(at, 1, 0, 11.6, side * (W / 2 - 5.8), 20, side); return true;
  }
  if (/^Platform/.test(n)) {                                                 // an open shelter
    const f = frameOf(b), at = axes(f); q.box(at, f.L, 0.25, f.W, 0, 0, 0, col('#b9b2a4')); q.box(at, f.L, 0.3, f.W + 1.5, 0, 4.4, 0, col('#3c74a6')); q.box(at, f.L, 0.03, f.W + 1.5, 0, 4.38, 0, col('#d9dde0')); for (let x = -f.L / 2 + 2; x < f.L / 2; x += 7) q.box(at, 0.3, 4.4, 0.3, x, 0, 0, col('#d9d4c8')); return true;
  }
  if (stand && b.x > stand[0] && b.x < stand[2] && b.y > stand[1] && b.y < stand[3] && (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) > 700) {      // bus bays: a raised platform with railings under a big roof
    const p = b.poly, up = (o, y) => [o.x, y, -o.y], at = (x, y, z) => [x, y, -z], roof = col('#d3cfc4'), under = col('#b9bdbf'), rail = col('#e0b51e'), post = col('#dcd6c8');
    for (const t of THREE.ShapeUtils.triangulateShape(p.map((o) => new THREE.Vector2(o.x, o.y)), [])) { const [i, j, k] = t.map((n_) => p[n_]); q.tri(up(i, 5.9), up(j, 5.9), up(k, 5.9), [0, 0], [0, 0], [0, 0], roof); q.tri(up(k, 5.2), up(j, 5.2), up(i, 5.2), [0, 0], [0, 0], [0, 0], under); q.tri(up(i, 0.3), up(j, 0.3), up(k, 0.3), [0, 0], [0, 0], [0, 0], col('#a9a294')); }
    p.forEach((a, i) => { const e = p[(i + 1) % p.length], L = Math.hypot(e.x - a.x, e.y - a.y), band = (y0, y1, c) => { q.quad(up(a, y0), up(e, y0), up(e, y1), up(a, y1), undefined, c); q.quad(up(e, y0), up(a, y0), up(a, y1), up(e, y1), undefined, c); }; band(0, 0.3, col('#8f887b')); band(5.2, 5.9, col('#2f6fa8')); band(0.75, 0.82, rail); band(1.2, 1.28, rail); for (let s = 0; s < L; s += 5) q.box(at, 0.4, 4.9, 0.4, a.x + (e.x - a.x) * s / L, 0.3, a.y + (e.y - a.y) * s / L, post); });
    return true;
  }
  return false;
}

/** Flyover, railway and bus stand. Returns what moves. */
export function buildSites(scene, city, { Quads, canvas, fromStreet, built, std, photo }) {
  const T = city.street, q = new Quads(), grey = col('#b1aea5'), pale = col('#c9c6bd'), frame = (p) => { const c = Math.cos(p.h), n = Math.sin(p.h); return (x, y, z) => [p.x + x * c + z * n, y, -(p.y + x * n - z * c)]; };
  if (T.flyover) {
    const F = T.flyover, H = F.half, shape = [[-H + 3, -1.7], [H - 3, -1.7], [H, -0.5], [H, 0.9], [H - 0.3, 0.9], [H - 0.35, 0], [0.3, 0], [0.25, 0.8], [-0.25, 0.8], [-0.3, 0], [-H + 0.35, 0], [-H + 0.3, 0.9], [-H, 0.9], [-H, -0.5], [-H + 3, -1.7]], tar = col('#4b4b4c'), tone = [grey, grey, pale, pale, pale, tar, pale, pale, pale, tar, pale, pale, pale, grey]; let last = null, k = 0;
    for (let s = 0; s <= F.length; s += 6, k++) { const p = F.at(s), at = frame(p), r = shape.map(([z, y]) => at(0, y < -0.4 ? Math.max(-0.3, p.up + y) : p.up + y, z)); if (last) for (let i = 1; i < shape.length; i++) q.quad(last[i - 1], r[i - 1], r[i], last[i], undefined, i > 1 && i < 4 || i > 11 && i < 14 ? (k % 2 ? tone[i - 1] : tone[i - 1].clone().multiplyScalar(0.94)) : tone[i - 1]);
      if (last && p.up < 5.5) for (const z of [-H, H]) q.box(at, 6.1, p.up, 0.4, -3, -0.2, z, pale); if (k % 5 === 0) { q.box(at, 0.12, 7, 0.12, 0, p.up + 0.8, 0, col('#8b8780')); q.box(at, 0.12, 0.1, 5, 0, p.up + 7.7, 0, col('#8b8780')); } last = r; }
    for (const { feet, ...p } of F.pillars) { const at = frame(p), top = p.up - 1.7; if (top < 3) continue; const a = Math.min(...feet, -4), b = Math.max(...feet, 4); q.box(at, 1.8, 1.5, b - a + 2, 0, top - 1.5, -(a + b) / 2, grey); for (const f of feet) { ring(q, at, 0, -f, 0, 0.9, top - 1.5, 0.9, 14, grey); for (let i = 0; i < 4; i++) ring(q, at, 0, -f, 0.5 + i * 0.3, 0.93, 0.8 + i * 0.3, 0.93, 14, col(i % 2 ? '#17181a' : '#e6b91f')); } }
  }
  // ---- railway: ballast, sleepers, rails and blue coaches ----
  const ways = [];
  for (const t of city.data.tracks || []) {
    const pts = []; for (let i = 0; i < t.length; i += 2) pts.push({ x: t[i], y: t[i + 1] }); const run = [0]; for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const at = (s) => { let i = 1; while (i < run.length - 1 && run[i] < s) i++; const a = pts[i - 1], b = pts[i], f = (s - run[i - 1]) / (run[i] - run[i - 1] || 1); return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, h: Math.atan2(b.y - a.y, b.x - a.x) }; }, length = run.at(-1); ways.push({ at, length });
    for (let s = 0; s < length - 4; s += 8) { const p = at(s + 4), f = frame(p); if (fromStreet(p.x, p.y) < 2) continue; q.box(f, 8.1, 0.18, 3.2, 0, -0.06, 0, col('#837a6f')); for (let x = -3.6; x < 4; x += 1.2) q.box(f, 0.25, 0.08, 2.6, x, 0.12, 0, col('#a7a197')); for (const z of [-0.84, 0.84]) q.box(f, 8.1, 0.14, 0.07, 0, 0.18, z, col('#6a4a38')); }
  }
  const coach = canvas(1024, 192, (g) => { g.fillStyle = '#1f3f78'; g.fillRect(0, 0, 1024, 192); g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, 1024, 22); g.fillRect(0, 128, 1024, 8); for (let i = 0; i < 11; i++) { g.fillStyle = '#0f151c'; g.fillRect(100 + i * 76, 50, 52, 46); g.fillStyle = '#8fa6bd'; for (let k = 0; k < 4; k++) g.fillRect(100 + i * 76, 56 + k * 11, 52, 2); } g.fillStyle = '#16305e'; g.fillRect(22, 34, 52, 150); g.fillRect(950, 34, 52, 150); }, false), flat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.5, ...o }), side = flat({ map: coach }), end = flat({ color: '#1f3f78' }), top = flat({ color: '#8f9599' });
  const yard = ways.filter((w) => w.length > 330).sort((a, b) => b.length - a.length), used = [], rake = [];
  for (const w of yard) { const m = w.at(w.length / 2); if (used.length >= 5 || used.some((u) => Math.hypot(u.x - m.x, u.y - m.y) < 9)) continue; used.push(m); for (let s = 30 + used.length * 9, n = 0; s < w.length - 30 && n < 14; s += 23.2, n++) { const p = w.at(s); if (fromStreet(p.x, p.y) > 13) rake.push(p); } }
  if (rake.length) { const I = new THREE.InstancedMesh(new THREE.BoxGeometry(22.4, 3.3, 2.95), [end, end, top, top, side, side], rake.length), o = new THREE.Object3D(); rake.forEach((p, i) => { o.position.set(p.x, 2.55, -p.y); o.rotation.y = p.h; o.updateMatrix(); I.setMatrixAt(i, o.matrix); }); I.castShadow = I.receiveShadow = true; scene.add(I); }
  // ---- the bus stand: tar all round, and rows of waiting city buses ----
  if (T.buses.length) {
    const [x0, y0, x1, y1] = city.data.marks.busStand, pad = new Quads(); for (let x = x0; x < x1; x += 7) for (let y = y0; y < y1; y += 7) if (fromStreet(x + 3.5, y + 3.5) > 3.8 && !built(x + 3.5, y + 3.5)) pad.quad([x, 0.03, -y], [x + 7, 0.03, -y], [x + 7, 0.03, -y - 7], [x, 0.03, -y - 7], [x / 7 % 1, 0, x / 7 % 1 + 1, 1], col('#8b8b8b'));
    scene.add(pad.mesh(std({ map: photo('asphalt'), side: THREE.DoubleSide }), false));
    for (const part of ['paint', 'own']) { const I = new THREE.InstancedMesh(mergeGeometries(MODELS.bus[part]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), T.buses.length), o = new THREE.Object3D(); T.buses.forEach((p, i) => { o.position.set(p.x, 0, -p.y); o.rotation.y = p.h; o.updateMatrix(); I.setMatrixAt(i, o.matrix); if (part === 'paint') I.setColorAt(i, col(['#1d6fb0', '#2c8a4b', '#1d6fb0', '#c5281c', '#e8e6df'][i * 7 % 5])); }); I.castShadow = I.receiveShadow = true; scene.add(I); }
  }
  if (q.p.length) scene.add(q.mesh(std({ side: THREE.DoubleSide })));
}
export const placards = (canvas) => canvas(1280, 1024, (g) => NAMES.forEach((n, i) => { const y = i * 256; g.fillStyle = ['#7d2f22', '#14315f', '#0f5a34', '#3b3b3b'][i]; g.fillRect(0, y, 1280, 256); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 100px "Noto Sans Kannada","Nirmala UI",sans-serif'; g.fillText(LOCAL[i], 640, y + 76, 1220); g.font = '700 92px "Baloo 2",sans-serif'; g.fillText(n, 640, y + 186, 1220); }), false);
