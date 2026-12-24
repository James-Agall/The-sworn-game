// Q4b.1 a world of regions (worldMap.ts, shared campaign.ts), in-process: a new Colossal world has 64 named regions of
// different land that cover it without gaps, and the world map shows the clan's town, the towns and camps it has sighted
// (no others) and the host; smaller worlds have fewer. With SWORN_SAVE and COLONY_SAVE_DIR set to a folder
// holding a COPY of a slot1.json, that save is loaded instead and nothing in the file may be lost.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const SAVE = process.env.SWORN_SAVE;
process.env.COLONY_WORLD_SIZE ??= SAVE ? "160" : "2048";
const { LANDS, landOfCode, regionGrid, regionIndexAt } = await import("@colony/shared/campaign");
const { TILE_SIZE } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld, setWorldSize } = await import("./src/worldgen.js");
const { clans, colonists, sites, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { campaignRegions, regionAt, worldMapSnapshot } = await import("./src/worldMap.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const hero = () => ({ id: "p", clan: 0, profileKey: "profile:p", x: (state.townCenters[0].x + 0.5) * TILE_SIZE, y: (state.townCenters[0].y + 3.5) * TILE_SIZE }) as unknown as Player;
function whole() {
  const W = state.WORLD_TILES_X, H = state.WORLD_TILES_Y, rs = campaignRegions(), { columns, rows } = regionGrid(W, H);
  assert.equal(rs.length, columns * rows);
  assert.equal(rs.reduce((n, r) => n + (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1), 0), W * H, "regions cover the world once");
  for (const r of rs) for (const [x, y] of [[r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1]]) assert.equal(regionIndexAt(W, H, x, y), r.id, "a region's corners are its own");
  assert.equal(new Set(rs.map((r) => r.name)).size, rs.length, "no name twice");
  return rs;
}
if (SAVE) {
  const { readSave } = await import("./src/saves.js");
  const file = JSON.parse(readFileSync(`${SAVE}/slot1.json`, "utf8")), f = file.state;
  assert.equal(await readSave("slot1"), null, "it loads");
  const rs = whole();
  ok(true, `slot1 (version ${file.version}) loads into a ${state.WORLD_TILES_X} x ${state.WORLD_TILES_Y} world of ${rs.length} regions: ${rs.map((r) => r.name).join(", ")}`);
  const lost = (what: string, had: string[], has: Set<string>) => { const gone = had.filter((x) => !has.has(x)); ok(!gone.length, `${had.length} ${what}, none lost${gone.length ? `: ${gone.join()}` : ""}`); };
  lost("people", f.colonists.map((c: any) => c.id), new Set(colonists.keys()));
  lost("towns and camps", f.sites.map((s: any) => s.id), new Set(sites.keys()));
  lost("Town Centers", f.townCenters.map((t: any) => `${t.x},${t.y}`), new Set(state.townCenters.map((t) => `${t.x},${t.y}`)));
  const less = Object.entries(f.stock as Record<string, number>).filter(([k, v]) => v > 0 && ((state.stock as any)[k] ?? 0) < v);
  ok(!less.length, `stores as saved${less.length ? `, less of ${JSON.stringify(less)} now ${less.map(([k]) => (state.stock as any)[k])}` : ""}`);
  const m = worldMapSnapshot(hero());
  ok(m.places.filter((p) => p.kind !== "home").length === [...sites.values()].filter((s) => s.sighted && !s.cleared && !s.captured).length, `the world map shows its ${m.places.length} known places`);
}
if (!SAVE) {
  await generateWorld(4242, (fn) => withClan(clans[0], fn));
  const rs = whole(), lands = new Set(rs.map((r) => r.land));
  ok(rs.length === 64 && lands.size >= 3, `a Colossal world: ${rs.length} regions, ${[...lands].join(", ")} (${rs.slice(0, 5).map((r) => r.name).join(", ")}...)`);
  const m = worldMapSnapshot(hero());
  ok(m.land.length === m.cellColumns * (state.WORLD_TILES_Y / 32) && [...m.land].every((c) => LANDS.includes(landOfCode(c))), `${m.land.length} map cells`);
  const all = [...sites.values()], unseen = m.places.filter((p) => p.kind !== "home").length, seen = all.filter((s) => s.sighted && !s.cleared && !s.captured).length;
  ok(unseen === seen && all.length > 100, `of ${all.length} towns and camps only the ${seen} sighted are shown`);
  const town = all.find((s) => s.faction === "human" && !s.sighted)!, camp = all.find((s) => s.faction !== "human" && !s.sighted)!;
  town.sighted = camp.sighted = true;
  const n = worldMapSnapshot(hero());
  ok(n.places.some((p) => p.id === town.id && p.kind === "town" && p.tier === "neutral") && n.places.some((p) => p.id === camp.id && p.kind === "camp" && p.faction === camp.faction), `once sighted, ${town.name} and ${camp.name} are on it`);
  ok(m.places.filter((p) => p.kind === "home").length === 1 && m.host.region === regionAt(state.townCenters[0].x, state.townCenters[0].y).id, `your town and your host, in ${rs[m.host.region].name}`);
  ok(JSON.stringify(m).length < 60000, `the map is ${Math.round(JSON.stringify(m).length / 1024)} KB`);
  const names = rs.map((r) => r.name).join();
  setWorldSize(512);
  await generateWorld(4242, (fn) => withClan(clans[0], fn));
  ok(whole().length === 4 && campaignRegions().map((r) => r.name).join() !== names, "a Giant world has 4");
}
console.log(`ALL PASS (${passed})`);
process.exit(0);
