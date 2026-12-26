import { clamp, lerp, makeRng } from '../src/util.js';
import { JR, inside, plots as buildPlots } from './city.js';

/** What stands along the streets, worked out once so that the picture and the traffic agree on where it is. No drawing here. */

/** Things by place, for quick lookups. */
class Grid {
  constructor(size) { this.size = size; this.cells = new Map(); }
  add(x, y, thing) { const k = Math.floor(x / this.size) + ',' + Math.floor(y / this.size); if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(thing); }
  near(x, y) { const i = Math.floor(x / this.size), j = Math.floor(y / this.size), out = []; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) { const c = this.cells.get(i + u + ',' + (j + v)); if (c) out.push(...c); } return out; }
}

/** The middle of the metro viaduct from the two mapped tracks, with its height. West of the ramp the line is underground. */
function metroLine(lines) {
  const chain = (...n) => n.flatMap((i) => { const l = lines[i], p = []; for (let k = 0; k < l.length; k += 2) p.push({ x: l[k], y: l[k + 1] }); return p; }).reverse();
  if (lines.length < 5) return null;
  const A = chain(0, 1), B = chain(3, 4), mid = [];
  const onto = (p) => { let best = null, low = Infinity; for (let i = 1; i < B.length; i++) { const a = B[i - 1], b = B[i], t = clamp(((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1), 0, 1), q = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }, d = Math.hypot(q.x - p.x, q.y - p.y); if (d < low) { low = d; best = q; } } return best; };
  for (let i = 1; i < A.length; i++) { const a = A[i - 1], b = A[i], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 12)); for (let k = 0; k < n; k++) { const p = { x: lerp(a.x, b.x, k / n), y: lerp(a.y, b.y, k / n) }, q = onto(p); mid.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }); } }
  for (let r = 0; r < 4; r++) for (let i = 1; i < mid.length - 1; i++) { mid[i].x = (mid[i - 1].x + 2 * mid[i].x + mid[i + 1].x) / 4; mid[i].y = (mid[i - 1].y + 2 * mid[i].y + mid[i + 1].y) / 4; }
  const run = [0]; for (let i = 1; i < mid.length; i++) run.push(run[i - 1] + Math.hypot(mid[i].x - mid[i - 1].x, mid[i].y - mid[i - 1].y));
  const length = run.at(-1), spot = (s) => { let i = 1; while (i < run.length - 1 && run[i] < s) i++; const f = clamp((s - run[i - 1]) / (run[i] - run[i - 1] || 1), 0, 1); return { x: lerp(mid[i - 1].x, mid[i].x, f), y: lerp(mid[i - 1].y, mid[i].y, f) }; };
  const at = (s) => { const p = spot(clamp(s, 0, length)), a = spot(clamp(s - 6, 0, length)), b = spot(clamp(s + 6, 0, length)); return { ...p, h: Math.atan2(b.y - a.y, b.x - a.x), up: lerp(-2.5, 9, clamp(s / 190, 0, 1)) }; };
  const nearest = (x, y) => { let low = Infinity, s = 0; for (let i = 0; i < mid.length; i++) { const d = Math.hypot(mid[i].x - x, mid[i].y - y); if (d < low) { low = d; s = run[i]; } } return { d: low, s }; };
  return { length, at, nearest, station: { s: nearest(835, 118).s, long: 132, names: ['ಮಹಾತ್ಮ ಗಾಂಧಿ ರಸ್ತೆ', 'Mahatma Gandhi Road'] }, pillars: [] };
}

export function furnish(city) {
  const rng = makeRng(41), houses = buildPlots(city), roads = new Grid(14), solid = new Grid(12), humps = new Grid(45);
  for (const st of city.streets) st.p.forEach((p, i) => { if (i % 3 === 0) roads.add(p.x, p.y, p); });
  /** Metres from the nearest street edge; below zero is on the street. */
  const fromStreet = (x, y) => { let low = 99; for (const p of roads.near(x, y)) low = Math.min(low, Math.hypot(p.x - x, p.y - y) - Math.max(p.l, p.r)); return low; };
  const built = (x, y, r = 0) => houses.near(x, y).some((b) => x > b.box[0] - r && x < b.box[2] + r && y > b.box[1] - r && y < b.box[3] + r && [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([u, v]) => inside(x + u, y + v, b.poly)));
  const metro = metroLine(city.data.metro || []);
  const T = { houses, fromStreet, built, metro, trees: [[], []], poles: [], boards: [], breakers: [] };
  const block = (x, y, r) => solid.add(x, y, { x, y, r });
  if (metro) for (let s = 95; s < metro.length; s += 26) {
    const p = metro.at(s), side = (t) => ({ x: p.x - Math.sin(p.h) * t, y: p.y + Math.cos(p.h) * t }), free = (q) => fromStreet(q.x, q.y) > 1.5;
    let feet = null;
    if (free(p)) feet = [0];
    else { const find = (sg) => { for (let t = 0.5; t < 17; t += 0.5) if (free(side(t * sg))) return t * sg; return null; }, l = find(1), r = find(-1); if (l !== null && r !== null) feet = Math.min(l, -r) < 2 ? [l < -r ? l : r] : [l, r]; }
    if (!feet) continue;
    metro.pillars.push({ s, ...p, feet }); for (const t of feet) { const q = side(t); block(q.x, q.y, 1.15); }
  }
  const underLine = (x, y) => { if (!metro) return false; const q = metro.nearest(x, y); return q.d < 9; };
  for (const st of city.streets) {
    const s0 = JR, s1 = st.length - JR, side = st.id % 2 ? 1 : -1;
    for (let s = s0 + 4, last = null; s < s1 - 2; s += 24) {
      const p = st.pose(s, side * (st.halfWidth(s, side) + 0.35));
      if (fromStreet(p.x, p.y) > 0 && !built(p.x, p.y, 0.2)) { T.poles.push({ ...p, last, lamp: st.pose(s, side * (st.halfWidth(s, side) - 1.6)) }); last = p; block(p.x, p.y, 0.16); } else last = null;
      for (const sd of [-side, side]) if (rng.chance(sd === side ? 0.45 : 0.85)) {
        const o = st.pose(s + 11, sd * (st.halfWidth(s + 11, sd) + 2.75)), k = rng.range(1.15, 1.9), palm = rng.chance(0.12);
        if (s + 11 < s1 - 4 && fromStreet(o.x, o.y) > 2.2 && !built(o.x, o.y, 1.1) && !underLine(o.x, o.y)) { T.trees[palm ? 1 : 0].push({ x: o.x, y: o.y, k }); block(o.x, o.y, (palm ? 0.2 : 0.4) * k); }
      }
    }
    // compounds and empty plots are green: this is the garden city
    for (let s = s0; s < s1; s += 11) for (const sd of [1, -1]) if (rng.chance(0.55)) {
      const o = st.pose(s + rng.range(0, 9), sd * (st.halfWidth(s, sd) + rng.range(6.5, 30))), k = rng.range(0.8, 1.7), palm = rng.chance(0.2);
      if (fromStreet(o.x, o.y) > 5.5 && !built(o.x, o.y, 2.2) && !underLine(o.x, o.y)) { T.trees[palm ? 1 : 0].push({ x: o.x, y: o.y, k }); block(o.x, o.y, (palm ? 0.2 : 0.4) * k); }
    }
    // speed breakers: laid by hand, so none is even. Side streets have them before a junction and again half way.
    const lay = (s) => {
      if (s < JR + 10 || s > st.length - JR - 10) return;
      const c = st.centre(s), twin = rng.chance(0.18);
      for (const k of twin ? [0, 1, 2] : [0]) { const q = st.centre(s + k * 1.3), b = { st, s: s + k * 1.3, x: q.x, y: q.y, heading: c.heading + rng.range(-0.05, 0.05), half: Math.max(st.halfWidth(s, 1), st.halfWidth(s, -1)), tall: twin ? 0.055 : rng.range(0.075, 0.14), long: twin ? 0.55 : rng.pick([0.9, 1.3, 2.6, 3.2]), seed: rng.range(0, 50), paint: rng.pick([0, 0, 1, 1, 2]) }; T.breakers.push(b); humps.add(q.x, q.y, b); }
    };
    if (st.length > 90) { if (rng.chance(st.main ? 0.22 : 0.5)) lay(JR + 13 + rng.range(0, 6)); if (rng.chance(st.main ? 0.22 : 0.5)) lay(st.length - JR - 13 - rng.range(0, 6)); }
    if (!st.main) for (let s = 95; s < st.length - 80; s += rng.range(90, 170)) if (rng.chance(0.6)) lay(s);
  }
  for (const J of city.junctions) for (const a of J.arms) {
    const s = a.s + a.dir * (JR + 4), p = a.st.pose(s, a.dir * (a.st.halfWidth(s, a.dir) + 0.4)); if (!a.st.name || a.st.length < 45 || fromStreet(p.x, p.y) < 0 || built(p.x, p.y, 0.3)) continue;
    T.boards.push({ ...p, name: a.st.name, h: a.end.heading }); block(p.x, p.y, 0.1);
  }
  T.solids = (x, y) => solid.near(x, y);
  const local = (b, x, y) => { const c = Math.cos(b.heading), n = Math.sin(b.heading), dx = x - b.x, dy = y - b.y; return [dx * c + dy * n, -dx * n + dy * c]; };
  T.rise = (b, u, v) => { const f = 1 - (2 * u / b.long) ** 2; if (f <= 0 || Math.abs(v) > b.half) return 0; return b.tall * f ** 0.8 * clamp(0.72 + 0.2 * Math.sin(v * 1.3 + b.seed) + 0.14 * Math.sin(v * 3.7 + b.seed * 3) + 0.05 * Math.sin(v * 9 + b.seed), 0.25, 1.1) * clamp((b.half - Math.abs(v)) / 0.5, 0, 1); };
  /** Height of the road here: only speed breakers rise above it. */
  T.lift = (x, y) => { let h = 0; for (const b of humps.near(x, y)) { if (Math.abs(b.x - x) > 14 || Math.abs(b.y - y) > 14) continue; h = Math.max(h, T.rise(b, ...local(b, x, y))); } return h; };
  /** Metres to the next speed breaker straight ahead, or Infinity. */
  T.ahead = (x, y, heading, far = 40) => { let low = Infinity; const c = Math.cos(heading), n = Math.sin(heading); for (const b of humps.near(x, y)) { const along = (b.x - x) * c + (b.y - y) * n, [, v] = local(b, x, y); if (along > -b.long / 2 - 2.5 && along < far && along < low && Math.abs(v) < b.half && Math.abs(Math.cos(b.heading - heading)) > 0.7) low = Math.max(0, along - b.long / 2); } return low; };
  return T;
}
