// spoilsData.ts: Q3b.2 the shape of a clan's spoils (progress.spoils) and its save check. Data only, so the save code
// (progression.ts) and the equipment code (heroes.ts) can use it without importing the looting logic (spoils.ts).
import type { Player } from "./types.js";
import { EQUIP_TIERS, armourCultureOf, type BodyGearPiece, type EquipSlot } from "@colony/shared/protocol";

// One looted piece in the party pack.
export interface SpoilsPiece extends BodyGearPiece {
  id: string;
  // What it came off (a mob kind, or "<name>'s old kit").
  from: string;
  // The body (gravestone id = the dead mob's id) it came off; missing for a soldier's old kit.
  body?: string;
}
export interface SpoilsState {
  // The party pack: gear off the field, going with the army, at most the carry capacity (spoils.ts lootCarryCap).
  carry: SpoilsPiece[];
  // The condition (1..99) of each worn piece in the colony stock, by slot and tier - 1; every other piece in
  // state.equipment is as new (100). Never longer than the stock count (heroes.ts stockConditions trims it).
  wear: Record<EquipSlot, number[][]>;
  next: number;
  // Q3b.4: repair kits the smith made, carried with the army (heroes.ts handleUseRepairKit).
  kits?: number;
}

export const emptyWear = (): Record<EquipSlot, number[][]> => ({
  armour: Array.from({ length: EQUIP_TIERS }, () => []),
  weapon: Array.from({ length: EQUIP_TIERS }, () => []),
});

const cond = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(1, Math.min(100, Math.round(v))) : 100);

function piece(raw: unknown): SpoilsPiece | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.slot !== "armour" && r.slot !== "weapon") return null;
  const tier = Number(r.tier);
  if (!Number.isInteger(tier) || tier < 1 || tier > EQUIP_TIERS || typeof r.id !== "string") return null;
  return {
    id: r.id.slice(0, 24), slot: r.slot, tier, condition: cond(r.condition), from: typeof r.from === "string" ? r.from.slice(0, 48) : "",
    ...(typeof r.body === "string" ? { body: r.body.slice(0, 48) } : {}), ...(typeof r.rare === "string" ? { rare: r.rare.slice(0, 32) } : {}),
    ...(r.slot === "armour" && armourCultureOf(r.culture) ? { culture: armourCultureOf(r.culture) } : {}),
  };
}

// interiors.ts (the hall chest) empties the party pack through here (spoils.ts fills it in: no import loop).
export const packHooks: { deposit: (p: Player) => string } = { deposit: () => "" };

// The clan's spoils, made empty on first use.
export function spoilsOfClan(c: { progress: { spoils?: SpoilsState } }): SpoilsState {
  return (c.progress.spoils ??= { carry: [], wear: emptyWear(), next: 1 });
}

// (`pile`: older saves kept what the troops gathered apart from what the army carried.)
// Save / load: malformed pieces dropped; nothing kept when it is all empty.
export function sanitizeSpoils(raw: unknown): SpoilsState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 1000).map(piece).filter((p): p is SpoilsPiece => !!p) : []);
  const wear = emptyWear();
  const rw = r.wear as Record<string, unknown> | undefined;
  for (const slot of ["armour", "weapon"] as EquipSlot[]) {
    const tiers = rw && Array.isArray(rw[slot]) ? (rw[slot] as unknown[]) : [];
    for (let t = 0; t < EQUIP_TIERS; t++) {
      const l = Array.isArray(tiers[t]) ? (tiers[t] as unknown[]) : [];
      wear[slot][t] = l.slice(0, 5000).map(cond).filter((c) => c < 100);
    }
  }
  const out: SpoilsState = { carry: [...list(r.carry), ...list(r.pile)], wear, next: Math.max(1, Math.floor(Number(r.next)) || 1) };
  const kits = Math.max(0, Math.min(999, Math.floor(Number(r.kits)) || 0));
  if (kits) out.kits = kits;
  const anyWear = Object.values(wear).some((tiers) => tiers.some((l) => l.length));
  return out.carry.length || anyWear || kits ? out : undefined;
}
