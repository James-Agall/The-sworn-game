// Phase 7b: every building with a mini game offers it to a hero pressing E: at a prop inside, or beside it when it has no room.
import { MINI_GAMES } from "@colony/shared/minigames";
import { TileType } from "@colony/shared/protocol";
import { handleInteract } from "./src/herolife.js";
import { companionRoomGrid, enterInterior, handleInteriorUse, interiorInteract } from "./src/interiors.js";
import { BX, BY, bench, finishTest, ok, px, sent } from "./mini-lab.mts";

const asked = () => sent.some((m) => (m.type === "miniGame" && m.op === "ask") || /by hand \(mini game\)/.test(JSON.stringify(m.dialogue?.choices ?? "")));
for (const t of new Set(Object.values(MINI_GAMES).flatMap((g) => g.tiles))) {
  const p = bench(t, { inside: false });
  if (enterInterior(p, BX, BY)) {
    p.x = px(BX);
    p.y = px(BY + 1);
    handleInteract(p, {});
    ok(asked(), `${TileType[t]}: E beside it`);
    continue;
  }
  let use = 0, e = 0;
  for (const q of companionRoomGrid(p)!.map.props) {
    if (!p.interior) break;
    for (const run of [() => { handleInteriorUse(p, q.x, q.y); if (asked()) use++; }, () => { interiorInteract(p); if (asked()) e++; }]) {
      if (!p.interior) break;
      p.interior.x = px(q.x);
      p.interior.y = px(q.y);
      sent.length = 0;
      run();
    }
  }
  ok(use > 0 && e > 0, `${TileType[t]}: E inside, at ${use} of its props`);
}
finishTest();
