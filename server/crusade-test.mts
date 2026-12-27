// Q7.11 "The Crusade's call" (server/src/crusade.ts): the quest line from its first word to its last, in a real world, each
// way it can go; villagers' talk knows of it; nothing LORE-PACK.md keeps out is said. In-process. `npm test -- crusade`.
import assert from "node:assert/strict";
import { applyWorld, resetWorld, saveFileFor, saveText, type SaveFile } from "./src/saves.js";
import { clans, colonists, mobs, players, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { stepSimulation } from "./src/sim.js";
import { courtRule, courtSeat, disputes, rulingHint, rulingsOf } from "./src/court.js";
import { survives, updateCrusade } from "./src/crusade.js";
import { CRUSADE, crusadeFact, crusadeJournalEntries } from "./src/crusadeView.js";
import { seedDice } from "./src/repeatable.js";
import { damageMob } from "./src/combat.js";
import { buildKnowledge } from "./src/llm/knowledge.js";
import { heroProfileOf } from "./src/heroes.js";
import { chronicleEntries } from "./src/chronicle.js";
import { gameDay } from "./src/today.js";
import { newPerson, spawnVillager } from "./src/colonists.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import type { Player } from "./src/types.js";

loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
const in0 = <R,>(fn: () => R): R => withClan(clans[0], fn);
const said: string[] = [];
const hero = { id: "hero", profileKey: `crusade-test-${process.pid}`, clan: 0, dead: false, hp: 100, x: 0, y: 0, input: { dx: 0, dy: 0 }, socket: { readyState: 0, OPEN: 1, send() {} } } as unknown as Player;
const at = (day: number, part = 0.3) => { state.cycleTick = Math.floor((day + part) * GAME_DAY_TICKS / 20) * 20; updateCrusade(); };
const c = () => clans[0].progress.crusade!;
const line = () => crusadeJournalEntries(hero)[0];
const hear = (kind: string) => {
  const d = disputes.find((x) => x.clan === 0);
  assert.equal(d?.kind, kind);
  const seat = courtSeat(hero);
  said.push(seat.text, ...seat.choices.map((x) => `${x.label} ${x.hint}`), ...rulingsOf(d!).map((r) => rulingHint(d!, r)));
  return d!;
};
const rule = (kind: string, id: string) => { const d = hear(kind), out = courtRule(hero, d.id, id); assert.match(out, /^You rule/, out); said.push(out); return d; };
const talk = () => { const v = [...colonists.values()].find((x) => x.person?.village && !x.person.child && !c()?.names.includes(x.person.name))!; return buildKnowledge(v, hero, v.person!.name, v.kind, "What news of the Crusade? Who has gone over the sea?").facts.join("\n"); };

const folk = new Set<string>(); // every villager of every world here
const note = () => { for (const x of colonists.values()) if (x.person) folk.add(x.person.name); };
async function begin(seed: number) {
  seedDice(seed);
  await resetWorld("normal", 192, false, false, {});
  players.clear(); players.set(hero.id, hero);
  const tc = state.townCenters[0];
  Object.assign(hero, { x: tc.x * 32, y: tc.y * 32 });
  Object.assign(state.stock, { gold: 200, grain: 200, clothes: 20 });
  in0(() => { while ([...colonists.values()].filter((x) => x.person && (x.clan ?? 0) === 0).length < 15) spawnVillager(tc, newPerson("immigrant")); });
  for (let i = 0; i < 140; i++) stepSimulation(); // names and ways
  note();
  disputes.length = 0;
  at(CRUSADE.DAY - 1);
  assert.equal(c(), undefined, "not before its day");
  disputes.length = 0;
  at(CRUSADE.DAY);
  assert.equal(c().stage, "called");
}

// 1. The long way: three go, warm things are sent, they come home, the relic stays in the hall, the beast is slain.
{
  await begin(5);
  const was = colonists.size, gold = state.stock.gold;
  rule("crusadeCall", "sent");
  assert.equal(c().stage, "gone");
  assert.equal(c().men.length, 3);
  assert.equal(colonists.size, was - 3, "three fewer in the town");
  assert.equal(state.stock.gold, gold - 30);
  assert.match(talk(), /away over the sea, with the Crusade/);
  assert.match(line().text, /First Wound/);
  // Saved and loaded on the way.
  applyWorld((JSON.parse(saveText(in0(() => saveFileFor("slot1")))) as SaveFile).state);
  players.set(hero.id, hero);
  assert.equal(c().men.length, 3, "the travellers are saved");
  at(CRUSADE.DAY + CRUSADE.LETTER_AFTER);
  rule("crusadeLetter", "stores");
  assert.equal(c().stage, "answered");
  disputes.length = 0;
  at(CRUSADE.DAY + CRUSADE.LETTER_AFTER + CRUSADE.HOME_AFTER);
  assert.equal(c().stage, "home");
  assert.equal(c().men.length, 0);
  const back = c().names.filter((n) => [...colonists.values()].some((x) => x.person?.name === n));
  assert.equal(back.length + c().dead!.length, 3);
  assert.ok(back.length >= 1);
  assert.equal(new Set([...colonists.values()].map((x) => x.id)).size, colonists.size);
  const vet = [...colonists.values()].find((x) => x.person?.name === back[0])!;
  assert.equal(vet.person!.village!.life!.at(-1)!.kind, "crusade");
  assert.match(buildKnowledge(vet, hero, back[0], vet.kind, "Were you at the war?").facts.join("\n"), /You went to the Hallowlands/);
  assert.match(talk(), /come home from the Hallowlands/);
  disputes.length = 0;
  at(gameDay(), 0.35);
  const d = rule("crusadeRelic", "hall");
  assert.equal(d.aName, colonists.get(d.a)!.person!.name);
  assert.equal(c().stage, "followed");
  const on = c().day + CRUSADE.HUNT_AFTER;
  at(on, 0.3);
  assert.equal(c().hunter, undefined, "not by day");
  at(on, 0.6);
  const beast = mobs.get(c().hunter!)!;
  assert.ok(beast && beast.mark > 0, "a marked beast");
  assert.ok(line().marker, "the journal points at it");
  const g0 = state.stock.gold;
  in0(() => damageMob(beast, 1e6, "p:hero"));
  mobs.delete(beast.id);
  at(on, 0.61);
  assert.equal(c().stage, "done");
  assert.ok(state.stock.gold >= g0 + CRUSADE.HUNT_REWARD);
  assert.equal(line().status, "complete");
  for (let i = 0; i < 400; i++) stepSimulation(); // the ones who came home live on
  assert.ok(colonists.has(vet.id), "they are of the town again");
  assert.match(talk(), /beast that followed the relic is dead|come home from the Hallowlands/);
  console.log(`PASS from the envoy to the beast: ${c().names.join(", ")} went; ${c().dead!.length ? `${c().dead!.join(", ")} died` : "all came home"}`);
}

// 2. Refused: one goes all the same; the letter goes unanswered; the hero carries the relic; the beast is not found.
{
  await begin(6);
  rule("crusadeCall", "refused");
  assert.deepEqual([c().stage, c().men.length, c().way], ["gone", 1, "refused"]);
  at(CRUSADE.DAY + CRUSADE.LETTER_AFTER);
  hear("crusadeLetter");
  disputes.length = 0; // (never heard)
  at(CRUSADE.DAY + CRUSADE.LETTER_AFTER, 0.4);
  assert.deepEqual([c().stage, c().help], ["answered", "none"]);
  at(CRUSADE.DAY + CRUSADE.LETTER_AFTER + CRUSADE.HOME_AFTER);
  assert.equal(c().dead!.length, 0, "the one who tells it lives");
  disputes.length = 0;
  at(gameDay(), 0.35);
  const relics = heroProfileOf(hero).inventory.length;
  rule("crusadeRelic", "hero");
  assert.equal(heroProfileOf(hero).inventory.length, relics + 1);
  const on = c().day + CRUSADE.HUNT_AFTER;
  at(on, 0.6);
  const id = c().hunter!;
  assert.ok(id);
  at(on + 1, 0.1);
  assert.equal(c().stage, "done");
  assert.ok(!mobs.has(id));
  console.log("PASS refused: one goes without leave, and it still has an end");
}

// 3. The relic to the abbey: nothing comes. And an envoy nobody hears goes home.
{
  await begin(7);
  rule("crusadeCall", "one");
  assert.equal(c().men.length, 1);
  at(CRUSADE.DAY + CRUSADE.LETTER_AFTER);
  rule("crusadeLetter", "blessing");
  disputes.length = 0;
  at(CRUSADE.DAY + CRUSADE.LETTER_AFTER + CRUSADE.HOME_AFTER);
  disputes.length = 0;
  at(gameDay(), 0.35);
  rule("crusadeRelic", "abbey");
  assert.deepEqual([c().stage, c().hunter], ["done", undefined]);
  await begin(8);
  hear("crusadeCall");
  disputes.length = 0;
  at(CRUSADE.DAY, 0.4);
  assert.deepEqual([c().stage, c().names.length], ["done", 0]);
  console.log("PASS the abbey's way, and the envoy nobody heard");
}

// 4. Help from home saves lives.
{
  const alive = (help: "stores" | "none") => { let n = 0; for (let k = 0; k < 400; k++) n += Number(survives(k, { help } as any, 1)); return n / 400; };
  assert.ok(alive("stores") > 0.65 && alive("none") < 0.5, `${alive("stores")} with help, ${alive("none")} without`);
  console.log(`PASS help from home: ${alive("stores")} live with it, ${alive("none")} without`);
}

// 5. Nothing that LORE-PACK.md keeps out.
{
  said.push(...chronicleEntries().map((e) => e.text), crusadeFact(0));
  const OUT = /Isolde|Edmund|Agnes|Grieve|Wystan|Cora\b|Long Fade|Vane\b|Vhorrun|Deepmere|Wound That Answered|Aldemar|Sundering|Six Went Walking|Hearthguard|the Waking|Black Ledger|Ward-Book|Aldous|Dunstan|Fenwick|Heron's Rest|Haelred|Godfrey|Cedric|Caedmon|Elric|Ellard|Garrick|Mirelle|Perrin|Tam Ferro|Yarrow|Dobbs|Corbin|Branoc|Harrowgate|Duskmere|812/;
  note(); // (the game's own villagers may share a name with one of the book's)
  const own = [...folk].reduce((all, n) => all.map((t) => t.replaceAll(n, "")), said);
  assert.deepEqual(own.filter((t) => OUT.test(t)), []);
  assert.ok(said.join(" ").includes("Hallowlands"));
  console.log(`PASS ${said.length} lines, nothing kept out is told`);
}
console.log("ALL PASS");
process.exit(0);
