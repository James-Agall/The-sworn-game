// Builders / respawn status lines, the game-over overlay and the heir picker. Split out of main.ts (2026-11-26).
import { menuPrefs } from "../menu";
import { setupCreative } from "../creative";
import type { PlayerSnapshot, ColonistSnapshot, DownedSnapshot } from "@colony/shared/protocol";
import { newWorldRules } from "../startup";

// Closure state from main.ts. Plain fields are fixed references (objects mutated in place, functions); the
// readonly / settable ones are live getters (or setters) onto main's `let` variables.
export interface GameOverContext {
  sendMessage: (msg: object) => void;
  creativeUi: ReturnType<typeof setupCreative>;
}

export function createGameOver(game: GameOverContext) {
  const { sendMessage, creativeUi } = game;
  // ---- Builders counter and game over ----
  const statBuildersEl = document.getElementById("stat-builders")!;
  const statRespawnEl = document.getElementById("stat-respawn")!;
  function refreshBuilderCount(colonists: ColonistSnapshot[], isNight: boolean) {
    let total = 0;
    let working = 0;
    for (const c of colonists) {
      if (c.kind !== "builder") continue;
      total++;
      if (!isNight && (c.state === "building" || c.state === "carrying" || c.state === "repairing" || c.state === "toRepair")) working++;
    }
    statBuildersEl.textContent = `Builders  ${working}/${total} working`;
  }
  const gameOverEl = document.getElementById("game-over")!;
  // Village life phase 5: a dead rider with `heirs` picks one (heir picker); dead without heirs is game over.
  const heirPickerEl = document.getElementById("heir-picker")!;
  const heirListEl = document.getElementById("heir-list")!;
  let heirListKey = "";
  // Q4.16: down, not dead (server/src/downed.ts): what happened, how long, and what can be done about it.
  const downedEl = document.getElementById("downed-panel")!;
  const downedTitle = document.getElementById("downed-title")!, downedText = document.getElementById("downed-text")!, downedActs = document.getElementById("downed-acts")!;
  const downedButton = (label: string, title: string, act: "ransom" | "escape" | "rescue") => {
    const b = document.createElement("button");
    b.className = "econ-btn";
    b.dataset.act = act;
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", () => {
      b.blur();
      sendMessage({ type: "downed", act });
    });
    return b;
  };
  const ransomBtn = downedButton("", "Your people pay and you wake at home", "ransom");
  const rescueBtn = downedButton("Call for rescue", "Your followers, companions and idle soldiers march to you, up to twenty", "rescue");
  const escapeBtn = downedButton("", "You get away alone, badly hurt", "escape");
  downedActs.append(ransomBtn, rescueBtn, escapeBtn);
  const setText = (e: HTMLElement, t: string) => { if (e.textContent !== t) e.textContent = t; };
  function refreshDowned(d: DownedSnapshot | undefined) {
    downedEl.hidden = !d;
    if (!d) return;
    const held = d.kind === "captured", coming = d.coming ? ` ${d.coming} of your people ${d.coming === 1 ? "is" : "are"} on the way.` : "";
    setText(downedTitle, held ? "Captured" : d.bleeding ? "Bleeding Out" : d.kind === "robbed" ? "Beaten and Robbed" : "Wounded");
    setText(downedText, held
      ? `You are held in their camp. Your people can pay for you, or fight their way to you.${coming}`
      : d.bleeding ? `You fell again before your wounds had healed, and nobody is near. If no help reaches you in ${d.left} s, you die.${coming}`
      : d.kind === "robbed" ? `Everything in your pack is gone. You come to in ${d.left} s.` : `You come to in ${d.left} s.`);
    ransomBtn.hidden = escapeBtn.hidden = !held;
    rescueBtn.hidden = !held && !d.bleeding;
    if (!held) return;
    setText(ransomBtn, `Pay the ransom (${d.ransom} gold)`);
    ransomBtn.disabled = !d.canPay;
    setText(escapeBtn, d.left ? `Escape (in ${d.left} s)` : "Escape");
    escapeBtn.disabled = d.left > 0;
  }
  function refreshGameOver(me: PlayerSnapshot | undefined) {
    const heirs = me?.dead ? me.heirs ?? [] : [];
    refreshDowned(me?.dead ? me.downed : undefined);
    gameOverEl.hidden = !(me?.dead && !me.downed && !me.road && heirs.length === 0);
    const aim = document.getElementById("game-over-aim")!;
    aim.hidden = !me?.reign;
    if (me?.reign) setText(aim, `Your aim was to ${me.reign.text}. ${me.reign.done ? "You did it." : "It is left undone."}`);
    heirPickerEl.hidden = heirs.length === 0;
    const key = JSON.stringify(heirs);
    if (key === heirListKey) return;
    heirListKey = key;
    heirListEl.replaceChildren(
      ...heirs.map((h) => {
        const b = document.createElement("button");
        b.className = "menu-btn secondary heir-btn";
        const role = h.kind.replace(/[A-Z]/g, (ch) => " " + ch.toLowerCase());
        b.textContent = h.id === "church" ? h.name : `${h.name}: ${role}${h.heroLevel ? `, level ${h.heroLevel}` : ""}${h.ageDays !== undefined ? `, ${h.ageDays} days old` : ""}`;
        b.addEventListener("click", () => {
          b.blur();
          sendMessage({ type: "chooseHeir", id: h.id });
        });
        return b;
      })
    );
  }
  document.getElementById("game-over-restart")!.addEventListener("click", (e) => {
    (e.currentTarget as HTMLButtonElement).blur();
    sendMessage({ type: "restart", difficulty: menuPrefs.preferredDifficulty, worldSize: menuPrefs.preferredWorldSize, creative: creativeUi.on, solo: menuPrefs.preferredSolo && !creativeUi.on, rules: newWorldRules(menuPrefs) });
  });
  return { refreshGameOver, refreshBuilderCount, statRespawnEl };
}
