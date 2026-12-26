// Where the street furniture of every road stands: node export_props.mjs > ../Source_Assets/places.json, build_street.py puts the shapes of Props.road there.
// Each thing is [kind, x, y, height, heading, size]; metres from the middle of the piece, as in Roads.h. A house (front_...) has three sizes: depth, width and height.
import { ROADS, route } from './roads.mjs'; import { furnish } from '../../game/street.js'; import { choose, fronts } from './fronts.mjs';
const all = {};
for (const { id } of ROADS) {
  const { way, city, middle, centre: [cx, cy] } = route(id), street = city.street ||= furnish(city), out = [], taken = []; let seed = 77 + 9173 * ROADS.findIndex((r) => r.id === id); const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
  const put = (kind, p, z, h, k = 1) => out.push([kind, +(p.x - cx).toFixed(2), +(p.y - cy).toFixed(2), +z.toFixed(2), +h.toFixed(3), +k.toFixed(2)]);
  const houses = fronts(middle, street), models = new Set(houses.map((q) => q.b)); for (const [name, x, y, z, h, s] of choose(houses)) out.push([`front_${name}`, +(x - cx).toFixed(2), +(y - cy).toFixed(2), z, +h.toFixed(4), s.map((v) => +v.toFixed(3))]);
  const free = (p, r) => !street.built(p.x, p.y, r) && street.solids(p.x, p.y).every((o) => Math.hypot(o.x - p.x, o.y - p.y) > o.r + r) && taken.every((o) => Math.hypot(o.x - p.x, o.y - p.y) > o.r + r) && street.fromStreet(p.x, p.y) > r - 0.4;
  const claim = (p, r) => taken.push({ x: p.x, y: p.y, r });
  for (const side of [1, -1]) {
    const at = (s, off) => way.pose(s, side * (way.halfWidth(s, side) + off));
    // On the footpath's outer half, facing the road.
    for (let s = 24 + rnd() * 12; s < way.length - 8; s += 5 + rnd() * 9) {
      const kind = pick(['chaat', 'thela', 'box', 'bags', 'bags', 'pole', 'planter', 'planter', 'planter', 'chairs']), r = { chaat: 0.95, thela: 0.85, box: 0.5, bags: 0.65, pole: 0.3, planter: 0.7, chairs: 0.6 }[kind], p = at(s, kind === 'pole' ? 2.8 : 2.4);
      if (!free(p, r)) continue; claim(p, r + 0.3); const face = p.heading - side * Math.PI / 2;                       // looks at the road
      put(kind, p, 0.1, kind === 'pole' ? p.heading : face + (rnd() - 0.5) * 0.2);
    }
    // The paved forecourts of shops: rows of parked two-wheelers and some cars.
    for (let s = 6; s < way.length - 6; s += 1) {
      let wall = 0; for (let t = 3.4; t < 11; t += 0.4) { const w = at(s, t); if (street.built(w.x, w.y)) { wall = t; break; } } if (wall < 5.2) continue;
      const row = Math.floor(s / 14); if ((row * 7 + (side > 0 ? 3 : 0)) % 5 < 2) continue;
      if (row % 4 === 1 && wall > 8.4) { const p = at(s, 5.9); if (free(p, 1.5)) { claim(p, 1.5); put(pick(['car0', 'car1', 'car2', 'car3']), p, 0.09, p.heading - side * Math.PI / 2 * (rnd() < 0.5 ? 1 : -1) + (rnd() - 0.5) * 0.1); } }
      else { const p = at(s, 4.6); if (rnd() < 0.62 && free(p, 0.36)) { claim(p, 0.36); put(pick(['scooter0', 'scooter1', 'scooter2', 'honda', 'triumph']), p, 0.09, p.heading + side * (Math.PI / 2 + 0.25) + (rnd() - 0.5) * 0.15); } }
    }
  }
  // On the houses: air conditioners on walls that look at the road, black tanks and dishes on the roofs.
  const near = (x, y) => middle.some((p, i) => i % 4 === 0 && Math.hypot(p.x - x, p.y - y) < 34), seen = new Set();
  for (const p of middle) for (const du of [-28, -16, 0, 16, 28]) for (const dv of [-28, -16, 0, 16, 28]) for (const b of street.houses.near(p.x + du, p.y + dv)) {
    if (seen.has(b)) continue; seen.add(b); if (models.has(b)) continue; if (!near(b.x, b.y) && !b.poly.some((q) => near(q.x, q.y))) continue;
    const top = 3.3 + 3.2 * b.floors, area = b.poly.reduce((t, q, i) => { const w = b.poly[(i + 1) % b.poly.length]; return t + q.x * w.y - w.x * q.y; }, 0);
    if (b.floors < 7) for (let i = 0, n = 1 + Math.floor(rnd() * 3); i < n; i++) { const x = b.x + (rnd() - 0.5) * (b.box[2] - b.box[0]) * 0.55, y = b.y + (rnd() - 0.5) * (b.box[3] - b.box[1]) * 0.55; if ([[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].every(([u, v]) => street.built(x + u, y + v))) put(rnd() < 0.7 ? 'tank' : 'dish', { x, y }, top, rnd() * 6.28); }
    b.poly.forEach((q, i) => {
      const w = b.poly[(i + 1) % b.poly.length], L = Math.hypot(w.x - q.x, w.y - q.y); if (L < 4) return; const h = Math.atan2(w.y - q.y, w.x - q.x), out_ = h - Math.sign(area) * Math.PI / 2, mid = { x: (q.x + w.x) / 2 + Math.cos(out_) * 3, y: (q.y + w.y) / 2 + Math.sin(out_) * 3 }; if (!near(mid.x, mid.y) || street.built(mid.x, mid.y)) return;
      if (b.floors < 8) for (let f = 1; f < Math.min(b.floors, 5); f++) for (let t = 1.6 + rnd() * 3; t < L - 1.2; t += 3.2 + rnd() * 9) put('ac', { x: q.x + Math.cos(h) * t + Math.cos(out_) * 0.22, y: q.y + Math.sin(h) * t + Math.sin(out_) * 0.22 }, 3.45 + 3.2 * (f - 1) + 0.15, out_);
    });
  }
  all[id] = out; const n = {}; for (const [k] of out) n[k] = (n[k] || 0) + 1; console.error(id, out.length, JSON.stringify(n));
}
console.log(JSON.stringify(all));
