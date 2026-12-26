// Writes the edges of every road in roads.mjs for the Unreal game: node export_roads.mjs > ../Source/Unmarked/Roads.h
import { ROADS, route } from './roads.mjs'; import { furnish } from '../../game/street.js';
/** Where people can walk on one side: for each 2.5 m, how far outside the road's edge, and how much room is free round that line (0: blocked by a wall, a tree or a pole). */
function footpath({ way, city, middle }, side) {
  const street = city.street ||= furnish(city), offs = Array.from({ length: 17 }, (_, i) => 0.7 + i * 0.1), free = middle.map((_, i) => offs.map((off) => {
    let room = Math.min(off - 0.45, 1.2);                                   // posts stand along the kerb
    for (const ds of [-1.25, -0.6, 0, 0.6, 1.25]) {
      const s = Math.min(Math.max(i * 2.5 + ds, 0), way.length), p = way.pose(s, side * (way.halfWidth(s, side) + off));
      for (const o of street.solids(p.x, p.y)) room = Math.min(room, Math.hypot(o.x - p.x, o.y - p.y) - o.r);
      for (let r = room; r > 0; r = room) { if (!street.built(p.x, p.y, r)) break; room = r - 0.1; }
    }
    return Math.max(0, room);
  }));
  // The line that keeps the most room without swinging from side to side.
  const worth = (r) => (r < 0.3 ? -3 : Math.min(r, 0.9)); let best = free[0].map(worth); const from = [];
  for (let i = 1; i < free.length; i++) { const pick = []; best = offs.map((o, k) => { let top = -1e9; offs.forEach((q, j) => { const v = best[j] - 0.9 * Math.abs(o - q); if (v > top) { top = v; pick[k] = j; } }); return top + worth(free[i][k]); }); from.push(pick); }
  let k = best.indexOf(Math.max(...best)); const line = []; for (let i = free.length - 1; i >= 0; i--) { line.unshift([offs[k], free[i][k] < 0.3 ? 0 : free[i][k]]); if (i) k = from[i - 1][k]; }
  return line;
}
const text = ROADS.map(({ id }) => { const q = route(id), row = (side) => side.map((p) => `{${(p.x - q.centre[0]).toFixed(2)}, ${(p.y - q.centre[1]).toFixed(2)}}`).join(', '); const walk = (side) => footpath(q, side).map((p) => `{${p.map((v) => +v.toFixed(2)).join(', ')}}`).join(', '); return `\t{"${id}", "${q.name}",\n\t\t{${row(q.left)}},\n\t\t{${row(q.right)}},\n\t\t{${walk(1)}},\n\t\t{${walk(-1)}}},`; }).join('\n');
console.log(`// Made by tools/export_roads.mjs from OpenStreetMap data (ODbL). Metres from the middle of each piece, x east, y north, one point each 2.5 m.
#pragma once
#include "../Driver/Driver.h"
#include <vector>
namespace unmarked {
/** Level is the name of the level in Content/Bengaluru. Walk lines: x is metres outside the edge, y the free room round it (0: blocked). */
struct RoadPiece { const char* Level; const char* Name; std::vector<Point> Left, Right, WalkLeft, WalkRight; };
inline const std::vector<RoadPiece> Roads{
${text}
};
}  // namespace unmarked`);
