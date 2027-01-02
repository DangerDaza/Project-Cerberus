// Comfort on the page: what this device keeps, laying it over the theme, and
// finding your way by keyboard or screen reader. What comfort is and where
// its numbers come from is in src/shared/comfort.ts.

import { useSyncExternalStore } from "react";
import { COMFORT_NAMES, COMFORT_OFF, comfortVars, lessMotion, READ_FROM_THEME, readComfort, type Comfort } from "../shared/comfort.ts";

/** Kept in the browser, on this device only. */
const KEY = "cerberus.comfort";

function load(): Comfort {
  try {
    return readComfort(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    // A browser that keeps nothing still plays; comfort just starts switched off each time.
    return { ...COMFORT_OFF };
  }
}

let now: Comfort = load();
const hearers = new Set<() => void>();

/** Comfort as it is on this device now. */
export function comfortNow(): Comfort {
  return now;
}

/** Change it. The page follows at once and the device keeps it. */
export function setComfort(next: Comfort): void {
  now = readComfort(next);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(now));
  } catch {
    // Kept for this visit only.
  }
  applyComfort();
  for (const hear of hearers) hear();
}

function listen(hear: () => void): () => void {
  hearers.add(hear);
  return () => hearers.delete(hear);
}

export function useComfort(): Comfort {
  return useSyncExternalStore(listen, comfortNow);
}

// Changed in another window of this device: this one follows. (Asked first whether there is a
// window at all: the unit tests read the screens' files where there is none.)
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    now = load();
    applyComfort();
    for (const hear of hearers) hear();
  });
}

const deviceAsksForLess = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether what moves should stay still, as things stand on this device now. */
export function lessMotionNow(): boolean {
  return lessMotion(now, deviceAsksForLess());
}

/**
 * Lay comfort over whatever theme the page is in. Called as the page starts,
 * whenever the theme changes and whenever comfort does. Its own names are
 * taken off first, so what is read is the theme's own values and nothing is
 * ever multiplied twice.
 */
export function applyComfort(): void {
  const root = document.documentElement;
  for (const name of COMFORT_NAMES) root.style.removeProperty(name);
  if (now.motion === "device") delete root.dataset.motion;
  else root.dataset.motion = now.motion;
  // Larger or more widely spaced letters need a few things to give way that a theme's own sizes never ask of them.
  if (now.text > 100 || now.room !== "theme") root.dataset.letters = "roomy";
  else delete root.dataset.letters;

  const drawn = getComputedStyle(root);
  const theme: Record<string, string> = {};
  for (const name of READ_FROM_THEME) theme[name] = drawn.getPropertyValue(name).trim();
  for (const [name, value] of Object.entries(comfortVars(now, theme))) root.style.setProperty(name, value);
}

// ---- finding your way ------------------------------------------------------------------

const APP_NAME = "Cerberus";

function heading(): HTMLElement | null {
  return document.querySelector<HTMLElement>("#root main h1, #root .frame-main h1, #root h1");
}

/**
 * The heading the keyboard is taken to: the page's own, or, where that is out
 * of sight, the first heading that is in sight. (One part of Settings on a
 * narrow screen is a page by itself, and the heading "Settings" stays behind
 * with the list of parts.)
 */
function inSight(h1: HTMLElement): HTMLElement {
  const seen = (el: HTMLElement): boolean => el.getClientRects().length > 0;
  if (seen(h1)) return h1;
  return [...document.querySelectorAll<HTMLElement>("#root main :is(h2, h3)")].find(seen) ?? h1;
}

/** Take the keyboard, and a screen reader with it, to an element that is not otherwise stopped at. */
function takeTo(el: HTMLElement): void {
  if (!el.hasAttribute("tabindex")) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

/** Something on the page itself (not the list of pages beside it) already has the keyboard: a box that asked for it as the page opened. */
function pageHasKeyboard(): boolean {
  const at = document.activeElement;
  return at instanceof HTMLElement && at !== document.body && at.closest("main, .frame-main, dialog") !== null;
}

/**
 * The window's name. Some pages name it for themselves ("A quiet night,
 * Cerberus"); the page's own heading is put in front of whatever they chose,
 * unless it is already what the name begins with. `theirs` is the name as the
 * pages last left it, `ours` as it was last set here.
 */
const named = { theirs: APP_NAME, ours: "" };

function nameWindow(h1: HTMLElement | null): void {
  if (document.title !== named.ours) named.theirs = document.title || APP_NAME;
  const name = h1?.textContent?.trim() ?? "";
  // Joined with a dot, which no page uses in the name it chooses: a page that later names the window is then never taken for this.
  const title = !name || named.theirs.startsWith(name) ? named.theirs : `${name} · ${named.theirs}`;
  named.ours = title;
  if (document.title !== title) document.title = title;
}

/** How long a page is waited for before it is taken to have no heading. Pages ask the server for what they show. */
const WAIT_MS = 4000;

/**
 * A page has just been shown. Name the window after its heading, and, when
 * `arrived` (the page was changed to, not loaded), take the keyboard to that
 * heading so a screen reader says where it now is. Answers a function that
 * calls it off.
 */
export function settleOnPage(arrived: boolean): () => void {
  const page: { move: boolean; head: HTMLElement | null } = { move: arrived, head: null };
  const stop = (): void => {
    page.move = false;
  };
  const look = (): boolean => {
    const h1 = heading();
    if (!h1) return false;
    nameWindow(h1);
    if (page.move && !pageHasKeyboard()) takeTo(inSight(h1));
    page.move = false;
    page.head = h1;
    return true;
  };
  // Whoever presses a key or the page while it loads has gone their own way.
  document.addEventListener("keydown", stop, true);
  document.addEventListener("pointerdown", stop, true);

  const root = document.getElementById("root") ?? document.body;
  const words: MutationObserverInit = { childList: true, characterData: true, subtree: true };
  const watcher = new MutationObserver(() => {
    if (page.head) {
      // The heading changed its words, or was drawn again.
      nameWindow(page.head.isConnected ? page.head : heading());
      return;
    }
    if (look() && page.head) {
      watcher.disconnect();
      watcher.observe(page.head, words);
    }
  });
  nameWindow(null);
  if (look() && page.head) watcher.observe(page.head, words);
  else watcher.observe(root, { childList: true, subtree: true });
  const giveUp = window.setTimeout(() => {
    if (!page.head) watcher.disconnect();
  }, WAIT_MS);
  // A page that names the window for itself does so when it has loaded: the heading goes in front again.
  const titles = new MutationObserver(() => {
    if (document.title !== named.ours) nameWindow(page.head?.isConnected ? page.head : heading());
  });
  const title = document.querySelector("title");
  if (title) titles.observe(title, { childList: true, characterData: true, subtree: true });

  return () => {
    window.clearTimeout(giveUp);
    watcher.disconnect();
    titles.disconnect();
    document.removeEventListener("keydown", stop, true);
    document.removeEventListener("pointerdown", stop, true);
  };
}

/** The window's name as the pages themselves left it, which is what it is with this switched off. */
export function plainTitle(): void {
  if (named.ours && document.title === named.ours) document.title = named.theirs;
  named.ours = "";
}

/** Past the list of pages, to the page itself: its heading, or the page when it has none. */
export function skipToPage(): void {
  const h1 = heading();
  const to = h1 ? inSight(h1) : document.querySelector<HTMLElement>("#root main");
  if (!to) return;
  takeTo(to);
  to.scrollIntoView({ block: "start" });
}

/** One section of Settings, or one row of it, was opened from a list: take the keyboard to its heading. */
export function takeToPart(part: HTMLElement): void {
  if (!now.way) return;
  const head = part.querySelector<HTMLElement>("h1, h2, h3, h4");
  if (head) takeTo(head);
}
