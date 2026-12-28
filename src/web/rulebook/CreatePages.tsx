// What stands on the pages that make a character, one function a page. Each
// option is a row: its name to choose, what it is in plain words, its facts,
// and a press away the whole of what the rule book prints. Reading is apart
// from choosing: nothing opens, closes or moves because something was chosen.

import { Fragment, useMemo, useState, type ReactNode } from "react";
import type { Ability, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry } from "../../shared/rulebook.ts";
import { attackWords } from "../../shared/rulebook-attack.ts";
import { ORIGIN_FEATS } from "../../shared/rulebook-born.ts";
import { LEVEL_MAX, STANDARD_ARRAY, speciesKey } from "../../shared/rulebook-character.ts";
import { CLASS_NOTES, SUBCLASS_LEVEL, classKeyOf } from "../../shared/rulebook-classes.ts";
import type { Draft } from "../../shared/rulebook-creation.ts";
import type { OwnSpecies } from "../../shared/rulebook-levels.ts";
import { OWN_HIGH, OWN_LOW, POINTS, gearOf, pointsSpent, type EquipmentOption, type MadeCharacter, type MakerBook, type MakerChoices, type MakerPlan, type ScoreMethod } from "../../shared/rulebook-maker.ts";
import { ABILITY_PITCH, BACKGROUND_PITCH, CLASS_PITCH, EXPERTISE_WORDS, PROFICIENT_WORDS, SKILL_PITCH, SPECIES_PITCH, SUBCLASS_PITCH, optionWords } from "../../shared/rulebook-pitches.ts";
import { ABILITIES, ABILITY_NAME, abilityModifier, signed, skillOf, toolFrom, toolOf, type SkillId, type ToolId } from "../../shared/rulebook-play.ts";
import { spellFacts } from "../../shared/rulebook-spells.ts";
import type { OwnSubclass } from "../../shared/rulebook-subclass.ts";
import { GEAR_AT, TOOLS_AT, featAt, optionAt, speciesAt, thingWords, toolWords } from "../../shared/rulebook-things.ts";
import { Field } from "../ui.tsx";
import { BookWords, useBook } from "./BookWords.tsx";
import { ReadMore, type PickReading } from "./ClassPicks.tsx";
import { Credit } from "./RulebookPage.tsx";
import { SubclassFeatures, subclassesFor } from "./Subclasses.tsx";

/** "a Fighter", "an Elf". */
export const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
const plain = (name: string): string => name.replace(/[’`]/g, "'").toLowerCase();
const toggled = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));

// ---- the pieces every page is made of ---------------------------------------------------------

/** What is known of an option, a word and its answer at a time. An empty answer is left out. */
export function Facts({ of }: { of: readonly (readonly [string, string])[] }) {
  const said = of.filter(([, value]) => value !== "");
  if (said.length === 0) return null;
  return (
    <dl className="weapon-facts option-facts">
      {said.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One option of a page: chosen by its name, and read without choosing it. */
export function Option({
  kind = "radio",
  group,
  name,
  words,
  why,
  on,
  disabled,
  onChoose,
  mark,
  children,
}: {
  kind?: "radio" | "checkbox";
  /** The radio buttons that go together. */
  group?: string;
  name: string;
  words: string;
  /** Why it cannot be chosen now. */
  why?: string | undefined;
  on: boolean;
  disabled?: boolean;
  onChoose: (on: boolean) => void;
  /** What a test, and nobody else, finds it by. */
  mark: Record<string, string>;
  children?: ReactNode;
}) {
  return (
    <div className="option" data-option={name}>
      <label className="pick">
        <input type={kind} name={group} checked={on} disabled={disabled} onChange={(e) => onChoose(e.target.checked)} {...mark} />
        <span className="pick-name">
          <span className="option-name">{name}</span>
          {why && <span className="field-hint">{why}</span>}
          {words && <span className="field-hint option-does">{words}</span>}
        </span>
      </label>
      {children}
    </div>
  );
}

const Heading = ({ children, hint }: { children: ReactNode; hint?: ReactNode }) => (
  <div className="create-part-head">
    <h4>{children}</h4>
    {hint && <p className="muted">{hint}</p>}
  </div>
);

interface Feature {
  level: number;
  name: string;
  does: string;
  section?: string | undefined;
}
/** What a class or a subclass gives, level by level, each with the book's own words a press away. */
function Features({ of }: { of: readonly Feature[] }) {
  return (
    <ul className="feature-list">
      {of.map((f) => (
        <li key={`${f.level}-${f.name}`}>
          <b>{f.name}</b> <span className="fine">Level {f.level}.</span>
          <span className="gives-does">{f.does}</span>
          {f.section && (
            <ReadMore name={f.name} word="The book's words">
              <BookWords section={f.section} />
            </ReadMore>
          )}
        </li>
      ))}
    </ul>
  );
}
const withSection = (features: readonly { level: number; name: string; does: string }[], printed: readonly { name: string; section: string; level: number }[]): Feature[] =>
  features.map((f) => ({ ...f, section: printed.find((p) => plain(p.name) === plain(f.name))?.section }));

export interface PageProps {
  draft: Draft;
  /** The questions, once there is a class to ask them of. */
  plan: MakerPlan;
  made: MadeCharacter;
  choices: MakerChoices;
  set: (patch: Partial<MakerChoices>) => void;
  book: MakerBook;
  full: boolean;
}
type Change = (patch: Partial<Draft>) => void;

// ---- race, class, background --------------------------------------------------------------------

export function RacePage({ species, own, chosen, change }: { species: readonly SpeciesEntry[]; own: readonly OwnSpecies[]; chosen: SpeciesEntry | null; change: Change }) {
  const printed = species.filter((s) => s.like === undefined);
  const theirs = species.filter((s) => s.like !== undefined);
  const row = (s: SpeciesEntry) => {
    const mine = own.find((o) => o.id === s.id);
    const kin = speciesKey(s);
    return (
      <Option
        key={s.id}
        group="create-race"
        name={s.name}
        words={mine ? mine.about || (s.likeName ? `A people of this world, who play by the traits of ${aOr(s.likeName)}.` : "A people of this world.") : (SPECIES_PITCH[s.id] ?? "")}
        on={chosen?.id === s.id}
        onChoose={() => change({ species: s })}
        mark={{ "data-create-race": s.id }}
      >
        <Facts
          of={[
            ["Size", s.size],
            ["Speed", s.speed],
            [s.likeName ? `Traits of ${aOr(s.likeName)}` : "Traits", s.traits.join(", ")],
            ["Of their own", (s.ownTraits ?? []).join("; ")],
          ]}
        />
        {kin && s.section !== "" && (
          <ReadMore name={s.name} word="Every trait in full">
            <BookWords section={speciesAt(kin)} />
          </ReadMore>
        )}
      </Option>
    );
  };
  return (
    <>
      <p className="muted">What they are born as. The rule book calls it their species. It gives them a few abilities they always have, whatever their class.</p>
      <div className="options" role="radiogroup" aria-label="Race">
        {theirs.length > 0 && <Heading>From this world</Heading>}
        {theirs.map(row)}
        {theirs.length > 0 && <Heading>From the rule book</Heading>}
        {printed.map(row)}
      </div>
    </>
  );
}

export function ClassPage({ classes, chosen, level, full, change }: { classes: readonly ClassEntry[]; chosen: ClassEntry | null; level: number; full: boolean; change: Change }) {
  return (
    <>
      <p className="muted">What they do and how they fight. This matters more than any other choice: most of what they can do comes from it, and more comes with each level.</p>
      <Field label="Their level" hint={`A new character starts at level 1. Each level gives more to do and more to choose. From level ${SUBCLASS_LEVEL} they also have a subclass.`}>
        <select value={level} onChange={(e) => change({ level: Number(e.target.value) })} data-create-level>
          {Array.from({ length: LEVEL_MAX }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </Field>
      <div className="options" role="radiogroup" aria-label="Class">
        {classes.map((c) => {
          const key = classKeyOf(c.id);
          const features = key ? withSection(CLASS_NOTES[key].own, c.features) : [];
          const now = features.filter((f) => f.level <= level);
          const later = features.filter((f) => f.level > level);
          const traits = c.coreTraits;
          return (
            <Option
              key={c.id}
              group="create-class"
              name={c.name}
              words={CLASS_PITCH[c.id]?.pitch ?? ""}
              on={chosen?.id === c.id}
              onChoose={() => change({ cls: c })}
              mark={{ "data-create-class": c.id }}
            >
              <Facts
                of={[
                  ["Difficulty", CLASS_PITCH[c.id]?.complexity ?? ""],
                  ["Best ability", traits["Primary Ability"] ?? ""],
                  ["Hit Points", full ? (traits["Hit Point Die"] ?? "").replace(/ per .*$/, " each level") : ""],
                  ["Armour", full ? (traits["Armor Training"] ?? "None") : ""],
                  ["Weapons", full ? (traits["Weapon Proficiencies"] ?? "") : ""],
                  ["Strong saving throws", traits["Saving Throw Proficiencies"] ?? ""],
                  [`At level ${level}`, now.map((f) => f.name).join(", ")],
                ]}
              />
              <ReadMore name={c.name} word="Everything they get">
                <h5>By level {level}</h5>
                <Features of={now} />
                {later.length > 0 && (
                  <>
                    <h5>Later</h5>
                    <Features of={later} />
                  </>
                )}
                <Credit />
              </ReadMore>
            </Option>
          );
        })}
      </div>
    </>
  );
}

export function BackgroundPage({ backgrounds, chosen, cls, full, change }: { backgrounds: readonly BackgroundEntry[]; chosen: BackgroundEntry | null; cls: ClassEntry | null; full: boolean; change: Change }) {
  return (
    <>
      <p className="muted">
        What they did before their adventures began. It raises their scores, gives them two skills, a tool and a feat{full ? ", and adds to what they own" : ""}.
        {cls && ` ${aOr(cls.name).replace(/^a/, "A")} relies on ${cls.coreTraits["Primary Ability"] ?? "their best ability"}, so one that raises that is worth most.`}
      </p>
      <div className="options" role="radiogroup" aria-label="Background">
        {backgrounds.map((b, i) => {
          // The world's own stand after the book's, under a heading of their own.
          const first = b.own !== undefined && backgrounds[i - 1]?.own === undefined;
          const feat = b.feat.replace(/\s*\(see [^)]*\)/i, "");
          const at = featAt(feat);
          const does = b.featWords ?? ORIGIN_FEATS.find((f) => plain(feat).startsWith(plain(f.name)))?.does ?? "";
          return (
            <Fragment key={b.id}>
              {first && <h4 data-create-own-backgrounds>Of this world</h4>}
              <Option
                group="create-background"
                name={b.name}
                words={BACKGROUND_PITCH[b.id] ?? b.about ?? ""}
                on={chosen?.id === b.id}
                onChoose={() => change({ background: b })}
                mark={{ "data-create-background": b.id }}
              >
                <Facts
                  of={[
                    ["Raises", b.abilityScores.join(", ")],
                    ["Skills", b.skillProficiencies],
                    ["Tool", b.toolProficiency],
                    ["Feat", does ? `${feat}: ${does}` : feat],
                    ["Equipment", full ? b.equipment : ""],
                  ]}
                />
                {at && (
                  <ReadMore name={`${b.name}'s feat`} word="The feat in full">
                    <BookWords section={at} />
                  </ReadMore>
                )}
              </Option>
            </Fragment>
          );
        })}
      </div>
    </>
  );
}

// ---- scores -----------------------------------------------------------------------------------------

const METHODS: readonly { id: ScoreMethod; name: string; words: string }[] = [
  { id: "array", name: "Standard Array", words: "Six numbers to place: 15, 14, 13, 12, 10 and 8. The quickest way. They start where the rule book suggests for the class." },
  { id: "points", name: "Point Cost", words: `${POINTS} points to spend on scores from 8 to 15. High scores cost more, so it is a trade between one great score and several good ones.` },
  { id: "own", name: "Typed in", words: "For scores rolled with dice at your table, or agreed there. The app does not roll them." },
];

export function ScoresPage({ draft, plan, made, choices, set }: PageProps) {
  const typedOf = (scores: Record<Ability, number>) => Object.fromEntries(ABILITIES.map((a) => [a, Number.isNaN(scores[a]) ? "" : String(scores[a])])) as Record<Ability, string>;
  // Scores are kept as typed, so a box can be emptied on the way to another number.
  const [typed, setTyped] = useState<Record<Ability, string>>(() => typedOf(choices.scores));
  const { background, cls } = draft;
  const best = cls?.coreTraits["Primary Ability"] ?? "";

  function setScores(next: Record<Ability, number>): void {
    set({ scores: next });
    setTyped(typedOf(next));
  }
  function setMethod(method: ScoreMethod): void {
    // The Standard Array as the book suggests it is also a fair place for the other two ways to start: it costs exactly 27 points.
    set({ method, scores: { ...plan.suggested } });
    setTyped(typedOf(plan.suggested));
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
  const spent = choices.method === "points" ? pointsSpent(choices.scores) : null;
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

  return (
    <>
      <p className="muted">
        Six numbers say what they are good at. 10 is ordinary, and every 2 above it adds 1 to the rolls that use it.
        {cls && best && ` For ${aOr(cls.name)}, ${best} matters most.`} Constitution helps everyone.
      </p>
      <section className="create-part">
        <Heading>How the scores are made</Heading>
        <div className="options" role="radiogroup" aria-label="How the scores are made">
          {METHODS.map((m) => (
            <Option key={m.id} group="create-method" name={m.name} words={m.words} on={choices.method === m.id} onChoose={() => setMethod(m.id)} mark={{ "data-maker-method": m.id }} />
          ))}
        </div>
      </section>
      <section className="create-part">
        <Heading
          hint={
            choices.method === "array" ? (
              "Picking a number another ability has swaps the two."
            ) : choices.method === "points" ? (
              <span data-maker-points>{spent === null ? "Each score is from 8 to 15." : `${spent} of ${POINTS} points spent.`}</span>
            ) : undefined
          }
        >
          The six scores
        </Heading>
        <div className="create-scores" role="group" aria-label="Scores before anything raises them">
          {ABILITIES.map((a) => (
            <label key={a} className="create-score">
              <span className="create-score-words">
                <span className="option-name">{ABILITY_NAME[a]}</span>
                <span className="field-hint">{ABILITY_PITCH[a]}</span>
              </span>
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
              <span className="create-score-sum" aria-label={`${ABILITY_NAME[a]} ends at`}>
                {made.scores[a]} <span className="fine">({signed(abilityModifier(made.scores[a]))})</span>
              </span>
            </label>
          ))}
        </div>
      </section>
      {background && plan.raises.length > 0 && (
        <section className="create-part">
          <Heading hint={`${plan.raises.map((a) => ABILITY_NAME[a]).join(", ")}. One great score is stronger; three small raises are worth it when they turn odd scores even.`}>What {background.name} raises</Heading>
          <div className="options" role="radiogroup" aria-label={`What ${background.name} raises`}>
            <Option
              group="create-raise"
              name="One by 2 and another by 1"
              words="For one ability that matters more than the rest."
              on={choices.raise?.pattern === "2-1"}
              onChoose={() => set({ raise: { pattern: "2-1", two: null, one: null } })}
              mark={{ "data-maker-raise": "2-1" }}
            />
            <Option
              group="create-raise"
              name="All three by 1"
              words="A little better at all three."
              on={choices.raise?.pattern === "1-1-1"}
              onChoose={() => set({ raise: { pattern: "1-1-1", two: null, one: null } })}
              mark={{ "data-maker-raise": "1-1-1" }}
            />
          </div>
          {choices.raise?.pattern === "2-1" && (
            <div className="form-two">
              <Field label="By 2">
                <select
                  value={choices.raise.two ?? ""}
                  onChange={(e) => {
                    const two = (e.target.value || null) as Ability | null;
                    set({ raise: { ...choices.raise!, two, one: choices.raise!.one === two ? null : choices.raise!.one } });
                  }}
                  data-maker-raise-two
                >
                  {abilityOptions(plan.raises, "Choose")}
                </select>
              </Field>
              <Field label="By 1">
                <select value={choices.raise.one ?? ""} onChange={(e) => set({ raise: { ...choices.raise!, one: (e.target.value || null) as Ability | null } })} data-maker-raise-one>
                  {abilityOptions(
                    plan.raises.filter((a) => a !== choices.raise?.two),
                    "Choose",
                  )}
                </select>
              </Field>
            </div>
          )}
        </section>
      )}
      {plan.improvements.length > 0 && (
        <section className="create-part" role="group" aria-label="Ability Score Improvements">
          <Heading hint="Each raises one score by 2 or two scores by 1, and none above 20. Pick the same score twice for 2. One traded for another feat stays unplaced.">Ability Score Improvements</Heading>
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
        </section>
      )}
      <p className="maker-sum" data-maker-scores>
        As they stand: {ABILITIES.map((a) => `${ABILITY_NAME[a]} ${made.scores[a]} (${signed(abilityModifier(made.scores[a]))})`).join(", ")}.
      </p>
    </>
  );
}

// ---- skills and tools ----------------------------------------------------------------------------------

export function SkillsPage({ draft, plan, made, choices, set, beside }: PageProps & { /** What feats and the species' answers train them in. */ beside: readonly string[] }) {
  const { cls, background, species } = draft;
  const tools = useBook(TOOLS_AT);
  const proficient = made.sheet.skills;
  const from = plan.classSkills;
  const expertAmong = plan.expertise ? proficient.filter((id) => plan.expertise!.among === null || plan.expertise!.among.includes(id)) : [];
  const nameOf = (id: SkillId): string => `${skillOf(id)?.name ?? id}${skillOf(id) ? ` (${ABILITY_NAME[skillOf(id)!.ability]})` : ""}`;
  const elsewhere = (id: string, but: "class" | "species"): string | undefined => {
    if (from?.given.includes(id as SkillId)) return `Theirs already, from ${background?.name ?? "their background"}.`;
    if (beside.includes(id)) return "Theirs already, from a feat.";
    if (but === "class" && choices.speciesSkill === id) return `Theirs already, from being ${aOr(species?.name ?? "")}.`;
    if (but === "species" && proficient.includes(id as SkillId) && choices.speciesSkill !== id) return "Theirs already.";
    return undefined;
  };
  return (
    <>
      <p className="muted">What they have practised. {PROFICIENT_WORDS}</p>
      {from && (
        <section className="create-part" role="group" aria-label="Skills from the class">
          <Heading hint={`${choices.classSkills.length} of ${from.count} chosen.`}>
            {from.count} from the {cls?.name}'s list
          </Heading>
          <div className="options">
            {from.from.map((id) => {
              const why = elsewhere(id, "class");
              const on = choices.classSkills.includes(id);
              return (
                <Option
                  key={id}
                  kind="checkbox"
                  name={nameOf(id)}
                  words={SKILL_PITCH[id]}
                  why={why}
                  on={on || why !== undefined}
                  disabled={why !== undefined || (!on && choices.classSkills.length >= from.count)}
                  onChoose={(yes) => set({ classSkills: toggled<SkillId>(choices.classSkills, id, yes) })}
                  mark={{ "data-maker-skill": id }}
                />
              );
            })}
          </div>
        </section>
      )}
      {plan.speciesSkill && species && (
        <section className="create-part" role="radiogroup" aria-label={`One more from being ${aOr(species.name)}`}>
          <Heading hint={`${choices.speciesSkill ? 1 : 0} of 1 chosen.`}>One more from being {aOr(species.name)}</Heading>
          <div className="options">
            {plan.speciesSkill.among.map((id) => {
              const why = elsewhere(id, "species");
              return (
                <Option
                  key={id}
                  group="create-species-skill"
                  name={nameOf(id)}
                  words={SKILL_PITCH[id]}
                  why={why}
                  on={choices.speciesSkill === id}
                  disabled={why !== undefined}
                  onChoose={() => set({ speciesSkill: id })}
                  mark={{ "data-maker-species-skill": id }}
                />
              );
            })}
          </div>
        </section>
      )}
      {plan.expertise && (
        <section className="create-part" role="group" aria-label="Expertise">
          <Heading hint={`${EXPERTISE_WORDS} ${choices.expertise.length} of ${plan.expertise.count} chosen, among the skills they have.`}>Expertise in {plan.expertise.count}</Heading>
          {expertAmong.length === 0 ? (
            <p className="muted">Choose their skills above first.</p>
          ) : (
            <div className="options">
              {expertAmong.map((id) => {
                const on = choices.expertise.includes(id);
                return (
                  <Option
                    key={id}
                    kind="checkbox"
                    name={nameOf(id)}
                    words={SKILL_PITCH[id]}
                    on={on}
                    disabled={!on && choices.expertise.length >= plan.expertise!.count}
                    onChoose={(yes) => set({ expertise: toggled<SkillId>(choices.expertise, id, yes) })}
                    mark={{ "data-maker-expertise": id }}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}
      {plan.tools.map((choice, i) => {
        const mine = choices.tools[i] ?? [];
        const giver = choice.from === "class" ? cls?.name : background?.name;
        return (
          <section key={choice.from} className="create-part" role="group" aria-label={`Tools from ${giver}`}>
            <Heading hint={`${mine.length} of ${choice.count} chosen. ${PROFICIENT_WORDS}`}>
              {choice.count === 1 ? "A tool" : `${choice.count} tools`} from {giver}
            </Heading>
            <div className="options">
              {choice.among.map((id: ToolId) => {
                const on = mine.includes(id);
                const taken = !on && (choices.tools.some((list, at) => at !== i && list.includes(id)) || beside.includes(id));
                return (
                  <Option
                    key={id}
                    kind="checkbox"
                    name={toolOf(id)?.name ?? id}
                    words={tools.read ? toolWords(id, tools.read.below) : ""}
                    why={taken ? "Theirs already." : undefined}
                    on={on}
                    disabled={taken || (!on && mine.length >= choice.count)}
                    onChoose={(yes) => set({ tools: choices.tools.map((list, at) => (at === i ? toggled<ToolId>(list, id, yes) : list)) })}
                    mark={{ "data-maker-tool": `${choice.from}-${id}` }}
                  />
                );
              })}
            </div>
            <Credit />
          </section>
        );
      })}
    </>
  );
}

// ---- subclass ----------------------------------------------------------------------------------------------

export function SubclassPage({ draft, plan, choices, subclasses, change }: { draft: Draft; plan: MakerPlan; choices: MakerChoices; subclasses: readonly OwnSubclass[]; change: Change }) {
  const cls = draft.cls!;
  const key = classKeyOf(cls.id);
  const printed = plan.subclass;
  const theirs = subclassesFor(subclasses, cls.id);
  const features = printed && key ? withSection(CLASS_NOTES[key].sub.features, cls.subclasses[0]?.features ?? []) : [];
  const now = features.filter((f) => f.level <= draft.level);
  const later = features.filter((f) => f.level > draft.level);
  return (
    <>
      <p className="muted">The kind of {cls.name} they are. It is chosen once, at level {SUBCLASS_LEVEL}, and gives more at later levels.</p>
      <div className="options" role="radiogroup" aria-label="Subclass">
        {printed && (
          <Option
            group="create-subclass"
            name={printed.name}
            words={SUBCLASS_PITCH[cls.id] ?? ""}
            on={choices.subclass}
            onChoose={() => change({ path: undefined, choices: { ...choices, subclass: true } })}
            mark={{ "data-maker-subclass": "printed" }}
          >
            <Features of={now} />
            {later.length > 0 && (
              <ReadMore name={printed.name} word="What comes later">
                <Features of={later} />
              </ReadMore>
            )}
          </Option>
        )}
        {theirs.map((s) => {
          const at = (yes: boolean): OwnSubclass => ({ ...s, features: s.features.filter((f) => f.level <= draft.level === yes) });
          return (
            <Option
              key={s.id}
              group="create-subclass"
              name={s.name}
              words={s.about}
              on={draft.path?.own.id === s.id}
              onChoose={() => change({ path: { path: { id: s.id, picks: {} }, own: s }, choices: { ...choices, subclass: false } })}
              mark={{ "data-maker-subclass": s.id }}
            >
              <SubclassFeatures own={at(true)} />
              {at(false).features.length > 0 && (
                <ReadMore name={s.name} word="What comes later">
                  <SubclassFeatures own={at(false)} />
                </ReadMore>
              )}
            </Option>
          );
        })}
      </div>
      <Credit />
    </>
  );
}

// ---- how the options of a question are read --------------------------------------------------------------------

/** For the questions of a class, a species, a subclass or a feat: what each option is, and the whole of it. */
export function useReading(book: MakerBook, about: ReadonlyMap<string, string>, cls: ClassEntry | null, species: SpeciesEntry | null): PickReading {
  const tools = useBook(TOOLS_AT);
  const below = tools.read?.below;
  return useMemo(() => {
    const spells = new Map<string, SpellEntry>();
    for (const s of book.spells) {
      spells.set(s.id, s);
      spells.set(s.name.toLowerCase(), s);
    }
    const spellOf = (option: string): SpellEntry | undefined => spells.get(option) ?? spells.get(option.toLowerCase());
    const clsId = cls ? (classKeyOf(cls.id) ?? "") : "";
    const kin = species ? (speciesKey(species) ?? "") : "";
    return {
      about: (question, option) => {
        const spell = spellOf(option);
        if (spell) return `${spellFacts(spell)}. ${about.get(spell.id) ?? ""}`.trim().replace(/\.\./g, ".");
        const words = optionWords(question.replace(/^own-/, ""), option);
        const tool = words === "" && below ? toolFrom(toolOf(option as ToolId)?.name ?? "") : undefined;
        return words || (tool && below ? toolWords(tool, below) : "") || undefined;
      },
      read: (question, option) => {
        const spell = spellOf(option);
        if (spell) return <BookWords section={spell.section} />;
        if (option.startsWith("creature:")) return <BookWords creature={option} />;
        if (question.startsWith("own-")) return null;
        const at = optionAt(question, option, clsId, kin);
        return at ? <BookWords section={at} /> : null;
      },
    };
  }, [book, about, cls, species, below]);
}

// ---- equipment ---------------------------------------------------------------------------------------------------

/** One thing of a starting equipment, and what it is. */
function Thing({ item, book, gear, tools }: { item: string; book: MakerBook; gear: Parameters<typeof thingWords>[1]; tools: Parameters<typeof thingWords>[2] }) {
  const found = gearOf([item], book);
  const weapon = found.weapons[0]?.weapon;
  const armor = found.armor ?? found.shield;
  const words = weapon
    ? `${weapon.category}. ${weapon.damage} damage.${weapon.properties.length > 0 ? ` ${weapon.properties.join(", ")}.` : ""} Mastery: ${weapon.mastery}.`
    : armor
      ? `${armor.category}. Armor Class ${armor.armorClass}.${armor.strength ? ` Needs ${armor.strength}.` : ""}${armor.stealthDisadvantage ? " Makes sneaking harder." : ""}`
      : thingWords(item, gear, tools);
  return (
    <li data-gear-thing={item}>
      <b>{item}</b> {words && <span className="gives-does">{words}</span>}
    </li>
  );
}

export function GearPage({ draft, plan, choices, set, book }: PageProps) {
  const gear = useBook(GEAR_AT);
  const tools = useBook(TOOLS_AT);
  const gold = (o: EquipmentOption): string => (o.gold > 0 ? `${o.gold} GP` : "");
  const title = (o: EquipmentOption): string => (o.items.length === 0 ? `${o.key}: ${gold(o)} to spend` : `${o.key}: the things below${o.gold > 0 ? ` and ${gold(o)}` : ""}`);
  return (
    <>
      <p className="muted">What they carry when the story begins. Armour and a Shield set their Armor Class, and each weapon becomes an attack.</p>
      {plan.equipment.map((choice, i) => {
        const giver = choice.from === "class" ? draft.cls?.name : draft.background?.name;
        return (
          <section key={choice.from} className="create-part" role="radiogroup" aria-label={`${giver}'s starting equipment`}>
            <Heading>From {giver}</Heading>
            <div className="options">
              {choice.options.map((o) => (
                <Option
                  key={o.key}
                  group={`create-equipment-${choice.from}`}
                  name={title(o)}
                  words={o.items.length === 0 ? "No things, only gold to buy their own with. They start without armour or a weapon until you buy some." : ""}
                  on={choices.equipment[i] === o.key}
                  onChoose={() => set({ equipment: choices.equipment.map((k, at) => (at === i ? o.key : k)) })}
                  mark={{ "data-maker-equipment": `${choice.from}-${o.key}` }}
                >
                  {o.items.length > 0 && (
                    <ul className="feature-list">
                      {o.items.map((item, n) => (
                        <Thing key={`${n}-${item}`} item={item} book={book} gear={gear.read?.below ?? []} tools={tools.read?.below ?? []} />
                      ))}
                    </ul>
                  )}
                </Option>
              ))}
            </div>
          </section>
        );
      })}
      <Credit />
    </>
  );
}

/** The attacks a character comes to, for the last page. */
export function Attacks({ made }: { made: MadeCharacter }) {
  const attacks = made.sheet.attacks ?? [];
  if (attacks.length === 0) return null;
  return (
    <ul className="maker-list" data-maker-attacks>
      {attacks.map((a) => (
        <li key={a.name}>
          {attackWords(a)}
          {/* The mastery property they use with it, as the choice of weapons put it on the attack. */}
          {/Mastery, \w+:/.test(a.rider) && <span className="fine"> {a.rider.slice(a.rider.search(/Mastery, \w+:/))}</span>}
        </li>
      ))}
    </ul>
  );
}
