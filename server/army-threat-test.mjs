// Q3.10 army and threat: in-process, seeded (army-threat-regression.mts), the longer run (3 seeds, 3 days of prowlers); no server needed.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const save = mkdtempSync(path.join(tmpdir(), "colony-army-threat-"));
const r = spawnSync(process.execPath, ["--import", "tsx", "army-threat-regression.mts"], {
  cwd: import.meta.dirname,
  env: { ...process.env, COLONY_TEST_HOOKS: "1", COLONY_SAVE_DIR: save },
  stdio: "inherit",
});
rmSync(save, { recursive: true, force: true });
process.exit(r.status ?? 1);
