// Q7b.36: each contest is decided by the hero's own play when they took part, by stats and luck when they did not.
import { TileType } from "@colony/shared/protocol";
import { CONTEST_GAME, FESTIVAL_KINDS, isContestKind, type ContestKind } from "@colony/shared/festivals";
import { MINI_GAMES } from "@colony/shared/minigames";
import { callFestival, festivalHallInfo, festivals, restoreFestivals, resolveContest, setFestivalRoll, festivalsForSave, updateFestivals } from "./src/festivals.js";
import { handleMiniGame } from "./src/minigames/index.js";
import { colonists, state } from "./src/state.js";
import { BX, BY, W, bench, finishTest, lastOf, now, ok, playRound, skillShows } from "./mini-lab.mts";

skillShows("strength");
const kinds = FESTIVAL_KINDS.filter(isContestKind) as ContestKind[];
ok(kinds.length === 6 && kinds.every((k) => MINI_GAMES[CONTEST_GAME[k]]), `six contests, each with its game: ${kinds.join(", ")}`);
const held = (kind: ContestKind) => {
  const p = bench(TileType.TownCenter, { inside: false });
  const rivals = ["archer", "knight", "farmer", "cavalry"].map((k, i) => { const c = { id: `r${i}`, clan: 0, kind: k, hp: 60, maxHp: 60, postX: 1, postY: 1, x: 0, y: 0, castleLevel: 1, person: { name: `Rival ${i}` } } as any; colonists.set(c.id, c); return { id: c.id, name: c.person.name }; });
  festivals.length = 0;
  festivals.push({ id: 1, clan: 0, kind, tx: BX, ty: BY, hall: "the hall", startTick: 0, endTick: 1e9, props: [], entrants: [{ id: `p:${p.profileKey}`, name: "You", hero: true }, ...rivals] });
  return p;
};
let n = 0;
for (const k of kinds) {
  const wins = [1, 0].map((good) => {
    const p = held(k), r = playRound(p, CONTEST_GAME[k], { good });
    ok(festivals[0].entrants![0].score === Math.round(r.score), `${k}: ${r.text}`);
    handleMiniGame(p, { op: "start", game: CONTEST_GAME[k], tx: BX, ty: BY }, now());
    ok(lastOf("refused")?.why, "one turn each");
    restoreFestivals(JSON.parse(JSON.stringify(festivalsForSave())));
    let won = 0, seed = 1;
    setFestivalRoll(() => ((seed = (seed * 16807) % 2147483647) / 2147483647));
    if (r.score > 95 || !good) festivals[0].entrants![0].score = good ? r.score : Math.min(r.score, 25);
    for (let i = 0; i < 60; i++) if (resolveContest(k, festivals[0].entrants!)?.winner.hero) won++;
    setFestivalRoll(null);
    return won / 60;
  });
  ok(wins[0] >= 0.6 && wins[1] < wins[0] - 0.3, `${k}: a well played part wins ${(wins[0] * 100).toFixed(0)}% of the time, a poor one ${(wins[1] * 100).toFixed(0)}%`);
  n++;
}
ok(n === 6, "all six");
// The fishing contest wants water near the hall, and is held from calling it to the winner's purse.
const p = held("fishing");
restoreFestivals(undefined);
const call = () => callFestival(p, BX, BY, "fishing", true);
ok(/No water/.test(call().text) && !festivals.length, `inland: ${call().text}`);
for (let x = 0; x < W; x++) state.tiles[(BY + 12) * W + x] = TileType.LakeWater;
ok(festivalHallInfo(BX, BY, 0)?.options.find((o) => o.kind === "fishing")?.enabled, "by a lake it can be called");
const gold = state.stock.gold, called = call();
ok(called.ok && state.stock.gold === gold - 20 && festivals[0]?.entrants?.[0].hero, called.text);
playRound(p, "nethaul");
const said: string[] = [];
p.socket.send = ((t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); }) as any;
setFestivalRoll(() => 0.5);
state.cycleTick = Math.ceil(festivals[0].endTick / 20) * 20;
updateFestivals();
setFestivalRoll(null);
ok(!festivals.length && state.stock.gold === gold && said.some((s) => /won the fishing contest.*lbs of fish/.test(s)), said.find((s) => /won the/.test(s)) ?? said.join("; "));
finishTest();
