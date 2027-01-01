// The first screen: your worlds, and on a fresh install, connecting an AI.

import type { RulebookMode } from "../../shared/rulebook-play.ts";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { DeletedWorld, UnreadableWorld, WorldDetail, WorldSummary } from "../../shared/types.ts";
import { api, messageOf, thePc } from "../api.ts";
import { ConfirmDelete, DeletedList } from "../deleting.tsx";
import { go, href, PageError, useApp } from "../App.tsx";
import { ConnectionForm, PRESETS, type ConnectionPreset } from "../forms.tsx";
import { ago } from "../lib.ts";
import { StarterChoices } from "../starters.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

export function Worlds() {
  const { app, setApp } = useApp();
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  // Worlds an earlier Cerberus kept that could not be copied over.
  const [notBrought, setNotBrought] = useState<string[]>([]);
  const [unreadable, setUnreadable] = useState<UnreadableWorld[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<ConnectionPreset | null>(null);
  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  // Worlds that were deleted and still wait to be put back, or to be deleted for good.
  const [deleted, setDeleted] = useState<DeletedWorld[]>([]);
  const [forGood, setForGood] = useState<{ id: string; name: string } | null>(null);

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
      const all = await api.worlds();
      setWorlds(all.worlds);
      setNotBrought(all.notBrought);
      setUnreadable(all.unreadable);
      setError(null);
      // The list above is the page. If this one can't be read, the page is still whole.
      setDeleted(await api.deletedWorlds().then((d) => d.worlds, () => []));
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <PageError message={error} onRetry={() => void load()} />;

  const last = app.lastPlayed;
  const lastWorld = last ? worlds?.find((w) => w.id === last.worldId) : undefined;

  return (
    <>
      <main className="page">
        <div className="page-head">
          <h1>Worlds</h1>
          <p>Each world is saved as one file on {thePc()}. Stories set in the same world share its people and places.</p>
        </div>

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
          <p className="resume">
            <span className="muted">You left off in {lastWorld.name}.</span>
            <Button look="primary" onClick={() => go(href.story(last.worldId, last.storyId))}>
              Continue
            </Button>
          </p>
        )}

        {notBrought.length > 0 && (
          <Notice>
            {notBrought.length === 1 ? "A world" : `${notBrought.length} worlds`} from an earlier Cerberus could not be copied over ({notBrought.join(", ")}). The old{" "}
            {notBrought.length === 1 ? "file is" : "files are"} untouched, and an earlier version still opens {notBrought.length === 1 ? "it" : "them"}. The reason is in the log.
          </Notice>
        )}

        {unreadable.map((w) => (
          <Notice key={w.id}>
            {w.name} could not be opened. Its files are still on {thePc()}, as they were: don't delete them, they may hold your newest play.{" "}
            {w.backedUpAt ? (
              <>
                The last backup was made {ago(w.backedUpAt)}. <a href={href.settings("backups")}>Bring it back from Backups</a>.
              </>
            ) : (
              "There is no backup of it that Cerberus made."
            )}
          </Notice>
        ))}

        {restoreError && <Notice onDismiss={() => setRestoreError(null)}>{restoreError}</Notice>}

        {!worlds ? (
          <Loading what="your worlds" />
        ) : (
          <>
            {worlds.length > 0 && (
              <div className="world-grid">
                {worlds.map((w) => (
                  <a key={w.id} className="world-card" href={href.world(w.id)}>
                    <h2>{w.name}</h2>
                    <p>{w.premise || "No description yet."}</p>
                    <span className="world-meta">
                      {w.storyCount === 0 ? "No stories yet" : w.storyCount === 1 ? "1 story" : `${w.storyCount} stories`},{" "}
                      {w.peopleCount === 1 ? "1 person" : `${w.peopleCount} people`}
                      {w.lastPlayedAt && `, played ${ago(w.lastPlayedAt)}`}.
                      {w.restoredAt && ` Restored from a backup ${ago(w.restoredAt)}.`}
                    </span>
                  </a>
                ))}
              </div>
            )}
            <div className="row">
              <Button look={worlds.length === 0 ? "primary" : "default"} onClick={() => setCreating(true)}>
                New world
              </Button>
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
            <DeletedList
              title="Deleted worlds"
              things={deleted}
              onPutBack={async (id) => {
                await api.restoreDeletedWorld(id);
                await load();
              }}
              more={(w) => (
                <Button onClick={() => setForGood(w)} aria-label={`Delete ${w.name} for good`}>
                  Delete for good
                </Button>
              )}
            />
          </>
        )}
      </main>

      {forGood && (
        <ConfirmDelete
          title={`Delete ${forGood.name} for good?`}
          word="Delete it for good"
          onKeep={() => setForGood(null)}
          onDelete={async () => {
            setDeleted((await api.deleteWorldForGood(forGood.id)).worlds);
            setForGood(null);
          }}
        >
          <p>
            <b>This can't be taken back.</b> The world's file is removed from {thePc()}, with every story, person and note in it, and so are the backups Cerberus made of it by itself. A backup you saved yourself stays.
          </p>
          <p>If you may want it again one day, keep it: put it back, save a backup of it, and delete it then.</p>
        </ConfirmDelete>
      )}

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

/**
 * A new world: an empty one to fill in, or one of the worlds Cerberus comes
 * with. `plain` leaves the ready-made ones out, for a page that already
 * offers them. `onMade` is told of the world; left out, its page is opened.
 */
export function NewWorld({ onClose, onMade, plain }: { onClose: () => void; onMade?: (world: WorldDetail) => void; plain?: boolean }) {
  const [name, setName] = useState("");
  const [premise, setPremise] = useState("");
  const [style, setStyle] = useState("");
  const [mode, setMode] = useState<RulebookMode>("off");
  const [ready, setReady] = useState(false);
  const { app } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The world it is set like to begin with: the one Settings is showing, which is the one played last.
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [like, setLike] = useState(app.settingsOf ?? "");
  useEffect(() => {
    void api.worlds().then((w) => setWorlds(w.worlds), () => undefined);
  }, []);
  const made = onMade ?? ((world: WorldDetail): void => go(href.world(world.id)));

  async function create(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const world = await api.createWorld({ name, premise, style, ...(like ? { settingsFrom: like } : {}) });
      // The world is made either way. Should this not go through, its Rule book page has the same choice.
      if (mode !== "off") await api.setWorldRulebook(world.id, { mode }).catch(() => {});
      made(world);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function submit(e: FormEvent): void {
    e.preventDefault();
    void create();
  }

  if (ready) {
    return (
      <Modal
        title="A ready-made world"
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button onClick={() => setReady(false)}>Write my own instead</Button>
          </>
        }
      >
        <p className="muted">Each comes with its people, its places and a first story ready to play. Pick one to see what it asks.</p>
        <StarterChoices onMade={made} />
      </Modal>
    );
  }

  return (
    <Modal
      title="A new world"
      onClose={onClose}
      footer={
        <>
          <Button look="primary" type="submit" form="world-form" disabled={busy || !name.trim()}>
            Create
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {!plain && (
            <Button onClick={() => setReady(true)} disabled={busy}>
              Use a ready-made world instead
            </Button>
          )}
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
        <Field label="How it is played" hint="By the rule book, people have classes and levels, and the app rolls the dice. It can be changed later.">
          <select value={mode} onChange={(e) => setMode(e.target.value as RulebookMode)} data-new-world-mode>
            <option value="off">Story only, without the rule book</option>
            <option value="full">By the rule book: classes, Hit Points, fights and spells</option>
            <option value="light">By the rule book, light: only checks</option>
          </select>
        </Field>
        {worlds.length > 0 && (
          <Field label="Settings to start with" hint="The AI that writes, memory, the two heads and the extras. Each world has its own, and you can change them later.">
            <select value={worlds.some((w) => w.id === like) ? like : ""} onChange={(e) => setLike(e.target.value)} data-new-world-settings>
              <option value="">As Cerberus starts out</option>
              {worlds.map((w) => (
                <option key={w.id} value={w.id}>
                  The same as {w.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {!plain && (
          <p className="fine">
            Three worlds come with Cerberus: a quiet street, a toll town under a mountain pass, and a station half way up a
            cable to orbit. Each has its people, its places and a first story, ready to play.
          </p>
        )}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
