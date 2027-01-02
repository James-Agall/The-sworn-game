// The in-game guide (GUIDE-2026-11-29.md): a parchment panel opened with ? (Shift + /), the Guide button on the HUD
// or the Guide button on the main menu. Pages: "All controls" (bindings.ts grouped by context, plus the build-tool
// hotkeys read live from TOOLS) and one page per topic (topics.ts). A search box looks across every page. The last
// page is remembered in localStorage (wrapped: private windows and blocked storage just start on the first page).
import { keyHint } from "../keymap";
import { BINDINGS, BINDING_BY_ID, BINDING_CONTEXT_LABEL, type Binding, type BindingContext } from "./bindings";
import { toolHotkeys, TOOL_CATEGORY_LABEL } from "./hotkeys";
import { TOPICS, TOPIC_BY_ID, type GuideSection, type GuideTopic } from "./topics";

const CONTROLS_PAGE = "controls";
const STORE_KEY = "sworn.guide.page";
const SEARCH_MIN = 2;

const CSS = `
#guide-modal{position:fixed;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;background:rgba(18,11,5,.6);font-family:var(--font-serif)}
#guide-modal[hidden]{display:none}
#guide-panel{position:relative;width:min(980px,calc(100vw - 32px));height:min(720px,calc(100vh - 32px));max-height:none;box-sizing:border-box;display:flex;flex-direction:column;text-align:left;padding:18px 20px 14px;overflow:hidden}
#guide-panel .menu-title{font-size:26px;margin:0 40px 8px 0}
#guide-close{position:absolute;top:10px;right:12px;font:inherit;font-size:24px;line-height:1;background:none;border:0;color:var(--ink);cursor:pointer}
#guide-search{font:inherit;font-size:14px;width:100%;box-sizing:border-box;padding:6px 9px;margin:0 0 10px;color:var(--ink);background:#2a27228c;border:1px solid rgba(90,52,24,.6);border-radius:3px}
#guide-search:focus{outline:2px solid var(--seal);outline-offset:0}
.guide-cols{display:flex;gap:16px;flex:1;min-height:0}
#guide-nav{flex:0 0 200px;display:flex;flex-direction:column;gap:3px;overflow-y:auto}
#guide-nav button{font:inherit;font-size:13.5px;text-align:left;padding:5px 8px;color:var(--ink);background:#2a272280;border:1px solid rgba(90,52,24,.45);border-radius:3px;cursor:pointer}
#guide-nav button:hover{background:#2a2722a6}
#guide-nav button[aria-current="page"]{color:var(--seal-ink);background:linear-gradient(180deg,var(--seal),var(--seal-dark));border-color:var(--wood-dark)}
#guide-body{flex:1;min-width:0;overflow-y:auto;padding-right:6px;font-size:14px;line-height:1.45}
#guide-body h3{margin:0 0 2px;font-size:20px}
#guide-body h4{margin:14px 0 4px;font-size:15px}
#guide-body p{margin:4px 0}
#guide-body ul{margin:4px 0;padding-left:20px}
#guide-body .guide-blurb{font-style:italic;color:var(--ink-faint);margin:0 0 8px}
#guide-body .guide-ctl{display:grid;grid-template-columns:minmax(120px,max-content) 1fr;gap:3px 12px;margin:4px 0 6px;font-size:13px}
#guide-body .guide-keys{white-space:nowrap}
#guide-body .guide-ctx{font-size:11.5px;color:var(--ink-faint);font-style:italic}
#guide-body kbd{display:inline-block;font:12px var(--font-sans);padding:1px 5px;margin:1px 0;color:var(--ink);background:#2a2722d9;border:1px solid rgba(90,52,24,.6);border-bottom-width:2px;border-radius:3px}
#guide-body .guide-note{font-size:12px;color:var(--ink-faint)}
#guide-body .guide-box{margin:8px 0;padding:6px 10px;background:#2a272280;border:1px solid rgba(90,52,24,.35);border-radius:3px}
#guide-body .guide-hit{margin:10px 0}
#guide-body .guide-hit a{color:var(--seal);cursor:pointer;text-decoration:underline}
#guide-body mark{background:#38332e99;color:inherit;padding:0 1px}
#guide-body .guide-empty{font-style:italic;color:var(--ink-faint)}
@media (max-width:720px),(max-height:520px){
  #guide-panel{padding:12px 12px 10px;height:calc(100vh - 16px);width:calc(100vw - 16px)}
  #guide-panel .menu-title{font-size:20px;margin-bottom:6px}
  .guide-cols{flex-direction:column;gap:8px}
  #guide-nav{flex:0 0 auto;flex-direction:row;flex-wrap:wrap;max-height:30vh}
  #guide-nav button{font-size:12px;padding:3px 6px}
  #guide-body .guide-ctl{grid-template-columns:1fr}
}
`;

function readStoredPage(): string | null {
  try {
    return window.localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
}
function storePage(page: string) {
  try {
    window.localStorage.setItem(STORE_KEY, page);
  } catch {
    // Storage blocked (private window, previews): the guide just forgets the page.
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Text with every case-insensitive match of `q` wrapped in <mark> (built from text nodes, never innerHTML).
function marked(parent: HTMLElement, text: string, q: string) {
  if (!q) {
    parent.append(text);
    return;
  }
  const lower = text.toLowerCase();
  let at = 0;
  for (let i = lower.indexOf(q); i >= 0; i = lower.indexOf(q, at)) {
    parent.append(text.slice(at, i), el("mark", undefined, text.slice(i, i + q.length)));
    at = i + q.length;
  }
  parent.append(text.slice(at));
}

// Key chips: the first part is a key; later parts are keys too ("Shift" + "Space") unless they start in lower case,
// which makes them a note ("tap", "or Left click", "then Left click").
function keyChips(keys: string[]): HTMLElement {
  const span = el("span", "guide-keys");
  keys.forEach((k, i) => {
    const note = i > 0 && /^[a-z+]/.test(k);
    if (i > 0) span.append(note ? " " : " + ");
    span.append(note ? el("span", "guide-note", k) : el("kbd", undefined, keyHint(k)));
  });
  return span;
}

function controlRows(rows: Binding[], q = "", showContext = false): HTMLElement {
  const grid = el("div", "guide-ctl");
  for (const b of rows) {
    grid.append(keyChips(b.keys));
    const cell = el("div");
    marked(cell, b.action, q);
    if (showContext) cell.append(" ", el("span", "guide-ctx", `(${BINDING_CONTEXT_LABEL[b.context]})`));
    grid.append(cell);
  }
  return grid;
}

function sectionBody(parent: HTMLElement, section: GuideSection, q = "") {
  let ul: HTMLUListElement | null = null;
  for (const line of section.body) {
    if (line.startsWith("- ")) {
      if (!ul) parent.append((ul = el("ul")));
      const li = el("li");
      marked(li, line.slice(2), q);
      ul.append(li);
    } else {
      ul = null;
      const p = el("p");
      marked(p, line, q);
      parent.append(p);
    }
  }
}

const sectionText = (s: GuideSection) => `${s.heading}\n${s.body.join("\n")}`.toLowerCase();
const bindingText = (b: Binding) => `${b.keys.join(" ")} ${b.action}`.toLowerCase();

export interface GuideApi {
  open(page?: string): void;
  close(): void;
  isOpen(): boolean;
}

// Opens the guide from elsewhere (modeTips.ts); set by setupGuide.
let showMe: (() => void) | undefined;
// In a running game: the first page has a button that starts the coach over (main.ts).
export const setShowMe = (fn: () => void) => { showMe = fn; };
export let openGuide: (page?: string) => void = () => {};

export function setupGuide(): GuideApi {
  const style = el("style");
  style.textContent = CSS;
  document.head.append(style);

  const modal = el("div");
  modal.id = "guide-modal";
  modal.hidden = true;
  const panel = el("div", "menu-scroll");
  panel.id = "guide-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Guide");
  const closeBtn = el("button", undefined, "×");
  closeBtn.id = "guide-close";
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close the guide");
  const title = el("h2", "menu-title", "Guide");
  const search = el("input");
  search.id = "guide-search";
  search.type = "search";
  search.placeholder = "Search the guide (controls and topics)";
  search.setAttribute("aria-label", "Search the guide");
  const cols = el("div", "guide-cols");
  const nav = el("nav");
  nav.id = "guide-nav";
  nav.setAttribute("aria-label", "Guide pages");
  const body = el("div");
  body.id = "guide-body";
  cols.append(nav, body);
  panel.append(closeBtn, title, search, cols);
  modal.append(panel);
  document.body.append(modal);

  const pages: { id: string; label: string; hint: string }[] = [
    { id: CONTROLS_PAGE, label: "All controls", hint: "Every key and mouse control, by where it works" },
    ...TOPICS.map((t) => ({ id: t.id, label: t.title, hint: t.blurb })),
  ];
  const stored = readStoredPage();
  let page = stored && (stored === CONTROLS_PAGE || TOPIC_BY_ID.has(stored)) ? stored : TOPICS[0].id;
  const navButtons = new Map<string, HTMLButtonElement>();
  for (const p of pages) {
    const b = el("button", undefined, p.label);
    b.type = "button";
    b.title = p.hint;
    b.addEventListener("click", () => {
      search.value = "";
      show(p.id);
    });
    navButtons.set(p.id, b);
    nav.append(b);
  }

  function renderControls() {
    body.append(el("h3", undefined, "All controls"));
    body.append(el("p", "guide-blurb", "Every key and mouse control, grouped by where it works. Hover a HUD button for its key too."));
    const byContext = new Map<BindingContext, Binding[]>();
    for (const b of BINDINGS) byContext.set(b.context, [...(byContext.get(b.context) ?? []), b]);
    for (const ctx of Object.keys(BINDING_CONTEXT_LABEL) as BindingContext[]) {
      const rows = byContext.get(ctx);
      if (!rows?.length) continue;
      body.append(el("h4", undefined, BINDING_CONTEXT_LABEL[ctx]), controlRows(rows));
    }
    body.append(el("h4", undefined, "Build hotkeys"));
    body.append(el("p", "guide-note", "In strategy mode a key picks that building tool; a click then places it. In adventure mode the digits arm hotbar tools instead."));
    const grid = el("div", "guide-ctl");
    for (const h of toolHotkeys()) {
      grid.append(keyChips([h.key === " " ? "Space" : h.key.toUpperCase()]));
      const cell = el("div", undefined, h.label);
      cell.append(" ", el("span", "guide-ctx", `(${TOOL_CATEGORY_LABEL[h.category]}${h.creativeOnly ? ", creative mode only" : ""})`));
      grid.append(cell);
    }
    body.append(grid);
  }

  function renderTopic(t: GuideTopic) {
    if (t === TOPICS[0] && showMe) {
      const b = el("button", "cmd-btn", "Show me how to play");
      b.type = "button";
      b.title = "Starts the coach (lower left) from its first step; what you have done already is passed over";
      b.addEventListener("click", () => { close(); showMe!(); });
      body.append(b);
    }
    body.append(el("h3", undefined, t.title), el("p", "guide-blurb", t.blurb));
    const rows = t.bindings.map((id) => BINDING_BY_ID.get(id)).filter((b): b is Binding => !!b);
    if (rows.length) {
      const box = el("div", "guide-box");
      box.append(el("strong", undefined, "Controls"), controlRows(rows));
      body.append(box);
    }
    for (const s of t.sections) {
      body.append(el("h4", undefined, s.heading));
      sectionBody(body, s);
    }
  }

  function renderSearch(q: string) {
    body.append(el("h3", undefined, `Search: ${search.value.trim()}`));
    const ctl = BINDINGS.filter((b) => bindingText(b).includes(q));
    const hits: { topic: GuideTopic; section: GuideSection }[] = [];
    for (const t of TOPICS) {
      const titleHit = `${t.title} ${t.blurb}`.toLowerCase().includes(q);
      for (const s of t.sections) if (titleHit || sectionText(s).includes(q)) hits.push({ topic: t, section: s });
    }
    if (!ctl.length && !hits.length) {
      body.append(el("p", "guide-empty", "Nothing found. Try another word, or pick a page on the left."));
      return;
    }
    if (ctl.length) body.append(el("h4", undefined, "Controls"), controlRows(ctl, q, true));
    for (const h of hits) {
      const wrap = el("div", "guide-hit");
      const head = el("h4");
      const link = el("a", undefined, h.topic.title);
      link.tabIndex = 0;
      link.addEventListener("click", () => {
        search.value = "";
        show(h.topic.id);
      });
      link.addEventListener("keydown", (e) => {
        if (e.key === "Enter") link.click();
      });
      head.append(link, " › ");
      marked(head, h.section.heading, q);
      wrap.append(head);
      sectionBody(wrap, h.section, q);
      body.append(wrap);
    }
  }

  function render() {
    body.replaceChildren();
    const q = search.value.trim().toLowerCase();
    for (const [id, b] of navButtons) {
      if (id === page && q.length < SEARCH_MIN) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    }
    if (q.length >= SEARCH_MIN) renderSearch(q);
    else if (page === CONTROLS_PAGE) renderControls();
    else renderTopic(TOPIC_BY_ID.get(page) ?? TOPICS[0]);
    body.scrollTop = 0;
  }

  function show(id: string) {
    page = id === CONTROLS_PAGE || TOPIC_BY_ID.has(id) ? id : TOPICS[0].id;
    storePage(page);
    render();
  }

  function open(id?: string) {
    if (id) {
      search.value = "";
      show(id);
    } else render();
    modal.hidden = false;
    search.focus({ preventScroll: true });
  }
  function close() {
    if (modal.hidden) return;
    modal.hidden = true;
    search.blur();
  }

  search.addEventListener("input", render);
  closeBtn.addEventListener("click", close);
  modal.addEventListener("pointerdown", (e) => {
    if (e.target === modal) close();
  });
  // Keys typed in the guide (the search box) stay in the guide: they must not pick build tools, walk or swing.
  for (const type of ["keydown", "keyup", "keypress"] as const) {
    modal.addEventListener(type, (e) => {
      if ((e as KeyboardEvent).key !== "Escape") e.stopPropagation();
    });
  }
  // Esc closes the guide first (capture, so the game's own Esc handlers do not also act on the same press).
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || modal.hidden) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    },
    true,
  );
  // ? (Shift + / on most layouts) opens / closes it anywhere, except while typing in a field.
  window.addEventListener("keydown", (e) => {
    if (e.key === "?" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat) {
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || t.closest("input, textarea, select"))) return;
      e.preventDefault();
      if (modal.hidden) open();
      else close();
    }
  });
  for (const id of ["guide-btn", "menu-guide"]) {
    document.getElementById(id)?.addEventListener("click", (e) => {
      (e.currentTarget as HTMLElement).blur();
      open();
    });
  }

  openGuide = open;
  return { open, close, isOpen: () => !modal.hidden };
}
