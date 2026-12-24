// Q7b.32 Gate watch: hold each comer against the notice: the wanted face, the banned goods, the true seal. Let them in or
// turn them away.
import { TileType } from "../protocol.js";
import { MINI_DT, type MiniGame, type Rng } from "./engine.js";

export const HAIR = ["black", "red", "fair", "grey"] as const, HATS = ["no hat", "a hood", "a wide hat"] as const, BEARDS = ["clean-shaven", "a moustache", "a full beard"] as const;
export const GOODS = ["salt", "bread", "wool", "blades", "poison", "coin dies"] as const;
export interface Face { hair: number; hat: number; beard: number; scar: boolean }
export type Comer = { face: Face; goods: number[]; seal: number; kind: "honest" | "scout" | "smuggler" | "forger" };
export interface Gate { wanted: Face; banned: number[]; seal: number; line: Comer[]; at: number; ruled: boolean[]; let: boolean[]; left: number; each: number; time: number; caught: Record<Comer["kind"], number>; last?: { ok: boolean; kind: Comer["kind"]; time: number } }
const same = (a: Face, b: Face) => a.hair === b.hair && a.hat === b.hat && a.beard === b.beard && a.scar === b.scar;
const face = (rng: Rng): Face => ({ hair: rng.int(0, 3), hat: rng.int(0, 2), beard: rng.int(0, 2), scar: rng() < 0.4 });
export const suspect = (s: Gate, c: Comer) => same(c.face, s.wanted) || c.goods.some((g) => s.banned.includes(g)) || c.seal !== s.seal;
export const game: MiniGame<Gate> = {
  id: "gatewatch", item: "Q7b.32", label: "Gate watch", tiles: [TileType.CityWatch], skill: "speech", seconds: 100, pays: "other",
  help: ["Check each comer against the notice: the wanted face, the banned goods, the town's true seal.", "Press 1 (or click left) to let them in, 2 (or click right) to turn them over to the watch.", "Every mark of the wanted face must fit: honest folk may share most of it.", "Catch the raiders' scout and tonight's raid does not come; a smuggler pays a fine."],
  init(rng, cfg) {
    const wanted = face(rng), banned = rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 2), seal = rng.int(0, 3), okGoods = [0, 1, 2, 3, 4, 5].filter((g) => !banned.includes(g));
    const kinds: Comer["kind"][] = ["scout", "smuggler", "smuggler", "forger", "honest", "honest", "honest", "honest", "honest", "honest"];
    const line = rng.shuffle(kinds).map((kind): Comer => {
      let f = face(rng);
      if (kind === "scout") f = { ...wanted };
      else {
        // Often a near miss: the wanted face but for one mark.
        if (rng() < 0.5) { f = { ...wanted }; const k = rng.int(0, 3); if (k === 0) f.hair = (f.hair + rng.int(1, 3)) % 4; else if (k === 1) f.hat = (f.hat + rng.int(1, 2)) % 3; else if (k === 2) f.beard = (f.beard + rng.int(1, 2)) % 3; else f.scar = !f.scar; }
        while (same(f, wanted)) f = face(rng);
      }
      const goods = rng.shuffle(okGoods).slice(0, rng.int(1, 3));
      if (kind === "smuggler") goods[rng.int(0, goods.length - 1)] = rng.pick(banned);
      return { kind, face: f, goods, seal: kind === "forger" ? (seal + rng.int(1, 3)) % 4 : seal };
    });
    const each = 8.5 * cfg.ease;
    return { wanted, banned, seal, line, at: 0, ruled: [], let: [], left: each, each, time: 0, caught: { honest: 0, scout: 0, smuggler: 0, forger: 0 } };
  },
  step(s) {
    s.time += MINI_DT;
    s.left -= MINI_DT;
    // Nobody waits for ever: they walk in.
    if (s.left <= 0 && s.at < s.line.length) rule(s, true);
  },
  input(s, i) {
    if (i.e !== "down" || s.at >= s.line.length || s.each - s.left < 0.25) return;
    if (i.k === "1" || i.k === "2") rule(s, i.k === "1");
    else if (i.k === "a" && i.y > 310) rule(s, i.x < 320);
  },
  done: (s) => s.at >= s.line.length,
  score: (s) => (100 * s.ruled.filter(Boolean).length) / s.line.length,
  bot(s, t, io) {
    for (const k of ["1", "2"] as const) if (io.held.has(k)) return [["up", k]];
    const c = s.line[s.at];
    return c && t % 30 === 0 ? [["down", suspect(s, c) ? "2" : "1"]] : [];
  },
};
function rule(s: Gate, letIn: boolean) {
  const c = s.line[s.at], ok = letIn === (c.kind === "honest");
  s.ruled.push(ok);
  s.let.push(letIn);
  if (!letIn) s.caught[c.kind]++;
  s.last = { ok, kind: c.kind, time: s.time };
  s.at++;
  s.left = s.each;
}
