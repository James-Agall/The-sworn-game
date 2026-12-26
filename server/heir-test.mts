// Q7.15: npm test -- heir-test : the hero dies (hardcore too) and a child of theirs, however young, or a companion always carries
// on; the old reign's summary shows; with nobody left the game ends. In-process.
import assert from "node:assert/strict";
import { GAME_DAY_TICKS } from "./src/constants.js";
import { clans, colonists, players, sites, state } from "./src/state.js";
import { withClan } from "./src/clans.js";
import { resetWorld } from "./src/saves.js";
import type { Player } from "./src/types.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { TileType as T } from "@colony/shared/protocol";
import { evaluateGoals } from "./src/goals.js";
import { familyOf } from "./src/family.js";
import { heroProfileOf } from "./src/heroes.js";
import { newPerson } from "./src/colonists.js";
import { onHeroDeath, handleChooseHeir } from "./src/people.js";
import "./src/reign.js";
import { lifeOf } from "./src/herolife.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
import { loadCampTemplates } from "./src/camps.js";
import { loadBuildingTemplates } from "./src/buildingTemplates.js";
import { loadSettlementTemplates } from "./src/settlementTemplates.js";
import { loadSiteTemplates } from "./src/siteTemplates.js";
loadCampTemplates(); loadBuildingTemplates(); loadSettlementTemplates(); loadSiteTemplates();
import { damagePlayer } from "./src/combat.js";
import { heirOrderNames, heirChoicesFor, updateHeirChoices } from "./src/people.js";
import "./src/downed.js";
import { followerKnockedOut, followersInsideForSave } from "./src/followers.js";
await resetWorld("normal", 256, false, false);
const got: { type: string; [k: string]: any }[] = [];
const p = {
  id: "hero", profileKey: "hero", clan: 0, isHost: true, x: 0, y: 0, hp: 100, dead: false, color: 0, input: { dx: 0, dy: 0 }, attackCooldownTicks: 0,
  poisonTicksRemaining: 0, poisonDamagePerTick: 0, profileSentVersion: -1, heroesSentVersion: -1, view: { x: 0, y: 0, halfW: 640, halfH: 400 }, viewSetAt: 0,
  orderWindowAt: 0, orderWindowCount: 0, socket: { readyState: 1, OPEN: 1, bufferedAmount: 0, send: (s: string) => got.push(JSON.parse(s)) },
} as unknown as Player;
players.set(p.id, p); lifeOf(p);
const tc = state.townCenters[0]; p.x = (tc.x + 3) * 32; p.y = (tc.y + 3) * 32;
state.hardcore = true;
const villager = [...colonists.values()].find((c) => c.person && !c.person.child && (c.clan ?? 0) === 0)!;
const only = (...cs: object[]) => { colonists.clear(); for (const c of cs as { id: string }[]) colonists.set(c.id, c as never); };
const child = { ...villager, id: "kid", kind: "villager", person: { ...newPerson("born", state.cycleTick, "Hale"), child: true, parents: [familyOf(p).selfId, "gone"] } };
const companion = { ...villager, id: "ser", kind: "hero", heroName: "Ser Anwen", heroClass: "champion", person: undefined, follow: undefined };

// A child, a companion and a villager: the child is the heir, the companion next.
only(villager, companion, child);
assert.deepEqual(heirOrderNames(p).map((h) => h.name), [child.person.name, "Ser Anwen", villager.person!.name], "child, companion, then the others");
damagePlayer(p, 99999);
assert.ok(p.dead && p.heirPending && !p.downed, "hardcore: dead at once, and an heir is asked for");
assert.match(heirChoicesFor(p).find((h) => h.id === "kid")!.name, /your child, the heir, still a child|your child, still a child, the heir/);
got.length = 0;
const towns = state.townCenters.length;
handleChooseHeir(p, "kid");
assert.ok(!p.dead && p.hp > 0 && !colonists.has("kid"), "the child carries on");
assert.equal(familyOf(p).name, child.person.name); assert.equal(familyOf(p).gen, 2);
assert.equal(state.townCenters.length, towns, "with the town");
assert.equal(got.find((m) => m.type === "reignEnd")!.reign.heir, child.person.name, "and the old reign's summary shows");
console.log("PASS a child, however young, carries on, in a hardcore world too");

// Only a companion, knocked out and off the map.
only({ ...companion, follow: p.profileKey });
assert.ok(followerKnockedOut(colonists.get("ser")!));
assert.equal(colonists.size, 0);
damagePlayer(p, 99999);
assert.ok(p.heirPending, "a knocked-out companion counts");
updateHeirChoices(); assert.ok(p.heirPending);
handleChooseHeir(p, "ser");
assert.ok(!p.dead && familyOf(p).name === "Ser Anwen" && familyOf(p).gen === 3);
assert.equal(followersInsideForSave().length, 0, "and lies in the Church no more");
console.log("PASS a companion carries on, even one knocked out");

// Nobody.
got.length = 0; only();
damagePlayer(p, 99999);
assert.ok(p.dead && !p.heirPending, "nobody is left: the game is over");
assert.ok(got.some((m) => m.type === "reignEnd" && m.reign.heir === undefined));
console.log("PASS with nobody left the game ends");
console.log("ALL PASS");
process.exit(0);
