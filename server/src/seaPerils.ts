// What the open sea does to a boat: storms wear down its hull out there. Close to land, on a lake or on a river it is safe.
// What becomes of the people of one that goes down: boatLoss.ts; fire: seaFight.ts; sharks and the serpent: seaBeasts.ts.
import { BOATS } from "@colony/shared/boats";
import { TICK_RATE, TileType, isWaterTile } from "@colony/shared/protocol";
import { STORM_GRACE_TICKS, STORM_HULL_PER_S, STORM_SHELTER_TILES, STORM_WAVE } from "./constants.js";
import { goesDown } from "./boatLoss.js";
import type { Boat } from "./boats.js";
import { withClan } from "./clans.js";
import { broadcastEvent } from "./net.js";
import { journeys } from "./onRoad.js";
import { leaveBoat } from "./sailing.js";
import { hostAboard, sailOn } from "./seaFight.js";
import { clans, state } from "./state.js";
import { inBounds, tileAtOrNone } from "./tiles.js";
import { seasonsOn, weatherNow } from "./today.js";

const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();

// On the sea with no land within `r` tiles.
export function openSea(x: number, y: number, r: number): boolean {
  const cx = Math.floor(x), cy = Math.floor(y);
  if (tileAtOrNone(cx, cy) !== TileType.SeaWater) return false;
  for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r && inBounds(cx + a, cy + b) && !isWaterTile(tileAtOrNone(cx + a, cy + b))) return false;
  return true;
}

// ---- storms ----
let since = -1, wave = 0;
const warned = new Map<string, "out" | "low">();
export const stormAtSea = () => seasonsOn() && weatherNow() === "storm";
// Once a second (sim.ts).
export function stepStorms(rng: () => number = Math.random) {
  if (state.cycleTick % TICK_RATE) return;
  if (!stormAtSea()) { since = -1; warned.clear(); return; }
  if (since < 0 || since > state.cycleTick) since = state.cycleTick;
  // Big waves come one at a time, STORM_WAVE seconds' wear each.
  const hits = state.cycleTick - since >= STORM_GRACE_TICKS && ++wave % 2 === 0;
  for (const clan of clans) if (clan?.progress.boats?.length) withClan(clan, () => {
    for (const b of [...(state.progress.boats ?? [])]) {
      if (b.fight || !openSea(b.x, b.y, STORM_SHELTER_TILES)) continue;
      const key = `${clan.id}:${b.id}`, max = BOATS[b.kind].hp;
      if (!warned.has(key)) { warned.set(key, "out"); broadcastEvent("raid", `A storm rises, and your ${label(b)} is out on the open sea: bring it close to land before the waves break it`); }
      if (!hits || rng() >= 2 / STORM_WAVE) continue;
      b.hp -= max * STORM_HULL_PER_S[b.kind] * STORM_WAVE;
      if (b.hp > 0) {
        if (b.hp < max * 0.35 && warned.get(key) !== "low") { warned.set(key, "low"); broadcastEvent("raid", `Your ${label(b)} is taking on water: it will not last long in this storm`); }
        continue;
      }
      // A host on its voyage: those on the other ships sail on, if they still can.
      const j = b.errand ? journeys.get(b.errand) : undefined, met = j && hostAboard(j);
      goesDown(b, "founders in the storm");
      if (!met) continue;
      const left = met.ships.filter((q) => q !== b);
      if (left.some((q) => q.pilot)) sailOn(met);
      else for (const q of left) leaveBoat(q, true);
    }
  });
}
