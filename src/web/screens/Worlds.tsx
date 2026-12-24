// The first screen: your worlds, and on a fresh install, connecting an AI.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { WorldSummary } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { go, href, PageError, TopBar, useApp } from "../App.tsx";
import { ConnectionForm, PRESETS, type ConnectionPreset } from "../forms.tsx";
import { ago } from "../lib.ts";
import { Button, Field, Icon, Loading, Modal, Notice } from "../ui.tsx";

export function Worlds() {
  const { app, setApp } = useApp();
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<ConnectionPreset | null>(null);
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);

  async function restore(file: File | undefined): Promise<void> {
    if (!file) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const world = await api.restoreWorld(file);
      go(href.world(world.id));
    } catch (err) {
      setRestoreError(messageOf(err));
    } finally {
      setRestoring(false);
      if (filePicker.current) filePicker.current.value = "";
    }
  }

  const load = useCallback(async () => {
    try {
      setWorlds((await api.worlds()).worlds);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <>
        <TopBar />
        <PageError message={error} onRetry={() => void load()} />
      </>
    );
  }

  const last = app.lastPlayed;
  const lastWorld = last ? worlds?.find((w) => w.id === last.worldId) : undefined;

  return (
    <>
      <TopBar />
      <main className="page">
        {app.connections.length === 0 && (
          <section className="setup" aria-labelledby="setup-title">
            <h2 id="setup-title">First, connect an AI to write the story</h2>
            <p>
              Cerberus doesn't come with an AI of its own. Choose how it should reach one. You can add more later and
              change your mind at any time in Settings.
            </p>
            <div className="choice-grid">
              {PRESETS.map((c) => (
                <button key={c.id} type="button" className="choice" onClick={() => setConnecting(c.preset)}>
                  <strong>{c.title}</strong>
                  <span>{c.blurb}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {last && lastWorld && (
          <div className="resume">
            <div className="resume-text">
              <span className="muted">Pick up where you left off</span>
              <strong>{lastWorld.name}</strong>
            </div>
            <Button look="primary" icon="play" onClick={() => go(href.story(last.worldId, last.storyId))}>
              Continue
            </Button>
          </div>
        )}

        <div className="page-head">
          <div>
            <h1>Your worlds</h1>
            <p>Each world is saved as one file on this PC. Stories set in the same world share its people and places.</p>
          </div>
          <div className="row">
            <input
              ref={filePicker}
              type="file"
              className="sr-only"
              aria-label="Choose a world backup file"
              tabIndex={-1}
              onChange={(e) => void restore(e.target.files?.[0])}
            />
            <Button icon="undo" disabled={restoring} onClick={() => filePicker.current?.click()}>
              {restoring ? "Restoring…" : "Restore a backup"}
            </Button>
          </div>
        </div>
        {restoreError && <Notice onDismiss={() => setRestoreError(null)}>{restoreError}</Notice>}

        {!worlds ? (
          <Loading what="your worlds" />
        ) : (
          <div className="world-grid">
            {worlds.map((w) => (
              <a key={w.id} className="world-card" href={href.world(w.id)}>
                <h2>{w.name}</h2>
                <p>{w.premise || "No description yet."}</p>
                <span className="world-meta">
                  {w.storyCount === 0 ? "No stories yet" : w.storyCount === 1 ? "1 story" : `${w.storyCount} stories`}
                  {" · "}
                  {w.peopleCount === 1 ? "1 person" : `${w.peopleCount} people`}
                  {w.lastPlayedAt && ` · played ${ago(w.lastPlayedAt)}`}
                </span>
              </a>
            ))}
            <button type="button" className="world-card world-card-new" onClick={() => setCreating(true)}>
              <Icon name="plus" size={22} />
              New world
            </button>
          </div>
        )}
      </main>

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
      {creating && <NewWorld onClose={() => setCreating(false)} />}
    </>
  );
}

function NewWorld({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [premise, setPremise] = useState("");
  const [style, setStyle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(input: Parameters<typeof api.createWorld>[0]): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const world = await api.createWorld(input);
      go(href.world(world.id));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function submit(e: FormEvent): void {
    e.preventDefault();
    void create({ name, premise, style });
  }

  return (
    <Modal
      title="A new world"
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => void create({ starter: true })} disabled={busy} style={{ marginRight: "auto" }}>
            Use the starter world instead
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="world-form" disabled={busy || !name.trim()}>
            Create
          </Button>
        </>
      }
    >
      <form id="world-form" className="form" onSubmit={submit}>
        <Field label="Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
        </Field>
        <Field label="What is this world" hint="The place, the time, the tone, what is and isn't possible. The narrator reads this before every reply.">
          <textarea value={premise} onChange={(e) => setPremise(e.target.value)} rows={5} />
        </Field>
        <Field label="How it should be written" hint="Optional. For example: close and plain, or lush and slow.">
          <textarea value={style} onChange={(e) => setStyle(e.target.value)} rows={3} />
        </Field>
        <p className="fine">
          The starter world is Tallow Row: one street, five people and a first story, ready to play. Good for trying
          things out.
        </p>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
