import { DT, Simulation } from './sim.js';
import { Renderer } from './render.js';
import { KINDS } from './agents.js';
import { PHRASE } from './predict.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view'), renderer = new Renderer(canvas);
const state = { seed: 21, mode: 'foresight', traffic: 1, view: 'chase', layers: true, drop: null };
let sim, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, flash = 0, toastUntil = 0, seenContacts = 0;

function restart() {
  sim = new Simulation({ seed: state.seed, mode: state.mode, traffic: state.traffic });
  renderer.camHeading = null;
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
  if (['hold', 'stay', 'along', 'still'].includes(cause.guess) && state.mode === 'foresight') {
    return `${DOING[action]}. ${cap(a(cause.kind))} is close to its path.${sim.planner.waiting > 2.5 ? ' It is sounding the horn.' : ''}`;
  }
  if (state.mode === 'reactive') return `${DOING[action]}. It assumes ${a(cause.kind)} will carry on exactly as now.`;
  const horn = sim.planner.waiting > 2.5 ? ' It is sounding the horn.' : '';
  return `${DOING[action]}. ${cap(a(cause.kind))} ${how} ${PHRASE[cause.guess]}.${horn}`;
}

function report() {
  $('now').textContent = sentence();
  const cause = sim.plan.reason.cause;
  const about = cause && sim.predictions.find((p) => p.track.id === cause.id);
  $('belief').replaceChildren(...(about && state.mode === 'foresight' && about.guesses.length > 1 ? [...about.guesses].sort((x, y) => (x.name < y.name ? -1 : 1)) : []).map((g) => {
    const row = document.createElement('div'), bar = document.createElement('i'), n = document.createElement('b');
    if (g.name === cause.guess) row.className = 'hot';
    bar.style.width = `${Math.max(2, g.p * 100)}%`; n.textContent = `${Math.round(g.p * 100)}%`;
    row.append(cap(PHRASE[g.name]).replace('Hide someone about to step out', 'Someone hidden').replace('Hide nobody', 'Nobody there'), bar, n);
    return row;
  }));
  $('kmh').textContent = Math.round(sim.ego.v * 3.6);
  const m = sim.stats.distance;
  $('km').textContent = m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(2)} km`;
  $('contacts').textContent = sim.contacts.length;
  $('tried').textContent = sim.plan.tried.toLocaleString();
}

function toast(text) { $('toast').textContent = text; toastUntil = performance.now() + 2600; }
function draw() { if (renderer.w) renderer.draw(sim, { view: state.view, layers: state.layers, flash }); }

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
      seenContacts = sim.contacts.length; flash = 1;
      toast(c.struck ? `${cap(a(c.kind))} ran into the car` : `Hit ${a(c.kind)} at ${Math.round(c.egoSpeed * 3.6)} km/h`);
    }
  }
  flash = Math.max(0, flash - elapsed * 2);
  if (toastUntil && now > toastUntil) { $('toast').textContent = ''; toastUntil = 0; }
  if (sim.plan !== lastPlan && (sim.tick % 6 === 0 || !lastPlan)) { lastPlan = sim.plan; report(); }
  draw();
}

function setPlaying(on) { playing = on; $('play').textContent = on ? 'Pause' : 'Play'; }
function setMode(mode) {
  state.mode = mode;
  $(`mode-${mode}`).checked = true;
  $('mode-hint').textContent = mode === 'foresight'
    ? 'Keeps several guesses about everyone and has a plan ready for each.'
    : 'Assumes everyone carries on as they are. For comparison, on the same road.';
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
document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => { setMode(r.value); restart(); }; });
document.querySelectorAll('[data-drop]').forEach((b) => { b.onclick = () => pickDrop(b.dataset.drop); });
canvas.onclick = (e) => {
  if (!state.drop) return;
  const box = canvas.getBoundingClientRect(), p = renderer.ground(e.clientX - box.left, e.clientY - box.top);
  if (!p || !sim.drop(state.drop, p.x, p.y)) toast('Tap a clear spot on the road ahead');
  else draw();
};
addEventListener('keydown', (e) => {
  if (e.target.matches('input, button')) return;
  if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
});
new ResizeObserver(() => { renderer.resize(); if (sim) draw(); }).observe(canvas);

function start(saved) {
  Object.assign(state, saved || {}, { drop: null });
  $('traffic').value = state.traffic; $('layers').checked = state.layers;
  setMode(state.mode); setView(state.view); setPlaying(playing);
  renderer.resize(); restart();
  requestAnimationFrame(frame);
}
const hot = window.claude?.hot;                            // only present on claude.ai
hot?.snapshot?.(() => ({ ...state }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
window.demo = { get sim() { return sim; }, renderer, state, setPlaying, draw, report };   // for the console and tests
