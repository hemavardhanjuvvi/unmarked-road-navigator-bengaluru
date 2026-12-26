# Progress

**All 29 roads are built, in two browser zips on the PC (nothing is online).** Each starts by itself and N stays inside it.

| Zip | Roads | Starts on | Zip MB | Unpacked MB | Files | Largest file MB |
|---|---|---|---|---|---|---|
| `bengaluru_roads_A.zip` | first 13 | MG Road | 286.4 | 398.0 | 68 | 139.3 |
| `bengaluru_roads_B.zip` | other 16 | 80 Feet Road | 317.9 | 432.8 | 77 | 139.5 |

Chrome on integrated graphics: every road was started at least once, no crash with the present build; 33 to 47 frames per second, RV Road 32.

Automatic drives of the last 12 roads, seconds, all arrived: RVRoad 349, ThirtiethCross 257 (1 touch), EleventhMain 183 (1 touch), KanakapuraRoad 136, SampigeRoad 142, MargosaRoad 236, FifteenthCross 189, KuvempuRoad 235, WhitefieldRoad 357, HopeFarm 175 (1 touch), ECCRoad 342, VivekanandaRoad 267. ThirtiethCross and EleventhMain four more times each: 0 touches. `-Report` now writes a TOUCH line. The one at HopeFarm: after 31 s at x -244.0 y 92.7, own speed 0.3 m/s, an auto-rickshaw at 2.2 m/s, centres 4.9 m apart.

The road named as GameDefaultMap in `Config/DefaultEngine.ini` is always packed, so it must be a road of the zip being made: `setpart.py` sets it, `twozips.ps1 -Only A` or `-Only B` makes and tests a zip (both in `unreal_export\scripts` on the PC).

The loading page shows the game's name instead of the project's: `tools/page_name.py <package folder> A` (or `B`) changes only `index.html`, and `twozips.ps1` runs it after every package. File names keep "Unmarked". The zips with the name are `A game v2.zip` and `B game v2.zip`.

Older notes follow.

17 roads (MG Road, Indiranagar, the market area, Koramangala) are built and in one browser zip on the PC; every road was started once in Chrome from it: no crash, 33 to 46 frames per second on integrated graphics. Nothing is online.

- Zip 348.7 MB, unpacked 463.4 MB in 80 files, largest file 139.2 MB. A host with 500 MB unpacked has room for about two more roads.
- First download 106 MB if the host compresses the program file, about 220 MB if not.
- N opens the page again with the next road; `index.html?args=/Game/Bengaluru/BrigadeRoad` starts on a road.
- Shapes drawn as instanced copies must not cast shadows: that hung the graphics chip in Chrome while a road was loading. `build_street.py` places houses, stalls and bikes one by one; only ACs, dishes, tanks and boxes are copies.

Automatic drives, seconds, all arrived with 0 touches: MGRoad 77, BrigadeRoad 186, ChurchStreet 121, SaintMarksRoad 170, KasturbaRoad 187, AmbedkarVeedhi 262, CubbonRoad 147, KempegowdaRoad 230, AvenueRoad 70, KRMarket 225, HundredFeetRoad 221, CMHRoad 185, TwelfthMain 210, HosurRoad 139, VemanaRoad 219, EightyFeetRoad 211, SarjapuraRoad 208.

Next: four Jayanagar roads (RVRoad, ThirtiethCross, EleventhMain, KanakapuraRoad), levels, pictures and drives only.

Not checked: phones, other browsers, stronger graphics cards, a real internet connection.

Scripts on the PC, in `unreal_export\scripts`: `newroads.ps1 -Roads "A,B"` compiles, builds, pushes pictures and drives new roads; `part5.ps1` rebuilds everything, makes the zip and starts every road in Chrome (`-TestOnly` tests again).

Exported and waiting to be built: SampigeRoad, MargosaRoad, FifteenthCross, KuvempuRoad (Malleshwaram), WhitefieldRoad, HopeFarm, ECCRoad, VivekanandaRoad (Whitefield).
