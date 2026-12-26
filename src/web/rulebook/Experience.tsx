// Playing by the rule book: Experience Points. The panel on the play screen
// that adds to the experience of the player's own character, for opponents
// who are down, for a job done, or as a number, and says how far the next
// level is. Going up a level is done on their sheet, where it can be seen and
// changed before it is saved; this only leads there.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AWARD_MOST, fightShare, progressWords, type ExperienceRequest, type ExperienceView } from "../../shared/rulebook-levels.ts";
import { href } from "../App.tsx";
import { Button, Field } from "../ui.tsx";
import { SHEET_TO_OPEN } from "./WorldRulebook.tsx";

const JOBS = [
  { key: "low", words: "An easy job", why: "an easy job" },
  { key: "moderate", words: "A job", why: "a job" },
  { key: "high", words: "A hard job", why: "a hard job" },
] as const;

const count = (n: number): string => n.toLocaleString("en-US");

export function ExperienceForm({
  worldId,
  view,
  onAdd,
  onClose,
}: {
  worldId: string;
  view: ExperienceView;
  onAdd: (input: ExperienceRequest) => Promise<boolean>;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [why, setWhy] = useState("");
  const [shared, setShared] = useState(String(view.sharers));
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

  const add = (input: ExperienceRequest): void => {
    if (working) return;
    setWorking(true);
    void onAdd(input).then((ok) => {
      setWorking(false);
      if (ok) {
        setAmount("");
        setWhy("");
      }
    });
  };
  const typed = /^[+-]?\d+$/.test(amount.trim()) ? Number(amount.trim()) : Number.NaN;
  const typedOk = Number.isInteger(typed) && typed !== 0 && Math.abs(typed) <= AWARD_MOST;
  const sharers = /^\d+$/.test(shared.trim()) ? Math.max(1, Number(shared.trim())) : Number.NaN;
  const rated = view.foes.filter((f) => f.xp !== null);
  const share = Number.isNaN(sharers) ? Number.NaN : fightShare(view.foes, sharers);
  const sheetLink = (words: string) => (
    <a href={href.world(worldId, "people")} onClick={() => window.sessionStorage.setItem(SHEET_TO_OPEN, String(view.personId))} data-experience-sheet>
      {words}
    </a>
  );

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (typedOk) add({ amount: typed, why });
  };

  return (
    <form ref={ref} className="popover form experience-form" aria-label="Experience" onSubmit={submit} data-experience>
      <p className="check-plan" data-experience-stands>
        <b>
          {view.name}
          {view.level !== null ? `, level ${view.level}${view.className ? ` ${view.className}` : ""}` : ""}.{" "}
        </b>
        {view.progress ? progressWords(view.progress) : `${count(view.experience)} Experience Points.`}
      </p>
      {!view.hasSheet ? (
        <p className="muted" data-experience-no-sheet>
          {view.name} has no sheet yet, so there is nowhere to keep experience. {sheetLink("Give them one from their own page, under People.")}
        </p>
      ) : (
        <>
          {view.progress?.ready && (
            <p className="check-plan" data-experience-ready>
              <b>Enough for level {view.progress.level + 1}. </b>
              {sheetLink(`Go up a level on ${view.name}'s sheet.`)}
            </p>
          )}
          {view.level === null && (
            <p className="muted">Their sheet does not say what level they are. {sheetLink("Say what they are on their sheet")}, and the next level is counted from there.</p>
          )}
          {!view.made && view.level !== null && (
            <p className="muted">Their sheet does not say which class it was made from. {sheetLink("Say so on their sheet")} before they go up a level.</p>
          )}

          {view.foes.length > 0 && (
            <div className="experience-part" role="group" aria-label="Opponents who are down" data-experience-foes>
              <span className="field-label">Opponents who are down</span>
              <span className="fine">
                {view.foes.map((f) => `${f.name}: ${f.xp === null ? "no Challenge Rating on their sheet" : count(f.xp)}`).join(". ")}.
                {rated.length < view.foes.length ? " Type below what the ones with no rating were worth." : ""}
              </span>
              {rated.length > 0 && (
                <div className="row">
                  <label className="experience-shared">
                    <span className="fine">Shared between</span>
                    <input inputMode="numeric" value={shared} onChange={(e) => setShared(e.target.value)} aria-label="How many share it" data-experience-shared />
                  </label>
                  <Button small look="primary" disabled={working || Number.isNaN(share)} onClick={() => add({ fight: true, shared: sharers })} data-experience-fight>
                    {Number.isNaN(share) ? "Take the experience" : `Take ${count(share)} Experience Points`}
                  </Button>
                </div>
              )}
            </div>
          )}

          {view.jobs && (
            <div className="experience-part" role="group" aria-label="A job done" data-experience-jobs>
              <span className="field-label">A job done</span>
              <span className="fine">Counted as one fight of the rule book's budget for a character of level {view.level}: low, moderate or high difficulty.</span>
              <div className="row">
                {JOBS.map((j) => (
                  <Button key={j.key} small disabled={working} onClick={() => add({ amount: view.jobs![j.key], why: j.why })} data-experience-job={j.key}>
                    {j.words}: {count(view.jobs![j.key])}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="form-two">
            <Field label="Or a number" hint="Below 0 takes experience back.">
              <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" data-experience-amount />
            </Field>
            <Field label="What for" hint="A few words, for you. Left empty is fine.">
              <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={80} autoComplete="off" data-experience-why />
            </Field>
          </div>
          {view.recent.length > 0 && (
            <p className="fine" data-experience-recent>
              Added in this story last: {view.recent.map((r) => `${r.amount > 0 ? "+" : "\u2212"}${count(Math.abs(r.amount))}${r.why ? ` (${r.why})` : ""}`).join(", ")}.
            </p>
          )}
          <p className="fine">Experience is kept on the sheet, not in the story: Undo does not take it back. The narrator is not told of it.</p>
        </>
      )}
      <div className="row">
        {view.hasSheet && (
          <Button look="primary" type="submit" disabled={working || !typedOk} data-experience-add>
            Add
          </Button>
        )}
        <Button onClick={onClose}>Close</Button>
      </div>
    </form>
  );
}
