// newcomers.ts: F11 (FIXES-2026-12-28.md). People looking for a home come to the edge of a town in its first days: a
// wanderer by day 2, then one every day or two while the town is small, and refugees after a raid on a town nearby. They
// wait there for the hero, who talks to them, hears who they are (shared/src/npcStats.ts) and takes them in or sends them
// on. Nobody looks after them: after WAIT_DAYS they move on by themselves.
// Each is a passive mob with a `visitor` (visitors.ts: walks by itself, saved, nobody's enemy) that has a `newcomer`.
import { TILE_SIZE, TICK_RATE } from "@colony/shared/protocol";
import { personStatsView, statEffectLines } from "@colony/shared/npcStats";
import { GAME_DAY_TICKS } from "./constants.js";
import { buildingHp, colonists, foundingDay, mobs, raidGroups, state } from "./state.js";
import { inBounds, isNightNow } from "./tiles.js";
import { findAdjacentWalkable, findPath, isWalkableTile } from "./pathfinding.js";
import { clanById, clanIdAt, clanTownCenters, forEachClan, withClan } from "./clans.js";
import { newPerson, settlementStats, spawnVillager } from "./colonists.js";
import { roomForNewcomer } from "./people.js";
import { spawnMobAt } from "./creative.js";
import { despawnMob } from "./tactics.js";
import { gameDay } from "./today.js";
import { broadcastEvent } from "./net.js";
import { crierAnnounce } from "./crier.js";
import { walkOn } from "./visitors.js";
import { RANK_NEWCOMERS } from "@colony/shared/ranks";
import { ranksOn } from "./rankHooks.js";
import { newcomerHooks, type NewcomerPage } from "./newcomerHooks.js";
import type { Colonist, Mob, Person, SiteState, TileCoord } from "./types.js";

// Easy to tune. FIRST_DAY: days after the founding (1 = day 2). SMALL_TOWN: while there are fewer people than this, one
// comes every GAP_SMALL days (the first two on following days), after that every GAP_TOWN days.
export const NEWCOMERS = { FIRST_DAY: 1, GAP_SMALL: [1, 2], GAP_TOWN: [3, 5], SMALL_TOWN: 20, PAIR_CHANCE: 0.3, WAIT_DAYS: 2, MOST_WAITING: 4, REFUGEES: [2, 3], REFUGEE_TILES: 260, WALK_TILES: 30 };
export const newcomersOn = () => process.env.SWORN_NEWCOMERS !== "0";

const between = ([lo, hi]: number[]) => lo + Math.floor(Math.random() * (hi - lo + 1));
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const WANDERER = [
  "My lord's fields failed and he let us all go.", "I followed the harvest until there was none to follow.", "I heard there was smoke from new chimneys here.",
  "I left a town where every trade was taken.", "I have slept under hedges since the thaw.",
];
const refugeeStory = (town: string) => pick([`Raiders came to ${town} by night. I got out with what I stand in.`, `${town} was sacked. There is nothing left there to go back to.`, `They burned my house in ${town}.`]);

export const waitingNewcomers = (clan: number): Mob[] => [...mobs.values()].filter((m) => m.hp > 0 && m.visitor?.newcomer && m.visitor.clan === clan && m.visitor.leg !== "out");

// Where they wait and where they come from, in direction `a` from the clan's first town: past its last building there,
// and WALK_TILES further out. Null when no way leads there.
function wayIn(clan: number, a: number): { edge: TileCoord; from: TileCoord } | null {
  const tc = clanTownCenters()[0], dx = Math.cos(a), dy = Math.sin(a);
  let far = 6;
  for (const k of buildingHp.keys()) {
    const [x, y] = k.split(",").map(Number), ox = x - tc.x, oy = y - tc.y, along = ox * dx + oy * dy;
    if (along > far && along < 45 && Math.abs(ox * dy - oy * dx) < 6 && clanIdAt(x, y) === clan) far = along;
  }
  const at = (r: number): TileCoord | null => {
    const x = Math.round(tc.x + dx * r), y = Math.round(tc.y + dy * r);
    return !inBounds(x, y) ? null : isWalkableTile(x, y) ? { x, y } : findAdjacentWalkable(x, y);
  };
  const edge = at(far + 4), from = at(far + 4 + NEWCOMERS.WALK_TILES) ?? at(far + 4 + NEWCOMERS.WALK_TILES / 2), door = findAdjacentWalkable(tc.x, tc.y);
  if (!edge || !from || !door) return null;
  const walk = findPath(from, edge), home = walk && findPath(edge, door);
  return walk && home && walk.length < NEWCOMERS.WALK_TILES * 2 && home.length < 90 ? { edge, from } : null;
}
const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];

// `n` people set out for the active clan's town; those who came (none: no way in, or enough are waiting).
export function sendNewcomers(n: number, fled?: string): Mob[] {
  const clan = state.clan.id, tc = clanTownCenters()[0];
  n = Math.min(n, NEWCOMERS.MOST_WAITING - waitingNewcomers(clan).length);
  if (!tc || n <= 0) return [];
  const start = Math.floor(Math.random() * 8);
  for (let k = 0; k < 8; k++) {
    const dir = (start + k) % 8, way = wayIn(clan, (dir * Math.PI) / 4);
    if (!way) continue;
    const out: Mob[] = [], px = (t: number) => (t + 0.5) * TILE_SIZE;
    for (let i = 0; i < n; i++) {
      const m = spawnMobAt("townFarmer", way.from.x, way.from.y);
      if (!m) break;
      const taken = new Set(waitingNewcomers(clan).map((o) => o.visitor!.newcomer!.person.name));
      let person = newPerson("immigrant");
      for (let t = 0; t < 8 && taken.has(person.name); t++) person = newPerson("immigrant");
      m.passive = true;
      m.creativeNeutral = { dummy: true, awake: false };
      const spot = [way.edge, { x: way.edge.x + 1, y: way.edge.y }, { x: way.edge.x, y: way.edge.y + 1 }, { x: way.edge.x - 1, y: way.edge.y }].filter((t) => isWalkableTile(t.x, t.y))[i] ?? way.edge;
      m.visitor = {
        clan, from: "", fromName: fled ?? "", trader: false, budget: 0, spent: 0, stores: [], leg: "in", untilTick: 0, wantsRoom: false, bornTick: state.cycleTick,
        goalX: px(spot.x), goalY: px(spot.y), exitX: px(way.from.x), exitY: px(way.from.y),
        newcomer: { person, story: fled ? refugeeStory(fled) : pick(WANDERER), ...(fled ? { fled } : {}) },
      };
      out.push(m);
    }
    if (!out.length) return out;
    const names = out.map((m) => m.visitor!.newcomer!.person.name).join(" and "), one = out.length === 1;
    broadcastEvent("build", `${names} ${one ? "comes" : "come"} to the edge of town, on the ${COMPASS[dir]} side${fled ? `, fleeing the raid on ${fled}` : ""}, looking for a home. Talk to ${one ? "them" : "each"} (E)`);
    return out;
  }
  return [];
}

// Once a second (sim.ts), in the morning: is somebody due?
export function updateNewcomers() {
  if (!newcomersOn() || state.creative || state.cycleTick % TICK_RATE !== 0 || isNightNow() || raidGroups.size > 0) return;
  if ((state.cycleTick % GAME_DAY_TICKS) / GAME_DAY_TICKS < 0.08) return;
  const day = gameDay();
  forEachClan((clan) => {
    if (!clanTownCenters().length) return;
    const st = (state.progress.newcomers ??= { next: Math.max(day, foundingDay() + NEWCOMERS.FIRST_DAY), came: 0 });
    if (day < st.next) return;
    // F24: more of them the higher the town's rank.
    const byRank = ranksOn() ? RANK_NEWCOMERS[state.progress.rank ?? 0] : { gap: 1, pair: NEWCOMERS.PAIR_CHANCE };
    const people = [...colonists.values()].filter((c) => (c.clan ?? 0) === clan.id && c.person).length;
    const came = sendNewcomers(Math.random() < byRank.pair ? 2 : 1).length;
    if (came) st.came++;
    st.next = day + (!came || st.came < 2 ? 1 : Math.max(1, Math.floor(between(people < NEWCOMERS.SMALL_TOWN ? NEWCOMERS.GAP_SMALL : NEWCOMERS.GAP_TOWN) * byRank.gap)));
  });
}

// strife.ts: raiders sacked a town: people flee it to the clans near enough.
export function refugeesFrom(s: Pick<SiteState, "keepX" | "keepY" | "name">) {
  if (!newcomersOn() || state.creative) return;
  forEachClan(() => {
    const tc = clanTownCenters()[0];
    if (tc && Math.hypot(tc.x - s.keepX, tc.y - s.keepY) <= NEWCOMERS.REFUGEE_TILES) sendNewcomers(between(NEWCOMERS.REFUGEES), s.name);
  });
}

function turnAway(m: Mob) {
  const v = m.visitor!;
  Object.assign(v, { leg: "out", goalX: v.exitX, goalY: v.exitY, bornTick: state.cycleTick, blockedSince: undefined });
  m.path = [];
  m.repathCooldown = 0;
}
// sim.ts: instead of updateMob.
export function updateNewcomer(m: Mob, dt: number) {
  const v = m.visitor!, now = state.cycleTick;
  if (m.hp <= 0 || (v.leg === "out" && now - v.bornTick > GAME_DAY_TICKS)) return despawnMob(m);
  if (v.leg === "browse") {
    if (now < v.untilTick) return;
    withClan(clanById(v.clan), () => broadcastEvent("build", `${v.newcomer!.person.name} waited long enough at the edge of town and moves on`));
    return turnAway(m);
  }
  const wait = () => Object.assign(v, { leg: "browse", untilTick: now + NEWCOMERS.WAIT_DAYS * GAME_DAY_TICKS });
  if (Math.hypot(v.goalX - m.x, v.goalY - m.y) <= TILE_SIZE * 0.9) {
    m.path = [];
    return v.leg === "in" ? void wait() : despawnMob(m);
  }
  walkOn(m, dt, () => { if (v.leg === "in") wait(); });
}

// ---- the talk (herolife.ts) ----
export function newcomerPage(m: Mob): NewcomerPage {
  const v = m.visitor!, { person, story } = v.newcomer!;
  if (v.leg === "out") return { text: `"I will try my luck elsewhere, then."`, choices: [] };
  const bed = withClan(clanById(v.clan), () => !!roomForNewcomer());
  return {
    text: `"I am ${person.name}. ${story} Will you have me?"\n\n${whoTheyAre(person)}`,
    choices: [
      { label: bed ? "Come in. You are one of us now." : "Come in. (No bed is free: build a house soon.)", action: "newcomer", arg: "take" },
      { label: "There is no place for you here.", action: "newcomer", arg: "away" },
    ],
  };
}
function whoTheyAre(p: Person): string {
  if (!p.stats) return "";
  const s = personStatsView(p.stats), lines = [`Strength ${s.str}, Intelligence ${s.int}, Spirit ${s.spi} (5 is ordinary).`];
  if (s.traits.length) lines.push(`Traits: ${s.traits.map((t) => t.label).join(", ")}.`);
  if (s.passion) lines.push(`Loves the work of: ${s.passion}.`);
  return [...lines, ...statEffectLines(p.stats)].join("\n");
}
export function answerNewcomer(m: Mob, take: boolean): Colonist | null {
  const v = m.visitor!, person = v.newcomer!.person;
  if (v.leg === "out" || !mobs.has(m.id)) return null;
  return withClan(clanById(v.clan), () => {
    if (!take) {
      broadcastEvent("build", `${person.name} is turned away and leaves`);
      turnAway(m);
      return null;
    }
    const near = settlementStats().map((s) => s.tc).sort((a, b) => Math.hypot(a.x * TILE_SIZE - m.x, a.y * TILE_SIZE - m.y) - Math.hypot(b.x * TILE_SIZE - m.x, b.y * TILE_SIZE - m.y))[0];
    if (!near) return null;
    const c = spawnVillager(near, person);
    c.x = m.x;
    c.y = m.y;
    despawnMob(m);
    const text = `${person.name} joins your town`;
    broadcastEvent("build", text);
    crierAnnounce(state.clan.id, "arrival", text, { subject: person.name, key: `arrival:${c.id}` });
    return c;
  });
}
Object.assign(newcomerHooks, { waiting: waitingNewcomers, page: newcomerPage, answer: answerNewcomer, sacked: refugeesFrom });
