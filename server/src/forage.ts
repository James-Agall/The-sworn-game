// Q4b.8 Foraging: a host at rest sends its soldiers out to gather food for the pack (armyUpkeep.ts). What they bring goes
// by the land, the season and what the region still has; the town whose region it is dislikes it.
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import type { CampaignRegion, WorldMapSnapshot } from "@colony/shared/campaign";
import {
  FOOD_PER_COLONIST_PER_DAY, FORAGE_DAYS, FORAGE_FOOD_PER_RELATION, FORAGE_HOURS, FORAGE_LAND, FORAGE_REGION_FOOD, FORAGE_REGROW, FORAGE_RELATION_MAX,
  FORAGE_SEASON, GAME_DAY_TICKS,
} from "./constants.js";
import type { Player, SiteState } from "./types.js";
import { players, sites, state } from "./state.js";
import { forEachClan } from "./clans.js";
import { armySoldiers, carryCapacity, isAway, logisticsOf, packLoad } from "./armyUpkeep.js";
import { calendarNow, gameDay, seasonsOn } from "./today.js";
import { regionAt } from "./worldMap.js";
import { held } from "./hostTravel.js";
import { adjustRelation } from "./sites.js";
import { broadcastEvent } from "./net.js";
import { sendEvent } from "./construction.js";

const TICKS = Math.round((FORAGE_HOURS / 24) * GAME_DAY_TICKS);
// They come back if the hero goes farther than this from where they were sent out.
const NEAR_TILES = 30;
const round1 = (n: number) => Math.round(n * 10) / 10;
const tileOf = (p: { x: number; y: number }) => ({ x: Math.floor(p.x / TILE_SIZE), y: Math.floor(p.y / TILE_SIZE) });
const inRegion = (r: CampaignRegion, x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

// Whose region it is: yours if you have a town there, else the human town in it nearest to its middle, else nobody's.
export function regionOwner(r: CampaignRegion, clan: number): { own: boolean; town?: SiteState } {
  if (state.townCenters.some((t) => (t.clan ?? 0) === clan && inRegion(r, t.x, t.y))) return { own: true };
  const mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2, d = (s: SiteState) => Math.hypot(s.keepX - mx, s.keepY - my);
  return { own: false, town: [...sites.values()].filter((s) => s.faction === "human" && !s.cleared && !s.captured && inRegion(r, s.keepX, s.keepY)).sort((a, b) => d(a) - d(b))[0] };
}
// What is left to find in a region (active clan).
export function regionFood(r: CampaignRegion): number {
  const full = FORAGE_REGION_FOOD * FORAGE_LAND[r.land], gone = logisticsOf().foraged?.[r.id];
  return Math.max(0, full - (gone ? Math.max(0, gone.food - (gameDay() - gone.day) * FORAGE_REGROW * full) : 0));
}
const foragers = (p: Player) => armySoldiers().filter((c) => isAway(c) && Math.hypot(c.x - p.x, c.y - p.y) <= NEAR_TILES * TILE_SIZE);
// Food they gather a tick.
const rate = (n: number, r: CampaignRegion) => (n * FORAGE_DAYS * FOOD_PER_COLONIST_PER_DAY * FORAGE_LAND[r.land] * (seasonsOn() ? FORAGE_SEASON[calendarNow().season] : 1)) / TICKS;
const room = (n: number) => Math.max(0, carryCapacity(n).total - packLoad());
export const forageAnger = (food: number) => (food < 1 ? 0 : Math.min(FORAGE_RELATION_MAX, Math.ceil(food / FORAGE_FOOD_PER_RELATION)));

function whyNot(p: Player, n: number, r: CampaignRegion): string {
  return held(p) || (p.onRoad ? "Your host is on the road" : !n ? "Foraging needs soldiers with you, away from home" : regionFood(r) < 1 ? `${r.name} is picked bare` : room(n) < 1 ? "The pack is full" : "");
}
// For the world map.
export function forageView(p: Player): WorldMapSnapshot["forage"] {
  const at = tileOf(p), r = regionAt(at.x, at.y), men = foragers(p).length, { own, town } = regionOwner(r, p.clan ?? 0), f = logisticsOf().forage;
  const mine = f?.hero === p.profileKey ? f : undefined, why = mine ? "" : f ? "Your soldiers are out foraging already" : whyNot(p, men, r);
  const food = Math.floor(Math.min(rate(men, r) * TICKS, regionFood(r), room(men)));
  return {
    food, hours: FORAGE_HOURS, anger: town ? forageAnger(food) : 0, ...(own ? { own } : {}), ...(town ? { town: town.sighted ? town.name : "the town of these parts" } : {}),
    ...(mine ? { seconds: Math.max(0, Math.ceil((mine.end - state.cycleTick) / TICK_RATE)), got: Math.floor(mine.got) } : {}), ...(why ? { blocked: why } : {}),
  };
}
export function handleForage(p: Player, on: unknown) {
  const l = logisticsOf();
  if (on !== true) { if (l.forage?.hero === p.profileKey) endForage("called back"); return; }
  if (l.forage) return;
  const at = tileOf(p), r = regionAt(at.x, at.y), why = whyNot(p, foragers(p).length, r);
  if (why) return sendEvent(p, "build", why);
  l.forage = { hero: p.profileKey, region: r.id, x: at.x, y: at.y, end: state.cycleTick + TICKS, got: 0 };
  sendEvent(p, "build", `Your soldiers forage in ${r.name} for ${FORAGE_HOURS} hours`);
}
// They are back (active clan): what they found is in the pack; the region remembers, and so does its town.
function endForage(why = "") {
  const l = logisticsOf(), f = l.forage!, r = regionAt(f.x, f.y), got = round1(f.got);
  delete l.forage;
  const { town } = regionOwner(r, state.clan.id), anger = town ? forageAnger(got) : 0;
  if (town && anger) adjustRelation(state.clan.id, town.id, -anger);
  const found = got < 1 ? `nothing found in ${r.name}` : `${Math.floor(got)} food from ${r.name}`;
  broadcastEvent("build", `The foragers are back${why ? ` (${why})` : ""}: ${found}${anger ? `. ${town!.sighted ? town!.name : "The town of these parts"} is angered (relation -${anger})` : ""}`);
}

// Once a second (sim.ts).
export function stepForage() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  forEachClan(() => {
    const l = logisticsOf(), f = l.forage;
    if (!f) return;
    const p = [...players.values()].find((q) => q.profileKey === f.hero);
    if (!p || p.onRoad || p.dead || Math.hypot(p.x / TILE_SIZE - f.x, p.y / TILE_SIZE - f.y) > NEAR_TILES) return endForage("the host moved on");
    if (held(p)) return endForage("enemies near");
    const r = regionAt(f.x, f.y), men = foragers(p).length, left = regionFood(r), space = room(men);
    const got = Math.min(rate(men, r) * TICK_RATE, left, space);
    if (got > 0) {
      f.got += got;
      l.pack += got;
      (l.foraged ??= {})[r.id] = { food: FORAGE_REGION_FOOD * FORAGE_LAND[r.land] - left + got, day: gameDay() };
    }
    if (state.cycleTick >= f.end || left - got < 0.01 || space - got < 0.01 || !men) { l.pack = round1(l.pack); endForage(state.cycleTick >= f.end ? "" : !men ? "none left to send" : left - got < 0.01 ? "the region is picked bare" : "the pack is full"); }
  });
}
