// Playing by the rule book, the Full way, on the play screen: how everyone
// in the scene stands, and the screen that changes someone's Hit Points by
// hand. The app does the sums and the rolling; this only asks for them.

import { useState, type FormEvent } from "react";
import { berriesHeld, berryAbout, berryFrom, berryLeft, berryMay, berryShort } from "../../shared/rulebook-berries.ts";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { mendWords } from "../../shared/rulebook-mend.ts";
import { DAMAGE_HIGH, DAMAGE_TYPES, HP_ACTIONS, eventNumbers, type DamageType, type HpAction, type HpRequest, type StandingView } from "../../shared/rulebook-full.ts";
import { fillHp } from "../../shared/rulebook-openings.ts";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import { fellSays } from "../../shared/rulebook-drops.ts";
import { afterWords, didWords } from "../../shared/rulebook-short.ts";
import { heldLine } from "../../shared/rulebook-spells.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { Pick } from "./Filled.tsx";
import { HeldNote, Told } from "./Told.tsx";
import { Button, Field } from "../ui.tsx";

/** What can be done to someone as they stand: nothing is offered that the app would refuse. */
function actionsFor(s: StandingView | undefined, berry: boolean): HpAction[] {
  const state = s?.standing.state ?? "up";
  if (state === "dead") return ["revive"];
  const all: HpAction[] = ["damage", "heal", "temp", "set"];
  if (state === "dying") all.push("death-save", "aid");
  if (state === "out") all.push("aid");
  all.push("dead");
  // A berry of Goodberry, where they or somebody who would hand them one holds any: whoever is down eats none.
  if (state === "up" && berry) all.push("berry");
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
  berry: "Eat it",
};

/** One person's Hit Points as a line: a bar, the numbers, and how they stand in words. */
export function StandingRow({ s }: { s: StandingView }) {
  const { standing, max } = s;
  const share = standing.state === "dead" ? 0 : Math.max(0, Math.min(1, standing.hp / max));
  return (
    <span className="standing-row" data-standing-of={s.name} data-state={standing.state}>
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
    </span>
  );
}

/** What the foot of the screen says is about to happen. */
function aboutTo(name: string, action: HpAction, amount: number | null, kind: string): string {
  const many = amount === null ? "" : `${amount} `;
  switch (action) {
    case "damage":
      return `${name} takes ${many}${kind ? `${kind} ` : ""}damage`;
    case "heal":
      return amount === null ? `${name} is healed` : `${name} is healed by ${amount}`;
    case "temp":
      return `${name} gets ${many}Temporary Hit Points`;
    case "set":
      return amount === null ? `${name}'s Hit Points are set` : `${name}'s Hit Points are set to ${amount}`;
    case "death-save":
      return `${name}: a Death Saving Throw`;
    case "aid":
      return `${name} has been given first aid`;
    case "dead":
      return `${name} is dead`;
    case "revive":
      return `${name} comes back with ${amount ?? 1}`;
    case "berry":
      return `${name} eats a berry`;
  }
}

/** The Hit Points screen over the story. It opens on whoever needs it, and is gone once something has been done. */
export function HitPointsForm({ book, line, onChange, onClose }: { book: RulebookPlay; line: string; onChange: (input: HpRequest) => Promise<boolean>; onClose: () => void }) {
  const standing = book.standing ?? [];
  const [filled] = useState(() => fillHp(standing, { line, fighting: !!book.fight }));
  const [personId, setPersonId] = useState(filled.personId);
  const who = standing.find((s) => s.personId === personId) ?? standing[0];
  // Whose berry of Goodberry they would eat: their own, or that of the first holder here who would hand them one.
  const lasting = book.lasting ?? [];
  const holderId = who
    ? berryFrom(
        lasting,
        who.personId,
        berryMay(
          standing.map((s) => s.personId),
          book.fight?.fighters,
          who.personId,
        ),
      )
    : null;
  const holder = standing.find((s) => s.personId === holderId);
  const offered = actionsFor(who, !!holder);
  const [picked, setPicked] = useState<HpAction>(filled.action);
  const action = offered.includes(picked) ? picked : offered[0]!;
  const [amount, setAmount] = useState(filled.amount);
  const [kind, setKind] = useState<DamageType | "">(filled.kind);
  const [crit, setCrit] = useState(false);
  const [knockOut, setKnockOut] = useState(false);
  const [working, setWorking] = useState(false);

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
    if (action === "berry" && holder) input.from = holder.personId;
    if (action === "damage") {
      input.kind = kind;
      input.crit = crit;
      input.knockOut = knockOut;
    }
    void onChange(input).then((ok) => {
      if (ok) onClose();
      else setWorking(false);
    });
  }

  return (
    <form className="form hp-form" aria-label="Hit Points" onSubmit={submit}>
      {filled.why && (
        <p className="roll-read" data-hp-why>
          {filled.why}
        </p>
      )}
      <div className="standing-list" role="group" aria-label="Who">
        {standing.map((s) => (
          <button key={s.personId} type="button" className="standing-pick" aria-pressed={s.personId === who?.personId} onClick={() => setPersonId(s.personId)}>
            <StandingRow s={s} />
          </button>
        ))}
      </div>
      <Pick label="What happens" options={HP_ACTIONS.filter((a) => offered.includes(a.id))} value={action} onPick={setPicked} />
      {needsAmount && (
        <Field label={action === "revive" ? "Hit Points they come back with" : "How many"} hint={action === "revive" ? "Left empty, 1." : undefined}>
          <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      )}
      {action === "damage" && (
        <details className="roll-fold" data-hp-blow open={filled.kind !== ""}>
          <summary>Type of damage, a Critical Hit, knocking out</summary>
          <div className="form">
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
          </div>
        </details>
      )}
      {action === "aid" && (
        <p className="muted">First aid takes a successful Wisdom (Medicine) check against a difficulty of 10. Make that with Roll first; this records that it worked.</p>
      )}
      {action === "death-save" && <p className="muted">The app rolls a d20. 10 or more succeeds; three of either settles it; a 1 counts twice; a 20 brings them round.</p>}
      {who && who.fate === "spared" && (action === "damage" || action === "death-save") && (
        <p className="muted">{who.name} is your own character: where the book says they die, they are left unconscious and no longer dying.</p>
      )}
      <div className="roll-now">
        <div className="roll-now-what">
          {who && (
            <p data-hp-now>
              {action === "berry" && holder
                ? berryAbout(who.name, holder.name, berriesHeld(lasting, holder.personId), (book.fight?.fighters ?? []).some((f) => f.personId === who.personId))
                : aboutTo(who.name, action, needsAmount && !Number.isNaN(n) ? n : null, kind)}
            </p>
          )}
        </div>
        <Button look="primary" type="submit" disabled={working || !who || !amountOk}>
          {DOES[action]}
        </Button>
      </div>
    </form>
  );
}

/** A line the rule book left in the story about someone's Hit Points: the words the narrator read, and the numbers for the player. */
export function BookLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const e = roll.book;
  const numbers = e && roll.stood ? eventNumbers(e, roll.stood) : "";
  // A berry of Goodberry eaten: the line's count of what is left with whoever held it.
  const berries = roll.gives?.find((g) => g.what === "berries" && g.passed);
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
        <b>{e.who}</b> {berries ? berryShort(roll.stood.after.hp - roll.stood.before.hp) : e.type === "heal" ? (e.barred ? `cannot be healed: ${e.barred}` : `is healed by ${e.amount}`) : e.type === "damage" && e.bled ? `bleeds, and loses ${e.taken} Hit Point${e.taken === 1 ? "" : "s"}` : `takes ${didWords(e)}`}. {e.who} {afterWords(roll.stood)}.{roll.gives && fellSays(roll) && ` ${fellSays(roll)}`}{berries && ` ${berryLeft(berries.who, berries.amount ?? 0)}`}{roll.held && ` ${heldLine(roll.held)}`}{roll.inspired && ` ${againWords(roll.inspired)}`}{roll.mended && ` ${mendWords(roll.mended)}`}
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

/** "Mara: 9 of 12 Hit Points. Armor Class 15." The player's own character, always in sight under the line. */
export function OwnHitPoints({ standing, acNow }: { standing: StandingView[]; acNow?: Record<number, number> }) {
  const own = standing.find((s) => s.own);
  if (!own) return null;
  const { hp, temp, state } = own.standing;
  return (
    <p className="fine own-hp" data-own-hp={state}>
      {own.name}: {hp} of {own.max} Hit Points{temp > 0 ? `, and ${temp} temporary` : ""}
      {state === "up" ? "" : `, ${own.words}`}.{acNow?.[own.personId] !== undefined && ` Armor Class ${acNow[own.personId]}.`}
    </p>
  );
}
