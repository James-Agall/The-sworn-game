// Q7b.5: the ale's grade follows the score, better ale sells for more, and a bad batch sours.
import { TileType } from "@colony/shared/protocol";
import { MiniRound, MINI_GAMES } from "@colony/shared/minigames";
import { itemCount } from "./src/items.js";
import { colonists, state } from "./src/state.js";
import { sellFromColonyStore } from "./src/shops.js";
import { BX, BY, W, bench, finishTest, gradeOf, ok, playRound, restock, skillShows } from "./mini-lab.mts";

skillShows("brewery");
let p = bench(TileType.Brewery);
restock("ale");
const good = playRound(p, "brewery", { recipe: "ale" }), full = itemCount("ale");
ok(good.grade === 3 && gradeOf("ale") === 3, "a well-kept mash makes Fine ale");
p = bench(TileType.Brewery);
restock("ale");
const bad = playRound(p, "brewery", { recipe: "ale", play: (cfg) => { const r = new MiniRound(MINI_GAMES.brewery, cfg); while (!r.over) r.step(); return r; } });
ok(bad.score < 25 && itemCount("ale") === full / 2 && /soured/.test(bad.text), `an untended batch sours: ${itemCount("ale")} kept of ${full}`);
// The Tavern's buyers.
state.tiles[(BY + 6) * W + BX] = TileType.Tavern;
colonists.set("keeper", { id: "keeper", clan: 0, hp: 10, kind: "innkeeper", postX: BX, postY: BY + 6, x: 0, y: 0 } as any);
const sell = (grade: number) => { state.progress.items.ale = [0, 0, 0]; state.progress.items.ale[grade - 1] = 10; const s = sellFromColonyStore(BX, BY + 6, "ale", 4); return s.qty ? s.gold : -1; };
const [poor, fine] = [sell(1), sell(3)];
ok(poor > 0 && fine === Math.floor(poor * 1.5), `four Fine ales sell for ${fine}, Poor ones for ${poor}`);
finishTest();
