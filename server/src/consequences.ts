// What the other settlements do about how you have treated them, and what the hostile forts do about their losses.
// All code-decided; with the language model on it may choose whether a weak fort calls for help.
import type { SiteState } from "./types.js";
import { mobs, parkedMobs, sites, state } from "./state.js";
import { clanTownCenters } from "./clans.js";
import { standingTown, tierOf } from "./diplomacy.js";
import { welcomeImmigrant } from "./people.js";
import { spawnVisitor } from "./visitors.js";
import { moveGuardians } from "./sites.js";
import { broadcastEvent } from "./net.js";
import { llm } from "./llm/client.js";
import { chooseOption, recordDecision } from "./llm/strategy.js";

export const TRADER_EVERY_DAYS = 5, SETTLER_EVERY_DAYS = 14, FAVOUR_RANGE_TILES = 150;
export const REINFORCE_RANGE_TILES = 120, REINFORCE_MAX = 2;
const warmTiers = new Set(["friendly", "allied", "vassal"]);

// Which gift, if any, a well-treated town sends today (staggered by the town's number).
export function favourDue(num: number, day: number): { trader: boolean; settler: boolean } {
  return { trader: (day + num) % TRADER_EVERY_DAYS === 0, settler: (day + num) % SETTLER_EVERY_DAYS === 0 };
}

// Once per clan each dawn: towns that think well of you send a trader now and then, and rarely a settler.
export function favourDawn(day: number) {
  const tc = clanTownCenters()[0];
  if (!tc) return;
  let settled = false;
  for (const s of sites.values()) {
    if (!standingTown(s) || s.provoked || !warmTiers.has(tierOf(state.clan.id, s))) continue;
    const d = Math.hypot(s.keepX - tc.x, s.keepY - tc.y);
    if (d > FAVOUR_RANGE_TILES) continue;
    const due = favourDue(s.num, day);
    if (due.trader && spawnVisitor(state.clan.id, tc, [{ s, w: 1, d }], { trader: true })) broadcastEvent("build", `${s.name} remembers your friendship and sends a trader.`);
    if (due.settler && !settled) settled = !!welcomeImmigrant(undefined, `sent by ${s.name}`);
  }
}

const strength = (s: SiteState) => s.garrison.filter((id) => mobs.has(id) || parkedMobs.has(id)).length / Math.max(1, s.garrisonMax);
const hostileFort = (s: SiteState) => s.faction !== "human" && !s.cleared && !s.captured && s.garrisonMax > 0;

// The weakest fort below half strength and the nearest full-enough fort of its own side.
export function reinforcementCall(all: readonly SiteState[]): { weak: SiteState; donor: SiteState } | null {
  for (const weak of all.filter((s) => hostileFort(s) && strength(s) < 0.5).sort((a, b) => strength(a) - strength(b))) {
    const donor = all
      .filter((s) => s !== weak && hostileFort(s) && s.faction === weak.faction && !s.provoked && strength(s) >= 0.75)
      .map((s) => ({ s, d: Math.hypot(s.keepX - weak.keepX, s.keepY - weak.keepY) }))
      .filter((x) => x.d <= REINFORCE_RANGE_TILES)
      .sort((a, b) => a.d - b.d)[0]?.s;
    if (donor) return { weak, donor };
  }
  return null;
}

// Once each dawn: at most one weakened fort draws a couple of fighters from a neighbour.
export async function reinforceDawn(): Promise<number> {
  const call = reinforcementCall([...sites.values()]);
  if (!call) return 0;
  const { weak, donor } = call;
  const situation = { summary: `${weak.name} is badly thinned. Call for help from ${donor.name}?`, facts: [`${weak.name} holds ${Math.round(strength(weak) * 100)}% of its fighters`, `${donor.name} holds ${Math.round(strength(donor) * 100)}%`] };
  const options = [{ id: "call", label: "send fighters across" }, { id: "hold", label: "keep them where they are" }];
  if (llm.getMode() === "off") recordDecision(situation, options, { id: "call", reason: "model off", by: "code" });
  else if ((await chooseOption(situation, options, "call")).id === "hold") return 0;
  // The answer may take a moment: both forts must still be standing.
  if (sites.get(weak.id) !== weak || sites.get(donor.id) !== donor || !hostileFort(weak) || !hostileFort(donor)) return 0;
  return moveGuardians(donor, weak, REINFORCE_MAX);
}

