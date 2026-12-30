// Playing by the rule book, on the play screen: what a check is made of, the
// line it leaves in the story, and the card that shows a roll the narrator
// asked for. None of it is on screen in a world that is not played by the
// book. The screen a roll is made on is Roll.tsx.

import { createContext, useContext, useState } from "react";
import {
  ABILITIES,
  ABILITY_NAME,
  abilityModifier,
  againstNow,
  againstRoll,
  againstWords,
  bookCondition,
  checkName,
  difficultyWords,
  plainSheet,
  planCheckBest,
  signed,
  skillOf,
  toolOf,
  type CheckAsk,
  type CheckInput,
  type CheckKind,
  type RulebookPlay,
  type Sheet,
} from "../../shared/rulebook-play.ts";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { mendWords } from "../../shared/rulebook-mend.ts";
import { conditionsFor } from "../../shared/rulebook-attack.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import { lastingBraced, lastingEnhanced, lastingScorched } from "../../shared/rulebook-lasting.ts";
import { ownChecks, ownLeans, purseOf } from "../../shared/rulebook-subplay.ts";
import type { DiceRoll, PlayState } from "../../shared/types.ts";
import { Button } from "../ui.tsx";

/** The rule book's part of the story being played, or null in a world that is not played by it. */
export const RulebookContext = createContext<RulebookPlay | null>(null);

export function useRulebook(): RulebookPlay | null {
  return useContext(RulebookContext);
}

export type Edge = "none" | "advantage" | "disadvantage";

/** What is sent to roll: everything the form holds, or just the narrator's request and how the moment leans. */
export type CheckRequest = Partial<CheckInput> & {
  /** What of a subclass of the world's own is added to the roll, by its tick. */
  adds?: string;
};

export const sheetFor = (book: RulebookPlay, personId: number): Sheet => book.sheets[personId] ?? plainSheet();

/** Which of the three things a condition can ask about applies to this person. */
export function asksOf(book: RulebookPlay, personId: number): { sight: boolean; hearing: boolean; fear: boolean } {
  const keys = (book.counted[personId] ?? []).map((name) => bookCondition(name)?.key);
  return { sight: keys.includes("blinded"), hearing: keys.includes("deafened"), fear: keys.includes("frightened") };
}

/** What of a roll is known before the die is thrown. */
export type RollInput = Pick<CheckInput, "kind" | "ability" | "skill" | "tool" | "advantage" | "disadvantage" | "needsSight" | "needsHearing" | "fearOutOfSight" | "against">;

/** A roll of somebody's worked out as the server will work it out, with everything on their sheet and everything that is on for them now. */
export function plannedFor(book: RulebookPlay, personId: number, input: RollInput, dc: number) {
  const sheet = sheetFor(book, personId);
  // Someone who is down counts as Unconscious, as the server counts them.
  const standing = (book.standing ?? []).find((s) => s.personId === personId)?.standing;
  // What is switched on for them counts as the server counts it: a Rage, a Goliath's Large Form.
  const on = (book.uses ?? []).find((u) => u.personId === personId)?.on.map((o) => o.id) ?? [];
  const own = book.mode === "full" ? ownLeans(classStateOf(sheet), purseOf((book.uses ?? []).find((u) => u.personId === personId)).on, { ...input, fights: !!book.fight }) : undefined;
  // What a spell left on them against a condition counts as the server counts it (Protection from Poison).
  const braced = own && input.kind === "save" ? lastingBraced(book.lasting ?? [], personId, input.against ?? []) : [];
  // And what one left on them for checks with one ability (Enhance Ability).
  const enhanced = own && input.kind === "check" ? lastingEnhanced(book.lasting ?? [], personId, input.ability) : [];
  const given = [...braced, ...enhanced];
  // And what red-hot metal in their hands takes from every check (Heat Metal).
  const scorched = own && input.kind === "check" ? lastingScorched(book.lasting ?? [], personId) : [];
  const lean = own && given.length + scorched.length > 0 ? { ...own, better: [...own.better, ...given], worse: [...own.worse, ...scorched] } : own;
  const { plan, ability } = planCheckBest(
    sheet,
    conditionsFor(book.counted[personId] ?? [], standing),
    { ...input, raging: on.includes("rage"), large: on.includes("large-form"), unworn: book.mode !== "full", ...(lean ? { lean } : {}) },
    dc,
  );
  return { plan, ability, lean, sheet };
}

/**
 * What a roll is made of before the die is thrown, in words: "d20 +3
 * (Dexterity 16) +2 (proficient)". The server works the roll out again by
 * itself; this is only so that nothing about the result is a surprise.
 */
export function PlanWords({
  book,
  personId,
  input,
  dc,
  leansFor = "",
}: {
  /** Why the moment leans the way it was asked to, in the story's own words, where that is known. */
  leansFor?: string;
  /** What the roll is against, for a raging Barbarian's Primal Knowledge: it takes Strength when that is the better chance. */
  dc: number;
  book: RulebookPlay;
  personId: number;
  input: RollInput;
}) {
  const { plan, ability, lean, sheet } = plannedFor(book, personId, input, dc);
  // Each of these says its own name among the reasons underneath.
  const named = (lean?.extra ?? []).reduce((t, e) => t + e.amount, 0);
  const dice = plan.fails ? "No roll" : plan.mode === "advantage" ? "The higher of two d20" : plan.mode === "disadvantage" ? "The lower of two d20" : "d20";
  return (
    <p className="check-plan" data-check-plan>
      {dice}
      {!plan.fails && (
        <>
          {" "}
          {signed(plan.modifier)} ({ABILITY_NAME[ability]} {sheet.scores[ability]})
          {plan.proficiency > 0 &&
            ` ${signed(plan.proficiency)} (${plan.jack ? "Jack of All Trades" : plan.expert ? "Expertise" : plan.byTool ? "proficient with the tool" : "proficient"})`}
          {plan.extra - named > 0 && ` ${signed(plan.extra - named)} (Aura of Protection)`}
          {named !== 0 && ` ${signed(named)} (their subclass)`}
          {plan.penalty > 0 && ` ${signed(-plan.penalty)}`}
        </>
      )}
      .
      {plan.because.map((line) => (
        <small key={line}>{leansFor === "" ? line : line.replace(/^(Advantage|Disadvantage), as asked\.$/, `$1: ${leansFor}.`)}</small>
      ))}
      {!book.sheets[personId] && <small>They have no sheet, so they roll as someone average at everything.</small>}
    </p>
  );
}

/** What a subclass of the world's own could add to this roll, one at a time. */
export function addsFor(book: RulebookPlay, personId: number, kind: CheckKind, skill: string): ReturnType<typeof ownChecks> {
  if (book.mode !== "full" || kind !== "check" || skill === "") return [];
  return ownChecks(classStateOf(sheetFor(book, personId)), purseOf((book.uses ?? []).find((u) => u.personId === personId)), { skill });
}

export function AddTicks({ offered, adds, onAdds, disabled }: { offered: ReturnType<typeof ownChecks>; adds: string; onAdds: (id: string) => void; disabled?: boolean }) {
  return offered.map((t) => (
    <label className="check" key={t.id}>
      <input type="checkbox" checked={adds === t.id} onChange={(e) => onAdds(e.target.checked ? t.id : "")} disabled={disabled} data-check-adds={t.id} />
      <span>
        {t.name}
        <span className="field-hint">{t.says}</span>
      </span>
    </label>
  ));
}

// ---- the narrator asks ---------------------------------------------------------------------

/**
 * The narrator stopped the story at something uncertain and asked for a roll.
 * It sits between the story and the line, like a quest that may be finished,
 * and nothing is rolled until this is answered.
 */
export function CheckAskCard({
  state,
  book,
  ask,
  onRoll,
  onSkip,
}: {
  state: PlayState;
  book: RulebookPlay;
  ask: CheckAsk;
  /** Roll it. With `goOn`, the narrator then carries on from the result. */
  onRoll: (input: CheckRequest, goOn: boolean) => Promise<boolean>;
  onSkip: () => Promise<boolean>;
}) {
  const [edge, setEdge] = useState<Edge>(ask.edge ?? "none");
  const [fearOutOfSight, setFearOutOfSight] = useState(false);
  const [against, setAgainst] = useState<string[]>([]);
  const [adds, setAdds] = useState("");
  const [sent, setSent] = useState(false);
  const offered = addsFor(book, ask.personId, ask.kind, ask.skill);
  const who = state.people.find((p) => p.id === ask.personId)?.name ?? "Someone";
  const asks = asksOf(book, ask.personId);
  // What the narrator said the roll is against stands. What it left unsaid can be ticked, for someone it matters for.
  const said = ask.against ?? [];
  const edges = againstNow(sheetFor(book, ask.personId), ask.kind, book.lasting ?? [], ask.personId).filter((f) => !said.includes(f.key));
  const added = edges.filter((f) => against.includes(f.key)).map((f) => f.key);
  const input = {
    kind: ask.kind,
    ability: ask.ability,
    skill: ask.skill,
    tool: ask.tool ?? ("" as const),
    advantage: edge === "advantage",
    disadvantage: edge === "disadvantage",
    needsSight: ask.needsSight,
    needsHearing: ask.needsHearing,
    fearOutOfSight: asks.fear && fearOutOfSight,
    against: [...said, ...added],
  };
  /** One answer at a time. If it did not go through, the words come back. */
  const answer = (work: () => Promise<boolean>): void => {
    setSent(true);
    void work().then((ok) => {
      if (!ok) setSent(false);
    });
  };
  const roll = (goOn: boolean): void =>
    answer(() => onRoll({ askId: ask.id, advantage: input.advantage, disadvantage: input.disadvantage, fearOutOfSight: input.fearOutOfSight, ...(added.length > 0 ? { against: added } : {}), ...(offered.some((t) => t.id === adds) ? { adds } : {}) }, goOn));

  return (
    <section className="quest-ask check-ask" aria-label="The narrator asks for a roll" data-check-ask={ask.id}>
      <div className="quest-ask-head">
        <strong>The narrator asks for a roll</strong>
        <span className="badge">By the rule book</span>
      </div>
      <p className="quest-ask-text">
        {who}: {checkName(ask.ability, ask.skill, ask.tool ?? "")}
        {ask.kind === "save" ? " saving throw" : ""}, {difficultyWords(ask.dc)}
        {ask.why && `, for ${ask.why}`}
        {said.length > 0 && `, against ${againstWords(said)}`}.
      </p>
      <PlanWords book={book} personId={ask.personId} input={input} dc={ask.dc} {...(ask.because ? { leansFor: ask.because } : {})} />
      <div className="row">
        {/* How the moment leans is the narrator's to say where the roll has to be made. */}
        {!ask.must && <label className="check-lean">
          <span className="sr-only">How the moment leans</span>
          <select value={edge} onChange={(e) => setEdge(e.target.value as Edge)} disabled={sent}>
            <option value="none">As it stands</option>
            <option value="advantage">With Advantage</option>
            <option value="disadvantage">With Disadvantage</option>
          </select>
        </label>}
        {ask.kind === "check" && asks.fear && (
          <label className="check">
            <input type="checkbox" checked={fearOutOfSight} onChange={(e) => setFearOutOfSight(e.target.checked)} disabled={sent} />
            <span>What {who} fears is out of sight</span>
          </label>
        )}
        {edges.map((f) => (
          <label className="check" key={f.key}>
            <input
              type="checkbox"
              checked={against.includes(f.key)}
              onChange={(e) => setAgainst(e.target.checked ? [...against, f.key] : against.filter((k) => k !== f.key))}
              disabled={sent}
              data-check-against={f.key}
            />
            <span>
              This is {againstRoll(f)} ({f.name})
            </span>
          </label>
        ))}
        <AddTicks offered={offered} adds={adds} onAdds={setAdds} disabled={sent} />
      </div>
      <div className="row">
        <Button look="primary" disabled={sent} onClick={() => roll(true)} title="Rolls, and the narrator writes what happens.">
          Roll
        </Button>
        {!ask.must && (
          <>
            <Button disabled={sent} onClick={() => roll(false)} title="Rolls, and leaves the next line to you.">
              Roll, then I write
            </Button>
            <Button disabled={sent} onClick={() => answer(onSkip)} title="No roll. The story goes on without one.">
              Not now
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

// ---- the line a check leaves ----------------------------------------------------------------

/** A check as the story shows it: who, what, how hard, the numbers, and how it came out. */
export function CheckLine({ roll }: { roll: DiceRoll }) {
  const c = roll.check;
  if (!c) return null;
  const what = `${checkName(c.ability, c.skill, c.tool ?? "")}${c.kind === "save" ? " saving throw" : ""}`;
  const two = c.dice.length === 2;
  return (
    <>
      {c.who}, {what} against {difficultyWords(c.dc)}
      {roll.label && `, ${roll.label}`}:{" "}
      {c.dice.length === 0 ? (
        "no roll was needed."
      ) : (
        <>
          d20 rolled <b>{roll.rolled}</b>
          {two && ` (the ${c.mode === "advantage" ? "higher" : "lower"} of ${c.dice[0]} and ${c.dice[1]})`}
          {roll.bonus !== 0 && (roll.bonus > 0 ? ` plus ${roll.bonus}` : ` minus ${Math.abs(roll.bonus)}`)}, total <b>{roll.total}</b>.
        </>
      )}{" "}
      <b data-check-result>{c.success ? "Succeeded." : "Failed."}</b>
      {c.because.map((line) => (
        <small key={line} className="check-why">
          {line}
        </small>
      ))}
      {roll.inspired && <small className="check-why">{againWords(roll.inspired)}</small>}
      {roll.mended && (
        <small className="check-why" data-mended>
          {mendWords(roll.mended)}
        </small>
      )}
    </>
  );
}

/** A sheet in one line: "Strength 8 (−1), Dexterity 16 (+3) ... Proficiency +3. Proficient in Stealth. Saving throws: Dexterity." */
export function sheetWords(sheet: Sheet): string {
  const scores = ABILITIES.map((a) => `${ABILITY_NAME[a]} ${sheet.scores[a]} (${signed(abilityModifier(sheet.scores[a]))})`).join(", ");
  const skills = sheet.skills.map((id) => skillOf(id)?.name ?? id);
  const expertise = sheet.expertise.map((id) => skillOf(id)?.name ?? id);
  const saves = sheet.saves.map((a) => ABILITY_NAME[a]);
  const tools = sheet.tools.map((id) => toolOf(id)?.name ?? id);
  return [
    `${scores}.`,
    `Proficiency Bonus ${signed(sheet.proficiency)}.`,
    skills.length > 0 ? `Proficient in ${skills.join(", ")}.` : "",
    expertise.length > 0 ? `Expertise in ${expertise.join(", ")}.` : "",
    saves.length > 0 ? `Saving throws: ${saves.join(", ")}.` : "",
    tools.length > 0 ? `Tools: ${tools.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
