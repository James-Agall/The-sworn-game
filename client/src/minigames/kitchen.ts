// Q7b.2 Tavern kitchen: the drawing.
import { CHOP, COOK, DISHES, STATIONS, STATION_X, burnAt, stationAt, type Food, type Kitchen } from "@colony/shared/minigames/kitchen";
import { art, BAD, box, CREAM, disc, GOOD, ground, INK, line, note, poly, sprite, text, type G, type View } from "./draw";

function food(g: G, f: Food, x: number, y: number, t: number) {
  const dark = f.stage === "burnt", step = ["raw", "chopped", "cooked", "burnt"].indexOf(f.stage);
  if (art(g, `kitchen/${["pottage", "roast", "cheese_board"][f.dish]}${f.dish === 2 ? Math.min(1, step) : step}`, x, y, 46)) return;
  disc(g, x, y + 6, 19, "#e9dcc0", INK);
  if (f.dish === 0) { disc(g, x, y + 4, 13, dark ? "#2a1c12" : f.stage === "cooked" ? "#c8762c" : "#d8a24a", INK); for (let i = 0; i < 4; i++) disc(g, x - 7 + i * 5, y + 2 + (i % 2) * 5, 3, i % 2 ? "#cf5a2c" : "#6a8f3a"); }
  else if (f.dish === 1) { poly(g, [{ x: x - 13, y: y + 4 }, { x: x - 4, y: y - 7 }, { x: x + 10, y: y - 4 }, { x: x + 12, y: y + 6 }, { x: x, y: y + 11 }], dark ? "#2a1c12" : f.stage === "cooked" ? "#8a4a22" : "#d98a7a", INK); line(g, [{ x: x + 11, y: y - 2 }, { x: x + 19, y: y - 10 }], "#fff4d8", 4); }
  else { poly(g, [{ x: x - 13, y: y + 9 }, { x: x + 13, y: y + 9 }, { x: x + 13, y: y - 2 }], "#f0c84a", INK); if (f.stage === "chopped") line(g, [{ x: x + 3, y: y + 9 }, { x: x + 3, y: y + 2 }], INK, 2); }
  if (f.stage === "cooked") for (const k of [-5, 5]) line(g, [{ x: x + k, y: y - 12 }, { x: x + k + 3 * Math.sin(t * 4 + k), y: y - 22 }], "#ffffffaa", 2);
}
export const view: View<Kitchen> = (g, s, _io, t) => {
  ground(g, "wood");
  // The orders, oldest first.
  s.tickets.filter((q) => q.at <= s.time && (q.q === undefined || s.time - q.at < 0)).slice(0, 6).forEach((q, i) => {
    const x = 14 + i * 104, left = 1 - (s.time - q.at) / q.patience;
    box(g, x, 8, 96, 74, "#fff4d8", INK, 4);
    text(g, DISHES[q.dish].name, x + 48, 22, 13, INK, "center", true);
    food(g, { dish: q.dish, stage: "chopped", work: 0 }, x + 26, 46, t);
    text(g, q.made ? "started" : "waiting", x + 68, 48, 11);
    box(g, x + 6, 70, 84, 7, "#d8c8a0");
    box(g, x + 6, 70, 84 * Math.max(0, left), 7, left > 0.35 ? GOOD : BAD);
  });
  const labels = ["Stores", "Board", "Hearth", "Counter"], here = stationAt(s);
  STATION_X.forEach((x, i) => {
    if (art(g, `kitchen/station_${STATIONS[i]}`, x, 172, 142)) { if (here === STATIONS[i]) box(g, x - 68, 104, 136, 134, "#00000000", "#ffe08a", 8, 3); }
    else box(g, x - 62, 150, 124, 84, i === 2 ? "#6b6a6c" : "#a67c4b", here === STATIONS[i] ? "#ffe08a" : INK, 6, here === STATIONS[i] ? 4 : 2);
    text(g, labels[i], x, 246, 15, CREAM, "center", true);
  });
  // The painted shelf has its own goods, the painted hearth its own pots.
  const painted = art(g, "kitchen/station_shelf", STATION_X[0], 172, 142, 0, 0);
  if (!painted) sprite(g, "/sprites/icons/item_bread.png", 55, 185, 34), sprite(g, "/sprites/icons/item_herbs.png", 100, 190, 34);
  if (s.board) { food(g, s.board, STATION_X[1], painted ? 158 : 186, t); if (s.board.stage === "raw") { box(g, STATION_X[1] - 40, 216, 80, 8, "#d8c8a0", INK); box(g, STATION_X[1] - 40, 216, 80 * Math.min(1, s.board.work / CHOP), 8, GOOD); } else text(g, "chopped", STATION_X[1], 221, 12, CREAM); }
  s.pots.forEach((p, i) => {
    const x = STATION_X[2] - 30 + i * 60;
    if (!painted) for (let k = 0; k < 3; k++) poly(g, [{ x: x - 12 + k * 9, y: 228 }, { x: x - 8 + k * 9, y: 214 - 4 * Math.abs(Math.sin(t * 9 + k)) }, { x: x - 3 + k * 9, y: 228 }], "#e8862a");
    if (!painted) disc(g, x, 188, 24, "#3a3634", INK, 3);
    if (!p) return;
    food(g, p, x, 184, t);
    const ripe = p.work >= COOK, v = ripe ? 1 - (p.work - COOK) / (burnAt(s) - COOK) : p.work / COOK;
    box(g, x - 24, 154, 48, 7, "#d8c8a0", INK);
    box(g, x - 24, 154, 48 * Math.max(0, Math.min(1, v)), 7, ripe ? "#d9a020" : GOOD);
    if (ripe) text(g, p.stage === "burnt" ? "burnt!" : "lift it!", x, 146, 13, p.stage === "burnt" ? "#ffb0a0" : "#ffe08a", "center", true);
  });
  // You, and what is in your hands; the innkeeper at the board.
  art(g, "kitchen/innkeeper", s.x, 298, 88) || sprite(g, "/sprites/lumberjack.png", s.x, 300, 62);
  if (s.hand) food(g, s.hand, s.x + 30, 298, t);
  const served = s.tickets.filter((q) => q.q).length;
  text(g, `Served ${served} of ${s.tickets.length}`, 90, 358, 16, CREAM, "center", true);
  if (s.time < 3) note(g, "Take the orders from the stores", 110);
};
