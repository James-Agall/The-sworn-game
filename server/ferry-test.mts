// Q4c.4 ferries, on a seeded world with big rivers: a barge is set to run to the far bank (no yard there, no bridge); soldiers
// ordered over, a villager on an errand and a cart cross and end on the far shore; a rowboat takes no cart; the ferry stops
// with its passengers put ashore; hero's followers board with the hero; all kept in a save. `npm test -- ferry`.
import assert from "node:assert/strict";
import { TILE_SIZE as TS } from "@colony/shared/protocol";
import { BOATS, FAR_BANK } from "@colony/shared/boats";
import { GAME_DAY_TICKS } from "./src/constants.js";
import "./src/groupTactics/index.js";
import { clans, colonists, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { generateWorld, setWorldSize } from "./src/worldgen.js";
import { WORLDGEN_VERSION } from "./src/worldbase.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { addBoat, floats, sanitizeBoats, type Boat } from "./src/boats.js";
import { farBank, heroBoatInteract, planSail, rides, shoreNear, stepSailing } from "./src/sailing.js";
import { handleBoatFerry, stepFerries } from "./src/ferries.js";
import { ferryHop, hasHop } from "./src/ferryHop.js";
import { havens } from "./src/ports.js";
import { advanceAlongPath, findPath, isWalkableTile, walkPath, separateBodies } from "./src/pathfinding.js";
import { handleRegimentOrder, updateOrderGroups } from "./src/orders.js";
import { updateFormationMarch } from "./src/battle.js";
import { updateSquadMarch } from "./src/units.js";
import { updateColonist } from "./src/colonists.js";
import { spawnSoldierAt } from "./src/creative.js";
import type { Colonist, Player, TileCoord } from "./src/types.js";

loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const log = console.log;
console.log = () => {}; setWorldSize(512); await generateWorld(4, (fn) => withClan(clans[0], fn), WORLDGEN_VERSION); console.log = log;
for (const m of [mobs, colonists]) m.clear();
const DT = 1 / 20;
state.creative = false; state.cycleTick = 10 * GAME_DAY_TICKS + 100;
const said: string[] = [];
const hero = { id: "hero", profileKey: "ferry-test", clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, orderWindowAt: 0, orderWindowCount: 0,
  socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (m: string) => { const j = JSON.parse(m); if (j.text) said.push(j.text); } } } as unknown as Player;
players.set(hero.id, hero);
const tileOf = (c: { x: number; y: number }): TileCoord => ({ x: Math.floor(c.x / TS), y: Math.floor(c.y / TS) });
const loose = new Set<Colonist>();
function tick() {
  state.cycleTick++; state.spellTick++;
  withClan(clans[0], () => {
    updateOrderGroups(); updateSquadMarch(); updateFormationMarch();
    for (const c of [...colonists.values()]) if (!rides(c)) { if (loose.has(c)) advanceAlongPath(c, DT, 100); else updateColonist(c, DT); }
  });
  separateBodies(); stepSailing(DT); stepFerries();
}

await withClan(clans[0], async () => {
  // A stretch of river whose far bank cannot be walked to, or only a long way round.
  const W = state.WORLD_TILES_X;
  let barge: Boat | undefined, bank: { x: number; y: number } | null = null;
  for (let i = 0, last = -999; i < W * state.WORLD_TILES_Y && !bank; i++) {
    const x = i % W, y = Math.floor(i / W);
    if (x < 30 || y < 30 || x > W - 30 || y > W - 30 || i - last < 401 || !floats(x, y) || !shoreNear(x + 0.5, y + 0.5, 4)) continue;
    last = i;
    delete state.progress.boats;
    barge = addBoat("riverBarge", [[x, y]]);
    bank = farBank(barge);
    if (bank && !planSail("riverBarge", [x, y], [bank.x, bank.y])) bank = null;
  }
  assert.ok(barge && bank, "a river to cross");
  handleBoatFerry(hero, barge.id, FAR_BANK, havens);
  assert.ok(barge.ferry, `the ferry runs (${said.at(-1)})`);
  const [here, there] = barge.ferry.land;
  log(`the ferry takes ${barge.ferry.seconds.toFixed(1)} s from ${here.x},${here.y} to ${there.x},${there.y}`);
  // Goals a few tiles inland on both sides.
  const inland = (at: TileCoord) => {
    let best = at, d = 0;
    for (let y = at.y - 9; y <= at.y + 9; y++) for (let x = at.x - 9; x <= at.x + 9; x++) {
      const k = Math.hypot(x - at.x, y - at.y);
      if (k > d && k <= 9 && isWalkableTile(x, y) && (walkPath(at, { x, y })?.length ?? 99) < 16) { best = { x, y }; d = k; }
    }
    return best;
  };
  const home = inland(here), goal = inland(there), onFar = (c: Colonist) => !c.aboard && (walkPath(there, tileOf(c))?.length ?? 99) < 40;
  const way = findPath(home, goal);
  assert.ok(way && hasHop(way), "the way from bank to bank goes by the ferry");

  const soldier = (i: number) => { const c = spawnSoldierAt("spearman", (home.x + 0.5) * TS + (i % 4) * 5 - 8, (home.y + 0.5) * TS + Math.floor(i / 4) * 5 - 5, 0)!; assert.ok(c, "a soldier"); return c; };
  // Twelve soldiers ordered over, a villager on an errand and a cart.
  const men = Array.from({ length: 12 }, (_, i) => soldier(i));
  const make = (kind: Colonist["kind"], id: string) => { const c = { ...men[0], id, kind, path: [] as TileCoord[], x: (home.x + 0.5) * TS, y: (home.y + 0.5) * TS } as Colonist; colonists.set(id, c); loose.add(c); return c; };
  const villager = make("villager" as Colonist["kind"], "test-villager"), cart = make("wagon", "test-cart");
  for (const c of [villager, cart]) c.path = findPath(home, goal)!;
  handleRegimentOrder(hero, { unitIds: men.map((c) => c.id), order: { kind: "move", x: (goal.x + 0.5) * TS, y: (goal.y + 0.5) * TS } });
  assert.ok(![...men, villager, cart].some(onFar), "they start on the near bank");
  const rode = new Set<string>();
  let most = 0, t = 0;
  for (; t < 20 * 240 && ![...men, villager, cart].every((c) => onFar(c) && c.path.length === 0); t++) { tick(); for (const id of barge.aboard ?? []) rode.add(id); most = Math.max(most, barge.aboard?.length ?? 0); }
  const left = [...men, villager, cart].filter((c) => !onFar(c));
  assert.equal(left.length, 0, `all are over (left: ${left.map((c) => `${c.id}@${tileOf(c).x},${tileOf(c).y} ${c.aboard ?? ""} path ${c.path.length}`).join("; ")})`);
  assert.equal(rode.size, 14, "each of them on the ferry");
  assert.ok(most > 1 && most <= BOATS.riverBarge.seats, `${most} aboard at once`);
  assert.ok([...men, villager, cart].every((c) => isWalkableTile(tileOf(c).x, tileOf(c).y)), "all stand on land");
  log(`PASS twelve soldiers, a villager and a cart cross in ${(t / 20).toFixed(0)} s, up to ${most} at a time`);

  // A cart fits no rowboat.
  barge.kind = "rowboat";
  ferryHop.wagon = true;
  const byCart = findPath(home, goal);
  ferryHop.wagon = false;
  assert.ok(!byCart || !hasHop(byCart), "no cart goes by rowboat");
  assert.ok(hasHop(findPath(home, goal)!), "but a man does");
  barge.kind = "riverBarge";
  log("PASS a rowboat takes people but no cart");

  // Saved with who is on it; stopped, it puts them ashore.
  villager.path = findPath(tileOf(villager), home)!;
  assert.ok(hasHop(villager.path), "the way back is by ferry too");
  for (let i = 0; i < 20 * 60 && !(villager.aboard && barge.route); i++) tick();
  assert.equal(villager.aboard, barge.id, "aboard for the way back");
  const kept = sanitizeBoats(JSON.parse(JSON.stringify(state.progress.boats)))!;
  assert.deepEqual(kept[0].ferry, JSON.parse(JSON.stringify(barge.ferry)));
  assert.deepEqual(kept[0].aboard, barge.aboard);
  handleBoatFerry(hero, barge.id, null, havens);
  assert.ok(!villager.aboard && !barge.ferry && isWalkableTile(tileOf(villager).x, tileOf(villager).y), "put ashore");
  assert.ok(!hasHop(findPath(home, goal) ?? []), "no ferry, no way by it");
  log("PASS the ferry is kept in a save, and puts its passengers ashore when it stops");

  // The hero's followers come along, and step out with it.
  const at = shoreNear(barge.x, barge.y, 400)!;
  barge.x = here.x + 0.5; barge.y = here.y + 0.5;
  hero.x = barge.x * TS; hero.y = barge.y * TS;
  for (const c of men) { c.x = hero.x; c.y = hero.y; c.follow = hero.profileKey; }
  assert.ok(heroBoatInteract(hero) && barge.aboard?.length === 12 && at, "twelve followers board");
  heroBoatInteract(hero);
  assert.ok(!barge.aboard && men.every((c) => !c.aboard), "and step out");
  log("PASS the hero's followers board and land with the hero");
});
process.exit(0);
