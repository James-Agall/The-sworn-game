// recentLog.ts (Q5.6): the newest server log lines, kept for Settings > Copy log. Imported before anything else that logs.
import os from "node:os";

const KEEP = 300, LINE_MAX = 600;
const lines: string[] = [];
const text = (a: unknown) => (typeof a === "string" ? a : a instanceof Error ? a.stack ?? a.message : JSON.stringify(a) ?? String(a));
for (const level of ["log", "info", "warn", "error"] as const) {
  const write = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    write(...args);
    try {
      lines.push(`${new Date().toISOString()} ${level === "warn" || level === "error" ? level.toUpperCase() + " " : ""}${args.map(text).join(" ").slice(0, LINE_MAX)}`);
      if (lines.length > KEEP) lines.splice(0, lines.length - KEEP);
    } catch { /* a value that cannot be printed: the log itself has it */ }
  };
}

// A player pastes this in public: the folder that carries their account name is written as ~.
const HOMES = [...new Set([os.homedir(), os.homedir().replaceAll("\\", "/"), JSON.stringify(os.homedir()).slice(1, -1)])].filter((h) => h.length > 3);
export const withoutHome = (s: string) => HOMES.reduce((t, h) => t.replaceAll(h, "~"), s);
export const recentLog = (n = KEEP) => lines.slice(-n).map(withoutHome);
