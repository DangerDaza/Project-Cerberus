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
import type { Ability, BackgroundEntry, ClassEntry, RuleHit, SpeciesEntry } from "../../shared/rulebook.ts";
import { LEVEL_MAX, LEVEL_MIN, sheetFromClass, startedFrom } from "../../shared/rulebook-character.ts";
import { sheetFromStatBlock, type SheetFromBook } from "../../shared/rulebook-sheet.ts";
import type { Person, WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { href } from "../App.tsx";
import { Button, Field, Loading, Modal, Notice } from "../ui.tsx";
import { sheetWords } from "./Check.tsx";
import { Credit } from "./RulebookPage.tsx";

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
              onChange={(e) => change(() => api.setWorldRulebook(world.id, { mode: e.target.value === "light" ? "light" : "off" }))}
            >
              <option value="off">Without the rule book</option>
              <option value="light">By the rule book: Light</option>
            </select>
          </Field>
          {on && (
            <>
              <p className="muted">
                Light is ability scores, proficiencies, checks and saving throws against the book's difficulties, Advantage and Disadvantage, and the
                book's fifteen conditions. It has no classes, levels, hit points, fights or spells: those belong to a fuller way of playing that is
                not built.
              </p>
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
        onTaken(sheetFromStatBlock(view.entry), { name: view.entry.name, page: view.entry.page });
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
function FromClass({ onTaken }: { onTaken: (taken: SheetFromBook, from: { name: string; page: number }) => void }) {
  const [open, setOpen] = useState(false);
  const [origins, setOrigins] = useState<Origins | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [classId, setClassId] = useState("");
  const [level, setLevel] = useState("1");
  const [backgroundId, setBackgroundId] = useState("");
  const [speciesId, setSpeciesId] = useState("");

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
    const { sheet, left } = sheetFromClass(cls, lvl, background, species);
    onTaken({ sheet, notes: left }, { name: startedFrom(cls, lvl, background, species), page: cls.page });
  }

  return (
    <details className="field sheet-from-class" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-sheet-from-class>
      <summary>
        <span className="field-label">Or start from a class, the way the rule book makes a character</span>
      </summary>
      <span className="field-hint">
        Pick a class and a level and, if you like, a background and a species. The boxes below get the saving throws, skills, tools, Proficiency Bonus
        and suggested scores the book gives them, and a line for each choice the book leaves to you. Nothing is saved until you press Save.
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
          <div>
            <Button small disabled={!cls || !levelOk} onClick={start}>
              Fill the sheet
            </Button>
          </div>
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
  onSaved,
  onClose,
}: {
  worldId: string;
  person: Person;
  existing: Sheet | undefined;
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The stat block the boxes were last filled from, and what it could not hand over exactly. */
  const [taken, setTaken] = useState<{ name: string; page: number; notes: string[] } | null>(null);
  const takenRef = useRef<HTMLDivElement>(null);

  function fill({ sheet, notes }: SheetFromBook, from: { name: string; page: number }): void {
    setScores(Object.fromEntries(ABILITIES.map((a) => [a, String(sheet.scores[a])])) as Record<Ability, string>);
    setProficiency(String(sheet.proficiency));
    setSkills(sheet.skills);
    setExpertise(sheet.expertise);
    setSaves(sheet.saves);
    setTools(sheet.tools);
    if (sheet.tools.length > 0) setToolsOpen(true);
    setTaken({ ...from, notes });
    setError(null);
  }

  useEffect(() => {
    if (taken) takenRef.current?.scrollIntoView({ block: "nearest" });
  }, [taken]);

  const numberOf = (text: string): number => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);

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
        <FromClass onTaken={fill} />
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
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
