// A world's "Rule book" page: whether this world is played by the rule book,
// and the sheet of everyone in it. A world starts with the switch off, and
// with it off nothing here reaches a story.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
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
  type RulebookWorldView,
  type Sheet,
  type SkillId,
  type ToolId,
} from "../../shared/rulebook-play.ts";
import type { Ability, ArmorEntry, BackgroundEntry, ClassEntry, RuleHit, SpeciesEntry } from "../../shared/rulebook.ts";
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
  armorClassWith,
  plainVitals,
  vitalsOf,
  vitalsWords,
  type DamageType,
  type Vitals,
} from "../../shared/rulebook-full.ts";
import { attacksOf, type Attack } from "../../shared/rulebook-attack.ts";
import { LEVEL_MAX, LEVEL_MIN, sheetFromClass, startedFrom } from "../../shared/rulebook-character.ts";
import { sheetFromStatBlock, type SheetFromBook } from "../../shared/rulebook-sheet.ts";
import { CHALLENGE_RATINGS, XP_BY_RATING, XP_MOST, type Challenge } from "../../shared/rulebook-encounter.ts";
import { FEATURES, featureOf, featureWords, type Feature, type FeatureId } from "../../shared/rulebook-features.ts";
import type { Person, WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";
import { SheetAttacks } from "./Attack.tsx";
import { SheetCasting } from "./Cast.tsx";
import { slotWords, type Casting } from "../../shared/rulebook-spells.ts";
import { sheetWords } from "./Check.tsx";
import { Maker } from "./Maker.tsx";
import { Credit } from "./RulebookPage.tsx";

/** Every feature the app knows, as one plain list. */
const FEATURE_LIST: readonly Feature[] = FEATURES;

/** "Features: Danger Sense, Luck." for a list of sheets. A world played the Light way names only the ones that change a check or a saving throw. */
function featuresShown(features: readonly FeatureId[] | undefined, full: boolean): string {
  return featureWords((features ?? []).filter((id) => full || !featureOf(id)?.full));
}

export function WorldRulebook({ world }: { world: WorldDetail }) {
  const [view, setView] = useState<RulebookWorldView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Person | null>(null);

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
          <Field label="How this world is played">
            <select
              value={view.setting.mode}
              disabled={busy}
              onChange={(e) =>
                change(() => api.setWorldRulebook(world.id, { mode: e.target.value === "light" ? "light" : e.target.value === "full" ? "full" : "off" }))
              }
            >
              <option value="off">Without the rule book</option>
              <option value="light">By the rule book: Light</option>
              <option value="full">By the rule book: Full</option>
            </select>
          </Field>
          {on && (
            <>
              {!full && (
                <p className="muted">
                  Light is ability scores, proficiencies, checks and saving throws against the book's difficulties, Advantage and Disadvantage, and
                  the book's fifteen conditions. It keeps no Hit Points and runs no fights: those belong to Full.
                </p>
              )}
              {full && (
                <p className="muted" data-full-words>
                  Full is everything Light is, and Hit Points as well: each sheet says how many someone has, their Armor Class and what damage they
                  shrug off, and the app keeps count through a story, with falling at 0, Death Saving Throws and dying as the book has them. The
                  narrator is told who is hurt, down or dead, never a number.
                </p>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  checked={view.setting.narratorAsks}
                  disabled={busy}
                  onChange={(e) => change(() => api.setWorldRulebook(world.id, { narratorAsks: e.target.checked }))}
                />
                <span>
                  The narrator may ask for a roll
                  <span className="field-hint" style={{ display: "block" }}>
                    When something uncertain is attempted, the narrator stops there and asks. You roll, or say not now. With this off, a roll is made
                    only when you make one, from Check under the line you write on.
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
            </>
          )}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h3>Sheets</h3>
        </div>
        {!on && <p className="muted">Sheets are used only while this world is played by the rule book. They can be written beforehand.</p>}
        {world.people.length === 0 ? (
          <div className="empty">
            <p>Nobody lives here yet. Add people on the People page first.</p>
          </div>
        ) : (
          <div className="card-list">
            {world.people.map((p) => {
              const sheet = view.sheets[p.id];
              return (
                <button key={p.id} type="button" className="list-row" data-sheet-of={p.name} onClick={() => setEditing(p)}>
                  <div className="list-row-main">
                    <div className="list-row-title">{p.name}</div>
                    <div className="list-row-sub">{sheet ? sheetWords(sheet) : "No sheet. They roll as someone average at everything, trained in nothing."}</div>
                    {full && (
                      <div className="list-row-sub" data-vitals-of={p.name}>
                        {vitalsWords(vitalsOf(sheet ?? plainSheet()))}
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
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section className="section">
        <p className="muted">
          The rules themselves can be read and searched on <a href={href.rulebook()}>the Rule book page</a>.
        </p>
        <Credit />
      </section>

      {editing && (
        <SheetForm
          worldId={world.id}
          person={editing}
          existing={view.sheets[editing.id]}
          full={full}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setView(next);
            setEditing(null);
          }}
        />
      )}
    </>
  );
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

  useEffect(() => {
    const wanted = q.trim();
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

  function take(hit: RuleHit): void {
    setTaking(true);
    api
      .rulebookEntry(hit.id)
      .then((view) => {
        if (view.entry.kind !== "creature") throw new Error("That is not one of the book's stat blocks.");
        onTaken(sheetFromStatBlock(view.entry, view.statBlock), { name: view.entry.name, page: view.entry.page });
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
    </div>
  );
}

/** The book's classes, backgrounds and species, asked for once the first time someone opens the list. */
interface Origins {
  classes: ClassEntry[];
  backgrounds: BackgroundEntry[];
  species: SpeciesEntry[];
}

/**
 * Starts a sheet the way the book makes a character: a class, a level, and if
 * wanted a background and a species. What those give for certain fills the
 * boxes; what the book leaves to choose comes back as a line each, and the
 * boxes stay open for it. Nothing is saved here.
 */
function FromClass({ full, onTaken }: { full: boolean; onTaken: (taken: SheetFromBook, from: { name: string; page: number }) => void }) {
  const [open, setOpen] = useState(false);
  const [origins, setOrigins] = useState<Origins | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [classId, setClassId] = useState("");
  const [level, setLevel] = useState("1");
  const [backgroundId, setBackgroundId] = useState("");
  const [speciesId, setSpeciesId] = useState("");
  // The steps that make the book's choices one by one, under the four boxes.
  const [making, setMaking] = useState(false);

  useEffect(() => {
    if (!open || origins) return;
    let gone = false;
    Promise.all([api.rulebookEntries("class"), api.rulebookEntries("background"), api.rulebookEntries("species")])
      .then(([classes, backgrounds, species]) => {
        if (gone) return;
        setOrigins({
          classes: classes.filter((e): e is ClassEntry => e.kind === "class"),
          backgrounds: backgrounds.filter((e): e is BackgroundEntry => e.kind === "background"),
          species: species.filter((e): e is SpeciesEntry => e.kind === "species"),
        });
        setError(null);
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [open, origins]);

  const cls = origins?.classes.find((c) => c.id === classId);
  const lvl = /^\d+$/.test(level.trim()) ? Number(level.trim()) : Number.NaN;
  const levelOk = Number.isInteger(lvl) && lvl >= LEVEL_MIN && lvl <= LEVEL_MAX;

  function start(): void {
    if (!cls || !levelOk) return;
    const background = origins?.backgrounds.find((b) => b.id === backgroundId) ?? null;
    const species = origins?.species.find((x) => x.id === speciesId) ?? null;
    const { sheet, left } = sheetFromClass(cls, lvl, background, species, { full });
    onTaken({ sheet, notes: left }, { name: startedFrom(cls, lvl, background, species), page: cls.page });
  }

  return (
    <details className="field sheet-from-class" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-sheet-from-class>
      <summary>
        <span className="field-label">Or start from a class, the way the rule book makes a character</span>
      </summary>
      <span className="field-hint">
        Pick a class and a level and, if you like, a background and a species. The boxes below get the saving throws, skills, tools, Proficiency Bonus
        and suggested scores the book gives them, and a line for each choice the book leaves to you. Or make those choices here, step by step, and
        see what they come to. Nothing is saved until you press Save.
      </span>
      {error && <Notice>{error}</Notice>}
      {!origins && !error && <p className="muted">Opening the rule book...</p>}
      {origins && (
        <>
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
              <select value={speciesId} onChange={(e) => setSpeciesId(e.target.value)}>
                <option value="">No species</option>
                {origins.species.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="row">
            <Button small disabled={!cls || !levelOk} onClick={start}>
              Fill the sheet
            </Button>
            <Button small disabled={!cls || !levelOk} onClick={() => setMaking(true)} data-maker-open-steps>
              Make the choices step by step
            </Button>
          </div>
          {making && cls && levelOk && (
            <Maker
              cls={cls}
              level={lvl}
              background={origins.backgrounds.find((b) => b.id === backgroundId) ?? null}
              species={origins.species.find((x) => x.id === speciesId) ?? null}
              full={full}
              onTaken={onTaken}
              onClose={() => setMaking(false)}
            />
          )}
        </>
      )}
    </details>
  );
}

/** One person's sheet: six scores, a Proficiency Bonus, and what they are proficient in. */
function SheetForm({
  worldId,
  person,
  existing,
  full,
  onSaved,
  onClose,
}: {
  worldId: string;
  person: Person;
  existing: Sheet | undefined;
  /** The world is played the Full way: the sheet also says what a fight needs. */
  full: boolean;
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
  const startVitals = vitalsOf(start);
  const [kept, setKept] = useState<Vitals | undefined>(start.vitals);
  const [hpMax, setHpMax] = useState(String(startVitals.hpMax));
  const [ac, setAc] = useState(String(startVitals.ac));
  const [speed, setSpeed] = useState(String(startVitals.speed));
  const [initiative, setInitiative] = useState(String(startVitals.initiative));
  const [resist, setResist] = useState<DamageType[]>(startVitals.resist);
  const [immune, setImmune] = useState<DamageType[]>(startVitals.immune);
  const [vulnerable, setVulnerable] = useState<DamageType[]>(startVitals.vulnerable);
  const [deathSaves, setDeathSaves] = useState(startVitals.deathSaves);
  // Hit Point Dice, spent in a Short Rest: how many, and of what size. None is 0.
  const [hitDice, setHitDice] = useState(String(startVitals.hitDice?.count ?? 0));
  const [hitDie, setHitDie] = useState(startVitals.hitDice?.die ?? 8);
  // What they are worth as an opponent, for the book's sums on how hard a fight is. A character has none.
  const [challenge, setChallenge] = useState<Challenge | null>(start.challenge ?? null);
  // What they attack with. Like the rest of what a fight needs, Light neither shows nor changes it.
  const [attacks, setAttacks] = useState<Attack[]>(start.attacks ?? []);
  // Their spellcasting, the same way: kept as it is in a world played Light.
  const [casting, setCasting] = useState<Casting | null>(start.casting ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The stat block the boxes were last filled from, and what it could not hand over exactly. */
  const [taken, setTaken] = useState<{ name: string; page: number; notes: string[] } | null>(null);
  const takenRef = useRef<HTMLDivElement>(null);

  function fill({ sheet, notes, fightNotes }: SheetFromBook, from: { name: string; page: number }): void {
    // A stat block or a class says what a fight needs too. Without either, the numbers follow the new scores.
    const v = sheet.vitals ?? plainVitals(sheet);
    setKept(sheet.vitals);
    setHpMax(String(v.hpMax));
    setAc(String(v.ac));
    setSpeed(String(v.speed));
    setInitiative(String(v.initiative));
    setResist(v.resist);
    setImmune(v.immune);
    setVulnerable(v.vulnerable);
    setDeathSaves(v.deathSaves);
    setHitDice(String(v.hitDice?.count ?? 0));
    setHitDie(v.hitDice?.die ?? 8);
    // A stat block brings its Challenge Rating. A class brings a level, and takes the rating away.
    setChallenge(sheet.challenge ?? null);
    // A stat block brings its attacks. A class brings none, and leaves the ones already here.
    if (sheet.attacks) setAttacks(sheet.attacks);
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
    setTaken({ ...from, notes: full ? [...notes, ...(fightNotes ?? [])] : notes });
    setError(null);
  }

  useEffect(() => {
    if (taken) takenRef.current?.scrollIntoView({ block: "nearest" });
  }, [taken]);

  const numberOf = (text: string): number => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
  const signedOf = (text: string): number => (/^[+-]?\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);
  /** The scores and Proficiency Bonus as the boxes hold them now, or null while one of them is no number in bounds. */
  const typedSheet = (): Pick<Sheet, "scores" | "proficiency"> | null => {
    const typed = Object.fromEntries(ABILITIES.map((a) => [a, numberOf(scores[a])])) as Record<Ability, number>;
    const bonus = numberOf(proficiency);
    const ok = ABILITIES.every((a) => typed[a] >= SCORE_MIN && typed[a] <= SCORE_MAX) && bonus >= PROFICIENCY_MIN && bonus <= PROFICIENCY_MAX;
    return ok ? { scores: typed, proficiency: bonus } : null;
  };

  function save(e: FormEvent): void {
    e.preventDefault();
    setBusy(true);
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
      if (numberOf(hitDice) > 0) sheet.vitals.hitDice = { count: numberOf(hitDice), die: hitDie };
    } else if (kept) {
      sheet.vitals = kept;
    }
    if (attacks.length > 0) sheet.attacks = attacks;
    if (casting) sheet.casting = casting;
    if (features.length > 0) sheet.features = features;
    if (challenge) sheet.challenge = challenge;
    api
      .setSheet(worldId, person.id, sheet)
      .then(onSaved)
      .catch((err: unknown) => {
        setError(messageOf(err));
        setBusy(false);
      });
  }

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

  return (
    <Modal
      wide
      title={`${person.name}'s sheet`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="sheet-form" disabled={busy}>
            Save
          </Button>
          {existing && (
            <Button onClick={remove} disabled={busy}>
              Take the sheet away
            </Button>
          )}
        </>
      }
    >
      <form id="sheet-form" className="form" onSubmit={save}>
        <FromBook onTaken={fill} />
        <FromClass full={full} onTaken={fill} />
        {taken && (
          <div ref={takenRef} data-sheet-taken>
            <Notice kind="ok">
              Filled from {taken.name}, page {taken.page} of the rule book. Not saved yet.
              {taken.notes.map((n) => (
                <span key={n} style={{ display: "block" }}>
                  {n}
                </span>
              ))}
            </Notice>
          </div>
        )}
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
              <Field label="Initiative bonus">
                <input type="number" value={initiative} onChange={(e) => setInitiative(e.target.value)} min={INITIATIVE_LOW} max={INITIATIVE_HIGH} step={1} required />
              </Field>
            </div>
            <div className="sheet-scores sheet-hit-dice" data-sheet-hit-dice>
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
                  <input
                    type="number"
                    value={challenge.xp}
                    onChange={(e) => setChallenge({ rating: challenge.rating, xp: Math.max(0, Math.round(Number(e.target.value)) || 0) })}
                    min={0}
                    max={XP_MOST}
                    step={1}
                  />
                </Field>
              )}
            </div>
            <FromArmor dexterity={numberOf(scores.dex)} onUse={(n) => setAc(String(n))} />
            <SheetAttacks attacks={attacks} onChange={setAttacks} sheet={typedSheet()} />
            <SheetCasting casting={casting} onChange={setCasting} />
            <details className="sheet-damage" data-sheet-damage>
              <summary>
                <span className="field-label">Damage they shrug off, or that hurts them more</span>
                <span className="fine">
                  {[
                    resist.length > 0 ? `Resists ${resist.join(", ")}` : "",
                    immune.length > 0 ? `Immune to ${immune.join(", ")}` : "",
                    vulnerable.length > 0 ? `Vulnerable to ${vulnerable.join(", ")}` : "",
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
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

/** Works an Armor Class out from the book's armour table and their Dexterity. Nothing is kept of what was picked: only the number goes on the sheet. */
function FromArmor({ dexterity, onUse }: { dexterity: number; onUse: (ac: number) => void }) {
  const [open, setOpen] = useState(false);
  const [armor, setArmor] = useState<ArmorEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [worn, setWorn] = useState("");
  const [shield, setShield] = useState(false);

  useEffect(() => {
    if (!open || armor) return;
    let gone = false;
    api
      .rulebookEntries("armor")
      .then((found) => {
        if (!gone) setArmor(found.filter((e): e is ArmorEntry => e.kind === "armor"));
      })
      .catch((err: unknown) => {
        if (!gone) setError(messageOf(err));
      });
    return () => {
      gone = true;
    };
  }, [open, armor]);

  const shieldEntry = armor?.find((a) => a.category.startsWith("Shield")) ?? null;
  const body = armor?.filter((a) => !a.category.startsWith("Shield")) ?? [];
  const picked = body.find((a) => a.id === worn) ?? null;
  const result = Number.isNaN(dexterity) ? Number.NaN : armorClassWith(picked, shield ? shieldEntry : null, dexterity);

  return (
    <details className="sheet-from-armor" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-sheet-from-armor>
      <summary>
        <span className="field-label">Work Armor Class out from what they wear</span>
      </summary>
      {error && <Notice>{error}</Notice>}
      {!armor && !error && <p className="muted">Opening the rule book...</p>}
      {armor && (
        <div className="form-two">
          <Field label="Armour">
            <select value={worn} onChange={(e) => setWorn(e.target.value)}>
              <option value="">No armour</option>
              {body.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.armorClass})
                </option>
              ))}
            </select>
          </Field>
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={shield} onChange={(e) => setShield(e.target.checked)} />
              <span>A Shield ({shieldEntry?.armorClass ?? "+2"})</span>
            </label>
            <div>
              <Button small disabled={Number.isNaN(result)} onClick={() => onUse(result)} data-use-armor>
                {Number.isNaN(result) ? "Fill in Dexterity first" : `Use Armor Class ${result}`}
              </Button>
            </div>
          </div>
        </div>
      )}
    </details>
  );
}
