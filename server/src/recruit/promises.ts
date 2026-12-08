// Promises engine: the ONLY place a recruiting promise moves gold. Flow: propose (nothing charged) -> confirm (the
// up-front gold leaves the clan stock into escrow, exactly once) -> join (escrow is paid out) or cancel (refunded).
// After joining, a weekly wage is charged; three missed weeks and the recruit leaves. Pure rules, no model involved.
import { canAfford, spend } from "../construction.js";
import { state } from "../state.js";
import { MAX_UPFRONT_GOLD, MAX_WEEKLY_WAGE, WAGE_MISSES_BEFORE_LEAVING, WAGE_PERIOD_DAYS, parseOffer, type Offer } from "@colony/shared/recruit";

export type DealStatus = "pending" | "escrowed" | "active" | "ended" | "refunded";
export interface Deal { id: number; owner: string; clan: number; candidateId: string; missLimit: number; offer: Offer; escrow: number; status: DealStatus; missed: number; lastWageDay: number; endedReason?: string }
export type DealResult = { ok: true; deal: Deal; message: string } | { ok: false; reason: string };

let deals: Deal[] = [];
let nextId = 1;
export const dealLog: string[] = [];
const note = (s: string) => { dealLog.push(s); if (dealLog.length > 200) dealLog.shift(); };
const validInt = (n: unknown, max: number): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= max;

const cleanOffer = (o: Offer): Offer => ({ upfront: o.upfront, wage: o.wage, ...(o.house === true ? { house: true } : {}), ...(o.rank === true ? { rank: true } : {}) });

export const dealsOf = (owner: string) => deals.filter((d) => d.owner === owner);
export const dealById = (id: number) => deals.find((d) => d.id === id);
export const dealFor = (owner: string, candidateId: string) => deals.find((d) => d.owner === owner && d.candidateId === candidateId && (d.status === "pending" || d.status === "escrowed" || d.status === "active"));

// Step 1: record what the player offered. No gold moves. Replaces an unconfirmed offer for the same person.
export function proposeOffer(owner: string, candidateId: string, offer: Offer | string, clan = 0, missLimit = WAGE_MISSES_BEFORE_LEAVING): DealResult {
  const parsed = typeof offer === "string" ? parseOffer(offer) : { ok: true as const, offer };
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  const o = parsed.offer;
  if (!validInt(o.upfront, MAX_UPFRONT_GOLD) || !validInt(o.wage, MAX_WEEKLY_WAGE) || (o.upfront === 0 && o.wage === 0 && !o.house && !o.rank)) return { ok: false, reason: "That is not a valid offer." };
  const open = dealFor(owner, candidateId);
  if (open && open.status !== "pending") return { ok: false, reason: "You already have a deal with them." };
  if (open) deals = deals.filter((d) => d !== open);
  const deal: Deal = { id: nextId++, owner, clan, candidateId, missLimit: Math.max(1, Math.min(WAGE_MISSES_BEFORE_LEAVING, Math.floor(missLimit) || WAGE_MISSES_BEFORE_LEAVING)), offer: cleanOffer(o), escrow: 0, status: "pending", missed: 0, lastWageDay: 0 };
  deals.push(deal);
  return { ok: true, deal, message: "Offer ready: confirm to promise it." };
}

// Step 2: the player pressed Confirm. Takes the up-front gold now, once. A second press does nothing.
export function confirmDeal(owner: string, dealId: number): DealResult {
  const deal = dealById(dealId);
  if (!deal || deal.owner !== owner) return { ok: false, reason: "No such offer." };
  if (deal.status !== "pending") return { ok: false, reason: "That offer is already confirmed." };
  const cost = { gold: deal.offer.upfront };
  if (deal.offer.upfront > 0) {
    if (!canAfford(cost)) return { ok: false, reason: `You need ${deal.offer.upfront} gold.` };
    spend(cost);
  }
  deal.escrow = deal.offer.upfront;
  deal.status = "escrowed";
  note(`Promise ${deal.id}: ${deal.escrow} gold held for ${deal.candidateId}.`);
  return { ok: true, deal, message: deal.escrow ? `${deal.escrow} gold set aside.` : "Promise made." };
}

// Step 3a: they agreed. The escrow is paid to them (it leaves the game); a wage starts if one was promised.
export function completeJoin(dealId: number, today: number): DealResult {
  const deal = dealById(dealId);
  if (!deal || deal.status !== "escrowed") return { ok: false, reason: "Nothing confirmed to complete." };
  const paid = deal.escrow;
  deal.escrow = 0;
  deal.status = deal.offer.wage > 0 ? "active" : "ended";
  deal.lastWageDay = today;
  if (deal.status === "ended") deal.endedReason = "paid in full";
  note(`Promise ${deal.id}: ${paid} gold paid to ${deal.candidateId}.`);
  return { ok: true, deal, message: `Paid ${paid} gold.` };
}

// Step 3b: they walked away or the player cancelled. Anything held comes straight back.
export function cancelDeal(owner: string, dealId: number): DealResult {
  const deal = dealById(dealId);
  if (!deal || deal.owner !== owner) return { ok: false, reason: "No such offer." };
  if (deal.status !== "pending" && deal.status !== "escrowed") return { ok: false, reason: "Too late to cancel." };
  const back = deal.escrow;
  if (back > 0) state.stock.gold = (state.stock.gold ?? 0) + back;
  deal.escrow = 0;
  deal.status = "refunded";
  note(`Promise ${deal.id}: ${back} gold returned.`);
  return { ok: true, deal, message: back ? `${back} gold returned.` : "Offer withdrawn." };
}

// Weekly wages, called once per dawn with the game day. Returns the candidate ids that quit this call.
export function chargeWages(today: number, clan = 0, onWage?: (deal: Deal, paid: boolean) => void, laidUp: (candidateId: string) => boolean = () => false): string[] {
  const left: string[] = [];
  for (const d of deals) {
    if (d.status !== "active" || d.clan !== clan || today - d.lastWageDay < WAGE_PERIOD_DAYS) continue;
    d.lastWageDay = today;
    if (laidUp(d.candidateId)) continue;
    const cost = { gold: d.offer.wage };
    if (canAfford(cost)) { spend(cost); d.missed = 0; onWage?.(d, true); continue; }
    d.missed++;
    onWage?.(d, false);
    if (d.missed >= d.missLimit) { d.status = "ended"; d.endedReason = "unpaid"; left.push(d.candidateId); note(`Promise ${d.id}: ${d.candidateId} left, unpaid.`); }
  }
  return left;
}

export const endDeal = (dealId: number, why: string) => { const d = dealById(dealId); if (d && d.status === "active") { d.status = "ended"; d.endedReason = why; } };
export const dealsForSave = () => ({ nextId, deals: JSON.parse(JSON.stringify(deals)) as Deal[] });
export function restoreDeals(raw: unknown) {
  deals = []; nextId = 1;
  const r = raw as { nextId?: unknown; deals?: unknown } | undefined;
  if (!r || !Array.isArray(r.deals)) return;
  for (const d of r.deals as Deal[]) {
    if (!d || typeof d.id !== "number" || typeof d.owner !== "string" || typeof d.candidateId !== "string" || !d.offer) continue;
    if (!validInt(d.offer.upfront, MAX_UPFRONT_GOLD) || !validInt(d.offer.wage, MAX_WEEKLY_WAGE) || !validInt(d.escrow, MAX_UPFRONT_GOLD)) continue;
    deals.push({ id: d.id, owner: d.owner, clan: Number(d.clan) || 0, candidateId: d.candidateId, missLimit: Math.max(1, Math.min(WAGE_MISSES_BEFORE_LEAVING, Number(d.missLimit) || WAGE_MISSES_BEFORE_LEAVING)), offer: cleanOffer(d.offer), escrow: d.escrow, status: d.status, missed: Math.max(0, Number(d.missed) || 0), lastWageDay: Number(d.lastWageDay) || 0, endedReason: d.endedReason });
  }
  nextId = Math.max(Number(r.nextId) || 1, ...deals.map((d) => d.id + 1), 1);
}
