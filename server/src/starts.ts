// Q6.5: the start scenarios of a new game (WorldRules.start, saved with the world's rules). The ordinary start, a hero
// founding a fresh town, is no scenario. A Wanderer is the Solo start (applySoloStart); a Knight is one with a horse,
// iron gear and five soldiers; an Exiled lord has half a burned town, half its people, and a town nearby that holds the
// old seat. Each has a reign goal, said at the start and when the reign ends (Q7.5's summary reads reignGoal too).
import { TILE_SIZE, TileType, type StartId } from "@colony/shared/protocol";
import { broadcastEvent, circleOffsets, revealAround } from "./net.js";
import { startCoach } from "./coach.js";
import { colonists, gravestones, heroProfiles, players, sites, state } from "./state.js";
import { inBounds, ownerAt, tileIndex } from "./tiles.js";
import { setTile } from "./chunks.js";
import { applySoloStart } from "./herolife.js";
import { grantFoundEquipment, handleEquipItem, heroProfileOf } from "./heroes.js";
import { spawnSoldierAt } from "./creative.js";
import { newPerson, townCenterMaxHp } from "./colonists.js";
import { findAdjacentWalkable } from "./pathfinding.js";
import { giveHeroHorse } from "./animals.js";
import { standingTown } from "./diplomacy.js";
import { newWorldStart } from "./saves.js";
import { adjustRelation } from "./sites.js";
import { resolvePlacement } from "./construction.js";
import { damageBuilding, structureHp } from "./combat.js";
import { clanTownCenters, setTileClan } from "./clans.js";
import { raiseTavern, trafficAt } from "./taverns.js";
import { TAVERN_FAME_GOAL } from "@colony/shared/tavern";
import type { SiteState } from "./types.js";

const KNIGHT_MEN = ["spearman", "spearman", "spearman", "archer", "archer"] as const;
const EXILE_PEOPLE = 5;
const BURNED: TileType[] = [TileType.House, TileType.LumberjackPost, TileType.HunterHut, TileType.RockMinePost];

// saves.ts resetWorld, clan 0, after the ordinary start is laid out and before the players are placed.
newWorldStart.run = () => {
  const start = state.rules.start;
  if (state.solo) applySoloStart();
  if (start === "knight") knight();
  else if (start === "exile") exile();
  else if (start === "tavern") innkeeper();
  if (state.rules.coach !== false) for (const p of players.values()) if ((p.clan ?? 0) === 0) startCoach(p);
  if (start) broadcastEvent("milestone", `Your aim: ${reignGoal()!.text}`);
};

function knight() {
  const at = state.soloSpawn ?? { x: Math.floor(state.WORLD_TILES_X / 2), y: Math.floor(state.WORLD_TILES_Y / 2) };
  Object.assign(state.stock, { gold: 60, grain: 40, meat: 20, fruit: 10 });
  const host = [...players.values()].find((p) => (p.clan ?? 0) === 0);
  if (host) {
    const prof = heroProfileOf(host);
    for (const slot of ["head", "chest", "offhand"] as const) {
      const item = grantFoundEquipment(host, slot, 1);
      if (item) handleEquipItem(host, item.id, slot);
    }
    heroProfiles.set(prof.key, prof);
  }
  for (const kind of KNIGHT_MEN) {
    const spot = findAdjacentWalkable(at.x, at.y) ?? at;
    const c = spawnSoldierAt(kind, (spot.x + 0.5) * TILE_SIZE, (spot.y + 0.5) * TILE_SIZE, 0, { level: 1, gear: 1 });
    if (!c) continue;
    c.heroName = newPerson("immigrant").name;
    if (host) c.follow = host.profileKey;
  }
  giveHeroHorse(0);
}

function exile() {
  const tc = state.townCenters[0];
  if (!tc) return;
  const people = [...colonists.values()].filter((c) => (c.clan ?? 0) === 0 && c.person);
  for (const c of people.filter((q) => q.kind !== "builder").slice(EXILE_PEOPLE - 1)) {
    gravestones.push({ x: c.x, y: c.y, variant: 0 });
    colonists.delete(c.id);
  }
  for (const k of Object.keys(state.stock) as (keyof typeof state.stock)[]) state.stock[k] = Math.floor(state.stock[k] / 2);
  // What the fire left: four buildings at a third of their strength round the Town Center, itself at half.
  tc.hp = Math.round(townCenterMaxHp(1) / 2);
  const wanted = [...BURNED];
  for (let r = 4; r <= 9 && wanted.length; r++) for (let a = 0; a < 12 && wanted.length; a++) {
    const x = Math.round(tc.x + r * Math.cos((a * Math.PI) / 6)), y = Math.round(tc.y + r * Math.sin((a * Math.PI) / 6));
    let free = true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      if (!inBounds(x + dx, y + dy) || state.tiles[tileIndex(x + dx, y + dy)] !== TileType.Empty || ownerAt(tileIndex(x + dx, y + dy)) !== 0) free = false;
    if (!free) continue;
    const t = wanted.shift()!;
    setTile(tileIndex(x, y), t);
    setTileClan(tileIndex(x, y), 0);
    resolvePlacement(x, y, t, TileType.Empty);
    const hp = structureHp(x, y);
    if (hp) damageBuilding(x, y, Math.floor((hp.max * 2) / 3));
  }
  // The nearest town holds the old seat. It hates you, but the war is yours to begin.
  let seat: SiteState | undefined;
  for (const s of sites.values()) if (standingTown(s) && (!seat || Math.hypot(s.keepX - tc.x, s.keepY - tc.y) < Math.hypot(seat.keepX - tc.x, seat.keepY - tc.y))) seat = s;
  if (!seat) return;
  state.rules.seat = seat.id;
  seat.sighted = true;
  adjustRelation(0, seat.id, -60);
}

// A small tavern on the busiest free ground outside the nearest town, and a larder for the first evenings.
function innkeeper() {
  const at = state.soloSpawn;
  Object.assign(state.stock, { gold: 70, grain: 30, meat: 20, fruit: 15 });
  if (!at) return;
  const clear = (x: number, y: number) => inBounds(x, y) && state.tiles[tileIndex(x, y)] === TileType.Empty && ownerAt(tileIndex(x, y)) === 0;
  let best: { x: number; y: number; n: number } | undefined;
  for (let dy = -20; dy <= 20; dy += 2) for (let dx = -20; dx <= 20; dx += 2) {
    const x = at.x + dx, y = at.y + dy;
    if (![-1, 0, 1].every((i) => clear(x + i, y) && clear(x + i, y + 1)) || !findAdjacentWalkable(x, y)) continue;
    const n = trafficAt(x, y).total - Math.hypot(dx, dy) / 20;
    if (!best || n > best.n) best = { x, y, n };
  }
  if (!best) return;
  raiseTavern(best.x, best.y);
  state.soloSpawn = { x: best.x, y: best.y + 1 };
  revealAround(best.x, best.y, circleOffsets(10));
}

export const START_GOAL: Record<StartId, string> = {
  wanderer: "found a town of your own, or take one",
  knight: "win land: hold a town of your own",
  exile: "take back your old seat",
  tavern: `keep a tavern people talk of: a good name of ${TAVERN_FAME_GOAL}`,
};
// The scenario's aim and whether it is met now, or null in an ordinary game.
export function reignGoal(): { text: string; done: boolean } | null {
  const start = state.rules.start;
  if (!start) return null;
  if (start === "tavern") return { text: START_GOAL.tavern, done: !!state.progress.taverns?.some((t) => t.fame >= TAVERN_FAME_GOAL) };
  if (start !== "exile") return { text: START_GOAL[start], done: clanTownCenters().length > 0 };
  const seat = state.rules.seat ? sites.get(state.rules.seat) : undefined;
  return { text: seat ? `take back ${seat.name}, your old seat` : START_GOAL.exile, done: !!seat?.captured && seat.owner?.clan === 0 };
}
