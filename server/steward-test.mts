// Q4b.4 The steward (steward.ts, stewardOrders.ts, stewardWords.ts), in-process: orders read from plain words with the
// language model off, repeated back and given only on a yes; five days away under each objective with the town running;
// each spends on something else; a raid is fought and reported; the order survives a save.
import assert from "node:assert/strict";
process.env.COLONY_WORLD_SIZE ??= "512";
const { TICK_RATE, TILE_SIZE, TileType } = await import("@colony/shared/protocol");
const { loadCampTemplates } = await import("./src/camps.js");
const { loadBuildingTemplates } = await import("./src/buildingTemplates.js");
const { loadSettlementTemplates } = await import("./src/settlementTemplates.js");
const { loadSiteTemplates } = await import("./src/siteTemplates.js");
const { generateWorld } = await import("./src/worldgen.js");
const { clans, colonists, constructionSites, mobs, players, state } = await import("./src/state.js");
const { withClan } = await import("./src/clans.js");
const { findAdjacentWalkable } = await import("./src/pathfinding.js");
const { GAME_DAY_TICKS } = await import("./src/constants.js");
const { tileIndex } = await import("./src/tiles.js");
const { setTile } = await import("./src/chunks.js");
const { buildingLevel } = await import("./src/state.js");
const { spawnHeroColonist } = await import("./src/heroes.js");
const { newPerson, spawnColonistForPost } = await import("./src/colonists.js");
const { setPartyRole } = await import("./src/partyLife.js");
const { handleDialogueChoice, handleTypedTalk, startTalk } = await import("./src/herolife.js");
const { readOrder } = await import("./src/stewardWords.js");
const { handleStewardOrder, stewardView } = await import("./src/stewardOrders.js");
const { computeColonyHappiness, colonyHappinessParts } = await import("./src/colonists.js");
const { isSoldierKind } = await import("./src/unitKinds.js");
const { applyWorld, saveFileFor, saveText } = await import("./src/saves.js");
const { stepSimulation } = await import("./src/sim.js");
type Player = import("./src/types.js").Player;

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };

// ---- the words ----
const is = (said: string, kind: string, objective?: string, pending?: "army" | "taxes") => {
  const w = readOrder(said, pending) as { kind: string; objective?: string };
  assert(w.kind === kind && w.objective === objective, `"${said}"${pending ? ` (asked: ${pending})` : ""} read as ${w.kind} ${w.objective ?? ""}`);
};
is("Focus on the army", "order", "army"); is("spend our gold on the army", "order", "army"); is("train more archers please", "order", "army");
is("Raise taxes!", "order", "taxes"); is("fill the treasury", "order", "taxes"); is("Work on the industry.", "order", "industry"); is("build up the farms", "order", "industry");
is("only repairs, please", "order", "steady");
is("army or taxes, you choose", "unclear"); is("don't raise taxes", "unclear"); is("look after the town", "unclear"); is("soldiers instead of taxes", "unclear");
is("How is the army?", "report"); is("what happened while I was away?", "report"); is("nice weather", "chat");
is("What does the town need?", "needs"); is("what should we build next", "needs"); is("I need your advice", "needs");
is("yes", "yes", undefined, "army"); is("Aye, the army", "yes", undefined, "army"); is("yes, but not yet", "unclear", undefined, "army");
is("no", "no", undefined, "army"); is("no, taxes", "order", "taxes", "army"); is("hmm", "unclear", undefined, "army");
ok(true, "24 lines are read as orders, answers, questions, or unclear");

// ---- the town ----
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
await generateWorld(4242, (fn) => withClan(clans[0], fn));
const clan = clans[0], home = state.townCenters[0], start = findAdjacentWalkable(home.x, home.y)!, said: string[] = [];
let line = "", choices: string[] = [];
const p = {
  id: "p", clan: 0, profileKey: "profile:p", x: (start.x + 0.5) * TILE_SIZE, y: (start.y + 0.5) * TILE_SIZE, hp: 100, dead: false, input: { dx: 0, dy: 0 }, view: null,
  attackCooldownTicks: 0, poisonTicksRemaining: 0, color: 0, creativeGod: true,
  socket: { readyState: 1, OPEN: 1, send: (t: string) => { const m = JSON.parse(t); if (m.type === "event") said.push(m.text); if (m.type === "dialogue" && m.dialogue) { line = m.dialogue.text; choices = m.dialogue.choices.map((c: { label: string }) => c.label); } } },
} as unknown as Player;
players.set(p.id, p);
state.testRaidsDisabled = true;
const near = { x: p.x, y: p.y }, far = { x: home.x > 256 ? 20 : 490, y: home.y > 256 ? 20 : 490 };
const place = (t: number, dx: number, dy: number) => {
  for (let r = 0; r < 12; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const at = { x: home.x + dx + x, y: home.y + dy + y };
    if (state.tiles[tileIndex(at.x, at.y)] === TileType.Empty) { setTile(tileIndex(at.x, at.y), t as never); return at; }
  }
  throw new Error("no open ground");
};
const ana = withClan(clan, () => {
  // Each on the nearest open ground; the woodcutters among the trees.
  const camp = place(TileType.LumberjackPost, 9, 0); place(TileType.BarnPost, -9, 0); place(TileType.MilitiaPost, 0, 9);
  for (let i = 0; i < 2; i++) spawnColonistForPost(camp.x, camp.y, "lumberjack");
  for (let i = 0; i < 18; i++) { const v = spawnColonistForPost(home.x, home.y, "villager"); v.person ??= newPerson("immigrant"); }
  Object.assign(state.stock, { wood: 900, rock: 900, iron: 300, grain: 3000, meat: 500, fruit: 500, gold: 600, tools: 50 });
  const h = spawnHeroColonist("ana", "Ana", "champion", home.x + 2, home.y + 3);
  assert(setPartyRole(clan, "steward", h.id).ok);
  return h;
});

// ---- talking, the model off ----
const talk = () => { p.x = ana.x + 20; p.y = ana.y; startTalk(p, { role: "villager", name: "Ana", d: 0, colonist: ana }); };
const say = async (text: string) => { await new Promise((r) => setTimeout(r, 3050)); await handleTypedTalk(p, text); };
const objective = () => stewardView(clan)!.objective;
talk();
ok(choices.includes("Put the army first.") && choices.includes("Raise taxes."), line);
await say("See to the town while I am gone");
ok(/not sure/.test(line) && objective() === "steady", `an unclear order: ${line}`);
await say("focus on the army");
ok(/You want the army put first/.test(line) && /Is that your order/.test(line) && objective() === "steady", `"focus on the army": ${line}`);
await say("yes");
ok(/It will be done/.test(line) && objective() === "army", `yes: ${line}`);
talk();
handleDialogueChoice(p, choices.indexOf("Raise taxes."));
ok(/tax the households/.test(line) && objective() === "army", "the menu's order is repeated back too");
handleDialogueChoice(p, choices.findIndex((c) => c.startsWith("No")));
ok(objective() === "army", "and a no changes nothing");

// ---- F26: what the town needs most ----
await import("./src/stewardAdvice.js");
const asks = () => { talk(); handleDialogueChoice(p, choices.indexOf("What does the town need most?")); return line; };
const stock = structuredClone(state.stock), people = [...colonists.values()];
Object.assign(state.stock, { grain: 5, meat: 0, fruit: 0 });
ok(/^"What we need most: food\. The stores hold/.test(asks()), `short of food: ${line}`);
Object.assign(state.stock, stock);
const free = people.filter((c) => c.kind === "villager");
for (const c of free) c.kind = "farmer";
ok(/need most: workers\./.test(asks()), `nobody free: ${line}`);
Object.assign(state.stock, { grain: 5, meat: 0, fruit: 0 });
ok(/need most: food\..*After that: workers/.test(asks()), `short of both, food comes first: ${line}`);
Object.assign(state.stock, stock);
for (const c of free) c.kind = "villager";
state.stock.wood = 3;
ok(!/need most: (food|workers)/.test(asks()) && /wood/i.test(line), `short of wood: ${line}`);
Object.assign(state.stock, stock);
await say("what does the town need?");
ok(!/not sure|order/.test(line) && line.length > 20, `asked in words: ${line}`);

// ---- five days away under each objective ----
const run = (ticks: number) => { for (let i = 0; i < ticks; i++) stepSimulation(); };
const soldiers = () => [...colonists.values()].filter((c) => isSoldierKind(c.kind)).length;
const levels = () => { let n = home.level; for (const v of buildingLevel.values()) n += v; return n; };
// DAYS=5 for five days each (2.5 minutes); shorter by default.
const DAYS = Number(process.env.DAYS ?? 0);
const raiders = () => [...mobs.values()].filter((m) => m.hp > 0 && m.groupId && Math.hypot(m.x / TILE_SIZE - home.x, m.y / TILE_SIZE - home.y) < 60).map((m) => m.id);
const spell = (o: "industry" | "army" | "taxes", days: number, raid = false) => {
  handleStewardOrder(p, o, undefined);
  assert(objective() !== o || o === "army", "nothing before the yes");
  handleStewardOrder(p, undefined, true);
  p.x = far.x * TILE_SIZE; p.y = far.y * TILE_SIZE;
  withClan(clan, () => Object.assign(state.stock, { wood: 900, rock: 900, iron: 300, grain: 3000, gold: 600 }));
  const was = { gold: state.stock.gold, soldiers: soldiers(), levels: levels(), said: said.length };
  let mood = 0, made = 0, wood = state.stock.wood;
  const met = new Set<string>();
  for (let d = 0; d < (DAYS || days); d++) {
    // The game's own raids, once the garrison stands.
    state.testRaidsDisabled = !raid || d < 2;
    for (let i = 0; i < GAME_DAY_TICKS; i++) { stepSimulation(); if (i % 100 === 0) for (const id of raiders()) met.add(id); if (state.stock.wood > wood) made += state.stock.wood - wood; wood = state.stock.wood; }
    mood = withClan(clan, () => colonyHappinessParts().taxes);
  }
  const beaten = [...met].filter((id) => !mobs.has(id)).length;
  const work = structuredClone(clan.progress.steward!), heard = said.slice(was.said);
  state.testRaidsDisabled = true;
  p.x = near.x; p.y = near.y; run(TICK_RATE + 1);
  return { met: met.size, beaten, work, heard, mood, made, gold: state.stock.gold - was.gold, soldiers: soldiers() - was.soldiers, levels: levels() - was.levels, home: said.findLast((s) => /welcomes you home/.test(s)) };
};
const t0 = Date.now();
const a = spell("industry", 2);
ok(a.work.tally.upgrades > 0 && !a.work.tally.soldiers && !a.work.tally.tax && a.levels + constructionSites.size > 0, `industry: ${a.home}`);
ok(a.made > 0 && a.heard.filter((s) => /sends word/.test(s)).length >= 1, `the town made ${Math.round(a.made)} wood; ${a.heard.find((s) => /sends word/.test(s))}`);
const b = spell("army", 5, true);
ok(b.work.tally.soldiers > 0 && b.soldiers > 0 && !b.heard.some((l) => /sends word/.test(l) && /upgrade begun on the (?!Militia)/.test(l)) && !b.work.tally.tax, `army: ${b.home} ${b.soldiers} more under arms, ${b.heard.filter((l) => /sends word/.test(l)).join(" | ")}`);
ok((home.garrisonWant ?? 0) >= b.work.tally.soldiers, `the garrison is to be ${home.garrisonWant}`);
ok(b.met > 0 && b.beaten > 0, `raiders came to the town: ${b.met}, ${b.beaten} of them gone again, ${b.soldiers} of ${b.work.tally.soldiers} new soldiers standing`);
ok(b.work.log.some((l) => /raiders|Dawn/.test(l.text)), `the raid is reported: ${b.work.log.find((l) => /raiders|Dawn/.test(l.text))?.text}`);
const c = spell("taxes", 2);
ok(c.work.tally.tax > 0 && !c.work.tally.upgrades && !c.work.tally.soldiers && c.mood < 0, `taxes: ${c.home} Mood ${c.mood}`);
ok(withClan(clan, () => colonyHappinessParts().taxes === 0 && computeColonyHappiness() >= 0), "home again, the taxes stop");
console.log(`(away in all for ${Math.round((Date.now() - t0) / 1000)} s)`);

// ---- off with the host, and saved ----
withClan(clan, () => { const s = colonists.get(ana.id)!; s.follow = p.profileKey; });
ok(/with the host/.test(stewardView(clan)!.problem ?? ""), stewardView(clan)!.problem!);
const file = JSON.parse(saveText(withClan(clan, () => saveFileFor("slot1"))));
await applyWorld(file.state);
ok(clans[0].progress.steward?.objective === "taxes" && clans[0].progress.steward.log.length > 0, "a save keeps the order and the reports");
console.log(`ALL PASS (${passed})`);
process.exit(0);
