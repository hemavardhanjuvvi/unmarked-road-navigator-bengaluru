// node --test model/learned.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { LearnedPredictor, Network, closestName } from './learned.js';
import { randomWeights } from './closed_loop.js';
import { Guide } from '../src/perception.js';
import { STEP, STEPS, predict } from '../src/predict.js';
import { Simulation } from '../src/sim.js';
import { makeRng } from '../src/util.js';

const DT = 0.15;
const file = new URL('./weights.json', import.meta.url);
const trained = existsSync(file) ? JSON.parse(readFileSync(file)) : null;
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);

/** A guide 8 m wide along a line given as x => [x, y, heading]. */
function guideAlong(line) {
  const left = [], right = [];
  for (let u = 0; u <= 72; u += 2.5) {
    const [x, y, h] = line(u);
    left.push({ x: x - 4 * Math.sin(h), y: y + 4 * Math.cos(h) });
    right.push({ x: x + 4 * Math.sin(h), y: y - 4 * Math.cos(h) });
  }
  return new Guide(left, right);
}
const straight = guideAlong((u) => [u, 0, 0]);
const bend = guideAlong((u) => [80 * Math.sin(u / 80), 80 - 80 * Math.cos(u / 80), u / 80]);

/** Weights that give constant velocity in every mode, whatever the input. */
function zeroWeights() {
  const weights = randomWeights(1);
  for (const layer of Object.values(weights.params)) { layer.w.forEach((r) => r.fill(0)); layer.b.fill(0); }
  return weights;
}

function track(id, kind, x, y, vx, vy, heading = Math.atan2(vy, vx)) {
  return { id, kind, L: 4, W: 1.7, x, y, vx, vy, heading, belief: null };
}

/** Drive tracks along the guide at fixed (vs, vd) and return the last prediction. */
function follow(predictor, guide, movers, seconds, dt = DT) {
  const ego = { s: 12, d: 1.4, v: 5, headingError: 0, waiting: 0 };
  const tracks = movers.map((q) => track(q.id, q.kind, 0, 0, 0, 0));
  let out;
  for (let k = 0; k <= Math.round(seconds / dt); k++) {
    movers.forEach((q, i) => {
      const w = guide.toWorld(q.s + q.vs * k * dt, q.d + q.vd * k * dt), c = Math.cos(w.heading), n = Math.sin(w.heading);
      Object.assign(tracks[i], { x: w.x, y: w.y, vx: q.vs * c - q.vd * n, vy: q.vs * n + q.vd * c, heading: w.heading + (q.vs < 0 ? Math.PI : 0) });
    });
    out = predictor.predict(tracks, guide, ego, dt);
  }
  return out;
}

test('network matches a plain matrix version of the contract', () => {
  const weights = randomWeights(3), { params } = weights, rng = makeRng(4);
  const dense = (name, x) => params[name].b.map((b, j) => b + x.reduce((t, v, i) => t + v * params[name].w[i][j], 0));
  const relu = (x) => x.map((v) => Math.max(0, v));
  const past = Array.from({ length: 5 }, () => [rng.range(0, 3), rng.range(-1, 1)]);
  const nb = Array.from({ length: 5 }, (_, i) => ({ x: rng.range(-20, 20), y: rng.range(-5, 5), vx: rng.range(-9, 9), vy: rng.normal(), cls: i }));
  const hot = (c) => [0, 0, 0, 0, 0].map((_, i) => +(i === c));
  for (const neighbours of [nb, []]) {
    const each = neighbours.map((q) => relu(dense('n2', relu(dense('n1', [q.x / 10, q.y / 10, q.vx / 5, q.vy / 5, ...hot(q.cls)])))));
    const pool = Array.from({ length: 32 }, (_, j) => (each.length ? Math.max(...each.map((h) => h[j])) : 0));
    const y = dense('out', relu(dense('t2', relu(dense('t1', [...past.flat(), Math.hypot(...past[4]) / 3, ...hot(2), ...pool])))));
    const e = y.slice(150).map(Math.exp), sum = e.reduce((a, b) => a + b);
    new Network(weights).run(past, 2, neighbours).forEach(({ p, path }, mode) => {
      near(p, e[mode] / sum);
      for (let k = 1; k <= 15; k++) for (const i of [0, 1]) near(path[2 * k + i], past[4][i] * k + y[mode * 30 + (k - 1) * 2 + i]);
    });
  }
});

test('wrong weight shapes are refused', () => {
  const weights = randomWeights(1);
  weights.params.t1.w.pop();
  assert.throws(() => new Network(weights), /t1/);
});

test('constant motion is carried on, on a straight and round a bend, both ways', () => {
  for (const guide of [straight, bend]) {
    for (const dt of [0.15, 0.1, 0.07]) {
      const movers = [{ id: 1, kind: 'car', s: 20, d: 1, vs: 8, vd: 0 }, { id: 2, kind: 'bike', s: 55, d: -1, vs: -7, vd: 0.4 }];
      for (const p of follow(new LearnedPredictor(zeroWeights()), guide, movers, 2.1, dt)) {
        const q = movers.find((v) => v.id === p.track.id);
        assert.equal(p.guesses.length, 5);
        assert.equal(p.guesses[0].name, 'hold');
        for (const g of p.guesses) {
          assert.ok(g.path instanceof Float64Array && g.path.length === 2 * (STEPS + 1));
          near(g.path[0], p.m.s); near(g.path[1], p.m.d);
          near(g.path[30], p.m.s + q.vs * STEP * STEPS, 0.3); near(g.path[31], p.m.d + q.vd * STEP * STEPS, 0.3);
        }
      }
    }
  }
});

test('network offsets point forward and left of the vehicle, moving or parked', () => {
  const weights = zeroWeights();
  weights.params.out.b[28] = 3; weights.params.out.b[29] = 1;      // mode 0, last step
  weights.params.out.b[150] = 9;
  const parked = follow(new LearnedPredictor(weights), straight, [{ id: 1, kind: 'truck', s: 30, d: -2, vs: -0, vd: 0 }], 1.8);
  near(parked[0].guesses[0].path[30], 33, 1e-3); near(parked[0].guesses[0].path[31], -1, 1e-3);
  const oncoming = follow(new LearnedPredictor(weights), straight, [{ id: 1, kind: 'car', s: 60, d: -2, vs: -6, vd: 0 }], 1.8);
  near(oncoming[0].guesses[0].path[30], oncoming[0].m.s - 27 - 3, 1e-2); near(oncoming[0].guesses[0].path[31], -3, 1e-2);
});

test('neighbours are the other vehicles and the ego car, nearest first', () => {
  const predictor = new LearnedPredictor(zeroWeights()), calls = [];
  const run = predictor.net.run.bind(predictor.net);
  predictor.net.run = (past, cls, nb) => { calls.push({ cls, nb }); return run(past, cls, nb); };
  follow(predictor, straight, [
    { id: 1, kind: 'bus', s: 20, d: 0, vs: 5, vd: 0 }, { id: 2, kind: 'auto', s: 24, d: 1, vs: 7, vd: 0 },
    { id: 3, kind: 'cycle', s: 26, d: -1, vs: 5, vd: 0 }, { id: 4, kind: 'pedestrian', s: 21, d: 1, vs: 1, vd: 0 },
    { id: 5, kind: 'cow', s: 21, d: 2, vs: 0, vd: 0 }, { id: 6, kind: 'truck', s: 60, d: 2, vs: 5, vd: 0 },
  ], 1.5);
  const { cls, nb } = calls.find((c) => c.cls === 2);
  assert.equal(cls, 2);
  assert.deepEqual(nb.map((q) => q.cls), [0, 4, 1]);              // cycle, auto, ego
  near(nb[1].x, 4 + 3, 1e-6); near(nb[1].y, 1); near(nb[1].vx, 2);
  near(nb[2].x, 12 - 27.5); near(nb[2].vx, 0);
});

test('hand-written guesses stay for everyone else and until 1.5 s of history', () => {
  const movers = [{ id: 1, kind: 'car', s: 20, d: 1, vs: 8, vd: 0 }, { id: 2, kind: 'cycle', s: 40, d: 1, vs: 5, vd: 0 }, { id: 3, kind: 'pedestrian', s: 40, d: 4, vs: 1, vd: 0 }];
  const predictor = new LearnedPredictor(randomWeights(1));
  const byHand = { predict: (tracks, guide, ego, dt) => predict(tracks, guide, ego, dt, 'foresight') };
  assert.deepEqual(follow(predictor, straight, movers, 1.35), follow(byHand, straight, movers, 1.35));
  predictor.reset();
  const late = follow(predictor, straight, movers, 1.5), same = follow(byHand, straight, movers, 1.5);
  assert.equal(late[0].guesses.length, 5);
  assert.deepEqual(late.slice(1), same.slice(1));
});

test('history of vanished tracks is dropped', () => {
  const predictor = new LearnedPredictor(randomWeights(1));
  follow(predictor, straight, [{ id: 1, kind: 'car', s: 20, d: 1, vs: 8, vd: 0 }], 1.5);
  assert.equal(predictor.seen.size, 1);
  assert.ok(predictor.seen.get(1).length <= 12);
  predictor.predict([], straight, { s: 12, d: 0, v: 5, headingError: 0 }, DT);
  assert.equal(predictor.seen.size, 0);
});

test('paths take the name of the closest hand-written guess', () => {
  const line = (side, forward) => Float64Array.from({ length: 32 }, (_, i) => (i % 2 ? side : forward) * (i >> 1));
  const byHand = [['brake', 0, 1], ['inward', -0.2, 3], ['outward', 0.2, 3], ['hold', 0, 3]].map(([name, side, forward]) => ({ name, path: line(side, forward) }));
  assert.equal(closestName(line(0, 1.5), byHand), 'brake');
  assert.equal(closestName(line(-0.15, 3), byHand), 'inward');
  assert.equal(closestName(line(0.18, 3.1), byHand), 'outward');
  assert.equal(closestName(line(0.02, 3), byHand), 'hold');
});

test('works on the tracks of a real run', () => {
  const sim = new Simulation({ seed: 7 }), predictor = new LearnedPredictor(trained || randomWeights(2));
  let last = null, learned = 0;
  for (let k = 0; k < 600; k++) {
    sim.step();
    if (sim.plan === last) continue;
    last = sim.plan;
    const g = sim.guide.fromWorld(sim.ego.x, sim.ego.y);
    const ego = { s: g.s, d: g.d, v: sim.ego.v, headingError: 0, waiting: 0 };
    for (const p of predictor.predict(sim.tracks.map((t) => ({ ...t, belief: null })), sim.guide, ego, DT, sim.time)) {
      near(p.guesses.reduce((t, q) => t + q.p, 0), 1, 1e-9);
      assert.ok(p.guesses.every((q, i) => q.path.every(Number.isFinite) && (!i || p.track.kind === 'hidden' || q.p <= p.guesses[i - 1].p)));
      if (p.guesses.length === 5) learned++;
    }
  }
  assert.ok(learned > 100);
});
