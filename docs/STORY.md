# The story: from an empty folder to a playable Bengaluru

*By Hemavardhan ([@hemavardhanjuvvi](https://github.com/hemavardhanjuvvi)), December 2026. Results are linked to the folder that measured them, including the ones that went badly.*

## Why

The goal is automatic cars that can drive on real roads, and first of all on Indian ones. Most published self-driving work leans on lane markings, detailed maps, or both. Many Indian roads have neither, and where there are markings, traffic often ignores them.

An experienced driver there does not follow lines. They look for free space and anticipate: that auto will swing out, that cow may turn, someone may step out from behind the bus. The model for this was the Guild Navigators in *Dune*, who steer by seeing possible futures.

So the question was: **can a car drive without lanes by weighing several possible futures of everyone around it?**

## The path at a glance

| Step | What was built | What it taught |
|---|---|---|
| 1 | [A simulation](../README.md#run-it) of an unmarked road | Weighing many futures cuts close calls, at some cost in speed |
| 2 | [A car in SolidWorks](../cad/README.md) | Where eight cameras can and cannot see |
| 3 | [Tough scenarios](../scenarios/README.md) | Ordinary roads are too easy to show what breaks |
| 4 | [A trained predictor](../model/README.md) | Learning from real traffic does not carry over to a new road |
| 5 | [Seeing the road in photos](../vision/README.md) | Autos need a detector trained on Indian roads |
| 6 | [Everything joined on real video](../connect/README.md) | The hard parts are road edges, turns and posters |
| 7 | [A 3D game of Bengaluru](../game/README.md) | The same planner copes with real street layouts, slowly |
| 8 | [The Unreal game](../unreal/) | It runs in a browser, on 29 roads |

Early versions of steps 1, 2, 7 and 8 are kept in [versions/](../versions/README.md).

## 1. A car that guesses

![The simulation](images/demo.png)

The first version was a browser simulation with an unmarked road, autos, bikes, trucks, cattle, people and potholes. The car gets noisy positions, as cameras would give. For each road user it holds several guesses with probabilities, updates them as it watches, and plans one shared first move that suits them all.

The ideas came from four papers: smooth sampled paths ([Werling 2010](https://doi.org/10.1109/ROBOT.2010.5509799)), one short action shared by many futures ([LookOut](https://arxiv.org/abs/2101.06547)), beliefs about intentions as weights in the plan ([RACP](https://arxiv.org/abs/2402.17387)), and the traffic model that moves the others ([Treiber 2000](https://arxiv.org/abs/cond-mat/0002177)).

It was always compared with a driver that expects everyone to carry on as they are. On 200 roads the car with many futures had 6 close calls against 18, at 12.8 km/h against 15.1. Actual hits were too rare to say which is safer.

Early faults, since fixed: hitting cows, and standoffs where nobody moved. The [first version](../versions/1-first-simulation/) still shows them.

## 2. A car to carry the cameras

![The first car](../versions/2-first-car/images/hero_front.png)

The first model was an [original electric SUV](../versions/2-first-car/README.md) with nine cameras. It was then replaced with a [Tesla Model Y](../cad/README.md), modelled from the published dimensions with cameras at the places the owner's manual lists.

A script writes the STEP file and a SolidWorks macro from one list of sizes. In SolidWorks 2026 the macro built all 56 features and 45 bodies without errors in 159 seconds.

The useful finding was about blind spots. At least one camera sees 94% of the ground points within 3 m of the car, but only 74% within 1 m of its sides, which is where scooters and children are.

## 3. Trying to break it

[Thirteen situations](../scenarios/README.md) were written to make the car fail: a wrong-way driver, a blind junction, monsoon rain, a cow bolting across, a person hidden by a bus. The first run failed often, and the causes were fixed. On 40 new seeds per case, collisions out of 480 runs:

| Target speed | Many futures, before | After | One future, before | After |
|---|---|---|---|---|
| 36 km/h | 144 | 39 | 137 | 58 |
| 50 km/h | 165 | 72 | 164 | 105 |

Most of the lead of many futures comes from one case, the person behind the bus. Later work cut the potholes hit at speed on 100 ordinary roads from 19 to 3. Vehicles from blind side roads, autos cutting in, and wet roads remain unsolved.

## 4. Learning from real traffic

A [small network](../model/README.md) was trained on recordings from Athens, then Surat, then Chennai, to predict the next 4.5 seconds.

- It beat constant speed in all three places. In Chennai the average error was 2.43 m against 3.49 m.
- It did **not** beat a simple linear regression in India.
- On any road left out of training it did **worse** than assuming constant speed.

That is the most important negative result here. A predictor needs recordings from many roads, and openly licensed Indian recordings in metres are scarce. The hand-written guesses stayed the default. The Chennai recording states no licence, so the published network is the one trained on Athens and Surat.

## 5. Seeing the road

The [photo tool](../vision/README.md) joins two existing networks: one finds ground a car could use, the other boxes road users.

- It judged 91% of 388 test spots correctly. A model trained on German streets scored 93%, no real difference at that size.
- It boxed 28 of 30 autos but named only 13 correctly.

A detector was then trained on 6,317 photos from the India Driving Dataset. It named all 30 autos, but found fewer people (73% against 85%). So the joined system uses it for autos only. On the dataset's own harder photos it still misses about half of the autos. The dataset states no licence for sharing trained models, so the weights are not published.

## 6. Joining it up on real Bengaluru video

![Real video](images/road.webp)

[This step](../connect/README.md) runs the chain on dashcam clips from the [Bengaluru Driving Dataset](https://huggingface.co/datasets/AdityaNG/BengaluruDrivingDatasetRaw): see, place on a map in metres, predict, plan. Each fix was scored on clips nobody had looked at before.

- **The camera data was wrong.** The published focal length had to be multiplied by 1.3. The phone's motion sensor and GPS both confirmed it.
- **First fresh test:** the planned path overlapped a real road user in 0.3% of moments, but ended 1.9 m from the way the driver went after 3 seconds.
- **Dirt strips taken for road:** wrong edges fell from 23% to 16% of moments.
- **Turns:** given an instruction such as "turn right in 15 m", plans close to the driver's own way rose from 7% to 28% on the last fresh set.
- **Posters:** faces on posters counted as people. The first filter also removed 5 real people, so it was made careful. Now most posters still count as people, on purpose.
- **What did not work:** the planner brakes too hard in some turns. A fix improved the guesses about others, but hard braking on fresh clips stayed the same (37.7% before, 38.2% after). It was left out and is [kept as a patch](../versions/5-braking-experiment.patch).

## 7. Driving Bengaluru in a browser

The planner then got a real city. The [browser game](../game/README.md) builds streets from OpenStreetMap, with rash traffic, cattle, dogs, ambulances, the metro, uneven speed breakers, and police who can be paid a fine or a bribe. You can drive, let the car drive, or race it on the same trip.

It started with [MG Road and Cubbon Park](../versions/3-first-3d-game/game/README.md) and grew to seven areas: Majestic and KR Market, Indiranagar, Koramangala, Jayanagar, Malleshwaram and Whitefield. [Play it](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/game/), or [any earlier version](../versions/README.md).

An early version crashed on 9 of 40 dry trips. After the fixes, on fresh trips in the first three areas:

| Area | Trips | Arrived within 7 minutes | Trips with a crash by our car |
|---|---|---|---|
| MG Road | 50 | 43 | 1 |
| Majestic | 36 | 30 | 1 |
| Indiranagar | 36 | 28 | 0 |

The newer areas are harder: in Jayanagar only 6 of 12 trips arrived, and 2 had crashes. The car is careful and slow, about 9 km/h with stops.

## 8. The Unreal game

| First version | Final version |
|---|---|
| ![First](../versions/4-first-unreal/game1.jpg) | ![Final](images/game.jpg) |

The browser game drove well but looked plain, so the city was rebuilt in [Unreal Engine 5.9](../unreal/). The driver was rewritten in C++ and checked against the JavaScript one on 2,400 recorded decisions: they matched.

The [first version](../versions/4-first-unreal/) used shapes made in code. The look changed when it moved to openly licensed models of vehicles and buildings, placed on real plots from the map. All are credited in [MODELS.md](../unreal/MODELS.md).

Getting it into a browser was its own project:

- Browser export is experimental in this version of Unreal, and rules out its newest lighting and geometry features.
- The first package was 289 MB at 24 to 28 frames per second. One file for each road brought the first download to about 106 MB, at 32 to 45 frames per second on built-in graphics.
- Shadows from repeated copies of an object hung the graphics chip in Chrome. Placing houses and stalls one by one fixed it.

All 29 roads were driven to the end by the automatic driver. The last 12 took 20 drives, with 3 light touches.

**Play it:** [Part 1](https://hemavardhan.itch.io/grand-traffic-auto-bengaluru) · [Part 2](https://hemavardhan.itch.io/grand-traffic-auto-bengaluru-south-east)

## What we learned

1. **Anticipation helps, and it costs speed.** The careful car is slower and brakes hard more often.
2. **Fresh tests matter.** Several fixes looked good on the clips they were built on and shrank or vanished on new ones.
3. **Hard cases show more than long drives.** Ordinary simulated roads hardly ever produced a hit.
4. **Data is the bottleneck.** Learned prediction needs many Indian roads, with clear licences.
5. **Simple baselines are strong.** Constant speed and linear regression were hard to beat.

## What is still missing for a real car

This is simulation and recorded video. A real car would also need live perception, wet-road handling, people and cattle in the training data, a planner that does not brake needlessly, and safety engineering that this project does not attempt. [CONTRIBUTING.md](../CONTRIBUTING.md) lists good places to start.

## Research and sources

- **Reading list**, with what was taken from each: [sources.md](sources.md). The [report](../report/report.pdf) has the full list of references and compares the approach with Tesla's public descriptions.
- **Traffic recordings:** [Chennai](https://toledo.net.technion.ac.il/?p=387), [Surat](https://doi.org/10.17632/7skffnwgtb.1), [Athens, pNEUMA](https://open-traffic.epfl.ch). Details in [model/](../model/README.md).
- **Photos and video:** [Open Images V7](https://storage.googleapis.com/openimages/web/index.html), [India Driving Dataset](https://insaan.iiit.ac.in/datasets/), [Bengaluru Driving Dataset](https://huggingface.co/datasets/AdityaNG/BengaluruDrivingDatasetRaw).
- **Networks:** [Grounding DINO](https://github.com/IDEA-Research/GroundingDINO), [DeepLab](https://github.com/tensorflow/models/tree/master/research/deeplab), [YOLOX](https://github.com/Megvii-BaseDetection/YOLOX), RF-DETR.
- **City:** [OpenStreetMap](https://www.openstreetmap.org/copyright), [Overture Maps](https://overturemaps.org), [Panoramax](https://panoramax.fr) street photos.
- **Game art:** [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), [Poly Haven](https://polyhaven.com), [ambientCG](https://ambientcg.com), and the Sketchfab authors in [MODELS.md](../unreal/MODELS.md).
- **Unreal in a browser:** [Epic's guide](https://dev.epicgames.com/documentation/en-us/unreal-engine/packaging-your-project-for-webassembly).
