// Predicting others while our own planned way bends into a side road. Used by drive.mjs.
import { Guide } from '../src/perception.js';
import { predict } from '../src/predict.js';
import { VEHICLES } from '../src/agents.js';

const TURNS_TOO = 0.2;                             // chance that a vehicle follows the same bend as we do

/** A prediction made along one guide, written in the coordinates of another. */
function onto(p, from, to) {
  const here = from.toWorld(p.m.s, p.m.d), f = to.fromWorld(here.x, here.y), { track } = p;
  const c = Math.cos(f.heading), n = Math.sin(f.heading);
  const sin = Math.abs(Math.sin(track.heading - f.heading)), cos = Math.abs(Math.cos(track.heading - f.heading));
  const m = { ...p.m, s: f.s, d: f.d, vs: track.vx * c + track.vy * n, vd: -track.vx * n + track.vy * c,
    L: track.L * cos + track.W * sin, W: track.W * cos + track.L * sin };
  const guesses = p.guesses.map((g) => {
    const path = new Float64Array(g.path.length);
    for (let i = 0; i < path.length; i += 2) {
      const w = from.toWorld(g.path[i], g.path[i + 1]), q = to.fromWorld(w.x, w.y);
      path[i] = q.s; path[i + 1] = q.d;
    }
    return { ...g, path };
  });
  return { ...p, m, guesses };
}

/** A straight strip of road along the way a vehicle is moving. */
function ownWay(track) {
  const v = Math.hypot(track.vx, track.vy), c = track.vx / v, n = track.vy / v, half = 3.5;
  const edge = (side) => Array.from({ length: 41 }, (_, i) => ({ x: track.x + (i * 2.5 - 20) * c - side * half * n, y: track.y + (i * 2.5 - 20) * n + side * half * c }));
  return new Guide(edge(1), edge(-1));
}

/**
 * In a turn our guide bends into the side road, but others have not been told to turn. Moving vehicles are expected
 * to go on the way they are going, with a smaller chance that they follow the same bend. People are left as they were.
 */
export function predictInTurn(tracks, guide, me, dt, mode) {
  return tracks.flatMap((track) => {
    if (!VEHICLES.has(track.kind) || Math.hypot(track.vx, track.vy) < 1) return predict([track], guide, me, dt, mode);
    const bend = predict([{ ...track }], guide, me, dt, 'reactive')[0].guesses[0], way = ownWay(track);
    const p = onto(predict([track], way, me, dt, mode)[0], way, guide);
    if (mode === 'reactive') return p;
    p.guesses = [...p.guesses.map((g) => ({ ...g, p: g.p * (1 - TURNS_TOO) })), { ...bend, name: 'turn', p: TURNS_TOO }];
    p.guesses.sort((x, y) => y.p - x.p);
    return p;
  });
}
