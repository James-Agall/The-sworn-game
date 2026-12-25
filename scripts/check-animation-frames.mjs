// From the repo root: node scripts/check-animation-frames.mjs [frame directory]
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readPNG } from './lib/png.mjs';

const spec = readFileSync('ANIMATION-LIST-FOR-CHATGPT-2026-12-25.md', 'utf8');
const dir = process.argv[2] ?? 'art-sources/animations-2026-12-25/trial/frames';
const files = new Set(readdirSync(dir));
const rows = new Map();
for (const match of spec.matchAll(/\| .(\w+)\{0-(\d+)\}\.png. \| (\d+)x(\d+) \| (\d+) \|/g)) {
  const [, name, end, w, h, count] = match;
  rows.set(name, { end: +end, w: +w, h: +h, count: +count });
}

// Visible bounds, optionally restricted to columns over a head or a planted foot.
function bounds({ w, h, data }, left = 0, right = w, threshold = 0) {
  let top = h, bottom = -1, min = w, max = -1;
  for (let y = 0; y < h; y++) for (let x = left; x < right; x++) {
    if (data[(y * w + x) * 4 + 3] <= threshold) continue;
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    min = Math.min(min, x);
    max = Math.max(max, x);
  }
  assert.ok(bottom >= top, 'No visible pixels in measurement area');
  return { top, bottom, min, max };
}

// Coordinates are measured on the final art. Exclude raised gear from stature.
// A bent strike, buckling knees and a collapsing body are not standing poses.
const animations = {
  deerWalk: { reference: 'deer', loop: true },
  armoredOrcAttack: { reference: 'armoredOrc', crown: [[65,105], [59,89]], bent: [2], feet: [115,110,100] },
  goblinDeath: { reference: 'goblin', bent: [1,2,3] },
};

for (const [name, rule] of Object.entries(animations)) {
  const { w, h, count, end } = rows.get(name);
  assert.equal(end + 1, count, name);
  const ref = readPNG('client/public/sprites/' + rule.reference + 'Walk0.png');
  const refBox = bounds(ref, 0, ref.w, 140);
  const height = refBox.bottom - refBox.top + 1;
  const heights = [];
  const frames = [];
  for (let i = 0; i < count; i++) {
    const file = name + i + '.png';
    assert.ok(files.has(file), 'Missing or misnamed ' + file);
    const frame = readPNG(join(dir, file));
    assert.deepEqual([frame.w, frame.h], [w, h], file);
    const box = bounds(frame);
    assert.ok(box.top >= 4 && box.min >= 4 && box.max < w - 4, file + ' margin');
    assert.ok(frame.data.some((v, j) => j % 4 === 3 && v === 255), file + ' no opaque ink');
    assert.ok(frame.data.some((v, j) => j % 4 === 3 && v === 0), file + ' no transparency');
    const pixels = Buffer.from(frame.data);
    if (i) assert.ok(!pixels.equals(frames[i-1]), file + ' duplicate');
    frames.push(pixels);
    const baseline = bounds(frame, 0, rule.feet?.[i] ?? w).bottom;
    assert.equal(baseline, h - 3, file + ' baseline');
    if (rule.bent?.includes(i)) continue;
    const top = rule.crown?.[i] ? bounds(frame, ...rule.crown[i]).top : box.top;
    const measured = baseline - top + 1;
    assert.ok(Math.abs(measured - height) <= .03 * height, file + ' standing height ' + measured);
    heights.push(measured);
  }
  if (rule.loop) {
    assert.ok(!frames.at(-1).equals(frames[0]), name + ' duplicate at loop');
    for (const i of [1,3]) assert.ok([1,2].includes(heights[i] - heights[i-1]), name + ' head lift');
  }
  console.log(name, count, 'frames OK, standing heights', heights, 'vs Walk0', height);
}
