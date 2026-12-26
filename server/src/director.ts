// Q6.6: the event director. It hears what each night cost, gives a clan a quiet spell after a hard one, and spaces the
// small events (a wanderer asking to join, a good harvest, a trader, a fire) over the calm days: kind ones while a clan
// catches its breath, a fire only once it has.
import { TICK_RATE, TileType } from "@colony/shared/protocol";
import { BUILDING_NAMES, DAYS_BEFORE_EVENTS, FARM_YIELD_PER_HARVEST, GAME_DAY_TICKS } from "./constants.js";
import { broadcastEvent } from "./net.js";
import { colonists, farmPlots, raidGroups, state } from "./state.js";
import { ownerAt, tileIndex } from "./tiles.js";
import { clanIdAt, clanTownCenters, forEachClan } from "./clans.js";
import { damageBuilding, structureHp } from "./combat.js";
import { postDispute } from "./court.js";
import { raidsOnDay } from "./raids.js";
import { spawnVisitor } from "./visitors.js";
import { foundingDay } from "./state.js";
import { DIRECTOR, dayDice, directorStyle, quietNight, raidSwing } from "./directorPlan.js";

const HARD_LOSSES = 4; // people lost, and half a point for each building
const EVENT_PHASE = 0.12; // of the day: mid-morning
// Buildings of timber and thatch that hold a hearth, a kiln or dry stores.
const BURNS: TileType[] = [
  // (A house's top level has a roof of tiles or lead: sparks do not catch on it.)
  TileType.House, TileType.BigHouse, TileType.CharcoalBurner, TileType.Kiln, TileType.Bakery, TileType.Bloomery, TileType.Blacksmith, TileType.CarpentersShop,
  TileType.Brewery, TileType.Tavern, TileType.LumberjackPost,
];

// sim.ts, at dawn for every clan: was that a hard night? Then no raid gathers for a day or two.
export function directorDawn(today: number) {
  const d = state.progress.director;
  if (!d) return;
  const people = [...colonists.values()].filter((c) => (c.clan ?? 0) === state.clan.id && c.person).length;
  if (d.big || (d.lost ?? 0) >= Math.min(HARD_LOSSES, Math.max(2, people / 5))) {
    d.quietUntil = today + DIRECTOR[directorStyle()].quiet;
    // (a Blood Night comes all the same)
    if (clanTownCenters().length && raidsOnDay(today) === 0) broadcastEvent("build", "That was a hard night. The raiders have wounds of their own to lick: they will not be back tonight");
  }
  delete d.lost;
  delete d.big;
}

// Once a second (sim.ts): one small event on some calm mornings.
export function updateDirector() {
  if (state.cycleTick % TICK_RATE !== 0 || state.creative) return;
  const day = Math.floor(state.cycleTick / GAME_DAY_TICKS), at = Math.floor((GAME_DAY_TICKS * EVENT_PHASE) / TICK_RATE) * TICK_RATE;
  if (Math.floor((state.cycleTick % GAME_DAY_TICKS) / TICK_RATE) * TICK_RATE !== at || raidGroups.size > 0 || state.testRaidsDisabled) return;
  forEachClan((clan) => {
    if (!clanTownCenters().length || day - foundingDay() < DAYS_BEFORE_EVENTS) return;
    const w = DIRECTOR[directorStyle()], quiet = quietNight(day), last = state.progress.director?.eventDay ?? -9;
    if (day - last < w.gap) return;
    // Rising to a big night there is enough to do already.
    const chance = quiet ? 0.9 : raidSwing(day) > 1.05 ? w.chance / 3 : w.chance;
    if (dayDice(day, 10 + clan.id) < chance) runEvent(day, quiet, w.fire);
  });
}
export type SmallEvent = "wanderer" | "harvest" | "trader" | "fire";
export function runEvent(day: number, quiet: boolean, fire: number): SmallEvent | null {
  const id = state.clan.id;
  const bag: [SmallEvent, number][] = [["wanderer", 2], ["harvest", 2], ["trader", 1.5], ["fire", quiet ? 0 : fire]];
  for (let n = 0; bag.length; n++) {
    let r = dayDice(day, 100 + id * 10 + n) * bag.reduce((a, b) => a + b[1], 0);
    const i = Math.max(0, bag.findIndex((b) => (r -= b[1]) < 0));
    const [kind, weight] = bag.splice(i, 1)[0];
    if (weight <= 0 || !EVENTS[kind](day)) continue;
    (state.progress.director ??= {}).eventDay = day;
    return kind;
  }
  return null;
}
// Each returns false when there is nothing for it to happen to: another is tried.
export const EVENTS: Record<SmallEvent, (day: number) => boolean> = {
  wanderer: () => typeof postDispute(state.clan.id, "wanderer") !== "string",
  harvest() {
    const plots = [...farmPlots.keys()].filter((k) => { const [x, y] = k.split(",").map(Number); return clanIdAt(x, y) === state.clan.id; }).length;
    if (!plots) return false;
    const grain = Math.round((FARM_YIELD_PER_HARVEST * Math.min(plots, 8)) / 2);
    state.stock.grain += grain;
    broadcastEvent("build", `A good harvest: the ears stand heavy in your fields (+${grain} grain)`);
    return true;
  },
  trader() {
    if (!spawnVisitor(state.clan.id, clanTownCenters()[0], undefined, { trader: true })) return false;
    broadcastEvent("build", "A travelling trader is on the way to your stores");
    return true;
  },
  fire(day) {
    const found: { x: number; y: number; t: TileType }[] = [];
    for (const tc of clanTownCenters()) for (let y = Math.max(0, tc.y - 24); y <= Math.min(state.WORLD_TILES_Y - 1, tc.y + 24); y++)
      for (let x = Math.max(0, tc.x - 24); x <= Math.min(state.WORLD_TILES_X - 1, tc.x + 24); x++) {
        const t = state.tiles[tileIndex(x, y)] as TileType;
        if (!BURNS.includes(t) || ownerAt(tileIndex(x, y)) !== 0 || clanIdAt(x, y) !== state.clan.id) continue;
        const hp = structureHp(x, y);
        if (hp && hp.hp >= hp.max) found.push({ x, y, t });
      }
    if (found.length < 4) return false; // a young village is spared
    const b = found[Math.floor(dayDice(day, 7) * found.length)], hp = structureHp(b.x, b.y)!;
    damageBuilding(b.x, b.y, Math.round(hp.max * 0.6));
    broadcastEvent("raid", `Fire! Your ${BUILDING_NAMES[b.t] ?? "building"} burned badly before it was put out. Builders can mend it`);
    return true;
  },
};
