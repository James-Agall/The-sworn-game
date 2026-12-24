// Strategy view: one bar for running the colony (build, zones, work, crafting). Each button opens the window that
// already does the job.
export interface ManageEntry {
  label: string;
  title: string;
  open: () => void;
}

export function setupManageBar(entries: ManageEntry[]) {
  const bar = document.createElement("div");
  bar.id = "manage-bar";
  bar.setAttribute("aria-label", "Colony management");
  for (const e of entries) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "control-btn";
    b.textContent = e.label;
    b.title = e.title;
    b.addEventListener("click", () => {
      b.blur();
      e.open();
    });
    bar.append(b);
  }
  bar.addEventListener("pointerdown", (e) => e.stopPropagation());
  const style = document.createElement("style");
  // Below the header (it grows as it wraps), the health bar and any raid banners (menuSkin.css); the army strip
  // (army.ts) and the event feed follow under it.
  style.textContent = `body{--manage-top:calc(max(var(--toolbar-bottom,100px),var(--colony-header-bottom,100px)) + 52px + var(--raid-banners-height,0px))}
body:has(#boss-bar:not([hidden])){--manage-top:calc(max(var(--toolbar-bottom,100px),var(--colony-header-bottom,100px)) + 124px + var(--raid-banners-height,0px))}
body.strategy-mode:not(.interior-mode) #event-feed{top:calc(var(--manage-top) + 72px)!important}
#manage-bar{position:fixed;left:50%;top:var(--manage-top);transform:translateX(-50%);z-index:9;display:none;gap:6px;white-space:nowrap}
body.strategy-mode #manage-bar{display:flex}
body.interior-mode #manage-bar{display:none}
#build-tip{position:fixed;z-index:30;pointer-events:none;max-width:260px;padding:3px 8px;border-radius:3px;background:#241b10ee;color:#ffb4a0;font:12px Georgia,serif}`;
  document.head.append(style);
  document.body.append(bar);
}
