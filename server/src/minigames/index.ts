// Phase 7b mini games (Q7b.1), server side: offers the games at a building, starts a round with a seed, replays the
// player's input log to get the score and pays. A round pauses the world while its player is alone in it; in co-op the
// world runs on and a raid warning ends the round.
import { MINI_FALLOFF, MINI_GAMES, MINI_HZ, cleanMiniLog, miniBonus, miniFalloff, miniGrade, miniRng, replayMini, type MiniCfg } from "@colony/shared/minigames";
import { TILE_SIZE, TileType, type Difficulty, type MiniOffer } from "@colony/shared/protocol";
import { HERO_SKILL_LABEL } from "@colony/shared/herolife";
import { clanById, clanIdAt, forEachClan, withClan } from "../clans.js";
import { gameDay } from "../today.js";
import { raidWarnings } from "../raids.js";
import { activeShopTalk, lifeOf, skillLevel, stopHeroBusy } from "../herolife.js";
import { players, state } from "../state.js";
import { miniGamesOn, modBuildingAt } from "../modBuildings.js";
import { inBounds, ownerAt, tileIndex } from "../tiles.js";
import { ownTavern } from "../taverns.js";
import { sendTo } from "../net.js";
import type { Player } from "../types.js";
import type { MiniCtx } from "./reward.js";
import { MINI_REWARDS } from "./rewards.js";
import { miniSave } from "./save.js";
import { pause, resetMiniSessions, sessions } from "./sessions.js";
import { CONTEST_REWARD, PLACES, gamesHere } from "./places.js";
import { contestGameAt } from "../festivals.js";

const REACH_TILES = 3.6, HALL_REACH_TILES = 8;
// How far a client's clock may run ahead of ours (steps).
const CLOCK_SLACK = MINI_HZ * 2;
const DIFFICULTY_EASE: Record<Difficulty, number> = { easy: 1.3, normal: 1, hard: 0.8 };
const SKILL_EASE = 0.15;
const WHOLE_SHARE = 0.4, TOO_SHORT = 0.1;
let lastDay = -1;

const rewardOf = (c: MiniCtx) => (c.contest ? CONTEST_REWARD : MINI_REWARDS[c.game.id]);
// The day's rounds are counted by building; haggling by keeper, and laying catapults in the field all together.
const roundKey = (c: MiniCtx) => (c.game.id === "haggling" ? `haggling:${activeShopTalk(c.p)?.name ?? ""}` : c.field ? `${c.game.id}:field` : `${c.contest ? "contest" : c.game.id}:${c.tx},${c.ty}`);
export function miniEase(p: Player, c: MiniCtx): number {
  return DIFFICULTY_EASE[state.difficulty] * (1 + SKILL_EASE * (skillLevel(lifeOf(p), c.game.skill) - 1));
}
function contextAt(p: Player, id: unknown, tx: unknown, ty: unknown): MiniCtx | string {
  const game = typeof id === "string" && Object.hasOwn(MINI_GAMES, id) ? MINI_GAMES[id] : undefined;
  if (!game || !Number.isInteger(tx) || !Number.isInteger(ty) || !inBounds(tx as number, ty as number)) return "No such work here";
  const x = tx as number, y = ty as number, tile = state.tiles[tileIndex(x, y)] as TileType;
  if (contestGameAt(p, x, y) === game.id) return !p.interior && Math.hypot((x + 0.5) * TILE_SIZE - p.x, (y + 0.5) * TILE_SIZE - p.y) <= HALL_REACH_TILES * TILE_SIZE ? { p, game, tx: x, ty: y, tile, contest: true } : "Come to the hall to take your part";
  if (PLACES[game.id]?.(p, x, y)) return { p, game, tx: x, ty: y, tile, field: true };
  if (modBuildingAt(x, y)) return "No such work here";
  // A tavern bought in a town stands on that town's ground, and is yours all the same.
  if (!game.tiles.includes(tile) || (ownerAt(tileIndex(x, y)) ? !ownTavern(x, y) : clanIdAt(x, y) !== (p.clan ?? 0))) return "That is not your building";
  const near = p.interior ? p.interior.tx === x && p.interior.ty === y : Math.hypot((x + 0.5) * TILE_SIZE - p.x, (y + 0.5) * TILE_SIZE - p.y) <= REACH_TILES * TILE_SIZE;
  if (!near) return "Walk closer first";
  return { p, game, tx: x, ty: y, tile };
}
function offerOf(c: MiniCtx): MiniOffer {
  const r = rewardOf(c), played = miniSave().rounds[roundKey(c)] ?? 0;
  const recipes = r?.recipes?.(c);
  return {
    game: c.game.id, tx: c.tx, ty: c.ty, why: r ? r.why?.(c) ?? "" : "Nothing to do here yet",
    ...(recipes ? { recipes } : {}), falloff: miniFalloff(played), left: Math.max(0, MINI_FALLOFF.length - played),
    skill: `${HERO_SKILL_LABEL[c.game.skill]} level ${skillLevel(lifeOf(c.p), c.game.skill)}`,
  };
}
export const miniSession = (p: Player) => sessions.get(p.id);

export function handleMiniGame(p: Player, m: Record<string, unknown>, now = Date.now()) {
  const say = (why: string) => sendTo(p, { type: "miniGame", op: "refused", why });
  if (m.op === "cancel") return dropRound(p);
  if (m.op === "finish") return finish(p, m, now);
  if (p.dead || p.downed) return say("Not now");
  if (m.op === "open") {
    if (!Number.isInteger(m.tx) || !Number.isInteger(m.ty) || !inBounds(m.tx as number, m.ty as number)) return;
    const ids = new Set([...gamesHere(p, m.tx as number, m.ty as number), ...miniGamesOn(m.tx as number, m.ty as number).map((g) => g.id)]);
    const cs = [...ids].map((id) => contextAt(p, id, m.tx, m.ty));
    const ok = cs.filter((c): c is MiniCtx => typeof c !== "string");
    if (!ok.length) return say(cs.length ? (cs[0] as string) : "No such work here");
    return sendTo(p, { type: "miniGame", op: "offer", offers: ok.map(offerOf) });
  }
  if (m.op !== "start") return;
  const c = contextAt(p, m.game, m.tx, m.ty);
  if (typeof c === "string") return say(c);
  const offer = offerOf(c);
  if (offer.why) return say(offer.why);
  if (offer.recipes) {
    const r = offer.recipes.find((q) => q.id === m.recipe);
    if (!r || r.why) return say(r?.why || "Pick what to make first");
    c.recipe = r.id;
  }
  dropRound(p);
  const seed = Math.floor(Math.random() * 0x7fffffff);
  c.data = rewardOf(c).data?.(c, miniRng(seed ^ 0x2f6b));
  const cfg: MiniCfg = { seed, ease: Math.round(miniEase(p, c) * 100) / 100, ...(c.data !== undefined ? { data: c.data } : {}) };
  // Both sides must start from the same numbers: the server keeps what the wire carries.
  const wire = JSON.parse(JSON.stringify(cfg)) as MiniCfg;
  stopHeroBusy(p, c.game.id === "haggling");
  p.input = { dx: 0, dy: 0 };
  // Counted when it starts: walking out of a bad round is no way to get it back.
  const rounds = miniSave().rounds, key = roundKey(c), falloff = miniFalloff(rounds[key] ?? 0);
  rounds[key] = (rounds[key] ?? 0) + 1;
  sessions.set(p.id, { ctx: c, cfg: wire, startedAt: now, tick: state.cycleTick, falloff });
  if (players.size === 1 && !state.isPaused) {
    state.isPaused = true;
    state.pausedBy = p.id;
    pause.by = p.id;
  }
  sendTo(p, { type: "miniGame", op: "round", game: c.game.id, cfg: wire, paused: pause.by === p.id });
}

function finish(p: Player, m: Record<string, unknown>, now: number) {
  const s = sessions.get(p.id);
  const refuse = (why: string, forfeit = false) => { if (forfeit && s) rewardOf(s.ctx)?.forfeit?.(s.ctx); sendTo(p, { type: "miniGame", op: "refused", why }); };
  if (!s) return refuse("That round is over");
  endSession(p);
  const log = cleanMiniLog(m.log), end = m.end;
  if (!log || !Number.isInteger(end) || (end as number) < 0) return refuse("The round could not be read", true);
  // Nobody plays faster than the clock.
  if ((end as number) > ((now - s.startedAt) / 1000) * MINI_HZ * 1.05 + CLOCK_SLACK) return refuse("The round could not be read", true);
  const c = s.ctx, at = contextAt(p, c.game.id, c.tx, c.ty);
  if (typeof at !== "string" && c.contest && !at.contest) return refuse("The contest is over");
  if (p.dead || p.downed || typeof at === "string") return refuse(typeof at === "string" ? at : "Not now");
  const round = replayMini(c.game, s.cfg, log, end as number), score = round.score(), falloff = s.falloff;
  // Goods come out by the time put in; work done well is done, however soon.
  const share = round.over && score >= 50 ? 1 : Math.min(1, round.t / (c.game.seconds * MINI_HZ * WHOLE_SHARE));
  if (share < TOO_SHORT && !round.over && !c.contest && !rewardOf(c).forfeit) return refuse("You had hardly begun: nothing was made");
  const grade = miniGrade(score), bonus = miniBonus(score, falloff);
  c.contest = at.contest;
  const text = rewardOf(c).pay(c, { score, grade, bonus, falloff, share, round });
  sendTo(p, { type: "miniGame", op: "result", score, grade, text });
}

// Left before the end: what was at stake is lost.
function dropRound(p: Player) {
  const s = sessions.get(p.id);
  endSession(p);
  if (s) rewardOf(s.ctx)?.forfeit?.(s.ctx);
}
// The round is over or dropped: the world goes on if it stood still for it.
export function endSession(p: Player) {
  sessions.delete(p.id);
  if (pause.by !== p.id) return;
  pause.by = null;
  if (state.pausedBy === p.id) state.isPaused = false;
}
// Once a tick: somebody joined, so the world may not stand still any longer; a player who fell or left loses the round.
export function checkMiniSessions() {
  // The day turns for what the games left behind (wheels on the rack, lasting effects), played today or not.
  if (gameDay() !== lastDay) {
    lastDay = gameDay();
    forEachClan(() => { if (state.progress.minigames) miniSave(); });
  }
  if (pause.by && (players.size > 1 || !players.has(pause.by))) {
    const who = pause.by;
    pause.by = null;
    if (state.pausedBy === who) state.isPaused = false;
  }
  for (const [id, s] of sessions) {
    if (!players.has(id)) { sessions.delete(id); const cl = clanById(s.ctx.p.clan ?? 0); if (cl) withClan(cl, () => rewardOf(s.ctx)?.forfeit?.(s.ctx)); }
    else if (s.ctx.p.dead || s.ctx.p.downed) { sendTo(s.ctx.p, { type: "miniGame", op: "stop", why: "You are hurt" }); endSession(s.ctx.p); }
    // A raid is coming: its clan's players leave their rounds, and are paid for what they did.
    else if (!s.told && [...raidWarnings.values()].some((r) => r.clan === (s.ctx.p.clan ?? 0) && r.startTick >= s.tick)) {
      s.told = true;
      sendTo(s.ctx.p, { type: "miniGame", op: "stop", why: "Raid! You drop your work", pay: true });
    }
  }
}
export { resetMiniSessions };
