import * as THREE from 'three';
import { makeRng } from '../src/util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { JR, kerbs } from './city.js';

/** The city you see: streets, houses, shops, trees and wires, all drawn in code. World y (north) is -z on screen. */
const canvas = (w, h, draw, repeat = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
const speckle = (g, w, h, rng, n, colours, size) => { for (let i = 0; i < n; i++) { g.fillStyle = rng.pick(colours); const s = rng.range(...size); g.fillRect(rng.next() * w, rng.next() * h, s, s * rng.range(0.5, 1.5)); } };

/** Collects quads into one mesh. */
class Quads {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  tri(a, b, c, ua, ub, uc, col) {
    const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1;
    this.p.push(...a, ...b, ...c); this.u.push(...ua, ...ub, ...uc);
    for (let i = 0; i < 3; i++) { this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(col.r, col.g, col.b); }
  }
  /** Corners anticlockwise as seen from the front; uv is [u0, v0, u1, v1]. */
  quad(a, b, c, d, uv = [0, 0, 1, 1], col = WHITE) {
    const [u0, v0, u1, v1] = uv;
    this.tri(a, b, c, [u0, v0], [u1, v0], [u1, v1], col); this.tri(a, c, d, [u0, v0], [u1, v1], [u0, v1], col);
  }
  box(at, w, h, d, x, y, z, col, uv = [0, 0, 0.01, 0.01]) {
    const q = (i, j, k) => at(x + i * w / 2, y + (j + 1) * h / 2, z + k * d / 2);
    for (const f of [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]]) this.quad(...f.map((v) => q(...v)), uv, col);
  }
  mesh(mat, cast = true) {
    const g = new THREE.BufferGeometry();
    for (const [k, v, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true;
    return m;
  }
}
const WHITE = new THREE.Color(1, 1, 1), col = (c) => new THREE.Color(c);
const W3 = (p, y = 0) => [p.x, y, -p.y];

const SHOPS = [['Sharma Kirana Store', '#b3261e', '#fff3c4'], ['शर्मा मिठाई भंडार', '#f0a500', '#5a1200'], ['New Laxmi Mobile', '#0b5fa5', '#ffffff'], ['Anand Tea Stall', '#1f7a3d', '#fff6d6'], ['Ravi Tailors', '#5b2a86', '#ffe9a8'], ['जनता मेडिकल', '#ffffff', '#c8102e'], ['Hotel Annapurna Veg', '#d8461b', '#ffffff'], ['Balaji Electricals', '#ffe14d', '#1a237e'],
  ['Deepak Cycle Works', '#13505b', '#ffffff'], ['Meena Saree Centre', '#c2185b', '#fff0c2'], ['Gupta Hardware', '#263238', '#ffd54f'], ['Shiva Tyres', '#111111', '#ffeb3b'], ['पान भंडार', '#2e7d32', '#ffffff'], ['Lucky Hair Salon', '#e91e63', '#ffffff'], ['Krishna Book Depot', '#4e342e', '#ffe0b2'], ['Juice Corner', '#ff7043', '#fff8e1'], ['ಶ್ರೀ ಗಣೇಶ ದರ್ಶಿನಿ', '#b71c1c', '#fff59d'], ['ಕಾಫಿ ಮನೆ  Filter Coffee', '#3e2723', '#ffe0b2'], ['Iyengar Style Bakery', '#fdd835', '#b71c1c'], ['ಹಾಲು ಕೇಂದ್ರ  Milk Booth', '#ffffff', '#1565c0'], ['Dosa Corner', '#2e7d32', '#ffffff'], ['ಪುಸ್ತಕ ಮಳಿಗೆ  Books', '#4527a0', '#ffffff']];
const PLASTER = ['#e9dcc0', '#d9b795', '#b4c4bd', '#dcc5b9', '#a9cfc6', '#bcc6cf', '#dcc990', '#ece7da', '#c99b7e', '#efeadf', '#e3a27c', '#e2d6bf'];

const PHOTOS = ['asphalt', 'asphalt2', 'asphalt_n', 'paving', 'paving_n', 'grass', 'grass_n', 'earth', 'earth_n', 'plaster', 'plaster_n', 'bark', 'bark_n', 'shutter', 'windows', 'leaves', ...[0, 1, 2, 3].flatMap((i) => [`tower${i}`, `tower${i}_n`, `tower${i}_r`])];
/** The pictures that streets, walls and trees are made with. */
export async function loadPhotos(base) {
  const all = await Promise.all(PHOTOS.map(async (n) => { const im = new Image(); im.src = new URL(n + '.webp', base).href; await im.decode(); return [n, im]; }));
  return Object.fromEntries(all);
}

export function buildScenery(scene, city, photos) {
  const rng = makeRng(99), mats = {}, plots = city.plots;
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, ...o });

  // ---- surfaces ----
  // Photographed surfaces (tools/make_textures.py). `bump` repeats on its own, so close-ups stay sharp.
  const photo = (name, u = 1, v = u, colour = true) => { const t = new THREE.Texture(photos[name]); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(u, v); t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const bump = (name, u, v = u) => photo(name + '_n', u, v, false);
  const tar = (edge) => canvas(1024, 2048, (g, w, h) => {
    for (let x = 0; x < 3; x++) for (let y = 0; y < 6; y++) { g.save(); g.translate((x + 0.5) * w / 3, (y + 0.5) * h / 6); g.scale(rng.sign(), rng.sign()); g.drawImage(rng.chance(0.22) ? photos.asphalt : photos.asphalt2, -w / 6 - 1, -h / 12 - 1, w / 3 + 2, h / 6 + 2); g.restore(); }
    for (let i = 0; i < 12; i++) { const x = rng.next() * w, y = rng.next() * h, a = rng.range(60, 260), b = rng.range(80, 420); g.fillStyle = rng.pick(['#38373633', '#2f2e2d3a', '#8b888326']); g.fillRect(x, y, a, b); g.strokeStyle = '#1f1e1d40'; g.lineWidth = 3; g.strokeRect(x, y, a, b); }       // patches
    for (const x of [0.3, 0.7]) { const q = g.createLinearGradient(w * (x - 0.13), 0, w * (x + 0.13), 0); q.addColorStop(0, '#2a292800'); q.addColorStop(0.5, '#2a292838'); q.addColorStop(1, '#2a292800'); g.fillStyle = q; g.fillRect(0, 0, w, h); }                                               // where wheels run
    if (edge) for (let i = 0; i < 1300; i++) { const d = Math.abs(rng.normal()) * 42, x = rng.chance(0.5) ? d : w - d, y = rng.next() * h, r = rng.range(12, 60); for (const o of [0, h, -h]) { const q = g.createRadialGradient(x, y + o, 0, x, y + o, r), c = rng.pick(['#8f7458', '#7d6650', '#9a8064']); q.addColorStop(0, c + '30'); q.addColorStop(1, c + '00'); g.fillStyle = q; g.fillRect(x - r, y + o - r, 2 * r, 2 * r); } }
  });
  mats.road = std({ map: tar(true), normalMap: bump('asphalt', 4, 8), roughness: 0.88 }); mats.cross = std({ map: tar(false), normalMap: bump('asphalt', 4, 8), roughness: 0.88 });
  mats.path = std({ map: photo('paving', 2), normalMap: bump('paving', 2) });
  mats.earth = new THREE.MeshStandardMaterial({ roughness: 1, map: photo('earth', 1000), normalMap: bump('earth', 1000) });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 150, 150), mats.earth); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.12; ground.receiveShadow = true; scene.add(ground);

  const road = new Quads(), cross = new Quads(), path = new Quads(), kerb = new Quads();
  const edgeStrip = (inner, outer, painted) => {        // kerb face, then footpath
    let run = 0;
    for (let i = 1; i < inner.length; i++) {
      const [a, b, c, d] = [inner[i - 1], inner[i], outer[i], outer[i - 1]], len = Math.hypot(b.x - a.x, b.y - a.y), dark = Math.floor((run += len) / 1.2) % 2;
      path.quad(W3(a, 0.13), W3(b, 0.13), W3(c, 0.1), W3(d, 0.1), [0, run / 3.2, 0.01, (run + len) / 3.2].map((v, k) => (k === 2 ? 1 : v)));
      kerb.quad(W3(b, -0.02), W3(a, -0.02), W3(a, 0.14), W3(b, 0.14), undefined, painted ? (dark ? col('#1d1d1d') : col('#e9c02c')) : col('#9d968a'));
    }
  };
  const wires = [], poles = [], lampAt = [], trees = [[], []], flags = new Quads(), bollards = [], compound = [];
  for (const st of city.streets) for (let k = 1; k < st.stops.length; k++) {
    const s0 = st.stops[k - 1].s + JR, s1 = st.stops[k].s - JR, L = [], R = [], LO = [], RO = [];
    for (let i = 0, n = Math.ceil((s1 - s0) / 2); i <= n; i++) {
      const s = s0 + (s1 - s0) * i / n, l = st.halfWidth(s, 1), r = st.halfWidth(s, -1);
      L.push(st.pose(s, l)); R.push(st.pose(s, -r)); LO.push(st.pose(s, l + 3)); RO.push(st.pose(s, -r - 3));
      if (i) road.quad(W3(R[i - 1]), W3(R[i]), W3(L[i]), W3(L[i - 1]), [1, (i - 1) / 7, 1, i / 7].map((v, q) => v), WHITE);
    }
    // uv across the road: rewrite so that u runs from edge to edge
    for (let q = road.u.length - 12 * (L.length - 1), i = 0; q < road.u.length; q += 12, i++) { const a = i / 7, b = (i + 1) / 7; road.u.splice(q, 12, 1, a, 1, b, 0, b, 1, a, 0, b, 0, a); }
    edgeStrip([...L].reverse(), [...LO].reverse(), st.main); edgeStrip(R, RO, st.main);
    // poles with a tangle of wires, lamps and trees
    let before = null; const side = st.id % 2 ? 1 : -1;
    for (let s = s0 + 4; s < s1 - 2; s += 24) {
      const p = st.pose(s, side * (st.halfWidth(s, side) + 0.5)); poles.push(p);
      const arm = st.pose(s, side * (st.halfWidth(s, side) - 1.4)); lampAt.push(arm);
      if (before) for (let w = 0; w < 5; w++) { let prev = null; const sag = 0.5 + w * 0.22; for (let i = 0; i <= 10; i++) { const t = i / 10, v = [before.x + (p.x - before.x) * t + (w - 2) * 0.13, 7.7 - (w % 3) * 0.35 - sag * 4 * t * (1 - t), -(before.y + (p.y - before.y) * t)]; if (prev) wires.push(...prev, ...v); prev = v; } }
      before = p;
      for (const sd of [-side, side]) if (rng.chance(sd === side ? 0.4 : 0.8)) { const o = st.pose(s + 11, sd * (st.halfWidth(s + 11, sd) + 1.5)); trees[rng.chance(0.12) ? 1 : 0].push({ ...o, k: rng.range(1.25, 2.1) }); }
    }
    // clipped hedges where no house stands at the footpath, and bollards along main roads
    for (const sd of [1, -1]) for (let s = s0 + 3; s < s1 - 6; s += 4) {
      const wall = [0, 1].map((k) => st.pose(s + k * 4, sd * (st.halfWidth(s + k * 4, sd) + 3.35))), mid = { x: (wall[0].x + wall[1].x) / 2, y: (wall[0].y + wall[1].y) / 2 };
      if (st.main) for (let k = 0; k < 2; k++) { const q = st.pose(s + k * 2, sd * (st.halfWidth(s + k * 2, sd) + 0.42)); bollards.push(q); }
      if ((st.id + Math.floor(s / 40)) % 5 === 0) continue;
      if (plots.near(mid.x, mid.y).some((b) => mid.x > b.box[0] - 2.5 && mid.x < b.box[2] + 2.5 && mid.y > b.box[1] - 2.5 && mid.y < b.box[3] + 2.5)) continue;
      compound.push([wall[0], wall[1], (st.id + Math.floor(s / 60)) % 5 < 3, st.main && Math.floor(s / 4) % 14 === 6 && sd * st.id % 2 === 0 ? { ...wall[0], h: st.pose(s, 0).heading } : null]);
    }
    // festival flags across some streets
    if (rng.chance(0.13)) for (let s = s0 + 20; s < s1 - 20; s += 16) { const l = st.halfWidth(s, 1) + 3, r = st.halfWidth(s, -1) + 3; for (let i = 0; i < 26; i++) { const f = (t) => { const q = st.pose(s, -r + (l + r) * t); return [q.x, 6.4 - 3.2 * t * (1 - t), -q.y]; }, a = f(i / 26), b = f((i + 0.8) / 26), c = [(a[0] + b[0]) / 2, a[1] - 0.42, (a[2] + b[2]) / 2]; flags.tri(a, c, b, [0, 0], [0, 0], [0, 0], col(['#f2801e', '#ffffff', '#1f8f3f', '#e02a5a', '#f5c518'][i % 5])); } }
  }
  for (const J of city.junctions) {
    const curves = kerbs(J), ring = [];
    curves.forEach((c, i) => {
      ring.push(...c);
      const outer = c.map((p, n) => { const a = c[Math.max(0, n - 1)], b = c[Math.min(12, n + 1)], h = Math.atan2(b.y - a.y, b.x - a.x); return { x: p.x + Math.sin(h) * -3, y: p.y + Math.cos(h) * 3 }; });
      edgeStrip([...c].reverse(), [...outer].reverse(), true);
    });
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], uv = (p) => [p.x / 11, p.y / 22]; if (Math.hypot(a.x - b.x, a.y - b.y) > 0.01) cross.tri(W3(J, 0.004), W3(b, 0.004), W3(a, 0.004), uv(J), uv(b), uv(a), WHITE); });
  }
  // The ring may run either way round: draw both faces.
  mats.cross.side = mats.path.side = mats.road.side = THREE.DoubleSide;
  const up = (m, flat) => {             // turn every triangle to face the sky, and lay paving by the compass
    const { position: p, normal: n, uv } = m.geometry.attributes;
    for (let i = 0; i < p.count; i += 3) {
      const [ax, az, bx, bz, cx, cz] = [p.getX(i), p.getZ(i), p.getX(i + 1), p.getZ(i + 1), p.getX(i + 2), p.getZ(i + 2)];
      if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) for (const q of [p, uv]) for (let k = 0; k < q.itemSize; k++) { const a = (i + 1) * q.itemSize + k, b = (i + 2) * q.itemSize + k, t = q.array[a]; q.array[a] = q.array[b]; q.array[b] = t; }
    }
    for (let i = 0; i < n.count; i++) { n.setXYZ(i, 0, 1, 0); if (flat) uv.setXY(i, p.getX(i) / 5, p.getZ(i) / 5); }
    return m;
  };
  scene.add(up(road.mesh(mats.road, false)), up(cross.mesh(mats.cross, false)), up(path.mesh(mats.path, false), true), kerb.mesh(std({ side: THREE.DoubleSide }), false));
  if (flags.p.length) scene.add(flags.mesh(std({ side: THREE.DoubleSide }), false));

  // ---- houses ----
  const BAYS = 4, FLOORS = 4, S = 256;
  const lit = [];
  const facades = [...Array(6)].map((_, k) => {
    const on = [...Array(16)].map(() => rng.next());
    const draw = (night) => (g, w, h) => {
      g.fillStyle = night ? '#000' : '#fff'; g.fillRect(0, 0, w, h);
      if (!night) { for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) g.drawImage(photos.plaster, x * w / 2, y * h / 2, w / 2, h / 2); speckle(g, w, h, rng, 500, ['#0000000a', '#7a5a3a12', '#ffffff30'], [2, 9]); for (let i = 0; i < 40; i++) { const x = rng.next() * w, y = rng.next() * h; const gr = g.createLinearGradient(0, y, 0, y + 120); gr.addColorStop(0, '#4a3a2a2c'); gr.addColorStop(1, '#4a3a2a00'); g.fillStyle = gr; g.fillRect(x, y, rng.range(3, 14), 120); } }
      for (let f = 0; f < FLOORS; f++) for (let b = 0; b < BAYS; b++) {
        const x = b * S, y = f * S, door = (k + b) % 3 === 0 && k !== 3, ww = k === 3 ? 206 : door ? 84 : k % 2 ? 128 : 104, wh = k === 3 ? 140 : door ? 178 : 124, wx = x + (S - ww) / 2, wy = y + (door ? 52 : 58);
        if (night) { if (on[f * 4 + b] < 0.42) { g.fillStyle = ['#ffcf7a', '#ffe6b0', '#cfe4ff'][(f + b * 2) % 3]; g.fillRect(wx, wy, ww, wh); } continue; }
        g.fillStyle = '#00000022'; g.fillRect(x, y + S - 9, S, 9); g.fillStyle = '#ffffff66'; g.fillRect(x, y + S - 14, S, 5);
        g.fillStyle = k === 1 ? '#7b4a2a' : k === 4 ? '#2f6f5e' : '#f7f2e6'; g.fillRect(wx - 9, wy - 9, ww + 18, wh + 18);
        g.drawImage(photos.windows, Math.floor(on[f * 4 + b] * 8) * 128 + 3, 0, 122, 256, wx, wy, ww, wh); { const sh = g.createLinearGradient(0, wy, 0, wy + 40); sh.addColorStop(0, '#0009'); sh.addColorStop(1, '#0000'); g.fillStyle = sh; g.fillRect(wx, wy, ww, 40); }
        g.strokeStyle = k === 1 ? '#5c3519' : k === 4 ? '#24564a' : '#4a4a48'; g.lineWidth = 4; for (let i = 1; i < (k === 3 ? 4 : 3); i++) { g.beginPath(); g.moveTo(wx + ww * i / (k === 3 ? 4 : 3), wy); g.lineTo(wx + ww * i / (k === 3 ? 4 : 3), wy + wh); g.stroke(); }
        if (k !== 3) { g.lineWidth = 2; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(wx, wy + wh * i / 6); g.lineTo(wx + ww, wy + wh * i / 6); g.stroke(); } }
        g.fillStyle = '#0000002e'; g.fillRect(wx - 16, wy - 22, ww + 32, 13); g.fillStyle = '#ffffffaa'; g.fillRect(wx - 16, wy - 26, ww + 32, 9);
        if ((f * 5 + b * 3 + k) % 7 === 0) { g.fillStyle = '#e4e4df'; g.fillRect(x + 14, y + 168, 50, 34); g.fillStyle = '#8a8d8d'; g.beginPath(); g.arc(x + 34, y + 185, 12, 0, 7); g.fill(); }
      }
    };
    const m = std({ map: canvas(BAYS * S, FLOORS * S, draw(false)), emissiveMap: canvas(BAYS * S / 2, FLOORS * S / 2, (g, w, h) => { g.scale(0.5, 0.5); draw(true)(g, w * 2, h * 2); }), emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.9, normalMap: bump('plaster', 2) });
    lit.push(m);
    return { m, bays: BAYS, floors: FLOORS };
  });
  // Offices: photographed fronts that repeat every six bays and six floors.
  for (let i = 0; i < 4; i++) {
    const r = photo(`tower${i}_r`, 1, 1, false), side = i === 3 ? 8 : 6, on = [...Array(side * side)].map(() => rng.next());
    const night = canvas(512, 512, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const c = w / side, o = i === 3 ? 0 : 0.65; for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (on[y * side + x] < 0.45) { g.fillStyle = ['#ffd98a', '#fff0cc', '#d6e8ff'][(x * 3 + y) % 3]; g.fillRect(((x + o) % side) * c + 2, ((y + o) % side) * c + 4, c * 0.68, c * 0.62); } });
    const m = std({ map: photo(`tower${i}`), normalMap: photo(`tower${i}_n`, 1, 1, false), roughnessMap: r, metalnessMap: r, roughness: 1, metalness: 0.75, emissiveMap: night, emissive: '#ffffff', emissiveIntensity: 0 });
    lit.push(m); facades.push({ m, bays: side, floors: side });
  }
  // Everything is gathered in tiles, so that only the tiles in view are drawn.
  const tiles = new Map(), tile = (x, y) => { const k = Math.floor(x / 420) + ',' + Math.floor(y / 420); if (!tiles.has(k)) tiles.set(k, { plain: new Quads(), signs: new Quads(), shops: new Quads(), walls: facades.map(() => new Quads()) }); return tiles.get(k); };
  const cloth = ['#d23f57', '#3f7fd2', '#f0c43a', '#fafafa', '#3fae6b', '#e07b2a'].map(col);
  const near = new Map(), cellOf = (x, y) => Math.floor(x / 14) + ',' + Math.floor(y / 14);
  for (const st of city.streets) st.p.forEach((p, i) => { if (i % 3 === 0) { const k = cellOf(p.x, p.y); if (!near.has(k)) near.set(k, []); near.get(k).push(p); } });
  const fromStreet = (x, y) => { let low = 99; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of near.get(cellOf(x + i * 14, y + j * 14)) || []) low = Math.min(low, Math.hypot(p.x - x, p.y - y) - Math.max(p.l, p.r)); return low; };
  const hedge = new Quads(), posts_ = new Quads(), stoneWall = new Quads(), adverts = new Quads(); let ads = 0;
  for (const [a, b, stone, board] of compound) {
    if (fromStreet((a.x + b.x) / 2, (a.y + b.y) / 2) < 2.6 || fromStreet(a.x, a.y) < 2.6 || fromStreet(b.x, b.y) < 2.6) continue;
    const h = Math.atan2(b.y - a.y, b.x - a.x), at = (x, y, z) => [a.x + Math.cos(h) * x + Math.sin(h) * z, y, -(a.y + Math.sin(h) * x - Math.cos(h) * z)], tall = 0.85 + 0.15 * rng.next(), L = Math.hypot(b.x - a.x, b.y - a.y);
    if (board) {                                                  // a hoarding on a steel frame, facing the traffic
      const hx = Math.cos(board.h), hy = Math.sin(board.h), on = (x, y, z) => [a.x - hy * x + hx * z, y, -(a.y + hx * x + hy * z)], k = ads++ % 4, u = (k % 2) / 2, v = k < 2 ? 0.5 : 0;
      if (plots.near(a.x, a.y).every((o) => Math.hypot(o.x - a.x, o.y - a.y) > 9 + Math.max(o.box[2] - o.box[0], o.box[3] - o.box[1]) / 2)) {
        for (const x of [-2.6, 0, 2.6]) posts_.box(on, 0.16, 9.6, 0.16, x, 0, 0, col('#6b6a66')); posts_.box(on, 7, 0.12, 0.5, 0, 5.4, 0, col('#5b5a56'));
        for (const f of [1, -1]) adverts.quad(on(-3.5 * f, 5.6, 0.14 * f), on(3.5 * f, 5.6, 0.14 * f), on(3.5 * f, 9.8, 0.14 * f), on(-3.5 * f, 9.8, 0.14 * f), f > 0 ? [u, v, u + 0.5, v + 0.5] : [u, v, u + 0.5, v + 0.5]);
      }
    }
    if (stone) {
      const wash = col(['#b9b1a1', '#a39c8f', '#c9bfa8', '#8f8a80'][Math.floor(Math.abs(a.x + a.y) / 90) % 4]);
      stoneWall.box(at, L + 0.05, 1.75, 0.28, L / 2, 0, 0, wash, [0, 0, 1.4, 0.7]); stoneWall.box(at, L + 0.05, 0.12, 0.42, L / 2, 1.75, 0, col('#d5cebf'), [0, 0, 1.4, 0.05]); stoneWall.box(at, 0.42, 2.05, 0.42, 0, 0, 0, col('#c4bba8'), [0, 0, 0.2, 0.8]);
      continue;
    }
    hedge.box(at, L, tall, 0.7, L / 2, 0, 0, col('#c9d6b4').multiplyScalar(0.75 + 0.2 * rng.next()), [0.28, 0.4, 0.75, 0.6]);
    for (let k = 0; k < 4; k++) { const x = L * (k + 0.5) / 4, r = 0.55, y = tall - 0.05; hedge.quad(at(x - r, y - r, 0.12), at(x + r, y - r, -0.12), at(x + r, y + r, -0.12), at(x - r, y + r, 0.12), undefined, col('#b9c99f')); }
  }
  scene.add(hedge.mesh(new THREE.MeshStandardMaterial({ map: photo('leaves'), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 1 })));
  scene.add(stoneWall.mesh(std({ map: photo('plaster'), normalMap: bump('plaster') })));
  mats.ads = std({ roughness: 0.6, map: canvas(1024, 1024, (g) => [['FILTER COFFEE', 'strong since morning', '#5a2a16', '#ffe3b0'], ['MANGO SEASON', 'fresh crates every day', '#f0a015', '#3b1500'], ['MONSOON SALE', 'umbrellas and raincoats', '#14508c', '#ffffff'], ['WEAR A HELMET', 'both of you, please', '#b3201c', '#fff7d8']].forEach(([big, small, bg, fg], i) => {
    const x = (i % 2) * 512, y = (i >> 1) * 512, q = g.createLinearGradient(x, y, x + 512, y + 512); q.addColorStop(0, bg); q.addColorStop(1, '#1a1512'); g.fillStyle = bg; g.fillRect(x, y, 512, 512); g.globalAlpha = 0.45; g.fillStyle = q; g.fillRect(x, y, 512, 512); g.globalAlpha = 1;
    g.fillStyle = fg; g.globalAlpha = 0.16; g.beginPath(); g.arc(x + 420, y + 130, 190, 0, 7); g.rect(x, y + 400, 512, 112); g.save(); g.clip(); g.fillRect(x, y, 512, 512); g.restore(); g.globalAlpha = 1;
    g.textAlign = 'left'; g.font = '800 92px "Baloo 2", "Nirmala UI", sans-serif'; g.fillText(big, x + 28, y + 250, 456); g.font = '600 46px "Baloo 2", sans-serif'; g.fillText(small, x + 30, y + 345, 450);
  })) }); scene.add(adverts.mesh(mats.ads));
  for (const q of bollards) { const at = (x, y, z) => [q.x + x, y, -q.y + z]; posts_.box(at, 0.13, 0.85, 0.13, 0, 0.1, 0, col('#2b2c2e')); posts_.box(at, 0.14, 0.08, 0.14, 0, 0.8, 0, col('#e8e2cf')); }
  scene.add(posts_.mesh(std({ roughness: 0.5 })));
  const up3 = (p, y) => [p.x, y, -p.y];
  for (const b of plots.list) {
    const T = tile(b.x, b.y), { plain, signs, shops } = T, pts = b.poly, fh = 3.2;
    if (/Vidhana Soudha|Vikasa Soudha/.test(b.name)) { soudha(plain, b); continue; }
    if (/Stadium/i.test(b.name) && !/Indoor/.test(b.name)) { bowl(plain, b); continue; }
    const court = /High Court|Library/.test(b.name), holy = /Church|Cathedral|Shrine|Chapel/.test(b.name), base = court || holy || !b.shop ? 0 : 3.3, H = base + b.floors * fh;
    const tint = court ? col('#c9705a') : holy ? col('#f2ead8') : b.style === 3 ? col(['#c9d6dc', '#d9d4c8', '#b7c9cc'][Math.floor(b.tint * 3)]) : col(PLASTER[Math.floor(b.tint * PLASTER.length)]), trim = tint.clone().multiplyScalar(0.72), front_ = b.style === 3 && !court && !holy ? 6 + Math.floor(b.tint * 16) % 4 : court ? 0 : b.style, face = facades[front_], q = T.walls[front_], coat = front_ > 5 ? WHITE : tint;
    const flat = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p.x, p.y)), []);
    for (const [i, j, k] of flat) plain.tri(up3(pts[i], H), up3(pts[j], H), up3(pts[k], H), [0, 0], [0, 0], [0, 0], col('#a39b8c'));
    pts.forEach((p, i) => {
      const r = pts[(i + 1) % pts.length], len = Math.hypot(r.x - p.x, r.y - p.y); if (len < 0.4) return;
      const ux = (r.x - p.x) / len, uy = (r.y - p.y) / len, at = (x, y, z) => [p.x + ux * x + uy * z, y, -(p.y + uy * x - ux * z)];      // x along the wall, z outwards
      const front = len > 4.5 && fromStreet((p.x + r.x) / 2, (p.y + r.y) / 2) < 9, shopWall = front && base, y0 = shopWall ? base : 0;
      q.quad(at(0, y0, 0), at(len, y0, 0), at(len, H, 0), at(0, H, 0), [0, (y0 - base) / fh / face.floors, Math.max(1, Math.round(len / 3)) / face.bays, b.floors / face.floors], coat);
      plain.quad(at(0, H - 0.15, 0.08), at(len, H - 0.15, 0.08), at(len, H + 0.85, 0.08), at(0, H + 0.85, 0.08), undefined, trim); plain.quad(at(len, H, 0), at(0, H, 0), at(0, H + 0.85, 0), at(len, H + 0.85, 0), undefined, trim);
      if (!front) return;
      if (b.style !== 3 && !court && !holy) for (let f = 0; f < Math.min(b.floors, 6); f++) if ((f + b.style) % 2 === 0) {
        const y = base + f * fh, w = Math.min(len - 1.5, 5), px = len / 2; if (w < 2) break;
        plain.box(at, w, 0.16, 1.1, px, y, 0.55, trim); plain.box(at, w, 0.08, 0.07, px, y + 1, 1.05, col('#3c3c3c')); for (let k = 0; k <= w / 0.6; k++) plain.box(at, 0.05, 0.85, 0.05, px - w / 2 + k * 0.6, y + 0.16, 1.05, col('#3c3c3c'));
        if (b.tint > 0.6) for (let k = 0; k < 4; k++) plain.quad(at(px - w / 2 + 0.4 + k * 0.85, y + 1, 1.12), at(px - w / 2 + 1 + k * 0.85, y + 1, 1.12), at(px - w / 2 + 1 + k * 0.85, y + 1.85, 1.12), at(px - w / 2 + 0.4 + k * 0.85, y + 1.85, 1.12), undefined, cloth[(k + b.style + f) % 6]);
      }
      if (!shopWall) return;
      const k = Math.max(1, Math.round(len / 4.2)), w = len / k;
      for (let n = 0; n < k; n++) {
        const l = n * w, e = l + w, u = rng.next() * 8 | 0, s = rng.next() * SHOPS.length | 0, v = 1 - (s + 1) / SHOPS.length;
        shops.quad(at(l, 0.1, 0.02), at(e, 0.1, 0.02), at(e, base - 0.7, 0.02), at(l, base - 0.7, 0.02), [(u % 4) / 4, (u >> 2) / 2, (u % 4 + 1) / 4, (u >> 2) / 2 + 0.5]);
        signs.quad(at(l + 0.1, base - 0.75, 0.45), at(e - 0.1, base - 0.75, 0.45), at(e - 0.1, base + 0.3, 0.3), at(l + 0.1, base + 0.3, 0.3), [0, v, 1, v + 1 / SHOPS.length]);
        if (rng.chance(0.45)) { const c = cloth[rng.next() * 6 | 0]; for (let j = 0; j < 6; j++) { const c0 = l + 0.15 + (w - 0.3) * j / 6, c1 = l + 0.15 + (w - 0.3) * (j + 1) / 6; plain.quad(at(c0, 2.2, 1.6), at(c1, 2.2, 1.6), at(c1, base - 0.72, 0.05), at(c0, base - 0.72, 0.05), undefined, j % 2 ? c : WHITE); } }
      }
    });
    const A = (x, y, z) => [b.x + x, y, -b.y + z];
    if (b.poly.length < 7 && b.tint > 0.3 && !holy) plain.box(A, 1.3, 1.5, 1.3, 0, H, 0, col('#17181a'));
    if (holy) { plain.box(A, 3.4, H + 6, 3.4, 0, 0, 0, tint); for (let k = 0; k < 5; k++) plain.box(A, 3 - k * 0.6, 1.8, 3 - k * 0.6, 0, H + 6 + k * 1.8, 0, col('#8f3a2c')); plain.box(A, 0.2, 2.2, 0.2, 0, H + 14.8, 0, WHITE); plain.box(A, 1.2, 0.2, 0.2, 0, H + 16, 0, WHITE); }
    if (court) for (let k = 0; k < 3; k++) plain.box(A, 9 - k * 2.4, 2.2, 9 - k * 2.4, 0, H + k * 2.2, 0, tint);
  }
  /** Longest direction of an outline: middle, heading, length and width. */
  function frameOf(b) { let best = null; b.poly.forEach((p, i) => { const q = b.poly[(i + 1) % b.poly.length], h = Math.atan2(q.y - p.y, q.x - p.x), us = b.poly.map((r) => r.x * Math.cos(h) + r.y * Math.sin(h)), vs = b.poly.map((r) => -r.x * Math.sin(h) + r.y * Math.cos(h)), [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], area = (u1 - u0) * (v1 - v0); if (!best || area < best.area) best = { area, h, u: (u0 + u1) / 2, v: (v0 + v1) / 2, L: u1 - u0, W: v1 - v0 }; }); if (best.W > best.L) { const { h, u, v, L, W } = best; best = { h: h + Math.PI / 2, u: v, v: -u, L: W, W: L }; } return best; }
  /** The state legislature: granite, a long columned front, a great dome and smaller ones at the corners. Our own simple version. */
  function soudha(plain, b) {
    const { h, u, v, L, W } = frameOf(b), c = Math.cos(h), n = Math.sin(h), at = (x, y, z) => [u * c - v * n + x * c + z * n, y, -(u * n + v * c + x * n - z * c)], stone = col('#cdb590'), pale = col('#e6d6b8'), dark = col('#5d6468'), gold = col('#d9a93a');
    const ring = (x, z, y0, r0, y1, r1, n, tone) => { for (let j = 0; j < n; j++) { const p = (t, r, y) => at(x + Math.cos(t) * r, y, z + Math.sin(t) * r), t0 = j / n * 6.2832, t1 = (j + 1) / n * 6.2832; plain.quad(p(t1, r0, y0), p(t0, r0, y0), p(t0, r1, y1), p(t1, r1, y1), undefined, tone(j)); } };
    /** A tall ribbed dome over two pillared drums. */
    const dome = (x, z, r, y) => {
      const flat = (c) => () => c, D = r * 0.5;
      for (const [k, wide] of [[0, 1.12], [1, 0.98]]) {
        const y0 = y + k * (D + 0.5); ring(x, z, y0, r * wide * 0.86, y0 + D, r * wide * 0.86, 24, flat(dark));
        for (let j = 0; j < 16; j++) { const t = j / 16 * 6.2832; plain.box(at, r * 0.12, D, r * 0.12, x + Math.cos(t) * r * wide * 0.95, y0, z + Math.sin(t) * r * wide * 0.95, pale); }
        ring(x, z, y0 + D, r * wide * 1.1, y0 + D + 0.5, r * wide * 1.1, 24, flat(pale)); ring(x, z, y0 + D + 0.5, r * wide * 1.1, y0 + D + 0.55, r * 0.8, 24, flat(stone));
      }
      const Y = y + 2 * (D + 0.5), bulge = (f) => r * (f < 0.3 ? 0.9 + 0.12 * Math.sin(f / 0.3 * 1.5708) : 1.02 * Math.cos((f - 0.3) / 0.7 * 1.5));
      for (let k = 0; k < 12; k++) ring(x, z, Y + r * 1.35 * k / 12, bulge(k / 12), Y + r * 1.35 * (k + 1) / 12, bulge((k + 1) / 12), 48, (j) => (j % 4 ? stone : pale));
      plain.box(at, r * 0.16, r * 0.3, r * 0.16, x, Y + r * 1.33, z, gold); plain.box(at, r * 0.05, r * 0.4, r * 0.05, x, Y + r * 1.6, z, gold);
    };
    plain.box(at, L, 2.5, W, 0, 0, 0, col('#b9ad97')); plain.box(at, L - 4, 19, W - 8, 0, 2.5, 0, stone); plain.box(at, L - 2, 1, W - 5, 0, 21.5, 0, pale); plain.box(at, L * 0.3, 7, W * 0.6, 0, 22.5, 0, stone);
    // storeys of windows behind an open arcade: pillars, round-shouldered openings and a ledge on each floor
    for (const s of [1, -1]) for (let f = 0; f < 4; f++) {
      for (let x = -L / 2 + 5; x < L / 2 - 4; x += 4.2) { const y = 3.4 + f * 4.6, z = s * (W / 2 - 4); plain.box(at, 2.5, 2.7, 0.3, x, y, z, dark); plain.box(at, 1.7, 0.5, 0.3, x, y + 2.7, z, dark); plain.box(at, 0.7, 4.3, 0.9, x + 2.1, y - 0.5, z + s * 0.3, pale); }
      plain.box(at, L - 5, 0.35, 1.6, 0, 7.4 + f * 4.6 - 0.2, s * (W / 2 - 3.8), pale);
    }
    for (const s of [1, -1]) { for (let x = -L / 2; x <= L / 2; x += 3) plain.box(at, 0.12, 1.5, 0.12, x, 0, s * (W / 2 + 10.5), col('#2d6b45')); for (const y of [0.5, 1.3]) plain.box(at, L, 0.07, 0.07, 0, y, s * (W / 2 + 10.5), col('#2d6b45')); }
    for (const s of [1, -1]) { for (let i = -6; i <= 6; i++) plain.box(at, 1.3, 15, 1.3, i * 3.1, 2.5, s * (W / 2 - 0.5), pale); plain.box(at, 42, 2.4, 5, 0, 17.5, s * (W / 2 - 1.5), pale); for (let k = 0; k < 8; k++) plain.box(at, 44, 0.32, 1, 0, 2.2 - k * 0.3, s * (W / 2 + 1 + k * 0.9), pale); }
    dome(0, 0, Math.min(10, W * 0.2), 29.5); for (const x of [1, -1]) for (const z of [1, -1]) dome(x * (L / 2 - 8), z * (W / 2 - 9), 4, 22.5);
  }
  /** A cricket or football ground: stands all round, open to the sky. */
  function bowl(plain, b) {
    const n = 48, P = (f, y) => [...Array(n)].map((_, i) => { const t = i / n * 6.2832, rx = (b.box[2] - b.box[0]) / 2 * f, ry = (b.box[3] - b.box[1]) / 2 * f; return [b.x + Math.cos(t) * rx, y, -(b.y + Math.sin(t) * ry)]; });
    const rings = [[P(0.99, 0), P(0.99, 3.4), '#8d8577'], [P(0.99, 3.4), P(0.99, 5), '#ece6d8'], [P(0.99, 5), P(0.97, 8.4), '#5b6670'], [P(0.97, 8.4), P(0.99, 10), '#ece6d8'], [P(0.99, 10), P(0.97, 13.4), '#5b6670'], [P(0.97, 13.4), P(0.99, 17), '#d8a03c'], [P(0.99, 17), P(0.8, 19), '#eef0f0'], [P(0.93, 13), P(0.66, 1.4), '#3f77b5'], [P(0.66, 1.4), P(0.66, 0.1), '#e9e9e9']], grass = P(0.66, 0.1), mid = [b.x, 0.12, -b.y];
    for (const [lo, hi, c] of rings) for (let i = 0; i < n; i++) { const j = (i + 1) % n; plain.quad(lo[i], lo[j], hi[j], hi[i], undefined, col(c).multiplyScalar(i % 2 ? 1 : 0.92)); plain.quad(lo[j], lo[i], hi[i], hi[j], undefined, col(c)); }
    for (let i = 0; i < n; i++) plain.tri(mid, grass[i], grass[(i + 1) % n], [0, 0], [0, 0], [0, 0], col(i % 2 ? '#5a9a3c' : '#4f8c34'));
    const T = (x, y, z) => [b.x + x, y, -b.y + z]; plain.box(T, 3, 0.05, 20, 0, 0.13, 0, col('#c9b183'));
    for (let i = 0; i < n; i++) { const t = i / n * 6.2832; plain.box(T, 1.3, 18, 1.3, Math.cos(t) * (b.box[2] - b.box[0]) * 0.5, 0, -Math.sin(t) * (b.box[3] - b.box[1]) * 0.5, col('#ddd6c6')); }
    for (let i = 0; i < 4; i++) { const t = i * 1.5708 + 0.78, x = Math.cos(t) * (b.box[2] - b.box[0]) * 0.5, z = Math.sin(t) * (b.box[3] - b.box[1]) * 0.5; plain.box(T, 1, 42, 1, x, 0, z, col('#a9adb0')); plain.box(T, 8, 6, 1, x, 42, z, col('#f4f4ee')); }
  }
  const shopTex = (night) => canvas(1024, 512, (g) => { const r = makeRng(5); for (let u = 0; u < 8; u++) { const x = (u % 4) * 256, y = u < 4 ? 256 : 0; g.fillStyle = night ? '#000' : '#6b6257'; g.fillRect(x, y, 256, 256);
    if (u % 4 === 3) { if (!night) g.drawImage(photos.shutter, x + 12, y + 12, 232, 244); continue; }
    const gr = g.createLinearGradient(0, y, 0, y + 256); gr.addColorStop(0, night ? '#ffdf9a' : '#6d5a3c'); gr.addColorStop(1, night ? '#c98a3e' : '#2b2119'); g.fillStyle = gr; g.fillRect(x + 12, y + 12, 232, 244);
    // shelves in the shade: packets, jars and boxes, darker towards the back
    for (let s = 0; s < 5; s++) { const y1 = y + 58 + s * 44; for (let px = x + 16; px < x + 236;) { const ww = r.range(5, 15), hh = r.range(14, 32), k = r.range(0.35, 0.8), c = r.pick([[190, 70, 50], [205, 170, 80], [70, 120, 80], [215, 205, 180], [70, 100, 150], [200, 120, 60], [120, 80, 60]]); g.fillStyle = `rgba(${c.map((q) => Math.round(q * k)).join()},${night ? 0.5 : 1})`; g.fillRect(px, y1 - hh, ww, hh); g.fillStyle = '#ffffff22'; g.fillRect(px, y1 - hh * 0.7, ww, hh * 0.25); px += ww + r.range(0, 5); } g.fillStyle = '#2a1d14'; g.fillRect(x + 12, y1, 232, 4); }
    const dim = g.createLinearGradient(0, y, 0, y + 110); dim.addColorStop(0, '#000b'); dim.addColorStop(1, '#0000'); if (!night) { g.fillStyle = dim; g.fillRect(x + 12, y + 12, 232, 110); } } }, false);
  mats.shops = std({ map: shopTex(false), emissiveMap: shopTex(true), emissive: '#ffffff', emissiveIntensity: 0.15 }); lit.push(mats.shops);
  const signTex = canvas(1024, SHOPS.length * 128, (g) => SHOPS.forEach(([t, bg, fg], i) => { g.fillStyle = bg; g.fillRect(0, i * 128, 1024, 128); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(12, i * 128 + 12, 1000, 104); g.fillStyle = fg; g.font = '700 76px "Baloo 2", "Noto Sans Devanagari", "Nirmala UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 512, i * 128 + 70, 960); }), false);
  mats.signs = std({ map: signTex, emissiveMap: signTex, emissive: '#ffffff', emissiveIntensity: 0.05, roughness: 0.5 }); lit.push(mats.signs);

  // ---- parks, the metro line on its pillars, and street names ----
  const lawn = new Quads(), inPoly = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
  for (const g of city.data.green) {
    const pts = []; for (let i = 0; i < g.p.length; i += 2) pts.push(new THREE.Vector2(g.p[i], g.p[i + 1]));
    const tone = col(g.c === 'park' || g.c === 'garden' ? '#dfe8d0' : '#fff6dc');
    for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) { const [A, B, C] = t.map((i) => [pts[i].x, -0.06, -pts[i].y]); lawn.tri(A, B, C, [A[0] / 9, A[2] / 9], [B[0] / 9, B[2] / 9], [C[0] / 9, C[2] / 9], tone); }
    if (g.c !== 'park' && g.c !== 'garden') continue;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = 0; i < Math.min(1500, (x1 - x0) * (y1 - y0) / 190); i++) { const x = rng.range(x0, x1), y = rng.range(y0, y1); if (inPoly(x, y, g.p) && fromStreet(x, y) > 3 && Math.hypot(x + 907, y - 577) > 190 /* the open lawns before Vidhana Soudha */) trees[rng.chance(0.12) ? 1 : 0].push({ x, y, k: rng.range(1, 1.9) }); }
  }
  mats.grass = std({ map: photo('grass', 2.5), normalMap: bump('grass', 2.5), side: THREE.DoubleSide });
  scene.add(up(lawn.mesh(mats.grass, false)));
  const metro = new Quads(), grey = col('#b9b7b0'), track = [];
  for (const line of city.data.metro) for (let i = 0; i < line.length; i += 2) if (line[i] > 330) track.push([line[i], line[i + 1]]);
  track.sort((a, b) => a[0] - b[0]);                              // it runs west to east here
  const rail = []; for (const p of track) { const l = rail.at(-1); if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 25) rail.push(p); }
  const along = (s) => { for (let i = 1; i < rail.length; i++) { const [a, b] = [rail[i - 1], rail[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (s <= l || i === rail.length - 1) return { x: a[0] + (b[0] - a[0]) * s / l, y: a[1] + (b[1] - a[1]) * s / l, h: Math.atan2(b[1] - a[1], b[0] - a[0]) }; s -= l; } };
  const railLength = rail.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - rail[i - 1][0], p[1] - rail[i - 1][1]) : 0), 0);
  if (rail.length > 1) for (let s = 0; s < railLength; s += 12) {
    const p = along(s), q = along(Math.min(railLength, s + 12)), h = Math.atan2(q.y - p.y, q.x - p.x), c = Math.cos(h), n = Math.sin(h), at = (x, y, z) => [p.x + x * c + z * n, y, -(p.y + x * n - z * c)];
    metro.box(at, 12.4, 1.5, 8.6, 6, 9, 0, grey); for (const z of [4.3, -4.3]) metro.box(at, 12.4, 1.2, 0.3, 6, 10.5, z, col('#d8d6cf'));
    if (Math.round(s / 12) % 2 === 0) { if (fromStreet(p.x, p.y) > 0.9) { metro.box(at, 2, 9, 2, 0, 0, 0, grey); metro.box(at, 2.4, 1.2, 7, 0, 7.9, 0, grey); } }
    if (Math.abs(p.x - 815) < 70) { metro.box(at, 12.4, 0.5, 17, 6, 10.4, 0, col('#cfcac0')); metro.box(at, 12.4, 0.4, 19, 6, 17, 0, col('#6a3f8f')); for (const z of [8, -8]) { metro.box(at, 0.5, 6.4, 0.5, 6, 10.6, z, col('#e8e6e0')); metro.box(at, 12.4, 1.2, 0.2, 6, 10.8, z * 1.05, col('#6a3f8f')); } }
  }
  const train = new THREE.Group(), shell = std({ roughness: 0.35, metalness: 0.4 });
  for (let k = 0; k < 3; k++) { const q = new Quads(), at = (x, y, z) => [x, y, z]; q.box(at, 20, 3.3, 2.8, 0, 11.1, 0, col('#dfe2e6')); q.box(at, 20.05, 1, 2.86, 0, 12.7, 0, col('#1a2026')); q.box(at, 20.06, 0.5, 2.88, 0, 11.7, 0, col('#7a3fa0')); train.add(q.mesh(shell)); }
  if (rail.length > 1) scene.add(train);
  const ride = (t) => { if (rail.length < 2) return; const run = railLength - 80, u = (t * 13) % (2 * run + 400), s = u < run ? u : u < run + 200 ? run : u < 2 * run + 200 ? 2 * run + 200 - u : 0; train.children.forEach((c, k) => { const p = along(s + 8 + k * 21); c.position.set(p.x, 0, -p.y); c.rotation.y = p.h; }); };

  const names = [...new Set(city.streets.map((s) => s.name).filter(Boolean))].slice(0, 128);
  const nameMat = std({ roughness: 0.6, side: THREE.DoubleSide, map: canvas(2048, 4096, (g) => { g.fillStyle = '#0c5a34'; g.fillRect(0, 0, 2048, 4096); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 38px "Baloo 2","Noto Sans Kannada","Nirmala UI",sans-serif'; names.forEach((n, i) => { const x = (i % 4) * 512, y = (i >> 2) * 128; g.strokeRect(x + 8, y + 8, 496, 112); g.fillText(n, x + 256, y + 68, 470); }); }, false) });
  const boards = new Quads();
  for (const J of city.junctions) for (const a of J.arms) {
    const i = names.indexOf(a.st.name); if (i < 0) continue;
    const s = a.s + a.dir * (JR + 4), side = a.dir, p = a.st.pose(s, side * (a.st.halfWidth(s, side) + 1)), h = a.end.heading, c = Math.sin(h), n = -Math.cos(h), at = (x, y, z) => [p.x + x * c + z * n, y, -(p.y + x * n - z * c)], u = (i % 4) / 4, v = 1 - ((i >> 2) + 1) / 32;
    for (const x of [-1.2, 1.2]) boards.box(at, 0.07, 2.5, 0.07, x, 0, 0, col('#888'), [0.001, 0.0001, 0.0011, 0.0002]);
    boards.quad(at(-1.4, 1.7, 0.06), at(1.4, 1.7, 0.06), at(1.4, 2.4, 0.06), at(-1.4, 2.4, 0.06), [u, v, u + 0.25, v + 1 / 32]); boards.quad(at(1.4, 1.7, -0.06), at(-1.4, 1.7, -0.06), at(-1.4, 2.4, -0.06), at(1.4, 2.4, -0.06), [u, v, u + 0.25, v + 1 / 32]);
  }
  scene.add(boards.mesh(nameMat), metro.mesh(std({})));
  const plainMat = std({}); for (const T of tiles.values()) { T.walls.forEach((q, i) => { if (q.p.length) scene.add(q.mesh(facades[i].m)); }); for (const [q, m] of [[T.plain, plainMat], [T.shops, mats.shops], [T.signs, mats.signs]]) if (q.p.length) scene.add(q.mesh(m)); }

  // ---- poles, wires, lamps ----
  const inst = (g, m, list, place, cast = true) => { const I = new THREE.InstancedMesh(g, m, list.length), o = new THREE.Object3D(); list.forEach((p, i) => { o.scale.setScalar(1); o.rotation.set(0, 0, 0); place(o, p); o.updateMatrix(); I.setMatrixAt(i, o.matrix); }); I.castShadow = cast; I.receiveShadow = true; scene.add(I); return I; };
  const pole = new THREE.CylinderGeometry(0.1, 0.15, 8, 7); pole.translate(0, 4, 0);
  inst(pole, new THREE.MeshStandardMaterial({ color: '#8b8780', roughness: 0.9 }), poles, (o, p) => o.position.set(p.x, 0, -p.y));
  const arm = new THREE.BoxGeometry(0.09, 0.09, 2); arm.translate(0, 6.6, 1);
  const pairs = poles.map((p, i) => ({ p, q: lampAt[i] }));
  inst(arm, new THREE.MeshStandardMaterial({ color: '#8b8780' }), pairs, (o, { p, q }) => { o.position.set(p.x, 0, -p.y); o.rotation.y = Math.atan2(q.x - p.x, -(q.y - p.y)); }, false);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#d8d2c2' });
  inst(new THREE.BoxGeometry(0.35, 0.12, 0.6), bulbMat, lampAt, (o, p) => o.position.set(p.x, 6.52, -p.y), false);
  const glow = canvas(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#ffc477'); r.addColorStop(0.35, '#a8692a'); r.addColorStop(1, '#000000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }, false);
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false });
  const disc = new THREE.PlaneGeometry(19, 19); disc.rotateX(-Math.PI / 2);
  const pools = inst(disc, poolMat, lampAt, (o, p) => o.position.set(p.x, 0.17, -p.y), false); pools.receiveShadow = false;
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#1b1b1c' })));

  // ---- trees: cards of leaves turned outwards, so light falls on them as on a round crown ----
  const leaf = photo('leaves');
  const frond = canvas(256, 64, (g) => { g.lineWidth = 3; for (let i = 0; i < 46; i++) { g.strokeStyle = rng.pick(['#4c7a2c', '#5f8c34', '#3b6322']); const x = 8 + i * 5.2; g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32 + (i % 2 ? 1 : -1) * 28 * Math.sin(Math.PI * Math.min(1, (i + 6) / 52))); g.stroke(); } g.strokeStyle = '#7a8a3c'; g.beginPath(); g.moveTo(0, 32); g.lineTo(250, 32); g.stroke(); }, false);
  const crown = new Quads(), v = new THREE.Vector3(), a1 = new THREE.Vector3(), b1 = new THREE.Vector3(), normals = [];
  const lumps = [[0, 6.6, 0, 2.3], [1.9, 5.7, 0.7, 1.7], [-1.7, 5.9, 1.1, 1.8], [0.5, 5.6, -2, 1.7], [-1.1, 6.9, -1.2, 1.6], [1, 7.4, 1, 1.4]];   // a tree is several rounded masses, not one ball
  for (const [lx, ly, lz, size] of lumps) for (let i = 0; i < 15; i++) {
    v.set(rng.normal(), rng.normal() * 0.8 + 0.25, rng.normal()).normalize(); a1.set(rng.normal(), rng.normal(), rng.normal()).cross(v).normalize(); b1.crossVectors(v, a1);
    const p = v.clone().multiplyScalar(size * 0.72).add(new THREE.Vector3(lx, ly, lz)), r = size * rng.range(0.55, 0.8), f = (s, t) => p.clone().addScaledVector(a1, s * r).addScaledVector(b1, t * r).toArray();
    crown.quad(f(-1, -1), f(1, -1), f(1, 1), f(-1, 1), undefined, col('#dfe8c8').multiplyScalar(0.42 + 0.5 * Math.max(0, Math.min(1, (p.y - 4.6) / 3.4)) + 0.1 * rng.next())); for (let k = 0; k < 6; k++) normals.push(v.x, v.y + 0.45, v.z);
  }
  const crownMesh = crown.mesh(null); crownMesh.geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const palm = new Quads();
  for (let i = 0; i < 13; i++) { const h = i * 2.4, pt = (t, w) => { const r = t * 3.3; return [Math.cos(h) * r - Math.sin(h) * w, 7.6 + Math.sin(t * 2.2) * 0.9 - t * t * (1.6 + (i % 3) * 0.6), Math.sin(h) * r + Math.cos(h) * w]; }; for (let k = 0; k < 4; k++) palm.quad(pt(k / 4, -0.55), pt((k + 1) / 4, -0.55), pt((k + 1) / 4, 0.55), pt(k / 4, 0.55), [k / 4, 0, (k + 1) / 4, 1]); }
  const cards = (map) => new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 });
  const put = (o, p) => { o.position.set(p.x, 0, -p.y); o.scale.setScalar(p.k); o.rotation.y = p.x * 3; };
  const bark = new THREE.MeshStandardMaterial({ map: photo('bark', 1, 2), normalMap: bump('bark', 1, 2), roughness: 1 });
  const branch = (x, y, z, r0, r1, X, Y, Z) => { const a = new THREE.Vector3(x, y, z), b = new THREE.Vector3(X, Y, Z), g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); return g.translate((x + X) / 2, (y + Y) / 2, (z + Z) / 2); };
  const t0 = mergeGeometries([branch(0, -0.2, 0, 0.42, 0.27, 0.1, 3.1, 0), ...lumps.slice(0, 5).map(([x, y, z]) => branch(0.08, 2.9, 0, 0.2, 0.06, x * 0.8, y - 0.2, z * 0.8))]), t1 = branch(0, 0, 0, 0.2, 0.13, 0, 7.7, 0);
  const grove = [[t0, bark, 0], [crownMesh.geometry, cards(leaf), 0], [t1, bark, 1], [palm.mesh(null).geometry, cards(frond), 1]].map(([g, m, k]) => { const I = new THREE.InstancedMesh(g, m, 700); I.frustumCulled = false; I.castShadow = I.receiveShadow = true; I.count = 0; scene.add(I); return { I, k }; });
  let grown = null; const holder = new THREE.Object3D();
  const plant = (x, y) => { if (grown && Math.hypot(x - grown.x, y - grown.y) < 25) return; grown = { x, y }; const close = trees.map((l) => l.map((p) => [Math.hypot(p.x - x, p.y - y), p]).filter((q) => q[0] < 330).sort((a, b) => a[0] - b[0]).slice(0, 700)); for (const { I, k } of grove) { close[k].forEach(([, p], i) => { put(holder, p); holder.updateMatrix(); I.setMatrixAt(i, holder.matrix); }); I.count = close[k].length; I.instanceMatrix.needsUpdate = true; } };

  // ---- signals ----
  const posts = city.junctions.filter((J) => J.lights).flatMap((J) => J.arms.map((a) => { const e = a.end, s = a.st.pose(a.s + a.dir * (JR + 1), 0), r = a.st.halfWidth(a.s + a.dir * (JR + 1), a.dir > 0 ? -1 : 1) + 0.7, h = e.heading; return { J, st: a.st, x: s.x + Math.sin(h) * r, y: s.y - Math.cos(h) * r, h }; }));
  // Traffic arriving on an arm keeps left, which is the right-hand side when looking out along the arm.
  const post = new THREE.CylinderGeometry(0.07, 0.09, 4.2, 7); post.translate(0, 2.1, 0);
  inst(post, new THREE.MeshStandardMaterial({ color: '#d8b419' }), posts, (o, p) => o.position.set(p.x, 0, -p.y));
  inst(new THREE.BoxGeometry(0.3, 1.1, 0.42), new THREE.MeshStandardMaterial({ color: '#16171a' }), posts, (o, p) => { o.position.set(p.x, 4.1, -p.y); o.rotation.y = p.h; });
  const bulbs = [0.33, -0.33].map((dy) => { const g = new THREE.SphereGeometry(0.15, 10, 8); return inst(g, new THREE.MeshBasicMaterial({ toneMapped: false }), posts, (o, p) => o.position.set(p.x + Math.cos(p.h) * 0.14, 4.1 + dy, -(p.y + Math.sin(p.h) * 0.14)), false); });
  const off = col('#181818'), red = col('#ff2a1a').multiplyScalar(2.5), green = col('#1dff6a').multiplyScalar(2);
  const signals = (city_, time) => { posts.forEach((p, i) => { const go = city_.green(p.J, p.st, time); bulbs[0].setColorAt(i, go ? off : red); bulbs[1].setColorAt(i, go ? green : off); }); bulbs.forEach((b) => { b.instanceColor.needsUpdate = true; }); };

  /** Night lights the windows, wet makes the street shine. */
  const mood = ({ night, wet }) => {
    lit.forEach((m) => { m.emissiveIntensity = m === mats.shops ? (night ? 1.3 : 0.12) : m === mats.signs ? (night ? 0.75 : 0.04) : night ? 0.9 : 0; });
    poolMat.opacity = night ? 0.6 : 0; pools.visible = !!night; bulbMat.color.set(night ? '#ffd9a0' : '#d8d2c2').multiplyScalar(night ? 3 : 1);
    for (const m of [mats.road, mats.cross]) { m.roughness = wet ? 0.28 : 0.92; m.metalness = wet ? 0.12 : 0; m.color.set(wet ? '#8d8f94' : '#ffffff'); }
    mats.path.color.set(wet ? '#a39c92' : '#ffffff');
  };
  return { mood, signals, plant, ride };
}
