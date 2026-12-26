// Progression faults and fair first days (QUEUE-FAIR-START-2026-12-17.md): the rules, on generated worlds, no server.
import assert from "node:assert/strict";
import { TICK_RATE, TileType, type ProgressionSnapshot } from "@colony/shared/protocol";
import { BLOOMERY_IRON_RESERVE, PROGRESSION, type Recipe } from "@colony/shared/progression";
import { MAX_MISSES, type Candidate } from "@colony/shared/recruit";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { PROFESSION_WORK } from "@colony/shared/work";
import { spawnSoldierAt } from "./src/creative.js";
import { updateRooms } from "./src/structures.js";
import { runPacing } from "./pacing-run.mjs";
import { clans, colonists, constructionSites, hearths, mobs, players, raidGroups, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { anyPlayerBuilding } from "./src/goals.js";
import { batchXp, progressionSnapshot, recipeReady, updateWorkerXp } from "./src/progression.js";
import { spawnColonistForPost, newPerson, updateArtisan } from "./src/colonists.js";
import { snapshotDirty } from "./src/items.js";
import { militiaCountForLevel } from "./src/units.js";
import { EARLY_RAID_BUILDING_DAMAGE, EARLY_RAID_NIGHTS, GAME_DAY_TICKS, NEAR_START_CAMP_RING } from "./src/constants.js";
import { createRaidMob, earlyRaidBuildingMult, earlyRaidersGoHome, isEarlyRaidDay, raidDay, raidSizeForDay, spawnRaid } from "./src/raids.js";
import { spawnCampRaids } from "./src/warbands.js";
import { bloodNightMultiplier } from "./src/bloodnight.js";
import { resetWorld } from "./src/saves.js";
import { nearestTownTavern, tavernTip } from "./src/tavernTip.js";
import { startNegotiation, takeTurn } from "./src/recruit/negotiate.js";
import { mercenaryCandidates, tavernCandidates } from "./src/recruit/candidates.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const inClan0 = <T,>(fn: () => T): T => withClan(clans[0], fn);
const near = (d: number) => d >= NEAR_START_CAMP_RING[0] - 1 && d <= NEAR_START_CAMP_RING[1] + 1;

let camps = 0, taverns = 0;
for (const seed of [1, 2, 3, 4, 5, 6]) {
  await generateWorld(seed, (fn) => withClan(clans[0], fn));
  inClan0(() => {
    assert.equal(anyPlayerBuilding(), false, `seed ${seed}: nothing placed, nothing counted`);
    snapshotDirty.add(0); // a new world on the same clock: not the last map's cached snapshot
    const snap: ProgressionSnapshot = progressionSnapshot();
    for (const t of [TileType.KnightPost, TileType.Stables, TileType.SiegeWorkshop]) assert.ok(snap.locked[t]?.length, `seed ${seed}: ${TileType[t]} is locked at the start`);
    assert.deepEqual(snap.built, [], `seed ${seed}: no building counts as built`);
    const tc = state.townCenters[0], small = [...hearths.values()].filter((h) => h.campTemplate === "t1-captive-pen" && near(Math.hypot(h.x - tc.x, h.y - tc.y)));
    assert.ok(small.length <= 1);
    for (const h of small) {
      camps++;
      assert.equal([...mobs.values()].filter((m) => m.siteId === h.siteId).length, 2, "two guards");
      assert.equal(h.prisoners, 3, "three prisoners");
    }
    const t = nearestTownTavern();
    if (t) { taverns++; assert.ok(snap.next[0].includes(t.town) && tavernTip().includes(`${t.tiles} tiles`), "the tavern is the first hint"); }
  });
}
assert.ok(camps >= 5, `a prisoner camp on nearly every map (${camps} of 6)`);
assert.ok(taverns >= 5, `a tavern to point at on nearly every map (${taverns} of 6)`);
// The map of an older save still comes out as it was: 24 is the last version before the starter camp (25).
await generateWorld(1, (fn) => withClan(clans[0], fn), 24);
assert.ok(![...hearths.values()].some((h) => h.campTemplate === "t1-captive-pen"), "older maps get no new camp");
console.log(`PASS locks, first goal, starter camp (${camps}/6), tavern hint (${taverns}/6)`);

inClan0(() => {
  const tc = state.townCenters[0], at = { x: tc.x + 5, y: tc.y + 5 };
  // A placed site counts; so does the finished building.
  constructionSites.set(`${at.x},${at.y}`, { tx: at.x, ty: at.y } as never);
  assert.equal(anyPlayerBuilding(), true, "a placed site completes the first goal");
  constructionSites.clear();
  setTile(tileIndex(at.x, at.y), TileType.MasonsYard);
  assert.equal(anyPlayerBuilding(), true, "a finished building counts");

  // Mason: learns while carving, not while the yard has nothing to do.
  const c = spawnColonistForPost(at.x, at.y, "artisan");
  c.person = newPerson("immigrant");
  const xp = () => c.person!.xp?.mason ?? 0;
  state.progress.items.woodenMallet = [1, 0, 0];
  for (const id of ["stoneAxe", "stonePick", "stoneKnife", "millstone", "scythe", "shears"] as const) state.progress.items[id] = [1, 0, 0];
  const work = (seconds: number) => { for (let i = 0; i < seconds * TICK_RATE; i++) { updateArtisan(c); if (i % TICK_RATE === 0) updateWorkerXp(); } };
  state.cycleTick = 100;
  state.stock.rock = 100;
  work(60);
  assert.equal(xp(), 0, "the last 100 stone stay for building: nothing learnt");
  state.stock.rock = 10_000;
  const gold = state.stock.gold;
  work(600);
  assert.ok(xp() >= 300, `the Mason reaches level 3 (${Math.round(xp())} XP)`);
  assert.ok(state.stock.gold > gold && state.stock.rock >= 100, "spare stone sells, the reserve stays");
  colonists.delete(c.id);

  const r = (id: string) => PROGRESSION.recipes.find((q) => q.id === id) as Recipe;
  assert.equal(batchXp(r("woodenSpear"), 1), 6, "a 30 s piece teaches 6");
  assert.equal(batchXp(r("crushedIron"), 4), 6, "by the work, not the units");
  state.progress.items.charcoal = [50, 0, 0];
  state.progress.items.smelterTools = [1, 0, 0];
  state.stock.iron = BLOOMERY_IRON_RESERVE + 2;
  assert.equal(recipeReady(r("ironBloom")), false, "the Bloomery leaves the reserve alone");
  assert.equal(recipeReady(r("ironBloom"), true), true, "the player's own order may use it");
  state.stock.iron = BLOOMERY_IRON_RESERVE + 3;
  assert.equal(recipeReady(r("ironBloom")), true);
});
console.log("PASS Mason, idle work, iron reserve");

inClan0(() => {
  assert.deepEqual([1, 2, 3].map(militiaCountForLevel), [4, 6, 10]);
  const tc = state.townCenters[0];
  const raider = () => { const m = createRaidMob("goblin", { x: tc.x + 6, y: tc.y }, ""); m.groupId = null; m.passive = false; m.regimentId = "r1"; m.raidClan = 0; return m; };
  mobs.clear();
  let m = raider();
  EARLY_RAID_BUILDING_DAMAGE.forEach((share, day) => {
    state.cycleTick = GAME_DAY_TICKS * day + 10;
    assert.equal(earlyRaidBuildingMult(m), share, `night ${day + 1}`);
  });
  assert.ok(EARLY_RAID_BUILDING_DAMAGE.every((x, i, a) => x < 1 && (i === 0 || x > a[i - 1])), "bolder each night");
  assert.equal(earlyRaidBuildingMult({ ...m, raidClan: undefined }), 1, "only raiders are held back");
  state.cycleTick = GAME_DAY_TICKS * EARLY_RAID_NIGHTS;
  earlyRaidersGoHome();
  assert.equal(m.tactic, "leave", "dawn after the last light night: they go home");
  mobs.clear(); m = raider();
  assert.equal(earlyRaidBuildingMult(m), 1);
  assert.ok(isEarlyRaidDay(EARLY_RAID_NIGHTS - 1) && !isEarlyRaidDay(EARLY_RAID_NIGHTS));
  state.cycleTick = GAME_DAY_TICKS * (EARLY_RAID_NIGHTS + 1);
  earlyRaidersGoHome();
  assert.notEqual(m.tactic, "leave", "later raiders stay");
  mobs.clear();
  // A clan founded on day 20: raids of its own age first, the world's later; no Blood Night (day 20 is one) and no jump.
  colonists.clear();
  const young = Array.from({ length: 7 }, (_, d) => raidSizeForDay(d));
  state.clan.progress.settledDay = 20;
  assert.deepEqual(Array.from({ length: 5 }, (_, d) => raidSizeForDay(20 + d)), young.slice(0, 5), "a late village's first raids are first raids");
  assert.equal(raidDay(45), 45, "and later the world's");
  const late = Array.from({ length: 25 }, (_, d) => raidDay(20 + d));
  assert.ok(late.every((n, i) => i === 0 || (n > late[i - 1] && n - late[i - 1] <= 4)), `catches up steadily (${late})`);
  state.clan.progress.bloodRaid = undefined;
  state.cycleTick = GAME_DAY_TICKS * 20 + 100;
  assert.ok(bloodNightMultiplier(20, true) > 1, "day 20 is a Blood Night for the world");
  process.env.SWORN_BLOOD_NIGHT = "1";
  spawnRaid(20);
  assert.equal(state.clan.progress.bloodRaid, undefined, "but not for a village on its first night");
  assert.deepEqual(spawnCampRaids(20), [], "no camp raid either");
  mobs.clear(); raidGroups.clear();
  delete state.clan.progress.settledDay;
  colonists.clear(); // the people of every map generated above
  const sizes = Array.from({ length: 12 }, (_, d) => raidSizeForDay(d));
  assert.ok(sizes[0] <= 2 && sizes[4] <= 4, `small first raids (${sizes})`);
  assert.ok(sizes.every((n, i) => i === 0 || (n >= sizes[i - 1] && n - sizes[i - 1] <= 1)) && sizes[11] > sizes[5], `raids grow steadily, no jump (${sizes})`);
});
console.log("PASS first nights");

const who = (over: Partial<Candidate> = {}): Candidate => ({ ...tavernCandidates(7, "t", 0)[0], wage: undefined, asking: 100, want: "glory", traits: { greed: 50, loyalty: 50, faith: 10, fear: 10, ambition: 70, kinship: 10 }, ...over });
{
  const c = who(), n = startNegotiation(c, "p", 1);
  let last = "";
  for (const a of ["faith", "kin"] as const) last = takeTurn(c, n, a, null, 1).response;
  assert.equal(MAX_MISSES, 2); assert.equal(last, "walk_away", "two wrong reasons and they are gone");
  assert.equal(takeTurn(c, n, "pay", { upfront: 900, wage: 50 }, 3).response, "walk_away", "for good");
}
{
  const c = who({ wage: 8 }), n = startNegotiation(c, "p", 1);
  takeTurn(c, n, "glory", null, 1); takeTurn(c, n, "honest_story", null, 1);
  const t = takeTurn(c, n, "pay", { upfront: 150, wage: 0 }, 1);
  assert.equal(t.response, "counter"); assert.equal(t.wantsWage, 8, "a single payment is not enough");
  assert.equal(takeTurn(c, n, "pay", { upfront: 130, wage: 8 }, 1).response, "accept", "weekly pay settles it");
}
{
  const c = who(), n = startNegotiation(c, "p", 1);
  takeTurn(c, n, "pay", { upfront: 100, wage: 0 }, 1);
  assert.notEqual(takeTurn({ ...c }, { ...n, usedArgs: [...n.usedArgs] }, "glory", null, 1).response, "accept", "an offer taken back pays for nothing");
  assert.equal(takeTurn(c, n, "glory", null, 1, { upfront: 100, wage: 0 }).response, "accept", "one still held does");
}
assert.ok(mercenaryCandidates(3, "t", 0).every((c) => c.cls === "healer" ? (c.wage ?? 0) > 0 : !c.wage), "sellsword soldiers draw the army daily wage, healers ask weekly pay");
console.log("PASS recruits may refuse and want pay");
// Every trade counts as a kind of work: one that did not (carpenter, mason, boatwright until Q6.2) could not be taken off its post.
for (const prof of new Set(Object.values(PROGRESSION.stations))) assert.ok(PROFESSION_WORK[prof!], `${prof} is a kind of work`);
console.log("PASS every trade is a kind of work");
// Q6.1: two raided days of the scripted player (pacing-run.mts; the full runs are in the PACING file): the town works and stands.
{
  const r = await runPacing({ seed: 1, days: 2 });
  assert.ok(!r.fell && r.days.length === 2, "the town stands after two raids");
  assert.ok(r.days[1].people >= 6 && r.days[1].goldIn > 0 && r.milestones.copperOre && (r.milestones.bricks || r.milestones.charcoal), `it works: ${JSON.stringify(r)}`);
  players.clear();
  // Q6.2: a hurt soldier at home mends in about three days; away from town, or freshly hurt, he does not.
  const tc = state.townCenters[0];
  const man = (tiles: number) => {
    for (let r = 0; r < 60; r++) for (const s of [1, -1]) for (const dx of [tiles + r, -tiles - r]) {
      const c = spawnSoldierAt("militia", (tc.x + dx + 0.5) * 32, (tc.y + s * (r % 20) + 0.5) * 32, 0);
      if (c) { c.hp = 1; c.state = "idle"; return c; }
    }
    throw new Error("no open ground");
  };
  const rest = (seconds: number) => { for (let s = 0; s < seconds; s++) { state.cycleTick += TICK_RATE - (state.cycleTick % TICK_RATE); updateRooms(); } };
  const home = man(4), away = man(100), daySeconds = GAME_DAY_TICKS / TICK_RATE;
  rest(20);
  assert.equal(home.hp, 1, "not straight after a fight");
  rest(daySeconds * 1.5);
  assert.ok(home.hp > home.maxHp * 0.45 && home.hp < home.maxHp * 0.6, `about half well after a day and a half: ${home.hp} of ${home.maxHp}`);
  rest(daySeconds * 1.6);
  assert.equal(home.hp, home.maxHp, "whole after three");
  assert.equal(away.hp, 1, "not far from town");
}
console.log("PASS two scripted days; soldiers mend at home");
// New Game: the food and the first militia's gear are there (not only in the world made at boot).
await resetWorld("normal");
inClan0(() => {
  assert.equal(state.stock.grain, 160);
  assert.deepEqual([state.equipment.weapon[0], state.equipment.armour[0]], [4, 4], "four spears and four leather after New Game");
});
console.log("PASS New Game");
console.log("ALL PASS");
process.exit(0);
