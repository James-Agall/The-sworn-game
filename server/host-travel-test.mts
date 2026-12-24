// Q4b.2 the host on the world map (hostTravel.ts), in-process on a seeded world: the way to another region goes round the
// sea and takes longer over hills; setting out takes the hero, followers and marching soldiers off the map together (who is
// too far away stays); the marker moves and arrives after its travel time, not before; on the road they still eat and are
// on the party screen; a save on the way keeps the journey; the host can turn and halt.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "1024";
const { TICK_RATE, TILE_SIZE } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, mobs, players, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { findAdjacentWalkable, isWalkableTile } = await import("./src/pathfinding.js");
const { armySoldiers, soldierUpkeep } = await import("./src/armyUpkeep.js");
const { followersInsideForSave } = await import("./src/followers.js");
const { armyRoster } = await import("./src/townRecruit.js");
const { applyWorld, saveFileFor, saveText } = await import("./src/saves.js");
const { campaignRegions, landCells, regionAt, worldMapSnapshot } = await import("./src/worldMap.js");
const { journeys } = await import("./src/onRoad.js");
const T = await import("./src/hostTravel.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(4242, (fn) => withClan(clans[0], fn));

withClan(clans[0], () => {
  const home = state.townCenters[0], start = findAdjacentWalkable(home.x, home.y)!;
  const said: string[] = [];
  const p = {
    id: "p", clan: 0, profileKey: "profile:p", x: (start.x + 0.5) * TILE_SIZE, y: (start.y + 0.5) * TILE_SIZE, hp: 100, dead: false, input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); } },
  } as unknown as Player;
  players.set(p.id, p);
  mobs.clear();
  const pass = (seconds: number) => { for (let i = 0; i < seconds * TICK_RATE; i++) { state.cycleTick++; T.stepHostTravel(); } };
  const tile = (q: { x: number; y: number }) => ({ x: Math.floor(q.x / TILE_SIZE), y: Math.floor(q.y / TILE_SIZE) });
  const men = Array.from({ length: 12 }, (_, i) => { const at = findAdjacentWalkable(start.x + (i % 4), start.y + Math.floor(i / 4))!; const c = spawnSoldierAt("knight", (at.x + 0.5) * TILE_SIZE, (at.y + 0.5) * TILE_SIZE, 0)!; if (i < 4) c.follow = p.profileKey; else c.marchWith = p.profileKey; return c; });
  const far = spawnSoldierAt("knight", (start.x + 0.5) * TILE_SIZE, (start.y + 0.5) * TILE_SIZE, 0)!;
  far.marchWith = p.profileKey;
  far.x += 200 * TILE_SIZE;
  const here = regionAt(start.x, start.y), others = campaignRegions().filter((r) => r.id !== here.id && r.land !== "sea");
  const by = (r: { x0: number; x1: number; y0: number; y1: number }) => Math.hypot((r.x0 + r.x1) / 2 - start.x, (r.y0 + r.y1) / 2 - start.y);
  others.sort((a, b) => by(a) - by(b));
  const near = others[0], away = others[others.length - 1];
  const a = T.travelView(p, near.id).plan!, b = T.travelView(p, away.id).plan!;
  ok(!a.blocked && !b.blocked && a.seconds > 20 && b.seconds > a.seconds * 1.5, `${near.name} is ${a.seconds} s (${a.hours} h) away, ${away.name} ${b.seconds} s (${b.hours} h)`);
  const { land, columns } = landCells();
  ok(b.path.slice(1, -1).every(([x, y]) => land[Math.floor(y / 32) * columns + Math.floor(x / 32)] !== "sea"), "the way never crosses the sea");
  const flat = T.planRoute({ x: 0, y: 0 }, { x: 20, y: 0 }, 100)!.at(-1)!.t;
  land[0] = "hills";
  ok(T.planRoute({ x: 0, y: 0 }, { x: 20, y: 0 }, 100)!.at(-1)!.t !== flat || flat === Math.round((20 * 32 / 100) * TICK_RATE * 1.5), "land sets the pace");

  // Setting out.
  T.handleHostTravel(p, near.id);
  const j = journeys.get(p.profileKey)!;
  ok(j.units.length === 12 && men.every((c) => !colonists.has(c.id)) && p.onRoad && p.dead, `said: ${said.at(-1)}`);
  ok(colonists.has(far.id) && !far.marchWith, "the one far away stays and stops marching");
  ok(worldMapSnapshot(p).host.soldiers === 12, "the map counts the 12 with you");
  const eaters = soldierUpkeep(followersInsideForSave()).filter((s) => men.includes(s.c));
  ok(eaters.length === 12 && eaters.every((s) => s.food > 0 && s.wage > 0), "on the road they eat and draw wages");
  ok(armyRoster(p).snap.members.filter((m) => m.place === "road").length === 12, "the party screen says: on the road");
  const total = j.path.at(-1)!.t / TICK_RATE;
  const x0 = p.x, y0 = p.y;
  pass(Math.floor(total / 2));
  ok(p.onRoad && Math.hypot(p.x - x0, p.y - y0) > 20 * TILE_SIZE && men[5].x === p.x, "half way along it, the marker has moved and the men with it");

  // A save on the way.
  const file = JSON.parse(saveText(saveFileFor("slot1"))), tick = state.cycleTick;
  journeys.clear(); p.onRoad = undefined; p.dead = false;
  applyWorld(file.state);
  mobs.clear();
  T.stepHostTravel();
  const k = journeys.get(p.profileKey)!;
  ok(k.units.length === 12 && k.units.every((c) => !colonists.has(c.id)) && p.onRoad && state.cycleTick === tick, "a save on the way keeps the host on the road");
  pass(total - Math.floor(total / 2) - 2);
  ok(p.onRoad, "2 s before its time it is not there yet");
  pass(4);
  const at = tile(p);
  ok(!p.onRoad && !p.dead && regionAt(at.x, at.y).id === near.id && !journeys.size, `then it is: ${said.at(-1)}`);
  const landed = k.units.map((c) => colonists.get(c.id)!);
  ok(landed.every((c) => c && isWalkableTile(tile(c).x, tile(c).y) && Math.hypot(c.x - p.x, c.y - p.y) < 12 * TILE_SIZE) && new Set(landed.map((c) => `${tile(c).x},${tile(c).y}`)).size === 12, "all 12 stand round the hero on ground of their own");
  ok(armySoldiers().length === 13 && landed.filter((c) => c.marchWith === p.profileKey).length === 8, "13 soldiers as before, 8 of them marching");

  // Turning, halting, and what keeps a host where it is.
  T.handleHostTravel(p, { x: home.x, y: home.y });
  pass(15);
  const mid = regionAt(tile(p).x, tile(p).y).name;
  T.handleHostTravel(p, away.id);
  ok(journeys.get(p.profileKey)!.region === away.id && journeys.get(p.profileKey)!.units.length === 12, said.at(-1)!);
  pass(5);
  T.handleHostTravel(p, null);
  ok(!p.onRoad && armySoldiers().length === 13, `${said.at(-1)} (was in ${mid})`);
  mobs.set("m", { id: "m", kind: "bandit", hp: 10, x: p.x + 5 * TILE_SIZE, y: p.y, groupId: null, siteId: null, passive: false } as never);
  T.handleHostTravel(p, near.id);
  ok(!p.onRoad && /too near/.test(said.at(-1)!), said.at(-1)!);
  mobs.clear();
  T.handleHostTravel(p, 999);
  T.handleHostTravel(p, { x: -5, y: 3 });
  T.handleHostTravel(p, "x");
  ok(!p.onRoad, "nonsense goes nowhere");
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
