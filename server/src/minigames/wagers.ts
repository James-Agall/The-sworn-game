// Q7b.3: small stakes against one of your own people, three tables a night. A win, or a round bought after a loss, gets
// a rumour, and the rumour is true: raids.ts takes the side it named, prices are read as they stand, and a town's trouble is a real quest.
import { ROUNDS, sample, type Nature, type Wagers } from "@colony/shared/minigames/wagers";
import { TRADE_GOODS } from "@colony/shared/protocol";
import type { Rng } from "@colony/shared/minigames";
import { gainSkill } from "../herolife.js";
import { RAID_EDGES, raidEdgeOpen } from "../raids.js";
import { shopUnitPrice } from "../shops.js";
import { standingTown, tierOf } from "../diplomacy.js";
import { sites, state } from "../state.js";
import { namedVillagers } from "../village.js";
import { CRUSADE, envoyNear } from "../crusadeView.js";
import { questTalk } from "../quests.js";
import { miniEffect, miniSave, setMiniEffect } from "./save.js";
import type { MiniCtx, MiniReward } from "./reward.js";

export const STAKES_CAP = 15, TABLES = 3, ROUND_COST = 3;
const NATURE_OF: Record<string, Nature> = { brave: "bold", greedy: "sly", devout: "honest", gossip: "timid" };
const played = (c: MiniCtx) => miniSave().rounds[`${c.game.id}:${c.tx},${c.ty}`] ?? 0;
export function rumour(clan: number, rng: () => number = Math.random): string {
  // Something to do: the envoy on the road (Q7.11), or a town that asks for help. One new request a day at most.
  if (rng() < 1 / 3) {
    if (envoyNear(clan, namedVillagers(clan).length) && rng() < 0.5) return `"A rider with a tithe-book is on the road from the abbey. ${CRUSADE.ENVOY}, they call him. He asks towns for more than coin, and yours is next."`;
    const quest = questTalk(clan, rng, !miniEffect("questTalk"));
    if (quest) { setMiniEffect("questTalk", 1); return quest; }
  }
  const towns = [...sites.values()].filter((s) => standingTown(s) && !["hostile", "wary"].includes(tierOf(clan, s)));
  if (towns.length && rng() < 0.5) {
    const s = towns[Math.floor(rng() * towns.length)];
    // The good they part with for the least, against what it costs elsewhere.
    const cheap = TRADE_GOODS.map((g) => ({ g, buy: shopUnitPrice(s, clan, g, "buy", 0), sell: shopUnitPrice(s, clan, g, "sell", 0) })).sort((a, b) => b.sell / b.buy - a.sell / a.buy)[0];
    return `"In ${s.name} the stores ask ${cheap.buy.toFixed(1)} gold for ${cheap.g === "rock" ? "stone" : cheap.g}, and pay ${cheap.sell.toFixed(1)} for it."`;
  }
  const open = RAID_EDGES.filter(raidEdgeOpen), k = RAID_EDGES.indexOf(open[Math.floor(rng() * open.length)] ?? "north");
  // Heard already: it is the same raid.
  const told = setRaidEdge(k + 1);
  return `"The next raid comes from the ${RAID_EDGES[told - 1]}. I would swear to it."`;
}
function setRaidEdge(v: number): number {
  const e = miniSave().effects?.raidEdge;
  if (e) return e.v;
  setMiniEffect("raidEdge", v, 2);
  return v;
}
export const reward: MiniReward = {
  why: (c) => (played(c) >= TABLES ? "They have had enough of your dice tonight" : (state.stock.gold ?? 0) < STAKES_CAP ? `Bring ${STAKES_CAP} gold to sit down` : ""),
  data(c, rng: Rng) {
    const v = namedVillagers(c.p.clan ?? 0), who = v.length ? rng.pick(v) : undefined;
    return who?.person ? { name: who.person.name, nature: NATURE_OF[who.person.village?.trait ?? ""] ?? "honest" } : sample;
  },
  // Up and away from the table: the stakes stay on it.
  forfeit() { state.stock.gold = Math.max(0, (state.stock.gold ?? 0) - STAKES_CAP); },
  pay(c, r) {
    const s = r.round.s as Wagers;
    // Walking out before the last hand forfeits the rest.
    const chips = Math.max(-STAKES_CAP, Math.min(STAKES_CAP, s.chips - (ROUNDS - Math.min(ROUNDS, s.round))));
    state.stock.gold = Math.max(0, (state.stock.gold ?? 0) + chips);
    gainSkill(c.p, "speech", 6);
    const how = chips > 0 ? `You win ${chips} gold off ${s.name}.` : chips < 0 ? `You lose ${-chips} gold to ${s.name}.` : `You and ${s.name} part even.`;
    if (chips <= 0) {
      if ((state.stock.gold ?? 0) < ROUND_COST) return how;
      state.stock.gold -= ROUND_COST;
    }
    return `${how} ${chips > 0 ? `${s.name} leans over:` : `You buy a round (${ROUND_COST} gold), and ${s.name} leans over:`} ${rumour(c.p.clan ?? 0)}`;
  },
};
