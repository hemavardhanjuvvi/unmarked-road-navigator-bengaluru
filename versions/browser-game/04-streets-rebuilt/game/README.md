# Unmarked: the driving game

The real centre of Bengaluru as a 3D game for the browser: MG Road, Brigade Road, Cubbon Park, Vidhana Soudha and the streets around them, 52 km in all. Drive the Model Y by hand, or let the planner in `src/` drive it, through Indian traffic with no lane markings.

Run `python3 -m http.server 8000` (Windows: `py -m http.server 8000`) in the project folder and open <http://localhost:8000/game/>. It needs WebGL 2, and an internet connection to load three.js and a font.

- **You against automatic**: both drive the same trip, then a table compares them.
- **Automatic**: click a start and an end on the map.
- **Drive freely**: go anywhere; M switches between manual and automatic, E gets out to walk. Pick up taxi passengers for money. Drive badly and the police chase you: pay the fine, offer a bribe (it can go wrong) or run.

Keys: arrows or WASD, Space handbrake, H horn, M automatic, C camera, V what the car expects, R back to the road, F faster (automatic only).

## How it works

| File | What it does |
|---|---|
| `maps/bengaluru-centre.json` | Streets, building outlines, parks and metro line, made by `tools/fetch_map.py` and `tools/make_map.py` |
| `city.js` | Streets, routes, signals and building plots from that map |
| `street.js` | What stands along the streets: trees, poles, signs, speed breakers and the metro line, shared by the traffic and the picture |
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

Real: the streets and their names, building outlines, some building heights, parks, the metro line and the photos. Guessed: road widths where the map has none, most heights, all facades and shops, which junctions have signals, and all traffic. Vidhana Soudha, the High Court and the stadiums are our own simple versions. The police are fictional.

When an ambulance comes up from behind, traffic and automatic slow down, move to the left edge and go through a red signal rather than block it. That does not count as jumping the signal.

## How often automatic crashes

RESULTS

Reproduce with `node game/benchmark.js 40 1 80000 0 1` (trips, traffic, first seed, wet, list each crash). This is scripted traffic in a game. It says nothing about safety on a real road.

## Credits

- Map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors and [Overture Maps Foundation](https://overturemaps.org), with building data from Microsoft and Google (ODbL). `maps/bengaluru-centre.json` is a derived database under the same licence.
- People and animals: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT, © Microsoft Corporation), simplified and recoloured.
- Street photos: [Panoramax](https://panoramax.fr) contributors (CC BY-SA 4.0), resized and cropped. `photos/photos.json` names each photographer and photo; the sheets in `photos/` are under the same licence.
- [three.js](https://threejs.org) (MIT) and the Baloo 2 font (SIL Open Font License) load from the web.
- Road, paving, wall, bark, leaf, window, office-front and sky pictures: [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com), both CC0.
- Look checked against public videos of driving in Bengaluru. Nothing was copied from them.

The shapes of buildings, vehicles and trees, the shop signs and hoardings, and the sounds are made by the code here. Shop names are invented. Nothing is taken from any other game. Independent of Tesla.
