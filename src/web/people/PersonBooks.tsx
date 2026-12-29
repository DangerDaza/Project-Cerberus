// The lorebooks in use for one person, on their own page: tick a book and what
// it says is told in any story while they are there.

import { useState } from "react";
import { sameLink, type LoreBook, type LoreLink } from "../../shared/lore.ts";
import { href } from "../App.tsx";
import { messageOf } from "../api.ts";
import { loreApi } from "../lore/api.ts";
import { useLoreView } from "../lore/StoryBooks.tsx";
import { count } from "../lib.ts";
import { Button, Loading, Notice } from "../ui.tsx";

export function PersonBooks({ worldId, personId }: { worldId: string; /** Nobody yet: they have not been saved. */ personId: number | undefined }) {
  const { view, setView, error, retry } = useLoreView(worldId);
  const [busy, setBusy] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  if (personId === undefined) {
    return (
      <div className="field">
        <span className="field-label">Their lorebooks</span>
        <span className="muted">Save them first. Then you can give them a lorebook.</span>
      </div>
    );
  }
  const mine: LoreLink = { kind: "person", id: personId };
  async function tick(book: LoreBook, on: boolean): Promise<void> {
    setBusy(book.id);
    setFailed(null);
    try {
      const others = book.links.filter((l) => !sameLink(l, mine));
      setView((await loreApi.changeBook(worldId, book.id, { links: on ? [...others, mine] : others })).view);
    } catch (err) {
      setFailed(messageOf(err));
    } finally {
      setBusy(null);
    }
  }
  const words = (b: LoreBook): string =>
    [
      `${count(b.entryCount)} ${b.entryCount === 1 ? "entry" : "entries"}`,
      ...(b.links.some((l) => l.kind === "world") ? ["already told everywhere in this world"] : []),
      ...(b.enabled ? [] : ["switched off on the Lorebooks page"]),
    ].join(", ");

  return (
    <fieldset className="field" data-person-books data-saved-at-once>
      <legend className="field-label">Their lorebooks</legend>
      <span className="field-hint">What a ticked book says is told in any story while they are there. A tick is saved at once.</span>
      {error ? (
        <Notice>
          {error} <Button onClick={retry}>Try again</Button>
        </Notice>
      ) : !view ? (
        <Loading what="the lorebooks" />
      ) : view.books.length === 0 ? (
        <span className="muted">
          This world has no lorebooks. <a href={href.lore(worldId)}>Make one or bring one in</a>
        </span>
      ) : (
        <div className="pick-list">
          {view.books.map((b) => (
            <label key={b.id} className="pick">
              <input type="checkbox" checked={b.links.some((l) => sameLink(l, mine))} disabled={busy !== null} onChange={(e) => void tick(b, e.target.checked)} />
              <span className="pick-name">
                {b.name}
                <span className="field-hint">{words(b)}</span>
              </span>
            </label>
          ))}
        </div>
      )}
      {failed && <Notice onDismiss={() => setFailed(null)}>{failed}</Notice>}
    </fieldset>
  );
}
