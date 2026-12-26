import { clamp, lerp, makeRng, wrapAngle } from '../src/util.js';

/** The street map: curved streets that cross, with no lane markings anywhere. Metres; y is north. */
export const JR = 14;            // a junction reaches this far from its middle

/** A path sampled every metre, with the room on each side. Same methods as src/road.js, so the planner can use it. */
export class Path {
  constructor() { this.p = []; }
  push(x, y, l, r) {
    const p = this.p;
    if (!p.length) { p.push({ x, y, l, r }); return; }
    for (;;) {
      const a = p[p.length - 1], q = Math.hypot(x - a.x, y - a.y);
      if (q < 1) return;
      const f = 1 / q;
      p.push({ x: lerp(a.x, x, f), y: lerp(a.y, y, f), l: lerp(a.l, l, f), r: lerp(a.r, r, f) });
    }
  }
  get length() { return this.p.length - 1; }
  heading(i) {
    const a = this.p[Math.max(0, i - 1)], b = this.p[Math.min(this.length, i + 1)];
    return Math.atan2(b.y - a.y, b.x - a.x);
  }
  centre(s) {
    const i = clamp(Math.floor(s), 0, this.length - 1), f = s - i, a = this.p[i], b = this.p[i + 1], h = this.heading(i);
    return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), heading: h + wrapAngle(this.heading(i + 1) - h) * clamp(f, 0, 1) };
  }
  halfWidth(s, side) {
    const i = clamp(Math.floor(s), 0, this.length - 1), f = clamp(s - i, 0, 1), k = side > 0 ? 'l' : 'r';
    return lerp(this.p[i][k], this.p[i + 1][k], f);
  }
  pose(s, d) {
    const c = this.centre(s);
    return { x: c.x - Math.sin(c.heading) * d, y: c.y + Math.cos(c.heading) * d, heading: c.heading };
  }
  /** Nearest place on the path to a world point, looking from s - back to s + ahead. */
  project(x, y, s = 0, back = 25, ahead = 25) {
    const hi = Math.min(this.length, Math.ceil(s + ahead));
    let best = 0, low = Infinity;
    const test = (i) => { const q = (this.p[i].x - x) ** 2 + (this.p[i].y - y) ** 2; if (q < low) { low = q; best = i; } };
    for (let i = Math.max(0, Math.floor(s - back)); i <= hi; i += 4) test(i);
    for (let i = Math.max(0, best - 3), e = Math.min(this.length, best + 3); i <= e; i++) test(i);
    const p = this.p[best], h = this.heading(best);
    const along = (x - p.x) * Math.cos(h) + (y - p.y) * Math.sin(h);
    const c = this.centre(best + clamp(along, -1, 1));
    return { s: best + along, d: -(x - c.x) * Math.sin(c.heading) + (y - c.y) * Math.cos(c.heading), heading: c.heading };
  }
  bend(s) { return Math.abs(wrapAngle(this.heading(clamp(Math.round(s) + 3, 0, this.length)) - this.heading(clamp(Math.round(s) - 3, 0, this.length)))) / 6; }
}

const bezier = (a, c, b, t) => ({ x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * c.y + t * t * b.y });

export class City {
  /** data: a file from maps/, made by tools/make_map.py out of open map data. */
  constructor(data) {
    const rng = makeRng(7);
    this.data = data;
    this.junctions = data.junctions.map(([x, y], id) => ({ id, x, y, arms: [], offset: rng.range(0, 28) }));
    this.streets = data.streets.map((q, id) => {
      const st = new Path(), [a, b, u, v] = [rng.range(23, 41), rng.range(17, 30), rng.range(0, 6), rng.range(0, 6)];
      let run = 0;
      for (let i = 0; i < q.p.length; i += 2) {
        if (i) run += Math.hypot(q.p[i] - q.p[i - 2], q.p[i + 1] - q.p[i - 1]);
        st.push(q.p[i], q.p[i + 1], q.w + 0.4 * Math.sin(run / a + u), q.w + 0.4 * Math.sin(run / b + v));
      }
      const A = this.junctions[q.a], B = this.junctions[q.b], xs = st.p.map((p) => p.x), ys = st.p.map((p) => p.y);
      Object.assign(st, { id, name: q.n, main: q.w >= 6, stops: [{ J: A, s: 0 }, { J: B, s: st.length }], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
      A.arms.push({ st, s: 0, dir: 1 }); B.arms.push({ st, s: st.length, dir: -1 });
      return st;
    });
    for (const J of this.junctions) {
      for (const a of J.arms) { a.end = st_(a.st, a.s + a.dir * JR, a.dir); a.angle = Math.atan2(a.end.y - J.y, a.end.x - J.x); }
      J.arms.sort((a, b) => a.angle - b.angle);
      J.signal = J.arms.length > 2;
      J.lights = J.signal && J.arms.filter((a) => a.st.main).length > 1;       // small crossings have no lights: people take turns
      const first = (J.arms.find((a) => a.st.main) || J.arms[0])?.angle;
      J.phase = new Map(J.arms.map((a) => [a.st, Math.abs(Math.cos(a.angle - first)) > 0.7 ? 0 : 1]));
    }
  }
  /** Streets with any part near a point. */
  around(x, y, r) { return this.streets.filter(({ box: b }) => x > b[0] - r && x < b[2] + r && y > b[1] - r && y < b[3] + r); }

  /** Which streets may go now. A policeman's whistle rather than a machine: 10 s each way, 4 s to clear. */
  green(J, st, time) {
    if (!J.signal) return true;
    const t = (time + J.offset) % 28;
    return J.phase.get(st) === 0 ? t < 10 : t >= 14 && t < 24;
  }

  nearest(x, y) {
    let best = null;
    for (const st of this.around(x, y, 60).concat(this.around(x, y, 60).length ? [] : this.streets)) {
      const q = st.project(x, y, st.length / 2, st.length, st.length);
      if (!best || Math.abs(q.d) < Math.abs(best.d)) best = { st, ...q };
    }
    return best;
  }

  /** Cheapest list of exits from one arm to a junction. */
  plan(arm, goal) {
    const key = (a) => a.st.id + ':' + a.J.id + ':' + a.dir, open = [{ ...arm, cost: 0, exits: [] }], done = new Set();
    while (open.length) {
      open.sort((a, b) => b.cost - a.cost);
      const a = open.pop();
      if (a.J === goal) return a.exits;
      if (done.has(key(a))) continue;
      done.add(key(a));
      for (const e of a.J.arms) {
        if (e.st === a.st) continue;
        const n = nextStop(e.st, e.s, e.dir);
        open.push({ st: e.st, dir: e.dir, J: n.J, cost: a.cost + Math.abs(n.s - e.s) + 25 + (sharp(a, e) ? 400 : 0), exits: [...a.exits, e] });
      }
    }
    return [];
  }
}

function st_(st, s, dir) {
  const c = st.pose(s, 0), h = dir > 0 ? c.heading : c.heading + Math.PI, l = st.halfWidth(s, dir), r = st.halfWidth(s, -dir);
  const n = (d) => ({ x: c.x - Math.sin(h) * d, y: c.y + Math.cos(h) * d });
  return { x: c.x, y: c.y, heading: h, l, r, left: n(l), right: n(-r) };
}
export const nextStop = (st, s, dir) => (dir > 0 ? st.stops : [...st.stops].reverse()).find((o) => (o.s - s) * dir > 5);

/** How far a driver turns to go from one arm into another; more than about 115 degrees is not offered. */
const swing = (a, e) => wrapAngle(e.end.heading - (a.dir > 0 ? a.st.heading(a.st.length - JR) : a.st.heading(JR) + Math.PI));
const sharp = (a, e) => Math.abs(swing(a, e)) > 2;

/** A drive through the city: along a street, across or round junctions, and on. */
export class Route extends Path {
  constructor(city, st, s, dir, { exits = [], rng } = {}) {
    super();
    Object.assign(this, { city, rng, exits: [...exits], turns: [] });
    this.next = 0;
    this.along(st, s, dir);
  }
  along(st, s, dir) {
    const stop = nextStop(st, s, dir), e = stop.s - dir * JR;
    for (let t = s; (e - t) * dir > 0; t += dir) this.sample(st, t, dir);
    this.sample(st, e, dir);
    this.at = { st, dir, stop };
  }
  sample(st, t, dir) { const c = st.centre(t); this.push(c.x, c.y, st.halfWidth(t, dir), st.halfWidth(t, -dir)); }
  /** Go on through the junction at the end of the route. */
  extend() {
    const { st, dir, stop } = this.at, J = stop.J, a0 = { st, dir }, all = J.arms.filter((a) => a.st !== st), open = all.filter((a) => !sharp(a0, a)), ways = open.length ? open : all;
    const straight = ways.find((a) => Math.abs(swing(a0, a)) < 0.6);
    const out = this.exits.shift() || (straight && this.rng.chance(0.6) ? straight : this.rng.pick(ways));
    const turn = { J, st, s: this.length, kind: 'straight' };
    const a = st_(st, stop.s - dir * JR, dir), b = st_(out.st, out.s + out.dir * JR, out.dir);
    const by = wrapAngle(b.heading - a.heading);
    if (Math.abs(by) > 0.55) turn.kind = by > 0 ? 'left' : 'right';
    for (let t = 0; t <= 1; t += 0.04) { const q = bezier(a, J, b, t); this.push(q.x, q.y, lerp(a.l, b.l, t), lerp(a.r, b.r, t)); }
    turn.end = this.length;
    this.turns.push(turn);
    this.along(out.st, out.s + out.dir * JR, out.dir);
  }
  reach(s) { while (this.length < s) this.extend(); }
  turnAfter(s) { while (this.next < this.turns.length && this.turns[this.next].end < s) this.next++; return this.turns[this.next]; }
}

/** Kerb curves round a junction, from each arm to the next one anticlockwise. */
export function kerbs(J) {
  return J.arms.map((a, i) => {
    const b = J.arms[(i + 1) % J.arms.length], p = a.end.left, q = b.end.right, h = a.end.heading, k = b.end.heading;
    const cross = Math.cos(h) * Math.sin(k) - Math.sin(h) * Math.cos(k);
    let c = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    if (Math.abs(cross) > 0.4) { const t = ((q.x - p.x) * Math.sin(k) - (q.y - p.y) * Math.cos(k)) / cross; if (t < 0) c = { x: p.x + Math.cos(h) * t, y: p.y + Math.sin(h) * t }; }
    return [...Array(13)].map((_, n) => bezier(p, c, q, n / 12));
  });
}

/** Buildings with their real outlines. Heights are real where the map has them; the rest, and all colours, are made up. */
export function plots(city, seed = 11) {
  const rng = makeRng(seed), cells = new Map(), key = (x, y) => Math.floor(x / 25) + ',' + Math.floor(y / 25);
  const grounds = (city.data.green || []).filter((g) => g.c === 'stadium').map((g) => ({ n: g.n, poly: g.p.filter((_, i) => i % 2 === 0).map((x, i) => ({ x, y: g.p[2 * i + 1] })) }));
  const list = city.data.buildings.map((b) => {
    const xs = b.p.filter((_, i) => i % 2 === 0), ys = b.p.filter((_, i) => i % 2), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const size = Math.sqrt((box[2] - box[0]) * (box[3] - box[1])), high = b.h || (size > 26 ? rng.range(9, 24) : rng.range(4, 14));
    const o = { name: b.n || (grounds.find((g) => inside(xs.reduce((t, x) => t + x, 0) / xs.length, ys.reduce((t, y) => t + y, 0) / ys.length, g.poly)) || { n: '' }).n, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, box, poly: xs.map((x, i) => ({ x, y: ys[i] })), floors: Math.max(1, Math.round((high - 3.3) / 3.2)), style: high > 20 && rng.chance(0.6) ? 3 : Math.floor(rng.next() * 6), tint: rng.next(), shop: rng.chance(0.8) };
    for (let i = Math.floor(box[0] / 25); i <= Math.floor(box[2] / 25); i++) for (let j = Math.floor(box[1] / 25); j <= Math.floor(box[3] / 25); j++) { const k = i + ',' + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o); }
    return o;
  });
  return { list, near: (x, y) => { const out = new Set(); for (const u of [-4, 4]) for (const v of [-4, 4]) for (const b of cells.get(key(x + u, y + v)) || []) out.add(b); return [...out]; } };
}
export const inside = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const p = poly[i], q = poly[j]; if ((p.y > y) !== (q.y > y) && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) c = !c; } return c; };
/** Is a car-sized box touching a building? If so, the direction out. */
export function hitsBuilding(b, o) {
  const c = Math.cos(b.heading), n = Math.sin(b.heading), pts = [];
  for (const u of [-1, -0.5, 0, 0.5, 1]) for (const v of [-1, 1]) pts.push([b.x + c * u * b.L / 2 - n * v * b.W / 2, b.y + n * u * b.L / 2 + c * v * b.W / 2]);
  if (!pts.some(([x, y]) => inside(x, y, o.poly)) && !o.poly.some((p) => { const x = p.x - b.x, y = p.y - b.y; return Math.abs(x * c + y * n) < b.L / 2 && Math.abs(-x * n + y * c) < b.W / 2; })) return null;
  let best = null, low = Infinity;
  o.poly.forEach((p, i) => { const q = o.poly[(i + 1) % o.poly.length], l = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 || 1, t = clamp(((b.x - p.x) * (q.x - p.x) + (b.y - p.y) * (q.y - p.y)) / l, 0, 1), x = b.x - p.x - (q.x - p.x) * t, y = b.y - p.y - (q.y - p.y) * t, d = Math.hypot(x, y); if (d < low) { low = d; best = Math.atan2(y, x); } });
  return { away: inside(b.x, b.y, o.poly) ? best + Math.PI : best };
}
