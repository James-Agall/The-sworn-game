// F21 (zones.ts), in-process on a small map: a farm painted over bushes, mushrooms and overgrowth is one whole field;
// trees and rock stay, and the player hears of them; what stands under another zone kind or another town is left alone.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TileType } from "@colony/shared/protocol";
import { colonists, mobs, players, sites, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { handleZoneEdit, tileInZone } from "./src/zones.js";
import type { Player } from "./src/types.js";

const W = 60, H = 60;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), townCenters: [{ id: "tc:0", x: 30, y: 30, level: 1, hp: 500, owner: { clan: 0 } }] });
for (const m of [colonists, mobs, players, sites] as Map<any, any>[]) m.clear();
const sent: any[] = [];
const hero = { id: "h", profileKey: "h", clan: 0, dead: false, hp: 100, x: 30.5 * TS, y: 32.5 * TS, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (t: string) => sent.push(JSON.parse(t)) } } as unknown as Player;
players.set(hero.id, hero);
const area = (x: number, y: number) => Array.from({ length: 48 }, (_, k) => [x + (k % 8), y + Math.floor(k / 8)]).flat();
const put = (x: number, y: number, t: TileType) => { state.tiles[y * W + x] = t; };
const GREEN = [TileType.BerryBush, TileType.BerryBushPicked, TileType.MushroomPatch, TileType.MushroomPatchPicked, TileType.Overgrowth];
const scatter = (x: number, y: number) => GREEN.forEach((t, k) => put(x + 1 + k, y + 1 + (k % 4), t));
const paint = (kind: string, x: number, y: number) => { markTileRegistryStale(); handleZoneEdit(hero, { op: "paint", kind, tiles: area(x, y) }); const a = area(x, y); return Array.from({ length: 48 }, (_, k) => a[2 * k + 1] * W + a[2 * k]).filter(tileInZone); };

scatter(10, 10);
let z = paint("growing", 10, 10);
ok(z.length === 48 && z.every((i) => state.tiles[i] === TileType.Empty), "over bushes, mushrooms and overgrowth every tile is field");
ok(sent.filter((m) => m.type === "tileUpdate").length >= 5 && !sent.some((m) => /taken by/.test(m.text ?? "")), "and the players see them go");
scatter(30, 10); put(33, 12, TileType.Tree); put(34, 12, TileType.Rock);
z = paint("growing", 30, 10);
ok(z.length === 46 && state.tiles[12 * W + 33] === TileType.Tree && sent.some((m) => /2 tiles of the field are taken by trees/.test(m.text ?? "")), "a tree and a rock stay, and the player is told");
scatter(10, 40);
paint("home", 10, 40);
ok(state.tiles[41 * W + 11] === TileType.BerryBush, "a home area clears nothing");
console.log(`ALL PASS (${passed})`);
process.exit(0);
