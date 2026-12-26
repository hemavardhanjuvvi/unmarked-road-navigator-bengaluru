# Navigator: the car model

An original small electric SUV for Indian roads, with nine cameras and a drive computer placed where the self-driving software needs them. It is not a copy of any Tesla or Tata design.

![Navigator, front view](images/hero_front.png)

**[Turn the car around in 3D](navigator_car.stl)** (GitHub opens this file in its own 3D viewer.)

## Open it in SolidWorks

| File | What you get |
|---|---|
| `navigator_car.step` | The finished car as an assembly of 40 coloured parts. Use File > Open. It has **no editable feature history**. |
| `NavigatorCar.bas` | A macro that rebuilds the car as one part with 57 native features (sketches, extrusions, cuts) you can edit. |

To run the macro:

1. In SolidWorks choose Tools > Macro > New and save it under any name. The VBA editor opens.
2. In the editor choose File > Import File and pick `NavigatorCar.bas`.
3. Click inside `Sub main()` of the imported `NavigatorCar` module and press F5.
4. A message at the end lists how many features and bodies were built against what was expected.

> **Tested in SolidWorks 2026 SP02.1.** The STEP file opened without errors as 40 parts, 3999 x 1602 x 1920 mm over cameras and mirrors. The macro's code built all 57 features and 40 bodies with no errors, in about 5.5 minutes, and every body matched the STEP model (largest volume difference 0.0011%).
>
> For that test the same code was run from outside SolidWorks as VB.NET. Importing the `.bas` in the VBA editor, as in the steps above, has not been tried, and neither have other SolidWorks versions.

The macro's sketches have no dimensions or relations yet, so SolidWorks will show them as under-defined. Extrusion depths can be edited straight away.

## Dimensions

| | Navigator | Reference |
|---|---|---|
| Length x width x height | 3995 x 1800 x 1602 mm | Tata Nexon EV: 3994 x 1811 x 1616 mm [1] |
| Wheelbase | 2500 mm | 2498 mm [1] |
| Ground clearance | 200 mm | 190 and 205 mm [1] |
| Tyres | 215/60 R16 | 215/60 R16 [1] |
| Track | 1550 mm | Our choice; no published figure found |

The width excludes mirrors (1920 mm with them). The 200 mm clearance was checked against the Indian standard speed hump, 100 mm high and 3.7 m long [2]. With rigid suspension, the smallest gap under the car is 152 mm.

## Cameras

![Camera positions](images/layout.png)

| Camera | Position | Aim | Field of view | Range |
|---|---|---|---|---|
| Front narrow | Windscreen top | Ahead | 35° [3] | 250 m [4] |
| Front main | Windscreen top | Ahead | 50° [3] | 150 m [4] |
| Front wide | Windscreen top | Ahead, 5° down | 120° [3] | 60 m [4] |
| Left and right pillar | Door pillars | 60° to the side | 90° [3] | 80 m [5] |
| Left and right fender | Front fenders | 130° to the side, looking back | 90° (Tesla: 60° [3]) | 100 m [5] |
| Rear | Above the number plate | Back, 15° down | 150° [3] | 50 m [5] |
| Bumper | Above the lower grille | Ahead, 10° down | 120° (our choice) | 60 m (our choice) |

The mounting places follow Tesla's owner's manual [6], which lists windscreen, door pillar, front fender and rear cameras, and a bumper camera on some cars. Tesla does not publish exact coordinates or aiming angles, so **those are our own**.

`camera_layout.json` holds the same data for the software: metres and degrees, x forward, y left, z up, origin on the ground below the rear axle.

### Why this differs from eight cameras

![Ground seen by the cameras](images/coverage.png)

Animals, children and two-wheelers get very close to cars on Indian roads, so we measured what the cameras can see near the car, counting the car's own body as an obstacle.

| | Eight cameras | This design |
|---|---|---|
| Ground within 3 m that is visible | 80.9% | 94.3% |
| Ground within 1 m of the sides that is visible | 34.0% | 69.6% |
| Blind distance straight ahead of the bumper | 2.0 m | 0.3 m |

"Visible" means at least one camera sees a point 10 cm above the road. The eight-camera column puts the sourced lenses on *our* car at *our* angles, so it is not a measurement of a real Tesla. Vertical fields of view assume a 4:3 sensor. Red areas beside the front wheels remain blind to all cameras.

## Drive computer

A 260 x 200 x 90 mm box in the front passenger footwell. Tesla's HW2 computer sat below the glove box [3]. An NVIDIA Jetson AGX Orin kit (110 x 110 x 72 mm, 15 to 60 W [7]) would fit inside.

## Change the car

Everything comes from `source/car_spec.py`. After editing it, run from `cad/source`:

```
pip install -r requirements.txt
python build_cad.py ..            # STEP and STL
python make_macro.py ..           # SolidWorks macro
python coverage.py out            # camera layout, coverage numbers and picture
python render.py ../images        # pictures
python test/run_macro_mock.py ../NavigatorCar.bas   # needs Linux and LibreOffice
```

This is a concept shape for a demo. It has no structure, crash or aerodynamic design.

## Sources

1. [Tata Motors, Nexon EV specification sheet](https://www.tatamotors.com/wp-content/uploads/2023/10/press-14sep23-2-specification-sheet-1.pdf); [Autocar India](https://www.autocarindia.com/cars/tata/nexon-ev/specifications) lists slightly different heights (1616 and 1625 mm)
2. [IRC 99:2018 summary, InfraLens](https://infralens.in/code/IRC-99-2018)
3. [TeslaTap, Autopilot hardware](https://teslatap.com/articles/autopilot-processors-and-hardware-mcu-hw-demystified/) (enthusiast site; HW2 figures. [Another site](https://lensviewing.com/tesla-camera-angle-of-view/) gives 130° for the rear camera)
4. [Electrek, what Autopilot 2.0 can see](https://electrek.co/2017/05/16/tesla-autopilot-2-0-can-see/)
5. [Tesla Motors Club thread](https://teslamotorsclub.com/tmc/threads/ap2-0-cameras-capabilities-and-limitations.86430) quoting Tesla's Autopilot page
6. [Tesla Model 3 owner's manual, cameras](https://www.tesla.com/ownersmanual/model3/en_ca/GUID-682FF4A7-D083-4C95-925A-5EE3752F4865.html)
7. [Stereolabs, Jetson AGX Orin developer kit](https://www.stereolabs.com/en-ma/store/products/nvidia-jetson-agx-orin-developer-kit)
