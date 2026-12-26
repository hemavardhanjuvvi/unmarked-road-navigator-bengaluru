import { DT, Simulation } from './sim.js';
import { Renderer } from './render.js';
import { KINDS } from './agents.js';
import { PHRASE } from './predict.js';
import { LearnedPredictor } from '../model/learned.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view'), renderer = new Renderer(canvas);
const state = { seed: 21, mode: 'foresight', traffic: 1, view: 'chase', layers: true, drop: null };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let weights = null;                                        // the trained network, fetched when first chosen
let sim, playing = !calm.matches, watching = null, flash = 0, toastUntil = 0, seenContacts = 0;

function restart() {
  const learned = state.mode === 'learned' ? new LearnedPredictor(weights) : null;
  sim = new Simulation({ seed: state.seed, mode: state.mode, traffic: state.traffic, learned });
  renderer.camHeading = null; watching = null;
  seenContacts = 0; flash = 0; toastUntil = 0; $('toast').textContent = '';
  report(); draw();
}

const a = (kind) => { const l = KINDS[kind].label; return (/^[aeiou]/.test(l) ? 'an ' : 'a ') + l; };
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const DOING = { wait: 'Waiting', brake: 'Braking hard', slow: 'Slowing', left: 'Moving left', right: 'Moving right', go: 'Driving on' };

function sentence() {
  const { action, cause } = sim.plan.reason;
  if (!cause) return { go: 'Driving on. Nothing ahead worries it.', left: 'Easing back to the left.', right: 'Easing to the right.', slow: 'Slowing for the road ahead.', brake: 'Braking.', wait: 'Pausing.' }[action];
  if (cause.kind === 'pothole') return `${DOING[action]}. There is a pothole in its path.`;
  if (cause.kind === 'hidden') return `${DOING[action]}. Someone could step out from beyond the stopped ${KINDS[cause.behind].label}.`;
  const how = cause.p > 0.6 ? 'will probably' : cause.p > 0.25 ? 'may well' : 'just might';
  if (['hold', 'stay', 'along', 'still'].includes(cause.guess) && state.mode !== 'reactive') {
    return `${DOING[action]}. ${cap(a(cause.kind))} is close to its path.${sim.planner.waiting > 2.5 ? ' It is sounding the horn.' : ''}`;
  }
  if (state.mode === 'reactive') return `${DOING[action]}. It assumes ${a(cause.kind)} will carry on exactly as now.`;
  const horn = sim.planner.waiting > 2.5 ? ' It is sounding the horn.' : '';
  return `${DOING[action]}. ${cap(a(cause.kind))} ${how} ${PHRASE[cause.guess]}.${horn}`;
}

/** Who the probability bars are about: the worry if there is one, else whoever is nearest ahead. */
function subject(cause) {
  const from = sim.plan.start.s;
  let p = cause && sim.predictions.find((q) => q.track.id === cause.id);
  if (!cause) {
    const ahead = sim.predictions.filter((q) => KINDS[q.track.kind] && q.track.kind !== 'pothole' && q.track.kind !== 'cart' && q.m.s > from + 2 && q.m.s < from + 60);
    p = ahead.find((q) => q.track.id === watching)               // stay with one, so the panel does not flicker
      || ahead.sort((x, y) => x.m.s - y.m.s)[0];
  }
  watching = p ? p.track.id : null;
  return p && p.track.kind !== 'pothole' ? p : null;
}

/** The trained driver has several paths under one name: add them up. */
function byName(guesses) {
  const sum = new Map();
  for (const g of guesses) sum.set(g.name, (sum.get(g.name) || 0) + g.p);
  return [...sum].map(([name, p]) => ({ name, p }));
}

function report() {
  $('now').textContent = sentence();
  const cause = sim.plan.reason.cause, about = subject(cause), many = state.mode !== 'reactive';
  if (!about) $('about').textContent = many ? 'Nobody is close ahead. When someone is, its guesses about them appear here.' : 'Nobody is close ahead.';
  else {
    const kind = about.track.kind, who = kind === 'hidden' ? `beyond the stopped ${KINDS[about.track.behind].label}` : `the ${KINDS[kind].label}`;
    const far = Math.max(1, Math.round(about.m.s - sim.plan.start.s));
    $('about').textContent = !many ? `Its only guess about ${who}. It does not consider that anyone might turn, stop or step out.`
      : cause ? `What it expects ${kind === 'hidden' ? '' : 'of '}${who}:` : `Watching ${who}, ${far} m ahead:`;
  }
  $('belief').replaceChildren(...(about ? byName(about.guesses).sort((x, y) => (x.name < y.name ? -1 : 1)) : []).map((g) => {
    const row = document.createElement('div'), bar = document.createElement('i'), n = document.createElement('b');
    if (cause && g.name === cause.guess) row.className = 'hot';
    bar.style.width = `${Math.max(2, g.p * 100)}%`; n.textContent = `${Math.round(g.p * 100)}%`;
    row.append(!many ? 'Carry on as now' : cap(PHRASE[g.name]).replace('Hide someone about to step out', 'Someone hidden').replace('Hide nobody', 'Nobody there'), bar, n);
    return row;
  }));
  $('kmh').textContent = Math.round(sim.ego.v * 3.6);
  const m = sim.stats.distance;
  $('km').textContent = m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(2)} km`;
  const struck = sim.contacts.filter((c) => c.struck).length;
  $('hits').textContent = sim.contacts.length - struck; $('struck').textContent = struck;
  $('tried').textContent = sim.plan.tried.toLocaleString();
}

function toast(text) { $('toast').textContent = text; toastUntil = performance.now() + 2600; }
function draw() { if (renderer.w) renderer.draw(sim, { view: state.view, layers: state.layers, flash, still: calm.matches }); }

let last = 0, owed = 0, lastPlan = null;
function frame(now) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  if (playing) {
    owed += elapsed;
    for (let i = 0; owed >= DT && i < 3; i++) { sim.step(); owed -= DT; }
    if (owed > DT) owed = 0;                              // a slow device runs slower, not jumpier
    if (sim.contacts.length > seenContacts) {
      const c = sim.contacts[sim.contacts.length - 1];
      seenContacts = sim.contacts.length; flash = calm.matches ? 0 : 1; report();
      toast(c.struck ? `${cap(a(c.kind))} ran into the car` : `Hit ${a(c.kind)} at ${Math.round(c.egoSpeed * 3.6)} km/h`);
    }
  }
  flash = Math.max(0, flash - elapsed * 2);
  if (toastUntil && now > toastUntil) { $('toast').textContent = ''; toastUntil = 0; }
  if (sim.plan !== lastPlan) { lastPlan = sim.plan; report(); }
  draw();
}

function setPlaying(on) { playing = on; $('play').textContent = on ? 'Pause' : 'Play'; }
function setMode(mode) {
  state.mode = mode;
  $(`mode-${mode}`).checked = true;
  $('mode-hint').textContent = {
    foresight: 'Keeps several guesses about everyone and has a plan ready for each.',
    learned: 'Guesses for vehicles come from a small network trained on real traffic in Surat and Athens. People and cattle keep the hand-written rules. It has not been shown to drive better.',
    reactive: 'Assumes everyone carries on as they are. For comparison, on the same road.',
  }[mode];
}

/** Change driver, fetching the trained network the first time it is needed. */
async function choose(mode) {
  const wanted = choose.last = mode;
  if (mode === 'learned' && !weights) {
    $('mode-hint').textContent = 'Loading the trained network...';
    try {
      const r = await fetch(new URL('../model/weights.json', import.meta.url));
      if (!r.ok) throw new Error(r.status);
      weights = await r.json();
    } catch {
      if (choose.last === wanted) { setMode(state.mode); toast('The trained network could not be loaded'); }
      return;
    }
    if (choose.last !== wanted) return;                    // another driver was picked meanwhile
  }
  setMode(mode); restart();
}
function setView(view) { state.view = view; $('camera').textContent = view === 'above' ? 'From behind' : 'From above'; }
function pickDrop(kind) {
  state.drop = state.drop === kind ? null : kind;
  document.querySelectorAll('[data-drop]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.drop === state.drop));
  $('stage').classList.toggle('dropping', !!state.drop);
}

$('play').onclick = () => setPlaying(!playing);
$('new').onclick = () => { state.seed = 1 + Math.floor(Math.random() * 99999); restart(); };
$('camera').onclick = () => setView(state.view === 'above' ? 'chase' : 'above');
$('layers').onchange = (e) => { state.layers = e.target.checked; };
$('traffic').oninput = (e) => { state.traffic = sim.traffic = +e.target.value; };
document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => choose(r.value); });
document.querySelectorAll('[data-drop]').forEach((b) => {
  b.onclick = (e) => {
    if (e.detail) return pickDrop(b.dataset.drop);
    const p = sim.road.pose(sim.ego.s + 24, sim.ego.d);    // pressed from the keyboard: there is no point to tap
    if (sim.drop(b.dataset.drop, p.x, p.y)) { toast(`${cap(a(b.dataset.drop))} is now ahead`); landed(); }
  };
  b.onfocus = () => { if (b.matches(':focus-visible')) $('drop-hint').textContent = 'Press Enter to put it on the road ahead.'; };
  b.onblur = () => { $('drop-hint').textContent = 'Pick one, then tap the road.'; };
});
function landed() {
  if (!playing) { sim.think(); report(); }               // paused: let the car notice it now, not when play resumes
  draw();
}
canvas.onclick = (e) => {
  if (!state.drop) return;
  const box = canvas.getBoundingClientRect(), p = renderer.ground(e.clientX - box.left, e.clientY - box.top);
  if (!p || !sim.drop(state.drop, p.x, p.y)) toast('Tap a clear spot on the road ahead');
  else landed();
};
// Space plays and pauses, also after a control was clicked. Someone moving by keyboard keeps the usual Space on controls.
let byPointer = true;
addEventListener('pointerdown', () => { byPointer = true; }, true);
const ownSpace = (e) => e.key === ' ' && (byPointer || !e.target.matches('input, button'));
addEventListener('keydown', (e) => {
  if (e.key === 'Tab' || e.key.startsWith('Arrow')) byPointer = false;
  if (e.key === 'Escape' && state.drop) pickDrop(state.drop);
  if (!ownSpace(e)) return;
  e.preventDefault();
  if (!e.repeat) setPlaying(!playing);
});
addEventListener('keyup', (e) => { if (ownSpace(e)) e.preventDefault(); });
new ResizeObserver(() => { renderer.resize(); if (sim) draw(); }).observe(canvas);

function start(saved) {
  Object.assign(state, saved || {}, { drop: null });
  $('traffic').value = state.traffic; $('layers').checked = state.layers;
  const wanted = state.mode;
  if (wanted === 'learned') state.mode = 'foresight';      // until its network has arrived
  setMode(state.mode); setView(state.view); setPlaying(playing);
  renderer.resize(); restart();
  if (wanted === 'learned') choose(wanted);
  requestAnimationFrame(frame);
}
const hot = window.claude?.hot;                            // only present on claude.ai
hot?.snapshot?.(() => ({ ...state }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
window.demo = { get sim() { return sim; }, renderer, state, setPlaying, draw, report };   // for the console and tests
