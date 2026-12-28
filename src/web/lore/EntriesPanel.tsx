// The second panel: the book that is picked, and its entries.

import { memo, useCallback, useMemo, useRef, useState } from "react";
import type { LoreBookView, LoreEntry, LoreView } from "../../shared/lore.ts";
import { entryName, whenTold } from "../../shared/lore.ts";
import { count } from "../lib.ts";
import { Button, Fold } from "../ui.tsx";
import { loreApi } from "./api.ts";
import { href, usedWords } from "./pieces.tsx";

/** How the entries are listed. "book" is the book's own order, the one its file had. */
export type EntrySort = "book" | "order" | "title" | "tokens" | "state";

const SORT_WORDS: Record<EntrySort, string> = {
  book: "As the book has them",
  order: "By order, highest first",
  title: "By title",
  tokens: "By size, largest first",
  state: "By when they are told",
};

/** A line under an entry's name: when it is told, and by which words. */
function noteOf(e: LoreEntry): string {
  const when = whenTold(e);
  if (when !== "By keyword") return when;
  const shown = e.keys.slice(0, 3).join(", ");
  return `${shown}${e.keys.length > 3 ? ` and ${e.keys.length - 3} more` : ""}`;
}

/** Always first, then by keyword, by meaning, by another entry, never; switched off last of all. */
function stateRank(e: LoreEntry): number {
  if (!e.enabled) return 9;
  if (e.always) return 0;
  if (e.onlyByOthers > 0) return 3;
  if (e.keys.length > 0) return 1;
  return e.byMeaning ? 2 : 4;
}

export function sorted(entries: readonly LoreEntry[], sort: EntrySort): LoreEntry[] {
  const list = [...entries];
  const byBook = (a: LoreEntry, b: LoreEntry): number => a.sort - b.sort || a.id - b.id;
  if (sort === "book") return list.sort(byBook);
  if (sort === "order") return list.sort((a, b) => b.order - a.order || byBook(a, b));
  if (sort === "title") return list.sort((a, b) => entryName(a).localeCompare(entryName(b), undefined, { sensitivity: "base", numeric: true }) || byBook(a, b));
  if (sort === "tokens") return list.sort((a, b) => b.tokens - a.tokens || byBook(a, b));
  return list.sort((a, b) => stateRank(a) - stateRank(b) || byBook(a, b));
}

/**
 * The entries, one line each. A book can hold thousands, and the page around
 * the list is drawn again whenever anything is typed or saved, so the list
 * and each line in it are only drawn again when what they show has changed.
 */
const EntryLine = memo(function EntryLine({
  worldId,
  bookId,
  entry: e,
  current,
  onSwitch,
}: {
  worldId: string;
  bookId: number;
  entry: LoreEntry;
  /** It is the entry open in the third panel. */
  current: boolean;
  onSwitch: (entry: LoreEntry, enabled: boolean) => void;
}) {
  return (
    <li className="lore-line" data-entry={e.id} data-off={e.enabled ? undefined : ""}>
      <input type="checkbox" checked={e.enabled} aria-label={`Switched on: ${entryName(e)}`} title="Switched on" onChange={(ev) => onSwitch(e, ev.target.checked)} />
      <a href={href.lore(worldId, bookId, e.id)} aria-current={current ? "true" : undefined}>
        <span className="lore-line-name">{entryName(e)}</span>
        <small>
          {noteOf(e)}
          {" · "}
          {count(e.tokens)} {e.tokens === 1 ? "token" : "tokens"}
          {e.enabled ? "" : " · off"}
        </small>
      </a>
    </li>
  );
});

const EntryLines = memo(function EntryLines({
  worldId,
  bookId,
  bookName,
  shown,
  entryId,
  onSwitch,
}: {
  worldId: string;
  bookId: number;
  bookName: string;
  shown: readonly LoreEntry[];
  entryId: number | null;
  onSwitch: (entry: LoreEntry, enabled: boolean) => void;
}) {
  return (
    <ul className="lore-list" aria-label={`Entries of ${bookName}`}>
      {shown.map((e) => (
        <EntryLine key={e.id} worldId={worldId} bookId={bookId} entry={e} current={e.id === entryId} onSwitch={onSwitch} />
      ))}
    </ul>
  );
});

export function EntriesPanel({
  worldId,
  open,
  view,
  entryId,
  sort,
  onSort,
  justIn,
  busy,
  onNewEntry,
  onSwitch,
  onAll,
  onBook,
}: {
  worldId: string;
  open: LoreBookView;
  view: LoreView;
  /** The entry in the third panel, if any. */
  entryId: number | null;
  sort: EntrySort;
  onSort: (sort: EntrySort) => void;
  /** The book has only just been brought in from a file, so what that changed is shown open. */
  justIn: boolean;
  busy: boolean;
  onNewEntry: () => void;
  /** Switch one entry on or off from its line. */
  onSwitch: (entry: LoreEntry, enabled: boolean) => void;
  onAll: (enabled: boolean) => void;
  /** Open the book's own page: its name, where it is in use, copying and deleting it. */
  onBook: () => void;
}) {
  const { book, entries, report } = open;
  const [find, setFind] = useState("");
  const [show, setShow] = useState<"all" | "on" | "off">("all");

  const shown = useMemo(() => {
    const words = find.trim().toLowerCase();
    return sorted(entries, sort).filter((e) => {
      if (show === "on" && !e.enabled) return false;
      if (show === "off" && e.enabled) return false;
      if (!words) return true;
      return [e.title, e.content, ...e.keys, ...e.alsoKeys].some((text) => text.toLowerCase().includes(words));
    });
  }, [entries, sort, find, show]);

  const on = entries.filter((e) => e.enabled).length;
  const tokens = entries.reduce((sum, e) => sum + (e.enabled ? e.tokens : 0), 0);
  // The list is handed one function for good, so that a line is drawn again only when its entry changes.
  const switchNow = useRef(onSwitch);
  switchNow.current = onSwitch;
  const switchLine = useCallback((entry: LoreEntry, enabled: boolean): void => switchNow.current(entry, enabled), []);

  return (
    <div className="lore-book" data-book={book.id}>
      <a className="lore-back" href={href.lore(worldId)}>
        All books
      </a>
      <div className="lore-panel-head">
        <h2>{book.name}</h2>
        <p className="fine">{usedWords(book, view)}</p>
        {book.about && <p className="fine">{book.about}</p>}
      </div>
      <div className="row lore-words">
        <Button small look="primary" disabled={busy} onClick={onNewEntry}>
          New entry
        </Button>
        <Button small onClick={onBook}>
          This book
        </Button>
        <a className="btn btn-small" href={loreApi.exportUrl(worldId, book.id)} download title="The whole book as a file SillyTavern can read. Everything it came in with goes back out.">
          Save as a file
        </a>
      </div>

      {report && (
        <Fold key={`${book.id}/${justIn}`} className="lore-fold lore-report" startsOpen={justIn}>
          <summary>
            What bringing it in changed ({report.notes.length})
          </summary>
          <p className="fine">
            {count(report.entries)} {report.entries === 1 ? "entry" : "entries"} came in from {report.fileName}. Nothing was dropped: what Cerberus does not act on is kept with each entry and
            goes back out with the book.
          </p>
          {report.notes.length === 0 ? (
            <p className="fine">Cerberus reads every setting in it the way its file meant.</p>
          ) : (
            <ul className="lore-kept">
              {report.notes.map((n, i) => (
                <li key={i}>{n.text}</li>
              ))}
            </ul>
          )}
        </Fold>
      )}

      {entries.length === 0 ? (
        <div className="empty">
          <p>This book has no entries yet.</p>
        </div>
      ) : (
        <>
          <div className="lore-tools">
            <input type="search" aria-label="Find an entry" placeholder="Find an entry" value={find} onChange={(e) => setFind(e.target.value)} />
            <select aria-label="How the entries are listed" value={sort} onChange={(e) => onSort(e.target.value as EntrySort)}>
              {(Object.keys(SORT_WORDS) as EntrySort[]).map((s) => (
                <option key={s} value={s}>
                  {SORT_WORDS[s]}
                </option>
              ))}
            </select>
            <div className="row lore-filter" role="group" aria-label="Which entries are listed">
              {(["all", "on", "off"] as const).map((s) => (
                <button key={s} type="button" className="btn btn-small" aria-pressed={show === s} onClick={() => setShow(s)}>
                  {s === "all" ? "All" : s === "on" ? "On" : "Off"}
                </button>
              ))}
              <span className="grow" />
              <Button small look="quiet" disabled={busy || on === entries.length} onClick={() => onAll(true)}>
                All on
              </Button>
              <Button small look="quiet" disabled={busy || on === 0} onClick={() => onAll(false)}>
                All off
              </Button>
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="fine">No entry fits that.</p>
          ) : (
            <EntryLines worldId={worldId} bookId={book.id} bookName={book.name} shown={shown} entryId={entryId} onSwitch={switchLine} />
          )}
          <p className="fine lore-sum">
            {count(entries.length)} {entries.length === 1 ? "entry" : "entries"}, {count(on)} switched on, about {count(tokens)} tokens if all of those were told at once.
          </p>
        </>
      )}
    </div>
  );
}
