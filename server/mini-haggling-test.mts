// Q7b.34: a fair hand strikes a good deal, a shameless one none; wider with Speech and Trading, never a profit loop. The
// deal on a keeper's prices is tested with the store itself (shops-test.mjs H).
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { BAR } from "@colony/shared/minigames/haggling";
import { SHOP_BUY_SHARE, SHOP_HAGGLE_SHARE, SHOP_PERSONAL_MAX, SHOP_SELL_SHARE, haggleWidth } from "@colony/shared/shops";
import { BX, BY, bench, finishTest, lastOf, now, ok, spread } from "./mini-lab.mts";
import { handleMiniGame } from "./src/minigames/index.js";

const s = spread("haggling");
ok(s.worst >= 80, `fair offers: ${s.good.toFixed(0)} of 100`);
const greedy = (at: number) => { const r = new MiniRound(MINI_GAMES.haggling, { seed: 5, ease: 1 }); while (!r.over) { r.push("up", "a", 0, 0); if (r.t % 15 === 0) r.push("down", "a", BAR.x + BAR.w * at, BAR.y); r.step(); } return r; };
ok(greedy(1).s.over === "gone" && greedy(1).score() === 0, "asking for a steal every time: they throw you out");
const meek = new MiniRound(MINI_GAMES.haggling, { seed: 5, ease: 1 });
meek.push("down", "1", 0, 0);
while (!meek.over) meek.step();
ok(meek.score() === 0 && meek.s.over === "deal", "shaking on the asking price wins nothing");
const bluff = new MiniRound(MINI_GAMES.haggling, { seed: 5, ease: 1 });
bluff.push("down", "2", 0, 0);
ok(!bluff.s.over && bluff.s.ask > 0.3, "walking away once: they call you back with a better price");
bluff.push("up", "2", 0, 0);
bluff.push("down", "2", 0, 0);
ok(bluff.s.over === "gone", "twice: they let you go");
ok(haggleWidth(5, 5) > haggleWidth(1, 1) && haggleWidth(99, 99) === SHOP_HAGGLE_SHARE, "Speech and Trading widen the deal, up to the cap");
ok(SHOP_BUY_SHARE + SHOP_SELL_SHARE + 2 * (SHOP_PERSONAL_MAX + SHOP_HAGGLE_SHARE) < 1, "buying and selling back never pays, even with the best deal");
const p = bench(TileType.Market, { inside: false });
handleMiniGame(p, { op: "start", game: "haggling", tx: BX, ty: BY }, now());
ok(lastOf("refused")?.why, "no keeper, no haggling");
finishTest();
