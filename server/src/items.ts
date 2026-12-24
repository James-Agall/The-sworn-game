// items.ts: the acting clan's store of made things: how many, take, add.
import { MAX_QUALITY, type ItemId } from "@colony/shared/progression";
import { isBoatKind } from "@colony/shared/boats";
import { state } from "./state.js";
import type { EquipSlot } from "@colony/shared/protocol";

// Gear tiers 2026-12-10: the Carpenter's wooden spear and the Tailor's leather armour are not kept as items. Making
// one adds it to the armoury stock (tier 1, no grade), and its item count IS that stock (caps, orders, the window).
export const GEAR_ITEMS: Partial<Record<ItemId, EquipSlot>> = { woodenSpear: "weapon", leatherArmour: "armour" };

export const snapshotDirty = new Set<number>();

export function itemCount(id: ItemId): number {
  const slot = GEAR_ITEMS[id];
  if (slot) return state.equipment[slot][0] ?? 0;
  // A boat lies on the water (progress.boats, boats.ts): counted here, never taken from or added to the store.
  if (isBoatKind(id)) return (state.progress.boats ?? []).filter((b) => b.kind === id && !b.hired).length;
  return (state.progress.items[id] ?? []).reduce((a, b) => a + b, 0);
}

// Takes n of `id`, poorest grade first. False (nothing taken) when the stock is short.
export function takeItem(id: ItemId, n: number): boolean {
  if (isBoatKind(id) || itemCount(id) < n) return false;
  const slot = GEAR_ITEMS[id];
  if (slot) {
    state.equipment[slot][0] -= n;
    snapshotDirty.add(state.clan.id);
    return true;
  }
  const grades = state.progress.items[id]!;
  for (let q = 0; q < grades.length && n > 0; q++) {
    const take = Math.min(grades[q], n);
    grades[q] -= take;
    n -= take;
  }
  snapshotDirty.add(state.clan.id);
  return true;
}

// Winter: takes one of `id`, best grade first; returns its grade (0: none in stock).
export function takeBestItem(id: ItemId): number {
  const grades = state.progress.items[id];
  if (!grades) return 0;
  for (let q = grades.length - 1; q >= 0; q--) {
    if (grades[q] <= 0) continue;
    grades[q]--;
    snapshotDirty.add(state.clan.id);
    return q + 1;
  }
  return 0;
}

export function addItem(id: ItemId, n: number, quality = 1) {
  const slot = GEAR_ITEMS[id];
  if (slot) {
    state.equipment[slot][0] += n;
    snapshotDirty.add(state.clan.id);
    return;
  }
  const q = Math.min(Math.max(Math.round(quality), 1), MAX_QUALITY);
  const grades = (state.progress.items[id] ??= [0, 0, 0]);
  grades[q - 1] += n;
  snapshotDirty.add(state.clan.id);
}
