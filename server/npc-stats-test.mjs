// NPC stats, traits and passions (PLAN-NPC-STATS-2026-12-10.md): in-process regression (npc-stats-regression.mts); no
// server needed. Runs with rolled stats (the runner gives every other suite COLONY_FLAT_STATS=1).
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const save = mkdtempSync(path.join(tmpdir(), "colony-npc-stats-"));
const env = { ...process.env, COLONY_TEST_HOOKS: "1", COLONY_SAVE_DIR: save };
delete env.COLONY_FLAT_STATS;
const r = spawnSync(process.execPath, ["--import", "tsx", "npc-stats-regression.mts"], { cwd: import.meta.dirname, env, stdio: "inherit" });
rmSync(save, { recursive: true, force: true });
process.exit(r.status ?? 1);
