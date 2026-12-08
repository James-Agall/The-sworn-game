// "How the village sees you": one journal entry summarising your villagers' opinions and the recent reasons for them.
// Read-only. Requests already have their own journal entries (village.ts villageJournalEntries); opinions stay in village.ts.
import type { JournalEntry } from "@colony/shared/adventure";
import type { Player } from "./types.js";
import { namedVillagers, villageRequests } from "./village.js";
import { gameDay } from "./diplomacy.js";

export const opinionBand = (o: number) => (o >= 40 ? "warm" : o >= 10 ? "friendly" : o > -10 ? "neutral" : o > -40 ? "cool" : "hostile");
const BANDS = ["warm", "friendly", "neutral", "cool", "hostile"];

export function villageBoardEntries(p: Player): JournalEntry[] {
  const clan = p.clan ?? 0, folk = namedVillagers(clan).filter((c) => c.person?.village && !c.person.child);
  if (!folk.length) return [];
  const day = gameDay();
  const counts: Record<string, number> = {};
  for (const c of folk) { const b = opinionBand(c.person!.village!.opinion); counts[b] = (counts[b] ?? 0) + 1; }
  const mood = BANDS.filter((b) => counts[b]).map((b) => `${counts[b]} ${b}`).join(", ");
  const recent: { d: number; text: string }[] = [];
  for (const c of folk) for (const r of c.person!.village!.reasons) if (day - r.day <= 3 && !r.text.startsWith("heard")) recent.push({ d: r.d, text: r.text });
  recent.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const why = recent.slice(0, 3).map((r) => `${r.d > 0 ? "+" : ""}${r.d} ${r.text}`);
  const asking = villageRequests.filter((r) => r.clan === clan).length;
  const lines = [`${folk.length} villagers: ${mood}.`];
  if (why.length) lines.push("Lately: " + why.join("; ") + ".");
  lines.push(asking ? `${asking} of them ${asking === 1 ? "is" : "are"} asking for help; see the entries below.` : "No one is asking for anything yet. New requests come at dawn.");
  return [{ id: "village:mood", title: "How the village sees you", status: "active", text: lines.join("\n"), objective: "Greet and help your villagers: kind words, gifts and favours raise their opinion.", reward: "Goodwill, gifts and loyalty." }];
}
