import test from 'node:test';
import assert from 'node:assert/strict';
import { boxesOverlap, makeRng, segmentHitsBox, wrapAngle } from '../src/util.js';
import { Road } from '../src/road.js';

const box = (x, y, heading = 0, L = 4, W = 2) => ({ x, y, heading, L, W });

test('makeRng repeats for one seed and differs between seeds', () => {
  const draw = (seed) => { const r = makeRng(seed); return Array.from({ length: 20 }, r.next); };
  assert.deepEqual(draw(5), draw(5));
  assert.notDeepEqual(draw(5), draw(6));
  assert.ok(draw(5).every((x) => x >= 0 && x < 1));
});

test('wrapAngle returns the same direction within half a turn', () => {
  for (const a of [-20, -4, 0, 3, 4, 50]) {
    const w = wrapAngle(a);
    assert.ok(Math.abs(w) <= Math.PI + 1e-9);
    assert.ok(Math.abs(Math.sin(w) - Math.sin(a)) < 1e-9 && Math.abs(Math.cos(w) - Math.cos(a)) < 1e-9);
  }
});

test('boxesOverlap handles aligned, contained and turned rectangles', () => {
  assert.equal(boxesOverlap(box(0, 0), box(3.9, 0)), true);
  assert.equal(boxesOverlap(box(0, 0), box(4.1, 0)), false);
  assert.equal(boxesOverlap(box(0, 0), box(0, 2.1)), false);
  assert.equal(boxesOverlap(box(0, 0, 0, 10, 10), box(1, 1, 0.7, 1, 1)), true);
  // Turning a box by 90 degrees makes it reach sideways.
  assert.equal(boxesOverlap(box(0, 0), box(0, 2.5)), false);
  assert.equal(boxesOverlap(box(0, 0), box(0, 2.5, Math.PI / 2)), true);
  // Bounding rectangles overlap here, but the diagonal boxes themselves do not.
  const a = box(0, 0, Math.PI / 4, 6, 1), b = box(2, -2, Math.PI / 4, 6, 1);
  assert.equal(boxesOverlap(a, b), false);
  assert.equal(boxesOverlap(b, a), false);
});

test('segmentHitsBox finds crossings, misses and segments that stop short', () => {
  const b = box(10, 0);
  assert.equal(segmentHitsBox(0, 0, 20, 0, b), true);
  assert.equal(segmentHitsBox(20, 0, 0, 0, b), true);
  assert.equal(segmentHitsBox(0, 0, 7, 0, b), false);
  assert.equal(segmentHitsBox(0, 1.5, 20, 1.5, b), false);
  assert.equal(segmentHitsBox(10, 0, 10.5, 0, b), true, 'segment inside the box');
  assert.equal(segmentHitsBox(0, 1.5, 20, 1.5, box(10, 0, Math.PI / 2)), true, 'turned box');
  assert.equal(segmentHitsBox(0, 5, 20, -5, b), true, 'diagonal');
});

test('Road.project inverts Road.pose', () => {
  for (const seed of [1, 2, 3, 17]) {
    const road = new Road(seed);
    for (let s = 5; s < 400; s += 13.7) {
      for (const d of [-4, -1.5, 0, 2, 4]) {
        const p = road.pose(s, d);
        for (const off of [-3, 0, 3]) {
          const q = road.project(p.x, p.y, s + off);
          assert.ok(Math.abs(q.s - s) < 0.15 && Math.abs(q.d - d) < 0.05,
            `seed ${seed}: (${s}, ${d}) came back as (${q.s}, ${q.d})`);
        }
      }
    }
  }
});

test('a road is repeatable, wide enough and smooth', () => {
  const a = new Road(9), b = new Road(9), c = new Road(10);
  assert.deepEqual(a.pose(150, 1), b.pose(150, 1));
  assert.notDeepEqual(a.pose(150, 1), c.pose(150, 1));
  for (let s = 0; s < 400; s += 1) {
    assert.ok(a.halfWidth(s, 1) > 2 && a.halfWidth(s, -1) > 2);
    const p = a.pose(s, 0), q = a.pose(s + 1, 0);
    assert.ok(Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - 1) < 0.02);
  }
});
