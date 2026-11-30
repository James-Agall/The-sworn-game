// Hero's garden and cooking (FARMING-2026-11-30.md): in-process regression (farming-regression.mts); no server
// needed.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const save = mkdtempSync(path.join(tmpdir(), "colony-farming-"));
const r = spawnSync(process.execPath, ["--import", "tsx", "farming-regression.mts"], {
  cwd: import.meta.dirname,
  env: { ...process.env, COLONY_TEST_HOOKS: "1", COLONY_SAVE_DIR: save },
  stdio: "inherit",
});
rmSync(save, { recursive: true, force: true });
process.exit(r.status ?? 1);
