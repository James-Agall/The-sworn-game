// Soft-lock audit: from the new-game starter kit, can every building (and level) and every craftable item be reached?
// Run: npx tsx scripts/progression-audit.mts   (exit 1 = a building or recipe-made item can never be reached)
// Approximations: raw stock (wood, rock, grain, meat, fruit) is always available; iron/wool/cotton/clothes need their
// building; items with no recipe are listed by where they come from (SRC below). Unlisted buildings are open from the start.
// Known non-recipe sources (not failures): hay and manure (animals), bones and gems (mine monsters), hops (a Growing zone
// set to Hops needs no seed), rare seeds and garden dishes (caves, ruins, camps, traders, the hero's garden).
import { PROGRESSION } from "../shared/src/progression.ts";
import { TileType } from "../shared/src/protocol.ts";

const name = (t: number) => (TileType as any)[t] ?? String(t);
const owned = new Set<string>(Object.keys(PROGRESSION.starterKit));
const built = new Set<number>();          // building tile -> reachable at level 1
const lvl = new Map<number, number>();    // max reachable level
const RAW_ALWAYS = new Set(["wood", "rock", "grain", "meat", "fruit"]);
const raw = new Set<string>(RAW_ALWAYS);
// Items with no recipe: where they come from (tile that yields them, min level).
const SRC: Record<string, [number, number]> = {
  hide: [TileType.HunterHut, 1], copperOre: [TileType.IronMinePost, 1], tinOre: [TileType.IronMinePost, 1],
  limestone: [TileType.IronMinePost, 1], coal: [TileType.IronMinePost, 2], goldOre: [TileType.IronMinePost, 3],
  leadOre: [TileType.IronMinePost, 3], egg: [TileType.ChickenCoop, 1], milk: [TileType.LivestockBarn, 1],
};
const stockSrc: Record<string, [number, number]> = {
  iron: [TileType.IronMinePost, 2], wool: [TileType.WoolFarm, 1], cotton: [TileType.CottonFarm, 1], clothes: [TileType.TailorShop, 1],
};
const reqOk = (r: any): string[] => {
  const miss: string[] = [];
  if (!r) return miss;
  for (const [i, n] of Object.entries(r.items ?? {})) if (!owned.has(i)) miss.push(`item ${i}`);
  for (const b of r.buildings ?? []) if ((lvl.get(b.tile) ?? 0) < (b.level ?? 1)) miss.push(`building ${name(b.tile)} L${b.level ?? 1}`);
  return miss;
};
let changed = true;
while (changed) {
  changed = false;
  // buildings and levels
  const allTiles = new Set<number>([TileType.WoolFarm, TileType.CottonFarm, TileType.ForagerHut, TileType.TailorShop, TileType.Brewery, TileType.ChickenCoop, ...Object.keys(PROGRESSION.buildings).map(Number), ...PROGRESSION.recipes.map((r: any) => r.station).filter((s: any) => s !== "hand")]);
  for (const t of allTiles) {
    const def: any = (PROGRESSION.buildings as any)[t];
    let cur = lvl.get(t) ?? 0;
    if (cur === 0 && reqOk(def?.requires).length === 0) { lvl.set(t, 1); cur = 1; changed = true; }
    if (cur >= 1) for (const L of [2, 3] as const) if (cur < L && reqOk(def?.levels?.[L]).length === 0) { lvl.set(t, L); cur = L; changed = true; }
  }
  for (const [i, [t, l]] of Object.entries(SRC)) if (!owned.has(i) && (lvl.get(t) ?? 0) >= l) { owned.add(i); changed = true; }
  for (const [k, [t, l]] of Object.entries(stockSrc)) if (!raw.has(k) && (lvl.get(t) ?? 0) >= l) { raw.add(k); changed = true; }
  for (const r of PROGRESSION.recipes as any[]) {
    if (owned.has(r.output)) continue;
    if (r.station !== "hand" && (lvl.get(r.station) ?? 0) < (r.stationLevel ?? 1)) continue;
    if (Object.keys(r.stock ?? {}).some((k) => !raw.has(k))) continue;
    if (Object.keys(r.items ?? {}).some((k) => !owned.has(k))) continue;
    if (Object.keys(r.needs ?? {}).some((k) => !owned.has(k))) continue;
    owned.add(r.output); changed = true;
  }
}
console.log("STARTER KIT:", JSON.stringify(PROGRESSION.starterKit));
console.log("\nUNREACHABLE BUILDINGS / LEVELS:");
for (const [t, def] of Object.entries(PROGRESSION.buildings as any)) {
  const tile = Number(t); const cur = lvl.get(tile) ?? 0;
  if (cur === 0) console.log(" ", name(tile), "L1 missing:", reqOk((def as any).requires).join(", "));
  else for (const L of [2, 3] as const) if (cur < L && (def as any).levels?.[L]) console.log(" ", name(tile), `L${L} missing:`, reqOk((def as any).levels[L]).join(", "));
}
console.log("\nUNREACHABLE ITEMS:");
for (const k of Object.keys(PROGRESSION.items)) if (!owned.has(k)) {
  const recs = (PROGRESSION.recipes as any[]).filter((r) => r.output === k);
  console.log(" ", k, recs.length ? `(recipe at ${recs.map((r) => r.station === "hand" ? "hand" : name(r.station)).join("/")})` : "(NO RECIPE, no known source)");
}
console.log("\nREACHABLE LEVELS:", [...lvl.entries()].map(([t, l]) => `${name(t)}:${l}`).join(" "));
console.log("\nHAND recipes:", (PROGRESSION.recipes as any[]).filter((r) => r.station === "hand").map((r) => r.id).join(", "));

const bad = [...Object.keys(PROGRESSION.buildings)].some((t) => (lvl.get(Number(t)) ?? 0) === 0)
  || (PROGRESSION.recipes as any[]).some((r) => !owned.has(r.output) && !["ale", "hopSeeds"].includes(r.output));
if (bad) { console.error("SOFT-LOCK: something above cannot be reached from the starter kit."); process.exit(1); }
