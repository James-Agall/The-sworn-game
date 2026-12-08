// Journal pages for your recruits: how loyal they are, what you still owe them, and the buttons that settle it.
import type { JournalEntry } from "@colony/shared/adventure";
import { TileType } from "@colony/shared/protocol";
import type { Player } from "../types.js";
import { colonists, state } from "../state.js";
import { clanById, clanIdAt, clanTownCenters, withClan } from "../clans.js";
import { settlementStats } from "../colonists.js";
import { tileIndicesOfAny } from "../chunks.js";
import { sendEvent } from "../construction.js";
import { keepPledge, loyaltyWords, recruitByColonist, recruitsOf, type Recruit } from "./loyalty.js";

// A house needs a spare bed that no other recruit has already been given.
function houseBlock(clan: number): string {
  const spare = withClan(clanById(clan), () => settlementStats().reduce((n, s) => n + Math.max(0, s.cap - s.used), 0));
  const taken = recruitsOf(clan).filter((r) => r.pledges.some((p) => p.kind === "house" && p.status === "kept")).length;
  return spare > taken ? "" : "No spare bed: build a house first.";
}
// A rank needs somewhere to hold it from: a Keep, or a Town Center of level 2.
function rankBlock(clan: number): string {
  const seat = withClan(clanById(clan), () => clanTownCenters().some((tc) => tc.level >= 2)
    || [...tileIndicesOfAny([TileType.Keep])].some((i) => clanIdAt(i % state.WORLD_TILES_X, Math.floor(i / state.WORLD_TILES_X)) === clan));
  return seat ? "" : "Needs a Keep or a level 2 Town Center.";
}

export function grantPledge(r: Recruit, kind: "house" | "rank"): string {
  const why = kind === "house" ? houseBlock(r.clan) : rankBlock(r.clan);
  if (why) return why;
  if (!keepPledge(r, kind)) return "Nothing like that is owed.";
  const c = colonists.get(r.colonistId);
  if (kind === "rank" && c) c.heroName = `Sergeant ${r.name}`;
  return "";
}

export function recruitJournalEntries(p: Player): JournalEntry[] {
  return recruitsOf(p.clan ?? 0).filter((r) => r.owner === p.profileKey).map((r) => {
    const open = r.pledges.filter((x) => x.status === "open");
    const owed = open.map((x) => `a ${x.kind === "house" ? "house" : "sergeant's rank"} by day ${x.due}`).join(" and ");
    return {
      id: `recruit:${r.colonistId}`, title: `${r.name}, in your service`, status: "active" as const,
      text: `They seem ${loyaltyWords(r.loyalty)}.${r.pledges.some((x) => x.status === "broken") ? " They have not forgotten a broken promise." : ""}`,
      objective: owed ? `You owe them ${owed}.` : "Pay them on time and look after them.",
      reward: "A loyal sword.",
      blocked: open.map((x) => (x.kind === "house" ? houseBlock(r.clan) : rankBlock(r.clan))).filter(Boolean).join(" ") || undefined,
      choices: open.map((x) => ({ id: `recruit:${x.kind}:${r.colonistId}`, label: x.kind === "house" ? "Give them a house" : "Name them sergeant" })),
    };
  });
}

// Journal "act" ids "recruit:house|rank:<colonistId>". Returns false when not ours.
export function recruitJournalAction(p: Player, id: string): boolean {
  const m = /^recruit:(house|rank):(.+)$/.exec(id);
  if (!m) return false;
  const r = recruitByColonist(m[2]);
  if (!r || r.owner !== p.profileKey) return true;
  const why = grantPledge(r, m[1] as "house" | "rank");
  sendEvent(p, "build", why || `You kept your word to ${r.name}.`);
  return true;
}
