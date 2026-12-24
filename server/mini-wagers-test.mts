// Q7b.3: sense beats luck over many tables, stakes stay capped, and the rumours are true.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound, botRound } from "@colony/shared/minigames";
import { state } from "./src/state.js";
import { miniEffect } from "./src/minigames/save.js";
import { RAID_EDGES, randomRaidAnchorInBox } from "./src/raids.js";
import { handleMiniGame } from "./src/minigames/index.js";
import { rumour, STAKES_CAP } from "./src/minigames/wagers.js";
import { BX, BY, bench, finishTest, lastOf, now, ok, playRound } from "./mini-lab.mts";

const mean = (f: (seed: number) => number) => Array.from({ length: 60 }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0) / 60;
const natures = ["bold", "honest", "timid", "sly"] as const, data = (i: number) => ({ name: "Tam", nature: natures[i % 4] });
const wise = mean((seed) => botRound(MINI_GAMES.wagers, { seed, ease: 1, data: data(seed) }, 1).s.chips);
// Throws until it breaks, and calls every bet.
const rash = mean((seed) => { const r = new MiniRound(MINI_GAMES.wagers, { seed, ease: 1, data: data(seed) }); while (!r.over) { r.push("up", "1", 9, 9); r.push("down", "1", 9, 9); r.step(); } return r.s.chips; });
ok(wise > 1 && rash < -2, `a table: ${wise.toFixed(1)} gold with sense, ${rash.toFixed(1)} without`);
const p = bench(TileType.Tavern, { inside: false });
for (let i = 0; i < 3; i++) { const had = state.stock.gold, r = playRound(p, "wagers"), d = state.stock.gold - had; ok(Math.abs(d) <= STAKES_CAP + 3 && /"/.test(r.text), `${d} gold: ${r.text}`); }
handleMiniGame(p, { op: "start", game: "wagers", tx: BX, ty: BY }, now());
ok(lastOf("refused")?.why, `no fourth table: ${lastOf("refused")?.why}`);
const edge = RAID_EDGES[miniEffect("raidEdge") - 1];
ok(edge && rumour(0).includes(edge), `told the same again: the ${edge}`);
const sides = Array.from({ length: 12 }, () => randomRaidAnchorInBox(false)?.edge);
ok(sides.every((s) => s === edge), `and raids do gather in the ${edge}`);
// Walking out of a bad table.
const q = bench(TileType.Tavern, { inside: false }), had = state.stock.gold;
for (let i = 0; i < 3; i++) { handleMiniGame(q, { op: "start", game: "wagers", tx: BX, ty: BY }, now()); handleMiniGame(q, { op: "cancel" }, now()); }
ok(state.stock.gold === had - 3 * STAKES_CAP, "walking out leaves the stakes on the table");
handleMiniGame(q, { op: "start", game: "wagers", tx: BX, ty: BY }, now());
ok(/enough/.test(lastOf("refused")?.why ?? ""), "and it counts as a table");
finishTest();
