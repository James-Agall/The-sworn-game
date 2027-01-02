// Guide consistency (GUIDE-2026-11-29.md), no server or browser: every binding row's code fragment is still in its
// client file (a rebind that forgets the guide fails here), every topic's binding ids exist, no two rows share keys
// within a context, every build-tool hotkey in TOOLS is on the "All controls" page, and the topic text has no
// unfilled template values. Run: npm test -- guide (wraps this file via client/guide-test.mjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BINDINGS, BINDING_BY_ID, BINDING_CONTEXT_LABEL } from "./src/guide/bindings.js";
import { toolHotkeys } from "./src/guide/hotkeys.js";
import { TOPICS, TOPIC_BY_ID } from "./src/guide/topics.js";
import { STEWARD_OBJECTIVES } from "@colony/shared/partyLife";
import { TOOLS } from "./src/tools.js";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "src");
let checks = 0;
const failures: string[] = [];
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) failures.push(what);
}

// 1. Every binding's fragment is present in its file.
const files = new Map<string, string>();
for (const b of BINDINGS) {
  const file = path.join(SRC, b.check.file);
  let text = files.get(file);
  if (text === undefined) {
    try {
      text = readFileSync(file, "utf8");
    } catch {
      text = "";
      failures.push(`binding "${b.id}": file client/src/${b.check.file} not found`);
    }
    files.set(file, text);
  }
  check(text.includes(b.check.has), `binding "${b.id}": "${b.check.has}" not found in client/src/${b.check.file}`);
}

// 2. Ids unique, every context labelled, keys and action filled in.
check(BINDING_BY_ID.size === BINDINGS.length, "binding ids are unique");
for (const b of BINDINGS) {
  check(b.context in BINDING_CONTEXT_LABEL, `binding "${b.id}": context "${b.context}" has a label`);
  check(b.keys.length > 0 && b.keys.every((k) => k.trim().length > 0), `binding "${b.id}": keys filled in`);
  check(b.action.trim().length > 10, `binding "${b.id}": action text filled in`);
}

// 3. No duplicate keys within a context.
const seen = new Map<string, string>();
for (const b of BINDINGS) {
  const sig = `${b.context}|${b.keys.join(" ").toLowerCase()}`;
  const other = seen.get(sig);
  check(!other, `binding "${b.id}" has the same keys as "${other}" in context "${b.context}"`);
  seen.set(sig, b.id);
}

// 4. Every topic's binding ids exist; topic ids unique; every binding is reachable from All controls (it is, by
// construction) and from at least one topic or the general context.
check(TOPIC_BY_ID.size === TOPICS.length, "topic ids are unique");
check(!TOPIC_BY_ID.has("controls"), 'no topic uses the reserved id "controls"');
const inTopics = new Set<string>();
for (const t of TOPICS) {
  check(t.sections.length > 0, `topic "${t.id}" has sections`);
  for (const id of t.bindings) {
    check(BINDING_BY_ID.has(id), `topic "${t.id}": binding id "${id}" exists`);
    inTopics.add(id);
  }
  check(new Set(t.bindings).size === t.bindings.length, `topic "${t.id}": no binding listed twice`);
  // Template values that did not resolve, or placeholders.
  for (const s of t.sections) {
    const text = [s.heading, ...s.body].join("\n");
    check(!/undefined|NaN|\[object |\$\{|TODO|TBD/.test(text), `topic "${t.id}" / "${s.heading}": no unresolved value or placeholder`);
    check(s.body.length > 0, `topic "${t.id}" / "${s.heading}": has text`);
  }
}
for (const b of BINDINGS) {
  if (b.context === "general" || b.context === "camera") continue;
  check(inTopics.has(b.id), `binding "${b.id}" is listed by at least one topic`);
}

// Q4c.9: the Boats page names every button of the Boats tab and of the boats on the Army screen, and both keys.
const boats = TOPIC_BY_ID.get("boats")!, boatText = boats.sections.flatMap((s) => s.body).join(" ");
const boatTab = readFileSync(path.join(SRC, "strategy/towns.ts"), "utf8"), armyScreen = readFileSync(path.join(SRC, "strategy/army.ts"), "utf8");
const boatParts = [boatTab.slice(boatTab.indexOf("function sail("), boatTab.indexOf('into.append(el("h3", "", "Your boats")') + 1500), armyScreen.slice(armyScreen.indexOf("for (const b of a.fleet)"), armyScreen.indexOf("main.append(ships)"))];
const boatButtons = new Set(boatParts.flatMap((t) => [...t.matchAll(/button\((?:b\.crew \? )?["`]([A-Z][A-Za-z ]+)/g)].map((m) => m[1].trim().replace(/ of$/, ""))));
console.log(`boat buttons: ${[...boatButtons].join(", ")}`);
check(boatButtons.size >= 9, `the boat buttons are found (${[...boatButtons].join(", ")})`);
for (const l of boatButtons) check(boatText.includes(l), `the Boats page names the button "${l}"`);
check(["helm", "steer"].every((id) => boats.bindings.includes(id)), "the Boats page lists the helm and steering keys");

// 5. Every TOOLS hotkey is shown, and no two tools share a key.
const shown = toolHotkeys();
const toolKeys = new Map<string, string>();
for (const t of TOOLS) {
  if (!t.key) continue;
  check(shown.some((h) => h.key === t.key && h.label === t.label), `tool "${t.label}" hotkey "${t.key}" is shown`);
  const other = toolKeys.get(t.key);
  check(!other, `tool "${t.label}" shares hotkey "${t.key}" with "${other}"`);
  toolKeys.set(t.key, t.label);
}
check(shown.length === TOOLS.filter((t) => t.key).length, "the hotkey list has one row per keyed tool");
const panelSrc = readFileSync(path.join(SRC, "guide/guidePanel.ts"), "utf8");
check(panelSrc.includes("toolHotkeys()"), "the All controls page renders toolHotkeys()");
// The ? key must stay free: no build tool may take it.
check(!TOOLS.some((t) => t.key === "?"), 'no build tool uses "?"');

// Q4b.10: every button of the world map, and every steward order, is named on the Campaign page.
const campaign = TOPIC_BY_ID.get("campaign")!.sections.flatMap((s) => [s.heading, ...s.body]).join("\n").toLowerCase();
const mapSrc = readFileSync(path.join(SRC, "strategy/worldMap.ts"), "utf8");
const labels = [...mapSrc.matchAll(/el\("button", "[^"]*", "([A-Z][^"]+)"\)/g)].map((m) => m[1]).concat(["Turn there", "Forage here", "Make camp", "Healer's tent", "Smithy", "Lookout", "Repair", "Light", "Full", "Heavy", "Hold caravans back"], STEWARD_OBJECTIVES.map((o) => o.label));
check(labels.length >= 19, `the world map's buttons were found (${labels.length})`);
for (const l of labels) check(campaign.includes(l.toLowerCase()), `the Campaign page names "${l}"`);

// Q5.11: the Strategy mode page names every button of the bar, every Towns tab and every order key; the party screen's
// page every tab and button of that screen; both tips open a page that exists.
const pageText = (id: string) => TOPIC_BY_ID.get(id)!.sections.flatMap((s) => [s.heading, ...s.body]).join("\n");
const strategyPage = pageText("strategy"), partyPage = pageText("partyscreen"), mainSrc = readFileSync(path.join(SRC, "main.ts"), "utf8");
const bar = [...mainSrc.slice(mainSrc.lastIndexOf("setupMenus([")).split("  ], {")[0].matchAll(/label: "([^"]+)"(?:, name: "([^"]+)")?/g)].map((m) => m[2] ?? m[1]);
const pairs = (src: string, name: string) => [...src.split(`const ${name}`)[1].split(";")[0].split("= ")[1].matchAll(/\["\w+", "([^"]+)"\]/g)].map((m) => m[1]);
const townTabs = pairs(boatTab, "TABS"), places = pairs(armyScreen, "PLACES");
check(bar.length >= 8 && townTabs.length >= 7 && places.length >= 9, `the bar, tabs and places are found (${bar.length}, ${townTabs.length}, ${places.length})`);
for (const l of [...bar, ...townTabs]) check(strategyPage.includes(l), `the Strategy mode page names "${l}"`);
for (const id of ["orders", "settings"]) for (const k of BINDING_BY_ID.get(id)!.keys[1].split(" ")) check(strategyPage.includes(`Shift+${k} `), `the Strategy mode page names Shift+${k}`);
const armyButtons = new Set([...armyScreen.matchAll(/button\(([^\n]*?), (?:undefined|m\.|d\.|p\.|g\.)/g)].flatMap((m) => [...m[1].matchAll(/["`]([A-Z][A-Za-z ?]+)/g)].map((n) => n[1].trim())));
check(armyButtons.size >= 13, `the party screen's buttons are found (${[...armyButtons].join(", ")})`);
for (const l of [...places, ...armyButtons]) check(partyPage.includes(l), `the party screen's page names "${l}"`);
for (const m of readFileSync(path.join(SRC, "modeTips.ts"), "utf8").matchAll(/page: "(\w+)"/g)) check(TOPIC_BY_ID.has(m[1]), `the tip's page "${m[1]}" exists`);

// 6. The HUD and main-menu buttons exist in index.html and main.ts sets the guide up.
const html = readFileSync(path.join(SRC, "../index.html"), "utf8");
check(html.includes('id="guide-btn"'), "index.html has the HUD Guide button");
check(html.includes('id="menu-guide"'), "index.html has the main-menu Guide button");
check(readFileSync(path.join(SRC, "main.ts"), "utf8").includes("setupGuide();"), "main.ts calls setupGuide()");

if (failures.length) {
  for (const f of failures) console.log(`FAIL ${f}`);
  console.log(`FAIL guide: ${failures.length} of ${checks} checks failed`);
  process.exit(1);
}
assert.ok(checks > 0);
console.log(`PASS guide: ${checks} checks (${BINDINGS.length} bindings, ${TOPICS.length} topics, ${shown.length} build hotkeys)`);
