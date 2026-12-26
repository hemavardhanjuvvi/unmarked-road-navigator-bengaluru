import test from 'node:test';
import assert from 'node:assert/strict';
import { EGO, Planner } from '../src/planner.js';
import { predict } from '../src/predict.js';
import { Simulation } from '../src/sim.js';
import { emptyRoad, run, straightGuide, totalP, track } from './helpers.js';

const guide = straightGuide({ length: 100 });
const DT = 0.15;

function plan(tracks, { v = 9, d = 1.4, mode = 'foresight' } = {}) {
  const ego = { s: 15, d, v, headingError: 0, waiting: 0 };
  return new Planner().plan(ego, guide, predict(tracks, guide, ego, DT, mode), 10, DT);
}
const truck = (id, x, y) => ({ ...track('truck', 7.5, 2.4, x, y), id });

test('on an empty road it keeps going, on the road, below cruise speed', () => {
  const p = plan([]);
  assert.ok(p.accel > -1);
  assert.equal(p.branches.length, 1);
  for (const st of [...p.trunk, ...p.branches[0].states]) {
    assert.ok(Math.abs(st.d) + EGO.W / 2 < 4.1, `off the road at d = ${st.d}`);
    assert.ok(st.v <= 10.01);
  }
});

test('it brakes when the whole road is blocked', () => {
  const p = plan([truck(1, 36, 2.6), truck(2, 36, 0), truck(3, 36, -2.6)]);
  const speeds = p.branches.map((b) => b.states.at(-1).v);
  assert.ok(p.accel < 0 || Math.max(...speeds) < 3, `accel ${p.accel}, end speeds ${speeds}`);
  assert.ok(p.accel <= plan([]).accel);
});

test('it brakes or steers for something in its half of the road', () => {
  for (const mode of ['foresight', 'reactive']) {
    const p = plan([truck(1, 36, 2.6)], { mode });
    const main = p.branches[0].states;
    const clear = main.every((st) => Math.abs(st.s - 36) > (7.5 + EGO.L) / 2 || Math.abs(st.d - 2.6) > (2.4 + EGO.W) / 2 - 0.05);
    assert.ok(clear, `${mode}: the planned path runs into the truck`);
    assert.ok(p.accel < 0 || p.target < 1.4 - 0.3 || main.at(-1).d < 0.7, `${mode}: no reaction`);
  }
});

test('future probabilities sum to 1, and all futures share one first move', () => {
  const check = (p) => {
    assert.ok(Math.abs(totalP(p.branches) - 1) < 1e-6, `sum ${totalP(p.branches)}`);
    assert.ok(p.branches.every((b) => b.p >= 0));
    const end = p.trunk.at(-1);
    for (const b of p.branches) assert.ok(Math.abs(b.states[0].s - end.s) < 5 && Math.abs(b.states[0].d - end.d) < 1.5);
  };
  const person = { ...track('pedestrian', 0.6, 0.6, 34, 4.2), id: 2 };
  const p = plan([truck(1, 45, -2.5), person]);
  assert.ok(p.branches.length > 1);
  check(p);
  run(new Simulation({ seed: 8 }), 4, (sim) => check(sim.plan));
});

test('a reactive driver plans for a single future', () => {
  const person = { ...track('pedestrian', 0.6, 0.6, 34, 4.2), id: 2 };
  assert.equal(plan([truck(1, 45, -2.5), person], { mode: 'reactive' }).branches.length, 1);
});

test('driving at a fully blocked road, the car stops without touching anything', () => {
  for (const seed of [1, 2, 3]) {
    const sim = emptyRoad({ seed });
    const s = sim.ego.s + 45;
    for (const d of [-3.6, -1.2, 1.2, 3.6]) sim.add('truck', { s, d, parked: true });
    run(sim, 15);
    assert.deepEqual(sim.contacts, [], `seed ${seed}`);
    assert.ok(sim.ego.v < 0.5 && sim.ego.s < s, `seed ${seed}: v ${sim.ego.v}, ${s - sim.ego.s} m short`);
  }
});

test('a pothole first noticed very close makes it go gently, one seen in time does not', () => {
  const after = (gap) => {
    const planner = new Planner(), ego = { s: 15, d: 1.4, v: 9, headingError: 0, waiting: 0 };
    const hole = track('pothole', 1.3, 1.1, 15 + gap, -2.5);
    planner.plan(ego, guide, predict([hole], guide, ego, DT, 'foresight'), 10, DT);
    return planner.plan(ego, guide, [], 10, DT).accel;      // the road ahead now looks clear
  };
  assert.ok(after(6) < 0, 'it did not slow down');
  assert.ok(after(18) > -1, 'it slowed for a pothole it saw in time');
});
