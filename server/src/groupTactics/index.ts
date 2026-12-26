// Battle tactics for AI-led groups (PLAN-local-llm-npcs.md Phase 4b, steps 1-2): the group model is the mob regiment
// of tactics.ts (RegimentState + its members); each one runs a tactic from the library below, picked in code by the
// utility picker (pickTactic). Decision cadence: at engagement start, then again only on a trigger (30% of the
// group lost since the pick, its leader down, the tactic done, or every RE_PLAN_TICKS in contact). Never per tick:
// planGroupTactic runs once per regiment evaluation (TACTICS_EVAL_TICKS), stepGroupTactic per plan member per tick.
import { setGroupTactics } from "../tactics.js";
import { TICK_RATE, TILE_SIZE } from "@colony/shared/protocol";
import { mobRole } from "../mobRoles.js";
import { isMoraleAnchor, tacticsEvent } from "../regimentState.js";
import { state } from "../state.js";


import { dayTicksAt, isNightNow } from "../tiles.js";
import { GAME_DAY_TICKS } from "../constants.js";
import type { GroupPlan, GroupTacticId, Mob, RegimentState } from "../types.js";
import { pickTactic } from "./picker.js";
import { pitched } from "./pitched.js";
import { rally } from "./rally.js";
import { withdraw } from "./withdraw.js";
import { flank } from "./flank.js";
import { pincer } from "./pincer.js";
import { targetArchers } from "./targetArchers.js";
import { holdChoke } from "./holdChoke.js";
import { feignedRetreat } from "./feignedRetreat.js";
import { ambush } from "./ambush.js";
import { harass } from "./harass.js";
import { nightRaid } from "./nightRaid.js";
import { GARRISON_TACTICS, enginesIn, garrisonHome, wallsRound } from "./garrison.js";
import { askModel, hasModelChoice, modelOn, possibleTactics, takeModelChoice, tellPlan } from "./modelPick.js";
import type { BattleSense, GroupTactic, TacticView } from "./types.js";

export const TACTIC_LIBRARY: readonly GroupTactic[] = [
  pitched, withdraw, rally, flank, pincer, targetArchers, holdChoke, feignedRetreat, ambush, harass, nightRaid,
  ...GARRISON_TACTICS,
];
const BY_ID = new Map<GroupTacticId, GroupTactic>(TACTIC_LIBRARY.map((t) => [t.id, t]));
export const RE_PLAN_TICKS = 20 * TICK_RATE;
export const RE_PLAN_LOSSES = 0.3;
// Smaller groups (a lone wolf, a pair of bandits) just fight.
export const TACTIC_MIN_GROUP = 3;
const AMBUSH_WINDOW_TICKS = 4 * TICK_RATE;
const KEEPS_OUT_OF_CONTACT = new Set<GroupTacticId>(["withdraw", "rally", "night_raid", "feigned_retreat", "ambush", "lure_in", "last_stand"]);

export function tacticView(reg: RegimentState, members: Mob[], at: BattleSense, contact: boolean): TacticView {
  let fast = 0, ranged = 0, enemySoldiers = 0, enemyRear = 0;
  for (const m of members) {
    if (m.groupId !== null || isMoraleAnchor(m)) continue;
    if (mobRole(m) === "fast") fast++;
    if (!m.melee) ranged++;
  }
  const inDay = state.cycleTick % GAME_DAY_TICKS;
  const dayLen = dayTicksAt();
  for (const u of at.units) {
    if (u.type !== "colonist") continue;
    enemySoldiers++;
    if (u.rear) enemyRear++;
  }
  return {
    size: members.length,
    peak: reg.peak,
    losses: reg.peak > 0 ? Math.max(0, 1 - members.length / reg.peak) : 0,
    ratio: reg.ratio,
    contact,
    morale: reg.morale,
    raid: reg.raid,
    night: isNightNow(),
    rallied: !!reg.rallied,
    homeTiles: Math.hypot(at.cx - reg.homeX, at.cy - reg.homeY) / TILE_SIZE,
    difficulty: state.difficulty,
    fast,
    enemySoldiers,
    enemyRear,
    heldChoke: !!reg.heldChoke,
    ranged,
    gapTiles: Math.hypot(at.ex - at.cx, at.ey - at.cy) / TILE_SIZE,
    closing: reg.closing ?? 0,
    toDawn: inDay >= dayLen ? (GAME_DAY_TICKS - inDay) / TICK_RATE : Infinity,
    toDusk: inDay < dayLen ? (dayLen - inDay) / TICK_RATE : Infinity,
    used: reg.usedOnce ?? [],
    ...(!reg.raid && members.some((m) => m.siteId) ? { site: true, walled: wallsRound(garrisonHome(reg, members)), enemySiege: enginesIn(at.units) } : {}),
  };
}

// Ends the group's plan (also from tactics.ts when it routs or takes cover).
export function endPlan(reg: RegimentState, members: Mob[]) {
  const plan = reg.plan;
  reg.plan = undefined;
  if (!plan) return;
  // Members it was moving drop the route it gave them.
  for (const m of members) if (plan.ids.has(m.id)) m.path = [];
}

// From evaluateRegiment (not routed, not sheltering).
export function planGroupTactic(reg: RegimentState, members: Mob[], at: BattleSense, contact: boolean) {
  // How fast the ENEMY comes on (its centroid's move toward the group, tiles per evaluation), for the ambush.
  const prev = reg.enemyAt;
  const gapPx = Math.hypot(at.cx - at.ex, at.cy - at.ey) || 1;
  reg.closing = contact && prev ? ((at.ex - prev.x) * (at.cx - at.ex) + (at.ey - prev.y) * (at.cy - at.ey)) / gapPx / TILE_SIZE : 0;
  reg.enemyAt = contact ? { x: at.ex, y: at.ey } : undefined;
  const plan = reg.plan;
  if (plan && BY_ID.get(plan.id)!.check(plan, reg, members, at) === "done") {
    tacticsEvent(reg.id, "tacticDone", plan.id);
    endPlan(reg, members);
  }
  // A member back in a raid formation (re-formed after a side target) ends the plan: the march has it again.
  if (reg.plan && members.some((m) => m.groupId !== null && reg.plan!.ids.has(m.id))) {
    tacticsEvent(reg.id, "tacticDone", `${reg.plan.id} (re-formed)`);
    endPlan(reg, members);
  }
  // Out of contact a fight plan ends (the next contact is a new engagement); a plan that moves the group away from
  // the enemy or waits for it (withdraw, rally, night raid, feigned retreat, ambush) carries on until its own check
  // ends it.
  if (!contact) {
    if (reg.plan && !KEEPS_OUT_OF_CONTACT.has(reg.plan.id)) endPlan(reg, members);
    return;
  }
  if (reg.peak < TACTIC_MIN_GROUP) return;
  const cur = reg.plan;
  // A withdrawal (or a night raid leaving before dawn) is never called off by a re-pick: only a rout, the group's
  // death or its own check ends it (else a rising ratio after the losses turned the raiders round).
  if (cur && (cur.id === "withdraw" || (cur.id === "night_raid" && cur.mode === "leave"))) return;
  const formed = members.some((m) => m.groupId !== null);
  const trigger = !cur || members.length <= cur.startCount * (1 - RE_PLAN_LOSSES) || !!reg.leaderLost !== cur.leaderLost ||
    state.cycleTick - cur.since >= RE_PLAN_TICKS || (!!cur.formed && !formed) || hasModelChoice(reg);
  // An ambush needs the enemy seen coming on, which the first pick cannot: in the first seconds of a pitched fight
  // it is considered once (as soon as it is legal).
  let view: TacticView | undefined;
  let ambushCheck = false;
  if (!trigger) {
    if (cur.id !== "pitched" || state.cycleTick - cur.since >= AMBUSH_WINDOW_TICKS || reg.usedOnce?.includes("ambush")) return;
    view = tacticView(reg, members, at, contact);
    if (!ambush.legal(view)) return;
    ambushCheck = true;
  }
  view ??= tacticView(reg, members, at, contact);
  const resolve = (t: GroupTactic) => t.resolve?.(reg, members, at);
  const model = takeModelChoice(reg);
  const pick = pickTactic(view, TACTIC_LIBRARY, resolve, model?.id);
  // Step 6: a code pick on hard with the model on: the model may choose otherwise (applied at a later evaluation).
  if (!model && !ambushCheck && modelOn(reg)) {
    // Listing the possible tactics must not start a flank back-off (flankRouteCached) as a side effect.
    const failUntil = reg.flankFailUntil;
    const possible = possibleTactics(pick.legal, BY_ID, resolve);
    reg.flankFailUntil = failUntil;
    void askModel(reg, view, possible, pick.id);
  }
  if (ambushCheck && pick.id !== "ambush") {
    (reg.usedOnce ??= []).push("ambush");
    return;
  }
  if (cur && pick.id === cur.id) {
    cur.since = state.cycleTick;
    cur.startCount = members.length;
    cur.leaderLost = !!reg.leaderLost;
    cur.formed = formed;
    return;
  }
  endPlan(reg, members);
  const next: GroupPlan = { id: pick.id, since: state.cycleTick, startCount: members.length, leaderLost: !!reg.leaderLost, reason: pick.reason, ids: new Set(), formed };
  BY_ID.get(pick.id)!.start(next, reg, members, at, pick.params);
  reg.plan = next;
  tacticsEvent(reg.id, "tactic", `${pick.id} (${model?.id === pick.id ? `model: ${model.reason}` : pick.reason}; legal ${pick.legal.join(",")})`);
  tellPlan(reg, members, next);
}

// From mobTactic, for a mob whose regiment runs a plan: "handled" it moved; null: ordinary behaviour.
export function stepGroupTactic(reg: RegimentState, mob: Mob, dt: number): "handled" | "hold" | null {
  const plan = reg.plan;
  if (!plan || !plan.ids.has(mob.id)) return null;
  return BY_ID.get(plan.id)!.step(plan, reg, mob, dt);
}

setGroupTactics({ endPlan, planGroupTactic, stepGroupTactic });
