import { boxesOverlap, clamp, makeRng, wrapAngle } from '../src/util.js';
import { KINDS, VEHICLES, makeAgent, stepAgent } from '../src/agents.js';
import { Perception } from '../src/perception.js';
import { EGO, Planner } from '../src/planner.js';
import { DT, Simulation } from '../src/sim.js';
import { JR, Path, Route, hitsBuilding, nextStop } from './city.js';
import { furnish } from './street.js';

export { DT };
// The planner's car takes the size of the Model Y model in cad/.
Object.assign(EGO, { L: 4.79, W: 1.92, wheelbase: 2.89 });
const SEE = 150, KEEP = 190;

/** The planner from src/, which also moves to the left edge while an ambulance comes up from behind. */
class CityPlanner extends Planner {
  score(states, offset, ctx) {
    const cost = super.score(states, offset, ctx);
    if (this.aside) for (const p of states) cost.fixed += 0.9 * (p.d - (ctx.guide.room(p.s, 1) - EGO.W / 2 - 0.35)) ** 2;
    return cost;
  }
}

/** Adds what the route layer knows: a red signal, or oncoming traffic to give way to, is a line not to cross yet. */
class CityPerception extends Perception {
  seeAgents(...args) { return [...super.seeAgents(...args), ...(this.line ? [this.line] : [])]; }
}

export const freshStats = () => ({ time: 0, distance: 0, crashes: 0, struck: 0, closeCalls: 0, hardBrakes: 0, potholes: 0, breakers: 0, walls: 0, redLights: 0, stopped: 0, rough: 0 });

/** Speed to hold now so as to reach a speed breaker gently. */
const breakerPace = (far, slow, brake) => Math.sqrt(slow * slow + 2 * brake * Math.max(0, far - 2.5));

/** The whole game world without any drawing, so the same code can be tested by the thousand. */
export class World {
  constructor({ seed = 1, traffic = 1, auto = true, city, trip = null, wet = false, rash = 1 } = {}) {
    Object.assign(this, { seed, traffic, auto, city, wet, rash, mode: 'foresight', learned: null });
    this.street = city.street ||= furnish(city); this.plots = this.street.houses;
    this.rng = makeRng(seed); this.placeRng = makeRng(seed ^ 0x2545f491);
    this.perception = new CityPerception(makeRng(seed ^ 0x9e3779b9));
    this.planner = new CityPlanner();
    this.input = { gas: 0, brake: 0, steer: 0, hand: false, horn: false };
    this.time = 0; this.tick = 0; this.nextAmbulance = 15; this.spawnClock = 0; this.contacts = []; this.events = [];
    this.stats = freshStats(); this.money = 0; this.heat = 0; this.job = null; this.walker = null; this.trail = new Path(); this.jobRng = makeRng(seed ^ 0x3c3c);
    this.agents = [];
    const from = trip || this.randomTrip();
    this.goal = trip ? trip.goal : null;
    const c = from.st.pose(from.s, from.dir * 2);
    this.ego = { isEgo: true, id: 0, x: c.x, y: c.y, heading: c.heading + (from.dir > 0 ? 0 : Math.PI), v: 0, a: 0, steer: 0, L: EGO.L, W: EGO.W, dir: 1, s: 0, d: 2 };
    this.navigate(); this.here = from.st;
    this.populate();
    for (let i = 0; i < 300 && this.moving < this.wantMoving; i++) this.spawn(22);
    this.think();
  }
  get cruise() {
    const usual = this.yielding ? 4.5 : this.wet ? 8 : 10, { ego } = this;
    return ego ? Math.min(usual, breakerPace(this.street.ahead(ego.x, ego.y, ego.heading), 3.4, 1.3)) : usual;
  }
  get wantMoving() { return Math.round(48 * this.traffic); }
  get moving() { return this.agents.reduce((n, a) => n + (a.route ? 1 : 0), 0); }

  /** A trip is the same for whoever drives: a start on some street, and a junction to reach. */
  randomTrip(rng = makeRng(this.seed ^ 0x77aa)) {
    const streets = this.city.streets.filter((q) => q.length > 60);
    for (;;) {
      const st = rng.pick(streets), dir = rng.sign(), s = (st.stops[0].s + st.stops[1].s) / 2, c = st.pose(s, dir * 2);
      if (this.city.nearest(c.x, c.y).st !== st) continue;          // two streets lie on top of each other here
      const far = this.city.junctions.filter((J) => { const q = Math.hypot(J.x - c.x, J.y - c.y); return q > 330 && q < 700; });
      if (far.length) return { st, s, dir, goal: rng.pick(far) };
    }
  }

  /** Put the car on the street nearest a point of the map, and optionally give it a place to go. */
  tripBetween(a, b) {
    const { junctions } = this.city, q = this.city.nearest(a.x, a.y), { st } = q;
    const s = st.length > 60 ? clamp(q.s, 26, st.length - 26) : st.length / 2;
    const goal = [...junctions].sort((u, v) => Math.hypot(u.x - b.x, u.y - b.y) - Math.hypot(v.x - b.x, v.y - b.y))[0];
    const cost = (dir) => { const n = nextStop(st, s, dir); let c = Math.abs(n.s - s), at = { st, dir, J: n.J }; for (const e of this.city.plan(at, goal)) { const m = nextStop(e.st, e.s, e.dir); c += Math.abs(m.s - e.s); } return c; };
    return { st, s, dir: cost(1) <= cost(-1) ? 1 : -1, goal };
  }
  /** Plan a route from where the car is. False if it is not on a road. */
  navigate() {
    const { ego, city } = this, q = city.nearest(ego.x, ego.y);
    if (Math.abs(q.d) > q.st.halfWidth(q.s, Math.sign(q.d)) + 1.5) return false;
    let { st, s } = q, off = wrapAngle(ego.heading - q.heading), dir = Math.abs(off) < Math.PI / 2 ? 1 : -1;
    // Standing in a junction: start from the arm that lies ahead.
    const J = st.stops.find((o) => Math.abs(o.s - s) < JR);
    if (J) {
      const arm = [...J.J.arms].sort((a, b) => Math.abs(wrapAngle(a.end.heading - ego.heading)) - Math.abs(wrapAngle(b.end.heading - ego.heading)))[0];
      st = arm.st; dir = arm.dir; s = st.project(ego.x, ego.y, arm.s).s;
    }
    s = clamp(s - dir * 12, 0, st.length);
    const n = nextStop(st, clamp(s + dir * 12, 0, st.length), dir) || nextStop(st, s, dir);
    if (!n) return false;
    const exits = this.goal ? city.plan({ st, dir, J: n.J }, this.goal) : [];
    this.road = new Route(city, st, s, dir, { exits, rng: makeRng(this.seed + this.tick) });
    // The first piece may stop at a junction already behind the car.
    if (this.road.at.stop !== n) while (this.road.at.stop !== n) { const { st: a, dir: b, stop } = this.road.at; this.road.exits.unshift(stop.J.arms.find((x) => x.st === a && x.dir === b)); this.road.extend(); }
    this.road.reach(110);
    if (this.goal) { while (this.road.exits.length) this.road.extend(); this.goalS = this.road.length; this.road.extend(); }
    const p = this.road.project(ego.x, ego.y, 12);
    ego.s = p.s; ego.d = p.d;
    this.planner.lastTarget = null;
    return true;
  }
  get left() { return this.goal ? Math.max(0, this.goalS - this.ego.s) : null; }

  // ---- everyone else ----
  populate() {
    const r = this.placeRng;
    for (const st of this.city.streets) {
      const add = (kind, props) => {
        if (props.s < 4 || props.s > st.length - 4 || st.stops.some((o) => Math.abs(o.s - props.s) < JR + 7)) return;
        const c = st.pose(props.s, props.d);
        if (Math.hypot(c.x - this.ego.x, c.y - this.ego.y) < 14 || (kind !== 'pothole' && (this.street.built(c.x, c.y, 0.4) || this.street.solids(c.x, c.y).some((o) => Math.hypot(o.x - c.x, o.y - c.y) < o.r + 0.5)))) return;
        if (kind === 'pothole' && this.street.lift(c.x, c.y) > 0) return;
        this.add(kind, { home: st, ...props }, r);
      };
      for (let s = 20; s < st.length - 20; s += r.range(16, 40) / Math.max(0.4, this.traffic)) {
        const mid = st.centre(s), busy = (this.city.data.marks?.busy || []).some(([x, y, q]) => Math.hypot(mid.x - x, mid.y - y) < q);          // markets and the bus stand
        const what = r.weighted(busy ? { potholes: 1.8, parked: 2.2, cow: 1.2, dogs: 1, people: 7, crowd: 4.5, cart: 5 } : { potholes: 2.6, parked: 2.8, cow: 1.3, dogs: 1.2, people: 4.6, crowd: 1.8, cart: 1.4 }), side = r.sign(), room = st.halfWidth(s, side);
        if (what === 'potholes') for (let i = 0, n = 1 + r.next() * 3; i < n; i++) add('pothole', { s: s + r.range(0, 7), d: r.range(-0.75, 0.75) * room, yaw: r.range(0, 3) });
        else if (what === 'parked') {
          const kind = r.weighted({ truck: 1.4, bus: 0.6, car: 2.4, auto: 2.4 }), d = side * (room - KINDS[kind].W / 2 - r.range(-0.7, 0.2));
          add(kind, { s, d, dir: side, parked: true });
          if (r.chance(0.4)) add('pedestrian', { s: s + side * (KINDS[kind].L / 2 + 1.2), d, eager: 0.1, careful: r.chance(0.6) });
        } else if (what === 'cow') for (let i = 0, n = 1 + r.next() * 2.5; i < n; i++) add('cow', { s: s + r.range(0, 9), d: side * r.range(0.45, 1.05) * room, yaw: r.range(-3, 3), moving: false, want: 0, animal: r.weighted({ cow: 5, buffalo: 2.2, calf: 1 }) });
        else if (what === 'dogs') for (let i = 0, n = 1 + r.next() * 2.6; i < n; i++) add('cow', { s: s + r.range(0, 7), d: side * (room + r.range(-1.2, 1.3)), yaw: r.range(-3, 3), moving: r.chance(0.4), want: 0, animal: 'dog' });
        else if (what === 'people') for (let i = 0, n = 1 + r.next() * 4; i < n; i++) {
          const sd = r.sign(), at = s + r.range(0, 12);
          add('pedestrian', { s: at, d: sd * (st.halfWidth(at, sd) + r.range(0.85, 1.75)), dir: r.sign(), walk: r.chance(0.7) ? r.range(0.6, 1.4) : 0, eager: r.pick([0.01, 0.02, 0.05]) * (1 + this.rash), careful: r.chance(0.75 - 0.2 * this.rash), onRoad: r.chance(0.4 * this.rash) ? r.range(1, 2.4) : 0 });
        } else if (what === 'crowd') for (let i = 0, n = 3 + r.next() * 3; i < n; i++) {        // a knot of people outside a shop
          const at = s + r.range(0, 4), back = r.range(0.9, 1.9);
          add('pedestrian', { s: at, d: side * (st.halfWidth(at, side) + 0.5 + back), yaw: r.range(-3, 3), walk: 0, eager: 0.003, careful: true, onRoad: -back });
        } else {                                                          // a stall and the people round it
          add('cart', { s, d: side * (room - 0.5), dir: side });
          for (let i = 0, n = 1 + r.next() * 4; i < n; i++) add('pedestrian', { s: s + r.range(-1.7, 1.7), d: side * (room + r.range(0.7, 1.7)), yaw: -side * r.range(1, 2.1), walk: 0, eager: 0.002, careful: true, onRoad: -1.8 });
        }
      }
      // people waiting at the corners
      for (const o of st.stops) for (const to of [1, -1]) for (let i = 0, side = r.sign(), n = r.next() * 5; i < n; i++) {
        const at = o.s + to * (JR + 8 + r.range(0, 4));
        if (at > 5 && at < st.length - 5) add('pedestrian', { s: at, d: side * (st.halfWidth(at, side) + r.range(0.85, 1.9)), yaw: r.range(-3, 3), walk: 0, eager: 0.01 * (1 + this.rash), careful: r.chance(0.7), onRoad: 0 });
      }
    }
  }
  add(kind, props, rng = this.rng) {
    const a = makeAgent(kind, rng, props);
    if (a.animal === 'dog') { a.L = 0.8; a.W = 0.4; a.cruise = rng.range(1.1, 2.2); } else if (a.animal === 'calf') { a.L = 1.2; a.W = 0.5; }
    if (a.ambulance) { a.L = 5; a.W = 1.9; a.cruise = a.v = 13; }
    a.top = a.cruise;
    this.place(a, true); this.agents.push(a);
    return a;
  }
  place(a, first) {
    const p = (a.route || a.home).pose(a.s, a.d), vehicle = VEHICLES.has(a.kind) || a.kind === 'cart';
    const turn = vehicle ? (a.route ? a.yaw : a.dir > 0 ? 0 : Math.PI) : a.yaw;
    a.vx = first ? Math.cos(p.heading) * a.v * a.dir : (p.x - a.x) / DT; a.vy = first ? Math.sin(p.heading) * a.v * a.dir : (p.y - a.y) / DT;
    a.x = p.x; a.y = p.y; a.heading = p.heading + turn;
  }
  /** Now and then an ambulance comes up from behind, on the street the player is on. */
  callAmbulance() {
    const { ego, rng: r } = this;
    if (this.time < this.nextAmbulance || this.agents.some((a) => a.ambulance)) return;
    const q = this.city.nearest(ego.x, ego.y), dir = Math.cos(ego.heading - q.heading) >= 0 ? 1 : -1, s = q.s - dir * r.range(65, 95);
    if (Math.abs(q.d) > 9 || s < 12 || s > q.st.length - 12 || q.st.stops.some((o) => Math.abs(o.s - s) < JR + 6)) return;
    const c = q.st.pose(s, 0.6 * dir);
    if (this.agents.some((o) => o.kind !== 'pothole' && Math.hypot(o.x - c.x, o.y - c.y) < o.L / 2 + 5)) return;
    const route = new Route(this.city, q.st, s, dir, { rng: r });
    route.reach(70);
    this.nextAmbulance = this.time + r.range(60, 120);
    this.add('car', { route, s: 0.5, d: 0.6, goal: 0.6, ambulance: true });
  }
  /** Put a new vehicle on a street, out of the way of others. */
  spawn(closest) {
    const r = this.rng, near = this.local ||= this.city.around(this.ego.x, this.ego.y, SEE), st = r.chance(0.4) ? this.here || r.pick(near) : r.pick(near), s = r.range(20, st.length - 20), c = st.pose(s, 0), far = Math.hypot(c.x - this.ego.x, c.y - this.ego.y);
    if (far < closest || far > SEE || st.stops.some((o) => Math.abs(o.s - s) < JR + 6)) return;
    const kind = r.weighted({ auto: 3, bike: 5.2, car: 3, bus: 0.7, truck: 0.7, cycle: 1.1 }), dir = r.sign();
    const d = r.range(0.3, 0.7) * st.halfWidth(s, dir), q = st.pose(s, d * dir), k = KINDS[kind];
    if ([this.ego, ...this.agents].some((o) => o.kind !== 'pothole' && Math.hypot(o.x - q.x, o.y - q.y) < (o.L + k.L) / 2 + 4)) return;
    const route = new Route(this.city, st, s, dir, { rng: r });
    route.reach(70);
    // Rash drivers go faster and ignore signals. Some two-wheelers and autos ride on the wrong side.
    const light = kind === 'bike' || kind === 'auto' || kind === 'cycle', rash = r.chance((light ? 0.45 : 0.25) * this.rash), wrong = light && r.chance(0.13 * this.rash);
    const a = this.add(kind, { route, s: 0.5, d: wrong ? -d : d, rash, wrong, scooter: kind === 'bike' && r.chance(0.5), riders: r.weighted({ 1: 5, 2: 3, 3: this.rash }) });
    if (rash) a.top = a.v = a.cruise = a.cruise * r.range(1.15, 1.45);
  }
  /** Another road user as seen along my own path, which is all that src/agents.js needs. */
  seenFrom(a, road, o) {
    const q = road.project(o.x, o.y, a.s, 30, 50);
    if (Math.abs(q.d) > 16) return null;
    const c = Math.cos(q.heading), n = Math.sin(q.heading), vx = o.isEgo ? Math.cos(o.heading) * o.v : o.vx || 0, vy = o.isEgo ? Math.sin(o.heading) * o.v : o.vy || 0;
    const vs = vx * c + vy * n, turn = o.heading - q.heading, cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
    return { ref: o, ambulance: o.ambulance, isEgo: o.isEgo, kind: o.kind, parked: o.parked, stuck: o.stuck || 0, s: q.s, d: q.d, dir: Math.abs(vs) > 0.2 ? Math.sign(vs) : Math.cos(turn) >= 0 ? 1 : -1, v: Math.abs(vs), vd: -vx * n + vy * c, L: o.L * cos + o.W * sin, W: o.W * cos + o.L * sin };
  }
  /** Where to hold before a junction, as a distance along the route, or null to go. */
  holdAt(route, s, v, L, who) {
    const t = route.turnAfter(s);
    if (!t) return null;
    const line = t.s - 1, room = line - s - L / 2;
    if (!who.rash && room > -0.5 && !this.city.green(t.J, t.st, this.time) && room > (v * v) / 7) return line;
    if (who.rash || t.kind !== 'right' || !t.J.signal) return null;
    // Turning right crosses the oncoming side: wait in the middle for a gap.
    const wait = t.s + JR - 3.5;
    if (wait - s - L / 2 < -0.5 || s < t.s - 25) return null;
    const h = route.centre(t.s).heading;
    for (const o of [this.ego, ...this.near]) {
      if (o === who || o.parked || (!o.route && !o.isEgo) || Math.cos(o.heading - h) > -0.7) continue;
      const dx = o.x - t.J.x, dy = o.y - t.J.y, along = dx * Math.cos(h) + dy * Math.sin(h);
      if (along < -4 || along > 34 || Math.abs(-dx * Math.sin(h) + dy * Math.cos(h)) > 8) continue;
      if (o.v < (along < 8 ? 0.4 : 1.5)) continue;             // it is standing: do not both wait for ever
      if (who.gapFor !== t) { who.gapFor = t; who.gapSince = this.time; }
      return this.time - who.gapSince < 9 ? wait : null;       // then edge out, as people do
    }
    return null;
  }
  stepOthers() {
    const { ego } = this;
    const me = this.walker || ego;
    this.near = this.agents.filter((a) => (a.away = Math.hypot(a.x - me.x, a.y - me.y)) < SEE + 10);
    ego.kind = 'car'; ego.stuck = this.input.horn ? 3 : this.auto ? this.planner.waiting : 0;
    const all = [ego, ...this.near, ...(this.walker ? [this.walker] : [])];
    for (const a of this.near) {
      a.px = a.x; a.py = a.y; a.ph = a.heading;
      if (a.kind === 'pothole' || a.kind === 'cart' || a.parked) { a.vx = a.vy = 0; continue; }
      if (a.down > 0) { a.down -= DT; a.v = a.vd = 0; this.place(a); continue; }
      const road = a.route || a.home;
      if (a.route) {
        if (a.police) { if (a.s > a.route.length - 1) { a.v = 0; this.place(a); continue; } } else a.route.reach(a.s + 70);
        a.cruise = Math.min(a.top, Math.sqrt((a.police ? 6 : 2.2) / Math.max(a.route.bend(a.s + 5), a.route.bend(a.s), a.route.bend(a.s + 10), 1e-3)));
        if (!a.police) a.cruise = Math.min(a.cruise, breakerPace(this.street.ahead(a.x, a.y, a.heading, 30), a.ambulance || a.rash ? 5.5 : 3.6, 1.6));
      }
      const others = [];
      for (const o of all) {
        if (o === a || o.kind === 'pothole' || Math.abs(o.x - a.x) > 45 || Math.abs(o.y - a.y) > 45) continue;
        const q = this.seenFrom(a, road, o);
        if (q) others.push(q);
      }
      if (a.route) {
        // An ambulance behind: drivers keep left, and go through a red signal rather than block it.
        const siren = !a.ambulance && !a.police && others.some((o) => o.ambulance && o.dir > 0 && o.s < a.s + 2 && a.s - o.s < 38);
        const hold = a.police || a.ambulance || siren ? null : this.holdAt(a.route, a.s, a.v, a.L, a);
        a.held = hold !== null;
        if (a.held) { others.push({ kind: 'line', s: hold + 1, d: 0, dir: 1, v: 0, vd: 0, L: 0.5, W: 30, parked: true }); a.stuck = 0; }
        if (siren) { a.goal = road.halfWidth(a.s, 1) - a.W / 2 - 0.2; a.cruise = Math.min(a.cruise, 4); } else if (a.ambulance) a.goal = 0.6;
      } else if (a.kind === 'pedestrian' && !a.crossing && road.stops.some((o) => Math.abs(o.s - a.s) < JR + 4 && (o.s - a.s) * a.dir > 0)) a.dir = -a.dir;
      // People on foot turn back rather than walk into a vehicle in front of them.
      if (a.kind === 'pedestrian' && !a.crossing && a.walk && !(a.turned > this.time - 3) && others.some((o) => o.L > 1.5 && Math.abs(o.d - a.d) < o.W / 2 + 0.5 && (o.s - a.s) * a.dir > 0 && Math.abs(o.s - a.s) < o.L / 2 + 1.6)) { a.dir = -a.dir; a.turned = this.time; }
      // Something fast is coming straight at them: they run for the nearer side.
      if (a.kind === 'pedestrian') {
        const edge = road.halfWidth(a.s, Math.sign(a.d) || 1) - (a.onRoad || 0);
        if (!(a.scared > this.time) && Math.abs(a.d) < edge + 0.4 && others.some((o) => { const gap = (a.s - o.s) * o.dir - o.L / 2; return o.v > 10.5 && gap > 0 && gap / o.v < 1.7 && Math.abs(o.d - a.d) < o.W / 2 + 1.3; })) { a.scared = this.time + 2; a.crossing = Math.sign(a.d) || 1; a.cruise = 3.6; }
        else if (a.cruise > a.top && !(a.scared > this.time)) a.cruise = a.top;
      }
      if (a.wrong) a.goal = -Math.abs(a.goal);
      const was = { s: a.s, d: a.d, yaw: a.yaw }, touching = !a.route && a.away < 6 && boxesOverlap(ego, a);
      stepAgent(a, others, a.onRoad ? { halfWidth: (s, side) => road.halfWidth(s, side) - a.onRoad } : road, this.rng, DT, this.time);
      if (!a.route) a.s = clamp(a.s, 2, road.length - 2);
      this.place(a);
      if (!a.route) this.goRound(a, road);
      // People and cattle do not walk, or turn round, into a car that stands beside them or creeps past.
      if (!a.route && !a.crossing && a.away < 6 && Math.abs(ego.v) < 2.5 && !touching && boxesOverlap(ego, a)) { Object.assign(a, was, { v: 0, vd: 0 }); if (a.kind === 'cow') a.want = a.yaw; this.place(a); }
    }
    // Vehicles leave when far away, or when jammed somewhere out of sight.
    this.agents = this.agents.filter((a) => !a.route || (a.away < KEEP && !((a.stuck > 20 || a.down < -1) && a.away > 60)));
    if ((this.spawnClock -= DT) <= 0) { this.spawnClock = 0.2; if (this.tick % 20 < 4) { this.here = this.city.nearest(ego.x, ego.y).st; this.local = this.city.around(ego.x, ego.y, SEE); } if (this.moving < this.wantMoving) this.spawn(85); this.callAmbulance(); }
  }

  /** People and animals go round trees, poles and pillars, and do not walk into walls. */
  goRound(a, road) {
    const own = a.kind === 'pedestrian' ? 0.32 : Math.max(0.35, a.L * 0.4); let moved = false;
    for (const o of this.street.solids(a.x, a.y)) {
      const dx = a.x - o.x, dy = a.y - o.y, q = Math.hypot(dx, dy) || 0.01, over = o.r + own - q; if (over <= 0) continue;
      const c = Math.cos(a.heading), n = Math.sin(a.heading), side = Math.sign(dy * c - dx * n) || 1;                 // slide past on the nearer side
      a.x += dx / q * over - n * side * over * 0.5; a.y += dy / q * over + c * side * over * 0.5; moved = true;
    }
    if ((this.tick + a.id) % 8 === 0 && this.street.built(a.x, a.y, 0.25)) { a.x = a.fx ?? a.x; a.y = a.fy ?? a.y; a.dir = -a.dir; if (a.walk) a.turned = this.time; moved = true; } else if ((this.tick + a.id) % 8 === 0) { a.fx = a.x; a.fy = a.y; }
    if (moved) { const q = road.project(a.x, a.y, a.s); a.s = clamp(q.s, 2, road.length - 2); a.d = q.d; this.place(a); }
  }

  // ---- the player's car ----
  think() {
    const { ego } = this;
    this.near ||= this.agents;
    const c = Math.cos(ego.heading), n = Math.sin(ego.heading);
    this.yielding = this.near.some((a) => { if (!a.ambulance) return false; const dx = a.x - ego.x, dy = a.y - ego.y, along = dx * c + dy * n; return along < 3 && along > -38 && Math.abs(-dx * n + dy * c) < 7 && Math.cos(a.heading - ego.heading) > 0.5; });
    if (this.yielding && !this.warned) this.events.push({ type: 'ambulance' });
    this.warned = this.yielding;
    if (this.yielding) this.yieldedAt = this.time;
    if (!this.auto && this.plan && Math.hypot(ego.x - this.road.pose(clamp(ego.s, 0, this.road.length), 0).x, ego.y - this.road.pose(clamp(ego.s, 0, this.road.length), 0).y) > 14) return; // on foot paths and lawns there is no road to plan on
    this.road.reach(ego.s + 80);
    this.planner.aside = this.yielding;
    const hold = this.yielding ? null : this.holdAt(this.road, ego.s, ego.v, ego.L, ego);   // making way comes before the signal
    this.held = hold !== null;
    this.perception.line = null;
    if (this.held) { const c = this.road.pose(hold + 0.8, 0); this.perception.line = { id: 'line', kind: 'line', L: 0.5, W: 14, x: c.x, y: c.y, vx: 0, vy: 0, heading: c.heading }; this.planner.waiting = 0; }
    const full = this.agents;
    this.agents = this.near.filter((a) => Math.abs(a.x - ego.x) < 65 && Math.abs(a.y - ego.y) < 65);
    Simulation.prototype.think.call(this);
    this.agents = full;
    if (this.held) this.plan.back = false;
  }
  /** The planner's drive, plus the care of a parking sensor: at walking pace it never rolls into what it nearly touches, and after a long wait it edges on. */
  driveItself(dt) {
    const { ego, plan } = this, was = { x: ego.x, y: ego.y, heading: ego.heading, s: ego.s, d: ego.d }, distance = this.stats.distance;
    const close = this.near.filter((a) => a.kind !== 'pothole' && a.away < 12);
    const blocked = (front, side) => { const f = Math.sign(ego.v) || 1, c = Math.cos(ego.heading), n = Math.sin(ego.heading), me = { ...ego, L: ego.L + front, W: ego.W + side, x: ego.x + f * c * front / 2, y: ego.y + f * n * front / 2 }; return close.some((a) => ((a.x - was.x) * c + (a.y - was.y) * n) * f > 0 && boxesOverlap(me, a)); };
    if (!this.held && !plan.back && plan.accel <= 0 && this.planner.waiting > 8 && ego.v < 0.4) { ego.v = 0.35; ego.a = 0; if (blocked(1, 0.3)) ego.v = 0; }
    Simulation.prototype.drive.call(this, dt);
    // At walking pace also refuse a move whose swing newly touches something beside or behind the middle of the car.
    const grazes = () => close.some((a) => [0, 0.12].some((r) => { const size = { L: ego.L + r, W: ego.W + r }; return boxesOverlap({ ...ego, ...size }, a) && !boxesOverlap({ ...ego, ...was, ...size }, a); }));
    if (ego.v && Math.abs(ego.v) < 2.5 && (blocked(0.3 + Math.abs(ego.v) * 0.25, 0.15) || grazes())) { Object.assign(ego, was, { v: 0, a: 0 }); this.stats.distance = distance; }
    this.still = Math.abs(ego.v) < 0.05 ? (this.still || 0) + dt : 0;
  }
  driveByHand(dt) {
    this.still = 0;
    const { ego, input } = this, grip = this.wet ? 5.2 : 8;
    let push = input.gas * (ego.v < 0 ? 7 : 4.6 * (1 - Math.max(0, ego.v) / 27)) - Math.sign(ego.v) * (0.25 + 0.0016 * ego.v ** 2) * (Math.abs(ego.v) > 0.05 ? 1 : 0);
    if (input.brake) push -= ego.v > 0.3 ? input.brake * grip : 2.2 * input.brake;
    if (input.hand) push = -Math.sign(ego.v) * Math.min(grip * 0.8, Math.abs(ego.v) / dt);
    ego.a = push;
    ego.v = clamp(ego.v + push * dt, -5, 27);
    const want = input.steer * 0.56 / (1 + (ego.v / 11) ** 2);
    ego.steer += clamp(want - ego.steer, -1.7 * dt, 1.7 * dt);
    const limit = grip / Math.max(1, ego.v * ego.v), turn = clamp(Math.tan(ego.steer) / EGO.wheelbase, -limit, limit);
    ego.heading += ego.v * turn * dt;
    ego.x += Math.cos(ego.heading) * ego.v * dt; ego.y += Math.sin(ego.heading) * ego.v * dt;
    this.stats.distance += Math.abs(ego.v) * dt;
    const p = this.road.project(ego.x, ego.y, ego.s, 30, 30);
    ego.s = p.s; ego.d = p.d;
    if (Math.abs(p.d) > 9 && this.tick % 20 === 0) this.navigate();     // left the route: plan a new one
  }
  setAuto(on) {
    if (on && !this.navigate()) return false;
    this.auto = on; if (on) { this.perception.tracks.clear(); this.think(); }
    return true;
  }
  step() {
    const { ego, stats } = this, was = ego.s, heading = ego.heading, seen = this.events.length;
    if (this.walker) return this.stepOnFoot();
    this.time += DT; this.tick++;
    ego.px = ego.x; ego.py = ego.y; ego.ph = heading;
    const turn = this.road.turnAfter(ego.s);
    if (this.auto) this.driveItself(DT); else this.driveByHand(DT);
    if (turn && turn.J.lights && was + ego.L / 2 < turn.s && ego.s + ego.L / 2 >= turn.s && ego.v > 1 && !(this.yieldedAt > this.time - 5) && !this.city.green(turn.J, turn.st, this.time) && !this.city.green(turn.J, turn.st, this.time - 3)) { stats.redLights++; this.events.push({ type: 'red' }); }
    this.stepOthers();
    this.checkContacts();
    stats.time += DT;
    if (ego.a < -3.5 && ego.v > 0.5) { if (!this.braking) stats.hardBrakes++; this.braking = true; } else if (ego.a > -1.5) this.braking = false;
    if (Math.abs(ego.v) < 0.3) stats.stopped += DT;
    stats.rough += (ego.a ** 2 * (Math.abs(ego.v) > 0.3 ? 1 : 0) + (ego.v * wrapAngle(ego.heading - heading) / DT) ** 2) * DT;
    if (this.goal && !this.job && this.left < 6) this.arrived = true;
    if (this.city_life) this.live(this.events.slice(seen));
    if (this.tick % 3 === 0) this.think();
  }
  // ---- city life, in free driving only: taxi jobs, police and walking ----
  live(events) {
    const { ego } = this;
    if (!this.auto) this.trail.push(ego.x, ego.y, 4, 4);
    if (!this.job && this.time > 4) {
      for (let i = 0; i < 40 && !this.job; i++) {
        const r = this.jobRng, st = r.pick(this.local || this.city.streets), s = r.range(25, st.length - 25), side = r.sign(), at = st.pose(s, side * (st.halfWidth(s, side) + 0.6)), far = Math.hypot(at.x - ego.x, at.y - ego.y);
        if (far > 60 && far < 230 && !st.stops.some((o) => Math.abs(o.s - s) < 25)) this.job = { at, state: 'waiting' };
      }
      if (this.job) this.events.push({ type: 'job' });
    }
    const j = this.job;
    if (j?.state === 'waiting' && Math.abs(ego.v) < 1 && Math.hypot(j.at.x - ego.x, j.at.y - ego.y) < 9) {
      const far = this.city.junctions.filter((J) => { const q = Math.hypot(J.x - ego.x, J.y - ego.y); return q > 180 && q < 520; });
      const goal = this.jobRng.pick(far);
      this.goal = goal;
      if (this.navigate()) { Object.assign(j, { state: 'riding', from: this.stats.time, hits: this.stats.crashes + this.stats.walls, far: this.left }); this.events.push({ type: 'picked', far: this.left }); this.think(); } else this.goal = null;
    } else if (j?.state === 'riding') {
      if (this.auto && this.left < 25) this.auto = false, this.events.push({ type: 'yours' });
      if (Math.hypot(this.goal.x - ego.x, this.goal.y - ego.y) < 20) {
        const hits = this.stats.crashes + this.stats.walls - j.hits, quick = j.far / Math.max(1, this.stats.time - j.from) > 6;
        const pay = Math.max(0, Math.round((40 + j.far * 0.22 + (quick ? 50 : 0) - hits * 60) / 5) * 5);
        this.money += pay; this.job = null; this.goal = null; this.navigate(); this.events.push({ type: 'paid', pay, hits });
      }
    }
    if (this.auto) { this.heat = 0; }
    else for (const e of events) this.heat += e.type === 'crash' ? (e.kind === 'pedestrian' || e.kind === 'cow' ? 1.6 : 0.8) : e.type === 'red' ? 0.35 : e.type === 'wall' ? 0.2 : 0;
    this.heat = Math.min(5.9, this.heat);
    const cops = this.agents.filter((a) => a.police), close = Math.min(Infinity, ...cops.map((a) => a.away ?? 99));
    if (close > 55 && (cops.length || this.trail.length > 30)) this.heat = Math.max(0, this.heat - 0.09 * DT * (cops.length ? 1.5 : 1));
    if (this.heat < 1) { if (cops.length) { this.agents = this.agents.filter((a) => !a.police); this.events.push({ type: 'escaped' }); } }
    else if (cops.length < Math.min(3, Math.floor(this.heat)) && this.tick % 60 === 0 && this.trail.length > 30) {
      const s = Math.max(0, this.trail.length - 75 - cops.length * 12);
      const a = this.add('car', { route: this.trail, s, d: 0, police: true });
      a.top = 15 + this.heat; a.v = 12; if (!cops.length) this.events.push({ type: 'police' });
    }
    this.caught = close < 10 && Math.abs(ego.v) < 1 ? (this.caught || 0) + DT : 0;
    if (this.caught > 2) { this.caught = 0; const fine = 500 * Math.floor(this.heat); this.stopped = { fine, bribe: Math.round(fine * 0.3 / 50) * 50 }; this.events.push({ type: 'stopped' }); }
  }
  /** Stopped by the police: 'fine', 'bribe' (cheaper, but it can go wrong) or 'run'. Returns what happened. */
  settle(choice) {
    const { fine, bribe } = this.stopped; this.stopped = null;
    if (choice === 'run') { this.heat = Math.min(5.9, this.heat + 1.5); for (const a of this.agents) if (a.police) a.down = 2; return { type: 'ran' }; }
    const caught = choice === 'bribe' && this.jobRng.chance(0.35), pay = caught ? fine * 2 : choice === 'bribe' ? bribe : fine;
    this.money -= pay; this.heat = 0; this.agents = this.agents.filter((a) => !a.police);
    return { type: caught ? 'backfired' : choice, pay };
  }
  /** Get out of the car, or back in. */
  toggleWalk() {
    const { ego } = this;
    if (this.walker) { if (Math.hypot(this.walker.x - ego.x, this.walker.y - ego.y) > 4.5) return 'far'; this.walker = null; return 'in'; }
    if (this.auto || Math.abs(ego.v) > 1) return 'moving';
    ego.v = 0; ego.a = 0;
    const x = ego.x + Math.sin(ego.heading) * 1.7, y = ego.y - Math.cos(ego.heading) * 1.7;
    this.walker = { id: -1, kind: 'pedestrian', isPlayer: true, x, y, px: x, py: y, ph: ego.heading, heading: ego.heading, v: 0, vx: 0, vy: 0, L: 0.6, W: 0.6, tint: 0.3, phase: 0, away: 0 };
    return 'out';
  }
  stepOnFoot() {
    const w = this.walker, i = this.input, speed = (i.hand ? 5.2 : 1.9) * (i.gas - 0.5 * i.brake);
    this.time += DT; this.tick++;
    Object.assign(w, { px: w.x, py: w.y, ph: w.heading });
    w.heading += i.steer * 2.6 * DT; w.v = Math.abs(speed); w.vx = Math.cos(w.heading) * speed; w.vy = Math.sin(w.heading) * speed;
    const next = { ...w, x: w.x + w.vx * DT, y: w.y + w.vy * DT };
    if (!this.plots.near(next.x, next.y).some((b) => hitsBuilding(next, b)) && !boxesOverlap(next, this.ego)) { w.x = next.x; w.y = next.y; }
    this.stepOthers();
    const by = this.near.find((a) => a.kind !== 'pothole' && a.away < 8 && Math.hypot(a.vx, a.vy) > 1.5 && a.kind !== 'pedestrian' && boxesOverlap(w, a));
    if (by) { this.walker = null; this.money -= 100; this.events.push({ type: 'knocked', kind: by.kind }); }
  }
  checkContacts() {
    const { ego, stats } = this;
    for (const b of this.plots.near(ego.x, ego.y)) {
      const hit = hitsBuilding(ego, b); if (!hit) continue;
      const { away } = hit;
      if (Math.abs(ego.v) > 1 && !(this.wallTime > this.time - 2)) { stats.walls++; this.events.push({ type: 'wall', speed: Math.abs(ego.v) }); }
      this.wallTime = this.time;
      ego.x += Math.cos(away) * 0.35; ego.y += Math.sin(away) * 0.35; ego.v *= -0.25;
    }
    const cos = Math.cos(ego.heading), sin = Math.sin(ego.heading);
    for (const o of this.street.solids(ego.x, ego.y)) {
      const dx = o.x - ego.x, dy = o.y - ego.y, u = dx * cos + dy * sin, v = -dx * sin + dy * cos, eu = u - clamp(u, -ego.L / 2, ego.L / 2), ev = v - clamp(v, -ego.W / 2, ego.W / 2), q = Math.hypot(eu, ev);
      if (q >= o.r) continue;
      if (Math.abs(ego.v) > 1 && !(this.wallTime > this.time - 2)) { stats.walls++; this.events.push({ type: 'wall', speed: Math.abs(ego.v) }); }
      this.wallTime = this.time; const push = o.r - q + 0.05, k = q || 1, bx = q ? eu / k : Math.sign(u) || 1, by = q ? ev / k : 0;
      ego.x -= (cos * bx - sin * by) * push; ego.y -= (sin * bx + cos * by) * push; ego.v *= -0.2;
    }
    const lift = this.street.lift(ego.x + cos * 1.445, ego.y + sin * 1.445);
    if (lift > 0.03 && !(this.humpTime > this.time - 1.5)) { if (Math.abs(ego.v) > 20 / 3.6) { stats.breakers++; ego.v *= 0.93; this.events.push({ type: 'breaker', speed: Math.abs(ego.v) }); } this.humpTime = this.time; }
    for (const a of this.near) {
      if (a.away > 14) continue;
      if (!a.close && a.kind !== 'pothole' && ego.v > 15 / 3.6 && boxesOverlap({ ...ego, L: ego.L + 0.8, W: ego.W + 0.8 }, a)) { a.close = true; stats.closeCalls++; this.events.push({ type: 'close', kind: a.kind }); }
      if (a.hit > this.time - (a.kind === 'cow' ? 12 : 4) || !boxesOverlap(ego, a.kind === 'pothole' ? { ...a, L: a.L * 0.7, W: a.W * 0.7 } : a)) continue;
      a.hit = this.time;
      if (a.kind === 'pothole') { if (ego.v > 15 / 3.6) { stats.potholes++; this.events.push({ type: 'pothole' }); } continue; }
      const c = Math.cos(ego.heading), n = Math.sin(ego.heading), other = Math.hypot(a.vx, a.vy), along = a.vx * c + a.vy * n;
      const behind = (a.x - ego.x) * c + (a.y - ego.y) * n < -ego.L / 2;
      const struck = this.still > 1 || (Math.abs(ego.v) < 0.3 && other > 0.3) || (behind && ego.v >= 0 && along > ego.v);
      this.contacts.push({ time: this.time, kind: a.kind, egoSpeed: ego.v, otherSpeed: other, struck, parked: a.parked });
      stats[struck ? 'struck' : 'crashes']++;
      this.events.push({ type: struck ? 'struck' : 'crash', kind: a.kind, what: a.animal || (a.ambulance && 'ambulance'), speed: Math.abs(ego.v - along) });
      // Bump: both lose speed, and the other one is shoved clear and stands for a moment.
      const road = a.route || a.home, side = Math.sign(-(a.x - ego.x) * n + (a.y - ego.y) * c) || 1, h = road.centre(a.s).heading;
      const nx = -Math.sin(ego.heading) * side * 0.7 + c * (behind ? -0.7 : 0.7), ny = Math.cos(ego.heading) * side * 0.7 + n * (behind ? -0.7 : 0.7);
      for (let i = 0; i < 25 && boxesOverlap(ego, a); i++) {
        a.x += nx * 0.12; a.y += ny * 0.12;
        const q = road.project(a.x, a.y, a.s); a.s = q.s; a.d = q.d;
      }
      this.place(a, true); a.v = 0; a.down = a.kind === 'cow' ? 0 : 2.5; a.crossing = 0;
      if (a.kind === 'cow') { a.moving = true; a.want = a.yaw = Math.atan2(ny, nx) - h; }      // it walks off, away from the car
      if (!struck) ego.v *= a.L > 3 || a.parked ? -0.1 : 0.4;
    }
  }
}
