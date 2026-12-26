import test from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, predict } from '../src/predict.js';
import { KINDS } from '../src/agents.js';
import { Simulation } from '../src/sim.js';
import { corners } from '../src/util.js';
import { guess, run, straightGuide, totalP, track } from './helpers.js';

const guide = straightGuide();
const ego = { s: 10, d: 1, v: 6, waiting: 0 };
const DT = 0.15;

/** Feed a pedestrian who walks sideways at vy through the predictor. */
function watchPerson(vy, seconds = 1.2) {
  const t = track('pedestrian', 0.6, 0.6, 35, 4.3, 0, vy);
  let out;
  for (let i = 0; i < seconds / DT; i++) { [out] = predict([t], guide, ego, DT, 'foresight'); t.y += vy * DT; }
  return out;
}

test('guess probabilities sum to 1 for every kind of road user', () => {
  for (const kind of Object.keys(KINDS)) {
    const t = track(kind, KINDS[kind].L, KINDS[kind].W, 35, 2, 2, 0.3);
    for (let i = 0; i < 20; i++) for (const p of predict([t], guide, ego, DT, 'foresight')) {
      assert.ok(Math.abs(totalP(p.guesses) - 1) < 1e-6, kind);
      assert.ok(p.guesses.every((g) => g.p >= 0 && g.p <= 1), kind);
    }
  }
});

test('probabilities still sum to 1 and paths stay finite in live traffic', () => {
  run(new Simulation({ seed: 6 }), 4, (sim) => {
    for (const p of sim.predictions) {
      assert.ok(Math.abs(totalP(p.guesses) - 1) < 1e-6);
      for (const g of p.guesses) { assert.equal(g.path.length, 2 * (STEPS + 1)); assert.ok(g.path.every(Number.isFinite)); }
    }
  });
});

test("a pedestrian who steps out raises 'cross', and one who stands does not", () => {
  const walking = watchPerson(-1.3), standing = watchPerson(0);
  assert.ok(guess(walking, 'cross').p > 0.5, `walking: ${guess(walking, 'cross').p}`);
  assert.equal(walking.guesses[0].name, 'cross');
  assert.ok(guess(standing, 'cross').p < 0.3, `standing: ${guess(standing, 'cross').p}`);
  // The crossing path leads over the road; staying put does not.
  const end = (p, name) => guess(p, name).path[2 * STEPS + 1];
  assert.ok(end(standing, 'cross') < 0);
  assert.ok(end(standing, 'along') > 3);
});

test("a vehicle that brakes hard raises 'brake'", () => {
  const t = track('car', 4, 1.7, 35, 1.5, 9);
  const [before] = predict([t], guide, ego, DT, 'foresight'), p0 = guess(before, 'brake').p;
  let out;
  for (let i = 0; i < 8; i++) { t.vx -= 3 * DT; [out] = predict([t], guide, ego, DT, 'foresight'); }
  assert.ok(guess(out, 'brake').p > 1.5 * p0, `${p0} to ${guess(out, 'brake').p}`);
});

test('reactive mode has exactly one certain guess per road user', () => {
  run(new Simulation({ seed: 6, mode: 'reactive' }), 4, (sim) => {
    assert.equal(sim.predictions.length, sim.tracks.length);
    for (const p of sim.predictions) { assert.equal(p.guesses.length, 1); assert.equal(p.guesses[0].p, 1); }
  });
});

test('only foresight mode imagines a person beyond a stopped truck', () => {
  const hidden = (mode, vx, x = 35) => predict([track('truck', 7.5, 2.4, x, 2.2, vx)], guide, ego, DT, mode).filter((p) => p.track.kind === 'hidden');
  const [h] = hidden('foresight', 0);
  assert.ok(h, 'no hidden person guess');
  assert.ok(h.m.s > 35 + 7.5 / 2, 'the person is past the far end of the truck');
  assert.ok(guess(h, 'steps').p > 0 && guess(h, 'steps').p < guess(h, 'nobody').p);
  assert.ok(Math.abs(totalP(h.guesses) - 1) < 1e-9);
  assert.equal(hidden('reactive', 0).length, 0);
  assert.equal(hidden('foresight', 6).length, 0, 'moving truck');
  assert.equal(hidden('foresight', 0, 4).length, 0, 'truck already passed');
});

test('a cow standing at an angle is predicted to take up the width it really covers', () => {
  for (const heading of [0, 0.4, 0.7, 1.2, Math.PI / 2]) {
    const cow = track('cow', 2.2, 0.9, 35, 1, 0, 0, heading);
    const [p] = predict([cow], guide, ego, DT, 'foresight');
    const ys = corners(cow).map((c) => c[1]), real = Math.max(...ys) - Math.min(...ys);
    assert.ok(p.m.W > real - 0.35, `heading ${heading}: predicted ${p.m.W} m wide, really ${real.toFixed(2)} m`);
  }
});
