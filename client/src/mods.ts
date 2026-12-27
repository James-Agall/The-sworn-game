// Q7.12: the mods the server has on (in its welcome), added here too: names, recipes and troop lines by shared/src/mods.ts, and
// each item's borrowed picture. Also Settings > Mods: what is on, and why a file was refused.
import { applyMods, MOD_ITEM_PICTURE, type ModFile, type ModsStatus } from "@colony/shared/mods";
import { ITEM_ICON } from "./spriteRegistry";

export function useMods(files: ModFile[]) {
  for (const id of Object.keys(MOD_ITEM_PICTURE)) delete ITEM_ICON[`item:${id}`];
  for (const why of applyMods(files)) console.warn(`[mods] ${why}`);
  for (const [id, like] of Object.entries(MOD_ITEM_PICTURE)) ITEM_ICON[`item:${id}`] = ITEM_ICON[`item:${like}`];
}

export function setupModsSetting(serverUrl: string) {
  const list = document.getElementById("set-mods")!;
  const line = (text: string, cls = "set-note") => { const p = document.createElement("p"); p.className = cls; p.textContent = text; return p; };
  const show = (s: ModsStatus) => list.replaceChildren(
    ...(s.mods.length ? s.mods.map((m) => line(`${m.name}: ${m.adds.join(", ")}`)) : [line("No mods are on.")]),
    ...s.refused.map((r) => line(`Refused: ${r}`, "set-note mod-refused")),
    line(`Mods go in ${s.folder} and are read when the game starts.`),
  );
  new IntersectionObserver((seen) => {
    if (!seen.some((e) => e.isIntersecting)) return;
    fetch(`${serverUrl.replace(/^ws/, "http")}/mods`).then(async (res) => {
      if (res.ok) show(await res.json());
      else list.replaceChildren(line("The host of this match chooses the mods."));
    }).catch(() => list.replaceChildren(line("Waiting for the game's server.")));
  }).observe(list);
}
