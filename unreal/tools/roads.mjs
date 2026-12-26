// The roads of the Unreal game, in the order they are built. Start and end are points on the browser game's map of that area, in metres.
import fs from 'node:fs'; import { City, Route, nextStop } from '../../game/city.js'; import { World } from '../../game/world.js';
export const ROADS = [
  { id: 'MGRoad', area: 'centre', name: 'Mahatma Gandhi Road', from: [965, 72], to: [576, 165] },
  { id: 'BrigadeRoad', area: 'centre', name: 'Brigade Road', from: [970, 45], to: [789, -640] },
  { id: 'ChurchStreet', area: 'centre', name: 'Church Street', from: [920, -10], to: [289, 149] },
  { id: 'SaintMarksRoad', area: 'centre', name: "Saint Mark's Road", from: [285, 130], to: [137, -719] },
  { id: 'KasturbaRoad', area: 'centre', name: 'Kasturba Road', from: [-1050, -728], to: [-260, 13] },
  { id: 'AmbedkarVeedhi', area: 'centre', name: 'Dr B R Ambedkar Veedhi, past Vidhana Soudha', from: [-1100, 260], to: [-345, 965] },
  { id: 'CubbonRoad', area: 'centre', name: 'Cubbon Road', from: [390, 520], to: [1055, 302] },
  { id: 'KempegowdaRoad', area: 'majestic', name: 'Kempegowda Road', from: [770, 70], to: [-117, 433] },
  { id: 'AvenueRoad', area: 'majestic', name: 'Avenue Road', from: [488, 215], to: [331, -104] },
  { id: 'KRMarket', area: 'majestic', name: 'SJP Road, KR Market', from: [70, -676], to: [794, -747] },
  { id: 'HundredFeetRoad', area: 'indiranagar', name: '100 Feet Road, Indiranagar', from: [22, 840], to: [85, -472] },
  { id: 'CMHRoad', area: 'indiranagar', name: 'CMH Road, Indiranagar', from: [-210, 420], to: [-1084, 420] },
  { id: 'TwelfthMain', area: 'indiranagar', name: '12th Main Road, Indiranagar', from: [-305, -500], to: [484, -456] },
  { id: 'HosurRoad', area: 'koramangala', name: 'Hosur Road, Koramangala', from: [-1189, 266], to: [-745, -540] },
  { id: 'VemanaRoad', area: 'koramangala', name: 'Mahayogi Vemana Road, Koramangala', from: [-82, -704], to: [492, 261] },
  { id: 'EightyFeetRoad', area: 'koramangala', name: '80 Feet Road, Koramangala', from: [-1033, -11], to: [-321, 503] },
  { id: 'SarjapuraRoad', area: 'koramangala', name: 'Sarjapura Road, Koramangala', from: [-740, -540], to: [341, -954] },
  { id: 'RVRoad', area: 'jayanagar', name: 'Rashtriya Vidyalaya Road, Jayanagar', from: [-368, 446], to: [-356, -614] },
  { id: 'ThirtiethCross', area: 'jayanagar', name: '30th Cross Road, Jayanagar', from: [-733, -26], to: [395, -42] },
  { id: 'EleventhMain', area: 'jayanagar', name: '11th Main Road, Jayanagar', from: [280, 424], to: [262, -626] },
  { id: 'KanakapuraRoad', area: 'jayanagar', name: 'Kanakapura Road, Basavanagudi', from: [-880, 868], to: [-762, 66] },
  { id: 'SampigeRoad', area: 'malleshwaram', name: 'Sampige Road, Malleshwaram', from: [400, 476], to: [424, -623] },
  { id: 'MargosaRoad', area: 'malleshwaram', name: 'Margosa Road, Malleshwaram', from: [183, 532], to: [210, -540] },
  { id: 'FifteenthCross', area: 'malleshwaram', name: '15th Cross Road, Malleshwaram', from: [-484, 357], to: [679, 323] },
  { id: 'KuvempuRoad', area: 'malleshwaram', name: 'Mahakavi Kuvempu Road, Rajajinagar', from: [-1187, -394], to: [-254, -681] },
  { id: 'WhitefieldRoad', area: 'whitefield', name: 'Whitefield Road, ITPL', from: [-840, 319], to: [361, 152] },
  { id: 'HopeFarm', area: 'whitefield', name: 'Whitefield Road to Hope Farm', from: [361, 152], to: [1183, -144] },
  { id: 'ECCRoad', area: 'whitefield', name: 'Ecumenical Christian Center Road, Whitefield', from: [361, 152], to: [-14, -988] },
  { id: 'VivekanandaRoad', area: 'whitefield', name: 'Swamy Vivekananda Road, Whitefield', from: [251, -138], to: [1132, -367] },
];
const cities = new Map(), file = { centre: 'centre', majestic: 'majestic', indiranagar: 'indiranagar', koramangala: 'koramangala', jayanagar: 'jayanagar', malleshwaram: 'malleshwaram', whitefield: 'whitefield' };
/** The way along a road: its middle and both edges each 2.5 m, and the middle of the piece, which becomes 0,0 in Unreal. */
export function route(id) {
  const road = ROADS.find((r) => r.id === id); if (!road) throw new Error(`No road ${id}`);
  if (!cities.has(road.area)) cities.set(road.area, new City(JSON.parse(fs.readFileSync(new URL(`../../game/maps/bengaluru-${file[road.area]}.json`, import.meta.url)))));
  const city = cities.get(road.area), at = ([x, y]) => ({ x, y }), { st, s: at0, dir, goal } = World.prototype.tripBetween.call({ city }, at(road.from), at(road.to));
  const way = new Route(city, st, at0, dir, { exits: city.plan({ st, dir, J: nextStop(st, at0, dir).J }, goal), rng: { pick: (a) => a[0], chance: () => true } }); while (way.exits.length) way.extend();
  const end = way.length - 4, first = 0, left = [], right = [], middle = [];
  for (let s = first; s <= end; s += 2.5) { middle.push(way.pose(s, 0)); left.push(way.pose(s, way.halfWidth(s, 1))); right.push(way.pose(s, -way.halfWidth(s, -1))); }
  const mid = (k) => Math.round((Math.min(...middle.map((p) => p[k])) + Math.max(...middle.map((p) => p[k]))) / 2);
  return { ...road, way, city, middle, left, right, length: end - first, centre: [mid('x'), mid('y')], streets: [...new Set(middle.map((p) => city.nearest(p.x, p.y).st.name))] };
}
if (process.argv[1]?.endsWith('/roads.mjs')) for (const r of ROADS) { const q = route(r.id), a = q.middle[0], b = q.middle.at(-1); console.log(r.id, Math.round(q.length), [a.x, a.y, b.x, b.y].map(Math.round).join(), q.streets.join(' > ')); }
