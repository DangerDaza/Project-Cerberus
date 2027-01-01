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
import { PhoneLink } from "./screens/PhoneLink.tsx";
import { notePlace } from "./guide/from.ts";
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

/** The pages of a world. */
export const WORLD_SECTIONS = ["stories", "people", "places", "web", "things", "revenge", "days", "happened", "plots", "talk", "material", "rulebook", "lore", "sibyl", "start", "about", "memory"] as const;
export type WorldSection = (typeof WORLD_SECTIONS)[number];

/** Everything a story has besides its words. */
export const STORY_SECTIONS = ["who", "now", "hour", "reply", "memory", "quests", "heard", "heads", "changes", "word", "mystery", "find", "time", "extensions", "settings", "fight", "dungeon"] as const;
export type StorySection = (typeof STORY_SECTIONS)[number];

/** The steps of the first launch, in order. */
export const WELCOME_STEPS = ["ai", "look", "world"] as const;
export type WelcomeStep = (typeof WELCOME_STEPS)[number];

export type Route =
  /** The front page: what the app opens on, before any address is asked for. */
  | { screen: "intro" }
  | { screen: "worlds" }
  | { screen: "settings" }
  /** The phone link: the switch and the code to scan. */
  | { screen: "phone" }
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

function parseRoute(hash: string): Route {
  // Nothing asked for is the front page. "#/" is the list of worlds, as it always was.
  if (hash === "" || hash === "#") return { screen: "intro" };
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "front") return { screen: "intro" };
  if (parts[0] === "settings") return { screen: "settings" };
  if (parts[0] === "phone") return { screen: "phone" };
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

export const href = {
  /** The front page. */
  intro: (): string => "#/front",
  worlds: (): string => "#/",
  world: (worldId: string, section: WorldSection = "stories"): string => (section === "stories" ? world(worldId) : `${world(worldId)}/${section}`),
  /** The list of a world's pages, for a screen too narrow to show it beside one of them. */
  worldPages: (worldId: string): string => `${world(worldId)}/pages`,
  memory: (worldId: string): string => `${world(worldId)}/memory`,
  /**
   * A world's lorebooks, at one of its books, at one of that book's entries.
   * The book and the entry are read by the page itself (lore/LorePage.tsx):
   * to the rest of the app it is one page, so going from one entry to the
   * next does not send the red across the screen.
   */
  lore: (worldId: string, bookId?: number, entryId?: number): string =>
    `${world(worldId)}/lore${bookId ? `/${bookId}${entryId ? `/${entryId}` : ""}` : ""}`,
  story: (worldId: string, storyId: number, section?: StorySection): string => `${world(worldId)}/story/${storyId}${section ? `/${section}` : ""}`,
  /** Everything a story has besides its words, starting from the list of it. */
  storyElse: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/else`,
  heard: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/heard`,
  quests: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/quests`,
  changes: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/changes`,
  now: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/now`,
  /** Settings, or one part of it by the id it has in screens/settingsOrder.ts: "voices", "presets". */
  settings: (part = ""): string => (part ? `#/settings/${part}` : "#/settings"),
  /** The phone link: one switch, and the address as a code for a phone's camera. */
  phone: (): string => "#/phone",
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
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const [wipe, setWipe] = useState<Wipe>(null);
  const shown = useRef(route);
  const phase = useRef<Wipe>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const show = (): void => {
      const next = parseRoute(window.location.hash);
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
      if (phase.current === null && sameRoute(parseRoute(window.location.hash), shown.current)) return;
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
    const note = (): void => notePlace(window.location.hash);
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

/**
 * Where "Settings" leads from the page being shown. Inside a story it is one
 * of the story's own pages, so that the way back to the story stays in reach.
 * One part of Settings is that address, a slash and the part's id; the page
 * is the same page whichever part is named, so no red crosses the screen
 * between two parts.
 */
const SettingsContext = createContext<string>(href.settings());

export function useSettingsHref(): string {
  return useContext(SettingsContext);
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
  words,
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
  words: IndexWord[][];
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
        <nav className="frame-index" aria-label={name}>
          {words.map((group, i) => (
            <div key={i} className="frame-words">
              {group.map((w) => (
                <a
                  key={w.to}
                  href={w.to}
                  aria-current={w.current ? "page" : undefined}
                  download={w.download}
                  title={w.title}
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
export function rootWords(at: "worlds" | "settings" | "rulebook" | "guide" | "phone" | null, phoneOn = false): IndexWord[][] {
  return [
    [
      { to: href.worlds(), word: "Worlds", current: at === "worlds" },
      { to: href.rulebook(), word: "Rule book", current: at === "rulebook" },
      { to: href.guide(), word: "Guide", current: at === "guide" },
      { to: href.phone(), word: "Phone link", current: at === "phone", ...(phoneOn ? { note: "on" } : {}) },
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
      setApp(await api.state());
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void refreshApp();
  }, [refreshApp]);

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
      {route.screen === "phone" && (
        <Frame name="Cerberus" words={rootWords("phone", phoneOn)}>
          <PhoneLink />
        </Frame>
      )}
      {route.screen === "guide" && <Guide chapter={route.chapter} />}
      {route.screen === "settings" && (
        <Frame name="Cerberus" words={rootWords("settings", phoneOn)} split>
          <Settings />
        </Frame>
      )}
      {route.screen === "rulebook" && (
        <Frame name="Cerberus" words={rootWords("rulebook", phoneOn)}>
          <RulebookPage at={route.at} />
        </Frame>
      )}
      {route.screen === "world" && <World key={route.worldId} worldId={route.worldId} section={route.section} atIndex={route.index} />}
      {route.screen === "play" && (
        <SettingsContext.Provider value={href.story(route.worldId, route.storyId, "settings")}>
          <Play
            key={`${route.worldId}:${route.storyId}`}
            worldId={route.worldId}
            storyId={route.storyId}
            section={route.section}
            atIndex={route.index}
          />
        </SettingsContext.Provider>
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
