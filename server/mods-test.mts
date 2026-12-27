// Q7.12 mods (shared/src/mods.ts, server/src/mods.ts, modBuildings.ts): the sample adds a troop towns offer, an item the Bakery
// makes and people eat, and a building that is placed, paid for, named, saved; broken files are refused with the reason and
// the rest goes on; a world saved with a mod loads without it. In-process. `npm test -- mods`.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { FOOD_ITEMS, PROGRESSION, recipeById, stationRecipes } from "@colony/shared/progression";
import { applyMods, modFiles, modOffers } from "@colony/shared/mods";
import { TROOP_LINES, troopName } from "@colony/shared/troopLines";
import { loadMods, modsStatus } from "./src/mods.js";
import { modHappiness, miniGamesOn, modWorkMult, placeWithMod, withModInfo } from "./src/modBuildings.js";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { clans, colonists, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { addItem, itemCount } from "./src/items.js";
import { buildingInfoFor, handleSetTile } from "./src/construction.js";
import { handleTownHire, townsSnapshot } from "./src/townRecruit.js";
import { applyDailyFoodConsumption, colonyHappinessParts } from "./src/colonists.js";
import { stepSimulation } from "./src/sim.js";
import { unitStats } from "./src/units.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import type { Player } from "./src/types.js";

const tmp = mkdtempSync(path.join(tmpdir(), "sworn-mods-")), dir = path.join(tmp, "mods");
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));
const start = fileURLToPath(new URL("./data/mods-start/", import.meta.url));
const put = (file: string, data: unknown) => { const f = path.join(dir, file); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, typeof data === "string" ? data : JSON.stringify(data)); };

// 1. A first start makes the folder with the guide and the sample, off.
process.env.SWORN_MODS_DIR = dir;
loadMods();
assert.ok(existsSync(path.join(dir, "README.txt")) && existsSync(path.join(dir, "_sample")));
assert.deepEqual([modFiles().length, modsStatus().refused], [0, []]);
console.log("PASS a first start: the folder, the guide, and a sample that is off");

// 2. The sample on, with broken files beside it.
const good = { id: "tar", name: "Tar", about: "Black and sticky.", group: "material", recipe: { station: "hand", makes: 1, seconds: 1, upTo: 5, stock: { wood: 1 } } };
cpSync(path.join(start, "_sample"), path.join(dir, "sample"), { recursive: true });
put("bad/items/cut-short.json", '{ "id": "x", ');
put("bad/items/bread.json", { ...good, id: "bread" });
put("bad/items/markup.json", { ...good, id: "markup", name: "<img src=x>" });
put("bad/items/no-such.json", { ...good, id: "pitch", recipe: { ...good.recipe, items: { moonstone: 1 } } });
put("bad/items/tar.json", good);
put("bad/troops/giant.json", { id: "giant", name: "Giant", kind: "troll", standing: "neutral", count: 99, cost: 1, health: 50, damage: 1, speed: 1 });
put("bad/buildings/hall.json", { id: "hall", name: "Hall", about: "Big.", like: "Castle", happiness: 100 });
put("bad/buildings/list.json", []);
mkdirSync(path.join(dir, "empty"));
loadMods();
const no = modsStatus().refused, why = (f: string) => no.find((r) => r.startsWith(f)) ?? "";
assert.equal(no.length, 8, no.join("\n"));
assert.match(why("bad/items/cut-short.json"), /not valid JSON/);
assert.match(why("bad/items/bread.json"), /already something with the id "bread"/);
assert.match(why("bad/items/markup.json"), /name: 1-40 characters, without/);
assert.match(why("bad/items/no-such.json"), /there is no "moonstone"/);
assert.match(why("bad/troops/giant.json"), /kind: one of .*count: a whole number from 1 to 5.*health/);
assert.match(why("bad/buildings/hall.json"), /like: one of .*Tavern.*happiness: a number from 0 to 5/);
assert.match(why("bad/buildings/list.json"), /not an object/);
assert.match(why("empty"), /nothing in it/);
assert.deepEqual(modsStatus().mods.map((m) => m.adds.length), [1, 3], "the good file of a bad mod still works");
assert.equal(PROGRESSION.items.bread.label, "Bread", "nothing of the game's is replaced");
console.log(`PASS ${no.length} broken things refused, each with its reason; the rest is on`);

// 3. In a new game.
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await resetWorld("normal", 256, false, false, {});
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
const heard: string[] = [];
const hero = { id: "hero", profileKey: `mods-test-${process.pid}`, clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 0, OPEN: 1, send() {} } } as unknown as Player;
players.set(hero.id, hero);
const hardtack = "hardtack" as any;
assert.ok(stationRecipes(T.Bakery).some((r) => r.output === hardtack) && recipeById("mod:hardtack")!.needs, "the Bakery makes it, with its trade tool");
in0(() => { addItem(hardtack, 5); assert.equal(itemCount(hardtack), 5); });
assert.ok(FOOD_ITEMS.some((f) => f.id === hardtack && f.preserved));
in0(() => { for (const k of ["grain", "meat", "fruit"] as const) state.stock[k] = 0; applyDailyFoodConsumption(); });
assert.ok(in0(() => itemCount(hardtack)) < 5, "eaten when the other food is gone");
console.log("PASS the item: made in the Bakery, kept in the store, eaten");

// 4. The troop, hired from a town.
const town = [...sites.values()].find((s) => s.name && townsSnapshot(hero) && !s.captured && s.keepX > 0 && ((s.sighted = true), townsSnapshot(hero).towns.some((t) => t.num === s.num)))!;
assert.ok(town, "a town");
Object.assign(hero, { x: town.keepX * TILE_SIZE, y: town.keepY * TILE_SIZE });
Object.assign(state.stock, { gold: 500 });
const offer = townsSnapshot(hero).towns.find((t) => t.num === town.num)!.offers.filter((o) => o.name === "Ferry guard");
assert.equal(offer.length, 2, "two a time at neutral");
assert.equal(offer[0].cost, 45);
const before = new Set(colonists.keys());
handleTownHire(hero, town.num, offer[0].slot);
const guard = [...colonists.values()].find((c) => !before.has(c.id))!;
assert.equal(guard?.line, "mod:ferry-guard");
assert.equal(troopName("spearman", guard.line), "Ferry guard");
assert.equal(state.stock.gold, 455);
const plain = { ...guard, line: undefined };
assert.ok(Math.abs(unitStats(guard).damage / unitStats(plain).damage - 1.05) < 1e-9);
assert.equal(townsSnapshot(hero).towns.find((t) => t.num === town.num)!.offers.filter((o) => o.name === "Ferry guard").length, 1, "taken");
assert.equal(modOffers("hill", "wary").length, 0);
console.log("PASS the troop: offered by a town, hired, its own name and strength");

// 5. The building.
const tc = state.townCenters[0];
Object.assign(hero, { x: tc.x * TILE_SIZE, y: tc.y * TILE_SIZE, view: { x: 0, y: 0, w: 1, h: 1 } });
state.testUnlockAll = true;
Object.assign(state.stock, { wood: 400, rock: 400, iron: 100, clothes: 10 });
const order = (x: number, y: number, tile: T, mod?: string) => placeWithMod(hero, x, y, tile, mod, () => handleSetTile(hero, x, y, tile), (t) => heard.push(t));
let at: { x: number; y: number } | undefined;
for (let r = 5; r < 14 && !at; r++) for (let k = 0; k < 24 && !at; k++) {
  const x = Math.round(tc.x + r * Math.cos(k * 0.2618)), y = Math.round(tc.y + r * Math.sin(k * 0.2618)), wood = state.stock.wood, clothes = state.stock.clothes;
  order(x, y, T.Tavern, "ferry-inn");
  if (state.progress.modBuildings?.[`${x},${y}`]) { at = { x, y }; assert.equal(clothes - state.stock.clothes, 2); assert.ok(wood - state.stock.wood > 15, "the plain price and the extra"); } else assert.equal(state.stock.wood, wood, "a refused place costs nothing");
}
assert.ok(at, "placed");
assert.equal(withModInfo(buildingInfoFor(at.x, at.y), at.x, at.y)!.name, "Construction: Ferry inn");
assert.equal(in0(modHappiness), 0, "not before it is built");
state.testInstantBuild = true;
for (let i = 0; i < 20000 && state.tiles[at.y * state.WORLD_TILES_X + at.x] === T.ConstructionSite; i++) stepSimulation();
assert.equal(state.tiles[at.y * state.WORLD_TILES_X + at.x], T.Tavern, "built");
const info = withModInfo(buildingInfoFor(at.x, at.y), at.x, at.y)!;
assert.equal(info.name, "Ferry inn");
assert.ok(info.bonuses.includes("+2 happiness for the town"));
assert.equal(modWorkMult(at.x, at.y), 1.15);
assert.equal(info.mod, true);
assert.equal(miniGamesOn(at.x, at.y).length, 0, "a mod's Tavern has no mini games");
assert.equal(in0(() => colonyHappinessParts().mods), 2);
order(at.x, at.y, T.Bakery, "ferry-inn");
assert.match(heard.at(-1)!, /mod is not on/);
console.log("PASS the building: ordered, paid, built, its name, faster work and happiness");

// 6. Saved, loaded with the mod, without it, and with it again.
const save = () => (JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state;
const files = modFiles().map((f) => ({ ...f })), withMod = save();
applyWorld(withMod);
players.set(hero.id, hero);
assert.equal(withModInfo(buildingInfoFor(at.x, at.y), at.x, at.y)!.name, "Ferry inn");
assert.equal(colonists.get(guard.id)!.line, "mod:ferry-guard");
applyMods([]);
assert.ok(!("hardtack" in PROGRESSION.items) && !("mod:ferry-guard" in TROOP_LINES) && !recipeById("mod:hardtack"), "all of it is gone");
applyWorld(save());
players.set(hero.id, hero);
assert.equal(withModInfo(buildingInfoFor(at.x, at.y), at.x, at.y)!.name, "Tavern", "the plain building");
assert.ok(unitStats(colonists.get(guard.id)!).damage > 0, "the plain soldier");
for (let i = 0; i < 200; i++) stepSimulation();
townsSnapshot(hero);
assert.deepEqual(applyMods(files), []);
applyWorld(save());
players.set(hero.id, hero);
assert.equal(withModInfo(buildingInfoFor(at.x, at.y), at.x, at.y)!.name, "Ferry inn", "back with the mod");
assert.ok(in0(() => itemCount(hardtack)) >= 0);
Object.assign(hero, { x: at.x * TILE_SIZE, y: at.y * TILE_SIZE });
order(at.x, at.y, T.Empty);
assert.equal(state.progress.modBuildings?.[`${at.x},${at.y}`], undefined, "taken down");
console.log("PASS saved and loaded, with the mod and without it");
console.log("ALL PASS");
process.exit(0);
