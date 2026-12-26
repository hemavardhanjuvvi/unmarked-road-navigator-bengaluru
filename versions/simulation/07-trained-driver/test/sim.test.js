import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/sim.js';
import { emptyRoad, run } from './helpers.js';

/** Everything that matters about a run. Agent ids are a global counter, so they are left out. */
function record(options, seconds) {
  const log = [];
  const sim = run(new Simulation(options), seconds, ({ ego, plan, agents }) => {
    log.push([ego.x, ego.y, ego.v, ego.heading, plan.accel, plan.target, ...agents.flatMap((a) => [a.kind, a.x, a.y])]);
  });
  return { log, stats: sim.stats, contacts: sim.contacts.map(({ id, ...c }) => c) };
}

test('the same seed gives an identical run, in both modes', () => {
  for (const mode of ['foresight', 'reactive']) assert.deepEqual(record({ seed: 11, mode }, 8), record({ seed: 11, mode }, 8));
});

test('another seed gives another run', () => {
  assert.notDeepEqual(record({ seed: 11 }, 1).log, record({ seed: 12 }, 1).log);
});

test('both drivers start from the same road and traffic', () => {
  const start = (mode) => new Simulation({ seed: 5, mode }).agents.map((a) => [a.kind, a.x, a.y, a.cruise]);
  assert.deepEqual(start('foresight'), start('reactive'));
});

test('on an empty road the car gets on with it and stays on the road', () => {
  for (const seed of [1, 2, 3]) {
    const sim = run(emptyRoad({ seed }), 15);
    assert.ok(sim.stats.distance > 70, `seed ${seed}: ${sim.stats.distance} m`);
    assert.ok(sim.stats.offRoad < 0.5, `seed ${seed}: off road ${sim.stats.offRoad} s`);
  }
});

/** Drop a cow 25 m ahead of a car at speed; return the seeds in which it was touched. */
function cowHits(seeds) {
  return seeds.filter((seed) => {
    const sim = run(emptyRoad({ seed }), 3);          // get up to speed first
    const { x, y } = sim.road.pose(sim.ego.s + 25, sim.ego.d);
    assert.ok(sim.drop('cow', x, y), `seed ${seed}: the cow was refused`);
    return run(sim, 8).contacts.length > 0;
  });
}

test('a cow dropped 25 m ahead is not hit', () => {
  assert.deepEqual(cowHits([1, 2, 3, 4, 5, 6, 7, 8]), []);
});

// Found by a sweep of seeds 1 to 60: here the cow turns side-on as the car goes past.
test('a dropped cow that turns across the road is not hit', () => {
  assert.deepEqual(cowHits([25, 27, 28, 46]), []);
});

test('drop puts things where asked and refuses spots off the road or on the car', () => {
  const sim = emptyRoad({ seed: 2 });
  const at = (ds, d) => { const p = sim.road.pose(sim.ego.s + ds, d); return [p.x, p.y]; };
  for (const kind of ['pedestrian', 'cow', 'auto', 'pothole']) {
    const n = sim.agents.length;
    for (const d of [9, -9, 30]) assert.equal(sim.drop(kind, ...at(30, d)), null, `${kind} at d = ${d}`);
    assert.equal(sim.drop(kind, sim.ego.x, sim.ego.y), null, `${kind} on the car`);
    assert.equal(sim.agents.length, n);
    const a = sim.drop(kind, ...at(30, 1));
    assert.equal(sim.agents.at(-1), a);
    assert.equal(a.kind, kind);
    assert.ok(Math.abs(a.s - sim.ego.s - 30) < 0.5 && Math.abs(a.d - 1) < 0.1);
  }
});
