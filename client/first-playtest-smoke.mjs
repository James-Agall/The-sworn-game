// What the first playthrough asked for, on screen: gold and the food picture in the top bar, zoom on the small map in both
// modes, and the forge's weapons and armour in the crafting window. node client/first-playtest-smoke.mjs --port N --out DIR
import { startBrowserGame, sleep } from "./browser-harness.mjs";
const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const g = await startBrowserGame({ port: Number(arg("port", "32401")), width: 1366, height: 768, shotDir: arg("out", ".") });
const { page, check } = g;
try {
  const bar = await page.evaluate(() => Array.from(document.querySelectorAll("#strip-stores span"), (c) => ({ key: c.querySelector("b").dataset.store, n: c.querySelector("b").textContent, ok: c.querySelector("img").naturalWidth > 0, src: c.querySelector("img").src })));
  check(bar.map((c) => c.key).join() === "food,wood,rock,iron,gold" && bar.every((c) => c.ok) && bar[0].src.includes("stock_bread"), `top bar: ${bar.map((c) => `${c.key} ${c.n}`).join(", ")}`);
  const map = () => page.evaluate(() => { const c = document.getElementById("minimap"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1]) | 0; return { h, w: c.width, out: document.getElementById("minimap-out").disabled, in: document.getElementById("minimap-in").disabled }; });
  const over = async () => { const b = await page.locator("#minimap").boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); };
  for (const mode of ["adventure", "strategy"]) {
    if (mode === "strategy") { await page.keyboard.press("Tab"); await sleep(1500); }
    const a = await map();
    await over();
    for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, -100); await sleep(150); }
    await sleep(300);
    const b = await map();
    check(b.h !== a.h && b.w === a.w, `${mode}: the wheel zooms the small map in its own frame`);
    await g.shot(`map-${mode}.png`);
    if (mode === "strategy") {
      const at = () => page.evaluate(() => document.getElementById("minimap").title);
      const box = await page.locator("#minimap").boundingBox();
      await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.5); await sleep(900);
      check((await map()).h !== b.h, `a click on the zoomed map moves the view (${await at()})`);
    }
    for (let i = 0; i < 8; i++) { await page.locator("#minimap-out").click({ force: true }).catch(() => {}); await sleep(60); }
    check((await map()).out, `${mode}: − stops where the map fills its frame`);
    for (let i = 0; i < 8 && !(await map()).in; i++) await page.locator("#minimap-in").click();
    check((await map()).in, `${mode}: + stops at the closest`);
  }
  await page.keyboard.press("Tab"); await sleep(1200);
  await page.keyboard.press("Shift+C"); await sleep(600);
  for (const [trade, want] of [["Blacksmith", /Bronze weapon.*Steel armour.*Tools/s], ["Carpenter", /Wooden spear|wooden spear/], ["Tailor", /leather armour.*|Cloth/s]]) {
    await page.locator("#craft-window .cw-trade", { hasText: trade }).first().click(); await sleep(300);
    const cells = await page.evaluate(() => Array.from(document.querySelectorAll("#craft-window .cw-cell"), (c) => c.title).join("\n"));
    check(want.test(cells), `${trade}: ${cells.replaceAll("\n", " | ").slice(0, 260)}`);
    const first = page.locator("#craft-window .cw-cell").first();
    await first.click(); await sleep(300);
    await g.shot(`craft-${trade}.png`);
  }
} catch (e) { check(false, String(e)); }
await g.finish();
