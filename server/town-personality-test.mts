// Q3.8 town personalities: every NPC town is aggressive or passive, roughly half and half; after 20 simulated days
// (dawn economy and strife, towns out of sight) aggressive towns field more soldiers and passive towns hold more
// stock; aggressive towns send out more warbands (town bands, warbands.ts) and passive towns more caravans, on 3
// seeds; a save without personalities gets the same ones back on load. In-process on seeded worlds.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { TICK_RATE, TRADE_GOODS } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, mobs, parkedMobs, sites, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { updateChunkStates } = await import("./src/chunks.js");
const { updateAbstractWorld } = await import("./src/abstract.js");
const { caravanStats, settlementsDawn } = await import("./src/diplomacy.js");
const { restoreWarbands, townBandStats, townWarbandsDawn, updateWarbands, warbands, warbandsForSave } = await import("./src/warbands.js");
const { strifeDawn, strifeStats } = await import("./src/strife.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { applyWorld, saveFileFor, saveText } = await import("./src/saves.js");
type SaveFile = import("./src/types.js").SaveFile;

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const DAYS = Number(process.env.TOWN_PERSONALITY_DAYS ?? 20);
const SEEDS = (process.env.TOWN_PERSONALITY_SEEDS ?? "7,11,23").split(",").map(Number);
const towns = () => [...sites.values()].filter((s) => s.faction === "human");
const soldiers = (s: (typeof towns extends () => (infer T)[] ? T : never)) => s.garrison.filter((id) => mobs.has(id) || parkedMobs.has(id)).length;
const stockOf = (s: ReturnType<typeof towns>[number]) => TRADE_GOODS.reduce((n, g) => n + Math.floor(s.stock[g] ?? 0), 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

const bandTotals = { A: 0, P: 0 };
let bandSaved = false;
for (const seed of SEEDS) {
  await generateWorld(seed, (fn) => withClan(clans[0], fn));
  restoreWarbands(undefined); // a new game starts with none (saves.ts resets them; the last seed's are still here)
  const all = towns();
  const agg = all.filter((s) => s.personality === "aggressive");
  const pas = all.filter((s) => s.personality === "passive");
  assert.equal(agg.length + pas.length, all.length, `seed ${seed}: every town has a personality`);
  assert.ok(agg.length > 0 && pas.length > 0, `seed ${seed}: both kinds (${agg.length} / ${pas.length})`);
  assert.ok(Math.abs(agg.length - pas.length) <= 1, `seed ${seed}: roughly half and half (${agg.length} / ${pas.length})`);

  // Old save: the same world without personalities gets the same ones back on load.
  const before = new Map(all.map((s) => [s.id, s.personality]));
  const file = JSON.parse(withClan(clans[0], () => saveText(saveFileFor("slot1")))) as SaveFile;
  for (const s of (file.state as any).sites) delete s.personality;
  applyWorld(file.state);
  for (const s of towns()) assert.equal(s.personality, before.get(s.id), `seed ${seed}: ${s.id} personality on load`);

  // 20 dawns with every town out of sight (COLD): the light economy and strife run on numbers.
  // Town bands march between dawns (updateWarbands once a game second).
  const raids0 = { ...strifeStats };
  state.testWarbandsEnabled = true;
  townBandStats.sentBy = {};
  caravanStats.sentBy = {};
  let sawBandSaved = false;
  for (let d = 0; d < DAYS; d++) {
    updateChunkStates(true);
    updateAbstractWorld();
    withClan(clans[0], () => { settlementsDawn(); townWarbandsDawn(); strifeDawn(); });
    for (let t = 0; t < GAME_DAY_TICKS; t += TICK_RATE) {
      state.cycleTick += TICK_RATE;
      updateWarbands();
      if (!sawBandSaved && warbands.size > 0) sawBandSaved = warbandsForSave().list.some((w) => "fromSite" in w && !!w.fromSite);
    }
  }
  const standing = towns().filter((s) => !s.cleared && !s.captured);
  const A = standing.filter((s) => s.personality === "aggressive");
  const P = standing.filter((s) => s.personality === "passive");
  // A town's soldiers: its garrison and its band on the march.
  const away = (s: (typeof standing)[number]) => [...warbands.values()].filter((w) => w.fromSite === s.id).reduce((n, w) => n + Object.values(w.roster).reduce((a, v) => a + (v ?? 0), 0), 0);
  const sA = avg(A.map((s) => soldiers(s) + away(s))), sP = avg(P.map((s) => soldiers(s) + away(s)));
  const bands = (l: typeof standing) => l.reduce((n, s) => n + (townBandStats.sentBy[s.id] ?? 0), 0);
  const trips = (l: typeof standing) => l.reduce((n, s) => n + (caravanStats.sentBy[s.id] ?? 0), 0);
  const kA = avg(A.map(stockOf)), kP = avg(P.map(stockOf));
  console.log(`seed ${seed}: ${A.length} aggressive / ${P.length} passive; soldiers ${sA.toFixed(1)} vs ${sP.toFixed(1)}; stock ${kA.toFixed(0)} vs ${kP.toFixed(0)}; warbands ${bands(A)} vs ${bands(P)}; caravans ${trips(A)} vs ${trips(P)}; feuds ${strifeStats.feuds - raids0.feuds}, raids ${strifeStats.raids - raids0.raids}, repelled ${strifeStats.repelled - raids0.repelled}`);
  assert.ok(sA > sP, `seed ${seed}: aggressive towns field more soldiers (${sA} vs ${sP})`);
  assert.ok(kP > kA, `seed ${seed}: passive towns hold more stock (${kP} vs ${kA})`);
  // Q3.11: with upkeep an aggressive town builds its spare soldiers more slowly (wages and food come first), so on
  // some seeds none sends a band within 20 days: the warband check is over the 3 seeds together (below).
  bandTotals.A += bands(A);
  bandTotals.P += bands(P);
  assert.ok(trips(P) > trips(A), `seed ${seed}: passive towns send more caravans (${trips(P)} vs ${trips(A)})`);
  bandSaved ||= sawBandSaved;
}
assert.ok(bandSaved, "a town band is saved with its town");
assert.ok(bandTotals.A > bandTotals.P, `aggressive towns field more warbands (${bandTotals.A} vs ${bandTotals.P} over ${SEEDS.length} seeds)`);
console.log(`PASS town personalities: ${SEEDS.length} seeds, ${DAYS} days`);
