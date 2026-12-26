import { STEP, STEPS, predict } from '../src/predict.js';

/**
 * Vehicle paths from a small neural network trained on drone recordings of real
 * traffic. It replaces the guesses for motorbikes, cars, buses and trucks only.
 * Everyone else, and any vehicle seen for less than 1.5 s, keeps the hand-written
 * guesses from src/predict.js.
 */
export const PAST = 5;                    // 5 past moves of STEP: 1.5 s
export const MODES = 5;
const NEIGHBOURS = 8, RADIUS = 30;
const SMOOTH = 0.6;                       // seconds each side; of the widths tried, closest to true motion
const SHAPES = { n1: [8, 32], n2: [32, 32], t1: [47, 96], t2: [96, 96], out: [96, MODES * STEPS * 2 + MODES] };

// Class seen by the network. Autos and bicycles were not in the training data, so
// they appear only as neighbours, as the nearest thing that was.
const CLASS = { bike: 0, car: 1, bus: 2, truck: 3 };
const NEIGHBOUR_CLASS = { ...CLASS, auto: 1, cycle: 0 };

export class Network {
  constructor({ params }) {
    this.layers = {};
    for (const [name, [rows, cols]] of Object.entries(SHAPES)) {
      const { w, b } = params[name];
      if (w.length !== rows || b.length !== cols || w.some((r) => r.length !== cols)) throw new Error(`weights: ${name} should be ${rows}x${cols}`);
      this.layers[name] = { w: Float64Array.from(w.flat()), b: Float64Array.from(b) };
    }
  }

  dense(name, x) {
    const { w, b } = this.layers[name], y = Float64Array.from(b), n = b.length;
    for (let i = 0; i < x.length; i++) {
      if (x[i] === 0) continue;
      for (let j = 0; j < n; j++) y[j] += x[i] * w[i * n + j];
    }
    return y;
  }

  /**
   * past: PAST moves [x, y], oldest first, in metres. cls: 0 to 3.
   * neighbours: [{ x, y, vx, vy, cls }]. All in the vehicle's own frame, x forward
   * and y left, with velocities relative to its own.
   * Returns [{ p, path }], path = [x0, y0, ...] with STEPS + 1 points from (0, 0).
   */
  run(past, cls, neighbours) {
    const oneHot = (c) => [0, 1, 2, 3].map((k) => (k === c ? 1 : 0));
    const pool = new Float64Array(32);    // stays zero when there is nobody near
    neighbours.forEach((q, i) => {
      const h = relu(this.dense('n2', relu(this.dense('n1', [q.x / 10, q.y / 10, q.vx / 5, q.vy / 5, ...oneHot(q.cls)]))));
      for (let j = 0; j < 32; j++) pool[j] = i ? Math.max(pool[j], h[j]) : h[j];
    });
    const last = past[PAST - 1];
    const self = [...past.flat(), Math.hypot(...last) / STEP / 10, ...oneHot(cls)];
    const y = this.dense('out', relu(this.dense('t2', relu(this.dense('t1', [...self, ...pool])))));

    const logits = y.subarray(MODES * STEPS * 2), top = Math.max(...logits);
    const e = Array.from(logits, (l) => Math.exp(l - top)), sum = e.reduce((a, b) => a + b);
    return e.map((v, mode) => {
      const path = new Float64Array(2 * (STEPS + 1));
      for (let k = 1; k <= STEPS; k++) {
        for (let i = 0; i < 2; i++) path[2 * k + i] = last[i] * k + y[2 * (mode * STEPS + k - 1) + i];
      }
      return { p: v / sum, path };
    });
  }
}

function relu(x) {
  for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0;
  return x;
}

export class LearnedPredictor {
  constructor(weights) {
    this.net = new Network(weights);
    this.reset();
  }

  reset() { this.time = 0; this.seen = new Map(); }

  /** Same result as predict(tracks, guide, ego, dt, 'foresight') in src/predict.js. */
  predict(tracks, guide, ego, dt, time = this.time + dt) {
    if (time < this.time) this.reset();
    this.time = time;
    this.remember(tracks);
    const out = predict(tracks, guide, ego, dt, 'foresight');

    const others = [{ id: 'ego', s: ego.s, d: ego.d, vs: ego.v * Math.cos(ego.headingError), vd: ego.v * Math.sin(ego.headingError), cls: CLASS.car }];
    const vehicles = [];
    for (const p of out) {
      const { track, m } = p;
      if (!(track.kind in NEIGHBOUR_CLASS)) continue;
      const past = this.past(track.id, guide);
      const [vs, vd] = past ? past[PAST - 1].map((v) => v / STEP) : [m.vs, m.vd];
      others.push({ id: track.id, s: m.s, d: m.d, vs, vd, cls: NEIGHBOUR_CLASS[track.kind] });
      if (past && track.kind in CLASS) vehicles.push({ p, past, vs, vd });
    }
    for (const v of vehicles) v.p.guesses = this.guesses(v, others, guide);
    return out;
  }

  /** World positions of the last 1.5 s. Tracks that are gone are dropped. */
  remember(tracks) {
    const seen = new Map();
    for (const { id, x, y } of tracks) {
      const h = this.seen.get(id) || [];
      h.push({ t: this.time, x, y });
      while (h.length > 1 && h[1].t <= this.time - PAST * STEP + 1e-6) h.shift();
      seen.set(id, h);
    }
    this.seen = seen;
  }

  /**
   * The last PAST moves [ds, dd] in the present guide frame, or null if too short.
   * Tracks jitter, so each position is read off a curve fitted to the points within
   * SMOOTH of it. That also takes care of a dt that does not divide STEP.
   */
  past(id, guide) {
    const h = this.seen.get(id), now = this.time;
    if (now - h[0].t < PAST * STEP - 1e-6) return null;
    const pts = h.map((q) => { const f = guide.fromWorld(q.x, q.y); return [q.t - now, f.s, f.d]; });
    const at = Array.from({ length: PAST + 1 }, (_, i) => {
      const t = (i - PAST) * STEP, near = pts.filter((q) => Math.abs(q[0] - t) < SMOOTH + 0.01);
      return [fit(near, 1, t), fit(near, 2, t)];
    });
    return at.slice(1).map((q, i) => [q[0] - at[i][0], q[1] - at[i][1]]);
  }

  guesses({ p: { track, m, guesses: byHand }, past, vs, vd }, others, guide) {
    // Forward is where it went over the last 0.9 s or, if it barely moved, where it points.
    const recent = past.slice(-3), ds = recent.reduce((t, q) => t + q[0], 0), dd = recent.reduce((t, q) => t + q[1], 0);
    const angle = Math.hypot(ds, dd) > 0.6 ? Math.atan2(dd, ds) : track.heading - guide.heading_(m.s);
    const c = Math.cos(angle), n = Math.sin(angle);
    const local = (s, d) => [s * c + d * n, -s * n + d * c];

    const near = others.filter((o) => o.id !== track.id)
      .map((o) => ({ o, r: Math.hypot(o.s - m.s, o.d - m.d) }))
      .filter((q) => q.r <= RADIUS).sort((a, b) => a.r - b.r).slice(0, NEIGHBOURS)
      .map(({ o }) => {
        const [x, y] = local(o.s - m.s, o.d - m.d), [vx, vy] = local(o.vs - vs, o.vd - vd);
        return { x, y, vx, vy, cls: o.cls };
      });

    return this.net.run(past.map((q) => local(...q)), CLASS[track.kind], near).map(({ p, path }) => {
      for (let i = 0; i < path.length; i += 2) {
        const x = path[i], y = path[i + 1];
        path[i] = m.s + x * c - y * n; path[i + 1] = m.d + x * n + y * c;
      }
      return { name: closestName(path, byHand), p, path };
    }).sort((a, b) => b.p - a.p);
  }
}

/**
 * The page describes guesses by name, so each path borrows the name of the
 * hand-written guess it runs closest to. Two paths may share a name. "hold" wins
 * near-ties, as all four are nearly the same path for a vehicle standing still.
 */
export function closestName(path, byHand) {
  let best = 'hold', low = Infinity;
  for (const g of byHand) {
    let sum = g.name === 'hold' ? -0.2 * STEPS : 0;
    for (let i = 2; i < path.length; i += 2) sum += Math.hypot(path[i] - g.path[i], path[i + 1] - g.path[i + 1]);
    if (sum < low) { low = sum; best = g.name; }
  }
  return best;
}

/** Value at time t of the least-squares parabola through column col of [t, s, d] points. */
function fit(pts, col, t) {
  const n = pts.length, q = pts.map((p) => [p[0] - t, p[col] - pts[0][col]]);
  const sum = (f) => q.reduce((total, p) => total + f(p), 0);
  const t1 = sum(([u]) => u) / n, y1 = sum(([, y]) => y) / n;
  const s2 = sum(([u]) => (u - t1) ** 2), s3 = sum(([u]) => (u - t1) ** 3), s4 = sum(([u]) => (u - t1) ** 4) - s2 * s2 / n;
  const ty = sum(([u, y]) => (u - t1) * (y - y1)), tty = sum(([u, y]) => (u - t1) ** 2 * (y - y1));
  const det = s2 * s4 - s3 * s3;
  const a = det > 1e-9 ? (tty * s2 - ty * s3) / det : 0, b = s2 > 0 ? (ty - a * s3) / s2 : 0;
  return pts[0][col] + y1 + a * (t1 * t1 - s2 / n) - b * t1;
}
