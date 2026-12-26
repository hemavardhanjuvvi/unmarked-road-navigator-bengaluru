// Writes the edges of every road in roads.mjs for the Unreal game: node export_roads.mjs > ../Source/Unmarked/Roads.h
import { ROADS, route } from './roads.mjs';
const text = ROADS.map(({ id }) => { const q = route(id), row = (side) => side.map((p) => `{${(p.x - q.centre[0]).toFixed(2)}, ${(p.y - q.centre[1]).toFixed(2)}}`).join(', '); return `\t{"${id}", "${q.name}",\n\t\t{${row(q.left)}},\n\t\t{${row(q.right)}}},`; }).join('\n');
console.log(`// Made by tools/export_roads.mjs from OpenStreetMap data (ODbL). Metres from the middle of each piece, x east, y north, one point each 2.5 m.
#pragma once
#include "../Driver/Driver.h"
#include <vector>
namespace unmarked {
/** Level is the name of the level in Content/Bengaluru. */
struct RoadPiece { const char* Level; const char* Name; std::vector<Point> Left, Right; };
inline const std::vector<RoadPiece> Roads{
${text}
};
}  // namespace unmarked`);
