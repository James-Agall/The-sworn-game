// Worker shops phase B (shared/src/shops.ts; server/src/shops.ts): the store panel. One panel for buying from a
// settlement worker (id "w", opened from the conversation), buying at another clan's store and managing your own
// store's shelf ("c:<x>,<y>", opened from the building panel's Store button). Quantities by number field; wares and
// specials highlighted; own stores: for sale, keep-in-stock reserve per row and the price setting.
import type { ClientMessage, StorePriceSetting, StoreRow, StoreView } from "@colony/shared/protocol";

export interface StorePanelUi {
  onStore(m: { view?: StoreView; close?: true }): void;
  open(id: string): void;
  // The conversation closed: a worker's store goes with it.
  closeWorker(): void;
}

const PRICE_LABEL: Record<StorePriceSetting, string> = { cheap: "Cheap (sells fast, less gold)", fair: "Fair", dear: "Dear (more gold, sells slowly)" };

export function setupStorePanel(deps: { send: (m: ClientMessage) => void }): StorePanelUi {
  const panel = document.createElement("div");
  panel.id = "store-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Store");
  panel.hidden = true;
  document.body.append(panel);
  let current: StoreView | null = null;

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const act = (a: Extract<ClientMessage, { type: "storeAct" }>["act"], extra: Partial<Extract<ClientMessage, { type: "storeAct" }>> = {}) => {
    if (current) deps.send({ type: "storeAct", store: current.id, act: a, ...extra });
  };
  const close = () => {
    if (current && current.id !== "w") deps.send({ type: "storeAct", store: current.id, act: "close" });
    current = null;
    panel.hidden = true;
  };
  const qtyField = (max: number) => {
    const q = el("input", "store-qty");
    q.type = "number";
    q.min = "1";
    q.max = String(Math.max(1, max));
    q.value = "1";
    q.disabled = max <= 0;
    return q;
  };
  const button = (label: string, enabled: boolean, title: string, on: () => void) => {
    const b = el("button", "econ-btn", label);
    b.disabled = !enabled;
    b.title = title;
    b.addEventListener("click", () => {
      b.blur();
      on();
    });
    return b;
  };
  const clampQty = (q: HTMLInputElement, max: number) => Math.max(1, Math.min(max, Math.floor(Number(q.value) || 1)));

  function tradeRow(r: StoreRow): HTMLTableRowElement {
    const tr = el("tr", r.offer ? "store-special" : "");
    const name = el("td");
    name.append(el("span", "", r.offer === "special" ? `★ ${r.label}` : r.offer === "ware" ? `Today: ${r.label}` : r.label));
    if (r.disabled) name.append(el("div", "store-why", r.disabled));
    tr.append(name, el("td", "", r.offer ? "" : r.buy !== undefined ? String(r.stock) : `${r.carried} carried`));
    if (r.buy !== undefined) {
      tr.append(el("td", "", r.offer ? `${r.buy}` : r.buy.toFixed(2)));
      const q = qtyField(r.offer ? 0 : r.buyLeft);
      const cell = el("td");
      if (!r.offer) cell.append(q);
      cell.append(button("Buy", r.buyLeft > 0, r.offer ? "Buy it" : `Up to ${r.buyLeft} now`, () => (r.offer ? act("offer", { key: r.key }) : act("buy", { key: r.key, qty: clampQty(q, r.buyLeft) }))));
      tr.append(cell);
    } else {
      tr.append(el("td", "", `pays ${(r.sell ?? 0).toFixed(2)}`));
      const q = qtyField(r.sellLeft);
      q.value = String(Math.max(1, r.sellLeft));
      const cell = el("td");
      cell.append(q, button("Sell", r.sellLeft > 0, r.sellLeft > 0 ? `Up to ${r.sellLeft} now` : "Nothing of it in your pack", () => act("sell", { key: r.key, qty: clampQty(q, r.sellLeft) })));
      tr.append(cell);
    }
    return tr;
  }

  function ownRow(r: StoreRow): HTMLTableRowElement {
    const tr = el("tr");
    const sale = el("input");
    sale.type = "checkbox";
    sale.checked = r.forSale !== false;
    sale.title = "For sale to visitors";
    sale.addEventListener("change", () => act("config", { key: r.key, forSale: sale.checked }));
    const nameCell = el("td");
    const lab = el("label");
    lab.append(sale, document.createTextNode(` ${r.label}`));
    nameCell.append(lab);
    const reserve = el("input", "store-qty");
    reserve.type = "number";
    reserve.min = "0";
    reserve.value = String(r.reserve ?? 0);
    reserve.title = "Keep in stock: visitors never take the stock below this";
    reserve.addEventListener("change", () => act("config", { key: r.key, reserve: Math.max(0, Math.floor(Number(reserve.value) || 0)) }));
    const shelf = r.forSale === false ? 0 : Math.max(0, r.stock - (r.reserve ?? 0));
    tr.append(nameCell, el("td", "", `${r.stock}`), el("td", "", `${(r.price ?? 0).toFixed(2)}`));
    const keep = el("td");
    keep.append(reserve, el("span", "store-why", ` ${shelf} on the shelf`));
    tr.append(keep);
    return tr;
  }

  function render(v: StoreView) {
    current = v;
    panel.hidden = false;
    panel.replaceChildren();
    const head = el("div", "bp-head");
    const x = el("button", "", "×");
    x.setAttribute("aria-label", "Close");
    x.addEventListener("click", close);
    head.append(el("span", "", v.title), x);
    panel.append(head);
    for (const line of v.lines) panel.append(el("div", "bp-row", line));
    if (v.result) panel.append(el("div", "bp-row store-result", v.result));
    if (v.reason) panel.append(el("div", "bp-row store-why", v.reason));
    if (v.own) {
      const row = el("div", "bp-row");
      const sel = el("select");
      for (const p of ["cheap", "fair", "dear"] as StorePriceSetting[]) sel.append(new Option(PRICE_LABEL[p], p, false, v.price === p));
      sel.addEventListener("change", () => act("config", { price: sel.value as StorePriceSetting }));
      row.append(el("span", "", "Prices: "), sel);
      panel.append(row);
    }
    const table = el("table", "store-goods");
    const hr = el("tr");
    for (const h of v.own ? ["For sale", "Stock", "Price", "Keep in stock"] : ["Goods", "Stock", "Gold", ""]) hr.append(el("th", "", h));
    const thead = el("thead");
    thead.append(hr);
    const body = el("tbody");
    body.append(...v.rows.map((r) => (v.own ? ownRow(r) : tradeRow(r))));
    table.append(thead, body);
    panel.append(table);
    if (v.haggle) {
      const row = el("div", "bp-row");
      row.append(button(v.haggle.label, !v.haggle.disabled, v.haggle.disabled ?? "Try for a better price today (once a day per keeper)", () => act("haggle")));
      if (v.haggle.disabled) row.append(el("span", "store-why", ` ${v.haggle.disabled}`));
      panel.append(row);
    }
    if (v.sales?.length) {
      panel.append(el("div", "bp-row", "Recent sales:"));
      for (const s of v.sales) panel.append(el("div", "bp-row store-why", s));
    }
    panel.append(el("div", "bp-row store-foot", `Your gold: ${v.gold} · pack ${v.pack.weight} / ${v.pack.cap}`));
  }

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !panel.hidden) close();
  });

  return {
    onStore(m) {
      if (m.close) {
        current = null;
        panel.hidden = true;
      } else if (m.view) render(m.view);
    },
    open(id) {
      deps.send({ type: "storeAct", store: id, act: "open" });
    },
    closeWorker() {
      if (current?.id === "w") {
        current = null;
        panel.hidden = true;
      }
    },
  };
}
