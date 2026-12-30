// Going up a level, on a sheet's page. The rules are in
// src/shared/rulebook-levels.ts; this asks only what the new level leaves to
// choose and shows what it changes on the sheet as it stands. Nothing is
// saved here: "Go up" fills the boxes, where everything can still be changed
// by hand, and Save is the sheet's own.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Ability, ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { grownChoices, levelNews, levelUp, levelWith, takenOf, type Taken, type LevelUp as Leveled } from "../../shared/rulebook-levels.ts";
import type { SwapRule } from "../../shared/rulebook-mastery-swap.ts";
import { canTakeOffSpell, type SpellHold } from "../../shared/rulebook-spell-swap.ts";
import { askedFor, canUntick, type PickHold } from "../../shared/rulebook-pick-swap.ts";
import type { PickId, Picks } from "../../shared/rulebook-picks.ts";
import { makeCharacter, makerPlan, type MakerBook, type MakerChoices } from "../../shared/rulebook-maker.ts";
import { ABILITIES, ABILITY_NAME, abilityModifier, signed, skillOf, type Sheet, type SkillId } from "../../shared/rulebook-play.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Notice } from "../ui.tsx";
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
import { featAtLevel, featFrom, featsAsking, featsBeside, featsWith, featTitle, type Feats } from "../../shared/rulebook-feats.ts";
import { useBookWithFeats } from "./worldFeats.ts";

/** "a Fighter", "an Elf". */
const aOr = (word: string): string => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
const listed = (items: readonly string[]): string => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

interface Props {
  /** The sheet as the boxes hold it now, with what it was made from. */
  mine: Sheet;
  cls: ClassEntry;
  background: BackgroundEntry | null;
  species: SpeciesEntry | null;
  /** The world is played the Full way: Hit Points, attacks and spells are part of it. */
  full: boolean;
  /** The subclasses this world has of its own. */
  subclasses: OwnSubclass[];
  /** What of the weapons already saved may be changed now. */
  swap?: SwapRule;
  /** What of the spells already saved may be taken off with the new level. */
  hold?: SpellHold | undefined;
  /** And of the class's other choices. */
  pickHold?: PickHold | undefined;
  /** And of a subclass of the world's own. */
  pathHold?: PathHold | undefined;
  onLeveled: (up: Leveled) => void;
  onClose: () => void;
  /** Tells the sheet that a level is open here and not on it yet, so that Save does not lose it. */
  onWaiting?: (waiting: Waiting | null) => void;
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
  const to = (props.mine.character?.level ?? 0) + 1;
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
  return <Rise key={`${props.cls.id}/${props.mine.character.level}`} book={book} {...props} />;
}

function Rise({ mine, cls, background, species, full, subclasses, swap, hold, pickHold, pathHold, book, onLeveled, onClose, onWaiting }: Props & { book: MakerBook }) {
  const character = mine.character!;
  const to = character.level + 1;
  const before = useMemo(() => makerPlan(cls, character.level, background, species, book), [cls, character.level, background, species, book]);
  const plan = useMemo(() => makerPlan(cls, to, background, species, book), [cls, to, background, species, book]);
  const news = useMemo(() => levelNews(cls, before, plan), [cls, before, plan]);
  // The choices of the steps, when the sheet keeps them: what was chosen stays chosen, and each new question starts unanswered.
  const [choices, setChoices] = useState<MakerChoices | null>(() => (character.choices ? grownChoices(character.choices, plan) : null));
  const [rolled, setRolled] = useState("");
  // What the feats ask, with the answers of a feat taken here among them.
  const [feats, setFeats] = useState<Feats | undefined>(character.feats);
  const set = (patch: Partial<MakerChoices>): void => setChoices((c) => (c ? { ...c, ...patch } : c));

  const die = mine.vitals?.hitDice?.die ?? null;
  const face = rolled.trim() === "" ? null : /^\d+$/.test(rolled.trim()) ? Number(rolled.trim()) : Number.NaN;
  /** One of the world's own subclasses, taken now or before. */
  const [path, setPath] = useState<Omit<Taken, "printed">>(() => ({ ...(character.path ? { path: character.path } : {}), ...(character.own ? { own: character.own } : {}) }));
  const mineNow = useMemo((): Sheet => {
    const { feats: _was, ...rest } = character;
    return { ...mine, character: { ...rest, ...(feats ? { feats } : {}) } };
  }, [mine, character, feats]);
  const taken: Taken = path.path ? { printed: false, ...path } : { printed: choices?.subclass === true };
  const up = useMemo(() => {
    const plain = levelUp(mineNow, { cls, background, species, book }, choices, { full, rolled: face, ...(path.own ? { own: path.own } : {}) });
    const t: Taken = path.path ? { printed: false, ...path } : { printed: choices?.subclass === true };
    const raised = levelWith(plain, t, []);
    return levelWith(plain, t, path.own ? pathOpen(path.own, raised.sheet) : []);
  }, [mineNow, cls, background, species, book, choices, full, face, path]);
  // Save on the sheet does the same as "Go up" before it saves, so that the answers given here are never lost.
  const upRef = useRef(up);
  upRef.current = up;
  const leveledRef = useRef(onLeveled);
  leveledRef.current = onLeveled;
  const stops = up.problems.join("\n");
  useEffect(() => {
    onWaiting?.({
      words: `level ${to}`,
      does: `Save takes them up to level ${to} as it stands here, and keeps it. "Not now" leaves them at level ${to - 1}.`,
      problems: stops === "" ? [] : stops.split("\n"),
      take: () => leveledRef.current(upRef.current),
    });
  }, [stops, onWaiting, to]);
  // The skills the steps come to at the new level: Expertise goes only to one of these.
  const made = useMemo(() => (choices ? makeCharacter(cls, to, background, species, choices, book, { full, had: featsBeside(character), ...(path.own ? { own: path.own } : {}) }) : null), [character, choices, cls, to, background, species, book, full, path.own]);
  const proficient = made?.sheet.skills ?? [];
  // The class's own choices: the ones with an answer still to give are asked, and the others can be changed under a fold.
  const classAsks = (made?.picks ?? []).filter((p) => full || p.id === "order" || p.id === "lore-skills");
  // Which were answered in full when this opened: a question does not jump under the fold while it is being answered.
  const [settled] = useState<string[]>(() => {
    const start = character.choices ? grownChoices(character.choices, plan) : null;
    if (!start) return [];
    return makeCharacter(cls, to, background, species, start, book, { full, had: featsBeside(character), ...(character.own ? { own: character.own } : {}) })
      .picks.filter((p) => (start.picks[p.id] ?? []).length >= p.count)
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
  // An Origin feat taken at this level asks what it always asks, about the character as they are with it.
  const at = featAtLevel(to);
  const withFeat = { ...up.sheet.character!, ...(choices ? { choices } : {}), ...(book.feats ? { ownFeats: book.feats } : {}) };
  const featAsk = slot && featsAsking(withFeat, full).includes(at) ? { kin: species ? speciesKey(species) : undefined, background: character.background, has: [...proficient, ...(made?.sheet.tools ?? [])], born: featFrom(withFeat, at), feat: { from: at, character: withFeat } } : null;
  const featOpen = featAsk ? bornOpen(bornQuestions(featAsk, book.spells, book.feats), featAsk.born) : [];
  const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));
  const con = abilityModifier(up.sheet.scores.con);

  return (
    <div className="maker level-up" data-level-up>
      <section className="maker-step">
        <h4 className="maker-head">Going up to level {to}</h4>
        <p className="maker-sum" data-level-news>
          {news.features.length > 0
            ? `Level ${to} gives ${aOr(cls.name)}: ${listed(news.features)}. What each does is on page ${cls.page} of the rule book and after.`
            : `Level ${to} gives ${aOr(cls.name)} no new feature by name.`}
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
            scores={made!.scores}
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
              {news.skills} more from the {cls.name}'s list
            </span>
            <span className="field-hint">
              {choices.classSkills.length} of {plan.classSkills.count} chosen.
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
              sheet={up.sheet}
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
              ? `Level ${to} gives ${[news.cantrips > 0 ? `${news.cantrips} more ${news.cantrips === 1 ? "cantrip" : "cantrips"}` : "", news.prepared > 0 ? `${news.prepared} more prepared ${news.prepared === 1 ? "spell" : "spells"}` : ""].filter(Boolean).join(" and ")}. `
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
            {...(hold ? { locked: (name: string) => !canTakeOffSpell(hold, "rising", (up.sheet.casting?.spells ?? []).map((s) => s.name), name) } : {})}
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
            Go up to level {to}
          </Button>
          <Button small onClick={onClose}>
            Not now
          </Button>
        </div>
      </section>
    </div>
  );
}
