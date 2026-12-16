#!/usr/bin/env node
// Plays a recorded game again and says whether it went exactly the same (server/src/recording.ts).
//   COLONY_RECORD=<folder>   on the server: each save that is loaded starts a recording in there
//   node scripts/replay.mjs <recording folder>
// A bug seen once can then be looked at as often as needed: add logging and play the same recording.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), dir = process.argv[2] && path.resolve(process.argv[2]);
if (!dir) { console.error("usage: node scripts/replay.mjs <recording folder>"); process.exit(2); }
const head = JSON.parse(readFileSync(path.join(dir, "game.jsonl"), "utf8").split("\n", 1)[0]);
const port = await new Promise((res) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => res(port)); }); });
const saves = mkdtempSync(path.join(tmpdir(), "colony-replay-"));
const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
  cwd: path.join(root, "server"), stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, ...head.env, COLONY_REPLAY: dir, COLONY_RECORD: "", COLONY_SAVE_DIR: saves, PORT: String(port) },
});
child.stdout.on("data", (d) => { for (const l of String(d).split("\n")) if (process.env.REPLAY_ALL || l.startsWith("[replay]")) console.log(l); });
child.on("exit", (code) => { rmSync(saves, { recursive: true, force: true }); process.exit(code ?? 1); });
