// Which screen to show, the few things all of them need to know (which AIs
// are connected, who narrates), and the one page every screen but the story
// is laid out on: an index of words, and one thing beside it.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { DoorInfo } from "../shared/remote.ts";
import type { AppState } from "../shared/types.ts";
import { api, messageOf, setAway, SIGN_IN_EVENT } from "./api.ts";
import { Play } from "./play/Play.tsx";
import { Login } from "./screens/Login.tsx";
import { Settings } from "./screens/Settings.tsx";
import { World } from "./screens/World.tsx";
import { Worlds } from "./screens/Worlds.tsx";
import { Button, Loading, Notice } from "./ui.tsx";

// ---- which screen -------------------------------------------------------------

/** The pages of a world. */
export const WORLD_SECTIONS = ["stories", "people", "places", "happened", "plots", "talk", "material", "about", "memory"] as const;
export type WorldSection = (typeof WORLD_SECTIONS)[number];

/** Everything a story has besides its words. */
export const STORY_SECTIONS = ["who", "reply", "memory", "quests", "heard", "heads", "changes", "settings"] as const;
export type StorySection = (typeof STORY_SECTIONS)[number];

export type Route =
  | { screen: "worlds" }
  | { screen: "settings" }
  /** `index` is the list of a world's pages alone, which a narrow screen shows as a page of its own. */
  | { screen: "world"; worldId: string; section: WorldSection; index: boolean }
  /** `section` null is the story itself. */
  | { screen: "play"; worldId: string; storyId: number; section: StorySection | null; index: boolean };

function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "settings") return { screen: "settings" };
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
  worlds: (): string => "#/",
  world: (worldId: string, section: WorldSection = "stories"): string => (section === "stories" ? world(worldId) : `${world(worldId)}/${section}`),
  /** The list of a world's pages, for a screen too narrow to show it beside one of them. */
  worldPages: (worldId: string): string => `${world(worldId)}/pages`,
  memory: (worldId: string): string => `${world(worldId)}/memory`,
  story: (worldId: string, storyId: number, section?: StorySection): string => `${world(worldId)}/story/${storyId}${section ? `/${section}` : ""}`,
  /** Everything a story has besides its words, starting from the list of it. */
  storyElse: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/else`,
  heard: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/heard`,
  quests: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/quests`,
  changes: (worldId: string, storyId: number): string => `${world(worldId)}/story/${storyId}/changes`,
  settings: (): string => "#/settings",
};

export function go(to: string): void {
  window.location.hash = to;
}

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onChange = (): void => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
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
  back,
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
  /** The way back to the story, when this is one of a story's pages. */
  back?: string;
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
      go(back);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [back]);

  return (
    <div className="frame" data-at={atIndex ? "index" : "page"} data-index={indexAt ? "apart" : "above"}>
      {(indexAt || back) && (
        <div className="frame-top">
          {indexAt && !atIndex ? <a href={indexAt}>{indexWord ?? name}</a> : <span className="frame-name">{indexAt ? name : ""}</span>}
          {back && <a href={back}>The story</a>}
        </div>
      )}
      <div className="frame-in">
        <nav className="frame-index" aria-label={name}>
          {words.map((group, i) => (
            <div key={i} className="frame-words">
              {group.map((w) => (
                <a key={w.to} href={w.to} aria-current={w.current ? "page" : undefined} download={w.download} title={w.title}>
                  {w.word}
                  {w.note && <small>{w.note}</small>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="frame-main">{children}</div>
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

/** The words down the left of the pages that belong to no world. */
function rootWords(at: "worlds" | "settings"): IndexWord[][] {
  return [
    [
      { to: href.worlds(), word: "Worlds", current: at === "worlds" },
      { to: href.settings(), word: "Settings", current: at === "settings" },
    ],
  ];
}

export function App() {
  const route = useRoute();
  const [app, setApp] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  return (
    <AppContext.Provider value={value}>
      {route.screen === "worlds" && (
        <Frame name="Cerberus" words={rootWords("worlds")}>
          <Worlds />
        </Frame>
      )}
      {route.screen === "settings" && (
        <Frame name="Cerberus" words={rootWords("settings")}>
          <Settings />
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
    </AppContext.Provider>
  );
}

/** A page that could not be loaded, with a way back. */
export function PageError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <main className="page">
      <Notice>
        <p>{message}</p>
        <p className="row">
          {onRetry && <Button onClick={onRetry}>Try again</Button>}
          <a href={href.worlds()}>Back to all worlds</a>
        </p>
      </Notice>
    </main>
  );
}
