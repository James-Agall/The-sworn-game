// F22 (FIXES-2026-12-28): a normal new world with raids, played by the script (pacing-run.mts) after the goal card: by the
// third day it has recruited troops, built houses and sown a farm, and only then can a building be raised.
process.env.SWORN_RANKS = "1";
import assert from "node:assert/strict";
import { TileType } from "@colony/shared/protocol";
import { RANK_GOALS } from "@colony/shared/ranks";
import { runPacing } from "./pacing-run.mts";
import { progressionBlocker } from "./src/progression.js";
import { clans, state } from "./src/state.js";
import { withClan } from "./src/clans.js";

const run = await runPacing({ seed: 1, days: 3, size: 512 });
for (const g of RANK_GOALS[0].filter((q) => q.count !== "people")) {
  const at = run.milestones[`goal: ${g.label}`];
  assert(at < 3, `${g.label}: day ${at}`);
  console.log(`PASS ${g.label}: day ${at}`);
}
assert(run.milestones.Village <= 4 && state.progress.rank! >= 1, JSON.stringify(run.milestones));
console.log(`PASS a Village on day ${run.milestones.Village}`);
withClan(clans[0], () => {
  const tc = state.townCenters[0], up = () => progressionBlocker(TileType.House, TileType.House, tc.x + 9, tc.y + 9, true);
  const rank = state.progress.rank;
  state.progress.rank = 0;
  assert(/a Village/.test(up()) && /a Village/.test(progressionBlocker(TileType.Blacksmith, TileType.Empty, 1, 1, false)), `in a Hamlet: ${up()}`);
  state.progress.rank = rank;
  assert(!/a Village/.test(up()), up());
});
console.log("PASS a Hamlet raises no building and has no Blacksmith; a Village does");
process.exit(0);
