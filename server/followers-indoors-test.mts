// Followers in a building: they keep up with the hero, keep their own places instead of trading them, face where they
// walk, stand still while the hero does, and are sent with the looks they have outside. In-process, no server.
import assert from "node:assert/strict";
import { TICK_RATE, TILE_SIZE, TileType } from "@colony/shared/protocol";
import { colonists, players, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { spawnSoldierAt } from "./src/creative.js";
import { companionRoomGrid } from "./src/interiors.js";
import * as F from "./src/followers.js";
import { roomPath } from "./src/companions.js";

const W = 60, H = 40;
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TILE_SIZE, worldHeight: H * TILE_SIZE, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), cellNext: new Int32Array(64) });
state.townCenters = []; state.cycleTick = 1000; markTileRegistryStale(); F.resetFollowers();
const tx = 20, ty = 20;
state.tiles[ty * W + tx] = TileType.Tavern;
const p = {
  id: "h1", profileKey: "test-hero", x: (tx + 0.5) * TILE_SIZE, y: (ty + 2.5) * TILE_SIZE, clan: 0, dead: false, input: { dx: 0, dy: 0 }, socket: { readyState: 3, send() {} },
  interior: { tx, ty, key: `${tx},${ty}`, tile: TileType.Tavern, templateId: "tavern", level: 1, variant: 0, storey: 0, x: 0, y: 0, sent: "", nextRefresh: Infinity },
} as any;
players.set(p.id, p);
const { map, solid } = companionRoomGrid(p)!;
const put = (x: number, y: number) => { p.interior.x = (x + 0.5) * TILE_SIZE; p.interior.y = (y + 0.5) * TILE_SIZE; };
put(map.spawn.x, map.spawn.y);
const men = [1, 2, 3, 4].map((gear, i) => { const c = spawnSoldierAt(i === 3 ? "archer" : "knight", p.x + i * 4, p.y, 0, { gear })!; c.follow = p.profileKey; return c; });
F.stepFollowersInside();
assert.equal(F.followerLive(p).length, 4, "all four come in");
const at = () => new Map(F.followerLive(p).map((n) => [n.id, n]));
const step = () => { state.cycleTick++; F.stepFollowersInside(); };

// Looks: the kind and armour each has outside.
for (const c of men) { const s = F.followerSnapshots(p).find((n) => n.id === "ally:" + c.id)!; assert.equal(s.kind, c.kind); assert.equal(s.armourTier, c.armourTier); }
console.log("PASS each soldier is sent with its own kind and armour");

// The hero walks to the farthest tile it can reach and back, at its own pace indoors.
let far = { x: map.spawn.x, y: map.spawn.y }, best: { x: number; y: number }[] = [];
for (let y = 1; y < map.h - 1; y++) for (let x = 1; x < map.w - 1; x++) if (!solid[y * map.w + x]) { const r = roomPath({ map, solid }, map.spawn, { x, y }); if (r.length > best.length) { best = r; far = { x, y }; } }
assert(best.length >= 5, `the tavern is big enough to walk in (${best.length} tiles)`);
let worst = 0, turns = 0, wrongWay = 0, walked = 0;
const hero = { ...map.spawn } as { x: number; y: number };
const walk = (path: { x: number; y: number }[]) => {
  const todo = [...path];
  while (todo.length) {
    let left = 3.52 / TICK_RATE;
    while (left > 1e-6 && todo.length) { const n = todo[0], d = Math.hypot(n.x - hero.x, n.y - hero.y); if (d <= left) { hero.x = n.x; hero.y = n.y; left -= d; todo.shift(); } else { p.input = { dx: Math.sign(n.x - hero.x), dy: Math.sign(n.y - hero.y) }; hero.x += (n.x - hero.x) / d * left; hero.y += (n.y - hero.y) / d * left; left = 0; } }
    put(hero.x, hero.y);
    const was = at(); step();
    for (const [id, n] of at()) {
      const o = was.get(id)!, dx = n.x - o.x, dy = n.y - o.y, gone = Math.hypot(dx, dy);
      assert(gone < 0.25, `no jumps (${gone.toFixed(2)} tiles in a tick)`);
      worst = Math.max(worst, Math.hypot(n.x - hero.x, n.y - hero.y));
      if (gone > 0.05) { walked++; assert.equal(n.pose, "walk"); if (Math.abs(dx) > 2 * Math.abs(dy) && n.face !== (dx < 0 ? "l" : "r")) wrongWay++; if (n.face !== o.face) turns++; }
    }
  }
  p.input = { dx: 0, dy: 0 };
};
walk(best);
walk([...best.slice(0, -1).reverse(), map.spawn]);
console.log(`walked ${best.length} tiles and back: farthest behind ${worst.toFixed(1)} tiles, ${turns} turns in ${walked} follower steps, ${wrongWay} facing the wrong way`);
assert(worst < 5, "they keep up");
assert(wrongWay <= walked * 0.03, "they face where they walk");
assert(turns < walked * 0.2, "they do not turn to and fro");
console.log("PASS they keep up, face where they walk and do not jitter");

// The hero stands: they settle within three seconds and then do not move at all.
for (let i = 0; i < 3 * TICK_RATE; i++) step();
const rest = at();
for (let i = 0; i < 10 * TICK_RATE; i++) { step(); for (const [id, n] of at()) assert(n.x === rest.get(id)!.x && n.y === rest.get(id)!.y && n.pose !== "walk", `${id} stays put`); }
const spots = [...rest.values()];
assert(spots.every((a, i) => spots.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) > 0.5)), "each has a place of its own");
console.log("PASS they stand still with the hero, each in a place of its own");
process.exit(0);
