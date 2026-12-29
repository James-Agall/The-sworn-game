// F20: where a wall drawn across a road needs a gate. `tiles`: the wall's tiles ("x,y"); `road`: is there a road?
// A road tile of the line is a crossing when the road goes on past the wall on both sides. Where a road bends under the
// line, the short stretch it shares with the wall is a crossing as a whole. A wall drawn along a road crosses nothing.
const BEND_MOST = 4;
export function wallCrossings(tiles: readonly { x: number; y: number }[], road: (x: number, y: number) => boolean): { x: number; y: number }[] {
  const key = (x: number, y: number) => `${x},${y}`, line = new Map(tiles.map((t) => [key(t.x, t.y), t]));
  const on = (x: number, y: number) => !line.has(key(x, y)) && road(x, y);
  const out = new Map<string, { x: number; y: number }>(), seen = new Set<string>();
  for (const t of line.values()) {
    if (seen.has(key(t.x, t.y)) || !road(t.x, t.y)) continue;
    // The road tiles joined along the line, and how they meet the road outside it.
    const part = [t];
    let ends = 0;
    seen.add(key(t.x, t.y));
    for (const { x, y } of part) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = line.get(key(x + dx, y + dy));
        if (on(x + dx, y + dy)) ends++;
        if (next && !seen.has(key(next.x, next.y)) && road(next.x, next.y)) { seen.add(key(next.x, next.y)); part.push(next); }
      }
    }
    const through = part.filter(({ x, y }) => (on(x, y - 1) && on(x, y + 1)) || (on(x - 1, y) && on(x + 1, y)));
    for (const g of through.length ? through : part.length <= BEND_MOST && ends >= 2 ? part : []) out.set(key(g.x, g.y), g);
  }
  // A single tile set on a road is meant for that road, also at its end.
  if (tiles.length === 1 && road(tiles[0].x, tiles[0].y)) out.set(key(tiles[0].x, tiles[0].y), tiles[0]);
  return [...out.values()];
}
