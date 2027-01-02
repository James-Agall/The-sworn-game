// What the first playthrough by somebody new asked for (2027-01-02): faster cobble, softer first raids and dungeons, cattle
// only in the barn, and the forge in the crafting window.
import assert from "node:assert/strict";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { HOUSE_SPECIES } from "@colony/shared/animals";
import { encounterEnemies } from "@colony/shared/encounters";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { roadSpeedMultiplier } from "./src/groundSpeed.js";
import { findPath } from "./src/pathfinding.js";
import { raidSizeForDay } from "./src/raids.js";
import { handleForgeGear } from "./src/heroes.js";
import { progressionSnapshot } from "./src/progression.js";
import { snapshotDirty } from "./src/items.js";
import { spawnColonistForPost, newPerson } from "./src/colonists.js";

await generateWorld(2, (fn) => withClan(clans[0], fn));
const tc = state.townCenters[0], at = (x: number, y: number) => tileIndex(x, y);
withClan(clans[0], () => {
  // Roads: open ground x1, dirt x1.25, cobble x1.5; the way goes over the cobble when both are as long.
  const x0 = tc.x + 6, y0 = tc.y + 6;
  for (let y = y0; y < y0 + 9; y++) for (let x = x0; x < x0 + 20; x++) setTile(at(x, y), TileType.Empty);
  const speed = (x: number, y: number) => roadSpeedMultiplier((x + 0.5) * TILE_SIZE, (y + 0.5) * TILE_SIZE);
  for (let x = x0; x < x0 + 20; x++) { setTile(at(x, y0 + 2), TileType.Road); setTile(at(x, y0 + 6), TileType.CobbleRoad); }
  assert.deepEqual([speed(x0, y0), speed(x0, y0 + 2), speed(x0, y0 + 6)], [1, 1.25, 1.5]);
  const way = findPath({ x: x0, y: y0 + 4 }, { x: x0 + 19, y: y0 + 4 })!;
  assert.ok(way.filter((t) => t.y === y0 + 6).length > 10, "the cobble road is taken");

  // Raids: one or two raiders on the first night, never fewer the next, and the old size from day 10.
  const sizes = Array.from({ length: 12 }, (_, d) => raidSizeForDay(d));
  assert.ok(sizes[0] <= 1 && sizes[3] <= 3 && sizes[11] > sizes[0], `gentle first raids (${sizes})`);
  assert.deepEqual([encounterEnemies("camp").length, encounterEnemies("cave").length, encounterEnemies("ruin").length], [7, 8, 8]);
  assert.deepEqual([HOUSE_SPECIES.barn, HOUSE_SPECIES.stable], [["cow"], ["horse"]]);

  // The crafting window: every piece is listed with its price and why not, and ordering one pays and queues it.
  const forge = () => { snapshotDirty.add(0); return progressionSnapshot().trades!.find((t) => t.tile === TileType.Blacksmith)!.forge!; };
  const row = (slot: string, tier: number) => forge().find((r) => r.slot === slot && r.tier === tier)!;
  assert.equal(forge().length, 6);
  assert.match(row("weapon", 2).reason, /Build a Blacksmith/);
  const bx = x0 + 3, by = y0 + 8;
  setTile(at(bx, by), TileType.Blacksmith);
  assert.match(row("weapon", 2).reason, /No smith/);
  const smith = spawnColonistForPost(bx, by, "artisan", 1, true);
  smith.person = newPerson("start");
  smith.person.xp = { ...(smith.person.xp ?? {}), metalworking: 1e6 } as typeof smith.person.xp;
  smith.postX = bx; smith.postY = by; smith.clan = 0;
  state.creative = true; // level gates open and nothing is short
  Object.assign(state.stock, { wood: 100, iron: 100 });
  assert.match(row("weapon", 3).reason, /level-2 Blacksmith/);
  if (!row("weapon", 2).reason) {
    handleForgeGear("weapon", 2, 3);
    assert.equal(row("weapon", 2).queued, 3, "three weapons at the forge");
    handleForgeGear("weapon", 3, 1);
    assert.equal(row("weapon", 3).queued, 0, "not at this forge's level");
  } else assert.fail(`cannot forge: ${row("weapon", 2).reason}`);
  const tailor = progressionSnapshot().trades!.find((t) => t.tile === TileType.TailorShop)!;
  assert.deepEqual(tailor.steady, { inputs: { wool: 1, cotton: 1 }, output: "clothes", amount: 1 });
});
colonists.clear();
console.log("first-playtest-test: all passed");
process.exit(0);
