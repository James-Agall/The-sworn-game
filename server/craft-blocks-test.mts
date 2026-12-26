// In-process test (PLAN-CRAFTING-2026-12-10 step 5): the hero crafts only inside a workshop, at its crafting block.
// A: every recipe has a workshop the hero can work (every progression recipe, artisan batch and forge row), and every such
//    workshop at every level and layout has a crafting block reachable from the door, also when the block was removed
//    (withCraftBlock puts it back). B: the hero walks every recipe: inside each workshop, beside its block, every batch
//    starts; outside it is refused with where to go (server-side); the stone axe is still knapped by hand anywhere.
//    C: cooking only inside an own hearth building, at its hearth. `npm test -- craft-blocks`.
import assert from "node:assert/strict";
import { TileType as T, TILE_SIZE } from "@colony/shared/protocol";
import { PROGRESSION, TRADE_TOOLS, type ItemId } from "@colony/shared/progression";
import { STATION_SKILL } from "@colony/shared/herolife";
import { INTERIOR_TEMPLATE_BY_TILE, INTERIOR_USE_RANGE_TILES, buildInteriorMap, interiorSolidGrid, type InteriorMap } from "@colony/shared/interiors";
import { WORKPLACES, buildWorkplaceMap, craftBlockOf } from "@colony/shared/workplaces";
import { addItem, itemCount } from "./src/items.js";
import { buildingLevel, clans, colonists, players, sites, state, tileClan } from "./src/state.js";
import { markTileRegistryStale, setTile } from "./src/chunks.js";
import { clanById, withClan } from "./src/clans.js";
import { resourceKey } from "./src/tiles.js";
import { handleCraftItem, } from "./src/progression.js";
import { CRAFT_RECIPES } from "./src/constants.js";
import { WORK_PROPS, enterInterior, exitInterior, interiorDebug, setForcedInteriorVariant, withCraftBlock } from "./src/interiors.js";
import { handlePersonalCraft, heroLifeDebug, playerStationRecipes, setHeroResting, setHeroSkills } from "./src/herolife.js";
import { handleCook } from "./src/cooking.js";
import type { Player } from "./src/types.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; };

// ---- A: coverage and reachable blocks (pure) ----
const heroTiles = (Object.keys(STATION_SKILL).map(Number) as T[]).filter((t) => playerStationRecipes(t).length > 0);
for (const r of PROGRESSION.recipes) {
  if (r.station === "hand") { ok(r.output === "stoneAxe" || r.output === "fishingRod", `${r.id}: the only hand recipes are the stone axe and the fishing rod`); continue; }
  if (r.output === "fishCatch") continue; // Q7.4: the hero fishes at the water, not at a bench
  ok(playerStationRecipes(r.station).some((q) => q.id === r.id), `${r.id}: the hero can make it at ${T[r.station]}`);
}
for (const t of Object.keys(CRAFT_RECIPES).map(Number) as T[]) ok(heroTiles.includes(t), `artisan ${T[t]}: a hero workshop`);
// A walkable cell (reached from the spawn) within use range of the workshop's crafting block, or null.
function blockSpot(m: InteriorMap, t: T): { x: number; y: number } | null {
  const solid = interiorSolidGrid(m), start = m.spawn.y * m.w + m.spawn.x, seen = new Set([start]), queue = [start];
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (i % m.w) + dx, y = Math.floor(i / m.w) + dy, j = y * m.w + x;
      if (x < 0 || y < 0 || x >= m.w || y >= m.h || solid[j] || seen.has(j)) continue;
      seen.add(j); queue.push(j);
    }
  }
  for (const i of queue) {
    const x = i % m.w, y = Math.floor(i / m.w);
    if (m.props.some((q) => q.prop === craftBlockOf(t) && Math.hypot(q.x - x, q.y - y) <= INTERIOR_USE_RANGE_TILES)) return { x, y };
  }
  return null;
}
for (const t of heroTiles) {
  const tpl = INTERIOR_TEMPLATE_BY_TILE[t];
  ok(tpl && craftBlockOf(t), `${T[t]}: has an interior and a crafting block`);
  for (const level of [1, 2, 3]) for (const variant of [0, 1, 2]) {
    const map = WORKPLACES[t] ? buildWorkplaceMap(t, level, variant)! : buildInteriorMap(tpl!, level, variant, 0);
    const base = { map, solid: interiorSolidGrid(map) };
    ok(blockSpot(withCraftBlock(t, base).map, t), `${T[t]} L${level} v${variant}: a reachable crafting block`);
    ok(withCraftBlock(t, base) === base, `${T[t]} L${level} v${variant}: the layout is left alone when it has a block`);
    // The player (or anything else) removed every block: it comes back, reachable.
    const bare = { ...map, props: map.props.filter((q) => !WORK_PROPS.has(q.prop)) };
    const fixed = withCraftBlock(t, { map: bare, solid: interiorSolidGrid(bare) }).map;
    ok(fixed.props.some((q) => q.prop === craftBlockOf(t)) && blockSpot(fixed, t), `${T[t]} L${level} v${variant}: a removed block is put back, reachable`);
  }
}

// ---- B: the hero walks every recipe ----
const W = 64, H = 64;
state.WORLD_TILES_X = W; state.WORLD_TILES_Y = H; state.worldWidth = W * TILE_SIZE; state.worldHeight = H * TILE_SIZE;
state.tiles = new Uint8Array(W * H) as any; state.biomes = new Uint8Array(W * H);
state.cellHead = new Int32Array(W * H).fill(-1); state.cellNext = new Int32Array(64);
state.siteGrounds = new Uint8Array(W * H); state.routeCost = new Float64Array(W * H);
state.explored = new Uint8Array(W * H); state.pendingExplored = [];
state.seasonsOff = true; state.instantBuild = true; state.testUnlockAll = false; state.creative = false;
colonists.clear(); players.clear(); sites.clear(); tileClan.clear(); clans.length = 1;
markTileRegistryStale();
state.townCenters = [{ x: 8, y: 8, level: 1, hp: 1000 } as any];
setTile(8 * W + 8, T.TownCenter);
const events: string[] = [];
const hero = {
  id: "hero", profileKey: `craft-blocks-${Math.floor(Math.random() * 1e9)}`, clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 },
  socket: { readyState: 1, OPEN: 1, send: (m: string) => { const j = JSON.parse(m); if (j.type === "event") events.push(j.text ?? ""); } },
} as unknown as Player;
players.set(hero.id, hero);
const clan0 = clanById(0);
const said = () => events[events.length - 1] ?? "";
setHeroSkills(hero, 4);
// Fresh stores with plenty of this recipe's inputs (and the trade's tools), none of its output.
function supply(t: T, r: ReturnType<typeof playerStationRecipes>[number]) {
  (state.progress as any).items = {};
  for (const k of Object.keys(state.stock)) (state.stock as any)[k] = 0;
  for (const [k, n] of Object.entries(r.stock ?? {})) (state.stock as any)[k] = (n ?? 0) + (r.stockReserve?.[k as keyof typeof r.stockReserve] ?? 0) + 5;
  for (const [id, n] of Object.entries({ ...TRADE_TOOLS[t], ...r.needs, ...r.items }) as [ItemId, number][]) addItem(id, Math.max(n, r.items?.[id] ?? 0, r.needs?.[id] ?? 0));
}
let made = 0;
heroTiles.forEach((t, n) => {
  const tx = 20 + (n % 8) * 4, ty = 20 + Math.floor(n / 8) * 4;
  setTile(ty * W + tx, t);
  buildingLevel.set(resourceKey(tx, ty), 3);
  for (const variant of [0, 1, 2]) {
    withClan(clan0, () => {
      // Outside, beside the building: refused, with where to go.
      hero.x = (tx + 0.5) * TILE_SIZE; hero.y = (ty + 1.5) * TILE_SIZE;
      const r0 = playerStationRecipes(t)[0];
      supply(t, r0);
      handlePersonalCraft(hero, r0.id);
      ok(!heroLifeDebug(hero).snap.work && /go inside your .+ and use its /.test(said()), `${T[t]}: refused outside (${said()})`);
      setForcedInteriorVariant(variant);
      ok(enterInterior(hero, tx, ty) === "", `${T[t]} v${variant}: enter`);
      const spot = blockSpot(interiorDebug(hero).view!.map, t)!;
      // Inside, by the door: too far from the block.
      handlePersonalCraft(hero, r0.id);
      const atDoor = !!heroLifeDebug(hero).snap.work;
      if (!atDoor) ok(/Walk up to the /.test(said()), `${T[t]} v${variant}: by the door, told to walk up to the block (${said()})`);
      setHeroResting(hero, false);
      hero.interior!.x = (spot.x + 0.5) * TILE_SIZE; hero.interior!.y = (spot.y + 0.5) * TILE_SIZE;
      for (const r of variant === 0 ? playerStationRecipes(t) : [r0]) {
        supply(t, r);
        handlePersonalCraft(hero, r.id);
        ok(heroLifeDebug(hero).snap.work, `${T[t]} v${variant}: the hero starts ${r.id} at the block (${said()})`);
        setHeroResting(hero, false);
        made++;
      }
      exitInterior(hero);
    });
  }
});
setForcedInteriorVariant(null);
// The stone axe: by hand, anywhere.
withClan(clan0, () => {
  (state.progress as any).items = {};
  Object.assign(state.stock, { wood: 10, rock: 10 });
  hero.x = 3.5 * TILE_SIZE; hero.y = 3.5 * TILE_SIZE;
  handleCraftItem(hero, "stoneAxe");
  ok(itemCount("stoneAxe") === 1, "the stone axe is knapped by hand in the open");
});

// ---- C: cooking at the hall's hearth, inside ----
withClan(clan0, () => {
  hero.x = 8.5 * TILE_SIZE; hero.y = 10.5 * TILE_SIZE;
  ok(/Go inside your hall/.test(handleCook(hero, "cook", "beetStew")), "cooking outside the hall is refused, saying where to go");
  setForcedInteriorVariant(0);
  ok(enterInterior(hero, 8, 8) === "", "enter the hall");
  const m = interiorDebug(hero).view!.map, hearth = m.props.find((q) => q.prop === "hearth")!;
  const solid = interiorSolidGrid(m);
  const near = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]].map(([dx, dy]) => ({ x: hearth.x + dx, y: hearth.y + dy })).find((c) => !solid[c.y * m.w + c.x])!;
  hero.interior!.x = (near.x + 0.5) * TILE_SIZE; hero.interior!.y = (near.y + 0.5) * TILE_SIZE;
  ok(!/Go inside/.test(handleCook(hero, "cook", "beetStew")), "at the hall's hearth the hero can cook (only ingredients missing)");
  exitInterior(hero);
  setForcedInteriorVariant(null);
});

console.log(`PASS craft-blocks: ${passed} checks, ${heroTiles.length} workshops, ${made} batches started at the blocks`);
process.exit(0);
