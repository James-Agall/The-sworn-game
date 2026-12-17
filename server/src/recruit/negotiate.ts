// One conversation turn, decided by code. The model (if on) may only word the reply; buttons work with it off.
import { ARGUMENTS, JOIN_WILLINGNESS, MAX_EXCHANGES_PER_DAY, MAX_MISSES, offerValue, type ArgumentId, type Candidate, type Negotiation, type Offer } from "@colony/shared/recruit";

export type Response = "accept" | "counter" | "ask_for_proof" | "refuse" | "walk_away" | "stall" | "tired";
export interface Turn { response: Response; willingness: number; delta: number; minPrice: number; note: string; legal?: Response[]; wantsWage?: number }
// Replies that only differ in manner. Accepting, walking away and being talked out are never up for choice.
export function legalReplies(response: Response, willingness: number, offered: boolean): Response[] {
  if (response === "counter") return ["counter", "ask_for_proof"];
  if ((response === "stall" || response === "ask_for_proof") && willingness >= 45) return offered ? ["ask_for_proof", "stall"] : ["stall", "ask_for_proof"];
  if (response === "refuse" && willingness >= 35) return ["refuse", "stall"];
  return [response];
}

export function startNegotiation(c: Candidate, owner: string, day: number, opinion = 0): Negotiation {
  return { candidateId: c.id, owner, willingness: Math.max(5, Math.min(45, 20 + Math.round(opinion / 4))), exchanges: 0, day, usedArgs: [], bestOfferValue: 0, blockedUntilDay: 0 };
}

// A reason speaks to a trait: below PUT_OFF it puts them off instead (-10 at 0, +15 at 100).
const PUT_OFF = 40;
const appeal = (trait: number) => (trait - PUT_OFF) / 4;
// How strongly each argument lands on this person, before repeats. What they want (c.want) always lands.
export function argumentStrength(c: Candidate, arg: ArgumentId): number {
  const t = c.traits;
  switch (arg) {
    case "pay": return 6 + t.greed / 12;
    case "safety": return appeal(t.fear);
    case "glory": return appeal(t.ambition);
    case "faith": return appeal(t.faith);
    case "kin": return appeal(t.kinship);
    case "shared_enemy": return appeal((t.ambition + t.fear) / 2);
    case "home": return appeal(t.loyalty);
    case "honest_story": return 6 + t.loyalty / 25 - t.greed / 40;
    case "threat": return t.fear >= 60 && t.loyalty < 50 ? 10 : -15;
  }
}

// The least they'll take, falling as willingness rises. Only someone who is not greedy can be won over by words alone.
export const minPrice = (c: Candidate, willingness: number) => willingness >= 75 && c.traits.greed < 40 ? 0 : Math.round(c.asking * Math.max(0.15, 1.2 - willingness / 100));

// `held`: the confirmed offer their price is measured against (the one just made, unless one is already held).
export function takeTurn(c: Candidate, n: Negotiation, arg: ArgumentId, offer: Offer | null, day: number, held: Offer | null = offer): Turn {
  if (!ARGUMENTS.includes(arg)) return { response: "stall", willingness: n.willingness, delta: 0, minPrice: minPrice(c, n.willingness), note: "unknown argument" };
  if (day > n.day) { n.day = day; n.exchanges = 0; }
  if (day < n.blockedUntilDay) return { response: "walk_away", willingness: n.willingness, delta: 0, minPrice: minPrice(c, n.willingness), note: "still angry" };
  if (n.exchanges >= MAX_EXCHANGES_PER_DAY) return { response: "tired", willingness: n.willingness, delta: 0, minPrice: minPrice(c, n.willingness), note: "talked out for today" };
  n.exchanges++;
  let delta = 0;
  const repeat = n.usedArgs.includes(arg);
  if (repeat) delta = -6;
  else {
    delta = argumentStrength(c, arg);
    if (arg === c.want) delta = Math.max(0, delta) + 12;
    n.usedArgs.push(arg);
  }
  // A better offer than any before helps; the same or a worse one does not.
  const ov = offer ? offerValue(offer) : 0;
  if (arg === "pay" && offer && ov > n.bestOfferValue) {
    delta += Math.min(30, Math.round(20 * ov / Math.max(1, c.asking)));
    n.bestOfferValue = ov;
  } else if (offer && ov > n.bestOfferValue) n.bestOfferValue = ov;
  delta = Math.round(delta);
  n.willingness = Math.max(0, Math.min(100, n.willingness + delta));
  if (delta < 0 && !repeat && arg !== "pay") n.misses = (n.misses ?? 0) + 1;
  const need = minPrice(c, n.willingness), standing = held ? offerValue(held) : 0, paid = (held?.wage ?? 0) >= (c.wage ?? 0);
  let response: Response;
  if ((n.misses ?? 0) >= MAX_MISSES) { response = "walk_away"; n.blockedUntilDay = Number.MAX_SAFE_INTEGER; }
  else if (arg === "threat" && delta < 0) { response = "refuse"; }
  else if (n.willingness >= JOIN_WILLINGNESS && standing >= need && paid) response = "accept";
  else if (n.willingness >= JOIN_WILLINGNESS) response = "counter";           // won over, but the price is short
  else if (n.exchanges >= 3 && n.willingness < 25) { response = "walk_away"; n.blockedUntilDay = day + 2; }
  else if (n.willingness >= 45) response = n.bestOfferValue ? "ask_for_proof" : "stall";
  else response = "refuse";
  const legal = arg === "threat" ? [response] : legalReplies(response, n.willingness, n.bestOfferValue > 0);
  return { response, legal, willingness: n.willingness, delta, minPrice: need, note: repeat ? "repeated argument" : arg === c.want ? "struck a nerve" : delta < 0 ? "put off" : "", ...(paid ? {} : { wantsWage: c.wage }) };
}
export const willingnessWords = (w: number) => w >= 70 ? "ready to join" : w >= 45 ? "leaning your way" : w >= 25 ? "unconvinced" : "cold";
