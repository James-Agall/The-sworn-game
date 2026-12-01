// Legacy proof slicer. Work images stay outside the runtime atlas.
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {writePNG} from './lib/png.mjs';
import {cell,blank,torsoCx,belt,headCx,median,r1,harvestSword,findSword,cleanSword,CW,CH,GROUND,ROWS,TIERS,SKIRT,NECK,HEAD_HALF,BACK_ARM,OVERLAP} from './lib/paper-doll-measure.mjs';
const repo=fileURLToPath(new URL('..',import.meta.url));
const OUT=(process.argv[2]??repo+'client/public/paper-doll/legacy').replace(/\/$/,'')+'/';
// ---------- slicing ----------
function split(img, cut) {
  const L = { backarm: blank(), legs: blank(), torso: blank(), head: blank() };
  const copy = (dst, x, y) => { const k = (y * CW + x) * 4; dst.data.set(img.data.subarray(k, k + 4), k); };
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    if (!img.data[(y * CW + x) * 4 + 3]) continue;
    const inHead = Math.abs(x + 0.5 - cut.headCx) <= HEAD_HALF;
    if (y >= cut.legsCut - OVERLAP) copy(L.legs, x, y);
    if (inHead && y < cut.collar + OVERLAP) copy(L.head, x, y);
    if (y < cut.legsCut + OVERLAP && !(inHead && y < cut.collar - OVERLAP)) {
      if (x > cut.torsoCx + BACK_ARM && y > cut.collar + 8) copy(L.backarm, x, y); else copy(L.torso, x, y);
    }
  }
  return L;
}

const template = {
  version: 1, source: 'client/public/sprites/hero-npc/armour-<tier>-foot.png', cell: [CW, CH], ground: GROUND, overlap: OVERLAP,
  layers: ['backarm', 'legs', 'torso', 'head', 'tool'], tiers: TIERS, rows: [...ROWS, 'sword-painted'],
  animations: { idle: [0, 1], walk: [2, 3, 4, 5], attack: [6, 7, 8], hurt: [9] },
  notes: 'Every layer image is a full 256x240 cell; stack them at (0,0) in layer order. Cut lines are shared per frame; anchors at the frame level are the template (tier 0, the canonical skeleton) and per-tier measurements sit under tiers[t]. The head belongs on the TORSO tier\'s neck and the tool on the TORSO tier\'s handFront (the hand is part of the torso layer). Row "sword" has the sword cleaned out of every layer and comes with tool/sword.png; "sword-painted" is the raw slice. handFront / handAngle / handFlip / handScale (length along the blade, for foreshortened swings) are measured for the sword row only; handBack is not measured in step 1.',
  frames: {}, tools: { sword: {} },
};

const swords = TIERS.map(harvestSword);
for (const t of TIERS) {
  mkdirSync(`${OUT}${t}/tool`, { recursive: true });
  writePNG(`${OUT}${t}/tool/sword.png`, swords[t].img);
  template.tools.sword[t] = { file: `${t}/tool/sword.png`, size: [swords[t].img.w, swords[t].img.h], pivot: swords[t].pivot, angleZero: 'blade points to +x', harvestedFrom: { row: 'sword', frame: 0, ...swords[t].harvestedAt }, bladeLength: swords[t].bladeLength };
}

for (let r = 0; r < ROWS.length; r++) {
  const row = ROWS[r]; template.frames[row] = [];
  if (r === 0) template.frames['sword-painted'] = [];
  for (let f = 0; f < 10; f++) {
    const imgs = TIERS.map((t) => cell(t, r, f));
    const cxs = imgs.map(torsoCx);
    // belt per tier, constrained to +-4 px of the cross-tier median of an unconstrained first pass (rejects strays)
    const first = imgs.map((im) => belt(im, 114, 138)?.y ?? 126), m = median(first);
    const belts = imgs.map((im) => belt(im, Math.max(114, Math.round(m - 4)), Math.min(140, Math.round(m + 4))));
    const waist = Math.round(median(belts.map((b) => b?.y ?? m)));
    const collar = waist - NECK, legsCut = waist + SKIRT;
    const heads = imgs.map((im, t) => headCx(im, collar, cxs[t]));
    const entry = {
      waist, collar, legsCut,
      hip: [r1(cxs[0]), waist], neck: [r1(heads[0]), collar], handFront: null, handAngle: null, handBack: null,
      tiers: TIERS.map((t) => ({ torsoCx: r1(cxs[t]), belt: belts[t] ? r1(belts[t].y) : null, beltScore: belts[t] ? r1(belts[t].score) : 0, headCx: r1(heads[t]), handFront: null, handAngle: null })),
    };
    for (const t of TIERS) {
      const cut = { collar, legsCut, headCx: heads[t], torsoCx: cxs[t] };
      const L = split(imgs[t], cut);
      const name = r === 0 ? 'sword-painted' : row;
      for (const k of Object.keys(L)) { mkdirSync(`${OUT}${t}/${k}`, { recursive: true }); writePNG(`${OUT}${t}/${k}/${name}-${f}.png`, L[k]); }
      if (r === 0) {
        const found = findSword(imgs[t], swords[t]);
        // clean the whole frame first (so the repaint can see across the cut lines), then split it like any other frame
        const clean = { w: CW, h: CH, data: imgs[t].data.slice() };
        const removed = cleanSword([clean], imgs[t], swords[t], found);
        const C = split(clean, cut);
        for (const k of Object.keys(C)) writePNG(`${OUT}${t}/${k}/sword-${f}.png`, C[k]);
        Object.assign(entry.tiers[t], { handFront: found.pivot.map(r1), handAngle: r1(found.angle), handFlip: found.flip, handScale: found.scale, swordMatchError: found.error, removedPx: removed.reduce((a, b) => a + b, 0) });
      }
    }
    if (r === 0) {
      Object.assign(entry, { handFront: entry.tiers[0].handFront, handAngle: entry.tiers[0].handAngle });
      template.frames['sword-painted'].push({ ...entry, handFront: null, handAngle: null, tiers: entry.tiers.map((x) => ({ ...x, handFront: null, handAngle: null })) });
    }
    template.frames[row].push(entry);
  }
  console.log(`${row}: 4 tiers x 10 frames sliced`);
}
writeFileSync(OUT + 'template.json', JSON.stringify(template, null, 1));
console.log('wrote ' + OUT + 'template.json');
