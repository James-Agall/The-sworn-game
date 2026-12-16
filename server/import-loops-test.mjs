// No server file may join an import loop that is not already in scripts/import-loops.txt (QUEUE-ENGINE-2026-12-16.md E13).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const r = spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/import-loops.mjs", import.meta.url))], { stdio: "inherit" });
process.exit(r.status ?? 1);
