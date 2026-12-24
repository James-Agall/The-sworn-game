// Q4.11 taking and holding a town (conquest.ts), in-process on a seeded world with a real generated town: its keep falls
// and is rebuilt: houses, shops, fields and walls are the clan's, half the people stay at their posts, the stores come
// along and it keeps its name; held by soldiers it settles down after HOLD_DAYS; neglected, people leave and it rises on
// the third dawn, is its own again and can be taken once more; all of it survives a save.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { TILE_SIZE, TileType } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, respawnQueue, sites, state } = await import("./src/state.js");
const { clanIdAtIndex, withClan } = await import("./src/clans.js");
const { ownerAt } = await import("./src/tiles.js");
const { onFortKeepDestroyed } = await import("./src/sites.js");
const { populationCap } = await import("./src/colonists.js");
const { resolveTownCenterPlacement } = await import("./src/construction.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { findAdjacentWalkable } = await import("./src/pathfinding.js");
const { garrisonRows } = await import("./src/garrison.js");
const { standingTown } = await import("./src/diplomacy.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { applyWorld, saveFileFor, saveText } = await import("./src/saves.js");
const C = await import("./src/conquest.js");

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(7, (fn) => withClan(clans[0], fn));
state.cycleTick = 5 * GAME_DAY_TICKS + 10;

withClan(clans[0], () => {
  const home = state.townCenters[0];
  const id = [...sites.values()].find((s) => s.name === "Oakhurst")!.id;
  const site = () => sites.get(id)!;
  const tc = () => state.townCenters.find((t) => t.x === site().keepX && t.y === site().keepY);
  const dawn = () => { state.cycleTick += GAME_DAY_TICKS; C.holdDawnForClan(); };
  const mine = (tile: number) => { let n = 0; for (let y = site().y0; y <= site().y1; y++) for (let x = site().x0; x <= site().x1; x++) { const i = y * state.WORLD_TILES_X + x; if (state.tiles[i] === tile && ownerAt(i) === 0 && clanIdAtIndex(i) === 0) n++; } return n; };
  const soldiers: string[] = [];
  const post = (n: number) => { const at = findAdjacentWalkable(site().keepX, site().keepY + 2)!; for (let k = 0; k < n; k++) soldiers.push(spawnSoldierAt("militia", (at.x + 0.5) * TILE_SIZE, (at.y + 0.5) * TILE_SIZE, 0, { level: 1, gear: 1 })!.id); };
  const take = () => resolveTownCenterPlacement(site().keepX, site().keepY);

  // Taking it.
  const cap = populationCap(), grain = state.stock.grain ?? 0, before = colonists.size, houses = [...Array(1)].map(() => mine(TileType.House))[0];
  onFortKeepDestroyed(id);
  const store = site().stock.grain ?? 0;
  take();
  const s = site(), t = tc()!;
  const folk = C.folkOf(t, s);
  ok(s.captured && t.name === "Oakhurst" && s.owner?.clan === 0, `taken: a Town Center named ${t.name}`);
  ok(houses === 0 && mine(TileType.House) > 20 && mine(TileType.Tavern) === 1 && mine(TileType.FarmPlot) > 100, `its buildings are yours (${mine(TileType.House)} houses, tavern, ${mine(TileType.FarmPlot)} fields)`);
  ok(populationCap() > cap, `room for more people (${cap} -> ${populationCap()})`);
  ok(folk.length >= 4 && folk.length <= C.FOLK_MAX + 1 /* the new builder from home */ && colonists.size > before && folk.every((c) => c.person), `${folk.length} of its people stay`);
  const jobs = folk.filter((c) => c.kind !== "villager").map((c) => c.kind);
  ok(jobs.includes("farmer") || jobs.includes("artisan"), `at their own work (${jobs.join(", ")})`);
  ok(store > 0 && state.stock.grain === grain + store && s.stock.grain === 0, `${store} grain from its stores`);
  ok(state.townCenters.includes(home) && t.hold?.need && garrisonRows().find((r) => r.id === t.id)?.hold?.need === t.hold.need, `the Army window says to hold it (${t.hold!.need} soldiers, ${garrisonRows().find((r) => r.id === t.id)!.hold!.days} days)`);

  // Neglect, once.
  dawn();
  ok(C.folkOf(t, s).length === folk.length - C.FOLK_LEAVE_PER_DAWN && t.hold!.strikes === 1, "a dawn without soldiers: two leave");

  // Saved with it.
  const file = JSON.parse(saveText(saveFileFor("slot1")));
  applyWorld(file.state);
  ok(tc()?.hold?.strikes === 1 && site().captured && C.folkOf(tc()!, site()).length === folk.length - 2, "taken town, its people and the unrest survive a save");

  // Held.
  post(tc()!.hold!.need);
  const kept = C.folkOf(tc()!, site()).length;
  for (let d = 0; d < C.HOLD_DAYS + 1 && tc()!.hold; d++) dawn();
  ok(!tc()!.hold && C.folkOf(tc()!, site()).length === kept, "held with soldiers, it accepts you");
  for (const x of soldiers) colonists.delete(x);
  dawn();
  ok(tc() && C.folkOf(tc()!, site()).length === kept, "after that it needs no watching");

  // Another one, left alone, rises.
  const other = [...sites.values()].find((x) => standingTown(x) && x.id !== id)!;
  onFortKeepDestroyed(other.id);
  resolveTownCenterPlacement(other.keepX, other.keepY);
  const otc = () => state.townCenters.find((x) => x.x === other.keepX && x.y === other.keepY);
  const n0 = C.folkOf(otc()!, other).length, i = other.keepY * state.WORLD_TILES_X + other.keepX;
  for (let d = 0; d < C.HOLD_STRIKES; d++) dawn();
  ok(!otc() && !other.captured && other.cleared && other.owner === null && state.tiles[i] === TileType.RuinedKeep && ownerAt(i) === other.num, `${other.name}, left alone for ${C.HOLD_STRIKES} dawns, rises and is lost`);
  ok(![...colonists.values()].some((c) => c.postX >= other.x0 && c.postX <= other.x1 && c.postY >= other.y0 && c.postY <= other.y1) && !respawnQueue.some((q) => q.tx >= other.x0 && q.tx <= other.x1 && q.ty >= other.y0 && q.ty <= other.y1), "its people are gone, no empty posts are left to fill");
  resolveTownCenterPlacement(other.keepX, other.keepY);
  ok(otc() && other.captured && C.folkOf(otc()!, other).length < n0, `and can be taken again, with fewer people (${n0} -> ${C.folkOf(otc()!, other).length})`);
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
