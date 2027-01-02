// The panels are written from every snapshot (20 a second), mostly with what they already say. A browser still throws the
// old text away, lays the whole page out again and wakes every observer, so a big town's panels cost more than its
// world. Writing the same text, title or hidden state again is now nothing at all. Loaded first, by main.ts.
const own = (proto: object, key: string) => Object.getOwnPropertyDescriptor(proto, key)!;
const text = own(Node.prototype, "textContent"), hidden = own(HTMLElement.prototype, "hidden"), title = own(HTMLElement.prototype, "title");
Object.defineProperty(Element.prototype, "textContent", {
  configurable: true, enumerable: true, get: text.get,
  set(this: Element, value: unknown) {
    const next = value == null ? "" : String(value), only = this.firstChild;
    if (only ? only.nodeType === Node.TEXT_NODE && !only.nextSibling && (only as Text).data === next : next === "") return;
    text.set!.call(this, next);
  },
});
Object.defineProperty(HTMLElement.prototype, "hidden", {
  ...hidden,
  set(this: HTMLElement, value: unknown) { if (typeof value !== "boolean" || this.hasAttribute("hidden") !== value) hidden.set!.call(this, value); },
});
Object.defineProperty(HTMLElement.prototype, "title", {
  ...title,
  set(this: HTMLElement, value: unknown) { if (this.getAttribute("title") !== String(value)) title.set!.call(this, value); },
});
