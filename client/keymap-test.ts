// Q5.7: choosing keys: swaps stay swaps, a broken store is dropped, hints name the chosen key. No browser.
import assert from "node:assert/strict";
import { bind, canBind, codeName, KEY_ACTIONS, keyOf, pressedFor, sanitizeSwaps } from "./src/keymap";

let s = bind({}, "KeyE", "KeyF");
assert.deepEqual(s, { KeyF: "KeyE", KeyE: "KeyF" });
s = bind(s, "KeyW", "ArrowUp");
s = bind(s, "KeyE", "KeyW"); // the key that ArrowUp's old meaning went to
assert.equal(pressedFor(s, "KeyE"), "KeyW");
for (let i = 0; i < 400; i++) {
  const keys = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyF", "Space", "Tab", "Digit4", "ArrowUp", "Slash"];
  const action = KEY_ACTIONS[(i * 7) % KEY_ACTIONS.length].code, key = keys[(i * 5 + (i >> 3)) % keys.length];
  s = bind(s, action, key);
  assert.equal(pressedFor(s, action), key);
  assert.equal(new Set(Object.values(s)).size, Object.keys(s).length, "no two keys do the same");
  assert.deepEqual(sanitizeSwaps(JSON.parse(JSON.stringify(s))), s, "kept as it is");
}
for (const a of KEY_ACTIONS) s = bind(s, a.code, a.code);
assert.ok(KEY_ACTIONS.every((a) => pressedFor(s, a.code) === a.code), "and back again");
for (const bad of [null, 5, [], { KeyA: "KeyB" }, { KeyA: "KeyC", KeyB: "KeyC", KeyC: "KeyA" }, { Escape: "KeyA", KeyA: "Escape" }]) assert.deepEqual(sanitizeSwaps(bad), {});
assert.ok(!canBind("Escape") && !canBind("Enter") && !canBind("ShiftLeft") && !canBind("F11") && canBind("F5"));
assert.deepEqual([keyOf("KeyC", true), keyOf("KeyC", false), keyOf("Digit1", true), keyOf("Slash", true), keyOf("Space", false), keyOf("Tab", false)], ["C", "c", "!", "?", " ", "Tab"]);
assert.equal(codeName("Backquote"), "`");
console.log("PASS keys: every choice is a clean swap, kept and undone; reserved keys refused");
