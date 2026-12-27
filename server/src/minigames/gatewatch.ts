// Q7b.32: a scout in the watch house puts off the next raid (sim.ts); smugglers and forgers pay; an honest traveller locked
// up has to be paid off.
import type { Gate } from "@colony/shared/minigames/gatewatch";
import { gainSkill } from "../herolife.js";
import { state } from "../state.js";
import { setMiniEffect } from "./save.js";
import { TIRED, type MiniReward } from "./reward.js";

const FINE = 8, FORGER_FINE = 5, WRONGED = 3;
export const reward: MiniReward = { pay(c, r) {
  if (!r.falloff) return TIRED;
  const { caught } = r.round.s as Gate, gold = Math.round((caught.smuggler * FINE + caught.forger * FORGER_FINE) * r.falloff), owed = Math.min(caught.honest * WRONGED, (state.stock.gold ?? 0) + gold);
  state.stock.gold = (state.stock.gold ?? 0) + gold - owed;
  if (caught.scout) setMiniEffect("raidDelay", 1, 2);
  gainSkill(c.p, "speech", 10);
  return `${caught.scout ? "You caught the raiders' scout: their next raid is put off. " : "The scout slipped past you. "}${gold ? `Fines: ${gold} gold. ` : ""}${owed ? `${caught.honest} honest ${caught.honest === 1 ? "traveller" : "travellers"} paid off with ${owed} gold.` : ""}`;
} };
