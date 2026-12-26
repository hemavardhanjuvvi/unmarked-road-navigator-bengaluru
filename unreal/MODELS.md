# Models from other people

Downloaded from the Objaverse collection of Sketchfab models. All are under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We cut the number of triangles, changed some colours and put each model's pictures into one (`tools/slim_model.mjs`, then `tools/export_models.py`; houses: `tools/export_fronts.py`).

| Used as | Model | By |
|---|---|---|
| our car | [Tesla Model Y 2021](https://sketchfab.com/3d-models/c0a86cac582d4b33aba0fb1b1912d970), badges left out (`tools/slim_car.mjs`, `tools/export_car.py`) | 763468712 |
| auto | [Autorickshaw1](https://sketchfab.com/3d-models/51e82b5a013e4eb182a5ba69cef13b5a) | IanWhittaker |
| bus | [Public Transit Bus](https://sketchfab.com/3d-models/a98feaf5731b48feb0434896a94fdc4e) | magi |
| scooter | [Vespa SS180 v091](https://sketchfab.com/3d-models/eada9dfb586b4f638282935c0eacc963) | graphix |
| honda | [Honda CB 750 F Super Sport 1970](https://sketchfab.com/3d-models/f121301624174b179ca4d50158797b03) | Alex.Ka. |
| triumph | [Triumph motorbike](https://sketchfab.com/3d-models/b4141e61ada9458f9d6c2acaebea6ee8) | alban |
| sedan | [Generic sedan 2010 - Low poly model](https://sketchfab.com/3d-models/7fd6e15785fa4aa9bfd6e31eb7c97ba6) | Daniel Zhabotinsky |
| hatch | [Italian Group A '89 Hot Hatch - Low poly model](https://sketchfab.com/3d-models/97b15b067111443ebe05840137b49c65) | Daniel Zhabotinsky |
| jap86 | [Japanese sedan '86 - Low poly model](https://sketchfab.com/3d-models/5c17c582ef9549798f694b660feea42a) | Daniel Zhabotinsky |
| pickup | [Generic Japan pickup - Low poly model](https://sketchfab.com/3d-models/ca1962844c344c048d5dd90d5750a610) | Daniel Zhabotinsky |
| truck | ['90 Light Commercial Truck - Low poly model](https://sketchfab.com/3d-models/663a0953c038434a918cb85725c88ffa) | Daniel Zhabotinsky |
| truck07 | [Light Commercial Truck '07- Low poly model](https://sketchfab.com/3d-models/3be03b6a43aa41898c9ca806b8787052) | Daniel Zhabotinsky |
| cycle | [Bicycle ^^](https://sketchfab.com/3d-models/467c6873188044ee85066fa3cea957f5) | pot4tochip |
| chaat | [Bhelpuri Shop By Ajay /indian local shop](https://sketchfab.com/3d-models/b8449c559da9434fbcdfcfcc92a5a082) | AJ_AY |
| thela | [Ice Cream Thela](https://sketchfab.com/3d-models/5cfff6fc5ef6408f8e165ee66906d853) | Adarsh Sahu |
| box | [Old Soviet Transformer Low-Poly](https://sketchfab.com/3d-models/13124cf4ef264a2eabe79b92679d6d49) | MrUnity |
| pole | [Electric pole](https://sketchfab.com/3d-models/19be5e32d7a44fcf8c6eb4f83e17bd25) | DJMaesen |
| bags | [Garbage bags](https://sketchfab.com/3d-models/9e769751ac3a4b6a893a5719349b78ca) | DJMaesen |
| chair | [Plastic Chair](https://sketchfab.com/3d-models/be3d5131e634424e89ffd57ebb19804e) | Jazavac |
| dish | [Rusty House Satellite Dish](https://sketchfab.com/3d-models/929f056abe02416da19d7b1aa805d235) | TomasKiniulis |
| house: flats | [Three-storey house](https://sketchfab.com/3d-models/049b990385844f8798efd715a9f18f7d) | Denis Loginovskiy |
| house: block | [Building](https://sketchfab.com/3d-models/3bac35744c344c00b63d681c58fa27f1) | Mateusz Woliński |
| house: corner | [Building Game-Ready!](https://sketchfab.com/3d-models/ccee05071ce64524adf1c28648e90ac3) | Ali haghshenas |
| house: bank | [Low rise wall to wall office building](https://sketchfab.com/3d-models/be7583ca46f5411d8921ac85d8c33f3f) | aitortilla01 |
| house: office | [Low rise wall to wall office building](https://sketchfab.com/3d-models/1f341f8261af4fb6a0dc910c2aae37a6) | aitortilla01 |
| house: glass | [Low rise wall to wall office building](https://sketchfab.com/3d-models/2dd3bdd5e0724eb1b1025a922fa754cf) | aitortilla01 |
| house: long | [Low rise wall to wall office building](https://sketchfab.com/3d-models/dcf171dca9174000a0fa8d44660253d0) | aitortilla01 |
| house: band | [Low rise wall to wall office building](https://sketchfab.com/3d-models/38dbab09788c4121bee3837e442d7d0f) | aitortilla01 |
| house: tower | [Mid rise wall to wall office building](https://sketchfab.com/3d-models/4d2c3f3450ef4e849056b88b49873ce2) | aitortilla01 |
| house: white | [Low-poly Building](https://sketchfab.com/3d-models/f00c61ef60044c4ebb39815ec155c4c1) | Yo.Ri |
| house: pair | [NYC Bronx Buildings](https://sketchfab.com/3d-models/9092600d1d9b46b7881746d44d8bfc58) | 99.Miles |
| house: brick | [Building Apartment 13](https://sketchfab.com/3d-models/c6ccc9af5b5c4a10b7b34964d9261c16) | LowlyPoly |

The riders and drivers are Microsoft Rocketbox people (MIT, `game/people/LICENSE`), bent to sit. Air conditioners, roof tanks, planters and helmets are made by `tools/export_models.py`.

The cut-down models are in [`models/`](models/), one `.glb` for each name in the table (`house:` names without the prefix, `modely.glb` is our car, `_far` files are simpler copies for the distance).
