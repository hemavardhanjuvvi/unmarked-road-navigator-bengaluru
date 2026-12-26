# Tesla Model Y model

The overall sizes come from Tesla's published manual. The surfaces, lamps and wheels are approximate and were modelled for this project without Tesla CAD. The model is independent of Tesla.

![Model Y model, front](images/hero_front.png)

**[Turn the car around in 3D](model_y.stl)** (GitHub opens this file in its own 3D viewer.)

We chose the Model Y because it is the only Tesla on sale in India [1]. This is the five-seat version.

## Open it in SolidWorks

| File | What you get |
|---|---|
| `model_y.step` | The finished car in 45 coloured parts. Use File > Open. It has **no editable feature history**. |
| `solidworks/Model_Y.SLDPRT` | The finished part from SolidWorks 2026, with its feature history. Two pictures of it are beside it. Older SolidWorks versions cannot open it; use the STEP file there. |
| `ModelY.bas` | A macro that builds the car as one part with 56 native features (lofts, splines, extrusions, cuts) you can edit. |

To run the macro:

1. In SolidWorks choose Tools > Macro > New and save it under any name. The VBA editor opens.
2. In the editor choose File > Import File and pick `ModelY.bas`.
3. Click inside `Sub main()` of the imported `ModelY` module and press F5. It took under four minutes in our tests.
4. A message at the end lists the features and bodies built against what was expected.

> **Tested in SolidWorks 2026 SP02.1.** The macro built all 56 features and 45 bodies with no errors in 159 seconds, and the car measured 4794 x 1625 x 2128 mm. In the run just before the last small fix, a wider number plate panel, 42 of the 45 bodies matched the STEP file within 0.5% in volume. The lofted roof frame (2.6%), glass (0.6%) and body (0.14%, centre 2 mm off) differed slightly, because SolidWorks curves lofts a little differently. The test ran the same code from outside SolidWorks as VB.NET; importing the `.bas` in the VBA editor has not been tried.

The sketches have no dimensions or relations yet, so SolidWorks shows them as under-defined. Lamps, handles, mirrors and cameras are sunk slightly into the body, so an interference check will list them.

## Dimensions

| | This model | Tesla's manual [2] |
|---|---|---|
| Length | 4794 mm (4790 mm body) | 4790 mm |
| Width without mirrors | 1917 mm | 1920 mm |
| Width with mirrors | 2128 mm | 2129 mm |
| Height | 1625 mm | 1624 mm |
| Wheelbase | 2890 mm | 2890 mm |
| Front and rear overhang | 889 and 1011 mm | 889 and 1011 mm |
| Track | 1636 mm | 1636 mm |
| Ground clearance | 167 mm | 167 mm unladen |
| Tyres | 255/45 R19 | 255/45 R19, listed for the Model Y L [3] |

On a standard Indian speed hump, 100 mm high and 3.7 m long [4], the smallest gap under the unladen car works out at 107 mm with rigid suspension.

## Cameras

![Camera positions](images/layout.png)

The eight mounting places are the ones Tesla's manual lists [5]. Tesla does not publish exact coordinates, aiming angles or lens angles, so **those are our estimates**, using enthusiast figures for older hardware where we found them.

| Camera | Place | Aim | Field of view | Range |
|---|---|---|---|---|
| Front main | Windscreen, above the mirror | Ahead | 50° [6] | 150 m [7] |
| Front wide | Windscreen, above the mirror | Ahead, 5° down | 120° [6] | 60 m [7] |
| Left and right pillar | Door pillars | 60° to the side | 90° [6] | 80 m [8] |
| Left and right fender | Front fenders | 130° to the side, looking back | 90° (our choice; 60° in [6]) | 100 m [8] |
| Rear | Above the number plate | Back, 15° down | 150° [6] | 50 m [8] |
| Bumper | Front bumper | Ahead, 10° down | 120° (our choice) | 60 m (our choice) |

`camera_layout.json` holds the same data for the software: metres and degrees, x forward, y left, z up, origin on the ground below the rear axle.

![Ground seen by the cameras](images/coverage.png)

Animals, children and two-wheelers get very close to cars on Indian roads, so we calculated what the cameras can see near the car, counting the car's own body as an obstacle. At least one camera sees 94% of the points within 3 m, taken 10 cm above the road. Beside the car, within 1 m, that drops to 74%. The red areas, mainly beside the front wheels, are blind to every camera. This describes our estimated layout, not a real Tesla.

A green box in the front passenger footwell stands for the drive computer. Its size and place are our choice.

## Change the car

Everything comes from `source/car_spec.py`. After editing it, run from `cad/source`:

```
pip install -r requirements.txt
python build_cad.py ..            # STEP and STL
python make_macro.py ..           # SolidWorks macro
python coverage.py out            # camera layout, coverage numbers and picture
python render.py ../images        # pictures
python test/run_macro_mock.py ../ModelY.bas   # needs Linux and LibreOffice
```

## Sources

1. [Autocar India, Tesla cars](https://www.autocarindia.com/cars/tesla)
2. [Tesla Model Y owner's manual, dimensions](https://www.tesla.com/ownersmanual/modely/en_gb/GUID-1E76B638-7B12-4D9A-8767-94B7F1E92A0E.html) (Premium five-seater)
3. [Autocar India, Model Y specifications](https://www.autocarindia.com/cars/tesla/model-y/specifications)
4. [IRC 99:2018 summary, InfraLens](https://infralens.in/code/IRC-99-2018)
5. [Tesla Model Y owner's manual, cameras](https://www.tesla.com/ownersmanual/modely/en_ca/GUID-682FF4A7-D083-4C95-925A-5EE3752F4865.html)
6. [TeslaTap, Autopilot hardware](https://teslatap.com/articles/autopilot-processors-and-hardware-mcu-hw-demystified/) (enthusiast site, HW2 figures)
7. [Electrek, what Autopilot 2.0 can see](https://electrek.co/2017/05/16/tesla-autopilot-2-0-can-see/)
8. [Tesla Motors Club thread](https://teslamotorsclub.com/tmc/threads/ap2-0-cameras-capabilities-and-limitations.86430) quoting Tesla's Autopilot page

"Tesla" and "Model Y" are trademarks of Tesla, Inc., used here only to say which car the model represents.
