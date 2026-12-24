// Q7b.17: ore by the vein won; a nest broken into is a fight; a fallen roof hurts.
import { TileType } from "@colony/shared/protocol";
import { MINI_GAMES, MiniRound } from "@colony/shared/minigames";
import { FACE } from "@colony/shared/minigames/mining";
import { isMineInfested, mineRecAt, restoreMines } from "./src/mines.js";
import { mineDigRows } from "./src/mines.js";
import { itemCount } from "./src/items.js";
import { state } from "./src/state.js";
import { BX, BY, bench, finishTest, ok, playRound, spread } from "./mini-lab.mts";

const s = spread("mining");
ok(s.worst >= 80, `mining: good play scores ${s.good.toFixed(0)}`);
const mine = () => { const p = bench(TileType.IronMinePost, { inside: false }); restoreMines([{ key: `${BX},${BY}`, level: 3, layered: true, layers: [{ status: "clear" }, { status: "clear" }, { status: "clear" }] }]); return p; };
// All ore of the first level in store.
const ore = () => mineDigRows(BX, BY, 1).reduce((n, d) => n + (d.res === "iron" ? state.stock.iron : itemCount(d.res)), 0);
const blind = (avoid: boolean) => (cfg: any) => {
  // Any block but the ore, never a prop.
  const q = new MiniRound(MINI_GAMES.mining, cfg);
  let i = 0;
  while (!q.over) { if (q.t % 3 === 0) { i = (i * 7 + 3) % 50; for (let k = 0; k < 50 && (avoid && (q.s.cells[i].nest || q.s.cells[i].ore)); k++) i = (i + 1) % 50; const x = FACE.x + ((i % 10) + 0.5) * FACE.cell, y = FACE.y + (Math.floor(i / 10) + 0.5) * FACE.cell; q.push("down", "a", x, y); q.push("up", "a", x, y); i++; } q.step(); }
  return q;
};
const p = mine(), had = ore();
const r = playRound(p, "mining");
ok(ore() > had, r.text);
ok(!isMineInfested(BX, BY), "the first level has no nest to break into");
const less = ore(), b = playRound(p, "mining", { play: blind(true) as any });
ok(b.score < r.score && ore() - less < less - had, `blind digging: ${b.score.toFixed(0)}, ${b.text}`);
// The second level: straight into the nest.
const q = mine();
q.interior = { tx: BX, ty: BY, variant: 1 } as any;
const n = playRound(q, "mining", { play: (cfg) => {
  const m = new MiniRound(MINI_GAMES.mining, cfg), at = m.s.cells.findIndex((c: any) => c.nest);
  ok(at >= 0, "the second level hides a nest");
  const hit = (i: number) => { const x = FACE.x + ((i % 10) + 0.5) * FACE.cell, y = FACE.y + (Math.floor(i / 10) + 0.5) * FACE.cell; for (let k = 0; k < 5 && !m.over; k++) { m.push("down", "a", x, y); m.push("up", "a", x, y); m.step(); } };
  for (let i = 40 + (at % 10); i >= at; i -= 10) hit(i);
  while (!m.over) m.step();
  return m;
} });
ok(mineRecAt(BX, BY)!.layers[1].status === "infested", n.text);
// Blow after blow and never a prop: the roof.
const c = mine();
c.hp = 100;
const roof = playRound(c, "mining", { play: (cfg) => { const m = new MiniRound(MINI_GAMES.mining, cfg); let i = 49; while (!m.over) { if (m.t % 2 === 0) { const x = FACE.x + ((i % 10) + 0.5) * FACE.cell, y = FACE.y + (Math.floor(i / 10) + 0.5) * FACE.cell; m.push("down", "a", x, y); m.push("up", "a", x, y); if (m.s.cells[i].open) i--; } m.step(); } return m; } });
ok(c.hp < 100 && /roof/.test(roof.text), roof.text);
finishTest();
