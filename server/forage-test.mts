// Q4b.8 foraging (forage.ts), in-process: a host at rest gathers food into its pack; the town of the region is angered by
// what is taken; a region with a town of your own costs nothing; a region runs bare and grows back; winter gives less.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { TILE_SIZE, TICK_RATE } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, mobs, players, sites, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { findAdjacentWalkable } = await import("./src/pathfinding.js");
const { relationOf } = await import("./src/sites.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { DAYS_PER_SEASON } = await import("@colony/shared/calendar");
const { campaignRegions, regionAt } = await import("./src/worldMap.js");
const { calendarNow } = await import("./src/today.js");
const { logisticsOf, sanitizeLogistics } = await import("./src/armyUpkeep.js");
const F = await import("./src/forage.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(4242, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const home = state.townCenters[0], said: string[] = [];
  const p = { id: "p", clan: 0, profileKey: "profile:p", x: 0, y: 0, hp: 100, dead: false, input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); } } } as unknown as Player;
  players.set(p.id, p);
  mobs.clear(); colonists.clear();
  const ground = findAdjacentWalkable(home.x, home.y + 4)!;
  const men = Array.from({ length: 20 }, () => { const c = spawnSoldierAt("spearman", ground.x * TILE_SIZE + 16, ground.y * TILE_SIZE + 16, 0)!; c.marchWith = p.profileKey; return c; });
  const put = (tx: number, ty: number) => { for (const u of [p, ...men]) { u.x = tx * TILE_SIZE; u.y = ty * TILE_SIZE; } };
  const l = logisticsOf();
  l.wagons = 5;
  const out = (days = 1) => { state.cycleTick = Math.ceil(state.cycleTick / TICK_RATE) * TICK_RATE; const end = state.cycleTick + days * GAME_DAY_TICKS; while (l.forage && state.cycleTick < end) { state.cycleTick += TICK_RATE; mobs.clear(); F.stepForage(); } };
  const ownRegion = regionAt(home.x, home.y);
  const inside = (r: typeof ownRegion, far: { x: number; y: number }) => [[r.x0 + 20, r.y0 + 20], [r.x1 - 20, r.y0 + 20], [r.x0 + 20, r.y1 - 20], [r.x1 - 20, r.y1 - 20]].sort((a, b) => Math.hypot(b[0] - far.x, b[1] - far.y) - Math.hypot(a[0] - far.x, a[1] - far.y))[0];
  // A town's region: a human town, put there if the world has none outside the home region.
  const theirs = campaignRegions().find((r) => r.id !== ownRegion.id && r.land !== "sea" && F.regionOwner(r, 0).town) ?? (() => {
    const r = campaignRegions().find((q) => q.id !== ownRegion.id && q.land !== "sea")!, s = [...sites.values()].find((q) => q.faction === "human")!;
    Object.assign(s, { keepX: r.x0 + 60, keepY: r.y0 + 60 });
    return r;
  })();
  const town = F.regionOwner(theirs, 0).town!;
  town.sighted = true;

  // Another's region.
  put(...(inside(theirs, home) as [number, number]));
  const before = relationOf(0, town.id), told = F.forageView(p)!;
  ok(told.food > 0 && told.anger > 0 && told.town === town.name && !told.blocked, `the offer: about ${told.food} food in ${told.hours} hours, angers ${told.town} by ${told.anger}`);
  F.handleForage(p, true);
  assert(l.forage, said.at(-1));
  ok(F.forageView(p)!.seconds! > 60, `they are out for ${F.forageView(p)!.seconds} s`);
  const kept = sanitizeLogistics(JSON.parse(JSON.stringify(l)))!;
  assert.deepEqual(kept.forage, l.forage);
  out();
  const after = relationOf(0, town.id);
  ok(Math.abs(l.pack - told.food) <= 1.5 && Math.round(before - after) === told.anger, `${said.filter((s) => /foragers are back/.test(s)).at(-1)}: pack ${l.pack}, relation ${before} to ${after}`);

  // Your own region: no cost to anyone.
  put(...(inside(ownRegion, home) as [number, number]));
  const all = () => JSON.stringify(state.clan.relations), rel = all(), pack = l.pack, mine = F.forageView(p)!;
  ok(mine.own && mine.anger === 0 && !mine.blocked, `your own region: about ${mine.food} food, nobody angered`);
  F.handleForage(p, true); out();
  ok(l.pack > pack + mine.food - 2 && all() === rel, `${said.at(-1)}; no relation changed`);

  // Called back early: what was found stays, the anger goes by it.
  put(...(inside(theirs, home) as [number, number]));
  const r0 = relationOf(0, town.id), p0 = l.pack;
  F.handleForage(p, true);
  for (let i = 0; i < 20; i++) { state.cycleTick += TICK_RATE; F.stepForage(); }
  F.handleForage(p, false);
  ok(!l.forage && l.pack > p0 && r0 - relationOf(0, town.id) < told.anger && r0 > relationOf(0, town.id), `called back: ${said.filter((s) => /called back/.test(s)).at(-1)}`);

  // Bare in the end, then it grows back.
  let goes = 0;
  while (F.regionFood(theirs) >= 1 && goes++ < 60) { l.pack = 0; F.handleForage(p, true); out(); }
  F.handleForage(p, true);
  ok(!l.forage && /picked bare/.test(said.at(-1)!), `after ${goes} goes: ${said.at(-1)}`);
  state.cycleTick += 5 * GAME_DAY_TICKS;
  ok(F.regionFood(theirs) > 50, `five days later ${Math.round(F.regionFood(theirs))} food has grown back`);
  // Winter.
  l.foraged = {}; l.pack = 0;
  while (calendarNow().season !== 1) state.cycleTick += DAYS_PER_SEASON * GAME_DAY_TICKS;
  const summer = F.forageView(p)!.food;
  while (calendarNow().season !== 3) state.cycleTick += DAYS_PER_SEASON * GAME_DAY_TICKS;
  const winter = F.forageView(p)!.food;
  ok(winter * 2 < summer, `summer ${summer} food, winter ${winter}`);
  // A home army doesn't, nor a hero alone.
  put(home.x + 3, home.y + 3); F.handleForage(p, true);
  ok(!l.forage && /away from home/.test(said.at(-1)!), said.at(-1)!);
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
