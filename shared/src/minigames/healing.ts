// Q7b.33 Healer's tent: the wounded come in, each with little time. The right treatment for the wound: bandage the cut,
// splint the break, herbs for the fever.
import { TileType } from "../protocol.js";
import { MINI_DT, clamp, type MiniGame } from "./engine.js";

export type Wound = "cut" | "break" | "fever";
export const WOUNDS: Wound[] = ["cut", "break", "fever"];
export const TREAT = ["Bandage", "Splint", "Herbs"] as const;
export const COTS = 6, WORK = 0.9;
export interface Patient { wound: Wound; at: number; left: number; most: number; cot?: number; work: number; state: "coming" | "lying" | "saved" | "lost" }
export interface Healing { list: Patient[]; pick: number; on?: number; time: number; slips: number; ease: number }
export const sample = { patients: 10 };
export const cotAt = (i: number) => ({ x: 120 + (i % 3) * 200, y: 120 + Math.floor(i / 3) * 110 });
export const game: MiniGame<Healing> = {
  id: "healing", item: "Q7b.33", label: "Tending the wounded", tiles: [TileType.MedicineChest], skill: "foraging", seconds: 70, pays: "other",
  help: ["Pick the treatment: 1 bandage for a cut (red), 2 splint for a broken limb (white), 3 herbs for a fever (green).", "Then hold the button on the patient until it is done.", "The bar over a cot is the time they have: the shortest first.", "The wrong treatment costs them time. Everyone you save is on their feet sooner."],
  init(rng, cfg) {
    let at = 0.6;
    const n = clamp(cfg.data?.patients ?? sample.patients, 4, 14);
    const list = Array.from({ length: n }, (): Patient => { const most = rng.range(6.5, 11) * cfg.ease; const p: Patient = { wound: rng.pick(WOUNDS), at, left: most, most, work: 0, state: "coming" }; at += rng.range(1, 2.1); return p; });
    return { list, pick: 0, time: 0, slips: 0, ease: cfg.ease };
  },
  step(s, io) {
    s.time += MINI_DT;
    for (const p of s.list) {
      if (p.state === "coming" && p.at <= s.time) { const used = new Set(s.list.filter((q) => q.state === "lying").map((q) => q.cot)); const free = Array.from({ length: COTS }, (_, i) => i).find((i) => !used.has(i)); if (free !== undefined) { p.cot = free; p.state = "lying"; } }
      if (p.state !== "lying") continue;
      p.left -= MINI_DT;
      if (p.left <= 0) p.state = "lost";
    }
    const p = s.on === undefined ? undefined : s.list[s.on];
    if (!p || p.state !== "lying" || !io.held.has("a")) { s.on = undefined; return; }
    p.work += MINI_DT / WORK;
    p.left += MINI_DT;
    if (p.work >= 1) { p.state = "saved"; s.on = undefined; }
  },
  input(s, i) {
    if (i.e !== "down") return;
    const k = ["1", "2", "3"].indexOf(i.k);
    if (k >= 0) { s.pick = k; return; }
    if (i.k !== "a") return;
    const j = s.list.findIndex((p) => p.state === "lying" && Math.abs(cotAt(p.cot!).x - i.x) < 80 && Math.abs(cotAt(p.cot!).y - i.y) < 48);
    if (j < 0) return;
    if (WOUNDS[s.pick] === s.list[j].wound) s.on = j;
    else { s.list[j].left -= 3; s.slips++; }
  },
  done: (s) => s.list.every((p) => p.state === "saved" || p.state === "lost"),
  score: (s) => 100 * clamp(s.list.filter((p) => p.state === "saved").length / s.list.length - s.slips * 0.03, 0, 1),
  bot(s, t, io) {
    if (s.on !== undefined) return [];
    for (const k of ["1", "2", "3", "a"] as const) if (io.held.has(k)) return [["up", k]];
    const p = s.list.filter((q) => q.state === "lying").sort((a, b) => a.left - b.left)[0];
    if (!p || t % 4) return [];
    const want = WOUNDS.indexOf(p.wound);
    return s.pick !== want ? [["down", (["1", "2", "3"] as const)[want]]] : [["down", "a", cotAt(p.cot!).x, cotAt(p.cot!).y]];
  },
};
