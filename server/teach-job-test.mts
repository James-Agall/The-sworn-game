// Q3.15: the hero teaches a job. A villager who takes over a work type the hero has done often (hero skill level 2+)
// starts faster than one given a job the hero never did, the bonus fades as they earn their own XP, and a notice names
// who took it over. In-process on a seeded world, no server.
import assert from "node:assert/strict";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { newPerson, spawnVillager, staffPost } from "./src/colonists.js";
import { heroProfileFor } from "./src/heroes.js";
import { tileIndex } from "./src/tiles.js";
import { skillSpeed, taughtBonus } from "./src/work.js";
import { TileType } from "@colony/shared/protocol";
import { NEED_MAX } from "@colony/shared/herolife";
import { TEACH_BONUS_PER_LEVEL, TEACH_FADE_XP } from "@colony/shared/work";
import type { Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(11, (fn) => withClan(clans[0], fn));
const clan = clans[0];

// A hero with 700 woodcutting XP (level 4) and no mining; its notices land here.
const events: string[] = [];
const prof = heroProfileFor("teach-test");
prof.heroName = "Aldric";
prof.life = { pack: {}, food: NEED_MAX, rest: NEED_MAX, skills: { woodcutting: 700 }, flags: {}, builds: [] };
players.set("p", {
  clan: clan.id, profileKey: "teach-test",
  socket: { readyState: 1, OPEN: 1, send: (m: string) => { const e = JSON.parse(m); if (e.type === "event") events.push(e.text); } },
} as unknown as Player);

withClan(clan, () => {
  const tc = state.townCenters[0];
  const at = (dx: number, tile: TileType) => {
    const x = tc.x + dx, y = tc.y + 6;
    state.tiles[tileIndex(x, y)] = tile;
    return { x, y };
  };
  const wood = at(8, TileType.LumberjackPost), mine = at(10, TileType.IronMinePost);
  spawnVillager(tc, newPerson("start")); spawnVillager(tc, newPerson("start"));
  const lumberjack = staffPost(wood.x, wood.y, "lumberjack")!;
  assert.ok(lumberjack, "the lumberjack post is staffed by a villager");
  const miner = staffPost(mine.x, mine.y, "ironMiner")!;
  assert.ok(miner, "the mine post is staffed by a villager");

  const taught = skillSpeed(lumberjack, "woodcutting"), untaught = skillSpeed(miner, "mining");
  assert.ok(taught > untaught * 1.3, `taught ${taught} should beat untaught ${untaught} by about +45%`);
  assert.ok(Math.abs(taughtBonus(lumberjack.person, "woodcutting") - TEACH_BONUS_PER_LEVEL * 3) < 1e-9);
  assert.equal(taughtBonus(miner.person, "mining"), 0);
  assert.ok(events.some((e) => e === `${lumberjack.person!.name} takes over the woodcutting from Aldric, who taught them`), `notice shown: ${events}`);
  assert.ok(!events.some((e) => e.startsWith(miner.person!.name)), "no notice for the untaught job");

  // The head start fades as the villager earns their own XP.
  lumberjack.person!.xp = { woodcutter: TEACH_FADE_XP / 2 };
  assert.ok(Math.abs(taughtBonus(lumberjack.person, "woodcutting") - TEACH_BONUS_PER_LEVEL * 3 / 2) < 1e-9);
  lumberjack.person!.xp = { woodcutter: TEACH_FADE_XP };
  assert.equal(taughtBonus(lumberjack.person, "woodcutting"), 0);
});
console.log("teach-job-test ok");
