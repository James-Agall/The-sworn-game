// gateRules.ts: who may walk through a gate (pathfinding.ts asks for every step).
import { fortPartner, isFortPart } from "@colony/shared/fortifications";
import { gates, state } from "./state.js";
import { siteGateWelcomes, siteNumCleared } from "./siteLookup.js";
import { ownerAt, tileIndex } from "./tiles.js";

export function fortGateIndex(index:number){const x=index%state.WORLD_TILES_X,y=Math.floor(index/state.WORLD_TILES_X),p=fortPartner(state.tiles[index]);return isFortPart(state.tiles[index])&&p?tileIndex(x+p.dx,y+p.dy):index;}

// A gate tile with no record yet (just placed by a test, or a fresh load) counts as closed, auto.
// Forts phase A: an NPC-owned gate is passable only for its own site's mobs (moverOwner), and for the
// colony only while overrun; other mobs and wildlife never pass it.
export function gatePassable(index: number, hostile: boolean): boolean {
  index=fortGateIndex(index);
  const g = gates.get(index);
  const own = ownerAt(index);
  // Forts phase C: a neutral human settlement's gate lets the colony through by day.
  if (own !== 0) return hostile ? state.moverOwner === own : (!!g && g.overrun) || siteNumCleared(own) || siteGateWelcomes(own);
  if (hostile) return !!g && (g.open || g.overrun);
  return !g || g.open || g.lock !== "closed";
}
