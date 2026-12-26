# Contributing

Help is welcome, from a typo to a new area of the city.

1. Pick a task below or open an issue with your own idea. For anything large, open the issue first.
2. Fork the repository and make your change on a branch.
3. Run `npm test` (Node.js 20 or newer, nothing to install).
4. Open a pull request. Say what changed and how you checked it. If driving changes, give benchmark numbers from before and after, on seeds you did not tune on.

## Good places to start

| Task | Where |
|---|---|
| Try the game in Firefox, Safari or on a phone and report what happens. It has only been tested in Chrome on Windows | [Play it](https://hemavardhan.itch.io/grand-traffic-auto-bengaluru) |
| Try the photo tool on Windows | [vision/](vision/README.md) |
| Tell the planner about wet roads, so it brakes earlier | `src/planner.js`, [scenarios/](scenarios/README.md) |
| Reduce the hits when a person steps out from behind a bus | `src/predict.js`, [scenarios/](scenarios/README.md) |
| Stop the needless hard braking in some turns on real video | [connect/](connect/README.md) |
| Stop counting people on posters as pedestrians | [connect/](connect/README.md) |
| Add another part of Bengaluru, or another city | `game/tools/areas.py` |
| Find openly licensed recordings of Indian traffic, measured in metres | [model/](model/README.md) |

## Rules for what you add

- Only add code, models, photos or data that you made or that has a clear licence. Name the source and licence in [NOTICE.md](NOTICE.md).
- Blur faces and number plates in real photos.
- Report results as measured, including the bad ones.

## Licence of contributions

By opening a pull request you confirm that you have the right to contribute the work, you license it under the project's [licence](LICENSE.md), and you allow the project owner to also license it commercially.
