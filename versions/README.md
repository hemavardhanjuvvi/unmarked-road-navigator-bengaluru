# Every version

Kept as they were, apart from wording and file names. The full account is in [the story](../docs/STORY.md). Times are Indian time, December 2026.

## Simulation

| Version | Made | What changed | Play |
|---|---|---|---|
| [1-first-simulation](1-first-simulation/) | 25 Dec, 08:55 | The first car that drove an unmarked road | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/1-first-simulation/) |
| [02-cow-fixes-and-tests](simulation/02-cow-fixes-and-tests/) | 25 Dec, 09:03 | Cow collisions fixed, first tests | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/02-cow-fixes-and-tests/) |
| [03-layout-and-counting](simulation/03-layout-and-counting/) | 25 Dec, 09:14 | New layout and top view, contacts counted correctly | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/03-layout-and-counting/) |
| [04-standoffs](simulation/04-standoffs/) | 25 Dec, 09:18 | The car gets out of standoffs: shuffles aside or rolls back | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/04-standoffs/) |
| [05-tough-cases](simulation/05-tough-cases/) | 25 Dec, 09:37 | Fixes for the tough cases, close calls counted | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/05-tough-cases/) |
| [06-cut-ins-and-cattle](simulation/06-cut-ins-and-cattle/) | 25 Dec, 10:20 | Reacts earlier to cut-ins, running cattle and crossing vehicles | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/06-cut-ins-and-cattle/) |
| [07-trained-driver](simulation/07-trained-driver/) | 25 Dec, 10:45 | A third driver that uses the trained predictor | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/07-trained-driver/) |
| [Current](../index.html) | 25 Dec, 12:10 | Slows down for potholes that are hard to see | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/) |

## Browser game

| Version | Made | What changed | Play |
|---|---|---|---|
| [3-first-3d-game](3-first-3d-game/game/README.md) | 25 Dec, 13:01 | The first 3D game, central Bengaluru only | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/3-first-3d-game/game/) |
| [02-photo-surfaces](browser-game/02-photo-surfaces/) | 25 Dec, 13:23 | Photo surfaces and skies, automatic gives way to ambulances | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/02-photo-surfaces/game/) |
| [03-drivers-seat](browser-game/03-drivers-seat/) | 25 Dec, 13:35 | Driver's seat view, evening light, game controller | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/03-drivers-seat/game/) |
| [04-streets-rebuilt](browser-game/04-streets-rebuilt/) | 25 Dec, 13:54 | Streets rebuilt, with uneven speed breakers and the metro line | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/04-streets-rebuilt/game/) |
| [05-majestic](browser-game/05-majestic/) | 25 Dec, 15:09 | Second area: Majestic and KR Market | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/05-majestic/game/) |
| [06-indiranagar-first](browser-game/06-indiranagar-first/) | 25 Dec, 15:37 | Third area, first try: Indiranagar | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/06-indiranagar-first/game/) |
| [07-indiranagar](browser-game/07-indiranagar/) | 25 Dec, 16:20 | Indiranagar finished, people and cattle stop walking into a standing car | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/07-indiranagar/game/) |
| [08-cleaner-screen](browser-game/08-cleaner-screen/) | 25 Dec, 19:43 | Cleaner screen | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/08-cleaner-screen/game/) |
| [09-mirrors](browser-game/09-mirrors/) | 25 Dec, 20:26 | The car's mirrors no longer shine | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/09-mirrors/game/) |
| [10-koramangala](browser-game/10-koramangala/) | 26 Dec, 00:19 | Fourth area: Koramangala | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/10-koramangala/game/) |
| [11-jayanagar](browser-game/11-jayanagar/) | 26 Dec, 02:43 | Fifth area: Jayanagar and the Green Line | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/11-jayanagar/game/) |
| [Current](../game/README.md) | 26 Dec, 03:07 | All seven areas, with Malleshwaram and Whitefield | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/game/) |

Versions 02 to 11 load maps, people, surfaces and photos from [`game/`](../game/), where those files are the same.

## Unreal game

| Version | What it is | How to get it |
|---|---|---|
| Final | 29 roads, on itch.io | Play [part 1](https://hemavardhan.itch.io/grand-traffic-auto-bengaluru) and [part 2](https://hemavardhan.itch.io/grand-traffic-auto-bengaluru-south-east), source in [`unreal/`](../unreal/) |
| [First project](4-first-unreal/project/) | MG Road as first exported for Unreal, 25 Dec | Unzip, then open `Unmarked.uproject` in Unreal 5.9 |
| [First look](4-first-unreal/) | The first pictures, before real building and vehicle models | Pictures |
| [On the way](4-first-unreal/progress/) | Pictures taken while the look was being improved | Pictures |
| [Road data, 10 stages](unreal-road-data/) | The packed roads, cars and pictures before each later change | Copy the files into `unreal/Source_Assets/` with the matching code, then build with `Content/Python/build_street.py` |
| [Code, 39 states](code/unreal/) | Scripts and C++ source at every change | Text files |

## The car

| Version | What it is |
|---|---|
| [First car](2-first-car/README.md) | An original small electric SUV with nine cameras |
| [Model Y, first shape](2-first-car/model-y-first-shape/) | STEP, STL, SolidWorks macro and pictures |
| [Model Y, before the last fix](2-first-car/model-y-before-plate-fix/) | STEP and STL, before the number plate recess was corrected |
| [Current](../cad/README.md) | The finished Model Y, with the SolidWorks part |

## Real video

| Version | Video |
|---|---|
| First complete system | [Watch](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/connected_demo.mp4) |
| With the trained detector | [Watch](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/connected_demo_trained.mp4) |
| Better road edges | [Watch](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/road_edge_fix.mp4) |
| Turning at junctions | [Watch](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/connect/videos/turning_demo.mp4) |

## Everything else, state by state

Each folder in [`code/`](code/) holds the code, settings and results as they stood after one change, in order. Pictures and large files are only kept in the current folders.

| Part | States |
|---|---|
| [Real video: seeing, predicting, planning](code/connect/) | 10 |
| [Photos](code/vision/) | 3 |
| [Trained prediction](code/model/) | 3 |
| [Tough scenarios](code/scenarios/) | 3 |
| [Unreal game](code/unreal/) | 39 |
| [Car model](code/cad/) | 7 |

The braking experiment that did not work is `code/connect/10-…` and [5-braking-experiment.patch](5-braking-experiment.patch). What the system saw on its six clips is in [`connect/data/`](../connect/data/).

## Not included, and how to get it

| What | Why | How to get or remake it |
|---|---|---|
| Photos from the India Driving Dataset | Its terms do not allow passing them on | Register at [insaan.iiit.ac.in](https://insaan.iiit.ac.in/datasets/) |
| The detector trained on those photos | The dataset gives no licence for sharing trained models | Train RF-DETR on the dataset, as described in [vision/](../vision/README.md) |
| The predictor that also learned from Chennai traffic | That recording states no licence | Its code and results are in [`code/model/03-…`](code/model/). Get the recording from [its page](https://toledo.net.technion.ac.il/?p=387) and train again |
| Raw dashcam video, and the demo videos before blurring | It shows faces and number plates, and belongs to its own project | `connect/fetch.py` gets it from the [Bengaluru Driving Dataset](https://huggingface.co/datasets/AdityaNG/BengaluruDrivingDatasetRaw) |

To run a version on your own computer, start `python3 -m http.server 8000` (Windows: `py -m http.server 8000`) in the top folder of the repository and open its folder under <http://localhost:8000/versions/>.
