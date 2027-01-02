// A world's "Rule book" page: whether this world is played by the rule book.
// A world starts with the switch off, and with it off nothing here reaches a
// story. Also here: a person's sheet, which is opened from their own page
// under People. A sheet begins with their class and level; the loose numbers
// are behind it, for changes by hand.

import { DARKVISION_HIGH } from "../../shared/rulebook-lit.ts";
import { asOther, isMulti, keyOfClass, levelWords as classesWords, partOf, partsOf, totalLevel, withPart } from "../../shared/rulebook-multi.ts";
import type { ClassKey } from "../../shared/rulebook-classkeys.ts";
import { pooledDice } from "../../shared/rulebook-full.ts";
import { slotsFor } from "../../shared/rulebook-spells.ts";
import { thirdSlots } from "../../shared/rulebook-subpath.ts";
import type { ClassHold } from "../../shared/rulebook-play.ts";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ABILITIES,
  ABILITY_NAME,
  PROFICIENCY_MAX,
  PROFICIENCY_MIN,
  SCORE_MAX,
  SCORE_MIN,
  SKILLS,
  TOOLS,
  TOOL_GROUPS,
  abilityModifier,
  plainSheet,
  signed,
  type RulebookMode,
  type RulebookWorldView,
  type Sheet,
  type SkillId,
  type ToolId,
} from "../../shared/rulebook-play.ts";
import type { Ability, BackgroundEntry, ClassEntry, RuleHit, SpeciesEntry } from "../../shared/rulebook.ts";
import {
  AC_HIGH,
  AC_LOW,
  DAMAGE_TYPES,
  HIT_DICE_MOST,
  HIT_DIE_SIZES,
  HP_HIGH,
  HP_LOW,
  INITIATIVE_HIGH,
  INITIATIVE_LOW,
  SPEED_HIGH,
  CONDITION_KEYS,
  conditionName,
  ownVitals,
  plainVitals,
  proofWords,
  vitalsOf,
  vitalsWords,
  type DamageType,
  type Vitals,
} from "../../shared/rulebook-full.ts";
import { attackWords, attacksOf, type Attack } from "../../shared/rulebook-attack.ts";
import { ARMOR, SHIELD_BONUS, armorClassOf, columnWords, costWords, wornWords, type Wearer, type Worn } from "../../shared/rulebook-armor.ts";
import { playedSheet } from "../../shared/rulebook-played.ts";
import { newDraft, type Draft } from "../../shared/rulebook-creation.ts";
import { LEVEL_MAX, LEVEL_MIN, sheetFromClass, speciesKey, startedFrom } from "../../shared/rulebook-character.ts";
import { gmChoice, withChoice } from "../../shared/rulebook-gm-choice.ts";
import { sheetFromStatBlock, type SheetFromBook } from "../../shared/rulebook-sheet.ts";
import { CHALLENGE_RATINGS, XP_BY_RATING, XP_MOST, type Challenge } from "../../shared/rulebook-encounter.ts";
import { CREATURE_KINDS, KIND_FIELD, KIND_HINT, readKind } from "../../shared/rulebook-kind.ts";
import {
  ADVANCEMENT_PAGE,
  EXPERIENCE_MOST,
  characterOf,
  classWord,
  progressOf,
  progressWords,
  speciesIn,
  type Character,
  type LevelUp as Leveled,
  type OwnSpecies,
} from "../../shared/rulebook-levels.ts";
import { FEATURES, featureOf, featureWords, type Feature, type FeatureId } from "../../shared/rulebook-features.ts";
import { BACK_WORDS, WAY_WORDS, classStateOf, countWords, featuresAt, resourcesOf } from "../../shared/rulebook-classes.ts";
import type { Person, WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { Button, Field, Loading, Modal, Notice, NumberInput, ToldPick, type ToldOption } from "../ui.tsx";
import { TakeAway } from "../deleting.tsx";
import { SheetAttacks } from "./Attack.tsx";
import { SheetCasting } from "./Cast.tsx";
import { slotWords, type Casting } from "../../shared/rulebook-spells.ts";
import { sheetWords } from "./Check.tsx";
import { LevelUp, type LevelHeld } from "./LevelUp.tsx";
import { BornOnSheet } from "./BornPicks.tsx";
import { SheetMasteries } from "./WeaponList.tsx";
import { bornKeeps, featKeeps } from "../../shared/rulebook-born-swap.ts";
import { featFeatures } from "../../shared/rulebook-featlist.ts";
import { backgroundsIn, type OwnBackground } from "../../shared/rulebook-background.ts";
import { featFrom, featTitle, featsAsking, featsWith, takenBeside } from "../../shared/rulebook-feats.ts";
import { swapRule } from "../../shared/rulebook-mastery-swap.ts";
import type { SpellHold } from "../../shared/rulebook-spell-swap.ts";
import type { PickHold } from "../../shared/rulebook-pick-swap.ts";
import type { PathHold } from "../../shared/rulebook-path-swap.ts";
import { masteriesChosen } from "../../shared/rulebook-weapon-list.ts";
import { CreateCharacter, type Creating } from "./CreateCharacter.tsx";
import { begunOf, forgetBegun, keepBegun } from "./begun.ts";
import type { Waiting } from "./waiting.ts";
import { OwnSpeciesSection } from "./Species.tsx";
import { SubclassOnSheet, SubclassesSection } from "./Subclasses.tsx";
import { BackgroundsSection } from "./Backgrounds.tsx";
import { OwnFeatsSection } from "./OwnFeats.tsx";
import { WorldFeats, useWorldFeats } from "./worldFeats.ts";
import type { OwnFeat } from "../../shared/rulebook-own-feat.ts";
import { SpellsSection } from "./WorldSpells.tsx";
import { GroundsSection } from "./Grounds.tsx";
import { ChoicesOnSheet } from "./ChoicesOnSheet.tsx";
import type { OwnSubclass } from "../../shared/rulebook-subclass.ts";
import { Credit } from "./RulebookPage.tsx";

/** Every feature the app knows, as one plain list. */
const FEATURE_LIST: readonly Feature[] = FEATURES;

/** "Features: Danger Sense, Luck." for a list of sheets. A world played the Light way names only the ones that change a check or a saving throw. */
function featuresShown(features: readonly FeatureId[] | undefined, full: boolean): string {
  return featureWords((features ?? []).filter((id) => full || !featureOf(id)?.full));
}

/** Where the play screen leaves the id of the person whose sheet this page should open. */
export const SHEET_TO_OPEN = "cerberus.sheet-to-open";

/** The ways a world can be played, each with all of what it brings. */
const MODES: readonly ToldOption<RulebookMode>[] = [
  { id: "off", name: "Without the rule book", about: "Story only. The app keeps no sheets and rolls nothing by the book's rules." },
  {
    id: "light",
    name: "By the rule book: Light",
    about:
      "Ability scores, proficiencies, checks and saving throws against the book's difficulties, Advantage and Disadvantage, and the book's fifteen conditions. It keeps no Hit Points and runs no fights: those belong to Full.",
  },
  {
    id: "full",
    name: "By the rule book: Full",
    about:
      "Everything Light is, and Hit Points as well: each sheet says how many someone has, their Armor Class and what damage they shrug off, and the app keeps count through a story, with falling at 0, Death Saving Throws and dying as the book has them. The narrator is told who is hurt, down or dead, never a number.",
  },
];

/** "Level 2 Fighter. 450 Experience Points." for a list of sheets. Nothing for a sheet that keeps neither. */
function levelWords(sheet: Sheet | undefined): string {
  if (!sheet || (!sheet.character && !sheet.experience)) return "";
  const xp = `${(sheet.experience ?? 0).toLocaleString("en-US")} Experience Points.`;
  return sheet.character ? `${classesWords(sheet.character)}. ${xp}` : xp;
}

export function WorldRulebook({ world }: { world: WorldDetail }) {
  const [view, setView] = useState<RulebookWorldView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setView(await api.worldRulebook(world.id));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, [world.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const change = (work: () => Promise<RulebookWorldView>): void => {
    setBusy(true);
    void work()
      .then((next) => {
        setView(next);
        setError(null);
      })
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setBusy(false));
  };

  if (!view) {
    return <section className="section">{error ? <Notice>{error}</Notice> : <Loading what="the rule book setting" />}</section>;
  }
  const on = view.setting.mode !== "off";
  const full = view.setting.mode === "full";

  return (
    <>
      <section className="section">
        <div className="section-head">
          <h3>Playing by the rule book</h3>
        </div>
        <p className="muted">
          A world is played without the rule book unless you turn it on here. Turned on, the app keeps a sheet for each person and rolls checks by the
          book's rules, and the narrator has to write what the roll decided. Turned off again, stories go on exactly as they did before, and the sheets
          are kept for next time.
        </p>
        {error && <Notice>{error}</Notice>}
        <div className="form">
          <ToldPick label="How this world is played" options={MODES} value={view.setting.mode} disabled={busy} onPick={(mode) => change(() => api.setWorldRulebook(world.id, { mode }))} />
          {on && (
            <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={view.setting.narratorAsks}
                  disabled={busy}
                  onChange={(e) => change(() => api.setWorldRulebook(world.id, { narratorAsks: e.target.checked }))}
                />
                <span>
                  The narrator calls for rolls
                  <span className="field-hint" style={{ display: "block" }}>
                    When something uncertain is attempted, the narrator stops there, the app rolls, and the narrator goes on from how it came out. It
                    can't be skipped. With this off, a roll is made only when you make one, from Roll under the line you write on.
                  </span>
                </span>
              </label>
              {full && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={view.setting.ownMayDie}
                    disabled={busy}
                    data-own-may-die
                    onChange={(e) => change(() => api.setWorldRulebook(world.id, { ownMayDie: e.target.checked }))}
                  />
                  <span>
                    The dice may kill your own character
                    <span className="field-hint" style={{ display: "block" }}>
                      Off, as it starts: where the book says your character dies, they are left unconscious and no longer dying, and the story goes
                      on. On: they die when the book says so. Everyone else dies by the book either way.
                    </span>
                  </span>
                </label>
              )}
              {full && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={view.setting.partyActs}
                    disabled={busy}
                    data-party-acts
                    onChange={(e) => change(() => api.setWorldRulebook(world.id, { partyActs: e.target.checked }))}
                  />
                  <span>
                    Your companions take their own turns in a fight
                    <span className="field-hint" style={{ display: "block" }}>
                      On, as it starts: whoever fights beside you decides for themselves, by the rules and what would help most, and the fight says
                      why. You can take over any of their turns. Off: each of their turns waits for you to choose, or to press Let them decide.
                    </span>
                  </span>
                </label>
              )}
              {full && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={view.setting.partyAsks === true}
                    disabled={busy}
                    data-party-asks
                    onChange={(e) => change(() => api.setWorldRulebook(world.id, { partyAsks: e.target.checked }))}
                  />
                  <span>
                    An AI settles their close calls
                    <span className="field-hint" style={{ display: "block" }}>
                      Off, as it starts. On: when a companion has two or more moves that are about as good as each other, the note-taker&#39;s AI
                      picks the one that person would make. That is one more request, and a few seconds more, on each such turn.
                    </span>
                  </span>
                </label>
              )}
              {full && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!view.setting.foesPlain}
                    disabled={busy}
                    data-foes-think
                    onChange={(e) => change(() => api.setWorldRulebook(world.id, { foesPlain: !e.target.checked }))}
                  />
                  <span>
                    Enemies think about their turns
                    <span className="field-hint" style={{ display: "block" }}>
                      On, as it starts: each fights after its own nature. A beast holds on to its prey, a mage picks a target, and bandits run
                      when they are losing. Off: they attack whoever struck them last, and never run.
                    </span>
                  </span>
                </label>
              )}
              {full && (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!view.setting.shotsFree}
                    disabled={busy}
                    data-close-shots
                    onChange={(e) => change(() => api.setWorldRulebook(world.id, { shotsFree: !e.target.checked }))}
                  />
                  <span>
                    Ranged attacks are harder with an enemy beside you
                    <span className="field-hint" style={{ display: "block" }}>
                      On, as the book has it: a bow, a thrown weapon or a spell like Eldritch Blast is rolled with Disadvantage while an enemy who can
                      see the attacker is within 5 feet. Off: it makes no difference, for you or for your enemies.
                    </span>
                  </span>
                </label>
              )}
            </>
          )}
        </div>
      </section>

      <section className="section" data-sheets-moved>
        <div className="section-head">
          <h3>Sheets</h3>
        </div>
        <p className="muted">
          {on ? (
            <>
              A person's class, level and sheet are on their own page. Open <a href={href.world(world.id, "people")}>Characters</a>, and press Class and sheet beside
              anyone.
            </>
          ) : (
            <>
              With the rule book on, <a href={href.world(world.id, "people")}>Characters</a> has a class, a level and a sheet for everyone.
            </>
          )}
        </p>
      </section>

      <OwnSpeciesSection worldId={world.id} species={view.species} onChanged={setView} />

      <SubclassesSection worldId={world.id} subclasses={view.subclasses} onChanged={setView} />

      <BackgroundsSection worldId={world.id} backgrounds={view.backgrounds} onChanged={setView} />

      <OwnFeatsSection worldId={world.id} feats={view.feats} onChanged={setView} />
      <SpellsSection worldId={world.id} spells={view.spells} onChanged={setView} />

      <GroundsSection worldId={world.id} grounds={view.grounds ?? []} onChanged={setView} />

      <section className="section">
        <p className="muted">
          The rules themselves can be read and searched on <a href={href.rulebook()}>the Rule book page</a>.
        </p>
        <Credit />
      </section>

    </>
  );
}

/** What a sheet says, as the lines under someone's name in the list of people. Nothing while the world is played without the rule book. */
export function SheetLines({ person, view }: { person: Person; view: RulebookWorldView }) {
  if (view.setting.mode === "off") return null;
  const full = view.setting.mode === "full";
  // As it is played: with what they chose of their species worked in.
  const kept = view.sheets[person.id];
  const sheet = kept && playedSheet(kept, full);
  const p = person;
  return (
    <>
      {levelWords(sheet) && (
        <div className="list-row-sub" data-level-of={p.name}>
          {levelWords(sheet)}
        </div>
      )}
      <div className="list-row-sub">{sheet ? sheetWords(sheet) : "No sheet. They roll as someone average at everything, trained in nothing."}</div>
      {full && (
        <div className="list-row-sub" data-vitals-of={p.name}>
          {vitalsWords(vitalsOf(sheet ?? plainSheet()))}
        </div>
      )}
      {full && sheet?.worn && (
        <div className="list-row-sub" data-worn-of={p.name}>
          {[`Wears ${wornWords(sheet.worn)}.`, ...costWords(sheet)].join(" ")}
        </div>
      )}
      {full && (
        <div className="list-row-sub" data-attacks-of={p.name}>
          Attacks:{" "}
          {attacksOf(sheet ?? plainSheet())
            .map((a) => a.name)
            .join(", ")}
          .
        </div>
      )}
      {featuresShown(sheet?.features, full) && (
        <div className="list-row-sub" data-features-of={p.name}>
          {featuresShown(sheet?.features, full)}
        </div>
      )}
      {full && sheet?.casting && (
        <div className="list-row-sub" data-casting-of={p.name}>
          Casts spells with {ABILITY_NAME[sheet.casting.ability]}. {slotWords(sheet.casting)}{" "}
          {sheet.casting.spells.length > 0 ? `Spells: ${sheet.casting.spells.map((s) => s.name).join(", ")}.` : "No spells on the sheet yet."}
        </div>
      )}
    </>
  );
}

/** "Level 2 Fighter" for a button or a heading, or nothing for a sheet that names no class. */
export function classLine(sheet: Sheet | undefined): string {
  return sheet?.character ? classesWords(sheet.character) : "";
}

/**
 * Looks one of the book's stat blocks up by name and hands back the sheet it
 * works out to. Nothing is saved here: the numbers go into the form, where
 * they can still be changed.
 */
function FromBook({ onTaken }: { onTaken: (taken: SheetFromBook, from: { name: string; page: number }) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<RuleHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);
  /** A stat block that leaves something open (docs/rulebook.md R259): it is asked before its numbers are taken. */
  const [asks, setAsks] = useState<RuleHit | null>(null);
  const open = asks && gmChoice(asks.id);

  useEffect(() => {
    const wanted = q.trim();
    setAsks(null);
    if (wanted.length < 2) {
      setHits(null);
      return;
    }
    let gone = false;
    const timer = window.setTimeout(() => {
      api
        .rulebookSearch(wanted, "creature")
        .then((found) => {
          if (gone) return;
          // The book's search reads the whole text of a stat block. A name is what was typed here,
          // so those whose name holds every word come alone, and the rest only when none does.
          const words = wanted.toLowerCase().split(/\s+/);
          const byName = found.filter((h) => words.every((w) => h.name.toLowerCase().includes(w)));
          setHits((byName.length > 0 ? byName : found).slice(0, 12));
          setError(null);
        })
        .catch((err: unknown) => {
          if (!gone) setError(messageOf(err));
        });
    }, 180);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [q]);

  function take(hit: RuleHit, choice?: string): void {
    if (gmChoice(hit.id) && !choice) {
      setAsks(hit);
      return;
    }
    setTaking(true);
    api
      .rulebookEntry(hit.id)
      .then((view) => {
        if (view.entry.kind !== "creature") throw new Error("That is not one of the book's stat blocks.");
        const as = withChoice(view.entry, view.statBlock, choice);
        onTaken(sheetFromStatBlock(as.entry, as.block), { name: view.entry.name, page: view.entry.page });
        setQ("");
        setHits(null);
        setError(null);
      })
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setTaking(false));
  }

  return (
    <div className="sheet-from-book">
      <Field
        label="Take the numbers from the rule book"
        hint="Look up one of the book's stat blocks by name, such as Spy, Guard or Wolf. Its scores and proficiencies fill the boxes below, where you can still change them. Nothing is saved until you press Save."
      >
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="A name from the rule book" autoComplete="off" />
      </Field>
      {error && <Notice>{error}</Notice>}
      {hits && hits.length === 0 && <p className="muted">The rule book has no stat block by that name.</p>}
      {hits && hits.length > 0 && (
        <div className="chip-row sheet-hits" role="group" aria-label="Stat blocks in the rule book">
          {hits.map((h) => (
            <button key={h.id} type="button" className="chip sheet-hit" disabled={taking} onClick={() => take(h)}>
              {h.name}
              <span className="fine"> page {h.page}</span>
            </button>
          ))}
        </div>
      )}
      {asks && open && (
        <div className="chip-row sheet-hits" role="group" aria-label={`${open.label}, for ${asks.name}`} data-sheet-choice>
          <span className="fine">{asks.name}. {open.label}:</span>
          {open.options.map((o) => (
            <button key={o.id} type="button" className="chip sheet-hit" disabled={taking} onClick={() => take(asks, o.id)}>
              {o.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const upperFirst = (text: string): string => text.replace(/^./, (c) => c.toUpperCase());

/** The book's classes, backgrounds and species, asked for once the first time someone opens the list. */
interface Origins {
  classes: ClassEntry[];
  backgrounds: BackgroundEntry[];
  species: SpeciesEntry[];
}

const startCreating = (): Creating => ({ draft: newDraft(), page: "race" });
/** What the pages hold, in a few words. Empty when nothing is chosen. */
function begunWords({ draft: { cls, level, background, species } }: Creating): string {
  return cls ? startedFrom(cls, level, background, species) : (species?.name ?? "");
}

/**
 * Starts a sheet the way the book makes a character: a class, a level, and if
 * wanted a background and a species. What those give for certain fills the
 * boxes; what the book leaves to choose comes back as a line each, and the
 * boxes stay open for it. Nothing is saved here.
 */
function FromClass({
  full,
  origins,
  error,
  begun,
  onPages,
  onAnew,
  onTaken,
  onWaiting,
}: {
  full: boolean;
  /** What the pages that make a character hold so far, in a few words. Empty when nothing is begun. */
  begun: string;
  /** Opens those pages. */
  onPages: () => void;
  /** Forgets what they hold and opens them at the first. */
  onAnew: () => void;
  /** The book's classes, backgrounds and species, with the world's own species after the book's. Null until they are asked for. */
  origins: Origins | null;
  error: string | null;
  /** With who was filled in, as the pages would hold them. */
  onTaken: (taken: SheetFromBook, from: { name: string; page: number }, draft: Draft) => void;
  /** Tells the sheet that a class is chosen here and not on it yet, so that Save does not lose it. */
  onWaiting: (waiting: Waiting | null) => void;
}) {
  const [classId, setClassId] = useState("");
  const [level, setLevel] = useState("1");
  const [backgroundId, setBackgroundId] = useState("");
  const [speciesId, setSpeciesId] = useState("");

  const cls = origins?.classes.find((c) => c.id === classId);
  const lvl = /^\d+$/.test(level.trim()) ? Number(level.trim()) : Number.NaN;
  const levelOk = Number.isInteger(lvl) && lvl >= LEVEL_MIN && lvl <= LEVEL_MAX;

  function start(): void {
    if (!cls || !levelOk) return;
    const background = origins?.backgrounds.find((b) => b.id === backgroundId) ?? null;
    const species = origins?.species.find((x) => x.id === speciesId) ?? null;
    const { sheet, left } = sheetFromClass(cls, lvl, background, species, { full });
    // The sheet remembers what it was started from, so that they can go up a level later. No choice was made here to keep.
    onTaken({ sheet: { ...sheet, character: characterOf(cls, lvl, background, species, null) }, notes: left }, { name: startedFrom(cls, lvl, background, species), page: cls.page }, { ...newDraft(), cls, level: lvl, background, species });
  }

  // A class chosen here is not on the sheet until "Fill the sheet" is pressed. Save does it itself rather than lose
  // the class without a word.
  const startRef = useRef(start);
  startRef.current = start;
  const clsName = cls?.name ?? "";
  useEffect(() => {
    if (clsName === "") {
      onWaiting(null);
      return;
    }
    const words = levelOk ? `a level ${lvl} ${clsName}` : clsName;
    onWaiting({
      words,
      does: `Save fills the sheet as ${words} with the rule book's suggestions, and keeps it. To make each choice yourself first, use the pages.`,
      problems: levelOk ? [] : [`Their level should be a whole number from ${LEVEL_MIN} to ${LEVEL_MAX}.`],
      take: () => startRef.current(),
    });
  }, [clsName, levelOk, lvl, onWaiting]);
  useEffect(() => () => onWaiting(null), [onWaiting]);

  return (
    <div className="sheet-from-class" data-sheet-from-class>
      <span className="field-hint">
        One page at a time: their race, class, background, scores, skills, the choices of their class{full ? ", spells and equipment" : ""}. Every option says what it does before you choose it. Nothing is
        saved until the end.
      </span>
      {error && <Notice>{error}</Notice>}
      {!origins && !error && <p className="muted">Opening the rule book...</p>}
      {origins && (
        <>
          {begun && (
            <p className="muted" data-maker-begun>
              Begun: {begun}. It is not on the sheet yet.
            </p>
          )}
          <div className="row">
            <Button look="primary" onClick={onPages} data-maker-open-steps>
              {begun ? "Carry on" : "Make the choices step by step"}
            </Button>
            {begun && (
              <Button look="quiet" onClick={onAnew} data-maker-anew>
                Start again
              </Button>
            )}
          </div>
          <details className="quick-start" data-quick-start>
            <summary>Fill it in quickly instead</summary>
          <p className="field-hint">
            Everything a character of that class and level has comes with it, with the book's suggestions. Each choice is left as a line to do.
          </p>
          <div className="form-two">
            <Field label="Class">
              <select value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="">Choose a class</option>
                {origins.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Level" hint={`From ${LEVEL_MIN} to ${LEVEL_MAX}.`}>
              <input inputMode="numeric" value={level} onChange={(e) => setLevel(e.target.value)} />
            </Field>
          </div>
          <div className="form-two">
            <Field label="Background">
              <select value={backgroundId} onChange={(e) => setBackgroundId(e.target.value)}>
                <option value="">No background</option>
                {origins.backgrounds.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Species">
              <select value={speciesId} onChange={(e) => setSpeciesId(e.target.value)} data-from-class-species>
                <SpeciesOptions species={origins.species} />
              </select>
            </Field>
          </div>
          <div className="row">
            <Button small disabled={!cls || !levelOk} onClick={start}>
              Fill the sheet
            </Button>
          </div>
          </details>
        </>
      )}
    </div>
  );
}

/** The species to choose from: the rule book's, then the world's own under a heading of their own. */
function SpeciesOptions({ species }: { species: readonly SpeciesEntry[] }) {
  const book = species.filter((x) => x.like === undefined);
  const own = species.filter((x) => x.like !== undefined);
  return (
    <>
      <option value="">No species</option>
      {book.map((x) => (
        <option key={x.id} value={x.id}>
          {x.name}
        </option>
      ))}
      {own.length > 0 && (
        <optgroup label="Of this world">
          {own.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
}

/**
 * Says what a sheet was made from when the sheet does not: a class and a
 * level, and if wanted a background and a species. It changes nothing else on
 * the sheet; it only lets them go up a level by the rule book from here on.
 */
function WhatTheyAre({
  origins,
  level,
  onSaid,
  onWaiting,
}: {
  origins: Origins;
  level: number | null;
  onSaid: (character: Character) => void;
  /** Tells the sheet that a class is named here and not on it yet, so that Save does not lose it. */
  onWaiting: (waiting: Waiting | null) => void;
}) {
  const [classId, setClassId] = useState("");
  const [lvl, setLvl] = useState(String(level ?? 1));
  const [backgroundId, setBackgroundId] = useState("");
  const [speciesId, setSpeciesId] = useState("");
  const cls = origins.classes.find((c) => c.id === classId);
  const n = /^\d+$/.test(lvl.trim()) ? Number(lvl.trim()) : Number.NaN;
  const ok = !!cls && n >= LEVEL_MIN && n <= LEVEL_MAX;
  function say(): void {
    if (!cls || !ok) return;
    onSaid(characterOf(cls, n, origins.backgrounds.find((b) => b.id === backgroundId) ?? null, origins.species.find((x) => x.id === speciesId) ?? null, null));
  }
  // A class named here is not on the sheet until the button is pressed. Save presses it rather than lose it.
  const sayRef = useRef(say);
  sayRef.current = say;
  const clsName = cls?.name ?? "";
  useEffect(() => {
    if (clsName === "") {
      onWaiting(null);
      return;
    }
    const words = ok ? `a level ${n} ${clsName}` : clsName;
    onWaiting({
      words,
      does: `Save keeps them as ${words}. Nothing else on the sheet changes.`,
      problems: ok ? [] : [`Their level should be a whole number from ${LEVEL_MIN} to ${LEVEL_MAX}.`],
      take: () => sayRef.current(),
    });
  }, [clsName, ok, n, onWaiting]);
  useEffect(() => () => onWaiting(null), [onWaiting]);
  return (
    <div className="sheet-what" data-sheet-what>
      <div className="form-two">
        <Field label="Their class">
          <select value={classId} onChange={(e) => setClassId(e.target.value)} data-what-class>
            <option value="">Choose a class</option>
            {origins.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Their level now" hint={`From ${LEVEL_MIN} to ${LEVEL_MAX}.`}>
          <input inputMode="numeric" value={lvl} onChange={(e) => setLvl(e.target.value)} data-what-level />
        </Field>
      </div>
      <div className="form-two">
        <Field label="Their background">
          <select value={backgroundId} onChange={(e) => setBackgroundId(e.target.value)}>
            <option value="">No background</option>
            {origins.backgrounds.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Their species">
          <select value={speciesId} onChange={(e) => setSpeciesId(e.target.value)}>
            <SpeciesOptions species={origins.species} />
          </select>
        </Field>
      </div>
      <Button small disabled={!ok} onClick={say} data-what-say>
        That is what they are
      </Button>
    </div>
  );
}

/** What is said before a sheet is taken away. */
const SHEET_GOES = "Their class, level, scores, spells and every other number on the sheet go, and cannot be had back. The person stays in the world.";

/** One person's sheet, with the feats of their world for whatever in it asks about one. */
export function SheetForm({ feats, ...props }: Parameters<typeof SheetPage>[0] & { feats: OwnFeat[] }) {
  return (
    <WorldFeats.Provider value={feats}>
      <SheetPage {...props} />
    </WorldFeats.Provider>
  );
}

/** Six scores, a Proficiency Bonus, and what they are proficient in. */
function SheetPage({
  worldId,
  person,
  existing,
  own,
  subclasses,
  backgrounds,
  full,
  rested,
  hold,
  pickHold,
  pathHold,
  classHolds,
  make,
  onSaved,
  onClose,
}: {
  worldId: string;
  person: Person;
  existing: Sheet | undefined;
  /** The species this world made for itself. */
  own: OwnSpecies[];
  /** And its subclasses. */
  subclasses: OwnSubclass[];
  /** And its backgrounds. */
  backgrounds: OwnBackground[];
  /** The world is played the Full way: the sheet also says what a fight needs. */
  full: boolean;
  /** When they last finished a Long Rest, in any story of this world. */
  rested: string | undefined;
  /** What of the spells they chose may be taken off now, as the server worked it out for the saved sheet. */
  hold?: SpellHold | undefined;
  /** And of the class's other choices. */
  pickHold?: PickHold | undefined;
  /** And of a subclass of the world's own. */
  pathHold?: PathHold | undefined;
  /** Of somebody with more than one class: the same three for each, by its key. */
  classHolds?: Record<string, ClassHold> | undefined;
  /** Someone without a sheet starts on the pages that make a character. */
  make?: boolean | undefined;
  onSaved: (view: RulebookWorldView) => void;
  onClose: () => void;
}) {
  const start = existing ?? plainSheet();
  // Numbers are kept as typed, so a box can be emptied on the way to another number.
  const [scores, setScores] = useState<Record<Ability, string>>(
    () => Object.fromEntries(ABILITIES.map((a) => [a, String(start.scores[a])])) as Record<Ability, string>,
  );
  const [proficiency, setProficiency] = useState(String(start.proficiency));
  const [skills, setSkills] = useState<SkillId[]>(start.skills);
  const [expertise, setExpertise] = useState<SkillId[]>(start.expertise);
  const [saves, setSaves] = useState<Ability[]>(start.saves);
  const [tools, setTools] = useState<ToolId[]>(start.tools);
  // Thirty-seven tools are a long list for the few a person has: it stays folded until asked for, or until one is ticked.
  const [toolsOpen, setToolsOpen] = useState(start.tools.length > 0);
  // The always-on features that change a roll of theirs. Folded the same way.
  const [features, setFeatures] = useState<FeatureId[]>(start.features ?? []);
  const [featuresOpen, setFeaturesOpen] = useState((start.features ?? []).length > 0);
  // What a fight needs. In Light it is neither shown nor changed, and what a sheet already holds is kept as it is.
  // The sheet's own numbers, not as armour slows them: what is saved is what the boxes hold.
  const startVitals = ownVitals(start);
  const [kept, setKept] = useState<Vitals | undefined>(start.vitals);
  const [hpMax, setHpMax] = useState(String(startVitals.hpMax));
  const [ac, setAc] = useState(String(startVitals.ac));
  const [speed, setSpeed] = useState(String(startVitals.speed));
  // The feet of their wings, when they have any: left empty by nearly everybody (docs/rulebook.md R236).
  const [fly, setFly] = useState(startVitals.fly ? String(startVitals.fly.feet) : "");
  const [hovers, setHovers] = useState(startVitals.fly?.hover === true);
  const [swim, setSwim] = useState(startVitals.swim ? String(startVitals.swim) : "");
  const [night, setNight] = useState(startVitals.darkvision ? String(startVitals.darkvision.feet) : "");
  const [nightMagic, setNightMagic] = useState(startVitals.darkvision?.magic === true);
  const [initiative, setInitiative] = useState(String(startVitals.initiative));
  const [resist, setResist] = useState<DamageType[]>(startVitals.resist);
  const [immune, setImmune] = useState<DamageType[]>(startVitals.immune);
  const [vulnerable, setVulnerable] = useState<DamageType[]>(startVitals.vulnerable);
  // The conditions that never take hold of them: a stat block's Immunity, or ticked by hand.
  const [proof, setProof] = useState<string[]>(startVitals.proof ?? []);
  const [deathSaves, setDeathSaves] = useState(startVitals.deathSaves);
  // Hit Point Dice, spent in a Short Rest: how many, and of what size. None is 0.
  const [hitDice, setHitDice] = useState(String(startVitals.hitDice?.count ?? 0));
  const [hitDie, setHitDie] = useState(startVitals.hitDice?.die ?? 8);
  // Of somebody whose classes have dice of more than one size: how many of each.
  const [hitKinds, setHitKinds] = useState<{ count: number; die: number }[] | null>(startVitals.hitDice?.kinds ?? null);
  // What they are worth as an opponent, for the book's sums on how hard a fight is. A character has none.
  const [challenge, setChallenge] = useState<Challenge | null>(start.challenge ?? null);
  // How big they are, from their stat block: what a Goliath's blow or a push can move.
  const [size, setSize] = useState(start.size);
  const [demon, setDemon] = useState(start.demon === true);
  // What kind of creature they are, from their stat block or said here: what a spell for one kind only goes by.
  const [kind, setKind] = useState(start.kind);
  // What they attack with. Like the rest of what a fight needs, Light neither shows nor changes it.
  const [attacks, setAttacks] = useState<Attack[]>(start.attacks ?? []);
  // How many of them one Multiattack is, as a stat block says it.
  const [multiattack, setMultiattack] = useState(start.multiattack ?? "");
  // What else its Actions let it do: a breath, a web, a roar.
  const [acts, setActs] = useState(start.acts ?? []);
  // The armour they wear and whether they carry a Shield, once it is said.
  const [worn, setWorn] = useState<Worn | undefined>(start.worn);
  // Their spellcasting, the same way: kept as it is in a world played Light.
  const [casting, setCasting] = useState<Casting | null>(start.casting ?? null);
  // What the sheet was made from, and their Experience Points: what going up a level needs.
  const [mineKept, setCharacter] = useState<Character | null>(start.character ?? null);
  const worldFeats = useWorldFeats();
  // With every feat of the world, so that one chosen here is known before it is saved. The server keeps only its name.
  const character = useMemo<Character | null>(() => (mineKept && worldFeats.length > 0 ? { ...mineKept, ownFeats: worldFeats } : mineKept), [mineKept, worldFeats]);
  /** The sheet was filled anew from a class or a stat block here: every choice of it is a first one again. */
  const [remade, setRemade] = useState(false);
  const [experience, setExperience] = useState(String(start.experience ?? 0));
  // The loose numbers wait behind the class. They start open only on a sheet that has numbers and names no class.
  const [handOpen, setHandOpen] = useState(existing !== undefined && existing.character === undefined);
  /** The questions of the next level are open under the Experience box. */
  const [rising, setRising] = useState(false);
  // The book's classes, backgrounds and species, opened the first time something here needs them.
  const [bookOrigins, setBookOrigins] = useState<Origins | null>(null);
  const [originsError, setOriginsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the boxes were last filled from, and what it could not hand over exactly. */
  const [taken, setTaken] = useState<{ words: string; notes: string[] } | null>(null);
  /** Who "Fill it in quickly" filled the sheet with: the way from its open choices to the pages that ask them. */
  const [quick, setQuick] = useState<Draft | null>(null);
  /** Whether that was a stat block, taken further down: what is said of it stands where it was pressed. */
  const [byBlock, setByBlock] = useState(false);
  // What is chosen above and not in the boxes yet: a class, the steps' answers, what they are, a new level. Save
  // puts it on the sheet before it saves, so that pressing Save never loses it without a word.
  const [waiting, setWaiting] = useState<{ pages: Waiting | null; cls: Waiting | null; what: Waiting | null; level: Waiting | null }>({ pages: null, cls: null, what: null, level: null });
  const waitPages = useCallback((w: Waiting | null) => setWaiting((x) => ({ ...x, pages: w })), []);
  const waitClass = useCallback((w: Waiting | null) => setWaiting((x) => ({ ...x, cls: w })), []);
  const waitWhat = useCallback((w: Waiting | null) => setWaiting((x) => ({ ...x, what: w })), []);
  const waitLevel = useCallback((w: Waiting | null) => setWaiting((x) => ({ ...x, level: w })), []);
  /** The one Save acts on: a level, else who the pages make, else a class chosen to fill the sheet from, else what they were only said to be. */
  const pending = waiting.level ?? waiting.pages ?? waiting.cls ?? waiting.what;
  // The pages that make a character: whether they are open, and what they hold. Closing them keeps the answers, and so
  // does closing the sheet: someone begun and not saved is carried on where they were left.
  const [creating, setCreating] = useState<Creating>(() => begunOf<Creating>(person.id) ?? startCreating());
  const [making, setMaking] = useState(existing === undefined && (make === true || begunOf(person.id) !== undefined));
  /** A sheet with numbers and no class is filled anew by a class: Save asks once, and this is what it asked about. */
  const [agreed, setAgreed] = useState("");
  /** What waited is in the boxes now: the sheet is sent as soon as they hold it. */
  const [saveNext, setSaveNext] = useState(false);

  // The class comes first on a sheet, so the book's classes, backgrounds and species are asked for at once.
  useEffect(() => {
    if (bookOrigins) return;
    let gone = false;
    Promise.all([api.rulebookEntries("class"), api.rulebookEntries("background"), api.rulebookEntries("species")])
      .then(([classes, backgrounds, species]) => {
        if (gone) return;
        setBookOrigins({
          classes: classes.filter((e): e is ClassEntry => e.kind === "class"),
          backgrounds: backgrounds.filter((e): e is BackgroundEntry => e.kind === "background"),
          species: species.filter((e): e is SpeciesEntry => e.kind === "species"),
        });
        setOriginsError(null);
      })
      .catch((err: unknown) => {
        if (!gone) setOriginsError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [bookOrigins]);
  // The world's own backgrounds and species come after the book's, each species playing by the book's one it names.
  const origins = useMemo<Origins | null>(() => (bookOrigins ? { ...bookOrigins, backgrounds: backgroundsIn(bookOrigins.backgrounds, backgrounds), species: speciesIn(bookOrigins.species, own) } : null), [bookOrigins, backgrounds, own]);

  function fill({ sheet, notes, fightNotes }: SheetFromBook, from: { name: string; page: number } | null): void {
    // A stat block or a class says what a fight needs too. Without either, the numbers follow the new scores.
    const v = sheet.vitals ?? plainVitals(sheet);
    setKept(sheet.vitals);
    setHpMax(String(v.hpMax));
    setAc(String(v.ac));
    setSpeed(String(v.speed));
    setFly(v.fly ? String(v.fly.feet) : "");
    setHovers(v.fly?.hover === true);
    setSwim(v.swim ? String(v.swim) : "");
    setNight(v.darkvision ? String(v.darkvision.feet) : "");
    setNightMagic(v.darkvision?.magic === true);
    setInitiative(String(v.initiative));
    setResist(v.resist);
    setImmune(v.immune);
    setVulnerable(v.vulnerable);
    setProof(v.proof ?? []);
    setDeathSaves(v.deathSaves);
    setHitDice(String(v.hitDice?.count ?? 0));
    setHitDie(v.hitDice?.die ?? 8);
    setHitKinds(v.hitDice?.kinds ?? null);
    // A stat block brings its Challenge Rating. A class brings a level, and takes the rating away.
    setChallenge(sheet.challenge ?? null);
    setSize(sheet.size);
    // A stat block brings its kind. A class brings none, and leaves what is said here.
    if (sheet.kind || sheet.challenge) setKind(sheet.kind);
    setDemon(sheet.demon === true);
    // A stat block brings its attacks. A class brings none, and leaves the ones already here.
    if (sheet.attacks) {
      setAttacks(sheet.attacks);
      setMultiattack(sheet.multiattack ?? "");
    }
    if (sheet.attacks || sheet.acts) setActs(sheet.acts ?? []);
    // A class's starting equipment says what they wear. A stat block's Armor Class is its own, and says nothing of it.
    if (sheet.worn) setWorn(sheet.worn);
    else if (sheet.challenge) setWorn(undefined);
    // A stat block or a spellcasting class brings its spellcasting; the spells already chosen stay when a class brings none.
    if (sheet.casting) setCasting({ ...sheet.casting, spells: sheet.casting.spells.length > 0 ? sheet.casting.spells : (casting?.spells ?? []) });
    setScores(Object.fromEntries(ABILITIES.map((a) => [a, String(sheet.scores[a])])) as Record<Ability, string>);
    setProficiency(String(sheet.proficiency));
    setSkills(sheet.skills);
    setExpertise(sheet.expertise);
    setSaves(sheet.saves);
    setTools(sheet.tools);
    if (sheet.tools.length > 0) setToolsOpen(true);
    setFeatures(sheet.features ?? []);
    if ((sheet.features ?? []).length > 0) setFeaturesOpen(true);
    // A class says what the sheet was made from. A stat block is no character, and takes that away.
    setCharacter(sheet.character ?? null);
    // A stat block is numbers and no class: they are shown.
    if (!sheet.character) setHandOpen(true);
    setRising(false);
    if (from) setTaken({ words: `Filled from ${from.name}, page ${from.page} of the rule book.`, notes: full ? [...notes, ...(fightNotes ?? [])] : notes });
    setError(null);
  }

  /** Filled from a class or a stat block: someone made anew, and not the same one a level on. */
  function fillAnew(from: SheetFromBook, entry: { name: string; page: number }): void {
    setRemade(true);
    setQuick(null);
    setMaking(false);
    setCreating(startCreating());
    waitPages(null);
    setByBlock(false);
    fill(from, entry);
  }

  /** From a sheet filled in quickly to the pages, with its class, level, background and species answered there. */
  function makeChoices(): void {
    if (!quick) return;
    const at: Creating = { draft: quick, page: "race" };
    keepBegun(person.id, at);
    setCreating(at);
    setQuick(null);
    setCharacter(null);
    setTaken(null);
    setMaking(true);
  }

  /** What they are, only said: the weapons they had the mastery of stay theirs, and so does what they chose of the same species and of their feats. */
  function said(what: Character): void {
    const had = existing?.character?.cls === what.cls ? masteriesChosen(existing.character) : [];
    const born = existing?.character?.species === what.species ? existing.character.born : undefined;
    setCharacter(remade ? what : { ...what, ...(had.length > 0 ? { masteries: had } : {}), ...(born ? { born } : {}), ...(existing?.character?.feats ? { feats: existing.character.feats } : {}) });
  }

  /** One level more, worked out below, is put into the boxes. Nothing is saved until Save. */
  function leveled(up: Leveled): void {
    fill({ sheet: up.sheet, notes: [] }, { name: "", page: ADVANCEMENT_PAGE });
    setByBlock(false);
    setTaken({
      words: `Level ${up.level} reached, as page ${ADVANCEMENT_PAGE} of the rule book has it.`,
      notes: [...up.changes.slice(1), ...up.open.map((line) => `Still to choose: ${line}`), ...up.left],
    });
  }

  const numberOf = (text: string): number => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
  const signedOf = (text: string): number => (/^[+-]?\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
  /** The scores and Proficiency Bonus as the boxes hold them now, or null while one of them is no number in bounds. */
  const typedSheet = (): Pick<Sheet, "scores" | "proficiency"> | null => {
    const typed = Object.fromEntries(ABILITIES.map((a) => [a, numberOf(scores[a])])) as Record<Ability, number>;
    const bonus = numberOf(proficiency);
    const ok = ABILITIES.every((a) => typed[a] >= SCORE_MIN && typed[a] <= SCORE_MAX) && bonus >= PROFICIENCY_MIN && bonus <= PROFICIENCY_MAX;
    return ok ? { scores: typed, proficiency: bonus } : null;
  };

  /** The sheet as the boxes hold it now. A box that holds no number gives one that is no number. */
  function sheetNow(): Sheet {
    const sheet: Sheet = {
      scores: Object.fromEntries(ABILITIES.map((a) => [a, numberOf(scores[a])])) as Record<Ability, number>,
      proficiency: numberOf(proficiency),
      skills,
      // Expertise goes with a proficiency, so it leaves with one.
      expertise: expertise.filter((id) => skills.includes(id)),
      saves,
      tools,
    };
    if (full) {
      sheet.vitals = { hpMax: numberOf(hpMax), ac: numberOf(ac), speed: numberOf(speed), initiative: signedOf(initiative), resist, immune, vulnerable, deathSaves };
      if (fly.trim() !== "" && numberOf(fly) !== 0) sheet.vitals.fly = { feet: numberOf(fly), ...(hovers ? { hover: true } : {}) };
      if (swim.trim() !== "" && numberOf(swim) !== 0) sheet.vitals.swim = numberOf(swim);
      if (night.trim() !== "" && numberOf(night) !== 0) sheet.vitals.darkvision = { feet: numberOf(night), ...(nightMagic ? { magic: true } : {}) };
      if (proof.length > 0) sheet.vitals.proof = CONDITION_KEYS.filter((k) => proof.includes(k));
      const pool = hitKinds && pooledDice(hitKinds);
      if (pool) sheet.vitals.hitDice = pool;
      else if (!hitKinds && numberOf(hitDice) > 0) sheet.vitals.hitDice = { count: numberOf(hitDice), die: hitDie };
    } else if (kept) {
      sheet.vitals = kept;
    }
    if (attacks.length > 0) sheet.attacks = attacks;
    if (multiattack) sheet.multiattack = multiattack;
    if (acts.length > 0) sheet.acts = acts;
    if (worn) sheet.worn = worn;
    if (casting) sheet.casting = casting;
    if (features.length > 0) sheet.features = features;
    if (challenge) sheet.challenge = challenge;
    if (size) sheet.size = size;
    if (kind) sheet.kind = kind;
    if (kind === "Fiend" && demon) sheet.demon = true;
    if (character) sheet.character = character;
    if (numberOf(experience) > 0) sheet.experience = numberOf(experience);
    return sheet;
  }

  /** The sheet for going up a level: null while a box above holds something that is no number. */
  function sheetToRaise(): Sheet | null {
    if (!typedSheet()) return null;
    const sheet = sheetNow();
    const v = sheet.vitals;
    if (full && v && [v.hpMax, v.ac, v.speed, v.fly?.feet ?? 0, v.swim ?? 0, v.darkvision?.feet ?? 0, v.initiative, v.hitDice?.count ?? 0].some((x) => Number.isNaN(x))) return null;
    return sheet;
  }

  function save(e: FormEvent): void {
    e.preventDefault();
    if (experience.trim() !== "" && !(numberOf(experience) <= EXPERIENCE_MOST)) {
      setError(`Experience Points should be a whole number from 0 to ${EXPERIENCE_MOST.toLocaleString("en-US")}.`);
      return;
    }
    if (pending) {
      const stop = pending.problems[0];
      if (stop !== undefined) {
        setError(`Nothing is saved yet. ${upperFirst(pending.words)} cannot go onto the sheet as it stands. ${stop}`);
        return;
      }
      // Only a class that fills the sheet replaces numbers someone typed: that is asked about once.
      if ((pending === waiting.cls || pending === waiting.pages) && existing && !existing.character && agreed !== pending.words) {
        setAgreed(pending.words);
        setError(
          `Nothing is saved yet. You chose ${pending.words} above, and saving fills this sheet anew from the class: the numbers it has now are replaced. Press Save again to do that. To keep the numbers, ${pending === waiting.pages ? 'press "Start again"' : 'set Class back to "Choose a class"'}, or only say what they are in the boxes under it.`,
        );
        return;
      }
      pending.take();
      setSaveNext(true);
      return;
    }
    send();
  }

  /** Sends the sheet as the boxes hold it. */
  function send(): void {
    setBusy(true);
    const sheet = sheetNow();
    api
      .setSheet(worldId, person.id, sheet, remade)
      .then((saved) => {
        if (sheet.character) forgetBegun(person.id);
        onSaved(saved);
      })
      .catch((err: unknown) => {
        setError(messageOf(err));
        setBusy(false);
      });
  }

  // What waited was put into the boxes by Save: once they hold it, the sheet goes.
  useEffect(() => {
    if (!saveNext) return;
    setSaveNext(false);
    send();
    // Only the turn of saveNext matters: send reads the boxes as they are by then.
  }, [saveNext]);

  // What the level part shows: the level they have, how far the next is, and what the sheet was made from as the book has it.
  const xp = numberOf(experience) > 0 ? numberOf(experience) : 0;
  const level = character ? totalLevel(character) : !challenge && numberOf(hitDice) >= 1 ? Math.min(LEVEL_MAX, numberOf(hitDice)) : null;
  const progress = level === null ? null : progressOf(level, xp);
  const madeFrom = {
    cls: character ? (origins?.classes.find((c) => c.id === character.cls) ?? null) : null,
    background: character?.background ? (origins?.backgrounds.find((b) => b.id === character.background) ?? null) : null,
    species: character?.species ? (origins?.species.find((x) => x.id === character.species) ?? null) : null,
    lostSpecies: !!character?.species && !!origins && !origins.species.some((x) => x.id === character.species),
  };
  const raising = rising ? sheetToRaise() : null;
  // What was saved is held to the book, each class by itself, while it is the same character: the weapons and a caster's
  // spells mostly until a Long Rest or a new level.
  const savedAs = full && !remade && existing?.character && existing.character.cls === character?.cls ? existing.character : undefined;
  const heldOf = (cls: string): LevelHeld => {
    const before = partOf(savedAs, cls);
    if (!savedAs || !before) return {};
    const holds = isMulti(savedAs) ? (classHolds?.[keyOfClass(cls)] ?? {}) : { spells: hold, picks: pickHold, path: pathHold };
    return { ...holds, swap: swapRule(before, rested) };
  };
  /** The level in a class that is saved, for whether the boxes hold a higher one. */
  const rose = (cls: string): boolean => !!character && !!savedAs && (partOf(character, cls)?.level ?? 0) > (partOf(savedAs, cls)?.level ?? 0);
  // Each of their classes as somebody of it alone, with the book's words for it as they read for them.
  const classesHad = character ? partsOf(character).flatMap((part, i) => {
    const entry = origins?.classes.find((c) => c.id === part.cls);
    return entry ? [{ part, entry: i === 0 ? entry : asOther(entry) }] : [];
  }) : [];
  const many = isMulti(character);
  const casters = many
    ? classesHad.flatMap(({ part, entry }) => {
        const key = keyOfClass(part.cls) as ClassKey;
        const slots = slotsFor(key, part.level) ?? (part.own?.casting && part.level >= 3 ? { slots: thirdSlots(part.level), pact: null } : undefined);
        return slots ? [{ key, name: entry.name, top: Math.max(slots.pact?.level ?? 0, slots.slots.findLastIndex((n) => n > 0) + 1) }] : [];
      })
    : undefined;

  // And for what they chose of their species, whatever their class.
  const bornHeld = full && !remade && existing?.character && character ? bornKeeps(existing.character, character, rested) : undefined;

  function remove(): void {
    setBusy(true);
    api
      .clearSheet(worldId, person.id)
      .then(onSaved)
      .catch((err: unknown) => {
        setError(messageOf(err));
        setBusy(false);
      });
  }

  // What the sheet held as it was opened. Someone begun on the pages is kept when it closes, and is not lost by that.
  const asOpened = useRef<string | null>(null);
  const asNow = JSON.stringify(sheetNow());
  asOpened.current ??= asNow;
  const unsaved = asNow !== asOpened.current || waiting.level !== null || waiting.cls !== null || waiting.what !== null;

  // A companion's numbers are worked out from its holder's level and scores, so there is nothing of its own to write.
  if (existing?.companion) {
    return (
      <Modal
        title={`${person.name}'s sheet`}
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose}>Close</Button>
            <TakeAway title={`Take ${person.name}'s sheet away?`} sure={SHEET_GOES} disabled={busy} onTake={remove}>
              Take the sheet away
            </TakeAway>
          </>
        }
      >
        <div data-companion-sheet={person.name}>
          <p>Its numbers come from the subclass of whoever it belongs to, and grow with them. There is nothing to fill in here.</p>
          <p>{sheetWords(existing)}</p>
          {full && <p>{vitalsWords(vitalsOf(existing))}</p>}
          {full && attacksOf(existing).map((a) => <p key={a.name}>{attackWords(a)}</p>)}
        </div>
        {error && <Notice kind="error">{error}</Notice>}
      </Modal>
    );
  }

  // Said where it was pressed for, so that the page never has to move to it.
  const takenSaid = taken && (
    <div data-sheet-taken>
      <Notice kind="ok">
        {taken.words} Not saved yet.
        {taken.notes.map((n) => (
          <span key={n} style={{ display: "block" }}>
            {n}
          </span>
        ))}
      </Notice>
      {quick && character && (
        <Button small onClick={makeChoices} data-sheet-to-pages>
          Make these choices on the pages
        </Button>
      )}
    </div>
  );

  return (
    <Modal
      wide
      unsaved={unsaved}
      title={`${person.name}'s sheet`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="sheet-form" disabled={busy}>
            Save
          </Button>
          {existing && (
            <TakeAway title={`Take ${person.name}'s sheet away?`} sure={SHEET_GOES} disabled={busy} onTake={remove}>
              Take the sheet away
            </TakeAway>
          )}
        </>
      }
    >
      <form id="sheet-form" className="form" onSubmit={save} onInvalidCapture={() => setHandOpen(true)}>
        <div className="sheet-class sheet-level" data-sheet-level>
          <div className="sheet-class-head">
            <span className="field-label">Class and level</span>
            <span className="fine" data-sheet-level-words>
              {character ? classesWords(character) : level !== null ? `Level ${level} by their Hit Point Dice` : "No level kept"}
              {xp > 0 ? `, ${xp.toLocaleString("en-US")} Experience Points` : ""}
            </span>
          </div>
          {character ? (
            <>
              <p className="maker-sum" data-sheet-character>
                {many
                  ? `Began as ${madeFrom.cls ? startedFrom(madeFrom.cls, 1, madeFrom.background, madeFrom.species) : `a ${classWord(character.cls)}`}, and now has ${classesHad.map(({ part, entry }) => `${part.level} ${part.level === 1 ? "level" : "levels"} as ${/^[AEIOU]/.test(entry.name) ? "an" : "a"} ${entry.name}`).join(", ").replace(/, ([^,]*)$/, " and $1")}`
                  : `Made as ${madeFrom.cls ? startedFrom(madeFrom.cls, character.level, madeFrom.background, madeFrom.species) : `a level ${character.level} ${classWord(character.cls)}`}`}
                .{" "}
                {character.choices ? "The choices of the steps are kept with it." : "It was filled in without the steps, so no choices are kept with it."}
              </p>
              {partsOf(character).map((part) => (
                <ClassGives key={part.cls} character={part} name={classWord(part.cls)} numbers={typedSheet()} full={full} />
              ))}
              {madeFrom.species && (
                <BornOnSheet
                  key={madeFrom.species.id}
                  title={`What being ${/^[aeiou]/i.test(madeFrom.species.name) ? "an" : "a"} ${madeFrom.species.name} lets them choose`}
                  kin={speciesKey(madeFrom.species)}
                  background={character.background}
                  has={[...skills, ...tools]}
                  born={character.born}
                  taken={takenBeside(character, speciesKey(madeFrom.species), "species", partsOf(character).slice(1))}
                  keeps={bornHeld}
                  onChange={(born) => {
                    const { born: _was, ...rest } = character;
                    setCharacter(born ? { ...rest, born } : rest);
                  }}
                />
              )}
              {partsOf(character).flatMap((part, i) =>
                featsAsking(part, full).map((from) => (
                  <BornOnSheet
                    key={`${part.cls}/${from}/${from === "background" ? part.background : ""}`}
                    mark={i === 0 ? from : `${keyOfClass(part.cls)}-${from}`}
                    title={`${from.startsWith("lessons") ? `The feat of ${featTitle(part, from, undefined)}` : featTitle(part, from, madeFrom.background?.name)}${many && from.startsWith("level") ? ` as ${/^[aeiou]/.test(keyOfClass(part.cls)) ? "an" : "a"} ${classWord(part.cls)}` : ""}`}
                    kin={madeFrom.species ? speciesKey(madeFrom.species) : undefined}
                    background={character.background}
                    has={[...skills, ...tools]}
                    expert={expertise}
                    feat={{ from, character: part, beside: partsOf(character).filter((p) => p.cls !== part.cls) }}
                    born={featFrom(part, from)}
                    keeps={!remade && existing?.character && partOf(existing.character, part.cls) ? featKeeps(partOf(existing.character, part.cls)!, part, from) : undefined}
                    onChange={(born) => {
                      const { feats: _was, ...rest } = part;
                      const feats = featsWith(part.feats, from, born);
                      setCharacter(withPart(character, (feats ? { ...rest, feats } : rest) as Character));
                    }}
                  />
                )),
              )}
              {!rising &&
                classesHad.map(({ part, entry }) => {
                  const held = heldOf(part.cls);
                  return (
                    <Fragment key={part.cls}>
                      <SubclassOnSheet
                        subclasses={subclasses}
                        sheet={typedSheet() ? sheetNow() : null}
                        cls={entry}
                        classes={origins!.classes}
                        background={madeFrom.background}
                        species={madeFrom.species}
                        full={full}
                        held={held.path && { hold: held.path, phase: rose(part.cls) ? "rising" : "now" }}
                        onChange={(next) => fill({ sheet: next, notes: [] }, null)}
                        onPicks={setCharacter}
                      />
                      <ChoicesOnSheet
                        sheet={typedSheet() ? sheetNow() : null}
                        cls={entry}
                        classes={origins!.classes}
                        background={madeFrom.background}
                        species={madeFrom.species}
                        full={full}
                        hold={held.picks}
                        onChange={(next) => fill({ sheet: next, notes: [] }, null)}
                      />
                    </Fragment>
                  );
                })}
              {full &&
                classesHad.map(({ part, entry }) => (
                  <SheetMasteries
                    key={part.cls}
                    character={character}
                    cls={entry}
                    classes={classesHad.map((c) => c.entry)}
                    attacks={attacks}
                    rising={rising}
                    swap={heldOf(part.cls).swap}
                    onChange={(next) => {
                      setCharacter(next.character);
                      setAttacks(next.attacks);
                    }}
                  />
                ))}
            </>
          ) : (
            <>
              <FromClass
                full={full}
                origins={origins}
                error={originsError}
                begun={begunWords(creating)}
                onPages={() => setMaking(true)}
                onAnew={() => {
                  forgetBegun(person.id);
                  setCreating(startCreating());
                  waitPages(null);
                  setMaking(true);
                }}
                onTaken={(from, entry, draft) => {
                  fillAnew(from, entry);
                  setQuick(draft);
                }}
                onWaiting={waitClass}
              />
              {existing && (
                <>
                  <p className="muted" data-sheet-no-character>
                    This sheet has numbers and does not say which class they are, so the app cannot take it up a level by the rule book. Choosing a
                    class above fills the sheet anew. To keep its numbers, only say here what they are: saying it changes nothing else on the sheet.
                  </p>
                  {origins ? (
                    <WhatTheyAre origins={origins} level={level} onSaid={said} onWaiting={waitWhat} />
                  ) : (
                    !originsError && <p className="muted">Opening the rule book...</p>
                  )}
                </>
              )}
            </>
          )}
          {(character || existing) && (
            <Field
              label="Experience Points"
              hint={`${progress ? progressWords(progress) : "Kept here for when they have a level."} While you play, the Experience part under the line you write on adds them here.`}
            >
              <input inputMode="numeric" value={experience} onChange={(e) => setExperience(e.target.value)} autoComplete="off" data-sheet-experience />
            </Field>
          )}
          {character && progress && (
            <div className="row">
              {progress.next !== null && (
                <Button small disabled={!progress.ready || rising} onClick={() => setRising(true)} data-level-open>
                  Go up to level {totalLevel(character) + 1}
                </Button>
              )}
              <Button
                small
                look="quiet"
                onClick={() => {
                  setCharacter(null);
                  setRising(false);
                }}
                data-sheet-forget
              >
                Choose the class again
              </Button>
              {progress.next !== null && !progress.ready && (
                <span className="fine">
                  A table that goes up by milestones instead can type {progress.next.toLocaleString("en-US")} into the box.
                </span>
              )}
            </div>
          )}
          {character && rising && originsError && <Notice>{originsError}</Notice>}
          {character && rising && origins && !madeFrom.cls && <Notice>The rule book has no class this sheet names.</Notice>}
          {character && rising && origins && madeFrom.cls && !raising && <Notice>A box on this sheet holds something that is no number. Mend it, then go up.</Notice>}
          {character && rising && origins && madeFrom.cls && raising && (
            <>
              {madeFrom.lostSpecies && (
                <p className="muted">The species this sheet was made as is no longer among this world's own. The level is worked out without it.</p>
              )}
              <LevelUp mine={raising} cls={madeFrom.cls} classes={origins.classes} background={madeFrom.background} species={madeFrom.species} full={full} subclasses={subclasses} held={heldOf} onLeveled={leveled} onClose={() => setRising(false)} onWaiting={waitLevel} />
            </>
          )}
        </div>
        {!byBlock && takenSaid}
        <details className="sheet-tools sheet-by-hand" open={handOpen} onToggle={(e) => setHandOpen(e.currentTarget.open)} data-sheet-by-hand>
          <summary>
            <span className="field-label">Change the numbers by hand</span>
            <span className="fine">
              {character ? "Everything the class filled in, to change where your table differs" : "For someone with no class: a stat block from the rule book, or your own numbers"}
            </span>
          </summary>
        <FromBook
          onTaken={(from, entry) => {
            fillAnew(from, entry);
            setByBlock(true);
          }}
        />
        {byBlock && takenSaid}
        <p className="muted">
          A score runs from {SCORE_MIN} to {SCORE_MAX}. In the book's words: 2 to 9 is a weak capability, 10 and 11 are the human average, 12 to 19 is
          a strong capability, 20 is the highest an adventurer's score goes, and anything above is extraordinary. The number in brackets is what the
          score adds to a roll.
        </p>
        <div className="sheet-scores" role="group" aria-label="Ability scores">
          {ABILITIES.map((a) => {
            const n = numberOf(scores[a]);
            return (
              <Field key={a} label={ABILITY_NAME[a]} hint={Number.isNaN(n) ? " " : `(${signed(abilityModifier(n))})`}>
                <input
                  type="number"
                  value={scores[a]}
                  onChange={(e) => setScores({ ...scores, [a]: e.target.value })}
                  min={SCORE_MIN}
                  max={SCORE_MAX}
                  step={1}
                  required
                />
              </Field>
            );
          })}
        </div>
        <Field
          label="Proficiency Bonus"
          hint={`Added to a roll they are proficient in. The book runs it from ${signed(PROFICIENCY_MIN)}, where everyone starts, to ${signed(PROFICIENCY_MAX)}, for the most dangerous creatures there are.`}
        >
          <input type="number" value={proficiency} onChange={(e) => setProficiency(e.target.value)} min={PROFICIENCY_MIN} max={PROFICIENCY_MAX} step={1} required />
        </Field>
        <div className="field" role="group" aria-label="Skills they are proficient in">
          <span className="field-label">Skills they are proficient in</span>
          <div className="sheet-picks">
            {SKILLS.map((s) => (
              <label key={s.id} className="pick">
                <input
                  type="checkbox"
                  checked={skills.includes(s.id)}
                  onChange={(e) => setSkills(e.target.checked ? [...skills, s.id] : skills.filter((x) => x !== s.id))}
                />
                <span className="pick-name">
                  {s.name} <span className="fine">{ABILITY_NAME[s.ability]}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="field" role="group" aria-label="Skills they have Expertise in">
          <span className="field-label">Skills they have Expertise in</span>
          <span className="field-hint">
            In a skill they are proficient in, Expertise counts the Proficiency Bonus twice. The book gives it to few: a Rogue, a Bard, and creatures
            such as a Spy.
          </span>
          {skills.length === 0 ? (
            <p className="muted">Tick a skill above first. Expertise is only ever in a skill they are proficient in.</p>
          ) : (
            <div className="sheet-picks">
              {SKILLS.filter((s) => skills.includes(s.id)).map((s) => (
                <label key={s.id} className="pick">
                  <input
                    type="checkbox"
                    checked={expertise.includes(s.id)}
                    onChange={(e) => setExpertise(e.target.checked ? [...expertise, s.id] : expertise.filter((x) => x !== s.id))}
                  />
                  <span className="pick-name">{s.name}</span>
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="field" role="group" aria-label="Saving throws they are proficient in">
          <span className="field-label">Saving throws they are proficient in</span>
          <div className="sheet-picks">
            {ABILITIES.map((a) => (
              <label key={a} className="pick">
                <input type="checkbox" checked={saves.includes(a)} onChange={(e) => setSaves(e.target.checked ? [...saves, a] : saves.filter((x) => x !== a))} />
                <span className="pick-name">{ABILITY_NAME[a]}</span>
              </label>
            ))}
          </div>
        </div>
        <details className="field sheet-tools" open={toolsOpen} onToggle={(e) => setToolsOpen(e.currentTarget.open)} data-sheet-tools>
          <summary>
            <span className="field-label">Tools they are proficient with</span>
            <span className="fine" data-sheet-tools-ticked>
              {tools.length === 0
                ? "None"
                : TOOLS.filter((t) => tools.includes(t.id))
                    .map((t) => t.name)
                    .join(", ")}
            </span>
          </summary>
          <span className="field-hint">
            Someone proficient with a tool adds their Proficiency Bonus to a check made with it. If they are also proficient in the skill used with
            it, they roll with Advantage as well.
          </span>
          {TOOL_GROUPS.map((g) => (
            <div key={g.id} className="sheet-tool-group" role="group" aria-label={g.name}>
              <span className="fine">{g.name}</span>
              <div className="sheet-picks">
                {TOOLS.filter((t) => t.group === g.id).map((t) => (
                  <label key={t.id} className="pick">
                    <input
                      type="checkbox"
                      checked={tools.includes(t.id)}
                      onChange={(e) => setTools(e.target.checked ? [...tools, t.id] : tools.filter((x) => x !== t.id))}
                    />
                    <span className="pick-name">{t.name}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </details>
        <details className="field sheet-tools sheet-features" open={featuresOpen} onToggle={(e) => setFeaturesOpen(e.currentTarget.open)} data-sheet-features>
          <summary>
            <span className="field-label">Features that change a roll</span>
            <span className="fine" data-sheet-features-ticked>
              {features.length === 0
                ? "None"
                : FEATURE_LIST.filter((f) => features.includes(f.id as FeatureId))
                    .map((f) => f.name)
                    .join(", ")}
            </span>
          </summary>
          <span className="field-hint">
            Always on, each as the rule book has it, and the app applies them by itself. A sheet started from a class or a stat block ticks its own;
            a subclass's are ticked here.
          </span>
          <div className="sheet-features-list" role="group" aria-label="Features that change a roll">
            {FEATURE_LIST.filter((f) => full || !f.full || features.includes(f.id as FeatureId)).map((f) => (
              <label key={f.id} className="pick sheet-feature" data-feature={f.id}>
                <input
                  type="checkbox"
                  checked={features.includes(f.id as FeatureId)}
                  onChange={(e) => setFeatures(e.target.checked ? [...features, f.id as FeatureId] : features.filter((x) => x !== f.id))}
                />
                <span>
                  <span className="pick-name">{f.name}</span>
                  <small className="fine">
                    {f.from}. {f.does}
                  </small>
                </span>
              </label>
            ))}
          </div>
        </details>
        {full && (
          <div className="sheet-fight" role="group" aria-label="In a fight" data-sheet-fight>
            <span className="field-label">In a fight</span>
            <span className="field-hint">
              Hit Points are what they have when uninjured. The book's ordinary person has 4; a guard has 11, a level 1 Fighter about 12. Armor Class is
              what an attack roll must reach to hit them: 10 plus their Dexterity modifier with no armour.
            </span>
            <div className="sheet-scores">
              <Field label="Hit Points">
                <input type="number" value={hpMax} onChange={(e) => setHpMax(e.target.value)} min={HP_LOW} max={HP_HIGH} step={1} required />
              </Field>
              <Field label="Armor Class">
                <input type="number" value={ac} onChange={(e) => setAc(e.target.value)} min={AC_LOW} max={AC_HIGH} step={1} required />
              </Field>
              <Field label="Speed, in feet">
                <input type="number" value={speed} onChange={(e) => setSpeed(e.target.value)} min={0} max={SPEED_HIGH} step={5} required />
              </Field>
              <Field label="Fly Speed, in feet">
                <input type="number" value={fly} onChange={(e) => setFly(e.target.value)} min={0} max={SPEED_HIGH} step={5} placeholder="none" data-sheet-fly />
              </Field>
              <Field label="Swim Speed, in feet">
                <input type="number" value={swim} onChange={(e) => setSwim(e.target.value)} min={0} max={SPEED_HIGH} step={5} placeholder="none" data-sheet-swim />
              </Field>
              <Field label="Darkvision, in feet">
                <input type="number" value={night} onChange={(e) => setNight(e.target.value)} min={0} max={DARKVISION_HIGH} step={10} placeholder="their species'" data-sheet-darkvision />
              </Field>
              <Field label="Initiative bonus">
                <input type="number" value={initiative} onChange={(e) => setInitiative(e.target.value)} min={INITIATIVE_LOW} max={INITIATIVE_HIGH} step={1} required />
              </Field>
            </div>
            {numberOf(fly) > 0 && (
              <label className="check">
                <input type="checkbox" checked={hovers} onChange={(e) => setHovers(e.target.checked)} data-sheet-hover />
                <span>They can hover: in the air they stay up when they are knocked Prone or cannot act.</span>
              </label>
            )}
            {numberOf(night) > 0 && (
              <label className="check">
                <input type="checkbox" checked={nightMagic} onChange={(e) => setNightMagic(e.target.checked)} data-sheet-darkvision-magic />
                <span>It goes through magical Darkness as well, as a devil's does.</span>
              </label>
            )}
            <div className="sheet-scores sheet-hit-dice" data-sheet-hit-dice>
              {hitKinds ? (
                hitKinds.map((k) => (
                  <Field key={k.die} label={`Hit Point Dice, d${k.die}`} hint="One for each level in a class that has them. Spent in a Short Rest.">
                    <NumberInput value={k.count} min={0} max={HIT_DICE_MOST} onChange={(count) => setHitKinds(hitKinds.map((x) => (x.die === k.die ? { ...x, count } : x)))} data-sheet-hit-die={k.die} />
                  </Field>
                ))
              ) : (
                <>
                  <Field label="Hit Point Dice" hint="Spent in a Short Rest to regain Hit Points. A character has one for each level; 0 is none.">
                    <input type="number" value={hitDice} onChange={(e) => setHitDice(e.target.value)} min={0} max={HIT_DICE_MOST} step={1} />
                  </Field>
                  <Field label="Size of the die">
                    <select value={hitDie} onChange={(e) => setHitDie(Number(e.target.value))}>
                      {HIT_DIE_SIZES.map((size) => (
                        <option key={size} value={size}>
                          d{size}
                        </option>
                      ))}
                    </select>
                  </Field>
                </>
              )}
            </div>
            <div className="sheet-scores sheet-challenge" data-sheet-challenge>
              <Field
                label="Challenge Rating"
                hint="For an opponent: what the rule book counts them as when it says how hard a fight is. A character has a level, from their Hit Point Dice, and no Challenge Rating."
              >
                <select
                  value={challenge?.rating ?? ""}
                  onChange={(e) => setChallenge(e.target.value ? { rating: e.target.value, xp: XP_BY_RATING[e.target.value] ?? 0 } : null)}
                >
                  <option value="">None</option>
                  {CHALLENGE_RATINGS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </Field>
              {challenge && (
                <Field label="XP they are worth">
                  <NumberInput value={challenge.xp} min={0} max={XP_MOST} onChange={(xp) => setChallenge({ rating: challenge.rating, xp })} />
                </Field>
              )}
              <div className="sheet-kind">
                <Field label={KIND_FIELD} hint={KIND_HINT}>
                  <select value={kind ?? ""} onChange={(e) => setKind(readKind(e.target.value))} data-sheet-kind>
                    <option value="">Not said</option>
                    {CREATURE_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>
            <FromArmor
              who={{ scores: { str: numberOf(scores.str), dex: numberOf(scores.dex), con: numberOf(scores.con), wis: numberOf(scores.wis), cha: numberOf(scores.cha) }, character }}
              opts={{
                defense: !!character && partsOf(character).some((p) => p.choices?.picks.style?.includes("defense")),
                draconic: !!character && partsOf(character).some((p) => p.choices?.subclass === true && p.level >= 3 && (!many || keyOfClass(p.cls) === "sorcerer")),
              }}
              worn={worn}
              onUse={(n, w) => {
                setAc(String(n));
                setWorn(w);
              }}
              onForget={() => setWorn(undefined)}
            />
            <SheetAttacks attacks={attacks} onChange={setAttacks} sheet={typedSheet()} />
            {multiattack && (
              <p className="fine" data-sheet-multiattack>
                Multiattack: {multiattack}
              </p>
            )}
            {acts.map((a) => (
              <p key={a.name} className="fine" data-sheet-act={a.name}>
                {a.name}: {a.text}
              </p>
            ))}
            <SheetCasting
              casting={casting}
              cls={madeFrom.cls?.name}
              theirs={casters}
              hold={many ? undefined : character ? heldOf(character.cls).spells : undefined}
              // A level put on and not saved yet: what the new level lets change counts on the sheet's own list too.
              up={!!character && rose(character.cls)}
              also={many ? classesHad.flatMap(({ part, entry }) => ((h) => (h ? [{ name: entry.name, hold: h, up: rose(part.cls) }] : []))(heldOf(part.cls).spells)) : []}
              onChange={setCasting}
            />
            <details className="sheet-damage" data-sheet-damage>
              <summary>
                <span className="field-label">Damage and conditions they shrug off, or damage that hurts them more</span>
                <span className="fine">
                  {[
                    resist.length > 0 ? `Resists ${resist.join(", ")}` : "",
                    immune.length > 0 ? `Immune to ${immune.join(", ")}` : "",
                    vulnerable.length > 0 ? `Vulnerable to ${vulnerable.join(", ")}` : "",
                    proof.length > 0 ? proofWords(CONDITION_KEYS.filter((k) => proof.includes(k))) : "",
                  ]
                    .filter(Boolean)
                    .join(". ") || "None"}
                </span>
              </summary>
              <span className="field-hint">
                Damage of a type they resist is halved, of a type they are immune to is not taken at all, and of a type they are vulnerable to is doubled.
              </span>
              {(
                [
                  ["Resists", resist, setResist],
                  ["Immune to", immune, setImmune],
                  ["Vulnerable to", vulnerable, setVulnerable],
                ] as const
              ).map(([name, list, set]) => (
                <div key={name} className="sheet-tool-group" role="group" aria-label={name}>
                  <span className="fine">{name}</span>
                  <div className="sheet-picks">
                    {DAMAGE_TYPES.map((t) => (
                      <label key={t} className="pick">
                        <input type="checkbox" checked={list.includes(t)} onChange={(e) => set(e.target.checked ? [...list, t] : list.filter((x) => x !== t))} />
                        <span className="pick-name">{t}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <div className="sheet-tool-group" role="group" aria-label="Conditions that never take hold" data-sheet-proof>
                <span className="fine">Conditions that never take hold</span>
                <span className="field-hint" style={{ display: "block" }}>
                  A condition ticked here does not affect them in any way: a spell, a blow or a grip that would leave it on them leaves nothing, and
                  the line says why. A stat block from the rule book brings its own.
                </span>
                <div className="sheet-picks">
                  {CONDITION_KEYS.map((k) => (
                    <label key={k} className="pick">
                      <input type="checkbox" checked={proof.includes(k)} onChange={(e) => setProof(e.target.checked ? [...proof, k] : proof.filter((x) => x !== k))} />
                      <span className="pick-name">{conditionName(k)}</span>
                    </label>
                  ))}
                </div>
              </div>
            </details>
            <label className="check">
              <input type="checkbox" checked={deathSaves} onChange={(e) => setDeathSaves(e.target.checked)} data-death-saves />
              <span>
                At 0 Hit Points they fall unconscious and make Death Saving Throws
                <span className="field-hint" style={{ display: "block" }}>
                  The book has a monster die the moment it reaches 0, and lets a villain or a companion be treated like a character instead. Your own
                  character always falls unconscious first, whatever this says.
                </span>
              </span>
            </label>
          </div>
        )}
        </details>
        {pending && pending.problems.length === 0 && (
          <p className="fine" data-sheet-waiting>
            {pending.does}
          </p>
        )}
        {error && (
          <div className="sheet-error" data-sheet-error>
            <Notice>{error}</Notice>
          </div>
        )}
      </form>
      {/* Beside the form and not in it: a key pressed on a page never sends the sheet. */}
      {making && !character && origins && (
        <CreateCharacter
          name={person.name}
          classes={origins.classes}
          backgrounds={origins.backgrounds}
          species={origins.species}
          ownSpecies={own}
          subclasses={subclasses}
          full={full}
          replaces={existing !== undefined}
          at={creating}
          onAt={(at) => {
            keepBegun(person.id, at);
            setCreating(at);
          }}
          onTaken={(from, entry, keep) => {
            fillAnew(from, entry);
            if (keep) setSaveNext(true);
          }}
          onClose={() => setMaking(false)}
          onWaiting={waitPages}
        />
      )}
    </Modal>
  );
}

/**
 * What their class gives them at their level, feature by feature, with how
 * the app plays each: on the sheet, in a roll, counted while playing, or left
 * to the table.
 */
function ClassGives({ character, name, numbers, full }: { character: Character; name: string; numbers: Pick<Sheet, "scores" | "proficiency"> | null; full: boolean }) {
  const sub = character.choices?.subclass === true;
  const notes = featuresAt(character.cls, character.level, sub, character.own, featFeatures(character));
  if (notes.length === 0) return null;
  const state = numbers ? classStateOf({ character, ...numbers }) : null;
  // A count that only grows with each use (Relentless Rage's DC, Overchannel's cost) is the app's to keep, and is not listed.
  const counted = state ? resourcesOf(state).filter((r) => !r.tally) : [];
  return (
    <details className="sheet-gives" open data-sheet-gives>
      <summary>
        <span className="field-label">
          What a level {character.level} {name} has
        </span>
        <span className="fine">
          {notes.length} {notes.length === 1 ? "feature" : "features"}
        </span>
      </summary>
      <ul>
        {notes.map((f) => (
          <li key={`${f.level}-${f.name}`} data-gives={f.name}>
            <b>{f.name}</b>{" "}
            <span className="fine">
              Level {f.level}. {f.ways.map((w) => WAY_WORDS[w]).join(", ")}.
            </span>
            <span className="gives-does">{f.does}</span>
          </li>
        ))}
      </ul>
      {counted.length > 0 && (
        <p className="fine" data-sheet-counted>
          {full ? "Counted while you play, under Features: " : "Counted while you play in a world played the Full way: "}
          {counted.map((r) => `${r.name}, ${countWords(r, r.max)} (${BACK_WORDS[r.back].replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())})`).join("; ")}.
        </p>
      )}
    </details>
  );
}

/**
 * What they wear, and the Armor Class it comes to (src/shared/rulebook-armor.ts). The button fills the Armor Class box
 * and keeps the armour and the Shield on the sheet, from which the app works out by itself what they cost.
 */
function FromArmor({
  who,
  opts,
  worn,
  onUse,
  onForget,
}: {
  who: Wearer;
  opts: { defense: boolean; draconic: boolean };
  worn: Worn | undefined;
  onUse: (ac: number, worn: Worn) => void;
  onForget: () => void;
}) {
  const [armor, setArmor] = useState(worn?.armor ?? "");
  const [shield, setShield] = useState(worn?.shield ?? false);
  useEffect(() => {
    setArmor(worn?.armor ?? "");
    setShield(worn?.shield ?? false);
  }, [worn]);
  const picked: Worn = { armor, shield };
  const known = Object.values(who.scores).every((n) => !Number.isNaN(n));
  const result = known ? armorClassOf(who, picked, opts) : null;
  const follows = known ? [...(result?.why ?? []), ...costWords({ ...who, worn: picked })] : [];

  return (
    <details className="sheet-from-armor" data-sheet-from-armor>
      <summary>
        <span className="field-label" data-sheet-worn>
          {worn ? `They wear ${wornWords(worn)}` : "Work Armor Class out from what they wear"}
        </span>
      </summary>
      <div className="form-two">
        <Field label="Armour">
          <select value={armor} onChange={(e) => setArmor(e.target.value)}>
            <option value="">No armour</option>
            {ARMOR.map((a) => (
              <option key={a.name} value={a.name}>
                {a.name} ({columnWords(a)})
              </option>
            ))}
          </select>
        </Field>
        <div className="field">
          <label className="check">
            <input type="checkbox" checked={shield} onChange={(e) => setShield(e.target.checked)} />
            <span>A Shield (+{SHIELD_BONUS})</span>
          </label>
          <div>
            <Button small disabled={!result} onClick={() => result && onUse(result.ac, picked)} data-use-armor>
              {result ? `Use Armor Class ${result.ac}` : "Fill in the scores first"}
            </Button>
          </div>
        </div>
      </div>
      {follows.length > 0 && (
        <ul className="fine" data-armor-follows>
          {follows.map((words) => (
            <li key={words}>{words}</li>
          ))}
        </ul>
      )}
      <p className="fine">The button also keeps on the sheet what they wear. The app then counts by itself what it costs them: Stealth, Speed, and what wearing it without training does.</p>
      {worn && (
        <div>
          <Button small look="quiet" onClick={onForget} data-forget-armor>
            Do not keep what they wear
          </Button>
        </div>
      )}
    </details>
  );
}
