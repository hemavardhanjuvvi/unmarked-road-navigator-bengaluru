import * as THREE from 'three';

/** The metro viaduct, its station and the trains. The route is the mapped one; pillar spacing and shapes are typical, not surveyed. */
export function buildMetro(scene, line, { Quads, canvas, fromStreet, built }) {
  const col = (c) => new THREE.Color(c), solid = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, ...o });
  const q = new Quads(), grey = col('#b4b1a8'), pale = col('#cbc8bf'), dark = col('#4a4b4c'), violet = col(line.colour || '#6d3f94');
  const frame = (p) => { const c = Math.cos(p.h), n = Math.sin(p.h); return (x, y, z) => [p.x + x * c + z * n, y, -(p.y + x * n - z * c)]; };
  // U-shaped concrete deck, drawn as one continuous strip so that it bends with the track
  const shape = [[-2.3, 0], [2.3, 0], [4.5, 1.15], [4.75, 1.3], [4.75, 2.9], [4.5, 2.9], [4.4, 1.7], [-4.4, 1.7], [-4.5, 2.9], [-4.75, 2.9], [-4.75, 1.3], [-4.5, 1.15], [-2.3, 0]], tone = [grey, grey, pale, pale, pale, pale, dark, pale, pale, pale, pale, grey];
  let last = null, k = 0;
  for (let s = 0; s <= line.length; s += 6.5, k++) {
    const p = line.at(s), at = frame(p), ring = shape.map(([z, y]) => at(0, p.up + y, z));
    if (last) for (let i = 1; i < shape.length; i++) q.quad(last[i - 1], ring[i - 1], ring[i], last[i], undefined, tone[i - 1].clone().multiplyScalar(k % 4 ? 1 : 0.93));
    for (const z of [-2.85, -1.42, 1.42, 2.85]) if (last) q.box(at, 6.6, 0.14, 0.09, -3.25, p.up + 1.78, z, col('#6b5a4c'));
    if (p.up < 6.5 && p.up > -1) for (const z of [-4.6, 4.6]) q.box(at, 6.6, p.up + 1.4, 0.4, -3.25, -0.2, z, pale);          // walls of the ramp down to the tunnel
    last = ring;
  }
  const round = (at, x, z, y0, r0, y1, r1, c, n = 18) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, f = (t, r, y) => at(x + Math.cos(t) * r, y, z + Math.sin(t) * r); q.quad(f(b, r0, y0), f(a, r0, y0), f(a, r1, y1), f(b, r1, y1), undefined, c.clone().multiplyScalar(0.94 + 0.06 * Math.cos(a))); } };
  for (const { feet, ...p } of line.pillars) {
    if (p.up < 3) continue;
    const at = frame(p), top = p.up;
    for (const f of feet) {
      round(at, 0, -f, 0, 1, top - 2.2, 1, grey); round(at, 0, -f, 0, 1.35, 0.75, 1.35, col('#8e8b83')); round(at, 0, -f, 0.75, 1.35, 0.8, 1, col('#8e8b83'));
      for (let i = 0; i < 4; i++) round(at, 0, -f, 0.8 + i * 0.32, 1.02, 1.12 + i * 0.32, 1.02, col(i % 2 ? '#17181a' : '#e6b91f'));                                     // hazard bands at bumper height
      if (feet.length === 1) round(at, 0, -f, top - 2.2, 1, top - 0.9, 1.5, grey);
    }
    if (feet.length === 1 && Math.abs(feet[0]) < 0.6) { const o = [[-1.5, 2.2], [1.5, 2.2], [3.4, 0.7], [3.4, 0], [-3.4, 0], [-3.4, 0.7]]; for (const x of [-1, 1]) for (let i = 1; i < 5; i++) q.tri(at(x, top - o[0][1], o[0][0]), at(x, top - o[i][1], o[i][0]), at(x, top - o[i + 1][1], o[i + 1][0]), [0, 0], [0, 0], [0, 0], grey); o.forEach((a, i) => { const b = o[(i + 1) % 6]; q.quad(at(-1, top - a[1], a[0]), at(1, top - a[1], a[0]), at(1, top - b[1], b[0]), at(-1, top - b[1], b[0]), undefined, grey); }); }
    else { const a = Math.min(...feet, -2.6), b = Math.max(...feet, 2.6); q.box(at, 2.2, 1.7, b - a + 2.2, 0, top - 1.7, -(a + b) / 2, grey); q.box(at, 2.2, 0.02, b - a + 2.2, 0, top - 1.72, -(a + b) / 2, col('#8d8a82')); }  // a beam across the road on two legs
  }
  // ---- the station: ticket hall under the track, platforms, curved roof, stairs down to the footpath ----
  const steel = col('#e4e6e8'), pane = col('#5d7686');
  for (const { s: mid, long, names } of line.stations) {
  const plate = canvas(1024, 512, (g) => { g.fillStyle = '#5c3580'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 150px "Noto Sans Kannada","Nirmala UI",sans-serif'; g.fillText(names[0], 512, 150, 980); g.font = '700 118px "Baloo 2",sans-serif'; g.fillText(names[1], 512, 370, 980); }, false), plates = new Quads();
  for (let s = mid - long / 2; s < mid + long / 2 - 1; s += 6) {
    const p = line.at(s + 3), at = frame(p), y = p.up;
    for (const z of [1, -1]) {
      q.box(at, 6.1, 0.5, 4.3, 0, y + 2.45, z * 6.9, pale); q.box(at, 6.1, 0.03, 0.45, 0, y + 2.96, z * 5.05, col('#e6c21f')); q.box(at, 6.1, 1.2, 0.12, 0, y + 2.95, z * 9, violet); q.box(at, 6.1, 1.5, 0.05, 0, y + 4.15, z * 9, pane); q.box(at, 0.3, 5.4, 0.3, 0, y + 2.95, z * 8.8, steel);
      if (Math.abs(s - mid) < long * 0.28) { q.box(at, 6.1, 0.3, 4, 0, y - 1.6, z * 7, pale); q.box(at, 6.1, 1.1, 0.15, 0, y - 1.3, z * 9, violet); q.box(at, 6.1, 2.6, 0.08, 0, y - 0.2, z * 9, pane); }
      q.box(at, 0.5, 1.3, 9, 0, y + 1.2, z * 4.6, grey);
    }
    if (Math.abs(s - mid) < long * 0.28) q.box(at, 6.1, 0.3, 18, 0, y - 1.62, 0, pale);
    const arch = (t) => { const a = (t - 0.5) * 2; return [y + 8.3 + 2.6 * (1 - a * a), a * 10.4]; };
    for (let i = 0; i < 12; i++) { const [y0, z0] = arch(i / 12), [y1, z1] = arch((i + 1) / 12), lit = i === 5 || i === 6; q.quad(at(-3.05, y0, z0), at(3.05, y0, z0), at(3.05, y1, z1), at(-3.05, y1, z1), undefined, lit ? col('#cfe0e8') : steel); q.quad(at(-0.15, y0 - 0.3, z0), at(0.15, y0 - 0.3, z0), at(0.15, y1 - 0.3, z1), at(-0.15, y1 - 0.3, z1), undefined, violet); }
  }
  for (const z of [1, -1]) for (const s of [mid - 30, mid + 30]) { const p = line.at(s), at = frame(p), g = z * 9.1; plates.quad(at(-4.5 * z, p.up - 1.2, g), at(4.5 * z, p.up - 1.2, g), at(4.5 * z, p.up + 2.2, g), at(-4.5 * z, p.up + 2.2, g)); }
  for (const e of [-1, 1]) for (const z of [1, -1]) {                       // stairs, where the ground is free
    const p = line.at(mid + e * long * 0.3), at = frame(p), foot = (x, zz) => { const w = at(x, 0, zz); return fromStreet(w[0], -w[2]) > 0.6 && !built(w[0], -w[2], 0.5); };
    for (const zz of [z * 10.8, z * 13.5, z * 7]) { if (![0, 5, 10, 14].every((x) => foot(x * e, zz) && foot(x * e, zz + 1.6) && foot(x * e, zz - 1.6))) continue;
      const n = 26, h = p.up - 1.4; for (let i = 0; i < n; i++) q.box(at, 14 / n + 0.02, 0.28, 3, e * (14 - (i + 0.5) * 14 / n), (i / n) * h - 0.06, zz, i % 2 ? pale : grey);
      for (const w of [1.55, -1.55]) q.quad(at(e * 14, 0, zz + w), at(0, h, zz + w), at(0, h + 1.1, zz + w), at(e * 14, 1.1, zz + w), undefined, violet);
      for (const x of [1, 7, 13]) for (const w of [1.5, -1.5]) q.box(at, 0.14, 3 + h * (1 - x / 14), 0.14, e * x, 0, zz + w, steel); q.quad(at(e * 14.6, 3, zz - 2), at(-0.5 * e, h + 3, zz - 2), at(-0.5 * e, h + 3, zz + 2), at(e * 14.6, 3, zz + 2), undefined, steel);
      plates.quad(at(e * 14.7, 2.4, zz + 1.6 * e), at(e * 14.7, 2.4, zz - 1.6 * e), at(e * 14.7, 3.5, zz - 1.6 * e), at(e * 14.7, 3.5, zz + 1.6 * e)); break; }
  }
    scene.add(plates.mesh(new THREE.MeshStandardMaterial({ map: plate, emissiveMap: plate, emissive: '#fff', emissiveIntensity: 0.25, roughness: 0.5 }), false));
  }
  scene.add(q.mesh(solid()));
  // ---- trains of six cars, silver with a purple band, one each way ----
  const side = canvas(1024, 192, (g) => { const m = g.createLinearGradient(0, 0, 0, 192); m.addColorStop(0, '#eceff1'); m.addColorStop(0.5, '#c3c8cc'); m.addColorStop(1, '#8e9499'); g.fillStyle = m; g.fillRect(0, 0, 1024, 192); g.fillStyle = '#6d3f94'; g.fillRect(0, 118, 1024, 26); g.fillRect(0, 8, 1024, 10); for (let i = 0; i < 4; i++) { const x = 74 + i * 246; g.fillStyle = '#5a6066'; g.fillRect(x - 4, 26, 108, 162); g.fillStyle = '#d6dadd'; g.fillRect(x, 30, 48, 156); g.fillRect(x + 52, 30, 48, 156); g.fillStyle = '#131a20'; g.fillRect(x + 8, 40, 32, 66); g.fillRect(x + 60, 40, 32, 66); if (i < 3) { g.fillRect(x + 118, 40, 112, 66); } } }, false);
  const skin = new THREE.MeshStandardMaterial({ map: side, roughness: 0.3, metalness: 0.45 }), plain = new THREE.MeshStandardMaterial({ color: '#c9ced2', roughness: 0.35, metalness: 0.4 }), nose = new THREE.MeshStandardMaterial({ color: '#15191d', roughness: 0.15 });
  const make = () => [...Array(6)].map((_, i) => { const o = new THREE.Mesh(new THREE.BoxGeometry(21, 3.4, 2.75), [i === 5 ? nose : plain, i === 0 ? nose : plain, plain, plain, skin, skin]); o.castShadow = true; scene.add(o); return o; });
  const trains = [make(), make()], A = line.from, B = line.length - 8, mid = line.stations[0].s, stop = mid + 66;
  /** Where the front of a train is: it comes, stands 14 s at the platform and goes on. */
  const front = (t) => { const v = 16, first = (stop - A) / v + 4, u = t % 130; return u < first ? stop - (stop - A) * (1 - u / first) ** 1.25 : u < first + 14 ? stop : stop + ((u - first - 14) ** 2) * 0.45; };
  return (t) => trains.forEach((cars, n) => { const f = front(t + n * 61); cars.forEach((c, i) => { let s = f - 11 - i * 21.4; if (n) s = 2 * mid - s; const p = line.at(s); c.visible = s > A && s < B; const z = n ? 2.13 : -2.13; c.position.set(p.x + Math.sin(p.h) * z, p.up + 3.6, -(p.y - Math.cos(p.h) * z)); c.rotation.y = p.h + (n ? Math.PI : 0); }); });
}
