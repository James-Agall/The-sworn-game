// Q7.5: the achievements kept on this computer (a page of the main menu, and one behind the Chronicle), and the summary shown
// when a hero's reign ends, which can be saved as a picture.
import { ACHIEVEMENTS, ACHIEVEMENT_IDS, type AchievementId, type ReignSummary } from "@colony/shared/reign";

const KEY = "sworn.achievements";
type Kept = Partial<Record<AchievementId, string>>; // id -> the date it was first earned
export function keptAchievements(): Kept {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(ACHIEVEMENT_IDS.filter((id) => typeof v?.[id] === "string").map((id) => [id, v[id] as string]));
  } catch { return {}; }
}
export function onAchievements(got: AchievementId[], now = new Date()) {
  const kept = keptAchievements(), fresh = got.filter((id) => id in ACHIEVEMENTS && !kept[id]);
  if (!fresh.length) return;
  for (const id of fresh) kept[id] = now.toISOString().slice(0, 10);
  try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* storage off: this world still has them */ }
  fillAchievements();
}

const el = (tag: string, cls: string, text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
export function fillAchievements() {
  const kept = keptAchievements(), n = Object.keys(kept).length;
  for (const box of Array.from(document.querySelectorAll<HTMLElement>(".achievement-list"))) {
    box.replaceChildren(el("p", "ach-count", `${n} of ${ACHIEVEMENT_IDS.length} earned on this computer`), ...ACHIEVEMENT_IDS.map((id) => {
      const row = el("div", `ach-row${kept[id] ? " got" : ""}`);
      row.append(el("b", "", ACHIEVEMENTS[id].label), el("span", "", ACHIEVEMENTS[id].desc + (kept[id] ? ` (${kept[id]})` : "")));
      return row;
    }));
  }
}
export function setupAchievementsPage(show: () => void) {
  document.getElementById("menu-achievements")!.addEventListener("click", () => { fillAchievements(); show(); });
}

// ---- the end of a reign ----
export const reignTitle = (r: ReignSummary) => `The Reign of ${r.name === "The hero" ? "the Founder" : r.name}`;
export function reignFacts(r: ReignSummary): string[] {
  const n = (v: number, one: string, many = one + "s") => `${v} ${v === 1 ? one : many}`;
  return [
    `${r.gen > 1 || r.house ? `Generation ${r.gen}${r.house ? ` of House ${r.house}` : ""}. ` : ""}Ruled${r.town ? ` ${r.town}` : ""} for ${r.span}, day ${r.from} to day ${r.to}.`,
    `At the height, ${n(r.peak, "person", "people")}. ${n(r.battles, "battle")}: ${n(r.foes, "foe")} slain, ${r.lost} of your own lost.`,
    ...(r.aim ? [`The aim was to ${r.aim.text}. ${r.aim.done ? "It was done." : "It was left undone."}`] : []),
    r.heir ? `${r.heir} carries on.` : "Nobody was left to carry on.",
  ];
}
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(" ")) {
    if (line && g.measureText(`${line} ${w}`).width > width) { out.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) out.push(line);
  return out;
}
// The summary drawn on parchment.
export function reignPicture(r: ReignSummary): HTMLCanvasElement {
  const W = 900, PAD = 60, c = document.createElement("canvas"), g = c.getContext("2d")!;
  const serif = "Georgia, 'Times New Roman', serif", put: { text: string; x: number; y: number; font: string; colour: string }[] = [];
  let y = 90;
  const lay = (text: string, font: string, size: number, x = PAD, colour = "#3a2614") => {
    g.font = font;
    for (const t of wrap(g, text, W - PAD - x)) { put.push({ text: t, x, y, font, colour }); y += size * 1.4; }
  };
  lay(reignTitle(r), `bold 38px ${serif}`, 38);
  y += 6;
  for (const f of reignFacts(r)) lay(f, `20px ${serif}`, 20);
  const head = (t: string) => { y += 18; lay(t, `bold 24px ${serif}`, 24, PAD, "#7a2e1a"); };
  if (r.earned.length) { head("Achievements"); lay(r.earned.map((id) => ACHIEVEMENTS[id].label).join(", "), `18px ${serif}`, 18); }
  if (r.lines.length) {
    head("The years");
    for (const l of r.lines) { put.push({ text: `Day ${l.day}`, x: PAD, y, font: `italic 17px ${serif}`, colour: "#7a5a36" }); lay(l.text, `17px ${serif}`, 17, PAD + 95); }
  }
  y += 20;
  lay("The Sworn Game", `italic 16px ${serif}`, 16, PAD, "#7a5a36");
  c.width = W; c.height = Math.ceil(y + 30);
  const bg = g.createRadialGradient(W / 2, c.height / 2, 100, W / 2, c.height / 2, Math.max(W, c.height) * 0.75);
  bg.addColorStop(0, "#f3e3bd"); bg.addColorStop(1, "#cfae74");
  g.fillStyle = bg; g.fillRect(0, 0, W, c.height);
  g.strokeStyle = "#6b4423"; g.lineWidth = 6; g.strokeRect(14, 14, W - 28, c.height - 28);
  g.lineWidth = 1.5; g.strokeRect(24, 24, W - 48, c.height - 48);
  for (const p of put) { g.font = p.font; g.fillStyle = p.colour; g.fillText(p.text, p.x, p.y); }
  return c;
}
let shown: ReignSummary | null = null;
export function onReignEnd(r: ReignSummary) {
  shown = r;
  document.getElementById("reign-title")!.textContent = reignTitle(r);
  document.getElementById("reign-facts")!.replaceChildren(...reignFacts(r).map((t) => el("p", "menu-note", t)));
  const earned = document.getElementById("reign-earned")!;
  earned.textContent = r.earned.length ? `Achievements: ${r.earned.map((id) => ACHIEVEMENTS[id].label).join(", ")}` : "";
  document.getElementById("reign-lines")!.replaceChildren(...r.lines.map((l) => {
    const row = el("div", "cp-entry");
    row.append(el("span", "cp-day", `Day ${l.day}`), l.text);
    return row;
  }));
  document.getElementById("reign-end")!.hidden = false;
}
export function setupReignEnd() {
  const box = document.getElementById("reign-end")!, close = () => { box.hidden = true; };
  document.getElementById("reign-close")!.addEventListener("click", close);
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !box.hidden) { close(); e.stopImmediatePropagation(); } }, true);
  document.getElementById("reign-save")!.addEventListener("click", () => {
    if (!shown) return;
    const name = `${reignTitle(shown).replace(/[^\w -]/g, "")}.png`;
    reignPicture(shown).toBlob((b) => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    }, "image/png");
  });
  const btn = document.getElementById("cp-achievements")!, list = document.getElementById("cp-achievement-list")!;
  btn.addEventListener("click", () => {
    list.hidden = !list.hidden;
    btn.textContent = list.hidden ? "Achievements" : "Back to the news";
    for (const id of ["cp-list", "cp-foot"]) document.getElementById(id)!.hidden = !list.hidden;
    fillAchievements();
  });
}
