// Battle tactics step 6 (PLAN-local-llm-npcs.md Phase 4b): the language model on top of the code picker, and the
// player-facing tells.
//   Model: hard difficulty only, model on. When the code picks for a group, the model is asked (asynchronously,
//     llm/strategy.ts chooseOption) to choose among the tactics that are legal AND possible right now (at most
//     MODEL_OPTIONS, the code's ranking order). The code's pick runs meanwhile. A different answer is kept for
//     MODEL_ANSWER_TICKS: the group's next evaluation picks again preferring it, if it is still legal and possible.
//     Off, slow, invalid: nothing changes (the code's pick stands). One question per group at a time.
//   Tells: a raid's group led by a captain (any raid on easy) that picks a manoeuvre: a short toast to the players
//     ("The raiders split: some circle round the side!"), at most one per TELL_GAP_TICKS.
import { TICK_RATE } from "@colony/shared/protocol";
import { isMoraleAnchor, tacticsEvent } from "../regimentState.js";
import { state } from "../state.js";
import { llm, type LlmClient } from "../llm/client.js";
import { chooseOption, type StrategyOption } from "../llm/strategy.js";
import { broadcastEvent } from "../net.js";

import type { GroupPlan, GroupTacticId, Mob, RegimentState } from "../types.js";
import type { GroupTactic, TacticView } from "./types.js";

export const MODEL_OPTIONS = 4;
export const MODEL_ANSWER_TICKS = 5 * TICK_RATE;
export const TELL_GAP_TICKS = 15 * TICK_RATE;

const LABEL: Record<GroupTacticId, string> = {
  pitched: "advance and fight", withdraw: "retreat in good order", rally: "pull back and regroup", flank: "send some round the side",
  pincer: "close in from both sides", target_archers: "run at their archers", hold_choke: "hold the narrows",
  feigned_retreat: "fake a retreat into a trap", ambush: "wait in the trees and strike", harass: "shoot and fall back",
  night_raid: "use the dark, leave before day",
  hold_breach: "hold the gap in the walls", sally: "run out at their engines and archers", lure_in: "let them into the camp and close in", last_stand: "stand round the fire to the end",
};
const TELL: Partial<Record<GroupTacticId, string>> = {
  flank: "The raiders split: some circle round the side!",
  pincer: "The raiders spread out to close in from both sides!",
  target_archers: "Raiders are running for our archers!",
  hold_choke: "The raiders dig in at the narrows.",
  withdraw: "The raiders fall back in good order.",
  rally: "The raiders pull back to regroup.",
  feigned_retreat: "The raiders give ground... it could be a trap!",
  ambush: "The raiders melt into the trees.",
  harass: "Raider archers shoot and fall back.",
  night_raid: "The raiders pull back into the dark.",
};

// Q7.7: a camp or fort under attack.
const GARRISON_TELL: Partial<Record<GroupTacticId, string>> = {
  hold_breach: "They close up behind the gap in their walls.",
  sally: "The gate is thrown open: they run out at our engines and archers!",
  lure_in: "The camp falls quiet... they have slipped to the sides.",
  last_stand: "What is left of them makes a stand round the fire.",
};

let client: LlmClient = llm;
// Tests: a stub client.
export function setTacticModel(c: LlmClient) {
  client = c;
}
const asking = new Set<string>();
// The model's answers waiting for the group's next evaluation: regiment id -> choice.
const answers = new Map<string, { id: GroupTacticId; until: number; reason: string }>();
let lastTell = -Infinity;

// planGroupTactic: the model's answer for this group, if one is fresh (taken once).
export function takeModelChoice(reg: RegimentState): { id: GroupTacticId; reason: string } | undefined {
  const a = answers.get(reg.id);
  if (!a) return undefined;
  answers.delete(reg.id);
  return state.cycleTick <= a.until ? a : undefined;
}
// A fresh answer waits (an expired one is dropped: it neither re-picks nor asks again).
export function hasModelChoice(reg: RegimentState): boolean {
  const a = answers.get(reg.id);
  if (a && state.cycleTick > a.until) answers.delete(reg.id);
  return answers.has(reg.id);
}

// Worth asking for this group now: hard, model on, no question of its own in flight, at most MODEL_IN_FLIGHT
// questions in all, and the client's queue empty (talk and other decisions come first).
export const MODEL_IN_FLIGHT = 2;
export function modelOn(reg: RegimentState): boolean {
  if (state.difficulty !== "hard" || client.getMode() === "off" || asking.has(reg.id) || asking.size >= MODEL_IN_FLIGHT) return false;
  const stats = (client as { stats?: () => { queued: number; active: string | null } }).stats?.();
  return !stats || stats.queued === 0;
}

// After a code pick: ask the model (hard, model on). `possible`: the tactics legal and possible now, best first.
export function askModel(reg: RegimentState, v: TacticView, possible: GroupTacticId[], codeId: GroupTacticId): Promise<void> | undefined {
  if (state.difficulty !== "hard" || client.getMode() === "off" || asking.has(reg.id)) return undefined;
  const ids = possible.slice(0, MODEL_OPTIONS);
  if (!ids.includes(codeId)) {
    if (ids.length >= MODEL_OPTIONS) ids.pop();
    ids.push(codeId);
  }
  if (ids.length < 2) return undefined;
  asking.add(reg.id);
  // Answers for groups that never came back to read them.
  for (const [id, a] of answers) if (state.cycleTick > a.until) answers.delete(id);
  const options: StrategyOption[] = ids.map((id) => ({ id, label: LABEL[id] }));
  const facts = [
    `we are ${v.size} (lost ${Math.round(v.losses * 100)}%), morale ${Math.round(v.morale)}`,
    `their soldiers near: ${v.enemySoldiers}, archers ${v.enemyRear}`,
    `our strength against theirs: ${Number.isFinite(v.ratio) ? v.ratio.toFixed(1) : "-"}`,
    v.night ? "it is night" : "it is day",
    v.raid ? "we are raiders far from home" : "we guard our camp",
  ];
  return chooseOption({ summary: "Your war band is in a fight. Choose its tactic.", facts }, options, codeId, client)
    .then((d) => {
      if (d.by === "model" && d.id !== codeId) {
        answers.set(reg.id, { id: d.id as GroupTacticId, until: state.cycleTick + MODEL_ANSWER_TICKS, reason: d.reason });
        tacticsEvent(reg.id, "modelChoice", `${d.id}: ${d.reason}`);
      }
    })
    .catch(() => {})
    .finally(() => asking.delete(reg.id));
}

// The legal tactics that are also possible now (resolved), best first, for the model's list.
export function possibleTactics(ranked: readonly GroupTacticId[], byId: Map<GroupTacticId, GroupTactic>, resolve: (t: GroupTactic) => unknown): GroupTacticId[] {
  const out: GroupTacticId[] = [];
  for (const id of ranked) {
    if (out.length >= MODEL_OPTIONS) break;
    const t = byId.get(id)!;
    if (!t.resolve) out.push(id);
    else {
      const p = resolve(t);
      if (p !== null && p !== undefined) out.push(id);
    }
  }
  return out;
}

// A new plan for a raid group: tell the players (a captain leads it; any raid on easy).
export function tellPlan(reg: RegimentState, members: Mob[], plan: GroupPlan) {
  const text = TELL[plan.id];
  const garrison = GARRISON_TELL[plan.id];
  if (garrison && !reg.raid && state.cycleTick - lastTell >= TELL_GAP_TICKS && members.some((m) => m.siteId)) {
    lastTell = state.cycleTick;
    broadcastEvent("raid", garrison);
    return;
  }
  if (!text || !reg.raid || state.cycleTick - lastTell < TELL_GAP_TICKS) return;
  if (!members.some((m) => m.raidClan !== undefined)) return;
  if (state.difficulty !== "easy" && !members.some(isMoraleAnchor)) return;
  lastTell = state.cycleTick;
  broadcastEvent("raid", plan.id === "night_raid" && plan.mode === "leave" ? "The raiders slip away before dawn." : text);
}
// A new world / a load (clearPlayerMorale) and tests.
export function resetTells() {
  lastTell = -Infinity;
  answers.clear();
  asking.clear();
}
