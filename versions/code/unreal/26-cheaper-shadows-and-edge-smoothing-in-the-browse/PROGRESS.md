# Progress

New look built (level and picture): all 13 roads.

One browser package holds all 13 roads: 289.3 MB to download, first picture after 13.4 s and playable after 15 s when loaded from the same PC, 24 to 28 frames per second while driving MG Road on Intel integrated graphics (window 1282 x 714). MG Road alone is 117.6 MB. The package is only on the PC; nothing is online.

Not checked yet: driving the other 12 roads in the new look, and switching roads with N in the browser.

Next: load a road only when it is opened, and more frames per second.

To build and package again on the PC, in the folder that holds Unmarked and unreal_export: `powershell -File unreal_export\scripts\night.ps1` (roads named in `scripts\done.txt` are skipped; empty that file to build them again).
