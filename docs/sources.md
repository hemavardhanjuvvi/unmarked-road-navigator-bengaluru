# Sources

What we read, and what we took from each source. **No code or data from these sources is included in this repository.** The code is a small implementation of our own.

Licences are given where we found them. A paper's licence does not cover its dataset, so check the dataset's own terms before downloading or sharing anything.

## Used in the code

**Werling, Ziegler, Kammel and Thrun, "Optimal trajectory generation for dynamic street scenarios in a Frenet frame", ICRA 2010.**
[doi.org/10.1109/ROBOT.2010.5509799](https://doi.org/10.1109/ROBOT.2010.5509799)
- Taken: sampling many smooth quintic (fifth-degree) paths beside a reference path.
- Different here: our sideways curves are functions of distance travelled, not time. Speed comes from a short list of fixed accelerations. See [planner.js](../src/planner.js).

**Cui, Casas, Sadat, Liao and Urtasun, "LookOut: Diverse Multi-Future Prediction and Planning for Self-Driving", 2021.**
[arXiv 2101.06547](https://arxiv.org/abs/2101.06547)
- Taken: one shared short first action (about 1 s in the paper, 0.9 s here), then a separate trajectory for each future.
- Different here: LookOut learns its predictions from data. Ours are set by hand.

**Mustafa, Jarne Ornia, Kober and Alonso-Mora, "RACP: Risk-Aware Contingency Planning with Multi-Modal Predictions", 2024.**
[arXiv 2402.17387](https://arxiv.org/abs/2402.17387)
- Taken: Bayesian beliefs about what others intend, used as weights in the planning cost. See [predict.js](../src/predict.js) and [planner.js](../src/planner.js).

**Treiber, Hennecke and Helbing, "Congested Traffic States in Empirical Observations and Microscopic Simulations", 2000.**
[arXiv cond-mat/0002177](https://arxiv.org/abs/cond-mat/0002177)
- Taken: the Intelligent Driver Model (IDM), which sets how simulated vehicles speed up and slow down. See [agents.js](../src/agents.js). It drives the other traffic, not our car. The sideways movement is our own script.

## Background: driving without detailed maps or lane markings

**Teddy Ort, MIT S.M. thesis on MapLite, 2020.**
[dspace.mit.edu/handle/1721.1/128346](https://dspace.mit.edu/handle/1721.1/128346)
- It combines sparse OpenStreetMap data with road segmentation on the car, without a detailed map.
- Taken: the general idea of driving from the road seen now. We do not use OpenStreetMap or segmentation.

**Edd Gent, "Startups Say India Is Ideal for Testing Self-Driving Cars", IEEE Spectrum, 2024.**
[spectrum.ieee.org/india-self-driving-car](https://spectrum.ieee.org/india-self-driving-car)
- It reports that Swaayatt Robots uses computer vision to predict where missing or faded lane markings should be.
- Taken: background only. Our car does not guess lanes. It uses the whole width of the road.

## Datasets for later work

IDD photos were later used to train the detector described in [vision/](../vision/README.md). The others have not been used.

| Dataset | What it has | Terms |
|---|---|---|
| TRAF, from [TraPHic](https://arxiv.org/abs/1812.04767) (Chandra and others, CVPR 2019). [Dataset page](https://gamma.umd.edu/researchdirections/autonomousdriving/trafdataset) | Videos of dense mixed traffic, with the type and position of each road user | CC BY-NC-SA 4.0: give credit, no commercial use, share changes under the same licence |
| [METEOR](https://arxiv.org/abs/2109.07648) (Chandra and others, 2021) | Over 1,000 one-minute videos from around Hyderabad | The paper states no licence for the dataset. Ask or check before use |
| IDD, the India Driving Dataset ([paper](https://arxiv.org/abs/1811.10200), Varma and others, 2018). [Downloads](https://insaan.iiit.ac.in/datasets/) | 10,004 images, 34 classes, 182 drive sequences | Needs a login. The download page states no licence, so check the terms before use |

TRAF and METEOR could train a predictor. IDD could also train road segmentation.

## Tesla

We used public descriptions only. This project is independent of Tesla.

- [Tesla AI Day 2022](https://www.youtube.com/watch?v=ODSJsviD_SU) is the original presentation. We have not watched the video, so we rely on the report below.
- [Drive Tesla Canada's report on AI Day 2022](https://driveteslacanada.ca/news/ai-day-2022-fsd-simplified/) is a secondary source. It describes an occupancy network and an "interaction search".
- [Nebot and Berrio Perez, "The Era of End-to-End Autonomy", 2026, arXiv 2603.16050](https://arxiv.org/abs/2603.16050) describes the later move to one end-to-end network. Our project does not work that way.
- Taken: only the general idea of weighing how other road users may interact with the car. No code.

## The name

[Spacing Guild, Wikipedia](https://en.wikipedia.org/wiki/Spacing_Guild): the Guild Navigators of *Dune* use limited foresight to guide ships safely through space. We borrowed the idea as a comparison only.

## Car model

Sources for the car's size and cameras are in [cad/README.md](../cad/README.md#sources).
