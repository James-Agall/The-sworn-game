// Q5.5: every source listed in audio/CREDITS.md reaches the About page, music under Music; the app's version and author.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { AUTHOR, audioCredits } from "./src/about";

const dir = import.meta.dirname, md = readFileSync(path.join(dir, "public/audio/CREDITS.md"), "utf8");
const credits = audioCredits(md);
const listed = md.split("\n").filter((l) => /^\| [A-Z0-9-]+ \|.*https?:/.test(l)).length;
assert.ok(listed >= 27 && credits.length === listed, `${credits.length} of ${listed} sources`);
assert.ok(credits.every((c) => c.title && c.author && c.license));
for (const f of readdirSync(path.join(dir, "public/audio/music"))) assert.ok(md.includes(`| music/${f} |`), `${f} has a credit line`);
assert.deepEqual([...new Set(credits.filter((c) => c.music).map((c) => c.author).sort())], ["Emma_MA", "RandomMind", "Umplix"].sort());
const pkg = JSON.parse(readFileSync(path.join(dir, "../desktop/package.json"), "utf8"));
assert.equal(pkg.author, AUTHOR);
assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
console.log(`PASS About: ${credits.length} sound and music credits, version ${pkg.version}, by ${pkg.author}`);
