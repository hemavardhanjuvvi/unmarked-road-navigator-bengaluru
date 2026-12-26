# Seeing, expecting and planning on real road video

This joins the three parts of the project. It takes ordinary dashcam video from Bengaluru, finds the road
and the road users, places them on a map in metres, predicts what they will do and draws the path the
planner would take. No lane markings are used.

**It works on recorded video only. It must not be used to drive a real vehicle: it makes the mistakes listed below.**

![Busy street](examples/busy_street.jpg)

Green: planned path. Orange: road edges. White: where others may go. Right: the same moment from above.

## Steps

| Step | File | What it does |
|---|---|---|
| 0 | `fetch.py` | Cuts the clips in `clips.json` out of the online dataset |
| 1 | `watch.py` | Finds road users and ground, with the models in `vision/` |
| 2 | `move.py` | Measures the camera's place in the car, and how the car turned and nodded |
| 3 | `track.py` | Puts everything on a flat map in metres and follows each road user |
| 4 | `drive.mjs` | Predicts with `src/predict.js` and `model/learned.js`, plans with `src/planner.js` |
| 5 | `draw.py` | Makes the video |
| 6 | `measure.py` | Checks the results |

```
pip install -r ../vision/requirements.txt && pip install -r requirements.txt
python fetch.py t3 && python watch.py t3 && python move.py t3 && python track.py t3 && node drive.mjs t3 && python draw.py t3
```

Finding road users takes about 10 minutes for a 20 s clip on a 4-core computer without a graphics card.
To use newly trained weights: `python watch.py --again --users weights.pth`. This option has not been tried with real weights yet.

## From picture to metres

- **Assumption:** the road is flat near the car, and the car moves along it. Slopes, humps and dips break this.
- **Direction of travel** comes from how the street streams past while driving straight.
- **Camera height** is the height at which the road's texture slides by at the speed the phone's GPS reports.
  Ten clips from eight recordings give 1.00 to 1.15 m. The search is pulled gently towards 1.08 m, which decides it at night.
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

## Worst failures

| Failure | State |
|---|---|
| Drove on where the road ended at a wall | Improved: 29 to 1 of 39 such moments in t, 8 to 5 of 14 in f |
| Camera height wrong in one recording, so distances were 87% off | Fixed: a height with no clear best value is rejected |
| Parked vehicles seemed to move, causing needless braking | Reduced, not gone |
| Cars in headlight glare called people | Reduced by a rule on box shape |
| Takes the dirt strip beside the road for the road (picture below) | Open |
| People on posters are counted as people | Open |
| Hugs the left side of wide roads, up to 3 m from where the driver was | Open |
| Has no route, so it stops at junctions instead of turning | Open |

![Wrong edge and people on posters](examples/wrong_edge.jpg)

Each plan starts from where the car in the video really was. The plans were never driven, so these results do not
show what would have happened if the car had followed them.

## Credit

Video: [Bengaluru Driving Dataset](https://huggingface.co/datasets/AdityaNG/BengaluruDrivingDatasetRaw) by Aditya N Ganesh,
Dhruval Pobbathi Badrinath, Harshith Mohan Kumar, Priya S and Surabhi Narayan (2023), MIT licence. The videos are not in this repository.
Models: see `vision/README.md` and `model/README.md`.
