// bandLoot.ts: Q3b.3 looting both ways, with recovery (QUEUE-2026-12-19.md Phase 3b). Whoever holds the field loots it:
// - A fallen soldier of the colony's side leaves a body holding its own gear (combat.ts damageColonist, `fallen`).
//   With its side there, the troops gather it like any body (spoils.ts). With none of its side's fighters near, a band
//   mob near it strips it into its band's loot (spoils.ts updateSpoils -> stripIntoBand).
// - A hero beaten by a band loses part of the army's carried spoils to it (spoils.ts, through onHeroBeaten).
// - The band holds those exact pieces (condition and all; BAND_LOOT_MAX at most, the best kept), keyed by bandKeyOf and
//   saved with the world. Each member killed drops its share onto its body (bandShareFor, combat.ts damageMob), the last
//   one all that is left, so they come back through the Q3b.2 loot flow (by hand or gathered onto the loot screen).
// - Each dawn every held piece wears a little; a band no longer in the world (disbanded, despawned, wiped by others)
//   loses its loot for good (bandLootAtDawn).
// Data and leaf logic only (state, constants and battleSize), so combat.ts can call it without an import loop.
import type { BodyGearPiece } from "@colony/shared/protocol";
import { EQUIP_TIERS, armourCultureOf } from "@colony/shared/protocol";
import { BAND_LOOT_MAX, BAND_LOOT_WEAR_PER_DAY, MOB_GEAR_MIN_CONDITION } from "./constants.js";
import { mobs, parkedMobs } from "./state.js";
import { battleReservesForSave } from "./battleSize.js";
import type { Mob, Player } from "./types.js";

// Band key -> the pieces it holds, best first.
export const bandLoot = new Map<string, BodyGearPiece[]>();

// A mob's band: its warband (kept as `band` once the warband breaks into a fight), else its raid group / regiment, else
// its camp or site, else the mob alone.
export function bandKeyOf(m: Pick<Mob, "id" | "band" | "warbandId" | "regimentId" | "groupId" | "siteId">): string {
  if (m.band) return m.band;
  if (m.warbandId) return `w:${m.warbandId}`;
  const r = m.regimentId ?? m.groupId;
  if (r) return `r:${r}`;
  if (m.siteId) return `s:${m.siteId}`;
  return `m:${m.id}`;
}

const better = (a: BodyGearPiece, b: BodyGearPiece) => b.tier - a.tier || b.condition - a.condition;

// Adds the best of `pieces` to a band's loot, as many as it has room for (BAND_LOOT_MAX). Returns the rest.
export function addBandLoot(key: string, pieces: BodyGearPiece[]): BodyGearPiece[] {
  const list = bandLoot.get(key) ?? [];
  const rest = [...pieces].sort(better);
  const take = rest.splice(0, Math.max(0, BAND_LOOT_MAX - list.length));
  if (take.length) bandLoot.set(key, [...list, ...take].sort(better));
  return rest;
}

function eachBandMob(f: (m: Mob) => void) {
  for (const m of mobs.values()) f(m);
  for (const m of parkedMobs.values()) f(m);
  for (const m of battleReservesForSave().mobs) f(m);
}

// From damageMob on a kill: the dying member's share of its band's loot, to lie on its body (the last member: all of it).
export function bandShareFor(mob: Mob): BodyGearPiece[] {
  if (!bandLoot.size) return [];
  const key = bandKeyOf(mob), list = bandLoot.get(key);
  if (!list?.length) return [];
  let others = 0;
  eachBandMob((m) => { if (m !== mob && m.hp > 0 && bandKeyOf(m) === key) others++; });
  const out = list.splice(0, Math.ceil(list.length / (others + 1)));
  if (!list.length) bandLoot.delete(key);
  return out;
}

// At dawn (spoils.ts pruneBodiesAtDawn): a band with no member left in the world (and, for a warband, not on the move)
// loses its loot; every other held piece wears BAND_LOOT_WEAR_PER_DAY.
export function bandLootAtDawn(warbandAlive: (id: string) => boolean) {
  if (!bandLoot.size) return;
  const alive = new Set<string>();
  eachBandMob((m) => { if (m.hp > 0) alive.add(bandKeyOf(m)); });
  for (const [key, list] of bandLoot) {
    if (!alive.has(key) && !(key.startsWith("w:") && warbandAlive(key.slice(2)))) { bandLoot.delete(key); continue; }
    for (const p of list) if (p.condition > MOB_GEAR_MIN_CONDITION) p.condition = Math.max(MOB_GEAR_MIN_CONDITION, p.condition - BAND_LOOT_WEAR_PER_DAY);
  }
}

// combat.ts damagePlayer: the hero fell; spoils.ts decides what a band near takes (setHeroBeaten).
let heroBeaten: (p: Player) => void = () => {};
export const setHeroBeaten = (f: (p: Player) => void) => { heroBeaten = f; };
export const onHeroBeaten = (p: Player) => heroBeaten(p);

// ---- save / load ----
export function bandLootForSave(): [string, BodyGearPiece[]][] | undefined {
  return bandLoot.size ? Array.from(bandLoot, ([k, l]) => [k, l.map((p) => ({ ...p }))]) : undefined;
}
export function restoreBandLoot(raw: unknown) {
  bandLoot.clear();
  if (!Array.isArray(raw)) return;
  for (const e of raw.slice(0, 5000)) {
    if (!Array.isArray(e) || typeof e[0] !== "string" || !Array.isArray(e[1])) continue;
    const list: BodyGearPiece[] = [];
    for (const r of e[1] as Record<string, unknown>[]) {
      const tier = Number(r?.tier), cond = Number(r?.condition);
      if ((r?.slot !== "armour" && r?.slot !== "weapon") || !Number.isInteger(tier) || tier < 1 || tier > EQUIP_TIERS) continue;
      list.push({ slot: r.slot, tier, condition: Number.isFinite(cond) ? Math.max(1, Math.min(100, Math.round(cond))) : 100, ...(typeof r.taken === "string" ? { taken: r.taken.slice(0, 32) } : {}), ...(typeof r.rare === "string" ? { rare: r.rare.slice(0, 32) } : {}), ...(r.slot === "armour" && armourCultureOf(r.culture) ? { culture: armourCultureOf(r.culture) } : {}) });
    }
    if (list.length) bandLoot.set(e[0].slice(0, 64), list.slice(0, BAND_LOOT_MAX));
  }
}
