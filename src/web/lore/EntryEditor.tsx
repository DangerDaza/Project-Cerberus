// The third panel: one entry, with everything about it that can be set.
//
// Nothing here has a Save button. What is typed is kept at once in this
// panel's own copy, handed to the page, and written a moment after the last
// keystroke (LorePage.tsx). The copy is never overwritten by what comes back
// while the entry is open, so a word is never changed under the hand that is
// typing it.

import { useEffect, useState } from "react";
import type { LoreAlsoRule, LoreBook, LoreEntry, LoreFields, LoreKind, LoreKnown, LorePlace, LoreSince, LoreTouch, LoreView, LoreWho } from "../../shared/lore.ts";
import { LORE_LIMITS, LORE_SINCE_LIMITS, aboutTokens, entryName, isPattern, keysFromText, keysToText } from "../../shared/lore.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { messageOf } from "../api.ts";
import { count } from "../lib.ts";
import { Button, Field } from "../ui.tsx";
import { loreApi } from "./api.ts";
import { Check, NumberBox, PeoplePick, WorldOr, href } from "./pieces.tsx";

/** Why a line under "Since then" is not told, where it is not. */
const SINCE_STATE: Record<LoreSince["state"], string> = {
  told: "",
  ended: "The story has moved on again, so it is not told",
  undone: "Its reply was undone, so it is not told",
  away: "Its story is deleted for now, so it is not told",
};

/** Where the page is with writing down what was typed. */
export type SaveState = { at: "idle" | "waiting" | "saving" | "saved" } | { at: "failed"; error: string };

const ALSO_WORDS: Record<LoreAlsoRule, string> = {
  any: "At least one of these too",
  all: "Every one of these too",
  none: "None of these",
  notAll: "Not every one of these",
};

const PLACE_WORDS: Record<LorePlace, string> = {
  reply: "With the notes for this reply, ahead of memory",
  last: "Last of all, just before the narrator writes",
  world: "With the world's own description",
};

const KNOWN_WORDS: Record<LoreKnown, string> = {
  all: "Anyone might know it",
  some: "Only the people ticked below",
  none: "Nobody in the story: it is for the narrator alone",
};

const WHO_WORDS: Record<LoreWho, string> = {
  any: "Whoever is in the scene",
  only: "Only while one of the people ticked is in the scene",
  never: "Never while one of the people ticked is in the scene",
};

const KIND_WORDS: Record<LoreKind, string> = {
  send: "A reply to what the player did",
  continue: "The scene carried on",
  again: "Another version of a reply",
};

function fieldsOf(e: LoreEntry): LoreFields {
  const { id: _id, bookId: _book, uid: _uid, sort: _sort, tokens: _tokens, kept: _kept, updatedAt: _at, ...fields } = e;
  return fields;
}

export function EntryEditor({
  worldId,
  entry,
  book,
  books,
  view,
  save,
  onChange,
  onRetry,
  onDuplicate,
  onMove,
  onDelete,
  onShift,
}: {
  worldId: string;
  entry: LoreEntry;
  book: LoreBook;
  /** Every book of the world, for moving the entry to another. */
  books: LoreBook[];
  view: LoreView;
  save: SaveState;
  onChange: (change: Partial<LoreFields>) => void;
  onRetry: () => void;
  onDuplicate: () => void;
  onMove: (bookId: number) => void;
  onDelete: () => void;
  /** Move it one line up or down in the book's own list. Left out where that list is not what is showing. */
  onShift?: (by: -1 | 1) => void;
}) {
  const [d, setD] = useState<LoreFields>(() => fieldsOf(entry));
  const [keysText, setKeysText] = useState(() => keysToText(entry.keys));
  const [alsoText, setAlsoText] = useState(() => keysToText(entry.alsoKeys));
  const [groupsText, setGroupsText] = useState(() => entry.groups.join(", "));
  const [touches, setTouches] = useState<LoreTouch[] | null>(null);
  const [touchError, setTouchError] = useState<string | null>(null);
  // The lines under the entry that say what a story has changed since it was written.
  const [since, setSince] = useState<LoreSince[]>([]);
  const [sinceError, setSinceError] = useState<string | null>(null);
  const [newLine, setNewLine] = useState("");
  const [newDate, setNewDate] = useState("");
  const keepsUp = view.settings.sinceThen;
  const sinceCall = (call: Promise<{ since: LoreSince[] }>, then?: () => void): void => {
    setSinceError(null);
    call
      .then((r) => {
        setSince(r.since);
        then?.();
      })
      .catch((err: unknown) => setSinceError(messageOf(err)));
  };

  const set = (change: Partial<LoreFields>): void => {
    setD((was) => ({ ...was, ...change }));
    onChange(change);
  };

  // What memory holds that touches this entry, so a clash can be seen while the entry is in front of you.
  useEffect(() => {
    let gone = false;
    setTouches(null);
    setTouchError(null);
    setSince([]);
    setSinceError(null);
    setNewLine("");
    setNewDate("");
    loreApi
      .touches(worldId, entry.id)
      .then((r) => {
        if (gone) return;
        setTouches(r.touches);
        setSince(r.since);
      })
      .catch((err: unknown) => {
        if (!gone) setTouchError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [worldId, entry.id]);

  const tokens = aboutTokens(d.content);
  const others = books.filter((b) => b.id !== book.id);
  const patterns = d.keys.filter(isPattern).length;
  // The same questions the server asks (lore/match.ts), as far as this panel can tell them.
  const staysWithWorld =
    d.always &&
    d.chance >= 100 &&
    d.who === "any" &&
    d.known !== "some" &&
    d.sticky === 0 &&
    d.cooldown === 0 &&
    d.delay === 0 &&
    d.groups.length === 0 &&
    d.kinds.length === 0 &&
    d.onlyByOthers === 0 &&
    !book.links.every((l) => l.kind === "person");
  const meaningNote = !view.meaningOn
    ? "Search by meaning is switched off in Settings, so nothing is found that way yet."
    : view.settings.meaning === "all"
      ? "This world already looks for every entry by meaning."
      : view.settings.meaning === "off"
        ? "Finding by meaning is switched off for this world's books."
        : "";

  return (
    <div className="lore-editor" data-entry-editor={entry.id}>
      <a className="lore-back" href={href.lore(worldId, book.id)}>
        {book.name}
      </a>
      <div className="lore-panel-head">
        <h2>{entryName(d)}</h2>
        <p className="fine" role="status" data-save={save.at}>
          {save.at === "failed" ? (
            <>
              Not saved: {save.error}{" "}
              <Button small onClick={onRetry}>
                Try again
              </Button>
            </>
          ) : save.at === "waiting" || save.at === "saving" ? (
            "Saving"
          ) : save.at === "saved" ? (
            "Saved"
          ) : (
            "Saved as you type"
          )}
        </p>
      </div>
      <div className="row lore-words">
        <Button small onClick={onDuplicate}>
          Duplicate
        </Button>
        {onShift && (
          <>
            <Button small onClick={() => onShift(-1)}>
              Move up
            </Button>
            <Button small onClick={() => onShift(1)}>
              Move down
            </Button>
          </>
        )}
        <Button small look="danger" onClick={onDelete}>
          Delete
        </Button>
        {others.length > 0 && (
          <select
            className="lore-move"
            aria-label="Move to another book"
            value=""
            onChange={(e) => {
              const to = Number(e.target.value);
              if (to > 0) onMove(to);
            }}
          >
            <option value="">Move to another book</option>
            {others.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="form">
        <Check checked={d.enabled} onChange={(enabled) => set({ enabled })}>
          Switched on
        </Check>

        <Field label="Title" hint="For finding it again. The narrator is never sent it.">
          <input type="text" value={d.title} maxLength={LORE_LIMITS.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>

        <Field label="When it is told">
          <select value={d.always ? "always" : "keys"} onChange={(e) => set({ always: e.target.value === "always" })}>
            <option value="keys">When one of its keywords comes up</option>
            <option value="always">With every reply</option>
          </select>
        </Field>

        <Field
          label="Keywords"
          hint={
            d.always
              ? "It is told with every reply, so it needs none."
              : `Any one of them, in what was just said, brings it in. Put a comma between them. A keyword written /like this/i is a pattern.${patterns > 0 ? ` ${patterns === 1 ? "One is" : `${patterns} are`} a pattern.` : ""}`
          }
        >
          <input
            type="text"
            value={keysText}
            placeholder="the old king, crown, /thrones?/i"
            onChange={(e) => {
              setKeysText(e.target.value);
              set({ keys: keysFromText(e.target.value) });
            }}
          />
        </Field>

        <div className="form-two">
          <Field label="Only if" hint="A second list that narrows it. Leave it empty to go by the keywords alone.">
            <input
              type="text"
              value={alsoText}
              onChange={(e) => {
                setAlsoText(e.target.value);
                set({ alsoKeys: keysFromText(e.target.value) });
              }}
            />
          </Field>
          <Field label="How the second list counts">
            <select value={d.alsoRule} onChange={(e) => set({ alsoRule: e.target.value as LoreAlsoRule })}>
              {(Object.keys(ALSO_WORDS) as LoreAlsoRule[]).map((rule) => (
                <option key={rule} value={rule}>
                  {ALSO_WORDS[rule]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div>
          <Check checked={d.byMeaning} onChange={(byMeaning) => set({ byMeaning })}>
            Also when what was said means nearly the same
          </Check>
          {meaningNote && <p className="field-hint">{meaningNote}</p>}
        </div>

        <Field label="What it says" hint={`About ${count(tokens)} tokens. This is what the narrator is told, and nothing else of the entry is.`}>
          <textarea className="lore-content" value={d.content} maxLength={LORE_LIMITS.content} rows={9} onChange={(e) => set({ content: e.target.value })} />
        </Field>

        <Field
          label="Where it is told"
          hint={
            d.place === "world"
              ? staysWithWorld
                ? "It stays with the world's description, which is re-read at the cheaper price while nothing in it changes. Text that changes from reply to reply, such as a dice roll written into it, is told with the notes for the reply instead."
                : "Only an entry that is told with every reply, to everyone, with nothing left to chance or timing, in a book that is not for one person only, stays there. This one is told with the notes for the reply instead."
              : undefined
          }
        >
          <select value={d.place} onChange={(e) => set({ place: e.target.value as LorePlace })}>
            {(Object.keys(PLACE_WORDS) as LorePlace[]).map((place) => (
              <option key={place} value={place}>
                {PLACE_WORDS[place]}
              </option>
            ))}
          </select>
        </Field>

        <div className="form-two">
          <NumberBox
            label="Order"
            value={d.order}
            min={-1_000_000}
            max={1_000_000}
            onChange={(order) => order !== null && set({ order })}
            hint="Among entries told in the same place, a higher number is told later, and wins when room runs short."
          />
          <NumberBox label="Chance out of 100" value={d.chance} min={0} max={100} onChange={(chance) => chance !== null && set({ chance })} hint="How often it is told when it would be." />
        </div>

        <Field label="Who knows it" hint={d.known === "all" ? undefined : "The narrator is told who knows it, so that nobody else speaks of it."}>
          <select value={d.known} onChange={(e) => set({ known: e.target.value as LoreKnown })}>
            {(Object.keys(KNOWN_WORDS) as LoreKnown[]).map((known) => (
              <option key={known} value={known}>
                {KNOWN_WORDS[known]}
              </option>
            ))}
          </select>
        </Field>
        {d.known === "some" && <PeoplePick legend="The people who know it" people={view.people} gone={view.gone.people} picked={d.knowerIds} onChange={(knowerIds) => set({ knowerIds })} />}

        <Field label="Who has to be there">
          <select value={d.who} onChange={(e) => set({ who: e.target.value as LoreWho })}>
            {(Object.keys(WHO_WORDS) as LoreWho[]).map((who) => (
              <option key={who} value={who}>
                {WHO_WORDS[who]}
              </option>
            ))}
          </select>
        </Field>
        {d.who !== "any" && <PeoplePick legend="Those people" people={view.people} gone={view.gone.people} picked={d.whoIds} onChange={(whoIds) => set({ whoIds })} />}
        {d.whoMissing.length > 0 && (
          <p className="fine">
            Its file also names {d.whoMissing.join(", ")}, who {d.whoMissing.length === 1 ? "is" : "are"} nobody in this world. The {d.whoMissing.length === 1 ? "name is" : "names are"} kept and
            go back out with the book.{" "}
            <Button small onClick={() => set({ whoMissing: [] })}>
              Forget {d.whoMissing.length === 1 ? "it" : "them"}
            </Button>
          </p>
        )}

        <details className="lore-fold">
          <summary>Groups and timing</summary>
          <div className="form">
            <Field label="Groups" hint="Entries that share a group compete, and only one of them is told. Put a comma between groups.">
              <input
                type="text"
                value={groupsText}
                onChange={(e) => {
                  setGroupsText(e.target.value);
                  set({
                    groups: e.target.value
                      .split(",")
                      .map((g) => g.trim())
                      .filter(Boolean),
                  });
                }}
              />
            </Field>
            <div className="form-two">
              <NumberBox
                label="Weight in its group"
                value={d.groupWeight}
                min={1}
                max={1_000_000}
                onChange={(groupWeight) => groupWeight !== null && set({ groupWeight })}
                hint="The heavier it is, the likelier the dice pick it."
              />
              <WorldOr label="Keep the entries with the most keywords found" value={d.groupScoring} world={view.settings.groupScoring} onChange={(groupScoring) => set({ groupScoring })} />
            </div>
            <Check checked={d.groupFirst} onChange={(groupFirst) => set({ groupFirst })}>
              In its group the highest order wins, with no dice
            </Check>
            <div className="form-two">
              <NumberBox label="Stays for" value={d.sticky} min={0} max={100_000} onChange={(sticky) => sticky !== null && set({ sticky })} hint="Once told, it is told for this many more messages. 0 for none." />
              <NumberBox
                label="Rests for"
                value={d.cooldown}
                min={0}
                max={100_000}
                onChange={(cooldown) => cooldown !== null && set({ cooldown })}
                hint="After it was told, it cannot come up for this many messages. 0 for none."
              />
            </div>
            <NumberBox label="Not before" value={d.delay} min={0} max={100_000} onChange={(delay) => delay !== null && set({ delay })} hint="It cannot come up until the story has this many messages. 0 for none." />
          </div>
        </details>

        <details className="lore-fold">
          <summary>Entries bringing in entries</summary>
          <div className="form">
            <p className="fine">
              {view.settings.recursive
                ? "The text of an entry that is told is looked through for the keywords of the others."
                : "This is switched off for the world under “How books are read”, so these three do nothing yet."}
            </p>
            <Check checked={d.notByOthers} onChange={(notByOthers) => set({ notByOthers })}>
              Other entries cannot bring this one in
            </Check>
            <Check checked={d.bringsNoOthers} onChange={(bringsNoOthers) => set({ bringsNoOthers })}>
              This one brings no others in
            </Check>
            <NumberBox
              label="Only another entry can bring it in"
              value={d.onlyByOthers}
              min={0}
              max={1000}
              onChange={(onlyByOthers) => onlyByOthers !== null && set({ onlyByOthers })}
              hint="0 for no. Otherwise its level: the lowest level is looked at first."
            />
          </div>
        </details>

        <details className="lore-fold">
          <summary>How its keywords are looked for</summary>
          <div className="form">
            <div className="form-two">
              <NumberBox
                label="Messages looked at"
                value={d.scanDepth}
                min={0}
                max={200}
                blank={`as this world has it (${view.settings.scanDepth})`}
                onChange={(scanDepth) => set({ scanDepth })}
                hint="How many of the last messages count. Leave it empty to go by the world's setting."
              />
              <WorldOr label="Capitals matter" value={d.caseSensitive} world={view.settings.caseSensitive} onChange={(caseSensitive) => set({ caseSensitive })} />
            </div>
            <WorldOr label="Whole words only" value={d.wholeWords} world={view.settings.wholeWords} onChange={(wholeWords) => set({ wholeWords })} />
            <Check checked={d.lookAtPlayer} onChange={(lookAtPlayer) => set({ lookAtPlayer })}>
              Also look in the card of the player's character
            </Check>
            <Check checked={d.lookAtCast} onChange={(lookAtCast) => set({ lookAtCast })}>
              Also look in the cards of the other people in the scene
            </Check>
            <Check checked={d.lookAtWorld} onChange={(lookAtWorld) => set({ lookAtWorld })}>
              Also look in what the world and the story's opening say
            </Check>
            <Check checked={d.ignoreBudget} onChange={(ignoreBudget) => set({ ignoreBudget })}>
              Tell it even when the room for lore is used up
            </Check>
            <fieldset className="lore-people">
              <legend className="field-label">The kinds of reply it is for</legend>
              <div className="pick-list">
                {(Object.keys(KIND_WORDS) as LoreKind[]).map((kind) => (
                  <label key={kind} className="pick">
                    <input
                      type="checkbox"
                      checked={d.kinds.includes(kind)}
                      onChange={(e) => set({ kinds: (Object.keys(KIND_WORDS) as LoreKind[]).filter((k) => (k === kind ? e.target.checked : d.kinds.includes(k))) })}
                    />
                    <span>{KIND_WORDS[kind]}</span>
                  </label>
                ))}
              </div>
              <p className="field-hint">With none ticked it is for every kind.</p>
            </fieldset>
          </div>
        </details>

        {entry.kept.length > 0 && (
          <details className="lore-fold" data-kept>
            <summary>Kept from its file ({entry.kept.length})</summary>
            <p className="fine">Its file says these things too. Cerberus keeps them and writes them back out with the book, and does not act on them.</p>
            <ul className="lore-kept">
              {entry.kept.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </details>
        )}

        {keepsUp && (
          <section className="lore-touches lore-since" aria-label="Since then">
            <h4>Since then</h4>
            <p className="fine">
              What a story has changed since this was written. The entry's own words stay as they are. These lines are told with it, as how things stand now, to every story of this world whose clock has
              reached their date.
            </p>
            {since.length === 0 ? (
              <p className="fine">Nothing yet.</p>
            ) : (
              <ul className="lore-kept">
                {since.map((line) => (
                  <li key={line.id} data-ended={line.state === "told" ? undefined : ""} data-since={line.state}>
                    {line.text}
                    <small>
                      {[line.since ? `Since ${formatStoryTime(line.since)}` : "Whenever a story is set", line.storyTitle ? `From “${line.storyTitle}”` : "", SINCE_STATE[line.state]].filter(Boolean).join(". ")}
                    </small>
                    <Button small onClick={() => sinceCall(loreApi.deleteSince(worldId, line.id))}>
                      Take this line away
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <Field label="What has changed" hint="One plain sentence, as it stands now. A note from the stories can be put here with its own button, below.">
              <input type="text" value={newLine} maxLength={LORE_SINCE_LIMITS.text} onChange={(e) => setNewLine(e.target.value)} />
            </Field>
            <Field label="Since when, by the story's clock" hint="Like 1811-05-14T08:20, or words. Empty for whenever a story is set.">
              <input type="text" value={newDate} maxLength={LORE_SINCE_LIMITS.since} onChange={(e) => setNewDate(e.target.value)} />
            </Field>
            <div className="row lore-words">
              <Button
                small
                disabled={!newLine.trim()}
                onClick={() =>
                  sinceCall(loreApi.addSince(worldId, entry.id, { text: newLine, since: newDate }), () => {
                    setNewLine("");
                    setNewDate("");
                  })
                }
              >
                Add this line
              </Button>
            </div>
            {sinceError && (
              <p className="fine" role="alert">
                {sinceError}
              </p>
            )}
          </section>
        )}

        <section className="lore-touches" aria-label="What memory says">
          <h4>What memory says</h4>
          {touchError ? (
            <p className="fine">{touchError}</p>
          ) : touches === null ? (
            <p className="fine">Looking.</p>
          ) : touches.length === 0 ? (
            <p className="fine">No note in memory mentions its keywords yet.</p>
          ) : (
            <>
              <p className="fine">
                These notes from the stories mention its keywords. A book says how things were before any story began; where a note says otherwise, the narrator is told the story is right.
              </p>
              <ul className="lore-kept">
                {touches.map((t) => (
                  <li key={t.factId} data-ended={t.ended ? "" : undefined}>
                    {t.text}
                    <small>{[t.storyTitle, t.since, t.ended ? "no longer so" : ""].filter(Boolean).join(", ")}</small>
                    {keepsUp &&
                      !t.ended &&
                      (since.some((line) => line.factId === t.factId) ? (
                        <small>It is under “Since then”.</small>
                      ) : (
                        <Button small onClick={() => sinceCall(loreApi.addSince(worldId, entry.id, { factId: t.factId }))}>
                          Put this under “Since then”
                        </Button>
                      ))}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
