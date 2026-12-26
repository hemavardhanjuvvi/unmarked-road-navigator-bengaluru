// Prints the README's result tables from scenarios/results/. node scenarios/table.js
import { readFileSync } from 'node:fs';
import { SCENARIOS } from './catalogue.js';
const folder = new URL('./results/', import.meta.url);
const { summary } = JSON.parse(readFileSync(new URL('summary.json', folder)));
const runs = readFileSync(new URL('runs.jsonl', folder), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const row = (id, set, driver) => summary.find((r) => r.scenario === id && r.set === set && r.driver === driver);
const key = (r) => `${r.scenario}|${r.set}|${r.seed}`;
const stopperHit = new Set(runs.filter((r) => r.driver === 'stopper' && r.outcome === 'hit').map(key));
const cell = (r) => (r ? (r.scenario === 'flooded-potholes' ? `${r.pothole} (potholes)` : `${r.hit}${r.struck ? ` +${r.struck}` : ''}`) : '-');

console.log('| Scenario | Foresight | Reactive | Brake-only | Avoidable by braking | Median speed at impact |\n|---|---|---|---|---|---|');
for (const s of SCENARIOS) {
  const f = row(s.id, 'normal', 'foresight');
  const avoidable = runs.filter((r) => r.scenario === s.id && r.set === 'normal' && r.driver === 'foresight' && r.outcome === 'hit' && !stopperHit.has(key(r))).length;
  console.log(`| \`${s.id}\` | ${cell(f)} | ${cell(row(s.id, 'normal', 'reactive'))} | ${cell(row(s.id, 'normal', 'stopper'))} | ${f.hit ? `${avoidable} of ${f.hit}` : '-'} | ${f.medianHitKmh === null ? '-' : `${f.medianHitKmh} km/h`} |`);
}
console.log('\n| Scenario | Foresight, no rain/dark/fog | Reactive, no rain/dark/fog | Foresight, 50 km/h target | Reactive, 50 km/h target |\n|---|---|---|---|---|');
for (const s of SCENARIOS) console.log(`| \`${s.id}\` | ${cell(row(s.id, 'clear', 'foresight'))} | ${cell(row(s.id, 'clear', 'reactive'))} | ${cell(row(s.id, 'fast', 'foresight'))} | ${cell(row(s.id, 'fast', 'reactive'))} |`);
for (const set of ['normal', 'fast']) for (const d of ['foresight', 'reactive', 'stopper']) {
  const rs = runs.filter((r) => r.set === set && r.driver === d && r.scenario !== 'flooded-potholes');
  console.error(set, d, 'hit', rs.filter((r) => r.outcome === 'hit').length, 'struck', rs.filter((r) => r.outcome === 'struck').length, 'of', rs.length);
}
