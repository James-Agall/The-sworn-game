// Town crier and tavern rumours (CRIER-2026-11-29.md). Pure tuning and text helpers shared by the server
// (server/src/crier.ts, server/src/rumours.ts) and the client (the crier toast, its mute setting).
//
// The crier calls the colony's news as a distinctive toast ("The crier calls: ...") plus a Chronicle line:
//   - raidForecast  at dusk, when a raid is coming tonight (the real committed plan, as the raid forecast reads it)
//   - raidOutcome   at dawn after a forecast raid: driven off or still lurking, and who was lost in the night
//   - threat        the clan's threat level rose or fell (shared/src/threat.ts levels)
//   - ruling        a court ruling (the court feature calls crierAnnounce(clan, "ruling", text))
//   - festival      a festival called at the hall, and its outcome (server/src/festivals.ts)
//   - birth / death / wedding / leaving / arrival: the day's village news, gathered and called once at dusk as one
//     digest ("News of the day: born ...; wed ...") so a busy day is one call, not a stream of them
export type CrierKind = "raidForecast" | "raidOutcome" | "threat" | "ruling" | "festival" | "birth" | "death" | "wedding" | "leaving" | "arrival";
export const CRIER_KINDS: readonly CrierKind[] = ["raidForecast", "raidOutcome", "threat", "ruling", "festival", "birth", "death", "wedding", "leaving", "arrival"];
// Kinds gathered into the dusk digest (the rest are called as they happen, rate-limited).
export const CRIER_NEWS_KINDS: readonly CrierKind[] = ["birth", "wedding", "death", "leaving", "arrival"];
export const isCrierNewsKind = (k: CrierKind) => CRIER_NEWS_KINDS.includes(k);

// Every crier toast starts with this.
export const CRIER_PREFIX = "The crier calls: ";
// At most one crier call per clan every this many seconds; calls of the same kind waiting meanwhile are merged.
export const CRIER_GAP_SECONDS = 8;
// An announcement key (e.g. "raidForecast:12") is not called again for this many game days.
export const CRIER_KEY_DAYS = 2;
// Names listed in one call before "and N others".
export const CRIER_MAX_NAMES = 5;
// The client setting (localStorage) that mutes crier toasts; the Chronicle still records every call.
export const CRIER_MUTE_PREF = "sworn.crier";

// Tavern rumours: the share of rumours that are wrong (stale or exaggerated; never one that costs the hero much).
export const RUMOUR_WRONG_SHARE = 0.2;

// "A", "A and B", "A, B and C", "A, B, C, D, E and 2 others".
export function crierNameList(names: readonly string[], max = CRIER_MAX_NAMES): string {
  const uniq = [...new Set(names)];
  if (uniq.length <= 1) return uniq[0] ?? "";
  if (uniq.length > max) return `${uniq.slice(0, max).join(", ")} and ${uniq.length - max} other${uniq.length - max === 1 ? "" : "s"}`;
  return `${uniq.slice(0, -1).join(", ")} and ${uniq[uniq.length - 1]}`;
}

const NEWS_WORD: Record<string, string> = { birth: "born", wedding: "wed", death: "mourned", leaving: "left us", arrival: "welcomed" };

export interface CrierNewsItem { kind: CrierKind; text: string; subject?: string }
// The dusk digest: one line for all of the day's village news, grouped by kind in CRIER_NEWS_KINDS order. A single
// item is called as its own text.
export function crierDigestText(items: readonly CrierNewsItem[]): string {
  if (items.length === 1) return items[0].text;
  const parts: string[] = [];
  for (const k of CRIER_NEWS_KINDS) {
    const of = items.filter((i) => i.kind === k);
    if (!of.length) continue;
    parts.push(`${NEWS_WORD[k]} ${crierNameList(of.map((i) => i.subject ?? i.text))}`);
  }
  return `News of the day: ${parts.join("; ")}`;
}

// Several calls of one kind waiting at once (rate limit): one call. Identical texts collapse to one.
export function crierMergedText(texts: readonly string[]): string {
  const uniq = [...new Set(texts)];
  if (uniq.length === 1) return uniq[0];
  return `${uniq[uniq.length - 1]} (and ${uniq.length - 1} earlier call${uniq.length === 2 ? "" : "s"}: ${uniq.slice(0, -1).join("; ")})`;
}
