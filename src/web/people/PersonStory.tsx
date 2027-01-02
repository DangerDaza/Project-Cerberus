// What the story has made of one character, on their own page: the tabs of
// the row "In the story". Each is the same list another page of the world
// holds, with only this character's part of it, so a thing is mended in one
// place whichever way it was reached.
//
// Tags are read through the server's open door, like everywhere else: a tag
// that was sealed from the player is never handed to the page, so it is
// neither shown nor counted here.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { coinWords, noGoods, thingWords, type Goods } from "../../shared/rulebook-goods.ts";
import type { Blade, Condition } from "../../shared/rules.ts";
import type { Person, WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { ConditionChips, type ConditionActions } from "../play/Conditions.tsx";
import { PersonGoods } from "../rulebook/Goods.tsx";
import { Heard } from "../screens/Heard.tsx";
import { KnifeForm } from "../screens/Material.tsx";
import { Memory } from "../screens/Memory.tsx";
import { Quests } from "../screens/Quests.tsx";
import { Belongings } from "../screens/Web.tsx";
import { WordOfYou } from "../screens/WordOfYou.tsx";
import { Button, Loading, Notice } from "../ui.tsx";

/** How much each tab holds. A number is left out until it is known, and where it could not be read. */
export type StoryCounts = Partial<Record<"tags" | "inventory" | "quests" | "memory" | "knives", number>>;

/** The stories a character's page speaks of: the one it was opened in, or every story of the world. */
export const storiesOf = (world: WorldDetail, storyId: number | null): { id: number; title: string; playerId: number }[] =>
  world.stories.filter((s) => storyId === null || s.id === storyId);

/** Whether they are the character played in a story their page speaks of: only then is there anything under Reputation. */
export const playedIn = (world: WorldDetail, personId: number, storyId: number | null): { id: number; title: string }[] =>
  storiesOf(world, storyId).filter((s) => s.playerId === personId);

/** Counts for the tabs, read from the same lists the tabs show. `again` reads them once more after something changed. */
export function usePersonCounts(world: WorldDetail | undefined, personId: number | undefined, storyId: number | null): { counts: StoryCounts; again: () => void } {
  const [counts, setCounts] = useState<StoryCounts>({});
  const [stamp, setStamp] = useState(0);
  const stories = (world ? storiesOf(world, storyId) : [])
    .map((s) => s.id)
    .join(",");
  const worldId = world?.id;
  useEffect(() => {
    if (personId === undefined || worldId === undefined) return;
    const world = { id: worldId };
    let gone = false;
    const put = (part: StoryCounts): void => {
      if (!gone) setCounts((old) => ({ ...old, ...part }));
    };
    // Each is asked on its own: one that fails leaves its tab without a number, and the others still have theirs.
    void api
      .conditions(world.id)
      .then((r) => put({ tags: r.conditions.filter((c) => c.personId === personId).length }))
      .catch(() => {});
    void api
      .web(world.id)
      .then((w) => put({ inventory: w.bonds.filter((b) => b.type === "HOLDS" && !b.ended && b.from.kind === "person" && b.from.id === personId).length }))
      .catch(() => {});
    void api
      .memory(world.id)
      .then((m) => put({ memory: m.facts.filter((f) => !f.removed && !f.ended && f.aboutIds.includes(personId)).length }))
      .catch(() => {});
    void api
      .material(world.id)
      .then((m) => put({ knives: m.knives.filter((k) => k.personId === personId).length }))
      .catch(() => {});
    void Promise.all(
      stories
        .split(",")
        .filter(Boolean)
        .map((id) => api.quests(world.id, Number(id))),
    )
      .then((views) =>
        put({
          quests: views.reduce((n, v) => n + v.quests.filter((q) => q.state === "open" && (v.story.playerId === personId || q.aboutIds.includes(personId) || q.saidById === personId)).length, 0),
        }),
      )
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [worldId, personId, stories, stamp]);
  const again = useCallback(() => setStamp((n) => n + 1), []);
  return { counts, again };
}

// ---- tags ---------------------------------------------------------------------------------

/** What they are under now: each a word to press, and the button that gives another. */
export function PersonTags({ worldId, person, storyId, onChanged }: { worldId: string; person: Person; storyId: number | null; onChanged: () => void }) {
  const [list, setList] = useState<Condition[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    api
      .conditions(worldId)
      .then((r) => !gone && setList(r.conditions))
      .catch((err: unknown) => !gone && setError(messageOf(err)));
    return () => {
      gone = true;
    };
  }, [worldId]);

  const run = async (work: () => Promise<{ conditions: Condition[] }>): Promise<boolean> => {
    setBusy(true);
    try {
      setList((await work()).conditions);
      setError(null);
      onChanged();
      return true;
    } catch (err) {
      setError(messageOf(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const actions: ConditionActions = {
    give: (personId, input) => run(() => api.giveCondition(worldId, personId, { ...input, storyId })),
    cards: () => api.tags(worldId).then((t) => t.cards),
    end: (conditionId, reason) => run(() => api.endCondition(worldId, conditionId, reason, storyId)),
    remove: (conditionId) => run(() => api.removeCondition(worldId, conditionId)),
    said: error,
  };

  if (!list) return error ? <Notice>{error}</Notice> : <Loading what="their tags" />;
  const theirs = list.filter((c) => c.personId === person.id);
  return (
    <section className="section" data-tags-of={person.name}>
      <p className="muted">
        A tag changes how {person.name} acts until it ends: hurt, jealous, afraid of something. Press one to read it, end it or take it away.
      </p>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {theirs.length === 0 && <p className="fine">No tags now.</p>}
      <ConditionChips person={person} isPlayer={person.role === "player"} conditions={theirs} busy={busy} actions={actions} />
    </section>
  );
}

// ---- inventory ----------------------------------------------------------------------------

/** What the rule book counts on them, in a world played by it: things with how many, and their coins. */
function BookGoods({ worldId, person }: { worldId: string; person: Person }) {
  const [goods, setGoods] = useState<Goods | null>(null);
  const [changing, setChanging] = useState(false);
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    let gone = false;
    api
      .goods(worldId, person.id)
      .then((g) => !gone && setGoods(g))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [worldId, person.id, stamp]);
  if (!goods) return null;
  return (
    <div className="held" data-held="book">
      <h4>Counted by the rule book</h4>
      {noGoods(goods) ? (
        <p className="fine">Nothing is counted yet.</p>
      ) : (
        <>
          <ul className="web-links">
            {goods.things.map((t) => (
              <li key={t.name}>
                <span>{thingWords(t)}</span>
              </li>
            ))}
          </ul>
          <p data-goods-coins-of={person.name}>Coins: {coinWords(goods.copper)}</p>
        </>
      )}
      <div className="row">
        <Button small onClick={() => setChanging(true)} data-goods-change={person.name}>
          Change what is counted
        </Button>
      </div>
      {changing && (
        <PersonGoods
          worldId={worldId}
          person={person}
          onClose={() => {
            setChanging(false);
            setStamp((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

export function PersonInventory({ world, person, byBook, onChanged }: { world: WorldDetail; person: Person; byBook: boolean; onChanged: () => void }) {
  return (
    <>
      <Belongings world={world} of={person} onChanged={onChanged} />
      {byBook && <BookGoods worldId={world.id} person={person} />}
    </>
  );
}

// ---- quests -------------------------------------------------------------------------------

export function PersonQuests({ world, person, storyId, count, onChanged }: { world: WorldDetail; person: Person; storyId: number | null; count: number | undefined; onChanged: () => void }) {
  const stories = storiesOf(world, storyId);
  if (stories.length === 0) return <p className="muted">This world has no story yet. What is owed, promised and aimed for is listed here once one is played.</p>;
  if (storyId !== null) return <Quests worldId={world.id} storyId={storyId} of={person} onChanged={onChanged} />;
  return (
    <>
      <p className="muted">What is owed, promised and aimed for with {person.name}, in every story of this world. A story with nothing for them is left out.</p>
      {stories.map((s) => (
        <Quests key={s.id} worldId={world.id} storyId={s.id} of={person} storyTitle={s.title} quiet onChanged={onChanged} />
      ))}
      {count === 0 && <p className="fine">Nothing is open in any story.</p>}
    </>
  );
}

// ---- memory -------------------------------------------------------------------------------

/** A part that is only read when it is opened, so that nothing is fetched for a fold nobody looks in. */
function Fold({ name, id, open, children }: { name: string; id: string; open?: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(open === true);
  return (
    <details className="section person-fold" data-fold={id} open={open} onToggle={(e) => e.currentTarget.open && setSeen(true)}>
      <summary>{name}</summary>
      {seen && children}
    </details>
  );
}

export function PersonMemory({
  world,
  person,
  storyId,
  told,
  onChanged,
}: {
  world: WorldDetail;
  person: Person;
  storyId: number | null;
  /** The page was opened at what they told you: that fold is open from the start. */
  told: boolean;
  onChanged: () => void;
}) {
  const stories = storiesOf(world, storyId);
  const of = { id: person.id, name: person.name };
  // The stories they are played in: there, what they were told is theirs to look through.
  const mine = stories.filter((s) => s.playerId === person.id);
  return (
    <>
      <Memory worldId={world.id} of={{ ...of, by: "about" }} onChanged={onChanged} />
      {person.role === "cast" && (
        <Fold name={`What ${person.name} told you`} id="told" open={told}>
          <p className="fine">Their word, not a fact. You can read them once, as they say it, while they are still in the scene.</p>
          {stories.length === 0 && <p className="muted">This world has no story yet.</p>}
          {storyId !== null ? (
            <Heard worldId={world.id} storyId={storyId} of={of} />
          ) : (
            stories.map((s) => <Heard key={s.id} worldId={world.id} storyId={s.id} of={of} storyTitle={s.title} quiet />)
          )}
        </Fold>
      )}
      {mine.length > 0 && (
        <Fold name={`What ${person.name} has been told`} id="told" open={told}>
          <p className="fine">
            Everything someone told {person.name}. It is their word, not a fact. You can read a person once, as they say it, while they are still in the scene: the app rolls, and tells you only how
            they seemed.
          </p>
          {mine.map((s) => (
            <Heard key={s.id} worldId={world.id} storyId={s.id} mine storyTitle={mine.length > 1 ? s.title : undefined} quiet={mine.length > 1} />
          ))}
        </Fold>
      )}
      <Fold name={`What ${person.name} knows`} id="knows">
        <Memory worldId={world.id} of={{ ...of, by: "knows" }} onChanged={onChanged} />
      </Fold>
    </>
  );
}

// ---- reputation ---------------------------------------------------------------------------

export function PersonWord({ world, person, storyId }: { world: WorldDetail; person: Person; storyId: number | null }) {
  const stories = playedIn(world, person.id, storyId);
  if (stories.length === 0) return <p className="muted">{person.name} has not been played in a story yet, so nobody has heard of them.</p>;
  return (
    <>
      {stories.map((s) => (
        <section key={s.id} className="section" data-word-of={s.title}>
          {stories.length > 1 && (
            <div className="section-head">
              <h4>In “{s.title}”</h4>
            </div>
          )}
          <WordOfYou worldId={world.id} storyId={s.id} stamp="" bare />
        </section>
      ))}
    </>
  );
}

// ---- knives -------------------------------------------------------------------------------

/** Their Knives: true things that could be turned against them. Evil works from these. */
export function PersonKnives({ world, person, onChanged }: { world: WorldDetail; person: Person; onChanged: () => void }) {
  const [knives, setKnives] = useState<Blade[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Blade | "new" | null>(null);
  useEffect(() => {
    let gone = false;
    api
      .material(world.id)
      .then((m) => !gone && setKnives(m.knives))
      .catch((err: unknown) => !gone && setError(messageOf(err)));
    return () => {
      gone = true;
    };
  }, [world.id]);
  if (!knives) return error ? <Notice>{error}</Notice> : <Loading what="their Knives" />;
  const theirs = knives.filter((k) => k.personId === person.id);
  return (
    <section className="section" data-knives-of={person.name}>
      <div className="section-head">
        <h4>Knives</h4>
        <Button small onClick={() => setEditing("new")}>
          Add a Knife
        </Button>
      </div>
      <p className="fine">
        A Knife is one true thing about {person.name} that could be turned against them: a debt, an enemy, a weakness, a wrong they did. Evil works from these, in{" "}
        <a href={href.settings("heads")}>Settings, under Evil and Chaos</a>.
      </p>
      {theirs.length === 0 ? (
        <p className="muted">No Knives on {person.name}.</p>
      ) : (
        <ul className="memory-list">
          {theirs.map((k) => (
            <li key={k.id} className="card" data-knife={k.id}>
              <div className="fact-top">
                <p className="fact-text">{k.text}</p>
                <Button small onClick={() => setEditing(k)}>
                  Change
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <KnifeForm
          world={world}
          existing={editing === "new" ? undefined : editing}
          on={person.id}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setEditing(null);
            setKnives(next.knives);
            onChanged();
          }}
        />
      )}
    </section>
  );
}
