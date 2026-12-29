// Playing by the rule book, the Full way: resting. The screen over the story
// that takes a Short Rest or a Long Rest, and the line a rest leaves in the
// story. The app does the rolling; this only asks for it and says what a rest
// will do beforehand.

import { useState, type FormEvent } from "react";
import { fillRest } from "../../shared/rulebook-openings.ts";
import { signed, type RulebookPlay } from "../../shared/rulebook-play.ts";
import { KEEPS_LABEL, easedPlan, restNumbers, restPlan, type RestKind, type RestRequest } from "../../shared/rulebook-rest.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { Button } from "../ui.tsx";
import { Pick } from "./Filled.tsx";

const KINDS: readonly { id: RestKind; name: string }[] = [
  { id: "short", name: "Short Rest: an hour" },
  { id: "long", name: "Long Rest: eight hours" },
];

const listed = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The Rest screen over the story. It opens with everyone who can rest, the rest the hour calls for and the dice that would make them whole. */
export function RestForm({
  book,
  line,
  storyTime,
  onRest,
  onClose,
}: {
  book: RulebookPlay;
  line: string;
  storyTime: string;
  onRest: (input: RestRequest) => Promise<boolean>;
  onClose: () => void;
}) {
  const people = book.rest ?? [];
  const [filled] = useState(() => fillRest(people, { line, storyTime }));
  const [kind, setKind] = useState<RestKind>(filled.kind);
  /** Why they cannot take the rest that is picked: a Long Rest has to wait 16 hours after the last. */
  const whyNot = (p: (typeof people)[number]): string => p.why || (kind === "long" ? (p.notLong ?? "") : "");
  const able = people.filter((p) => whyNot(p) === "");
  const [resting, setResting] = useState<number[]>(people.filter((p) => p.why === "").map((p) => p.personId));
  const [dice, setDice] = useState<Record<number, number>>(filled.dice);
  // Whose Exhaustion comes of hunger or thirst: the rest takes no level of it off.
  const [keeps, setKeeps] = useState<number[]>([]);
  /** Whether this rest takes a level of Exhaustion off them: a Long Rest does, and a Short Rest for a Ranger who is Tireless. */
  const eases = (p: (typeof people)[number]): boolean => p.exhaustion !== undefined && (kind === "long" || p.tireless === true);
  const [working, setWorking] = useState(false);

  const fighting = !!book.fight;
  const taking = able.filter((p) => resting.includes(p.personId));

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (working || taking.length === 0 || fighting) return;
    setWorking(true);
    const asked = taking.map((p) => ({ personId: p.personId, ...(kind === "short" && p.hitDice ? { dice: dice[p.personId] ?? 0 } : {}), ...(eases(p) && keeps.includes(p.personId) ? { keeps: true } : {}) }));
    void onRest({ kind, people: asked }).then((ok) => {
      if (ok) onClose();
      else setWorking(false);
    });
  };

  return (
    <form className="form rest-form" aria-label="Rest" onSubmit={submit}>
      {!fighting && filled.why && kind === filled.kind && (
        <p className="roll-read" data-rest-why>
          {filled.why}
        </p>
      )}
      <Pick label="Which rest" options={KINDS} value={kind} onPick={setKind} />
      <div className="rest-people" role="group" aria-label="Who rests">
        <span className="field-label">Who rests</span>
        {people.map((p) => {
          const hd = p.hitDice;
          const on = whyNot(p) === "" && resting.includes(p.personId);
          const spend = dice[p.personId] ?? 0;
          const change = (to: number): void => setDice({ ...dice, [p.personId]: to });
          return (
            <div className="rest-person" key={p.personId} data-rest-of={p.name}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={whyNot(p) !== ""}
                  onChange={(e) => setResting(e.target.checked ? [...resting, p.personId] : resting.filter((id) => id !== p.personId))}
                />
                <span>{p.name}</span>
              </label>
              <span className="fine" data-rest-stands>
                {whyNot(p) !== ""
                  ? whyNot(p)
                  : `${p.hp} of ${p.max} Hit Points. ${hd ? `${hd.left} of ${hd.of} Hit Point Dice left, d${hd.die}${hd.con === 0 ? "" : signed(hd.con)} each.` : "No Hit Point Dice on their sheet."}`}
              </span>
              {kind === "short" && hd && hd.left > 0 && p.hp < p.max && on && (
                <div className="rest-dice" role="group" aria-label={`Hit Point Dice for ${p.name}`}>
                  <span className="fine">Hit Point Dice to spend</span>
                  <button type="button" aria-label="One less" disabled={spend <= 0} onClick={() => change(spend - 1)}>
                    {"\u2212"}
                  </button>
                  <output data-rest-dice>{spend}</output>
                  <button type="button" aria-label="One more" disabled={spend >= hd.left} onClick={() => change(spend + 1)}>
                    +
                  </button>
                </div>
              )}
              {on && eases(p) && (
                <div className="rest-tired" data-rest-tired>
                  <span className="fine">{easedPlan(p.exhaustion!, keeps.includes(p.personId))}</span>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={keeps.includes(p.personId)}
                      onChange={(e) => setKeeps(e.target.checked ? [...keeps, p.personId] : keeps.filter((id) => id !== p.personId))}
                    />
                    <span>{KEEPS_LABEL}</span>
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="check-plan" data-rest-plan>
        {fighting ? (
          <b>A fight is on, and rolling Initiative breaks a rest. End the fight first.</b>
        ) : (
          <>
            {restPlan(kind)}{" "}
            <span className="fine">The rest is taken as finished, and its hours go onto the story's clock. One that is broken in the story is called by the narrator.</span>
          </>
        )}
      </p>
      <div className="roll-now">
        <div className="roll-now-what">
          <p data-rest-now>{taking.length === 0 ? "Nobody rests" : `${listed(taking.map((p) => p.name))} ${taking.length === 1 ? "rests" : "rest"} for ${kind === "short" ? "an hour" : "eight hours"}`}</p>
        </div>
        <Button look="primary" type="submit" disabled={working || taking.length === 0 || fighting}>
          {kind === "short" ? "Take a Short Rest" : "Take a Long Rest"}
        </Button>
      </div>
    </form>
  );
}

/** The line a rest left in the story: the words the narrator read, and each person's numbers for the player. */
export function RestLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const rest = roll.rest;
  if (!rest) return <>{text}</>;
  return (
    <>
      {text}
      <span className="fine book-numbers">
        {rest.results.map((r) => (
          <span key={r.personId}> {restNumbers(rest.kind, r)}</span>
        ))}
      </span>
    </>
  );
}
