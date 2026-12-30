// Strategy mode's place for what hangs under the top bars: the army strip (army.ts), the overlay legend and the event
// feed, below the header (it grows as it wraps), the health bar and any raid banners (menuSkin.css).
export function manageStyles() {
  const style = document.createElement("style");
  style.textContent = `body{--manage-top:calc(max(var(--toolbar-bottom,100px),var(--colony-header-bottom,100px)) + 44px + var(--raid-banners-height,0px))}
body:has(#boss-bar:not([hidden])){--manage-top:calc(max(var(--toolbar-bottom,100px),var(--colony-header-bottom,100px)) + 124px + var(--raid-banners-height,0px))}
body.strategy-mode:not(.interior-mode) #event-feed{top:calc(var(--manage-top) + 34px)!important}
#build-tip{position:fixed;z-index:30;pointer-events:none;max-width:260px;padding:3px 8px;border-radius:3px;background:#241b10ee;color:#ffb4a0;font:12px var(--font-sans)}`;
  document.head.append(style);
}
