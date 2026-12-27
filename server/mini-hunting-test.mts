// Q7b.14: a clean kill gives a Fine hide and the meat; a clumsy hunt little or nothing.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound, skillShows } from "./mini-lab.mts";

skillShows("hunting");
const p = bench(TileType.HunterHut, { inside: false }), meat = state.stock.meat, fine = () => state.progress.items.hide?.[2] ?? 0, had = fine();
const r = playRound(p, "hunting");
ok(fine() === had + 1 && state.stock.meat > meat, r.text);
// Straight at it at a run, from the first trail: it is off.
const now = state.stock.meat;
const bad = playRound(p, "hunting", { play: (cfg) => {
  const q = new MiniRound(MINI_GAMES.hunting, cfg);
  q.push("down", "a", q.s.trails[(q.s.right + 1) % 3].x, 200);
  q.push("up", "a", 320, 200);
  q.push("down", "a", 320, 200);
  while (!q.over) { q.push("move", undefined as any, q.s.deer.x, q.s.deer.y); q.step(); }
  return q;
} });
ok(state.stock.meat === now && fine() === had + 1, `nothing for a blunderer: ${bad.text}`);
finishTest();
