// Rounds: one worker covers several stations of one field, walking between them and doing the most needed work. The
// worker always has one CURRENT post (postX / postY, as before), so XP, trade tools, orders and speed need no change;
// person.round lists every station on the round. Switching stations reuses the post hand-over (transplantPerson), and
// the existing "walk back to your post" step carries them there.
import { TICK_RATE, TileType, type ColonistKind } from "@colony/shared/protocol";
import { ROUND_MAX, ROUND_RANGE_TILES, WORK_FIELDS, fieldOf } from "@colony/shared/fields";
import { PROGRESSION_BUILDING_LABEL } from "@colony/shared/progression";
import type { JournalEntry } from "@colony/shared/adventure";
import type { Colonist, Player, RoundStop } from "./types.js";
import { colonists, respawnQueue, state } from "./state.js";
import { clanById, clanIdAt, withClan } from "./clans.js";
import { tileIndex, isNightNow } from "./tiles.js";
import { isCivilianKind, spawnColonistForPost, transplantPerson } from "./colonists.js";
import { dropStationJob, hasStationJob, stationDemand, workerLevelFor } from "./progression.js";
import { clearKeeperWork } from "./animals.js";
import { chooseWorkerFor, handleUnassignWorker, isWorkBuilding, releaseVillagerForPost, sendWorkTab, startPriorityShift, workPriority, workTypeOfPost } from "./work.js";
import { barnFarmerCap } from "./economy.js";
import { broadcastEvent } from "./net.js";
import { sendEvent } from "./construction.js";

// On in the game; SWORN_ROUNDS=0 keeps the old one-post-per-person rule (the older test suites run that way).
export const roundsOn = () => process.env.SWORN_ROUNDS !== "0" && !state.legacyStaff && !state.creative;
export const MIN_STAY_TICKS = TICK_RATE * 45; // before leaving a station that still has work
export const MAX_STAY_TICKS = TICK_RATE * 120; // then another station with equal work gets a turn
export const OVERLOAD_SHARE = 0.85, IDLE_SHARE = 0.4, STREAK_DAYS = 2;

const tileAt = (x: number, y: number) => state.tiles[tileIndex(x, y)] as TileType;
const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= ROUND_RANGE_TILES;
const label = (x: number, y: number) => PROGRESSION_BUILDING_LABEL[tileAt(x, y)] ?? "post";

// A worker who can hold a round (not a free villager, levied, training or a creative dummy).
const isWorker = (c: Colonist) => !!c.person && !c.person.child && c.kind !== "villager" && isCivilianKind(c.kind) && !c.callUp && !c.training && !c.levyOf && !c.creativeDummy;
export const roundOf = (c: Colonist): RoundStop[] => c.person?.round ?? [{ x: c.postX, y: c.postY, k: c.kind, seen: 0 }];
const onRound = (c: Colonist, x: number, y: number) => !!c.person?.round?.some((s) => s.x === x && s.y === y);

// The worker whose round includes (x, y) while they are away at another of their stations.
export function coveredBy(x: number, y: number): Colonist | undefined {
  for (const c of colonists.values()) if (isWorker(c) && !(c.postX === x && c.postY === y) && onRound(c, x, y)) return c;
  return undefined;
}
export const roundWorkers = (clan: number) => [...colonists.values()].filter((c) => (c.clan ?? 0) === clan && isWorker(c) && (c.person!.round?.length ?? 0) > 1);

// A station that needs a worker joins a round with room before anyone new is taken on. Returns that worker.
export function tryJoinRound(x: number, y: number, kind: ColonistKind): Colonist | undefined {
  if (!roundsOn()) return undefined;
  const field = fieldOf(tileAt(x, y));
  if (!field) return undefined;
  const already = coveredBy(x, y);
  if (already) return already;
  const clan = clanIdAt(x, y);
  const work = workTypeOfPost(kind, x, y);
  let best: Colonist | undefined, bestD = Infinity;
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || !isWorker(c) || c.person!.pinned || c.person!.solo) continue;
    const round = roundOf(c);
    if (round.length >= ROUND_MAX || fieldOf(tileAt(c.postX, c.postY)) !== field) continue;
    if (round.some((s) => (s.x === x && s.y === y) || !near(s, { x, y }))) continue;
    if (work && workPriority(c, work) === 0) continue;
    const d = (c.postX - x) ** 2 + (c.postY - y) ** 2;
    if (d < bestD) { best = c; bestD = d; }
  }
  if (!best) return undefined;
  best.person!.round = [...roundOf(best), { x, y, k: kind, seen: 0 }];
  broadcastEvent("build", `${best.person!.name} adds the ${label(x, y)} to their round`);
  return best;
}

// Several workers per work building: the village keeps only its first place filled (a Barn: its full-time farmers).
// A worker leaving (`except`) opens a vacancy only when nobody else works or is awaited there; places the player added
// are never refilled by themselves. Other posts (soldiers, builders, the church) always open one.
export function wantsVacancy(x: number, y: number, except?: string): boolean {
  if (state.legacyStaff || !isWorkBuilding(x, y)) return true;
  const auto = tileAt(x, y) === TileType.BarnPost ? barnFarmerCap(x, y) : 1;
  let n = 0;
  for (const q of respawnQueue) if (!q.hero && q.tx === x && q.ty === y) n++;
  for (const c of colonists.values()) {
    if (c.id === except) continue;
    // A levied worker comes back to their post.
    if (isWorker(c) ? roundOf(c).some((s) => s.x === x && s.y === y) : c.callUp?.postX === x && c.callUp.postY === y && c.callUp.kind !== "villager") n++;
  }
  return n < auto;
}

export const openStation = (c: Colonist, s: RoundStop) => {
  if (wantsVacancy(s.x, s.y, c.id)) respawnQueue.push({ tx: s.x, ty: s.y, kind: s.k, ticksRemaining: 0, ...(c.clan ? { clan: c.clan } : {}) });
};

// The worker stops covering their other stations (death, leaving, release): each one needs someone again.
export function dropRound(c: Colonist, post: { postX: number; postY: number } = c) {
  const round = c.person?.round;
  if (!round) return;
  delete c.person!.round;
  for (const s of round) {
    if (s.x === post.postX && s.y === post.postY) continue;
    openStation(c, s);
  }
}

// Take one station off a round without leaving a vacancy (it was given to someone else, or demolished).
export function removeStop(c: Colonist, x: number, y: number) {
  const round = c.person?.round;
  if (!round) return;
  const rest = round.filter((s) => s.x !== x || s.y !== y);
  if (rest.length > 1) c.person!.round = rest; else delete c.person!.round;
}

// A station is demolished: it leaves every round. A worker standing at it moves to their next station and is not
// released; returns the ids that moved.
export function stationRemoved(x: number, y: number): Set<string> {
  const moved = new Set<string>();
  for (const c of [...colonists.values()]) {
    if (!c.person || !onRound(c, x, y)) continue;
    // Levied: their way home must not point at the demolished station.
    const home = c.callUp, other = c.person.round!.find((s) => s.x !== x || s.y !== y);
    if (home && home.postX === x && home.postY === y && other) Object.assign(home, { postX: other.x, postY: other.y, kind: other.k });
    const here = c.postX === x && c.postY === y;
    const next = c.person.round!.find((s) => s.x !== x || s.y !== y);
    removeStop(c, x, y);
    if (here && next && isWorker(c)) { dropStationJob(c.id); switchStation(c, next); moved.add(c.id); }
  }
  return moved;
}

// Stop covering (x, y); standing there, they move on to another of their stations. False when it was their only one.
export function giveUpStation(c: Colonist, x: number, y: number): boolean {
  const next = c.person?.round?.find((s) => s.x !== x || s.y !== y);
  if (!next) return false;
  const here = c.postX === x && c.postY === y;
  removeStop(c, x, y);
  if (here) { dropStationJob(c.id); switchStation(c, next); }
  return true;
}

// Move to another station of the round. Part-done timed work is kept on the stop and picked up on return.
export function switchStation(c: Colonist, to: RoundStop): Colonist {
  const here = c.person!.round?.find((s) => s.x === c.postX && s.y === c.postY);
  if (here) { here.left = c.chopTicksRemaining; here.seen = state.cycleTick; }
  const unit = withClan(clanById(c.clan ?? 0), () => spawnColonistForPost(to.x, to.y, to.k));
  clearKeeperWork(c.id);
  if (to.left !== undefined && to.left > 0) unit.chopTicksRemaining = to.left;
  transplantPerson(c, unit);
  unit.person!.since = state.cycleTick;
  return unit;
}

// How much a station wants a visit: 0 nothing to do, 1 ordinary work, 2 feeds another station on the round,
// 3 a "keep N" order below target, 4 a "make N" order.
export function stopScore(c: Colonist, s: RoundStop, round: readonly RoundStop[]): number {
  const work = workTypeOfPost(s.k, s.x, s.y);
  if (work && workPriority(c, work) === 0) return 0;
  const d = stationDemand(s.x, s.y, workerLevelFor(c, tileAt(s.x, s.y)));
  if (d.kind === "none") return 0;
  if (d.kind === "make") return 4;
  if (d.kind === "keep") return 3;
  if (d.outputs?.some((out) => round.some((o) => o !== s && stationDemand(o.x, o.y, workerLevelFor(c, tileAt(o.x, o.y))).missing?.includes(out)))) return 2;
  return 1;
}

// Which station to be at now. Pure choice given the scores: stay unless something else is clearly due.
export function pickStop<T extends { seen: number }>(stops: readonly T[], current: number, scores: readonly number[], stayed: number): number {
  let best = current;
  for (let i = 0; i < stops.length; i++) {
    if (i === current) continue;
    if (scores[i] > scores[best] || (best !== current && scores[i] === scores[best] && stops[i].seen < stops[best].seen)) best = i;
  }
  if (scores[current] === 0) return best;
  if (scores[best] > scores[current] && stayed >= MIN_STAY_TICKS) return best;
  if (stayed >= MAX_STAY_TICKS) {
    // A turn for the longest-neglected station that is at least as needed.
    let turn = current;
    for (let i = 0; i < stops.length; i++) if (i !== current && scores[i] >= scores[current] && (turn === current || stops[i].seen < stops[turn].seen)) turn = i;
    return turn;
  }
  return current;
}

// Once a second: move round workers on, and note how hard pressed they are.
export function updateRounds() {
  if (!roundsOn() || isNightNow()) return;
  for (const c of [...colonists.values()]) {
    if (!isWorker(c) || c.sheltering) continue;
    const p = c.person!;
    // A worker with one station is only measured, so two quiet ones can be offered as one round.
    if (!p.round) {
      if (!fieldOf(tileAt(c.postX, c.postY))) continue;
      withClan(clanById(c.clan ?? 0), () => {
        p.samples = (p.samples ?? 0) + 1;
        if (!hasStationJob(c.id) && stopScore(c, roundOf(c)[0], []) === 0) p.slack = (p.slack ?? 0) + 1;
      });
      continue;
    }
    // Stops that no longer exist are forgotten; one whose work they have switched off opens for someone else.
    const stops = p.round.filter((s) => {
      if (!fieldOf(tileAt(s.x, s.y)) || clanIdAt(s.x, s.y) !== (c.clan ?? 0)) return false;
      const work = workTypeOfPost(s.k, s.x, s.y);
      if ((s.x === c.postX && s.y === c.postY) || !work || workPriority(c, work) > 0) return true;
      openStation(c, s);
      return false;
    });
    const current = stops.findIndex((s) => s.x === c.postX && s.y === c.postY);
    if (current < 0 || stops.length < 2) {
      for (const s of stops) if (s.x !== c.postX || s.y !== c.postY) openStation(c, s);
      delete p.round;
      continue;
    }
    p.round = stops;
    withClan(clanById(c.clan ?? 0), () => {
      const scores = stops.map((s) => stopScore(c, s, stops));
      p.samples = (p.samples ?? 0) + 1;
      if (scores[current] > 0 && scores.some((v, i) => i !== current && v > 0)) p.pressed = (p.pressed ?? 0) + 1;
      if (!hasStationJob(c.id) && scores.every((v) => v === 0)) p.slack = (p.slack ?? 0) + 1;
      // Never drop a batch half made or a load half carried.
      if (hasStationJob(c.id) || c.carryAmount > 0 || c.timberLoad !== undefined) return;
      const next = pickStop(stops, current, scores, state.cycleTick - (p.since ?? 0));
      if (next !== current) switchStation(c, stops[next]);
    });
  }
}

// Once a dawn: count how many days running each round worker has been swamped or mostly idle.
export function roundsDawn() {
  for (const c of colonists.values()) {
    const p = c.person;
    if (!p) continue;
    const n = p.samples ?? 0;
    const swamped = n > 0 && (p.pressed ?? 0) / n >= OVERLOAD_SHARE;
    const idle = n > 0 && (p.slack ?? 0) / n >= IDLE_SHARE;
    p.swamped = swamped ? (p.swamped ?? 0) + 1 : 0;
    p.quiet = idle ? (p.quiet ?? 0) + 1 : 0;
    if (p.swamped === STREAK_DAYS && p.round) withClan(clanById(c.clan ?? 0), () => broadcastEvent("build", `${p.name} cannot keep up with their round. See the journal to give them help.`));
    delete p.samples; delete p.pressed; delete p.slack;
  }
}

// Give part of a round to a free villager. The newcomer takes the last stations added.
export function splitRound(c: Colonist): string {
  const round = c.person?.round;
  if (!round || round.length < 2) return "There is only one station to look after.";
  const clan = c.clan ?? 0;
  const others = round.filter((s) => s.x !== c.postX || s.y !== c.postY);
  const give = others.slice(-Math.ceil(others.length / 2));
  const unit = withClan(clanById(clan), () => {
    const v = chooseWorkerFor(clan, give[0].x, give[0].y, give[0].k);
    if (!v) return undefined;
    releaseVillagerForPost(v);
    const u = spawnColonistForPost(give[0].x, give[0].y, give[0].k);
    transplantPerson(v, u);
    startPriorityShift(v, u);
    return u;
  });
  if (!unit) return "No free villager to take them on.";
  for (const s of give) removeStop(c, s.x, s.y);
  if (give.length > 1) unit.person!.round = give;
  unit.person!.since = state.cycleTick;
  c.person!.swamped = 0;
  return "";
}

// Two quiet workers of one field become one; the second goes back to the village.
export function mergePartner(c: Colonist): Colonist | undefined {
  const field = fieldOf(tileAt(c.postX, c.postY));
  if (!field || c.person!.solo || c.person!.pinned) return undefined;
  const mine = roundOf(c);
  return [...colonists.values()].find((o) => o !== c && o.id > c.id && (o.clan ?? 0) === (c.clan ?? 0) && isWorker(o) && !o.person!.pinned && !hasStationJob(o.id)
    && (o.person!.quiet ?? 0) >= STREAK_DAYS && fieldOf(tileAt(o.postX, o.postY)) === field
    && mine.length + roundOf(o).length <= ROUND_MAX && roundOf(o).every((s) => mine.every((m) => near(m, s))));
}
export function mergeRounds(c: Colonist, other: Colonist, release: (c: Colonist) => void): string {
  const stops = [...roundOf(c), ...roundOf(other)];
  delete other.person!.round;
  withClan(clanById(c.clan ?? 0), () => release(other));
  c.person!.round = stops;
  c.person!.quiet = 0;
  return "";
}

// Station panel line: who looks after (x, y) on a round, and where they are now.
export function roundInfoLines(x: number, y: number): string[] {
  const out: string[] = [];
  for (const c of colonists.values()) {
    if (!isWorker(c) || (c.person!.round?.length ?? 0) < 2 || !onRound(c, x, y)) continue;
    const here = c.postX === x && c.postY === y;
    out.push(`${c.person!.name}'s round: ${roundStationNames(c).join(", ")}${here ? " (here now)" : ` (now at the ${label(c.postX, c.postY)})`}`);
  }
  return out;
}

const title = (c: Colonist) => { const f = fieldOf(tileAt(c.postX, c.postY)); return f ? WORK_FIELDS[f].worker : "Worker"; };
export const roundStationNames = (c: Colonist) => (c.person?.round ?? []).map((s) => label(s.x, s.y));
export const roundRoleLabel = (c: Colonist): string | undefined => (c.person?.round?.length ?? 0) > 1 ? `${title(c)} (${roundStationNames(c).join(", ")})` : undefined;

// Stations of the same field, in range, that this worker could be given by hand: open ones, or ones another worker
// covers as part of a longer round.
export function addableStops(c: Colonist, others: Colonist[] = roundWorkers(c.clan ?? 0)): RoundStop[] {
  const field = fieldOf(tileAt(c.postX, c.postY)), mine = roundOf(c);
  if (!field || mine.length >= ROUND_MAX) return [];
  const clan = c.clan ?? 0, found: RoundStop[] = [];
  const offer = (x: number, y: number, k: ColonistKind) => {
    const work = workTypeOfPost(k, x, y);
    if (fieldOf(tileAt(x, y)) !== field || (work && workPriority(c, work) === 0)) return;
    if (mine.some((s) => (s.x === x && s.y === y) || !near(s, { x, y })) || found.some((s) => s.x === x && s.y === y)) return;
    found.push({ x, y, k, seen: 0 });
  };
  for (const q of respawnQueue) if (!q.hero && (q.clan ?? clanIdAt(q.tx, q.ty)) === clan) offer(q.tx, q.ty, q.kind);
  for (const o of others) if (o !== c) for (const s of o.person!.round!) offer(s.x, s.y, s.k);
  return found;
}
// Never take a station from someone half way through a batch or carrying a load from it.
const busyAt = (c: Colonist, x: number, y: number) => c.postX === x && c.postY === y && (hasStationJob(c.id) || c.carryAmount > 0 || c.timberLoad !== undefined);
export function addStop(c: Colonist, x: number, y: number): string {
  const stop = addableStops(c).find((s) => s.x === x && s.y === y);
  if (!stop) return "They cannot take that station on.";
  if (roundWorkers(c.clan ?? 0).some((o) => o !== c && busyAt(o, x, y))) return "Someone is in the middle of work there. Try again shortly.";
  for (const o of roundWorkers(c.clan ?? 0)) if (o !== c && onRound(o, x, y)) giveUpStation(o, x, y);
  const open = respawnQueue.findIndex((q) => !q.hero && q.tx === x && q.ty === y && q.kind === stop.k);
  if (open >= 0) respawnQueue.splice(open, 1);
  c.person!.round = [...roundOf(c), stop];
  delete c.person!.solo;
  return "";
}
// Take one station off a round by hand: it opens for someone else, and this worker is not put straight back on it.
export function dropStop(c: Colonist, x: number, y: number): string {
  const stop = roundOf(c).find((s) => s.x === x && s.y === y);
  if (busyAt(c, x, y)) return "They are in the middle of work there. Try again shortly.";
  if (!stop || !giveUpStation(c, x, y)) return "That is their only station.";
  const worker = colonists.get(c.id)!;
  worker.person!.solo = true;
  openStation(worker, stop);
  return "";
}

// A building panel's Unassign: someone covering several stations leaves only that one; otherwise their only post.
export function handleUnassignAt(player: Player, m: { id?: unknown; tx?: unknown; ty?: unknown }) {
  const c = typeof m.id === "string" ? colonists.get(m.id) : undefined;
  if (c?.person && (c.clan ?? 0) === (player.clan ?? 0) && typeof m.tx === "number" && typeof m.ty === "number" && (c.person.round?.length ?? 0) > 1 && c.person.round!.some((s) => s.x === m.tx && s.y === m.ty)) {
    const why = dropStop(c, m.tx, m.ty);
    if (why) sendEvent(player, "build", why);
    sendWorkTab(player);
    return;
  }
  handleUnassignWorker(player, m);
}

export function roundJournalEntries(p: Player): JournalEntry[] {
  if (!roundsOn()) return [];
  const clan = p.clan ?? 0, out: JournalEntry[] = [], others = roundWorkers(clan);
  for (const c of colonists.values()) {
    if ((c.clan ?? 0) !== clan || !isWorker(c)) continue;
    const swamped = (c.person!.swamped ?? 0) >= STREAK_DAYS;
    const partner = (c.person!.quiet ?? 0) >= STREAK_DAYS ? mergePartner(c) : undefined;
    const round = (c.person!.round?.length ?? 0) > 1;
    const addable = addableStops(c, others);
    // A single-station worker is listed only while a station nearby has nobody.
    const vacant = addable.some((s) => respawnQueue.some((q) => q.tx === s.x && q.ty === s.y));
    if (!round && !partner && !vacant) continue;
    const choices: NonNullable<JournalEntry["choices"]> = [];
    if (round && swamped) choices.push({ id: `rounds:split:${c.id}`, label: "Give them a helper" });
    if (partner) choices.push({ id: `rounds:merge:${c.id}`, label: `Let them take over ${partner.person!.name}'s work` });
    for (const s of addable.slice(0, 4)) choices.push({ id: `rounds:add:${c.id}:${s.x}:${s.y}`, label: `Add the ${label(s.x, s.y)} (${s.x}, ${s.y}) to their round` });
    for (const s of c.person!.round ?? []) choices.push({ id: `rounds:drop:${c.id}:${s.x}:${s.y}`, label: `Take the ${label(s.x, s.y)} off their round` });
    if (round) choices.push({ id: `rounds:solo:${c.id}`, label: `Keep them to the ${label(c.postX, c.postY)} only` });
    out.push({
      id: `rounds:${c.id}`, title: `${c.person!.name}, ${title(c).toLowerCase()}`, status: "active",
      text: round ? `Covers the ${roundStationNames(c).join(", ")}.` : partner ? `Has little to do at the ${label(c.postX, c.postY)}.` : `Works the ${label(c.postX, c.postY)}.`,
      objective: swamped ? "They cannot keep up: give them a helper." : partner ? "There is not enough work for two." : "Nothing needed.",
      reward: "Every station looked after.", choices,
    });
  }
  return out;
}

// Journal "act" ids "rounds:split|merge|solo:<colonistId>". Returns false when not ours.
export function roundJournalAction(p: Player, id: string, release: (c: Colonist) => void): boolean {
  const m = /^rounds:(split|merge|solo|add|drop):([^:]+)(?::(\d+):(\d+))?$/.exec(id);
  if (!m) return false;
  if (!roundsOn()) return true;
  const c = colonists.get(m[2]);
  if (!c || (c.clan ?? 0) !== (p.clan ?? 0) || !isWorker(c)) return true;
  let why = "";
  if (m[1] === "split") why = splitRound(c);
  else if (m[1] === "merge") { const other = mergePartner(c); why = other ? mergeRounds(c, other, release) : "That is no longer possible."; }
  else if (m[1] === "add") why = addStop(c, Number(m[3]), Number(m[4]));
  else if (m[1] === "drop") why = dropStop(c, Number(m[3]), Number(m[4]));
  else { dropRound(c); c.person!.solo = true; }
  if (why) sendEvent(p, "build", why);
  return true;
}
