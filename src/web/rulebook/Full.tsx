// Playing by the rule book, the Full way, on the play screen: how everyone
// in the scene stands, and the panel that changes someone's Hit Points by
// hand. The app does the sums and the rolling; this only asks for them.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { mendWords } from "../../shared/rulebook-mend.ts";
import { DAMAGE_HIGH, DAMAGE_TYPES, HP_ACTIONS, eventNumbers, type DamageType, type HpAction, type HpRequest, type StandingView } from "../../shared/rulebook-full.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import { afterWords, didWords } from "../../shared/rulebook-short.ts";
import { heldLine } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { HeldNote, Told } from "./Told.tsx";
import { Button, Field } from "../ui.tsx";

/** What can be done to someone as they stand: nothing is offered that the app would refuse. */
function actionsFor(s: StandingView | undefined): HpAction[] {
  const state = s?.standing.state ?? "up";
  if (state === "dead") return ["revive"];
  const all: HpAction[] = ["damage", "heal", "temp", "set"];
  if (state === "dying") all.push("death-save", "aid");
  if (state === "out") all.push("aid");
  all.push("dead");
  return all;
}

const DOES: Record<HpAction, string> = {
  damage: "Deal it",
  heal: "Heal",
  temp: "Give them",
  set: "Set",
  "death-save": "Roll it",
  aid: "They are tended",
  dead: "They are dead",
  revive: "Bring them back",
};

/** One person's Hit Points as a line: a bar, the numbers, and how they stand in words. */
export function StandingRow({ s }: { s: StandingView }) {
  const { standing, max } = s;
  const share = standing.state === "dead" ? 0 : Math.max(0, Math.min(1, standing.hp / max));
  return (
    <div className="standing-row" data-standing-of={s.name} data-state={standing.state}>
      <span className="standing-name">{s.name}</span>
      <span className="standing-bar" aria-hidden="true">
        <span style={{ width: `${Math.round(share * 100)}%` }} />
      </span>
      <span className="standing-count">
        {standing.state === "dead" ? "dead" : `${standing.hp} of ${max}`}
        {standing.temp > 0 && standing.state !== "dead" ? ` + ${standing.temp}` : ""}
      </span>
      <span className="fine standing-words">
        {s.words}
        {standing.state === "dying" && `. Death Saving Throws: ${standing.successes} succeeded, ${standing.failures} failed`}
        {standing.spared && ". The dice would have killed them"}
      </span>
    </div>
  );
}

/** The Hit Points panel under the line you write on. */
export function HitPointsForm({ book, onChange, onClose }: { book: RulebookPlay; onChange: (input: HpRequest) => Promise<boolean>; onClose: () => void }) {
  const standing = book.standing ?? [];
  const [personId, setPersonId] = useState(standing[0]?.personId ?? 0);
  const who = standing.find((s) => s.personId === personId) ?? standing[0];
  const offered = actionsFor(who);
  const [picked, setPicked] = useState<HpAction>("damage");
  const action = offered.includes(picked) ? picked : offered[0]!;
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<DamageType | "">("");
  const [crit, setCrit] = useState(false);
  const [knockOut, setKnockOut] = useState(false);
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

  const needsAmount = HP_ACTIONS.find((a) => a.id === action)?.amount === true;
  const n = /^\d+$/.test(amount.trim()) ? Number(amount.trim()) : Number.NaN;
  // Coming back to life is with 1 Hit Point unless a number is given.
  const amountOk = !needsAmount || (action === "revive" && amount.trim() === "") || (Number.isInteger(n) && n >= (action === "temp" ? 0 : 1) && n <= DAMAGE_HIGH);

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!who || !amountOk) return;
    setWorking(true);
    const input: HpRequest = { personId: who.personId, action };
    if (needsAmount && !Number.isNaN(n)) input.amount = n;
    if (action === "damage") {
      input.kind = kind;
      input.crit = crit;
      input.knockOut = knockOut;
    }
    const sent = amount;
    void onChange(input).then((ok) => {
      setWorking(false);
      // The box is emptied for the next number, unless another has been typed meanwhile.
      if (ok) setAmount((now) => (now === sent ? "" : now));
    });
  }

  return (
    <form ref={ref} className="popover form hp-form" aria-label="Hit Points" onSubmit={submit}>
      <div className="standing-list" role="group" aria-label="How everyone here stands">
        {standing.map((s) => (
          <StandingRow key={s.personId} s={s} />
        ))}
      </div>
      <div className="form-two">
        <Field label="Who">
          <select value={who?.personId ?? 0} onChange={(e) => setPersonId(Number(e.target.value))}>
            {standing.map((s) => (
              <option key={s.personId} value={s.personId}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What happens">
          <select value={action} onChange={(e) => setPicked(e.target.value as HpAction)}>
            {HP_ACTIONS.filter((a) => offered.includes(a.id)).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {needsAmount && (
        <div className="form-two">
          <Field label={action === "revive" ? "Hit Points they come back with" : "How many"} hint={action === "revive" ? "Left empty, 1." : undefined}>
            <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
          </Field>
          {action === "damage" && (
            <Field label="Type of damage" hint="Matters only for someone who resists it, is immune to it or is vulnerable to it.">
              <select value={kind} onChange={(e) => setKind(e.target.value as DamageType | "")}>
                <option value="">No type</option>
                {DAMAGE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
      )}
      {action === "damage" && (
        <div className="row hp-ticks">
          <label className="check">
            <input type="checkbox" checked={crit} onChange={(e) => setCrit(e.target.checked)} />
            <span>From a Critical Hit</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={knockOut} onChange={(e) => setKnockOut(e.target.checked)} />
            <span>Knock them out rather than bring them to 0</span>
          </label>
        </div>
      )}
      {action === "aid" && (
        <p className="muted">
          First aid takes a successful Wisdom (Medicine) check against a difficulty of 10. Roll that with Check first; this records that it worked.
        </p>
      )}
      {action === "death-save" && <p className="muted">The app rolls a d20. 10 or more succeeds; three of either settles it; a 1 counts twice; a 20 brings them round.</p>}
      {who && who.fate === "spared" && (action === "damage" || action === "death-save") && (
        <p className="muted">{who.name} is your own character: where the book says they die, they are left unconscious and no longer dying.</p>
      )}
      <div className="row">
        <Button look="primary" type="submit" disabled={working || !who || !amountOk}>
          {DOES[action]}
        </Button>
        <Button onClick={onClose}>Close</Button>
      </div>
    </form>
  );
}

/** A line the rule book left in the story about someone's Hit Points: the words the narrator read, and the numbers for the player. */
export function BookLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const e = roll.book;
  const numbers = e && roll.stood ? eventNumbers(e, roll.stood) : "";
  if (e && roll.stood && (e.type === "damage" || e.type === "heal")) {
    return (
      <Told
        dice={
          <>
            {text}
            <span className="book-numbers"> {numbers}.</span>
            <HeldNote roll={roll} />
          </>
        }
      >
        <b>{e.who}</b> {e.type === "heal" ? `is healed by ${e.amount}` : `takes ${didWords(e)}`}. {e.who} {afterWords(roll.stood)}.{roll.held && ` ${heldLine(roll.held)}`}{roll.inspired && ` ${againWords(roll.inspired)}`}{roll.mended && ` ${mendWords(roll.mended)}`}
      </Told>
    );
  }
  return (
    <>
      {text}
      {numbers && <span className="fine book-numbers"> {numbers}.</span>}
      <HeldNote roll={roll} />
    </>
  );
}

/** "Mara: 9 of 12 Hit Points." The player's own character, always in sight under the line. */
export function OwnHitPoints({ standing }: { standing: StandingView[] }) {
  const own = standing.find((s) => s.own);
  if (!own) return null;
  const { hp, temp, state } = own.standing;
  return (
    <p className="fine own-hp" data-own-hp={state}>
      {own.name}: {hp} of {own.max} Hit Points{temp > 0 ? `, and ${temp} temporary` : ""}
      {state === "up" ? "" : `, ${own.words}`}.
    </p>
  );
}
