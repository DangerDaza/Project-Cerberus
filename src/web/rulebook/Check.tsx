// Playing by the rule book, on the play screen: the form that rolls a check,
// the line a check leaves in the story, and the card that shows a roll the
// narrator asked for. None of it is on screen in a world that is not played by
// the book.

import { createContext, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ABILITIES,
  ABILITY_NAME,
  DC_MAX,
  DC_MIN,
  DIFFICULTIES,
  SKILLS,
  TOOLS,
  TOOL_GROUPS,
  abilityModifier,
  againstFor,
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
  type SkillId,
  type ToolId,
} from "../../shared/rulebook-play.ts";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { mendWords } from "../../shared/rulebook-mend.ts";
import { conditionsFor } from "../../shared/rulebook-attack.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import { ownChecks, ownLeans, purseOf } from "../../shared/rulebook-subplay.ts";
import type { Ability } from "../../shared/rulebook.ts";
import type { DiceRoll, PlayState } from "../../shared/types.ts";
import { href } from "../App.tsx";
import { Button, Field } from "../ui.tsx";

/** The rule book's part of the story being played, or null in a world that is not played by it. */
export const RulebookContext = createContext<RulebookPlay | null>(null);

export function useRulebook(): RulebookPlay | null {
  return useContext(RulebookContext);
}

type Edge = "none" | "advantage" | "disadvantage";

/** What is sent to roll: everything the form holds, or just the narrator's request and how the moment leans. */
export type CheckRequest = Partial<CheckInput> & {
  /** What of a subclass of the world's own is added to the roll, by its tick. */
  adds?: string;
};

const sheetFor = (book: RulebookPlay, personId: number): Sheet => book.sheets[personId] ?? plainSheet();

/** Which of the three things a condition can ask about applies to this person. */
function asksOf(book: RulebookPlay, personId: number): { sight: boolean; hearing: boolean; fear: boolean } {
  const keys = (book.counted[personId] ?? []).map((name) => bookCondition(name)?.key);
  return { sight: keys.includes("blinded"), hearing: keys.includes("deafened"), fear: keys.includes("frightened") };
}

/**
 * What a roll is made of before the die is thrown, in words: "d20 +3
 * (Dexterity 16) +2 (proficient)". The server works the roll out again by
 * itself; this is only so that nothing about the result is a surprise.
 */
function PlanWords({
  book,
  personId,
  input,
  dc,
}: {
  /** What the roll is against, for a raging Barbarian's Primal Knowledge: it takes Strength when that is the better chance. */
  dc: number;
  book: RulebookPlay;
  personId: number;
  input: Pick<CheckInput, "kind" | "ability" | "skill" | "tool" | "advantage" | "disadvantage" | "needsSight" | "needsHearing" | "fearOutOfSight" | "against">;
}) {
  const sheet = sheetFor(book, personId);
  // Someone who is down counts as Unconscious, as the server counts them.
  const standing = (book.standing ?? []).find((s) => s.personId === personId)?.standing;
  // What is switched on for them counts as the server counts it: a Rage, a Goliath's Large Form.
  const on = (book.uses ?? []).find((u) => u.personId === personId)?.on.map((o) => o.id) ?? [];
  const lean = book.mode === "full" ? ownLeans(classStateOf(sheet), purseOf((book.uses ?? []).find((u) => u.personId === personId)).on, input) : undefined;
  const { plan, ability } = planCheckBest(
    sheet,
    conditionsFor(book.counted[personId] ?? [], standing),
    { ...input, raging: on.includes("rage"), large: on.includes("large-form"), unworn: book.mode !== "full", ...(lean ? { lean } : {}) },
    dc,
  );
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
        <small key={line}>{line}</small>
      ))}
      {!book.sheets[personId] && <small>They have no sheet, so they roll as someone average at everything.</small>}
    </p>
  );
}

/** What a subclass of the world's own could add to this roll, one at a time. */
function addsFor(book: RulebookPlay, personId: number, kind: CheckKind, skill: string): ReturnType<typeof ownChecks> {
  if (book.mode !== "full" || kind !== "check" || skill === "") return [];
  return ownChecks(classStateOf(sheetFor(book, personId)), purseOf((book.uses ?? []).find((u) => u.personId === personId)), { skill });
}

function AddTicks({ offered, adds, onAdds, disabled }: { offered: ReturnType<typeof ownChecks>; adds: string; onAdds: (id: string) => void; disabled?: boolean }) {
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

// ---- the form ---------------------------------------------------------------------------

/** Roll a check or a saving throw for someone in the scene. It opens under the line, like the dice. */
export function CheckForm({
  state,
  book,
  onRoll,
  onClose,
}: {
  state: PlayState;
  book: RulebookPlay;
  /** Answers whether the roll went through. */
  onRoll: (input: CheckRequest) => Promise<boolean>;
  onClose: () => void;
}) {
  const here = [state.story.playerId, ...state.cast.filter((c) => c.present && c.personId !== state.story.playerId).map((c) => c.personId)]
    .map((id) => state.people.find((p) => p.id === id))
    .filter((p) => p !== undefined);
  const [personId, setPersonId] = useState(state.story.playerId);
  const [kind, setKind] = useState<CheckKind>("check");
  const [ability, setAbility] = useState<Ability>("dex");
  const [skill, setSkill] = useState<SkillId | "">("");
  const [tool, setTool] = useState<ToolId | "">("");
  const [level, setLevel] = useState<string>("15");
  const [own, setOwn] = useState("15");
  const [edge, setEdge] = useState<Edge>("none");
  const [needsSight, setNeedsSight] = useState(false);
  const [needsHearing, setNeedsHearing] = useState(false);
  const [fearOutOfSight, setFearOutOfSight] = useState(false);
  const [against, setAgainst] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [adds, setAdds] = useState("");
  const [rolling, setRolling] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const who = here.find((p) => p.id === personId) ?? here[0];
  const asks = asksOf(book, personId);
  const dc = level === "own" ? Number.parseInt(own, 10) : Number(level);
  const dcOk = Number.isInteger(dc) && dc >= DC_MIN && dc <= DC_MAX;
  // What their species makes them good at avoiding: asked only of someone it matters for.
  const edges = againstFor(sheetFor(book, personId), kind);
  const input = {
    kind,
    ability,
    skill: kind === "check" ? skill : ("" as const),
    tool: kind === "check" ? tool : ("" as const),
    advantage: edge === "advantage",
    disadvantage: edge === "disadvantage",
    needsSight: asks.sight && needsSight,
    needsHearing: asks.hearing && needsHearing,
    fearOutOfSight: asks.fear && fearOutOfSight,
    against: edges.filter((f) => against.includes(f.key)).map((f) => f.key),
  };

  const offered = addsFor(book, personId, kind, input.skill);

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!dcOk) return;
    setRolling(true);
    void onRoll({ ...input, personId, dc, label, askId: null, ...(offered.some((t) => t.id === adds) ? { adds } : {}) }).then((ok) => {
      if (ok) onClose();
      else setRolling(false);
    });
  }

  return (
    <form ref={ref} className="popover form check-form" aria-label="Roll a check" onSubmit={submit}>
      <div className="form-two">
        <Field label="Who rolls">
          <select value={personId} onChange={(e) => setPersonId(Number(e.target.value))}>
            {here.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What kind of roll" hint="A check is something attempted. A saving throw is something withstood.">
          <select value={kind} onChange={(e) => setKind(e.target.value === "save" ? "save" : "check")}>
            <option value="check">An ability check</option>
            <option value="save">A saving throw</option>
          </select>
        </Field>
      </div>
      {kind === "check" && (
        <div className="form-two">
          <Field label="Skill" hint="Picking a skill picks the ability it usually goes with. You can change the ability after.">
            <select
              value={skill}
              onChange={(e) => {
                const picked = skillOf(e.target.value);
                setSkill(picked?.id ?? "");
                if (picked) setAbility(picked.ability);
              }}
            >
              <option value="">No skill</option>
              {SKILLS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tool" hint="For something done with a tool: a lock picked, a paper forged, a tune played. Picking one picks the ability the book lists for it.">
            <select
              value={tool}
              onChange={(e) => {
                const picked = toolOf(e.target.value);
                setTool(picked?.id ?? "");
                if (picked && skill === "") setAbility(picked.ability);
              }}
            >
              <option value="">No tool</option>
              {TOOL_GROUPS.map((g) => (
                <optgroup key={g.id} label={g.name}>
                  {TOOLS.filter((t) => t.group === g.id).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
        </div>
      )}
      <div className="form-two">
        <Field label="Ability">
          <select value={ability} onChange={(e) => setAbility(ABILITIES.find((a) => a === e.target.value) ?? "dex")}>
            {ABILITIES.map((a) => (
              <option key={a} value={a}>
                {ABILITY_NAME[a]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="How hard it is">
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            {DIFFICULTIES.map((d) => (
              <option key={d.id} value={d.dc}>
                {d.name} ({d.dc})
              </option>
            ))}
            <option value="own">Another number</option>
          </select>
        </Field>
        {level === "own" && (
          <Field label="The number to reach">
            <input type="number" value={own} onChange={(e) => setOwn(e.target.value)} min={DC_MIN} max={DC_MAX} step={1} />
          </Field>
        )}
      </div>
      <Field label="How the moment leans" hint="Advantage rolls two dice and keeps the higher. Disadvantage keeps the lower.">
        <select value={edge} onChange={(e) => setEdge(e.target.value as Edge)}>
          <option value="none">Neither way</option>
          <option value="advantage">Advantage</option>
          <option value="disadvantage">Disadvantage</option>
        </select>
      </Field>
      {kind === "check" && asks.sight && (
        <label className="check">
          <input type="checkbox" checked={needsSight} onChange={(e) => setNeedsSight(e.target.checked)} />
          <span>This needs sight, and {who?.name} cannot see</span>
        </label>
      )}
      {kind === "check" && asks.hearing && (
        <label className="check">
          <input type="checkbox" checked={needsHearing} onChange={(e) => setNeedsHearing(e.target.checked)} />
          <span>This needs hearing, and {who?.name} cannot hear</span>
        </label>
      )}
      {kind === "check" && asks.fear && (
        <label className="check">
          <input type="checkbox" checked={fearOutOfSight} onChange={(e) => setFearOutOfSight(e.target.checked)} />
          <span>What {who?.name} fears is out of sight</span>
        </label>
      )}
      {edges.map((f) => (
        <label className="check" key={f.key}>
          <input
            type="checkbox"
            checked={against.includes(f.key)}
            onChange={(e) => setAgainst(e.target.checked ? [...against, f.key] : against.filter((k) => k !== f.key))}
            data-check-against={f.key}
          />
          <span>
            This is {againstRoll(f)} ({f.name})
          </span>
        </label>
      ))}
      <AddTicks offered={offered} adds={adds} onAdds={setAdds} />
      <Field label="What the roll is for" hint="Optional. The narrator sees this with the result.">
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} placeholder="Crossing the yard unseen" />
      </Field>
      <PlanWords book={book} personId={personId} input={input} dc={dcOk ? dc : 10} />
      <p className="fine">
        The app rolls, by the rule book, from the sheet. The result goes into the story and the narrator has to work with it. A sheet opens from
        the person's own page, on <a href={href.world(state.world.id, "people")}>the world's People page</a>.
      </p>
      <div className="row">
        <Button look="primary" type="submit" disabled={rolling || !dcOk}>
          Roll
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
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
  const [edge, setEdge] = useState<Edge>("none");
  const [fearOutOfSight, setFearOutOfSight] = useState(false);
  const [against, setAgainst] = useState<string[]>([]);
  const [adds, setAdds] = useState("");
  const [sent, setSent] = useState(false);
  const offered = addsFor(book, ask.personId, ask.kind, ask.skill);
  const who = state.people.find((p) => p.id === ask.personId)?.name ?? "Someone";
  const asks = asksOf(book, ask.personId);
  // What the narrator said the roll is against stands. What it left unsaid can be ticked, for someone it matters for.
  const said = ask.against ?? [];
  const edges = againstFor(sheetFor(book, ask.personId), ask.kind).filter((f) => !said.includes(f.key));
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
      <PlanWords book={book} personId={ask.personId} input={input} dc={ask.dc} />
      <div className="row">
        <label className="check-lean">
          <span className="sr-only">How the moment leans</span>
          <select value={edge} onChange={(e) => setEdge(e.target.value as Edge)} disabled={sent}>
            <option value="none">As it stands</option>
            <option value="advantage">With Advantage</option>
            <option value="disadvantage">With Disadvantage</option>
          </select>
        </label>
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
        <Button disabled={sent} onClick={() => roll(false)} title="Rolls, and leaves the next line to you.">
          Roll, then I write
        </Button>
        <Button disabled={sent} onClick={() => answer(onSkip)} title="No roll. The story goes on without one.">
          Not now
        </Button>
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
