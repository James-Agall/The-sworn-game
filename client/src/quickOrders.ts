// quickOrders.ts (F3): in adventure mode the hero orders everyone who is along with one key each: Follow, Hold, Charge
// (server quickOrder.ts sets their stance). The bar shows the keys with the standing order lit, and a small sign beside
// the hero shows it in the world.
import { Assets, type Container, Sprite, type Texture } from "pixi.js";
import type { PlayerSnapshot } from "@colony/shared/protocol";
import type { TroopOrder } from "@colony/shared/towns";
import { keyName, onKeysChanged } from "./keymap";

const ORDERS: { order: TroopOrder; code: string; key: string; label: string; icon: string; tip: string }[] = [
  { order: "follow", code: "KeyF", key: "F", label: "Follow", icon: "normal", tip: "Everyone with you comes along and fights what threatens you" },
  { order: "hold", code: "KeyH", key: "H", label: "Hold", icon: "defensive", tip: "Everyone with you stands here and fights from the spot" },
  { order: "charge", code: "KeyC", key: "C", label: "Charge", icon: "aggressive", tip: "Everyone with you goes for the enemy" },
];
const SIGN_PX = 9;

interface Deps {
  worldLayer: Container;
  send: (m: { type: "armyOrder"; order: TroopOrder }) => void;
  on: () => boolean;
  indoors: () => boolean;
  me: () => PlayerSnapshot | undefined;
  at: () => { x: number; y: number } | undefined;
}

export function setupQuickOrders(deps: Deps) {
  const bar = document.createElement("div");
  bar.id = "squad-hotbar";
  bar.hidden = true;
  bar.addEventListener("pointerdown", (e) => e.stopPropagation());
  const buttons = ORDERS.map((o) => {
    const b = document.createElement("button"), img = document.createElement("img"), kbd = document.createElement("kbd");
    b.type = "button";
    b.className = "cmd-btn";
    b.dataset.order = o.order;
    b.title = o.tip;
    img.src = `/sprites/icon-stance-${o.icon}.png`;
    img.alt = "";
    b.append(img, o.label, kbd);
    b.addEventListener("click", () => { b.blur(); give(o.order); });
    bar.append(b);
    return { o, b, kbd };
  });
  const names = () => { for (const { o, kbd } of buttons) kbd.textContent = keyName(o.key); };
  names();
  onKeysChanged(names);
  document.body.append(bar);

  const sign = new Sprite();
  sign.anchor.set(0.5);
  sign.zIndex = 1e7;
  sign.visible = false;
  deps.worldLayer.addChild(sign);
  const art = new Map<TroopOrder, Texture>();
  for (const o of ORDERS) void Assets.load<Texture>(`/sprites/icon-stance-${o.icon}.png`).then((t) => art.set(o.order, t)).catch(() => {});

  const troops = () => (deps.on() ? deps.me()?.troops : undefined);
  function give(order: TroopOrder) {
    if (troops()) deps.send({ type: "armyOrder", order });
  }
  window.addEventListener("keydown", (e) => {
    const o = ORDERS.find((x) => x.code === e.code);
    if (!o || e.repeat || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !troops()) return;
    if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable=true]")) return;
    e.preventDefault();
    give(o.order);
  });

  // On top of the hotbar (and of the fighting hint over it), at its right end.
  const place = () => {
    const hot = document.getElementById("hero-hotbar")?.getBoundingClientRect();
    const hint = document.getElementById("combat-guide")?.getBoundingClientRect();
    if (bar.hidden || !hot?.width) return;
    const x = `${Math.round(Math.min(hot.right - bar.offsetWidth, window.innerWidth - bar.offsetWidth - 8))}px`, y = `${Math.round(window.innerHeight - Math.min(hot.top, hint?.height ? hint.top : hot.top) + 6)}px`;
    if (bar.style.left !== x) bar.style.left = x;
    if (bar.style.bottom !== y) bar.style.bottom = y;
  };
  window.setInterval(place, 400);
  let shown = "";
  return {
    frame() {
      const t = troops(), pos = deps.at(), inside = deps.indoors();
      const state = t && !inside ? `${t.order}${t.n}` : "";
      if (state !== shown) {
        shown = state;
        bar.hidden = !state;
        place();
        for (const { o, b } of buttons) b.classList.toggle("active", o.order === t?.order);
        bar.title = t ? `${t.n} with you` : "";
      }
      const tex = t ? art.get(t.order) : undefined;
      sign.visible = !!(tex && pos && !inside);
      if (!tex || !pos || !sign.visible) return;
      if (sign.texture !== tex) { sign.texture = tex; sign.scale.set(SIGN_PX / Math.max(tex.width, tex.height)); }
      sign.position.set(pos.x + 13, pos.y - 20);
    },
  };
}
