// Q3.11 NPC towns pay upkeep, the 20-day run: on 3 seeded worlds (every town out of sight, the dawn economy, town
// bands and strife by numbers), each town's soldiers (garrison + its band on the march) eat and draw wages by the
// player's rates at dawn (warbands.ts townUpkeep). Per town per dawn, after a grace of the player's own days
// (UNFED_DAYS_BEFORE_LEAVING, OWN_UNPAID_DAYS_BEFORE_LEAVING): no town keeps more soldiers than it fed and paid,
// counted by this test before the dawn; stores and purse never go below 0; aggressive towns still field more soldiers
// than passive ones. Prints soldiers per aggressive / passive town (Q3.8 before upkeep: about 11.6 vs 5.8).
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, mobs, parkedMobs, sites, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { updateChunkStates } = await import("./src/chunks.js");
const { updateAbstractWorld } = await import("./src/abstract.js");
const { settlementsDawn } = await import("./src/diplomacy.js");
const { restoreWarbands, townUpkeepStats, townWarbandsDawn, updateWarbands, warbands } = await import("./src/warbands.js");
const { strifeDawn } = await import("./src/strife.js");
const { GAME_DAY_TICKS, OWN_UNPAID_DAYS_BEFORE_LEAVING, UNFED_DAYS_BEFORE_LEAVING } = await import("./src/constants.js");
const { TICK_RATE } = await import("@colony/shared/protocol");
type SiteState = import("./src/types.js").SiteState;

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const DAYS = Number(process.env.TOWN_UPKEEP_DAYS ?? 20);
const SEEDS = (process.env.TOWN_UPKEEP_SEEDS ?? "7,11,23").split(",").map(Number);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const standing = () => [...sites.values()].filter((s) => s.faction === "human" && !s.cleared && !s.captured);
const bandOf = (s: SiteState) => [...warbands.values()].filter((w) => w.fromSite === s.id)
  .reduce((n, w) => n + (w.materialised ? w.memberIds.filter((id) => mobs.has(id)).length : Object.values(w.roster).reduce((a, v) => a + (v ?? 0), 0)), 0);
const soldiersOf = (s: SiteState) => s.garrison.filter((id) => mobs.has(id) || parkedMobs.has(id)).length + bandOf(s);

const totals = { A: [] as number[], P: [] as number[], left: 0, shortDays: 0 };
for (const seed of SEEDS) {
  await generateWorld(seed, (fn) => withClan(clans[0], fn));
  restoreWarbands(undefined);
  state.testWarbandsEnabled = true;
  townUpkeepStats.clear();
  const unfedRun = new Map<string, number>(), unpaidRun = new Map<string, number>();
  let left = 0;
  for (let d = 0; d < DAYS; d++) {
    updateChunkStates(true);
    updateAbstractWorld();
    const before = new Map(standing().map((s) => [s.id, soldiersOf(s)]));
    withClan(clans[0], () => { settlementsDawn(); townWarbandsDawn(); strifeDawn(); });
    for (const s of standing()) {
      const st = townUpkeepStats.get(s.id);
      if (!before.has(s.id)) continue;
      assert.ok(st, `seed ${seed} day ${d}: ${s.id} paid its upkeep`);
      assert.equal(st.soldiers, before.get(s.id), `seed ${seed} day ${d}: ${s.id} counted every soldier (garrison + band)`);
      for (const g of ["grain", "fruit", "meat", "gold"] as const) assert.ok((s.stock[g] ?? 0) >= -1e-6, `seed ${seed} day ${d}: ${s.id} ${g} not below 0`);
      const kept = st.soldiers - st.left;
      unfedRun.set(s.id, kept > st.fed ? (unfedRun.get(s.id) ?? 0) + 1 : 0);
      unpaidRun.set(s.id, kept > st.paid ? (unpaidRun.get(s.id) ?? 0) + 1 : 0);
      if (kept > st.fed || kept > st.paid) totals.shortDays++;
      // The grace: a town may keep soldiers it cannot feed / pay only for the player's days, then they go.
      assert.ok(unfedRun.get(s.id)! < UNFED_DAYS_BEFORE_LEAVING, `seed ${seed} day ${d}: ${s.id} keeps ${kept} soldiers but fed ${st.fed}, ${unfedRun.get(s.id)} dawns running`);
      assert.ok(unpaidRun.get(s.id)! < OWN_UNPAID_DAYS_BEFORE_LEAVING, `seed ${seed} day ${d}: ${s.id} keeps ${kept} soldiers but paid ${st.paid}, ${unpaidRun.get(s.id)} dawns running`);
      left += st.left;
    }
    for (let t = 0; t < GAME_DAY_TICKS; t += TICK_RATE) {
      state.cycleTick += TICK_RATE;
      updateWarbands();
    }
  }
  const A = standing().filter((s) => s.personality === "aggressive"), P = standing().filter((s) => s.personality === "passive");
  const sA = avg(A.map(soldiersOf)), sP = avg(P.map(soldiersOf));
  const byTemplate = (l: SiteState[]) => Object.entries(Object.groupBy(l, (s) => s.template)).map(([k, v]) => `${k} ${avg(v!.map(soldiersOf)).toFixed(1)}`).join(", ");
  console.log(`seed ${seed}: soldiers ${sA.toFixed(1)} aggressive vs ${sP.toFixed(1)} passive (aggressive: ${byTemplate(A)}; passive: ${byTemplate(P)}); ${left} left unfed / unpaid`);
  const all = [...sites.values()].filter((s) => s.faction === "human");
  console.log(`  towns standing ${standing().length} of ${all.length}; fallen: ${all.filter((s) => s.cleared || s.captured).map((s) => `${s.template}/${s.personality}`).join(" ") || "none"}`);
  totals.A.push(sA);
  totals.P.push(sP);
  totals.left += left;
}
assert.ok(avg(totals.A) > avg(totals.P), `aggressive towns field more soldiers on average (${avg(totals.A)} vs ${avg(totals.P)})`);
console.log(`PASS town upkeep: ${SEEDS.length} seeds, ${DAYS} days; soldiers ${avg(totals.A).toFixed(1)} aggressive vs ${avg(totals.P).toFixed(1)} passive per town; ${totals.left} left; ${totals.shortDays} town-dawns short within the grace`);
