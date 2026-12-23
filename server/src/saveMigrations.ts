// Q5.1 Save migrations. A save file carries `version`; when a change alters what a save holds, SAVE_VERSION goes up
// by one and a step is added here that turns a file of the previous version into the new one. readSave runs the
// steps in order instead of refusing an older file. Migration works on the parsed file in memory only: the file on
// disk is never touched until the player saves again, so a failed or unwanted upgrade loses nothing.
import type { HeroFamilyData } from "@colony/shared/herolife";
import { familyNameOf, firstNameOf, hash, uniqueName } from "@colony/shared/personNames";
import type { SaveFile } from "./types.js";

// A hero profile as the save holds it (only what the steps read).
type OldProfile = { life?: { family?: HeroFamilyData }; companion?: { actor?: { heroName?: string } } } | null;
// 0-1 from a seed (mulberry32): a step that must choose, chooses the same way every load.
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// MIGRATIONS[n] upgrades a version-n file to version n+1, editing the object in place. Add one per version bump:
//   2: (file) => { for (const c of file.state.colonists) c.newField ??= 0; },   (upgrades a version-2 file to 3)
// Until release a bump may skip its step (old saves need not load, per the queue) but must say so in the commit.
export type MigrationStep = (file: SaveFile) => void;
export const MIGRATIONS: Record<number, MigrationStep> = {
  // 1 -> 2 (Q1.1): people have a family name and no two living people share a full name. A one-word name keeps its
  // first name and gains a family name; a repeated full name is given another family name. Oldest first keep theirs.
  // The new family name is drawn from the colonist's id, so the same file always loads with the same names; a hero
  // married to a renamed person (or betrothed to one) has the spouse's new name.
  1: (file) => {
    const profiles = (Array.isArray(file.state.heroProfiles) ? file.state.heroProfiles : []) as OldProfile[];
    const people = (file.state.colonists ?? []).filter((c) => c.person && typeof c.person.name === "string");
    people.sort((a, b) => (a.person!.born ?? 0) - (b.person!.born ?? 0));
    const taken = new Set<string>();
    for (const c of file.state.colonists ?? []) if (c.heroName) taken.add(c.heroName);
    for (const prof of profiles) {
      if (prof?.life?.family?.name) taken.add(prof.life.family.name);
      if (prof?.companion?.actor?.heroName) taken.add(prof.companion.actor.heroName);
    }
    const renamed = new Map<string, string>();
    for (const c of people) {
      const name = c.person!.name.trim();
      if (familyNameOf(name) && !taken.has(name)) { taken.add(name); continue; }
      c.person!.name = uniqueName(taken, seededRandom(hash(String(c.id))), undefined, firstNameOf(name) || undefined);
      taken.add(c.person!.name);
      renamed.set(String(c.id), c.person!.name);
    }
    for (const prof of profiles) {
      const f = prof?.life?.family;
      if (!f) continue;
      if (f.spouse && renamed.has(f.spouse)) f.spouseName = renamed.get(f.spouse);
      const bt = f.betrothed?.key.startsWith("c:") ? renamed.get(f.betrothed.key.slice(2)) : undefined;
      if (bt) f.betrothed!.name = bt;
    }
  },
  // 2 -> 3 (Q3.0b, REGIONS-PLAN.md section 10): an owner on every town, task force and caravan. A Town Center is its
  // clan's and gets the id "tc:<index>"; a rebuilt (captured) fort is its capturer's (`capturedBy` goes), any other
  // site is independent (null); a task force is its clan's; a trader wagon is its colonist's clan's. Who made each is
  // not known in an old save, so no `profile` is guessed.
  2: (file) => {
    const s = file.state as unknown as OldOwnerState;
    (s.townCenters ?? []).forEach((tc, i) => {
      tc.id ??= `tc:${i}`;
      tc.owner ??= { clan: tc.clan ?? 0 };
    });
    for (const site of s.sites ?? []) {
      if (site.owner === undefined) site.owner = site.captured ? { clan: site.capturedBy ?? 0 } : null;
      delete site.capturedBy;
    }
    for (const c of s.colonists ?? []) if (c.wagon) c.wagon.owner ??= { clan: c.clan ?? 0 };
    s.taskForceOwners ??= (s.taskForces ?? []).map(([slot]) => [slot, { clan: 0 }]);
    (s.clans ?? []).forEach((sc, i) => {
      sc.taskForceOwners ??= (sc.taskForces ?? []).map(([slot]) => [slot, { clan: i + 1 }]);
    });
  },
  // 3 -> 4 (Q3.14): a clan may hold companion roles (progress.roles: the Keep hero in each role). An older save has
  // none, so every role starts empty; its heroes, their levels and their skills are kept as they are.
  3: () => {},
  // 4 -> 5 (Q3.4): army upkeep. A clan may hold logistics (progress.logistics: pack mules, army wagons, the food packed
  // for soldiers away) and a soldier may carry unfedDays / unpaidDays. An older save has none: no mules, no wagons, an
  // empty pack (it fills from the stores at the next dawn), and every soldier starts fed and paid. Your own soldiers
  // draw wages from the first dawn after loading.
  4: () => {},
  // 5 -> 6 (Q3b.2): looting. A clan may hold spoils (progress.spoils: the loot screen's pile, pieces carried with the
  // army, the condition of worn pieces in the stock), a body (gravestone) its id / kind / killer clan, a soldier
  // armourCond / weaponCond and a pack item its condition. An older save has none: no spoils, every piece in the
  // stock and on a soldier as new, and its bodies (cleared at its next dawn as before) are looted by hand only.
  5: () => {},
  // 6 -> 7 (Q3b.3): looting both ways. The world may hold band loot (bandLoot: what each enemy band took from the
  // colony's side), a body `fallen` (the clan of a fallen soldier whose gear it holds), a body piece `taken` and a mob
  // `band` (its broken-up warband). An older save has none: no band holds anything, and its fallen left no gear.
  6: () => {},
  // 7 -> 8 (Q3b.4): worn gear. A clan's spoils may hold `kits` (repair kits with the army), a pack item may be a repair
  // kit (slot "kit") and conditions may be fractional (gear wears in use). An older save has none: no kits, and its
  // worn pieces keep their condition (now weaker and cheaper until repaired).
  7: () => {},
  // 8 -> 9 (Q3b.5): loot tables. A mob's gear may hold `extra` (a spare or rare piece it carries), a body, band or
  // spoils piece `rare` (a RARE_GEAR id) and a pack item `rareId`. An older save has none: its mobs keep the gear they
  // were made with, and new mobs roll on the loot tables.
  8: () => {},
  // 9 -> 10 (Q3b.6): raid rewards. A clan's progress may hold `renown` and its spoils `captives` (freed captives
  // waiting for a choice or on their way home); a spoils piece may come from a leader's chest. An older save has none:
  // its clans start with no renown, and prisoners it freed have already settled.
  9: () => {},
};
// What step 2 reads and writes, as a version-2 file holds it.
type OldOwner = { clan: number; profile?: string } | null;
type OldSlots = { taskForces?: [number, string[]][]; taskForceOwners?: [number, OldOwner][] };
type OldOwnerState = OldSlots & {
  townCenters?: { id?: string; clan?: number; owner?: OldOwner }[];
  sites?: { captured?: boolean; capturedBy?: number; owner?: OldOwner }[];
  colonists?: { clan?: number; wagon?: { owner?: OldOwner } }[];
  clans?: OldSlots[];
};

// Returns null when `file` now reads as `target`, else the message to show the player. `steps` and `target` are
// parameters so tests can drive a longer chain than the real one.
export function migrateSave(file: SaveFile, target: number, steps: Record<number, MigrationStep> = MIGRATIONS): string | null {
  const from = file.version;
  if (!Number.isInteger(from) || from < 1) return `Save version ${from} is not supported (this server reads version ${target})`;
  if (from > target) return `Save version ${from} is newer than this game (it reads up to version ${target}); update the game to open it`;
  while (file.version < target) {
    const step = steps[file.version];
    if (!step) return `Save version ${from} is too old to open: no upgrade step from version ${file.version} (this server reads version ${target})`;
    try {
      step(file);
    } catch (err) {
      return `Save version ${from} could not be upgraded (step ${file.version} to ${file.version + 1}): ${(err as Error).message}`;
    }
    file.version++;
  }
  return null;
}
