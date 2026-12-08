// Developer only: what the NPC strategy engine was asked, what it could pick, what it picked and who chose.
interface Row { at: number; summary: string; facts: string[]; options: string[]; pick: string; by: "model" | "code"; reason: string }

export function showStrategyDebug(serverUrl: string) {
  const box = document.createElement("pre");
  box.style.cssText = "position:fixed;right:8px;top:8px;z-index:100;max-width:420px;max-height:60vh;overflow:auto;background:#111d;color:#dfd;font:11px monospace;padding:8px;white-space:pre-wrap";
  box.textContent = "Strategy debug: waiting for the server...";
  document.body.appendChild(box);
  const url = `${serverUrl.replace(/^ws/, "http")}/debug/strategy`;
  setInterval(async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) { box.textContent = "Strategy debug is off on the server (set SWORN_STRATEGY_DEBUG=1)."; return; }
      const rows = (await res.json()) as Row[];
      box.textContent = rows.length
        ? rows.slice(-6).reverse().map((r) => `${r.summary}\n  options: ${r.options.join(", ")}\n  pick: ${r.pick} (${r.by}: ${r.reason})\n  ${r.facts.join("\n  ")}`).join("\n\n")
        : "Strategy debug: no decisions yet.";
    } catch { box.textContent = "Strategy debug: server not reachable."; }
  }, 2000);
}
