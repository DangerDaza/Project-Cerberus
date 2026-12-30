// Making a character on pages of their own: race, class, background, scores,
// skills, the class's own choices, spells, equipment, and a last look over all
// of it. Which pages there are and what an earlier answer does to a later one
// is in src/shared/rulebook-creation.ts, the rules in rulebook-maker.ts, and
// what stands on each page in CreatePages.tsx.
//
// A page never moves by itself. It starts at its top when it is opened, and
// from then on only the player scrolls it, opens a part of it or closes one.

import { useEffect, useMemo, useRef, useState } from "react";
import type { ArmorEntry, BackgroundEntry, ClassEntry, SpeciesEntry, SpellEntry, WeaponEntry } from "../../shared/rulebook.ts";
import { bornAnswer, bornOpen } from "../../shared/rulebook-born.ts";
import { takenWith, type TakenFeat } from "../../shared/rulebook-featlist.ts";
import { featAtLevel, featFrom, featTitle, featsAsking, featsWith, takenBeside } from "../../shared/rulebook-feats.ts";
import { speciesKey, startedFrom } from "../../shared/rulebook-character.ts";
import { bornLines, changeDraft, madeOf, neededFirst, pageOfLine, pagesOf, planOf, trainedBeside, type Draft, type OpenChoice, type PageId } from "../../shared/rulebook-creation.ts";
import type { MakerBook, MakerChoices } from "../../shared/rulebook-maker.ts";
import { characterOf, openWith, type OwnSpecies, type Taken } from "../../shared/rulebook-levels.ts";
import { ABILITIES, ABILITY_NAME, abilityModifier, signed, skillOf, toolOf, type Sheet } from "../../shared/rulebook-play.ts";
import { playedSheet } from "../../shared/rulebook-played.ts";
import type { SheetFromBook } from "../../shared/rulebook-sheet.ts";
import { savantOf } from "../../shared/rulebook-spellbook.ts";
import type { OwnSubclass } from "../../shared/rulebook-subclass.ts";
import { pathAsks, pathOpen } from "../../shared/rulebook-subpath.ts";
import { api, messageOf } from "../api.ts";
import { Button, Modal, Notice } from "../ui.tsx";
import { BornPicks, bornQuestions } from "./BornPicks.tsx";
import { usePagesBack } from "./begun.ts";
import { ClassPicks } from "./ClassPicks.tsx";
import { Attacks, BackgroundPage, ClassPage, GearPage, RacePage, ScoresPage, SkillsPage, SubclassPage, aOr, useReading } from "./CreatePages.tsx";
import { Credit } from "./RulebookPage.tsx";
import { SpellPicks } from "./SpellPicks.tsx";
import type { Waiting } from "./waiting.ts";
import { useBookWithFeats } from "./worldFeats.ts";

/** Where someone being made stands: the answers so far, and the page they were left on. */
export interface Creating {
  draft: Draft;
  page: PageId;
}

interface Props {
  /** Whose character it is. */
  name: string;
  classes: readonly ClassEntry[];
  backgrounds: readonly BackgroundEntry[];
  /** The book's species and the world's own after them. */
  species: readonly SpeciesEntry[];
  /** The world's own species, for what the world says about them. */
  ownSpecies: readonly OwnSpecies[];
  subclasses: OwnSubclass[];
  /** The world is played the Full way: equipment, attacks and spells are part of it. */
  full: boolean;
  /** The sheet has numbers that saving replaces. */
  replaces: boolean;
  at: Creating;
  onAt: (next: Creating) => void;
  /** Puts what is made into the sheet's boxes, and with `save` keeps it at once. */
  onTaken: (taken: SheetFromBook, from: { name: string; page: number }, save: boolean) => void;
  onClose: () => void;
  /** Tells the sheet what is made here and not on it yet, so that Save there does not lose it. */
  onWaiting: (waiting: Waiting | null) => void;
}

const upper = (text: string): string => `${text[0]?.toUpperCase() ?? ""}${text.slice(1)}`;

/** Opens the book's armour, weapons and spells once, then shows the pages. */
export function CreateCharacter(props: Props) {
  const [loaded, setBook] = useState<MakerBook | null>(null);
  const book = useBookWithFeats(loaded);
  const [about, setAbout] = useState<ReadonlyMap<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    Promise.all([api.rulebookEntries("armor"), api.rulebookEntries("weapon"), api.rulebookEntries("spell"), api.rulebookSpells()])
      .then(([armor, weapons, spells, listed]) => {
        if (gone) return;
        setAbout(new Map(listed.map((s) => [s.id, s.about])));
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
  const { at, onAt } = props;
  const opened = usePagesBack(at.page, (page) => onAt({ draft: at.draft, page: page as PageId }));
  return (
    <Modal wide unsaved={false} title={`Make ${props.name}`} onClose={props.onClose}>
      {error ? <Notice>{error}</Notice> : book ? <Pages {...props} opened={opened} book={book} about={about} /> : <p className="muted">Opening the rule book...</p>}
    </Modal>
  );
}

function Pages({ classes, backgrounds, species, ownSpecies, subclasses, full, replaces, at, onAt, onTaken, onWaiting, opened, book, about }: Props & { opened: (page: PageId) => void; book: MakerBook; about: ReadonlyMap<string, string> }) {
  const { draft, page } = at;
  const { cls, level, background, choices } = draft;
  const top = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** On a phone the list of pages is folded behind a button. */
  const [listed, setListed] = useState(false);
  const plan = useMemo(() => planOf(draft, book), [draft, book]);
  const made = useMemo(() => madeOf(draft, book, { full }), [draft, book, full]);
  const reading = useReading(book, about, cls, draft.species);
  // Someone who was filled in quickly comes with their class and none of its choices: those start here.
  const bare = cls !== null && choices === null;
  useEffect(() => {
    if (bare) onAt({ page, draft: changeDraft(draft, {}, book, { full }) });
  }, [bare]);

  const change = (patch: Partial<Draft>): void => onAt({ page, draft: changeDraft(draft, patch, book, { full }) });
  const set = (patch: Partial<MakerChoices>): void => {
    if (choices) change({ choices: { ...choices, ...patch } });
  };

  /** Another feat at a level asks other things: what was answered for the one before goes with it. */
  function takeFeat(at: number, taken: TakenFeat | undefined): void {
    if (!choices) return;
    const { feats: _was, ...rest } = choices;
    const feats = takenWith(choices.feats, at, taken);
    const same = taken?.id === choices.feats?.[at]?.id;
    change({ choices: feats ? { ...rest, feats } : rest, ...(same ? {} : { feats: featsWith(draft.feats, featAtLevel(at), undefined) }) });
  }

  // ---- what their species, their feats and their subclass ask, as the sheet stands ----
  const kin = draft.species ? speciesKey(draft.species) : undefined;
  const plainCharacter = cls && choices ? { ...characterOf(cls, level, background, draft.species, choices), ...(draft.born ? { born: draft.born } : {}), ...(draft.feats ? { feats: draft.feats } : {}), ...(book.feats ? { ownFeats: book.feats } : {}) } : null;
  const has = made ? [...made.sheet.skills, ...made.sheet.tools] : [];
  const bornProps = { kin, background: background?.id ?? null, has, born: draft.born, ...(plainCharacter ? { taken: takenBeside(plainCharacter, kin, "species") } : {}) };
  const bornAsked = bornQuestions(bornProps, book.spells, book.feats);
  const featAsked = (plainCharacter ? featsAsking(plainCharacter, full) : []).map((from) => {
    const props = { kin, background: background?.id ?? null, has, born: featFrom(plainCharacter!, from), feat: { from, character: plainCharacter! } };
    const title = featTitle(plainCharacter!, from, background?.name);
    return { from, props, title, left: bornOpen(bornQuestions(props, book.spells, book.feats), props.born) };
  });
  const character = plainCharacter && { ...plainCharacter, ...draft.path };
  const sheet = made && character ? { ...made.sheet, character } : null;
  /** With what their species and feats add as they are played, which is never saved. */
  const played = sheet && playedSheet(sheet, full);
  const path = draft.path;
  const own = path?.own;
  const pathAsked = own && sheet ? pathAsks(own, sheet, { spells: book.spells }) : [];
  // A world played Light keeps no attacks and no spells, so only the choices that touch a check are asked there.
  const classAsks = made ? (full ? made.picks : made.picks.filter((p) => p.id === "order" || p.id === "lore-skills")) : [];

  // ---- the pages, and what is left on each ----
  const pages = pagesOf(draft, plan, { born: bornAsked.length, options: classAsks.length + pathAsked.length, feats: featAsked.length, full });
  const taken: Taken = path ? { printed: false, ...path } : { printed: choices?.subclass ?? false };
  const pathLeft = path && sheet ? pathOpen(path.own, sheet) : [];
  const open: OpenChoice[] = [
    ...(draft.species ? [] : [{ page: "race" as const, line: "Their race." }]),
    ...bornLines(bornAsked, draft.born),
    ...(cls ? [] : [{ page: "class" as const, line: "Their class." }]),
    ...(background ? [] : [{ page: "background" as const, line: "Their background." }]),
    ...(made ? openWith(made.open, taken, pathLeft) : []).map((line) => ({ page: pageOfLine(line), line })),
    ...featAsked.flatMap((f) => f.left.map((label) => ({ page: "feats" as const, line: `${f.title}: ${label}.` }))),
  ];
  const problems = made?.problems ?? [];
  const here = pages.includes(page) && neededFirst(draft, page) === "" ? page : (pages.find((p) => open.some((o) => o.page === p)) ?? "race");
  const n = pages.indexOf(here);
  const next = pages[n + 1];
  const names: Record<PageId, string> = {
    race: "Race",
    born: `What ${draft.species ? aOr(draft.species.name) : "their race"} chooses`,
    class: "Class",
    background: "Background",
    scores: "Ability scores",
    skills: plan && plan.tools.length > 0 ? "Skills and tools" : "Skills",
    subclass: "Subclass",
    options: cls ? `What ${aOr(cls.name)} chooses` : "Class options",
    feats: featAsked.length === 1 ? "Their feat" : "Their feats",
    spells: "Spells",
    gear: "Equipment",
    check: "Look it over",
  };
  /** The scores that break a rule stand on the page they are typed on. */
  const wrong = (p: PageId): boolean => p === "scores" && problems.length > 0;
  const leftOn = (p: PageId): number => open.filter((o) => o.page === p).length;

  function go(to: PageId): void {
    setListed(false);
    if (to !== here) opened(to);
    onAt({ page: to, draft });
  }
  // Another page starts at its top. Nothing else on these pages ever moves what is on the screen.
  const shown = useRef(here);
  useEffect(() => {
    if (shown.current === here) return;
    shown.current = here;
    const dialog = top.current?.closest("dialog");
    if (dialog) dialog.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [here]);

  // ---- putting it on the sheet ----
  const words = cls ? startedFrom(cls, level, background, draft.species) : "";
  /** The sheet remembers what it was made from and each choice, so that they can go up a level by the same steps. */
  function put(save: boolean): void {
    if (!sheet || !made || !cls) return;
    onTaken({ sheet, notes: made.left }, { name: words, page: cls.page }, save);
  }
  // With the pages closed, Save on the sheet still knows of them. The last answers stay as they are until the pages are opened again.
  const putRef = useRef(put);
  putRef.current = put;
  const stops = problems.join("\n");
  useEffect(() => {
    onWaiting(
      words === ""
        ? null
        : { words, does: `Save puts ${words} on the sheet as the pages have them, and keeps it.`, problems: stops === "" ? [] : stops.split("\n"), take: () => putRef.current(false) },
    );
  }, [words, stops, onWaiting]);

  const stop = next ? neededFirst(draft, next) : "";
  const left = leftOn(here);
  const props = plan && made && choices ? { draft, plan, made, choices, set, book, full } : null;

  return (
    <div className="maker create" ref={top} data-maker>
      <nav className="create-steps" aria-label="Pages" data-listed={listed || undefined}>
        <Button small look="quiet" aria-expanded={listed} onClick={() => setListed(!listed)} data-create-list>
          Step {n + 1} of {pages.length}
        </Button>
        <ol>
          {pages.map((p) => {
            const needs = neededFirst(draft, p);
            const count = leftOn(p);
            const seen = p !== "check" && needs === "" && (wrong(p) ? "to mend" : count > 0 ? (["race", "class", "background"].includes(p) ? "not chosen" : `${count} left`) : "done");
            return (
              <li key={p}>
                <button type="button" className="create-step" aria-current={p === here ? "step" : undefined} disabled={needs !== ""} onClick={() => go(p)} data-create-to={p}>
                  <span>{names[p]}</span>
                  {seen && <span className="fine">{seen}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <section className="maker-step create-page" data-maker-step={here} aria-labelledby="create-heading">
        <h3 id="create-heading" ref={heading} tabIndex={-1}>
          {names[here]}
        </h3>
        {here === "race" && <RacePage species={species} own={ownSpecies} chosen={draft.species} change={change} />}
        {here === "born" && (
          <>
            <p className="muted">Being {aOr(draft.species?.name ?? "")} leaves this to choose.</p>
            <BornPicks {...bornProps} spells={book.spells} reading={reading} onChange={(born) => change({ born })} />
            <Credit />
          </>
        )}
        {here === "class" && <ClassPage classes={classes} chosen={cls} level={level} full={full} change={change} />}
        {here === "background" && <BackgroundPage backgrounds={backgrounds} chosen={background} cls={cls} full={full} change={change} />}
        {here === "scores" && props && <ScoresPage {...props} onTaken={takeFeat} />}
        {here === "skills" && props && <SkillsPage {...props} beside={trainedBeside(draft)} />}
        {here === "subclass" && props && <SubclassPage draft={draft} plan={props.plan} choices={props.choices} subclasses={subclasses} change={change} />}
        {here === "options" && choices && cls && (
          <>
            <p className="muted">What {aOr(cls.name)} of level {level} chooses for themself. An answer can add another question under it.</p>
            <ClassPicks picks={classAsks} answers={choices.picks} weapons={book.weapons} reading={reading} onChange={(picks) => set({ picks })} />
            {path && own && pathAsked.length > 0 && (
              <div data-subclass-picks="maker">
                <h4>{own.name}</h4>
                <ClassPicks
                  picks={pathAsked.map((a) => ({ ...a, id: `own-${a.id}` }))}
                  answers={Object.fromEntries(pathAsked.map((a) => [`own-${a.id}`, path.path.picks[a.id] ?? []]))}
                  reading={reading}
                  onChange={(answers) => change({ path: { own, path: { id: path.path.id, picks: { ...path.path.picks, ...Object.fromEntries(pathAsked.map((a) => [a.id, answers[`own-${a.id}`] ?? []])) } } } })}
                />
              </div>
            )}
            <Credit />
          </>
        )}
        {here === "feats" && (
          <>
            <p className="muted">A feat they have lets them choose something of its own.</p>
            {featAsked.map((f) => (
              <div key={f.from} data-maker-feat={f.from}>
                <h4>{f.title}</h4>
                <BornPicks {...f.props} spells={book.spells} reading={reading} onChange={(answer) => change({ feats: featsWith(draft.feats, f.from, answer) })} />
              </div>
            ))}
            <Credit />
          </>
        )}
        {here === "spells" && props?.plan.spells && (
          <>
            <p className="muted">
              Cantrips are cast as often as they like. Any other spell takes a spell slot, and slots come back with a rest. They cast with {ABILITY_NAME[props.plan.spells.ability]}.
            </p>
            <SpellPicks spells={props.plan.spells} choices={props.choices} set={set} cantrips={props.made.cantrips} always={props.made.always} level={level} savant={savantOf(props.plan.subclass !== null && props.choices.subclass, own)} about={about} />
          </>
        )}
        {here === "gear" && props && <GearPage {...props} />}
        {here === "check" && props && (
          <Check
            {...props}
            rows={[
              ["race", draft.species?.name ?? ""],
              ["born", chosenIn(bornAsked, Object.fromEntries(bornAsked.map((a) => [a.id, bornAnswer(draft.born, a.id)])), [], {})],
              ["class", cls ? `Level ${level} ${cls.name}` : ""],
              ["background", background?.name ?? ""],
              ["scores", ABILITIES.map((a) => `${ABILITY_NAME[a]} ${props.made.scores[a]} (${signed(abilityModifier(props.made.scores[a]))})`).join(", ")],
              ["skills", played ? [...played.skills.map((id) => skillOf(id)?.name ?? id), ...played.tools.map((id) => toolOf(id)?.name ?? id)].join(", ") : ""],
              ["subclass", own?.name ?? (choices?.subclass ? (props.plan.subclass?.name ?? "") : "")],
              ["options", chosenIn(classAsks, choices?.picks ?? {}, pathAsked, path?.path.picks ?? {})],
              ["feats", featAsked.map((f) => chosenIn(bornQuestions(f.props, book.spells), Object.fromEntries(bornQuestions(f.props, book.spells).map((a) => [a.id, bornAnswer(f.props.born, a.id)])), [], {})).filter(Boolean).join("; ")],
              ["spells", [...(choices?.cantrips ?? []), ...(choices?.spells ?? [])].join(", ")],
              ["gear", props.plan.equipment.flatMap((e, i) => e.options.filter((o) => o.key === choices?.equipment[i]).map((o) => o.text)).join("; ")],
            ]}
            played={played ?? props.made.sheet}
            pages={pages}
            names={names}
            open={open}
            replaces={replaces}
            go={go}
            onSave={() => put(true)}
            onPut={() => put(false)}
          />
        )}
      </section>

      <div className="roll-now create-foot">
        <span className="fine" aria-live="polite" data-create-left>
          {here === "check" ? "" : wrong(here) ? problems[0] : stop && next ? `Choose ${stop} to go on.` : left > 0 ? `${left} still to choose here. You can go on and come back.` : "Done here."}
        </span>
        <div className="row">
          {n > 0 && (
            <Button small onClick={() => go(pages[n - 1]!)} data-create-back>
              Back
            </Button>
          )}
          {next && (
            <Button small look="primary" disabled={stop !== ""} onClick={() => go(next)} data-create-next>
              Next: {names[next]}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

type Asked = readonly { id: string; options: readonly { id: string; name: string }[] }[];
/** The names of what was chosen of the class and of a subclass of the world's own. */
function chosenIn(asks: Asked, answers: Readonly<Record<string, readonly string[] | undefined>>, more: Asked, theirs: Readonly<Record<string, readonly string[] | undefined>>): string {
  const of = (list: Asked, from: Readonly<Record<string, readonly string[] | undefined>>): string[] => list.flatMap((a) => a.options.filter((o) => (from[a.id] ?? []).some((x) => x.toLowerCase() === o.id.toLowerCase())).map((o) => o.name));
  return [...of(asks, answers), ...of(more, theirs)].join(", ");
}

/** The last page: everything chosen, what is still open, and what it comes to. */
function Check({
  made,
  played,
  rows,
  pages,
  names,
  open,
  replaces,
  go,
  onSave,
  onPut,
}: {
  made: NonNullable<ReturnType<typeof madeOf>>;
  /** The sheet as it is played, for its numbers. */
  played: Sheet;
  rows: readonly (readonly [PageId, string])[];
  pages: readonly PageId[];
  names: Record<PageId, string>;
  open: readonly OpenChoice[];
  replaces: boolean;
  go: (page: PageId) => void;
  onSave: () => void;
  onPut: () => void;
}) {
  const v = played.vitals;
  return (
    <>
      {made.problems.map((p) => (
        <Notice key={p}>{p}</Notice>
      ))}
      <dl className="create-sum">
        {rows
          .filter(([page]) => pages.includes(page))
          .map(([page, said]) => (
            <div key={page} data-create-row={page}>
              <dt>{names[page]}</dt>
              <dd>{said || "Not chosen yet"}</dd>
              <Button small look="quiet" onClick={() => go(page)} aria-label={`Change: ${names[page]}`}>
                Change
              </Button>
            </div>
          ))}
      </dl>
      {v && (
        <p className="maker-sum" data-maker-vitals>
          Armor Class {v.ac}, Hit Points {v.hpMax}, Initiative {signed(v.initiative)}, Proficiency Bonus {signed(made.sheet.proficiency)}.
        </p>
      )}
      <Attacks made={made} />
      {open.length > 0 ? (
        <div data-maker-open>
          <h4>Still to choose</h4>
          <p className="muted">You can save them as they are and choose these later, on their sheet.</p>
          <ul className="create-open">
            {open.map(({ page, line }) => (
              <li key={`${page}-${line}`}>
                {pages.includes(page) ? (
                  <Button small look="quiet" onClick={() => go(page)} data-create-open={page}>
                    {upper(line)}
                  </Button>
                ) : (
                  line
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="muted" data-maker-done>
          Every choice is made.
        </p>
      )}
      {replaces && <p data-create-replaces>Their sheet has numbers already. Saving this replaces them.</p>}
      <div className="row">
        <Button look="primary" disabled={made.problems.length > 0} onClick={onSave} data-maker-save>
          Save this character
        </Button>
        <Button look="quiet" disabled={made.problems.length > 0} onClick={onPut} data-maker-take>
          Put it on the sheet to change by hand
        </Button>
      </div>
    </>
  );
}
