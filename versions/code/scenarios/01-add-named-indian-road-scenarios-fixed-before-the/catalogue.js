import { EGO } from '../src/planner.js';

/**
 * The named scenarios. Every range below was fixed before the results were
 * recorded, and is not adjusted to make the car pass or fail. What each range
 * rests on, and which ones are our own assumptions, is in scenarios/README.md.
 *
 * build(sim, rng) adds the road users and returns nothing. Agents marked
 * `hazard` are what the scenario is about; `dangerous` turns true at the moment
 * the hazard starts doing the dangerous thing.
 */
const NIGHT = { unlitSight: 25, roadSight: 40, potholeSight: 15 };
const RAIN = { grip: 0.38, sight: 40, roadSight: 40 };
const FOG = { sight: 20, roadSight: 20, potholeSight: 15 };

const front = (sim, s) => s - sim.ego.s - sim.ego.L / 2;                 // metres from our bumper to a place
const overlapping = (a, ego, extra = 0) => Math.abs(a.d - ego.d) < (a.W + ego.W) / 2 + extra;
const edge = (sim, s, side) => side * sim.road.halfWidth(s, side);

/** Where the car would be driving on an empty road: about a third of the way to the left edge. */
const usualLine = (sim, s) => sim.road.halfWidth(s, 1) * 0.36;

/** Brake at `rate` towards `to` m/s. */
const slow = (a, to, rate, dt) => { a.speed = Math.max(to, a.speed - rate * dt); };

/**
 * Cross the road at a steady pace, timed so that the crosser and the car reach the
 * same spot together if the car carries on at the speed it has at that moment.
 * `timing` below 1 means the crosser sets off later than that, above 1 earlier.
 */
function crossing(a, { pace, pathD, timing, polite }) {
  const way = Math.sign(pathD - a.d), lead = (Math.abs(pathD - a.d) / pace) * timing;
  a.script = (me, now) => {
    if (!me.dangerous && front(now, me.s) < Math.max(now.ego.v, 3) * lead) me.dangerous = true;
    const ego = now.ego;
    // People and cattle do not walk into the side of a car that has stopped.
    const blocked = polite && ego.v < 1 && Math.abs(me.s - ego.s) < (ego.L + me.L) / 2 + 0.3
      && (ego.d - me.d) * way > 0 && Math.abs(ego.d - me.d) < ego.W / 2 + me.W / 2 + 0.6;
    const over = polite && (me.d - edge(now, me.s, way)) * way > 0.8;
    me.side = me.dangerous && !blocked && !over ? way * pace : 0;
    me.yaw = way * Math.PI / 2;
  };
  a.yaw = way * Math.PI / 2;
}

export const SCENARIOS = [
  {
    id: 'wrong-way-car', title: 'Car driving on the wrong side, straight at us',
    build(sim, r) {
      const s = 150;
      sim.actor('car', { s, d: usualLine(sim, s) + r.range(-0.6, 0.6), dir: -1, yaw: Math.PI, speed: r.range(7, 11), hazard: true, dangerous: true }, (a, now, dt) => {
        const gap = front(now, a.s) - a.L / 2, closing = a.speed + now.ego.v;
        if (gap > 0 && gap / Math.max(closing, 0.1) < 1.5 && overlapping(a, now.ego)) slow(a, 0, 4, dt);   // brakes late
      });
    },
  },
  {
    id: 'overtaking-bus', title: 'Oncoming bus pulls out to pass a truck',
    build(sim, r) {
      const s = 150, pull = r.range(45, 60), truckV = r.range(4, 6), busV = r.range(8, 10);
      const line = -r.range(1.7, 2.1), out = r.range(0.9, 1.5);
      const truck = sim.actor('truck', { s, d: line, dir: -1, yaw: Math.PI, speed: truckV }, () => {});
      sim.actor('bus', { s: s + 15, d: line, dir: -1, yaw: Math.PI, speed: truckV, hazard: true }, (a, now, dt) => {
        const gap = front(now, a.s) - a.L / 2;
        if (!a.dangerous && gap < pull) a.dangerous = true;
        const ahead = truck.s - a.s > (a.L + truck.L) / 2 + 2;
        const target = a.dangerous && !ahead ? out : line;
        a.side = Math.max(-1.2, Math.min(1.2, (target - a.d) * 1.5));
        if (gap > 0 && gap / Math.max(a.speed + now.ego.v, 0.1) < 2 && overlapping(a, now.ego, 0.2)) slow(a, 0, 3, dt);
        else if (a.dangerous) a.speed = Math.min(busV, a.speed + 0.9 * dt);
        a.yaw = Math.PI - Math.atan2(a.side, Math.max(a.speed, 1));
      });
    },
  },
  {
    id: 'blind-junction', title: 'Vehicle shoots out of an unmarked side road behind a building',
    build(sim, r) {
      const s = r.range(85, 105), side = r.sign(), kind = r.pick(['car', 'auto', 'bike']), pace = r.range(4, 7);
      const wall = 1.5;                                                    // wall to road edge
      sim.world.buildings = [{ s: s - 4 - 6, d: edge(sim, s - 10, side) + side * (wall + 4), L: 12, W: 8 }];
      const a = sim.actor(kind, { s, d: usualLine(sim, s) + side * 25, hazard: true }, null);
      crossing(a, { pace, pathD: usualLine(sim, s), timing: r.range(0.85, 1.15) });
    },
  },
  {
    id: 'monsoon-sudden-stop', title: 'Auto-rickshaw ahead stops dead in heavy rain', world: RAIN,
    build(sim, r) {
      const at = r.range(4, 7);
      sim.actor('auto', { s: 20 + r.range(14, 20), d: usualLine(sim, 40), speed: r.range(7, 8.5), hazard: true }, (a, now, dt) => {
        if (now.time > at) { a.dangerous = true; slow(a, 0, 3.7, dt); }
        a.side = a.speed > 0.5 ? Math.max(-0.5, Math.min(0.5, usualLine(now, a.s) - a.d)) : 0;
      });
    },
  },
  {
    id: 'flooded-potholes', title: 'Potholes hidden under rainwater', world: { ...RAIN, potholeSight: 6 },
    build(sim, r) {
      for (let i = 0; i < 4; i++) {
        const s = 80 + i * r.range(12, 18);
        sim.add('pothole', { s, d: usualLine(sim, s) + r.range(-0.6, 0.6), yaw: r.range(0, 3), hazard: true, dangerous: true });
      }
    },
  },
  {
    id: 'night-unlit-truck', title: 'Unlit truck broken down in our path at night', world: NIGHT,
    build(sim, r) {
      const s = r.range(90, 110);
      sim.add('truck', { s, d: usualLine(sim, s) + r.range(-0.4, 0.8), dir: 1, parked: true, lit: false, hazard: true, dangerous: true });
      sim.add('car', { s: s + r.range(70, 110), d: -r.range(1.6, 2.4), dir: -1 });   // ordinary oncoming car, lights on
    },
  },
  {
    id: 'night-pedestrian', title: 'Person in dark clothes crosses at night', world: NIGHT,
    build(sim, r) {
      const s = r.range(85, 105), side = r.sign();
      const a = sim.actor('pedestrian', { s, d: edge(sim, s, side) + side * 0.4, lit: false, hazard: true }, null);
      crossing(a, { pace: r.range(1.1, 1.6), pathD: usualLine(sim, s), timing: r.range(0.85, 1.15), polite: true });
    },
  },
  {
    id: 'cattle-dash', title: 'Cow at the roadside suddenly runs across',
    build(sim, r) {
      const s = r.range(85, 105), side = r.sign();
      const a = sim.actor('cow', { s, d: edge(sim, s, side) + side * 0.6, hazard: true }, null);
      crossing(a, { pace: r.range(2, 3), pathD: usualLine(sim, s), timing: r.range(0.9, 1.4), polite: true });
    },
  },
  {
    id: 'night-cattle-resting', title: 'Cattle resting on the road at night', world: NIGHT,
    build(sim, r) {
      const s = r.range(85, 105);
      [2.6, 0.9, -0.7].forEach((d, i) => sim.add('cow', {
        s: s + i * r.range(1, 4), d: d + r.range(-0.3, 0.3), yaw: r.range(-3, 3), parked: true, lit: false, hazard: true, dangerous: true,
      }));
    },
  },
  {
    id: 'narrow-road-bus', title: 'Oncoming bus on a 5.5 m wide road',
    build(sim, r) {
      sim.road.halfWidth = () => 2.75;
      sim.add('bus', { s: 150, d: -r.range(0.6, 1.2), dir: -1, hazard: true, dangerous: true });   // the simulator's own bus driver
    },
  },
  {
    id: 'person-behind-bus', title: 'Person steps out from in front of a stopped bus',
    build(sim, r) {
      const s = r.range(85, 105), d = edge(sim, s, 1) - 1.25 - r.range(0, 0.5);
      sim.add('bus', { s, d, dir: 1, parked: true });
      const at = s + 5 + r.range(0.6, 1.5);
      const a = sim.actor('pedestrian', { s: at, d, hazard: true }, null);
      crossing(a, { pace: r.range(1.2, 2), pathD: d - 1.25 - 0.5 - EGO.W / 2, timing: r.range(0.85, 1.3), polite: true });
    },
  },
  {
    id: 'fog-slow-trolley', title: 'Slow unlit tractor-trolley in thick fog', world: FOG,
    build(sim, r) {
      sim.actor('truck', { s: r.range(75, 95), d: usualLine(sim, 85) + r.range(-0.3, 0.5), speed: r.range(1.5, 3), lit: false, hazard: true, dangerous: true }, () => {});
    },
  },
  {
    id: 'auto-cuts-in', title: 'Auto-rickshaw cuts across and stops for a passenger',
    build(sim, r) {
      const cut = r.range(5, 10), rate = r.range(2.5, 3.5);
      sim.actor('auto', { s: 20 + r.range(18, 22), d: -r.range(1, 1.8), speed: r.range(7, 8.5), hazard: true }, (a, now, dt) => {
        if (front(now, a.s) - a.L / 2 < cut) a.dangerous = true;
        if (!a.dangerous) return;
        slow(a, 0, rate, dt);
        const kerb = edge(now, a.s, 1) - 1;
        a.side = Math.max(-0.4 * a.speed, Math.min(0.4 * a.speed, 1.6, (kerb - a.d) * 1.5));
        a.yaw = Math.atan2(a.side, Math.max(a.speed, 1));
      });
    },
  },
];
