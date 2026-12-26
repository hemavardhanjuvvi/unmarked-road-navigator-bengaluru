import { clamp } from './util.js';
import { STEP, STEPS } from './predict.js';
import { VEHICLES } from './agents.js';

/**
 * Chooses how to drive. Three published ideas are combined here:
 *  - sampling many smooth candidate paths beside a reference path (Werling et al., 2010)
 *  - one shared first move that must suit every future, then a separate plan
 *    for each future (contingency planning: LookOut, 2021; RACP, 2024)
 *  - weighing each future by its probability
 * It is a small original implementation, not a port of any of those systems.
 */
export const EGO = { L: 4.0, W: 1.75, wheelbase: 2.6, axleToCentre: 1.2 };
const TRUNK = 3;                                   // shared steps: 0.9 s
const ACCEL_FIRST = [-7, -4, -2.2, -1, 0, 1.3];
const ACCEL_THEN = [-4.5, -1.8, 0, 1.3];
const LATERAL = 9;
const MAX_FUTURES = 12;
const CRASH = 1000;
const SURFACE_SPEED = 4;                           // when potholes cannot be seen in time

/** Smooth sideways move over a travelled distance: returns offset, slope and bend. */
function quintic(d0, slope, d1, span) {
  const h = d1 - d0, m = slope * span;
  const a3 = 10 * h - 6 * m, a4 = -15 * h + 8 * m, a5 = 6 * h - 3 * m;
  return (x) => {
    const u = clamp(x / span, 0, 1);
    return [
      d0 + m * u + a3 * u ** 3 + a4 * u ** 4 + a5 * u ** 5,
      (m + 3 * a3 * u ** 2 + 4 * a4 * u ** 3 + 5 * a5 * u ** 4) / span,
      (6 * a3 * u + 12 * a4 * u ** 2 + 20 * a5 * u ** 3) / span ** 2,
    ];
  };
}
/** Distance to take over a sideways move: longer when faster, and long enough for the car to steer it. */
export const spanFor = (v, shift) => clamp(v * 2.4, Math.max(5.5, Math.sqrt(29 * Math.abs(shift))), 24);

/** Path pieces are arrays of { s, d, v } at each STEP. */
function piece(from, slope, target, accel, count, topSpeed) {
  const curve = quintic(from.d, slope, target, spanFor(from.v, target - from.d));
  const states = [];
  let { s, v } = from, travelled = 0, worstBend = 0, end = [from.d, slope, 0];
  for (let i = 0; i < count; i++) {
    const v1 = clamp(v + accel * STEP, 0, Math.max(v, topSpeed));
    const ds = ((v + v1) / 2) * STEP;
    travelled += ds; s += ds; v = v1;
    end = curve(travelled);
    worstBend = Math.max(worstBend, Math.abs(end[2]));
    states.push({ s, d: end[0], v, slope: end[1] });
  }
  return { states, slope: end[1], worstBend };
}

export class Planner {
  constructor() { this.lastTarget = null; this.lastAccel = 0; this.rough = 0; this.potholes = new Set(); this.waiting = 0; }

  plan(ego, guide, predictions, cruise, dt) {
    const start = { s: ego.s, d: ego.d, v: ego.v };
    const slope = Math.tan(clamp(ego.headingError, -0.9, 0.9));
    this.waiting = ego.v < 0.4 ? this.waiting + dt : 0;
    const relevant = predictions.filter((p) => this.matters(p, ego));

    let bend = 0;
    for (let s = ego.s; s < ego.s + 25; s += 5) bend = Math.max(bend, Math.abs(guide.curvature(s)));
    this.watchSurface(predictions, ego, dt);
    const wanted = Math.min(this.rough > 0 ? SURFACE_SPEED : cruise, Math.sqrt(2.4 / Math.max(bend, 1e-3)));
    const crosser = relevant.some((p) => this.isCrossing(p, ego)), bolting = relevant.some((p) => p.track.kind === 'cow' && Math.abs(p.m.vd) > 1);
    const ctx = { guide, relevant, wanted, patience: clamp(1 - this.waiting / 12, 0.35, 1) };

    // Sideways targets span the visible width of the road. There are no lanes to pick from.
    const ahead = ego.s + Math.max(8, ego.v * 2);
    const hi = guide.room(ahead, 1) - EGO.W / 2 - 0.25, lo = -guide.room(ahead, -1) + EGO.W / 2 + 0.25;
    const targets = Array.from({ length: LATERAL }, (_, i) => lo + ((hi - lo) * i) / (LATERAL - 1));
    const keep = clamp(ego.d, lo, hi);

    const futures = this.futures(relevant, ego);
    let best = null, tried = 0;
    const firstMoves = [];
    for (const target of [keep, ...targets]) {
      for (const accel of ACCEL_FIRST) {
        const trunk = piece(start, slope, target, accel, TRUNK, wanted);
        if (trunk.worstBend > 0.22 && accel > -4) continue;
        const cost = this.score(trunk.states, 0, ctx);
        let base = accel * accel * 0.5 * TRUNK * STEP + (accel < -4 ? 6 : 0);
        base += (bolting ? 4 : 0.8) * Math.abs(target - (this.lastTarget ?? ego.d));      // do not change sides in front of a running animal
        if (crosser && this.lastAccel <= -4) base += 8 * Math.max(0, accel - this.lastAccel);     // once yielding to someone crossing, keep to it
        // The shared move is held to the worst future too, but remote chances count for less.
        const worst = Math.max(...futures.map((f) => this.inFuture(cost, f) * Math.min(1, f.p / 0.12)));
        firstMoves.push({ target, accel, trunk, cost, bound: base + cost.fixed + 0.5 * worst });
      }
    }
    firstMoves.sort((a, b) => a.bound - b.bound);

    for (const move of firstMoves) {
      if (best && move.bound >= best.total) break;     // cannot beat the best plan any more
      const from = move.trunk.states[TRUNK - 1];
      const branches = [];
      for (const target of targets) {
        for (const accel of ACCEL_THEN) {
          const rest = piece(from, move.trunk.slope, target, accel, STEPS - TRUNK, wanted);
          if (rest.worstBend > 0.22) continue;
          tried++;
          const cost = this.score(rest.states, TRUNK, ctx);
          cost.fixed += accel * accel * 0.12 * (STEPS - TRUNK) * STEP + 0.25 * Math.abs(target - move.target);
          branches.push({ target, accel, states: rest.states, cost });
        }
      }
      let total = move.bound;
      const chosen = futures.map((future) => {
        const already = this.inFuture(move.cost, future);
        let pick = null, low = Infinity;
        for (const b of branches) {
          const c = b.cost.fixed + this.inFuture(b.cost, future);
          if (c < low) { low = c; pick = b; }
        }
        total += future.p * (Math.min(low, 3 * CRASH) + 0.5 * already);
        return { future, branch: pick, cost: low };
      });
      if (!best || total < best.total) best = { total, move, chosen };
    }

    this.lastTarget = best.move.target; this.lastAccel = best.move.accel;
    return {
      accel: best.move.accel, target: best.move.target, start, wanted,
      trunk: best.move.trunk.states,
      branches: best.chosen.filter((c) => c.branch).map((c) => ({
        p: c.future.p, states: c.branch.states, danger: c.cost > CRASH * 0.3, name: c.future.name,
      })),
      tried: tried + firstMoves.length,
      back: best.move.accel <= 0 && this.waiting > 5 && this.shouldBackUp(predictions, ego),
      reason: this.explain(ego, slope, best.move, ctx),
    };
  }

  /** A pothole first noticed very close means the surface is hard to see: go gently for the next 50 m. */
  watchSurface(predictions, ego, dt) {
    this.rough = Math.max(0, this.rough - Math.max(0, ego.v) * dt);
    for (const { track, m } of predictions) {
      if (track.kind !== 'pothole' || this.potholes.has(track.id)) continue;
      this.potholes.add(track.id);
      if (m.s > ego.s && m.s - ego.s < 9) this.rough = 50;
    }
  }

  /** A vehicle coming across the road ahead that has not yet passed our path. */
  isCrossing({ track, m }, ego) {
    return VEHICLES.has(track.kind) && Math.abs(m.vd) > 2 && Math.abs(m.vd) > Math.abs(m.vs) && m.s > ego.s && (ego.d - m.d) * m.vd > -2;
  }

  /** Traffic following in our own path is left to keep its distance, as drivers do. */
  matters(p, ego) {
    const ds = p.m.s - ego.s, touch = (p.m.W + EGO.W) / 2;
    if (ds > 60 || ds < -25) return false;
    if (ds < -(p.m.L + EGO.L) / 2 && (Math.abs(p.m.d - ego.d) < touch || p.m.vs < ego.v + 0.3)) return false;
    return true;
  }

  /** Stopped too close to something to steer round it: roll back if nobody is, or could soon be, behind. */
  shouldBackUp(predictions, ego) {
    const beside = (d, m, spare) => Math.abs(d - ego.d) < (m.W + EGO.W) / 2 + spare;
    const others = predictions.filter((p) => p.track.kind !== 'pothole' && p.track.kind !== 'hidden');
    const tooClose = others.some(({ m }) => {
      const gap = m.s - ego.s - (m.L + EGO.L) / 2;
      return m.s > ego.s && gap < 6 && Math.abs(m.vs) < 0.3 && beside(m.d, m, 0.3);
    });
    return tooClose && !others.some(({ m, guesses }) => guesses.some(({ path }) => {
      for (let k = 0; k <= 7; k++) {
        const ds = path[2 * k] - ego.s;
        if (ds < 0 && -ds < (m.L + EGO.L) / 2 + 2 && beside(path[2 * k + 1], m, 0.3)) return true;
      }
      return false;
    }));
  }

  /** The likeliest future, plus futures in which one road user does something else. */
  futures(relevant, ego) {
    const list = [{ p: 1, change: null, name: 'as expected' }];
    relevant.forEach((r, i) => {
      if (r.track.kind === 'pothole') return;
      const near = 1 / (1 + Math.abs(r.m.s - ego.s) / 25);
      r.guesses.slice(1).forEach((g, j) => {
        list.push({ p: g.p / r.guesses[0].p, change: [i, j + 1], rank: g.p * near, name: g.name });
      });
    });
    const kept = [list[0], ...list.slice(1).sort((a, b) => b.rank - a.rank).slice(0, MAX_FUTURES - 1)];
    const sum = kept.reduce((t, f) => t + f.p, 0);
    kept.forEach((f) => { f.p /= sum; });
    return kept;
  }

  inFuture(cost, future) {
    if (!future.change) return cost.usual;
    const [i, j] = future.change;
    return cost.usual - cost.each[i][0] + cost.each[i][j];
  }

  /** Cost of a piece of path: a fixed part, and a part for each guess about each road user. */
  score(states, offset, { guide, relevant, wanted, patience }) {
    let fixed = 0;
    for (const p of states) {
      const left = guide.room(p.s, 1), right = guide.room(p.s, -1);
      const usual = clamp(left * 0.36, 0, left - EGO.W / 2 - 0.4);   // keep left, without a lane
      fixed += STEP * (0.55 * (wanted - p.v) ** 2 * (p.v < wanted ? 1 : 2) / Math.max(4, wanted) * 3);
      fixed += STEP * 1.1 * (p.d - usual) ** 2;
      const over = Math.max(p.d + EGO.W / 2 - left, -p.d + EGO.W / 2 - right);
      if (over > -0.2) fixed += STEP * 60 * (over + 0.2);
      if (over > 0.35) fixed += STEP * 600;
    }
    const each = relevant.map((r) => r.guesses.map((g) => (g.empty ? this.caution(states, r) : this.risk(states, offset, r, g.path, patience))));
    return { fixed, each, usual: each.reduce((t, e) => t + e[0], 0) };
  }

  /** Ease off beside a spot that cannot be seen into, even if it is probably empty. */
  caution(states, { m }) {
    let cost = 0;
    for (const p of states) {
      const away = Math.abs(m.d - p.d) - EGO.W / 2;
      if (m.s > p.s - 2 && m.s - p.s < 9 && away < 2.5 && p.v > 4.5) cost += STEP * 1.2 * (2.5 - away) * (p.v - 4.5) ** 2;
    }
    return cost;
  }

  risk(states, offset, { m, track }, path, patience) {
    let cost = 0;
    const pothole = track.kind === 'pothole';
    const soft = track.kind === 'pedestrian' || track.kind === 'cow' || track.kind === 'hidden' ? 0.9 : 0.6;
    // Someone crossing may be a little early or late, more so the further ahead we look.
    const drift = 0.04 + (Math.abs(m.vd) > 1 ? 0.12 * Math.abs(m.vd) : 0);
    for (let i = 0; i < states.length; i++) {
      const k = offset + i + 1, p = states[i];
      const ds = path[2 * k] - p.s, dd = path[2 * k + 1] - p.d;
      const along = Math.abs(ds) - (m.L + EGO.L) / 2, across = Math.abs(dd) - (m.W + EGO.W) / 2 - 1.2 * Math.min(0.5, Math.abs(p.slope));
      if (pothole) {
        if (along < 0 && across < -0.15) cost += STEP * 2.5 * p.v ** 2;
        continue;
      }
      const t = k * STEP;
      if (along < 0.4 + 0.08 * t && across < (0.15 + drift * t) * patience) {
        // Contact. Sooner is worse, because there is less time left to change it.
        const impact = Math.abs(p.v - m.vs) + 0.5;
        cost += CRASH * Math.exp(-t / 5) * (p.v < 0.2 ? 0.05 : 0.4 + impact / 12);
        break;
      }
      const margin = soft * patience;
      if (along < 0.5 && across < margin) cost += STEP * 7 * (margin - across) * (1 + p.v);
      // Pass people and animals slowly when passing close.
      const shy = track.kind === 'cow' ? 3 : 1.8;                // cattle bolt further than people step
      if (soft > 0.6 && along < 3 && across < shy && p.v > 4) cost += STEP * (track.kind === 'cow' ? 2.4 : 1.2) * (shy - across) * (p.v - 4) ** 2;
      // Do not rush past a moving vehicle that has room to swing across.
      const closing = p.v - m.vs;
      if (VEHICLES.has(track.kind) && m.vs > 1 && closing > 3 && ds > -2 && along < 6 && across < 2.5) cost += STEP * 0.8 * (2.5 - Math.max(0, across)) * (closing - 3) ** 2;
      const headway = 3 * patience + 0.8 * p.v;
      if (ds > 0 && along < headway && across < 0.1) cost += STEP * 14 * (1 - along / headway);
    }
    return cost;
  }

  /** What would go wrong if we simply carried on? The largest risk is the reason shown. */
  explain(ego, slope, move, ctx) {
    const start = { s: ego.s, d: ego.d, v: ego.v };
    const goOn = piece(start, slope, ego.d, 0.4, STEPS, ctx.wanted);
    const cost = this.score(goOn.states, 0, ctx);
    let top = null;
    ctx.relevant.forEach((r, i) => r.guesses.forEach((g, j) => {
      const weight = g.p * cost.each[i][j];
      if (weight > 12 && (!top || weight > top.weight)) top = { weight, id: r.track.id, kind: r.track.kind, behind: r.track.behind, guess: g.name, p: r.guesses.reduce((t, q) => t + (q.name === g.name ? q.p : 0), 0), side: Math.sign(r.m.d - ego.d) };
    }));
    const shift = move.target - ego.d;
    const action = ego.v < 0.4 && move.accel <= 0 ? 'wait' : move.accel <= -4 ? 'brake'
      : move.accel < -0.5 ? 'slow' : Math.abs(shift) > 0.7 ? (shift > 0 ? 'left' : 'right') : 'go';
    return { action, cause: top };
  }
}
