// Q6.6: the event director. Seeded ten-day runs in each style: after a big raid the next one waits longer, a wild world
// varies more than a steady one, and the small events keep their distance and suit the moment. In-process.
import assert from "node:assert/strict";
import { TileType as T } from "@colony/shared/protocol";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { clans, colonists, mobs, raidGroups, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { raidsOnDay, spawnRaid } from "./src/raids.js";
import { EARLY_RAID_NIGHTS, GAME_DAY_TICKS } from "./src/constants.js";
import { directorDawn, EVENTS, runEvent, type SmallEvent, updateDirector } from "./src/director.js";
import { noteLoss, quietNight } from "./src/directorPlan.js";
import { damageColonist, structureHp } from "./src/combat.js";
import { stepSimulation } from "./src/sim.js";
import { postDispute, rulingsOf } from "./src/court.js";
import { seedDice } from "./src/repeatable.js";
import { resolvePlacement } from "./src/construction.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
process.env.SWORN_BLOOD_NIGHT = "0";
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
const START = 10; // well past the gentle first nights

// Ten days of raids, each night's raid counted and sent home. hardOn: the day (of the ten) that costs a clan dear.
async function tenDays(raids: string | undefined, seed: number, hardOn = -1) {
  seedDice(seed);
  await resetWorld("normal", 256, false, false, { raids });
  const sizes: number[] = [];
  in0(() => {
    state.clan.progress.firstRaid = 0;
    for (let d = START; d < START + 10; d++) {
      state.cycleTick = d * GAME_DAY_TICKS + 1;
      directorDawn(d);
      let n = 0;
      for (let k = raidsOnDay(d); k > 0; k--) { spawnRaid(d); }
      for (const [id, m] of [...mobs]) if (m.raidClan === 0) { n++; mobs.delete(id); }
      raidGroups.clear();
      sizes.push(n);
      if (d - START === hardOn) noteLoss(0, 10);
    }
  });
  return sizes;
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const spread = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))) / m; };
assert.ok(START > EARLY_RAID_NIGHTS);

const nights: Record<string, number[][]> = {};
for (const style of ["fewer", undefined, "more"]) {
  const runs = nights[style ?? "normal"] = [];
  for (const seed of [1, 2, 3]) runs.push(await tenDays(style, seed));
  console.log(`  ${style ?? "normal"}: ${runs.map((r) => r.join(" ")).join(" | ")}`);
}
const vary = (k: string) => mean(nights[k].map((r) => spread(r.filter((n) => n > 0))));
assert.ok(vary("more") > vary("normal") * 1.5, `wild varies more: ${vary("more").toFixed(2)} against ${vary("normal").toFixed(2)}`);
console.log(`PASS a wild world varies more than a steady one (${vary("more").toFixed(2)} against ${vary("normal").toFixed(2)})`);

// Steady: every night has its raid, but the one after a hard night waits a day longer. Gentle waits two.
const calm = nights.normal[0], hard = await tenDays(undefined, 1, 3);
assert.ok(calm.every((n) => n > 0), "a steady world raids every night");
assert.ok(hard[4] === 0 && hard[5] > 0, `a night off after a hard one: ${hard.join(" ")}`);
const gentle = await tenDays("fewer", 1, 3);
assert.ok(gentle[3] > 0 && gentle[4] === 0 && gentle[5] === 0 && gentle.slice(6).some((n) => n > 0), `gentle: ${gentle.join(" ")}`);
console.log("PASS after a big raid the next one waits longer");

// What counts as a hard night: deaths and buildings lost. It is saved.
seedDice(5);
await resetWorld("normal", 256, false, false, {});
state.cycleTick = 6 * GAME_DAY_TICKS;
for (const c of [...colonists.values()].slice(0, 2)) damageColonist(c, 9999);
in0(() => directorDawn(7));
assert.ok(in0(() => quietNight(7) && !quietNight(8)), "two dead of ten is a hard night");
applyWorld((JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state);
assert.ok(in0(() => quietNight(7)), "saved");
in0(() => directorDawn(8));
assert.ok(in0(() => !quietNight(8)), "an easy night brings no rest");
console.log("PASS a hard night is told by its losses, and saved");

// The small events: none is a fire in a quiet spell; a fire needs a village, burns one building to under half; the
// wanderer asks at the court; and they keep their distance.
const tc = state.townCenters[0];
let built = 0;
for (let r = 4; r < 12 && built < 5; r++) for (let a = 0; a < 8 && built < 5; a++) {
  const x = Math.round(tc.x + r * Math.cos((a * Math.PI) / 4)), y = Math.round(tc.y + r * Math.sin((a * Math.PI) / 4));
  if (state.tiles[tileIndex(x, y)] !== T.Empty) continue;
  setTile(tileIndex(x, y), T.LumberjackPost); resolvePlacement(x, y, T.LumberjackPost, T.Empty);
  if (structureHp(x, y)) built++;
}
for (let i = 0; i < 120; i++) stepSimulation(); // (villagers get their names and ways)
for (let i = 0, k = 0; i < 40 && k < 3; i++) { const x = tc.x - 6 + (i % 8), y = tc.y + 6 + Math.floor(i / 8); if (state.tiles[tileIndex(x, y)] === T.Empty) { setTile(tileIndex(x, y), T.FarmPlot); resolvePlacement(x, y, T.FarmPlot, T.Empty); k++; } }
const asked = in0(() => postDispute(0, "wanderer"));
assert.ok(typeof asked !== "string", `a wanderer asks at the court: ${asked}`);
{
  const people = () => [...colonists.values()].filter((c) => c.person && (c.clan ?? 0) === 0).length, was = people();
  rulingsOf(asked).find((r) => r.id === "join")!.act!(asked, colonists.get(asked.a)!, colonists.get(asked.b)!);
  assert.equal(people(), was + 1);
  assert.ok([...colonists.values()].some((c) => c.person?.name === asked.data.name), "the one who asked");
}
const seen = new Set<SmallEvent>();
for (let d = 20; d < 60; d++) { const e = in0(() => runEvent(d, true, 9)); if (e) seen.add(e); }
assert.ok(!seen.has("fire") && seen.size > 0, `kind ones only while they recover: ${[...seen]}`);
assert.ok(in0(() => EVENTS.fire(3)), "a fire");
let burned = 0;
for (let y = tc.y - 14; y < tc.y + 14; y++) for (let x = tc.x - 14; x < tc.x + 14; x++) { const h = structureHp(x, y); if (h && h.hp < h.max && state.tiles[tileIndex(x, y)] === T.LumberjackPost) { burned++; assert.ok(h.hp > 0 && h.hp < h.max / 2); } }
assert.equal(burned, 1);
state.clan.progress.director = {};
const days: number[] = [];
for (let d = 60; d < 90; d++) {
  const before = state.clan.progress.director?.eventDay;
  for (let t = 0; t < GAME_DAY_TICKS; t += 20) { state.cycleTick = d * GAME_DAY_TICKS + t; updateDirector(); }
  if (state.clan.progress.director?.eventDay !== before) days.push(d);
}
assert.ok(days.length >= 4 && days.every((d, i) => i === 0 || d - days[i - 1] >= 2), `spaced: ${days}`);
console.log(`PASS the small events: ${[...seen].join(", ")} while quiet; on days ${days.join(" ")} of a month`);
console.log("ALL PASS");
process.exit(0);
