// Q4.17 world news: over 20 simulated days with the towns out of sight, every town fall, siege, war and peace of the
// distant simulation (strife.ts) is in the log (chronicle.ts); a villager mentions one when asked for news and can say
// where, a tavern patron tells it too; news of one clan's own stays with that clan; wars are saved with the towns.
// In-process on seeded worlds.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, sites, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { updateChunkStates } = await import("./src/chunks.js");
const { updateAbstractWorld } = await import("./src/abstract.js");
const { settlementsDawn, standingTown } = await import("./src/diplomacy.js");
const { strifeDawn, strifeStats } = await import("./src/strife.js");
const { chronicleEntries } = await import("./src/chronicle.js");
const { newsHeard, restoreTidings } = await import("./src/tidings.js");
const { rumourTopics } = await import("./src/rumours.js");
const { converse } = await import("./src/conversation.js");
const { onFortKeepDestroyed, restoreSites, sitesForSave } = await import("./src/sites.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const hero = { id: "p", clan: 0, profileKey: "profile:p", x: 0, y: 0 } as unknown as Player;
let falls = 0, wars = 0;
for (const seed of [23, 11, 7]) {
  await generateWorld(seed, (fn) => withClan(clans[0], fn));
  restoreTidings(undefined);
  let last = chronicleEntries().at(-1)?.id ?? 0;
  const start = { ...strifeStats }, said: Record<string, number> = { fallen: 0, sieges: 0, wars: 0, peaces: 0 };
  const LOG = { fallen: /has fallen to raiders/, sieges: / besiege /, wars: /have gone to war/, peaces: /have made peace/ };
  for (let d = 0; d < 20; d++) {
    state.cycleTick += GAME_DAY_TICKS;
    updateChunkStates(true);
    updateAbstractWorld();
    // The chances are small: a siege, a fall and a war are made to happen on some days.
    withClan(clans[0], () => { settlementsDawn(); strifeDawn({ forceRaid: d === 4, forceSiege: d === 4, forceFall: d === 6, forceWar: d === 8 }); });
    for (const e of chronicleEntries()) if (e.id > last) for (const [k, re] of Object.entries(LOG)) if (re.test(e.text)) said[k]++;
    last = chronicleEntries().at(-1)?.id ?? last;
  }
  const did = Object.fromEntries(Object.keys(LOG).map((k) => [k, strifeStats[k as keyof typeof strifeStats] - start[k as keyof typeof start]]));
  falls += did.fallen; wars += did.wars;
  ok(JSON.stringify(said) === JSON.stringify(did), `seed ${seed}, 20 days: all in the log (${did.fallen} fallen, ${did.sieges} sieges, ${did.wars} wars, ${did.peaces} made peace)`);
}
ok(falls >= 3 && wars >= 3, `towns fell and went to war at all (${falls}, ${wars})`);

withClan(clans[0], () => {
  // A war now: saved with the towns, over after its days.
  strifeDawn({ forceWar: true });
  const a = [...sites.values()].find((s) => s.war)!;
  const kept = JSON.parse(JSON.stringify(sitesForSave()));
  restoreSites(kept);
  ok(sites.get(a.id)!.war?.foe === a.war!.foe && sites.get(a.war!.foe)!.war?.foe === a.id, "both towns' war survives a save");

  // Fresh news only from here on.
  restoreTidings(undefined);
  const town = [...sites.values()].find((s) => standingTown(s))!;
  onFortKeepDestroyed(town.id);
  ok(chronicleEntries().some((e) => e.text.startsWith(`${town.name} has fallen`)), "a town whose keep is destroyed is in the log too");
  const c = [...colonists.values()].find((x) => x.person && !x.person.child && (x.clan ?? 0) === 0)!;
  c.person!.village ??= { trait: "gossip", opinion: 0, reasons: [] } as never;
  ok(newsHeard(0).length === 0, "nobody at home has heard yet");
  state.cycleTick += GAME_DAY_TICKS;
  const told = converse(c, hero, "Any news?");
  ok(told.line.includes(`${town.name} has fallen`) && /from others/.test(told.line), `a villager mentions it: ${told.line}`);
  const where = converse(c, hero, "Where is that?");
  ok(/(walk away|very close)/.test(where.line), `and says where: ${where.line}`);
  const tc = state.townCenters[0], topic = rumourTopics(tc.x, tc.y, 0).find((t) => t.topic === "news")!;
  ok(topic.truth().includes(`${town.name} has fallen`) && topic.at!.x === town.keepX, `in the tavern: ${topic.truth()}`);
  ok(/we are next/.test(topic.lie().text), "a wrong rumour only adds danger");
  state.cycleTick += 6 * GAME_DAY_TICKS;
  ok(newsHeard(0).length === 0, "old news is forgotten");
});
console.log(`ALL PASS (${passed}; ${falls} falls, ${wars} wars)`);
process.exit(0);
