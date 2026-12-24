// Q4b.7 supply caravans (supplyCaravans.ts), in-process: one leaves the nearest town at dawn for a host away, reaches it
// even if it has moved on, and may be raided: over many seeded trips more often on longer and on hostile roads. What a
// raided one carried is lost, or partly taken to the nearest camp. A save keeps those on the road.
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
const { applyDailyFoodConsumption } = await import("./src/colonists.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { worldRng } = await import("./src/abstract.js");
const { armySnapshot, handleTownLogistics } = await import("./src/townRecruit.js");
const { worldMapSnapshot } = await import("./src/worldMap.js");
const R = await import("./src/onRoad.js");
const { isAway, logisticsOf } = await import("./src/armyUpkeep.js");
const { raidOn, sendCaravan, stepSupplyCaravans } = await import("./src/supplyCaravans.js");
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
  const stock = () => { Object.assign(state.stock, { grain: 5000, meat: 0, fruit: 0, wood: 500, gold: 500 }); state.progress.items.herbs = [200, 0, 0]; };
  const put = (tx: number, ty: number) => { for (const c of men) { c.x = tx * TILE_SIZE; c.y = ty * TILE_SIZE; } };
  // Two dry spots well away from home, by where the host can be led.
  const sx = home.x < 256 ? 1 : -1, sy = home.y < 256 ? 1 : -1, a = findAdjacentWalkable(home.x + sx * 130, home.y + sy * 40)!, b = findAdjacentWalkable(home.x + sx * 170, home.y + sy * 90)!;
  const run = (until: () => boolean, days = 3) => { const end = state.cycleTick + days * GAME_DAY_TICKS; state.cycleTick = Math.ceil(state.cycleTick / TICK_RATE) * TICK_RATE; while (state.cycleTick < end && !until()) { state.cycleTick += TICK_RATE; stepSupplyCaravans(); } return until(); };

  // The dawn no longer fills the pack of a host away; a caravan brings it.
  stock(); put(a.x, a.y); l.pack = 20;
  assert(isAway(men[0]), "the host is away");
  applyDailyFoodConsumption();
  ok(l.pack < 20, `dawn takes from the pack and nothing appears in it (${l.pack} left)`);
  const grain = state.stock.grain;
  ok(run(() => R.supplyCaravans.size > 0, 2) && state.stock.grain < grain, `a caravan leaves: ${said.at(-1)}`);
  const v = [...R.supplyCaravans.values()][0], food = v.goods.food;
  const seen = worldMapSnapshot(p).places.find((x) => x.kind === "caravan"), row = armySnapshot(p).army.caravans[0];
  ok(seen?.seconds! > 0 && row.from === v.from && row.food === Math.floor(food), `shown on the map and the army screen: ${seen!.name}, ${seen!.seconds} s to go, ${seen!.risk}% risk`);
  const saved = JSON.parse(JSON.stringify(R.caravansForSave()));
  R.restoreCaravans(saved);
  ok(JSON.stringify(R.caravansForSave()) === JSON.stringify(saved), "a save keeps it");

  // It gets through, though the host has moved on.
  const w = R.supplyCaravans.get(v.id)!;
  w.raidAt = undefined;
  l.sentDay = 1e9; // no second one meanwhile
  put(b.x, b.y);
  const before = l.pack, first = w.start + w.path.at(-1)!.t;
  const hold = () => { l.sentDay = Math.floor(state.cycleTick / GAME_DAY_TICKS); const c = R.supplyCaravans.get(v.id); if (c) c.raidAt = undefined; return !c; };
  ok(run(hold, 6) && state.cycleTick > first && l.pack === Math.round((before + food) * 10) / 10, `it follows the host and brings ${food} food: ${said.at(-1)}`);

  // Held back, none leaves; let go, they do.
  l.pack = 0; stock();
  handleTownLogistics(p, undefined, undefined, false);
  run(() => false, 2);
  ok(!R.supplyCaravans.size && l.noCaravans, "held back, none leaves");
  handleTownLogistics(p, undefined, undefined, true);
  ok(run(() => R.supplyCaravans.size > 0, 2), "let go, the next leaves");

  // Raided: half to the camp near by, the rest lost.
  const r = [...R.supplyCaravans.values()][0], at = R.roadPosition(r, state.cycleTick + 200);
  const camp = [...sites.values()].find((s) => s.faction !== "human")!, old = { x: camp.keepX, y: camp.keepY, grain: camp.stock.grain ?? 0 }, pack = l.pack;
  Object.assign(camp, { keepX: Math.floor(at.x) + 10, keepY: Math.floor(at.y), cleared: false, captured: false });
  l.sentDay = Math.floor(state.cycleTick / GAME_DAY_TICKS);
  r.raidAt = state.cycleTick + 200;
  run(() => !R.supplyCaravans.has(r.id), 1);
  ok(l.pack === pack && camp.stock.grain === old.grain + Math.floor(r.goods.food / 2), `raided: ${said.at(-1)}`);
  Object.assign(camp, { keepX: old.x, keepY: old.y });

  // Many seeded trips: the rate rises with length and with hostile places on the way.
  const road = (tiles: number) => [{ x: 0, y: 0, t: 0 }, { x: tiles, y: 0, t: tiles * 10 }];
  const rate = (tiles: number, camps: number) => {
    const hz = Array.from({ length: camps }, (_, i) => ({ x: (tiles * (i + 1)) / (camps + 1), y: 5, r: 12, w: 8 }));
    let n = 0;
    for (let i = 0; i < 4000; i++) if (raidOn(road(tiles), hz, worldRng(i, tiles, camps)()).at !== undefined) n++;
    return { seen: n / 4000, told: raidOn(road(tiles), hz, 1).risk };
  };
  const len = [100, 400, 1200].map((t) => rate(t, 0)), foes = [0, 1, 3].map((c) => rate(400, c));
  const pc = (x: { seen: number }) => `${(x.seen * 100).toFixed(1)}%`;
  ok(len[0].seen < len[1].seen && len[1].seen < len[2].seen, `raided by length (100, 400, 1200 tiles): ${len.map(pc).join(", ")}`);
  ok(foes[0].seen < foes[1].seen && foes[1].seen < foes[2].seen, `raided by camps on the way (0, 1, 3 over 400 tiles): ${foes.map(pc).join(", ")}`);
  ok([...len, ...foes].every((x) => Math.abs(x.seen - x.told) < 0.03), "the chance told to the player is the rate seen");

  // At home none is sent.
  R.supplyCaravans.clear(); put(home.x + 3, home.y + 3);
  ok(!sendCaravan(clans[0]), "none for an army at home");
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
