// Playing by the rule book, the Full way: resting. The panel on the play
// screen that takes a Short Rest or a Long Rest, and the line a rest leaves in
// the story. The app does the rolling; this only asks for it and says what a
// rest will do beforehand.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { signed, type RulebookPlay } from "../../shared/rulebook-play.ts";
import { REST_NAME, restNumbers, restPlan, type RestKind, type RestRequest } from "../../shared/rulebook-rest.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { Button, Field } from "../ui.tsx";

export function RestForm({ book, onRest, onClose }: { book: RulebookPlay; onRest: (input: RestRequest) => Promise<boolean>; onClose: () => void }) {
  const people = book.rest ?? [];
  const able = people.filter((p) => p.why === "");
  const [kind, setKind] = useState<RestKind>("short");
  const [resting, setResting] = useState<number[]>(able.map((p) => p.personId));
  const [dice, setDice] = useState<Record<number, string>>({});
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const fighting = !!book.fight;
  const taking = able.filter((p) => resting.includes(p.personId));
  const asked = (personId: number): number => Math.max(0, Math.floor(Number(dice[personId] ?? "0")) || 0);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (working || taking.length === 0 || fighting) return;
    setWorking(true);
    void onRest({ kind, people: taking.map((p) => ({ personId: p.personId, ...(kind === "short" && p.hitDice ? { dice: Math.min(asked(p.personId), p.hitDice.left) } : {}) })) }).then((ok) => {
      setWorking(false);
      if (ok) setDice({});
    });
  };

  return (
    <form ref={ref} className="popover form rest-form" aria-label="Rest" onSubmit={submit}>
      <Field label="Which rest">
        <select value={kind} onChange={(e) => setKind(e.target.value as RestKind)}>
          <option value="short">{REST_NAME.short}: an hour</option>
          <option value="long">{REST_NAME.long}: eight hours</option>
        </select>
      </Field>
      <div className="rest-people" role="group" aria-label="Who rests">
        <span className="field-label">Who rests</span>
        {people.map((p) => {
          const hd = p.hitDice;
          const on = p.why === "" && resting.includes(p.personId);
          return (
            <div className="rest-person" key={p.personId} data-rest-of={p.name}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={p.why !== ""}
                  onChange={(e) => setResting(e.target.checked ? [...resting, p.personId] : resting.filter((id) => id !== p.personId))}
                />
                <span>{p.name}</span>
              </label>
              <span className="fine" data-rest-stands>
                {p.why !== ""
                  ? p.why
                  : `${p.hp} of ${p.max} Hit Points. ${hd ? `${hd.left} of ${hd.of} Hit Point Dice left, d${hd.die}${hd.con === 0 ? "" : signed(hd.con)} each.` : "No Hit Point Dice on their sheet."}`}
              </span>
              {kind === "short" && hd && p.why === "" && (
                <input
                  type="number"
                  className="rest-dice"
                  aria-label={`Hit Point Dice for ${p.name}`}
                  value={dice[p.personId] ?? "0"}
                  onChange={(e) => setDice({ ...dice, [p.personId]: e.target.value })}
                  min={0}
                  max={hd.left}
                  step={1}
                  disabled={!on || hd.left === 0}
                />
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
            <b>{restPlan(kind)} </b>
            <span className="fine">
              {kind === "short"
                ? "Say how many Hit Point Dice each person may spend. The rest is taken as finished: if something breaks it, do not take it."
                : "A level of Exhaustion comes off a card by hand, and the line reminds you. The rest is taken as finished: if something breaks it, do not take it."}
            </span>
          </>
        )}
      </p>
      <div className="row">
        <Button look="primary" type="submit" disabled={working || taking.length === 0 || fighting}>
          {kind === "short" ? "Take a Short Rest" : "Take a Long Rest"}
        </Button>
        <Button onClick={onClose}>Close</Button>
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
