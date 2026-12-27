// mods.ts (Q7.12): reads the mods folder: one folder for each mod, with troops/, items/ and buildings/ in it, one JSON file for
// each thing. Read once, when the game starts. A file that is broken is refused with the reason (Settings > Mods, and the
// log) and the rest goes on. What a mod may hold, and the checks: shared/src/mods.ts.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyMods, MOD_KINDS, modFiles, type ModFile, type ModsStatus } from "@colony/shared/mods";
import { SAVE_DIR } from "./constants.js";

const START = fileURLToPath(new URL("../data/mods-start/", import.meta.url));
const MAX_BYTES = 64 * 1024, MAX_FILES = 500;
const folder = () => (process.env.SWORN_MODS_DIR ? path.resolve(process.env.SWORN_MODS_DIR) : path.join(SAVE_DIR, "mods"));
let refused: string[] = [];

const listed = (dir: string) => { try { return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)); } catch { return []; } };

export function loadMods() {
  const dir = folder();
  // The desktop game: a first start makes the folder, with the guide and a sample that is off.
  if (process.env.SWORN_MODS_DIR && !existsSync(dir)) {
    try { mkdirSync(dir, { recursive: true }); cpSync(START, dir, { recursive: true }); } catch (err) { console.warn(`[mods] could not make ${dir}: ${(err as Error).message}`); }
  }
  const files: ModFile[] = [];
  refused = [];
  for (const mod of listed(dir)) {
    // A name that starts with _ or . is a mod switched off.
    if (!mod.isDirectory() || /^[_.]/.test(mod.name)) continue;
    let any = false;
    for (const kind of MOD_KINDS) for (const f of listed(path.join(dir, mod.name, kind))) {
      if (!f.isFile() || !f.name.toLowerCase().endsWith(".json")) continue;
      any = true;
      const file = `${mod.name}/${kind}/${f.name}`, full = path.join(dir, mod.name, kind, f.name);
      try {
        if (files.length >= MAX_FILES) throw new Error(`too many mod files (${MAX_FILES} at most)`);
        if (statSync(full).size > MAX_BYTES) throw new Error("larger than 64 KB");
        files.push({ kind, file, data: JSON.parse(readFileSync(full, "utf8").replace(/^\uFEFF/, "")) });
      } catch (err) {
        refused.push(`${file}: ${err instanceof SyntaxError ? `not valid JSON (${err.message})` : (err as Error).message}`);
      }
    }
    if (!any) refused.push(`${mod.name}: nothing in it (a mod has folders named ${MOD_KINDS.join(", ")} with .json files)`);
  }
  refused.push(...applyMods(files));
  if (modFiles().length) console.log(`[mods] ${modFiles().length} on: ${modFiles().map((f) => f.file).join(", ")}`);
  for (const r of refused) console.warn(`[mods] refused ${r}`);
}

export function modsStatus(): ModsStatus {
  const by = new Map<string, string[]>();
  for (const f of modFiles()) {
    const mod = f.file.split("/")[0], what = f.kind === "troops" ? "troop" : f.kind === "items" ? "item" : "building";
    (by.get(mod) ?? by.set(mod, []).get(mod)!).push(`${(f.data as { name: string }).name} (${what})`);
  }
  return { folder: folder(), mods: [...by].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([name, adds]) => ({ name, adds })), refused };
}
