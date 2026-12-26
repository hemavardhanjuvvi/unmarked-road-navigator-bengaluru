# Learned traffic prediction

A small neural network (30,427 numbers) that watches a vehicle for 1.5 seconds, looks at its eight nearest neighbours, and gives five possible paths for the next 4.5 seconds, each with a probability. It is trained on recordings of real traffic in Chennai and Surat, India, and Athens, Greece. It covers auto-rickshaws, motorbikes, cars, buses and trucks, and runs in the browser with no libraries.

> **Which network is here.** The Chennai recording has no stated licence, so the network trained on it is not published. `weights.json` is the one trained on Athens and Surat: 2.97 m in Surat, 1.45 m in Athens and 5.15 m in Chennai, which it never saw. The tables below, and the results in [connect/](../connect/README.md) that use a trained network, were measured with the network trained on all three.

## Result

Average distance between the predicted and the real path over 4.5 seconds, in metres. The test vehicles were never used in training.

| Method | Chennai (1,408 vehicles) | Surat (181) | Athens (982) |
|---|---|---|---|
| Constant velocity | 3.49 | 3.39 | 1.81 |
| Hand-written rules | 3.48 | 3.39 | 1.83 |
| Linear regression, fitted to the same place | 2.45 | **2.78** | 1.77 |
| Network, most probable path | 2.43 | 3.25 | 1.49 |
| Network, average of its five paths | **2.33** | 3.03 | **1.44** |
| *Closest of the network's five paths* | *1.05* | *1.27* | *0.68* |
| *Closest of the four hand-written paths* | *3.07* | *2.74* | *1.52* |

- The network's most probable path beats constant velocity in all three places: by 30% in Chennai, 4% in Surat and 18% in Athens.
- **It does not beat a simple linear regression in India.** In Chennai the two are level; in Surat the regression is better. The regression has an advantage: it was fitted separately for each place, and the network is one model for all three.
- For moving autos in Chennai (166 vehicles) the error is 2.17 m, against 3.27 m for constant velocity and 2.41 m for the regression.
- What the network adds is the spread of its guesses: one of its five paths is usually close to what happens. Five guesses have a small advantage over four, and nobody knows in advance which one is right.
- On the Indian roads it is rarely sure. It gives its best guess about 26% on average, and is right about that often.
- The hand-written rules were scored as they were when this work began, on an assumed open, straight road with their starting probabilities. This is not a test of the full rule system.
- Averaging the five paths was added after the first test run, so treat that row as a second look.

### Does it work on a road it has never seen?

**No.** Each network below was tested on all three places. In bold: a place it was not trained on.

| Trained on | Chennai | Surat | Athens |
|---|---|---|---|
| All three | 2.43 | 3.25 | 1.49 |
| Athens and Surat | **5.15** | 2.97 | 1.45 |
| Athens and Chennai | 2.32 | **3.83** | 1.45 |
| Chennai and Surat | 2.51 | 3.31 | **2.98** |
| *Constant velocity, for comparison* | *3.49* | *3.39* | *1.81* |

In every new place the network did worse than constant velocity. Expect the same on another road until it is trained on many more. Part of the cause may be that each recording was tracked and smoothed differently, so the network also learns the habits of the recording.

Adding a place also costs a little elsewhere: Surat was 2.97 m before Chennai was added. The network trained on all three was chosen because it had the lowest average error on the validation parts of the three places.

All the numbers are in [results.json](results.json).

### In the driving simulation

The same 40 random roads of 90 seconds for every driver (`node model/closed_loop.js 40 90 1 5000`):

| Driver | Contacts it caused | Hit by others | Hard brakes per km | Mean speed, km/h |
|---|---|---|---|---|
| Hand-written foresight | 0 | 5 | 7.6 | 12.9 |
| Network | 0 | 0 | 6.6 | 13.3 |
| Reactive | 3 | 1 | 6.0 | 16.4 |

This is too few contacts to say that the network drives better; an earlier version trained without Chennai caused one. Its predictions of the simulated vehicles are worse than the hand-written rules' (2.28 m against 2.03 m). Those vehicles follow scripts written by the same project as the rules, and do not move like the real ones. The hand-written rules should stay the demo's default.

## Limits

- The two Indian recordings are one stretch of road each, for 30 and 20 minutes, with traffic in one direction. Surat's description gives three 3.5 m lanes. Neither is an unmarked village road.
- The Surat authors say their data is about 85% accurate, because tracks from four cameras had to be joined. Tracks are cut here where they jump.
- The Chennai positions jitter: speeds often change faster than vehicles can. Its speed columns are also about half the speed at which its positions move. Only the positions keep vehicles from overlapping, so speeds here come from the positions.
- The Chennai vehicle types are inferred from the vehicle sizes, because the file gives only numbers.
- Both Indian recordings were smoothed by their authors, probably using later moments too. That may flatter every method.
- The Chennai test is the quarter of an hour right after the training part, on the same road. Athens is a marked city centre with traffic lights, recorded on two days at the same place and time.
- Bicycles, pedestrians and cattle are not in the data. They keep the hand-written rules.
- The network does not see the road edge.
- Half the training examples are mirrored, because Greece drives on the right and India on the left.

## Data and licence

- **Chennai:** V. Kanagaraj, G. Asaithambi, T. Toledo and T.-C. Lee, "Trajectory data and flow characteristics of mixed traffic", Transportation Research Record 2491, 2015. Files from https://toledo.net.technion.ac.il/?p=387. **The page states no licence**, so ask the authors before any use beyond study. Trained on 2:45 to 3:00 PM, tested on 3:01 to 3:15 PM.
- **Surat:** N. Raju, S. Arkatkar and G. Joshi, "Extended vehicular trajectory data from India", Mendeley Data, 2020, [doi:10.17632/7skffnwgtb.1](https://doi.org/10.17632/7skffnwgtb.1), CC BY 4.0. Changes: cut where tracks jump, resampled to 0.3 s. Trained on the first 12.5 minutes, tested on the last 5.5.
- **Athens:** pNEUMA, recordings `20181024_d1_0830_0900` (training) and `20181030_d1_0830_0900` (test). E. Barmpounakis and N. Geroliminis, "On the new era of urban traffic monitoring with massive drone data: The pNEUMA large-scale field experiment", Transportation Research Part C, 2020, https://open-traffic.epfl.ch. The [Zenodo record](https://zenodo.org/records/10491409) gives CC BY 4.0; the project site's footer says CC BY-NC 4.0, so treat it as non-commercial. The files used were copies in other people's GitHub repositories and were not compared with the originals.

The recordings are not in this repository. `check.json` holds one example derived from the Surat data.

## Files

- `learned.js`: runs the network. `new LearnedPredictor(weights).predict(tracks, guide, ego, dt)` returns the same thing as `predict()` in `src/predict.js`.
- `weights.json`: the trained network. `check.json`: one example that checks the browser code against the training code.
- `closed_loop.js`: the simulation comparison.
- `train/`: turns recordings into examples and trains.

## Run it again

```
pip install -r model/train/requirements.txt
mkdir examples
python model/train/prepare.py 20181024_d1_0830_0900.csv examples/athens_train.npz
python model/train/prepare.py 20181030_d1_0830_0900.csv examples/athens_test.npz
python model/train/prepare_india.py surat Trajectorydatadumasroad.xlsx examples/surat.npz
python model/train/prepare_india.py chennai ChennaiTrajectoryData2.45-3.00PM.xlsx examples/chennai_train.npz
python model/train/prepare_india.py chennai ChennaiTrajectoryData3.00-3.15PM.xlsx examples/chennai_test.npz
python model/train/train.py examples model
node --test model/*.test.js
```

Name places at the end of the `train.py` line, with another output folder, to train on fewer of them: `python model/train/train.py examples other athens surat`. Training takes about a minute on four processor cores.
