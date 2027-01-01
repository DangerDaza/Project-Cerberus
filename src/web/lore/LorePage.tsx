// A world's lorebooks: what was written about the world before any story began.
//
// Three panels side by side: the books, in folders by where they are in
// use; the entries of the book that is picked; and the entry that is picked,
// with everything about it that can be set. On a screen too narrow for three
// it shows two, and on a phone one at a time, with a word that leads back.
//
// Which book and which entry are picked is in the address, so the browser's
// own Back goes from an entry to its book and from a book to the list. The
// rest of the app reads all of those addresses as one page (App.tsx), so
// going from one entry to the next does not send the red across the screen.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { LoreBook, LoreBookView, LoreEntry, LoreFields, LoreLink, LoreView } from "../../shared/lore.ts";
import { LORE_LIMITS, aboutTokens, entryName } from "../../shared/lore.ts";
import type { WorldSummary } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { go } from "../App.tsx";
import { count } from "../lib.ts";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";
import { loreApi, type Both } from "./api.ts";
import { BooksPanel } from "./BooksPanel.tsx";
import { EntriesPanel, sorted, type EntrySort } from "./EntriesPanel.tsx";
import { EntryEditor, type SaveState } from "./EntryEditor.tsx";
import { Check, LinksPick, href, inUse } from "./pieces.tsx";
import { onSibylChanged } from "../sibyl/api.ts";
import "./lore.css";

// ---- which book, which entry ---------------------------------------------------------------

interface Place {
  bookId: number | null;
  entryId: number | null;
}

function placeOf(hash: string): Place {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const id = (s: string | undefined): number | null => {
    const n = Number(s);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  if (parts[0] !== "world" || parts[2] !== "lore") return { bookId: null, entryId: null };
  const bookId = id(parts[3]);
  return { bookId, entryId: bookId === null ? null : id(parts[4]) };
}

function usePlace(): Place {
  const [place, setPlace] = useState<Place>(() => placeOf(window.location.hash));
  useEffect(() => {
    const onChange = (): void => {
      const next = placeOf(window.location.hash);
      setPlace((was) => (was.bookId === next.bookId && was.entryId === next.entryId ? was : next));
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return place;
}

// ---- writing down what is typed -------------------------------------------------------------

/** How long after the last keystroke an entry is written. */
const SAVE_AFTER_MS = 600;

interface Saver {
  state: SaveState;
  /** Something about an entry changed: write it a moment from now. */
  queue: (entryId: number, change: Partial<LoreFields>) => void;
  /** Write whatever is waiting now, and say when it is done. */
  flush: () => Promise<void>;
  /** Forget what was waiting for an entry that is about to go. */
  drop: (entryId: number) => void;
  /** What is waiting for an entry and not yet written. */
  waitingFor: (entryId: number) => Partial<LoreFields> | undefined;
}

/**
 * Every change to an entry goes through here. Changes to one entry are laid
 * over each other while they wait, and requests go one after another, so an
 * older copy can never land on a newer one.
 */
function useSaver(worldId: string, onSaved: (r: { entry: LoreEntry; book: LoreBook }) => void): Saver {
  const [state, setState] = useState<SaveState>({ at: "idle" });
  const waiting = useRef(new Map<number, Partial<LoreFields>>());
  const timer = useRef<number | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const alive = useRef(true);

  const flush = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      if (waiting.current.size === 0) return;
      const batch = [...waiting.current];
      waiting.current = new Map();
      if (alive.current) setState({ at: "saving" });
      for (let i = 0; i < batch.length; i++) {
        const [id, change] = batch[i]!;
        try {
          onSavedRef.current(await loreApi.changeEntry(worldId, id, change));
        } catch (err) {
          // Put back what was not written, under anything typed since.
          for (const [laterId, later] of batch.slice(i)) waiting.current.set(laterId, { ...later, ...waiting.current.get(laterId) });
          if (alive.current) setState({ at: "failed", error: messageOf(err) });
          return;
        }
      }
      if (alive.current) setState(waiting.current.size === 0 ? { at: "saved" } : { at: "waiting" });
    });
    return chain.current;
  }, [worldId]);

  const queue = useCallback(
    (entryId: number, change: Partial<LoreFields>): void => {
      waiting.current.set(entryId, { ...waiting.current.get(entryId), ...change });
      // Said once, not with every letter: the page around it is not drawn again for a state it is already in.
      setState((s) => (s.at === "waiting" ? s : { at: "waiting" }));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), SAVE_AFTER_MS);
    },
    [flush],
  );

  const drop = useCallback((entryId: number): void => {
    waiting.current.delete(entryId);
  }, []);

  const waitingFor = useCallback((entryId: number) => waiting.current.get(entryId), []);

  useEffect(() => {
    alive.current = true;
    // The tab is closing: there is no time to wait for an answer, so the last words are sent to be kept anyway.
    const onHide = (): void => {
      window.clearTimeout(timer.current);
      for (const [id, change] of waiting.current) {
        void fetch(loreApi.entryPath(worldId, id), { method: "PATCH", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(change) });
      }
      waiting.current = new Map();
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      // Going to another page of the app: write what was waiting.
      alive.current = false;
      void flush();
    };
  }, [worldId, flush]);

  return { state, queue, flush, drop, waitingFor };
}

// ---- the page ---------------------------------------------------------------------------------

type Asking =
  | { what: "new-book" }
  | { what: "book" }
  | { what: "delete-book" }
  | { what: "delete-entry"; entry: LoreEntry }
  | null;

export function LorePage({
  worldId,
  sibyl,
}: {
  worldId: string;
  /** Sibyl: whether she stands beside the page, and how she is called there. With no room for both the word leads to her own page. */
  sibyl?: { here: boolean; onPick?: () => void } | undefined;
}) {
  const place = usePlace();
  const [view, setView] = useState<LoreView | null>(null);
  const [open, setOpen] = useState<LoreBookView | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Something went wrong with one thing that was asked for; the page itself is fine. */
  const [trouble, setTrouble] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const [sort, setSort] = useState<EntrySort>("book");
  /** The book that has only just come in from a file, so its report is shown open. */
  const [justIn, setJustIn] = useState<number | null>(null);
  /** Counts up whenever the entry in the third panel was changed from outside it, so the panel starts again from what is saved. */
  const [rev, setRev] = useState(0);

  const openRef = useRef(open);
  openRef.current = open;

  const saver = useSaver(worldId, ({ entry, book }) => {
    setView((v) => (v ? { ...v, books: v.books.map((b) => (b.id === book.id ? book : b)) } : v));
    setOpen((o) => {
      if (!o || o.book.id !== book.id) return o;
      // What was typed since is laid back over what the server kept.
      const typed = saver.waitingFor(entry.id);
      const now = typed ? { ...entry, ...typed } : entry;
      return { ...o, book, entries: o.entries.map((e) => (e.id === entry.id ? now : e)) };
    });
  });

  const loadView = useCallback(async () => {
    try {
      setView(await loreApi.view(worldId));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [worldId]);

  useEffect(() => {
    void loadView();
  }, [loadView]);

  // The picked book's entries.
  useEffect(() => {
    const bookId = place.bookId;
    if (bookId === null) {
      setOpen(null);
      return;
    }
    if (openRef.current?.book.id === bookId) return;
    let gone = false;
    setOpen(null);
    loreApi
      .book(worldId, bookId)
      .then((b) => {
        if (!gone) setOpen(b);
      })
      .catch((err: unknown) => {
        if (gone) return;
        setTrouble(messageOf(err));
        go(href.lore(worldId));
      });
    return () => {
      gone = true;
    };
  }, [worldId, place.bookId]);

  // Sibyl, beside this page, kept something or took it back: everything here is read again.
  const flush = saver.flush;
  useEffect(
    () =>
      onSibylChanged(() => {
        void (async () => {
          await flush();
          await loadView();
          const at = openRef.current?.book.id;
          if (at === undefined) return;
          try {
            setOpen(await loreApi.book(worldId, at));
            setRev((n) => n + 1);
          } catch {
            // The book that was open is the one that went.
            go(href.lore(worldId));
          }
        })();
      }),
    [worldId, flush, loadView],
  );

  /** Both panels as they stand after a change. */
  const take = (both: Both): void => {
    setView(both.view);
    setOpen(both.book);
  };

  /** Do one thing that was asked for, and say so plainly if it goes wrong. */
  const act = async (what: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setTrouble(null);
    setSaid(null);
    try {
      await saver.flush();
      await what();
    } catch (err) {
      setTrouble(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) {
    return (
      <main className="page">
        <Notice>
          <p>{error}</p>
          <p>
            <Button onClick={() => void loadView()}>Try again</Button>
          </p>
        </Notice>
      </main>
    );
  }
  if (!view) {
    return (
      <main className="page">
        <Loading what="the lorebooks" />
      </main>
    );
  }

  const book = open && open.book.id === place.bookId ? open : null;
  const entry = book && place.entryId !== null ? (book.entries.find((e) => e.id === place.entryId) ?? null) : null;
  const depth = entry ? 2 : place.bookId !== null ? 1 : 0;

  const used = view.books.filter((b) => inUse(b, view));
  const usedOn = used.reduce((sum, b) => sum + b.onCount, 0);

  // ---- what the panels ask for ----

  /**
   * Bring files in, one after another. One that cannot be read does not stop
   * the rest: each that failed is named with what was wrong with it.
   */
  const bringIn = (files: File[]): void => {
    void act(async () => {
      const came: Both[] = [];
      const failed: string[] = [];
      for (const file of files) {
        if (file.size > LORE_LIMITS.fileBytes) {
          failed.push(`${file.name}: it is too large to be a lorebook or a character card.`);
          continue;
        }
        try {
          came.push(await loreApi.importFile(worldId, file));
        } catch (err) {
          failed.push(files.length === 1 ? messageOf(err) : `${file.name}: ${messageOf(err)}`);
        }
      }
      const last = came.at(-1);
      if (last) {
        take(last);
        // One book opens with what bringing it in changed. Several are named, and each keeps its own list on its panel.
        setJustIn(came.length === 1 ? last.book.book.id : null);
        if (came.length > 1) setSaid(`${came.length} books came in: ${came.map((b) => `“${b.book.book.name}”`).join(", ")}. Each one's panel says what bringing it in changed.`);
        go(href.lore(worldId, last.book.book.id));
      }
      if (failed.length > 0) setTrouble(files.length === 1 ? failed[0]! : `${failed.length} of ${files.length} files ${failed.length === 1 ? "was" : "were"} not brought in. ${failed.join(" ")}`);
    });
  };

  const newEntry = (): void => {
    if (!book) return;
    void act(async () => {
      const made = await loreApi.createEntry(worldId, book.book.id, {});
      take(made);
      go(href.lore(worldId, made.entry.bookId, made.entry.id));
    });
  };

  const change = (id: number, fields: Partial<LoreFields>): void => {
    // The list shows it at once; the server hears of it a moment later.
    setOpen((o) =>
      o
        ? {
            ...o,
            entries: o.entries.map((e) => (e.id === id ? { ...e, ...fields, tokens: fields.content === undefined ? e.tokens : aboutTokens(fields.content) } : e)),
          }
        : o,
    );
    saver.queue(id, fields);
  };

  const switchEntry = (e: LoreEntry, enabled: boolean): void => {
    change(e.id, { enabled });
    if (e.id === place.entryId) setRev((n) => n + 1);
  };

  const shift = (by: -1 | 1): void => {
    if (!book || !entry) return;
    const ids = sorted(book.entries, "book").map((e) => e.id);
    const at = ids.indexOf(entry.id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to]!, ids[at]!];
    void act(async () => {
      const next = await loreApi.reorder(worldId, book.book.id, ids);
      setOpen(next);
    });
  };

  return (
    <main className="lore" data-depth={depth}>
      <div className="lore-top">
        <h1>Lorebooks</h1>
        <p className="muted">What was written about {view.world.name} before any story began. Where a book and a story have come to disagree, the story is right.</p>
        {sibyl && !sibyl.here && (
          <p>
            {sibyl.onPick ? (
              <Button onClick={sibyl.onPick}>Have Sibyl write some</Button>
            ) : (
              <a href={href.world(worldId, "sibyl")}>Have Sibyl write some</a>
            )}
          </p>
        )}
      </div>

      {trouble && <Notice onDismiss={() => setTrouble(null)}>{trouble}</Notice>}
      {said && (
        <Notice kind="ok" onDismiss={() => setSaid(null)}>
          {said}
        </Notice>
      )}

      <div className="lore-panels">
        <section className="lore-panel lore-panel-books" aria-label="Lorebooks">
          <BooksPanel worldId={worldId} view={view} bookId={place.bookId} busy={busy} onNewBook={() => setAsking({ what: "new-book" })} onFiles={bringIn} onView={setView} />
        </section>

        <section className="lore-panel lore-panel-entries" aria-label="The book">
          {place.bookId === null ? (
            <p className="fine lore-nothing">{view.books.length === 0 ? "Make a book, or bring one in from a file, and its entries are listed here." : "Pick a book, and its entries are listed here."}</p>
          ) : !book ? (
            <Loading what="the book" />
          ) : (
            <EntriesPanel
              worldId={worldId}
              open={book}
              view={view}
              entryId={entry?.id ?? null}
              sort={sort}
              onSort={setSort}
              justIn={justIn === book.book.id}
              busy={busy}
              onNewEntry={newEntry}
              onSwitch={switchEntry}
              onAll={(enabled) =>
                void act(async () => {
                  take(await loreApi.setAll(worldId, book.book.id, enabled));
                  setRev((n) => n + 1);
                })
              }
              onBook={() => setAsking({ what: "book" })}
            />
          )}
        </section>

        <section className="lore-panel lore-panel-entry" aria-label="The entry">
          {!book ? null : !entry ? (
            <p className="fine lore-nothing">{book.entries.length === 0 ? "Add an entry, and everything about it is set here." : "Pick an entry, and everything about it is set here."}</p>
          ) : (
            <EntryEditor
              key={`${entry.id}:${rev}`}
              worldId={worldId}
              entry={entry}
              book={book.book}
              books={view.books}
              view={view}
              save={saver.state}
              onChange={(fields) => change(entry.id, fields)}
              onRetry={() => void saver.flush()}
              onDuplicate={() =>
                void act(async () => {
                  const made = await loreApi.copyEntry(worldId, entry.id);
                  take(made);
                  go(href.lore(worldId, made.entry.bookId, made.entry.id));
                })
              }
              onMove={(toBookId) =>
                void act(async () => {
                  const to = view.books.find((b) => b.id === toBookId);
                  const name = entryName(entry);
                  take(await loreApi.moveEntry(worldId, entry.id, toBookId));
                  go(href.lore(worldId, book.book.id));
                  setSaid(`“${name}” is in ${to ? `“${to.name}”` : "the other book"} now.`);
                })
              }
              onDelete={() => setAsking({ what: "delete-entry", entry })}
              onShift={sort === "book" ? shift : undefined}
            />
          )}
        </section>
      </div>

      <p className="fine lore-foot" data-lore-foot>
        {view.books.length === 0
          ? "No books yet."
          : `${count(used.length)} of ${count(view.books.length)} ${view.books.length === 1 ? "book" : "books"} in use, with ${count(usedOn)} ${usedOn === 1 ? "entry" : "entries"} switched on in ${used.length === 1 ? "it" : "them"}.`}{" "}
        {view.settings.budget > 0 ? `Room for lore in one reply: about ${count(view.settings.budget)} tokens.` : "No limit on the room lore may take in one reply."}{" "}
        {view.meaningOn ? (
          view.settings.meaning === "off" ? (
            "Entries are found by keyword only."
          ) : (
            "Entries are found by keyword and by meaning."
          )
        ) : (
          <>
            Search by meaning is switched off in <a href={href.settings("meaning")}>Settings</a>, so entries are found by keyword only.
          </>
        )}
      </p>

      {asking?.what === "new-book" && (
        <NewBook
          view={view}
          trouble={trouble}
          onClose={() => setAsking(null)}
          onMake={(input) =>
            act(async () => {
              const both = await loreApi.createBook(worldId, input);
              take(both);
              setAsking(null);
              go(href.lore(worldId, both.book.book.id));
            })
          }
        />
      )}
      {asking?.what === "book" && book && (
        <BookPage
          worldId={worldId}
          book={book.book}
          view={view}
          busy={busy}
          trouble={trouble}
          onClose={() => setAsking(null)}
          onSave={(input) =>
            act(async () => {
              take(await loreApi.changeBook(worldId, book.book.id, input));
              setAsking(null);
            })
          }
          onCopied={(text) => {
            setAsking(null);
            setSaid(text);
          }}
          onDelete={() => setAsking({ what: "delete-book" })}
        />
      )}
      {asking?.what === "delete-book" && book && (
        <Modal
          title={`Delete “${book.book.name}”?`}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button
                look="danger"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    const next = await loreApi.deleteBook(worldId, book.book.id);
                    setAsking(null);
                    setView(next);
                    go(href.lore(worldId));
                  })
                }
              >
                Delete it
              </Button>
              <Button onClick={() => setAsking(null)}>Keep it</Button>
            </>
          }
        >
          {trouble && <Notice>{trouble}</Notice>}
          <p>
            The book and its {count(book.book.entryCount)} {book.book.entryCount === 1 ? "entry" : "entries"} go for good. Stories already told are not touched. If you might want it again, save
            it as a file first.
          </p>
        </Modal>
      )}
      {asking?.what === "delete-entry" && (
        <Modal
          title={`Delete “${entryName(asking.entry)}”?`}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button
                look="danger"
                disabled={busy}
                onClick={() => {
                  const gone = asking.entry;
                  saver.drop(gone.id);
                  void act(async () => {
                    take(await loreApi.deleteEntry(worldId, gone.id));
                    setAsking(null);
                    go(href.lore(worldId, gone.bookId));
                  });
                }}
              >
                Delete it
              </Button>
              <Button onClick={() => setAsking(null)}>Keep it</Button>
            </>
          }
        >
          {trouble && <Notice>{trouble}</Notice>}
          <p>The entry goes for good. Stories already told are not touched.</p>
        </Modal>
      )}
    </main>
  );
}

// ---- a new book -----------------------------------------------------------------------------------

function NewBook({
  view,
  trouble,
  onClose,
  onMake,
}: {
  view: LoreView;
  /** What went wrong the last time it was tried. A dialog covers the page, so it is said here too. */
  trouble: string | null;
  onClose: () => void;
  onMake: (input: { name: string; about: string; links: LoreLink[] }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [links, setLinks] = useState<LoreLink[]>([{ kind: "world" }]);
  const [busy, setBusy] = useState(false);

  const make = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    await onMake({ name: name.trim(), about: about.trim(), links });
    setBusy(false);
  };

  return (
    <Modal
      title="A new lorebook"
      onClose={onClose}
      footer={
        <>
          <Button look="primary" type="submit" form="lore-new-book" disabled={!name.trim() || busy}>
            Make the book
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      {trouble && <Notice>{trouble}</Notice>}
      <form id="lore-new-book" className="form" onSubmit={(e) => void make(e)}>
        <Field label="Name">
          <input type="text" value={name} maxLength={LORE_LIMITS.name} autoFocus onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="A note for yourself" hint="What the book is for. The narrator is never sent it.">
          <textarea rows={2} value={about} maxLength={LORE_LIMITS.about} onChange={(e) => setAbout(e.target.value)} />
        </Field>
        <LinksPick view={view} links={links} onChange={setLinks} />
      </form>
    </Modal>
  );
}

// ---- the book's own page ----------------------------------------------------------------------------

function BookPage({
  worldId,
  book,
  view,
  busy,
  trouble,
  onClose,
  onSave,
  onCopied,
  onDelete,
}: {
  worldId: string;
  book: LoreBook;
  view: LoreView;
  busy: boolean;
  trouble: string | null;
  onClose: () => void;
  onSave: (input: { name: string; about: string; enabled: boolean; links: LoreLink[] }) => Promise<void>;
  onCopied: (said: string) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(book.name);
  const [about, setAbout] = useState(book.about);
  const [enabled, setEnabled] = useState(book.enabled);
  const [links, setLinks] = useState<LoreLink[]>(book.links);
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  const [toWorld, setToWorld] = useState("");
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The other worlds, for copying the book into one of them.
  useEffect(() => {
    let gone = false;
    api
      .worlds()
      .then((r) => {
        if (!gone) setWorlds(r.worlds.filter((w) => w.id !== worldId));
      })
      .catch(() => {
        if (!gone) setWorlds([]);
      });
    return () => {
      gone = true;
    };
  }, [worldId]);

  const copy = async (): Promise<void> => {
    if (!toWorld || copying) return;
    setCopying(true);
    setError(null);
    try {
      const made = await loreApi.copyBook(worldId, book.id, toWorld);
      onCopied(`“${made.name}” was copied into ${made.worldName}. It is on the shelf there until it is put to use.`);
    } catch (err) {
      setError(messageOf(err));
      setCopying(false);
    }
  };

  const from = book.origin === "sillytavern" ? "It came in from a SillyTavern lorebook file." : book.origin === "card" ? "It came in with a character card." : "It was written here.";

  return (
    <Modal
      title={book.name}
      onClose={onClose}
      footer={
        <>
          <Button look="primary" type="submit" form="lore-book" disabled={!name.trim() || busy}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      {trouble && <Notice>{trouble}</Notice>}
      <form
        id="lore-book"
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !busy) void onSave({ name: name.trim(), about: about.trim(), enabled, links });
        }}
      >
        <Field label="Name">
          <input type="text" value={name} maxLength={LORE_LIMITS.name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="A note for yourself" hint="What the book is for. The narrator is never sent it.">
          <textarea rows={2} value={about} maxLength={LORE_LIMITS.about} onChange={(e) => setAbout(e.target.value)} />
        </Field>
        <Check checked={enabled} onChange={setEnabled}>
          Switched on
        </Check>
        <LinksPick view={view} links={links} onChange={setLinks} />
      </form>

      <section className="section lore-book-more">
        <p className="fine">
          {from} Saved as a file, it is a lorebook SillyTavern can read, and everything it came in with goes back out.{" "}
          <a href={loreApi.exportUrl(worldId, book.id)} download>
            Save as a file
          </a>
        </p>
        {worlds && worlds.length > 0 && (
          <div className="lore-copy">
            <Field label="Copy it into another world" hint="The copy arrives on that world's shelf. People an entry names are matched by name.">
              <select value={toWorld} onChange={(e) => setToWorld(e.target.value)}>
                <option value="">Choose a world</option>
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </Field>
            <Button disabled={!toWorld || copying} onClick={() => void copy()}>
              Copy it there
            </Button>
          </div>
        )}
        {error && <Notice>{error}</Notice>}
        <p>
          <Button look="danger" small onClick={onDelete}>
            Delete this book
          </Button>
        </p>
      </section>
    </Modal>
  );
}
