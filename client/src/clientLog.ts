// clientLog.ts (Q5.6): the page's newest warnings and errors, and Settings > Copy log, which puts them on the clipboard
// with the server's newest lines (server/src/recentLog.ts) for a bug report. Imported first, so early errors are kept.
import { APP_VERSION } from "./about";

const KEEP = 100;
const lines: string[] = [];
const keep = (level: string, text: string) => {
  lines.push(`${new Date().toISOString()} ${level} ${text.slice(0, 600)}`);
  if (lines.length > KEEP) lines.shift();
};
const say = (a: unknown) => { if (a instanceof Error) return a.stack ?? a.message; if (typeof a === "string") return a; try { return JSON.stringify(a) ?? String(a); } catch { return String(a); } };
for (const level of ["warn", "error"] as const) {
  const write = console[level].bind(console);
  console[level] = (...args: unknown[]) => { write(...args); keep(level.toUpperCase(), args.map(say).join(" ")); };
}
window.addEventListener("error", (e) => keep("ERROR", `${e.message} (${e.filename}:${e.lineno}) ${e.error?.stack ?? ""}`));
window.addEventListener("unhandledrejection", (e) => keep("ERROR", `unhandled: ${say(e.reason)}`));

async function reportText(serverUrl: string): Promise<string> {
  let server: string;
  try {
    const res = await fetch(`${serverUrl.replace(/^ws/, "http")}/log`, { cache: "no-store" });
    server = res.ok ? ((await res.json()) as { lines: string[] }).lines.join("\n") : "(only the host can read the server's log)";
  } catch { server = "(the server did not answer)"; }
  return [
    `The Sworn Game ${APP_VERSION}, ${new Date().toISOString()}`,
    `${navigator.userAgent}; screen ${innerWidth}x${innerHeight} at ${devicePixelRatio}`,
    "", "== page ==", lines.join("\n") || "(no warnings or errors)", "", "== server ==", server,
  ].join("\n");
}

async function toClipboard(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* no permission, or not a secure page */ }
  const area = document.createElement("textarea");
  area.value = text;
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy refused");
}

export function setupCopyLog(serverUrl: string) {
  const btn = document.getElementById("copy-log") as HTMLButtonElement;
  const note = document.getElementById("copy-log-note")!;
  btn.addEventListener("click", async () => {
    btn.blur();
    btn.disabled = true;
    try {
      const text = await reportText(serverUrl);
      await toClipboard(text);
      note.textContent = `Copied ${text.split("\n").length} lines. Paste them into your bug report.`;
    } catch { note.textContent = "The log could not be copied."; }
    btn.disabled = false;
  });
}
