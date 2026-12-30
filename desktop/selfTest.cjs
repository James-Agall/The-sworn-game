// Developer self-test (Q5.4), run by desktop/play-test.mjs: plays the built app through its own page off screen (no
// window is ever shown), and saves a picture at each step. "new": menu, new game, a changed setting, save, quit.
// "continue": menu, Continue, quit.
const fs = require("node:fs");
const path = require("node:path");

module.exports = async function play(win, mode, outDir) {
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (code, what, ms = 90000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await js(`!!(${code})`)) return;
    throw new Error(`timed out waiting for ${what}`);
  };
  const click = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const shot = async (name) => {
    await sleep(1200);
    fs.writeFileSync(path.join(outDir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
    console.log(`[selftest] ${name}`);
  };
  const inGame = `document.getElementById("main-menu").hidden && !document.getElementById("next-bar").hidden && !document.getElementById("loading-title")?.offsetParent`;
  const facts = () => js(`({ title: document.title, minimap: document.getElementById("set-minimap").checked, origin: location.origin, width: innerWidth, canvas: document.querySelector("canvas")?.width ?? 0 })`);
  fs.mkdirSync(outDir, { recursive: true });
  win.webContents.setBackgroundThrottling(false);
  const result = { mode, ok: false };
  try {
    await until(`document.getElementById("menu-start")`, "the menu");
    if (mode === "new") {
      await shot("1-menu");
      await click("#menu-start");
      await js(`(() => { const m = document.getElementById("menu-mode"); m.value = "colony"; m.dispatchEvent(new Event("change")); })()`);
      await click("#menu-new-go");
      await until(inGame, "the new game");
      await sleep(5000);
      await shot("2-new-game");
      await click("#set-minimap");
      await js(`(() => { const s = document.getElementById("set-ui-scale"); s.value = "1.25"; s.dispatchEvent(new Event("change")); })()`);
      await click("#settings-btn");
      await until(`document.querySelector("#save-slot-list button")`, "the save slots");
      await click("#save-slot-list button");
      await until(`!/Empty/.test(document.querySelector("#save-slot-list > *").textContent)`, "the save", 30000);
      await shot("3-saved");
    } else {
      await until(`!document.getElementById("menu-continue").disabled`, "Continue");
      await shot("4-menu-continue");
      await click("#menu-continue");
      await until(inGame, "the saved game");
      await sleep(5000);
      // (The loading screen can come up after the menu has gone.)
      await until(`${inGame} && document.getElementById("loading-screen").hidden`, "the loaded world");
      await sleep(3000);
      await shot("5-continued");
    }
    Object.assign(result, await facts(), { ok: true });
  } catch (err) {
    result.error = String(err?.message ?? err);
    await shot(`failed-${mode}`).catch(() => {});
  }
  fs.writeFileSync(path.join(outDir, `result-${mode}.json`), JSON.stringify(result, null, 1));
};
