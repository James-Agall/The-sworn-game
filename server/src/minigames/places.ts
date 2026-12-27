// Games that are not played at a building's own block: haggling with a keeper, laying a catapult in the field, tending the
// wounded in a camp's healer's tent, and the
// hero's part in a festival contest at the hall.
import { MINI_GAMES } from "@colony/shared/minigames";
import { sample as strip } from "@colony/shared/minigames/harvest";
import { TILE_SIZE } from "@colony/shared/protocol";
import { contestGameAt, playContest } from "../festivals.js";
import { activeShopTalk } from "../herolife.js";
import { healerTentNear } from "../hostCampTent.js";
import { shopTradeOf } from "../shops.js";
import { catapultNear } from "../siege.js";
import { tileOfPixel } from "../tiles.js";
import type { Player } from "../types.js";
import type { MiniReward } from "./reward.js";

const ENGINE_REACH = TILE_SIZE * 3;
const ownTile = (p: Player, x: number, y: number) => { const t = tileOfPixel(p.x, p.y); return Math.abs(t.x - x) <= 1 && Math.abs(t.y - y) <= 1; };
export const PLACES: Record<string, (p: Player, x: number, y: number) => boolean> = {
  haggling: (p) => { const ref = activeShopTalk(p); return !!ref && !!shopTradeOf(ref); },
  siege: (p, x, y) => !p.interior && ownTile(p, x, y) && !!catapultNear(p.clan ?? 0, p.x, p.y, ENGINE_REACH),
  healing: (p, x, y) => { const t = healerTentNear(p); return !!t && t.tx === x && Math.abs(t.ty - y) <= 1; },
};
export function gamesHere(p: Player, x: number, y: number): string[] {
  const contest = contestGameAt(p, x, y);
  return [...(contest ? [contest] : []), ...Object.keys(PLACES).filter((id) => MINI_GAMES[id] && PLACES[id](p, x, y))];
}
export const CONTEST_REWARD: MiniReward = {
  data: (c) => (c.game.id === "stables" ? { joust: true } : c.game.id === "harvest" ? strip : undefined),
  pay: (c, r) => playContest(c.p, c.tx, c.ty, r.score),
};
