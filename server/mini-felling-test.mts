// Q7b.13: more for good play, and less with each round of the day.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { TRUNK } from "@colony/shared/minigames/felling";
import { colonists, state } from "./src/state.js";
import { BX, BY, bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

const have = () => state.stock.wood;
skillShows("felling");
const run = (good: number) => { const p = bench(TileType.LumberjackPost, { inside: false }), had = have(); return { p, r: playRound(p, "felling", { good }), n: have() - had }; };
const well = run(1), badly = run(0);
ok(well.n > badly.n, `${well.r.text} Against: ${badly.r.text}`);
// Onto the woodman: he is hurt, and no wood.
const p = bench(TileType.LumberjackPost, { inside: false });
colonists.set("w", { id: "w", clan: 0, kind: "lumberjack", postX: BX, postY: BY, hp: 50, maxHp: 50, x: 0, y: 0 } as any);
const had = have();
playRound(p, "felling", { play: (cfg) => {
  const r = new MiniRound(MINI_GAMES.felling, cfg), man = r.s.things.find((t: any) => t.kind === "man").a;
  r.push("down", "a", TRUNK.x + Math.cos(man) * 100, TRUNK.y + Math.sin(man) * 100);
  while (!r.over) { for (const a of MINI_GAMES.felling.bot(r.s, r.t, r.io, 1) ?? []) r.push(a[0], a[1] as any, r.io.x, r.io.y); r.step(); }
  return r;
} });
ok(colonists.get("w")!.hp < 50 && have() === had, "a tree on the woodman hurts them, and brings no wood");
finishTest();
