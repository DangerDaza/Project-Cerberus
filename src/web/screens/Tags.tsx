// The Tags page of the Atlas: what each tag makes someone do, and who has one
// now. The tags themselves are changed here: a world starts with the set every
// world has, and may reword one, write its own, or take one off the list.
//
// Who has one now is read the way every screen reads it, so a tag that was
// sealed when it was given is not sent here, and is neither shown nor counted.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MAX_TAG_CARDS, RANK_LABEL, RANK_ORDER, STARTER_CONDITIONS, type Condition, type ConditionCard, type ConditionRank, type TagCardsView } from "../../shared/rules.ts";
import { withoutEnemies } from "../../shared/enemies.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { ConfirmDelete, TakeAway } from "../deleting.tsx";
import { cardWords } from "../play/Conditions.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";

const BLANK: ConditionCard = { name: "", rank: "feeling", must: "", cant: "", endsWhen: "", changes: "" };

/** One Cerberus knows by its name: its name stays, so that what hangs on the name goes on working. */
const isStarter = (name: string): boolean => STARTER_CONDITIONS.some((c) => c.name === name);

export function Tags({ world }: { world: WorldDetail }) {
  const [view, setView] = useState<TagCardsView | null>(null);
  const [given, setGiven] = useState<Condition[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The card that is open to be changed, by its place in the list; "new" for one being written. */
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    try {
      const [tags, now] = await Promise.all([api.tags(world.id), api.conditions(world.id)]);
      setView(tags);
      setGiven(now.conditions);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [world.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!view || !given) return <section className="section">{error ? <Notice>{error}</Notice> : <Loading what="the tags of this world" />}</section>;

  const people = withoutEnemies(world.people);
  const holders = people.map((p) => ({ person: p, tags: given.filter((c) => c.personId === p.id && !c.ended) })).filter((h) => h.tags.length > 0);
  const full = view.cards.length >= MAX_TAG_CARDS;

  return (
    <>
      <section className="section" data-tags-about>
        <p className="muted">
          A tag is a rule of behaviour, not a mood. While someone has one, the narrator is told what they must do and cannot do, never the name of the tag or the reason for it. A tag is given on a
          character's own page, under Tags, or in a story under Who is here; the note-taker gives the ones of the body when the story calls for them.
        </p>
      </section>

      <section className="section" data-tags-now>
        <div className="section-head">
          <h3>Who has one now</h3>
        </div>
        {holders.length === 0 ? (
          <div className="empty">
            <p>Nobody has a tag right now.</p>
          </div>
        ) : (
          <ul className="memory-list">
            {holders.map(({ person, tags }) => (
              <li key={person.id} className="card" data-tags-holder={person.name}>
                <div className="fact-top">
                  <p className="fact-text">
                    <a href={href.person(world.id, person.id, "tags")}>{person.name}</a>
                  </p>
                </div>
                <div className="fact-meta">{tags.map((t) => (t.target ? `${t.name} (${t.target})` : t.name)).join(", ")}</div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="section" data-tags-cards>
        <div className="section-head">
          <h3>The tags of this world</h3>
          <Button onClick={() => setEditing("new")} disabled={full}>
            Write a tag
          </Button>
        </div>
        <p className="muted">
          These are offered wherever a tag is given. Change what one does, write your own, or take one off the list. Someone who already has a tag keeps the words it was given with: a change here
          counts from the next time it is given.
          {world.byBook && " The rule book's own conditions are offered beside these, and stay as the book has them."}
        </p>
        {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
        {RANK_ORDER.map((rank) => {
          const cards = view.cards.map((card, at) => ({ card, at })).filter((c) => c.card.rank === rank);
          if (cards.length === 0) return null;
          return (
            <div key={rank} className="tag-rank" data-tag-rank={rank}>
              <h4>{RANK_LABEL[rank]}</h4>
              <ul className="memory-list">
                {cards.map(({ card, at }) => (
                  <li key={card.name} className="card" data-tag-card={card.name}>
                    <div className="fact-top">
                      <p className="fact-text">{card.name}</p>
                      <Button small onClick={() => setEditing(at)} aria-label={`Change ${card.name}`}>
                        Change
                      </Button>
                    </div>
                    <div className="fact-meta">{cardWords(card)}</div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {view.cards.length === 0 && (
          <div className="empty">
            <p>This world has no tags on its list. One can still be written by hand wherever a tag is given.</p>
          </div>
        )}
        {view.changed && (
          <p className="fine">
            This list has been changed from the set every world starts with.{" "}
            <Button small look="quiet" onClick={() => setAsking(true)} data-tags-reset>
              Put the starting set back
            </Button>
          </p>
        )}
      </section>

      {editing !== null && (
        <TagForm
          worldId={world.id}
          cards={view.cards}
          at={editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setView(next);
            setEditing(null);
          }}
        />
      )}
      {asking && (
        <ConfirmDelete
          title="Put the starting set of tags back?"
          word="Yes, put it back"
          onKeep={() => setAsking(false)}
          onDelete={async () => {
            setAsking(false);
            try {
              setView(await api.resetTags(world.id));
            } catch (err) {
              setError(messageOf(err));
            }
          }}
        >
          <p>The tags you wrote and every change you made to this list go for good. Tags that people already have are not touched.</p>
        </ConfirmDelete>
      )}
    </>
  );
}

function TagForm({ worldId, cards, at, onClose, onSaved }: { worldId: string; cards: readonly ConditionCard[]; at: number | "new"; onClose: () => void; onSaved: (view: TagCardsView) => void }) {
  const existing = at === "new" ? undefined : cards[at];
  const [card, setCard] = useState<ConditionCard>(existing ?? BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fixed = existing !== undefined && isStarter(existing.name);

  async function run(next: readonly ConditionCard[]): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.setTags(worldId, next));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  function save(e: FormEvent): void {
    e.preventDefault();
    void run(at === "new" ? [...cards, card] : cards.map((c, i) => (i === at ? card : c)));
  }

  return (
    <Modal
      title={existing ? `Change ${existing.name}` : "A new tag"}
      onClose={onClose}
      footer={
        <>
          {existing && (
            <TakeAway
              title={`Take ${existing.name} off the list?`}
              sure={`It is no longer offered when a tag is given${fixed ? ", and the note-taker no longer gives it" : ""}. Anyone who has it now keeps it. Putting the starting set back brings ${fixed ? "it" : "the starting tags"} back.`}
              disabled={busy}
              onTake={() => void run(cards.filter((_, i) => i !== at))}
            >
              Take it off the list
            </TakeAway>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="tag-form" disabled={busy || !card.name.trim()}>
            Save
          </Button>
        </>
      }
    >
      <form id="tag-form" className="form" onSubmit={save}>
        <div className="row">
          <Field label="Name" hint={fixed ? "One of the starting tags. Its name stays, so that what Cerberus does by that name goes on working." : undefined}>
            <input type="text" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} maxLength={40} required disabled={fixed} autoFocus={!fixed} />
          </Field>
          <Field label="Kind" hint="Body acts before danger, danger before drive, drive before feeling. Always on colours everything else.">
            <select value={card.rank} onChange={(e) => setCard({ ...card, rank: e.target.value as ConditionRank })}>
              {RANK_ORDER.map((r) => (
                <option key={r} value={r}>
                  {RANK_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {card.rank === "always" ? (
          <Field label="What it changes" hint="How it colours everything else they do.">
            <input type="text" value={card.changes} onChange={(e) => setCard({ ...card, changes: e.target.value })} maxLength={240} />
          </Field>
        ) : (
          <>
            <Field label="Must" hint="One thing they do while it lasts.">
              <input type="text" value={card.must} onChange={(e) => setCard({ ...card, must: e.target.value })} maxLength={200} />
            </Field>
            <Field label="Can't" hint="One thing they are unable to do.">
              <input type="text" value={card.cant} onChange={(e) => setCard({ ...card, cant: e.target.value })} maxLength={200} />
            </Field>
            <Field label="Ends when" hint="A clear event the story can show.">
              <input type="text" value={card.endsWhen} onChange={(e) => setCard({ ...card, endsWhen: e.target.value })} maxLength={200} />
            </Field>
          </>
        )}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
