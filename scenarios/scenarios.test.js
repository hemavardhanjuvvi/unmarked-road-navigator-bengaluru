// These check the scenarios themselves. They do not check that the car does well.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS } from './catalogue.js';
import { ScenarioSimulation, runScenario } from './simulation.js';

const find = (id) => SCENARIOS.find((s) => s.id === id);

test('every scenario keeps all its road users until the car gets near', () => {
  for (const s of SCENARIOS) for (let seed = 1; seed <= 20; seed++) {
    const sim = new ScenarioSimulation(s, { seed });
    const placed = sim.agents.length;
    for (let i = 0; i < 20; i++) sim.step();
    assert.equal(sim.agents.length, placed, `${s.id} seed ${seed}`);
  }
});

test('the hazard is seen in every scenario', () => {
  for (const s of SCENARIOS) assert.notEqual(runScenario(s, { seed: 3 }).firstSeen, null, s.id);
});

test('the same seed gives the same run', () => {
  const run = () => runScenario(find('blind-junction'), { seed: 7 });
  assert.deepEqual(run(), run());
});

test('rain limits braking to the wet grip', () => {
  const sim = new ScenarioSimulation(find('monsoon-sudden-stop'), { seed: 5001 });
  let hardest = 0;
  while (sim.time < 12) { sim.step(); hardest = Math.min(hardest, sim.ego.a); }
  assert.ok(hardest >= -0.38 * 9.81 - 1e-6, `${hardest}`);
});

test('unlit things are not seen beyond the headlight range', () => {
  const sim = new ScenarioSimulation(find('night-pedestrian'), { seed: 4 });
  while (sim.log.firstSeen === null && sim.time < 30) sim.step();
  const person = sim.agents.find((a) => a.hazard);
  assert.ok(person.s - sim.ego.s < 25 + 2 + 1, `${person.s - sim.ego.s}`);
});
