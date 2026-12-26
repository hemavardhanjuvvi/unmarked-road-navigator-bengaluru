import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { City, Route } from '../game/city.js';
import { World } from '../game/world.js';
import { makeRng } from '../src/util.js';
const city = new City(JSON.parse(fs.readFileSync(new URL('../game/maps/bengaluru-centre.json', import.meta.url))));

test('a route is continuous and stays on the streets', () => {
  const r = new Route(city, city.streets[2], 40, 1, { rng: makeRng(3) });
  r.reach(900);
  for (let i = 1; i < r.length; i++) assert.ok(Math.hypot(r.p[i].x - r.p[i - 1].x, r.p[i].y - r.p[i - 1].y) < 1.1);
  for (let i = 0; i < r.length; i += 20) assert.ok(Math.abs(city.nearest(r.p[i].x, r.p[i].y).d) < 9);
});

test('crossing streets never both have a green signal', () => {
  for (const J of city.junctions.filter((j) => j.signal)) for (let t = 0; t < 28; t++) assert.ok(new Set(J.arms.filter((a) => city.green(J, a.st, t)).map((a) => J.phase.get(a.st))).size < 2);
});

test('automatic reaches a chosen place on empty streets, without a crash', () => {
  const w = new World({ city, traffic: 0.01, rash: 0, seed: 4, trip: new World({ city, traffic: 0, seed: 4 }).tripBetween({ x: 600, y: 160 }, { x: 960, y: -80 }) });
  while (!w.arrived && w.time < 200) w.step();
  assert.ok(w.arrived); assert.equal(w.stats.crashes + w.stats.walls, 0);
});

test('houses stop a car driven by hand', () => {
  const w = new World({ city, traffic: 0, auto: false, seed: 9 });
  w.input.gas = 1; w.input.steer = 0.6;
  for (let i = 0; i < 300; i++) w.step();
  assert.ok(w.stats.walls > 0);
});

test('free driving: police chase after a hit, a taxi job pays, and one can walk', () => {
  const w = new World({ city, traffic: 0, auto: false, seed: 12 });
  w.city_life = true; w.input.gas = 0.5;
  for (let i = 0; i < 260; i++) { w.setAuto(true); w.auto = true; w.step(); w.auto = false; w.trail.push(w.ego.x, w.ego.y, 4, 4); }
  w.auto = false; w.input.gas = 0; w.input.hand = true; w.heat = 2.5;
  for (let i = 0; i < 1200 && !w.stopped; i++) w.step();
  assert.ok(w.stopped.bribe < w.stopped.fine); assert.equal(w.settle('fine').type, 'fine');
  assert.equal(w.heat, 0); assert.ok(w.money < 0);                      // caught and fined
  w.job = { at: { x: w.ego.x, y: w.ego.y }, state: 'waiting' }; w.step();
  assert.equal(w.job.state, 'riding');
  const before = w.money; w.ego.x = w.goal.x; w.ego.y = w.goal.y; w.step();
  assert.ok(w.money > before);
  assert.equal(w.toggleWalk(), 'out');
  const x = w.walker.x, y = w.walker.y; w.input.gas = 1; for (let i = 0; i < 40; i++) w.step();
  assert.ok(Math.hypot(w.walker.x - x, w.walker.y - y) > 1);
});
