// node --test connect/test/turn.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Guide } from '../../src/perception.js';
import { predict } from '../../src/predict.js';
import { predictInTurn } from '../turn.mjs';

// Our way: 10 m straight on (x), then a left turn of radius 8 m, then on along y.
const way = [];
for (let x = -10; x < 10; x += 1.25) way.push([x, 0, 0]);
for (let a = 0; a < Math.PI / 2; a += 0.15) way.push([10 + 8 * Math.sin(a), 8 - 8 * Math.cos(a), a]);
for (let y = 8; y < 40; y += 1.25) way.push([18, y, Math.PI / 2]);
const edge = (o) => way.map(([x, y, a]) => ({ x: x - o * Math.sin(a), y: y + o * Math.cos(a) }));
const guide = new Guide(edge(2.5), edge(-2.5)), me = { s: 10, d: 0, v: 4, headingError: 0 };
const user = (kind, x, y, vx, vy) => ({ id: 1, kind, x, y, vx, vy, L: 4, W: 1.7, heading: Math.atan2(vy, vx), fresh: true });
const after = (p, k) => guide.toWorld(p.path[2 * k], p.path[2 * k + 1]);

test('a car going straight on is not expected to take our turn', () => {
  const [p] = predictInTurn([user('car', 6, 0, 5, 0)], guide, me, 0.2, 'foresight');
  const there = after(p.guesses[0], 8);                       // 2.4 s on: 12 m further
  assert.ok(Math.hypot(there.x - 18, there.y) < 1.5, JSON.stringify(there));
  assert.ok(Math.abs(p.guesses.reduce((t, g) => t + g.p, 0) - 1) < 1e-9);
  const follows = p.guesses.find((g) => g.name === 'turn');   // but it might
  assert.ok(follows.p > 0.1 && after(follows, 12).y > 4);
});

test('people and standing vehicles are predicted as before', () => {
  for (const track of [user('pedestrian', 12, 3, 0.3, -1), user('car', 16, 6, 0, 0)]) {
    assert.deepEqual(predictInTurn([{ ...track }], guide, me, 0.2, 'foresight'), predict([{ ...track }], guide, me, 0.2, 'foresight'));
  }
});
