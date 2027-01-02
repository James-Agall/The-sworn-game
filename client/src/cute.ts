// Small joys with an off switch (Settings > Bouncy icons): a store's picture hops when its number grows, and pictures on
// buttons hop under the pointer (ironSkin.css, body.bouncy).
const PREF = "sworn.bouncy";
export function setupBouncyIcons() {
  const box = document.getElementById("set-bouncy") as HTMLInputElement;
  try { box.checked = localStorage.getItem(PREF) !== "off"; } catch { /* on */ }
  const apply = () => document.body.classList.toggle("bouncy", box.checked);
  box.addEventListener("change", () => { try { localStorage.setItem(PREF, box.checked ? "on" : "off"); } catch { /* this visit only */ } apply(); });
  apply();
}
// Hops at most once a second per picture, so a busy store does not jitter.
const last = new WeakMap<Element, number>();
export function hop(el: Element | null) {
  const now = performance.now();
  if (!el || !document.body.classList.contains("bouncy") || now - (last.get(el) ?? -1e9) < 1000) return;
  last.set(el, now);
  el.classList.remove("hop"); void (el as HTMLElement).offsetWidth; el.classList.add("hop");
}
