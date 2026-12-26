import { TileType } from "@colony/shared/protocol";
import { INN_REST_GOLD, INN_RUMOUR_GOLD, TAVERN_DRINK_GOLD } from "@colony/shared/interiors";
// Q7.6: what a smith, a priest and an innkeeper know of their own trade, and the plain orders a hero may give them in typed
// words. Code reads the order and code decides what comes of it (herolife.ts); the model only talks.

export type RoleWant = "shopHaggle" | "shop" | "drink" | "innRest" | "innRumour" | "roleWork";
const HAGGLE = /\bhaggl\w*|\b(?:lower|drop|cut|better|fairer|best|cheaper|friendlier) (?:your |the |me a )?(?:prices?|deal|rates?)\b|\b(?:too|bit|very|so) (?:dear|expensive|steep|much gold|costly)\b|\bdiscount\b|\b(?:any|something|do it|go|sell (?:it|them)(?: to me)?) cheaper\b|\b(?:knock|take) (?:a bit |some(?:thing)? |a little |a few coins? )?off\b|\bmeet me half\s?way\b|\bcome down (?:on|in) (?:the |your )?price/i;
const SHOP = /\b(?:show|let) me (?:see |look at )?(?:your |the |what )(?:wares|goods|stock|shelves|you(?:'|’)?(?: ha)?ve(?: got)?|you sell)\b|\bsee your (?:wares|goods|stock)\b|\bi(?:'|’)?(?:d| would) like to (?:buy|sell|trade)\b|\bi want to (?:buy|sell|trade)\b|^(?:let(?:'|’)?s )?trade\b/i;
const DRINK = /\b(?:pour|give|get|buy|bring|have|fancy|want|like)\b[^?.!]*\b(?:drink|ale|beer|mug|pint|tankard)\b/i;
const REST = /\b(?:rent|need|want|take|have|get|like|give me|sleep in|pay for)\b[^?.!]*\b(?:bed|room)\b|\b(?:stay|rest|sleep) (?:here )?(?:for )?(?:the|to)\s?night\b/i;
const RUMOUR = /\b(?:buy|sell|pay)\b[^?.!]*\brumou?rs?\b/i;
const WORK = /\b(?:any|have you|got|need|looking for|give me) (?:any |some )?(?:work|jobs?|errands?)\b|\bneed anything (?:done|fetched)\b/i;
// The order in `text`, or null for talk. Asking ("what does a bed cost?") is talk: the facts below answer it.
export function roleWant(text: string): RoleWant | null {
  if (/\b(?:how much|what(?:'|’)?s? (?:does|do|is|are|did|would)|cost|do you (?:like|drink|ever)|did you)\b/i.test(text)) return null;
  if (HAGGLE.test(text)) return "shopHaggle";
  if (RUMOUR.test(text)) return "innRumour";
  if (SHOP.test(text)) return "shop";
  if (REST.test(text)) return "innRest";
  if (DRINK.test(text)) return "drink";
  return WORK.test(text) ? "roleWork" : null;
}
// A reason given with it ("I buy from you every week", "I cleared the bandits") counts for a little.
export const givesReason = (text: string) => /\b(?:because|since|friends?|regular|every (?:day|week)|often|always buy|many|several|a lot|bulk|cleared|saved|fought|protect\w*|coin in hand|pay now|neighbou?rs?)\b/i.test(text);

const SMITH = ["At the forge you use charcoal for heat, iron for the work, and a good ear: a blade rings true or it does not.", "You make nails, hinges, ploughshares, tools, and now and then a sword."];
const PRIEST = ["You keep the altar, marry couples, bury the dead and hear people's troubles.", "If a hero falls, a Church can call them back, for an offering of gold and some of what they have learned. Without a Church an heir carries on."];
const INNKEEPER = ["You pour ale, keep the fire in, and let beds to travellers.", "Travellers looking for work sit at the tables."];
export function roleFacts(role: "smith" | "priest" | "innkeeper"): string[] {
  return role === "smith" ? SMITH : role === "priest" ? PRIEST : INNKEEPER;
}
export const innPrices = () => `A drink is ${TAVERN_DRINK_GOLD} gold, a bed for the night ${INN_REST_GOLD} gold, and a rumour worth hearing ${INN_RUMOUR_GOLD} gold.`;
// The trade of a building's keeper: one of your own at their post, or a town's.
export const tradeAt = (tile: number | undefined): "smith" | "priest" | "innkeeper" | undefined =>
  tile === TileType.Blacksmith || tile === TileType.Bloomery ? "smith" : tile === TileType.ChurchPost ? "priest" : tile === TileType.Tavern ? "innkeeper" : undefined;
