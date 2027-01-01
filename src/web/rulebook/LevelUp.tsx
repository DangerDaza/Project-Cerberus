// Going up a level, on a sheet's page. The rules are in
// src/shared/rulebook-levels.ts; this asks only what the new level leaves to
// choose and shows what it changes on the sheet as it stands. Nothing is
// saved here: "Go up" fills the boxes, where everything can still be changed
// by hand, and Save is the sheet's own.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Ability, ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { NEEDS_STEPS, grownChoices, levelNews, levelUp, levelWith, madeIn, planIn, takenOf, type Character, type LevelUp as Leveled, type Origin, type Taken } from "../../shared/rulebook-levels.ts";
import type { SwapRule } from "../../shared/rulebook-mastery-swap.ts";
import { canTakeOffSpell, type SpellHold } from "../../shared/rulebook-spell-swap.ts";
import { askedFor, canUntick, type PickHold } from "../../shared/rulebook-pick-swap.ts";
import type { PickId, Picks } from "../../shared/rulebook-picks.ts";
import type { MakerBook, MakerChoices } from "../../shared/rulebook-maker.ts";
import { ABILITIES, ABILITY_NAME, abilityModifier, signed, skillOf, toolOf, type Sheet, type SkillId } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Notice, ToldPick } from "../ui.tsx";
import { MULTI_SCORE, isMulti, keyOfClass, multiWhy, orderOf, otherWords, partOf, partsOf, totalLevel, withPart } from "../../shared/rulebook-multi.ts";
import type { ClassKey } from "../../shared/rulebook-classkeys.ts";
import { hitDieOf } from "../../shared/rulebook-full.ts";
import { sheetAs } from "../../shared/rulebook-played.ts";
import { SpellPicks } from "./SpellPicks.tsx";
import type { Waiting } from "./waiting.ts";
import type { OwnSubclass } from "../../shared/rulebook-subclass.ts";
import { pathOpen } from "../../shared/rulebook-subpath.ts";
import type { PathHold } from "../../shared/rulebook-path-swap.ts";
import { savantOf } from "../../shared/rulebook-spellbook.ts";
import { subclassesFor, SubclassPicks } from "./Subclasses.tsx";
import { ClassPicks } from "./ClassPicks.tsx";
import { BornPicks, bornQuestions } from "./BornPicks.tsx";
import { FeatChoice } from "./FeatChoice.tsx";
import { bornOpen } from "../../shared/rulebook-born.ts";
import { speciesKey } from "../../shared/rulebook-character.ts";
import { takenWith } from "../../shared/rulebook-featlist.ts";
import { featAtLevel, featFrom, featsAsking, featsWith, featTitle, type Feats } from "../../shared/rulebook-feats.ts";
import { useBookWithFeats } from "./worldFeats.ts";

/** "a Fighter", "an Elf". */
const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

interface Props {
  /** The sheet as the boxes hold it now, with what it was made from. */
  mine: Sheet;
  /** The class they began with. */
  cls: ClassEntry;
  /** The classes of the book: a level can be taken in another. */
  classes: readonly ClassEntry[];
  background: BackgroundEntry | null;
  species: SpeciesEntry | null;
  /** The world is played the Full way: Hit Points, attacks and spells are part of it. */
  full: boolean;
  /** The subclasses this world has of its own. */
  subclasses: OwnSubclass[];
  /** What of a class's saved choices may be changed now or with the new level, by the class's id. */
  held: (cls: string) => LevelHeld;
  onLeveled: (up: Leveled) => void;
  onClose: () => void;
  /** Tells the sheet that a level is open here and not on it yet, so that Save does not lose it. */
  onWaiting?: (waiting: Waiting | null) => void;
}

/** What holds somebody to what they saved in one class. */
export interface LevelHeld {
  /** What of the weapons may be changed now. */
  swap?: SwapRule | undefined;
  /** What of the spells may be taken off with the new level. */
  spells?: SpellHold | undefined;
  /** And of the class's other choices. */
  picks?: PickHold | undefined;
  /** And of a subclass of the world's own. */
  path?: PathHold | undefined;
}

/** Opens the book's armour, weapons and spells once, then asks what the new level leaves to choose. */
export function LevelUp(props: Props) {
  const [loaded, setBook] = useState<MakerBook | null>(null);
  const book = useBookWithFeats(loaded);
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

  // Until the questions are on the page, Save cannot take them up a level, and says so.
  const { onWaiting } = props;
  const to = totalLevel(props.mine.character) + 1;
  const opening = !book || !props.mine.character;
  useEffect(() => {
    if (!opening) return;
    onWaiting?.({ words: `level ${to}`, does: "", problems: [error ?? "The rule book is still opening. Press Save again in a moment."], take: () => {} });
  }, [opening, error, onWaiting, to]);
  // With the questions closed, no level waits any longer.
  useEffect(() => () => onWaiting?.(null), [onWaiting]);

  if (error) return <Notice>{error}</Notice>;
  if (!book || !props.mine.character) return <p className="muted">Opening the rule book...</p>;
  // Another level is another set of questions: start them afresh.
  return <Into key={`${props.cls.id}/${to}`} book={book} {...props} />;
}

/**
 * Which class the level is taken in (character-creation/multiclassing: "you have the option of gaining a level in a new
 * class whenever you advance in level instead of gaining a level in your current class"), and then what that one asks.
 */
function Into({ book, ...props }: Props & { book: MakerBook }) {
  const character = props.mine.character!;
  const [into, setInto] = useState(() => partsOf(character).find((p) => keyOfClass(p.cls) === orderOf(character).at(-1))?.cls ?? character.cls);
  const [open, setOpen] = useState(isMulti(character));
  const options = useMemo(() => {
    const has = partsOf(character);
    const theirs = has.flatMap((p) => {
      const c = props.classes.find((x) => x.id === p.cls) ?? (p.cls === props.cls.id ? props.cls : undefined);
      return c ? [{ id: c.id, name: `${c.name}, to level ${p.level + 1}`, about: gains(c, p.level + 1), under: "A class they have" }] : [];
    });
    const others = props.classes.filter((c) => !has.some((p) => p.cls === c.id)).map((c) => {
      const why = character.choices ? multiWhy(character, props.mine.scores, c.id) : NEEDS_STEPS;
      return { id: c.id, name: c.name, about: `${gains(c, 1)} ${otherWords(keyOfClass(c.id) as ClassKey)}`, under: "A new class, from its level 1", ...(why ? { why } : {}) };
    });
    return [...theirs, ...others];
  }, [character, props.classes, props.cls, props.mine.scores]);
  const now = options.find((o) => o.id === into);
  return (
    <>
      <details className="maker-spells" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-level-into>
        <summary>
          The class this level is taken in
          <span className="fine"> {now?.name}</span>
        </summary>
        <ToldPick
          label="Take the level in"
          hint={`A level can be taken in a class they have or in a new one. A new one asks for ${MULTI_SCORE} or more in what it lives by, and in what each class they have lives by. A level taken stays in its class.`}
          options={options}
          value={into}
          onPick={setInto}
          data-level-class=""
        />
      </details>
      <Rise key={into} book={book} into={into} {...props} />
    </>
  );
}
/** "Gives Second Wind and Weapon Mastery." */
const gains = (c: ClassEntry, level: number): string => {
  const names = c.features.filter((f) => f.level === level).map((f) => f.name);
  return names.length > 0 ? `Gives ${listed(names)}.` : "Gives no new feature by name.";
};

function Rise({ mine, cls: began, classes, into, background, species, full, subclasses, held, book, onLeveled, onClose, onWaiting }: Props & { book: MakerBook; into: string }) {
  const { swap, spells: hold, picks: pickHold, path: pathHold } = held(into);
  const whole = mine.character!;
  const origin = useMemo((): Origin => ({ cls: began, classes, background, species, book }), [began, classes, background, species, book]);
  // The class the level is taken in, as somebody of that class alone. In a new one they have no level yet.
  const had = partOf(whole, into);
  const character = useMemo((): Character => partOf(whole, into) ?? { cls: into, level: 0, background: null, species: null, choices: null, total: totalLevel(whole) }, [whole, into]);
  const many = isMulti(whole) || !had;
  /** The level of the class, and that of the whole character. */
  const to = character.level + 1;
  const total = totalLevel(whole) + 1;
  const { cls, plan } = useMemo(() => planIn(whole, origin, into, to)!, [whole, origin, into, to]);
  const before = useMemo(() => (to > 1 ? planIn(whole, origin, into, to - 1)!.plan : null), [whole, origin, into, to]);
  const news = useMemo(() => levelNews(cls, before, plan), [cls, before, plan]);
  // The choices of the steps, when the sheet keeps them: what was chosen stays chosen, and each new question starts unanswered.
  const [choices, setChoices] = useState<MakerChoices | null>(() => (whole.choices ? grownChoices(character.choices, plan) : null));
  const [rolled, setRolled] = useState("");
  // What the feats ask, with the answers of a feat taken here among them.
  const [feats, setFeats] = useState<Feats | undefined>(character.feats);
  const set = (patch: Partial<MakerChoices>): void => setChoices((c) => (c ? { ...c, ...patch } : c));

  const die = many ? hitDieOf(cls) : (mine.vitals?.hitDice?.die ?? null);
  const face = rolled.trim() === "" ? null : /^\d+$/.test(rolled.trim()) ? Number(rolled.trim()) : Number.NaN;
  /** One of the world's own subclasses, taken now or before. */
  const [path, setPath] = useState<Omit<Taken, "printed">>(() => ({ ...(character.path ? { path: character.path } : {}), ...(character.own ? { own: character.own } : {}) }));
  const mineNow = useMemo((): Sheet => {
    const { feats: _was, ...rest } = character;
    // The answers of a class they do not have yet go on with its first level, below.
    return had ? { ...mine, character: withPart(whole, { ...rest, ...(feats ? { feats } : {}) }) } : mine;
  }, [mine, whole, had, character, feats]);
  const taken: Taken = path.path ? { printed: false, ...path } : { printed: choices?.subclass === true };
  const up = useMemo(() => {
    const plain = levelUp(mineNow, origin, choices, { full, rolled: face, cls: into, ...(path.own ? { own: path.own } : {}) });
    const t: Taken = path.path ? { printed: false, ...path } : { printed: choices?.subclass === true };
    const raised = levelWith(plain, t, [], into);
    const next = levelWith(plain, t, path.own ? pathOpen(path.own, sheetAs(raised.sheet, into)) : [], into);
    const part = partOf(next.sheet.character, into);
    return !had && feats && part ? { ...next, sheet: { ...next.sheet, character: withPart(next.sheet.character!, { ...part, feats }) } } : next;
  }, [mineNow, origin, into, had, feats, choices, full, face, path]);
  // Save on the sheet does the same as "Go up" before it saves, so that the answers given here are never lost.
  const upRef = useRef(up);
  upRef.current = up;
  const leveledRef = useRef(onLeveled);
  leveledRef.current = onLeveled;
  const stops = up.problems.join("\n");
  useEffect(() => {
    onWaiting?.({
      words: `level ${total}`,
      does: `Save takes them up to level ${total} as it stands here, and keeps it. "Not now" leaves them at level ${total - 1}.`,
      problems: stops === "" ? [] : stops.split("\n"),
      take: () => leveledRef.current(upRef.current),
    });
  }, [stops, onWaiting, total]);
  // The skills the steps come to at the new level: Expertise goes only to one of these.
  const both = useMemo(() => (choices ? madeIn(whole, { ...character, level: to, choices, ...(path.own ? { own: path.own } : {}) }, origin, full) : undefined), [whole, character, choices, to, origin, full, path.own]);
  const made = both?.made ?? null;
  const proficient = both?.whole.sheet.skills ?? [];
  // The class's own choices: the ones with an answer still to give are asked, and the others can be changed under a fold.
  const classAsks = (made?.picks ?? []).filter((p) => full || p.id === "order" || p.id === "lore-skills");
  // Which were answered in full when this opened: a question does not jump under the fold while it is being answered.
  const [settled] = useState<string[]>(() => {
    const start = character.choices ? grownChoices(character.choices, plan) : null;
    if (!start) return [];
    return (madeIn(whole, { ...character, level: to, choices: start }, origin, full)?.made.picks ?? [])
      .filter((p) => (start.picks[p.id] ?? []).length >= p.count)
      .map((p) => p.id);
  });
  const openAsks = classAsks.filter((p) => !settled.includes(p.id));
  /** What of the saved answers stays, with the answers as they stand, and what to say under each question. */
  const picksKept = (answers: Picks) =>
    pickHold
      ? {
          stays: (id: PickId, option: string): boolean => !canUntick(pickHold, "rising", answers, id, option) || askedFor(id, answers, option),
          says: (id: PickId): string | undefined => pickHold.saysRising[id],
        }
      : undefined;
  const doneAsks = classAsks.filter((p) => settled.includes(p.id));
  // A subclass still to choose, or one of the world's own that asks for more at this level.
  const theirs = subclassesFor(subclasses, cls.id);
  const takesSubclass = !!plan.subclass && !takenOf(character).printed && (!!choices || theirs.length > 0 || !!path.path);
  const expertAmong = plan.expertise ? proficient.filter((id) => plan.expertise!.among === null || plan.expertise!.among.includes(id)) : [];
  const slot = made?.feats.find((f) => f.level === to);
  const sheetIn = many ? sheetAs(up.sheet, into) : up.sheet;
  // An Origin feat taken at this level asks what it always asks, about the character as they are with it.
  const at = featAtLevel(to);
  const withFeat: Character = { ...(partOf(up.sheet.character, into) ?? character), ...(choices ? { choices } : {}), ...(book.feats ? { ownFeats: book.feats } : {}) };
  const featAsk = slot && featsAsking(withFeat, full).includes(at) ? { kin: species ? speciesKey(species) : undefined, background: character.background, has: [...proficient, ...(both?.whole.sheet.tools ?? [])], born: featFrom(withFeat, at), feat: { from: at, character: withFeat, beside: partsOf(whole).filter((p) => p.cls !== into) } } : null;
  const featOpen = featAsk ? bornOpen(bornQuestions(featAsk, book.spells, book.feats), featAsk.born) : [];
  const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));
  const con = abilityModifier(up.sheet.scores.con);

  return (
    <div className="maker level-up" data-level-up>
      <section className="maker-step">
        <h4 className="maker-head">
          Going up to level {total}
          {many && `, ${cls.name} ${to}`}
        </h4>
        <p className="maker-sum" data-level-news>
          {news.features.length > 0
            ? `${many ? `As ${aOr(cls.name)}, level` : "Level"} ${to} gives ${many ? "them" : aOr(cls.name)}: ${listed(news.features)}. What each does is on page ${cls.page} of the rule book and after.`
            : `${many ? `As ${aOr(cls.name)}, level` : "Level"} ${to} gives ${many ? "them" : aOr(cls.name)} no new feature by name.`}
        </p>
        {!choices && (
          <p className="muted" data-level-plain>
            This sheet was filled in without the steps, so the app adds only what the level gives for certain, from the scores the sheet has now. What
            is left to choose is listed below, to do by hand in the boxes.
          </p>
        )}
      </section>

      {choices && slot && (
        <section className="maker-step" data-level-step="improvement">
          <FeatChoice
            slot={slot}
            pair={news.improvement === null ? [] : (choices.improvements[news.improvement] ?? [])}
            scores={both!.whole.scores}
            open
            mark={(point) => ({ "data-level-improve": point })}
            onPair={(pair) => set({ improvements: choices.improvements.map((p, i) => (i === news.improvement ? pair : p)) })}
            onTaken={(taken) => {
              const { feats: _was, ...rest } = choices;
              const next = takenWith(choices.feats, to, taken);
              setChoices(next ? { ...rest, feats: next } : rest);
              // Another feat asks other things: what was answered for the one before goes with it.
              if (taken?.id !== choices.feats?.[to]?.id) setFeats(featsWith(feats, at, undefined));
            }}
          />
          {featAsk && <BornPicks {...featAsk} spells={book.spells} onChange={(born) => setFeats(featsWith(feats, at, born))} />}
        </section>
      )}

      {choices && news.skills > 0 && plan.classSkills && (
        <section className="maker-step" data-level-step="skills">
          <div className="field" role="group" aria-label="Skills from the class">
            <span className="field-label">
              {news.skills} more from the {cls.name}'s list{many ? ", of what they do not have yet" : ""}
            </span>
            <span className="field-hint">
              {choices.classSkills.length} of {plan.classSkills.count} chosen.
            </span>
            <div className="sheet-picks">
              {plan.classSkills.from.map((id) => {
                const given = plan.classSkills!.given.includes(id) || (many && !choices.classSkills.includes(id) && proficient.includes(id));
                const on = choices.classSkills.includes(id);
                return (
                  <label key={id} className="pick">
                    <input
                      type="checkbox"
                      checked={given || on}
                      disabled={given || (!on && choices.classSkills.length >= plan.classSkills!.count)}
                      onChange={(e) => set({ classSkills: toggle<SkillId>(choices.classSkills, id, e.target.checked) })}
                      data-level-skill={id}
                    />
                    <span className="pick-name">{skillOf(id)?.name ?? id}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {choices && to === 1 && plan.tools.some((t) => t.count > 0) && (
        <section className="maker-step" data-level-step="tools">
          {plan.tools.map((choice, i) => (
            <div key={choice.from} className="field" role="group" aria-label={`Tools from the ${cls.name}`}>
              <span className="field-label">{choice.count === 1 ? "A tool" : `${choice.count} tools`} the class lets them use</span>
              <span className="field-hint">
                {(choices.tools[i] ?? []).length} of {choice.count} chosen.
              </span>
              <div className="sheet-picks">
                {choice.among.map((id) => {
                  const on = (choices.tools[i] ?? []).includes(id);
                  const theirs = !on && mine.tools.includes(id);
                  return (
                    <label key={id} className="pick">
                      <input
                        type="checkbox"
                        checked={on || theirs}
                        disabled={theirs || (!on && (choices.tools[i] ?? []).length >= choice.count)}
                        onChange={(e) => set({ tools: choices.tools.map((list, at) => (at === i ? toggle(list, id, e.target.checked) : list)) })}
                        data-level-tool={id}
                      />
                      <span className="pick-name">{toolOf(id)?.name ?? id}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {choices && news.expertise > 0 && plan.expertise && (
        <section className="maker-step" data-level-step="expertise">
          <div className="field" role="group" aria-label="Expertise">
            <span className="field-label">Expertise in {news.expertise} more</span>
            <span className="field-hint">
              Only in a skill they are proficient in. {choices.expertise.length} of {plan.expertise.count} chosen.
            </span>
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
                      data-level-expertise={id}
                    />
                    <span className="pick-name">{skillOf(id)?.name ?? id}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {(takesSubclass || (choices && classAsks.length > 0)) && (
        <section className="maker-step" data-level-step="class">
          {takesSubclass && plan.subclass && (
            <SubclassPicks
              cls={cls}
              printed={choices ? plan.subclass.name : null}
              subclasses={subclasses}
              taken={taken}
              sheet={sheetIn}
              spells={book.spells}
              onChange={(t) => {
                set({ subclass: t.printed });
                setPath({ ...(t.path ? { path: t.path } : {}), ...(t.own ? { own: t.own } : {}) });
              }}
              held={pathHold && { hold: pathHold, phase: "rising" }}
              mark="level"
            />
          )}
          {choices && <ClassPicks picks={openAsks} answers={choices.picks} weapons={book.weapons} swap={swap} held={picksKept(choices.picks)} onChange={(picks) => set({ picks })} />}
          {choices && doneAsks.length > 0 && (
            <details className="maker-spells" data-level-earlier>
              <summary>{pickHold ? "Choices of the class made earlier, and what the rule book lets change now" : "Choices of the class made earlier, which can be changed"}</summary>
              <ClassPicks picks={doneAsks} answers={choices.picks} weapons={book.weapons} swap={swap} held={picksKept(choices.picks)} onChange={(picks) => set({ picks })} />
            </details>
          )}
        </section>
      )}

      {choices && full && plan.spells && (
        <section className="maker-step" data-level-step="spells">
          <p className="muted">
            {news.cantrips > 0 || news.prepared > 0
              ? `${many ? `Level ${to} of the class` : `Level ${to}`} gives ${[news.cantrips > 0 ? `${news.cantrips} more ${news.cantrips === 1 ? "cantrip" : "cantrips"}` : "", news.prepared > 0 ? `${news.prepared} more prepared ${news.prepared === 1 ? "spell" : "spells"}` : ""].filter(Boolean).join(" and ")}. `
              : ""}
            The ones they have are ticked. <span data-level-spell-hold>{hold ? hold.saysRising : "One can be swapped for another here as well."}</span>
          </p>
          <SpellPicks
            spells={plan.spells}
            choices={choices}
            set={set}
            cantrips={made?.cantrips}
            always={made?.always}
            level={plan.level}
            savant={savantOf(plan.subclass !== null && choices.subclass, path.own)}
            {...(hold ? { locked: (name: string) => !canTakeOffSpell(hold, "rising", (sheetIn.casting?.spells ?? []).map((s) => s.name), name) } : {})}
          />
        </section>
      )}

      <section className="maker-step" data-level-step="result">
        {full && die !== null && (
          <Field
            label="Hit Point Die rolled at your table"
            hint={`Left empty, the book's fixed number is used: ${die / 2 + 1}${con === 0 ? "" : ` ${signed(con)} for Constitution`}. Or roll a d${die} and type what it showed.`}
          >
            <input inputMode="numeric" value={rolled} onChange={(e) => setRolled(e.target.value)} autoComplete="off" data-level-rolled />
          </Field>
        )}
        {up.problems.map((p) => (
          <Notice key={p}>{p}</Notice>
        ))}
        <p className="muted">What it changes on the sheet:</p>
        <ul className="maker-list" data-level-changes>
          {up.changes.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {up.open.length + featOpen.length > 0 && (
          <div data-level-open-lines>
            <p className="muted">Still to choose. You can go up as it is, and each of these stays a line to do by hand.</p>
            <ul className="maker-list">
              {[...up.open, ...featOpen.map((label) => `${featTitle(withFeat, at, undefined)}: ${label}.`)].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}
        {up.left.length > 0 && (
          <ul className="maker-list" data-level-left>
            {up.left.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        <div className="row">
          <Button small look="primary" disabled={up.problems.length > 0} onClick={() => onLeveled(up)} data-level-take>
            Go up to level {total}
          </Button>
          <Button small onClick={onClose}>
            Not now
          </Button>
        </div>
      </section>
    </div>
  );
}
