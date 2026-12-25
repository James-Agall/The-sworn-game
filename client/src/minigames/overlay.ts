// Phase 7b mini games (Q7b.1), client side: one overlay in the crafting window's parchment for every game. It shows what
// a building offers, plays the round in fixed steps (shared/src/minigames/engine.ts), sends the inputs for the server
// to check and shows the pay. Server text goes in with textContent only.
import { MINI_DT, MINI_GAMES, MINI_H, MINI_W, MiniRound, type MiniKey } from "@colony/shared/minigames";
import type { ClientMessage, MiniOffer, ServerMessage } from "@colony/shared/protocol";
import { warm } from "./draw";
import { MINI_VIEWS } from "./views";
import "./overlay.css";

type MiniMessage = Extract<ServerMessage, { type: "miniGame" }>;
export interface MiniOverlayDeps { send: (m: ClientMessage) => void; sound: (key: string) => void; order: (tile: number, recipe: string) => void; tileAt: (tx: number, ty: number) => number }
export interface MiniOverlay { onMessage(m: MiniMessage): void; openAt(tx: number, ty: number): void; isOpen(): boolean }

const KEY_OF: Record<string, MiniKey> = {
  Space: "a", KeyE: "a", Enter: "a", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r", ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d",
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [[`Digit${n}`, String(n)], [`Numpad${n}`, String(n)]])),
};
const GRADES = ["Poor", "Good", "Fine"];
const ASSIST_PREF = "sworn-mini-assist";

let instance: MiniOverlay | undefined;
// The building panel's button (game/buildingPanel.ts). No-op before setup.
export const openMiniGame = (tx: number, ty: number) => instance?.openAt(tx, ty);

export const miniGameOpen = () => !!instance?.isOpen();

export function setupMiniOverlay(deps: MiniOverlayDeps): MiniOverlay {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const button = (label: string, on: () => void, cls = "mini-btn") => {
    const b = el("button", cls, label);
    b.addEventListener("click", on);
    return b;
  };
  const shade = el("div");
  shade.id = "mini-game";
  shade.hidden = true;
  const panel = el("section", "menu-scroll mini-panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Work by hand");
  const head = el("header", "mini-head");
  const title = el("h2"), sub = el("span", "mini-sub");
  head.append(title, sub, button("×", () => close(), "mini-close"));
  const body = el("div", "mini-body");
  const canvas = el("canvas");
  const time = el("progress", "mini-time");
  time.max = 1;
  panel.append(head, body);
  shade.append(panel);
  document.body.append(shade);
  const g = canvas.getContext("2d")!;

  let offers: MiniOffer[] = [], offer: MiniOffer | undefined;
  let round: MiniRound | undefined, last = 0, acc = 0, frame = 0, sent = false, slow = false;
  const recipeOf = new Map<string, string>();
  let assist = false;
  try { assist = localStorage.getItem(ASSIST_PREF) === "1"; } catch { /* no storage: off */ }

  const show = () => { shade.hidden = false; panel.classList.toggle("playing", !!round); };
  function close() {
    // Money on the table: up and away means settling as it stands (the server keeps the stakes otherwise).
    if (round && !sent && ["wagers", "haggling"].includes(round.game.id)) { finish(); return; }
    if (round || !shade.hidden) deps.send({ type: "miniGame", op: "cancel" });
    round = undefined;
    cancelAnimationFrame(frame);
    shade.hidden = true;
  }

  function renderOffer(text = "") {
    const o = offer!, game = MINI_GAMES[o.game];
    warm(o.game);
    title.textContent = game.label;
    sub.textContent = o.skill;
    body.replaceChildren();
    if (offers.length > 1) {
      const tabs = el("div", "mini-tabs");
      for (const q of offers) {
        const b = button(MINI_GAMES[q.game].label, () => { offer = q; renderOffer(); });
        b.setAttribute("aria-pressed", String(q === o));
        tabs.append(b);
      }
      body.append(tabs);
    }
    if (text) body.append(el("p", "mini-result-text", text));
    const how = el("ul", "mini-help");
    for (const h of game.help) how.append(el("li", "", h));
    body.append(how);
    let recipe: string | undefined, blocked = o.why;
    if (o.recipes?.length) {
      const open = o.recipes.filter((r) => !r.why);
      const pick = el("select", "mini-pick");
      pick.setAttribute("aria-label", "What to make");
      for (const r of [...open, ...o.recipes.filter((q) => q.why)]) {
        const op = el("option", "", r.why ? `${r.label} (${r.why})` : r.label);
        op.value = r.id;
        op.disabled = !!r.why;
        pick.append(op);
      }
      recipe = open.some((r) => r.id === recipeOf.get(o.game)) ? recipeOf.get(o.game) : open[0]?.id;
      if (recipe) pick.value = recipe;
      else blocked ||= o.recipes[0].why;
      pick.addEventListener("change", () => { recipe = pick.value; recipeOf.set(o.game, recipe); });
      const row = el("label", "mini-row", "Make ");
      row.append(pick);
      body.append(row);
    }
    body.append(el("p", "mini-muted", o.falloff >= 1 ? "Full bonus for this round." : o.falloff > 0 ? `You have worked here a while today: ${Math.round(o.falloff * 100)}% of the bonus.` : "You have done all you can here today: no bonus until tomorrow."));
    if (blocked) body.append(el("p", "mini-bad", blocked));
    const as = el("label", "mini-row"), tick = el("input");
    tick.type = "checkbox";
    tick.checked = assist;
    tick.addEventListener("change", () => { assist = tick.checked; try { localStorage.setItem(ASSIST_PREF, assist ? "1" : "0"); } catch { /* not kept */ } });
    as.append(tick, " Assist: hold Shift to slow the work down");
    body.append(as);
    const acts = el("div", "mini-acts");
    const start = button("Start", () => {
      if (recipe) recipeOf.set(o.game, recipe);
      deps.send({ type: "miniGame", op: "start", game: o.game, tx: o.tx, ty: o.ty, ...(recipe ? { recipe } : {}) });
    }, "mini-btn mini-main");
    start.disabled = !!blocked;
    const leave = button("Let the workers do it", () => {
      if (recipe && !blocked) deps.order(deps.tileAt(o.tx, o.ty), recipe);
      close();
    });
    acts.append(start, leave);
    body.append(acts);
    show();
    (start.disabled ? leave : start).focus();
  }

  function play(m: Extract<MiniMessage, { op: "round" }>) {
    const game = MINI_GAMES[m.game];
    round = new MiniRound(game, m.cfg);
    sent = slow = false;
    acc = 0;
    last = performance.now();
    title.textContent = game.label;
    sub.textContent = m.paused ? "The world waits while you work" : "The world goes on around you";
    const foot = el("div", "mini-foot");
    foot.append(time, button("Finish now", () => finish()));
    body.replaceChildren(canvas, foot, el("p", "mini-muted", game.help[0] ?? ""));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = MINI_W * dpr;
    canvas.height = MINI_H * dpr;
    canvas.tabIndex = 0;
    show();
    canvas.focus();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  }
  function finish() {
    if (!round || sent) return;
    sent = true;
    deps.send({ type: "miniGame", op: "finish", end: round.t, log: round.log });
    round = undefined;
    panel.classList.remove("playing");
  }
  function tick(now: number) {
    if (!round) return;
    // A hidden tab stands still; it never catches up in one go.
    acc += Math.min(0.25, (now - last) / 1000) * (assist && slow ? 0.5 : 1);
    last = now;
    while (acc >= MINI_DT && !round.over) { round.step(); acc -= MINI_DT; }
    const k = canvas.width / MINI_W;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, MINI_W, MINI_H);
    MINI_VIEWS[round.game.id]?.(g, round.s, round.io, round.t * MINI_DT, round.cfg.ease);
    time.value = 1 - round.t / round.steps;
    if (round.over) return finish();
    frame = requestAnimationFrame(tick);
  }

  // ---- input ----
  const at = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * MINI_W, y: ((e.clientY - r.top) / r.height) * MINI_H };
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (!round || e.button !== 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const p = at(e);
    round.push("move", undefined, p.x, p.y);
    round.push("down", "a", p.x, p.y);
    deps.sound("ui_click");
  });
  canvas.addEventListener("pointermove", (e) => { const p = at(e); round?.push("move", undefined, p.x, p.y); });
  for (const n of ["pointerup", "pointercancel"] as const) canvas.addEventListener(n, (e) => { const p = at(e); round?.push("up", "a", p.x, p.y); });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  const letGo = () => { if (round) for (const k of [...round.io.held]) round.push("up", k, round.io.x, round.io.y); slow = false; };
  window.addEventListener("blur", letGo);
  // While the overlay is open no key reaches the game behind it.
  window.addEventListener("keydown", (e) => {
    if (shade.hidden) return;
    e.stopImmediatePropagation();
    if (e.key === "Escape") { e.preventDefault(); return close(); }
    if (e.key === "Shift") slow = true;
    const k = KEY_OF[e.code];
    if (!round || !k || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.repeat) return;
    round.push("down", k, round.io.x, round.io.y);
    if (k === "a") deps.sound("ui_click");
  }, true);
  window.addEventListener("keyup", (e) => {
    if (shade.hidden) return;
    if (e.key === "Shift") slow = false;
    const k = KEY_OF[e.code];
    if (round && k) { e.stopImmediatePropagation(); round.push("up", k, round.io.x, round.io.y); }
  }, true);

  const openAt = (tx: number, ty: number) => deps.send({ type: "miniGame", op: "open", tx, ty });
  instance = {
    openAt,
    isOpen: () => !shade.hidden,
    onMessage(m) {
      if (m.op === "ask") openAt(m.tx, m.ty);
      else if (m.op === "offer") {
        if (round) return;
        const text = offer && pending ? pending : "";
        pending = "";
        const keep = offer?.game;
        offers = m.offers;
        offer = offers.find((o) => o.game === keep) ?? offers[0];
        renderOffer(text);
      } else if (m.op === "round") play(m);
      else if (m.op === "stop") { if (m.pay) finish(); else { round = undefined; shade.hidden = true; } }
      else if (m.op === "result") {
        deps.sound(m.grade > 1 ? "heal_chime" : "ui_click");
        pending = `Score ${m.score} (${GRADES[m.grade - 1]}). ${m.text}`;
        if (offer) openAt(offer.tx, offer.ty);
      } else if (m.op === "refused") {
        round = undefined;
        panel.classList.remove("playing");
        const text = pending;
        pending = "";
        // Played, and nothing more to play here: only what came of it.
        if (text) { offers = []; offer = undefined; title.textContent = "Well worked"; sub.textContent = ""; body.replaceChildren(el("p", "mini-result-text", text), button("Close", () => close())); show(); }
        else if (offer && !shade.hidden) { offer = { ...offer, why: m.why }; renderOffer(); }
        else { offers = []; offer = undefined; title.textContent = "Work by hand"; sub.textContent = ""; body.replaceChildren(el("p", "mini-bad", m.why), button("Close", () => close())); show(); }
      }
    },
  };
  let pending = "";
  return instance;
}
