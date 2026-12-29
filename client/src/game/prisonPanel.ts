// prisonPanel.ts (F12 to F15): the Prison's part of the building panel: each prisoner with how far they have come over,
// and what to do with them.
import type { PrisonAct, PrisonInfo } from "@colony/shared/prison";

export function showPrison(parent: HTMLElement, info: PrisonInfo | undefined, act: (id: string, act: PrisonAct) => void) {
  let root = document.getElementById("prison-panel");
  if (!root) {
    root = document.createElement("section");
    root.id = "prison-panel";
    root.style.cssText = "max-height:46vh;overflow:auto";
    parent.append(root);
  }
  root.hidden = !info;
  if (!info) return root.replaceChildren();
  const el = (tag: string, text = "") => Object.assign(document.createElement(tag), { textContent: text });
  const top = root.scrollTop;
  const rows = info.held.map((h) => {
    const row = el("div"), bar = Object.assign(document.createElement("progress"), { max: 1, value: h.done });
    row.className = "prisoner";
    row.style.margin = "6px 0";
    bar.style.cssText = "width:100%;accent-color:#6f8f3a";
    bar.title = `${Math.floor(h.done * 100)}% won over`;
    row.append(el("b", h.name), ` ${h.who} · ${h.ready ? "ready to join you" : info.hall ? `${Math.floor(h.done * 100)}% won over` : h.hungry ? "hungry: not coming over" : `${h.daysLeft} day${h.daysLeft === 1 ? "" : "s"} more at most`}`, bar);
    const acts = el("div");
    acts.style.cssText = "display:flex;flex-wrap:wrap;gap:4px";
    row.append(acts);
    const button = (label: string, what: PrisonAct) => {
      const b = el("button", label) as HTMLButtonElement;
      b.className = "cmd-btn";
      b.dataset.prison = what;
      b.onclick = () => { b.blur(); act(h.id, what); };
      acts.append(b);
    };
    if (h.ready) (button("Worker", "worker"), button(`Soldier (${h.soldier})`, "soldier"));
    button(`Ransom (${h.ransom} gold)`, "ransom");
    button("Let go", "free");
    return row;
  });
  root.replaceChildren(el("h4", info.hall ? `Prisoners kept here · ${info.held.length}` : `Cells · ${info.held.length}/${info.cells}`),
    el("p", info.hall ? `Bound before the Town Hall and fed from the town stores. ${info.cells ? "Every cell is taken: a guard takes them in when one is free." : "Build a Prison and a guard takes them there."} Only in a cell do they come over to you.` : info.held.length ? "Prisoners eat from the town stores. Fed, they come over in time; the hero can talk to them once a day (E at the door)." : "Beaten enemies your troops take alive are led here by a guard."), ...rows);
  root.scrollTop = top;
}
