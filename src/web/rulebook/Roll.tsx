// The screen a roll is made on. "Roll" under the line opens it over the
// story, and it is gone again once the die is thrown.
//
// In a world played by the rule book it is filled in when it opens: the app
// reads the latest of the story, and the line you have begun, and says who
// rolls, with which skill, how hard it is and what for. One press rolls that.
// Pressing another skill rolls that one instead, with the numbers of the
// sheet beside every one of them. Everything else a roll can carry is folded
// away. In any other world there are only the dice.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ABILITIES,
  ABILITY_NAME,
  DC_MAX,
  DC_MIN,
  DIFFICULTIES,
  SKILLS,
  TOOLS,
  TOOL_GROUPS,
  againstNow,
  againstRoll,
  checkName,
  difficultyWords,
  signed,
  skillOf,
  toolOf,
  type CheckKind,
  type RulebookPlay,
  type SkillId,
  type ToolId,
} from "../../shared/rulebook-play.ts";
import type { Ability } from "../../shared/rulebook.ts";
import type { WhichRoll } from "../../shared/rulebook-whichroll.ts";
import type { PlayState } from "../../shared/types.ts";
import { href } from "../App.tsx";
import { Button, Field, Modal } from "../ui.tsx";
import { AddTicks, PlanWords, addsFor, asksOf, plannedFor, sheetFor, type CheckRequest, type Edge, type RollInput } from "./Check.tsx";

/** What the screen opens on until the story, or the player, says otherwise. */
const MEDIUM = String(DIFFICULTIES.find((d) => d.id === "medium")!.dc);

const DICE = [4, 6, 8, 10, 12, 20, 100];

export function RollScreen({
  state,
  book,
  onWhich,
  onRoll,
  onDice,
  onClose,
  notices,
}: {
  state: PlayState;
  /** Null in a world that is not played by the rule book. */
  book: RulebookPlay | null;
  /** Asks which roll the story calls for. */
  onWhich: () => Promise<WhichRoll>;
  /** Both answer whether the roll went through. */
  onRoll: (input: CheckRequest) => Promise<boolean>;
  onDice: (label: string, sides: number, bonus: number) => Promise<boolean>;
  onClose: () => void;
  /** What went wrong, said here because this screen lies over the story. */
  notices: ReactNode;
}) {
  return (
    <Modal title="Roll" onClose={onClose}>
      {book ? (
        <>
          <CheckForm state={state} book={book} onWhich={onWhich} onRoll={onRoll} onClose={onClose} />
          <details className="roll-fold" data-roll-loose>
            <summary>Only a die</summary>
            <DiceForm onDice={onDice} onClose={onClose} />
          </details>
        </>
      ) : (
        <DiceForm onDice={onDice} onClose={onClose} />
      )}
      {notices}
    </Modal>
  );
}

/** What the reading of the story came to. */
type Reading = "asking" | "filled" | "asked" | { none: string } | { error: string };

function CheckForm({
  state,
  book,
  onWhich,
  onRoll,
  onClose,
}: {
  state: PlayState;
  book: RulebookPlay;
  onWhich: () => Promise<WhichRoll>;
  onRoll: (input: CheckRequest) => Promise<boolean>;
  onClose: () => void;
}) {
  const here = [state.story.playerId, ...state.cast.filter((c) => c.present && c.personId !== state.story.playerId).map((c) => c.personId)]
    .map((id) => state.people.find((p) => p.id === id))
    .filter((p) => p !== undefined);
  const [personId, setPersonId] = useState(state.story.playerId);
  const [kind, setKind] = useState<CheckKind>("check");
  /** Empty until a roll has been picked, by the story or by hand. */
  const [ability, setAbility] = useState<Ability | "">("");
  const [skill, setSkill] = useState<SkillId | "">("");
  const [tool, setTool] = useState<ToolId | "">("");
  const [level, setLevel] = useState<string>(MEDIUM);
  const [own, setOwn] = useState(MEDIUM);
  const [edge, setEdge] = useState<Edge>("none");
  const [because, setBecause] = useState("");
  const [needsSight, setNeedsSight] = useState(false);
  const [needsHearing, setNeedsHearing] = useState(false);
  const [fearOutOfSight, setFearOutOfSight] = useState(false);
  const [against, setAgainst] = useState<string[]>([]);
  const [label, setLabel] = useState("");
  const [adds, setAdds] = useState("");
  const [rolling, setRolling] = useState(false);
  // A roll the narrator asked for is waiting in the story, filled in already: nothing is read for another one.
  const [reading, setReading] = useState<Reading>(book.ask ? "asked" : "asking");
  /** What has been chosen by hand meanwhile: an answer that comes later leaves it alone. */
  const byHand = useRef({ who: false, roll: false, level: false, label: false });

  // The story is read once, when the screen opens.
  const which = useRef(onWhich);
  const asks0 = useRef(!book.ask);
  useEffect(() => {
    if (!asks0.current) return;
    let gone = false;
    which.current().then(
      ({ roll, why }) => {
        if (gone) return;
        if (!roll) {
          setReading({ none: why });
          return;
        }
        const hand = byHand.current;
        if (!hand.level) {
          setLevel(DIFFICULTIES.some((d) => d.dc === roll.dc) ? String(roll.dc) : "own");
          setOwn(String(roll.dc));
        }
        if (!hand.label) setLabel(roll.why);
        if (!hand.roll) {
          if (!hand.who) setPersonId(roll.personId);
          setKind(roll.kind);
          setAbility(roll.ability);
          setSkill(roll.skill);
          setTool(roll.tool ?? "");
          setEdge(roll.edge);
          setBecause(roll.because);
          setNeedsSight(roll.needsSight);
          setNeedsHearing(roll.needsHearing);
          setAgainst(roll.against ?? []);
        }
        setReading("filled");
      },
      (err: unknown) => {
        if (!gone) setReading({ error: err instanceof Error ? err.message : "The story could not be read." });
      },
    );
    return () => {
      gone = true;
    };
  }, []);

  const who = here.find((p) => p.id === personId) ?? here[0];
  const asks = asksOf(book, personId);
  const dc = level === "own" ? Number.parseInt(own, 10) : Number(level);
  const dcOk = Number.isInteger(dc) && dc >= DC_MIN && dc <= DC_MAX;
  // What their species makes them good at avoiding: asked only of someone it matters for.
  const edges = againstNow(sheetFor(book, personId), kind, book.lasting ?? [], personId);
  const base = {
    advantage: edge === "advantage",
    disadvantage: edge === "disadvantage",
    needsSight: asks.sight && needsSight,
    needsHearing: asks.hearing && needsHearing,
    fearOutOfSight: asks.fear && fearOutOfSight,
    against: edges.filter((f) => against.includes(f.key)).map((f) => f.key),
  };
  const input: RollInput | null = ability === "" ? null : { ...base, kind, ability, skill: kind === "check" ? skill : "", tool: kind === "check" ? tool : "" };
  const offered = addsFor(book, personId, kind, input?.skill ?? "");

  /** Another roll than the one filled in. What was said of that one alone goes with it; how hard it is and what it is for stay. */
  function pick(next: { kind: CheckKind; ability: Ability; skill: SkillId | "" }): void {
    byHand.current.roll = true;
    setKind(next.kind);
    setAbility(next.ability);
    setSkill(next.skill);
    setTool("");
    setAgainst([]);
    setNeedsSight(false);
    setNeedsHearing(false);
    if (because !== "") {
      setEdge("none");
      setBecause("");
    }
  }

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!dcOk || !input) return;
    setRolling(true);
    void onRoll({ ...input, personId, dc, label, askId: null, ...(offered.some((t) => t.id === adds) ? { adds } : {}) }).then((ok) => {
      if (ok) onClose();
      else setRolling(false);
    });
  }

  /** What is added to the die for a roll of theirs, as it stands now. */
  const bonus = (one: Pick<RollInput, "kind" | "ability" | "skill">): string => {
    const { plan } = plannedFor(book, personId, { ...base, ...one, tool: "", advantage: false, disadvantage: false, needsSight: false, needsHearing: false, against: [] }, dcOk ? dc : 10);
    return plan.fails ? "fails" : signed(plan.modifier + plan.proficiency + plan.extra - plan.penalty);
  };
  const choice = (one: { kind: CheckKind; ability: Ability; skill: SkillId | "" }, name: string): ReactNode => {
    const picked = input !== null && input.kind === one.kind && input.ability === one.ability && input.skill === one.skill && !input.tool;
    return (
      <button key={name} type="button" className="roll-choice" aria-pressed={picked} onClick={() => pick(one)} data-roll-choice={`${one.kind} ${one.skill || one.ability}`}>
        <span>{name}</span>
        <b>{bonus(one)}</b>
      </button>
    );
  };
  const what = input ? `${checkName(input.ability, input.skill, input.tool ?? "")}${input.kind === "save" ? " saving throw" : ""}` : "";

  return (
    <form className="form check-form" aria-label="Roll a check" onSubmit={submit}>
      <div className="roll-read" role="status" data-roll-reading={typeof reading === "string" ? reading : "none" in reading ? "none" : "error"}>
        {reading === "asking" && (
          <p>
            Reading the story for the roll it calls for… <span className="caret" aria-hidden="true" />
          </p>
        )}
        {reading === "filled" && <p>Filled in from the story. Press Roll, or pick another below.</p>}
        {reading === "asked" && <p>The narrator has asked for a roll already, and it waits in the story, filled in. To roll something else, pick it below.</p>}
        {typeof reading === "object" && "none" in reading && <p>The story calls for no roll just now{reading.none && `: ${reading.none}`}. To roll anyway, pick one below.</p>}
        {typeof reading === "object" && "error" in reading && <p>{reading.error} Pick a roll below.</p>}
      </div>

      {here.length > 1 && (
        <div className="roll-who" role="group" aria-label="Who rolls">
          {here.map((p) => (
            <button
              key={p.id}
              type="button"
              className="die"
              aria-pressed={p.id === personId}
              onClick={() => {
                byHand.current.who = true;
                setPersonId(p.id);
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}

      <section aria-labelledby="roll-skills">
        <h3 id="roll-skills">Attempt something</h3>
        <div className="roll-choices">{SKILLS.map((s) => choice({ kind: "check", ability: s.ability, skill: s.id }, s.name))}</div>
      </section>
      <section aria-labelledby="roll-saves">
        <h3 id="roll-saves">Withstand something</h3>
        <div className="roll-choices">{ABILITIES.map((a) => choice({ kind: "save", ability: a, skill: "" }, `${ABILITY_NAME[a]} save`))}</div>
      </section>

      <details className="roll-fold" data-roll-hand>
        <summary>Change it by hand</summary>
        <div className="form-two">
          <Field label="What kind of roll" hint="A check is something attempted. A saving throw is something withstood.">
            <select
              value={kind}
              onChange={(e) => {
                byHand.current.roll = true;
                setKind(e.target.value === "save" ? "save" : "check");
              }}
            >
              <option value="check">An ability check</option>
              <option value="save">A saving throw</option>
            </select>
          </Field>
          <Field label="Ability">
            <select
              value={ability}
              onChange={(e) => {
                byHand.current.roll = true;
                setAbility(ABILITIES.find((a) => a === e.target.value) ?? "");
              }}
            >
              <option value="">Not picked yet</option>
              {ABILITIES.map((a) => (
                <option key={a} value={a}>
                  {ABILITY_NAME[a]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {kind === "check" && (
          <div className="form-two">
            <Field label="Skill" hint="Picking a skill picks the ability it usually goes with. You can change the ability after.">
              <select
                value={skill}
                onChange={(e) => {
                  byHand.current.roll = true;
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
            <Field label="Tool" hint="Picking one picks the ability the book lists for it.">
              <select
                value={tool}
                onChange={(e) => {
                  byHand.current.roll = true;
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
          <Field label="How hard it is">
            <select
              value={level}
              onChange={(e) => {
                byHand.current.level = true;
                setLevel(e.target.value);
              }}
            >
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
              <input
                type="number"
                value={own}
                onChange={(e) => {
                  byHand.current.level = true;
                  setOwn(e.target.value);
                }}
                min={DC_MIN}
                max={DC_MAX}
                step={1}
              />
            </Field>
          )}
          <Field label="How the moment leans" hint="Advantage rolls two dice and keeps the higher. Disadvantage keeps the lower.">
            <select
              value={edge}
              onChange={(e) => {
                byHand.current.roll = true;
                setEdge(e.target.value as Edge);
                setBecause("");
              }}
            >
              <option value="none">Neither way</option>
              <option value="advantage">Advantage</option>
              <option value="disadvantage">Disadvantage</option>
            </select>
          </Field>
        </div>
        <Field label="What the roll is for" hint="Optional. The narrator sees this with the result.">
          <input
            type="text"
            value={label}
            onChange={(e) => {
              byHand.current.label = true;
              setLabel(e.target.value);
            }}
            maxLength={120}
            placeholder="Crossing the yard unseen"
          />
        </Field>
        <p className="fine">
          The app rolls, by the rule book, from the sheet. The result goes into the story and the narrator has to work with it. A sheet opens from
          the person's own page, on <a href={href.world(state.world.id, "people")}>the world's Characters page</a>.
        </p>
      </details>

      {/* What only the player can say, and only for someone it matters for: never folded away, since it changes the roll. */}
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
      {input &&
        edges.map((f) => (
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

      {/* Always at the foot of the screen, however far the list is scrolled. */}
      <div className="roll-now">
        <div className="roll-now-what" data-roll-now>
          {input ? (
            <>
              <p>
                {who?.name}: <b>{what}</b>, {dcOk ? difficultyWords(dc) : "how hard?"}
                {label && `, for ${label}`}
              </p>
              <PlanWords book={book} personId={personId} input={input} dc={dcOk ? dc : 10} leansFor={edge === "none" ? "" : because} />
            </>
          ) : (
            <p className="muted">{reading === "asking" ? "One moment, or pick one yourself." : "Nothing picked yet."}</p>
          )}
        </div>
        <Button look="primary" type="submit" disabled={rolling || !dcOk || !input}>
          Roll
        </Button>
      </div>
    </form>
  );
}

/** A die and nothing else: no sheet, no rule, only the number. */
function DiceForm({ onDice, onClose }: { onDice: (label: string, sides: number, bonus: number) => Promise<boolean>; onClose: () => void }) {
  const [label, setLabel] = useState("");
  const [sides, setSides] = useState(20);
  const [bonus, setBonus] = useState("0");
  const [rolling, setRolling] = useState(false);

  return (
    <form
      className="form"
      aria-label="Roll dice"
      onSubmit={(e) => {
        e.preventDefault();
        setRolling(true);
        void onDice(label, sides, Number.parseInt(bonus, 10) || 0).then((ok) => {
          if (ok) onClose();
          else setRolling(false);
        });
      }}
    >
      <div className="field">
        <span className="field-label" id="die-label">
          Which die
        </span>
        <div className="die-row" role="group" aria-labelledby="die-label">
          {DICE.map((d) => (
            <button key={d} type="button" className="die" aria-pressed={sides === d} onClick={() => setSides(d)}>
              d{d}
            </button>
          ))}
        </div>
      </div>
      <Field label="Add or take away">
        <input type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} min={-1000} max={1000} step={1} />
      </Field>
      <Field label="What is the roll for" hint="Optional. The narrator sees this with the result.">
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} placeholder="Listening at the wall" />
      </Field>
      <p className="fine">The app rolls, not the AI. The result goes into the story and the narrator has to work with it.</p>
      <div className="row">
        <Button look="primary" type="submit" disabled={rolling}>
          Roll d{sides}
        </Button>
      </div>
    </form>
  );
}
