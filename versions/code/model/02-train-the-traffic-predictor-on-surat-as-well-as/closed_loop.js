// Drives with three predictors over the same seeds and prints what happened, then
// how far each predictor's most probable path was from where vehicles really went.
// node model/closed_loop.js [runs] [seconds] [traffic] [first seed]
// Uses model/weights.json, or random weights (and says so) if there is none.
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Simulation, DT } from '../src/sim.js';
import { STEP, STEPS, predict } from '../src/predict.js';
import { makeRng, wrapAngle } from '../src/util.js';
import { LearnedPredictor } from './learned.js';

const MODES = ['foresight', 'reactive', 'learned'];
const LEARNED_KINDS = new Set(['bike', 'car', 'bus', 'truck', 'auto']);

export function randomWeights(seed) {
  const rng = makeRng(seed), params = {};
  for (const [name, rows, cols] of [['n1', 9, 32], ['n2', 32, 32], ['t1', 48, 96], ['t2', 96, 96], ['out', 96, 155]]) {
    const scale = name === 'out' ? 0.05 : Math.sqrt(2 / rows);
    params[name] = { w: Array.from({ length: rows }, () => Array.from({ length: cols }, () => rng.normal() * scale)), b: Array(cols).fill(0) };
  }
  return { meta: { random: true }, params };
}

function loadWeights() {
  const file = new URL('./weights.json', import.meta.url);
  return existsSync(file) ? JSON.parse(readFileSync(file)) : randomWeights(1);
}

/** Simulation with its predictor swapped. think() repeats the one in src/sim.js except where marked. */
class Trial extends Simulation {
  think() {
    const { ego } = this, dt = 3 * DT;               // PLAN_EVERY in src/sim.js
    this.guide = this.perception.seeRoad(this.road, ego.s);
    this.tracks = this.perception.seeAgents(this.agents, ego, dt, this.time);
    const g = this.guide.fromWorld(ego.x, ego.y);
    const me = { s: g.s, d: g.d, v: ego.v, headingError: wrapAngle(ego.heading - g.heading), waiting: this.planner.waiting };
    // Changed from here: Simulation's constructor already thinks, so set up on first use.
    if (!this.openLoop) {
      this.learned = new LearnedPredictor(workerData.weights);
      this.openLoop = new OpenLoop();
      this.predictMs = 0; this.thoughts = 0;
    }
    // Compared on the hand-written driver's runs, on copies because predict() updates the tracks.
    const copies = this.mode === 'foresight' ? this.tracks.map((t) => ({ ...t, belief: t.belief && { ...t.belief } })) : null;
    const t0 = performance.now();
    this.predictions = this.mode === 'learned'
      ? this.learned.predict(this.tracks, this.guide, me, dt, this.time)
      : predict(this.tracks, this.guide, me, dt, this.mode);
    this.predictMs += performance.now() - t0; this.thoughts++;
    if (copies) this.openLoop.look(this, this.learned.predict(copies, this.guide, me, dt, this.time));
    // Unchanged again.
    this.plan = this.planner.plan(me, this.guide, this.predictions, this.cruise, dt);
  }
}

/** Compares paths with the true positions up to 4.5 s later, in world coordinates. */
class OpenLoop {
  constructor() { this.waiting = []; this.sums = {}; }

  look(sim, learned) {
    const truth = new Map(sim.agents.map((a) => [a.id, a])), now = Math.round(sim.time / DT), every = Math.round(STEP / DT);
    this.waiting = this.waiting.filter((w) => {
      const age = now - w.tick, a = truth.get(w.id);
      if (!a) return false;                                   // left the scene: no full path to compare
      if (age % every) return true;
      for (const name in w.paths) w.errors[name].push(Math.hypot(w.paths[name][age / every].x - a.x, w.paths[name][age / every].y - a.y));
      if (age < STEPS * every) return true;
      this.add('all', w);
      if (w.moving) this.add('moving', w);
      return false;
    });
    const world = (path) => Array.from({ length: STEPS + 1 }, (_, k) => sim.guide.toWorld(path[2 * k], path[2 * k + 1]));
    sim.predictions.forEach((p, i) => {
      const { track, m } = p, q = learned[i];
      // The same moments for all three: only vehicles the network had a say about, seen just now.
      if (!LEARNED_KINDS.has(track.kind) || q.guesses.length !== 5 || track.lastSeen !== sim.time) return;
      const steady = Float64Array.from({ length: 2 * (STEPS + 1) }, (_, j) => (j % 2 ? m.d + m.vd * STEP * (j >> 1) : m.s + m.vs * STEP * (j >> 1)));
      const a = truth.get(track.id);
      this.waiting.push({
        id: track.id, tick: now, moving: Math.hypot(a.vx, a.vy) > 0.5,
        paths: { learned: world(q.guesses[0].path), handWritten: world(p.guesses[0].path), constantVelocity: world(steady) },
        errors: { learned: [], handWritten: [], constantVelocity: [] },
      });
    });
  }

  add(group, { errors }) {
    const to = this.sums[group] ??= { n: 0 };
    to.n++;
    for (const name in errors) {
      const e = errors[name], t = to[name] ??= { mean: 0, final: 0 };
      t.mean += e.reduce((x, y) => x + y, 0) / e.length; t.final += e[e.length - 1];
    }
  }
}

function run({ seed, mode }) {
  const { seconds, traffic } = workerData;
  const sim = new Trial({ seed, mode, traffic });
  for (let k = 0; k < seconds / DT; k++) sim.step();
  return { seed, mode, ...sim.stats, contacts: sim.contacts, predictMs: sim.predictMs, thoughts: sim.thoughts, openLoop: sim.openLoop.sums };
}

async function main() {
  const [runs = 40, seconds = 90, traffic = 1, first = 1000] = process.argv.slice(2).map(Number);
  const weights = loadWeights(), jobs = [], results = [];
  for (let i = 0; i < runs; i++) for (const mode of MODES) jobs.push({ seed: first + i, mode });
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { closedLoop: true, seconds, traffic, weights } });
    const next = () => { const job = jobs.shift(); if (job) worker.postMessage(job); else { worker.terminate(); done(); } };
    worker.on('message', (r) => { results.push(r); next(); });
    worker.on('error', fail);
    next();
  })));

  const out = { runs, seconds, traffic, firstSeed: first, weights: weights.meta, drivers: {}, openLoop: {} };
  for (const mode of MODES) {
    const rs = results.filter((r) => r.mode === mode), sum = (f) => rs.reduce((t, r) => t + f(r), 0);
    const own = (r) => r.contacts.filter((c) => !c.struck).length, km = sum((r) => r.distance) / 1000;
    out.drivers[mode] = {
      km: +km.toFixed(1), ownContacts: sum(own), runsWithOwnContact: rs.filter(own).length,
      struckByOthers: sum((r) => r.contacts.length - own(r)), hardBrakesPerKm: +(sum((r) => r.hardBrakes) / km).toFixed(2),
      meanSpeedKmh: +(km / ((runs * seconds) / 3600)).toFixed(1), shareOfTimeStopped: +(sum((r) => r.stopped) / (runs * seconds)).toFixed(3),
      meanPredictMs: +(sum((r) => r.predictMs) / sum((r) => r.thoughts)).toFixed(3),
    };
  }
  // Metres, on the hand-written driver's runs. "moving" leaves out vehicles standing still at the time.
  const seen = results.filter((r) => r.mode === 'foresight');
  for (const group of ['all', 'moving']) {
    const parts = seen.map((r) => r.openLoop[group]).filter(Boolean), n = parts.reduce((t, p) => t + p.n, 0);
    const mean = (name, key) => +(parts.reduce((t, p) => t + p[name][key], 0) / n).toFixed(2);
    out.openLoop[group] = { paths: n };
    if (n) for (const name of ['learned', 'handWritten', 'constantVelocity']) out.openLoop[group][name] = { meanError: mean(name, 'mean'), finalError: mean(name, 'final') };
  }
  console.log(JSON.stringify(out, null, 2));
}

// The tests import randomWeights from here, and node --test may use its own workers.
if (!isMainThread && workerData?.closedLoop) parentPort.on('message', (job) => parentPort.postMessage(run(job)));
else if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
