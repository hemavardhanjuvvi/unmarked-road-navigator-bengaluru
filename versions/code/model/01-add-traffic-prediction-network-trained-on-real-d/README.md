# Learned traffic prediction

A small neural network (30,299 numbers) that watches a vehicle for 1.5 seconds, looks at its eight nearest neighbours, and gives five possible paths for the next 4.5 seconds, each with a probability. It is trained on drone recordings of real traffic. It runs in the browser with no libraries.

## Result

Trained on one day of traffic, tested on another day it never saw: 96,318 moments from 982 vehicles. Errors are in metres, averaged over the 4.5 seconds ("mean") and at the end of them ("final"), for each method's most probable path.

| Method | All: mean | All: final | Moving vehicles: mean | Moving vehicles: final |
|---|---|---|---|---|
| Constant velocity | 1.81 | 4.46 | 2.67 | 6.47 |
| Linear regression on the past 1.5 s | 1.77 | 4.44 | 2.38 | 5.84 |
| Hand-written rules (as in `src/predict.js`) | 1.83 | 4.49 | 2.69 | 6.53 |
| **Network** | **1.39** | **3.40** | **1.98** | **4.79** |

- The mean error is 23.5% lower than constant velocity (95% interval 22.2% to 24.7%, resampling whole vehicles).
- Moving motorbikes are the hardest: 2.54 m mean, against 3.05 m for constant velocity.
- The closest of the network's five paths is 0.62 m off on average. The closest of the four hand-written ones is 1.52 m off. Five guesses have a small advantage over four, and nobody knows in advance which guess is right.
- Its probabilities are close to honest: when it says about 95%, it is right 94% of the time.
- The hand-written rules were scored on an assumed open, straight road with their starting probabilities, so this is not a test of the full rule system.

All the numbers are in [results.json](results.json).

### In the driving simulation

40 random roads of 90 seconds each, the same roads for every driver (`node model/closed_loop.js 40 90 1 5000`):

| Driver | Contacts it caused | Hit by others | Hard brakes per km | Mean speed, km/h |
|---|---|---|---|---|
| Hand-written foresight | 0 | 3 | 7.9 | 13.9 |
| Network | 0 | 2 | 7.3 | 14.8 |
| Reactive (constant velocity) | 4 | 1 | 5.1 | 14.9 |

This does not show that the network drives better. The differences are small, and a network with random weights also caused no contacts, only drove slower (11.0 km/h) and braked harder. In the simulator its final error (4.30 m) is about the same as the hand-written rules' (4.25 m). The simulated vehicles follow scripts, so they do not move like the real ones it learned from.

## Limits

- **The data is not Indian.** It is central Athens: lane markings and traffic lights, but about 30% motorbikes that filter between cars. No openly licensed Indian recording in metres could be downloaded when this was made.
- **Both days are the same part of Athens at the same time of day.** The test shows it works on new vehicles, not in a new place.
- Auto-rickshaws, bicycles, pedestrians and cattle are not in the data. They keep the hand-written rules.
- The network does not see the road edge.
- Greece drives on the right. Half the training examples are mirrored, so it has no preferred side.
- The two recordings came from copies in other people's GitHub repositories, not from the publisher, and were not compared with the originals.

## Data and licence

pNEUMA, recordings `20181024_d1_0830_0900` (training) and `20181030_d1_0830_0900` (test). E. Barmpounakis and N. Geroliminis, "On the new era of urban traffic monitoring with massive drone data: The pNEUMA large-scale field experiment", Transportation Research Part C, 2020. Project page: https://open-traffic.epfl.ch. The [Zenodo record](https://zenodo.org/records/10491409) gives CC BY 4.0; the project site's footer says CC BY-NC 4.0. Treat it as non-commercial and keep the credit. The recordings are not in this repository.

## Files

- `learned.js`: runs the network. `new LearnedPredictor(weights).predict(tracks, guide, ego, dt)` returns the same thing as `predict()` in `src/predict.js`.
- `weights.json`: the trained network. `check.json`: one example that checks the browser code against the training code.
- `closed_loop.js`: the simulation comparison.
- `train/`: turns recordings into examples and trains.

## Run it again

Download the two recordings from the project page, then:

```
pip install -r model/train/requirements.txt
python model/train/prepare.py 20181024_d1_0830_0900.csv train.npz
python model/train/prepare.py 20181030_d1_0830_0900.csv test.npz
python model/train/train.py train.npz test.npz model
node --test model/*.test.js
```

Training takes under a minute on four processor cores.
