// Q4b.5 the host's full kit (armyUpkeep.ts), in-process: packed on leaving home, used daily by the soldiers away, a
// quartermaster saves on all of it, wounded are healed while there is medicine, gear wears without repair kits, archers
// weaken without ammunition, and an overloaded host takes longer on the world map.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { TILE_SIZE, TileType } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, heroProfiles, mobs, players, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { setTile } = await import("./src/chunks.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { spawnHeroColonist } = await import("./src/heroes.js");
const { findAdjacentWalkable } = await import("./src/pathfinding.js");
const { applyDailyFoodConsumption } = await import("./src/colonists.js");
const { setPartyRole } = await import("./src/partyLife.js");
const { heroRoleLevel } = await import("./src/companionRoles.js");
const { spoilsOfClan } = await import("./src/spoilsData.js");
const { unitStats } = await import("./src/units.js");
const { armySnapshot, handleTownLogistics } = await import("./src/townRecruit.js");
const { HERO_KEY_PREFIX } = await import("./src/constants.js");
const { campaignRegions, regionAt } = await import("./src/worldMap.js");
const { journeys } = await import("./src/onRoad.js");
const { logisticsOf } = await import("./src/armyUpkeep.js");
const T = await import("./src/hostTravel.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(4242, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const home = state.townCenters[0], start = findAdjacentWalkable(home.x, home.y)!, said: string[] = [];
  const p = {
    id: "p", clan: 0, profileKey: "profile:p", x: (start.x + 0.5) * TILE_SIZE, y: (start.y + 0.5) * TILE_SIZE, hp: 100, dead: false, input: { dx: 0, dy: 0 },
    socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); } },
  } as unknown as Player;
  players.set(p.id, p);
  mobs.clear();
  for (let r = 6, put = false; !put; r++) if (state.tiles[(home.y + r) * state.WORLD_TILES_X + home.x] === TileType.Empty) { setTile((home.y + r) * state.WORLD_TILES_X + home.x, TileType.Blacksmith); put = true; }
  const men = Array.from({ length: 30 }, (_, i) => {
    const at = findAdjacentWalkable(start.x + (i % 6), start.y + Math.floor(i / 6))!;
    const c = spawnSoldierAt(i < 10 ? "archer" : "spearman", (at.x + 0.5) * TILE_SIZE, (at.y + 0.5) * TILE_SIZE, 0)!;
    c.marchWith = p.profileKey;
    return c;
  });
  const l = logisticsOf(), sp = spoilsOfClan(clans[0]);
  const stock = () => { Object.assign(state.stock, { grain: 5000, meat: 0, fruit: 0, wood: 500, gold: 500 }); state.progress.items.herbs = [200, 0, 0]; };
  const kit = () => ({ food: Math.round(l.pack * 10) / 10, ammo: l.ammo ?? 0, kits: sp.kits ?? 0, medicine: l.medicine ?? 0 });
  const rows = () => armySnapshot(p).army;
  const here = regionAt(start.x, start.y), mid = (r: { x0: number; x1: number; y0: number; y1: number }) => Math.hypot((r.x0 + r.x1) / 2 - start.x, (r.y0 + r.y1) / 2 - start.y);
  const goal = campaignRegions().filter((r) => r.id !== here.id && r.land !== "sea").sort((a, b) => mid(b) - mid(a))[0];
  const leave = () => { T.handleHostTravel(p, goal.id); const j = journeys.get(p.profileKey)!; assert(j, said.at(-1)); return j.path.at(-1)!.t; };
  const back = () => { const j = journeys.get(p.profileKey)!; for (const c of j.units) { colonists.set(c.id, c); c.marchWith = p.profileKey; } journeys.clear(); p.dead = false; p.onRoad = undefined; };

  // Leaving home loads the full kit.
  stock();
  handleTownLogistics(p, undefined, 1);
  const full = leave(), k0 = kit(), v0 = rows();
  ok(k0.food > 0 && k0.ammo > 0 && k0.kits > 0 && k0.medicine > 0 && v0.load <= v0.capacity && v0.pace === 1, `leaving home packs food ${k0.food}, ammunition ${k0.ammo}, ${k0.kits} kits, medicine ${k0.medicine}: load ${v0.load} of ${v0.capacity}`);
  ok(v0.supplies.length === 4 && v0.supplies.every((s) => s.days! > 0) && armySnapshot(p).strip.ammo === v0.supplies[1].days, `days left: ${v0.supplies.map((s) => `${s.label} ${s.days}`).join(", ")}`);

  // A day on the road, the stores empty so nothing is packed again.
  const dawn = () => { applyDailyFoodConsumption(); };
  const empty = () => { Object.assign(state.stock, { grain: 0, meat: 0, fruit: 0, wood: 0, gold: 0 }); state.progress.items.herbs = [0, 0, 0]; };
  const far = () => { for (const c of journeys.get(p.profileKey)!.units) { c.x = goal.x0 * TILE_SIZE + 64; c.y = goal.y0 * TILE_SIZE + 64; } };
  // Only the soldiers: no villager starves for the test.
  for (const c of [...colonists.values()]) colonists.delete(c.id);
  const day = (set: Partial<ReturnType<typeof kit>> = {}) => {
    empty(); far();
    l.pack = set.food ?? 500; l.ammo = set.ammo ?? 100; sp.kits = set.kits ?? 5; l.medicine = set.medicine ?? 50;
    l.kitWear = 0.5;
    const a = kit();
    dawn();
    const b = kit();
    return { food: Math.round((a.food - b.food) * 10) / 10, ammo: Math.round((a.ammo - b.ammo) * 10) / 10, kits: a.kits - b.kits, medicine: Math.round((a.medicine - b.medicine) * 10) / 10 };
  };
  men[0].hp = men[0].maxHp * 0.4;
  men[1].armourTier = 1; men[1].armourCond = 50;
  const plain = day();
  ok(plain.food > 0 && plain.ammo === 7 && plain.kits === 1 && plain.medicine === 2.5, `a day away uses food ${plain.food}, ammunition ${plain.ammo}, ${plain.kits} kit, medicine ${plain.medicine}`);
  ok(men[0].hp > men[0].maxHp * 0.65 && men[1].armourCond === 55, `medicine heals the wounded (${Math.round((men[0].hp / men[0].maxHp) * 100)}%), kits mend worn gear (${men[1].armourCond}%)`);

  // Nothing left.
  const shot = unitStats(men[2]).damage, hp = (men[0].hp = men[0].maxHp * 0.4);
  day({ ammo: 0, kits: 0, medicine: 0 });
  ok(Math.abs(unitStats(men[2]).damage - shot * 0.6) < 1e-6 && men[1].armourCond === 51 && men[0].hp === hp, "without them archers do 60% damage, gear wears and nobody heals");
  day({ ammo: 3 });
  ok(unitStats(men[2]).damage === shot && said.some((s) => /out of ammunition/.test(s)), "ammunition again, archers as before; running out is told");

  // The quartermaster saves on every supply.
  for (const c of men) c.hp = c.maxHp;
  men[0].hp = men[0].maxHp * 0.4;
  const q = spawnHeroColonist("qm", "Quinn", "champion", home.x + 2, home.y + 3);
  assert(setPartyRole(clans[0], "quartermaster", q.id).ok);
  heroRoleLevel(q.id, "quartermaster");
  Object.assign(heroProfiles.get(HERO_KEY_PREFIX + q.id)!.life!.skills, { trading: 700, farming: 700 });
  colonists.delete(q.id);
  const saved = day();
  ok(saved.food < plain.food && saved.ammo < plain.ammo && saved.medicine < plain.medicine, `with a level-4 quartermaster: food ${saved.food}, ammunition ${saved.ammo}, medicine ${saved.medicine}`);

  // Packed heavy: more days, a slower host.
  back();
  Object.assign(l, { pack: 0, ammo: 0, medicine: 0 }); sp.kits = 0;
  for (const c of men) { c.x = p.x; c.y = p.y; }
  stock();
  handleTownLogistics(p, undefined, 1.5);
  const slow = leave(), v1 = rows();
  ok(v1.pace < 0.75 && slow > full * 1.3 && v1.supplies[0].days! > v0.supplies[0].days!, `packed heavy (${v1.load} of ${v1.capacity}): ${v1.supplies[0].days} days of food, pace ${Math.round(v1.pace * 100)}%, the same road takes ${Math.round(slow / 20)} s, not ${Math.round(full / 20)} s`);
  back();
  for (const c of men) { c.x = p.x; c.y = p.y; }
  handleTownLogistics(p, undefined, 0.5);
  leave();
  const v2 = rows();
  const light = () => ok(v2.load <= v2.capacity * 0.5 + 6 && v2.pace === 1, `packed light, the rest goes back to the stores: ${v2.load} of ${v2.capacity}`);
  light();

  // Q4b.6: the food is cut: morale first, then soldiers leave, then those left starve; each stage is told.
  for (const c of men) c.hp = c.maxHp;
  const stages = (road: boolean) => {
    const units = journeys.get(p.profileKey)?.units ?? men;
    if (!road) { back(); for (const c of men) { c.x = goal.x0 * TILE_SIZE + 64; c.y = goal.y0 * TILE_SIZE + 64; c.hp = c.maxHp; delete c.unfedDays; colonists.set(c.id, c); } }
    const alive = () => (journeys.get(p.profileKey)?.units ?? [...colonists.values()].filter((c) => men.includes(c))).filter((c) => c.hp > 0);
    const days: { left: number; morale: number; hurt: number; said: string[] }[] = [];
    const before = { left: alive().length, morale: armySnapshot(p).strip.morale };
    for (let d = 1; d <= 9 && alive().length; d++) {
      empty();
      for (const c of units) { c.x = goal.x0 * TILE_SIZE + 64; c.y = goal.y0 * TILE_SIZE + 64; }
      l.pack = 0; l.ammo = 100; l.medicine = 50; sp.kits = 9;
      const n = said.length;
      mobs.clear();
      dawn();
      days.push({ left: alive().length, morale: armySnapshot(p).strip.morale, hurt: alive().filter((c) => c.hp < c.maxHp).length, said: said.slice(n) });
    }
    console.log(`${road ? "on the road" : "on the ground"}: ${before.left} soldiers, morale ${before.morale}; ${days.map((x, i) => `day ${i + 1}: ${x.left} left, morale ${x.morale}, ${x.hurt} weakened`).join("; ")}`);
    const [a, b, c, e] = days;
    ok(before.left === 30 && a.left === 30 && a.hurt === 0 && a.morale < before.morale - 10 && a.said.some((s) => /went unfed, and morale falls/.test(s)), `first morale: ${a.said.find((s) => /unfed/.test(s))}`);
    ok(b.left < 30 && b.left > 15 && c.left < b.left && !b.hurt && !c.hurt && b.said.some((s) => /left the army/.test(s)), `then desertion: ${b.said.find((s) => /left the army/.test(s))}`);
    ok(e.left > 0 && e.hurt === e.left && e.said.some((s) => /starves/.test(s)), `then hunger itself: ${e.said.find((s) => /starves/.test(s))}`);
    ok(days.some((x) => x.said.some((s) => /died/.test(s))) || !alive().length, `at the end ${alive().length} are left after ${days.length} days`);
  };
  stages(true);
  stages(false);
});
console.log(`ALL PASS (${passed})`);
process.exit(0);
