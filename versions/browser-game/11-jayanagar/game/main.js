import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PHRASE } from '../src/predict.js';
import { clamp, wrapAngle } from '../src/util.js';
import { City } from './city.js';
import { DT, World, freshStats } from './world.js';
import { Crowd, loadCar } from './models.js';
import { buildCockpit, filmPass } from './film.js';
import { Birds } from './birds.js';
import { loadPeople } from './people.js';
import { buildScenery, loadPhotos } from './scenery.js';

const $ = (id) => document.getElementById(id), params = new URLSearchParams(location.search), testing = params.has('test');
const NAMES = { auto: 'an auto', bike: 'a two-wheeler', car: 'a car', bus: 'a bus', truck: 'a truck', cycle: 'a bicycle', pedestrian: 'a person', cow: 'a cow', dog: 'a dog', buffalo: 'a buffalo', calf: 'a calf', ambulance: 'an ambulance', cart: 'a cart', line: 'the junction', hidden: 'someone hidden' };

// ---- picture ----
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, 0.2, 1600);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.2, 0.5, 1);
const shade = new GTAOPass(scene, camera, 4, 4); shade.enabled = false; shade.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, scale: 1.3, samples: 12 });
composer.addPass(new RenderPass(scene, camera)); composer.addPass(shade); composer.addPass(bloom); composer.addPass(new OutputPass());
const film = filmPass(); composer.addPass(film);
let high = true;
const resize = () => { const r = Math.min(devicePixelRatio, high ? 1.5 : 0.8); renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false); composer.setPixelRatio(r); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
addEventListener('resize', resize);

const sun = new THREE.DirectionalLight('#fff', 3), fill = new THREE.HemisphereLight('#cfe4ff', '#8a7355', 0.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 400 });
scene.add(sun, sun.target, fill);
const beam = new THREE.SpotLight('#fff3da', 0, 70, 0.5, 0.6, 1.2), beamAim = new THREE.Object3D(); beam.target = beamAim; scene.add(beam, beamAim);
const LIGHT = {
  day: { up: 48.2, turn: 34.1, sun: ['#fff0d6', 4.2], fill: ['#c9dcff', '#8f7a62', 0.9], env: 1.25, fog: ['#b4bfcb', 90, 760], sky: 'sky_day', back: 1.35, exposure: 0.88 },
  evening: { up: 17, turn: 35.9, sun: ['#ffa650', 6.2], fill: ['#ffdcc0', '#8a6a58', 0.7], env: 1.1, fog: ['#dcb994', 60, 620], sky: 'sky_evening', back: 1.1, exposure: 1.22, warm: 0.8 },
  night: { up: 40, turn: 100, sun: ['#8fa9e0', 0.8], fill: ['#7f8fc4', '#6b5238', 1.9], env: 0.2, fog: ['#141826', 50, 360], exposure: 0.95, night: true },
  rain: { up: 55, turn: 60, sun: ['#d7e0ea', 0.7], fill: ['#c4d0dc', '#6d6a62', 0.9], env: 1.2, fog: ['#868e96', 25, 300], sky: 'sky_rain', back: 1.1, exposure: 0.72, wet: true },
};
const skies = {};
/** A photographed sky, loaded the first time it is needed. */
function skyOf(name) {
  if (!skies[name]) skies[name] = new THREE.TextureLoader().load(new URL(`../../../../game/textures/${name}.webp`, import.meta.url).href, () => { if (light.sky === name) setSky($('sky').value); });
  const t = skies[name]; t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t.image ? t : null;
}
const pmrem = new THREE.PMREMGenerator(renderer);
let light = LIGHT.day, sunDir = new THREE.Vector3(), scenery;
function setSky(name) {
  light = LIGHT[name]; $('sky').value = name;
  const up = light.up * Math.PI / 180, turn = light.turn * Math.PI / 180;
  sunDir.set(Math.cos(up) * Math.cos(turn), Math.sin(up), Math.cos(up) * Math.sin(turn));
  sun.color.set(light.sun[0]); sun.intensity = light.sun[1]; fill.color.set(light.fill[0]); fill.groundColor.set(light.fill[1]); fill.intensity = light.fill[2];
  scene.fog = new THREE.Fog(light.fog[0], light.fog[1], light.fog[2]); renderer.toneMappingExposure = light.exposure;
  const photo = light.sky && skyOf(light.sky), s = new THREE.Scene();
  scene.background = photo || new THREE.Color(light.fog[0]); scene.backgroundIntensity = photo ? light.back : 1;
  scene.environment?.dispose(); s.background = scene.background;
  scene.environment = (photo ? pmrem.fromEquirectangular(photo) : pmrem.fromScene(s, 0, 0.1, 2000)).texture; scene.environmentIntensity = light.env;
  beam.intensity = light.night ? 230 : light.wet ? 60 : 0; bloom.strength = light.night ? 0.45 : 0.12;
  scenery.mood({ night: light.night, wet: light.wet }); rain.visible = !!light.wet;
  if (car) { car.look[5].emissiveIntensity = light.night ? 6 : 1.2; }
  if (world) world.wet = !!light.wet;
}
const RAIN = 2600, drops = new Float32Array(RAIN * 6), rain = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#dfe8ee', transparent: true, opacity: 0.38 }));
{ rain.geometry.setAttribute('position', new THREE.BufferAttribute(drops, 3)); rain.frustumCulled = false; rain.visible = false; scene.add(rain); }
const seedDrop = [...Array(RAIN)].map(() => [Math.random(), Math.random(), Math.random()]);
function fall(t) {
  seedDrop.forEach(([a, b, c], i) => { const wrap = (v, m) => ((v % m) + m) % m, x = camera.position.x - 20 + wrap(a * 40 - camera.position.x, 40), z = camera.position.z - 20 + wrap(c * 40 - camera.position.z, 40), y = wrap(b * 18 - t * 21, 18) + camera.position.y - 7; drops.set([x, y, z, x + 0.06, y + 0.55, z], i * 6); });
  rain.geometry.attributes.position.needsUpdate = true;
}

// ---- ribbons: the plan, and what the car expects others to do ----
const RIB = 9000, ribbon = new THREE.BufferGeometry(), rp = new Float32Array(RIB * 3), rc = new Float32Array(RIB * 4);
ribbon.setAttribute('position', new THREE.BufferAttribute(rp, 3)); ribbon.setAttribute('color', new THREE.BufferAttribute(rc, 4));
const ribbons = new THREE.Mesh(ribbon, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); ribbons.frustumCulled = false; ribbons.renderOrder = 2; scene.add(ribbons);
let showPlan = true, view = 0;
function drawRibbons() {
  let n = 0;
  const strip = (pts, w, [r, g, b], alpha, y) => {
    for (let i = 1; i < pts.length && n < RIB - 6; i++) {
      const a = pts[i - 1], c = pts[i], h = Math.atan2(c.y - a.y, c.x - a.x), dx = -Math.sin(h) * w, dy = Math.cos(h) * w, f0 = alpha * (1 - (i - 1) / pts.length), f1 = alpha * (1 - i / pts.length);
      if (Math.hypot(c.x - a.x, c.y - a.y) < 0.02) continue;
      for (const [p, s, f] of [[a, 1, f0], [a, -1, f0], [c, 1, f1], [c, 1, f1], [a, -1, f0], [c, -1, f1]]) { rp.set([p.x + dx * s, y, -(p.y + dy * s)], n * 3); rc.set([r, g, b, f], n * 4); n++; }
    }
  };
  if (showPlan && world.auto && world.plan) {
    const G = world.guide, e = world.ego, on = (q) => G.toWorld(q.s, q.d);
    for (const b of world.plan.branches) strip([on(world.plan.trunk.at(-1)), ...b.states.map(on)], 0.12 + 0.5 * b.p, b.danger ? [1, 0.2, 0.1] : [0.1, 0.65, 1], 0.25 + 0.5 * b.p, 0.1);
    strip([e, ...world.plan.trunk.map(on)], 0.85, [0.1, 0.6, 1], 0.8, 0.12);
    for (const p of world.predictions) {
      if (p.track.kind === 'pothole' || p.track.kind === 'line') continue;
      for (const g of p.guesses) { if (g.empty || g.p < 0.06) continue; const pts = []; for (let i = 0; i < g.path.length; i += 4) pts.push(G.toWorld(g.path[i], g.path[i + 1])); strip(pts, 0.08 + 0.22 * g.p, [1, 0.75, 0.1], 0.25 + 0.6 * g.p, 0.14); }
    }
  }
  ribbon.setDrawRange(0, n); ribbon.attributes.position.needsUpdate = ribbon.attributes.color.needsUpdate = true;
}

// ---- sound ----
let sound = null;
function startSound() {
  if (sound || testing) return;
  try {
    const A = new AudioContext(), out = A.createGain(); out.gain.value = 0.5; out.connect(A.destination);
    const osc = (type, f, g) => { const o = A.createOscillator(), v = A.createGain(); o.type = type; o.frequency.value = f; v.gain.value = g; o.connect(v).connect(out); o.start(); return { o, v }; };
    const len = A.sampleRate * 2, buf = A.createBuffer(1, len, A.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = (freq, g) => { const s = A.createBufferSource(), f = A.createBiquadFilter(), v = A.createGain(); s.buffer = buf; s.loop = true; f.type = 'lowpass'; f.frequency.value = freq; v.gain.value = g; s.connect(f).connect(v).connect(out); s.start(); return { f, v }; };
    sound = { A, whine: osc('sine', 200, 0), hum: osc('triangle', 70, 0), road: noise(500, 0), rain: noise(5200, 0), horn: [osc('square', 420, 0), osc('square', 335, 0)], far: 0,
      beep(f, t, g) { const o = A.createOscillator(), v = A.createGain(); o.type = 'square'; o.frequency.value = f; v.gain.setValueAtTime(g, A.currentTime); v.gain.setTargetAtTime(0, A.currentTime + t, 0.02); o.connect(v).connect(out); o.start(); o.stop(A.currentTime + t + 0.2); },
      thud(g) { const s = A.createBufferSource(), f = A.createBiquadFilter(), v = A.createGain(); s.buffer = buf; f.type = 'lowpass'; f.frequency.value = 320; v.gain.setValueAtTime(g, A.currentTime); v.gain.exponentialRampToValueAtTime(0.001, A.currentTime + 0.4); s.connect(f).connect(v).connect(out); s.start(0, 0, 0.5); } };
  } catch { sound = null; }
}
function hear(dt) {
  if (!sound) return;
  const v = Math.abs(world.ego.v), set = (p, x) => p.setTargetAtTime(x, sound.A.currentTime, 0.06), quiet = paused;
  set(sound.whine.o.frequency, 180 + v * 62); set(sound.whine.v.gain, quiet ? 0 : Math.min(0.03, v * 0.004)); set(sound.hum.o.frequency, 50 + v * 9); set(sound.hum.v.gain, quiet ? 0 : 0.05);
  set(sound.road.v.gain, quiet ? 0 : Math.min(0.22, v * 0.014)); set(sound.rain.v.gain, light.wet && !quiet ? 0.09 : 0); sound.horn.forEach((h) => set(h.v.gain, world.input.horn && !quiet ? 0.09 : 0));
  const cop = !quiet && world.near.filter((o) => o.police || o.ambulance).sort((a, b) => a.away - b.away)[0]; if (cop && (sound.siren = (sound.siren || 0) - dt) < 0) { sound.siren = cop.police ? 0.42 : 0.55; sound.up = !sound.up; sound.beep(sound.up ? 960 : cop.police ? 720 : 650, cop.police ? 0.36 : 0.5, 0.05 * Math.max(0.15, 1 - cop.away / 90)); }
  const dog = !quiet && world.near.find((o) => o.animal === 'dog' && o.away < 14); if (dog && Math.abs(world.ego.v) > 3 && (sound.bark = (sound.bark || 0) - dt) < 0) { sound.bark = 1.5 + Math.random() * 3; for (const t of [0, 240]) setTimeout(() => sound.beep(330 + dog.tint * 120, 0.05, 0.05), t); }
  if (!quiet && (sound.far -= dt) < 0) { sound.far = 0.6 + Math.random() * 2.6; const a = world.near.filter((o) => o.route && o.away < 70)[0]; if (a) { const f = 300 + (a.id * 37) % 420, g = 0.05 * (1 - a.away / 80); sound.beep(f, 0.12, g); if (a.id % 2) setTimeout(() => sound.beep(f, 0.18, g), 190); } }
}

// ---- game ----
let world, cockpit, car, crowd, birds, city, paused = true, race = null, pick = null, speedup = 1, photos = [], shown = null, seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e6);
const keys = new Set(), rash = () => Number($('rash').value);
const toast = (t) => { $('toast').textContent = t; $('toast').style.opacity = 1; clearTimeout(toast.t); toast.t = setTimeout(() => { $('toast').style.opacity = 0; }, 1900); };
function begin(opts) { world = new World({ seed, city, rash: rash(), wet: !!light.wet, ...opts }); world.near ||= world.agents; camera.userData.ready = false; speedup = 1; label(); }
function show(id) { for (const p of ['start', 'pick', 'end']) $(p).hidden = p !== id; $('hud').hidden = !!id; paused = !!id && id !== 'start'; }
function label() {
  $('mode').textContent = world.auto ? 'Automatic driving (M)' : 'Manual driving (M)'; $('mode').classList.toggle('on', world.auto);
  $('fast').hidden = !world.auto; $('fast').textContent = `Speed ×${speedup} (F)`;
}
const drive = (opts) => { begin(opts); show(null); startSound(); };
/** A real street photo taken near here, looking roughly the way we face. */
function showPhoto(at) {
  let best = null, low = 32;
  for (const p of photos) {
    const far = Math.hypot(p.x - at.x, p.y - at.y), off = Math.abs(((90 - at.heading * 180 / Math.PI - p.to) % 360 + 540) % 360 - 180);
    if (off < 65 && far + off / 8 < low) { low = far + off / 8; best = p; }
  }
  if (best === shown) return;
  shown = best; $('photo').hidden = !best;
  if (!best) return;
  const n = photos.indexOf(best), i = n % 24;
  Object.assign($('shot').style, { backgroundImage: `url(${new URL(`../../../../game/${folder}/sheet${(n - i) / 24}.webp`, import.meta.url).href})`, backgroundPosition: `${(i % 4) / 3 * 100}% ${Math.floor(i / 4) / 5 * 100}%` });
  $('photo').href = `https://api.panoramax.xyz/#focus=pic&pic=${best.id}`;
  $('credit').textContent = `The real place, ${best.on.slice(0, 4)}. Photo: ${best.by}, Panoramax, CC BY-SA 4.0`;
}
function free() { race = null; drive({ auto: false, trip: mgRoad() }); world.city_life = true; toast('Drive anywhere. M for automatic, E to walk'); }
const mgRoad = () => { const st = city.streets.filter((s) => s.name === 'Mahatma Gandhi Road').sort((a, b) => b.length - a.length)[0]; return st && { st, s: st.length / 2, dir: 1, goal: null }; };
function startRace(leg = 0) {
  if (!leg) { const probe = new World({ seed, city, traffic: 0 }); race = { trip: probe.randomTrip(), results: [] }; }
  race.leg = leg; drive({ trip: race.trip, auto: leg === 1 });
  toast(leg ? 'Now automatic drives the same trip' : 'Follow the yellow line on the map');
}
function toggle() {
  if (world.walker) return toast('Get back in the car first');
  if (race) return toast('Finish this drive first');
  if (!world.setAuto(!world.auto)) return toast('Get back on the road first');
  speedup = 1; label(); toast(world.auto ? 'Automatic is driving' : 'You are driving');
}
function pulledOver() { const { fine, bribe } = world.stopped; keys.clear(); paused = true; $('fine').textContent = `Pay the ₹${fine} fine (1)`; $('bribe').textContent = `Offer ₹${bribe} quietly (2)`; $('cop').hidden = false; }
function answer(choice) { if (!world.stopped) return; const r = world.settle(choice); $('cop').hidden = true; paused = false; toast({ fine: `Fine paid: ₹${r.pay}`, bribe: `"Drive carefully, boss." ₹${r.pay} gone`, backfired: `Wrong officer! Double fine: ₹${r.pay}`, ran: 'You ran. Now they are angry' }[r.type]); }
function walk() { if (race || !world.city_life) return toast('Walking is for free driving'); const r = world.toggleWalk(); toast({ far: 'Go closer to your car', moving: 'Stop the car first', in: 'Back in the car', out: 'On foot. Space to run, E beside the car to get in' }[r]); }
function backToRoad() {
  const { ego } = world, q = city.nearest(ego.x, ego.y), dir = Math.abs(wrapAngle(ego.heading - q.heading)) < Math.PI / 2 ? 1 : -1;
  const c = q.st.pose(clamp(q.s, 5, q.st.length - 5), dir * 2.2); Object.assign(ego, { x: c.x, y: c.y, heading: c.heading + (dir > 0 ? 0 : Math.PI), v: 0, a: 0, steer: 0 }); world.navigate(); world.think();
}
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const ROWS = [['Time', (s) => s.time, clock], ['Crashes', (s) => s.crashes + s.walls, (v) => v], ['Hit by others', (s) => s.struck, (v) => v], ['Close calls', (s) => s.closeCalls, (v) => v], ['Red signals jumped', (s) => s.redLights, (v) => v], ['Potholes hit fast', (s) => s.potholes, (v) => v], ['Speed breakers hit fast', (s) => s.breakers, (v) => v], ['Hard braking', (s) => s.hardBrakes, (v) => v], ['Roughness (average m/s²)', (s) => Math.sqrt(s.rough / Math.max(1, s.time)), (v) => v.toFixed(1)]];
function finish() {
  const s = { ...world.stats }, who = world.auto ? 'Automatic' : 'You';
  const both = race && [...race.results, s], cols = race ? both : [s], heads = race ? ['You', 'Automatic'].slice(0, both.length) : [who];
  if (race) race.results = both;
  $('table').innerHTML = `<tr><th></th>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>` + ROWS.map(([n, f, w]) => { const v = cols.map(f), best = Math.min(...v); return `<tr><td>${n}</td>${v.map((x) => `<td class="${v.length > 1 && w(x) === w(best) && w(Math.max(...v)) !== w(best) ? 'win' : ''}">${w(x)}</td>`).join('')}</tr>`; }).join('');
  const more = race && both.length < 2, c = (q) => q.crashes + q.walls;
  $('verdict').textContent = !race || more ? (c(s) ? `Arrived with ${c(s)} ${c(s) > 1 ? 'crashes' : 'crash'}` : 'Arrived without a crash') : c(both[0]) === c(both[1]) ? 'Equal on crashes' : c(both[0]) < c(both[1]) ? 'You crashed less than automatic' : 'Automatic crashed less than you';
  $('next').textContent = more ? 'Watch automatic drive it' : 'Drive it again'; $('next').onclick = () => (more ? startRace(1) : race ? (race.results = [], startRace2()) : drive({ trip: last, auto: world.auto }));
  show('end');
}
const startRace2 = () => { race.leg = 0; drive({ trip: race.trip, auto: false }); };
let last = null;

// ---- maps ----
const spanX = 1650, spanY = 1100;
let mapImage = null;
function streetsOn(g, scale, w, colour, near) { g.strokeStyle = colour; g.lineCap = 'round'; for (const st of near ? city.around(near.x, near.y, 260) : city.streets) { g.lineWidth = w * (st.main ? 1.3 : 1); g.beginPath(); for (let i = 0; i < st.p.length; i += 4) g.lineTo(st.p[i].x * scale, -st.p[i].y * scale); g.stroke(); } }
function drawPick() {
  const g = $('big').getContext('2d'), k = 750 / spanX;
  if (!mapImage) {
    mapImage = document.createElement('canvas'); mapImage.width = 1500; mapImage.height = 1000; const m = mapImage.getContext('2d'); m.fillStyle = '#e6dcc4'; m.fillRect(0, 0, 1500, 1000); m.translate(750, 500);
    const area = (p, c) => { m.fillStyle = c; m.beginPath(); for (let i = 0; i < p.length; i += 2) m.lineTo(p[i] * k, -p[i + 1] * k); m.fill(); };
    for (const q of city.data.green) area(q.p, '#a9c98a'); for (const b of city.data.buildings) area(b.p, '#cbb591');
    streetsOn(m, k, 7, '#fff'); m.font = '700 17px "Baloo 2",sans-serif'; m.textAlign = 'center'; m.lineWidth = 5; m.strokeStyle = '#fff'; m.fillStyle = '#3a2f22';
    const done = new Set(), boxes = [];
    for (const st of [...city.streets].sort((a, b) => b.main - a.main || b.length - a.length)) { if (!st.name || done.has(st.name) || st.length < 90) continue; const c = st.centre(st.length / 2), x = c.x * k, y = -c.y * k, w = st.name.length * 5; if (boxes.some((b) => Math.abs(b[0] - x) < b[2] + w && Math.abs(b[1] - y) < 24)) continue; done.add(st.name); boxes.push([x, y, w]); m.save(); m.translate(x, y); let h = -c.heading; if (Math.cos(h) < 0) h += Math.PI; m.rotate(h); m.strokeText(st.name, 0, 5); m.fillText(st.name, 0, 5); m.restore(); }
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(mapImage, 0, 0); g.translate(750, 500);
  if (pick.route) { g.strokeStyle = '#1779e8'; g.lineWidth = 8; g.beginPath(); pick.route.forEach((p) => g.lineTo(p.x * k, -p.y * k)); g.stroke(); }
  for (const [p, c, t] of [[pick.a, '#1b8a3c', 'Start'], [pick.b, '#d5281e', 'End']]) if (p) { g.fillStyle = c; g.beginPath(); g.arc(p.x * k, -p.y * k, 16, 0, 7); g.fill(); g.font = '700 32px "Baloo 2",sans-serif'; g.textAlign = p.x > 1100 ? 'right' : 'left'; g.lineWidth = 8; g.strokeStyle = '#fff'; g.strokeText(t, p.x * k + (p.x > 1100 ? -24 : 24), -p.y * k + 10); g.fillText(t, p.x * k + (p.x > 1100 ? -24 : 24), -p.y * k + 10); }
}
function openPick() { pick = {}; race = null; $('ask').textContent = 'Click where to start'; $('ride').disabled = $('self').disabled = true; show('pick'); drawPick(); }
$('big').onclick = (e) => {
  const r = $('big').getBoundingClientRect(), p = { x: ((e.clientX - r.left) / r.width - 0.5) * 2 * spanX, y: -((e.clientY - r.top) / r.height - 0.5) * 2 * spanY };
  const probe = pick.probe ||= new World({ seed, city, traffic: 0 });
  if (!pick.a || pick.b) { const q = city.nearest(p.x, p.y), c = q.st.pose(q.s, 0); pick = { a: c, probe }; $('ask').textContent = 'Now click where to go'; $('ride').disabled = $('self').disabled = true; }
  else {
    const t = probe.tripBetween(pick.a, p), c = t.st.pose(t.s, 0);
    if (Math.hypot(t.goal.x - c.x, t.goal.y - c.y) < 60) { $('ask').textContent = 'Too close. Click further away.'; return; }
    pick.a = c; pick.b = t.goal; pick.trip = t; const w = new World({ seed, city, traffic: 0, trip: t }); pick.route = w.road.p.slice(12, Math.ceil(w.goalS)); $('ask').textContent = `${(w.left / 1000).toFixed(1)} km. Who drives?`; $('ride').disabled = $('self').disabled = false;
  }
  drawPick();
};
function drawMap() {
  const g = $('map').getContext('2d'), k = 1.75, { ego } = world; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#4a4038'; g.fillRect(0, 0, 420, 420); g.translate(210, 260); g.rotate(ego.heading - Math.PI / 2); g.translate(-ego.x * k, ego.y * k);
  streetsOn(g, k, 19, '#8d857b', ego);
  if (world.job?.state === 'waiting') { let { x, y } = world.job.at; const q = Math.hypot(x - ego.x, y - ego.y), m = Math.min(1, 108 / q); x = ego.x + (x - ego.x) * m; y = ego.y + (y - ego.y) * m; g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x * k, -y * k, 13, 0, 7); g.fill(); }
  if (world.goal || world.auto) { g.strokeStyle = world.auto ? '#39a0ff' : '#ffd23f'; g.lineWidth = 8; g.beginPath(); const e = Math.min(world.goal ? world.goalS : 1e9, world.road.length, ego.s + 400); for (let s = Math.max(0, Math.floor(ego.s)); s < e; s += 3) g.lineTo(world.road.p[s].x * k, -world.road.p[s].y * k); g.stroke(); }
  if (world.goal) { g.fillStyle = '#ff3b2f'; g.beginPath(); g.arc(world.goal.x * k, -world.goal.y * k, 14, 0, 7); g.fill(); }
  for (const a of world.near) if (a.away < 130 && a.kind !== 'pothole') { g.fillStyle = a.police ? '#4d7dff' : a.kind === 'pedestrian' ? '#ffffff99' : a.kind === 'cow' ? '#f7d9a0' : a.route ? '#ffb52e' : '#bbb'; g.fillRect(a.x * k - 3, -a.y * k - 3, 6, 6); }
  g.translate(ego.x * k, -ego.y * k); g.rotate(-ego.heading); g.fillStyle = '#fff'; g.strokeStyle = '#d5281e'; g.lineWidth = 4; g.beginPath(); g.moveTo(14, 0); g.lineTo(-10, 9); g.lineTo(-5, 0); g.lineTo(-10, -9); g.closePath(); g.fill(); g.stroke();
}
const goalMark = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 60, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false })); goalMark.position.y = 30; scene.add(goalMark);

// ---- each frame ----
const eye = new THREE.Vector3(), aim = new THREE.Vector3(), want = new THREE.Vector3();
let spin = 0, shake = 0, tick = 0;
function draw(alpha, dt, t) {
  const { ego } = world, px = ego.px ?? ego.x, py = ego.py ?? ego.y, jump = Math.hypot(ego.x - px, ego.y - py) > 3;
  const x = jump ? ego.x : px + (ego.x - px) * alpha, y = jump ? ego.y : py + (ego.y - py) * alpha, h = jump ? ego.heading : ego.ph === undefined ? ego.heading : ego.ph + wrapAngle(ego.heading - ego.ph) * alpha;
  const lf = world.street.lift(x + Math.cos(h) * 1.445, y + Math.sin(h) * 1.445), lb = world.street.lift(x - Math.cos(h) * 1.445, y - Math.sin(h) * 1.445);
  car.car.rotation.order = 'YXZ'; car.car.position.set(x, (lf + lb) / 2, -y); car.car.rotation.y = h; car.car.rotation.z = Math.atan2(lf - lb, 2.89);
  const roll = clamp(ego.v * ego.v * Math.tan(ego.steer) / 2.89 * 0.006, -0.05, 0.05); car.body.rotation.set(roll, 0, clamp(ego.a * 0.004, -0.03, 0.03)); car.body.position.y = shake * 0.05 * Math.sin(t * 60);
  spin -= ego.v * dt / 0.356; for (const w of car.hubs) { w.spin.rotation.z = spin; if (w.front) w.hub.rotation.y = ego.steer; }
  car.look[6].emissiveIntensity = ego.a < -0.8 && Math.abs(ego.v) > 0.2 ? 5 : light.night ? 1.6 : 0.35;
  scenery.plant(x, y); scenery.ride(t); birds.update(world, t); crowd.update(world, alpha, t, light.night || light.wet); if (tick % 6 === 0) scenery.signals(city, world.time);
  const mark = world.goal || (world.job?.state === 'waiting' ? world.job.at : null); goalMark.visible = !!mark; if (mark) { const w = world.goal ? 1 : 0.3; goalMark.scale.set(w, 1, w); goalMark.position.x = mark.x; goalMark.position.z = -mark.y; }
  // camera
  const c = Math.cos(h), n = Math.sin(h), rel = (f, u, s = 0) => want.set(x + c * f - n * s, u, -(y + n * f + c * s));
  if (!$('start').hidden) { const o = t * 0.07 + 2.4; want.set(x + Math.cos(o) * 8.5, 2.6, -y + Math.sin(o) * 8.5); camera.position.copy(want); camera.lookAt(x - c * 0, 1.7, -y); }
  else if (world.walker) { const w = world.walker, wx = w.px + (w.x - w.px) * alpha, wy = w.py + (w.y - w.py) * alpha, wh = w.ph + (w.heading - w.ph) * alpha; camera.position.set(wx - Math.cos(wh) * 3.6, 2.3, -(wy - Math.sin(wh) * 3.6)); camera.lookAt(wx + Math.cos(wh) * 4, 1.2, -(wy + Math.sin(wh) * 4)); camera.userData.ready = false; }
  else if (view === 1) { car.car.updateMatrixWorld(); const buzz = Math.min(1, Math.abs(ego.v) / 15) * 0.0025; camera.position.copy(cockpit.eye); camera.position.y += buzz * Math.sin(t * 43) + buzz * Math.sin(t * 29) + shake * Math.sin(t * 47) * 0.05 + clamp(ego.a, -6, 4) * 0.004; car.car.localToWorld(camera.position); want.copy(cockpit.look); want.z += ego.steer * -5; car.car.localToWorld(want); camera.up.set(0, 1, 0); camera.lookAt(want); }
  else if (view === 3) { rel(-2.1, 0.62 + shake * 0.05 * Math.sin(t * 47), -1.45); camera.position.copy(want); rel(9, 0.85, -0.9); camera.lookAt(want); }
  else if (view === 2) { rel(-6, 42); camera.position.copy(want); rel(9, 0); camera.lookAt(want); }
  else {
    rel(-6.6 - Math.abs(ego.v) * 0.05, 2.15); if (!camera.userData.ready) { eye.copy(want); camera.userData.ready = true; }
    eye.lerp(want, 1 - Math.exp(-dt * 5.5)); rel(5, 1.25); if (aim.distanceTo(want) > 25) aim.copy(want); aim.lerp(want, 1 - Math.exp(-dt * 10));
    camera.position.copy(eye); camera.position.y += shake * Math.sin(t * 47) * 0.12; camera.lookAt(aim);
  }
  const seated = view === 1 && !world.walker && $('start').hidden, lens = (seated ? 66 : view === 3 ? 62 : 56) + (view === 2 ? 0 : Math.min(14, Math.abs(ego.v) * 0.55));
  if (Math.abs(camera.fov - lens) > 0.05) { camera.fov += (lens - camera.fov) * (dt > 0.5 ? 1 : 1 - Math.exp(-dt * 5)); camera.updateProjectionMatrix(); }
  cockpit.group.visible = seated; if (seated) cockpit.update(ego.steer, !world.auto);
  const u = film.uniforms; u.rush.value = $('start').hidden && !world.walker && view !== 2 ? clamp((Math.abs(ego.v) - 5) / 20, 0, 1) * (seated ? 0.035 : 0.09) : 0; u.bend.value = view === 2 ? 0 : 0.16; u.time.value = t % 100; u.warm.value = light.warm || 0; u.wide.value = camera.aspect;
  car.body.visible = view !== 1 || !!world.walker || !$('start').hidden; shake = Math.max(0, shake - dt * 2.5);
  sun.target.position.set(x + c * 22, 0, -(y + n * 22)); sun.position.copy(sun.target.position).addScaledVector(sunDir, 180);
  beam.position.set(x + c * 2.2, 1.1, -(y + n * 2.2)); beamAim.position.set(x + c * 24, 0.2, -(y + n * 24));
  if (light.wet) fall(t);
  drawRibbons();
  if (high) composer.render(dt); else renderer.render(scene, camera);
  if (tick++ % 6 === 0 && $('start').hidden) hud();
}
function hud() {
  const { ego, stats: s } = world; $('kmh').textContent = Math.round(Math.abs(ego.v) * 3.6); drawMap();
  $('stats').innerHTML = [...(world.city_life ? [['Money', `₹${world.money}`], ['Police alert', world.heat >= 1 ? '●'.repeat(Math.floor(world.heat)) : 'none'], ['Taxi job', !world.job ? 'none' : world.job.state === 'waiting' ? `pick up, ${Math.round(Math.hypot(world.job.at.x - ego.x, world.job.at.y - ego.y))} m` : 'drop off']] : []), ...(world.goal ? [['Still to go', `${Math.round(world.left)} m`]] : []), ['Time', clock(s.time)], ['Crashes', s.crashes + s.walls], ['Hit by others', s.struck], ['Close calls', s.closeCalls], ['Signals jumped', s.redLights]].map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
  let why = '';
  if (world.auto) {
    const { action, cause: k } = world.plan.reason, act = { wait: 'Waiting', brake: 'Braking', slow: 'Slowing', left: 'Moving left', right: 'Moving right', go: 'Driving on' }[action];
    why = world.yielding ? 'Making way for the ambulance' : world.held ? 'Holding at the junction' : k && k.kind !== 'line' ? `${act}: ${k.kind === 'hidden' ? `${NAMES[k.behind] || 'a vehicle'} may hide someone` : `${NAMES[k.kind] || 'something'} may ${PHRASE[k.guess] || 'move'}`}` : act;
  }
  $('why').textContent = why;
  const at = world.walker || ego, q = city.nearest(at.x, at.y), [lat, lon] = city.data.centre; $('where').textContent = q.st.name || 'Bengaluru';
  showPhoto(at);
  $('real').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${(lat + at.y / 110574).toFixed(6)},${(lon + at.x / (111320 * Math.cos(lat * Math.PI / 180))).toFixed(6)}&heading=${Math.round(((90 - at.heading * 180 / Math.PI) % 360 + 360) % 360)}`;
}
const held = {};
/** A game controller: right trigger goes, left trigger brakes, left stick steers. */
function pad(i) {
  const p = [...(navigator.getGamepads?.() || [])].find((q) => q?.connected && q.mapping === 'standard'); if (!p || document.hidden) return;
  const x = p.axes[0], turn = Math.abs(x) < 0.1 ? 0 : Math.sign(x) * ((Math.abs(x) - 0.1) / 0.9) ** 1.6, on = (n) => p.buttons[n].pressed, hit = (n) => { const was = held[n]; held[n] = on(n); return on(n) && !was; };
  if (turn) i.steer = -turn; i.gas = Math.max(i.gas, p.buttons[7].value); i.brake = Math.max(i.brake, p.buttons[6].value); i.hand ||= on(5); i.horn ||= on(10);
  const a = hit(0), b = hit(1), c = hit(2), d = hit(3);
  if (world.stopped) { if (a) answer('fine'); else if (c) answer('bribe'); else if (b) answer('run'); return; }
  if (c) toggle(); if (d) view = (view + 1) % 4; if (b) walk(); if (a && !world.auto) backToRoad();
}
function step() {
  const k = (...n) => n.some((q) => keys.has(q)), i = world.input;
  i.gas = +k('ArrowUp', 'w'); i.brake = +k('ArrowDown', 's'); i.steer = k('ArrowLeft', 'a') - k('ArrowRight', 'd'); i.hand = k(' '); i.horn = k('h');
  pad(i);
  world.step();
  for (const e of world.events.splice(0)) {
    if (!$('start').hidden) continue;
    if (e.type === 'crash') { toast(`You hit ${NAMES[e.what || e.kind]}`.replace('You', world.auto ? 'Automatic' : 'You')); shake = 1; sound?.thud(0.9); } else if (e.type === 'struck') { toast(`${NAMES[e.what || e.kind].replace(/^an? /, (m) => m[0].toUpperCase() + m.slice(1))} ran into the car`); shake = 0.6; sound?.thud(0.6); }
    else if (e.type === 'wall') { toast('Into a wall'); shake = 1; sound?.thud(1); } else if (e.type === 'breaker') { shake = Math.min(1.4, e.speed / 9); sound?.thud(0.6); toast('Speed breaker!'); } else if (e.type === 'pothole') { shake = 0.7; sound?.thud(0.4); } else if (e.type === 'job') toast('A passenger is waiting. See the yellow dot'); else if (e.type === 'picked') toast(`Take me there: ${(e.far / 1000).toFixed(1)} km`); else if (e.type === 'yours') { label(); toast('Nearly there. You park'); } else if (e.type === 'paid') { toast(`Fare: ₹${e.pay}${e.hits ? ', less for crashes' : ''}`); sound?.beep(880, 0.2, 0.05); } else if (e.type === 'ambulance') toast(world.auto ? 'Ambulance behind. Automatic makes way' : 'Ambulance! Move left, you may jump the signal'); else if (e.type === 'police') toast('Police are after you'); else if (e.type === 'escaped') toast('You lost the police'); else if (e.type === 'stopped') pulledOver(); else if (e.type === 'knocked') { toast('You were knocked down. Hospital: ₹100'); sound?.thud(0.8); } else if (e.type === 'close') toast('Close call'); else if (e.type === 'red') toast('Signal jumped');
  }
  if (world.arrived && $('start').hidden) { finish(); return false; }
  return true;
}
let before = 0, owed = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000); before = now;
  if (world.stopped) pad(world.input);
  if (!paused) { owed = Math.min(owed + dt * speedup, DT * 5); while (owed >= DT) { owed -= DT; if (!step()) { owed = 0; break; } } }
  if (!paused) draw(owed / DT, dt, now / 1000);
  hear(dt);
}

addEventListener('keydown', (e) => {
  if (e.target.matches('select')) return; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if ($('hud').hidden) return; if (k.startsWith('Arrow') || k === ' ') e.preventDefault(); if (e.repeat) return; keys.add(k);
  if (world.stopped) { if (k === '1') answer('fine'); if (k === '2') answer('bribe'); if (k === '3') answer('run'); return; }
  if (k === 'm') toggle(); if (k === 'e') walk(); if (k === 'c') view = (view + 1) % 4; if (k === 'v') showPlan = !showPlan; if (k === 'r' && !world.auto) backToRoad(); if (k === 'f' && world.auto) { speedup = speedup === 1 ? 3 : 1; label(); }
});
addEventListener('keyup', (e) => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key)); addEventListener('blur', () => keys.clear());
document.querySelectorAll('[data-k]').forEach((b) => { b.onpointerdown = (e) => { e.preventDefault(); keys.add(b.dataset.k); if (b.dataset.k === 'e') walk(); }; b.onpointerup = b.onpointercancel = b.onpointerleave = () => keys.delete(b.dataset.k); });
document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => ({ race: () => startRace(0), free, pick: openPick })[b.dataset.go](); });
const press = (id, f) => { $(id).onclick = (e) => { f(); e.currentTarget.blur(); }; };
press('mode', toggle); press('trip', openPick); press('cam', () => { view = (view + 1) % 4; }); press('see', () => { showPlan = !showPlan; }); press('fast', () => { speedup = speedup === 1 ? 3 : 1; label(); });
press('menu', () => { race = null; begin({}); show('start'); }); press('back', () => { begin({}); show('start'); }); press('leave', free); press('again', () => { seed = Math.floor(Math.random() * 1e6); if (race) startRace(0); else openPick(); });
press('fine', () => answer('fine')); press('bribe', () => answer('bribe')); press('run', () => answer('run'));
press('ride', () => { last = pick.trip; drive({ trip: last, auto: true }); }); press('self', () => { last = pick.trip; drive({ trip: last, auto: false }); });
$('area').onchange = async () => { $('go').hidden = true; $('load').textContent = `Building ${AREAS[$('area').value]}…`; await new Promise((r) => setTimeout(r, 60)); try { await loadArea($('area').value); setSky($('sky').value); $('load').textContent = `Ready: ${AREAS[$('area').value]}.`; } catch (e) { $('load').textContent = `This area could not load: ${e.message}`; paused = true; return; } $('go').hidden = false; };
$('sky').onchange = () => { setSky($('sky').value); $('sky').blur(); }; $('gfx').onchange = () => { high = $('gfx').value !== 'low'; shade.enabled = $('gfx').value === 'best'; sun.shadow.mapSize.setScalar(high ? 2048 : 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; resize(); };

const AREAS = { centre: 'MG Road, Cubbon Park and Vidhana Soudha', majestic: 'Majestic, Chickpet and KR Market', indiranagar: 'Indiranagar and Halasuru', koramangala: 'Koramangala and Ejipura', jayanagar: 'Jayanagar and Basavanagudi' };
let place = null, pictures = null, folder = 'photos';
/** Build one part of the city, and let go of the one before. */
async function loadArea(name) {
  const at = (p) => new URL(p, import.meta.url), data = await fetch(at(`../../../../game/maps/bengaluru-${name}.json`)).then((r) => { if (!r.ok) throw new Error(`map ${r.status}`); return r.json(); }); pictures ||= await loadPhotos(at('../../../../game/textures/'));
  const was = paused; paused = true; folder = name === 'centre' ? 'photos' : `photos/${name}`; photos = await fetch(at(`../../../../game/${folder}/photos.json`)).then((r) => (r.ok ? r.json() : [])).catch(() => []); shown = null; $('photo').hidden = true;
  if (place) { scene.remove(place); place.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { for (const k of ['map', 'normalMap', 'emissiveMap', 'roughnessMap']) m[k]?.dispose(); m.dispose(); } o.dispose?.(); }); }
  place = new THREE.Group(); scene.add(place); city = new City(data); race = null; pick = null; last = null;
  world = new World({ seed, city, rash: rash(), wet: !!light.wet }); world.near ||= world.agents; scenery = buildScenery(place, city, pictures); birds = new Birds(place, city); camera.userData.ready = false; paused = was;
}

try {
  await Promise.race([document.fonts.load('700 40px "Baloo 2"', 'शर्मा S'), new Promise((r) => setTimeout(r, 2500))]);
  if (AREAS[params.get('area')]) $('area').value = params.get('area');
  await loadArea($('area').value); crowd = new Crowd(scene, await loadPeople(scene, new URL('../../../../game/people/', import.meta.url))); car = await loadCar(new URL('../../../../game/car.json', import.meta.url)); scene.add(car.car); cockpit = buildCockpit($('map')); cockpit.group.visible = false; car.car.add(cockpit.group);
  resize(); setSky(params.get('sky') || 'evening'); show('start');
  $('load').textContent = 'No lane markings. Autos, scooters, cattle, potholes and drivers who follow no rules. Drive it yourself, then see if automatic does better.'; $('go').hidden = false;
  if (testing) window.game = { loadArea, look(from, to) { camera.position.set(from[0], from[2], -from[1]); camera.lookAt(to[0], to[2], -to[1]); scenery.plant(from[0], from[1]); composer.render(0.02); }, get world() { return world; }, step, draw, setSky, free, startRace, openPick, finish, renderer, set view(v) { view = v; }, show, shade, walk, set high(v) { high = v; resize(); }, keys }; else requestAnimationFrame(frame);
} catch (e) { $('load').textContent = `The game could not start: ${e.message}. It needs a browser with WebGL 2 and an internet connection.`; console.error(e); }
