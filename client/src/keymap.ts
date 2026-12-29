// keymap.ts (Q5.7): the player's own keys. Every key handler in the client keeps testing for the default key; a chosen
// key swaps places with the default one, and key events are translated here, before any handler sees them. So a change
// reaches everything a key does (with Shift, Ctrl or Alt too), no two actions can end on one key, and typing in a text
// field is never touched.
const PREF = "sworn.keys";

export interface KeyAction { code: string; label: string }
export const KEY_ACTIONS: KeyAction[] = [
  { code: "KeyW", label: "Walk up" }, { code: "KeyA", label: "Walk left" }, { code: "KeyS", label: "Walk down" }, { code: "KeyD", label: "Walk right" },
  { code: "KeyE", label: "Talk, enter, gather, take the helm" },
  { code: "Space", label: "Use the tool, dodge; with Shift: pause" },
  { code: "Tab", label: "Strategy view" },
  { code: "Backquote", label: "Hero sheet" },
  { code: "KeyJ", label: "Adventure journal" },
  { code: "KeyF", label: "Troops: follow" },
  { code: "KeyC", label: "Troops: charge; with Shift: crafting" },
  { code: "KeyM", label: "With Shift: campaign map" },
  { code: "KeyP", label: "With Shift: party screen" },
  { code: "KeyG", label: "Strategy mode, with Shift: follow" },
  { code: "KeyH", label: "Troops: hold" },
  { code: "KeyQ", label: "With Shift: formation shape" },
];

const PUNCT: Record<string, [string, string]> = {
  Backquote: ["`", "~"], Minus: ["-", "_"], Equal: ["=", "+"], BracketLeft: ["[", "{"], BracketRight: ["]", "}"], Backslash: ["\\", "|"],
  Semicolon: [";", ":"], Quote: ["'", '"'], Comma: [",", "<"], Period: [".", ">"], Slash: ["/", "?"], Space: [" ", " "],
};
const DIGIT_SHIFT = ")!@#$%^&*(";
const NAMED: Record<string, string> = { ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Space: "Space", Tab: "Tab", Home: "Home", End: "End", Insert: "Ins", Delete: "Del", PageUp: "PgUp", PageDown: "PgDn" };

// Esc, Enter and the modifiers keep their meaning; F11 / F12 belong to the window.
export const canBind = (code: string) => /^(Key[A-Z]|Digit\d|F([1-9]|10))$/.test(code) || code in PUNCT || code in NAMED;
export function keyOf(code: string, shift: boolean): string {
  if (/^Key[A-Z]$/.test(code)) return shift ? code[3] : code[3].toLowerCase();
  if (/^Digit\d$/.test(code)) return shift ? DIGIT_SHIFT[Number(code[5])] : code[5];
  return PUNCT[code]?.[shift ? 1 : 0] ?? code;
}
export function codeName(code: string): string {
  return NAMED[code] ?? (/^Key[A-Z]$/.test(code) ? code[3] : /^Digit\d$/.test(code) ? code[5] : PUNCT[code]?.[0] ?? code);
}

// Pressed key -> the default key it stands for. Always a set of swaps, so it is its own full description.
export type KeySwaps = Record<string, string>;
export const pressedFor = (swaps: KeySwaps, action: string) => Object.keys(swaps).find((k) => swaps[k] === action) ?? action;
export function bind(swaps: KeySwaps, action: string, pressed: string): KeySwaps {
  const next = { ...swaps }, before = pressedFor(swaps, action), had = swaps[pressed] ?? pressed;
  next[pressed] = action;
  next[before] = had;
  for (const k of Object.keys(next)) if (next[k] === k) delete next[k];
  return next;
}
export function sanitizeSwaps(v: unknown): KeySwaps {
  if (!v || typeof v !== "object") return {};
  const e = Object.entries(v).filter(([a, b]) => canBind(a) && typeof b === "string" && canBind(b));
  const from = e.map(([a]) => a).sort().join(), to = e.map(([, b]) => b).sort().join();
  return from === to && new Set(e.map(([, b]) => b)).size === e.length ? (Object.fromEntries(e) as KeySwaps) : {};
}

let swaps: KeySwaps = {};
// Settings is waiting for a key: it gets the key as pressed, and nothing else hears it.
let captureKey: ((e: KeyboardEvent) => void) | null = null;
const listeners = new Set<() => void>();
export const onKeysChanged = (fn: () => void) => { listeners.add(fn); };
// The name of the key that now does what `name` ("E", "Tab", "`") does by default, for prompts and the guide.
export function keyName(name: string): string {
  const code = /^[A-Z]$/.test(name) ? `Key${name}` : /^\d$/.test(name) ? `Digit${name}` : Object.keys(NAMED).find((c) => NAMED[c] === name) ?? Object.keys(PUNCT).find((c) => PUNCT[c][0] === name);
  return code ? codeName(pressedFor(swaps, code)) : name;
}
// "Shift+C", "W A S D", "E  Take the helm": the key names in a hint, renamed one by one.
export const keyHint = (text: string) => (Object.keys(swaps).length ? text.replace(/(?<![A-Za-z'’`])(Tab|Space|[A-Z`])(?![A-Za-z'’])/g, (m) => keyName(m)) : text);

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
  || (t instanceof HTMLInputElement && !["checkbox", "radio", "button", "range"].includes(t.type)));

export function installKeymap() {
  try { swaps = sanitizeSwaps(JSON.parse(localStorage.getItem(PREF) ?? "{}")); } catch { swaps = {}; }
  let own: Event | null = null;
  const translate = (e: KeyboardEvent) => {
    if (captureKey && e !== own) { if (e.type === "keydown") captureKey(e); return; }
    const code = swaps[e.code];
    // A key's release is always translated: it types nothing, and a walk begun before a text field took over must end.
    if (e === own || !code || (e.type === "keydown" && typing(e.target))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    own = new KeyboardEvent(e.type, { code, key: keyOf(code, e.shiftKey), shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey, repeat: e.repeat, bubbles: true, cancelable: true, composed: true });
    (e.target ?? window).dispatchEvent(own);
    own = null;
  };
  window.addEventListener("keydown", translate, true);
  window.addEventListener("keyup", translate, true);
}

function store(next: KeySwaps) {
  swaps = next;
  try { localStorage.setItem(PREF, JSON.stringify(swaps)); } catch { /* private mode: until the page closes */ }
  relabel();
  for (const fn of listeners) fn();
}

// The page's fixed hints (button titles, key caps): kept with their first text, renamed when the keys change.
const texts = new Map<Element, { was: string; now: string }>();
const titles = new Map<Element, { was: string; now: string }>();
function relabel() {
  for (const el of Array.from(document.querySelectorAll("kbd, .hb-hint, .cmd-hint"))) {
    if (el.children.length) continue;
    const t = texts.get(el), was = t && t.now === el.textContent ? t.was : el.textContent ?? "", now = keyHint(was);
    texts.set(el, { was, now });
    if (el.textContent !== now) el.textContent = now;
  }
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("button[title]"))) {
    const t = titles.get(el), was = t && t.now === el.title ? t.was : el.title;
    const now = was.replace(/\((?:Shift\+|Ctrl\+)?(?:[A-Z`]|Tab|Space)(?=[;,)])/g, (m) => m.replace(/(Tab|Space|[A-Z`])$/, (k) => keyName(k)));
    titles.set(el, { was, now });
    if (el.title !== now) el.title = now;
  }
}

export function setupKeySettings() {
  const list = document.getElementById("key-list")!;
  let waiting: { action: KeyAction; stop: () => void } | null = null;
  const render = () => {
    list.replaceChildren(...KEY_ACTIONS.map((action) => {
      const row = document.createElement("div");
      row.className = "menu-setting";
      const label = document.createElement("span");
      label.textContent = action.label;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-btn key-btn";
      const mine = waiting?.action === action;
      btn.textContent = mine ? "Press a key…" : codeName(pressedFor(swaps, action.code));
      btn.setAttribute("aria-label", `${action.label}: ${btn.textContent}`);
      btn.addEventListener("click", () => { btn.blur(); if (mine) waiting?.stop(); else listen(action); });
      row.append(label, btn);
      return row;
    }));
  };
  const listen = (action: KeyAction) => {
    waiting?.stop();
    const take = (e: KeyboardEvent) => {
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code !== "Escape" && !canBind(e.code)) return;
      waiting?.stop();
      if (e.code !== "Escape") store(bind(swaps, action.code, e.code));
    };
    captureKey = take;
    waiting = { action, stop: () => { captureKey = null; waiting = null; render(); } };
    render();
  };
  document.getElementById("keys-reset")!.addEventListener("click", () => { waiting?.stop(); store({}); render(); });
  onKeysChanged(render);
  render();
  relabel();
}
