// Q7b.10: truffles by what was dug in time; no woods, no hunt; and they are for sale.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { SHOP_TRADES } from "@colony/shared/shops";
import { itemCount } from "./src/items.js";
import { handleMiniGame } from "./src/minigames/index.js";
import { state } from "./src/state.js";
import { BX, BY, W, bench, finishTest, lastOf, now, ok, playRound, spread } from "./mini-lab.mts";

const s = spread("truffles");
ok(s.worst >= 80 && s.bad < s.good, `truffles: good play scores ${s.good}, slow play ${s.bad.toFixed(0)}`);
const p = bench(TileType.PigSty, { inside: false });
handleMiniGame(p, { op: "start", game: "truffles", tx: BX, ty: BY }, now());
ok(lastOf("refused")?.why, `no trees: ${lastOf("refused")?.why}`);
for (let i = 0; i < 12; i++) state.tiles[(BY + 6) * W + BX - 6 + i] = TileType.Tree;
const had = itemCount("truffles"), r = playRound(p, "truffles");
ok(itemCount("truffles") - had === 5, r.text);
playRound(p, "truffles", { play: (cfg) => { const q = new MiniRound(MINI_GAMES.truffles, cfg); while (!q.over) q.step(); return q; } });
ok(itemCount("truffles") - had === 5, "a pig left to itself brings none home");
ok(JSON.stringify(SHOP_TRADES).split('"truffles"').length > 2, "hunters and farmers sell them");
finishTest();
