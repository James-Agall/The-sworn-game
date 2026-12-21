// Q5.1 Save migrations. A save file carries `version`; when a change alters what a save holds, SAVE_VERSION goes up
// by one and a step is added here that turns a file of the previous version into the new one. readSave runs the
// steps in order instead of refusing an older file. Migration works on the parsed file in memory only: the file on
// disk is never touched until the player saves again, so a failed or unwanted upgrade loses nothing.
import { familyNameOf, firstNameOf, uniqueName } from "@colony/shared/personNames";
import type { SaveFile } from "./types.js";

// MIGRATIONS[n] upgrades a version-n file to version n+1, editing the object in place. Add one per version bump:
//   2: (file) => { for (const c of file.state.colonists) c.newField ??= 0; },   (upgrades a version-2 file to 3)
// Until release a bump may skip its step (old saves need not load, per the queue) but must say so in the commit.
export type MigrationStep = (file: SaveFile) => void;
export const MIGRATIONS: Record<number, MigrationStep> = {
  // 1 -> 2 (Q1.1): people have a family name and no two living people share a full name. A one-word name keeps its
  // first name and gains a family name; a repeated full name is given another family name. Oldest first keep theirs.
  1: (file) => {
    const people = (file.state.colonists ?? []).filter((c) => c.person && typeof c.person.name === "string");
    people.sort((a, b) => (a.person!.born ?? 0) - (b.person!.born ?? 0));
    const taken = new Set<string>();
    for (const c of file.state.colonists ?? []) if (c.heroName) taken.add(c.heroName);
    for (const c of people) {
      const name = c.person!.name.trim();
      if (familyNameOf(name) && !taken.has(name)) taken.add(name);
      else taken.add((c.person!.name = uniqueName(taken, Math.random, undefined, firstNameOf(name) || undefined)));
    }
  },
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
