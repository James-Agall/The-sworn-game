// about.ts (Q5.5): the About page of the main menu: version, author and credits. The sound and music credits are read
// from audio/CREDITS.md, which ships with the game, so a new track is credited here as soon as it is listed there.
declare const __APP_VERSION__: string;
export const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
export const AUTHOR = "James Argall";
const SOFTWARE = "PixiJS, Electron and ws (MIT licence). Lettering: Alegreya, Grenze and Grenze Gotisch (SIL Open Font Licence)";

export interface AudioCredit { title: string; author: string; license: string; music: boolean }
export function audioCredits(md: string): AudioCredit[] {
  const rows = md.split(/\r?\n/).filter((l) => l.startsWith("|")).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
  const music = new Set(rows.filter((r) => r[0]?.startsWith("music/")).map((r) => r[1]));
  return rows.filter((r) => r.length === 5 && /^https?:/.test(r[3])).map(([id, title, author, , license]) => ({ title, author, license, music: music.has(id) }));
}

export function setupAbout(show: () => void) {
  const body = document.getElementById("about-credits")!;
  document.getElementById("about-version")!.textContent = `Version ${APP_VERSION}`;
  document.getElementById("about-author")!.textContent = `Made by ${AUTHOR}`;
  const open = document.getElementById("menu-about")!;
  open.textContent = `About \u00b7 version ${APP_VERSION}`;
  const line = (tag: string, text: string) => { const e = document.createElement(tag); e.textContent = text; return e; };
  open.addEventListener("click", async () => {
    show();
    let credits: AudioCredit[] = [];
    try { const res = await fetch("/audio/CREDITS.md"); if (res.ok) credits = audioCredits(await res.text()); } catch { /* shown without them */ }
    const list = (rows: AudioCredit[]) => {
      const ul = document.createElement("ul");
      ul.append(...rows.map((r) => line("li", `${r.title}, by ${r.author}`)));
      return ul;
    };
    body.replaceChildren(
      line("h3", "Music"), list(credits.filter((c) => c.music)),
      line("h3", "Sounds"), list(credits.filter((c) => !c.music)),
      line("p", "Nearly all of the music and sounds are in the public domain (CC0). The horse gallops were adapted by congusbongus from recordings by D4XX, StephenSaldanha and MrFizzywig (CC-BY 4.0)."),
      line("h3", "Software"), line("p", SOFTWARE),
    );
  });
}
