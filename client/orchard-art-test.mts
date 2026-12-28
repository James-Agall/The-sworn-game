// The Orchard Lodge is a house at every level, and the trees of an Orchard zone show their season.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { TileType } from "@colony/shared/protocol";
(globalThis as any).Image ??= class {}; // worldVisuals.ts makes two at load
const { ORCHARD_TREE_URLS, orchardTreeUrl, TILE_LEVEL_ART, TILE_SPRITE_FILES } = await import("./src/worldVisuals");

const file = (url: string) => new URL(`./public${url}`, import.meta.url);
const lodge = TILE_LEVEL_ART[TileType.Orchard]!;
assert.deepEqual(lodge, ["orchardLodge", "orchardLodgeLv2", "orchardLodgeLv3"]);
assert.equal(TILE_SPRITE_FILES[TileType.Orchard], "orchardLodge", "the build button shows the house");
for (const n of lodge) assert(existsSync(file(`/sprites/${n}.png`)), n);
for (const u of ORCHARD_TREE_URLS) assert(existsSync(file(u)), u);
// Even rows bear in summer (1), odd rows in autumn (2): red apples only then.
const ripe = "/sprites/orchard.png";
for (let season = 0; season < 4; season++) for (const row of [0, 1]) assert.equal(orchardTreeUrl(season, row) === ripe, season === 1 + row, `season ${season}, row ${row}`);
assert.equal(orchardTreeUrl(3, 0, true), ripe, "seasons off: always in fruit");
console.log("PASS orchard art");
