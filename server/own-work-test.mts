// Q5.12 the hero's own work and the first winter: E held beside a site builds it, says where and how far, teaches
// Building and tires; a tree's bar counts all its chops; the winter check gives days, its notice comes before the snow.
import assert from "node:assert/strict";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { TILE_SIZE, TileType } from "@colony/shared/protocol";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { generateWorld } from "./src/worldgen.js";
import { clans, colonists, constructionSites, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { newPerson, spawnColonistForPost } from "./src/colonists.js";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { startConstruction, updateConstructionSites } from "./src/construction.js";
import { handleGatherStop, handleInteract, lifeOf, lifeSnapshot, updateHeroLife } from "./src/herolife.js";
import { progressionSnapshot } from "./src/progression.js";
import { addItem, snapshotDirty } from "./src/items.js";
import { setCalendar, updateCalendar } from "./src/calendar.js";
import { calendarNow } from "./src/today.js";
import type { Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(1, (fn) => withClan(clans[0], fn));
const events: string[] = [];
withClan(clans[0], () => {
  // Bare ground round the hero, away from the town's people.
  const tc = state.townCenters[0], hx = tc.x + 9, hy = tc.y + 9;
  for (let y = hy - 3; y <= hy + 3; y++) for (let x = hx - 3; x <= hx + 3; x++) setTile(tileIndex(x, y), TileType.Empty);
  colonists.clear();
  const p = { id: "h", profileKey: "h", clan: 0, dead: false, hp: 100, x: (hx + 0.5) * TILE_SIZE, y: (hy + 0.5) * TILE_SIZE, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0, poisonTicksRemaining: 0,
    socket: { readyState: 1, OPEN: 1, send: (s: string) => { const m = JSON.parse(s); if (m.type === "event") events.push(m.text); } } } as unknown as Player;
  players.set("h", p);
  const life = lifeOf(p), step = (n: number) => { for (let i = 0; i < n; i++) { state.cycleTick++; updateHeroLife(); updateConstructionSites(); } };
  const work = () => lifeSnapshot(p).gather;

  startConstruction(hx + 1, hy, TileType.House, TileType.Empty, false);
  const site = [...constructionSites.values()][0], energy = life.energy ?? 100, xp = life.skills.building ?? 0;
  step(40);
  assert.equal(site.progress, 0, "nobody works on it by itself");
  handleInteract(p, { tx: hx + 1, ty: hy });
  step(80);
  const seen = work()!;
  assert.deepEqual(seen.work, { act: "build", tx: hx + 1, ty: hy });
  assert.ok(site.progress > 40 && Math.abs(seen.p - site.progress / site.totalTicks) < 0.02, `${site.progress} of ${site.totalTicks}`);
  assert.ok((life.skills.building ?? 0) > xp, "it teaches Building");
  assert.ok((life.energy ?? 100) < energy, "and tires");
  handleGatherStop(p);
  const at = site.progress; step(20);
  assert.ok(site.progress === at && !work(), "letting go of E stops");
  handleInteract(p); p.input.dx = 1; step(1); p.input.dx = 0; step(5);
  assert.equal(work(), undefined, "walking off stops");
  // A builder at his elbow: facing the site E builds, facing away E talks to them.
  const mate = spawnColonistForPost(hx, hy + 1, "villager"); mate.person = newPerson("immigrant"); mate.x = p.x; mate.y = p.y + 20;
  handleInteract(p, { tx: hx + 1, ty: hy }); step(5);
  assert.equal(work()?.work?.act, "build", "facing the site");
  handleGatherStop(p); handleInteract(p, { tx: hx - 1, ty: hy }); step(5);
  assert.equal(work(), undefined, "facing away: a talk");
  colonists.delete(mate.id);
  life.energy = 100;
  handleInteract(p); step(site.totalTicks * 3);
  assert.equal(state.tiles[tileIndex(hx + 1, hy)], TileType.House, "the hero alone can finish a house");
  assert.equal(work(), undefined);
  console.log("PASS E held beside a site builds it: progress, skill, energy, and it stops when let go, walked off or done");

  setTile(tileIndex(hx + 1, hy), TileType.Empty);
  setTile(tileIndex(hx, hy - 1), TileType.Tree);
  addItem("stoneAxe", 1);
  life.energy = 100;
  handleInteract(p);
  const ps: number[] = [];
  for (let i = 0; i < 2000 && work(); i++) { assert.equal(work()!.work?.act, "chop"); ps.push(work()!.p); step(4); }
  assert.ok(ps.length > 5 && ps.every((v, i) => i === 0 || v >= ps[i - 1]) && ps.at(-1)! > 0.9, "a tree's bar only fills, over all its chops");
  assert.ok((life.pack.wood ?? 0) > 0);
  console.log("PASS a tree's bar runs from the first chop to the fall");

  const check = () => { snapshotDirty.add(0); return progressionSnapshot().winterCheck; };
  const first = check()!;
  assert.equal(calendarNow().year, 1);
  assert.equal(first.snowIn, 21 - calendarNow().dayOfYear);
  assert.deepEqual(first.lines.map((l) => l.label), ["Food", "Firewood", "Warm clothes"]);
  assert.ok(/\d day/.test(first.lines[0].text) || first.lines[0].text === "nobody to feed");
  assert.ok(!first.lines[2].ok, first.lines[2].text);
  console.log("PASS a new game shows the winter check: " + first.lines.map((l) => `${l.label} ${l.text}`).join(" | "));
  updateCalendar();
  events.length = 0;
  let notice = -1, snow = -1;
  for (let d = 0; d < 24 && snow < 0; d++) {
    state.cycleTick += GAME_DAY_TICKS;
    updateCalendar();
    if (notice < 0 && events.some((e) => e.startsWith("The first snow comes in 2 days"))) notice = calendarNow().dayOfYear;
    if (events.some((e) => e.startsWith("Winter begins"))) snow = calendarNow().dayOfYear;
  }
  assert.equal(events.filter((e) => e.startsWith("The first snow")).length, 1);
  assert.ok(notice === 19 && snow === 21, `notice on day ${notice}, winter on ${snow}`);
  assert.ok(events.find((e) => e.startsWith("The first snow"))!.includes("warm clothes"), "it says what is short");
  assert.equal(check()!.snowIn, 0);
  state.stock.wood = 5000; addItem("coat", 5);
  const ready = check()!;
  assert.ok(ready.lines[2].ok, `coats in store count: ${ready.lines[2].text}`);
  setCalendar(0, 1, 2);
  assert.equal(check(), undefined, "gone after the first winter");
  console.log("PASS the notice comes two days before the first snow, once, and the check goes after the first winter");
});
process.exit(0);
