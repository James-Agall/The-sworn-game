// Q5.2: Settings > Local NPC dialogue: the choice (kept by the server), and whether Ollama and its model are there.
import type { DialogueStatus } from "@colony/shared/protocol";

export function setupDialogueSetting(serverUrl: string) {
  const URL_ = `${serverUrl.replace(/^ws/, "http")}/dialogue`;
  const select = document.getElementById("set-llm") as HTMLSelectElement;
  const note = document.getElementById("set-llm-note")!;
  const show = (s: DialogueStatus) => {
    select.disabled = false;
    select.value = s.mode;
    note.classList.toggle("warn", !(s.ollama && s.hasModel));
    note.textContent = !s.ollama
      ? `Ollama not found: villagers use written lines. To let them speak freely, install Ollama from ollama.com, then run this once in a terminal: ollama pull ${s.model}`
      : !s.hasModel
        ? `Ollama found, but not the model ${s.model}. Run this once in a terminal (a download of a few GB): ollama pull ${s.model}`
        : `Ollama found, with the model ${s.model}.${s.mode === "off" ? " Choose Talk to use it." : ""}`;
  };
  const ask = async (init?: RequestInit, query = "") => {
    try {
      const res = await fetch(URL_ + query, init);
      if (res.ok) show(await res.json());
      else note.textContent = "Only the host of this match can change this.";
    } catch { note.textContent = "Waiting for the game's server."; }
  };
  const refresh = () => { note.textContent = "Looking for Ollama…"; void ask(); };
  // Looked up each time the setting comes into view (the menu's Settings and the in-game window share this panel).
  new IntersectionObserver((seen) => { if (seen.some((e) => e.isIntersecting)) refresh(); }).observe(select);
  select.addEventListener("change", () => void ask({ method: "POST", headers: { "X-Colony-Quit": "1" } }, `?mode=${select.value}`));
}
