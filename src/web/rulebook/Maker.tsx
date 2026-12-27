// Making a character step by step, on a sheet's page. The rules are in
// src/shared/rulebook-maker.ts; this only asks the questions in the book's
// order and shows, as each is answered, what the sheet comes to. Nothing is
// saved here: "Put it on the sheet" fills the boxes below, where everything
// can still be changed by hand, and Save is the sheet's own.

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Ability, ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { attackWords } from "../../shared/rulebook-attack.ts";
import { BORN_KIN, bornOpen, type Born } from "../../shared/rulebook-born.ts";
import { FEATS_FROM, featFrom, featsWith, takenBeside, type Feats } from "../../shared/rulebook-feats.ts";
import { STANDARD_ARRAY, speciesKey, startedFrom } from "../../shared/rulebook-character.ts";
import {
  OWN_HIGH,
  OWN_LOW,
  POINTS,
  makeCharacter,
  makerPlan,
  pointsSpent,
  startChoices,
  type MakerBook,
  type MakerChoices,
  type MakerPlan,
  type ScoreMethod,
} from "../../shared/rulebook-maker.ts";
import { characterOf, openWith, type Taken } from "../../shared/rulebook-levels.ts";
import { ABILITIES, ABILITY_NAME, abilityModifier, signed, skillOf, toolOf, type SkillId, type ToolId } from "../../shared/rulebook-play.ts";
import type { SheetFromBook } from "../../shared/rulebook-sheet.ts";
import { spellFacts } from "../../shared/rulebook-spells.ts";
import { BOOK_RECOMMENDED, bookProblem, bookSize, bookWords, savantOf, type HasSavant } from "../../shared/rulebook-spellbook.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Notice } from "../ui.tsx";
import type { OwnSubclass, Path } from "../../shared/rulebook-subclass.ts";
import { pathOpen } from "../../shared/rulebook-subpath.ts";
import { SubclassPicks } from "./Subclasses.tsx";
import { BornPicks, bornQuestions } from "./BornPicks.tsx";
import { ClassPicks } from "./ClassPicks.tsx";
import { SpellWords } from "./SpellList.tsx";
import type { AlwaysSpell } from "../../shared/rulebook-picks.ts";

/** "a Fighter", "an Elf". */
const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
const METHOD_WORDS: Record<ScoreMethod, string> = {
  array: "Standard Array: 15, 14, 13, 12, 10 and 8",
  points: `Point Cost: ${POINTS} points to spend`,
  own: "Typed in: rolled, or as your table agreed",
};

/**
 * Something chosen on a sheet's page that is not in the sheet's boxes yet: a
 * class, the answers of the steps, a new level. Saving the sheet as it stands
 * would lose it without a word, so Save is told of it: Save puts it on the
 * sheet first, or stops and says what is still in the way.
 */
export interface Waiting {
  /** What it is, in a few words that fit a sentence: "a level 3 Fighter", "level 4". */
  words: string;
  /** What Save does with it, as a whole sentence. */
  does: string;
  /** What still stops it from going onto the sheet. With any, Save stops and says the first. */
  problems: string[];
  /** Puts it into the sheet's boxes, as its own button does. */
  take: () => void;
}

interface Props {
  cls: ClassEntry;
  level: number;
  background: BackgroundEntry | null;
  species: SpeciesEntry | null;
  /** The world is played the Full way: equipment, attacks and spells are part of it. */
  full: boolean;
  /** The subclasses this world has of its own. */
  subclasses: OwnSubclass[];
  onTaken: (taken: SheetFromBook, from: { name: string; page: number }) => void;
  onClose: () => void;
  /** Tells the sheet what the steps hold that is not on it yet, so that Save does not lose it. */
  onWaiting?: (waiting: Waiting | null) => void;
}

/** Opens the book's armour, weapons and spells once, then asks the questions. */
export function Maker(props: Props) {
  const [book, setBook] = useState<MakerBook | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    Promise.all([api.rulebookEntries("armor"), api.rulebookEntries("weapon"), api.rulebookEntries("spell")])
      .then(([armor, weapons, spells]) => {
        if (gone) return;
        setBook({
          armor: armor.filter((e): e is ArmorEntry => e.kind === "armor"),
          weapons: weapons.filter((e): e is WeaponEntry => e.kind === "weapon"),
          spells: spells.filter((e): e is SpellEntry => e.kind === "spell"),
        });
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, []);

  // Until the questions are on the page, Save cannot put their answers on the sheet, and says so.
  const { onWaiting, cls, level, background, species } = props;
  const opening = !book;
  useEffect(() => {
    if (!opening) return;
    onWaiting?.({
      words: startedFrom(cls, level, background, species),
      does: "",
      problems: [error ?? "The rule book is still opening. Press Save again in a moment."],
      take: () => {},
    });
  }, [opening, error, onWaiting, cls, level, background, species]);
  // With the steps closed, nothing of theirs waits any longer.
  useEffect(() => () => onWaiting?.(null), [onWaiting]);

  if (error) return <Notice>{error}</Notice>;
  if (!book) return <p className="muted">Opening the rule book...</p>;
  // Another class, level, background or species is another set of questions: start them afresh.
  return <Steps key={`${props.cls.id}/${props.level}/${props.background?.id ?? ""}/${props.species?.id ?? ""}`} book={book} {...props} />;
}

function Steps({ cls, level, background, species, full, subclasses, book, onTaken, onClose, onWaiting }: Props & { book: MakerBook }) {
  const plan = useMemo(() => makerPlan(cls, level, background, species, book), [cls, level, background, species, book]);
  const [choices, setChoices] = useState<MakerChoices>(() => startChoices(plan));
  // Scores are kept as typed, so a box can be emptied on the way to another number.
  const [typed, setTyped] = useState<Record<Ability, string>>(() => Object.fromEntries(ABILITIES.map((a) => [a, String(plan.suggested[a])])) as Record<Ability, string>);
  /** One of the world's own subclasses, in place of the book's, with what it lets them choose. */
  const [path, setPath] = useState<{ path: Path; own: OwnSubclass } | undefined>(undefined);
  const own = path?.own;
  const made = useMemo(() => makeCharacter(cls, level, background, species, choices, book, { full, ...(own ? { own } : {}) }), [cls, level, background, species, choices, book, full, own]);
  /** What their species lets them choose is kept beside the choices of the steps, and can be changed on the sheet later. */
  const [born, setBorn] = useState<Born | undefined>(undefined);
  const kin = species ? speciesKey(species) : undefined;
  /** And what they choose of the feats their background and an invocation give. */
  const [feats, setFeats] = useState<Feats | undefined>(undefined);
  const plainCharacter = { ...characterOf(cls, level, background, species, choices), ...(born ? { born } : {}), ...(feats ? { feats } : {}) };
  const bornProps = { kin, background: background?.id ?? null, has: [...made.sheet.skills, ...made.sheet.tools], born, taken: takenBeside(plainCharacter, kin, "species") };
  const featAsked = (full ? FEATS_FROM : [])
    .filter((from) => featFrom(plainCharacter, from))
    .map((from) => {
      const props = { kin, background: background?.id ?? null, has: bornProps.has, born: featFrom(plainCharacter, from), feat: { from, character: plainCharacter } };
      const title = from === "lessons" ? "Lessons of the First Ones" : `Magic Initiate, from being ${aOr(background?.name ?? "initiate")}`;
      return { from, props, title, left: bornOpen(bornQuestions(props, book.spells), props.born) };
    });
  const bornLeft = bornOpen(bornQuestions(bornProps, book.spells), born);
  const taken: Taken = path ? { printed: false, ...path } : { printed: choices.subclass };
  const character = { ...plainCharacter, ...path };
  const open = [...openWith(made.open, taken, path ? pathOpen(path.own, { ...made.sheet, character }) : []), ...bornLeft.map((label) => `Species: ${label}.`), ...featAsked.flatMap((f) => f.left.map((label) => `${f.title}: ${label}.`))];
  const set = (patch: Partial<MakerChoices>): void => setChoices((c) => ({ ...c, ...patch }));

  /** The sheet remembers what it was made from and each choice, so that they can go up a level by the same steps. */
  function put(): void {
    onTaken(
      { sheet: { ...made.sheet, character }, notes: made.left },
      { name: startedFrom(cls, level, background, species), page: cls.page },
    );
  }
  // Save on the sheet does the same as "Put it on the sheet" before it saves, so that the answers given here are never lost.
  const putRef = useRef(put);
  putRef.current = put;
  const stops = made.problems.join("\n");
  useEffect(() => {
    const words = startedFrom(cls, level, background, species);
    onWaiting?.({
      words,
      does: `Save puts ${words} on the sheet as the steps have them, and keeps it.`,
      problems: stops === "" ? [] : stops.split("\n"),
      take: () => putRef.current(),
    });
  }, [stops, onWaiting, cls, level, background, species]);

  function setScores(next: Record<Ability, number>): void {
    set({ scores: next });
    setTyped(Object.fromEntries(ABILITIES.map((a) => [a, String(next[a])])) as Record<Ability, string>);
  }
  function setMethod(method: ScoreMethod): void {
    // The Standard Array as the book suggests it is also a fair place for the other two ways to start: it costs exactly 27 points.
    set({ method, scores: { ...plan.suggested } });
    setTyped(Object.fromEntries(ABILITIES.map((a) => [a, String(plan.suggested[a])])) as Record<Ability, string>);
  }
  /** In the Standard Array each number goes to one ability: taking one that another has swaps the two. */
  function placeInArray(ability: Ability, value: number): void {
    const other = ABILITIES.find((a) => a !== ability && choices.scores[a] === value);
    const next = { ...choices.scores, [ability]: value };
    if (other) next[other] = choices.scores[ability];
    setScores(next);
  }
  function typeScore(ability: Ability, text: string): void {
    setTyped({ ...typed, [ability]: text });
    set({ scores: { ...choices.scores, [ability]: /^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN } });
  }
  function improve(i: number, slot: 0 | 1, ability: Ability | null): void {
    set({ improvements: choices.improvements.map((pair, at) => (at === i ? (slot === 0 ? [ability, pair[1] ?? null] : [pair[0] ?? null, ability]) : pair)) });
  }
  const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));

  const spent = choices.method === "points" ? pointsSpent(choices.scores) : null;
  const proficient = made.sheet.skills;
  const classPicked = choices.classSkills.length;
  const expertAmong = plan.expertise ? proficient.filter((id) => plan.expertise!.among === null || plan.expertise!.among.includes(id)) : [];
  const v = made.sheet.vitals;
  // A world played Light keeps no attacks and no spells, so only the choices that touch a check are asked there.
  const classAsks = full ? made.picks : made.picks.filter((p) => p.id === "order" || p.id === "lore-skills");
  const abilityOptions = (among: readonly Ability[], none: string) => (
    <>
      <option value="">{none}</option>
      {among.map((a) => (
        <option key={a} value={a}>
          {ABILITY_NAME[a]}
        </option>
      ))}
    </>
  );
  let step = 0;

  return (
    <div className="maker" data-maker>
      <section className="maker-step" data-maker-step="scores">
        <h4 className="maker-head">{++step}. Ability scores</h4>
        <Field label="How the six scores are made" hint="The rule book's three ways. Dice are not rolled here: roll them at your table and type the scores in.">
          <select value={choices.method} onChange={(e) => setMethod(e.target.value as ScoreMethod)} data-maker-method>
            {(Object.keys(METHOD_WORDS) as ScoreMethod[]).map((m) => (
              <option key={m} value={m}>
                {METHOD_WORDS[m]}
              </option>
            ))}
          </select>
        </Field>
        <div className="sheet-scores maker-scores" role="group" aria-label="Scores before anything raises them">
          {ABILITIES.map((a) => (
            <Field key={a} label={ABILITY_NAME[a]}>
              {choices.method === "array" ? (
                <select value={choices.scores[a]} onChange={(e) => placeInArray(a, Number(e.target.value))} data-maker-score={a}>
                  {STANDARD_ARRAY.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  value={typed[a]}
                  onChange={(e) => typeScore(a, e.target.value)}
                  min={choices.method === "points" ? 8 : OWN_LOW}
                  max={choices.method === "points" ? 15 : OWN_HIGH}
                  step={1}
                  data-maker-score={a}
                />
              )}
            </Field>
          ))}
        </div>
        {choices.method === "array" && (
          <p className="muted">
            They start where the book suggests for {aOr(cls.name)}. Picking a number another ability has swaps the two.
          </p>
        )}
        {choices.method === "points" && (
          <p className="muted" data-maker-points>
            {spent === null ? "Each score is from 8 to 15." : `${spent} of ${POINTS} points spent.`}
          </p>
        )}
        {background && plan.raises.length > 0 && (
          <div className="form-two">
            <Field label={`What ${background.name} raises`} hint={`${plan.raises.map((a) => ABILITY_NAME[a]).join(", ")}: one by 2 and another by 1, or all three by 1.`}>
              <select
                value={choices.raise?.pattern ?? ""}
                onChange={(e) => set({ raise: e.target.value === "" ? null : { pattern: e.target.value as "2-1" | "1-1-1", two: null, one: null } })}
                data-maker-raise
              >
                <option value="">Not chosen yet</option>
                <option value="2-1">One by 2, another by 1</option>
                <option value="1-1-1">All three by 1</option>
              </select>
            </Field>
            {choices.raise?.pattern === "2-1" && (
              <div className="form-two">
                <Field label="By 2">
                  <select
                    value={choices.raise.two ?? ""}
                    onChange={(e) => set({ raise: { ...choices.raise!, two: (e.target.value || null) as Ability | null } })}
                    data-maker-raise-two
                  >
                    {abilityOptions(plan.raises, "Choose")}
                  </select>
                </Field>
                <Field label="By 1">
                  <select
                    value={choices.raise.one ?? ""}
                    onChange={(e) => set({ raise: { ...choices.raise!, one: (e.target.value || null) as Ability | null } })}
                    data-maker-raise-one
                  >
                    {abilityOptions(
                      plan.raises.filter((a) => a !== choices.raise?.two),
                      "Choose",
                    )}
                  </select>
                </Field>
              </div>
            )}
          </div>
        )}
        {plan.improvements.length > 0 && (
          <div className="field" role="group" aria-label="Ability Score Improvements">
            <span className="field-label">Ability Score Improvements</span>
            <span className="field-hint">Each raises one score by 2 or two scores by 1. Pick the same score twice for 2. One traded for another feat stays unplaced.</span>
            {plan.improvements.map((at, i) => (
              <div key={at} className="maker-improve">
                <span className="fine">Level {at}</span>
                {([0, 1] as const).map((slot) => (
                  <select
                    key={slot}
                    aria-label={`Level ${at}, point ${slot + 1}`}
                    value={choices.improvements[i]?.[slot] ?? ""}
                    onChange={(e) => improve(i, slot, (e.target.value || null) as Ability | null)}
                    data-maker-improve={`${at}-${slot}`}
                  >
                    {abilityOptions(ABILITIES, "Not placed")}
                  </select>
                ))}
              </div>
            ))}
          </div>
        )}
        <p className="maker-sum" data-maker-scores>
          As they stand: {ABILITIES.map((a) => `${ABILITY_NAME[a]} ${made.scores[a]} (${signed(abilityModifier(made.scores[a]))})`).join(", ")}.
        </p>
      </section>

      {(plan.classSkills || plan.speciesSkill || plan.expertise) && (
        <section className="maker-step" data-maker-step="skills">
          <h4 className="maker-head">{++step}. Skills</h4>
          {plan.classSkills && (
            <div className="field" role="group" aria-label="Skills from the class">
              <span className="field-label">
                {plan.classSkills.count} from the {cls.name}'s list
              </span>
              <span className="field-hint">
                {classPicked} of {plan.classSkills.count} chosen.
                {plan.classSkills.given.length > 0 && ` ${background?.name ?? "The background"} gives ${plan.classSkills.given.map((id) => skillOf(id)?.name ?? id).join(" and ")} already.`}
              </span>
              <div className="sheet-picks">
                {plan.classSkills.from.map((id) => {
                  const given = plan.classSkills!.given.includes(id);
                  const on = choices.classSkills.includes(id);
                  return (
                    <label key={id} className="pick">
                      <input
                        type="checkbox"
                        checked={given || on}
                        disabled={given || (!on && classPicked >= plan.classSkills!.count)}
                        onChange={(e) => set({ classSkills: toggle<SkillId>(choices.classSkills, id, e.target.checked) })}
                        data-maker-skill={id}
                      />
                      <span className="pick-name">{skillOf(id)?.name ?? id}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          {plan.speciesSkill && species && (
            <Field label={`One more from being ${aOr(species.name)}`}>
              <select value={choices.speciesSkill ?? ""} onChange={(e) => set({ speciesSkill: (e.target.value || null) as SkillId | null })} data-maker-species-skill>
                <option value="">Not chosen yet</option>
                {plan.speciesSkill.among
                  .filter((id) => id === choices.speciesSkill || !proficient.includes(id))
                  .map((id) => (
                    <option key={id} value={id}>
                      {skillOf(id)?.name ?? id}
                    </option>
                  ))}
              </select>
            </Field>
          )}
          {plan.expertise && (
            <div className="field" role="group" aria-label="Expertise">
              <span className="field-label">Expertise in {plan.expertise.count}</span>
              <span className="field-hint">Only in a skill they are proficient in. {choices.expertise.length} of {plan.expertise.count} chosen.</span>
              {expertAmong.length === 0 ? (
                <p className="muted">Choose their skills above first.</p>
              ) : (
                <div className="sheet-picks">
                  {expertAmong.map((id) => {
                    const on = choices.expertise.includes(id);
                    return (
                      <label key={id} className="pick">
                        <input
                          type="checkbox"
                          checked={on}
                          disabled={!on && choices.expertise.length >= plan.expertise!.count}
                          onChange={(e) => set({ expertise: toggle<SkillId>(choices.expertise, id, e.target.checked) })}
                          data-maker-expertise={id}
                        />
                        <span className="pick-name">{skillOf(id)?.name ?? id}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {plan.tools.length > 0 && (
        <section className="maker-step" data-maker-step="tools">
          <h4 className="maker-head">{++step}. Tools</h4>
          {plan.tools.map((choice, i) => (
            <div key={choice.from} className="form-two">
              {Array.from({ length: choice.count }, (_, j) => (
                <Field key={j} label={`${choice.from === "class" ? cls.name : (background?.name ?? "Background")}${choice.count > 1 ? `, ${j + 1} of ${choice.count}` : ""}`}>
                  <select
                    value={choices.tools[i]?.[j] ?? ""}
                    onChange={(e) => {
                      const mine = [...(choices.tools[i] ?? [])];
                      if (e.target.value) mine[j] = e.target.value as ToolId;
                      else mine.splice(j, 1);
                      set({ tools: choices.tools.map((list, at) => (at === i ? [...new Set(mine.filter(Boolean))] : list)) });
                    }}
                    data-maker-tool={`${choice.from}-${j}`}
                  >
                    <option value="">Not chosen yet</option>
                    {choice.among
                      .filter((id) => id === choices.tools[i]?.[j] || !(choices.tools[i] ?? []).includes(id))
                      .map((id) => (
                        <option key={id} value={id}>
                          {toolOf(id)?.name ?? id}
                        </option>
                      ))}
                  </select>
                </Field>
              ))}
            </div>
          ))}
        </section>
      )}

      {species && kin && BORN_KIN.includes(kin) && (
        <section className="maker-step" data-maker-step="species">
          <h4 className="maker-head">
            {++step}. What being {aOr(species.name)} lets them choose
          </h4>
          <BornPicks {...bornProps} spells={book.spells} onChange={setBorn} />
        </section>
      )}

      {(plan.subclass || classAsks.length > 0) && (
        <section className="maker-step" data-maker-step="class">
          <h4 className="maker-head">
            {++step}. What {aOr(cls.name)} chooses
          </h4>
          {plan.subclass && (
            <SubclassPicks
              cls={cls}
              printed={plan.subclass.name}
              subclasses={subclasses}
              taken={taken}
              sheet={{ ...made.sheet, character }}
              spells={book.spells}
              onChange={(t) => {
                set({ subclass: t.printed });
                setPath(t.path && t.own ? { path: t.path, own: t.own } : undefined);
              }}
              mark="maker"
            />
          )}
          <ClassPicks picks={classAsks} answers={choices.picks} weapons={book.weapons} onChange={(picks) => set({ picks })} />
        </section>
      )}

      {featAsked.length > 0 && (
        <section className="maker-step" data-maker-step="feats">
          <h4 className="maker-head">{++step}. What their {featAsked.length === 1 ? "feat asks" : "feats ask"}</h4>
          {featAsked.map((f) => (
            <div key={f.from} data-maker-feat={f.from}>
              <p className="muted">{f.title}</p>
              <BornPicks {...f.props} spells={book.spells} onChange={(next) => setFeats(featsWith(feats, f.from, next))} />
            </div>
          ))}
        </section>
      )}

      {full && plan.equipment.length > 0 && (
        <section className="maker-step" data-maker-step="equipment">
          <h4 className="maker-head">{++step}. Starting equipment</h4>
          <p className="muted">Armour and a Shield set the Armor Class, and each weapon becomes an attack. A sheet keeps no list of the rest.</p>
          {plan.equipment.map((choice, i) => {
            const giver = choice.from === "class" ? cls.name : (background?.name ?? "Background");
            return (
              <div key={choice.from} className="field" role="radiogroup" aria-label={`${giver}'s starting equipment`}>
                <span className="field-label">From {giver}</span>
                {choice.options.map((o) => (
                  <label key={o.key} className="pick maker-option">
                    <input
                      type="radio"
                      name={`maker-equipment-${choice.from}`}
                      checked={choices.equipment[i] === o.key}
                      onChange={() => set({ equipment: choices.equipment.map((k, at) => (at === i ? o.key : k)) })}
                      data-maker-equipment={`${choice.from}-${o.key}`}
                    />
                    <span className="pick-name">
                      {o.key}: {o.text}
                    </span>
                  </label>
                ))}
              </div>
            );
          })}
        </section>
      )}

      {full && plan.spells && (
        <section className="maker-step" data-maker-step="spells">
          <h4 className="maker-head">{++step}. Spells</h4>
          <SpellPicks spells={plan.spells} choices={choices} set={set} cantrips={made.cantrips} always={made.always} level={plan.level} savant={savantOf(plan.subclass !== null && choices.subclass, own)} />
        </section>
      )}

      <section className="maker-step" data-maker-step="result">
        <h4 className="maker-head">{++step}. What it comes to</h4>
        {made.problems.map((p) => (
          <Notice key={p}>{p}</Notice>
        ))}
        {v && (
          <p className="maker-sum" data-maker-vitals>
            Armor Class {v.ac}, Hit Points {v.hpMax}, Initiative {signed(v.initiative)}, Proficiency Bonus {signed(made.sheet.proficiency)}.
          </p>
        )}
        {(made.sheet.attacks ?? []).length > 0 && (
          <ul className="maker-list" data-maker-attacks>
            {(made.sheet.attacks ?? []).map((a) => (
              <li key={a.name}>
                {attackWords(a)}
                {/* The mastery property they use with it, as the choice above put it on the attack. */}
                {/Mastery, \w+:/.test(a.rider) && <span className="fine"> {a.rider.slice(a.rider.search(/Mastery, \w+:/))}</span>}
              </li>
            ))}
          </ul>
        )}
        {open.length > 0 ? (
          <div data-maker-open>
            <p className="muted">Still to choose. You can put it on the sheet as it is, and each of these stays a line to do by hand.</p>
            <ul className="maker-list">
              {open.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="muted" data-maker-done>
            Every choice the app can make for them is made.
          </p>
        )}
        <div className="row">
          <Button
            small
            look="primary"
            disabled={made.problems.length > 0}
            onClick={put}
            data-maker-take
          >
            Put it on the sheet
          </Button>
          <Button small onClick={onClose}>
            Close the steps
          </Button>
        </div>
      </section>
    </div>
  );
}

/**
 * A caster's cantrips and prepared spells, ticked from the class's own list. Shared by the steps and by going up a level.
 * A Wizard's spellbook is chosen first, and their prepared spells are offered from it alone.
 */
export function SpellPicks({
  spells: asked,
  choices,
  set,
  cantrips: cantripCount,
  always = [],
  level = 1,
  savant = false,
  locked,
}: {
  spells: NonNullable<MakerPlan["spells"]>;
  choices: Pick<MakerChoices, "cantrips" | "spells" | "spellbook">;
  set: (patch: Partial<MakerChoices>) => void;
  /** How many cantrips they choose, when a choice of the class gives one more than its table. */
  cantrips?: number;
  /** The spells they always have prepared: shown as theirs, and not offered again. */
  always?: readonly AlwaysSpell[];
  /** Their level in the class, for what a Wizard's spellbook holds by then. */
  level?: number;
  /** A Wizard whose subclass adds spells of a school to the book for free, as the book's Evoker does. */
  savant?: HasSavant;
  /** At a new level: whether a spell already saved on the sheet has to stay, as the book lets it change (rulebook-spell-swap.ts). */
  locked?: (name: string) => boolean;
}) {
  const theirs = (name: string): boolean => always.some((a) => a.name.toLowerCase() === name.toLowerCase());
  const spells = { ...asked, cantrips: cantripCount ?? asked.cantrips, list: asked.list.filter((s) => !theirs(s.name)) };
  // The one spell whose own words are open, right under its row. A spell of the book has a row in two lists.
  const [reading, setReading] = useState("");
  /** One spell to choose: its box and name, its heading in a line, and the way to what it does. */
  const row = (s: SpellEntry, on: boolean, full: boolean, change: (on: boolean) => void, list: "spell" | "book" = "spell") => {
    const key = `${list}:${s.id}`;
    // One saved on the sheet that cannot be taken off now. Out of the book, it would no longer be prepared either.
    const stays = on && !!locked?.(s.name) && (list === "spell" || choices.spells.includes(s.name));
    return (
      <Fragment key={s.id}>
        <div className="spell-pick">
          <label className="pick" title={stays ? "Saved on their sheet, and it cannot be taken off now." : undefined}>
            <input
              type="checkbox"
              checked={on}
              disabled={(!on && full) || stays}
              onChange={(e) => change(e.target.checked)}
              {...(list === "book" ? { "data-maker-book": s.name } : { "data-maker-spell": s.name })}
              {...(stays ? { "data-spell-stays": "" } : {})}
            />
            <span className="pick-name">{s.name}</span>
          </label>
          <div className="spell-more">
            <span className="fine" data-spell-facts={s.name}>
              {spellFacts(s)}
            </span>{" "}
            <Button small aria-expanded={reading === key} onClick={() => setReading(reading === key ? "" : key)} data-spell-read={s.name}>
              What it does
            </Button>
          </div>
        </div>
        {reading === key && <SpellWords spell={s} onClose={() => setReading("")} />}
      </Fragment>
    );
  };
  // Which spell levels are unfolded. A long list stays folded until asked for; level 1 starts open.
  const [unfolded, setUnfolded] = useState<number[]>([1]);
  const [bookUnfolded, setBookUnfolded] = useState<number[]>([1]);
  const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));
  const cantrips = spells.list.filter((s) => s.level === 0);
  const spellLevels = [...new Set(spells.list.filter((s) => s.level > 0).map((s) => s.level))];
  // A Wizard's spellbook. Choices from before the app kept one start it as the spells they prepared.
  const kept = !!spells.spellbook;
  const inBook = kept ? (choices.spellbook ?? choices.spells) : [];
  // A spell they always have prepared is offered for the book all the same: Spell Mastery and Signature Spells are chosen "in your spellbook".
  const bookList = asked.list.filter((s) => s.level > 0);
  const bookLevels = [...new Set(bookList.map((s) => s.level))];
  const bookEntries = bookList.filter((s) => inBook.includes(s.name));
  const bookFull = (s: SpellEntry): boolean => bookProblem([...bookEntries, s], level, savant) !== "";
  /** What a caster prepares from: the class's list, or for a Wizard the spells of their book. */
  const offered = kept ? bookEntries.filter((s) => !theirs(s.name)) : spells.list.filter((s) => s.level > 0);
  const preparedLevels = kept ? spellLevels.filter((lvl) => offered.some((s) => s.level === lvl)) : spellLevels;
  return (
    <>
      <p className="muted" data-maker-spell-rule>
        Only the class's own spells are offered, and only of a level they have spell slots for. Under each is its school, how long it takes to cast,
        how far it reaches and how long it lasts. "What it does" opens the rule book's own words for it.
        {kept ? " A Wizard chooses the spells of their spellbook first, and prepares spells from the book." : ""}
      </p>
      {always.length > 0 && (
        <p className="maker-sum" data-maker-always>
          Always prepared, and counted against nothing: {always.map((a) => `${a.name} (${a.from}${a.free > 0 ? `, ${a.free === 1 ? "once" : `${a.free} times`} without a spell slot before a Long Rest` : a.per === -1 ? ", without a spell slot" : ""})`).join(", ")}.
        </p>
      )}
      {spells.cantrips > 0 && (
        <div className="field" role="group" aria-label="Cantrips">
          <span className="field-label">Cantrips</span>
          <span className="field-hint" data-maker-cantrips>
            {choices.cantrips.length} of {spells.cantrips} chosen.
          </span>
          <div className="sheet-picks">
            {cantrips.map((s) => row(s, choices.cantrips.includes(s.name), choices.cantrips.length >= spells.cantrips, (on) => set({ cantrips: toggle(choices.cantrips, s.name, on) })))}
          </div>
        </div>
      )}
      {kept && (
        <div className="field" role="group" aria-label="Spellbook">
          <span className="field-label">Spellbook</span>
          <span className="field-hint" data-maker-spellbook>
            {bookEntries.length} of {bookSize(level, savant)} chosen. The class puts in {bookWords(level, savant)} The rule book recommends {BOOK_RECOMMENDED.slice(0, -1).join(", ")} and{" "}
            {BOOK_RECOMMENDED.at(-1)} to start with. A spell copied into the book in the story is added on the sheet.
          </span>
          {bookLevels.map((lvl) => {
            const here = bookList.filter((s) => s.level === lvl);
            const picked = here.filter((s) => inBook.includes(s.name)).length;
            return (
              <details
                key={lvl}
                className="maker-spells"
                open={bookUnfolded.includes(lvl)}
                onToggle={(e) => {
                  const now = e.currentTarget.open;
                  setBookUnfolded((was) => (now ? [...new Set([...was, lvl])] : was.filter((x) => x !== lvl)));
                }}
                data-maker-book-level={lvl}
              >
                <summary>
                  Level {lvl}
                  <span className="fine"> {picked > 0 ? `${picked} in the book` : `${here.length} to choose from`}</span>
                </summary>
                <div className="sheet-picks">
                  {here.map((s) =>
                    row(
                      s,
                      inBook.includes(s.name),
                      bookFull(s),
                      // A spell taken out of the book is no longer prepared either.
                      (on) => set({ spellbook: toggle(inBook, s.name, on), ...(on ? {} : { spells: choices.spells.filter((n) => n !== s.name) }) }),
                      "book",
                    ),
                  )}
                </div>
              </details>
            );
          })}
        </div>
      )}
      <div className="field" role="group" aria-label="Prepared spells">
        <span className="field-label">Prepared spells</span>
        <span className="field-hint" data-maker-prepared>
          {choices.spells.length} of {spells.prepared} chosen, of level 1{spells.maxLevel > 1 ? ` to ${spells.maxLevel}` : ""}
          {kept ? ", from the spellbook" : ""}.{kept && offered.length === 0 ? " Choose the spellbook first: its spells are offered here." : ""}
        </span>
        {preparedLevels.map((lvl) => {
          const here = offered.filter((s) => s.level === lvl);
          const picked = here.filter((s) => choices.spells.includes(s.name)).length;
          return (
            <details
              key={lvl}
              className="maker-spells"
              open={unfolded.includes(lvl)}
              onToggle={(e) => {
                const now = e.currentTarget.open;
                setUnfolded((was) => (now ? [...new Set([...was, lvl])] : was.filter((x) => x !== lvl)));
              }}
              data-maker-spell-level={lvl}
            >
              <summary>
                Level {lvl}
                <span className="fine"> {picked > 0 ? `${picked} chosen` : `${here.length} to choose from`}</span>
              </summary>
              <div className="sheet-picks">
                {here.map((s) => row(s, choices.spells.includes(s.name), choices.spells.length >= spells.prepared, (on) => set({ spells: toggle(choices.spells, s.name, on) })))}
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
