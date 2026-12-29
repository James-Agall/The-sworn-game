// Q3b.5 (QUEUE-2026-12-19.md): loot tables by enemy type, tier and region, with rare pieces, in-process and seeded (no
// server). Many mobs per kind and rank are made (mobLoot.ts rollMobGear through heroes.ts mobGearOf / bodyGearFor):
// higher-rank and higher-kit enemies drop better gear on average, rare pieces appear within tolerance of the set rate,
// the region's town leans the roll, the roll is the same for the same mob and never touches Math.random, and rare pieces
// are hero-only: kept to the pack, never worn by a soldier, never sold.
import assert from "node:assert/strict";
import { TILE_SIZE as TS, armouryDepositOf, gearPowerScore } from "@colony/shared/protocol";
import { MOB_LOOT_TABLE, PLAIN_GEAR, RARE_DROP_BOSS_BONUS, RARE_DROP_CHANCE_BY_TIER, RARE_GEAR } from "./src/constants.js";
import { clans, colonists, players, sites, state } from "./src/state.js";
import { bodyGearFor, grantRareItem, heroProfileOf, heroWeaponWearMult, handleEquipItem, mobGearOf, packItemSale, resetEquipment } from "./src/heroes.js";
import { gearForSale, lifeOf } from "./src/herolife.js";
import { handleLootAct, resetSpoilsTimers, spoilsOf } from "./src/spoils.js";
import { spawnSoldierAt } from "./src/creative.js";
import { mobLootRank, rollMobGear } from "./src/mobLoot.js";
import type { Mob, Player, SiteState } from "./src/types.js";

let passed = 0;
const ok = (cond: unknown, msg: string) => { assert(cond, msg); passed++; console.log(`PASS ${msg}`); };
let n = 0;
type Opt = Partial<Pick<Mob, "captain" | "boss" | "mark" | "siteKind" | "x" | "y">>;
const mob = (kind: Mob["kind"], o: Opt = {}): Mob => ({ id: `m${++n}`, kind, isDeserter: false, mark: 0, x: 0, y: 0, siteKind: null, ...o }) as unknown as Mob;
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
// The average tier of every piece a body drops, over `count` mobs.
function dropped(kind: Mob["kind"], o: Opt, count: number) {
  const tiers: number[] = [];
  let rares = 0, expect = 0, spares = 0;
  for (let i = 0; i < count; i++) {
    const m = mob(kind, o), g = mobGearOf(m)!, body = bodyGearFor(m) ?? [];
    for (const p of body) if (!p.rare) tiers.push(p.tier);
    rares += body.filter((p) => p.rare).length;
    spares += body.filter((p) => !p.rare).length - (g.weaponTier ? 1 : 0) - (g.armourTier ? 1 : 0);
    expect += RARE_DROP_CHANCE_BY_TIER[Math.max(g.weaponTier, g.armourTier) - 1] + (m.boss ? RARE_DROP_BOSS_BONUS[m.boss] : 0);
  }
  return { avg: mean(tiers), rares, expect, spares };
}
sites.clear();
resetEquipment();

// 1: deterministic and seeded: the same mob rolls the same gear, and the roll never draws on Math.random.
{
  const real = Math.random;
  Math.random = () => { throw new Error("loot drew on Math.random"); };
  const a = rollMobGear(mob("banditElite", { captain: true })), id = `m${n}`;
  const b = rollMobGear({ ...mob("banditElite", { captain: true }), id } as Mob);
  Math.random = real;
  ok(JSON.stringify(a) === JSON.stringify(b), "the same mob in the same world rolls the same gear, without Math.random");
}

// 2: higher-tier enemies drop better gear on average: by rank (ordinary, captain, marked captain, mini-boss, Warlord)
// and by kind (bandit, bandit elite, town knight).
{
  const N = 4000;
  const ranks: [string, Opt][] = [["ordinary", {}], ["captain", { captain: true }], ["marked captain", { captain: true, mark: 1 as any }], ["mini-boss captain", { boss: "elite", captain: true }], ["Warlord captain", { boss: "warlord", captain: true }]];
  const avgs = ranks.map(([label, o]) => {
    const r = dropped("banditClubman", o, N);
    console.log(`banditClubman ${label} (rank ${mobLootRank(mob("banditClubman", o))}): average dropped tier ${r.avg.toFixed(3)}, spares ${r.spares}`);
    return r.avg;
  });
  ok(avgs.every((v, i) => i === 0 || v > avgs[i - 1] + 0.05), `average dropped tier rises with the enemy's rank (${avgs.map((v) => v.toFixed(2)).join(" < ")})`);
  const kinds: Mob["kind"][] = ["banditClubman", "banditElite", "townKnight"];
  const byKind = kinds.map((k) => dropped(k, {}, N).avg);
  console.log(kinds.map((k, i) => `${k} ${byKind[i].toFixed(3)}`).join(", "));
  ok(byKind.every((v, i) => i === 0 || v > byKind[i - 1]), "and with the enemy's kind (bandit < bandit elite < town knight)");
  const boss = dropped("banditElite", { boss: "elite" }, N), plain = dropped("banditElite", {}, N);
  ok(boss.spares > plain.spares * 2, `a boss carries a spare piece far more often (${boss.spares} vs ${plain.spares} of ${N})`);
  ok(!mobGearOf(mob("wolf")) && !bodyGearFor(mob("wolf")), "beasts still wear and drop nothing");
}

// 3: rare pieces appear at the set rate (within 4 standard deviations), more on a boss.
{
  for (const [kind, o, N] of [["banditClubman", {}, 40000], ["townKnight", {}, 20000], ["banditElite", { boss: "elite" }, 4000]] as [Mob["kind"], Opt, number][]) {
    const r = dropped(kind, o, N), p = r.expect / N, sd = Math.sqrt(N * p * (1 - p));
    console.log(`${kind}${o.boss ? " boss" : ""}: ${r.rares} rares in ${N} (set rate ${(p * 100).toFixed(2)}%, expected ${r.expect.toFixed(0)} +- ${sd.toFixed(1)})`);
    ok(Math.abs(r.rares - r.expect) <= 4 * sd + 1, `${kind}${o.boss ? " boss" : ""}: the rare rate ${((r.rares / N) * 100).toFixed(2)}% is within tolerance of the set ${(p * 100).toFixed(2)}%`);
  }
  ok(RARE_DROP_CHANCE_BY_TIER.every((c, i) => c < 0.05 && (i === 0 || c > RARE_DROP_CHANCE_BY_TIER[i - 1])), "the rate is low and grows with tier");
}

// 4: region bias: bandits near an aggressive town are better armed, near a passive one better armoured.
{
  const town = (id: string, tx: number, personality: "aggressive" | "passive") =>
    sites.set(id, { id, faction: "human", x0: tx - 5, x1: tx + 5, y0: 95, y1: 105, personality } as unknown as SiteState);
  town("t:a", 100, "aggressive");
  town("t:p", 900, "passive");
  const N = 8000;
  const at = (tx: number) => {
    const w: number[] = [], a: number[] = [];
    for (let i = 0; i < N; i++) { const g = rollMobGear(mob("banditElite", { x: tx * TS, y: 100 * TS }))!; w.push(g.weaponTier); a.push(g.armourTier); }
    return { w: mean(w), a: mean(a) };
  };
  const near = at(110), far = at(890);
  console.log(`near the aggressive town weapon ${near.w.toFixed(3)} armour ${near.a.toFixed(3)}; near the passive town weapon ${far.w.toFixed(3)} armour ${far.a.toFixed(3)}`);
  ok(near.w > far.w + 0.04 && far.a > near.a + 0.04, "the region's town leans the roll: weapons near the aggressive town, armour near the passive one");
  sites.clear();
}

// 5: rare pieces are modestly better than plain gear of their tier, hero-only, and never sold.
{
  for (const r of RARE_GEAR) {
    const t = r.tier - 1, plain = gearPowerScore(PLAIN_GEAR[r.slot].stats(t)), own = gearPowerScore(r.stats);
    ok(own > plain && own < plain * 1.3 + 8, `${r.name}: a modest edge over plain tier ${r.tier} (${own.toFixed(0)} vs ${plain.toFixed(0)})`);
  }
  // A hero with a rare on the loot screen.
  state.cycleTick = 1000;
  colonists.clear(); players.clear(); delete clans[0].progress.spoils; resetSpoilsTimers();
  const sent: any[] = [];
  const hero = { id: "hero1", profileKey: "rare-lab", clan: 0, dead: false, hp: 100, x: 30 * TS, y: 17 * TS, input: { dx: 0, dy: 0 }, socket: { readyState: 1, OPEN: 1, send(d: string) { sent.push(JSON.parse(d)); } } } as unknown as Player;
  players.set(hero.id, hero); lifeOf(hero).pack = {};
  heroProfileOf(hero).inventory.length = 0;
  const sp = spoilsOf();
  const rare = RARE_GEAR.find((r) => r.slot === "weapon" && r.kind === "sword")!;
  sp.carry.push({ id: "s1", slot: "weapon", tier: rare.tier, condition: 40, from: "bandit elite", rare: rare.rareId });
  sp.carry.push({ id: "s2", slot: "weapon", tier: rare.tier, condition: 90, from: "bandit elite", rare: rare.rareId }, { id: "s3", slot: "weapon", tier: 2, condition: 90, from: "bandit" });
  const view = () => [...sent].reverse().find((m) => m.type === "loot" && m.view)?.view;
  handleLootAct(hero, { act: "open" });
  ok(view().carried[0].name === rare.name, "the loot screen names the rare piece");
  const forSale = gearForSale(hero);
  ok(forSale.length === 1 && forSale[0].id === "c:s3", "a trader offers for the plain carried piece only, never the rare one");
  const k = spawnSoldierAt("knight", 30 * TS, 18 * TS, 0, { gear: 2 })!;
  handleLootAct(hero, { act: "equip", id: "s1", to: k.id });
  ok(sp.carry.some((s) => s.id === "s1") && /for a hero/.test(view().result), "a soldier can't wear a rare piece");
  const stock0 = state.equipment.weapon.reduce((a, b) => a + b, 0);
  handleLootAct(hero, { act: "deposit", id: "s1" });
  const item = heroProfileOf(hero).inventory.find((i) => i.rareId === rare.rareId)!;
  ok(item && item.condition === 40 && state.equipment.weapon.reduce((a, b) => a + b, 0) === stock0, "Keep puts a rare piece in the hero's pack at its condition, not in the armoury");
  ok(packItemSale(item) === null && !gearForSale(hero).some((g) => g.id === `p:${item.id}`), "no trader buys the rare piece from the pack");
  const dep = armouryDepositOf(item);
  ok(!("refuse" in dep) && dep.boosted, "the armoury counts it special (as relics), so no plain-gear path takes it");
  handleEquipItem(hero, item.id, "weapon");
  const worn = heroWeaponWearMult(heroProfileOf(hero));
  item.condition = undefined;
  ok(heroProfileOf(hero).equipment.weapon?.rareId === rare.rareId && worn < 1 && heroWeaponWearMult(heroProfileOf(hero)) === 1, `condition still applies to a rare piece (x${worn.toFixed(2)} at 40%)`);
  ok(grantRareItem(hero, "noSuchPiece") === null, "only catalogue rares can be made");
}
console.log(`PASS loot-tables (${passed} checks)`);
process.exit(0);
