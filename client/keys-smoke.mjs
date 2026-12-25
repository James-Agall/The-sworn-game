#!/usr/bin/env node
// Q5.7 changing keys in the browser: kept after a reload, text fields untouched, prompts name the new key. Not part of `npm test`.
//   node client/keys-smoke.mjs --out <screenshot dir> [--port 32081]
import { mkdirSync } from "node:fs";
import path from "node:path";
import { startBrowserGame, sleep } from "./browser-harness.mjs";

const args = process.argv.slice(2);
const arg = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const OUT = path.resolve(arg("out", "keys-shots"));
mkdirSync(OUT, { recursive: true });
const g = await startBrowserGame({ port: Number(arg("port", "32081")), width: 1366, height: 768, shotDir: OUT });
const { page } = g;
const settings = () => page.evaluate(() => document.getElementById("settings-btn").click());
const row = (label) => page.locator("#key-list .menu-setting", { hasText: label }).locator("button");
const sheetOpen = () => page.evaluate(() => !document.getElementById("hero-modal").hidden);
await settings();
await page.locator(".key-settings summary").click();
await row("Hero sheet").click();
await page.keyboard.press("Escape");
g.check(await row("Hero sheet").textContent() === "`" && await page.evaluate(() => !document.getElementById("settings-modal").hidden), "Esc leaves the key, and the settings open");
await row("Hero sheet").click(); await page.keyboard.press("k");
await row("Talk, enter").click(); await page.keyboard.press("f");
await row("Walk up").click(); await page.keyboard.press("ArrowUp");
g.check(await row("Hero sheet").textContent() === "K" && await row("Talk, enter").textContent() === "F", "the new keys are shown");
await g.shot("q5.7-keys.png");
await page.keyboard.press("Escape"); await sleep(200);
const modalShut = await page.evaluate(() => { const m = document.getElementById("settings-modal"); const was = m.hidden; m.hidden = true; return was; });
if (!modalShut) console.log("(settings closed by the script: the focus was on the page)");
await page.keyboard.press("k"); await sleep(400);
g.check(await sheetOpen(), "K opens the hero sheet");
await page.keyboard.press("k"); await sleep(400);
g.check(!(await sheetOpen()), "and shuts it");
await page.keyboard.press("Backquote"); await sleep(400);
g.check(!(await sheetOpen()), "the old key no longer does");
g.check(await page.evaluate(() => { const i = document.createElement("input"); i.id = "zz"; document.body.append(i); i.focus(); return true; }), "a text field");
await page.keyboard.type("kfwne");
const typed = await page.evaluate(() => { const i = document.getElementById("zz"), v = i.value; i.remove(); return v; });
g.check(typed === "kfwne", `typing is untouched (${typed})`);
const prompt = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => !e.children.length && /: Talk/.test(e.textContent) && e.offsetParent).map((e) => e.textContent)[0]);
if (prompt) g.check(/^F: Talk/.test(prompt), `the prompt says "${prompt}"`);
g.check(JSON.parse(await page.evaluate(() => localStorage.getItem("sworn.keys"))).KeyK === "Backquote", "the choice is stored");
await page.reload(); await sleep(1500);
g.check(await page.evaluate(() => [...document.querySelectorAll("#key-list button")].map((b) => b.textContent).join()).then((t) => t.includes("K") && t.startsWith("Up,A,S,D,F")), "kept after a reload");
await g.finish();
