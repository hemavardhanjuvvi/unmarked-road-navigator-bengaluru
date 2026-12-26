import { clamp } from './util.js';

/**
 * Everyone else on the road, and how they really behave. Behaviour is scripted
 * with random choices. The car under test never reads the hidden state below
 * (goal, pause, crossing and so on); it only sees positions, as a camera would.
 */
export const KINDS = {
  auto:       { label: 'auto-rickshaw', L: 2.7, W: 1.35, v: [5, 8.5],  accel: 1.3, brake: 3.5, side: 1.1, weave: 0.35 },
  bike:       { label: 'motorbike',     L: 2.0, W: 0.75, v: [7, 12],   accel: 2.2, brake: 4.5, side: 1.6, weave: 0.6 },
  car:        { label: 'car',           L: 4.0, W: 1.7,  v: [7, 11],   accel: 1.6, brake: 4.0, side: 1.0, weave: 0.15 },
  bus:        { label: 'bus',           L: 10,  W: 2.5,  v: [6, 9],    accel: 0.9, brake: 3.0, side: 0.7, weave: 0.1 },
  truck:      { label: 'truck',         L: 7.5, W: 2.4,  v: [5, 8],    accel: 0.8, brake: 3.0, side: 0.7, weave: 0.1 },
  cycle:      { label: 'bicycle',       L: 1.8, W: 0.65, v: [2.5, 4.5], accel: 0.8, brake: 2.5, side: 0.8, weave: 0.3 },
  pedestrian: { label: 'pedestrian',    L: 0.6, W: 0.6,  v: [0.9, 1.5] },
  cow:        { label: 'cow',           L: 2.2, W: 0.9,  v: [0.4, 0.9] },
  cart:       { label: 'handcart',      L: 1.8, W: 1.1,  v: [0, 0] },
  pothole:    { label: 'pothole',       L: 1.3, W: 1.1,  v: [0, 0] },
};
export const VEHICLES = new Set(['auto', 'bike', 'car', 'bus', 'truck', 'cycle']);

let nextId = 1;

export function makeAgent(kind, rng, props) {
  const k = KINDS[kind];
  const a = {
    id: nextId++, kind, L: k.L, W: k.W, s: 0, d: 0, dir: 1, v: 0, vd: 0, yaw: 0,
    cruise: rng.range(...k.v), goal: 0, pause: 0, parked: false, phase: rng.range(0, 6.28),
    tint: rng.next(), walk: 0, crossing: 0, ...props,
  };
  if (!props || props.goal === undefined) a.goal = a.d;
  if (VEHICLES.has(kind) && !a.parked) a.v = a.cruise;
  return a;
}

/** Intelligent Driver Model (Treiber, Hennecke and Helbing, 2000). */
export function idm(v, wanted, gap, closing, accel, brake) {
  const spacing = 1.5 + Math.max(0, v * 1.0 + (v * closing) / (2 * Math.sqrt(accel * brake)));
  const free = wanted > 0.1 ? (v / wanted) ** 4 : v * 4;
  return accel * (1 - free - (spacing / Math.max(gap, 0.3)) ** 2);
}

export function stepAgent(a, others, road, rng, dt, time) {
  if (a.kind === 'pothole' || a.kind === 'cart' || a.parked) { a.v = a.vd = 0; return; }
  if (a.kind === 'pedestrian') return stepPedestrian(a, others, road, rng, dt);
  if (a.kind === 'cow') return stepCow(a, others, road, rng, dt);
  stepVehicle(a, others, road, rng, dt, time);
}

function stepVehicle(a, others, road, rng, dt, time) {
  const k = KINDS[a.kind];
  const room = (side) => road.halfWidth(a.s, side) - a.W / 2 - 0.2;

  // Random changes of mind.
  if (a.pause > 0) a.pause -= dt;
  else if (a.kind === 'auto' && rng.chance(0.03 * dt)) { a.pause = rng.range(3, 7); a.goal = a.dir * room(a.dir); }
  if (rng.chance((a.kind === 'bike' || a.kind === 'auto' ? 0.12 : 0.04) * dt)) {
    // Usually somewhere on its own side, sometimes out over the middle.
    a.goal = a.dir * rng.range(rng.chance(0.2) ? -0.8 : 0.4, room(a.dir));
  }

  // Look for the emptiest strip of road near where it wants to be.
  a.stuck = a.v < 0.4 && a.pause <= 0 ? (a.stuck || 0) + dt : Math.max(0, (a.stuck || 0) - 2 * dt);
  a.look = (a.look || 0) - dt;
  if (a.look <= 0) { a.look = 0.3; a.strip = freestStrip(a, others, room, a.pause > 0 ? 6 : 0); }
  let target = a.strip.d + (a.strip.free > 25 ? k.weave * Math.sin(time * 0.9 + a.phase) : 0);
  let acc = idm(a.v, a.pause > 0 ? 0 : a.cruise, 1e3, 0, k.accel, k.brake);

  const wall = [-Infinity, Infinity];
  let nearest = Infinity, blocker = null, behind = Infinity;
  for (const o of others) {
    if (o === a || o.kind === 'pothole') continue;
    const ahead = (o.s - a.s) * a.dir;
    const touch = (a.W + o.W + a.L * Math.abs(Math.sin(a.lean || 0))) / 2;
    const offset = o.d - a.d;
    const gap = Math.abs(ahead) - (a.L + o.L) / 2;
    if (gap < 1.2 && Math.abs(offset) < touch + 0.7 && Math.abs(offset) > touch * 0.7) {
      if (offset > 0) wall[1] = Math.min(wall[1], o.d - touch - 0.3);        // someone alongside:
      else wall[0] = Math.max(wall[0], o.d + touch + 0.3);                   // do not close in
    }
    if (ahead <= 0 && Math.abs(offset) < touch + 0.1) behind = Math.min(behind, gap);
    if (ahead <= 0 || ahead > 40) continue;
    const along = (o.v || 0) * o.dir * a.dir;     // its speed in my direction
    const soon = clamp(gap / Math.max(a.v - along, 0.5), 0, 1.5);
    const later = offset + ((o.vd || 0) - a.vd) * soon;
    if (Math.min(Math.abs(offset), Math.abs(later)) < touch + 0.15) {
      if (gap < nearest) { nearest = gap; blocker = o; }
      acc = Math.min(acc, idm(a.v, a.cruise, gap, a.v - along, k.accel, k.brake));
    }
  }
  // Boxed in for a while: edge round the obstacle at walking pace if there is a way.
  // Something small can still be shuffled sideways when it is already nose to nose.
  const edging = a.stuck > 1.5 && a.strip.free > 3 && (nearest > 0.45 || a.L < 3);
  if (edging && nearest > 0.45) acc = Math.max(acc, a.v < 0.7 ? 0.8 : 0);
  // Still face to face: whoever loses patience first rolls back to make room. Queues do not.
  const facing = blocker && !blocker.parked && VEHICLES.has(blocker.kind || 'car') && blocker.dir !== a.dir;
  if (a.stuck > 4 + a.phase && facing && nearest < 3) { a.back = 4; a.stuck = 0; }
  a.back = behind > 1.5 ? Math.max(0, (a.back || 0) - dt) : 0;

  acc = clamp(acc, -7, k.accel);
  a.v = a.back > 0 ? Math.max(-0.7, a.v - 0.8 * dt) : Math.max(0, a.v + acc * dt);
  target = clamp(target, -room(-1), room(1));
  if (wall[0] < wall[1]) target = clamp(target, wall[0], wall[1]);
  const maxSide = Math.max(Math.min(k.side, (a.L > 5 ? 0.15 : 0.35) * a.v), edging ? (a.L > 5 ? 0.12 : 0.35) : 0);
  const want = clamp((target - a.d) * 1.2, -maxSide, maxSide);
  a.vd += clamp(want - a.vd, -2.5 * dt, 2.5 * dt);
  a.s += a.dir * a.v * dt;
  a.d += a.vd * dt;
  // Heading follows the path, but a vehicle cannot swing round on the spot.
  const lean = clamp(Math.atan2(a.vd, Math.max(a.v, 1)), a.L > 5 ? -0.16 : -0.4, a.L > 5 ? 0.16 : 0.4);
  a.lean = (a.lean || 0) + clamp(lean - (a.lean || 0), -0.6 * dt, 0.6 * dt);
  a.yaw = a.dir > 0 ? a.lean : Math.PI - a.lean;
}

/** Compare strips across the road by how far each is clear, preferring its own side. */
function freestStrip(a, others, room, reluctance) {
  const lo = -room(-1), hi = room(1);
  let best = null;
  for (let i = 0; i <= 12; i++) {
    const d = i === 12 ? clamp(a.goal, lo, hi) : lo + ((hi - lo) * i) / 11;
    let free = 40;
    for (const o of others) {
      if (o === a || o.kind === 'pothole') continue;
      const ahead = (o.s - a.s) * a.dir;
      if (ahead < -(a.L + o.L) / 2 || ahead > 45) continue;
      if (Math.abs(o.d - d) > (a.W + o.W) / 2 + 0.3) continue;
      const along = (o.v || 0) * o.dir * a.dir;
      const gap = Math.max(0, ahead - (a.L + o.L) / 2);
      free = Math.min(free, along >= 0 ? gap + along * 3 : gap * a.cruise / (a.cruise - along));
    }
    const wrongSide = Math.max(0, -d * a.dir);
    const score = Math.min(free, 28) - 1.6 * Math.abs(d - a.goal) - (1 + reluctance) * Math.abs(d - a.d) - 2.5 * wrongSide;
    if (!best || score > best.score) best = { d, free, score };
  }
  return best;
}

/** Cattle and people move off when a vehicle has stood waiting (and hooting) in front of them. */
function hootedAt(a, others) {
  return others.some((o) => o.stuck > 2.5 && (a.s - o.s) * o.dir > 0 && (a.s - o.s) * o.dir < o.L / 2 + 9 && Math.abs(a.d - o.d) < 2.6);
}

function stepPedestrian(a, others, road, rng, dt) {
  const edge = (side) => side * (road.halfWidth(a.s, side) + 0.5);
  if (!a.crossing) {
    a.vd = clamp(edge(Math.sign(a.d) || 1) - a.d, -0.5, 0.5);
    a.v = a.walk;
    if (rng.chance((a.eager || 0.05) * dt)) { a.crossing = -Math.sign(a.d) || 1; a.v = 0; }
  } else {
    // Some people wait for a close vehicle and some do not.
    const danger = a.careful && others.some((o) => VEHICLES.has(o.kind) || o.isEgo ? (() => {
      const away = (a.s - o.s) * o.dir - o.L / 2;
      const side = (o.d - a.d) * a.crossing;
      return o.v > 1 && away > 0 && away / o.v < 2 && side > 0 && side < 3.5;
    })() : false);
    const want = danger ? 0 : a.crossing * a.cruise;
    a.vd += clamp(want - a.vd, -3 * dt, 3 * dt);
    a.v = 0;
    // Walk round a vehicle standing in the way.
    const inWay = others.some((o) => o !== a && o.L > 1.5 && o.kind !== 'pothole' && Math.abs(o.s - a.s) < o.L / 2 + 0.5
      && (o.d - a.d) * a.crossing > 0 && Math.abs(o.d - a.d) < o.W / 2 + 0.9);
    if (inWay) { a.vd = 0; a.v = 1; }
    if ((a.d - edge(a.crossing)) * a.crossing > 0) { a.crossing = 0; a.eager = 0; }
  }
  a.s += a.dir * a.v * dt;
  a.d += a.vd * dt;
  if (Math.hypot(a.v, a.vd) > 0.1) a.yaw = Math.atan2(a.vd, a.dir * a.v);
}

function stepCow(a, others, road, rng, dt) {
  if (rng.chance(0.15 * dt)) {
    if (a.moving) a.moving = false;
    else { a.moving = true; a.want = rng.range(-Math.PI, Math.PI); }
  }
  const nose = [a.s + 1.6 * Math.cos(a.yaw), a.d + 1.6 * Math.sin(a.yaw)];
  const blocked = others.some((o) => o !== a && o.kind !== 'pothole'
    && Math.abs(o.s - nose[0]) < o.L / 2 + 0.4 && Math.abs(o.d - nose[1]) < o.W / 2 + 0.4);
  // Hooted at, it makes for the nearer edge, or walks on past whatever stands in its way.
  if (hootedAt(a, others)) { a.moving = true; a.want = blocked ? 0 : a.d >= 0 ? 1.4 : -1.4; }
  const speed = a.moving && !blocked ? a.cruise : 0;
  if (a.moving) a.yaw += clamp(Math.atan2(Math.sin(a.want - a.yaw), Math.cos(a.want - a.yaw)), -0.8 * dt, 0.8 * dt);
  if (a.d > road.halfWidth(a.s, 1) + 0.5 && Math.sin(a.yaw) > 0) a.want = -Math.PI / 2;
  if (a.d < -road.halfWidth(a.s, -1) - 0.5 && Math.sin(a.yaw) < 0) a.want = Math.PI / 2;
  a.vd = speed * Math.sin(a.yaw);
  a.v = speed * Math.cos(a.yaw);
  a.dir = 1;
  a.s += a.v * dt;
  a.d += a.vd * dt;
}
