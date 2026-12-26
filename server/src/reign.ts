// Q7.5: a clan's achievements (checked once a second with its goals) and the summary shown when a hero's reign ends.
import { ACHIEVEMENTS, ACHIEVEMENT_IDS, spanText, type AchievementId, type ReignSummary } from "@colony/shared/reign";
import { DAYS_PER_YEAR, WINTER } from "@colony/shared/calendar";
import { FISH, FISH_IDS } from "@colony/shared/fish";
import { KNOWN_DISHES } from "@colony/shared/cooking";
import { TileType, type ServerMessage } from "@colony/shared/protocol";
import type { Player } from "./types.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { chronicleEntries } from "./chronicle.js";
import { tileIndicesOfAny } from "./chunks.js";
import { clanIdAtIndex, clanTownCenters, inClan } from "./clans.js";
import { childrenOf, familyOf, heroName, spouseOf } from "./family.js";
import { heroProfileOf } from "./heroes.js";
import { itemCount } from "./items.js";
import { broadcastEvent } from "./net.js";
import { reignDay, reignHooks, reignLine, reignOf } from "./reignLog.js";
import { colonists, players, sites, state } from "./state.js";
import { reignGoal } from "./starts.js";
import { ownerAt } from "./tiles.js";
import { calendarNow, seasonsOn } from "./today.js";

const SOLDIERS = new Set<string>(["knight", "cavalry", "archer", "spearman", "pikeman", "militia", "bishop", "batteringRam", "catapult"]);
const heroesHere = () => [...players.values()].filter(inClan);
const people = () => [...colonists.values()].filter((c) => inClan(c) && c.person && c.hp > 0 && !c.creativeSpawned && !c.levyOf).length + heroesHere().filter((p) => !p.dead).length;

const CHECKS: Record<AchievementId, () => boolean> = {
  town: () => clanTownCenters().length > 0,
  winter: () => !!reignOf(state.clan.id).wintered && calendarNow().season !== WINTER && clanTownCenters().length > 0,
  year: () => seasonsOn() && calendarNow().year >= 3 && clanTownCenters().length > 0,
  iron: () => itemCount("ironBloom") > 0,
  steel: () => itemCount("steel") > 0,
  people25: () => people() >= 25,
  people100: () => people() >= 100,
  gold1000: () => (state.stock.gold ?? 0) >= 1000,
  wedding: () => heroesHere().some((p) => !!spouseOf(p)),
  child: () => heroesHere().some((p) => childrenOf(p).length > 0),
  heir: () => heroesHere().some((p) => familyOf(p).gen >= 2),
  keep: () => tileIndicesOfAny([TileType.Keep]).some((i) => clanIdAtIndex(i) === state.clan.id && ownerAt(i) === 0),
  vassal: () => [...sites.values()].some((s) => s.vassalOf === state.clan.id),
  conquest: () => [...sites.values()].some((s) => s.captured && s.owner?.clan === state.clan.id),
  battles10: () => (reignOf(state.clan.id).battles ?? 0) >= 10,
  foes250: () => (reignOf(state.clan.id).foes ?? 0) >= 250,
  army50: () => [...colonists.values()].filter((c) => inClan(c) && SOLDIERS.has(c.kind) && c.hp > 0 && !c.training && !c.creativeSpawned && !c.levyOf).length >= 50,
  company: () => [...colonists.values()].filter((c) => inClan(c) && c.kind === "hero" && c.hp > 0).length >= 3,
  hero10: () => heroesHere().some((p) => heroProfileOf(p).level >= 10),
  renown: () => (state.progress.renown ?? 0) >= 100,
  boat: () => (state.progress.boats?.length ?? 0) > 0,
  prize: () => !!reignOf(state.clan.id).prize,
  rareFish: () => FISH_IDS.some((f) => FISH[f].rare && itemCount(f) > 0),
  cook: () => KNOWN_DISHES.length + (state.progress.recipeBook?.length ?? 0) >= 8,
  mine: () => !!reignOf(state.clan.id).mined,
};

const send = (p: Player, m: ServerMessage) => { if (p.socket.readyState === p.socket.OPEN) p.socket.send(JSON.stringify(m)); };
const earnedMessage = (): ServerMessage => ({ type: "achievements", got: Object.keys(reignOf(state.clan.id).got ?? {}) as AchievementId[] });

// Called with the active clan's goals. A creative world, where anything can be had, earns nothing.
export function updateReign() {
  const r = reignOf(state.clan.id), n = people();
  if (n > (r.peak ?? 0)) r.peak = n;
  if (state.creative) return;
  if (seasonsOn() && calendarNow().season === WINTER && clanTownCenters().length > 0) r.wintered = true;
  const won = ACHIEVEMENT_IDS.filter((id) => r.got?.[id] === undefined && CHECKS[id]());
  if (!won.length) return;
  for (const id of won) {
    (r.got ??= {})[id] = reignDay();
    reignLine(state.clan.id, ACHIEVEMENTS[id].label + ": " + ACHIEVEMENTS[id].desc.charAt(0).toLowerCase() + ACHIEVEMENTS[id].desc.slice(1));
    broadcastEvent("milestone", `Achievement: ${ACHIEVEMENTS[id].label}`);
  }
  for (const p of heroesHere()) send(p, earnedMessage());
}

const TIMELINE = 18;
// The reign so far (in the clan's context): the lines noted for it, filled up with what the village chronicle tells of its days.
export function reignSummary(p: Player, heir?: string): ReignSummary {
  const f = familyOf(p), r = reignOf(p.clan ?? 0), aim = reignGoal();
  const from = Math.floor((f.since ?? 0) / GAME_DAY_TICKS) + 1, to = reignDay();
  const own = (r.lines ?? []).filter((l) => l.day >= from);
  const told = chronicleEntries().filter((e) => e.kind === "village" && e.day >= from).slice(-Math.max(0, TIMELINE - own.length));
  const lines = [...own.slice(-TIMELINE), ...(own.length < TIMELINE ? told.map((e) => ({ day: e.day, text: e.text })) : [])].sort((a, b) => a.day - b.day);
  return {
    name: heroName(p), ...(f.house ? { house: f.house } : {}), gen: f.gen, ...(clanTownCenters()[0]?.name ? { town: clanTownCenters()[0].name } : {}),
    from, to, span: spanText(to - from, DAYS_PER_YEAR), peak: Math.max(r.peak ?? 1, people()), battles: r.battles ?? 0, foes: r.foes ?? 0, lost: r.lost ?? 0,
    ...(aim ? { aim } : {}), ...(heir ? { heir } : {}), lines,
    earned: ACHIEVEMENT_IDS.filter((id) => (r.got?.[id] ?? 0) >= from),
  };
}
export const showReignEnd = (p: Player, heir?: string) => send(p, { type: "reignEnd", reign: reignSummary(p, heir) });
// An heir takes over: the tally starts afresh (what the world has earned stays).
export function closeReign(p: Player, heir: string) {
  showReignEnd(p, heir);
  const r = reignOf(p.clan ?? 0);
  state.progress.reign = { ...(r.got ? { got: r.got } : {}), ...(r.wintered ? { wintered: true } : {}) };
}
Object.assign(reignHooks, { update: updateReign, show: (p: Player) => showReignEnd(p), close: closeReign });
export function sendReign(p: Player) {
  send(p, earnedMessage());
  if (p.dead && !p.downed && !p.heirPending) showReignEnd(p);
}
