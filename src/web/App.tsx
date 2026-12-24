// The frame every screen sits in: which screen to show, and the few things
// all of them need to know (which AIs are connected, who narrates).

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { DoorInfo } from "../shared/remote.ts";
import type { AppState } from "../shared/types.ts";
import { api, messageOf, setAway, SIGN_IN_EVENT } from "./api.ts";
import { Play } from "./play/Play.tsx";
import { Changes } from "./screens/Changes.tsx";
import { Heard } from "./screens/Heard.tsx";
import { Login } from "./screens/Login.tsx";
import { Quests } from "./screens/Quests.tsx";
import { Memory } from "./screens/Memory.tsx";
import { Settings } from "./screens/Settings.tsx";
import { World } from "./screens/World.tsx";
import { Worlds } from "./screens/Worlds.tsx";
import { Button, IconButton, Loading, Notice } from "./ui.tsx";

// ---- which screen -------------------------------------------------------------

export type Route =
  | { screen: "worlds" }
  | { screen: "world"; worldId: string }
  | { screen: "memory"; worldId: string }
  | { screen: "play"; worldId: string; storyId: number }
  | { screen: "heard"; worldId: string; storyId: number }
  | { screen: "quests"; worldId: string; storyId: number }
  | { screen: "changes"; worldId: string; storyId: number }
  | { screen: "settings" };

function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "settings") return { screen: "settings" };
  if (parts[0] === "world" && parts[1]) {
    const storyId = Number(parts[3]);
    if (parts[2] === "story" && Number.isInteger(storyId) && storyId > 0) {
      const screen = parts[4] === "heard" || parts[4] === "quests" || parts[4] === "changes" ? parts[4] : "play";
      return { screen, worldId: parts[1], storyId };
    }
    if (parts[2] === "memory") return { screen: "memory", worldId: parts[1] };
    return { screen: "world", worldId: parts[1] };
  }
  return { screen: "worlds" };
}

export const href = {
  worlds: (): string => "#/",
  world: (worldId: string): string => `#/world/${encodeURIComponent(worldId)}`,
  story: (worldId: string, storyId: number): string => `#/world/${encodeURIComponent(worldId)}/story/${storyId}`,
  heard: (worldId: string, storyId: number): string => `#/world/${encodeURIComponent(worldId)}/story/${storyId}/heard`,
  quests: (worldId: string, storyId: number): string => `#/world/${encodeURIComponent(worldId)}/story/${storyId}/quests`,
  changes: (worldId: string, storyId: number): string => `#/world/${encodeURIComponent(worldId)}/story/${storyId}/changes`,
  memory: (worldId: string): string => `#/world/${encodeURIComponent(worldId)}/memory`,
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

// ---- the frame ------------------------------------------------------------------

export function Brand() {
  return (
    <a className="brand" href={href.worlds()} aria-label="Cerberus, all worlds">
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span>Cerberus</span>
    </a>
  );
}

/** The bar across the top of the ordinary pages. The play screen draws its own. */
export function TopBar({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar">
      <Brand />
      <nav className="crumbs grow" aria-label="Where you are">
        {children}
      </nav>
      <IconButton icon="settings" label="Settings" onClick={() => go(href.settings())} />
    </header>
  );
}

export function Crumb({ to, children }: { to?: string; children: ReactNode }) {
  return (
    <>
      <span className="crumb-sep" aria-hidden="true">
        /
      </span>
      {to ? <a href={to}>{children}</a> : <strong>{children}</strong>}
    </>
  );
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
      <>
        <header className="topbar">
          <Brand />
        </header>
        <main className="page">
          {error ? (
            <Notice>
              <p>{error}</p>
              <p style={{ marginTop: "0.6rem" }}>
                <Button small icon="again" onClick={() => void refreshApp()}>
                  Try again
                </Button>
              </p>
            </Notice>
          ) : (
            <Loading what="Cerberus" />
          )}
        </main>
      </>
    );
  }

  return (
    <AppContext.Provider value={value}>
      {route.screen === "worlds" && <Worlds />}
      {route.screen === "world" && <World key={route.worldId} worldId={route.worldId} />}
      {route.screen === "memory" && <Memory key={route.worldId} worldId={route.worldId} />}
      {route.screen === "play" && (
        <Play key={`${route.worldId}:${route.storyId}`} worldId={route.worldId} storyId={route.storyId} />
      )}
      {route.screen === "heard" && <Heard key={`${route.worldId}:${route.storyId}`} worldId={route.worldId} storyId={route.storyId} />}
      {route.screen === "quests" && <Quests key={`${route.worldId}:${route.storyId}`} worldId={route.worldId} storyId={route.storyId} />}
      {route.screen === "changes" && <Changes key={`${route.worldId}:${route.storyId}`} worldId={route.worldId} storyId={route.storyId} />}
      {route.screen === "settings" && <Settings />}
    </AppContext.Provider>
  );
}

/** A page that could not be loaded, with a way back. */
export function PageError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <main className="page">
      <Notice>
        <p>{message}</p>
        <p className="row" style={{ marginTop: "0.6rem" }}>
          {onRetry && (
            <Button small icon="again" onClick={onRetry}>
              Try again
            </Button>
          )}
          <a href={href.worlds()}>Back to all worlds</a>
        </p>
      </Notice>
    </main>
  );
}
