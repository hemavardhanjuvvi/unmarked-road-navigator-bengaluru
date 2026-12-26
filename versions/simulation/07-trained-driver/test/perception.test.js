import test from 'node:test';
import assert from 'node:assert/strict';
import { Perception, RANGE } from '../src/perception.js';
import { makeRng } from '../src/util.js';
import { Road } from '../src/road.js';
import { Simulation } from '../src/sim.js';

const ego = { x: 0, y: 0, heading: 0 };
const agent = (id, kind, L, W, x, y, more = {}) => ({ id, kind, L, W, x, y, vx: 0, vy: 0, heading: 0, ...more });
const ids = (tracks) => tracks.map((t) => t.id).sort();
const DT = 0.15;

test('a person behind a bus is hidden, and is seen once clear of it', () => {
  const see = (y) => {
    const p = new Perception(makeRng(1));
    return ids(p.seeAgents([agent(1, 'bus', 10, 2.5, 20, 0), agent(2, 'pedestrian', 0.6, 0.6, 30, y)], ego, DT, 0));
  };
  assert.deepEqual(see(0), [1]);
  assert.deepEqual(see(6), [1, 2]);
});

test('small things and vehicles further away hide nobody', () => {
  const p = new Perception(makeRng(1));
  const person = agent(2, 'pedestrian', 0.6, 0.6, 15, 0);
  assert.deepEqual(ids(p.seeAgents([agent(1, 'cow', 2.2, 0.9, 10, 0), person, agent(3, 'bus', 10, 2.5, 30, 0)], ego, DT, 0)), [1, 2, 3]);
});

test('things out of range are not seen, and potholes only from close by', () => {
  const p = new Perception(makeRng(1));
  const seen = p.seeAgents([
    agent(1, 'car', 4, 1.7, RANGE.ahead + 5, 0), agent(2, 'bike', 2, 0.75, -RANGE.behind - 5, 0),
    agent(3, 'pothole', 1.3, 1.1, RANGE.pothole + 5, 0), agent(4, 'pothole', 1.3, 1.1, 10, 0),
  ], ego, DT, 0);
  assert.deepEqual(ids(seen), [4]);
});

test('a track coasts briefly when its owner goes behind a bus, then is forgotten', () => {
  const p = new Perception(makeRng(1));
  const person = agent(2, 'pedestrian', 0.6, 0.6, 30, 6);
  p.seeAgents([person], ego, DT, 0);
  const all = [person, agent(1, 'bus', 10, 2.5, 20, 4)];
  assert.deepEqual(ids(p.seeAgents(all, ego, DT, 0.15)), [1, 2]);
  assert.equal(p.visible.has(2), false);
  assert.deepEqual(ids(p.seeAgents(all, ego, DT, 3)), [1]);
});

test('perception never reads or passes on what a road user intends', () => {
  const hidden = ['goal', 'crossing', 'pause', 'parked', 'cruise', 'eager', 'careful', 'walk', 'want', 'moving', 'strip', 'stuck', 'phase', 's', 'd', 'vd', 'v', 'dir'];
  const sim = new Simulation({ seed: 3 });
  let reads = [];
  const watched = sim.agents.map((a) => new Proxy(a, {
    get(target, key) { if (hidden.includes(key)) reads.push(key); return target[key]; },
  }));
  const p = new Perception(makeRng(1));
  const tracks = [0, 0.15, 0.3].map((t) => p.seeAgents(watched, sim.ego, DT, t)).at(-1);
  assert.ok(tracks.length > 0);
  assert.deepEqual(reads, []);
  for (const t of tracks) for (const key of hidden) assert.equal(key in t, false, `track has "${key}"`);
});

test('in a full run no track gains hidden state', () => {
  const sim = new Simulation({ seed: 4 });
  for (let i = 0; i < 60; i++) {
    sim.step();
    for (const t of sim.tracks) for (const key of ['goal', 'crossing', 'pause', 'eager', 'careful', 'want', 'moving']) assert.equal(key in t, false);
  }
});

test('the filter settles near the true position and velocity', () => {
  const p = new Perception(makeRng(2));
  const car = agent(1, 'car', 4, 1.7, 15, 2, { vx: 3 });
  let t;
  let errX = 0, errV = 0;
  for (let i = 0; i < 60; i++) {
    car.x = 15 + 3 * i * DT;
    [t] = p.seeAgents([car], ego, DT, i * DT);
    if (i >= 30) { errX += Math.abs(t.x - car.x) / 30; errV += Math.abs(t.vx - 3) / 30; }
  }
  assert.ok(errX < 0.4, `mean position error ${errX}`);
  assert.ok(errV < 1, `mean speed error ${errV}`);
});

test('seen road edges are close to the true ones but not exact', () => {
  const road = new Road(5), guide = new Perception(makeRng(5)).seeRoad(road, 60);
  let exact = 0;
  for (const p of guide.left) {
    const q = road.project(p.x, p.y, 60), err = Math.abs(q.d - road.halfWidth(q.s, 1));
    assert.ok(err < 0.8, `edge error ${err}`);
    if (err < 1e-6) exact++;
  }
  assert.ok(exact < guide.left.length / 2);
});

test('Guide.fromWorld inverts Guide.toWorld', () => {
  const guide = new Perception(makeRng(5)).seeRoad(new Road(5), 60);
  for (let s = 8; s < 55; s += 4) for (const d of [-2, 0, 2]) {
    const p = guide.toWorld(s, d), q = guide.fromWorld(p.x, p.y);
    assert.ok(Math.abs(q.s - s) < 0.3 && Math.abs(q.d - d) < 0.1, `(${s}, ${d}) came back as (${q.s}, ${q.d})`);
  }
});
