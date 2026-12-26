# Learned traffic prediction

A small neural network (30,427 numbers) that watches a vehicle for 1.5 seconds, looks at its eight nearest neighbours, and gives five possible paths for the next 4.5 seconds, each with a probability. It is trained on recordings of real traffic in Surat, India, and Athens, Greece. It covers auto-rickshaws, motorbikes, cars, buses and trucks, and runs in the browser with no libraries.

## Result

Average distance between the predicted and the real path over 4.5 seconds, in metres. The test vehicles were never used in training.

| Method | Surat (181 vehicles) | Surat, moving autos (16 vehicles) | Athens (982 vehicles) |
|---|---|---|---|
| Constant velocity | 3.39 | 3.20 | 1.81 |
| Hand-written rules | 3.39 | 3.21 | 1.83 |
| Linear regression, fitted to the same city | **2.78** | 2.71 | 1.77 |
| Network, most probable path | 2.97 | 2.80 | 1.45 |
| Network, average of its five paths | 2.83 | **2.69** | **1.43** |
| *Closest of the network's five paths* | *1.19* | *1.10* | *0.66* |
| *Closest of the four hand-written paths* | *2.74* | *2.61* | *1.52* |

- In Surat the network's most probable path is 12.5% better than constant velocity (95% interval 10.9% to 14.1%), but **a simple linear regression is slightly better still**. The network wins against everything in Athens.
- What the network adds in Surat is the spread of its guesses: one of its five paths is usually close to what happens. Five guesses have a small advantage over four, and nobody knows in advance which one is right.
- In Surat it is rarely sure. It gives its best guess about 27% on average, and is right about that often.
- The hand-written rules were scored as they were when this work began, on an assumed open, straight road with their starting probabilities. This is not a test of the full rule system.
- Averaging the five paths was added after the first test run, so treat that row as a second look.

### Does Indian data matter?

Yes. A network trained only on Athens does worse in Surat than constant velocity.

| Trained on | Error in Surat | Error in Athens |
|---|---|---|
| Athens only | 3.65 | 1.38 |
| Surat only | 3.09 | 3.38 |
| Both (this one) | 2.97 | 1.45 |

All the numbers are in [results.json](results.json).

### In the driving simulation

The same 40 random roads of 90 seconds for every driver (`node model/closed_loop.js 40 90 1 5000`):

| Driver | Contacts it caused | Hit by others | Hard brakes per km | Mean speed, km/h |
|---|---|---|---|---|
| Hand-written foresight | 0 | 5 | 7.6 | 12.9 |
| Network | 1 | 1 | 8.2 | 13.2 |
| Reactive | 3 | 1 | 6.0 | 16.4 |

The network does not drive better here, and its predictions of the simulated vehicles are worse than the hand-written rules' (2.51 m against 2.03 m). The simulated vehicles follow scripts written by the same project as the rules, and do not move like the real ones. The hand-written rules should stay the demo's default.

## Limits

- Surat is one road, one direction and 20 minutes. Its description gives three 3.5 m lanes, so it is a main road, not an unmarked village road.
- The authors of the Surat data say it is about 85% accurate, because tracks from four cameras had to be joined. Tracks are cut here where they jump. Some speeds still swing in ways that look like tracking error, which raises every method's error.
- The Surat positions were smoothed by their authors, probably using later moments too. That may flatter every method.
- Athens is a marked city centre with traffic lights, recorded on two days at the same place and time.
- Only 16 auto-rickshaws and 4 trucks are in the Surat test, and there are no buses in the Surat examples.
- Bicycles, pedestrians and cattle are not in the data. They keep the hand-written rules.
- The network does not see the road edge.
- Half the training examples are mirrored, because Greece drives on the right and India on the left.

## Data and licence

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
python model/train/prepare.py 20181024_d1_0830_0900.csv athens_train.npz
python model/train/prepare.py 20181030_d1_0830_0900.csv athens_test.npz
python model/train/prepare_surat.py Trajectorydatadumasroad.xlsx surat.npz
python model/train/train.py athens_train.npz athens_test.npz surat.npz model
node --test model/*.test.js
```

Add `athens` or `surat` at the end of the `train.py` line, with another output folder, to train on one place only. Training takes under a minute on four processor cores.
