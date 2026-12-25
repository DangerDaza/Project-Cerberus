// The first panel: every book of the world, in folders by where it is in
// use, and under them how books are read, a box for trying a line, and what
// the newest reply was told.

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { LoreBook, LoreSettings, LoreTry, LoreView } from "../../shared/lore.ts";
import { LORE_SETTING_LIMITS } from "../../shared/lore.ts";
import { messageOf } from "../api.ts";
import { count } from "../lib.ts";
import { Button, Field, Notice } from "../ui.tsx";
import { loreApi } from "./api.ts";
import { Check, HOW_WORDS, NumberBox, href, inUse } from "./pieces.tsx";

interface Folder {
  key: string;
  name: string;
  books: LoreBook[];
}

/** The books in folders: the whole world, each story, each person, and the shelf last. A book in use in two places is in both. */
export function foldersOf(view: LoreView, books: readonly LoreBook[]): Folder[] {
  const folders: Folder[] = [];
  const placed = new Set<number>();
  const add = (key: string, name: string, list: LoreBook[]): void => {
    if (list.length === 0) return;
    folders.push({ key, name, books: list });
    for (const b of list) placed.add(b.id);
  };
  add(
    "world",
    "The whole world",
    books.filter((b) => b.links.some((l) => l.kind === "world")),
  );
  for (const s of view.stories) {
    add(
      `story-${s.id}`,
      `The story “${s.title}”`,
      books.filter((b) => b.links.some((l) => l.kind === "story" && l.id === s.id)),
    );
  }
  for (const p of view.people) {
    add(
      `person-${p.id}`,
      p.name,
      books.filter((b) => b.links.some((l) => l.kind === "person" && l.id === p.id)),
    );
  }
  // On the shelf: in use for nothing, or only for something that cannot be shown here.
  add(
    "shelf",
    "On the shelf",
    books.filter((b) => !placed.has(b.id)),
  );
  return folders;
}

export function BooksPanel({
  worldId,
  view,
  bookId,
  busy,
  onNewBook,
  onFiles,
  onView,
}: {
  worldId: string;
  view: LoreView;
  /** The book in the second panel, if any. */
  bookId: number | null;
  busy: boolean;
  onNewBook: () => void;
  /** Files were picked to be brought in: one, or several at once. */
  onFiles: (files: File[]) => void;
  /** The settings were changed and this is the world's lore as it now stands. */
  onView: (view: LoreView) => void;
}) {
  const [find, setFind] = useState("");
  const [show, setShow] = useState<"all" | "used" | "unused">("all");
  const file = useRef<HTMLInputElement>(null);

  const folders = useMemo(() => {
    const words = find.trim().toLowerCase();
    const books = view.books.filter((b) => {
      if (show === "used" && !inUse(b, view)) return false;
      if (show === "unused" && inUse(b, view)) return false;
      return !words || b.name.toLowerCase().includes(words) || b.about.toLowerCase().includes(words);
    });
    return foldersOf(view, books);
  }, [view, find, show]);

  return (
    <div className="lore-shelf">
      <div className="row lore-words">
        <Button small look="primary" disabled={busy} onClick={onNewBook}>
          New book
        </Button>
        <Button small disabled={busy} onClick={() => file.current?.click()} title="A SillyTavern lorebook, or a character card that carries one (a .json or a .png file). Several can be picked at once.">
          Bring in a file
        </Button>
        <input
          ref={file}
          type="file"
          className="sr-only"
          aria-label="A lorebook or character card file"
          accept=".json,.png,.lorebook,application/json,image/png"
          multiple
          tabIndex={-1}
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])];
            e.target.value = "";
            if (picked.length > 0) onFiles(picked);
          }}
        />
      </div>

      {view.books.length === 0 ? (
        <div className="empty">
          <p>This world has no lorebooks yet.</p>
          <p>
            A lorebook holds what was written about the world before any story began: its places, its past, its rules. The narrator is told an entry when it matters, and not before.
          </p>
        </div>
      ) : (
        <>
          <div className="lore-tools">
            <input type="search" aria-label="Find a book" placeholder="Find a book" value={find} onChange={(e) => setFind(e.target.value)} />
            <div className="row lore-filter" role="group" aria-label="Which books are listed">
              {(["all", "used", "unused"] as const).map((s) => (
                <button key={s} type="button" className="btn btn-small" aria-pressed={show === s} onClick={() => setShow(s)}>
                  {s === "all" ? "All" : s === "used" ? "In use" : "Not in use"}
                </button>
              ))}
            </div>
          </div>
          {folders.length === 0 ? (
            <p className="fine">No book fits that.</p>
          ) : (
            <div className="lore-folders">
              {folders.map((f) => (
                <details key={f.key} className="lore-folder" open data-folder={f.key}>
                  <summary>
                    {f.name} <small>{f.books.length}</small>
                  </summary>
                  <ul className="lore-list" aria-label={f.name}>
                    {f.books.map((b) => (
                      <li key={b.id} className="lore-line" data-book-line={b.id} data-off={b.enabled ? undefined : ""}>
                        <a href={href.lore(worldId, b.id)} aria-current={b.id === bookId ? "true" : undefined}>
                          <span className="lore-line-name">{b.name}</span>
                          <small>
                            {count(b.entryCount)} {b.entryCount === 1 ? "entry" : "entries"}
                            {b.onCount < b.entryCount ? `, ${count(b.onCount)} on` : ""}
                            {" · "}
                            {count(b.tokens)} tokens
                            {b.enabled ? "" : " · switched off"}
                          </small>
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          )}
        </>
      )}

      <ReadSettings worldId={worldId} view={view} onView={onView} />
      {view.books.length > 0 && <TryIt worldId={worldId} view={view} />}
      {view.last && (
        <details className="lore-fold" data-last>
          <summary>What the newest reply was told ({view.last.told.length})</summary>
          <p className="fine">
            In “{view.last.storyTitle}”, about {count(view.last.tokens)} tokens of lore went with the newest reply.
          </p>
          <ul className="lore-kept">
            {view.last.told.map((t) => (
              <li key={t.entryId}>
                <a href={href.lore(worldId, t.bookId, t.entryId)}>{t.title}</a>
                <small>
                  {t.bookName}, {HOW_WORDS[t.how]}
                </small>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// ---- how books are read -----------------------------------------------------------------

function ReadSettings({ worldId, view, onView }: { worldId: string; view: LoreView; onView: (view: LoreView) => void }) {
  const [s, setS] = useState<LoreSettings>(view.settings);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const waiting = useRef<Partial<LoreSettings>>({});
  const timer = useRef<number | undefined>(undefined);
  const onViewRef = useRef(onView);
  onViewRef.current = onView;

  const send = (): void => {
    window.clearTimeout(timer.current);
    const change = waiting.current;
    if (Object.keys(change).length === 0) return;
    waiting.current = {};
    loreApi
      .setSettings(worldId, change)
      .then((next) => {
        setError(null);
        setState("saved");
        // The server settles two settings that pull against each other; show what it kept.
        if (Object.keys(waiting.current).length === 0) setS(next.settings);
        onViewRef.current(next);
      })
      .catch((err: unknown) => {
        waiting.current = { ...change, ...waiting.current };
        setError(messageOf(err));
        setState("idle");
      });
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  // Leaving the page writes down what was still waiting.
  useEffect(() => () => sendRef.current(), []);

  const set = (change: Partial<LoreSettings>): void => {
    setS((was) => ({ ...was, ...change }));
    waiting.current = { ...waiting.current, ...change };
    setState("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => sendRef.current(), 500);
  };

  const L = LORE_SETTING_LIMITS;
  return (
    <details className="lore-fold" data-settings>
      <summary>How books are read</summary>
      <div className="form">
        <p className="fine" role="status">
          {error ? `Not saved: ${error}` : state === "saving" ? "Saving" : state === "saved" ? "Saved" : "For every book of this world. An entry can say otherwise for itself."}
        </p>
        <NumberBox label="Messages looked at for keywords" value={s.scanDepth} min={0} max={L.scanDepth} onChange={(v) => v !== null && set({ scanDepth: v })} hint="The newest messages of the story. 0 looks at none." />
        <NumberBox
          label="Room for lore in one reply, in tokens"
          value={s.budget}
          min={0}
          max={L.budget}
          onChange={(v) => v !== null && set({ budget: v })}
          hint="When more comes up than fits, the highest order is told first. 0 for no limit."
        />
        <Check checked={s.wholeWords} onChange={(wholeWords) => set({ wholeWords })}>
          Whole words only, so “king” is not found in “asking”
        </Check>
        <Check checked={s.caseSensitive} onChange={(caseSensitive) => set({ caseSensitive })}>
          Capitals matter
        </Check>
        <Check checked={s.lookAtScene} onChange={(lookAtScene) => set({ lookAtScene })}>
          Where the scene is and who is in it count as said
        </Check>
        <Check checked={s.recursive} onChange={(recursive) => set({ recursive })}>
          An entry that is told can bring in others
        </Check>
        <NumberBox label="The most rounds of that" value={s.maxSteps} min={0} max={L.maxSteps} onChange={(v) => v !== null && set({ maxSteps: v })} hint="0 for as many as the room allows." />
        <Check checked={s.groupScoring} onChange={(groupScoring) => set({ groupScoring })}>
          In a group, keep the entries with the most keywords found
        </Check>
        <NumberBox
          label="Look further back until this many are told"
          value={s.minTold}
          min={0}
          max={L.minTold}
          onChange={(v) => v !== null && set({ minTold: v })}
          hint="0 for off. It cannot be used together with a limit on rounds: whichever is set last stays."
        />
        <NumberBox label="How far back that may go" value={s.maxDepth} min={0} max={L.maxDepth} onChange={(v) => v !== null && set({ maxDepth: v })} hint="In messages. 0 for the whole story." />
        <Field
          label="Found by meaning"
          hint={
            view.meaningOn
              ? "An entry is also told when what was just said means nearly the same as it, with no keyword in common."
              : "Search by meaning is switched off in Settings, so nothing is found this way until it is switched on there."
          }
        >
          <select value={s.meaning} onChange={(e) => set({ meaning: e.target.value as LoreSettings["meaning"] })}>
            <option value="all">Every entry</option>
            <option value="marked">Only the entries marked for it</option>
            <option value="off">No entry</option>
          </select>
        </Field>
        <NumberBox label="The most entries meaning alone may add" value={s.meaningLines} min={0} max={L.meaningLines} onChange={(v) => v !== null && set({ meaningLines: v })} />
        <Check checked={s.sinceThen} onChange={(sinceThen) => set({ sinceThen })}>
          Entries keep up with the story
        </Check>
        <p className="fine">
          Switched on, an entry can carry dated lines under “Since then” that say what a story has changed, by hand or from a note in memory. They are told with the entry to every story of this world set at or
          after their date.
        </p>
      </div>
    </details>
  );
}

// ---- trying a line ------------------------------------------------------------------------

function TryIt({ worldId, view }: { worldId: string; view: LoreView }) {
  const [text, setText] = useState("");
  const [storyId, setStoryId] = useState<number | null>(view.stories[0]?.id ?? null);
  const [result, setResult] = useState<LoreTry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setResult(await loreApi.tryOut(worldId, { text, storyId }));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="lore-fold" data-try>
      <summary>Try a line</summary>
      <form className="form" onSubmit={(e) => void run(e)}>
        <p className="fine">Write something that might be said in a story, and see which entries it would bring in and why. Nothing is played and nothing is changed.</p>
        <Field label="Something said">
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <Field label="As if in" hint="The story's scene, its people and what it was told lately all count.">
          <select value={storyId ?? ""} onChange={(e) => setStoryId(e.target.value === "" ? null : Number(e.target.value))}>
            {view.stories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
            <option value="">No story, with nobody there</option>
          </select>
        </Field>
        <div className="row">
          <Button type="submit" look="primary" disabled={busy}>
            See what would be told
          </Button>
        </div>
        {error && <Notice>{error}</Notice>}
        {result && (
          <div className="lore-tried" role="status">
            {result.told.length === 0 ? (
              <p>Nothing would be told.</p>
            ) : (
              <>
                <p>
                  {result.told.length === 1 ? "One entry" : `${count(result.told.length)} entries`} would be told, about {count(result.tokens)} tokens
                  {result.budget > 0 ? ` of the ${count(result.budget)} there is room for` : ""}.
                </p>
                <ul className="lore-kept">
                  {result.told.map((t) => (
                    <li key={t.entryId}>
                      <a href={href.lore(worldId, t.bookId, t.entryId)}>{t.title}</a>
                      <small>
                        {t.bookName}. {t.why}
                      </small>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {result.held.length > 0 && (
              <>
                <p className="fine">Held back:</p>
                <ul className="lore-kept">
                  {result.held.map((t) => (
                    <li key={t.entryId}>
                      <a href={href.lore(worldId, t.bookId, t.entryId)}>{t.title}</a>
                      <small>
                        {t.bookName}. {t.why}
                      </small>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {!result.meaning && view.meaningOn && view.settings.meaning !== "off" && <p className="fine">Meaning was not asked this time: its fingerprints were not ready yet.</p>}
          </div>
        )}
      </form>
    </details>
  );
}
