// Strategy mode phase 2 (docs PLAN-strategy-mode.md §1 "card bar"): one card per player regiment along the
// bottom of the screen (strategy mode only; the CSS hides it otherwise). Role tabs filter it; click = select
// that regiment (Shift adds / removes), double-click = also centre the camera on it. main.ts builds the card
// models from the server's armyRegiments + live colonist HP; this module only owns the DOM.
import type { CombatRole } from "@colony/shared/protocol";

export type CardTab = "all" | "melee" | "ranged" | "cavalry" | "siege" | "heroes";
// Strategy mode regiment role -> ui-role<Name>.png (SPRITES.md #82).
const ROLE_ICON: Record<CombatRole, string> = {
  frontline: "Infantry", ranged: "Archers", fast: "Cavalry", shock: "Knights", siege: "Siege", caster: "Clergy",
};
const TABS: { key: CardTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "melee", label: "Melee" },
  { key: "ranged", label: "Ranged" },
  { key: "cavalry", label: "Cavalry" },
  { key: "siege", label: "Siege" },
  { key: "heroes", label: "Heroes" },
];
const TAB_ROLES: Record<Exclude<CardTab, "all" | "heroes">, CombatRole[]> = {
  melee: ["frontline", "shock"],
  ranged: ["ranged", "caster"],
  cavalry: ["fast"],
  siege: ["siege"],
};

export interface RegimentCard {
  id: string;
  name: string;
  // Unit sprite URL for the icon.
  icon: string;
  count: number;
  maxCount: number;
  hpFrac: number;
  role?: CombatRole;
  roleLabel: string;
  // CSS colour of the role.
  roleColor: string;
  hero: boolean;
  // Task force (control group) slot badge.
  slot?: number;
  // Stance icon name when every member shares one.
  stance?: string;
  // Strategy mode phase 3: the current order ("Hold", "Move +2"), when the whole regiment shares one.
  order?: string;
  // Strategy mode phase 4: settings shared by every member ("HF", "Sk", "Cyc", a non-line shape).
  flags?: string;
  // Strategy mode phase 6: morale 0-100 (regiments that can break) and its state.
  morale?: number;
  moraleState?: "wavering" | "routing";
  outflanked?: boolean;
  selected: boolean;
}

interface CardEl {
  el: HTMLButtonElement;
  sig: string;
}

export class RegimentCardBar {
  private tab: CardTab = "all";
  private last: RegimentCard[] = [];
  private els = new Map<string, CardEl>();
  private order = "";
  private picked = -1;
  private readonly newBtn = document.createElement("button");
  private readonly tabsEl = document.createElement("div");
  private readonly listEl = document.createElement("div");

  constructor(
    root: HTMLElement,
    private readonly handlers: { select(id: string, additive: boolean): void; centre(id: string): void; create(): void }
  ) {
    this.tabsEl.className = "reg-tabs";
    const title = document.createElement("h4");
    title.textContent = "Squads";
    this.tabsEl.append(title);
    this.listEl.className = "reg-list";
    for (const t of TABS) {
      const b = document.createElement("button");
      b.className = "reg-tab";
      b.dataset.tab = t.key;
      b.textContent = t.label;
      b.classList.toggle("active", t.key === this.tab);
      this.tabsEl.appendChild(b);
    }
    this.newBtn.id = "reg-new";
    this.newBtn.className = "reg-tab";
    this.newBtn.addEventListener("click", () => { this.newBtn.blur(); this.handlers.create(); });
    this.tabsEl.appendChild(this.newBtn);
    this.setPicked(0);
    root.replaceChildren(this.tabsEl, this.listEl);
    // Keep clicks on the bar from starting a map selection drag.
    root.addEventListener("pointerdown", (e) => e.stopPropagation());
    root.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      const tab = target.closest<HTMLElement>(".reg-tab")?.dataset.tab as CardTab | undefined;
      if (tab) {
        this.tab = tab;
        for (const b of Array.from(this.tabsEl.querySelectorAll("[data-tab]"))) (b as HTMLElement).classList.toggle("active", (b as HTMLElement).dataset.tab === tab);
        this.render(this.last);
        return;
      }
      const id = target.closest<HTMLElement>(".reg-card")?.dataset.id;
      if (id) this.handlers.select(id, e.shiftKey);
    });
    root.addEventListener("dblclick", (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>(".reg-card")?.dataset.id;
      if (id) this.handlers.centre(id);
    });
  }

  // How many soldiers a new squad would take.
  setPicked(n: number) {
    if (n === this.picked) return;
    this.picked = n;
    this.newBtn.textContent = n > 0 ? `+ Create new (${n})` : "+ Create new";
    this.newBtn.classList.toggle("ready", n > 0);
    this.newBtn.title = n > 0 ? "Make a squad of the soldiers you have selected" : "Select soldiers first, then make a squad of them";
  }

  private shows(c: RegimentCard): boolean {
    if (this.tab === "all") return true;
    if (this.tab === "heroes") return c.hero;
    return !c.hero && !!c.role && TAB_ROLES[this.tab].includes(c.role);
  }

  // A few squads need no sorting, and a kind nobody has no tab.
  private sortTabs(cards: RegimentCard[]) {
    const of = (t: CardTab) => cards.some((c) => (t === "heroes" ? c.hero : t === "all" || (!c.hero && !!c.role && TAB_ROLES[t].includes(c.role))));
    for (const b of Array.from(this.tabsEl.querySelectorAll<HTMLElement>("[data-tab]"))) {
      const t = b.dataset.tab as CardTab;
      b.hidden = t !== this.tab && (cards.length <= 6 || !of(t));
      if (t === "all" && this.tab === "all" && cards.length <= 6) b.hidden = true;
    }
  }
  render(cards: RegimentCard[]) {
    this.last = cards;
    this.sortTabs(cards);
    const shown = cards.filter((c) => this.shows(c));
    const seen = new Set<string>();
    for (const c of shown) {
      seen.add(c.id);
      let ce = this.els.get(c.id);
      if (!ce) {
        const el = document.createElement("button");
        el.className = "reg-card";
        el.dataset.id = c.id;
        ce = { el, sig: "" };
        this.els.set(c.id, ce);
      }
      const hp = Math.round(c.hpFrac * 100);
      const sig = [c.name, c.icon, c.count, c.maxCount, hp, c.roleLabel, c.slot ?? "", c.stance ?? "", c.order ?? "", c.flags ?? "", c.morale ?? "", c.moraleState ?? "", c.outflanked ?? "", c.selected].join("|");
      if (sig === ce.sig) continue;
      ce.sig = sig;
      const el = ce.el;
      el.classList.toggle("selected", c.selected);
      el.classList.toggle("empty", c.count === 0);
      el.classList.toggle("wavering", c.moraleState === "wavering");
      el.classList.toggle("routing", c.moraleState === "routing");
      const moraleText = c.morale === undefined ? "" : `, morale ${c.morale}${c.moraleState === "routing" ? " (routing: no orders until it rallies)" : c.moraleState === "wavering" ? " (wavering: -15% damage)" : ""}`;
      el.title = `${c.name}: ${c.count}/${c.maxCount}, ${hp}% health${moraleText}. Click to select, double-click to centre`;
      const moraleColor = (c.morale ?? 100) >= 40 ? "#5aa9ff" : (c.morale ?? 100) >= 15 ? "#ffb02e" : "#ff3b2a";
      const stateText = c.moraleState === "routing" ? "Routing" : c.moraleState === "wavering" ? "Wavering" : c.outflanked ? "Outflanked" : "";
      const hpColor = c.hpFrac > 0.6 ? "#3bd16f" : c.hpFrac > 0.3 ? "#e2b23a" : "#d0452f";
      // Batch 2 (SPRITES.md #82): role icon ahead of the role label (removes itself if the file is missing).
      const roleIcon = c.hero ? "Heroes" : c.roleLabel === "Healer" ? "Clergy" : c.role ? ROLE_ICON[c.role] : "";
      el.innerHTML =
        (c.slot ? `<span class="reg-slot">${c.slot}</span>` : "") +
        `<img class="reg-icon" src="${c.icon}" alt="" />` +
        (c.stance ? `<img class="reg-stance" src="/sprites/icon-stance-${c.stance}.png" alt="" />` : "") +
        `<span class="reg-name"></span>` +
        `<span class="reg-meta"><span class="reg-count">${c.count}/${c.maxCount}</span>${roleIcon ? `<img class="reg-roleicon" src="/sprites/ui-role${roleIcon}.png" alt="" onerror="this.remove()" />` : ""}<span class="reg-role" style="color:${c.roleColor}">${c.roleLabel}</span>${c.order ? `<span class="reg-order">${c.order}</span>` : ""}${c.flags ? `<span class="reg-flags">${c.flags}</span>` : ""}</span>` +
        `<span class="reg-hp"><span style="width:${hp}%;background:${hpColor}"></span></span>` +
        (c.morale !== undefined ? `<span class="reg-morale"><span style="width:${c.morale}%;background:${moraleColor}"></span></span>` : "") +
        (stateText ? `<span class="reg-mstate">${stateText}</span>` : "");
      // Names (hero names, later renames) go in as text, never as markup.
      el.querySelector(".reg-name")!.textContent = c.name;
    }
    for (const [id, ce] of this.els) {
      if (seen.has(id)) continue;
      ce.el.remove();
      this.els.delete(id);
    }
    const order = shown.map((c) => c.id).join(",");
    if (order !== this.order) {
      this.order = order;
      this.listEl.replaceChildren(...shown.map((c) => this.els.get(c.id)!.el));
    }
  }
}
