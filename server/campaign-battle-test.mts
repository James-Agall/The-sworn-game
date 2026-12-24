// Q4b.3 into a region and back (hostTravel.ts, the distant simulation of abstract.ts / chunks.ts), in-process with the
// whole simulation running: a region left behind falls asleep and runs in its light form; a day later its buildings, its
// garrison and stores are as they should be, nothing is doubled or lost, and the home town has worked on. A battle
// started on the world map (a camp; a band that is followed as it marches; a band that bars the road) sets the host down
// facing the foe on the region's own ground and is fought there.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "1024";
const { TICK_RATE, TILE_SIZE, TileType, isGateTile } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, mobs, parkedMobs, players, sites, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { findAdjacentWalkable } = await import("./src/pathfinding.js");
const { auditWorld } = await import("./src/abstract.js");
const { ChunkState, chunkStateAtPixel } = await import("./src/chunks.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { regionAt, worldMapSnapshot } = await import("./src/worldMap.js");
const { musterRaidGroup, spawnWarband, warbandTile, warbands } = await import("./src/warbands.js");
const { journeys } = await import("./src/onRoad.js");
const { stepSimulation } = await import("./src/sim.js");
const T = await import("./src/hostTravel.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(4242, (fn) => withClan(clans[0], fn));
const home = state.townCenters[0], start = findAdjacentWalkable(home.x, home.y)!, said: string[] = [];
const p = {
  id: "p", clan: 0, profileKey: "profile:p", x: (start.x + 0.5) * TILE_SIZE, y: (start.y + 0.5) * TILE_SIZE, hp: 100, dead: false, input: { dx: 0, dy: 0 }, view: null,
  attackCooldownTicks: 0, poisonTicksRemaining: 0, color: 0, creativeGod: true,
  socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); } },
} as unknown as Player;
players.set(p.id, p);
state.testRaidsDisabled = true;
withClan(clans[0], () => { state.stock.grain = 500; state.stock.gold = 2000; });
const go = (to: unknown, attack?: string) => withClan(clans[0], () => T.handleHostTravel(p, to, attack));
const run = (ticks: number, until?: () => boolean) => { for (let i = 0; i < ticks && !until?.(); i++) stepSimulation(); };
const travel = () => run(20 * 60 * TICK_RATE, () => !journeys.size);
const at = () => ({ x: Math.floor(p.x / TILE_SIZE), y: Math.floor(p.y / TILE_SIZE) });
const muster = (n: number) => { const t = at(); return Array.from({ length: n }, (_, i) => { const q = findAdjacentWalkable(t.x + (i % 5) - 2, t.y + Math.floor(i / 5))!; const c = spawnSoldierAt("knight", (q.x + 0.5) * TILE_SIZE, (q.y + 0.5) * TILE_SIZE, 0, { level: 5 })!; c.marchWith = p.profileKey; return c; }); };
muster(20);

// ---- a town visited, left for a day, and visited again ----
const dist = (s: { keepX: number; keepY: number }) => Math.hypot(s.keepX - home.x, s.keepY - home.y);
const town = [...sites.values()].filter((s) => s.faction === "human" && dist(s) > 230 && dist(s) < 420).sort((a, b) => dist(a) - dist(b))[0];
const look = () => {
  const n = { buildings: 0, garrison: 0 };
  for (let y = town.y0; y <= town.y1; y++) for (let x = town.x0; x <= town.x1; x++) if (![TileType.Empty, TileType.Tree].includes(state.tiles[y * state.WORLD_TILES_X + x])) n.buildings++;
  for (const m of [...mobs.values(), ...parkedMobs.values()]) if (m.siteId === town.id && m.hp > 0) n.garrison++;
  return n;
};
const awake = () => chunkStateAtPixel((town.keepX + 0.5) * TILE_SIZE, (town.keepY + 0.5) * TILE_SIZE);
go({ x: town.keepX, y: town.keepY });
travel();
run(3 * TICK_RATE);
const t0 = at();
ok(!p.dead && Math.hypot(t0.x - town.keepX, t0.y - town.keepY) < 60 && awake() === ChunkState.Active, `the host stands before ${town.name} (${regionAt(t0.x, t0.y).name}) and the town is awake`);
const before = look(), people = colonists.size, day0 = state.cycleTick;
ok(before.buildings > 20 && before.garrison > 0, `${before.buildings} tiles of buildings, a garrison of ${before.garrison}`);
go({ x: home.x, y: home.y });
travel();
run(40 * TICK_RATE);
ok(awake() === ChunkState.Cold, "the region sleeps once the host is home");
const wood = clans[0].stock.wood + clans[0].stock.grain;
run(GAME_DAY_TICKS - (state.cycleTick - day0));
ok(colonists.size >= people - 1 && clans[0].stock.wood + clans[0].stock.grain !== wood, `home has lived on meanwhile: ${colonists.size} people, its stores moved from ${wood} to ${clans[0].stock.wood + clans[0].stock.grain}`);
go({ x: town.keepX, y: town.keepY });
travel();
run(5 * TICK_RATE);
const after = look(), audit = auditWorld();
ok(after.buildings === before.buildings && after.garrison >= before.garrison - 2 && after.garrison <= before.garrison + 6, `back after ${((state.cycleTick - day0) / GAME_DAY_TICKS).toFixed(1)} days: ${after.buildings} tiles of buildings, a garrison of ${after.garrison}`);
ok(audit.ok, `nothing doubled or lost${audit.ok ? "" : `: ${audit.problems.slice(0, 3).join("; ")}`}`);

// ---- battles ----
const soldiers = () => [...colonists.values()].filter((c) => c.marchWith === p.profileKey).length;
const camp = [...sites.values()].filter((s) => s.faction !== "human" && !s.cleared && dist(s) > 150).sort((a, b) => a.garrison - b.garrison || dist(a) - dist(b))[0];
camp.sighted = false;
go(0, camp.id);
ok(!journeys.size && /nobody there/.test(said.at(-1)!), "a camp nobody has seen can't be marched on");
camp.sighted = true;
go(0, camp.id);
ok(journeys.get(p.profileKey)?.attack === camp.id, said.at(-1)!);
travel();
ok(worldMapSnapshot(p).host.battle && Math.hypot(at().x - camp.keepX, at().y - camp.keepY) < 60, said.at(-1)!);
const foes = () => [...mobs.values()].filter((m) => m.siteId === camp.id && m.hp > 0).length;
const had = foes() + [...parkedMobs.values()].filter((m) => m.siteId === camp.id).length;
const gates = () => { let n = 0; for (let y = camp.y0; y <= camp.y1; y++) for (let x = camp.x0; x <= camp.x1; x++) if (isGateTile(state.tiles[y * state.WORLD_TILES_X + x])) n++; return n; };
const gates0 = gates(), since = () => Math.round((state.cycleTick - p.battleAt!) / TICK_RATE);
run(4 * 60 * TICK_RATE, () => gates() < gates0);
ok(gates0 === 1 && gates() === 0, `the army has the gate down after ${since()} s`);
run(4 * 60 * TICK_RATE, () => foes() < had / 2);
ok(foes() < had / 2, `and is inside by ${since()} s: ${foes()} of ${had} defenders left`);

// A band on the march, followed.
for (const m of [...mobs.values()]) if (Math.hypot(m.x - p.x, m.y - p.y) < 60 * TILE_SIZE) mobs.delete(m.id);
warbands.clear();
const band = spawnWarband({ faction: "bandit", size: 8, at: findAdjacentWalkable(Math.min(900, at().x + 120), at().y)! });
assert(typeof band !== "string", String(band));
band.sighted = true;
const from = warbandTile(band);
go(0, band.id);
ok(journeys.get(p.profileKey)?.attack === band.id, said.at(-1)!);
travel();
const moved = warbandTile(band);
ok(worldMapSnapshot(p).host.battle && Math.hypot(at().x - moved.x, at().y - moved.y) <= 40, `${said.findLast((s) => s.startsWith("Battle"))}; it had gone ${Math.round(Math.hypot(moved.x - from.x, moved.y - from.y))} tiles`);
const enemies = () => [...mobs.values()].filter((m) => m.band === `w:${band.id}` && m.hp > 0).length;
ok(!warbands.has(band.id) && enemies() === 8, "the band stands and turns to fight on the ground, all 8 of them");
run(120 * TICK_RATE, () => enemies() <= 2);
ok(enemies() <= 2 && soldiers() >= 15, `the battle is fought there: ${enemies()} of 8 left after ${since()} s, ${soldiers()} of the army stand`);

// A strong band bars the road, a weak one does not.
for (const m of [...mobs.values()]) if (Math.hypot(m.x - p.x, m.y - p.y) < 60 * TILE_SIZE) mobs.delete(m.id);
const bar = (size: number) => {
  warbands.clear();
  go({ x: home.x, y: home.y });
  const j = journeys.get(p.profileKey)!, mid = j.path[2], b = spawnWarband({ faction: "orc", size, at: findAdjacentWalkable(Math.floor(mid.x), Math.floor(mid.y))! });
  assert(typeof b !== "string", String(b));
  // It stands still for the test.
  b.route = Array.from({ length: 100 }, () => b.route[0]);
  const stay = warbandTile(b);
  run(20 * 60 * TICK_RATE, () => { b.idx = 0; return !journeys.size; });
  return Math.hypot(at().x - stay.x, at().y - stay.y);
};
muster(6);
const men = soldiers(), heard = said.length, gap = bar(3), since3 = said.slice(heard);
ok(gap > 30 && since3.some((s) => /arrives/.test(s)) && !since3.some((s) => s.startsWith("Battle")), `3 greenskins don't stop ${men} soldiers (${Math.round(gap)} tiles off; ${since3.slice(-3).join(" | ")})`);
go({ x: town.keepX, y: town.keepY });
warbands.clear();
travel();
ok(bar(24) < 40 && said.some((s) => /Battle: your host meets a greenskin warband of 24/.test(s)), said.findLast((s) => s.startsWith("Battle"))!);
// Raiders loose on the ground bar it as well.
for (const m of [...mobs.values()]) if (Math.hypot(m.x - p.x, m.y - p.y) < 60 * TILE_SIZE) mobs.delete(m.id);
warbands.clear();
go({ x: home.x, y: home.y });
const road = journeys.get(p.profileKey)!.path[1], spot = findAdjacentWalkable(Math.floor(road.x), Math.floor(road.y))!;
withClan(clans[0], () => musterRaidGroup(spot, Array.from({ length: 20 }, () => "goblin" as const), "greenskinWarband", "north", Infinity));
travel();
ok(/^Battle: your host meets \d+ raiders/.test(said.findLast((s) => s.startsWith("Battle"))!), said.findLast((s) => s.startsWith("Battle"))!);
console.log(`ALL PASS (${passed})`);
process.exit(0);
