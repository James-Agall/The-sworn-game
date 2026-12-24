// Q7b.7: the round reaps and sows the real field, and gaps come up thin.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { state } from "./src/state.js";
import { restoreZones, zonesForSave } from "./src/zones.js";
import { rleEncode, CropStage } from "@colony/shared/zones";
import { BX, BY, W, bench, finishTest, ok, playRound, spread } from "./mini-lab.mts";

const game = "harvest";
function field(stage: number) {
  const p = bench(TileType.BarnPost, { inside: false }), tiles: number[] = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) tiles.push((BY + 3 + y) * W + BX - 2 + x);
  restoreZones({ nextId: 2, zones: [{ id: 1, clan: 0, kind: "growing", name: "Field", crop: "wheat", tiles: rleEncode(tiles) }], crops: tiles.map((i) => [i, stage, 0, 0]), piles: [] } as any);
  return p;
}
const crops = () => (zonesForSave().crops as number[][]).map(([, stage, , bits]) => ({ stage, stand: (bits >> 2) / 10 || 1 }));
const s = spread(game);
ok(s.worst >= 80 && s.bad < s.good, `harvest: good play scores ${s.good.toFixed(0)}, slow play ${s.bad.toFixed(0)}`);
let p = field(CropStage.Ripe), had = state.stock.grain;
const good = playRound(p, game), grain = state.stock.grain - had;
ok(crops().every((c) => c.stage === CropStage.Sown && c.stand > 1), `every tile reaped and sown evenly: ${good.text}`);
// Reap well, then leave at once: nothing sown.
p = field(CropStage.Ripe);
had = state.stock.grain;
const short = playRound(p, game, { play: (cfg) => { const r = new MiniRound(MINI_GAMES[game], cfg); r.push("down", "a", 320, 200); while (!r.over && r.t < 200) r.step(); r.push("up", "a", 320, 200); r.push("down", "1", 320, 200); while (!r.over && r.t < 280) r.step(); r.push("up", "1", 320, 200); r.push("down", "1", 320, 200); while (!r.over) r.step(); return r; } });
ok(state.stock.grain - had < grain, `missed stalks stay out of the stockpile: ${short.text}`);
ok(crops().some((c) => c.stage === CropStage.Ripe || c.stage === CropStage.Tilled), "what was not reaped stands, what was not sown lies bare");
// A thin stand yields about what it was sown for.
const reap = (stand: number) => { const q = field(CropStage.Ripe), s = zonesForSave(); restoreZones({ ...s, crops: (s.crops as number[][]).map((c) => [c[0], c[1], c[2], Math.round(stand * 10) << 2]) } as any); const b = state.stock.grain; playRound(q, game); return state.stock.grain - b; };
const thin = reap(0.5), even = reap(1.2);
ok(thin < grain * 0.7 && even > grain * 1.1, `a thin patch gives ${thin.toFixed(1)}, a plain one ${grain.toFixed(1)}, an even one ${even.toFixed(1)}`);
finishTest();
