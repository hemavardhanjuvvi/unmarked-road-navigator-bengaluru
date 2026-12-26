# Progress

All 13 roads are built in the new look, with their own stalls. The automatic drove each road once without pictures: all arrived, 0 touches.

| Road | Seconds |
|---|---|
| MGRoad | 77 |
| BrigadeRoad | 186 |
| ChurchStreet | 121 |
| SaintMarksRoad | 170 |
| KasturbaRoad | 187 |
| AmbedkarVeedhi | 262 |
| CubbonRoad | 147 |
| KempegowdaRoad | 230 |
| AvenueRoad | 70 |
| KRMarket | 225 |
| HundredFeetRoad | 221 |
| CMHRoad | 185 |
| TwelfthMain | 210 |

Browser package, tested in Chrome on the PC only (integrated graphics, window 1282 x 714). Nothing is online.

- First download 105.2 MB (289.3 MB before): MG Road and everything the roads share. Each other road is a file of 8 to 22 MB, fetched after the game has started (177.8 MB in all).
- MG Road 36 to 39 frames per second (24 to 28 before), Brigade Road 41 to 44.
- N opens the page again with the next road: 3.2 s when its file is already there. `index.html?args=/Game/Bengaluru/BrigadeRoad` starts on a road directly. Changing the level inside one page lost the graphics chip in Chrome, 3 of 3 tries.

Not checked: the other 11 roads in Chrome, other browsers, phones, a real internet connection.

Scripts on the PC, in `unreal_export\scripts`: `part2.ps1` compiles, builds all roads and drives them; `part3.ps1` packages and tests in Chrome (`-TestOnly` tests again).

Four Koramangala roads are exported and wait to be built: HosurRoad, VemanaRoad, EightyFeetRoad, SarjapuraRoad.

Four Jayanagar roads are exported and wait to be built: RVRoad (under the Green Line), ThirtiethCross, EleventhMain, KanakapuraRoad.

Exported and waiting to be built after those: SampigeRoad, MargosaRoad, FifteenthCross, KuvempuRoad (Malleshwaram), WhitefieldRoad, HopeFarm, ECCRoad, VivekanandaRoad (Whitefield).
