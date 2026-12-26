import { Guide } from '../src/perception.js';
import { Simulation } from '../src/sim.js';

/** A straight road along +x, so guide s = x and d = y. */
export function straightGuide({ length = 80, half = 4 } = {}) {
  const left = [], right = [];
  for (let x = 0; x <= length; x += 2.5) { left.push({ x, y: half }); right.push({ x, y: -half }); }
  return new Guide(left, right);
}

export const track = (kind, L, W, x, y, vx = 0, vy = 0, heading = 0) =>
  ({ id: 1, kind, L, W, x, y, vx, vy, heading, belief: null });

/** A real run with nobody on the road, and nothing added later. */
export function emptyRoad(options = {}) {
  const sim = new Simulation({ traffic: 0, ...options });
  sim.agents = [];
  sim.nextStatic = Infinity;
  sim.perception.tracks.clear();
  sim.think();
  return sim;
}

export function run(sim, seconds, each = () => {}) {
  const end = sim.time + seconds;
  while (sim.time < end - 1e-9) { sim.step(); each(sim); }
  return sim;
}

export const guess = (prediction, name) => prediction.guesses.find((g) => g.name === name);
export const totalP = (list) => list.reduce((t, g) => t + g.p, 0);
