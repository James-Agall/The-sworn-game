// Q7.4: npm test -- fishing-test : each water has its own fish by the season; the hero's wait, bite and letting go; the Dock's
// fishers beat the hero and feed the town; a rare catch in a seeded run; towns pay different prices.
import assert from "node:assert/strict";
import { FISH, FISH_IDS, fishIn, type FishWater } from "@colony/shared/fish";
import { TILE_SIZE, TileType as T } from "@colony/shared/protocol";
import { FOOD_ITEMS, stationRecipes } from "@colony/shared/progression";
import { DAYS_PER_SEASON } from "@colony/shared/calendar";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { clans, colonists, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { resetWorld } from "./src/saves.js";
import { addItem, itemCount, takeItem } from "./src/items.js";
import { seedDice } from "./src/repeatable.js";
import { fishInStore, fishOffers, fishPrice, landFish, sellFish, waterAt } from "./src/fishing.js";
import { eatFoodItems, recipeReady, updateStationWork } from "./src/progression.js";
import { handleGatherStop, handleInteract, lifeOf, lifeSnapshot, updateHeroLife } from "./src/herolife.js";
import { calendarNow } from "./src/today.js";
import type { Player } from "./src/types.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
seedDice(5);
await resetWorld("normal", 256, false, false);
state.seasonsOff = false;
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
const toSeason = (s: number) => { while (calendarNow().season !== s) state.cycleTick += GAME_DAY_TICKS; };
const tc = state.townCenters[0], X = tc.x + 10, Y = tc.y + 10;
const pond = (t: T) => { for (let y = Y - 14; y <= Y + 14; y++) for (let x = X - 14; x <= X + 14; x++) if (Math.abs(x - tc.x) > 5 || Math.abs(y - tc.y) > 5) setTile(tileIndex(x, y), x > X ? t : T.Empty); };
const p = {
  id: "hero", profileKey: "hero", clan: 0, isHost: true, x: (X + 0.5) * TILE_SIZE, y: (Y + 0.5) * TILE_SIZE, hp: 100, dead: false, color: 0, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0,
  poisonTicksRemaining: 0, poisonDamagePerTick: 0, profileSentVersion: -1, heroesSentVersion: -1, view: { x: 0, y: 0, halfW: 640, halfH: 400 }, viewSetAt: 0,
  orderWindowAt: 0, orderWindowCount: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: () => {} },
} as unknown as Player;
players.set(p.id, p);
lifeOf(p);

// ---- the right fish for the water and season ----
for (const [t, w] of [[T.DeepWater, "river"], [T.LakeWater, "lake"], [T.SeaWater, "sea"]] as [T, FishWater][]) {
  pond(t);
  assert.equal(waterAt(X, Y), w);
  for (let s = 0; s < 4; s++) {
    toSeason(s);
    const own = fishIn(w, s), before = new Map(FISH_IDS.map((f) => [f, in0(() => itemCount(f))]));
    assert.ok(own.length >= 1, `${w} has fish in season ${s}`);
    in0(() => landFish(X, Y, 20, 0));
    for (const f of FISH_IDS) if (!own.includes(f)) assert.equal(in0(() => itemCount(f)), before.get(f), `no ${f} from the ${w} in season ${s}`);
  }
  assert.notDeepEqual(fishIn(w, 0), fishIn(w, 2), `the ${w} changes with the year`);
}
console.log("PASS river, lake and sea each have their own fish, by the season");

// ---- the hero: wait, bite, let go ----
const empty = () => in0(() => { for (const f of FISH_IDS) if (itemCount(f)) takeItem(f, itemCount(f)); });
const tick = () => { state.cycleTick++; updateHeroLife(); };
const life = () => in0(() => lifeSnapshot(p));
const untilBite = () => { let n = 0; while (!life().gather?.bite) { tick(); if (++n > 600) throw new Error("no bite"); } return n; };
toSeason(2); pond(T.LakeWater); empty();
handleInteract(p, { tx: X + 1, ty: Y });
assert.match(life().gather!.label, /by hand/);
const byHand = untilBite();
assert.equal(in0(fishInStore), 0);
handleGatherStop(p);
assert.equal(in0(fishInStore), 1, "let go in time: landed");
assert.ok(["carp", "pike", "goldenCarp"].some((f) => in0(() => itemCount(f as "carp")) === 1), "an autumn fish of the lake");
assert.ok((lifeOf(p).pack as Record<string, number>).fish === undefined && state.stock.meat >= 0, "not meat in the pack");
handleInteract(p, { tx: X + 1, ty: Y }); untilBite();
for (let i = 0; i < 40; i++) tick();
assert.ok(!life().gather?.bite, "held on too long: it got away");
handleGatherStop(p);
assert.equal(in0(fishInStore), 1);
handleInteract(p, { tx: X + 1, ty: Y }); tick(); handleGatherStop(p);
assert.equal(in0(fishInStore), 1, "let go too soon: nothing");
in0(() => addItem("fishingRod", 1));
let rodTicks = 0, landed = 0;
for (let i = 0; i < 30; i++) { handleInteract(p, { tx: X + 1, ty: Y }); assert.match(life().gather!.label, /rod/); rodTicks += untilBite(); handleGatherStop(p); landed++; }
assert.ok(rodTicks / 30 < byHand + 60, "the rod is no slower");
console.log(`PASS the hero waits, and lands it by letting go (a rod: one in ${(rodTicks / 30 / 20).toFixed(1)} s)`);

// ---- a rare one ----
empty(); let casts = 0; const rares = () => in0(() => FISH_IDS.filter((f) => FISH[f].rare).reduce((n, f) => n + itemCount(f), 0));
while (!rares() && casts < 400) { handleInteract(p, { tx: X + 1, ty: Y }); untilBite(); handleGatherStop(p); casts++; }
assert.ok(rares() === 1 && in0(() => itemCount("goldenCarp")) === 1, `a golden carp after ${casts} casts`);
console.log(`PASS a rare catch in a seeded run (after ${casts} casts)`);

// ---- the Dock ----
const net = stationRecipes(T.Dock).find((r) => r.id === "netFish")!, line = stationRecipes(T.Dock).find((r) => r.id === "lineFish")!;
const perMin = (r: typeof net) => (r.amount * 60) / r.seconds!;
assert.ok(perMin(net) > perMin(line) && perMin(net) > (60 * 20) / (rodTicks / 30), `the net beats the hero's rod: ${perMin(net).toFixed(1)} against ${((60 * 20) / (rodTicks / 30)).toFixed(1)} a minute`);
assert.equal(in0(() => recipeReady(net)), false, "it needs the net");
in0(() => { takeItem("fishingRod", 1); addItem("fishingNet", 1); });
assert.equal(in0(() => recipeReady(net)), true);
// A fisher at work: the Dock lands the fish of its water.
{
  setTile(tileIndex(X, Y), T.Dock); state.clan.progress.items.rope = [10, 0, 0];
  const c = [...colonists.values()].find((q) => q.person && !q.person.child)!;
  c.kind = "artisan" as typeof c.kind; c.postX = X; c.postY = Y; c.x = p.x; c.y = p.y;
  empty(); for (let i = 0; i < 20 * 90; i++) { state.cycleTick++; in0(() => updateStationWork(c)); }
  assert.ok(in0(fishInStore) >= 5 && FISH_IDS.every((f) => !in0(() => itemCount(f)) || FISH[f].water === "lake"), `the Dock lands fish of the lake: ${in0(fishInStore)}`);
  assert.equal(in0(() => itemCount("fishCatch")), 0);
}
empty(); in0(() => { for (const f of FOOD_ITEMS) if (itemCount(f.id)) takeItem(f.id, itemCount(f.id)); landFish(X, Y, 40, 0); addItem("goldenCarp", 1); });
const left = in0(() => eatFoodItems(30));
assert.ok(left === 0 && in0(fishInStore) < 41 && in0(fishInStore) > 5, "the town eats fish");
assert.equal(in0(() => itemCount("goldenCarp")), 1, "but not the rare one");
console.log("PASS fishers with a net beat the hero, and the town eats what they land");

// ---- towns ----
const towns = [...sites.values()].filter((s) => s.faction === "human").slice(0, 4);
assert.ok(towns.length >= 2, "towns to sell in");
const prices = towns.map((s) => FISH_IDS.map((f) => Math.round(fishPrice(s, f) * 100) / 100));
assert.notDeepEqual(prices[0], prices[1], "every town has its own prices");
assert.ok(new Set(prices[0]).size > 6, "and every fish its own");
const s = towns[0]; s.stock.gold = 500; in0(() => addItem("cod", 30));
const gold = state.stock.gold, first = in0(() => fishOffers(s)).find((o) => o.id === "cod")!;
assert.match(in0(() => sellFish(s, "cod")).text, /Sold 10 cod/);
assert.equal(state.stock.gold, gold + first.gold); assert.equal(s.stock.gold, 500 - first.gold);
assert.ok(in0(() => fishOffers(s)).find((o) => o.id === "cod")!.gold < first.gold, "each sold lowers the price for the day");
console.log("PASS fish sell at different prices in different towns");
console.log("ALL PASS");
process.exit(0);
