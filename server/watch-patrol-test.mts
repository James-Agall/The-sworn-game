// Patrols share a zone's loop (server/src/watch.ts): a stretch each, at a stroll, help on the alarm; the right-click on
// the house (no zone named) takes everyone picked, followers too, up to what the house holds.
import assert from "node:assert/strict";
import { TILE_SIZE as T, TICK_RATE, TileType } from "@colony/shared/protocol";
import { WATCH_CAPACITY } from "@colony/shared/watch";
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, mobs, state } = await import("./src/state.js");
const { setTileClan, withClan } = await import("./src/clans.js");
const { setTile } = await import("./src/chunks.js");
const { tileIndex } = await import("./src/tiles.js");
const { spawnMobAt, spawnSoldierAt } = await import("./src/creative.js");
const { handleZoneEdit, watchZones } = await import("./src/zones.js");
const { handleWatchAction, watchBeat } = await import("./src/watch.js");
const { updateGuardColonist, unitStats } = await import("./src/units.js");

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
const tc = state.townCenters[0], x = tc.x + 6, y = tc.y + 6, dt = 1 / TICK_RATE;
const p = { id: "h", profileKey: "h", clan: 0, x: x * T, y: y * T, hp: 100, dead: false, view: null, socket: { readyState: 1, OPEN: 1, send() {} } } as never;

withClan(clans[0], () => {
  for (let yy = y - 4; yy < y + 22; yy++) for (let xx = x - 4; xx < x + 26; xx++) { setTile(tileIndex(xx, yy), TileType.Empty); setTileClan(tileIndex(xx, yy), 0); }
  mobs.clear();
  setTile(tileIndex(x, y), TileType.CityWatch);
  const man = () => spawnSoldierAt("militia", (x + 3.5) * T, (y + 1.5) * T, 0)!;
  const men = [man(), man(), man(), man()], ids = men.map((c) => c.id);
  const join = (who: string[], zoneId?: number) => handleWatchAction(p, { tileX: x, tileY: y, ids: who, op: "assign", ...(zoneId ? { zoneId } : {}) });
  assert.match(join(ids), /paint a Watch patrol zone/i);
  // A ring of road, 20 x 14.
  const tiles: number[] = [];
  for (let xx = x; xx <= x + 20; xx++) tiles.push(xx, y + 4, xx, y + 18);
  for (let yy = y + 5; yy < y + 18; yy++) tiles.push(x, yy, x + 20, yy);
  for (let i = 0; i < tiles.length; i += 2) setTile(tileIndex(tiles[i], tiles[i + 1]), TileType.Road);
  handleZoneEdit(p, { op: "paint", kind: "watch", tiles });
  const zone = watchZones(0)[0], L = zone.patrol!.route.length;
  assert.ok(L >= 40, `a loop (${L})`);
  men[0].follow = "h";
  const civilian = [...colonists.values()].find((c) => c.kind === "builder" || c.kind === "villager");
  const said = join(civilian ? [...ids, civilian.id] : ids);
  assert.match(said, /^4 soldiers on patrol/); if (civilian) assert.match(said, /1 cannot serve/);
  assert.ok(men.every((c) => c.watch?.zoneId === zone.id) && !men[0].follow, "all four, the follower too, on the nearest zone");
  console.log("PASS a right-click takes everyone picked, and says who could not");

  const run = (ticks: number, each?: () => void) => { for (let n = 0; n < ticks; n++) { state.cycleTick++; for (const c of men) if (colonists.has(c.id)) updateGuardColonist(c, dt); each?.(); } };
  const beats = men.map((c) => watchBeat(c, L));
  assert.equal(new Set(beats.map((b) => b.lo)).size, 4); assert.equal(beats.reduce((n, b) => n + b.hi - b.lo + 1, 0), L, "the loop is shared out whole");
  run(TICK_RATE * 40);
  const W = state.WORLD_TILES_X, route = zone.patrol!.route, seen = men.map(() => new Set<number>());
  let closest = Infinity, most = 0; const last = men.map((c) => [c.x, c.y]);
  run(TICK_RATE * 90, () => men.forEach((c, k) => {
    seen[k].add(Math.floor(c.y / T) * W + Math.floor(c.x / T));
    most = Math.max(most, Math.hypot(c.x - last[k][0], c.y - last[k][1]) / dt); last[k] = [c.x, c.y];
    for (let j = 0; j < k; j++) closest = Math.min(closest, Math.hypot(c.x - men[j].x, c.y - men[j].y) / T);
  }));
  men.forEach((c, k) => {
    const b = watchBeat(c, L), own = new Set(route.slice(b.lo, b.hi + 1));
    assert.ok([...seen[k]].every((i) => own.has(i)), `guard ${k} keeps to his stretch`);
    assert.ok([...own].filter((i) => seen[k].has(i)).length >= own.size - 1, `and walks all of it (${seen[k].size} of ${own.size})`);
  });
  // (Road ground quickens every step by a quarter.)
  assert.ok(most < unitStats(men[0]).speed * 0.6, `at a stroll (${most.toFixed(0)} of ${unitStats(men[0]).speed})`);
  console.log(`PASS four guards, four stretches of ${L} tiles, never nearer than ${closest.toFixed(1)} tiles, at ${Math.round(100 * most / unitStats(men[0]).speed)}% pace`);

  // One finds something: the others come, then go back to their own stretches.
  const at = men[0], foe = spawnMobAt("ogre", Math.floor(at.x / T), Math.floor(at.y / T) + 1)!;
  foe.hp = foe.maxHp = 1e6;
  const far = () => men.map((c) => Math.hypot(c.x - foe.x, c.y - foe.y) / T), before = far();
  run(TICK_RATE * 25);
  assert.ok(Math.max(...before) > 8 && far().every((d) => d < 4), `all at the fight (${before.map((d) => d.toFixed(0))} -> ${far().map((d) => d.toFixed(1))})`);
  mobs.delete(foe.id);
  run(TICK_RATE * 45); seen.forEach((s) => s.clear());
  run(TICK_RATE * 20, () => men.forEach((c, k) => seen[k].add(Math.floor(c.y / T) * W + Math.floor(c.x / T))));
  men.forEach((c, k) => { const b = watchBeat(c, L), own = new Set(route.slice(b.lo, b.hi + 1)); assert.ok([...seen[k]].every((i) => own.has(i)), `guard ${k} is back on his stretch`); });
  console.log("PASS one meets an enemy, all come, and all go back after");

  const more = Array.from({ length: 10 }, man);
  assert.match(join(more.map((c) => c.id)), new RegExp(`^${WATCH_CAPACITY - 4} soldiers on patrol.* 2 did not fit`));
  handleWatchAction(p, { tileX: x, tileY: y, ids: [ids[3]], op: "release" });
  state.cycleTick += TICK_RATE;
  assert.ok(!men[3].watch && watchBeat(men[0], L).parts === WATCH_CAPACITY - 1, "one leaves: shared out again");
  console.log("PASS a house holds twelve, and the loop is shared out again when one leaves");
});
process.exit(0);
