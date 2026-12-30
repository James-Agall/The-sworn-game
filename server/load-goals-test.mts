// Loading a save says and pays nothing by itself: goals are judged after the save's own progress is back (saves.ts), so a
// Village is not announced again and the winter goal's reward is not paid at every load.
process.env.SWORN_RANKS = "1";
process.env.SWORN_LLM_MODE = "off";
import assert from "node:assert/strict";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import "./src/ranks.js";
import { evaluateGoals } from "./src/goals.js";
import { winterPrepActive, winterPrepStatus } from "./src/winter.js";
import { TileType } from "@colony/shared/protocol";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { clans, colonists, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { RANK_GOALS } from "@colony/shared/ranks";

const said: string[] = [];
await resetWorld("normal", 256, false, false, {});
players.set("p", { id: "p", profileKey: "p", clan: 0, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); } } } as any);
const in0 = <T,>(f: () => T) => withClan(clans[0], f);
in0(() => {
  for (let d = 0; d < 400 && !winterPrepActive(); d++) state.cycleTick += GAME_DAY_TICKS;
  assert.ok(winterPrepActive(), "autumn");
  state.stock.wood = 5000;
  const tc = state.townCenters[0], hx = tc.x + 5, hy = tc.y + 5;
  setTile(tileIndex(hx, hy), TileType.House);
  for (const c of colonists.values()) if (c.person) Object.assign(c.person, { homeX: hx, homeY: hy });
  assert.ok(winterPrepStatus().done, "fuel for the winter");
  state.progress.rankDone = RANK_GOALS[0].map((g) => g.count);
  evaluateGoals();
});
assert.ok(said.some((t) => /now a Village/.test(t)) && said.some((t) => /Prepare for winter/.test(t)), `played: ${said.join(" | ")}`);
const wood = state.stock.wood, file = saveText(in0(() => saveFileFor("slot1")));
for (let k = 0; k < 2; k++) {
  await resetWorld("normal", 256, false, false, {}); // another world played in between
  said.length = 0;
  applyWorld((JSON.parse(file) as SaveFile).state);
  assert.deepEqual(said, [], "the load says nothing");
  assert.equal(state.stock.wood, wood, "and pays nothing");
  in0(() => evaluateGoals());
  assert.deepEqual([state.stock.wood, state.progress.rank], [wood, 1], "nor does the first second of play");
  assert.ok(!said.some((t) => /Village|winter/.test(t)), said.join(" | "));
}
console.log("PASS a load neither repeats a goal's message nor pays it again");
process.exit(0);
