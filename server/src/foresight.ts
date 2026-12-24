// Q4.15: raid foresight. Tonight's raid gathers during the day and is announced as it does (raids.ts openRaidWarning and
// raidForecastNow: size, direction, time left). With no one on the lookout that is at midday. Each watchtower of the clan
// spots it FORESIGHT_TOWER_TICKS sooner, each rider in a garrison (a scout) FORESIGHT_SCOUT_TICKS sooner, never before
// FORESIGHT_EARLIEST_TICKS after dawn. The raid is committed at the moment it is spotted, so the warning is the raid itself;
// when it marches and arrives hangs on nightfall (raids.ts raidDepartureTick), so an early warning is only more time.
import { TICK_RATE, TileType } from "@colony/shared/protocol";
import { clanIdAtIndex } from "./clans.js";
import { tileIndicesOf } from "./chunks.js";
import { colonists, state } from "./state.js";
import { ownerAt } from "./tiles.js";

export const FORESIGHT_TOWER_TICKS = 40 * TICK_RATE;
export const FORESIGHT_SCOUT_TICKS = 15 * TICK_RATE;
export const FORESIGHT_EARLIEST_TICKS = 20 * TICK_RATE;

// The active clan's lookouts.
export function lookouts(): { towers: number; scouts: number } {
  const clan = state.clan.id;
  const towers = tileIndicesOf(TileType.Tower).filter((i) => ownerAt(i) === 0 && clanIdAtIndex(i) === clan).length;
  let scouts = 0;
  for (const c of colonists.values()) if (c.garrison && c.kind === "cavalry" && c.hp > 0 && (c.clan ?? 0) === clan) scouts++;
  return { towers, scouts };
}
// The tick of the day at which the active clan's raid is spotted; `midday` without lookouts.
export function raidSpottedTick(midday: number): number {
  const { towers, scouts } = lookouts();
  if (!towers && !scouts) return midday;
  return Math.min(midday, Math.max(FORESIGHT_EARLIEST_TICKS, midday - towers * FORESIGHT_TOWER_TICKS - scouts * FORESIGHT_SCOUT_TICKS));
}
