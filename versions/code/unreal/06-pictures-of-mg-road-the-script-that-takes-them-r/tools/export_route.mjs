// Writes the edges of MG Road, inside the piece of city that export_street.mjs takes, for the Unreal game: node export_route.mjs > ../Source/Unmarked/Route.h
import fs from 'node:fs'; import { City, Route } from '../../game/city.js';
const city = new City(JSON.parse(fs.readFileSync(new URL('../../game/maps/bengaluru-centre.json', import.meta.url)))), CENTRE = [805, 90];
const st = city.streets.find((s) => s.name === 'Mahatma Gandhi Road' && s.box[0] < 700 && s.box[2] > 900), road = new Route(city, st, st.length - 12, -1), row = (d) => { const out = []; for (let s = 0; s <= road.length; s += 2.5) { const p = road.pose(s, d(s)); out.push(`{${(p.x - CENTRE[0]).toFixed(2)}, ${(p.y - CENTRE[1]).toFixed(2)}}`); } return out.join(', '); };
console.log(`// Made by tools/export_route.mjs from OpenStreetMap data (ODbL). Metres from the middle of the piece, x east, y north, one point each 2.5 m.
#pragma once
#include "../Driver/Driver.h"
#include <vector>
namespace unmarked {
inline const std::vector<Point> MGRoadLeft{${row((s) => road.halfWidth(s, 1))}};
inline const std::vector<Point> MGRoadRight{${row((s) => -road.halfWidth(s, -1))}};
}  // namespace unmarked`);
