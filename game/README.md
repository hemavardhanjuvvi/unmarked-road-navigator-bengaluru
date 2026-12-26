# Unmarked: the driving game

The real centre of Bengaluru as a 3D game for the browser: MG Road, Brigade Road, Cubbon Park and Vidhana Soudha (52 km of streets), a second area with Majestic, Chickpet and KR Market (53 km), a third with Indiranagar and Halasuru (92 km), a fourth with Koramangala and Ejipura (69 km), a fifth with Jayanagar and Basavanagudi (109 km, with the Green Line overhead), a sixth with Malleshwaram and Rajajinagar (118 km), and a seventh with Whitefield and ITPL (14 km, under the Purple Line). Choose the area on the start screen. Drive the Model Y by hand, or let the planner in `src/` drive it, through Indian traffic with no lane markings.

Run `python3 -m http.server 8000` (Windows: `py -m http.server 8000`) in the project folder and open <http://localhost:8000/game/>. It needs WebGL 2, and an internet connection to load three.js and a font.

- **You against automatic**: both drive the same trip, then a table compares them.
- **Automatic**: click a start and an end on the map.
- **Drive freely**: go anywhere; M switches between manual and automatic, E gets out to walk. Pick up taxi passengers for money. Drive badly and the police chase you: pay the fine, offer a bribe (it can go wrong) or run.

Keys: arrows or WASD, Space handbrake, H horn, M automatic, C camera, V what the car expects, R back to the road, F faster (automatic only).

## How it works

| File | What it does |
|---|---|
| `maps/` | One file for each area: `centre` (MG Road, Cubbon Park) `majestic` (Majestic, Chickpet, KR Market), `indiranagar` (Indiranagar, Halasuru) `koramangala` (Koramangala, Ejipura) `jayanagar` (Jayanagar, Basavanagudi), `malleshwaram` (Malleshwaram, Rajajinagar) and `whitefield` (Whitefield, ITPL). Made by `tools/fetch_map.py` and `tools/make_map.py`; areas are listed in `tools/areas.py` |
| `city.js` | Streets, routes, signals and building plots from that map |
| `street.js` | What stands along the streets: trees, poles, signs, speed breakers and the metro line, shared by the traffic and the picture |
| `landmarks.js` | KR Market, Town Hall, Jamia Masjid, the railway station, bus stand and flyover, in simple shapes of our own |
| `metro.js` | The metro viaduct, MG Road station and trains |
| `world.js` | Traffic, both ways of driving, crashes and scores. No drawing, so it also runs in Node |
| `models.js`, `scenery.js`, `birds.js` | Vehicles, stalls, streets, buildings, trees and birds, made in code |
| `people.js`, `people/` | People, cattle and dogs that walk, packed by `tools/pack_people.mjs` and `tools/recolour_people.py` |
| `textures/` | Photographed road, wall, bark, leaf and sky pictures, prepared by `tools/make_textures.py` |
| `photos/` | Real street photos shown as you pass, collected by `tools/fetch_photos.py` |
| `film.js` | Lens, blur at speed and colour, and the inside of the car |
| `main.js`, `index.html` | Screen, sound, controls and comparison |
| `car.json` | Light mesh of the car in `cad/`, made by `tools/make_car.py` |

Automatic uses the perception, prediction and planner from `src/`, unchanged except for making way for ambulances, in "many futures" mode, with the car's size set to the Model Y model. The game adds a route layer on top: which way to turn, when to hold at a signal, and when to give way before a right turn. Automatic is told the state of the signals; it does not recognise them from pictures.

Both drivers get the same start, end, parked vehicles, cattle and potholes. Moving traffic starts the same and then reacts to the car, so the two drives are not identical. Automatic keeps to about 36 km/h (29 in the monsoon); by hand the car can go faster.

## What is real

Real: the streets and their names, building outlines, some building heights, parks, the metro line, the flyover, the railway and the photos. The metro is underground in the second area, so it is not shown there, and only 6 open street photos were found. None that we can use were found in Indiranagar. Its stations stand at their real places, but trains stop only at Indiranagar. Guessed: road widths where the map has none, most heights, all facades and shops, which junctions have signals, and all traffic. Vidhana Soudha, the High Court, the stadiums, KR Market, Town Hall, the mosque, the railway station and the bus stand are our own simple versions. The police are fictional.

When an ambulance comes up from behind, traffic and automatic slow down, move to the left edge and go through a red signal rather than block it. That does not count as jumping the signal.

## How often automatic crashes

Seeds never used while building it, rash traffic, 7 minutes allowed for each trip:

| | Trips | Arrived in time | Trips with a crash by our car | Crashes | Hit by others | Distance |
|---|---|---|---|---|---|---|
| MG Road area, dry | 30 | 25 | 1 | 1 (a motorbike, at 10 km/h) | 6 | 21.1 km |
| MG Road area, monsoon | 20 | 18 | 0 | 0 | 3 | 13.9 km |
| Majestic area, dry | 24 | 20 | 1 | 1 (a motorbike) | 11 | 17.5 km |
| Majestic area, monsoon | 12 | 10 | 0 | 0 | 2 | 9.0 km |
| Indiranagar area, dry | 24 | 17 | 0 | 0 | 11 | 15.1 km |
| Indiranagar area, monsoon | 12 | 11 | 0 | 0 | 7 | 8.0 km |
| Koramangala area, dry | 24 | 15 | 1 | 2 | 9 | 19.0 km |
| Jayanagar area, dry (from seed 260000) | 12 | 6 | 2 | 6 (5 of them in one trip, stuck against a bus) | 13 | 7.6 km |
| Malleshwaram area, dry (from seed 270000) | 12 | 11 | 0 | 0 | 5 | 7.9 km |
| Whitefield area, dry (from seed 280000) | 12 | 6 | 0 | 0 | 5 | 8.3 km |

An earlier version crashed twice in 36 other Indiranagar trips, both times into a cow turning round beside the car. People and cattle no longer walk or turn into a car that is standing or creeping; the Indiranagar rows are from after that change, the other rows from before it. After it, 8 trips in the MG Road area gave 1 crash and 6 arrivals, and 8 in the Majestic area 0 and 6.

The MG Road rows were measured before the second area was added. A later run there with the new code (24 dry trips from seed 160000) had 21 arrivals, 0 crash(es) by our car and 8 touches by others.

So it can still crash. It averages 9 km/h with the stops, and most late trips were stuck in a jam. If our car had stood still for over a second when touched, that counts as hit by others. An earlier version, on other trips and without that rule, crashed on 9 of 40 dry trips, mostly bumps at walking pace. It now checks for things it nearly touches at low speed.

The first 12 Koramangala trips (from seed 240000, with the crash) had more crowded places on the map than the last 12 (from seed 250000).

Reproduce with `node game/benchmark.js 30 1 140000 0 1` and `20 1 150000 1 1` (trips, traffic, first seed, wet, list each crash). For the second area use `24 1 160000 0 1 1 majestic` and `12 1 170000 1 1 1 majestic`. This is scripted traffic in a game. It says nothing about safety on a real road.

## Credits

- Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors and [Overture Maps Foundation](https://overturemaps.org), with building data from Microsoft and Google (ODbL). The files in `maps/` are derived databases under the same licence.
- People and animals: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT, © Microsoft Corporation), simplified and recoloured.
- Street photos: [Panoramax](https://panoramax.fr) contributors (CC BY-SA 4.0), resized and cropped. `photos/photos.json` names each photographer and photo; the sheets in `photos/` are under the same licence.
- [three.js](https://threejs.org) (MIT) and the Baloo 2 font (SIL Open Font License) load from the web.
- Road, paving, wall, bark, leaf, window, office-front and sky pictures: [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com), both CC0.
- Look checked against public videos of driving in Bengaluru. Nothing was copied from them.

The shapes of buildings, vehicles and trees, the shop signs and hoardings, and the sounds are made by the code here. Shop names are invented. Nothing is taken from any other game. work, not made or approved by Tesla.
