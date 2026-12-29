// Modular building phase 4 (shared/src/work.ts): the client side of job priorities. The Work tab (top bar "Work"):
// a table of the clan's adult civilians x work types. Click a cell to cycle its priority (manual mode: 1 -> 2 -> 3 ->
// 4 -> off; right-click goes the other way; default mode: on / off), click a column header to set the whole column
// (all off, or all back on), hover a cell for the skill. Sorting by name or by the skill in a work type; a toggle
// switches between default and manual priorities. Also the small person card a click on a villager / worker opens
// (name, role, current job, priorities). The table is fetched with `workTab` once a second while either is open.
// Gap closure G3: the card's "Assign to..." lists nearby open posts (workPosts) for a free villager, "Unassign" sends a
// post worker back to the village; hand-assigned (pinned) workers carry a ⚑ in their post's cell.
import type { ClientMessage } from "@colony/shared/protocol";
import { JOB_CHOICES, JOB_CHOICE_LABEL, WORK_HELP, WORK_LABEL, WORK_PRIORITY_MAX, WORK_SHORT, WORK_TYPES, type WorkPostOption, type WorkTabRow, type WorkTabSnapshot } from "@colony/shared/work";
import { WORK_ICON, iconImg, priorityIconUrl } from "./spriteRegistry";
import { MOOD, TRAIT_HELP, TRAIT_LABEL } from "@colony/shared/village";
import { COMBAT_LABEL, STAT_HELP, STAT_KEYS, STAT_LABEL, modText, statEffectLines } from "@colony/shared/npcStats";

export interface WorkUi {
  onTab(tab: WorkTabSnapshot): void;
  // Reply to workPosts: the open posts near the person on the card.
  onPosts(id: string, posts: WorkPostOption[]): void;
  toggle(): void;
  setOpen(open: boolean): void;
  isOpen(): boolean;
  // The person card for a colonist (name shown until the table answers; child: "too young to work").
  showPerson(id: string, name: string, child: boolean): void;
  hidePerson(): void;
  reset(): void;
}

const SKILL_WORD = ["", "novice", "skilled", "expert", "master"];

export function setupWork(opts: { send: (m: ClientMessage) => void; button: HTMLButtonElement }): WorkUi {
  const panel = document.getElementById("work-panel")!;
  const body = document.getElementById("wp-table")!;
  const modeBtn = document.getElementById("wp-mode") as HTMLButtonElement;
  const sortSel = document.getElementById("wp-sort") as HTMLSelectElement;
  const card = document.getElementById("person-card")!;
  const assignBtn = document.getElementById("pc-assign") as HTMLButtonElement;
  const unassignBtn = document.getElementById("pc-unassign") as HTMLButtonElement;
  const postsEl = document.getElementById("pc-posts")!;
  // The card's "Assign to..." list: open for this person id (null = closed).
  let postsFor: string | null = null;
  let tab: WorkTabSnapshot | null = null;
  let open = false;
  let cardId: string | null = null;
  let cardFallback = { name: "", child: false };
  let poll: number | undefined;
  let tabSig = "";

  for (const t of WORK_TYPES) {
    const o = document.createElement("option");
    o.value = t;
    o.textContent = `${WORK_LABEL[t]} skill`;
    sortSel.append(o);
  }
  // F6: the job given to one person ("" = they choose).
  const ownSel = document.getElementById("pc-own-sel") as HTMLSelectElement;
  const fillJobs = (sel: HTMLSelectElement) => {
    sel.append(new Option("Their own choice", ""), ...JOB_CHOICES.map((t) => new Option(JOB_CHOICE_LABEL[t] ?? WORK_LABEL[t], t)));
  };
  const giveJob = (id: string, v: string) => opts.send({ type: "workJob", ids: [id], work: (v || null) as (typeof JOB_CHOICES)[number] | null });
  fillJobs(ownSel);
  ownSel.addEventListener("change", () => {
    if (cardId) giveJob(cardId, ownSel.value);
    ownSel.blur();
  });
  sortSel.addEventListener("change", () => render());
  modeBtn.addEventListener("click", () => {
    modeBtn.blur();
    if (tab) opts.send({ type: "workMode", manual: !tab.manual });
  });
  opts.button.addEventListener("click", () => {
    opts.button.blur();
    setOpen(!open);
  });
  document.getElementById("wp-close")!.addEventListener("click", () => setOpen(false));
  document.getElementById("pc-close")!.addEventListener("click", () => hidePerson());
  document.getElementById("pc-open")!.addEventListener("click", () => setOpen(true));
  assignBtn.addEventListener("click", () => {
    assignBtn.blur();
    if (!cardId) return;
    if (postsFor === cardId) {
      postsFor = null;
      postsEl.hidden = true;
      return;
    }
    postsFor = cardId;
    postsEl.hidden = false;
    postsEl.textContent = "Looking for open posts...";
    opts.send({ type: "workPosts", id: cardId });
  });
  unassignBtn.addEventListener("click", () => {
    unassignBtn.blur();
    if (cardId) opts.send({ type: "unassignWorker", id: cardId });
  });
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (open) setOpen(false);
    else if (cardId) hidePerson();
  });

  // Village people: the card's person rides along (trait, opinion, family / friends / rivals for anyone).
  const askTab = () => opts.send({ type: "workTab", ...(cardId ? { card: cardId } : {}) });
  function syncPoll() {
    const want = open || cardId !== null;
    if (want && poll === undefined) {
      askTab();
      poll = window.setInterval(askTab, 1000);
    } else if (!want && poll !== undefined) {
      window.clearInterval(poll);
      poll = undefined;
    }
  }
  function setOpen(o: boolean) {
    open = o;
    panel.hidden = !o;
    opts.button.classList.toggle("panel-open", o);
    syncPoll();
    render();
  }

  // Next value of a cell: manual 1 -> 2 -> 3 -> 4 -> off -> 1 (back: the other way); default on <-> off.
  function nextPriority(p: number, back: boolean): number {
    if (!tab?.manual) return p > 0 ? 0 : 3;
    const order = [1, 2, 3, 4, 0];
    const i = order.indexOf(p);
    return order[(i + (back ? order.length - 1 : 1)) % order.length];
  }
  function setCell(ids: string[], ti: number, p: number) {
    opts.send({ type: "workSet", ids, work: WORK_TYPES[ti], priority: p });
  }

  function cellTitle(r: WorkTabRow, ti: number): string {
    const t = WORK_TYPES[ti];
    const p = r.pri[ti];
    const skill = r.skill[ti] > 0 ? `skill level ${r.skill[ti]} (${SKILL_WORD[r.skill[ti]]}, ${Math.floor(r.xp[ti])} XP)` : "no skill (anyone can)";
    const prio = p > 0 ? (tab?.manual ? `priority ${p}` : "on") : "off";
    const assigned = r.assigned === t ? (r.pinned ? "\nAssigned by hand: kept until unassigned or this is off" : "\nAssigned post: kept while this is not off") : "";
    const how = tab?.manual ? "Click: next priority (1 first .. 4, off) · right-click: back" : "Click: on / off (Manual priorities for numbers)";
    return `${r.name} · ${WORK_LABEL[t]}: ${prio}, ${skill}${assigned}\n${WORK_HELP[t]}\n${how}`;
  }

  function render() {
    if (tab) {
      modeBtn.textContent = tab.manual ? "Manual priorities: on" : "Manual priorities: off";
      modeBtn.classList.toggle("active", tab.manual);
    }
    if (open) renderTable();
    renderCard();
  }

  function renderTable() {
    // A list open under the pointer is left alone.
    if (document.activeElement?.classList.contains("wp-own")) return;
    body.replaceChildren();
    if (!tab) return;
    const sortBy = sortSel.value;
    const si = WORK_TYPES.indexOf(sortBy as (typeof WORK_TYPES)[number]);
    const rows = [...tab.rows].sort((a, b) => (si >= 0 ? b.xp[si] - a.xp[si] : 0) || a.name.localeCompare(b.name));
    const table = document.createElement("table");
    table.className = "wp-grid";
    const head = document.createElement("tr");
    const nameTh = document.createElement("th");
    nameTh.textContent = "Name";
    nameTh.className = "wp-name-h";
    nameTh.title = "Click: sort by name";
    nameTh.addEventListener("click", () => {
      sortSel.value = "name";
      render();
    });
    head.append(nameTh);
    WORK_TYPES.forEach((t, ti) => {
      const th = document.createElement("th");
      th.className = "wp-col";
      th.append(iconImg(WORK_ICON[t], 18), document.createElement("br"), WORK_SHORT[t]);
      const anyOn = tab!.rows.some((r) => r.pri[ti] > 0);
      th.title = `${WORK_LABEL[t]}: ${WORK_HELP[t]}\nClick: ${anyOn ? "everyone off" : "everyone on"} · Shift+click: sort by skill`;
      th.addEventListener("click", (e) => {
        if (e.shiftKey) {
          sortSel.value = t;
          render();
          return;
        }
        setCell(tab!.rows.map((r) => r.id), ti, anyOn ? 0 : 3);
      });
      head.append(th);
    });
    const ownTh = document.createElement("th");
    ownTh.textContent = "Job";
    ownTh.title = "A job you give comes first and stays; left to themselves, people see to what the town needs";
    head.append(ownTh);
    const jobTh = document.createElement("th");
    jobTh.textContent = "Doing now";
    head.append(jobTh);
    table.append(head);
    for (const r of rows) {
      const tr = document.createElement("tr");
      if (r.id === cardId) tr.className = "wp-hl";
      const name = document.createElement("td");
      name.className = "wp-name";
      const strong = document.createElement("b");
      strong.textContent = r.name;
      // Q7.13: the name opens their card (on the map a left click strikes).
      strong.className = "wp-open";
      strong.title = `Open ${r.name}'s card: mood, opinion of you, family`;
      strong.addEventListener("click", () => showPerson(r.id, r.name, false));
      const role = document.createElement("small");
      role.textContent = r.role;
      name.append(strong, role);
      tr.append(name);
      WORK_TYPES.forEach((t, ti) => {
        const td = document.createElement("td");
        const p = r.pri[ti];
        td.className = `wp-cell${p === 0 ? " off" : ""}${r.assigned === t ? " assigned" : ""}`;
        td.title = cellTitle(r, ti);
        const badge = tab!.manual || p === 0 ? iconImg(priorityIconUrl(p), 18) : document.createElement("span");
        if (!(badge instanceof HTMLImageElement)) {
          badge.className = "wp-on";
          badge.textContent = "✓";
        }
        td.append(badge);
        if (r.pinned && r.assigned === t) {
          const pin = document.createElement("span");
          pin.className = "wp-pin";
          pin.textContent = "⚑";
          td.append(pin);
        }
        // Skill level next to the badge once the person has any XP in it (everyone starts at level 1).
        if (r.skill[ti] > 0 && r.xp[ti] > 0) {
          const sk = document.createElement("sup");
          sk.textContent = String(r.skill[ti]);
          td.append(sk);
        }
        td.addEventListener("click", () => setCell([r.id], ti, nextPriority(p, false)));
        td.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          setCell([r.id], ti, nextPriority(p, true));
        });
        tr.append(td);
      });
      const own = document.createElement("td"), sel = document.createElement("select");
      sel.className = "wp-own";
      fillJobs(sel);
      sel.value = r.own ?? "";
      sel.addEventListener("change", () => {
        sel.blur();
        giveJob(r.id, sel.value);
      });
      own.append(sel);
      tr.append(own);
      const job = document.createElement("td");
      job.className = "wp-job";
      job.textContent = r.job;
      tr.append(job);
      table.append(tr);
    }
    body.append(table);
    if (rows.length === 0) body.textContent = "Nobody to give work to: adults of your settlements show here (children and soldiers do not).";
  }

  function renderCard() {
    card.hidden = cardId === null;
    if (cardId === null) return;
    const r = tab?.rows.find((x) => x.id === cardId);
    const title = document.getElementById("pc-name")!;
    const role = document.getElementById("pc-role")!;
    const job = document.getElementById("pc-job")!;
    const pri = document.getElementById("pc-pri")!;
    title.textContent = r?.name ?? cardFallback.name;
    renderStats();
    if (!r) {
      renderWinter(undefined);
      renderVillage();
      role.textContent = cardFallback.child ? "A child: too young to work" : "Not on the work roster (a soldier, priest or levy)";
      job.textContent = "";
      ownSel.parentElement!.hidden = true;
      pri.replaceChildren();
      assignBtn.hidden = unassignBtn.hidden = postsEl.hidden = true;
      return;
    }
    // G3: free villagers can be assigned to a post, post workers unassigned (levied / training people neither).
    const free = r.role === "Free villager";
    assignBtn.hidden = !free;
    unassignBtn.hidden = !r.assigned;
    unassignBtn.title = "Back to the village: the post opens for someone else";
    if (!free && postsFor === r.id) postsFor = null;
    postsEl.hidden = postsFor !== r.id;
    role.textContent = r.role;
    job.textContent = `Doing now: ${r.job}`;
    ownSel.parentElement!.hidden = false;
    if (document.activeElement !== ownSel) ownSel.value = r.own ?? "";
    renderWinter(r);
    renderVillage();
    pri.replaceChildren();
    // Its work types by priority (off ones left out), skill after the name.
    const order = WORK_TYPES.map((t, ti) => ({ t, ti, p: r.pri[ti] })).filter((x) => x.p > 0).sort((a, b) => a.p - b.p || a.ti - b.ti);
    for (const { t, ti, p } of order.slice(0, WORK_PRIORITY_MAX + 4)) {
      const chip = document.createElement("span");
      chip.className = "pc-chip";
      chip.title = cellTitle(r, ti);
      chip.append(iconImg(priorityIconUrl(tab!.manual ? p : 0), 14), iconImg(WORK_ICON[t], 14), ` ${WORK_LABEL[t]}${r.xp[ti] > 0 ? ` (skill ${r.skill[ti]})` : ""}`);
      if (!tab!.manual) chip.firstChild?.remove();
      pri.append(chip);
    }
  }

  // NPC stats: the exact scores (bar; growth by practice as a small +N and a green line under the bar), the traits
  // (hover: what each moves), the passion. Shown for anyone of the clan (soldiers and children too).
  function renderStats() {
    const el = document.getElementById("pc-stats")!;
    el.replaceChildren();
    const s = tab?.card && tab.card.id === cardId ? tab.card.stats : undefined;
    el.hidden = !s;
    if (!s) return;
    const vals = [s.int, s.str, s.spi];
    STAT_KEYS.forEach((k, i) => {
      const row = document.createElement("div");
      row.className = "pcs-row";
      const label = document.createElement("span");
      label.textContent = STAT_LABEL[k];
      const num = document.createElement("b");
      num.textContent = String(vals[i]);
      const grown = vals[i] - s.start[i];
      if (grown > 0) {
        const up = document.createElement("span");
        up.className = "pcs-up";
        up.textContent = `+${grown}`;
        num.append(up);
      }
      const bar = document.createElement("span");
      bar.className = "pcs-bar";
      const fill = document.createElement("span");
      fill.style.width = `${vals[i] * 10}%`;
      bar.append(fill);
      if (s.practice?.[i]) {
        const p = document.createElement("i");
        p.style.width = `${Math.round(s.practice[i] * 100)}%`;
        bar.append(p);
      }
      const effect = statEffectLines({ int: k === "int" ? vals[i] : 5, str: k === "str" ? vals[i] : 5, spi: k === "spi" ? vals[i] : 5 })[0];
      row.title = `${STAT_LABEL[k]} ${vals[i]} of 10 (5 = average): ${STAT_HELP[k]}${effect ? `\n${effect}` : ""}${grown > 0 ? `\n+${grown} from practice` : ""}${s.practice?.[i] ? `\nPractice towards the next point: ${Math.round(s.practice[i] * 100)}%` : ""}`;
      row.append(label, num, bar);
      el.append(row);
    });
    // Q3.16 combat skills grown in battle.
    if (s.combat) {
      const line = document.createElement("div");
      line.className = "pcs-traits";
      line.textContent = s.combat.map((n, i) => `${COMBAT_LABEL[i]} +${n}`).join(" · ");
      line.title = "Grown in battle: landing blows (Attack), blocking (Defence), taking hits (Toughness)";
      el.append(line);
    }
    if (s.traits.length) {
      const line = document.createElement("div");
      line.className = "pcs-traits";
      for (const t of s.traits) {
        const chip = document.createElement("span");
        chip.className = "pcs-trait";
        chip.textContent = t.label;
        chip.title = `${t.label}: ${modText(t.mods)} (for life)`;
        line.append(chip);
      }
      el.append(line);
    }
    if (s.passion) {
      const line = document.createElement("div");
      line.className = "pcs-passion";
      line.textContent = `♥ Loves the work of a ${s.passion}`;
      line.title = "Passion: +50% XP in that work, happier while doing it, picked first for that job";
      el.append(line);
    }
  }

  // Village people: the person's trait, opinion of the hero (bar + word), last 3 reasons, family / friends / rivals.
  function renderVillage() {
    const el = document.getElementById("pc-village")!;
    el.replaceChildren();
    const v = tab?.card && tab.card.id === cardId ? tab.card.village : undefined;
    el.hidden = !v;
    if (!v) return;
    const head = document.createElement("div");
    head.className = "pcv-head";
    const trait = document.createElement("span");
    trait.className = "pcv-trait";
    trait.textContent = TRAIT_LABEL[v.trait];
    trait.title = TRAIT_HELP[v.trait];
    const word = document.createElement("span");
    word.textContent = `${v.mourning ? "Mourning · " : ""}${v.word} (${v.opinion > 0 ? "+" : ""}${v.opinion})`;
    head.append(trait, word);
    const bar = document.createElement("div");
    bar.className = "pcv-bar";
    bar.title = "Opinion of you, -100 to +100";
    const fill = document.createElement("span");
    const half = Math.min(50, Math.abs(v.opinion) / 2);
    fill.style.left = `${v.opinion >= 0 ? 50 : 50 - half}%`;
    fill.style.width = `${half}%`;
    fill.style.background = v.opinion >= 0 ? "#5a8a3a" : "#a83a2a";
    bar.append(fill, document.createElement("i"));
    el.append(head, bar);
    // Q7.13: their mood, and what lifts or lowers it.
    if (v.mood) {
      const mood = document.createElement("div");
      mood.className = "pcv-head";
      mood.dataset.mood = String(v.mood.v);
      mood.textContent = `Mood: ${v.mood.word} (${v.mood.v})${v.mood.burst ? " · working fast" : v.mood.v <= MOOD.low ? " · working slowly" : ""}`;
      mood.title = "Very low: slower work, and in the end they leave. Very high: a burst of faster, better work";
      el.append(mood);
      for (const why of v.mood.why) {
        const line = document.createElement("div");
        line.className = "pcv-reason";
        line.textContent = why;
        el.append(line);
      }
    }
    for (const why of v.reasons) {
      const line = document.createElement("div");
      line.className = "pcv-reason";
      line.textContent = why;
      el.append(line);
    }
    for (const what of v.life ?? []) {
      const line = document.createElement("div");
      line.className = "pcv-reason pcv-life";
      line.textContent = `Their life, ${what.replace(/^Day/, "day")}`;
      el.append(line);
    }
    if (!v.reasons.length) {
      const line = document.createElement("div");
      line.className = "pcv-reason";
      line.textContent = "Nothing you have done has stuck with them yet.";
      el.append(line);
    }
    if (v.request) {
      const line = document.createElement("div");
      line.className = "pcv-req";
      line.textContent = v.request;
      el.append(line);
    }
    if (v.heroSpouse) {
      const line = document.createElement("div");
      line.className = "pcv-links";
      line.textContent = "♥ Married to you";
      el.append(line);
    }
    // Names link to their own card.
    for (const [label, list] of [["Sweetheart", v.sweetheart ? [v.sweetheart] : []], ["Family", v.family], ["Friends", v.friends], ["Rivals", v.rivals]] as const) {
      if (!list?.length) continue;
      const line = document.createElement("div");
      line.className = "pcv-links";
      line.append(`${label}: `);
      list.forEach((p, i) => {
        const a = document.createElement("button");
        a.className = "pcv-link";
        a.textContent = label === "Family" && p.rel ? `${p.name} (${p.rel})` : p.name;
        a.title = label === "Family" ? `Open ${p.name}'s card` : `Bond ${p.rel}: open ${p.name}'s card`;
        a.addEventListener("click", () => showPerson(p.id, p.name, false));
        line.append(...(i ? [", ", a] : [a]));
      });
      el.append(line);
    }
  }

  // Winter (seasons on): what the person wears and a "needs clothes" / "cold home" badge (stand-in icon: the snow
  // weather icon, SPRITES.md "Winter").
  function renderWinter(r: WorkTabRow | undefined) {
    const el = document.getElementById("pc-winter")!;
    el.replaceChildren();
    el.hidden = !r?.wardrobe && !r?.sick;
    // Agriculture extras: sick from bad food (stand-in: the same badge, no icon; SPRITES.md #113).
    if (r?.sick) {
      const chip = document.createElement("span");
      chip.className = "pc-cold";
      chip.style.background = "#7a6a2a";
      chip.title = "Sick from bad food: raw meat or spoiled stores. Hurt at each dawn for a couple of days; smoke or salt the meat, keep the stores (pots, a Cellar, a storeroom), cook in a kitchen.";
      const badge=document.createElement('img');badge.src='/sprites/icons/sick.png';badge.alt='';badge.width=18;badge.height=18;chip.append(badge,'Sick: bad food');
      el.append(chip);
    }
    if (!r?.wardrobe) return;
    for (const flag of r.cold ?? []) {
      const chip = document.createElement("span");
      chip.className = "pc-cold";
      chip.title = "Winter: a coat, or a tunic and boots, keeps a person warm outdoors (the Tailor Shop sews them; people take them from the stores). A cold home needs fuel: wood, coal or charcoal.";
      const icon = document.createElement("img");
      icon.src = "/sprites/icons/cold.png";
      icon.alt = "";
      chip.append(icon, flag);
      el.append(chip);
    }
    const line = document.createElement("div");
    line.textContent = `Wears: ${r.wardrobe}`;
    el.append(line);
  }

  function showPerson(id: string, name: string, child: boolean) {
    const changed = cardId !== id;
    if (changed) postsFor = null;
    const polling = poll !== undefined;
    cardId = id;
    cardFallback = { name, child };
    syncPoll();
    // Already polling: ask for the new person now rather than at the next tick.
    if (changed && polling) askTab();
    render();
  }
  function hidePerson() {
    cardId = null;
    postsFor = null;
    syncPoll();
    render();
  }

  return {
    onTab(t) {
      // Polled once a second: only redraw on a change (a redraw drops the hovered cell's tooltip).
      const sig = JSON.stringify(t);
      if (sig === tabSig) return;
      tabSig = sig;
      tab = t;
      render();
    },
    onPosts(id, posts) {
      if (id !== postsFor) return;
      postsEl.replaceChildren();
      if (posts.length === 0) {
        postsEl.textContent = "No open post nearby for the jobs this person has on.";
        return;
      }
      for (const p of posts) {
        const line = document.createElement("div");
        line.className = "bpw-line";
        const span = document.createElement("span");
        span.append(iconImg(WORK_ICON[p.work], 14), ` ${p.name} · ${p.dist} tiles${p.skill > 0 ? ` · skill ${p.skill}` : ""}${p.fit ? ` · ${p.fit}` : ""}`);
        span.title = p.bump ? "Full: a worker placed by priorities gives way" : `${p.open} open`;
        const b = document.createElement("button");
        b.className = "econ-btn";
        b.textContent = p.bump ? "Replace" : "Assign";
        b.addEventListener("click", () => {
          postsFor = null;
          postsEl.hidden = true;
          opts.send({ type: "assignWorker", id, tileX: p.tx, tileY: p.ty });
        });
        line.append(span, b);
        postsEl.append(line);
      }
    },
    toggle: () => setOpen(!open),
    setOpen,
    isOpen: () => open,
    showPerson,
    hidePerson,
    reset() {
      tab = null;
      tabSig = "";
      hidePerson();
      setOpen(false);
    },
  };
}
