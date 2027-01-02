// The coach of the first day (server/src/coach.ts): every start walks its own steps, one done early is passed over, skip,
// off and restart work, the raid's step jumps the queue, the straw man takes blows, and the save keeps the place.
import assert from "node:assert/strict";
process.env.SWORN_COACH = "1";
import { TILE_SIZE, TileType, type StartId } from "@colony/shared/protocol";
import { COACH_PATH, sanitizeCoach } from "@colony/shared/coach";
import { attackSpec } from "@colony/shared/combatRules";
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { buildingHp, clans, mobs, players, raidGroups, state } = await import("./src/state.js");
const { setTileClan, withClan } = await import("./src/clans.js");
const { setTile } = await import("./src/chunks.js");
const { tileIndex } = await import("./src/tiles.js");
const { spawnColonistForPost } = await import("./src/colonists.js");
const { spawnSoldierAt } = await import("./src/creative.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { damageBuilding, healStructure, structureHp } = await import("./src/combat.js");
const { resolvePlacement } = await import("./src/construction.js");
const { resolvePlayerStrike } = await import("./src/worldPlayerStrike.js");
const { nearestTownTavern } = await import("./src/tavernTip.js");
const { lifeOf } = await import("./src/herolife.js");
const { spawnRaid } = await import("./src/raids.js");
const { damagePlayer } = await import("./src/combat.js");
await import("./src/downed.js");
const { coachView, noteCoach, startCoach } = await import("./src/coach.js");

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
const said: string[] = [];
const T = TILE_SIZE, tc = state.townCenters[0];
const hero = { id: "h", profileKey: "h", clan: 0, x: (tc.x + 2) * T, y: (tc.y + 2) * T, hp: 100, dead: false, view: null, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send(s: string) { said.push(s); } } };
const p = hero as never;
players.set("h", p);
const now = () => coachView(p, true).coach?.id;
const walk = (tiles: number) => { for (let i = 0; i < tiles; i++) { hero.x += i % 2 ? -T : T; now(); } };
const clear = (x: number, y: number) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setTile(tileIndex(x + dx, y + dy), TileType.Empty); };

withClan(clans[0], () => {
  assert.equal(now(), undefined, "no coach unless a new game starts one");
  startCoach(p);
  assert.equal(now(), "walk");
  walk(9);
  assert.equal(now(), "gather");
  lifeOf(p).skills.woodcutting = 1;
  assert.equal(now(), "bar");
  noteCoach(p, "fight"); noteCoach(p, "home");
  assert.equal(now(), "bar", "a step that must be done cannot be claimed");
  noteCoach(p, "bar");
  assert.equal(now(), "view");
  hero.view = { x: 0, y: 0, halfW: 1, halfH: 1 } as never;
  assert.equal(now(), "home");
  // Done early: work on food before a home stands. Both of its steps are passed over.
  spawnColonistForPost(tc.x + 7, tc.y + 5, "hunter");
  assert.equal(now(), "home");
  clear(tc.x + 6, tc.y + 6);
  setTile(tileIndex(tc.x + 6, tc.y + 6), TileType.House); setTileClan(tileIndex(tc.x + 6, tc.y + 6), 0);
  assert.equal(now(), "ground", "the job and food steps were done already");
  hero.view = null;
  assert.equal(now(), "goals");
  console.log("PASS walk, gather, read, go up, build, and back down; what was done early is passed over");

  const kept = sanitizeCoach(JSON.parse(JSON.stringify(lifeOf(p).coach)))!;
  assert.deepEqual(kept.done, lifeOf(p).coach!.done.slice().sort((a, b) => kept.done.indexOf(a) - kept.done.indexOf(b)), "kept in the save");
  assert.equal(sanitizeCoach({ done: ["nonsense", "walk"], hits: "x", dummy: [1] })!.done.join(), "walk");
  lifeOf(p).coach = kept;
  assert.equal(now(), "goals");
  noteCoach(p, "goals");
  const tavern = nearestTownTavern();
  if (tavern) {
    assert.equal(now(), "tavern");
    assert.deepEqual(coachView(p, true).coach!.at, { x: tavern.x, y: tavern.y });
    const at = { x: hero.x, y: hero.y };
    Object.assign(hero, { x: (tavern.x + 3) * T, y: tavern.y * T });
    assert.equal(now(), "arm");
    Object.assign(hero, at);
  }
  assert.equal(now(), "arm");
  spawnSoldierAt("militia", hero.x, hero.y, 0, {});
  assert.equal(now(), "fight");
  console.log("PASS saved and loaded in the middle, the tavern and the first soldier tick");

  const d = coachView(p, true).coachDummy!;
  assert.ok(d && state.tiles[tileIndex(d[0], d[1])] === TileType.Empty && Math.hypot(d[0] - tc.x, d[1] - tc.y) < 13, "the straw man stands near the Town Center");
  Object.assign(hero, { x: (d[0] + 0.5) * T - 20, y: (d[1] + 0.5) * T });
  const hits = () => coachView(p, true).coach?.count?.[0];
  assert.equal(resolvePlayerStrike(p, attackSpec("sword", false, false, Math.PI, 1), 1), false, "a swing the other way misses it");
  assert.equal(hits(), 0);
  for (let i = 0; i < 4; i++) assert.equal(resolvePlayerStrike(p, attackSpec("sword", false, false, 0, 1), 1), true);
  assert.equal(hits(), 3);
  // Built over: it moves.
  setTile(tileIndex(d[0], d[1]), TileType.PropCrate);
  assert.notDeepEqual(coachView(p, true).coachDummy, d);
  noteCoach(p, "skip");
  assert.equal(coachView(p, true).coachDummy, undefined, "it goes when the step is over");
  console.log("PASS the straw man takes three blows, moves out of a building's way and goes when its step ends");

  // The raid. Beaten in it: not survived.
  assert.equal(now(), "night");
  spawnRaid(1);
  assert.equal(now(), "dawn");
  hero.hp = 1;
  damagePlayer(p, 500);
  assert.ok(hero.dead);
  hero.dead = false; hero.hp = 100;
  state.cycleTick += GAME_DAY_TICKS;
  assert.equal(now(), "dawn", "a raid that beat the hero does not count");
  mobs.clear(); raidGroups.clear();
  spawnRaid(2);
  state.cycleTick += GAME_DAY_TICKS;
  said.length = 0;
  assert.equal(now(), undefined);
  assert.ok(said.some((s) => s.includes("first raid")), "it says goodbye");
  assert.equal(lifeOf(p).coach!.off, true);
  console.log("PASS a raid that beats the hero does not count; the next one ends the coach");

  noteCoach(p, "restart");
  assert.equal(now(), "walk", "again from the guide");
  walk(9);
  assert.equal(now(), "bar", "what this world has seen done is passed over");
  // A raid on its way goes before everything else.
  delete state.progress.firstRaid;
  const was = state.cycleTick;
  state.cycleTick = Math.floor(was / GAME_DAY_TICKS) * GAME_DAY_TICKS + Math.floor(GAME_DAY_TICKS * 0.9);
  lifeOf(p).coach!.done = lifeOf(p).coach!.done.filter((s) => s !== "night");
  const urgent = now();
  assert.ok(urgent === "bar" || urgent === "night");
  noteCoach(p, "off");
  assert.equal(now(), undefined);
  noteCoach(p, "bar"); noteCoach(p, "skip");
  assert.equal(now(), undefined, "off stays off");

  // The other starts.
  for (const start of ["wanderer", "knight", "exile"] as StartId[]) {
    state.rules.start = start;
    startCoach(p);
    const c = lifeOf(p).coach!;
    c.done = [...COACH_PATH[start]].filter((s) => s === "gather" || s === "hunt");
    walk(10);
    const seen = [now()];
    if (start === "knight") { noteCoach(p, "troops"); noteCoach(p, "skip"); seen.push(now()); }
    if (start === "exile") {
      const x = tc.x + 6, y = tc.y + 6;
      resolvePlacement(x, y, TileType.House, TileType.Empty);
      damageBuilding(x, y, 5);
      startCoach(p); walk(10);
      assert.equal(now(), "repair");
      assert.deepEqual(coachView(p, true).coach!.at, { x, y });
      healStructure(x, y, 1e6);
      assert.equal(structureHp(x, y)!.hp, structureHp(x, y)!.max);
      seen.push(now());
    }
    assert.ok(seen.at(-1) === "bar", `${start}: ${seen}`);
  }
  state.rules.start = undefined;
  state.creative = true;
  delete lifeOf(p).coach;
  startCoach(p); noteCoach(p, "restart");
  assert.equal(now(), undefined, "none in a creative world");
  console.log("PASS skip, off and restart; a Wanderer, a Knight and an Exiled lord have their own openings; none in creative");
});
process.exit(0);
