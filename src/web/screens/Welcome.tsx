// The first launch: three short steps in place of an empty list of worlds.
// An AI to tell the story, a look, and a world to begin in.
//
// It is only ever shown on a PC that has never had a world (the server
// decides: see welcome.ts there). Every step can be left for later, any step
// can be gone to from any other, and "Skip all of this" goes straight
// to the list of worlds.

import { useRef, useState, type ReactNode } from "react";
import { THEMES, themeOf } from "../../shared/theme-list.ts";
import type { Theme } from "../../shared/themes.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf, thePc } from "../api.ts";
import { go, href, leaveThen, useApp, WELCOME_STEPS, type WelcomeStep } from "../App.tsx";
import { ConnectionForm, PRESETS, type ConnectionPreset } from "../forms.tsx";
import { StarterChoices } from "../starters.tsx";
import { applyTheme } from "../theme.ts";
import { Button, Notice } from "../ui.tsx";
import { Sample } from "./Look.tsx";
import { NewWorld } from "./Worlds.tsx";

const STEP_WORD: Record<WelcomeStep, string> = { ai: "An AI", look: "A look", world: "A world" };

export function Welcome({ step }: { step: WelcomeStep }) {
  const { setApp, refreshApp } = useApp();
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const at = WELCOME_STEPS.indexOf(step);
  const before = WELCOME_STEPS[at - 1];
  const after = WELCOME_STEPS[at + 1];

  async function skip(): Promise<void> {
    setSkipping(true);
    setError(null);
    try {
      const next = await api.skipWelcome();
      leaveThen(href.worlds(), () => setApp(next));
    } catch (err) {
      setError(messageOf(err));
      setSkipping(false);
    }
  }

  /** A world exists: the first launch is over. Its page opens, and the app is told once the old page is covered. */
  const made = (world: WorldDetail): void => leaveThen(href.world(world.id), () => void refreshApp());

  return (
    <main className="welcome" aria-labelledby="welcome-title">
      <header className="welcome-top">
        <span className="welcome-mark">Cerberus</span>
        <ol className="welcome-steps" aria-label="Three steps">
          {WELCOME_STEPS.map((s, i) => (
            <li key={s}>
              <a href={href.welcome(s)} aria-current={s === step ? "step" : undefined}>
                {i + 1}. {STEP_WORD[s]}
              </a>
            </li>
          ))}
        </ol>
      </header>

      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}

      {step === "ai" && <AiStep />}
      {step === "look" && <LookStep />}
      {step === "world" && <WorldStep onMade={made} />}

      <footer className="welcome-foot">
        <div className="row">
          {after && <NextWord step={step} to={after} />}
          {before && <Button onClick={() => go(href.welcome(before))}>Back</Button>}
        </div>
        <p className="fine">
          <a href={href.guide()}>What Cerberus does, in plain words</a>
          <span aria-hidden="true"> · </span>
          <button type="button" className="btn btn-quiet" disabled={skipping} onClick={() => void skip()}>
            Skip all of this
          </button>
        </p>
      </footer>
    </main>
  );
}

/** The word that goes on to the next step. With no AI connected yet it says so, and still goes on. */
function NextWord({ step, to }: { step: WelcomeStep; to: WelcomeStep }) {
  const { app } = useApp();
  const without = step === "ai" && app.connections.length === 0;
  return (
    <Button look={without ? "default" : "primary"} onClick={() => go(href.welcome(to))}>
      {without ? "Go on without one" : `Next: ${STEP_WORD[to].toLowerCase()}`}
    </Button>
  );
}

function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="page-head">
      <h1 id="welcome-title">{title}</h1>
      {children}
    </div>
  );
}

// ---- 1. an AI -------------------------------------------------------------------------

function AiStep() {
  const { app, setApp } = useApp();
  const [connecting, setConnecting] = useState<ConnectionPreset | null>(null);
  const connected = app.connections;

  return (
    <section className="welcome-step" aria-labelledby="welcome-title">
      <Head title="An AI to tell the story">
        <p>
          Cerberus is a place to play stories in worlds that go on moving while you are not looking. It has no AI of its own. It reaches one you
          choose, and that AI writes every reply.
        </p>
      </Head>

      {connected.length > 0 && (
        <Notice kind="ok">
          Connected: {connected.map((c) => c.name).join(", ")}. You can add another below, or go on.
        </Notice>
      )}

      <div className="choice-grid">
        {PRESETS.map((c) => (
          <button key={c.id} type="button" className="choice" onClick={() => setConnecting(c.preset)}>
            <strong>{c.title}</strong>
            <span>{c.blurb}</span>
          </button>
        ))}
      </div>

      <p className="fine">
        A key, if you give one, is kept on {thePc()} and nowhere else. More AIs can be added later, each job can be given its own, and all of it is
        changed in Settings.
        {connected.length === 0 && " Nothing can be written until one is connected, but everything else can be looked at."}
      </p>

      {connecting && (
        <ConnectionForm
          preset={connecting}
          onClose={() => setConnecting(null)}
          onSaved={(next) => {
            setApp(next);
            setConnecting(null);
          }}
        />
      )}
    </section>
  );
}

// ---- 2. a look ------------------------------------------------------------------------

function LookStep() {
  const { app, setApp } = useApp();
  const look = app.look;
  const [error, setError] = useState<string | null>(null);
  const lookNow = useRef(look);
  lookNow.current = look;

  const choose = (theme: Theme): void => {
    if (theme.id === look.chosen) return;
    setError(null);
    // The page changes now; the PC is told beside it.
    applyTheme(theme);
    api
      .chooseTheme(theme.id)
      .then(setApp)
      .catch((err: unknown) => {
        applyTheme(themeOf(lookNow.current));
        setError(messageOf(err));
      });
  };

  return (
    <section className="welcome-step" aria-labelledby="welcome-title">
      <Head title="A look">
        <p>
          {THEMES.length} themes come with Cerberus. Each has its own letters, sizes and ground, not only its own colours. Pick one and the page
          changes at once. In every one of them red is what Evil did to the story and blue is what Chaos did.
        </p>
      </Head>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <ul className="look-list welcome-looks" aria-label="Themes">
        {THEMES.map((t) => {
          const isOn = t.id === look.chosen;
          return (
            <li key={t.id} className="look-item" data-on={isOn || undefined}>
              <button type="button" className="look-pick" aria-pressed={isOn} aria-label={t.about ? `${t.name}. ${t.about}` : t.name} onClick={() => choose(t)}>
                <span className="look-name">
                  {t.name}
                  {isOn && <span className="badge">on now</span>}
                </span>
                {t.about && <span className="look-about">{t.about}</span>}
                <Sample theme={t} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="fine">The look can be changed at any time in Settings, under Appearance, where you can also make one of your own.</p>
    </section>
  );
}

// ---- 3. a world -----------------------------------------------------------------------

function WorldStep({ onMade }: { onMade: (world: WorldDetail) => void }) {
  const [own, setOwn] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);

  async function restore(file: File | undefined): Promise<void> {
    if (!file) return;
    setRestoring(true);
    setError(null);
    try {
      onMade(await api.restoreWorld(file));
    } catch (err) {
      setError(messageOf(err));
      setRestoring(false);
    } finally {
      if (filePicker.current) filePicker.current.value = "";
    }
  }

  return (
    <section className="welcome-step" aria-labelledby="welcome-title">
      <Head title="A world to begin in">
        <p>
          A world is one file on {thePc()}: its people, its places, and every story set in it. Three come with Cerberus, each with a first story
          ready to begin. Pick one, or start with an empty world and fill it yourself.
        </p>
      </Head>

      <StarterChoices onMade={onMade} />

      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      <div className="row">
        <Button onClick={() => setOwn(true)}>A world of my own</Button>
        <input
          ref={filePicker}
          type="file"
          className="sr-only"
          aria-label="Choose a world backup file"
          tabIndex={-1}
          onChange={(e) => void restore(e.target.files?.[0])}
        />
        <Button disabled={restoring} onClick={() => filePicker.current?.click()}>
          {restoring ? "Restoring…" : "Restore a backup"}
        </Button>
      </div>

      {own && <NewWorld plain onClose={() => setOwn(false)} onMade={onMade} />}
    </section>
  );
}
