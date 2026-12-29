// F23 (perks.ts, shared/perks.ts), in-process on a small map: every building has a perk; one goes up and its number moves
// at once: town happiness, work speed, soldiers' damage, shop prices, the next people looking for a home.
process.env.SWORN_PERKS = "1";
process.env.SWORN_NEWCOMERS = "1";
import assert from "node:assert/strict";
import { TILE_SIZE as TS, TileType as T } from "@colony/shared/protocol";
import { PERK_MAX_SAME, PERKS, perkLine, perkOf } from "@colony/shared/perks";
import { BUILD_COSTS } from "@colony/shared/buildings";
import { PROGRESSION } from "@colony/shared/progression";
import { buildingHp, clans, colonists, mobs, players, sites, state } from "./src/state.js";
import { markTileRegistryStale } from "./src/chunks.js";
import { withClan } from "./src/clans.js";
import { builderRate, colonyHappinessParts, newPerson, spawnVillager } from "./src/colonists.js";
import { armyDamageMultiplier } from "./src/economy.js";
import { completeConstruction } from "./src/construction.js";
import { perkHooks } from "./src/perkHooks.js";
import { perkInfo } from "./src/perks.js";
import { skillSpeed } from "./src/work.js";
import type { Player } from "./src/types.js";

const W = 60, H = 60;
let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
// Walls, roads, bridges, furniture and the old single-plot fields are no buildings.
const NOT = /Wall|Rampart|Gate|Door|Window|Floor|Bridge|bridge|Moat|Road|Bed|Table|Chair|Chest|Shelf|Hearth|Lamp|Rug|bench|Statue|Rack|Wardrobe|Fence|Ladder|CottonFarm|FarmPlot/;
const types = [...new Set([...Object.keys(BUILD_COSTS), ...Object.keys(PROGRESSION.stations)].map(Number))].filter((t) => !NOT.test(T[t]));
const none = types.filter((t) => !perkLine(t));
ok(none.length === 0 && types.length > 45, `all ${types.length} building types have a perk${none.length ? `, but not ${none.map((t) => T[t])}` : ""}`);

Object.assign(state, { WORLD_TILES_X: W, WORLD_TILES_Y: H, worldWidth: W * TS, worldHeight: H * TS, tiles: new Uint8Array(W * H), biomes: new Uint8Array(W * H), cellHead: new Int32Array(W * H).fill(-1), townCenters: [{ id: "tc:0", x: 30, y: 30, level: 1, hp: 500, owner: { clan: 0 } }], creative: false, testUnlockAll: true, cycleTick: 40000 });
for (const m of [colonists, mobs, players, sites, buildingHp] as Map<any, any>[]) m.clear();
const sent: any[] = [];
players.set("h", { id: "h", profileKey: "h", clan: 0, dead: false, hp: 100, x: 30.5 * TS, y: 32.5 * TS, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (t: string) => sent.push(JSON.parse(t)) } } as unknown as Player);
markTileRegistryStale();
const C = clans[0], on = <R,>(f: () => R) => withClan(C, f);
on(() => spawnVillager(state.townCenters[0], newPerson("start")));
const v = [...colonists.values()][0];
let spot = 0;
const finish = (t: T) => on(() => {
  const tx = 3 + 4 * (spot % 13), ty = 3 + 4 * Math.floor(spot++ / 13), i = ty * W + tx;
  state.tiles[i] = T.ConstructionSite;
  markTileRegistryStale();
  completeConstruction(`${tx},${ty}`, { tx, ty, target: t, prevTile: T.Empty, progress: 1, totalTicks: 1 } as never);
});
const numbers = () => on(() => ({ mood: colonyHappinessParts().perks, wood: skillSpeed(v, "woodcutting"), build: builderRate(v), army: armyDamageMultiplier(50, 50), trade: perkHooks.of(0).trade }));
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

const a = numbers();
finish(T.Bakery);
const b = numbers();
ok(b.mood === a.mood + PERKS[T.Bakery]!.n, `a Bakery: happiness ${a.mood} -> ${b.mood}, in the same moment`);
ok(sent.some((m) => /Bakery: town happiness \+2/.test(m.text ?? "")), "and it says so");
finish(T.LumberjackPost);
const c = numbers();
ok(near(c.wood / b.wood, 1.05), "a Lumberjack: woodcutting 5% faster");
finish(T.CarpentersShop);
ok(numbers().build > c.build, "a Carpenter's Shop: building goes faster");
finish(T.ArcherPost);
ok(near(numbers().army / c.army, 1.02), "an Archery Range: soldiers' damage +2%");
finish(T.Market);
ok(numbers().trade === 3, "a Bazaar: the shops keep 3% less");
C.progress.newcomers = { next: 9, came: 5 };
finish(T.House);
ok(C.progress.newcomers.next === 8, "a house: the next people come a day sooner");
for (let k = 0; k < 4; k++) finish(T.Bakery);
ok(numbers().mood === a.mood + PERK_MAX_SAME * PERKS[T.Bakery]!.n, `only ${PERK_MAX_SAME} Bakeries count`);
const line = on(() => perkInfo(0, T.Bakery))[0];
ok(line === "Perk: town happiness +2 (3 of these: town happiness +6)", line);
for (let i = 0; i < state.tiles.length; i++) if (state.tiles[i] === T.Bakery) state.tiles[i] = T.Empty;
markTileRegistryStale(); state.cycleTick++;
ok(numbers().mood === a.mood, "with the buildings gone the perk is gone");
ok(perkOf(T.BigHouse) === perkOf(T.House) && perkOf(T.MilitiaCamp3) === perkOf(T.MilitiaPost), "a raised building keeps its perk");
console.log(`${passed} passed`);
process.exit(0);
