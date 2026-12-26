import { boxesOverlap, clamp, makeRng, wrapAngle } from './util.js';
import { Road } from './road.js';
import { KINDS, VEHICLES, makeAgent, stepAgent } from './agents.js';
import { Perception } from './perception.js';
import { predict } from './predict.js';
import { EGO, Planner, spanFor } from './planner.js';

export const DT = 0.05;
const PLAN_EVERY = 3;                     // replan every 0.15 s

/** One run: the true world, plus the car that sees part of it and decides. */
export class Simulation {
  constructor({ seed = 1, mode = 'foresight', traffic = 1, cruise = 10, learned = null } = {}) {
    // learned: a fresh LearnedPredictor (model/learned.js), needed only for mode 'learned'.
    if (mode === 'learned' && !learned) throw new Error("mode 'learned' needs a predictor");
    Object.assign(this, { seed, mode, traffic, cruise, learned });
    // Separate streams, so both drivers meet the same road and the same kinds of traffic.
    this.rng = makeRng(seed);
    this.placeRng = makeRng(seed ^ 0x2545f491);        // fixed things, the same whoever drives
    this.road = new Road(seed);
    this.perception = new Perception(makeRng(seed ^ 0x9e3779b9));
    this.planner = new Planner();
    this.time = 0; this.tick = 0;
    this.agents = [];
    this.contacts = [];
    this.stats = { distance: 0, hardBrakes: 0, stopped: 0, offRoad: 0, potholes: 0, closeCalls: 0 };
    const p = this.road.pose(20, 1.4);
    this.ego = { isEgo: true, id: 0, x: p.x, y: p.y, heading: p.heading, v: cruise * 0.6, a: 0, steer: 0, L: EGO.L, W: EGO.W, dir: 1, s: 20, d: 1.4 };
    this.nextStatic = 48;
    this.spawnClock = 0;
    for (let i = 0; i < 4 * traffic; i++) this.spawnMoving(this.rng.range(45, 110));
    this.populate();
    this.think();
  }

  // ---- traffic ---------------------------------------------------------

  /** Fill in things that belong to a place: potholes, parked vehicles, cattle, people. */
  populate() {
    while (this.nextStatic < this.ego.s + 110) {
      const s = this.nextStatic, r = this.placeRng, road = this.road;
      const what = r.weighted({ potholes: 3, parked: 2.4, cow: 1.5, people: 2.4, cart: 0.8 });
      const side = r.chance(0.65) ? 1 : -1, room = road.halfWidth(s, side);
      if (what === 'potholes') {
        for (let i = 0, n = 1 + Math.floor(r.next() * 3); i < n; i++) {
          this.add('pothole', { s: s + r.range(0, 7), d: r.range(-0.75, 0.75) * room, yaw: r.range(0, 3) }, r);
        }
      } else if (what === 'parked') {
        const kind = r.weighted({ truck: 2, bus: 1.2, car: 2, auto: 2 });
        const d = side * (room - KINDS[kind].W / 2 - r.range(-0.7, 0.2));
        this.add(kind, { s, d, dir: side, parked: true }, r);
        if (r.chance(0.45)) {
          this.add('pedestrian', { s: s + KINDS[kind].L / 2 + r.range(0.7, 1.6), d, eager: 0.14, careful: r.chance(0.55) }, r);
        }
      } else if (what === 'cow') {
        for (let i = 0, n = 1 + Math.floor(r.next() * 2.5); i < n; i++) {
          this.add('cow', { s: s + r.range(0, 9), d: side * r.range(0.35, 1.05) * room, yaw: r.range(-3, 3), moving: r.chance(0.3), want: r.range(-3, 3) }, r);
        }
      } else if (what === 'people') {
        for (let i = 0, n = 1 + Math.floor(r.next() * 3); i < n; i++) {
          const sd = r.sign();
          this.add('pedestrian', { s: s + r.range(0, 12), d: sd * (road.halfWidth(s, sd) + r.range(0.1, 0.9)), dir: r.sign(), walk: r.chance(0.6) ? r.range(0.6, 1.4) : 0, eager: r.pick([0.02, 0.05, 0.12]), careful: r.chance(0.65) }, r);
        }
      } else this.add('cart', { s, d: side * (room - 0.5), dir: side }, r);
      this.nextStatic += r.range(16, 40) / Math.max(0.4, this.traffic);
    }
  }

  spawnMoving(s, behind = false) {
    const r = this.rng;
    const kind = r.weighted(behind ? { bike: 5, car: 1.5, auto: 1 } : { auto: 3, bike: 4, car: 2.2, bus: 0.9, truck: 0.9, cycle: 1.2 });
    let dir = behind || r.chance(0.42) ? 1 : -1;
    let d = dir * r.range(0.25, 0.7) * this.road.halfWidth(s, dir);
    if (!behind && dir < 0 && kind === 'bike' && r.chance(0.2)) d = this.road.halfWidth(s, 1) - 0.8;   // wrong-side rider
    const k = KINDS[kind];
    if (this.agents.some((a) => a.kind !== 'pothole' && Math.abs(a.s - s) < (a.L + k.L) / 2 + 5 && Math.abs(a.d - d) < (a.W + k.W) / 2 + 0.5)) return;
    const a = this.add(kind, { s, d, dir });
    if (behind) a.cruise = Math.max(a.cruise, this.cruise + r.range(1, 3));
    else if (dir > 0) a.cruise = Math.min(a.cruise, this.cruise * r.range(0.5, 0.95));
    a.v = a.cruise;
  }

  add(kind, props, rng = this.rng) {
    const a = makeAgent(kind, rng, props);
    this.place(a);
    this.agents.push(a);
    return a;
  }

  place(a) {
    const p = this.road.pose(a.s, a.d), px = a.x, py = a.y;
    const base = VEHICLES.has(a.kind) || a.kind === 'cart' ? (a.v || a.vd ? a.yaw : a.dir > 0 ? 0 : Math.PI) : a.yaw;
    a.x = p.x; a.y = p.y; a.heading = p.heading + base;
    a.vx = px === undefined ? Math.cos(p.heading) * a.v * a.dir : (p.x - px) / DT;
    a.vy = py === undefined ? Math.sin(p.heading) * a.v * a.dir : (p.y - py) / DT;
  }

  // ---- the car ---------------------------------------------------------

  think() {
    const { ego } = this, dt = PLAN_EVERY * DT;
    this.guide = this.perception.seeRoad(this.road, ego.s);
    this.tracks = this.perception.seeAgents(this.agents, ego, dt, this.time);
    const g = this.guide.fromWorld(ego.x, ego.y);
    const me = { s: g.s, d: g.d, v: ego.v, headingError: wrapAngle(ego.heading - g.heading), waiting: this.planner.waiting };
    this.predictions = this.mode === 'learned' ? this.learned.predict(this.tracks, this.guide, me, dt, this.time)
      : predict(this.tracks, this.guide, me, dt, this.mode);
    const t0 = globalThis.performance ? performance.now() : 0;
    this.plan = this.planner.plan(me, this.guide, this.predictions, this.cruise, dt);
    this.planMs = globalThis.performance ? performance.now() - t0 : 0;
  }

  drive(dt) {
    const { ego, plan, guide } = this;
    // Follow the shared part of the plan: steer at a point on it, a little ahead.
    const g = guide.fromWorld(ego.x, ego.y);
    const reach = Math.max(3.2, ego.v * 0.75);
    const slope = Math.tan(clamp(wrapAngle(ego.heading - g.heading), -0.9, 0.9));
    const h = plan.target - g.d, span = spanFor(Math.max(ego.v, plan.start.v), h);
    const u = clamp(reach / span, 0, 1), m = slope * span;
    const aimD = g.d + m * u + (10 * h - 6 * m) * u ** 3 + (-15 * h + 8 * m) * u ** 4 + (6 * h - 3 * m) * u ** 5;
    const aim = guide.toWorld(g.s + reach, aimD);
    const angle = wrapAngle(Math.atan2(aim.y - ego.y, aim.x - ego.x) - ego.heading);
    const bend = clamp((2 * Math.sin(angle)) / reach, -0.2, 0.2);
    const limit = ego.v > 1 ? 4.5 / ego.v ** 2 : 0.2;           // sideways grip limit
    const steer = plan.back ? 0 : Math.atan(clamp(bend, -limit, limit) * EGO.wheelbase);
    ego.steer += clamp(steer - ego.steer, -0.9 * dt, 0.9 * dt);
    const jerk = plan.accel < ego.a ? 25 : 6;
    ego.a += clamp(plan.accel - ego.a, -jerk * dt, jerk * dt);
    ego.v = clamp(ego.v + ego.a * dt, 0, Math.max(ego.v, plan.wanted));
    if (plan.back) { ego.v = -0.6; ego.a = 0; }                 // back out at a slow walk
    if (ego.v === 0 && ego.a < 0) ego.a = 0;
    ego.heading += (ego.v * Math.tan(ego.steer) / EGO.wheelbase) * dt;
    ego.x += Math.cos(ego.heading) * ego.v * dt;
    ego.y += Math.sin(ego.heading) * ego.v * dt;
    const p = this.road.project(ego.x, ego.y, ego.s + ego.v * dt);
    this.stats.distance += p.s - ego.s;
    ego.s = p.s; ego.d = p.d;
  }

  step() {
    const { ego, stats } = this;
    this.time += DT; this.tick++;
    this.drive(DT);
    // When the car stands at an angle it takes up more of the road, and others can see that.
    const lean = Math.abs(Math.sin(ego.heading - this.road.centre(ego.s).heading));
    const everyone = [...this.agents, { ...ego, W: ego.W + ego.L * lean, stuck: this.planner.waiting }];
    for (const a of this.agents) stepAgent(a, everyone, this.road, this.rng, DT, this.time);
    for (const a of this.agents) this.place(a);
    this.checkContacts();

    if (ego.a < -3.5) { if (!this.braking) stats.hardBrakes++; this.braking = true; }
    else if (ego.a > -1.5) this.braking = false;
    if (ego.v < 0.3) stats.stopped += DT;
    const over = ego.d > 0 ? ego.d + ego.W / 2 - this.road.halfWidth(ego.s, 1) : -ego.d + ego.W / 2 - this.road.halfWidth(ego.s, -1);
    if (over > 0.3) stats.offRoad += DT;

    this.agents = this.agents.filter((a) => a.s > ego.s - 45 && a.s < ego.s + 135 && a.s > 1);
    this.populate();
    this.spawnClock -= DT;
    if (this.spawnClock <= 0) {
      this.spawnClock = this.rng.range(1.8, 4) / Math.max(0.2, this.traffic);
      if (this.traffic > 0) this.spawnMoving(ego.s + this.rng.range(92, 125));
      if (this.traffic > 0 && ego.v > 3 && this.rng.chance(0.15)) this.spawnMoving(Math.max(2, ego.s - 40), true);
    }
    if (this.tick % PLAN_EVERY === 0) this.think();
  }

  checkContacts() {
    const { ego } = this;
    for (const a of this.agents) {
      if (a.hit || Math.abs(a.s - ego.s) > 9) continue;
      // A close call: within 0.4 m of anyone while doing more than 15 km/h. Counted once each.
      if (!a.close && a.kind !== 'pothole' && ego.v > 15 / 3.6 && boxesOverlap({ ...ego, L: ego.L + 0.8, W: ego.W + 0.8 }, a)) { a.close = true; this.stats.closeCalls++; }
      if (!boxesOverlap(ego, a.kind === 'pothole' ? { ...a, L: a.L * 0.7, W: a.W * 0.7 } : a)) continue;
      a.hit = true;
      if (a.kind === 'pothole') { if (ego.v > 15 / 3.6) this.stats.potholes++; continue; }   // rolling over one slowly is fine
      const behind = (a.x - ego.x) * Math.cos(ego.heading) + (a.y - ego.y) * Math.sin(ego.heading) < -ego.L / 2;
      const otherSpeed = Math.hypot(a.vx, a.vy), along = a.vx * Math.cos(ego.heading) + a.vy * Math.sin(ego.heading);
      this.contacts.push({
        time: this.time, kind: a.kind, id: a.id, egoSpeed: ego.v, otherSpeed,
        // Counted apart: something moving hit the car as it stood, or caught it up from behind.
        struck: (Math.abs(ego.v) < 0.3 && otherSpeed > 0.3) || (behind && ego.v >= 0 && along > ego.v),
      });
      this.perception.tracks.delete(a.id);
      this.agents = this.agents.filter((b) => b !== a);
    }
  }

  /** Let a person drop something on the road, at a world point. */
  drop(kind, x, y) {
    const p = this.road.project(x, y, this.ego.s + (x - this.ego.x) * Math.cos(this.ego.heading) + (y - this.ego.y) * Math.sin(this.ego.heading));
    if (Math.abs(p.s - this.ego.s) < 4 && Math.abs(p.d - this.ego.d) < 2.5) return null;
    if (Math.abs(p.d) > this.road.halfWidth(p.s, Math.sign(p.d) || 1) + 1.5) return null;
    const props = { s: p.s, d: p.d };
    if (kind === 'pedestrian') Object.assign(props, { crossing: p.d > 0 ? -1 : 1, careful: false });
    if (kind === 'cow') Object.assign(props, { yaw: this.rng.range(-3, 3), moving: true, want: p.d > 0 ? -1.6 : 1.6 });
    if (kind === 'auto') Object.assign(props, { parked: true, dir: 1 });
    return this.add(kind, props);
  }
}
