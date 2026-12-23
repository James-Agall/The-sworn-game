// Tavern wanderers: the dialogue pages and button handlers for recruiting by persuasion. Everything here is decided by
// code (negotiate.ts, promises.ts). It works with the language model off; a model may only reword the lines later.
import { ARGUMENTS, ARGUMENT_LABEL, MAX_EXCHANGES_PER_DAY, SOURCE_LABEL, classifyArgument, offerText, offerValue, parseOffer, pledgesOf, type ArgumentId, type Candidate, type Negotiation, type Offer, type RecruitCard } from "@colony/shared/recruit";
import { canAfford } from "../costs.js";
import { clans, state } from "../state.js";
import { renownOf, renownTavernSeats } from "../renown.js";
import { LOYALTY, addRecruit, brokenPenalty, changeLoyalty, loyaltyDawn, loyaltyForSave, noteDeath, recruitByColonist, removeRecruit, restoreLoyalty } from "./loyalty.js";

import { banditCandidates, mercenaryCandidates, settlementCandidates, tavernCandidates, REFRESH_DAYS, SETTLEMENT_PERIOD_DAYS } from "./candidates.js";
import { poached } from "./departed.js";
import { startNegotiation, takeTurn, willingnessWords, type Response } from "./negotiate.js";
import { cancelDeal, chargeWages, completeJoin, confirmDeal, dealFor, dealsForSave, endDeal, proposeOffer, restoreDeals, type Deal } from "./promises.js";

export interface Choice { label: string; action: "recruit"; arg: string; disabled?: string }
// `line` is the candidate's spoken quote inside `text`; `reword` describes it so a model may rephrase it (never the facts).
export interface Page { text: string; choices: Choice[]; line?: string; reword?: { name: string; mood: string; traits: string[]; act: string; facts: string[] }; recruitId?: string; card?: RecruitCard; choose?: { options: { id: string; label: string; line: string }[]; fallback: string; facts: string[] } }
export interface Ctx {
  owner: string; clan: number; tavernKey: string; day: number; opinion?: number;
  hire: (c: Candidate) => string | null; // spawns the recruit; returns an error text, or null on success
  // Set when talking to another settlement's leader or captain: its residents are the candidates, and poaching has a price.
  site?: { id: string; name: string; relation: number; adjustRelation: (delta: number) => void; announce: (text: string) => void; depart?: () => void };
}
export const POACH_RELATION_COST = 6, POACH_PER_SITE_PER_WEEK = 2, POACH_PER_WEEK = 3;
const poachCount = (day: number, site?: string) => poached.filter((p) => day - p.day < SETTLEMENT_PERIOD_DAYS && (!site || p.site === site)).length;

let seed = 0;
const negotiations = new Map<string, Negotiation>();   // key: owner|candidateId
const hired = new Map<string, string>();                // candidateId -> colonist id
const active = new Map<string, string>();               // owner -> the traveller they are speaking with (typing box)
export const recruitActive = (owner: string) => active.get(owner);
export const recruitEnd = (owner: string) => { active.delete(owner); };
const key = (owner: string, id: string) => `${owner}|${id}`;
const worldSeed = () => seed || (seed = 1 + Math.floor(Math.random() * 2 ** 30));

const poolFor = (c: Ctx) => {
  const taken = new Set(hired.keys()), s = worldSeed();
  if (c.site) return poachCount(c.day, c.site.id) >= POACH_PER_SITE_PER_WEEK || poachCount(c.day) >= POACH_PER_WEEK ? [] : settlementCandidates(s, c.site.id, c.day, taken);
  return [...tavernCandidates(s, c.tavernKey, c.day, taken, renownTavernSeats(renownOf(clans.find((k) => k.id === c.clan) ?? state.clan))), ...mercenaryCandidates(s, c.tavernKey, c.day, taken), ...banditCandidates(s, c.tavernKey, c.day, state.campsDestroyed ?? 0, taken)];
};
const find = (c: Ctx, id: string) => poolFor(c).find((x) => x.id === id);
const back: Choice = { label: "Leave them be.", action: "recruit", arg: "list" };

const LINES: Record<Response, string[]> = {
  accept: ["\"Aye. You have my sword, and my word.\"", "\"You have convinced me. Lead on.\""],
  counter: ["\"I like what I hear, but the purse is too light for me.\"", "\"We are close. Sweeten it and I am yours.\""],
  ask_for_proof: ["\"Fine words. Show me they are more than words.\"", "\"Talk is cheap. What are you really offering?\""],
  refuse: ["\"No. That does not move me.\"", "\"You will have to do better than that.\""],
  walk_away: ["\"We are done here.\" They turn their back on you.", "\"Enough. Do not waste my time again today.\""],
  stall: ["\"Hm. Keep talking, I am listening.\"", "\"I have not made up my mind.\""],
  tired: ["\"My head spins. Let us speak again tomorrow.\""],
};
const GONE_FOR_GOOD = "\"We are done here, and there is nothing more to say.\" They will not hear any more from you.";
const REPLY_LABEL: Record<Response, string> = { accept: "agree", counter: "ask for more", ask_for_proof: "ask for proof", refuse: "refuse", walk_away: "walk away", stall: "hear more", tired: "rest" };
const pick = (xs: string[], n: number) => xs[Math.abs(n) % xs.length];

export function wanderersList(c: Ctx): Page {
  const pool = poolFor(c);
  if (!pool.length) return { text: c.site ? `${c.site.name}'s people are watching you closely. No one else will leave this week.` : "No wanderers sit at the tables just now. New faces come through every few days.", choices: [] };
  return {
    text: c.site ? `A few of ${c.site.name}'s people look restless. Each one who leaves is a loss to the town, and the town will not forget it.` : "A few travellers sit apart from the regulars, weighing who might be worth following.",
    choices: pool.map((x) => ({ label: `${x.name} (${SOURCE_LABEL[x.source]}, ${x.cls}, level ${x.level})`, action: "recruit" as const, arg: `meet|${x.id}` })),
  };
}

function negotiationFor(c: Ctx, cand: Candidate): Negotiation {
  const n = negotiations.get(key(c.owner, cand.id)) ?? startNegotiation(cand, c.owner, c.day, (c.site?.relation ?? c.opinion ?? 0) - brokenPenalty(c.clan, c.day));
  negotiations.set(key(c.owner, cand.id), n);
  return n;
}

// The weekly pay the buttons offer.
const weeklyPay = (cand: Candidate) => Math.max(1, cand.wage ?? 0, Math.round(cand.asking / 8));

function meetPage(c: Ctx, cand: Candidate, said?: string, deal?: Deal, quote?: { base: string; act: string }): Page {
  const n = negotiationFor(c, cand);
  const open = deal ?? dealFor(c.owner, cand.id);
  const head = `${cand.name}: ${cand.backstory}\nThey seem ${willingnessWords(n.willingness)}.${cand.wage ? ` They expect weekly pay: at least ${cand.wage} gold.` : cand.cls !== "healer" ? " They will draw the army's daily wage." : ""}`;
  const held = open && open.status === "escrowed" ? `\nPromised and held: ${offerText(open.offer)}.` : "";
  const pend = open && open.status === "pending" ? `\nOffer ready: ${offerText(open.offer)}. Confirm to promise it.` : "";
  const text = (said ? said + "\n\n" : "") + head + held + pend;
  const choices: Choice[] = [];
  if (open && open.status === "pending") {
    const need = open.offer.upfront;
    choices.push({ label: `Confirm: promise ${offerText(open.offer)}.`, action: "recruit", arg: `confirm|${cand.id}|${open.id}`, disabled: need && !canAfford({ gold: need }) ? `Needs ${need} gold` : undefined });
    choices.push({ label: "Withdraw the offer.", action: "recruit", arg: `withdraw|${cand.id}|${open.id}` });
  } else {
    const a = cand.asking;
    // Worth about 0.8, 1 and 1.5 times their price to someone who insists on weekly pay; 0.5, 1 and 1 to the rest.
    const up = (share: number, wage: number): Offer => ({ upfront: Math.max(5, Math.round(a * share)), wage }), weekly = weeklyPay(cand);
    const opts: Offer[] = cand.wage ? [up(0.3, weekly), up(0.5, weekly), up(1, weekly)] : [up(0.5, 0), up(1, 0), up(0.5, weekly)];
    for (const o of opts) choices.push({ label: `Promise ${offerText(o)}.`, action: "recruit", arg: `offer|${cand.id}|${o.upfront}|${o.wage}` });
    if (open && open.status === "escrowed") choices.push({ label: `Take back your promise (${open.offer.upfront} gold returned).`, action: "recruit", arg: `withdraw|${cand.id}|${open.id}` });
    const some = Math.max(5, Math.round(a * 0.3)), pay = cand.wage ? weekly : 0;
    choices.push({ label: `Promise ${offerText({ upfront: some, wage: pay, house: true })}.`, action: "recruit", arg: `pledge|${cand.id}|${some}|house` });
    choices.push({ label: `Promise ${offerText({ upfront: some, wage: pay, rank: true })}.`, action: "recruit", arg: `pledge|${cand.id}|${some}|rank` });
    for (const g of ARGUMENTS.filter((x) => x !== "pay")) choices.push({ label: ARGUMENT_LABEL[g] + ".", action: "recruit", arg: `arg|${cand.id}|${g}` });
  }
  choices.push(back);
  active.set(c.owner, cand.id);
  const card: RecruitCard = {
    name: cand.name, kind: `${SOURCE_LABEL[cand.source]}, ${cand.cls}`, level: cand.level, mood: willingnessWords(n.willingness),
    ...(open?.status === "pending" ? { offer: offerText(open.offer) } : {}), ...(open?.status === "escrowed" ? { held: offerText(open.offer) } : {}),
    promisesLeft: Math.max(0, MAX_EXCHANGES_PER_DAY - (c.day > n.day ? 0 : n.exchanges)),
  };
  const page: Page = { text, choices, recruitId: cand.id, card };
  if (quote) {
    page.line = quote.base;
    page.reword = { name: cand.name, mood: willingnessWords(n.willingness), traits: [cand.cls, cand.backstory.slice(0, 80)], act: quote.act, facts: [`${cand.name} is a ${cand.cls}`, cand.backstory, `they are ${willingnessWords(n.willingness)}`] };
  }
  return page;
}

// Free text typed to the traveller. Code reads it: an amount of gold becomes an offer that still needs Confirm; anything
// that fits an argument type takes a turn; nothing else changes anything. A model is never asked what it means.
export function recruitTyped(c: Ctx, text: string): Page | null {
  const id = active.get(c.owner);
  const cand = id ? find(c, id) : undefined;
  if (!cand) return null;
  const offer = parseOffer(text);
  if (offer.ok) {
    const existing = dealFor(c.owner, cand.id);
    if (existing && existing.status === "escrowed") cancelDeal(c.owner, existing.id);
    const r = proposeOffer(c.owner, cand.id, offer.offer, c.clan, cand.missLimit);
    return r.ok ? meetPage(c, cand, undefined, r.deal) : meetPage(c, cand, r.reason);
  }
  const arg = classifyArgument(text);
  if (!arg || arg === "pay") return meetPage(c, cand, "They wait for something they can weigh: a promise, a reason, a name.");
  return turn(c, cand, arg, null);
}

// Runs one turn and builds the reply page. Joining pays the escrow and recruits the person.
// Poaching from another settlement costs it goodwill and is capped per week.
function afterHire(c: Ctx, cand: Candidate, offer?: Offer) {
  const colonistId = hired.get(cand.id);
  if (colonistId) addRecruit({ colonistId, candidateId: cand.id, name: cand.name, owner: c.owner, clan: c.clan, source: cand.source, traitLoyalty: cand.traits.loyalty, day: c.day, pledges: offer ? pledgesOf(offer) : [] });
  if (cand.source !== "settlement" || !c.site) return;
  poached.push({ site: c.site.id, day: c.day });
  c.site.adjustRelation(-POACH_RELATION_COST);
  c.site.depart?.();
  c.site.announce(`${cand.name} left ${c.site.name} to follow you. Its people are bitter about it.`);
}
function turn(c: Ctx, cand: Candidate, arg: ArgumentId, offer: Offer | null): Page {
  const n = negotiationFor(c, cand);
  const deal = dealFor(c.owner, cand.id), held = offer ?? (deal?.status === "escrowed" ? deal.offer : null);
  const t = takeTurn(cand, n, arg, offer, c.day, held);
  const forGood = t.response === "walk_away" && n.blockedUntilDay >= Number.MAX_SAFE_INTEGER;
  let line = forGood ? GONE_FOR_GOOD : pick(LINES[t.response], n.exchanges + n.willingness);
  const short = t.minPrice - (held ? offerValue(held) : 0);
  if (t.response === "counter" && t.wantsWage) line += ` (They want to be paid every week: at least ${t.wantsWage} gold.)`;
  else if (t.response === "counter" && short > 0) line += ` (They want about ${short} gold more in value.)`;
  if (t.note === "put off" && t.response !== "walk_away") line += " (That was the wrong thing to say to them.)";
  if (t.response === "accept") {
    if (deal && deal.status === "escrowed") {
      const err = c.hire(cand);
      if (err) return { text: line + "\n\n" + err, choices: [back] };
      completeJoin(deal.id, c.day);
      afterHire(c, cand, deal.offer);
      n.outcome = "joined";
      if (!hired.has(cand.id)) hired.set(cand.id, "");
      active.delete(c.owner);
      return { text: `${line}\n\n${cand.name} joins you.${deal.offer.upfront ? ` ${deal.offer.upfront} gold paid.` : ""}${deal.offer.wage ? ` They will expect ${deal.offer.wage} gold a week.` : ""}`, choices: [] };
    }
    // Won over by words alone, nothing owed.
    const err = c.hire(cand);
    if (err) return { text: line + "\n\n" + err, choices: [back] };
    afterHire(c, cand);
    n.outcome = "joined";
    if (!hired.has(cand.id)) hired.set(cand.id, "");
    active.delete(c.owner);
    return { text: `${line}\n\n${cand.name} joins you, asking nothing.`, choices: [] };
  }
  if (t.response === "walk_away" && deal && deal.status === "escrowed") {
    const r = cancelDeal(c.owner, deal.id);
    line += r.ok ? `\n${r.message}` : "";
  }
  const base = forGood ? GONE_FOR_GOOD : pick(LINES[t.response], n.exchanges + n.willingness);
  const page = meetPage(c, cand, line, undefined, { base, act: t.response });
  const legal = t.legal ?? [];
  if (legal.length > 1) page.choose = {
    fallback: t.response, facts: [cand.backstory, `They are ${willingnessWords(n.willingness)}.`, `They care most about ${ARGUMENT_LABEL[cand.want].toLowerCase()}.`],
    options: legal.map((id) => ({ id, label: REPLY_LABEL[id], line: pick(LINES[id], n.exchanges + n.willingness) })),
  };
  return page;
}

export function recruitAction(c: Ctx, arg: string): Page | null {
  const [op, id, a, b] = arg.split("|");
  if (op === "list") { active.delete(c.owner); return wanderersList(c); }
  const cand = id ? find(c, id) : undefined;
  if (!cand) return { text: "That traveller has moved on.", choices: [back] };
  if (op === "meet") return meetPage(c, cand);
  if (op === "arg") return ARGUMENTS.includes(a as ArgumentId) && a !== "pay" ? turn(c, cand, a as ArgumentId, null) : meetPage(c, cand);
  if (op === "pledge" && (b === "house" || b === "rank")) {
    const existing = dealFor(c.owner, cand.id);
    if (existing && existing.status === "escrowed") cancelDeal(c.owner, existing.id);
    const r = proposeOffer(c.owner, cand.id, { upfront: Number(a), wage: cand.wage ? weeklyPay(cand) : 0, [b]: true }, c.clan, cand.missLimit);
    return r.ok ? meetPage(c, cand, undefined, r.deal) : meetPage(c, cand, r.reason);
  }
  if (op === "offer") {
    const existing = dealFor(c.owner, cand.id);
    if (existing && existing.status === "escrowed") cancelDeal(c.owner, existing.id);        // raising the offer: the held gold comes back first
    const r = proposeOffer(c.owner, cand.id, { upfront: Number(a), wage: Number(b) }, c.clan, cand.missLimit);
    return r.ok ? meetPage(c, cand, undefined, r.deal) : meetPage(c, cand, r.reason);
  }
  if (op === "confirm") {
    const r = confirmDeal(c.owner, Number(a));
    if (!r.ok) return meetPage(c, cand, r.reason);
    return turn(c, cand, "pay", r.deal.offer);
  }
  if (op === "withdraw") { const r = cancelDeal(c.owner, Number(a)); return meetPage(c, cand, r.ok ? r.message : r.reason); }
  return meetPage(c, cand);
}

// New faces come through every few days: the id carries the period a person sits at the tables ("tav:inn:3:0").
const movedOn = (candidateId: string, day: number) => {
  const part = candidateId.split(":"), period = Number(part[part.length - 2]);
  return Number.isFinite(period) && Math.floor(Math.max(0, day) / (part[0] === "set" ? SETTLEMENT_PERIOD_DAYS : REFRESH_DAYS)) > period;
};
const endDealOf = (owner: string, candidateId: string, why: string) => { const d = dealFor(owner, candidateId); if (d) endDeal(d.id, why); };

// Dawn: weekly wages, then loyalty. Anyone left unpaid or too unhappy leaves. Returns the colonist ids that quit.
export function recruitDawn(clan: number, day: number, notify: (text: string) => void = () => {}, laidUp: (colonistId: string) => boolean = () => false): string[] {
  // Gold held for someone who has moved on, or joined another, comes back.
  for (const d of dealsForSave().deals) {
    if (d.clan !== clan || (d.status !== "pending" && d.status !== "escrowed") || !(hired.has(d.candidateId) || movedOn(d.candidateId, day))) continue;
    const r = cancelDeal(d.owner, d.id);
    if (r.ok && d.offer.upfront > 0 && r.message.includes("gold")) notify(`Someone you made a promise to has moved on. ${r.message}`);
  }
  const unpaid = chargeWages(day, clan, (d, paid) => {
    const r = recruitByColonist(hired.get(d.candidateId) ?? "");
    if (r) changeLoyalty(r, paid ? LOYALTY.paid : LOYALTY.missed);
  }, (cid) => laidUp(hired.get(cid) ?? ""));
  const quit = unpaid.map((cid) => hired.get(cid) ?? "").filter(Boolean);
  for (const id of quit) { const r = removeRecruit(id); if (r) notify(`${r.name} has left your service, unpaid.`); }
  const mood = loyaltyDawn(clan, day, laidUp);
  for (const [cid, colonistId] of hired) if (mood.quit.includes(colonistId)) for (const n of negotiations.values()) if (n.candidateId === cid) endDealOf(n.owner, cid, "left");
  mood.notices.forEach(notify);
  return [...quit, ...mood.quit];
}

// A recruit has died or deserted: their wage stops. Returns false when the colonist was never a recruit.
export function recruitGone(colonistId: string, died: boolean): boolean {
  const r = died ? noteDeath(colonistId) : removeRecruit(colonistId);
  // Recruits hired before loyalty records existed are known only by who was hired.
  const candidateId = r?.candidateId ?? [...hired].find(([, id]) => id === colonistId)?.[0];
  if (!candidateId) return false;
  for (const d of dealsForSave().deals) if (d.candidateId === candidateId && d.status === "active") endDeal(d.id, died ? "died" : "left");
  return true;
}
export function noteHired(candidateId: string, colonistId: string) { hired.set(candidateId, colonistId); }
export const recruitForSave = () => ({ seed, poached: [...poached], hired: [...hired], negotiations: [...negotiations.values()], deals: dealsForSave(), loyalty: loyaltyForSave() });
export function restoreRecruit(raw: unknown) {
  negotiations.clear(); hired.clear(); poached.length = 0; seed = 0;
  const pz = (raw as { poached?: unknown } | undefined)?.poached;
  if (Array.isArray(pz)) for (const x of pz as { site?: unknown; day?: unknown }[]) if (x && typeof x.site === "string" && Number.isFinite(x.day)) poached.push({ site: x.site, day: x.day as number });
  const r = raw as { seed?: unknown; hired?: unknown; negotiations?: unknown; deals?: unknown } | undefined;
  restoreDeals(r?.deals);
  restoreLoyalty((raw as { loyalty?: unknown } | undefined)?.loyalty);
  if (!r) return;
  seed = Number.isSafeInteger(r.seed) ? (r.seed as number) : 0;
  if (Array.isArray(r.hired)) for (const h of r.hired) if (Array.isArray(h) && typeof h[0] === "string" && typeof h[1] === "string") hired.set(h[0], h[1]);
  if (Array.isArray(r.negotiations)) for (const n of r.negotiations as Negotiation[]) if (n && typeof n.owner === "string" && typeof n.candidateId === "string" && Number.isFinite(n.willingness)) negotiations.set(key(n.owner, n.candidateId), { ...n, usedArgs: Array.isArray(n.usedArgs) ? n.usedArgs : [] });
}
