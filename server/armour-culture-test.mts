// Culture helmets: armour from a town's shop, rack or a body remembers the town culture that made it. Looks only: the
// same stats, tier and price as a plain piece. The hero's look follows the worn helmet, then the body armour; it survives
// looting and a save; and every hero drawing has a patch for every culture (scripts/hero-helmets-bake.mjs).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ARMOUR_CULTURES, TILE_SIZE as TS, heroVisualFromEquipment, type GearItem } from "@colony/shared/protocol";
import { MOB_ARMOUR_LOCAL_CHANCE } from "./src/constants.js";
import { clans, players, sites, state } from "./src/state.js";
import { bodyGearFor, grantFoundEquipment, grantRareItem, handleEquipItem, heroProfileOf, packItemSale, playerVisual, resetEquipment, restoreHeroProfiles, serializeHeroProfiles } from "./src/heroes.js";
import { bandLootForSave, restoreBandLoot } from "./src/bandLoot.js";
import { sanitizeSpoils, spoilsOfClan } from "./src/spoilsData.js";
import { handleLootAct } from "./src/spoils.js";
import type { Mob, Player, SiteState } from "./src/types.js";

let passed = 0, n = 0;
const sent: unknown[] = [];
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
const mob = (kind: Mob["kind"], o: Partial<Mob> = {}): Mob => ({ id: `cm${++n}`, kind, isDeserter: false, mark: 0, x: 0, y: 0, siteKind: null, ...o }) as unknown as Mob;
sites.clear();
resetEquipment();
state.clan = clans[0];
const p = { id: "hero1", profileKey: "rare-lab", clan: 0, dead: false, hp: 100, x: 30 * TS, y: 17 * TS, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send(d: string) { sent.push(JSON.parse(d)); } } } as unknown as Player;
players.set(p.id, p);
const pack = () => heroProfileOf(p).inventory;

// 1: a cultured piece is the plain piece with a name and a look.
{
  const plain = grantFoundEquipment(p, "chest", 3)!, made = grantFoundEquipment(p, "chest", 3, undefined, "ironhold")!;
  ok(made.culture === "ironhold" && made.name === "Ironhold tempered steel body armour" && plain.culture === undefined, `a town's piece is named for it (${made.name})`);
  assert.deepEqual(made.stats, plain.stats);
  ok(made.tier === plain.tier && packItemSale(made) === packItemSale(plain), "same stats, tier and price as a plain piece");
  ok(grantFoundEquipment(p, "weapon", 2, "sword", "ironhold")!.culture === undefined && grantFoundEquipment(p, "offhand", 2, undefined, "ironhold")!.culture === undefined, "weapons and shields carry no culture");
  ok(grantRareItem(p, "ironholdScale")!.culture === "ironhold", "Ironhold Scale is Ironhold's");
}

// 2: whose helmet shows.
{
  const it = (slot: string, culture?: string) => ({ id: slot, slot, name: slot, tier: 2, stats: {}, ...(culture ? { culture } : {}) }) as unknown as GearItem;
  const look = (head: GearItem | null, chest: GearItem | null) => heroVisualFromEquipment({ head, chest, legs: null, weapon: null, offhand: null } as never).culture;
  ok(look(null, it("chest", "riverwatch")) === "riverwatch", "with no helmet, the body armour's maker decides");
  ok(look(it("head", "hearthmoor"), it("chest", "riverwatch")) === "hearthmoor" && look(it("head"), it("chest", "riverwatch")) === undefined, "a worn helmet decides first, a plain one too");
  ok(look(null, null) === undefined && look(null, it("chest", "nonsense")) === undefined, "nothing worn, or an unknown culture: the plain look");
}

// 3: bodies: mostly the nearest town's work, some of it stolen elsewhere, none without towns; the same mob gives the same.
{
  const made = (o: Partial<Mob> = {}) => bodyGearFor(mob("townKnight", o))!.filter((g) => g.slot === "armour" && !g.rare).map((g) => g.culture);
  ok(made().every((c) => c === undefined), "no towns in the world: plain armour");
  const town = (id: string, template: string, x: number) => sites.set(id, { id, faction: "human", template, x0: x, x1: x, y0: 0, y1: 0 } as unknown as SiteState);
  town("a", "ironhold", 0); town("b", "riverwatch", 400);
  const share = (x: number, c: string) => { let hit = 0, all = 0; for (let i = 0; i < 3000; i++) for (const m of made({ x })) { all++; if (m === c) hit++; } return hit / all; };
  const want = MOB_ARMOUR_LOCAL_CHANCE + (1 - MOB_ARMOUR_LOCAL_CHANCE) / 3, near = share(0, "ironhold"), far = share(400 * TS, "riverwatch");
  ok(Math.abs(near - want) < 0.04 && Math.abs(far - want) < 0.04, `the nearest town made most of it (${near.toFixed(2)}, ${far.toFixed(2)}; set ${want.toFixed(2)})`);
  const m = mob("townKnight");
  assert.deepEqual(bodyGearFor(m), bodyGearFor({ ...m } as Mob));
  ok(bodyGearFor(mob("townKnight"))!.every((g) => g.slot !== "weapon" || g.culture === undefined), "the same body holds the same pieces, and its weapons carry no culture");
}

// 4: from the loot screen onto the hero, and through a save.
{
  const sp = spoilsOfClan(state.clan);
  sp.carry.push({ id: "s900", slot: "armour", tier: 4, condition: 80, from: "town knight", culture: "ironhold" });
  const kept = sanitizeSpoils(JSON.parse(JSON.stringify(sp)))!.carry.find((s) => s.id === "s900");
  ok(kept?.culture === "ironhold" && sanitizeSpoils({ carry: [{ ...kept, culture: "nonsense" }] })!.carry[0].culture === undefined, "the pack keeps a culture through a save and drops an unknown one");
  restoreBandLoot([["w:1", [{ slot: "armour", tier: 3, condition: 50, culture: "riverwatch" }]]]);
  ok(bandLootForSave()![0][1][0].culture === "riverwatch", "so does a band's loot");
  restoreBandLoot([]);
  handleLootAct(p, { act: "equip", id: "s900", to: "hero" });
  const worn = heroProfileOf(p).equipment.chest;
  ok(worn?.culture === "ironhold" && playerVisual(p).culture === "ironhold", "looted armour put on the hero shows its maker's helmet");
  const saved = JSON.parse(JSON.stringify(serializeHeroProfiles()));
  restoreHeroProfiles(saved);
  ok(playerVisual(p).culture === "ironhold", "and still does after a load");
  const plain = grantFoundEquipment(p, "head", 1)!;
  handleEquipItem(p, plain.id, "head");
  ok(playerVisual(p).culture === undefined && pack().length > 0, "putting on a plain helmet hides it");
}

// 5: the art covers every drawing of every armoured outfit.
{
  const dir = new URL("../client/public/hero-sprites/", import.meta.url), read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));
  const manifest = read("manifest.json"), index = read("helmets/helmets.json");
  let drawings = 0;
  for (const [key, set] of Object.entries(manifest.sets) as [string, any][]) if (set.tier > 0) for (const c of ARMOUR_CULTURES) {
    const look = index.looks[`${c}-t${set.tier}`], frames = look?.frames[set.coat ? key.slice(0, -set.coat.length - 1) : key];
    assert.equal(frames?.length, set.frames, `${key} ${c}`);
    for (const [tile, x, y] of frames) { const t = look.tiles[tile]; assert.ok(t && x >= 0 && y >= 0 && x + t[2] <= 320 && y + t[3] <= 256); drawings++; }
    assert.ok(existsSync(new URL(look.sheet, dir)));
  }
  ok(drawings > 17000, `${drawings} drawings have their patch`);
}
console.log(`${passed} checks passed`);
process.exit(0);
