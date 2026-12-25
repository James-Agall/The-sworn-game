// Q5.2: the host's Local NPC dialogue choice, kept between launches in options.json beside the saves, and whether
// Ollama and the game's model are there. SWORN_LLM_MODE, when set, wins over the file (developers and tests).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { DialogueStatus } from "@colony/shared/protocol";
import { AUTOSAVE_ENABLED, SAVE_DIR } from "../constants.js";
import { llm, type LlmMode } from "./client.js";

const FILE = path.join(SAVE_DIR, "options.json");
const read = (): Record<string, unknown> => {
  try { const o = JSON.parse(readFileSync(FILE, "utf8")); return o && typeof o === "object" ? o : {}; } catch { return {}; }
};

export function restoreDialogueMode() {
  if (process.env.SWORN_LLM_MODE || !AUTOSAVE_ENABLED) return;
  if (read().dialogue === "talk") llm.setMode("talk");
}

export function chooseDialogueMode(mode: LlmMode, keep: boolean) {
  const changed = mode !== llm.getMode();
  llm.setMode(mode);
  if (changed && mode === "talk") void llm.preload();
  if (!keep || !AUTOSAVE_ENABLED) return;
  try {
    mkdirSync(SAVE_DIR, { recursive: true });
    writeFileSync(FILE, JSON.stringify({ ...read(), dialogue: mode }, null, 1) + "\n");
  } catch (err) { console.warn("[llm] the dialogue setting was not kept:", (err as Error).message); }
}

// Asked only while Settings is open: it works with the setting off too, so a player can check before turning it on.
export async function dialogueStatus(): Promise<DialogueStatus> {
  const status: DialogueStatus = { mode: llm.getMode(), model: llm.model, ollama: false, hasModel: false };
  try {
    const res = await fetch(llm.url + "/api/tags", { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return status;
    const { models } = (await res.json()) as { models?: { name?: string }[] };
    if (!Array.isArray(models)) return status;
    status.ollama = true;
    status.hasModel = models.some((m) => m?.name === llm.model || m?.name === `${llm.model}:latest`);
  } catch { /* not running */ }
  return status;
}
