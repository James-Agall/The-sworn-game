// Preloaded into every test process (NODE_OPTIONS=--import) so child processes never pop up a console window on Windows.
import cp from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
if (process.platform === "win32") {
  for (const name of ["spawn", "spawnSync", "execFile", "execFileSync", "exec", "execSync", "fork"]) {
    const orig = cp[name];
    if (typeof orig !== "function") continue;
    cp[name] = function (...args) {
      const i = args.findIndex((a, k) => k > 0 && a && typeof a === "object" && !Array.isArray(a) && typeof a !== "function");
      if (i >= 0) args[i] = { ...args[i], windowsHide: true, detached: false };
      else {
        const f = args.findIndex((a) => typeof a === "function");
        const opts = { windowsHide: true };
        if (f >= 0) args.splice(f, 0, opts);
        else args.push(opts);
      }
      return orig.apply(this, args);
    };
  }
  // Without this, `import { spawn } from "node:child_process"` keeps the unpatched functions.
  syncBuiltinESMExports();
  // Tests stop their servers with the Unix process-group form kill(-pid), which fails on Windows.
  const kill = process.kill.bind(process);
  process.kill = (pid, signal) => kill(Math.abs(pid), signal);
}
