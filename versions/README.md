# Earlier versions

Kept as they were, apart from labels and some file moves. The full account is in [the story](../docs/STORY.md).

| Version | What it is | How to see it |
|---|---|---|
| [1-first-simulation](1-first-simulation/) | The first car that drove an unmarked road, before any fixes | Run a web server in this folder and open `/1-first-simulation/` |
| [2-first-car](2-first-car/README.md) | The first car model, an original small electric SUV with nine cameras | STEP and STL files, SolidWorks macro, pictures |
| [3-first-3d-game](3-first-3d-game/game/README.md) | The first 3D game, central Bengaluru only | Same web server, `/3-first-3d-game/game/` |
| [4-first-unreal](4-first-unreal/) | Pictures of the first Unreal version, before real building and vehicle models | Pictures |
| [5-braking-experiment.patch](5-braking-experiment.patch) | A fix for hard braking in turns that did not hold on fresh video, so it was left out | Patch for `connect/` |

A web server: `python3 -m http.server 8000`, on Windows `py -m http.server 8000`. The current simulation and browser game are at the top of the repository.
