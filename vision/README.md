# Seeing an unmarked road in a photo

Give this an ordinary road photo and it colours the ground a car could use and boxes the road users.
It never looks for lane markings. It works on still photos and is not intended for use in a vehicle.

| | |
|---|---|
| ![Cow walking down a street](examples/cow_street.jpg) | ![Cow, cyclists and a motorbike in a lane](examples/busy_lane.jpg) |

Green is paved road, orange is unpaved ground and purple is what the model takes for pavement (sidewalk),
which is not counted as drivable. People have red boxes without a label.

## Run it

```
cd vision
pip install -r requirements.txt
python detect.py my_photo.jpg --out results
```

The first run downloads about 850 MB of model files. A photo takes about 4 seconds on a 4-core
computer without a graphics card. Tested on Linux with Python 3.13; not yet tried on Windows.

## How well it works

Measured on 100 photos that were not used while choosing models or settings.

**Ground.** 36 road photos, 12 spots each. Every spot was labelled drivable or not before a model saw the
photo; 44 unclear spots were left out, leaving 388. Brackets are 95% intervals over photos.

| Method | Spots correct | Of spots called drivable, truly drivable | Of drivable spots, found |
|---|---|---|---|
| **This demo** | **91%** (87–95) | 88% | 91% |
| Model trained on German city streets (Cityscapes) | 93% (88–96) | 89% | 93% |
| Guess: the lower 40% of the photo is road | 70% (64–75) | 59% | 92% |

33 of the 36 photos have no lane markings, and the demo scores 91% on those too. The Cityscapes model is
as good within the error of this test. The demo keeps the ADE20K model because it also tells bare earth from
paved road, not because it scored better.

**Road users.** Compared with the boxes people drew for Open Images, at 50% overlap.

| Kind | Labelled | Found by this demo | Found by an ordinary detector (YOLOX-s) |
|---|---|---|---|
| People | 392 | 85% | 70% |
| Two-wheelers | 55 | 84% | 78% |
| Cars | 65 | 72% | 51% |
| Buses | 24 | 88% | 71% |
| Trucks | 16 | 38% | 56% |
| Cattle | 29 | 93% | 97% |

The demo finds more people but also draws more boxes that match no label: 410 for people, against 145 for YOLOX-s.
Some of those are real people whom nobody labelled in a crowd, so this count overstates the errors.

**Auto-rickshaws.** Of 30 autos boxed by hand, the demo puts a vehicle box on 28 but calls only 13 of them
auto-rickshaws. In the 36 road photos it says "auto-rickshaw" 26 times, and only 5 of those are on an auto
we had labelled; many of the others are carts, cycle-rickshaws and trucks. **It sees autos, but its word for them cannot be trusted.**

## Where it fails

| | |
|---|---|
| ![Mountain road](examples/mountain_road.jpg) Loose rocks beside the road are marked drivable, and a truck is called an auto. | ![Desert track](examples/desert_track.jpg) The car's own front is marked as drivable ground, and boxed as an auto. |
| ![Market street](examples/market_cows.jpg) Kerb stones and rubbish count as unpaved ground. An auto is called a truck and a cart is called an auto. | ![Bengaluru traffic](examples/autos_misnamed.jpg) Three clear autos are called trucks or a cart. |

Two more that work: [a cow crossing in front of trucks](examples/cow_crossing.jpg) and
[a village road](examples/village_bus.jpg).

It also has no sense of distance, slope, potholes or water depth, and it looks at one photo at a time.

## Limits of the test

- The ground spots and auto boxes were labelled by an AI assistant, by eye, not by a second person. The labels are in
  [`eval/test_photos.json`](eval/test_photos.json) so anyone can check them.
- The photos are travellers' pictures whose titles name an Indian place. Few were taken from a moving car.
- 36 photos, 30 autos, 16 trucks and 29 cattle are small numbers.
- 12 of the 100 photos were picked because they show autos, so autos are more common here than on a real road.

`python evaluate.py predict` then `python evaluate.py score` repeats the test. Scores are in
[`eval/results.json`](eval/results.json).

## What it is built from

The default demo uses pretrained parts only.

| Part | Source | Licence |
|---|---|---|
| Ground | [DeepLabv3 Xception-65, ADE20K](https://github.com/tensorflow/models/tree/master/research/deeplab), TensorFlow model zoo | Code Apache 2.0. ADE20K has its own terms; check them before any commercial use |
| Road users | [Grounding DINO Swin-T](https://github.com/IDEA-Research/GroundingDINO) | Apache 2.0 |
| Comparison | DeepLabv3 MobileNetV2, Cityscapes, same zoo | Code Apache 2.0. Cityscapes has its own terms, as above |
| Comparison | [YOLOX-s](https://github.com/Megvii-BaseDetection/YOLOX) | Apache 2.0 |
| Photos and boxes | [Open Images V7](https://storage.googleapis.com/openimages/web/index.html) | Photos listed as CC BY 2.0, boxes CC BY 4.0 |

The India Driving Dataset ([paper](https://arxiv.org/abs/1811.10200), [overview](https://inai.iiit.ac.in/domains/idd.html))
was used only for the trained detector below. Downloading it needs a personal account on the IIIT Hyderabad site.

## A detector trained on Indian roads

RF-DETR Small was trained for 8 passes on 6,317 photos of the India Driving Dataset (IDD 20k Part II), then scored
once on its 1,055 validation photos, which come from other drives. At 50% overlap:

| Kind | When it says so, right | Labelled ones found | AP50 |
|---|---|---|---|
| Auto-rickshaw | 84% | 51% | 0.62 |
| Two-wheeler | 81% | 58% | 0.67 |
| Car | 80% | 59% | 0.66 |
| Bus | 78% | 44% | 0.52 |
| Truck | 69% | 45% | 0.52 |
| Person | 80% | 53% | 0.63 |
| Animal | 72% | 41% | 0.50 |

It rarely mistakes another vehicle for an auto, but on these photos it misses about half of the labelled autos.

On the 100 test photos used above, the same ones for both detectors:

| | Default demo | Trained on Indian roads |
|---|---|---|
| Clear autos named auto-rickshaw | 13 of 30 | **30 of 30** |
| Trucks found | 38% | 75% |
| Two-wheelers found | 84% | 84% |
| Cattle found | 93% | 93% |
| Cars found | 72% | 63% |
| People found | 85% | 73% |

Those 30 autos are large and clear, so this is easier than the IDD photos. In the 36 road photos the trained detector says
"auto-rickshaw" 35 times and 15 of those are on an auto we had labelled; the rest were not checked one by one.

![The same Bengaluru photo with the trained detector](examples/autos_named.jpg)

The weights are not in this repository. With the weights file: `pip install -r requirements-trained.txt` after the first
install (pip prints a warning about `supervision` that can be ignored), then
`python detect.py my_photo.jpg --users WEIGHTS.pth`.
`compare_idd.py` compares both detectors on IDD.

## Photo credits

Photos are from Flickr through Open Images, under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
They were resized, and colours and boxes were drawn on them. The credits of all 100 test photos are in
`eval/test_photos.json`.

- [Udaipur cow](https://www.flickr.com/photos/selmer/5371271710) by Selmer van Alten
- [Varanasi, India](https://www.flickr.com/photos/jneilson23/2945842579) by Jeff
- [Cow dodging Trucks Rajasthan](https://www.flickr.com/photos/amanderson/2414502607) by amanderson2
- [Ashok-Leyland Bus in Goa, India](https://www.flickr.com/photos/andreboeni/17018817397) by Andrew Bone
- [India : Himachal Pradesh : Manali](https://www.flickr.com/photos/miran/4135526597) by Miran Rijavec
- [India, desert (Rajasthan)](https://www.flickr.com/photos/endymion120/4874929906) by Vincent Desjardins
- [Jaipur, India](https://www.flickr.com/photos/robphoto/2929564166) by Russ Bowling
- [Traffic in Bengaluru, India](https://www.flickr.com/photos/heatheronhertravels/15991439944) by Heather Cowper
