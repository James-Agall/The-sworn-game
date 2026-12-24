// Q4.7: garrisons. The player sets how many soldiers stay in each town they own (TownCenter.garrisonWant, the Army
// window); a soldier of one carries `Colonist.garrison` (the Town Center's id; both are saved). Setting a number takes
// soldiers standing at the town first, then the hero's army while it is near; once a second a garrison short of its number
// is topped up from soldiers standing idle at home (never from a hero's army passing by), and raiders near the town are
// attacked together, after which it goes back to the Town Center. Garrison soldiers eat and draw wages like any other
// (armyUpkeep.ts armySoldiers). Joining a hero, or being ordered far off, ends a soldier's garrison duty.
import { gameDay } from "./today.js";
import { TICK_RATE, TILE_SIZE, TileType } from "@colony/shared/protocol";
import type { GarrisonRow } from "@colony/shared/towns";
import type { Colonist, Mob, Player, TownCenter } from "./types.js";
import { colonists, mobs, orderGroupOfUnit, state } from "./state.js";
import { armySoldiers, soldierRation, soldierWage } from "./armyUpkeep.js";
import { clanById, inClan, townCentersOfClan, withClan } from "./clans.js";
import { isRaider } from "./economy.js";
import { stopFollowing } from "./followers.js";
import { sendEvent } from "./construction.js";
import { isCommandable, leaveOrderGroup, startGroupOrder } from "./orders.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { isRoutedUnit } from "./tactics.js";
import { inBounds, tileIndex, tileToPixelCenter } from "./tiles.js";

export const GARRISON_MAX = 500;
// Soldiers this near a town can be put in its garrison; one farther off than this has left it.
export const GARRISON_REACH_TILES = 40;
// Raiders on the attack (not still gathering) this near the Town Center are met; a garrison soldier standing farther off than this is called back.
export const GARRISON_DEFEND_TILES = 25;

const tilesFrom = (tc: TownCenter, e: { x: number; y: number }) => Math.hypot(e.x / TILE_SIZE - tc.x - 0.5, e.y / TILE_SIZE - tc.y - 0.5);
export const garrisonOfTown = (tc: TownCenter) => Array.from(colonists.values()).filter((c) => c.garrison === tc.id && c.hp > 0);
const nameOf = (tc: TownCenter) => tc.name ?? `Settlement ${townCentersOfClan(tc.clan ?? 0).indexOf(tc) + 1}`;

// The active clan's soldiers a garrison may take: no levies, wagon escorts, watchmen or adventure companions.
function free(tc: TownCenter): Colonist[] {
  return armySoldiers().filter((c) => {
    if (c.garrison || c.hp <= 0 || c.callUp || c.watch || c.adventureOwner || !isCommandable(c) || isRoutedUnit(c.id)) return false;
    if (inBounds(c.postX, c.postY) && state.tiles[tileIndex(c.postX, c.postY)] === TileType.GoldShop) return false;
    return tilesFrom(tc, c) <= GARRISON_REACH_TILES;
  });
}
// Carrying out an order (a finished one leaves its group behind, with nothing in it).
const ordered = (c: Colonist) => {
  const g = orderGroupOfUnit.get(c.id);
  return !!g && (!!g.current || g.queue.length > 0);
};
const idle = (c: Colonist) => !c.follow && !c.marchWith && !ordered(c) && !c.targetMobId;
function goHome(tc: TownCenter, units: Colonist[]) {
  const at = findAdjacentWalkable(tc.x, tc.y + 2) ?? findAdjacentWalkable(tc.x, tc.y);
  if (at && units.length) startGroupOrder(units, { kind: "move", ...tileToPixelCenter(at) });
}
// Tops the garrison up to its number, or lets the surplus go (they stay where they stand). `army`: the hero's army too.
function fill(tc: TownCenter, army?: Player) {
  const want = tc.garrisonWant ?? 0, have = garrisonOfTown(tc);
  if (have.length > want) {
    have.sort((a, b) => tilesFrom(tc, b) - tilesFrom(tc, a));
    for (const c of have.slice(0, have.length - want)) delete c.garrison;
    return;
  }
  if (have.length === want) return;
  // Idle soldiers, then the regiments marching with the hero, then its followers; the nearest first.
  const rank = (c: Colonist) => (idle(c) ? 0 : c.marchWith ? 1 : 2);
  const from = free(tc).filter((c) => idle(c) || (army && (c.follow === army.profileKey || c.marchWith === army.profileKey)));
  from.sort((a, b) => rank(a) - rank(b) || tilesFrom(tc, a) - tilesFrom(tc, b));
  const joined = from.slice(0, want - have.length);
  for (const c of joined) {
    if (c.follow) stopFollowing(c);
    if (c.marchWith) leaveOrderGroup(c.id);
    delete c.marchWith;
    c.garrison = tc.id;
  }
  goHome(tc, joined);
}

// `armyGarrison { town, count }` (the Army window).
export function handleArmyGarrison(player: Player, town: unknown, count: unknown) {
  if (player.dead || typeof count !== "number" || !Number.isFinite(count)) return;
  withClan(clanById(player.clan ?? 0), () => {
    const tc = townCentersOfClan(player.clan ?? 0).find((t) => t.id === town);
    if (!tc) return;
    const want = Math.max(0, Math.min(GARRISON_MAX, Math.floor(count)));
    if (want) tc.garrisonWant = want;
    else delete tc.garrisonWant;
    fill(tc, player);
    const have = garrisonOfTown(tc).length;
    if (have < want) sendEvent(player, "build", `${nameOf(tc)}: ${have} of ${want} soldiers in the garrison. More join as they stand idle there; or bring your army within ${GARRISON_REACH_TILES} tiles`);
  });
}

export function garrisonRows(): GarrisonRow[] {
  return townCentersOfClan(state.clan.id).map((tc) => {
    const list = garrisonOfTown(tc);
    const sum = (f: (c: Colonist) => number) => Math.round(list.reduce((n, c) => n + f(c), 0) * 10) / 10;
    return { id: tc.id, name: nameOf(tc), have: list.length, want: tc.garrisonWant ?? 0, food: sum(soldierRation), wage: sum(soldierWage), ...(tc.hold ? { hold: { need: tc.hold.need, days: Math.max(1, tc.hold.until - gameDay()) } } : {}) };
  });
}

// The towns whose garrison is out after raiders.
const out = new Set<string>();
// Once a second (sim.ts), before the army's march.
export function stepGarrisons() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  const byTown = new Map<string, Colonist[]>();
  for (const c of colonists.values()) {
    if (!c.garrison) continue;
    const tc = state.townCenters.find((t) => t.id === c.garrison);
    if (!tc || (tc.clan ?? 0) !== (c.clan ?? 0) || c.follow || c.marchWith || tilesFrom(tc, c) > GARRISON_REACH_TILES + GARRISON_DEFEND_TILES) {
      delete c.garrison;
      continue;
    }
    const list = byTown.get(tc.id);
    if (list) list.push(c); else byTown.set(tc.id, [c]);
  }
  for (const tc of state.townCenters) {
    const list = byTown.get(tc.id) ?? [];
    if (!list.length && !tc.garrisonWant) continue;
    withClan(clanById(tc.clan ?? 0), () => {
      if (list.length !== (tc.garrisonWant ?? 0)) fill(tc);
      const units = garrisonOfTown(tc).filter((c) => inClan(c) && !isRoutedUnit(c.id));
      let foe: Mob | undefined, near = GARRISON_DEFEND_TILES;
      for (const m of mobs.values()) {
        const d = isRaider(m) && !m.passive ? tilesFrom(tc, m) : Infinity;
        if (d <= near) { near = d; foe = m; }
      }
      if (foe) {
        const ready = units.filter((c) => !c.targetMobId && !ordered(c));
        if (ready.length) startGroupOrder(ready, { kind: "attackMove", x: foe.x, y: foe.y });
        out.add(tc.id);
        return;
      }
      if (out.delete(tc.id)) {
        // The raid is over: whatever they were still marching to, they go back.
        goHome(tc, units.filter((c) => !c.targetMobId));
        return;
      }
      goHome(tc, units.filter((c) => idle(c) && tilesFrom(tc, c) > GARRISON_DEFEND_TILES));
    });
  }
}
