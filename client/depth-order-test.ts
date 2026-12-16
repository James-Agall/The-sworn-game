import assert from 'node:assert/strict';
import { Container, Sprite, Texture } from 'pixi.js';
import { REORDER_MS, createDepthOrder, depthOf, setDepth } from './src/sceneDepth';

// Moving things only reach Pixi's zIndex (and so make it rebuild its draw list) when two of them change places.
const layer = new Container();
layer.sortableChildren = true;
const add = (z: number) => { const s = new Sprite(Texture.EMPTY); layer.addChild(s); setDepth(s, z); return s; };
const tree = new Sprite(Texture.EMPTY); tree.zIndex = 50; layer.addChild(tree);
const a = add(10), b = add(20);
const order = createDepthOrder(layer);
let now = 1000;
const frame = () => { const did = order(now += REORDER_MS); layer.sortChildren(); return did; };
assert.equal(frame(), true, 'new ones are put in order');
assert.deepEqual(layer.children, [a, b, tree]);
let writes = 0;
for (const s of [a, b]) { let z = s.zIndex; Object.defineProperty(s, 'zIndex', { get: () => z, set: (v) => { writes++; z = v; (s as unknown as { _zIndex: number })._zIndex = v; layer.sortDirty = true; } }); }
for (let i = 0; i < 100; i++) { setDepth(a, 10 + i * .05); setDepth(b, 20 + i * .05); assert.equal(frame(), false); }
assert.equal(writes, 0, 'walking side by side costs nothing');
setDepth(a, 30);
assert.equal(depthOf(a), 30);
assert.equal(order(now), false, 'not twice within the interval');
assert.equal(frame(), true); assert.ok(writes > 0);
assert.deepEqual(layer.children, [b, a, tree], 'a walked in front of b');
setDepth(b, 60); frame();
assert.deepEqual(layer.children, [a, tree, b], 'b walked in front of the tree');
// What cannot be seen does not matter until it can.
a.visible = false; setDepth(a, 99); assert.equal(frame(), false);
a.visible = true; assert.equal(frame(), true); assert.deepEqual(layer.children, [tree, b, a]);
console.log('PASS depth order: writes only when two change places, the right order after, hidden ones ignored');
