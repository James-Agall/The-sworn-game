// Q7.4: fishing. Which water it is and what bites in it now; what the Dock's fishers and the fishing boats land; what a
// town pays for each fish. The hero's own fishing (the wait, the bite, letting go) is stepped in herolife.ts with these.
import { BOAT_RARE, DOCK_RARE, FISH, FISHING, FISH_IDS, RARE_WINDOW, hookFish, type FishGear, type FishId, type FishWater } from "@colony/shared/fish";
import { TICK_RATE, TileType, isWaterTile } from "@colony/shared/protocol";
import type { ItemId } from "@colony/shared/progression";
import { GAME_DAY_TICKS } from "./constants.js";
import { addItem, itemCount, takeItem } from "./items.js";
import { state } from "./state.js";
import { inBounds, tileIndex } from "./tiles.js";
import { calendarNow, seasonsOn } from "./today.js";
import type { SiteState } from "./types.js";

// The water by a place: the nearest water tile says which; shallows and a big river's channel are river water, unless a
// lake or the sea lies just beyond them.
export function waterAt(x: number, y: number, radius = 6): FishWater | null {
  let best: FishWater | null = null, bestD = Infinity;
  for (let ty = y - radius; ty <= y + radius; ty++) for (let tx = x - radius; tx <= x + radius; tx++) {
    if (!inBounds(tx, ty)) continue;
    const t = state.tiles[tileIndex(tx, ty)] as TileType;
    if (!isWaterTile(t)) continue;
    const kind: FishWater = t === TileType.SeaWater ? "sea" : t === TileType.LakeWater ? "lake" : "river";
    const d = Math.max(Math.abs(tx - x), Math.abs(ty - y)) + (t === TileType.Water ? 3 : 0);
    if (d < bestD) { bestD = d; best = kind; }
  }
  return best;
}
export const fishSeason = () => (seasonsOn() ? calendarNow().season : 1);
export const biteAt = (x: number, y: number, rare: number): FishId => hookFish(waterAt(x, y) ?? "river", fishSeason(), rare, Math.random(), Math.random());
export const fishInStore = () => FISH_IDS.reduce((n, f) => n + itemCount(f), 0);
export const fishList = (got: Map<FishId, number>) => [...got].map(([f, n]) => `${n} ${FISH[f].label.toLowerCase()}`).join(", ");

// The Dock's fishers and the boats: into the stores.
export function landFish(x: number, y: number, n: number, rare: number): Map<FishId, number> {
  const got = new Map<FishId, number>();
  for (let i = 0; i < n; i++) { const f = biteAt(x, y, rare); addItem(f, 1); got.set(f, (got.get(f) ?? 0) + 1); }
  return got;
}
export const dockLands = (x: number, y: number, n: number) => landFish(x, y, n, DOCK_RARE);
export const boatLands = (x: number, y: number, n: number) => landFish(x, y, n, BOAT_RARE);

// ---- the hero ----
export const gearInStore = (): FishGear => (itemCount("fishingRod") > 0 ? "rod" : itemCount("fishingNet") > 0 ? "net" : "hand");
export const biteWait = (gear: FishGear) => { const [a, b] = FISHING[gear].bite; return Math.round((a + (b - a) * Math.random()) * TICK_RATE); };
export const landWindow = (gear: FishGear, f: FishId) => Math.round(FISHING[gear].window * (FISH[f].rare ? RARE_WINDOW : 1) * TICK_RATE);

// ---- selling ----
const DAILY_SLIDE = 0.03; // each one sold today lowers the price of its kind by this much
const townWaters = new Map<string, FishWater | null>();
export function resetFishing() { townWaters.clear(); }
function townWater(s: SiteState): FishWater | null {
  if (!townWaters.has(s.id)) townWaters.set(s.id, waterAt(s.keepX, s.keepY, 30));
  return townWaters.get(s.id)!;
}
function taste(id: string, f: string): number {
  let h = 2166136261;
  for (const ch of id + f) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return 0.8 + ((h >>> 0) % 1000) / 2500; // 0.8 to 1.2
}
const today = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);
const soldToday = (s: SiteState, f: FishId) => (s.fishSold?.day === today() ? s.fishSold.n[f] ?? 0 : 0);
// Fish from their own water are cheap there; from another water they are a treat.
export const fishPrice = (s: SiteState, f: FishId, extra = 0) =>
  FISH[f].price * taste(s.id, f) * (townWater(s) === FISH[f].water ? 0.8 : 1.4) * Math.max(0.3, 1 - DAILY_SLIDE * (soldToday(s, f) + extra));
export const fishBatch = (s: SiteState, f: FishId, n: number) => { let g = 0; for (let i = 0; i < n; i++) g += fishPrice(s, f, i); return Math.floor(g); };
export interface FishOffer { id: FishId; n: number; gold: number }
export const fishOffers = (s: SiteState): FishOffer[] =>
  FISH_IDS.filter((f) => itemCount(f) > 0).map((id) => { const n = Math.min(10, itemCount(id)); return { id, n, gold: fishBatch(s, id, n) }; }).sort((a, b) => b.gold / b.n - a.gold / a.n);
export function sellFish(s: SiteState, id: string): { text: string; gold: number } {
  const o = fishOffers(s).find((q) => q.id === id);
  if (!o) return { text: "You have none of those left.", gold: 0 };
  if (o.gold < 1) return { text: `"Not worth the salt today."`, gold: 0 };
  if ((s.stock.gold ?? 0) < o.gold) return { text: `"I haven't the coin for that today."`, gold: 0 };
  takeItem(o.id as ItemId, o.n);
  s.fishSold = { day: today(), n: { ...(s.fishSold?.day === today() ? s.fishSold.n : {}), [o.id]: soldToday(s, o.id) + o.n } };
  s.stock.gold = (s.stock.gold ?? 0) - o.gold;
  state.stock.gold = (state.stock.gold ?? 0) + o.gold;
  return { text: `Sold ${o.n} ${FISH[o.id].label.toLowerCase()} for ${o.gold} gold.`, gold: o.gold };
}
