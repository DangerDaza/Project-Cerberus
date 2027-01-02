// Which screen to show, the few things all of them need to know (which AIs
// are connected, who narrates), and the one page every screen but the story
// is laid out on: an index of words, and one thing beside it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { DoorInfo } from "../shared/remote.ts";
import type { AppState } from "../shared/types.ts";
import { api, messageOf, setAway, SIGN_IN_EVENT } from "./api.ts";
import { Play } from "./play/Play.tsx";
import { RulebookPage } from "./rulebook/RulebookPage.tsx";
import { Opening, opensAtTheGate } from "./opening/Opening.tsx";
import { Intro } from "./screens/Intro.tsx";
import { Login } from "./screens/Login.tsx";
import { notePlace, storyBefore } from "./guide/from.ts";
import { noteStory } from "./play/left.ts";
import { Guide } from "./guide/Guide.tsx";
import { Settings } from "./screens/Settings.tsx";
import { openWorldSpells } from "./rulebook/ownSpells.ts";
import { Welcome } from "./screens/Welcome.tsx";
import { World } from "./screens/World.tsx";
import { Worlds } from "./screens/Worlds.tsx";
import { themeOf } from "../shared/theme-list.ts";
import { applyTheme } from "./theme.ts";
import { lessMotionNow, plainTitle, settleOnPage, skipToPage, useComfort } from "./comfort.ts";
import { FullWord } from "./full.tsx";
import { goTo, leaveSafely, useLeaveQuestion } from "./leaving.tsx";
import { Button, Loading, Modal, Notice } from "./ui.tsx";
import { WIPE_COVER_MS, WIPE_REVEAL_MS, wipeSlab } from "./wipe.ts";

// ---- which screen -------------------------------------------------------------

/** The pages of a world. All but its stories are the Atlas and its chapters (atlas/chapters.ts). */
export const WORLD_SECTIONS = ["stories", "atlas", "people", "places", "maps", "web", "tags", "revenge", "days", "happened", "plots", "talk", "chance", "rulebook", "lore", "sibyl", "start", "about", "memory"] as const;
export type WorldSection = (typeof WORLD_SECTIONS)[number];

/** Pages of the world that open inside a story too, with the story still there behind them. Its Memory there is the story's own. */
const WORLD_IN_STORY = WORLD_SECTIONS.filter((s): s is Exclude<WorldSection, "stories" | "memory"> => s !== "stories" && s !== "memory");
type WorldInStory = (typeof WORLD_IN_STORY)[number];

/** Everything a story has besides its words. "reply", "time" and "log" are the three leaves of the prompt inspector. */
export const STORY_SECTIONS = ["who", "now", "reply", "time", "log", "memory", "changes", "mystery", "find", "extensions", "fight", "dungeon", ...WORLD_IN_STORY] as const;
export type StorySection = (typeof STORY_SECTIONS)[number];

/** The page of the world a story's page is, or null when it is the story's own. */
export const worldPageOf = (section: StorySection | null): WorldInStory | null => WORLD_IN_STORY.find((s) => s === section) ?? null;

/** The steps of the first launch, in order. */
export const WELCOME_STEPS = ["ai", "look", "world"] as const;
export type WelcomeStep = (typeof WELCOME_STEPS)[number];

export type Route =
  /** The front page: what the app opens on, before any address is asked for. */
  | { screen: "intro" }
  | { screen: "worlds" }
  | { screen: "settings" }
  /** The first launch. Only shown on a PC that has never had a world; anywhere else it is the Worlds page. */
  | { screen: "welcome"; step: WelcomeStep }
  /** The guide to what Cerberus does. `chapter` empty is its list of chapters. */
  | { screen: "guide"; chapter: string }
  /** The rule book, to read. `at` is where in it: nothing for the front, "section/<id>" or "entry/<id>". */
  | { screen: "rulebook"; at: string }
  /** `index` is the list of a world's pages alone, which a narrow screen shows as a page of its own. */
  | { screen: "world"; worldId: string; section: WorldSection; index: boolean }
  /** `section` null is the story itself. */
  | { screen: "play"; worldId: string; storyId: number; section: StorySection | null; index: boolean };

/**
 * Pages the Atlas had, and where what they held is now. What was about one character is on that
 * character's own page, and "you" in an address is whoever is played (people/tabs.ts).
 */
const GONE_TO = {
  things: "people",
  material: "chance",
  hour: "days",
  quests: "people/you/quests",
  heard: "people/you/told",
  word: "people/you/reputation",
} as const;

/**
 * Where an address that has moved leads now. Settings was once a page inside
 * every story as well, and the two heads were another; both are in the one
 * Settings. The phone link was a page of its own beside Settings, and is one
 * of its sections. Nothing for an address that is where it was.
 */
function movedTo(hash: string): string | null {
  if (/^#\/phone\/?$/.test(hash)) return href.phone();
  const gone = /^(#\/world\/[^/]+)(\/story\/\d+)?\/(things|material|hour|quests|heard|word)\/?$/.exec(hash);
  if (gone) {
    const [, world, story = "", page] = gone;
    return `${world}${story}/${GONE_TO[page as keyof typeof GONE_TO]}`;
  }
  const old = /^#\/world\/([^/]+)\/story\/(\d+)\/(settings|heads)(\/[a-z-]+)?\/?$/.exec(hash);
  if (!old) return null;
  const [, worldId, storyId, page, part] = old;
  const world = decodeURIComponent(worldId!);
  noteStory(world, Number(storyId));
  notePlace(href.story(world, Number(storyId)));
  api.settingsOf(world);
  return page === "heads" ? href.settings("heads") : href.settings((part ?? "").slice(1));
}

/** The address as it is now, put right first if it has moved. */
function addressNow(): string {
  const to = movedTo(window.location.hash);
  if (to) window.history.replaceState(window.history.state, "", to);
  return window.location.hash;
}

function parseRoute(hash: string): Route {
  // Nothing asked for is the front page. "#/" is the list of worlds, as it always was.
  if (hash === "" || hash === "#") return { screen: "intro" };
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "front") return { screen: "intro" };
  if (parts[0] === "settings") return { screen: "settings" };
  if (parts[0] === "rulebook") return { screen: "rulebook", at: parts.slice(1).join("/") };
  if (parts[0] === "welcome") return { screen: "welcome", step: WELCOME_STEPS.find((x) => x === parts[1]) ?? "ai" };
  if (parts[0] === "guide") return { screen: "guide", chapter: parts[1] ?? "" };
  if (parts[0] === "world" && parts[1]) {
    const worldId = parts[1];
    const storyId = Number(parts[3]);
    if (parts[2] === "story" && Number.isInteger(storyId) && storyId > 0) {
      const section = STORY_SECTIONS.find((s) => s === parts[4]) ?? null;
      const index = parts[4] === "else";
      return { screen: "play", worldId, storyId, section: index ? "who" : section, index };
    }
    const section = WORLD_SECTIONS.find((s) => s === parts[2]) ?? "stories";
    return { screen: "world", worldId, section, index: parts[2] === "pages" };
  }
  return { screen: "worlds" };
}

const world = (worldId: string): string => `#/world/${encodeURIComponent(worldId)}`;

/**
 * The story that is open, while one is. From inside it, the world's pages are
 * opened over the story: every link to one of them leads to the story's own
 * address for that page, and the way back is where it always is.
 */
let inside: { worldId: string; storyId: number } | null = null;

const worldPage = (worldId: string, section: WorldSection): string =>
  section === "stories" ? world(worldId) : `${inside?.worldId === worldId ? `${world(worldId)}/story/${inside.storyId}` : world(worldId)}/${section}`;

export const href = {
  /** The front page. */
  intro: (): string => "#/front",
  worlds: (): string => "#/",
  /** A page of a world: over the story while one of its stories is open, and the world's own otherwise. Its stories are always the world's own. */
  world: (worldId: string, section: WorldSection = "stories"): string => worldPage(worldId, section),
  /** One character's page, opened over the list of them, at one of its tabs. */
  person: (worldId: string, personId: number, tab = ""): string => `${worldPage(worldId, "people")}/${personId}${tab ? `/${tab}` : ""}`,
  /** The list of a world's pages, for a screen too narrow to show it beside one of them. */
  worldPages: (worldId: string): string => `${world(worldId)}/pages`,
  /**
   * A world's lorebooks, at one of its books, at one of that book's entries.
   * The book and the entry are read by the page itself (lore/LorePage.tsx):
   * to the rest of the app it is one page, so going from one entry to the
   * next does not send the red across the screen.
   */
  lore: (worldId: string, bookId?: number, entryId?: number): string =>
    `${worldPage(worldId, "lore")}${bookId ? `/${bookId}${entryId ? `/${entryId}` : ""}` : ""}`,
  story: (worldId: string, storyId: number, section?: StorySection): string => `${world(worldId)}/story/${storyId}${section ? `/${section}` : ""}`,
  /** Everything a story has besides its words, starting from the list of it. */
  storyElse: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/else`,
  /** The page of whoever is played in a story, at one of its tabs. */
  you: (worldId: string, storyId: number, tab = ""): string => `${world(worldId)}/story/${storyId}/people/you${tab ? `/${tab}` : ""}`,
  changes: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/changes`,
  now: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/now`,
  /** Settings, or one place in it by the id it has in screens/settingsOrder.ts: a section ("memory"), or one row of a section ("voices", "presets"). One address, from wherever it is opened. */
  settings: (part = ""): string => (part ? `#/settings/${part}` : "#/settings"),
  /** The phone link: the switch, and the address as a code for a phone's camera. A section of Settings. */
  phone: (): string => "#/settings/phone",
  /** A step of the first launch. */
  welcome: (step: WelcomeStep = "ai"): string => (step === "ai" ? "#/welcome" : `#/welcome/${step}`),
  /** The guide, or one chapter of it. */
  guide: (chapter = ""): string => (chapter ? `#/guide/${encodeURIComponent(chapter)}` : "#/guide"),
  /** The rule book, or one part of it: "section/<id>" or "entry/<id>". */
  rulebook: (at = ""): string => (at ? `#/rulebook/${at.split("/").map(encodeURIComponent).join("/")}` : "#/rulebook"),
};

export function go(to: string): void {
  goTo(to);
}

// ---- the red wipe between pages -------------------------------------------------

/** Where the red is: on its way across the old page, on its way off the new one, or nowhere. */
type Wipe = "cover" | "reveal" | null;

const sameRoute = (a: Route, b: Route): boolean => JSON.stringify(a) === JSON.stringify(b);

/** No red between pages: the device asks for less motion, or its owner has here (Settings, Comfort). */
const still = (): boolean => lessMotionNow();

/**
 * How long this half of the wipe takes, and the size and lie of the slab for
 * the screen as it is now: it crosses from the bottom left corner to the top
 * right one. The sums are in wipe.ts; the stylesheet does the moving.
 */
function wipeStyle(wipe: "cover" | "reveal"): CSSProperties {
  const page = document.documentElement;
  const slab = wipeSlab(page.clientWidth, page.clientHeight);
  return {
    animationDuration: `${wipe === "cover" ? WIPE_COVER_MS : WIPE_REVEAL_MS}ms`,
    "--wipe-turn": `${slab.turn}deg`,
    "--wipe-long": `${slab.long}px`,
    "--wipe-thick": `${slab.thick}px`,
    "--wipe-reach": `${slab.reach}px`,
  } as CSSProperties;
}

/**
 * The page to show, and the red that crosses the screen between one page and
 * the next. The address changes at once; the page shown follows it only when
 * the red has covered the old one, so the new page is never seen arriving.
 * Where the device asks for less motion, or comfort does, there is no red and
 * the page changes at once.
 */
function useRoute(): { route: Route; wipe: Wipe } {
  const [route, setRoute] = useState<Route>(() => parseRoute(addressNow()));
  const [wipe, setWipe] = useState<Wipe>(null);
  const shown = useRef(route);
  const phase = useRef<Wipe>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const show = (): void => {
      const next = parseRoute(addressNow());
      if (sameRoute(next, shown.current)) return;
      shown.current = next;
      setRoute(next);
    };
    const to = (next: Wipe): void => {
      phase.current = next;
      setWipe(next);
    };
    const onChange = (): void => {
      // Already crossing: the page shown when the red has covered is read from the address then.
      if (phase.current === "cover") return;
      if (phase.current === null && sameRoute(parseRoute(addressNow()), shown.current)) return;
      window.clearTimeout(timer.current);
      if (still()) {
        to(null);
        show();
        return;
      }
      to("cover");
      timer.current = window.setTimeout(() => {
        show();
        to("reveal");
        timer.current = window.setTimeout(() => to(null), WIPE_REVEAL_MS);
      }, WIPE_COVER_MS);
    };
    // The guide offers the way back to wherever it was opened from.
    const note = (): void => notePlace(addressNow());
    note();
    window.addEventListener("hashchange", note);
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("hashchange", note);
      window.removeEventListener("hashchange", onChange);
      window.clearTimeout(timer.current);
    };
  }, []);
  return { route, wipe };
}

// ---- what every screen knows ----------------------------------------------------

interface AppContextValue {
  app: AppState;
  setApp: (next: AppState) => void;
  refreshApp: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside <App>");
  return value;
}

// ---- the page ---------------------------------------------------------------------

export interface IndexWord {
  to: string;
  word: string;
  current?: boolean;
  /** A short remark under the word, for example that something there waits for an answer. */
  note?: string;
  /** The word saves a file instead of going somewhere. */
  download?: boolean;
  title?: string;
  /** It belongs under the word above it. */
  under?: boolean;
  /** The name of the group of words it is the first of, shown over it. */
  over?: string;
  /** It is the way back out of this list, to the one it was opened from. */
  back?: boolean;
  /** What a plain press does instead of going there. The address still works: in a new tab, or come to from elsewhere. */
  onPick?: () => void;
}

/**
 * The page every screen but the story is laid out on. Down the left, the
 * words for everywhere you can go from here. Beside them, the one thing you
 * picked. On a narrow screen the words are a page of their own.
 */
export function Frame({
  name,
  indexWord,
  words = [],
  index,
  indexAt,
  atIndex = false,
  near,
  left,
  back,
  wide = false,
  split = false,
  children,
}: {
  /** What the list of words is a list of: "Everything else", or a world's name. */
  name: string;
  /** The word a narrow screen shows for the list, when its name alone would not say "there is a list". */
  indexWord?: string;
  /** The words, in groups. A gap is left between one group and the next. */
  words?: IndexWord[][];
  /** What stands in the list's place, for a page that draws its own: Settings, whose list has a search and a world to pick. */
  index?: ReactNode;
  /** Where the list of words is a page of its own. Left out when the list is short enough to sit above every page. */
  indexAt?: string;
  /** Show the list of words alone, where the screen is too narrow for both. */
  atIndex?: boolean;
  /** The few words of the list that are wanted most. Where the list is a page of its own they stand above every page, with the way to the rest. */
  near?: IndexWord[];
  /** The story this page was come to from, where it is not one of that story's own pages. */
  left?: string;
  /** The way back to the story, when this is one of a story's pages. */
  back?: string;
  /**
   * The page needs the whole width of the screen, so the list of words is a
   * page of its own at every width, as it is on a narrow screen.
   */
  wide?: boolean;
  /** The page has a column of its own beside the list of words, so it is given more room. Settings is one. */
  split?: boolean;
  children: ReactNode;
}) {
  // Esc goes back to the story, unless it is busy closing something else.
  useEffect(() => {
    if (!back) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      const at = e.target instanceof HTMLElement ? e.target : null;
      if (at && (at.matches("input, textarea, select") || at.isContentEditable)) return;
      leaveSafely(() => go(back));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [back]);

  return (
    <div className="frame" data-at={atIndex ? "index" : "page"} data-index={indexAt ? "apart" : "above"} data-wide={wide && indexAt && !atIndex ? "" : undefined} data-split={split || undefined}>
      <div className="frame-top" data-bare={left || back || (indexAt && (atIndex || !near)) ? undefined : ""}>
        {left ? (
          <a href={left}>Back to the story</a>
        ) : (
          (indexAt || back) && (indexAt && !atIndex && !near ? <a href={indexAt}>{indexWord ?? name}</a> : <span className="frame-name">{indexAt && atIndex ? name : ""}</span>)
        )}
        <FullWord />
        {back && <a href={back}>The story</a>}
      </div>
      {near && indexAt && !atIndex && (
        <nav className="frame-near" aria-label="Go to">
          {near.map((w) => (
            <a key={w.to} href={w.to} aria-current={w.current ? "page" : undefined}>
              {w.word}
            </a>
          ))}
          <a href={indexAt}>{indexWord ?? name}</a>
        </nav>
      )}
      <div className="frame-in">
        {index ? (
          <div className="frame-index frame-own pressable">{index}</div>
        ) : (
          <nav className="frame-index" aria-label={name}>
            {words.map((group, i) => (
              <div key={i} className="frame-words" role={group[0]?.over ? "group" : undefined} aria-label={group[0]?.over}>
                {group[0]?.over && <p className="frame-over">{group[0].over}</p>}
                {group.map((w) => (
                  <a
                    key={w.to}
                    href={w.to}
                    aria-current={w.current ? "page" : undefined}
                    download={w.download}
                    title={w.title}
                    data-under={w.under || undefined}
                    data-way-back={w.back || undefined}
                    onClick={(e) => {
                      if (!w.onPick || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                      e.preventDefault();
                      w.onPick();
                    }}
                  >
                    {w.word}
                    {w.note && <small>{w.note}</small>}
                  </a>
                ))}
              </div>
            ))}
          </nav>
        )}
        <div className="frame-main pressable">{children}</div>
      </div>
      {back && (
        <a className="hint" href={back}>
          <span className="key">Esc</span>
          <span>back to the story</span>
        </a>
      )}
    </div>
  );
}

/**
 * The words down the left of the pages that belong to no world.
 * `phoneOn` puts "on" under that word, so an open door is never out of sight.
 */
export function rootWords(at: "worlds" | "settings" | "rulebook" | "guide" | null, phoneOn = false): IndexWord[][] {
  const worldId = api.settingsWorld();
  return [
    [
      { to: href.worlds(), word: "Worlds", current: at === "worlds" },
      // The Atlas of the world that is being played, or that Settings is showing.
      ...(worldId ? [{ to: href.world(worldId, "atlas"), word: "Atlas" }] : []),
      { to: href.rulebook(), word: "Rule book", current: at === "rulebook" },
      { to: href.guide(), word: "Guide", current: at === "guide" },
      { to: href.phone(), word: "Phone link", ...(phoneOn ? { note: "on" } : {}) },
      { to: href.settings(), word: "Settings", current: at === "settings" },
      { to: href.intro(), word: "Front page" },
    ],
  ];
}

/**
 * Go somewhere and change what the app knows, without the old page being
 * seen in its new state on the way out: the change is made once the red has
 * covered it. Where the address does not change, there is no red to wait for.
 */
export function leaveThen(to: string, then: () => void): void {
  const here = window.location.hash;
  if (here === to) {
    then();
    return;
  }
  go(to);
  window.setTimeout(then, still() ? 0 : WIPE_COVER_MS + 30);
}

/** The app, and over it, as a window of it opens, what it opens with. */
export function App() {
  const [opening, setOpening] = useState(opensAtTheGate);
  return (
    <>
      <Pages />
      {opening && <Opening onDone={() => setOpening(false)} />}
    </>
  );
}

function Pages() {
  const { route, wipe } = useRoute();
  const [app, setApp] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, setSpellsRead] = useState(0);
  // Each world has settings of its own, and the app knows one world's at a time: the one whose
  // pages are open, or the one picked in Settings.
  const at = route.screen === "world" || route.screen === "play" ? route.worldId : null;
  const [of, setOf] = useState(() => {
    if (at) api.settingsOf(at);
    return api.settingsWorld();
  });
  useEffect(() => api.onSettingsWorld(setOf), []);
  useEffect(() => {
    if (at) api.settingsOf(at);
  }, [at]);
  // Set while this device still has to sign in. Never set at the PC itself.
  const [signIn, setSignIn] = useState<DoorInfo | null>(null);

  const refreshApp = useCallback(async () => {
    try {
      // First: which door is this, and is this device signed in?
      const door = await api.door();
      setAway(door.door === "outside");
      if (!door.signedIn) {
        setSignIn(door);
        setApp(null);
        setError(null);
        return;
      }
      setSignIn(null);
      const asked = api.settingsWorld();
      const next = await api.state();
      // Another world was turned to while this was on its way: that one's answer is the one to show.
      if (api.settingsWorld() !== asked) return;
      // Nothing was picked yet, or the world that was is gone: the one played last, whose settings are asked for then.
      if (next.settingsOf === null && (next.settingsFirst || asked)) api.settingsOf(next.settingsFirst ?? "");
      if (next.settingsOf === null && next.settingsFirst) return;
      setApp(next);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void refreshApp();
  }, [refreshApp, of]);

  // Any request may be told "sign in first", for example when the PC signed this device out.
  useEffect(() => {
    const onSignIn = (): void => void refreshApp();
    window.addEventListener(SIGN_IN_EVENT, onSignIn);
    return () => window.removeEventListener(SIGN_IN_EVENT, onSignIn);
  }, [refreshApp]);

  // The page is drawn in whichever theme is chosen, from the moment the choice is known.
  const look = app?.look;
  useEffect(() => {
    if (look) applyTheme(themeOf(look));
  }, [look]);

  // Finding your way by keyboard or screen reader (Settings, Comfort; off until switched on):
  // the window is named after the page, and a page that was changed to has its heading taken to.
  const way = useComfort().way;
  const routeKey = JSON.stringify(route);
  const settled = useRef<string | null>(null);
  useEffect(() => {
    const arrived = settled.current !== null && settled.current !== routeKey;
    settled.current = routeKey;
    if (!way) {
      plainTitle();
      return;
    }
    return settleOnPage(arrived);
  }, [routeKey, way]);

  const value = useMemo(() => (app ? { app, setApp, refreshApp } : null), [app, refreshApp]);

  if (signIn) return <Login door={signIn} onSignedIn={() => void refreshApp()} />;

  if (!value) {
    return (
      <main className="page page-alone">
        {error ? (
          <Notice>
            <p>{error}</p>
            <p>
              <Button onClick={() => void refreshApp()}>Try again</Button>
            </p>
          </Notice>
        ) : (
          <Loading what="Cerberus" />
        )}
      </main>
    );
  }

  // What the world has of its own is asked for before any page of it opens, since the rules look a spell up by its name.
  openWorldSpells(route.screen === "world" || route.screen === "play" ? route.worldId : "", api.worldSpells, () => setSpellsRead((n) => n + 1));
  // The first launch stands where the front page and the list of worlds would be, on a PC that has never had one.
  const welcome = value.app.firstLaunch && (route.screen === "intro" || route.screen === "worlds" || route.screen === "welcome");
  const phoneOn = value.app.phoneLink;
  inside = route.screen === "play" ? { worldId: route.worldId, storyId: route.storyId } : null;
  // Settings that was opened from a story has the way back to it, as every other page of a story has.
  const story = route.screen === "settings" ? storyBefore() : null;

  return (
    <AppContext.Provider value={value}>
      {/* Always there, and out of sight until Tab reaches it. */}
      <button type="button" className="skip" onClick={skipToPage}>
        Skip to the page
      </button>
      {welcome && <Welcome step={route.screen === "welcome" ? route.step : "ai"} />}
      {!welcome && route.screen === "intro" && <Intro />}
      {!welcome && (route.screen === "worlds" || route.screen === "welcome") && (
        <Frame name="Cerberus" words={rootWords("worlds", phoneOn)}>
          <Worlds />
        </Frame>
      )}
      {route.screen === "guide" && <Guide chapter={route.chapter} />}
      {/* Never one world's settings under another's name: what is changed here goes to the world that was asked for. */}
      {route.screen === "settings" &&
        ((value.app.settingsOf ?? "") === of ? (
          // Settings has a list of its own where the app's words stand on other pages, so it draws its own frame.
          <Settings key={of} />
        ) : (
          <Frame name="Cerberus" words={rootWords("settings", phoneOn)} back={story ? href.story(story.worldId, story.storyId) : undefined}>
            {error ? (
              <PageError message={error} onRetry={() => void refreshApp()} />
            ) : (
              <main className="page">
                <Loading what="this world's settings" />
              </main>
            )}
          </Frame>
        ))}
      {route.screen === "rulebook" && (
        <Frame name="Cerberus" words={rootWords("rulebook", phoneOn)}>
          <RulebookPage at={route.at} />
        </Frame>
      )}
      {route.screen === "world" && <World key={route.worldId} worldId={route.worldId} section={route.section} atIndex={route.index} />}
      {route.screen === "play" && (
        <Play key={`${route.worldId}:${route.storyId}`} worldId={route.worldId} storyId={route.storyId} section={route.section} atIndex={route.index} />
      )}
      <LeaveQuestion />
      {wipe && (
        <div className="wipe" data-wipe={wipe} aria-hidden="true" style={wipeStyle(wipe)} />
      )}
    </AppContext.Provider>
  );
}

/** Asked before something typed and not saved is lost. Staying is the first word. */
function LeaveQuestion() {
  const asked = useLeaveQuestion();
  if (!asked) return null;
  return (
    <div className="pressable">
      <Modal
        title="Leave without saving?"
        onClose={asked.stay}
        footer={
          <>
            <Button onClick={asked.stay}>Keep writing</Button>
            <Button look="danger" onClick={asked.leave}>
              Throw it away
            </Button>
          </>
        }
      >
        <p>What you changed here is not saved. If you leave now, it is gone.</p>
      </Modal>
    </div>
  );
}

/** A page that could not be loaded, with a way back. */
export function PageError({
  message,
  onRetry,
  nearer,
}: {
  message: string;
  onRetry?: () => void;
  /** A way out that is closer than the list of worlds: a story that can't be shown leads to its world. */
  nearer?: { to: string; word: string };
}) {
  return (
    <main className="page">
      <Notice>
        <p>{message}</p>
        <p className="row">
          {onRetry && <Button onClick={onRetry}>Try again</Button>}
          {nearer && <a href={nearer.to}>{nearer.word}</a>}
          <a href={href.worlds()}>Back to all worlds</a>
        </p>
      </Notice>
    </main>
  );
}
