// Q7b.35: happiness follows the score, more of it on a holy day.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound, botRound } from "@colony/shared/minigames";
import { colonyHappinessParts, computeColonyHappiness } from "./src/colonists.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { holyDay } from "./src/minigames/bells.js";
import { state } from "./src/state.js";
import { bench, finishTest, ok, playRound } from "./mini-lab.mts";

const upTo = (n: number) => (cfg: any) => { const r = new MiniRound(MINI_GAMES.bells, cfg); while (!r.over) { if (r.s.best < n) for (const a of MINI_GAMES.bells.bot(r.s, r.t, r.io)) r.push(a[0], a[1] as any, r.io.x, r.io.y); r.step(); } return r; };
ok(botRound(MINI_GAMES.bells, { seed: 3, ease: 1 }, 1).score() === 100, "the whole peal can be rung");
const ring = (n: number, holy = false) => { const p = bench(TileType.ChurchPost, { inside: false }); while (holyDay() !== holy) state.cycleTick += GAME_DAY_TICKS; const r = playRound(p, "bells", { play: upTo(n) }); return { cheer: colonyHappinessParts().bells, total: computeColonyHappiness(), r }; };
const [none, some, all, holy] = [ring(0), ring(6), ring(9), ring(9, true)];
ok(none.cheer === 0 && some.cheer > 0 && all.cheer > some.cheer, `cheer: ${none.cheer}, ${some.cheer}, ${all.cheer}`);
ok(holy.cheer > all.cheer, `on a holy day ${holy.cheer}`);
ok(all.total >= none.total + 3, `the town's happiness goes up with it: ${none.total} -> ${all.total}`);
finishTest();
