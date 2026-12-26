// Step 4. Predict everyone's motion and plan a path at each moment of a clip.
//   node drive.mjs [clip ...]        writes data/<clip>/plan.json
// The car in the video was driven by a person. Each plan starts from where that car really was,
// so this shows what the planner would choose, not what would have followed from it.
import { readFileSync, writeFileSync } from 'node:fs';
import { Guide } from '../src/perception.js';
import { predict } from '../src/predict.js';
import { Planner } from '../src/planner.js';
import { wrapAngle } from '../src/util.js';
import { predictInTurn } from './turn.mjs';
import { LearnedPredictor } from '../model/learned.js';

const here = new URL('./', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, here)));
const weights = read('../model/weights.json');
export const CRUISE = 8.3;                         // 30 km/h
const MODES = ['foresight', 'learned', 'reactive'];
const round = (v) => Math.round(v * 1000) / 1000;

function drive(frames, mode) {
  const planner = new Planner(), learned = new LearnedPredictor(weights), known = new Map();
  let last = null;
  return frames.map((f) => {
    const dt = last === null ? 0.2 : f.t - last;
    last = f.t;
    const toPoint = ([x, y]) => ({ x, y });
    const guide = new Guide(f.left.map(toPoint), f.right.map(toPoint));
    // The same object is kept for each road user, because beliefs about it are stored there.
    const tracks = f.tracks.map((t) => {
      const k = known.get(t.id) || {};
      if (k.kind && k.kind !== t.kind) { k.belief = null; k.inward = undefined; }
      known.set(t.id, Object.assign(k, t));
      return k;
    });
    // Where the ground stops at a wall, the planner gets something solid to stop for. It has no route, so it cannot turn off.
    if (f.end !== null) {
      const c = Math.cos(f.ego.heading), s = Math.sin(f.ego.heading), far = Math.max(f.end, 1) + 0.5;
      tracks.push({ id: 'end', kind: 'end', L: 1, W: 6, x: f.ego.x + far * c, y: f.ego.y + far * s, vx: 0, vy: 0, heading: f.ego.heading, fresh: true });
    }
    const g = guide.fromWorld(f.ego.x, f.ego.y);
    const me = { s: g.s, d: g.d, v: f.ego.v, headingError: wrapAngle(f.ego.heading - g.heading) };
    const guesses = mode === 'learned' ? learned.predict(tracks, guide, me, dt, f.t)
      : f.turn?.way ? predictInTurn(tracks, guide, me, dt, mode) : predict(tracks, guide, me, dt, mode);
    const plan = planner.plan(me, guide, guesses, CRUISE, dt);
    const world = (s, d) => { const p = guide.toWorld(s, d); return [round(p.x), round(p.y)]; };
    const likely = plan.branches.reduce((a, b) => (b.name === 'as expected' ? b : a), plan.branches[0]);
    return {
      t: f.t, accel: plan.accel, reason: plan.reason,
      path: [...plan.trunk, ...likely.states].map((p) => [...world(p.s, p.d), round(p.v)]),
      others: plan.branches.filter((b) => b !== likely && b.p > 0.03).map((b) => [...plan.trunk.slice(-1), ...b.states].map((p) => world(p.s, p.d))),
      guesses: guesses.filter((p) => typeof p.track.id === 'number').map((p) => ({
        id: p.track.id, options: p.guesses.map((q) => ({
          name: q.name, p: round(q.p), path: Array.from({ length: q.path.length / 2 }, (_, i) => world(q.path[2 * i], q.path[2 * i + 1])),
        })),
      })),
    };
  });
}

for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(read('clips.json').clips)) {
  const { frames } = read(`data/${name}/scene.json`);
  writeFileSync(new URL(`data/${name}/plan.json`, here), JSON.stringify(Object.fromEntries(MODES.map((m) => [m, drive(frames, m)]))));
  console.log(name, 'planned');
}
