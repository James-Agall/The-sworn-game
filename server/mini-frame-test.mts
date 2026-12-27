// Q7b.1: the mini game frame. A test game (press on each beat) from Start to reward in a seeded run; the +50% cap, the
// daily falloff, the grades, the pause (alone: the world waits; in co-op it runs), the raid warning and forged logs.
import assert from "node:assert/strict";
import { MINI_GAMES, MiniRound, botRound, miniBonus, miniGrade, replayMini, type MiniGame } from "@colony/shared/minigames";
import { makeRhythm, pressRhythm, rhythmCue, rhythmScore, stepRhythm, type Rhythm } from "@colony/shared/minigames/parts";
import { TileType } from "@colony/shared/protocol";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { itemCount } from "./src/items.js";
import { checkMiniSessions, handleMiniGame, miniSession } from "./src/minigames/index.js";
import { batchReward } from "./src/minigames/reward.js";
import { MINI_REWARDS } from "./src/minigames/rewards.js";
import { raidWarnings } from "./src/raids.js";
import { players, state } from "./src/state.js";
import { miniSave } from "./src/minigames/save.js";
import { BX, BY, bench, finishTest, hand, lastOf, now, ok, playRound, restock, sent } from "./mini-lab.mts";

const game: MiniGame<Rhythm> = {
  id: "test", item: "Q7b.1", label: "Test", tiles: [TileType.CharcoalBurner], skill: "charcoal", seconds: 60, help: [], pays: "yield",
  init: (rng, cfg) => makeRhythm(rng, 20, 1.2, 0.2 * cfg.ease),
  step: stepRhythm,
  input: (s, i) => { if (i.e === "down" && i.k === "a") pressRhythm(s); },
  done: (s) => s.beats.every((b) => b.hit !== undefined),
  score: (s) => 100 * rhythmScore(s),
  bot: (s, _t, io) => (io.held.has("a") ? [["up", "a"]] : rhythmCue(s) !== undefined ? [["down", "a"]] : []),
};
MINI_GAMES.test = game;
MINI_REWARDS.test = batchReward();

// Seeds and replays.
const cfg = { seed: 5, ease: 1 }, a = botRound(game, cfg), b = replayMini(game, cfg, a.log, a.t);
ok(a.score() >= 90 && a.score() === b.score() && a.t === b.t, `the replay of a log gives the same score (${a.score()})`);
assert.notDeepEqual(new MiniRound(game, { seed: 6, ease: 1 }).s.beats, new MiniRound(game, cfg).s.beats);
ok(miniBonus(100, 1) === 0.5 && miniBonus(1000, 1) === 0.5 && miniBonus(100, 0.5) === 0.25 && miniBonus(0, 1) === 0, "the bonus stops at +50%");
ok(miniGrade(20) === 1 && miniGrade(60) === 2 && miniGrade(95) === 3, "scores map to Poor, Good and Fine");

// From Start to reward, at the charcoal burner's own bench.
let p = bench(TileType.CharcoalBurner);
restock("charcoal");
handleMiniGame(p, { op: "open", tx: BX, ty: BY });
const offer = lastOf("offer").offers.find((o: any) => o.game === "test");
ok(offer.recipes.some((r: any) => r.id === "charcoal" && !r.why) && offer.falloff === 1, "the bench offers the game and what to make");
const wood = state.stock.wood;
handleMiniGame(p, { op: "start", game: "test", tx: BX, ty: BY, recipe: "charcoal" }, now());
ok(state.isPaused && lastOf("round").paused, "alone: the world waits during a round");
handleMiniGame(p, { op: "cancel" });
ok(!state.isPaused && state.stock.wood === wood && !miniSession(p), "leaving the round costs nothing and the world goes on");
ok(Object.values(miniSave().rounds)[0] === 1, "but it counts as one of the day's");
miniSave().rounds = {};
const made: number[] = [];
for (let i = 0; i < 6; i++) {
  const before = itemCount("charcoal");
  const r = playRound(p, "test", { recipe: "charcoal" });
  made.push(itemCount("charcoal") - before);
  assert(r.score >= 85, `a good round (${r.score})`);
  restock("charcoal");
}
const base = made[5];
ok(base > 0 && base % 3 === 0 && state.stock.wood < wood, `a round pays through the building's own output (${base} charcoal, wood used)`);
ok(made.slice(0, 3).every((n) => n === made[0]) && made[0] > base && made[0] <= base * 1.5, `good play adds up to +50% (${made[0]} against ${base})`);
ok(made[3] < made[0] && made[4] <= made[3] && made[3] > base && made[5] === base, `the bonus falls off in the day (${made.join(", ")})`);
state.cycleTick += GAME_DAY_TICKS;
restock("charcoal");
const before = itemCount("charcoal");
playRound(p, "test", { recipe: "charcoal" });
ok(itemCount("charcoal") - before === made[0], "and is back the next day");
ok(!state.isPaused, "the world goes on after the round");

// Forged rounds.
p = bench(TileType.CharcoalBurner);
restock("charcoal");
const forge = (m: object, wait: number) => {
  sent.length = 0;
  handleMiniGame(p, { op: "start", game: "test", tx: BX, ty: BY, recipe: "charcoal" }, 0);
  handleMiniGame(p, { op: "finish", ...m }, wait);
  return lastOf("refused") && !lastOf("result") && itemCount("charcoal") === 0;
};
const real = botRound(game, cfg);
ok(forge({ end: real.t, log: real.log }, 1000), "a minute's round handed in after a second is refused");
ok(forge({ end: 10, log: [{ t: 5, e: "down", k: "zz", x: 0, y: 0 }] }, 60000) && forge({ end: 10, log: "x" }, 60000), "so is a log that isn't one");
sent.length = 0;
handleMiniGame(p, { op: "start", game: "test", tx: BX, ty: BY, recipe: "charcoal" }, 0);
handleMiniGame(p, { op: "finish", end: real.t, log: real.log, score: 100 }, 60000);
ok(lastOf("result").score < 60, `another round's log scores as badly as it fits (${lastOf("result").score}); a sent score counts for nothing`);
handleMiniGame(p, { op: "start", game: "test", tx: BX + 5, ty: BY, recipe: "charcoal" }, 0);
ok(!miniSession(p), "no round at a building that isn't there");

// Co-op: the world runs on; a raid warning ends the round.
p = bench(TileType.CharcoalBurner);
restock("charcoal");
hand("friend");
handleMiniGame(p, { op: "start", game: "test", tx: BX, ty: BY, recipe: "charcoal" }, 0);
ok(!state.isPaused && !lastOf("round").paused, "in co-op the world runs on");
checkMiniSessions();
assert(!lastOf("stop"));
raidWarnings.set("r1", { clan: 0, startTick: state.cycleTick, lastSent: 0 } as any);
checkMiniSessions();
checkMiniSessions();
ok(sent.filter((m) => m.op === "stop").length === 1 && lastOf("stop").pay, "a raid warning calls the player out, once, paid for what was done");
raidWarnings.clear();
handleMiniGame(p, { op: "cancel" });
players.delete("friend");
handleMiniGame(p, { op: "start", game: "test", tx: BX, ty: BY, recipe: "charcoal" }, 0);
assert(state.isPaused);
hand("friend");
checkMiniSessions();
ok(!state.isPaused, "a friend who joins starts the world again");
finishTest();
