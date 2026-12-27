// Q7b.16: the net's catch follows the score; it needs a net, stops at the stores' cap, and lands the fish of its own water.
import { FISH, FISH_IDS } from "@colony/shared/fish";
import { MINI_GAMES, botRound } from "@colony/shared/minigames";
import { TileType } from "@colony/shared/protocol";
import { addItem } from "./src/items.js";
import { fishInStore } from "./src/fishing.js";
import { handleMiniGame } from "./src/minigames/index.js";
import { state } from "./src/state.js";
import { BX, BY, W, bench, finishTest, lastOf, now, ok, playRound, restock, skillShows } from "./mini-lab.mts";

const dock = (water = TileType.SeaWater) => {
  const p = bench(TileType.Dock);
  for (let y = BY + 2; y < BY + 5; y++) for (let x = BX - 3; x <= BX + 3; x++) state.tiles[y * W + x] = water;
  for (const f of FISH_IDS) delete state.progress.items[f];
  return p;
};
skillShows("nethaul");
const run = (good: number) => { const p = dock(), r = playRound(p, "nethaul", { good }); return { p, n: fishInStore(), score: r.score, text: r.text }; };
const well = run(1), badly = run(0);
ok(well.n > badly.n && well.n >= 10 && well.n <= 12, `a good haul lands ${well.n} (score ${well.score}), a careless one ${badly.n} (score ${badly.score})`);
console.log(`     ${well.text}\n     ${badly.text}`);
// Heaving without a stop tears it.
const cfg = { seed: 5, ease: 1 }, brute = botRound({ ...MINI_GAMES.nethaul, bot: (_s: any, _t: number, io: any) => (io.held.has("a") ? [] : [["down", "a"]]) }, cfg);
ok(brute.s.tears > 1 && brute.score() < botRound(MINI_GAMES.nethaul, cfg).score() - 20, `heaving without a stop tears it ${brute.s.tears} times: score ${brute.score()}`);
const lazy = botRound({ ...MINI_GAMES.nethaul, bot: () => [] }, cfg);
ok(lazy.score() === 0, "a net never hauled brings nothing");
const kinds = () => FISH_IDS.filter((f) => (state.progress.items[f] ?? []).some((n) => n > 0));
for (const [tile, kind] of [[TileType.SeaWater, "sea"], [TileType.LakeWater, "lake"]] as const) {
  playRound(dock(tile), "nethaul");
  ok(kinds().length > 0 && kinds().every((f) => FISH[f].water === kind), `${kind}: ${kinds().map((f) => FISH[f].label).join(", ")}`);
}
const refused = (p: any) => { handleMiniGame(p, { op: "start", game: "nethaul", tx: BX, ty: BY }, now()); return lastOf("refused")?.why ?? ""; };
let p = dock();
restock("fishingNet");
ok(/fishing net/.test(refused(p)), `no net, no round: ${lastOf("refused")?.why}`);
p = dock();
addItem(FISH_IDS[0], 200);
ok(/all the fish/.test(refused(p)), `full stores: ${lastOf("refused")?.why}`);
finishTest();
