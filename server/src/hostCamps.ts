// Q4b.9 Temporary camps: a host away from home makes one of wood where it stands (tents, a palisade, a supply store), adds
// a healer's tent, a smithy and a lookout, and leaves it behind to fall apart. Real tiles on the ground, owned by the clan.
import { TICK_RATE, TILE_SIZE, TileType } from "@colony/shared/protocol";
import type { HostCampView } from "@colony/shared/campaign";
import {
  CAMP_APART_TILES, CAMP_COST, CAMP_DECAY_DAYS, CAMP_HEAL_PER_DAY, CAMP_HOURS, CAMP_KIT_POINTS, CAMP_LOOKOUT_BAND_TILES, CAMP_LOOKOUT_TILES, CAMP_MAX,
  CAMP_MEND_PER_HOUR, CAMP_NEAR_TILES, GAME_DAY_TICKS,
} from "./constants.js";
import type { Colonist, Player } from "./types.js";
import { buildingHp, colonists, mobs, players, state } from "./state.js";
import { forEachClan, setTileClan } from "./clans.js";
import { setTile } from "./chunks.js";
import { broadcastEvent, broadcastTileUpdate, circleOffsets, revealAround } from "./net.js";
import { inBounds, resourceKey, tileIndex, tileOfPixel } from "./tiles.js";
import { isWalkableTile } from "./pathfinding.js";
import { campGroundClearable } from "./camps.js";
import { nearSiteGrounds } from "./sites.js";
import { canAfford, spend } from "./costs.js";
import { carryCapacity, hostOf, armySoldiers, isAway, logisticsOf, packFill, packLoad } from "./armyUpkeep.js";
import { isSoldierKind } from "./unitKinds.js";
import { roadUnits } from "./onRoad.js";
import { spoilsOfClan } from "./spoilsData.js";
import { warbandName, warbandTile, warbands } from "./warbands.js";
import { hashId } from "./abstract.js";
import { newId } from "./repeatable.js";
import { regionAt } from "./worldMap.js";
import { held } from "./hostTravel.js";
import { sendEvent } from "./construction.js";
import { CAMP_PARTS, type CampPart, type HostCamp } from "./hostCampData.js";

// w palisade, H fire, T tent, x b c the supply store; h m l the healer's tent, the smithy and the lookout, once made.
const PLAN = [
  "wwwwwwwwwwwww",
  "w...........w",
  "w.T.T...T.T.w",
  "w...........w",
  "w.h...H...m.w",
  "w.h.......n.w",
  "w...........w",
  "w.T.xb....l.w",
  "w...c.......w",
  "w.T.......T.w",
  "w...........w",
  "wwwww...wwwww",
];
const HALF_X = 6, HALF_Y = 6;
const TILE: Record<string, { tile: TileType; part?: CampPart }> = {
  w: { tile: TileType.Wall }, H: { tile: TileType.PropCampfire }, T: { tile: TileType.Tent }, x: { tile: TileType.PropCrate }, b: { tile: TileType.PropBarrel }, c: { tile: TileType.PropCart },
  h: { tile: TileType.Tent, part: "healer" }, m: { tile: TileType.Tent, part: "smithy" }, n: { tile: TileType.PropBarrel, part: "smithy" }, l: { tile: TileType.BanditTower, part: "lookout" },
};
const PART_NAME: Record<"make" | CampPart, string> = { make: "camp", healer: "healer's tent", smithy: "smithy", lookout: "lookout" };
const HOUR = GAME_DAY_TICKS / 24;
const SIGHT = circleOffsets(CAMP_LOOKOUT_TILES);
export const campsOf = (): HostCamp[] => (state.progress.hostCamps ??= []);
const near = (c: HostCamp, u: { x: number; y: number }, tiles = CAMP_NEAR_TILES) => Math.hypot(u.x / TILE_SIZE - c.x, u.y / TILE_SIZE - c.y) <= tiles;
const works = (c: HostCamp, part: CampPart) => c.up && c.parts[part] && c.worn < 0.5;

// The nearest spot to the hero with room for one, or none.
function campSpot(px: number, py: number): { x: number; y: number } | undefined {
  const clear = (cx: number, cy: number) => {
    for (let y = cy - HALF_Y - 1; y <= cy + HALF_Y; y++) for (let x = cx - HALF_X - 1; x <= cx + HALF_X + 1; x++) {
      if (!inBounds(x - 1, y - 1) || !inBounds(x + 1, y + 1) || !campGroundClearable(state.tiles[tileIndex(x, y)])) return false;
    }
    return !nearSiteGrounds(cx, cy, 14);
  };
  for (let r = 0; r <= 24; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) if (clear(px + dx, py + dy)) return { x: px + dx, y: py + dy };
  return undefined;
}
// Lays down the camp (`part` undefined: also what has fallen since), moving people off what is now solid.
function lay(c: HostCamp, parts: (CampPart | undefined)[]) {
  PLAN.forEach((row, j) => [...row].forEach((ch, i) => {
    const x = c.x - HALF_X + i, y = c.y - HALF_Y + j, k = tileIndex(x, y), want = TILE[ch], now = state.tiles[k] as TileType;
    if (want ? !parts.includes(want.part) : parts[0] !== undefined) return;
    const tile = want?.tile ?? TileType.Empty, had = c.tiles.find((t) => t[0] === k);
    if (now === tile || !campGroundClearable(now)) return;
    if (had) had[1] = tile;
    // What grew there comes back when the camp is gone: trees and rock, not a picked bush.
    else c.tiles.push([k, tile, [TileType.Tree, TileType.Rock, TileType.IronOre].includes(now) ? now : TileType.Empty]);
    put(x, y, tile);
  }));
  const free = { x: (c.x + 0.5) * TILE_SIZE, y: (c.y + 2.5) * TILE_SIZE };
  for (const u of [...colonists.values(), ...players.values(), ...mobs.values()]) {
    if (!near(c, u, HALF_X * 2)) continue;
    const at = tileOfPixel(u.x, u.y);
    if (Math.abs(at.x - c.x) <= HALF_X && Math.abs(at.y - c.y) <= HALF_Y && !isWalkableTile(at.x, at.y)) { Object.assign(u, free); if ("path" in u) (u as Colonist).path = []; }
  }
}
function put(x: number, y: number, tile: TileType) {
  setTile(tileIndex(x, y), tile);
  buildingHp.delete(resourceKey(x, y));
  setTileClan(tileIndex(x, y), state.clan.id);
  broadcastTileUpdate(x, y, tile);
}
// Takes away as much as has fallen, in an order of the camp's own.
function fall(c: HostCamp) {
  const order = [...c.tiles].sort((a, b) => hashId(c.id + a[0]) - hashId(c.id + b[0])), gone = c.worn >= 1 ? order.length : Math.floor(order.length * c.worn);
  for (const [k, tile, was] of order.slice(0, gone)) {
    // Only what is still the camp's; at the end the woods grow over it again.
    const now = state.tiles[k], to = c.worn >= 1 ? was : TileType.Empty;
    if (now !== to && (now === tile || now === TileType.Empty)) put(k % state.WORLD_TILES_X, Math.floor(k / state.WORLD_TILES_X), to);
  }
}

const hereNow = (p: Player) => campsOf().find((c) => near(c, p));
const repairCost = (c: HostCamp) => Math.max(1, Math.ceil(c.worn * (CAMP_COST.make + CAMP_PARTS.reduce((n, k) => n + (c.parts[k] ? CAMP_COST[k] : 0), 0))));
const men = (p: Player) => armySoldiers().some((u) => isAway(u) && Math.hypot(u.x - p.x, u.y - p.y) <= CAMP_NEAR_TILES * TILE_SIZE);
function whyNot(p: Player, what: unknown): { cost: number; why: string } {
  const c = hereNow(p), camps = campsOf(), cost = what === "repair" ? (c ? repairCost(c) : 0) : CAMP_COST[what as CampPart] ?? 0;
  const base = held(p) || (p.onRoad ? "Your host is on the road" : c?.work ? `The ${PART_NAME[c.work.what]} is being made` : !men(p) ? "It takes soldiers with you, away from home" : "");
  const at = tileOfPixel(p.x, p.y);
  const own = what === "make" ? (c ? "There is a camp here" : camps.length >= CAMP_MAX ? `You have ${CAMP_MAX} camps already` : camps.some((q) => Math.hypot(q.x - at.x, q.y - at.y) < CAMP_APART_TILES) ? "Another camp of yours is close by" : campSpot(at.x, at.y) ? "" : "There is no open ground for a camp here")
    : !c?.up ? "There is no camp of yours here" : what === "repair" ? (c.worn > 0 ? "" : "The camp is whole") : c.parts[what as CampPart] ? "It has one" : c.worn >= 0.5 ? "Repair the camp first" : "";
  return { cost, why: base || own || (canAfford({ wood: cost }) ? "" : `It takes ${cost} wood`) };
}
export function handleHostCamp(p: Player, what: unknown) {
  if (what !== "make" && what !== "repair" && !CAMP_PARTS.includes(what as CampPart)) return;
  const { cost, why } = whyNot(p, what);
  if (why) return sendEvent(p, "build", why);
  spend({ wood: cost });
  if (what === "repair") {
    const c = hereNow(p)!;
    c.worn = 0;
    lay(c, [undefined, ...CAMP_PARTS.filter((k) => c.parts[k])]);
    return sendEvent(p, "build", `${c.name} is whole again`);
  }
  const k = what as "make" | CampPart, end = state.cycleTick + Math.round(CAMP_HOURS[k] * HOUR);
  if (k === "make") {
    const at = tileOfPixel(p.x, p.y), spot = campSpot(at.x, at.y)!;
    campsOf().push({ id: newId(), name: `Camp in ${regionAt(spot.x, spot.y).name}`, ...spot, up: false, parts: {}, tiles: [], here: true, worn: 0, store: 0, mend: 0, work: { what: k, end } });
  } else hereNow(p)!.work = { what: k, end };
  sendEvent(p, "build", `Your soldiers begin ${k === "make" ? "a camp" : k === "healer" ? "a healer's tent" : `a ${PART_NAME[k]}`}: ${CAMP_HOURS[k]} hour${CAMP_HOURS[k] === 1 ? "" : "s"}, ${cost} wood`);
}
export function hostCampView(p: Player): HostCampView {
  const c = p.onRoad ? undefined : hereNow(p);
  const opts = (c?.up ? [...CAMP_PARTS.filter((k) => !c.parts[k]), ...(c.worn > 0 ? ["repair"] : [])] : c ? [] : ["make"]) as HostCampView["options"][number]["do"][];
  return {
    wood: Math.floor(state.stock.wood ?? 0),
    options: opts.map((k) => { const { cost, why } = whyNot(p, k); return { do: k, cost, ...(why ? { blocked: why } : {}) }; }),
    ...(c ? { here: { name: c.name, worn: Math.round(c.worn * 100), parts: CAMP_PARTS.filter((k) => c.parts[k]), ...(c.work ? { work: { what: c.work.what, seconds: Math.max(0, Math.ceil((c.work.end - state.cycleTick) / TICK_RATE)) } } : {}) } } : {}),
  };
}

const people = (c: HostCamp) => [...colonists.values()].filter((u) => (u.clan ?? 0) === state.clan.id && u.hp > 0 && !u.ghost && (isSoldierKind(u.kind) || u.kind === "hero" || !!u.follow) && near(c, u));
const visitors = (c: HostCamp) => [...players.values()].filter((p) => (p.clan ?? 0) === state.clan.id && !p.onRoad && !p.dead && near(c, p));

// Once a second (sim.ts).
export function stepHostCamps() {
  if (state.cycleTick % TICK_RATE !== 0) return;
  forEachClan(() => {
    const camps = state.progress.hostCamps;
    if (!camps?.length) return;
    const l = logisticsOf();
    for (const c of [...camps]) {
      const there = people(c), here = there.length > 0 || visitors(c).length > 0;
      if (!c.up) {
        if (!there.length) { camps.splice(camps.indexOf(c), 1); state.stock.wood += state.creative ? 0 : CAMP_COST.make; broadcastEvent("build", "The camp was left unmade: its wood is back in the stores"); continue; }
      } else if (here !== c.here) {
        // The store: what the host can't carry stays when it goes, and is there when it is back.
        c.here = here;
        if (here) { l.pack += c.store; c.store = 0; }
        else {
          const n = hostOf(armySoldiers(roadUnits())).length, over = Math.floor(Math.min(l.pack, packLoad() - carryCapacity(n).total * Math.max(1, packFill())));
          if (over > 0) { l.pack -= over; c.store = over; }
          broadcastEvent("build", `${c.name} stands empty and will fall apart in ${CAMP_DECAY_DAYS} days${over > 0 ? `; ${over} food is left in its store` : ""}`);
        }
      }
      if (c.work && there.length && state.cycleTick >= c.work.end) {
        const { what } = c.work;
        delete c.work;
        if (what === "make") { c.up = true; lay(c, [undefined]); } else { c.parts[what] = true; lay(c, [what]); }
        broadcastEvent("build", what === "make" ? `${c.name} is made` : `${c.name} has a ${PART_NAME[what]}`);
      } else if (c.work && !there.length) c.work.end += TICK_RATE;
      if (!c.up) continue;
      if (!here) {
        const before = c.worn;
        c.worn = Math.min(1, c.worn + TICK_RATE / (CAMP_DECAY_DAYS * GAME_DAY_TICKS));
        if (Math.floor(c.worn * 60) !== Math.floor(before * 60) || c.worn >= 1) fall(c);
        if (before < 0.5 && c.worn >= 0.5) broadcastEvent("build", `${c.name} is half fallen`);
        if (c.worn >= 1) { camps.splice(camps.indexOf(c), 1); broadcastEvent("build", `${c.name} has fallen apart${c.store ? `, and ${c.store} food in it is spoilt` : ""}`); continue; }
      }
      if (works(c, "healer")) for (const u of there) if (!u.unfedDays && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + (u.maxHp * CAMP_HEAL_PER_DAY * TICK_RATE) / GAME_DAY_TICKS);
      if (works(c, "smithy") && Math.floor(state.cycleTick / HOUR) !== Math.floor((state.cycleTick - TICK_RATE) / HOUR)) mendGear(c, there);
      if (works(c, "lookout") && state.cycleTick % (5 * TICK_RATE) === 0) look(c);
    }
  });
}
function mendGear(c: HostCamp, there: Colonist[]) {
  const sp = spoilsOfClan(state.clan);
  for (const u of there) for (const [key, tier] of [["armourCond", "armourTier"], ["weaponCond", "weaponTier"]] as const) {
    const now = u[key] ?? 100;
    if (!u[tier] || now >= 100) continue;
    if (c.mend <= 0) {
      if (!sp.kits) return;
      sp.kits--;
      c.mend = CAMP_KIT_POINTS;
      if (!sp.kits) broadcastEvent("build", `The smithy of ${c.name} has used the last repair kit`);
    }
    const by = Math.min(CAMP_MEND_PER_HOUR, 100 - now);
    u[key] = now + by;
    c.mend -= by;
  }
}
function look(c: HostCamp) {
  revealAround(c.x, c.y, SIGHT);
  for (const w of warbands.values()) {
    const at = warbandTile(w);
    if (w.sighted || Math.hypot(at.x - c.x, at.y - c.y) > CAMP_LOOKOUT_BAND_TILES) continue;
    w.sighted = true;
    broadcastEvent("raid", `The lookout of ${c.name} sees the ${warbandName(w).toLowerCase()}`);
  }
}
