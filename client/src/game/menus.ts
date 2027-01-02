// menus.ts (F8, FIXES-2026-12-28): one bar for every window, in groups. Hero and Map are there in both modes; Town and
// Army only in strategy mode, where the town and the soldiers are looked after. The windows' own buttons are put out of
// sight (they would take up the screen twice) and pressed from here, so each window works as it did. Escape closes every open window at once.
export interface MenuItem {
  // What the entry is known by; `name` is what it says where that differs, `note` the line under it.
  label: string;
  name?: string;
  note?: string;
  title: string;
  open: () => void;
  // Listed only while this button is (a hero with no companions has no Party, a normal world no Creative tools).
  like?: string;
  strategy?: boolean;
}
export interface MenuGroup { label: string; title: string; strategy?: boolean; items: MenuItem[] }

// Everything Escape closes: the window and the button that shuts it.
const WINDOWS: [string, string][] = [
  ["#hero-modal", "#hs-close"], ["#quest-panel", "#qp-close"], ["#work-panel", "#wp-close"], ["#person-card", "#pc-close"],
  ["#chronicle-panel", "#cp-close"], ["#progression-book", "#progression-close"], ["#trade-panel", "#tp-close"], ["#building-panel", "#bp-close"],
  ["#family-panel", "[aria-label='Close family']"], ["#party-panel", ".cmd-btn"], ["#craft-window", "[aria-label='Close crafting']"],
  ["#loot-panel", "[aria-label='Close']"], ["#store-panel", "[aria-label='Close']"], ["#tavern-panel", "[aria-label='Close']"], ["#army-window", "[aria-label='Close']"], ["#towns-window", "[aria-label='Close']"],
];
// While one of these is up Escape is its own.
const MODALS = ["#main-menu", "#settings-modal", "#guide-modal", "#character-creator-modal", "#demolish-confirm", "#hl-dialogue", "#loading-screen", "#hs-item-menu"];
const up = (sel: string) => {
  const el = document.querySelector<HTMLElement>(sel);
  return !!el && !el.hidden && getComputedStyle(el).display !== "none";
};
const buildOpen = () => { const p = document.getElementById("build-panel"); return !!p && !p.classList.contains("collapsed") && document.body.classList.contains("strategy-mode"); };
export const windowsOpen = () => WINDOWS.filter(([sel]) => up(sel)).map(([sel]) => sel).concat(buildOpen() ? ["#build-panel"] : []);
export function closeWindows() {
  for (const [sel, close] of WINDOWS) if (up(sel)) document.querySelector<HTMLElement>(sel)!.querySelector<HTMLElement>(close)?.click();
  if (buildOpen()) document.getElementById("build-panel-toggle")!.click();
}

// The number of things waiting behind a menu entry.
export function setMenuCount(label: string, n: number) {
  const el = document.querySelector<HTMLElement>(`#menu-groups [data-window="${label}"]`);
  const name = el?.querySelector(".menu-name");
  if (name) name.textContent = n > 0 ? `${label} (${n})` : label;
}
export function setupMenus(groups: MenuGroup[], own: { busy: () => boolean; toStrategy: () => void }) {
  const bar = document.getElementById("control-buttons")!, menu = document.getElementById("menu-dropdown")!;
  const nav = document.createElement("nav");
  nav.id = "menu-groups";
  nav.setAttribute("aria-label", "Windows");
  const lists: { button: HTMLButtonElement; list: HTMLElement; items: { el: HTMLElement; item: MenuItem }[]; group: MenuGroup }[] = [];
  const fold = (keep?: HTMLElement) => {
    for (const l of lists) if (l.list !== keep) {
      l.list.hidden = true;
      l.button.setAttribute("aria-expanded", "false");
    }
  };
  for (const group of groups) {
    const box = document.createElement("div"), button = document.createElement("button"), list = document.createElement("div");
    box.className = `menu-group${group.strategy ? " strategy-menu" : ""}`;
    button.type = "button";
    button.className = "control-btn";
    button.textContent = group.items.length > 1 ? `${group.label} \u25BE` : group.label;
    button.title = group.title;
    button.dataset.menu = group.label;
    button.setAttribute("aria-expanded", "false");
    list.className = "menu-group-list";
    list.setAttribute("role", "menu");
    list.hidden = true;
    const items = group.items.map((item) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `menu-item${item.strategy ? " strategy-menu" : ""}`;
      el.setAttribute("role", "menuitem");
      el.dataset.window = item.label;
      const name = document.createElement("span");
      name.className = "menu-name";
      name.textContent = item.name ?? item.label;
      el.append(name);
      if (item.note) {
        const note = document.createElement("small");
        note.textContent = item.note;
        el.append(note);
      }
      el.title = item.title;
      el.addEventListener("click", () => { el.blur(); fold(); item.open(); });
      list.append(el);
      return { el, item };
    });
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      button.blur();
      if (group.items.length === 1) return fold(), group.items[0].open();
      for (const { el, item } of items) if (item.like) el.hidden = document.querySelector<HTMLElement>(item.like)?.hidden ?? true;
      fold(list);
      list.hidden = !list.hidden;
      button.setAttribute("aria-expanded", String(!list.hidden));
    });
    box.append(button, list);
    nav.append(box);
    lists.push({ button, list, items, group });
  }
  bar.insertBefore(nav, menu);
  // The guide, and the tools of a creative world, sit in the last menu.
  const last = document.getElementById("menu-dropdown-list")!;
  for (const [id, text] of [["creative-btn", "Creative tools"], ["guide-btn", "Guide (?)"]]) {
    const src = document.getElementById(id), el = document.createElement("button");
    if (!src) continue;
    el.type = "button";
    el.className = "menu-item";
    el.setAttribute("role", "menuitem");
    el.textContent = text;
    el.title = src.title;
    el.addEventListener("click", () => src.click());
    last.prepend(el);
    const sync = () => { el.hidden = src.hidden; };
    new MutationObserver(sync).observe(src, { attributes: true, attributeFilter: ["hidden"] });
    sync();
  }
  window.addEventListener("click", (e) => { if (!(e.target as HTMLElement).closest?.("#menu-groups")) fold(); });
  window.addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "Escape") {
      if (MODALS.some(up) || own.busy()) return;
      const menuUp = lists.some((l) => !l.list.hidden);
      if (!menuUp && !windowsOpen().length) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      fold();
      closeWindows();
      return;
    }
    // The keys of a town or army window open it in strategy mode.
    if (!e.shiftKey || (e.code !== "KeyC" && e.code !== "KeyP") || document.body.classList.contains("strategy-mode")) return;
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
    own.toStrategy();
  }, true);
  const style = document.createElement("style");
  style.textContent = `#menu-groups{display:flex;gap:4px}.menu-group{position:relative}
.menu-group-list{position:absolute;left:0;top:calc(100% + 4px);z-index:40;min-width:150px;display:flex;flex-direction:column;gap:2px;padding:6px;background:#2a2722;border:1px solid #4c443a;border-radius:4px;box-shadow:0 6px 16px #0007}
.menu-group-list[hidden],.menu-group-list .menu-item[hidden]{display:none}
#control-buttons .menu-group-list .menu-item{text-align:left;font:13px var(--font-sans);color:#efe8da;text-shadow:none;background:transparent;border:0;box-shadow:none;padding:7px 10px;cursor:pointer;white-space:nowrap}
#control-buttons .menu-group-list .menu-item:hover{background:#38332e}
#menu-groups .menu-item :is(.menu-name,small){display:block}#menu-groups .menu-item small{font:12px var(--font-sans);color:#b5aa97}
body:not(.strategy-mode) .strategy-menu{display:none!important}
#control-buttons>:is(#craft-btn,#hero-btn,#quests-btn,#work-btn,#chronicle-btn,#guide-btn,#hl-family-btn,#creative-btn),#campaign-btn,#party-btn,#town-card #next-bar-toggle{display:none!important}
body:not(.strategy-mode) #town-card #next-bar{display:none!important}
#control-buttons{width:auto!important}
body:not(.strategy-mode) #town-card{display:none!important}`;
  document.head.append(style);
}
