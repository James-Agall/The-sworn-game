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
  style.textContent = `#manage-bar{position:fixed;left:50%;top:216px;transform:translateX(-50%);z-index:9;display:none;gap:6px;white-space:nowrap}
body.strategy-mode #manage-bar{display:flex}
body.interior-mode #manage-bar{display:none}
#build-tip{position:fixed;z-index:30;pointer-events:none;max-width:260px;padding:3px 8px;border-radius:3px;background:#241b10ee;color:#ffb4a0;font:12px Georgia,serif}`;
  document.head.append(style);
  document.body.append(bar);
}
