# Progress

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
