// HUD layout glue that runs once at page load, after the main menu is set up (it used to sit at the end of
// main.ts). Moves the time / strategy / pause controls out of the collapsible inventory into a #colony-header and
// keeps the CSS variables that other panels position against (--toolbar-bottom, --colony-header-bottom) current.
import { stockIconUrl } from "../spriteRegistry";
import { setupTownCard } from "./townCard";

export function setupHudLayout() {
  // The control strip can wrap at different window sizes and text scales. (Measured a frame later: the answer resizes the
  // header itself.)
  const toolbarForLayout=document.getElementById('control-buttons');
  if(toolbarForLayout){const placeLedger=()=>{const r=toolbarForLayout.getBoundingClientRect(),st=document.documentElement.style;st.setProperty('--toolbar-bottom',`${r.bottom+8}px`);st.setProperty('--menus-width',`${Math.ceil(r.width)}px`);};new ResizeObserver(()=>requestAnimationFrame(placeLedger)).observe(toolbarForLayout);placeLedger();}

  // Keep controls outside the collapsible inventory; reparenting retains every existing listener.
  const colonyHeader = document.createElement('section');
  colonyHeader.id = 'colony-header';
  colonyHeader.setAttribute('aria-label', 'Colony status and time');
  const colonyCommands = document.createElement('div');
  colonyCommands.id = 'colony-commands';
  for (const id of ['strategy-btn', 'campaign-btn', 'pause-btn', 'time-controls']) colonyCommands.append(document.getElementById(id)!);
  const stats = document.getElementById('colony-stats')!;
  colonyHeader.append(colonyCommands, stats);
  // The strip: the stores, the day and the speed. What only a town planner needs hangs under it as a card (strategy mode).
  const card = document.createElement("section");
  card.id = "town-card";
  card.setAttribute("aria-label", "The town");
  const inStrip = new Set(["stat-food-row", "stat-threat-row", "stat-calendar", "stat-winter-warn"]);
  const lines = Array.from(stats.children).filter((el) => !inStrip.has(el.id) && !el.querySelector("#stat-time"));
  lines[0]?.append(stats.querySelector("#stat-happiness")!);
  setupTownCard(card, lines, document.getElementById("next-bar")!);
  const stores = document.createElement("div");
  stores.id = "strip-stores";
  for (const [key, label, icon] of [["food", "Food", "food"], ["wood", "Wood", "wood"], ["rock", "Stone", "stone"], ["iron", "Iron", "metal"], ["gold", "Gold", "gold"]]) {
    const cell = document.createElement("span"), img = document.createElement("img"), n = document.createElement("b");
    cell.title = label;
    img.src = stockIconUrl(icon)!;
    img.alt = label;
    n.dataset.store = key;
    n.textContent = "0";
    cell.append(img, n);
    stores.append(cell);
  }
  colonyHeader.prepend(stores);
  document.body.append(colonyHeader, card);
  document.getElementById('economy-panel-toggle')!.textContent = 'Stockpile';
  const stockPanel = document.getElementById('economy-panel')!;
  const syncStockPanel = () => document.body.classList.toggle('stockpile-open', !stockPanel.classList.contains('collapsed'));
  new MutationObserver(syncStockPanel).observe(stockPanel, {attributes:true, attributeFilter:['class']});
  syncStockPanel();
  // The orders stand on the squads, whatever their height.
  const squads = document.getElementById('regiment-cards');
  if (squads) new ResizeObserver(() => document.documentElement.style.setProperty('--squads-height', `${squads.offsetHeight}px`)).observe(squads, { box: 'border-box' });
  const measureHeader = () => document.documentElement.style.setProperty('--colony-header-bottom', `${colonyHeader.getBoundingClientRect().bottom + 12}px`);
  new ResizeObserver(() => requestAnimationFrame(measureHeader)).observe(colonyHeader);
  measureHeader();
}
