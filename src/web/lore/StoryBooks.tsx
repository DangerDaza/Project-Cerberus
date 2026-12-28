// The lorebooks set to one story: picked as the story is begun, or later from
// the list of stories. A book set to a story is told while that story is
// played, and in no other.

import { useCallback, useEffect, useRef, useState } from "react";
import type { LoreBook, LoreView } from "../../shared/lore.ts";
import { LORE_LIMITS } from "../../shared/lore.ts";
import { messageOf } from "../api.ts";
import { count } from "../lib.ts";
import { Button, Loading, Modal, Notice } from "../ui.tsx";
import { loreApi } from "./api.ts";
import { usedNames } from "./pieces.tsx";

/** What else is so about a book, beside its name. */
function noteOf(book: LoreBook, view: LoreView): string {
  const bits = [`${count(book.entryCount)} ${book.entryCount === 1 ? "entry" : "entries"}`];
  const people = view.people.filter((p) => book.links.some((l) => l.kind === "person" && l.id === p.id)).map((p) => p.name);
  if (people.length > 0 && book.enabled) bits.push(`already told in any story while ${people.join(" or ")} is there`);
  const used = usedNames(book.links, view);
  if (!book.enabled) bits.push(`switched off now; ticking it switches it on${used.length > 0 ? `, also for ${used.join(", ")}` : ""}`);
  return bits.join(", ");
}

const everywhere = (b: LoreBook): boolean => b.links.some((l) => l.kind === "world");

/** The books of the world, ticked where the story has them, and the way to bring one in. */
export function StoryBooksPick({
  worldId,
  storyId,
  view,
  picked,
  onPick,
  onView,
}: {
  worldId: string;
  /** Null for a story that has not begun. */
  storyId: number | null;
  view: LoreView;
  picked: readonly number[];
  onPick: (ids: number[]) => void;
  onView: (view: LoreView) => void;
}) {
  const chooser = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const always = view.books.filter((b) => everywhere(b) && b.enabled);
  const rest = view.books.filter((b) => !everywhere(b) || !b.enabled);

  async function bring(files: File[]): Promise<void> {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    const failed: string[] = [];
    let now = [...picked];
    for (const file of files) {
      try {
        if (file.size > LORE_LIMITS.fileBytes) throw new Error("That file is too large to be a lorebook or a character card.");
        const got = await loreApi.importFile(worldId, file, undefined, "new");
        onView(got.view);
        now = [...now, got.book.book.id];
        onPick(now);
      } catch (err) {
        failed.push(files.length === 1 ? messageOf(err) : `${file.name}: ${messageOf(err)}`);
      }
    }
    setError(failed.length > 0 ? failed.join(" ") : null);
    setBusy(false);
    if (chooser.current) chooser.current.value = "";
  }

  return (
    <fieldset className="field" data-story-books={storyId ?? "new"}>
      <legend className="field-label">Lorebooks for this story</legend>
      <span className="field-hint">Ticked books are on whenever this story is played, and in no other story because of it.</span>
      {rest.length > 0 && (
        <div className="pick-list">
          {rest.map((b) => (
            <label key={b.id} className="pick">
              <input type="checkbox" checked={picked.includes(b.id)} onChange={(e) => onPick(e.target.checked ? [...picked, b.id] : picked.filter((id) => id !== b.id))} />
              <span className="pick-name">
                {b.name}
                <span className="field-hint" style={{ display: "block" }}>
                  {noteOf(b, view)}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
      {always.length > 0 && (
        <p className="fine" data-always>
          On in every story of this world already: {always.map((b) => b.name).join(", ")}.
        </p>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        <Button small onClick={() => chooser.current?.click()} disabled={busy}>
          {busy ? "Reading the file…" : "Bring in a lorebook"}
        </Button>
        <input
          ref={chooser}
          type="file"
          accept=".json,.png,.lorebook,application/json,image/png"
          multiple
          hidden
          aria-label="A lorebook file for this story"
          onChange={(e) => void bring([...(e.target.files ?? [])])}
        />
      </div>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
    </fieldset>
  );
}

/** A world's lorebooks, asked for once the form that needs them is on the screen. */
export function useLoreView(worldId: string): { view: LoreView | null; setView: (v: LoreView) => void; error: string | null; retry: () => void } {
  const [view, setView] = useState<LoreView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback((): void => {
    setError(null);
    loreApi.view(worldId).then(setView, (err: unknown) => setError(messageOf(err)));
  }, [worldId]);
  useEffect(load, [load]);
  return { view, setView, error, retry: load };
}

/** The lorebooks of a story that has begun. */
export function StoryBooks({ worldId, story, onClose }: { worldId: string; story: { id: number; title: string }; onClose: () => void }) {
  const { view, setView, error: notRead, retry } = useLoreView(worldId);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const had = (view?.books ?? []).filter((b) => b.enabled && b.links.some((l) => l.kind === "story" && l.id === story.id)).map((b) => b.id);
  const picked = chosen ?? had;
  const changed = picked.length !== had.length || picked.some((id) => !had.includes(id));

  async function save(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await loreApi.setForStory(worldId, story.id, picked);
      onClose();
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Lorebooks for ${story.title}`}
      onClose={onClose}
      unsaved={changed}
      footer={
        <>
          <Button look="primary" onClick={() => void save()} disabled={busy || !view || !changed}>
            Save
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <div className="form">
        {notRead && (
          <Notice>
            {notRead}{" "}
            <Button small onClick={retry}>
              Try again
            </Button>
          </Notice>
        )}
        {!view && !notRead && <Loading what="the lorebooks" />}
        {view && <StoryBooksPick worldId={worldId} storyId={story.id} view={view} picked={picked} onPick={setChosen} onView={setView} />}
        {error && <Notice>{error}</Notice>}
      </div>
    </Modal>
  );
}
