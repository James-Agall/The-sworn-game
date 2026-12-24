// Q4b.11 weather and seasons on campaign, in-process over several world seeds: the same march takes longer and eats more in
// winter than in summer; a caravan in mud or snow arrives later; the party screen's days of food show it; the weather
// turning on the way changes the time left.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { TILE_SIZE, TICK_RATE } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, mobs, players, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { findAdjacentWalkable } = await import("./src/pathfinding.js");
const { applyDailyFoodConsumption } = await import("./src/colonists.js");
const { GAME_DAY_TICKS, ROAD_SLOW } = await import("./src/constants.js");
const { armySnapshot } = await import("./src/townRecruit.js");
const { campaignRegions } = await import("./src/worldMap.js");
const R = await import("./src/onRoad.js");
const { logisticsOf, soldierRation } = await import("./src/armyUpkeep.js");
const T = await import("./src/hostTravel.js");
const { calendarDayNow, roadsNow } = await import("./src/today.js");
const { setCalendar } = await import("./src/calendar.js");
const { sendCaravan, stepSupplyCaravans } = await import("./src/supplyCaravans.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(4242, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const home = state.townCenters[0], said: string[] = [];
  const p = { id: "p", clan: 0, profileKey: "profile:p", x: home.x * TILE_SIZE, y: home.y * TILE_SIZE, hp: 100, dead: false, input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); } } } as unknown as Player;
  players.set(p.id, p);
  mobs.clear();
  const men = Array.from({ length: 12 }, (_, i) => { const at = findAdjacentWalkable(home.x + (i % 6), home.y + 4)!; const c = spawnSoldierAt("spearman", at.x * TILE_SIZE, at.y * TILE_SIZE, 0)!; c.marchWith = p.profileKey; return c; });
  for (const c of [...colonists.values()]) if (!men.includes(c)) colonists.delete(c.id);
  const l = logisticsOf();
  const goal = campaignRegions().filter((r) => r.land !== "sea" && r.land !== "lake").map((r) => ({ r, d: Math.hypot((r.x0 + r.x1) / 2 - home.x, (r.y0 + r.y1) / 2 - home.y) })).sort((a, b) => b.d - a.d)[0].r;
  const from = findAdjacentWalkable(home.x, home.y + 4)!;
  const put = (x: number, y: number) => { for (const u of [p, ...men]) { u.x = x * TILE_SIZE; u.y = y * TILE_SIZE; } };
  const home1 = () => { for (const j of R.journeys.values()) for (const c of j.units) { colonists.set(c.id, c); c.marchWith = p.profileKey; } R.journeys.clear(); p.dead = false; p.onRoad = undefined; put(from.x, from.y); };
  const sky = (kind: "clear" | "rain" | "snow") => { state.weatherOverride = { day: calendarDayNow(), kind }; };
  // One march there: ticks on the road, and the food eaten, a day at a time.
  const march = () => {
    home1();
    T.handleHostTravel(p, goal.id);
    const j = R.journeys.get(p.profileKey)!;
    assert(j, said.at(-1));
    const start = state.cycleTick;
    l.pack = 100000;
    while (R.journeys.size && state.cycleTick - start < 40 * GAME_DAY_TICKS) {
      state.cycleTick += TICK_RATE - (state.cycleTick % TICK_RATE);
      mobs.clear();
      T.stepHostTravel();
      // The daily ration spread over the day, so that marches shorter than a day can be told apart.
      for (const c of men) l.pack -= (soldierRation(c) * TICK_RATE) / GAME_DAY_TICKS;
    }
    return { seconds: (state.cycleTick - start) / TICK_RATE, food: 100000 - l.pack };
  };
  // Summer against winter, for five seeds of the weather.
  const sum = { summer: { seconds: 0, food: 0 }, winter: { seconds: 0, food: 0 } };
  const salt = state.worldNoiseSalt;
  state.weatherOverride = null;
  for (let i = 0; i < 5; i++) {
    state.worldNoiseSalt = salt + i * 7919;
    const one = {} as typeof sum;
    for (const [name, season] of [["summer", 1], ["winter", 3]] as const) {
      setCalendar(season, 2);
      one[name] = march();
      sum[name].seconds += one[name].seconds; sum[name].food += one[name].food;
    }
    assert(one.winter.seconds > one.summer.seconds && one.winter.food > one.summer.food, `seed ${i}: ${JSON.stringify(one)}`);
  }
  state.worldNoiseSalt = salt;
  ok(true, `the same march, five seeds: summer ${Math.round(sum.summer.seconds / 5)} s and ${Math.round(sum.summer.food * 2) / 10} food, winter ${Math.round(sum.winter.seconds / 5)} s and ${Math.round(sum.winter.food * 2) / 10} food`);

  // A caravan by the weather.
  const stock = () => { Object.assign(state.stock, { grain: 5000, wood: 500 }); state.progress.items.herbs = [200, 0, 0]; };
  home1();
  const far = { x: Math.floor((goal.x0 + goal.x1) / 2), y: Math.floor((goal.y0 + goal.y1) / 2) };
  const trip = (season: number, kind: "clear" | "rain" | "snow") => {
    setCalendar(season, 3); sky(kind);
    put(far.x, far.y); stock(); l.pack = 0; R.supplyCaravans.clear();
    const v = sendCaravan(clans[0])!;
    assert(v, "no caravan");
    return { roads: roadsNow(), seconds: v.path.at(-1)!.t / TICK_RATE };
  };
  const dry = trip(1, "clear"), mud = trip(1, "rain"), snow = trip(3, "snow");
  ok(dry.roads === "dry" && mud.roads === "mud" && snow.roads === "snow" && mud.seconds > dry.seconds && snow.seconds > mud.seconds, `a caravan: ${[dry, mud, snow].map((t) => `${t.roads} ${Math.round(t.seconds)} s`).join(", ")}`);

  // Rain begins half-way: the rest takes longer, from where it is.
  setCalendar(1, 3); sky("clear");
  const w = [...R.supplyCaravans.values()][0];
  R.supplyCaravans.clear();
  const v = sendCaravan(clans[0])!;
  R.supplyCaravans.set(v.id, v);
  v.raidAt = undefined; l.sentDay = Math.floor(state.cycleTick / GAME_DAY_TICKS);
  const half = Math.round(v.path.at(-1)!.t / 2), slow = ROAD_SLOW[roadsNow()].caravan;
  state.cycleTick = Math.ceil((state.cycleTick + half) / TICK_RATE) * TICK_RATE;
  const was = R.roadPosition(v, state.cycleTick), left = v.start + v.path.at(-1)!.t - state.cycleTick;
  sky("rain");
  l.sentDay = Math.floor(state.cycleTick / GAME_DAY_TICKS);
  stepSupplyCaravans();
  const now = R.roadPosition(v, state.cycleTick), after = v.start + v.path.at(-1)!.t - state.cycleTick;
  ok(w && after > left * 1.3 && Math.hypot(now.x - was.x, now.y - was.y) < 0.01 && Math.abs(after / left - ROAD_SLOW[roadsNow()].caravan / slow) < 0.02, `rain begins half-way: ${Math.round(left / TICK_RATE)} s to go becomes ${Math.round(after / TICK_RATE)} s`);

  // The party screen.
  const shown = (season: number) => { setCalendar(season, 3); sky("clear"); put(far.x, far.y); l.pack = 100; const a = armySnapshot(p).army; return { days: a.supplies[0].days!, roads: a.roads }; };
  const s = shown(1), n = shown(3);
  ok(s.days > n.days && s.roads.kind === "dry" && n.roads.food === 1.25 && n.roads.host > 1, `100 food: ${s.days} days in summer, ${n.days} in winter; ${n.roads.kind} roads, host x${n.roads.host}, caravans x${n.roads.caravan}`);
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
