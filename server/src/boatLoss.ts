// A boat lost out at sea, to a storm, fire, sharks or the serpent: the hero gets ashore, and of its soldiers not everyone does.
import { BOATS } from "@colony/shared/boats";
import type { Boat } from "./boats.js";
import { damageColonist } from "./combat.js";
import { DROWN_CHANCE, DROWN_SHARKS, WASHED_ASHORE_HP } from "./constants.js";
import { broadcastEvent } from "./net.js";
import { beasts } from "./pirates.js";
import { boatSinks } from "./sailing.js";
import { colonists, players } from "./state.js";
import type { Colonist, Player } from "./types.js";
import { isSoldierKind } from "./unitKinds.js";

const label = (b: Boat) => BOATS[b.kind].label.toLowerCase();
export const heroOf = (b: Boat): Player | undefined => (b.pilot ? [...players.values()].find((p) => p.profileKey === b.pilot) : undefined);
const sharksNear = (x: number, y: number) => [...beasts.values()].some((q) => q.kind === "shark" && Math.hypot(q.x - x, q.y - y) < 12);

// In the clan's context.
export function goesDown(b: Boat, how: string) {
  const men = (b.aboard ?? []).map((id) => colonists.get(id)).filter((c): c is Colonist => !!c && c.hp > 0 && isSoldierKind(c.kind));
  const risk = DROWN_CHANCE + (sharksNear(b.x, b.y) ? DROWN_SHARKS : 0), hero = heroOf(b);
  boatSinks(b);
  if (hero && !hero.dead) hero.hp = Math.max(1, hero.hp * WASHED_ASHORE_HP);
  let drowned = 0;
  // (What a soldier wears cannot save them from the water, however good.)
  for (const c of men) if (Math.random() < risk) { drowned++; damageColonist(c, 1e6); }
  const fate = men.length ? `. ${drowned ? `${drowned} of the ${men.length} soldiers aboard ${drowned === 1 ? "drowns" : "drown"}` : "Every soldier aboard gets ashore"}` : hero ? ". You wash ashore" : "";
  broadcastEvent("raid", `Your ${label(b)} ${how}${fate}`);
}
