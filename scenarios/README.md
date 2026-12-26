# Tough Indian road scenarios

Thirteen named, repeatable situations that are hard for the simulated car. They
change the world around the planner in `src/`, never the planner, and the
planner gets no hint that one is running.

```
node scenarios/run.js 40 8000 --sets=normal,fast --out=scenarios/results/after  # about 5 minutes on 4 cores
node scenarios/table.js                                   # the tables below
node scenarios/run.js 1 8001 --only=cattle-dash --verbose # replay one run
node --test scenarios/scenarios.test.js                   # checks the scenarios, not the car
```

## Results

The first run of these scenarios (seeds 5000 to 5039) found the causes listed below, and
the planner was then changed. This compares the car before (`src/` at `e7cba34`) and after
(`a6ed27f`) on 40 **new** seeds, 8000 to 8039, which were not used while changing it.
Numbers are runs out of 40 that ended in a collision.

**Target speed 36 km/h**

| Scenario | Foresight before | Foresight after | Reactive before | Reactive after | Brake-only after |
|---|---|---|---|---|---|
| `wrong-way-car` | 0 | 0 | 4 | 0 | 0 |
| `overtaking-bus` | 3 | 0 | 2 | 1 | 0 |
| `blind-junction` | 27 | 12 | 17 | 12 | 2 |
| `monsoon-sudden-stop` | 23 | 3 | 22 | 2 | 0 |
| `night-unlit-truck` | 0 | 0 | 0 | 0 | 0 |
| `night-pedestrian` | 10 | 2 | 7 | 3 | 0 |
| `cattle-dash` | 24 | 12 | 13 | 13 | 0 |
| `night-cattle-resting` | 0 | 0 | 2 | 0 | 0 |
| `narrow-road-bus` | 0 | 0 | 0 | 0 | 0 |
| `person-behind-bus` | 30 | 9 | 30 | 21 | 0 |
| `fog-slow-trolley` | 0 | 0 | 0 | 0 | 0 |
| `auto-cuts-in` | 27 | 1 | 40 | 6 | 0 |
| **All, out of 480** | **144** | **39** | **137** | **58** | **2** |
| `flooded-potholes`, potholes hit | 40 | 40 | 40 | 40 | 0 |

**Target speed 50 km/h**

| Scenario | Foresight before | Foresight after | Reactive before | Reactive after | Brake-only after |
|---|---|---|---|---|---|
| `wrong-way-car` | 3 | 1 | 8 | 1 | 0 |
| `overtaking-bus` | 3 | 1 | 1 | 3 | 0 |
| `blind-junction` | 28 | 14 | 21 | 18 | 2 |
| `monsoon-sudden-stop` | 29 | 5 | 22 | 3 | 1 |
| `night-unlit-truck` | 0 | 0 | 2 | 2 | 0 |
| `night-pedestrian` | 5 | 1 | 4 | 0 | 0 |
| `cattle-dash` | 31 | 18 | 21 | 17 | 0 |
| `night-cattle-resting` | 1 | 0 | 4 | 0 | 0 |
| `narrow-road-bus` | 0 | 0 | 1 | 0 | 0 |
| `person-behind-bus` | 26 | 2 | 39 | 27 | 5 |
| `fog-slow-trolley` | 0 | 0 | 1 | 0 | 0 |
| `auto-cuts-in` | 39 | 30 | 40 | 34 | 0 |
| **All, out of 480** | **165** | **72** | **164** | **105** | **8** |
| `flooded-potholes`, potholes hit | 40 | 40 | 40 | 40 | 0 |

- **Foresight** and **Reactive** are the two drivers in `src/`: many guesses about each road
  user, or one. The changes improved both, because they share most of the code.
- **Brake-only** is a yardstick, not a driver. It is told which road user is the
  hazard and brakes as hard as the tyres allow once the danger is in view.

What this shows:

- Foresight collisions fell from 144 to 39 of 480 at 36 km/h, and from 165 to 72 at 50 km/h.
- Before the changes, foresight was no safer than reactive. It now is: 39 against 58, and 72
  against 105. On the same seeds at 36 km/h, only foresight collided 8 times and only reactive
  27 times (sign test, p = 0.002).
- **That lead comes mostly from one scenario**, `person-behind-bus`, where imagining a hidden
  person makes the car slow down. Without it the drivers are close: 30 against 37 of 440, and
  70 against 78.
- Nearly all remaining foresight collisions were avoidable: the yardstick stopped in time on
  the same seed in 37 of 39, and 71 of 72.
- On the first seeds the result is similar: 155 to 35 for foresight, 152 to 58 for reactive.

### Still open

1. **`auto-cuts-in` at 50 km/h**: 30 of 40, down from 39.
2. **`blind-junction` and `cattle-dash`**: 12 of 40 each at 36 km/h, 14 and 18 at 50 km/h. Foresight
   has no clear advantage over reactive in either.
3. **`flooded-potholes`**: still hits one above 15 km/h in every run.
4. **Wet road**: the planner is still not told about grip. Longer following gaps cut the
   collisions from 23 to 3, but it still plans to brake harder than wet tyres allow.

"No collision" is not always a pass. In some runs the car stops and waits behind the hazard
until time runs out, for instance in all 40 `night-cattle-resting` runs, where the cattle
never move, and in 24 of 40 `auto-cuts-in` runs.

### What the first run found

Each cause was read from one or two replayed runs of the old version.

1. **Running cow.** The planner expected cattle to move at 0.7 m/s at most, so it
   believed "stay put" more and more about one crossing at 2.1 m/s.
2. **Crossing vehicle.** Every vehicle guess faded out sideways motion within about a second,
   so a vehicle crossing the road was predicted to stop short.
3. **Auto that cuts in.** The same fading hid the cut until late, and the car followed at 4 to 9 m.
4. **Wet road.** The planner assumed it could brake at 7 m/s². In rain it gets 3.7.
5. **Person beyond a bus.** It gave a hidden person a 10% chance and passed without slowing.
6. **Potholes.** Avoiding them was worth too little to it.

## Why these scenarios

Deaths are for 2023, from [Road Accidents in India 2023](https://morth.gov.in/backend/documents/uploaded/Road-Accident-in-India-2023-Publications.pdf) (Ministry of Road
Transport and Highways) unless noted. They show that the situation matters. They do not
say how often our exact version of it happens.

| Scenario | Evidence |
|---|---|
| `wrong-way-car` | Driving on the wrong side: 9,432 deaths (table 3.1) |
| `overtaking-bus`, `narrow-road-bus` | Head-on collisions: 28,898 deaths (table 1.5). 5.5 m is the Indian Roads Congress intermediate carriageway ([NPTEL](https://archive.nptel.ac.in/content/storage2/courses/105101087/12-Ltexhtml/p6/p.html)) |
| `blind-junction` | Uncontrolled junctions: 25,471 deaths (table 3.7) |
| `monsoon-sudden-stop` | Rain: 13,734 deaths (table 3.8). Hit from back: 36,804 (table 1.5) |
| `flooded-potholes` | Potholes: 2,161 deaths (table 3.5) |
| `night-unlit-truck` | Hitting a parked vehicle: 5,636 deaths (table 1.5) |
| `night-pedestrian`, `person-behind-bus` | Pedestrians: 20.4% of deaths ([Vikaspedia summary](https://en.vikaspedia.in/viewcontent/news/road-accidents-in-india?lgn=en)). 6 to 9 pm had the most accidents in 2022 ([Business Standard](https://business-standard.com/india-news/in-2022-most-accidents-reported-from-6pm-9pm-20-of-total-mishaps-morth-123110200742_1.html)) |
| `cattle-dash`, `night-cattle-resting` | Over 900 deaths from stray cattle in Haryana in five years ([ThePrint](https://theprint.in/india/over-900-deaths-in-accidents-caused-by-stray-cattle-in-haryana-in-5-years/1076883/), headline only, we could not open the article) |
| `fog-slow-trolley` | Fog: 14,617 deaths (table 3.8) |
| `auto-cuts-in` | Our own choice, no figure found |

### Settings and what they rest on

- **Wet grip 0.38.** The Indian Roads Congress uses 0.35 to 0.40 for stopping distance
  ([NPTEL](https://archive.nptel.ac.in/content/storage2/courses/105101087/13-Ltexhtml/p3/p.html)).
  That is a cautious design value, so many wet roads grip better.
- **Unlit people, cattle and trucks seen from 25 m at night.** Olson and Sivak (1983) found
  drivers respond to dark clothing at 44 m on the near side and 23 m on the far side
  ([AAFS summary](https://www.aafs.org/sites/default/files/media/documents/AAFS-2004-C60.pdf)).
  Results vary widely: a [US road study](https://www.fhwa.dot.gov/publications/research/safety/humanfac/04134/04134.pdf)
  found about 120 m. Ours is at the hard end, and human eyes are not cameras.
- **Fog 20 m.** Inside the India Meteorological Department's "very dense" class, under 50 m
  ([press release](https://internal.imd.gov.in/press_release/20250106_pr_3530.pdf)).
- **Our assumptions, no source:** rain visibility of 40 m, speeds and timing of all road users
  (cow 2 to 3 m/s), dry grip 0.75, and that wrong-way and crossing drivers barely react.

## Limits

- The runs show how this simulated planner behaves. They say nothing about a real car, or
  about how likely a crash is in India.
- Crossers are timed to meet the car, so collision rates are high by design. Compare
  drivers with each other, not with real roads.
- The scenario ranges were committed before the recorded run and not tuned to the results.
  One fix came after it: the simulator was silently deleting the overtaking bus, and
  sometimes the oncoming car in `night-unlit-truck`, for starting too far away. Those two
  scenarios were corrected and rerun. A test now guards against it.
- Rain limits braking only. Sideways grip, headlight glare and wet-camera noise are not modelled.
- There are no side roads in the simulator, so the car cannot know a junction is there. The
  building hides a crosser for only part of the approach.
- After stopping, the scripted overtaking bus does not back off, so those runs end in a
  standoff, and it can creep into the standing car.
- Results are for one simulated car on 40 seeds per scenario. Small differences between two
  cells are noise.
- The counting rule changed after the first run. "Struck by others" now needs the other road
  user to be moving into a standing car, or catching it up from behind. The first published
  totals (148 foresight, 143 reactive) become 155 and 152 under it. Both versions above use the
  new rule. Being struck is not in the tables: it happened to foresight 2 and 1 times before and
  0 and 2 times after.
- `results/first-seeds-before` and `-after` hold the runs on seeds 5000 to 5039.
