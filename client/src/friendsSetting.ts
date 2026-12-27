// Q7.9: Settings > Play with a friend: the host opens the match to the home network and passes on the address and password.
import type { FriendsStatus } from "@colony/shared/protocol";

export function setupFriendsSetting(serverUrl: string) {
  const url = `${serverUrl.replace(/^ws/, "http")}/friends`;
  const button = document.getElementById("set-friends") as HTMLButtonElement;
  const copy = document.getElementById("set-friends-copy") as HTMLButtonElement;
  const note = document.getElementById("set-friends-note")!;
  let now: FriendsStatus | null = null;
  const show = (s: FriendsStatus) => {
    now = s;
    button.disabled = false;
    button.textContent = s.open ? "Close" : "Open";
    copy.hidden = !s.open || s.addresses.length === 0;
    note.textContent = !s.open
      ? "Let a friend on your home network join. They pick Join a Match, then share your town or start their own"
      : s.addresses.length === 0
        ? "Open, but this computer is on no network."
        : `Address: ${s.addresses[0]} · Password: ${s.password} · ${s.guests === 1 ? "1 guest" : `${s.guests} guests`} here.`
          + (s.addresses.length > 1 ? ` If that address does not work: ${s.addresses.slice(1).join(", ")}.` : "")
          + " If Windows asks, allow the game on private networks.";
  };
  const ask = async (init?: RequestInit, query = "") => {
    try {
      const res = await fetch(url + query, init);
      if (res.ok) return show(await res.json());
      note.textContent = res.status === 403 ? "Only the host of this match can change this." : "Could not open the match: no free port.";
    } catch { note.textContent = "Waiting for the game's server."; }
    button.disabled = !now;
  };
  let timer = 0;
  new IntersectionObserver((seen) => {
    clearInterval(timer);
    if (!seen.some((e) => e.isIntersecting)) return;
    void ask();
    timer = window.setInterval(() => { if (now?.open) void ask(); }, 5000);
  }).observe(button);
  button.addEventListener("click", () => { button.disabled = true; void ask({ method: "POST", headers: { "X-Colony-Quit": "1" } }, `?open=${now?.open ? 0 : 1}`); });
  copy.addEventListener("click", () => {
    if (!now?.open) return;
    void navigator.clipboard.writeText(`The Sworn Game: Join a Match\nAddress: ${now.addresses[0]}\nPassword: ${now.password}`)
      .then(() => { copy.textContent = "Copied"; setTimeout(() => { copy.textContent = "Copy"; }, 1500); }, () => { copy.textContent = "Could not copy"; });
  });
}
