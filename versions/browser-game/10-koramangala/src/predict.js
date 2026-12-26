import { clamp } from './util.js';
import { VEHICLES } from './agents.js';

/**
 * The "foresight". For each tracked road user this keeps several guesses about
 * what it will do next, each with a probability, and updates those probabilities
 * from how it actually moves (Bayes' rule).
 *
 * The starting probabilities and speeds are set by hand. Nothing is learned from
 * data. A model trained on Indian traffic data would replace this file.
 */
export const STEP = 0.3;
export const STEPS = 15;                 // 4.5 seconds ahead

const PRIORS = {
  auto:  { hold: 0.60, inward: 0.14, outward: 0.12, brake: 0.14 },
  bike:  { hold: 0.62, inward: 0.18, outward: 0.14, brake: 0.06 },
  car:   { hold: 0.76, inward: 0.08, outward: 0.08, brake: 0.08 },
  bus:   { hold: 0.80, inward: 0.05, outward: 0.05, brake: 0.10 },
  truck: { hold: 0.82, inward: 0.05, outward: 0.05, brake: 0.08 },
  cycle: { hold: 0.74, inward: 0.12, outward: 0.08, brake: 0.06 },
  pedestrian: { along: 0.80, cross: 0.20 },
  cow:   { stay: 0.70, left: 0.15, right: 0.15 },
  hidden: { nobody: 0.90, steps: 0.10 },
};
const SIDE_SPEED = { auto: 0.8, bike: 1.1, car: 0.7, bus: 0.5, truck: 0.5, cycle: 0.6 };

export const PHRASE = {
  hold: 'hold its line', inward: 'drift into the middle', outward: 'pull to its edge', brake: 'stop suddenly',
  along: 'stay at the edge', cross: 'cross the road', stay: 'stay put', left: 'wander left', right: 'wander right',
  nobody: 'hide nobody', steps: 'hide someone about to step out', still: 'stay put',
};

/** Motion each guess expects right now: [sideways speed, forward acceleration]. */
function expected(kind, name, m) {
  const inward = m.inward;
  switch (name) {
    case 'inward': return [inward * SIDE_SPEED[kind], 0];
    case 'outward': return [-inward * SIDE_SPEED[kind], 0];
    case 'brake': return [0, -2.5];
    case 'cross': return [m.crossDir * 1.3, 0];
    case 'left': return [Math.max(0.6, m.vd), 0];
    case 'right': return [Math.min(-0.6, m.vd), 0];
    default: return [kind in SIDE_SPEED && Math.abs(m.vd) > 1 ? m.vd : 0, 0];     // a crossing vehicle keeps crossing
  }
}

export function updateBelief(track, m, dt) {
  const prior = PRIORS[track.kind];
  if (!prior) return { still: 1 };
  const belief = track.belief || { ...prior };
  const spread = track.kind === 'pedestrian' ? 0.4 : track.kind === 'cow' ? 0.3 : 0.45;
  let total = 0;
  for (const name in belief) {
    const [vd, a] = expected(track.kind, name, m);
    const z = ((m.vd - vd) / spread) ** 2 + ((m.acc - a) / 1.8) ** 2;
    // Evidence is scaled by dt because successive measurements are not independent.
    if (track.fresh !== false) belief[name] *= Math.exp(-0.5 * Math.min(z, 12) * dt * 4.5);
    total += belief[name];
  }
  const forget = Math.min(1, dt * 0.8);  // drift back to the prior: people change their minds
  for (const name in belief) belief[name] = (1 - forget) * (belief[name] / total) + forget * prior[name];
  track.belief = belief;
  return belief;
}

/** Path for one guess, as [s0, d0, s1, d1, ...] in the guide frame. */
function rollout(kind, name, m, guide) {
  const path = new Float64Array(2 * (STEPS + 1));
  let { s, d, vs, vd } = m;
  const heading = Math.sign(vs) || 1, start = d;
  const inward = m.inward;
  // A clear sideways move is believed; a slight one is mostly measuring noise and fades out.
  const angle = Math.abs(Math.atan2(vd, Math.abs(vs)));
  const crossing = Math.abs(vd) > 1 && angle > 0.5;
  const fade = crossing ? 1 : Math.abs(vd) > 0.35 ? 0.92 : 0.75;
  for (let i = 0; i <= STEPS; i++) {
    path[2 * i] = s; path[2 * i + 1] = d;
    const slowing = VEHICLES.has(kind) && m.acc < -0.8 ? Math.min(5, -m.acc) : 0;      // already braking: expect that to go on
    const drop = name === 'brake' ? Math.max(2.5, slowing) : slowing;
    if (drop) vs = heading * Math.max(0, Math.abs(vs) - drop * STEP);
    if (VEHICLES.has(kind)) {
      if (name === 'hold' || name === 'brake') vd *= fade;
      else {
        const toward = name === 'inward' ? inward : -inward, seen = Math.max(0, m.vd * toward);     // as fast as it is already going
        vd = Math.abs(d - start) < (seen > 0.6 ? 3 : 1.8) ? toward * Math.min(Math.max(SIDE_SPEED[kind], seen), 0.35 * Math.abs(vs)) : 0;
      }
    } else if (name === 'cross') { vd = m.crossDir * Math.max(1.2, Math.abs(m.vd)); vs *= 0.6; }
    else if (name === 'along') vd *= 0.5;
    else if (name === 'left') vd = Math.max(0.7, m.vd);
    else if (name === 'right') vd = Math.min(-0.7, m.vd);
    else if (name === 'stay') { vs *= 0.5; vd *= 0.5; }
    else if (name === 'steps') vd = Math.abs(d - start) < 1.3 ? m.crossDir * 1.4 : 0;
    s += vs * STEP; d += vd * STEP;
    if (VEHICLES.has(kind) && !crossing) {
      const w = m.W / 2;
      d = clamp(d, Math.min(start, -guide.room(s, -1) + w), Math.max(start, guide.room(s, 1) - w));
    }
  }
  return path;
}

/**
 * Turn tracks into predictions: [{ track, m, guesses: [{ name, p, path }] }].
 * mode 'foresight' keeps several guesses. mode 'reactive' is the comparison
 * driver: it assumes everyone simply carries on as they are moving now.
 */
export function predict(tracks, guide, ego, dt, mode) {
  const out = [];
  for (const track of tracks) {
    const f = guide.fromWorld(track.x, track.y);
    const c = Math.cos(f.heading), n = Math.sin(f.heading);
    const m = { s: f.s, d: f.d, vs: track.vx * c + track.vy * n, vd: -track.vx * n + track.vy * c, L: track.L, W: track.W };
    // Something standing at an angle covers more of the road's width.
    const sin = Math.abs(Math.sin(track.heading - f.heading)), cos = Math.abs(Math.cos(track.heading - f.heading));
    m.L = track.L * cos + track.W * sin;
    m.W = track.W * cos + track.L * sin;
    if (track.kind === 'cow') m.W = Math.max(m.W, 1.7);          // it can turn side-on in a moment
    const speed = Math.abs(m.vs);
    track.acc = track.speed === undefined ? 0 : track.acc + 0.3 * ((speed - track.speed) / dt - track.acc);
    track.speed = speed;
    m.acc = track.acc;
    m.crossDir = Math.abs(m.vd) > 0.4 ? Math.sign(m.vd) : -Math.sign(m.d) || 1;
    // "Inward" keeps its meaning while someone crosses the middle; it is reset once they are well over.
    const inward = -Math.sign(m.d) || -1;
    if (track.inward === undefined || (inward !== track.inward && Math.abs(m.d) > 1.5)) {
      if (track.inward !== undefined && track.belief?.inward !== undefined) {
        [track.belief.inward, track.belief.outward] = [track.belief.outward, track.belief.inward];
      }
      track.inward = inward;
    }
    m.inward = track.inward;
    const p = { track, m, guesses: [] };
    if (mode === 'reactive') {
      // Vehicles use the same "hold" path as below, so noise is smoothed alike for both drivers.
      const vehicle = VEHICLES.has(track.kind);
      const path = vehicle ? rollout(track.kind, 'hold', m, guide) : new Float64Array(2 * (STEPS + 1));
      if (!vehicle) for (let i = 0; i <= STEPS; i++) { path[2 * i] = m.s + m.vs * i * STEP; path[2 * i + 1] = m.d + m.vd * i * STEP; }
      p.guesses.push({ name: VEHICLES.has(track.kind) ? 'hold' : 'still', p: 1, path });
    } else {
      const belief = updateBelief(track, m, dt);
      for (const name in belief) p.guesses.push({ name, p: belief[name], path: rollout(track.kind, name, m, guide) });
      p.guesses.sort((a, b) => b.p - a.p);
    }
    out.push(p);
    if (mode === 'foresight' && track.L > 3.5 && speed < 0.5 && f.s > ego.s) out.push(hiddenPerson(track, m, guide, dt, ego.v < 2));
  }
  return out;
}

/** Someone may be standing out of sight beyond a stopped vehicle. */
function hiddenPerson(track, m, guide, dt, slow) {
  if (slow) track.watched = (track.watched || 0) + dt;        // only a proper look counts, not a glance in passing
  const dir = -Math.sign(m.d) || 1;
  const h = { s: m.s + m.L / 2 + 0.8, d: m.d + dir * (m.W / 2 - 0.3), vs: 0, vd: 0, L: 0.6, W: 0.6, acc: 0, crossDir: dir };
  const steps = PRIORS.hidden.steps / (1 + (track.watched || 0) / 3);     // the longer nobody appears, the less likely
  return {
    track: { id: `hidden-${track.id}`, kind: 'hidden', behind: track.kind }, m: h,
    guesses: [['nobody', 1 - steps], ['steps', steps]].map(([name, p]) => ({ name, p, path: rollout('hidden', name, h, guide), empty: name === 'nobody' })),
  };
}
