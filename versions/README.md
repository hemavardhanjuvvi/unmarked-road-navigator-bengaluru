# Every version

Kept as they were, apart from wording and file names. The full account is in [the story](../docs/STORY.md). Times are Indian time, December 2026.

## Simulation

| Version | Made | Files | Play |
|---|---|---|---|
| First simulation | 25 Dec, 08:55 | [Files](1-first-simulation/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/1-first-simulation/) |
| Cow collisions fixed | 25 Dec, 09:03 | [Files](simulation/02-cow-fixes-and-tests/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/02-cow-fixes-and-tests/) |
| New layout and top view | 25 Dec, 09:14 | [Files](simulation/03-layout-and-counting/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/03-layout-and-counting/) |
| Car gets itself out of standoffs | 25 Dec, 09:18 | [Files](simulation/04-standoffs/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/04-standoffs/) |
| Tough cases fixed | 25 Dec, 09:37 | [Files](simulation/05-tough-cases/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/05-tough-cases/) |
| Reacts earlier to cut-ins and running cattle | 25 Dec, 10:20 | [Files](simulation/06-cut-ins-and-cattle/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/06-cut-ins-and-cattle/) |
| Trained driver added | 25 Dec, 10:45 | [Files](simulation/07-trained-driver/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/simulation/07-trained-driver/) |
| Gentler around hidden potholes (current) | 25 Dec, 12:10 | [Files](../index.html) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/) |

## Browser game

| Version | Made | Files | Play |
|---|---|---|---|
| First 3D game: central Bengaluru | 25 Dec, 13:01 | [Files](3-first-3d-game/game/README.md) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/3-first-3d-game/game/) |
| Real photo surfaces, and automatic gives way to ambulances | 25 Dec, 13:23 | [Files](browser-game/02-photo-surfaces/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/02-photo-surfaces/game/) |
| Driver's seat view and evening light | 25 Dec, 13:35 | [Files](browser-game/03-drivers-seat/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/03-drivers-seat/game/) |
| Streets rebuilt, with speed breakers and the metro line | 25 Dec, 13:54 | [Files](browser-game/04-streets-rebuilt/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/04-streets-rebuilt/game/) |
| Majestic and KR Market added | 25 Dec, 15:09 | [Files](browser-game/05-majestic/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/05-majestic/game/) |
| Indiranagar, first try | 25 Dec, 15:37 | [Files](browser-game/06-indiranagar-first/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/06-indiranagar-first/game/) |
| Indiranagar finished | 25 Dec, 16:20 | [Files](browser-game/07-indiranagar/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/07-indiranagar/game/) |
| Cleaner screen | 25 Dec, 19:43 | [Files](browser-game/08-cleaner-screen/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/08-cleaner-screen/game/) |
| Car mirrors fixed | 25 Dec, 20:26 | [Files](browser-game/09-mirrors/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/09-mirrors/game/) |
| Koramangala added | 26 Dec, 00:19 | [Files](browser-game/10-koramangala/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/10-koramangala/game/) |
| Jayanagar and the Green Line added | 26 Dec, 02:43 | [Files](browser-game/11-jayanagar/) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/versions/browser-game/11-jayanagar/game/) |
| Malleshwaram and Whitefield added: all seven areas (current) | 26 Dec, 03:07 | [Files](../game/README.md) | [Play](https://hemavardhanjuvvi.github.io/unmarked-road-navigator-bengaluru/game/) |

The earlier versions, except the first, load maps, people, surfaces and photos from [`game/`](../game/), where those files are the same.

## Unreal game

| Version | What it is | How to get it |
|---|---|---|
| Grand Traffic Auto: Bengaluru | The final game, 29 roads | Play [part 1](https://hemavardhan.itch.io/grand-traffic-auto-bengaluru) and [part 2](https://hemavardhan.itch.io/grand-traffic-auto-bengaluru-south-east), source in [`unreal/`](../unreal/) |
| [First Unreal project: MG Road](4-first-unreal/project/) | MG Road as first exported for Unreal, 25 Dec | Unzip, then open `Unmarked.uproject` in Unreal 5.9 |
| [First Unreal pictures](4-first-unreal/) | The first pictures, before real building and vehicle models | Pictures |
| [Unreal pictures on the way to the final look](4-first-unreal/progress/) | Pictures taken while the look was being improved | Pictures |
| [Road data, 10 stages](unreal-road-data/) | The packed roads, cars and pictures before each later change | Copy the files into `unreal/Source_Assets/` with the matching code, then build with `Content/Python/build_street.py` |
| [Code, 39 states](code/unreal/) | Scripts and C++ source at every change | Text files |

### Downloads

| File | Made | Size | Notes |
|---|---|---|---|
| [First look](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-1-first-look.zip) | 25 Dec | 153 MB | First browser build, old look. May crash at the start on some computers |
| [MG Road with the new light](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-2-mg-road.zip) | 25 Dec | 136 MB | One road. May crash at the start on some computers |
| [First 13 roads](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-3-first-13-roads.zip) | 25 Dec | 301 MB | May crash at the start on some computers |
| [17 roads, Koramangala added](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-4-17-roads.zip) | 26 Dec | 349 MB | The crash at the start is fixed |
| [All 29 roads, part 1](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-5-part1-13-roads.zip) | 26 Dec | 286 MB | MG Road, Majestic, Indiranagar |
| [All 29 roads, part 2](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-5-part2-16-roads.zip) | 26 Dec | 318 MB | Koramangala, Jayanagar, Malleshwaram, Whitefield |
| [Final, part 1](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-final-part1-13-roads.zip) | 26 Dec | 286 MB | The same as on itch.io |
| [Final, part 2](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-final-part2-16-roads.zip) | 26 Dec | 318 MB | The same as on itch.io |
| [Full Unreal project, with built levels](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-project.zip) | 26 Dec | 491 MB | Unzip and open in Unreal 5.9 |
| [465 pictures from the work on the game](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/unreal-pictures.zip) | 26 Dec | 264 MB | Every road, tests, before and after |
| [Build, test and training scripts, with results](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/pc-scripts-and-results.zip) | 26 Dec | 71 KB | Text files |
| [Earlier car models](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/solidworks-earlier-versions.zip) | 26 Dec | 7 MB | STEP files, pictures and SolidWorks macros |

To run a build, unzip it, then in this folder run `python3 serve_unreal.py FOLDER` (Windows: `py serve_unreal.py FOLDER`) and open <http://localhost:8080> in Chrome. SHA-256 sums are in [LIST.md](https://github.com/hemavardhanjuvvi/unmarked-road-navigator-bengaluru/releases/download/unreal-builds/LIST.md).

## The car

| Version | What it is |
|---|---|
| [First car: a small electric SUV](2-first-car/README.md) | An original small electric SUV with nine cameras |
| [Model Y, first shape](2-first-car/model-y-first-shape/) | STEP, STL, SolidWorks macro and pictures |
| [Model Y, before the last fix](2-first-car/model-y-before-plate-fix/) | STEP and STL, before the number plate recess was corrected |
| [Model Y, finished](../cad/README.md) | The finished Model Y, with the SolidWorks part |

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
| Six older SolidWorks part files | They store folder names of the computer they were made on | The same series is in the STEP files above |

To run a version on your own computer, start `python3 -m http.server 8000` (Windows: `py -m http.server 8000`) in the top folder of the repository and open its folder under <http://localhost:8000/versions/>.
