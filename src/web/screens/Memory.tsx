// What a world remembers, laid out to be read and fixed.
//
// The narrator is reminded of these notes, so a wrong note here becomes a wrong
// story later. Everything can be changed, pinned, marked as no longer true or
// removed, and nothing is ever destroyed: removed notes can be put back.

import { useRef, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { formatStoryTime } from "../../shared/time.ts";
import type { Fact, FactInput, MemoryShow, MemoryView, Person, SceneNote } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href, PageError } from "../App.tsx";
import { FailureView } from "../forms.tsx";
import { cx } from "../lib.ts";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

const SHOW: [MemoryShow, string][] = [
  ["true", "True now"],
  ["ended", "No longer true"],
  ["removed", "Removed"],
  ["all", "Everything"],
];

function matches(fact: Fact, query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const hay = `${fact.text} ${fact.about.join(" ")} ${fact.foundBy.join(" ")} ${fact.source?.quote ?? ""}`.toLowerCase();
  return terms.every((t) => hay.includes(t));
}

export function Memory({
  worldId,
  first,
  stamp,
  of,
  onChanged,
}: {
  worldId: string;
  /** On a character's own page: the notes about them, or the notes they know. Nothing else of the page is shown there. */
  of?: { id: number; name: string; by: "about" | "knows" };
  /** Told there after a note was added, changed or taken away. */
  onChanged?: () => void;
  /** Shown above the notes: inside a story, what was remembered from its last reply. */
  first?: ReactNode;
  /** Changes whenever the notes may have changed somewhere else, such as a reply being read for them. The page then loads again. */
  stamp?: string;
}) {
  const [view, setView] = useState<MemoryView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  /** "none" is the notes about no one: what is so of the world itself. */
  const [about, setAbout] = useState<number | "none" | "">(of?.by === "about" ? of.id : "");
  const [knownBy, setKnownBy] = useState<number | "">(of?.by === "knows" ? of.id : "");
  const [story, setStory] = useState<number | "world" | "">("");
  const [show, setShow] = useState<MemoryShow>("true");
  const [editing, setEditing] = useState<Fact | "new" | null>(null);
  const [ending, setEnding] = useState<Fact | null>(null);
  const [account, setAccount] = useState<SceneNote | null>(null);
  /** Notes close in meaning to what is typed in the search box, closest first. Empty unless search by meaning is on. */
  const [alike, setAlike] = useState<number[]>([]);

  const load = useCallback(async () => {
    try {
      setView(await api.memory(worldId));
      setLoadError(null);
    } catch (err) {
      setLoadError(messageOf(err));
    }
  }, [worldId]);

  useEffect(() => {
    void load();
  }, [load, stamp]);

  // An account that is still being written will be ready in a moment: look again until it is.
  const waiting = view?.sceneNotes.some((n) => n.status === "writing") ?? false;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void load(), 1500);
    return () => clearInterval(timer);
  }, [waiting, load]);

  // The box finds notes by their words as you type. When search by meaning is
  // on, the server is also asked which notes mean something close, a moment
  // after the typing stops. An answer to an older question is thrown away.
  useEffect(() => {
    const text = query.trim();
    if (text.length < 3) {
      setAlike([]);
      return;
    }
    let current = true;
    const timer = window.setTimeout(() => {
      api
        .memoryAlike(worldId, text)
        .then((r) => current && setAlike(r.ids))
        .catch(() => current && setAlike([]));
    }, 400);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [query, worldId, stamp]);

  const inPage = of !== undefined;
  useEffect(() => {
    if (inPage) return;
    if (view) document.title = `Memory, ${view.world.name}, Cerberus`;
    return () => {
      document.title = "Cerberus";
    };
  }, [view, inPage]);

  const changed = useRef(onChanged);
  changed.current = onChanged;
  /** Run a change that answers with memory as it now stands. */
  const act = useCallback(async (request: () => Promise<MemoryView>): Promise<boolean> => {
    try {
      setView(await request());
      setError(null);
      changed.current?.();
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    }
  }, []);

  const { visible, byMeaning } = useMemo(() => {
    if (!view) return { visible: [], byMeaning: [] };
    const passes = (f: Fact): boolean => {
      if (show === "true" && (f.removed || f.ended)) return false;
      if (show === "ended" && (f.removed || !f.ended)) return false;
      if (show === "removed" && !f.removed) return false;
      if (about === "none" ? f.aboutIds.length > 0 : about !== "" && !f.aboutIds.includes(about)) return false;
      if (knownBy !== "" && !f.knowerIds.includes(knownBy)) return false;
      if (story === "world" && f.source !== null) return false;
      if (typeof story === "number" && f.source?.storyId !== story) return false;
      return true;
    };
    const byWords = view.facts.filter((f) => passes(f) && matches(f, query)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.id - a.id);
    // What the words did not find and the meaning did, closest first.
    const found = new Set(byWords.map((f) => f.id));
    const byId = new Map(view.facts.map((f) => [f.id, f]));
    const close = query.trim() === "" ? [] : alike.map((id) => byId.get(id)).filter((f): f is Fact => f !== undefined && !found.has(f.id) && passes(f));
    return { visible: byWords, byMeaning: close };
  }, [view, show, about, knownBy, story, query, alike]);

  if (loadError) {
    return of ? <Notice>{loadError}</Notice> : <PageError message={loadError} onRetry={() => void load()} />;
  }
  if (!view) {
    return of ? (
      <Loading what="what is remembered" />
    ) : (
      <main className="page">
        <Loading what="what this world remembers" />
      </main>
    );
  }

  const names = new Map(view.people.map((p) => [p.id, p.name]));
  const standing = view.facts.filter((f) => !f.removed && !f.ended).length;
  const filtered = query.trim() !== "" || about !== "" || knownBy !== "" || story !== "" || show !== "true";
  const Frame = of ? "div" : "main";

  return (
    <>
      <Frame className={of ? "memory-of" : "page"} data-memory-of={of ? `${of.by}:${of.name}` : undefined}>
        {!of && (
          <div className="page-head">
            <div>
              <h1>Memory</h1>
              <p>
                After each reply, the note-taker writes down what must not be forgotten, with the words it came from. The
                narrator is reminded of these notes when they matter. If one is wrong, fix it here. Every note is on this
                page. The ones about a character are on that character's own page too, and the ones about nobody in
                particular are under “About no one”.
              </p>
            </div>
            <div className="row">
              <Button onClick={() => setEditing("new")}>Add a note</Button>
            </div>
          </div>
        )}
        {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
        {first}

        <div className="memory-filters" role="search">
          <label className="memory-search">
            <span className="sr-only">Search the notes</span>
            <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the notes" />
          </label>
          {!of && (
            <select aria-label="About whom" value={about} onChange={(e) => setAbout(e.target.value === "" || e.target.value === "none" ? e.target.value : Number(e.target.value))}>
              <option value="">About anyone</option>
              <option value="none">About no one: the world</option>
              {view.people.map((p) => (
                <option key={p.id} value={p.id}>
                  About {p.name}
                </option>
              ))}
            </select>
          )}
          {!of && (
            <select aria-label="Known by whom" value={knownBy} onChange={(e) => setKnownBy(e.target.value === "" ? "" : Number(e.target.value))}>
              <option value="">Known by anyone</option>
              {view.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} knows
                </option>
              ))}
            </select>
          )}
          <select
            aria-label="From which story"
            value={story}
            onChange={(e) => setStory(e.target.value === "" ? "" : e.target.value === "world" ? "world" : Number(e.target.value))}
          >
            <option value="">From any story</option>
            {view.stories.map((s) => (
              <option key={s.id} value={s.id}>
                From “{s.title}”
              </option>
            ))}
            <option value="world">Added to the world by hand</option>
          </select>
          <select aria-label="Which notes to show" value={show} onChange={(e) => setShow(e.target.value as MemoryShow)}>
            {SHOW.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {of?.by === "about" && (
            <Button small onClick={() => setEditing("new")}>
              Add a note
            </Button>
          )}
        </div>

        <p className="memory-count muted" role="status">
          {filtered
            ? `${visible.length} ${visible.length === 1 ? "note" : "notes"} shown.`
            : `${standing} ${standing === 1 ? "note" : "notes"} on record.`}
        </p>

        {visible.length === 0 ? (
          <div className="empty">
            {of && !(query.trim() !== "" || story !== "" || show !== "true") ? (
              <p>{of.by === "about" ? `Nothing is remembered about ${of.name} yet.` : `${of.name} is not known to know anything yet.`}</p>
            ) : view.facts.length === 0 ? (
              <>
                <p>Nothing has been written down yet.</p>
                <p>Play a story in this world and notes will appear here after each reply. You can also add one by hand.</p>
              </>
            ) : byMeaning.length > 0 ? (
              <p>No note has those words.</p>
            ) : (
              <p>No notes match what you asked for.</p>
            )}
          </div>
        ) : (
          <ul className="memory-list">
            {visible.map((f) => (
              <FactCard
                key={f.id}
                fact={f}
                names={names}
                worldId={view.world.id}
                onPin={() => void act(() => api.pinFact(worldId, f.id, !f.pinned))}
                onEdit={() => setEditing(f)}
                onEnd={() => setEnding(f)}
                onReopen={() => void act(() => api.reopenFact(worldId, f.id))}
                onRemove={() => void act(() => api.removeFact(worldId, f.id))}
                onRestore={() => void act(() => api.restoreFact(worldId, f.id))}
              />
            ))}
          </ul>
        )}

        {byMeaning.length > 0 && (
          <section className="section" aria-labelledby="alike-head">
            <div className="section-head">
              <h3 id="alike-head">Close in meaning</h3>
            </div>
            <p className="muted">These notes do not have the words you typed, but say something close to them. The closest comes first.</p>
            <ul className="memory-list" aria-labelledby="alike-head">
              {byMeaning.map((f) => (
                <FactCard
                  key={f.id}
                  fact={f}
                  names={names}
                  worldId={view.world.id}
                  onPin={() => void act(() => api.pinFact(worldId, f.id, !f.pinned))}
                  onEdit={() => setEditing(f)}
                  onEnd={() => setEnding(f)}
                  onReopen={() => void act(() => api.reopenFact(worldId, f.id))}
                  onRemove={() => void act(() => api.removeFact(worldId, f.id))}
                  onRestore={() => void act(() => api.restoreFact(worldId, f.id))}
                />
              ))}
            </ul>
          </section>
        )}

        {!of && <section className="section" aria-labelledby="accounts-head">
          <div className="section-head">
            <h3 id="accounts-head">Finished scenes</h3>
          </div>
          <p className="muted">
            When a scene ends, an account of it is written. Once a scene is far enough back, the narrator reads its
            account in place of the whole scene, so whatever the account leaves out is forgotten. A scene with no account
            is still sent in full.
          </p>
          {view.sceneNotes.length === 0 ? (
            <div className="empty">
              <p>No scene has ended in this world yet.</p>
            </div>
          ) : (
            <ul className="memory-list">
              {view.sceneNotes.map((n) => (
                <li key={n.sceneId} className="card account">
                  <div className="account-head">
                    <div>
                      <strong>
                        {n.storyTitle}, scene {n.sceneSeq}
                      </strong>
                      <div className="fact-meta">
                        {[n.place, n.storyTime ? formatStoryTime(n.storyTime) : ""].filter(Boolean).join(", ")}
                      </div>
                    </div>
                    <div className="row">
                      {n.edited && <span className="badge">Written by you</span>}
                      {n.status === "writing" && <span className="badge">Being written…</span>}
                      {n.status === "missing" && <span className="badge badge-warn">No account yet</span>}
                      {n.status === "failed" && <span className="badge badge-warn">Couldn't be written</span>}
                      <Button small onClick={() => setAccount(n)}>
                        {n.text ? "Change" : "Write it"}
                      </Button>
                    </div>
                  </div>
                  {n.text ? <p className="account-text">{n.text}</p> : null}
                  {n.status === "failed" && n.failure && (
                    <Notice>
                      <FailureView failure={n.failure} />
                    </Notice>
                  )}
                  {(n.status === "missing" || n.status === "failed") && (
                    <p className="fine">
                      Open the story and press “Write them now” beside the notes to have the note-taker try, or write the
                      account yourself.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>}
      </Frame>

      {editing && (
        <FactForm
          fact={editing === "new" ? null : editing}
          about={editing === "new" && of?.by === "about" ? of.name : undefined}
          people={view.people}
          stories={view.stories}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            const ok = await act(() => (editing === "new" ? api.addFact(worldId, input) : api.updateFact(worldId, editing.id, input)));
            if (ok) setEditing(null);
            return ok;
          }}
        />
      )}
      {ending && (
        <EndForm
          fact={ending}
          onClose={() => setEnding(null)}
          onSave={async (reason) => {
            const ok = await act(() => api.endFact(worldId, ending.id, reason));
            if (ok) setEnding(null);
          }}
        />
      )}
      {account && (
        <AccountForm
          note={account}
          onClose={() => setAccount(null)}
          onSave={async (text) => {
            const ok = await act(() => api.setAccount(worldId, account.sceneId, text));
            if (ok) setAccount(null);
          }}
        />
      )}
    </>
  );
}

function FactCard({
  fact: f,
  names,
  worldId,
  onPin,
  onEdit,
  onEnd,
  onReopen,
  onRemove,
  onRestore,
}: {
  fact: Fact;
  names: Map<number, string>;
  worldId: string;
  onPin: () => void;
  onEdit: () => void;
  onEnd: () => void;
  onReopen: () => void;
  onRemove: () => void;
  onRestore: () => void;
}) {
  const knowers = f.knowerIds.map((id) => names.get(id)).filter((n): n is string => Boolean(n));
  // Where the note stands, one short sentence after another.
  const meta = [
    f.saidById !== null ? `On ${names.get(f.saidById) ?? "someone"}'s word` : "",
    f.foundBy.length > 0 ? `Also found by: ${f.foundBy.join(", ")}` : "",
    f.since ? `Since ${formatStoryTime(f.since)}` : "",
    f.ended ? `Until ${f.ended.until ? formatStoryTime(f.ended.until) : "an unknown time"}${f.ended.reason ? `: ${f.ended.reason.replace(/[.\s]+$/, "")}` : ""}` : "",
    knowers.length > 0 ? `Known to ${knowers.join(", ")}` : "Nobody in the story knows this",
  ].filter(Boolean);
  return (
    <li className={cx("card", "fact", f.removed && "fact-removed", f.ended && "fact-ended")} data-fact-id={f.id}>
      <div className="fact-top">
        <p className="fact-text">{f.text}</p>
        <div className="fact-badges">
          {f.pinned && <span className="badge badge-accent">Pinned</span>}
          {f.origin === "player" && <span className="badge">Added by you</span>}
          {f.edited && <span className="badge">Changed by you</span>}
          {f.ended && <span className="badge badge-warn">No longer true</span>}
          {f.removed && <span className="badge badge-warn">Removed</span>}
        </div>
      </div>

      {f.about.length > 0 && (
        <div className="fact-about">
          {f.about.map((name) => (
            <span key={name} className="about-chip">
              {name}
            </span>
          ))}
        </div>
      )}

      <div className="fact-meta">{meta.join(". ")}.</div>

      {f.source && f.source.quote && (
        <blockquote className="fact-quote">
          <span>
            “{f.source.quote}”{" "}
            <a href={href.story(worldId, f.source.storyId)}>
              {f.source.storyTitle}, scene {f.source.sceneSeq}
            </a>
          </span>
        </blockquote>
      )}
      {f.ended?.quote && (
        <blockquote className="fact-quote">
          <span>Ended by: “{f.ended.quote}”</span>
        </blockquote>
      )}

      <div className="fact-actions">
        {f.removed ? (
          <Button small onClick={onRestore}>
            Put back
          </Button>
        ) : (
          <>
            <Button small onClick={onPin} aria-pressed={f.pinned}>
              {f.pinned ? "Unpin" : "Pin"}
            </Button>
            <Button small onClick={onEdit}>
              Change
            </Button>
            {f.ended ? (
              <Button small onClick={onReopen}>
                True again
              </Button>
            ) : (
              <Button small onClick={onEnd}>
                No longer true
              </Button>
            )}
            <Button small look="quiet" onClick={onRemove}>
              Remove
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function FactForm({
  fact,
  about: whom,
  people,
  stories,
  onClose,
  onSave,
}: {
  fact: Fact | null;
  /** Who a new note is about, when it is added on someone's own page. */
  about?: string | undefined;
  people: Person[];
  stories: { id: number; title: string }[];
  onClose: () => void;
  onSave: (input: FactInput) => Promise<boolean>;
}) {
  const [text, setText] = useState(fact?.text ?? "");
  const [about, setAbout] = useState(fact ? fact.about.join(", ") : (whom ?? ""));
  const [foundBy, setFoundBy] = useState((fact?.foundBy ?? []).join(", "));
  const [knowers, setKnowers] = useState<number[]>(fact?.knowerIds ?? []);
  const [saidBy, setSaidBy] = useState<number | "">(fact?.saidById ?? "");
  // When it became so is the app's to keep: the story's own clock for a new note, as it was for an old one.
  const since = fact?.since ?? "";
  const [pinned, setPinned] = useState(fact?.pinned ?? false);
  const [storyId, setStoryId] = useState<number | "">("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    await onSave({
      text,
      about: about
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
      knowerIds: knowers,
      since,
      pinned,
      foundBy: foundBy
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
      saidById: saidBy === "" ? null : saidBy,
      storyId: storyId === "" ? null : storyId,
    });
    setBusy(false);
  }

  return (
    <Modal
      title={fact ? "Change this note" : "Add a note"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="fact-form" disabled={busy || !text.trim()}>
            {fact ? "Save the change" : "Add the note"}
          </Button>
        </>
      }
    >
      <form id="fact-form" className="form" onSubmit={(e) => void submit(e)}>
        <Field
          label="What should be remembered"
          hint="One thing, written so it makes sense by itself a month from now. Use names, not “he” or “she”."
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={600} required autoFocus />
        </Field>
        <Field label="Who or what it is about" hint="Names, with commas between them. People in this world are linked by name.">
          <input type="text" value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Walter Brask, Number 11" />
        </Field>
        <Field
          label="Also found by"
          hint="Single words someone might use when asking about this, where the note's own words would not match. With commas between them."
        >
          <input type="text" value={foundBy} onChange={(e) => setFoundBy(e.target.value)} placeholder="job, work, trade" />
        </Field>
        <Field label="Whose word it rests on" hint="Pick someone if the story only showed them saying it, not that it is so.">
          <select value={saidBy} onChange={(e) => setSaidBy(e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">Nobody's. The story showed it.</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <fieldset className="field">
          <legend className="field-label">Who knows it</legend>
          <div className="pick-list">
            {people.map((p) => (
              <label key={p.id} className="pick">
                <input
                  type="checkbox"
                  checked={knowers.includes(p.id)}
                  onChange={(e) => setKnowers(e.target.checked ? [...knowers, p.id] : knowers.filter((id) => id !== p.id))}
                />
                <span className="pick-name">{p.name}</span>
              </label>
            ))}
          </div>
          <span className="field-hint">
            Someone who doesn't know it can't act on it or mention it. Leave everyone unticked for something only the
            narrator should know.
          </span>
        </fieldset>
        {!fact && (
          <Field label="Belongs to" hint="A note for one story is only recalled there, unless someone who knows it turns up elsewhere.">
            <select value={storyId} onChange={(e) => setStoryId(e.target.value === "" ? "" : Number(e.target.value))}>
              <option value="">The whole world</option>
              {stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          </Field>
        )}
        <label className="check">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          <span>
            Pin it
            <span className="field-hint" style={{ display: "block" }}>
              A pinned note is given to the narrator with every reply, whether or not it seems to matter.
            </span>
          </span>
        </label>
        {fact?.origin === "notes" && (
          <p className="fine">
            The words it was read from are kept as they are. Your wording replaces the note-taker's, and is never
            overwritten by it.
          </p>
        )}
      </form>
    </Modal>
  );
}

function EndForm({ fact, onClose, onSave }: { fact: Fact; onClose: () => void; onSave: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title="No longer true"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="end-form" disabled={busy}>
            Mark as no longer true
          </Button>
        </>
      }
    >
      <form
        id="end-form"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void onSave(reason).finally(() => setBusy(false));
        }}
      >
        <p className="fact-text">{fact.text}</p>
        <p className="muted">
          The note stays in the history, marked as over, and the narrator stops being reminded of it. If something new is
          true in its place, add that as its own note.
        </p>
        <Field label="What changed" hint="Optional.">
          <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
        </Field>
      </form>
    </Modal>
  );
}

function AccountForm({ note, onClose, onSave }: { note: SceneNote; onClose: () => void; onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState(note.text);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      wide
      title={`${note.storyTitle}, scene ${note.sceneSeq}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="account-form" disabled={busy || !text.trim() || text === note.text}>
            Save the account
          </Button>
        </>
      }
    >
      <form
        id="account-form"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void onSave(text).finally(() => setBusy(false));
        }}
      >
        <Field
          label="What happened in this scene"
          hint="Once this scene is far enough back, the narrator reads this in place of the scene itself. Keep names, numbers, promises and anything left unfinished."
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} maxLength={6000} autoFocus />
        </Field>
      </form>
    </Modal>
  );
}
