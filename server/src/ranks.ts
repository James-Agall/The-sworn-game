// ranks.ts: F24 (FIXES-2026-12-28.md). Counts what a clan's towns have toward the next rank (shared/src/ranks.ts) and
// raises them: a message, new buildings in the Build menu, people looking for a home more often.
import { TileType } from "@colony/shared/protocol";
import { RANK_GOALS, RANK_NAMES, RANK_UNLOCKS, RANK_UPGRADES, type RankCount, type RankView } from "@colony/shared/ranks";
import { tileIndicesOf } from "./chunks.js";
import { clanIdAtIndex, clanTownCenters, inClan } from "./clans.js";
import { BUILDING_NAMES, VISION_BUILDING_TILES } from "./constants.js";
import { broadcastEvent } from "./net.js";
import { colonists, state } from "./state.js";
import { gameDay } from "./today.js";
import { ownerAt } from "./tiles.js";
import { tilesStamp } from "./tilesStamp.js";
import { isSoldierKind } from "./unitKinds.js";
import { sownTiles } from "./zones.js";
import { rankHooks, ranksOn } from "./rankHooks.js";

const HOMES = [TileType.House, TileType.BigHouse, TileType.HouseLevel2];
const BUILDINGS = [...VISION_BUILDING_TILES].filter((t) => t !== TileType.TownCenter);
const MARKETS = [TileType.Market];
// The view goes out with every snapshot: the map is counted again only when it changed.
const counted = new Map<TileType[], Map<number, { stamp: string; n: number }>>();
function own(tiles: TileType[]): number {
  const clan = state.clan.id, stamp = tilesStamp();
  let byClan = counted.get(tiles);
  if (!byClan) counted.set(tiles, (byClan = new Map()));
  const kept = byClan.get(clan);
  if (kept?.stamp === stamp) return kept.n;
  let n = 0;
  for (const t of tiles) for (const i of tileIndicesOf(t)) if (clanIdAtIndex(i) === clan && ownerAt(i) === 0) n++;
  byClan.set(clan, { stamp, n });
  return n;
}
const COUNT: Record<RankCount, () => number> = {
  houses: () => own(HOMES),
  field: () => sownTiles(state.clan.id),
  soldiers: () => [...colonists.values()].filter((c) => isSoldierKind(c.kind) && !c.callUp && c.hp > 0 && inClan(c)).length,
  people: () => [...colonists.values()].filter((c) => c.person && c.hp > 0 && inClan(c)).length,
  buildings: () => own(BUILDINGS),
  market: () => own(MARKETS),
};
export const rankCount = (what: RankCount) => COUNT[what]();
const opensAt = (rank: number) => Object.entries(RANK_UNLOCKS).filter(([, r]) => r === rank).map(([t]) => BUILDING_NAMES[Number(t) as TileType] ?? "").concat(rank === RANK_UPGRADES ? ["level 2 and 3 of every building"] : []);

// The active clan's standing; undefined before it has a town.
export function rankView(): RankView | undefined {
  if (!ranksOn() || !clanTownCenters().length) return undefined;
  const rank = state.progress.rank ?? 0, done = state.progress.rankDone ?? [];
  return {
    rank, opens: opensAt(rank + 1),
    goals: (RANK_GOALS[rank] ?? []).map((g) => ({ label: g.label, hint: g.hint, progress: done.includes(g.count) ? g.target : Math.min(g.target, rankCount(g.count)), target: g.target })),
  };
}

// With the clan's goals (goals.ts). A goal once met stays met. One rank at a time: a second one follows a moment later.
export function updateRank() {
  const v = rankView();
  if (!v?.goals.length) return;
  state.progress.rankDone = RANK_GOALS[v.rank].filter((_, k) => v.goals[k].progress >= v.goals[k].target).map((g) => g.count);
  if (state.progress.rankDone.length < v.goals.length) return;
  delete state.progress.rankDone;
  const rank = (state.progress.rank = v.rank + 1), st = state.progress.newcomers;
  if (st) st.next = Math.min(st.next, gameDay() + 1);
  const opens = v.opens.length ? ` New in the Build menu: ${v.opens.join(", ")}.` : "";
  broadcastEvent("milestone", `Your ${RANK_NAMES[rank - 1].toLowerCase()} is now a ${RANK_NAMES[rank]}!${opens} More people will come looking for a home`);
}
Object.assign(rankHooks, { view: rankView, update: updateRank });
