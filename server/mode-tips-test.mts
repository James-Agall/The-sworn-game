// Q5.11 strategy mode and campaign mode: each tip comes at its moment, is seen once, is kept in the save, never locks.
import assert from "node:assert/strict";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { progressForSave, progressionSnapshot, restoreProgress } from "./src/progression.js";
import { spawnSoldierAt } from "./src/creative.js";
import { snapshotDirty } from "./src/items.js";
import { modeTipSeen } from "./src/modeTips.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
withClan(clans[0], () => {
  const tips = () => { snapshotDirty.add(0); return progressionSnapshot().modeTips; };
  const due = () => (tips() ?? []).filter((t) => t.due).map((t) => t.id);
  assert.deepEqual(due(), [], "nothing in the first minute");
  assert.equal(tips()!.length, 2, "both are still to come");
  assert.equal(progressForSave(clans[0]).modeTips, undefined);
  state.cycleTick += 2000;
  assert.deepEqual(due(), ["strategy"], "with a Town Center, strategy mode");
  const tc = state.townCenters.splice(0);
  assert.deepEqual(due(), [], "without one, not yet");
  state.townCenters.push(...tc);
  modeTipSeen("nonsense"); modeTipSeen("strategy"); modeTipSeen("strategy");
  assert.deepEqual(tips(), [{ id: "campaign", due: false }], "seen once, gone");
  console.log("PASS strategy mode is introduced with the first Town Center, once");

  const t = state.townCenters[0];
  assert.ok(spawnSoldierAt("knight", (t.x + 2) * 32, (t.y + 5) * 32, 0));
  assert.deepEqual(due(), ["campaign"], "with the first soldier, campaign mode");
  restoreProgress(clans[0], JSON.parse(JSON.stringify(progressForSave(clans[0]))));
  assert.deepEqual(tips(), [{ id: "campaign", due: true }], "kept through a save");
  modeTipSeen("campaign");
  assert.equal(tips(), undefined, "then nothing more is sent");
  restoreProgress(clans[0], JSON.parse(JSON.stringify(progressForSave(clans[0]))));
  assert.equal(tips(), undefined);
  console.log("PASS campaign mode with the first soldier, once, and a loaded save does not repeat them");
});
process.exit(0);
