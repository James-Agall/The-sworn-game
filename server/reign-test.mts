// Q7.5: npm test -- reign-test : every achievement unlocks in a scripted game, and a hero's death ends the reign with its
// summary (years ruled, people, battles, a timeline). In-process.
import assert from "node:assert/strict";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { clans, colonists, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { resetWorld } from "./src/saves.js";
import { addItem, itemCount, takeItem } from "./src/items.js";
import { seedDice } from "./src/repeatable.js";
import type { Player } from "./src/types.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { ACHIEVEMENTS, ACHIEVEMENT_IDS, type AchievementId } from "@colony/shared/reign";
import { FISH } from "@colony/shared/fish";
import { DAYS_PER_YEAR, WINTER } from "@colony/shared/calendar";
import { TileType as T } from "@colony/shared/protocol";
import { setTile } from "./src/chunks.js";
import { tileIndex } from "./src/tiles.js";
import { evaluateGoals } from "./src/goals.js";
import { familyOf } from "./src/family.js";
import { heroProfileOf } from "./src/heroes.js";
import { newPerson } from "./src/colonists.js";
import { onHeroDeath, handleChooseHeir } from "./src/people.js";
import { spawnSoldierAt } from "./src/creative.js";
import { noteDeath, reignOf, sanitizeReign } from "./src/reignLog.js";
import "./src/reign.js";
import { calendarNow } from "./src/today.js";
import { lifeOf } from "./src/herolife.js";
import { sanitizeFamily } from "@colony/shared/herolife";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
seedDice(5);
await resetWorld("normal", 256, false, false);
state.seasonsOff = false;
const got: { type: string; [k: string]: any }[] = [];
const p = {
  id: "hero", profileKey: "hero", clan: 0, isHost: true, x: 0, y: 0, hp: 100, dead: false, color: 0, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0,
  poisonTicksRemaining: 0, poisonDamagePerTick: 0, profileSentVersion: -1, heroesSentVersion: -1, view: { x: 0, y: 0, halfW: 640, halfH: 400 }, viewSetAt: 0,
  orderWindowAt: 0, orderWindowCount: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (s: string) => got.push(JSON.parse(s)) },
} as unknown as Player;
players.set(p.id, p); lifeOf(p);
const tc = state.townCenters[0]; p.x = (tc.x + 3) * 32; p.y = (tc.y + 3) * 32;
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
const step = () => in0(() => evaluateGoals());
const has = (id: AchievementId) => reignOf(0).got?.[id] !== undefined;
const day = () => { state.cycleTick += GAME_DAY_TICKS; };

// ---- each achievement, in a scripted game ----
const own = [...colonists.values()].filter((c) => c.person && !c.person.child && (c.clan ?? 0) === 0);
const crowd = (n: number) => { for (let i = 0; i < n; i++) { const id = `x${colonists.size}`; colonists.set(id, { ...own[0], id, kind: "villager", person: newPerson("adult" as never, state.cycleTick), follow: undefined } as never); } };
const site = [...sites.values()].find((s) => s.faction === "human")!;
const DO: Record<AchievementId, () => void> = {
  town: () => {},
  winter: () => { while (calendarNow().season !== WINTER) day(); step(); assert.ok(!has("winter"), "not before spring"); while (calendarNow().season === WINTER) day(); },
  iron: () => in0(() => addItem("ironBloom", 1)),
  steel: () => in0(() => addItem("steel", 1)),
  people25: () => crowd(25),
  people100: () => crowd(80),
  gold1000: () => { state.stock.gold = 1000; },
  wedding: () => { const f = familyOf(p); f.spouse = own[1].id; f.spouseName = own[1].person!.name; own[1].person!.spouse = f.selfId; },
  child: () => { own[2].person!.parents = [familyOf(p).selfId, own[1].id]; own[2].person!.child = true; },
  keep: () => setTile(tileIndex(tc.x + 6, tc.y), T.Keep),
  vassal: () => { site.vassalOf = 0; },
  conquest: () => { site.captured = true; site.owner = { ...(site.owner ?? {}), clan: 0 } as never; },
  battles10: () => { for (let b = 0; b < 10; b++) { for (let i = 0; i < 6; i++) noteDeath(0, i > 0); state.cycleTick += 2000; } },
  foes250: () => { for (let i = 0; i < 250; i++) noteDeath(0, true); },
  army50: () => { for (let i = 0; i < 50; i++) { const id = `s${i}`; colonists.set(id, { ...own[0], id, kind: "spearman", person: newPerson("adult" as never, state.cycleTick) } as never); } },
  company: () => { for (let i = 0; i < 3; i++) colonists.set(`h${i}`, { ...own[0], id: `h${i}`, kind: "hero", heroName: `Ser ${i}`, person: undefined } as never); },
  hero10: () => { heroProfileOf(p).level = 10; },
  renown: () => { state.progress.renown = 100; },
  boat: () => { state.progress.boats = [{ id: "b", kind: "rowboat", x: 1, y: 1 } as never]; },
  prize: () => { reignOf(0).prize = true; },
  rareFish: () => in0(() => addItem("sturgeon", 1)),
  cook: () => { state.progress.recipeBook = ["a", "b", "c", "d", "e", "f", "g", "h"] as never; },
  mine: () => { reignOf(0).mined = true; },
  year: () => { while (calendarNow().year < 3) day(); },
  heir: () => {},
};
assert.ok(FISH.sturgeon.rare);
state.stock.gold = 0;
for (const id of ACHIEVEMENT_IDS.filter((a) => a !== "heir" && a !== "year").concat("year")) {
  if (id !== "town") { step(); assert.ok(!has(id), `${id} is not there before it is earned`); }
  DO[id](); step();
  assert.ok(has(id), `${id} unlocks`);
}
const told = got.filter((m) => m.type === "achievements").at(-1)!;
assert.ok(told.got.includes("steel") && told.got.length === ACHIEVEMENT_IDS.length - 1, "the player's computer is told of all of them");
assert.ok(got.some((m) => m.type === "event" && m.text === `Achievement: ${ACHIEVEMENTS.winter.label}`));
console.log(`PASS ${ACHIEVEMENT_IDS.length - 1} achievements unlock, each when it is earned`);

// ---- kept in a save; the start of the reign too ----
const r = reignOf(0);
assert.deepEqual(sanitizeReign(JSON.parse(JSON.stringify(r))), r);
assert.equal(sanitizeReign({}), undefined);
assert.deepEqual(sanitizeFamily({ selfId: "a", gen: 2, since: 500, house: "Hale" }), { selfId: "a", gen: 2, since: 500, house: "Hale" });

// ---- the end of a reign ----
got.length = 0;
onHeroDeath(p);
assert.ok(p.heirPending && !got.some((m) => m.type === "reignEnd"), "with an heir to choose the reign is not closed yet (the Church may raise the hero)");
handleChooseHeir(p, own[1].id);
let end = got.find((m) => m.type === "reignEnd")!.reign;
assert.ok(end.to - end.from >= 2 * DAYS_PER_YEAR && /years/.test(end.span) && end.peak >= 100 && end.battles === 11 && end.lost === 10 && end.foes === 300, JSON.stringify({ ...end, lines: 0 }));
assert.equal(end.heir, own[1].person!.name);
assert.ok(end.lines.length > 5 && end.lines.length <= 18 && end.lines.every((l: { day: number }, i: number) => !i || l.day >= end.lines[i - 1].day), "a timeline in order");
step();
assert.ok(has("heir") && has("steel"), "the new reign earns The Line Goes On; the world keeps the rest");
assert.ok(!reignOf(0).battles && !reignOf(0).foes, "the tally starts afresh");
// Nobody left: the game is over and the summary shows at once.
day(); got.length = 0;
for (const c of [...colonists.values()]) colonists.delete(c.id);
state.stock.gold = 0;
onHeroDeath(p);
end = got.find((m) => m.type === "reignEnd")!.reign;
assert.ok(!p.heirPending && end.gen === 2 && end.heir === undefined && end.to - end.from <= 2, "a second, short reign");
console.log("PASS a reign ends with a summary: years, people, battles and a timeline");
console.log("ALL PASS");
process.exit(0);
