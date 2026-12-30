// perks.ts (F23): the standing buildings' perks for the town (shared/src/perks.ts). They follow the map: a perk is there
// from the moment its building is finished, and gone when the building is.
import { TileType } from "@colony/shared/protocol";
import { PERK_MAX_SAME, PERKS, perkOf, perkText, perkTile, perkTiles } from "@colony/shared/perks";
import { tileIndicesOf } from "./chunks.js";
import { clanIdAtIndex } from "./clans.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { broadcastEvent } from "./net.js";
import { NO_PERKS, perkHooks, perksOn, type PerkSum } from "./perkHooks.js";
import { ownerAt } from "./tiles.js";
import { state } from "./state.js";
import { tilesStamp } from "./tilesStamp.js";

export function perkCount(clan: number, t: TileType): number {
  let n = 0;
  const base = perkTile(t);
  for (const k of perkTiles(base)) for (const i of tileIndicesOf(k)) if (ownerAt(i) === 0 && clanIdAtIndex(i) === clan) n++;
  return n;
}

const sums = new Map<number, { at: number; stamp: string; sum: PerkSum }>();
perkHooks.of = (clan) => {
  if (!perksOn()) return NO_PERKS;
  const kept = sums.get(clan);
  if (kept && kept.at === state.cycleTick) return kept.sum;
  const stamp = tilesStamp();
  if (kept && kept.stamp === stamp) { kept.at = state.cycleTick; return kept.sum; }
  const sum: PerkSum = { mood: 0, army: 0, trade: 0, work: {} };
  for (const [k, p] of Object.entries(PERKS)) {
    const n = p!.n * Math.min(PERK_MAX_SAME, p!.kind === "homes" ? 0 : perkCount(clan, Number(k) as TileType));
    if (!n || p!.kind === "homes") continue;
    if (p!.kind === "work") sum.work[p!.work] = (sum.work[p!.work] ?? 0) + n;
    else sum[p!.kind] += n;
  }
  sums.set(clan, { at: state.cycleTick, stamp, sum });
  return sum;
};

// A building of the active clan was just finished (not raised a level). The first of its type says what it does.
perkHooks.done = (t, name) => {
  const p = perkOf(t);
  if (!p || !perksOn()) return;
  sums.delete(state.clan.id);
  if (p.kind === "homes") {
    const st = state.progress.newcomers;
    if (st) st.next = Math.max(Math.floor(state.cycleTick / GAME_DAY_TICKS), st.next - p.n);
  }
  if (perkCount(state.clan.id, t) === 1) broadcastEvent("build", `${name}: ${perkText(p)}.`);
};

// The building panel's line: what this one gives, and what all of its type give now.
export function perkInfo(clan: number, t: TileType): string[] {
  const p = perkOf(t);
  if (!p || !perksOn()) return [];
  const n = Math.min(PERK_MAX_SAME, perkCount(clan, t));
  return [`Perk: ${perkText(p)}${p.kind !== "homes" && n > 1 ? ` (${n} of these: ${perkText(p, p.n * n)})` : ""}`];
}
