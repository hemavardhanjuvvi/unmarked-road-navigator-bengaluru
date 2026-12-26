import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LearnedPredictor } from '../model/learned.js';
import { Simulation } from '../src/sim.js';
import { run, totalP } from './helpers.js';

const weights = JSON.parse(readFileSync(new URL('../model/weights.json', import.meta.url)));

test('the trained driver runs, and its guesses for vehicles come from the network', () => {
  const sim = new Simulation({ seed: 21, mode: 'learned', learned: new LearnedPredictor(weights) });
  let fromNetwork = 0;
  run(sim, 12, () => {
    for (const p of sim.predictions) {
      assert.ok(Math.abs(totalP(p.guesses) - 1) < 1e-3);
      if (p.guesses.length === 5) fromNetwork++;
    }
  });
  assert.ok(fromNetwork > 50, `${fromNetwork}`);
  assert.ok(sim.stats.distance > 20);
});

test('the trained driver refuses to start without its network', () => {
  assert.throws(() => new Simulation({ mode: 'learned' }), /predictor/);
});
