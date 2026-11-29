// Village people (shared/src/village.ts): over your own named villagers, a gold "!" while they have a request waiting
// for you (HeroLifeSnapshot.villageMarks) and a short greeting bubble (villageBubbles). Pixi Text + Graphics only.
import { Container, Graphics, Text } from "pixi.js";
import type { VillageBubble } from "@colony/shared/village";

interface Look {
  mark?: Text;
  bubble?: Container;
  text?: Text;
  said?: string;
}

export function createVillageMarks(layer: Container) {
  const looks = new Map<string, Look>();
  let marks = new Set<string>();
  let bubbles = new Map<string, string>();

  function onLife(life: { villageMarks?: string[]; villageBubbles?: VillageBubble[] }) {
    marks = new Set(life.villageMarks ?? []);
    bubbles = new Map((life.villageBubbles ?? []).map((b) => [b.id, b.text]));
  }

  function drawBubble(look: Look, text: string) {
    if (!look.bubble) {
      look.bubble = new Container();
      look.text = new Text({ text: "", style: { fontFamily: "Georgia, serif", fontSize: 7, fill: 0x2a1a0c, wordWrap: true, wordWrapWidth: 90, align: "center" } });
      look.text.anchor.set(0.5, 1);
      look.text.resolution = 3;
      look.bubble.addChild(new Graphics(), look.text);
      look.bubble.zIndex = 1e6;
      layer.addChild(look.bubble);
    }
    if (look.said === text) return;
    look.said = text;
    look.text!.text = text;
    const w = look.text!.width + 10, h = look.text!.height + 6;
    const g = look.bubble.children[0] as Graphics;
    g.clear().roundRect(-w / 2, -h - 1, w, h, 4).fill({ color: 0xfff3d6, alpha: 0.95 }).stroke({ color: 0x6b4a26, width: 1 });
    g.moveTo(-3, -1).lineTo(0, 4).lineTo(3, -1).fill({ color: 0xfff3d6, alpha: 0.95 });
    look.text!.position.set(0, -4);
  }

  // After the colonists are drawn: place / hide each villager's "!" and bubble. visible: is its sprite shown.
  function update(colonists: { id: string; x: number; y: number }[], visible: (id: string) => boolean) {
    const seen = new Set<string>();
    const bob = Math.sin(performance.now() / 300) * 1.5;
    for (const c of colonists) {
      const on = marks.has(c.id), say = bubbles.get(c.id);
      let look = looks.get(c.id);
      if (!on && !say && !look) continue;
      if (!look) looks.set(c.id, (look = {}));
      seen.add(c.id);
      const shown = visible(c.id);
      if (on && !look.mark) {
        look.mark = new Text({ text: "!", style: { fontFamily: "Georgia, serif", fontSize: 16, fontWeight: "bold", fill: 0xffd040, stroke: { color: 0x000000, width: 3 } } });
        look.mark.anchor.set(0.5, 1);
        layer.addChild(look.mark);
      }
      if (say) drawBubble(look, say);
      if (look.mark) {
        // Over the bubble while one shows.
        look.mark.visible = on && shown;
        look.mark.position.set(c.x, c.y - 22 + bob - (say && look.text ? look.text.height + 8 : 0));
      }
      if (look.bubble) {
        look.bubble.visible = !!say && shown;
        look.bubble.position.set(c.x, c.y - 22);
      }
    }
    for (const [id, look] of looks) {
      if (seen.has(id)) continue;
      look.mark?.destroy();
      look.bubble?.destroy({ children: true });
      looks.delete(id);
    }
  }

  return { onLife, update };
}
