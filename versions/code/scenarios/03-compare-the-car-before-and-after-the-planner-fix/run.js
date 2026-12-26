// Runs the named scenarios and writes what happened, collisions included.
// node scenarios/run.js [runs=40] [first seed=5000] [--only=id,id] [--sets=normal,clear,fast] [--out=folder]
// With --only and --out together, only those scenarios are replaced in the folder.
// Replay one:  node scenarios/run.js 1 5007 --only=blind-junction --verbose
import { availableParallelism } from 'node:os';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { SCENARIOS } from './catalogue.js';
import { runScenario } from './simulation.js';

const DRIVERS = ['foresight', 'reactive', 'stopper'];
/** The same scenarios under three conditions. 'clear' takes away the rain, dark or fog. */
const SETS = { normal: { cruise: 10 }, clear: { cruise: 10, clear: true }, fast: { cruise: 14 } };

if (!isMainThread) {
  parentPort.on('message', ({ id, set, seed, driver }) => {
    const scenario = SCENARIOS.find((s) => s.id === id);
    parentPort.postMessage({ set, ...runScenario(scenario, { seed, driver, ...SETS[set] }) });
  });
} else {
  const flags = Object.fromEntries(process.argv.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
  const [runs = 40, first = 5000] = process.argv.slice(2).filter((a) => !a.startsWith('--')).map(Number);
  const chosen = SCENARIOS.filter((s) => !flags.only || flags.only.split(',').includes(s.id));
  const jobs = [];
  if (flags.sets) for (const set in SETS) if (!flags.sets.split(',').includes(set)) delete SETS[set];
  for (const set in SETS) for (const s of chosen) {
    if (set === 'clear' && !s.world) continue;
    for (let i = 0; i < runs; i++) for (const driver of DRIVERS) jobs.push({ id: s.id, set, seed: first + i, driver });
  }
  const results = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url));
    const next = () => { const job = jobs.shift(); if (job) worker.postMessage(job); else { worker.terminate(); done(); } };
    worker.on('message', (r) => { results.push(r); next(); });
    worker.on('error', fail);
    next();
  })));
  const covered = [...chosen];
  if (flags.only && flags.out && existsSync(`${flags.out}/runs.jsonl`)) {
    const kept = readFileSync(`${flags.out}/runs.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => !chosen.some((s) => s.id === r.scenario));
    results.push(...kept);
    covered.length = 0;
    covered.push(...SCENARIOS.filter((s) => results.some((r) => r.scenario === s.id)));
  }
  const order = new Map(SCENARIOS.map((s, i) => [s.id, i]));
  results.sort((a, b) => order.get(a.scenario) - order.get(b.scenario) || a.set.localeCompare(b.set) || a.seed - b.seed || a.driver.localeCompare(b.driver));
  if ('verbose' in flags) for (const r of results) console.log(JSON.stringify(r));

  const summary = [];
  for (const s of covered) for (const set in SETS) for (const driver of DRIVERS) {
    const rs = results.filter((r) => r.scenario === s.id && r.set === set && r.driver === driver);
    if (!rs.length) continue;
    const count = (o) => rs.filter((r) => r.outcome === o).length;
    const speeds = rs.filter((r) => r.outcome === 'hit').map((r) => r.contact.egoSpeed * 3.6).sort((a, b) => a - b);
    summary.push({
      scenario: s.id, set, driver, runs: rs.length, hit: count('hit'), struck: count('struck'), pothole: count('pothole'),
      passed: count('passed'), waiting: count('waiting'),
      medianHitKmh: speeds.length ? +speeds[Math.floor(speeds.length / 2)].toFixed(0) : null,
      hitSeeds: rs.filter((r) => r.outcome === 'hit').map((r) => r.seed),
    });
  }
  console.table(summary.map(({ hitSeeds, ...row }) => row));
  if (flags.out) {
    mkdirSync(flags.out, { recursive: true });
    writeFileSync(`${flags.out}/summary.json`, JSON.stringify({ runs, firstSeed: first, sets: SETS, summary }, null, 1) + '\n');
    writeFileSync(`${flags.out}/runs.jsonl`, results.map((r) => JSON.stringify(r)).join('\n') + '\n');
  }
}
