#!/usr/bin/env node
// Server files that import each other in a circle (QUEUE-ENGINE-2026-12-16.md E13). In a circle the order files load in
// decides whether a constant exists yet, and none of them can be read, tested or moved alone.
//   node scripts/import-loops.mjs            compares with scripts/import-loops.txt: a file that was not in a loop fails
//   node scripts/import-loops.mjs --write    records the present state (only ever to make the list shorter)
//   node scripts/import-loops.mjs --cuts     which single imports, taken away, would free the most files
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), SRC = path.join(ROOT, "server/src"), LIST = path.join(ROOT, "scripts/import-loops.txt");
const files = readdirSync(SRC, { recursive: true }).map((f) => String(f).replace(/\\/g, "/")).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"));
const known = new Set(files);

// What each file needs at run time: imports of types alone are gone by then.
const graph = new Map(), names = new Map();
for (const f of files) {
  const to = new Set(), src = ts.createSourceFile(f, readFileSync(path.join(SRC, f), "utf8"), ts.ScriptTarget.Latest);
  for (const s of src.statements) {
    if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || !s.moduleSpecifier || !s.moduleSpecifier.text.startsWith(".")) continue;
    const c = ts.isImportDeclaration(s) ? s.importClause : s, named = ts.isImportDeclaration(s) ? c?.namedBindings : s.exportClause;
    if (c?.isTypeOnly) continue;
    const values = named?.elements?.filter((e) => !e.isTypeOnly).map((e) => (e.propertyName ?? e.name).text);
    if (values && !values.length && !c?.name) continue;
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(f), s.moduleSpecifier.text)).replace(/\.js$/, ".ts");
    if (!known.has(target)) continue;
    to.add(target);
    names.set(`${f} -> ${target}`, [...(names.get(`${f} -> ${target}`) ?? []), ...(values ?? ["*"])]);
  }
  graph.set(f, to);
}

// Tarjan: groups of files that can all reach each other; only groups of two or more are loops.
function loops(without) {
  const index = new Map(), low = new Map(), on = new Set(), stack = [], out = [];
  const visit = (v) => {
    index.set(v, index.size); low.set(v, index.get(v)); stack.push(v); on.add(v);
    for (const w of graph.get(v)) {
      if (without === `${v} -> ${w}`) continue;
      if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v), low.get(w))); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v), index.get(w)));
    }
    if (low.get(v) !== index.get(v)) return;
    const group = [];
    for (let w; w !== v;) { w = stack.pop(); on.delete(w); group.push(w); }
    if (group.length > 1) out.push(group.sort());
  };
  for (const f of files) if (!index.has(f)) visit(f);
  return out.sort((a, b) => b.length - a.length);
}

const now = loops(), inLoop = now.flat().sort();
console.log(`${inLoop.length} of ${files.length} server files are in an import loop (${now.map((g) => g.length).join(" + ") || "none"})`);
if (process.argv.includes("--cuts")) {
  const big = new Set(now[0] ?? []), gains = [];
  for (const f of big) for (const t of graph.get(f)) if (big.has(t)) gains.push([inLoop.length - loops(`${f} -> ${t}`).flat().length, `${f} -> ${t}`]);
  for (const [n, e] of gains.sort((a, b) => b[0] - a[0] || names.get(a[1]).length - names.get(b[1]).length).slice(0, 40)) console.log(`${String(n).padStart(4)}  ${e}  (${names.get(e).join(", ")})`);
  // Files a few imports away from being free: what each still takes from the loop.
  for (const f of [...big].map((f) => [f, [...graph.get(f)].filter((t) => big.has(t))]).sort((a, b) => a[1].length - b[1].length).slice(0, 45)) console.log(`${f[0]}: ${f[1].map((t) => `${t} (${names.get(`${f[0]} -> ${t}`).join(", ")})`).join("; ")}`);
} else if (process.argv.includes("--write")) writeFileSync(LIST, inLoop.join("\n") + "\n");
else {
  const before = new Set(readFileSync(LIST, "utf8").split(/\r?\n/).filter(Boolean)), fresh = inLoop.filter((f) => !before.has(f));
  if (fresh.length) {
    console.log(`FAIL newly in a loop: ${fresh.join(", ")}\nMove what is shared into a file that imports neither, or pass it in.`);
    process.exit(1);
  }
  const free = [...before].filter((f) => !inLoop.includes(f));
  console.log(free.length ? `PASS no new loops; now free: ${free.join(", ")} (record it with --write)` : "PASS no new loops");
}
