# Seeing, expecting and planning on real road video

This joins the three parts of the project. It takes ordinary dashcam video from Bengaluru, finds the road
and the road users, places them on a map in metres, predicts what they will do and draws the path the
planner would take. No lane markings are used.

**It works on recorded video only. It must not be used to drive a real vehicle: it makes the mistakes listed below.**

![Busy street](examples/busy_street.jpg)

Green: planned path. Orange: road edges. White: where others may go. Right: the same moment from above.

## Videos

Faces and vehicles were blurred by a program before upload, so some road signs and posters are blurred too.

| Video | What it shows |
|---|---|
| [First complete system](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/connected_demo.mp4) | Seeing, predicting and planning joined up, 100 seconds |
| [With the trained detector](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/connected_demo_trained.mp4) | The same clips, with autos found by the detector trained on Indian roads |
| [Better road edges](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/road_edge_fix.mp4) | After the fix for dirt strips taken for road, 60 seconds |
| [Turning](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/turning_demo.mp4) | Following a route through junctions, 60 seconds |

The files are in [`videos/`](videos/).

## Steps

| Step | File | What it does |
|---|---|---|
| 0 | `fetch.py` | Cuts the clips in `clips.json` out of the online dataset |
| 1 | `watch.py` | Finds road users and ground, with the models in `vision/` |
| 2 | `move.py` | Measures the camera's place in the car, and how the car turned and nodded |
| 3 | `track.py` | Puts everything on a flat map in metres and follows each road user |
| | `route.py` | Used by step 3: when to turn, and the way through the turn |
| 4 | `drive.mjs` | Predicts with `src/predict.js` and `model/learned.js`, plans with `src/planner.js` |
| 5 | `draw.py` | Makes the video |
| 6 | `measure.py` | Checks the results |

```
pip install -r ../vision/requirements.txt && pip install -r requirements.txt
python fetch.py t3 && python watch.py t3 && python move.py t3 && python track.py t3 && node drive.mjs t3 && python draw.py t3
```

Finding road users takes about 10 minutes for a 20 s clip on a 4-core computer without a graphics card.
To add the detector trained on Indian roads: `pip install -r ../vision/requirements-trained.txt`, then
`python watch.py t3 --trained weights.pth` and steps 3 to 6 again. That takes about 20 seconds per clip. The weights are
not in this repository.

## From picture to metres

- **Assumption:** the road is flat near the car, and the car moves along it. Slopes, humps and dips break this.
- **Direction of travel** comes from how the street streams past while driving straight.
- **Camera height** is the height at which the road's texture slides by at the speed the phone's GPS reports.
  The eight recordings give 1.00 to 1.15 m. The search is pulled gently towards 1.08 m, which decides it at night.
- **Lens:** the focal length published with the dataset does not fit the videos and is multiplied by 1.3. With the
  published value a street corner measures 112 degrees; the phone's motion sensor says 86 and its GPS 84. With 1.3 it is 85.
- **Distance of a road user** combines where its box touches the road with how tall it looks for its kind.
- **The car's own speed** is the phone's GPS speed, standing in for a speedometer.

## Results

Two clips (s) were used to build this. Six unseen clips (t) were then measured, the worst failures were fixed,
and four fresh clips (f) were measured once after that. **The fresh column is the fair one.** Each clip is 20 s;
three of the ten t and f clips are at night. There are no hand labels, so missed and wrongly named road users are not counted.

| | t, first try | t, after fixes | f, fresh |
|---|---|---|---|
| Error in distance of road points, 8 to 12 m away | 12% | 9% | 31% |
| 12 to 20 m | 22% | 12% | 15% |
| 20 to 30 m | 29% | 28% | 17% |
| Planned path overlaps where someone really was, within 3 s | 0.6% | 0.6% | 0.3% |
| Sideways gap to the path the human driver took, after 3 s | 0.7 m | 0.6 m | 1.9 m |
| Moments with hard braking planned | 31% | 34% | 20% |

Distances are checked against points followed over 0.8 s of driving, using GPS speed. Errors are middle values.

**Prediction.** Middle error in metres for moving vehicles. "Truth" is where this system itself saw them later,
so tracking errors are included.

| | t, 1.5 s | t, 3 s | f, 1.5 s | f, 3 s |
|---|---|---|---|---|
| Keeps its speed and direction | 2.4 | 4.3 | 2.1 | 3.8 |
| Hand-written rules, likeliest guess | 2.5 | 4.4 | 2.4 | 4.4 |
| Trained network, likeliest guess | 2.4 | 5.1 | 3.0 | 4.7 |
| Trained network, best of its 5 guesses | 0.9 | 1.8 | 1.3 | 1.9 |

The simplest method is as good as or better than both others at the single likeliest guess. The 95% ranges overlap, so
no order is proven. The trained network's five guesses do cover what happens, but it does not know which one to pick
(a best-of-five score is always flattered). The hand-written rules stay the default. Full numbers with ranges are in `results_*.json`.

### With the trained detector added

The results above use the first detector alone. The detector trained on the India Driving Dataset is now used for autos,
and the first one for everything else, because it finds more people and cars (see `vision/README.md`).

Every box that either detector called an auto was judged by eye, in one picture every 2 s of all twelve clips
(74 boxes, 5 of them unclear). It was one reader, who could see which detector had made each box.

| | First detector | Trained detector |
|---|---|---|
| Autos found, of the 50 that either one found | 29 | 47 |
| Boxes called auto that were something else | 19 | 0 |

Most of the 19 were handcarts. A box that only the first detector calls an auto is now treated as a cart. That rule was
chosen after seeing these clips, so the f clips are no longer fresh for the numbers below.

| f clips | First detector | With trained detector |
|---|---|---|
| Prediction error, constant speed, 1.5 s and 3 s | 2.1 m, 3.8 m | 1.5 m, 2.7 m |
| Prediction error, hand-written rules | 2.4 m, 4.4 m | 1.8 m, 3.1 m |
| Prediction error, trained network | 3.0 m, 4.7 m | 2.4 m, 4.6 m |
| Sideways gap to the human driver | 1.9 m | 1.6 m |
| Planned path overlaps where someone really was | 1 of 340 | 3 of 340 |
| Moments with hard braking planned | 20% | 22% |

On the t clips the same numbers barely changed. So naming autos is much better, while the driving itself is about the same.

## Worst failures

| Failure | State |
|---|---|
| Drove on where the road ended at a wall | Improved: 29 to 1 of 39 such moments in t, 8 to 5 of 14 in f |
| Camera height wrong in one recording, so distances were 87% off | Fixed: a height with no clear best value is rejected |
| Handcarts called autos | Fixed for most, with the trained detector |
| Parked vehicles seemed to move, causing needless braking | Reduced, not gone |
| Cars in headlight glare called people | Reduced by a rule on box shape |
| Takes the dirt strip beside the road for the road (picture below) | Reduced, see the next section |
| People on posters are counted as people | Reduced a little, on purpose no more than that, see below |
| Hugs the left side of wide roads, up to 3 m from where the driver was | Open |
| Has no route, so it stops at junctions instead of turning | Improved: it follows a route, but still misses many turns, see below |

![Wrong edge and people on posters](examples/wrong_edge.jpg)

Each plan starts from where the car in the video really was. The plans were never driven, so these results do not
show what would have happened if the car had followed them.

## Road edges after turns

The dirt strip was chosen because, after a turn, an old road edge was remembered even though open road could be seen
beyond it. Now open ground seen in two of the last three looks beats a remembered edge. Dirt beside a paved road at
least 3.5 m wide no longer counts as road.

This was checked on four more fresh clips (g). The person's own way over the next 3 s shows when an edge must be wrong:

| | g, before | g, after | other 12 clips, before | after |
|---|---|---|---|---|
| Moments when a believed edge cut off the way the person really drove | 23% | 16% | 19% | 19% |
| Sideways gap to the human driver, average of clips | 0.9 m | 0.9 m | 1.1 m | 1.0 m |
| Planned path overlaps where someone really was | 1.5% | 0.9% | 0.7% | 0.7% |

It helped on two of the four fresh clips (26% to 13%, and 21% to 11%) and hardly mattered on the others. Edges are still wrong
in about one moment in six. The tables above were measured before this change.

## Turning at junctions

![Turning right into a side road](examples/turning.jpg)

The system is now told what a phone's navigation would say, such as "turn right in 15 m", with the distance rounded to 5 m and
the angle to 15 degrees. It builds a map of the open ground seen so far, looks for a way through the turn on it, and gives
the planner that way in place of the road edges ahead. If no way through can be seen, it behaves as before.

**The instruction is worked out from the recorded drive itself**, because the dataset has no route. So this tests how it follows
a route, not how it finds one.

It was tuned on clips already used, then frozen and run once on six fresh clips (h), before the present rule for pictures of people. They were picked at random among the turns in the
recordings. Counted are the 195 moments with an instruction when the person really turned:

| h clips | Without a route | With a route |
|---|---|---|
| End of the plan to the way the person drove, middle value (95% range) | 7.7 m (2.0 to 14.6) | 1.9 m (1.3 to 2.5) |
| Difference in direction there | 45 degrees | 13 degrees |
| Within 1.5 m and 25 degrees | 15% | 32% |
| Plan stops within 4 m | 21% | 20% |
| Hard braking planned | 13% | 26% |

A second set of six fresh clips (k, 205 moments) gave nearly the same picture, except for the braking:

| k clips | Without a route | With a route |
|---|---|---|
| End of the plan to the way the person drove, middle value (95% range) | 7.8 m (6.2 to 12.7) | 1.8 m (1.1 to 3.3) |
| Difference in direction there | 52 degrees | 17 degrees |
| Within 1.5 m and 25 degrees | 7% | 28% |
| Plan stops within 4 m | 12% | 16% |
| Hard braking planned | 12% | 13% |

So it now turns the right way, but in about 70% of the moments not closely enough.

**Known fault: needless hard braking in some turns.** It doubled on the h clips and hardly changed on the k clips. A vehicle on the main road is
expected to follow the bend of the planned turn, so it can seem to come into the way. Steering the way around standing vehicles was tried
and did not help. A real fix means predicting others along their own road.

## People in pictures

A face on a poster has wall below it, not ground. A detected person is left out only if there was no ground below, down to the person's own
height under the box, in at least five looks and in every look so far. Anyone who may be hidden by a vehicle, cut off by the picture, or seen
in the dark is kept. **Leaving out a real person is worse than braking for a poster, so in doubt it is a person.**

The first version of this rule was less careful, and removed real people both at night and by day. Both were run on the k clips,
which were used for tuning neither, and everything removed was judged by eye by one reader:

| k clips, 487 sightings of people | First version | Now |
|---|---|---|
| Different people or pictures removed | 9 | 1 |
| of these, real people | 5 | 0 |
| Sightings removed | 40 | 11 |

The price is that many posters are still counted as people. In the clip with the most posters (f3), 397 of 454 sightings remain, most of them
faces on posters. One picture removed is also too few to say how often a real person would still be left out.
`python track.py --plain` switches both this and the route off.

## Credit

Video: [Bengaluru Driving Dataset](https://huggingface.co/datasets/AdityaNG/BengaluruDrivingDatasetRaw) by Aditya N Ganesh,
Dhruval Pobbathi Badrinath, Harshith Mohan Kumar, Priya S and Surabhi Narayan (2023), MIT licence. The original videos are not in this repository.
Models: see `vision/README.md` and `model/README.md`.
