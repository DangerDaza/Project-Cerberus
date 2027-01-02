// Playing by the rule book, the Full way: opponents from the book, and how
// hard the fight is by the book's own sums. Both live inside the Fight screen.
//
// The reading is worked out here from the sheets the play screen already
// has. It is shown to the player and never sent to the narrator.
//
// "Fill in from the story" asks an AI once, when it is pressed, which stat
// blocks the latest of the story calls for and how many. Its answer becomes
// lines of the same list, to be changed or left out like any other. Nobody is
// brought in until the player presses the button for that.

import { useEffect, useRef, useState } from "react";
import {
  OPPONENTS_MOST,
  encounterWords,
  leftOutWords,
  readEncounter,
  filledWords,
  withFilled,
  type OpponentsFilled,
  type OpponentsRequest,
  type PickedOpponent,
  type Sided,
} from "../../shared/rulebook-encounter.ts";
import { gmChoice } from "../../shared/rulebook-gm-choice.ts";
import type { RuleHit } from "../../shared/rulebook.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Notice, NumberInput } from "../ui.tsx";

/** How hard the fight is by the book, in words, with what the book warns of and who was left out of the sums. */
export function EncounterLine({ withYou, againstYou }: { withYou: readonly Sided[]; againstYou: readonly Sided[] }) {
  if (againstYou.length === 0) return null;
  const e = readEncounter(withYou, againstYou);
  const leftOut = leftOutWords(e);
  return (
    <div className="encounter" data-encounter={e.reading ?? "none"}>
      <p className="fine encounter-words">{encounterWords(e)}</p>
      {e.warnings.map((w) => (
        <p className="fine encounter-warning" key={w} data-encounter-warning>
          {w}
        </p>
      ))}
      {leftOut && (
        <p className="fine encounter-left-out" data-encounter-left-out>
          {leftOut}
        </p>
      )}
    </div>
  );
}

/**
 * The same reading for whoever is in the fight already, folded away until it
 * is asked for. The list above it says how others stand in words and never in
 * numbers, and this names what they are worth: it would tell the player what
 * the stranger across the table is before the story has.
 */
export function HowHard({ withYou, againstYou }: { withYou: readonly Sided[]; againstYou: readonly Sided[] }) {
  if (againstYou.length === 0) return null;
  return (
    <details className="fight-join" data-how-hard>
      <summary>How hard this fight is by the rule book</summary>
      <EncounterLine withYou={withYou} againstYou={againstYou} />
    </details>
  );
}

/**
 * "Opponents from the rule book": look a stat block up by name, say how many,
 * see how the fight would read with them in it, and bring them in.
 */
export function Opponents({
  withYou,
  againstYou,
  fightOn,
  working,
  onBring,
  onFill,
}: {
  withYou: readonly Sided[];
  againstYou: readonly Sided[];
  fightOn: boolean;
  working: boolean;
  onBring: (input: OpponentsRequest) => Promise<boolean>;
  /** Asks an AI which stat blocks the latest of the story calls for. Left out, the panel does not offer it. */
  onFill?: () => Promise<OpponentsFilled>;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<RuleHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);
  const [picked, setPicked] = useState<PickedOpponent[]>([]);
  // Filling in from the story: asked for, then said under the button until it is asked again.
  const [fill, setFill] = useState<{ said: string } | { error: string } | "asking" | null>(null);
  // The list as it stands when the answer arrives, which can be later than the press.
  const pickedNow = useRef(picked);
  pickedNow.current = picked;

  function fillIn(): void {
    if (!onFill || fill === "asking") return;
    setFill("asking");
    onFill()
      .then((filled) => {
        const next = withFilled(pickedNow.current, filled);
        setPicked(next.list);
        setFill({ said: filledWords(filled, next.kept, next.over) });
      })
      .catch((err: unknown) => setFill({ error: messageOf(err) }));
  }

  useEffect(() => {
    const wanted = q.trim();
    if (wanted.length < 2) {
      setHits(null);
      return;
    }
    let gone = false;
    const timer = window.setTimeout(() => {
      api
        .rulebookSearch(wanted, "creature")
        .then((found) => {
          if (gone) return;
          // A name is what was typed here: stat blocks whose name holds every word come alone, the rest only when none does.
          const words = wanted.toLowerCase().split(/\s+/);
          const byName = found.filter((h) => words.every((w) => h.name.toLowerCase().includes(w)));
          setHits((byName.length > 0 ? byName : found).slice(0, 12));
          setError(null);
        })
        .catch((err: unknown) => {
          if (!gone) setError(messageOf(err));
        });
    }, 180);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [q]);

  const total = picked.reduce((n, p) => n + p.count, 0);

  function take(hit: RuleHit): void {
    const already = picked.find((p) => p.id === hit.id);
    if (already) {
      setCount(hit.id, already.count + 1);
      setQ("");
      setHits(null);
      return;
    }
    setTaking(true);
    api
      .rulebookEntry(hit.id)
      .then((view) => {
        if (view.entry.kind !== "creature") throw new Error("That is not one of the book's stat blocks.");
        const c = view.entry.challenge;
        const challenge = c.rating !== undefined && c.xp !== undefined ? { rating: c.rating, xp: c.xp } : null;
        setPicked((list) => [...list, { id: view.entry.id, name: view.entry.name, challenge, count: 1 }]);
        setQ("");
        setHits(null);
        setError(null);
      })
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setTaking(false));
  }

  function setCount(id: string, count: number): void {
    const others = total - (picked.find((p) => p.id === id)?.count ?? 0);
    const most = Math.max(1, OPPONENTS_MOST - others);
    setPicked((list) => list.map((p) => (p.id === id ? { ...p, count: Math.min(most, Math.max(1, Math.round(count) || 1)) } : p)));
  }

  function bring(): void {
    if (picked.length === 0) return;
    void onBring({ list: picked.map((p) => ({ id: p.id, count: p.count, ...(p.choice ? { choice: p.choice } : {}) })) }).then((ok) => {
      if (ok) setPicked([]);
    });
  }

  // How the fight would read with these in it, beside whoever is against you already.
  const coming: Sided[] = picked.flatMap((p) => Array.from({ length: p.count }, () => ({ name: p.name, level: null, challenge: p.challenge })));

  return (
    <details className="fight-join opponents" data-opponents>
      <summary>Opponents from the rule book</summary>
      {onFill && (
        <div className="opponents-fill" data-opponents-fill>
          <div className="row">
            <Button onClick={fillIn} disabled={working || fill === "asking"} data-opponents-fill-button>
              {fill === "asking" ? "Reading the story…" : "Fill in from the story"}
            </Button>
          </div>
          {fill !== null && fill !== "asking" && "error" in fill ? (
            <Notice>{fill.error}</Notice>
          ) : (
            <p className="fine" role="status" data-opponents-filled={fill !== null && fill !== "asking" ? "" : undefined}>
              {fill !== null && fill !== "asking"
                ? fill.said
                : "Asks the AI once to read the latest of the story and name who you are up against, from the rule book's stat blocks. Nobody is brought in until you say so."}
            </p>
          )}
        </div>
      )}
      <Field
        label="Look up a stat block"
        hint={`A name from the rule book, such as Bandit, Wolf or Ogre. Each one brought in has the stat block's sheet, comes into the scene, and ${
          fightOn ? "joins the fight against you" : "can be put in the fight below"
        }. This world's Characters page keeps them apart, under Enemies from fights.`}
      >
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          // It stands in the form that starts a fight, and Enter in a search is not that.
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
          placeholder="A name from the rule book"
          autoComplete="off"
        />
      </Field>
      {error && <Notice>{error}</Notice>}
      {hits && hits.length === 0 && <p className="muted">The rule book has no stat block by that name.</p>}
      {hits && hits.length > 0 && (
        <div className="chip-row sheet-hits" role="group" aria-label="Stat blocks in the rule book">
          {hits.map((h) => (
            <button key={h.id} type="button" className="chip sheet-hit" disabled={taking || total >= OPPONENTS_MOST} onClick={() => take(h)}>
              {h.name}
              <span className="fine"> page {h.page}</span>
            </button>
          ))}
        </div>
      )}
      {picked.length > 0 && (
        <>
          <div className="opponents-list" role="group" aria-label="Opponents to bring in">
            {picked.map((p) => (
              <div className="opponents-row" key={p.id} data-opponent={p.name}>
                <span className="opponents-name">
                  {p.name}
                  <span className="fine">
                    {" "}
                    {p.challenge ? `Challenge ${p.challenge.rating}, ${p.challenge.xp.toLocaleString("en-US")} XP each` : "no Challenge Rating in the book"}
                  </span>
                  {p.why !== undefined && (
                    <span className="fine opponents-why" data-opponent-why>
                      {p.why ? `From the story: ${p.why}.` : "From the story."}
                    </span>
                  )}
                </span>
                <NumberInput aria-label={`How many of ${p.name}`} value={p.count} min={1} max={Math.max(1, OPPONENTS_MOST - (total - p.count))} onChange={(n) => setCount(p.id, n)} />
                <Button look="quiet" small aria-label={`Leave ${p.name} out`} onClick={() => setPicked((list) => list.filter((x) => x.id !== p.id))}>
                  Leave out
                </Button>
                {gmChoice(p.id) && (
                  <select
                    className="opponents-choice"
                    aria-label={`${gmChoice(p.id)!.label}, for ${p.name}`}
                    value={p.choice ?? ""}
                    onChange={(e) => setPicked((list) => list.map((x) => (x.id === p.id ? { ...x, choice: e.target.value } : x)))}
                    data-opponent-choice
                  >
                    <option value="">{gmChoice(p.id)!.label}: the app picks</option>
                    {gmChoice(p.id)!.options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
          <EncounterLine withYou={withYou} againstYou={[...againstYou, ...coming]} />
          <div className="row">
            <Button look="primary" disabled={working} onClick={bring} data-opponents-bring>
              {total === 1 ? "Bring it in" : `Bring all ${total} in`}
            </Button>
          </div>
        </>
      )}
    </details>
  );
}
