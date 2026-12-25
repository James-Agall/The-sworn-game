// Q7b.21 Bloomery: the drawing.
import { SMELT, type Bloomery } from "@colony/shared/minigames/bloomery";
import { disc, drawHeat, drawMarks, fit, flame, ground, icon, INK, note, pointer, poly, sprite, type View } from "./draw";

export const flameColor = (v: number) => (v < 0.35 ? "#8a2c14" : v < 0.55 ? "#cf4a1a" : v < 0.72 ? "#ef8a26" : v < 0.86 ? "#f8c247" : "#fff3c4");
export const view: View<Bloomery> = (g, s, io, t) => {
  ground(g, "dark");
  if (s.time < SMELT) {
    note(g, s.steel ? "Steel: hold a narrow, bright heat" : "Hold the heat in the green");
    drawHeat(g, s.heat, 80, 70, 240);
    const stack = fit(g, "bloomery/furnace", 236, 92, 198, 236);
    if (stack) {
      const h = 26 + s.heat.v * 34;
      g.save();
      g.globalAlpha = 0.85;
      disc(g, 335, 300, 23, flameColor(s.heat.v));
      g.restore();
      flame(g, 335, 322, h, t);
      for (let i = 0; i < 3; i++) flame(g, 313 + i * 22, 100, 18 + s.heat.v * 62, t, i);
    } else {
    poly(g, [{ x: 240, y: 320 }, { x: 270, y: 120 }, { x: 400, y: 120 }, { x: 430, y: 320 }], "#8b6a4c", INK, 4);
    disc(g, 335, 272, 34, "#1a0f0a", INK, 3);
    disc(g, 335, 272, 27, flameColor(s.heat.v));
    for (let i = 0; i < 6; i++) {
      const h = 22 + s.heat.v * 62 + 9 * Math.sin(t * 13 + i * 1.7), x = 290 + i * 18;
      poly(g, [{ x: x - 12, y: 122 }, { x: x + 2, y: 122 - h }, { x: x + 12, y: 122 }], flameColor(s.heat.v + (i % 2) * 0.08));
    }
    }
    sprite(g, icon("item_bellows"), 500, 275, 100, io.held.has("a") ? 0.12 * Math.sin(t * 15) : 0);
    return;
  }
  note(g, "Hammer the slag as each ring closes");
  sprite(g, icon("item_anvil"), 320, 290, 190);
  const left = s.slag.list.filter((k) => k.hit === undefined).length / s.slag.list.length;
  if (!fit(g, `bloomery/bloom${left > 0.66 ? 2 : left > 0.33 ? 1 : 0}`, 178, 118, 284, 164)) {
  g.save();
  g.translate(320, 200);
  g.scale(1.75, 1);
  disc(g, 0, 0, 76, "#7a2d16", INK, 3);
  disc(g, 0, 0, 62, "#c4511d");
  disc(g, -8, -6, 38, "#e88431");
  g.restore();
  }
  drawMarks(g, s.slag);
  pointer(g, io);
};
