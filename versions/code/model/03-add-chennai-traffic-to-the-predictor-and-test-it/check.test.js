import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Network } from './learned.js';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)));

test('browser network gives the same paths as the training code', () => {
  const { past, nb, mask, cls, path, p } = read('./check.json');
  const near = nb.filter((_, i) => mask[i]).map(([x, y, vx, vy, c]) => ({ x, y, vx, vy, cls: c }));
  const out = new Network(read('./weights.json')).run(past, cls, near);
  out.forEach((g, m) => {
    assert.ok(Math.abs(g.p - p[m]) < 1e-3);
    path[m].forEach(([x, y], k) => assert.ok(Math.hypot(g.path[2 * k + 2] - x, g.path[2 * k + 3] - y) < 0.01));
  });
});
