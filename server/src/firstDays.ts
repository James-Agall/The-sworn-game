// firstDays.ts (Q5.3): the first days' short list in the Progression panel: a home, food, the tavern, the first raid.
// Beside the goal track (goals.ts), in any order and without rewards; it goes once all four are done, or after ten days.
import { TILE_SIZE, TileType, type FirstDaysGoal } from "@colony/shared/protocol";
import { tileIndicesOfAny } from "./chunks.js";
import { clanIdAtIndex, clanTownCenters, inClan } from "./clans.js";
import { GAME_DAY_TICKS } from "./constants.js";
import { broadcastEvent } from "./net.js";
import { recruitsOf } from "./recruit/loyalty.js";
import { colonists, foundingDay, players, state } from "./state.js";
import { nearestTownTavern } from "./tavernTip.js";
import { ownerAt } from "./tiles.js";

const LIST_DAYS = 10, TAVERN_FOUND_TILES = 7;
const HOMES = [TileType.House, TileType.BigHouse, TileType.HouseLevel2];
const FOOD_WORK = new Set(["farmer", "farmhand", "hunter", "forager"]);
const today = () => Math.floor(state.cycleTick / GAME_DAY_TICKS);

interface Def { id: string; label: string; hint: () => string; done: () => boolean }
const DEFS: Def[] = [
  { id: "home", label: "Build a house", hint: () => "A Cottage, from the Build tab at the right edge: homes let more people live here",
    done: () => tileIndicesOfAny(HOMES).some((i) => clanIdAtIndex(i) === state.clan.id && ownerAt(i) === 0) },
  { id: "food", label: "Put someone to work on food", hint: () => "A farm, a Hunter's Hut or a forager: the stores run down every dawn",
    done: () => [...colonists.values()].some((c) => FOOD_WORK.has(c.kind) && inClan(c)) },
  { id: "tavern", label: "Find a tavern", hint: () => { const t = nearestTownTavern(); return t ? `Walk to ${t.town}, ${t.tiles} tiles to the ${t.dir}: armed fighters wait there for hire` : "Look for a town: armed fighters wait there for hire"; },
    done: () => {
      if (recruitsOf(state.clan.id).length > 0) return true;
      const t = nearestTownTavern();
      return !!t && [...players.values()].some((p) => inClan(p) && !p.dead && Math.hypot(p.x / TILE_SIZE - t.x, p.y / TILE_SIZE - t.y) <= TAVERN_FOUND_TILES);
    } },
  { id: "raid", label: "Survive a raid", hint: () => "Raiders come around nightfall and leave at dawn: stand with armed people at the Town Center. If you are beaten, the next raid is another chance",
    done: () => state.progress.firstRaid !== undefined && today() > state.progress.firstRaid },
];

const shown = () => !state.creative && clanTownCenters().length > 0 && today() - foundingDay() < LIST_DAYS && (state.progress.firstDays?.length ?? 0) < DEFS.length;

// Called with the active clan's goals; a goal once ticked stays ticked.
export function updateFirstDays() {
  if (!shown()) return;
  const done = state.progress.firstDays ?? [];
  for (const d of DEFS) {
    if (done.includes(d.id) || !d.done()) continue;
    done.push(d.id);
    state.progress.firstDays = done;
    broadcastEvent("milestone", done.length === DEFS.length ? `First days: ${d.label}, done. Your people have found their feet` : `First days: ${d.label}, done (${done.length} of ${DEFS.length})`);
  }
}

export function firstDaysList(): FirstDaysGoal[] | undefined {
  if (!shown()) return undefined;
  return DEFS.map((d) => { const done = !!state.progress.firstDays?.includes(d.id); return { label: d.label, done, hint: done ? "" : d.hint() }; });
}
export const sanitizeFirstDays = (v: unknown) => (Array.isArray(v) ? DEFS.map((d) => d.id).filter((id) => v.includes(id)) : []);
