// People walk over a blueprint until the building stands (then whoever is inside steps out); a wall is raised to a
// rampart where it stands; a Tower keeps its surroundings in sight.
import assert from "node:assert/strict";
import { TILE_SIZE as T, TileType, VISION_RADIUS_TOWER } from "@colony/shared/protocol";
import { BUILD_COSTS } from "@colony/shared/buildings";
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { buildingHp, clans, constructionSites, players, state } = await import("./src/state.js");
const { setTileClan, withClan } = await import("./src/clans.js");
const { setTile } = await import("./src/chunks.js");
const { resourceKey, tileIndex, tileOfPixel } = await import("./src/tiles.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { bodyFitsPixel, findPath, isWalkableTile } = await import("./src/pathfinding.js");
const { handlePlaceStructure, handleSetTile, startConstruction, updateConstructionSites } = await import("./src/construction.js");
const { updateVision } = await import("./src/net.js");
const { inLiveVision, stampLiveVision } = await import("./src/orders.js");

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
const tc = state.townCenters[0], x = tc.x + 6, y = tc.y + 6, said: string[] = [];
const p = { id: "h", profileKey: "h", clan: 0, x: (x - 2) * T, y: (y - 2) * T, hp: 100, dead: false, view: null, socket: { readyState: 1, OPEN: 1, send(s: string) { said.push(JSON.parse(s).text); } } } as never;
const at = (tx: number, ty: number) => state.tiles[tileIndex(tx, ty)];

withClan(clans[0], () => {
  for (let yy = y - 4; yy < y + 12; yy++) for (let xx = x - 4; xx < x + 16; xx++) { setTile(tileIndex(xx, yy), TileType.Empty); setTileClan(tileIndex(xx, yy), 0); }
  state.instantBuild = false; state.testUnlockAll = true;
  for (const k of ["wood", "rock", "iron", "gold"] as const) state.stock[k] = 9999;
  const done = () => { state.cycleTick++; for (const s of constructionSites.values()) s.progress = s.totalTicks; updateConstructionSites(); state.cycleTick++; };

  // A two by two house: its blueprint is open, all four tiles.
  handleSetTile(p, x, y, TileType.CityWatch, true);
  assert.equal(at(x, y), TileType.ConstructionSite, said.join()); assert.equal(at(x + 1, y + 1), TileType.BuildingPart);
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) assert.ok(isWalkableTile(x + dx, y + dy), `${dx},${dy} open`);
  assert.equal(findPath({ x: x - 1, y }, { x: x + 2, y })?.length, 3, "straight across it");
  assert.ok(bodyFitsPixel((x + 1) * T, (y + 1) * T, 10, true), "the hero's body fits in the middle of it");
  const man = spawnSoldierAt("militia", (x + 1.5) * T, (y + 0.5) * T, 0)!, hero = p as { x: number; y: number };
  hero.x = (x + 0.5) * T; hero.y = (y + 1.5) * T;
  players.set("h", p);
  done();
  assert.equal(at(x, y), TileType.CityWatch);
  for (const b of [man, hero]) { const t = tileOfPixel(b.x, b.y); assert.ok(isWalkableTile(t.x, t.y) && (t.x < x || t.x > x + 1 || t.y < y || t.y > y + 1), "stepped out of the finished house"); }
  assert.ok(!isWalkableTile(x, y) && !isWalkableTile(x + 1, y + 1), "and it is shut now");
  setTile(tileIndex(x + 8, y), TileType.IronOre); startConstruction(x + 8, y, TileType.IronMinePost, TileType.IronOre, false); state.cycleTick++;
  assert.ok(!isWalkableTile(x + 8, y), "a mine's blueprint is still its rock"); done();
  console.log("PASS blueprints are open ground until the building stands, and nobody is walled into it");

  // Walls to ramparts, in one drag.
  const row = [0, 1, 2].map((k) => [x + k, y + 5]);
  row.forEach(([a, b]) => { setTile(tileIndex(a, b), TileType.StoneWall); setTileClan(tileIndex(a, b), 0); });
  buildingHp.set(resourceKey(x, y + 5), 50);
  const rock = state.stock.rock; said.length = 0;
  handlePlaceStructure(p, TileType.Rampart, row.flat());
  assert.ok(row.every(([a, b]) => at(a, b) === TileType.StoneWall && constructionSites.get(resourceKey(a, b))?.upgrade), "the wall stands while it is raised");
  assert.match(said.join(), /3 blueprints placed/); assert.doesNotMatch(said.join(), /refused/);
  const each = (BUILD_COSTS[TileType.Rampart] as { rock: number }).rock - (BUILD_COSTS[TileType.StoneWall] as { rock: number }).rock;
  assert.equal(rock - state.stock.rock, 3 * Math.max(1, each), "the wall's own stone counts");
  done();
  assert.ok(row.every(([a, b]) => at(a, b) === TileType.Rampart) && !buildingHp.has(resourceKey(x, y + 5)), "three ramparts, whole");
  setTile(tileIndex(x, y + 7), TileType.House); handlePlaceStructure(p, TileType.Rampart, [x, y + 7]);
  assert.equal(at(x, y + 7), TileType.House, "only walls");
  console.log("PASS a wall is raised to a rampart where it stands, for the difference");

  // A Tower sees.
  const far = { x: (x + 2 + VISION_RADIUS_TOWER - 1) * T, y: (y + 9) * T };
  for (const q of [p as { x: number; y: number }]) { q.x = (x - 3) * T; q.y = y * T; }
  state.explored.fill(0); updateVision(); stampLiveVision();
  const before = inLiveVision(far.x, far.y);
  handleSetTile(p, x + 2, y + 9, TileType.Tower, true); stampLiveVision();
  assert.equal(inLiveVision(far.x, far.y), before, "not while it is a blueprint");
  done(); updateVision(); stampLiveVision();
  const t = tileOfPixel(far.x, far.y);
  assert.ok(!before && inLiveVision(far.x, far.y) && state.explored[tileIndex(t.x, t.y)], "a standing Tower shows the land round it");
  setTile(tileIndex(x + 2, y + 9), TileType.Empty); stampLiveVision();
  assert.ok(!inLiveVision(far.x, far.y), "and no longer once it is down");
  console.log(`PASS a Tower keeps ${VISION_RADIUS_TOWER} tiles round it in sight`);
});
process.exit(0);
