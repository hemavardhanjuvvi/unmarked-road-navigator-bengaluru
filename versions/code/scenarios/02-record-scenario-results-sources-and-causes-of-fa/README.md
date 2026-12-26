# Tough Indian road scenarios

Thirteen named, repeatable situations that are hard for the simulated car. They
change the world around the planner in `src/`, never the planner, and the
planner gets no hint that one is running.

```
node scenarios/run.js 40 5000 --out=scenarios/results     # everything, about 6 minutes on 4 cores
node scenarios/run.js 1 5004 --only=cattle-dash --verbose # replay one run
node --test scenarios/scenarios.test.js                   # checks the scenarios, not the car
```

## Results

40 random variations (seeds 5000 to 5039) of each scenario, target speed 36 km/h,
against the planner in commit `e7cba34`. Numbers are runs that ended in a collision.
"+n" means the car was hit while standing still or from behind, which is counted apart.

| Scenario | Foresight | Reactive | Brake-only | Avoidable by braking | Median speed at impact |
|---|---|---|---|---|---|
| `wrong-way-car` | 0 | 4 +3 | 0 | - | - |
| `overtaking-bus` | 0 +4 | 0 +2 | 0 | - | - |
| `blind-junction` | 30 | 20 | 1 | 29 of 30 | 28 km/h |
| `monsoon-sudden-stop` | 23 | 24 | 0 | 23 of 23 | 16 km/h |
| `flooded-potholes` | 40 (potholes) | 40 (potholes) | 0 (potholes) | - | - |
| `night-unlit-truck` | 0 | 0 | 0 | - | - |
| `night-pedestrian` | 11 | 9 | 0 | 11 of 11 | 26 km/h |
| `cattle-dash` | 29 | 14 | 0 | 29 of 29 | 26 km/h |
| `night-cattle-resting` | 0 | 0 +4 | 0 | - | - |
| `narrow-road-bus` | 0 +1 | 0 +1 | 0 | - | - |
| `person-behind-bus` | 29 +2 | 32 +1 | 4 | 25 of 29 | 26 km/h |
| `fog-slow-trolley` | 0 | 0 | 0 | - | - |
| `auto-cuts-in` | 26 +1 | 40 | 0 | 26 of 26 | 9 km/h |

- **Foresight** and **Reactive** are the two drivers in `src/`.
- **Brake-only** is a yardstick, not a driver. It is told which road user is the
  hazard and brakes as hard as the tyres allow once the danger is in view.
- **Avoidable by braking** counts foresight collisions where that yardstick, on the
  same seed, did not collide.

**The foresight planner is not better than the simple reactive one in these
scenarios.** It does better with the wrong-way car and the auto that cuts in, about the
same in rain, at night and behind the bus, and clearly worse with the running cow and at
the blind junction. Leaving potholes out,
it collided in 148 of 480 runs and the reactive one in 143. Braking alone would have
avoided 143 of the 148.

| Scenario | Foresight, no rain/dark/fog | Reactive, no rain/dark/fog | Foresight, 50 km/h target | Reactive, 50 km/h target |
|---|---|---|---|---|
| `wrong-way-car` | - | - | 0 | 7 |
| `overtaking-bus` | - | - | 0 +2 | 0 +2 |
| `blind-junction` | - | - | 29 | 21 +1 |
| `monsoon-sudden-stop` | 8 | 20 | 29 | 22 |
| `flooded-potholes` | 34 (potholes) | 34 (potholes) | 40 (potholes) | 40 (potholes) |
| `night-unlit-truck` | 0 | 0 | 1 | 5 |
| `night-pedestrian` | 8 +1 | 7 | 6 | 5 +1 |
| `cattle-dash` | - | - | 35 | 28 |
| `night-cattle-resting` | 0 | 0 +3 | 0 | 8 +3 |
| `narrow-road-bus` | - | - | 0 | 0 +2 |
| `person-behind-bus` | - | - | 25 +3 | 37 |
| `fog-slow-trolley` | 0 | 0 | 0 | 1 |
| `auto-cuts-in` | - | - | 39 | 40 |


"-" means the scenario has no rain, darkness or fog to remove. The car slows for bends,
so it often drives below the 50 km/h target.

### Why it fails (from replayed runs)

1. **Running cow.** The planner expects cattle to move at 0.7 m/s at most. For one
   crossing at 2.1 m/s it ends up believing "stay put" more and more. Replay
   `cattle-dash` 5001 (near miss) and 5004.
2. **Crossing vehicle.** Every vehicle guess fades out sideways motion within about a
   second, so a vehicle crossing the road is predicted to stop short. It is also never
   a "crossing" guess. Replay `blind-junction` 5001: it accelerates 4 m from the gap.
3. **Auto that cuts in.** The same fading hides the cut until late, and the car follows
   at 4 to 9 m. Replay `auto-cuts-in` 5000.
4. **Wet road.** The planner assumes it can brake at 7 m/s². In rain it gets 3.7.
   Collisions go from 8 to 23 of 40 when rain is added. Replay `monsoon-sudden-stop` 5001.
5. **Person beyond a bus.** The planner does imagine a hidden person, but with a 10%
   chance, and passes at about 26 km/h or more. Replay `person-behind-bus` 5001.
6. **Potholes.** It drives over them above 15 km/h in all 40 wet runs, and in 34 of 40
   dry ones where it could see them from 28 m.

It had no collision of its own at 36 km/h with the wrong-way car, the overtaking bus,
the unlit truck, resting cattle, the narrow road or fog.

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
- Each cause above was read from one to two replayed runs, not measured over all failures.
