// Phase 7b: every mini game has a drawing, and it draws a whole round without an error (on a stand-in canvas).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const r = spawnSync(process.execPath, ["--import", "tsx", fileURLToPath(new URL("./mini-views-test.ts", import.meta.url))], { stdio: "inherit", windowsHide: true, cwd: fileURLToPath(new URL("../server", import.meta.url)) });
process.exit(r.status ?? 1);
