// personStats.ts: NPC stats, traits and passions on the server (PLAN-NPC-STATS-2026-12-10.md; the tables and the
// rules live in shared/src/npcStats.ts). Every person (Person.stats) is rolled when made (colonists.ts newPerson; a
// newborn takes after its parents), old saves' people are rolled once on load, and the brave personality is
// Courageous. Enemies and non-people have no stats: everything reads as 5 (no change).
//
// Tests: COLONY_FLAT_STATS=1 (scripts/run-tests.mjs gives it to every suite but the stats suite) makes every new
// person 5 / 5 / 5 with no trait or passion, so the older suites keep today's numbers (and no extra dice are thrown).
import { STAT_MID, flatStats, makeCourageous, rollPersonStats, sanitizeStats, type PersonStats, type StatValues } from "@colony/shared/npcStats";
import type { Person, Player } from "./types.js";
import { colonists } from "./state.js";

export const statsConfig = { flat: process.env.COLONY_FLAT_STATS === "1" };

// A new person's stats (parents: the stats a newborn takes after; unknown ones are left out).
export function newPersonStats(parents: (StatValues | undefined)[] = []): PersonStats {
  if (statsConfig.flat) return flatStats();
  return rollPersonStats(Math.random, parents.filter((s): s is StatValues => !!s));
}

// The hero's stats as a parent.
export function heroStatValues(_p: Player): StatValues {
  return { int: STAT_MID, str: STAT_MID, spi: STAT_MID };
}

// Village people: a person just given its personality (village.ts ensureNamedVillagers). The brave are Courageous.
export function onPersonality(p: Person) {
  if (statsConfig.flat || !p.stats || p.village?.trait !== "brave") return;
  makeCourageous(p.stats);
}

// After a load: saved stats are made safe; people from before stats are rolled once (the brave made Courageous).
export function ensurePersonStats() {
  for (const c of colonists.values()) {
    const p = c.person;
    if (!p) continue;
    const st = sanitizeStats(p.stats);
    if (st) p.stats = st;
    else {
      p.stats = newPersonStats();
      onPersonality(p);
    }
  }
}
