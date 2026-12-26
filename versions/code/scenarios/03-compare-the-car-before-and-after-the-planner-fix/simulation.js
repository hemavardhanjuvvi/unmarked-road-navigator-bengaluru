import { Simulation } from '../src/sim.js';
import { RANGE } from '../src/perception.js';
import { segmentHitsBox } from '../src/util.js';

const G = 9.81;
const DRY_GRIP = 0.75;
const SEES = { ...RANGE };                 // the detection ranges the planner was built with

/**
 * One scripted scenario on an otherwise empty road.
 *
 * It changes the world, never the planner: who is on the road, how far things
 * can be seen, and how hard the tyres can brake. The planner is not told about
 * any of it, and it gets no hint that a scenario is running.
 *
 * driver: 'foresight' and 'reactive' are the two planners from src/.
 * 'stopper' is a yardstick, not a driver: it drives with the foresight planner until
 * the hazard is both in view and doing the dangerous thing, then only brakes as
 * hard as the grip allows. It knows which road user is the hazard, so it shows
 * whether braking alone, started at the first possible moment, was enough.
 */
export class ScenarioSimulation extends Simulation {
  constructor(scenario, { seed, driver = 'foresight', cruise = 10, clear = false }) {
    super({ seed, mode: driver === 'reactive' ? 'reactive' : 'foresight', traffic: 0, cruise });
    this.driver = driver;
    this.world = { grip: DRY_GRIP, sight: SEES.ahead, unlitSight: SEES.ahead, roadSight: SEES.ahead, potholeSight: SEES.pothole, buildings: [] };
    if (!clear) Object.assign(this.world, scenario.world);
    this.log = { minGap: Infinity, firstSeen: null, firstDanger: null, peakSideways: 0 };
    this.agents = [];
    this.ready = true;
    scenario.build(this, this.rng);
    // The simulator removes anything further ahead than this, which would quietly empty a scenario.
    const lost = this.agents.find((a) => a.s >= this.ego.s + 135);
    if (lost) throw new Error(`${scenario.id}: ${lost.kind} starts too far away and would be removed`);
    this.hazards = this.agents.filter((a) => a.hazard);
    const seeRoad = this.perception.seeRoad.bind(this.perception);
    this.perception.seeRoad = (road, s) => {
      RANGE.ahead = this.world.roadSight;
      try { return seeRoad(road, s); } finally { RANGE.ahead = SEES.ahead; }
    };
    this.perception.edgeError.clear();
    this.buildings = this.world.buildings.map((b) => ({ ...b, ...this.road.pose(b.s, b.d) }));
    this.perception.tracks.clear();
    this.agents.forEach((a) => this.place(a));
    this.think();
  }

  populate() {}                            // no random traffic: only what the scenario adds

  /** Add a road user that follows `script(agent, sim, dt)` instead of the built-in behaviour. */
  actor(kind, props, script) {
    return this.add(kind, { ...props, parked: true, script, speed: props.speed || 0, side: 0 });
  }

  place(a) {
    super.place(a);
    if (!a.script) return;
    // stepAgent() holds parked agents still, so put back the true motion and heading.
    a.v = Math.abs(a.speed); a.vd = a.side;
    const c = this.road.centre(a.s).heading;
    a.heading = c + (a.yaw || 0);
    a.vx = Math.cos(c) * a.speed * a.dir - Math.sin(c) * a.side;
    a.vy = Math.sin(c) * a.speed * a.dir + Math.cos(c) * a.side;
  }

  canSee(a) {
    const { ego, world } = this;
    const reach = a.kind === 'pothole' ? world.potholeSight : a.lit === false ? Math.min(world.sight, world.unlitSight) : world.sight;
    // Measured from the front of the car to the near side of the thing.
    if (Math.hypot(a.x - ego.x, a.y - ego.y) - ego.L / 2 - Math.min(a.L, a.W) / 2 > reach) return false;
    return !(this.buildings || []).some((b) => segmentHitsBox(ego.x, ego.y, a.x, a.y, b));
  }

  think() {
    if (!this.ready) return super.think();
    const all = this.agents;
    this.agents = all.filter((a) => this.canSee(a));
    super.think();
    this.agents = all;
    for (const a of all) {
      if (!a.hazard || !this.perception.visible.has(a.id)) continue;
      this.log.firstSeen ??= this.time;
      if (a.dangerous) this.log.firstDanger ??= this.time;
    }
    if (this.driver === 'stopper' && this.log.firstDanger !== null) this.plan = { ...this.plan, accel: -20, back: false, target: this.guide.fromWorld(this.ego.x, this.ego.y).d };
  }

  drive(dt) {
    if (this.ready) {
      const most = this.world.grip * G;
      if (this.plan.accel < -most) this.plan = { ...this.plan, accel: -most };
    }
    super.drive(dt);
    if (this.ready) this.log.peakSideways = Math.max(this.log.peakSideways, this.ego.v ** 2 * Math.abs(Math.tan(this.ego.steer)) / 2.6);
  }

  step() {
    for (const a of this.agents) {
      if (!a.script) continue;
      a.script(a, this, 0.05);
      a.s += a.dir * a.speed * 0.05;
      a.d += a.side * 0.05;
    }
    const before = this.agents, known = this.contacts.length;
    super.step();
    for (const c of this.contacts.slice(known)) {
      const a = before.find((b) => b.id === c.id);
      const along = (a.x - this.ego.x) * Math.cos(this.ego.heading) + (a.y - this.ego.y) * Math.sin(this.ego.heading);
      // Judged here, not by src/, so that versions of the car can be compared by one rule.
      // Struck: something moving hit the car as it stood, or caught it up from behind.
      const forward = a.vx * Math.cos(this.ego.heading) + a.vy * Math.sin(this.ego.heading);
      c.struck = (Math.abs(c.egoSpeed) < 0.3 && c.otherSpeed > 0.3) || (along < -this.ego.L / 2 && c.egoSpeed >= 0 && forward > c.egoSpeed);
      c.zone = along > this.ego.L / 2 - 0.5 ? 'front' : 'side';
    }
    for (const a of this.agents) {
      if (!a.hazard) continue;
      const gap = Math.max(Math.abs(a.s - this.ego.s) - (a.L + this.ego.L) / 2, Math.abs(a.d - this.ego.d) - (a.W + this.ego.W) / 2);
      this.log.minGap = Math.min(this.log.minGap, gap);
    }
  }
}

/** Run one scenario to its end and say what happened. */
export function runScenario(scenario, options) {
  const sim = new ScenarioSimulation(scenario, options);
  const LIMIT = 45;
  let outcome = 'waiting';                 // safe, but still behind the hazard when time ran out
  let still = 0;
  while (sim.time < LIMIT) {
    sim.step();
    if (sim.contacts.length) { outcome = sim.contacts[0].struck ? 'struck' : 'hit'; break; }
    // The yardstick only brakes, so once it has stood still for 4 s nothing more will come of it.
    if (sim.driver === 'stopper' && sim.log.firstDanger !== null) {
      still = sim.ego.v < 0.05 ? still + 0.05 : 0;
      if (still > 4) break;
    }
    if (sim.ego.s > Math.max(...sim.hazards.map((a) => a.s)) + 10) { outcome = 'passed'; break; }
  }
  if (outcome === 'passed' && sim.stats.potholes) outcome = 'pothole';
  const c = sim.contacts[0];
  return {
    scenario: scenario.id, seed: options.seed, driver: sim.driver, outcome, time: +sim.time.toFixed(2),
    contact: c ? { kind: c.kind, egoSpeed: +c.egoSpeed.toFixed(2), otherSpeed: +c.otherSpeed.toFixed(2), zone: c.zone } : null,
    minGap: Number.isFinite(sim.log.minGap) ? +sim.log.minGap.toFixed(2) : null,
    firstSeen: sim.log.firstSeen === null ? null : +sim.log.firstSeen.toFixed(2),
    firstDanger: sim.log.firstDanger === null ? null : +sim.log.firstDanger.toFixed(2),
    hardBrakes: sim.stats.hardBrakes, potholes: sim.stats.potholes, peakSideways: +sim.log.peakSideways.toFixed(2),
    secondsOverEdge: +sim.stats.offRoad.toFixed(2),
  };
}
