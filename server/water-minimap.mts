// Q3.0d: renders a generated world's tile grid as a minimap PNG (server side, no browser), one pixel per tile, in the
// client minimap's colours plus the new water kinds. Generation only: no game server is booted.
//   cd server && COLONY_WORLD_SIZE=1024 npx tsx water-minimap.mts <seed> [out.png] [x0 y0 side zoom]  (optional crop)
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { TileType, Biome } from '../shared/src/protocol.js';
import { state } from './src/state.js';
import { generateWorld } from './src/worldgen.js';
import { loadBuildingTemplates } from './src/buildingTemplates.js';
import { loadSettlementTemplates } from './src/settlementTemplates.js';
import { loadCampTemplates } from './src/camps.js';
import { ownerAt } from './src/tiles.js';

const seed = Number(process.argv[2] ?? 1), out = process.argv[3], crop = process.argv.slice(4, 8).map(Number);
loadBuildingTemplates(); loadSettlementTemplates(); loadCampTemplates();
const t0 = performance.now();
await generateWorld(seed);
const ms = performance.now() - t0;
const MW = state.WORLD_TILES_X;
const [X0, Y0, SIDE, ZOOM] = crop.length === 4 ? crop : [0, 0, MW, 1];
const W = SIDE * ZOOM, H = SIDE * ZOOM;
console.log(`GEN size ${MW} seed ${seed} ${ms.toFixed(0)} ms`);
if (out) {
  const colour = (i: number): number => {
    const t = state.tiles[i];
    if (ownerAt(i) !== 0 && t !== TileType.Road && t !== TileType.RiverBridge && t !== TileType.StoneBridge) return 0xb0a080;
    switch (t) {
      case TileType.Empty: case TileType.BerryBush: case TileType.MushroomPatch:
        return state.biomes[i] === Biome.Hills ? 0x9a9468 : state.biomes[i] === Biome.Swamp ? 0x55704a : 0x6f9a4c;
      case TileType.MarshGround: return 0x55704a;
      case TileType.MarshReeds: return 0x4f6a3e;
      case TileType.Water: return 0x4f8fd8;
      case (TileType as Record<string, number>).DeepWater: return 0x2c62b0;
      case (TileType as Record<string, number>).LakeWater: return 0x3a74c0;
      case (TileType as Record<string, number>).SeaWater: return 0x1d3f7a;
      case TileType.Tree: case TileType.FruitTree: return 0x2f5a2a;
      case TileType.Rock: case TileType.CaveRock: case TileType.CaveCliff: return 0x8a8a8a;
      case TileType.Road: case TileType.CobbleRoad: return 0xc8a464;
      case TileType.RiverBridge: return 0x8a5a2a;
      case TileType.StoneBridge: return 0x9a9488;
    }
    return 0xd8c8a8;
  };
  const rows = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    rows[y * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const c = colour((Y0 + Math.floor(y / ZOOM)) * MW + X0 + Math.floor(x / ZOOM)), o = y * (W * 3 + 1) + 1 + x * 3;
      rows[o] = c >> 16; rows[o + 1] = (c >> 8) & 255; rows[o + 2] = c & 255;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]));
  console.log(`wrote ${out}`);
}
process.exit(0);
