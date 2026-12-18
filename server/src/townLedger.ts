// What the Towns window remembers between saves: soldiers hired from towns, volunteers already taken, the prices each
// clan last saw and what it paid. It imports nothing from the server, so saves.ts can use it without an import circle.
import type { TradeGood } from "@colony/shared/protocol";
import { TROOPS, type MarketPrice, type TroopKind } from "@colony/shared/towns";

export interface Hired { clan: number; kind: TroopKind; unpaid: number }
export const hired = new Map<string, Hired>();
// "clan|town|period|slot" of every volunteer already taken.
export const taken = new Set<string>();
// "clan|town" -> the prices there on `day`.
export const seen = new Map<string, { day: number; discount: number; prices: MarketPrice[] }>();
// "clan|good" -> units bought and still counted, and the gold they cost.
const bought = new Map<string, { qty: number; gold: number }>();

export const round2 = (v: number) => Math.round(v * 100) / 100;

export function noteTrade(clan: number, good: TradeGood, qty: number, gold: number) {
  const key = `${clan}|${good}`;
  const had = bought.get(key) ?? { qty: 0, gold: 0 };
  if (qty > 0) bought.set(key, { qty: had.qty + qty, gold: had.gold + gold });
  // Sold: the average stays, the count shrinks.
  else if (had.qty > 0) {
    const left = Math.max(0, had.qty + qty);
    if (left === 0) bought.delete(key);
    else bought.set(key, { qty: left, gold: (had.gold * left) / had.qty });
  }
}

export function paidFor(clan: number, good: TradeGood): number | undefined {
  const had = bought.get(`${clan}|${good}`);
  return had && had.qty > 0 ? round2(had.gold / had.qty) : undefined;
}

export function restoreTownRecruit(raw: unknown) {
  hired.clear();
  taken.clear();
  const data = raw as { hired?: [string, Hired][]; taken?: string[] } | undefined;
  for (const [id, h] of data?.hired ?? []) if (h && TROOPS[h.kind]) hired.set(id, { ...h });
  for (const k of data?.taken ?? []) taken.add(String(k));
}

// The save's two town fields, each left out altogether while there is nothing to remember.
export const townLedgerForSave = (): { townRecruit?: unknown; townMarket?: unknown } => ({
  ...(hired.size || taken.size ? { townRecruit: { hired: Array.from(hired), taken: Array.from(taken) } } : {}),
  ...(seen.size || bought.size ? { townMarket: { seen: Array.from(seen), bought: Array.from(bought) } } : {}),
});
export function restoreTownMarket(raw: unknown) {
  seen.clear();
  bought.clear();
  const data = raw as { seen?: [string, { day: number; discount: number; prices: MarketPrice[] }][]; bought?: [string, { qty: number; gold: number }][] } | undefined;
  for (const [k, v] of data?.seen ?? []) seen.set(k, v);
  for (const [k, v] of data?.bought ?? []) bought.set(k, v);
}
