// Playing by the rule book, the Full way: a fight. The panel on the play
// screen that begins one and passes the turn, the line a fight leaves in the
// story, and the small line that says whose turn it is. The app rolls and
// keeps the order; this only asks and shows.

import { useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { againWords } from "../../shared/rulebook-inspire.ts";
import { mendWords } from "../../shared/rulebook-mend.ts";
import { SIDES, fightBecause, fightNumbers, initiativeNumbers, sideGuess, skippedWords, turnOf, type FightRequest, type FightState, type Side } from "../../shared/rulebook-fight.ts";
import type { FightCall } from "../../shared/rulebook-call.ts";
import { sidedOf, type OpponentsFilled, type OpponentsRequest, type Sided } from "../../shared/rulebook-encounter.ts";
import { eventNumbers, type StandingView } from "../../shared/rulebook-full.ts";
import { fillAgainst } from "../../shared/rulebook-openings.ts";
import type { RulebookPlay, Sheet } from "../../shared/rulebook-play.ts";
import type { DiceRoll } from "../../shared/types.ts";
import { Told } from "./Told.tsx";
import { cx } from "../lib.ts";
import { Button, Field, Fold } from "../ui.tsx";
import type { OwnGround } from "../../shared/rulebook-own-ground.ts";
import { STORY_GROUND } from "../../shared/rulebook-ground-make.ts";
import { NO_MAP, GroundPick, LightPicks, groundName } from "./FightMap.tsx";
import { LIGHT_NAME, type LightPick } from "../../shared/rulebook-lit.ts";
import { hasLair } from "../../shared/rulebook-actwords.ts";
import { listed } from "../../shared/rulebook-rest.ts";
import { HowHard, Opponents } from "./Opponents.tsx";

const SIDE_NAME: Record<Side, string> = { with: "With you", against: "Against you" };

/** "Fight, round 2. Sam Calloway's turn." Shown under the line you write on for as long as a fight is on. */
export function FightNow({ fight, to }: { fight: FightState; /** The fight's own screen. */ to: string }) {
  const now = fight.fighters.find((f) => f.personId === fight.turn);
  return (
    <div className="row fight-on">
      <p className="fine fight-now" data-fight-now>
        Fight, round {fight.round}. {now ? `${now.name}'s turn.` : ""}
      </p>
      <a className="btn btn-primary" href={to}>
        Back to the fight
      </a>
    </div>
  );
}

/** The narrator called a fight that has not begun: it was taken back, or it could not begin by itself. */
export function FightCalled({ call, onAnswer }: { call: FightCall; onAnswer: (yes: boolean) => Promise<boolean> }) {
  const [sent, setSent] = useState(false);
  const answer = (yes: boolean): void => {
    setSent(true);
    void onAnswer(yes).then((ok) => {
      if (!ok) setSent(false);
    });
  };
  return (
    <section className="quest-ask" aria-label="It comes to blows" data-fight-call={call.id}>
      <div className="quest-ask-head">
        <strong>It comes to blows</strong>
      </div>
      <p className="quest-ask-text">
        {call.why ? `${call.why[0]!.toUpperCase()}${call.why.slice(1)}. ` : ""}Against you: {call.against.join("; ")}.
      </p>
      <div className="row">
        <Button look="primary" disabled={sent} onClick={() => answer(true)}>
          Start the fight
        </Button>
        <Button disabled={sent} onClick={() => answer(false)}>
          No fight
        </Button>
      </div>
    </section>
  );
}

/** Who is in a fight and how it goes: on a screen over the story, and as one part of the fight's own. */
export function FightForm({
  book,
  over,
  onDo,
  onOpponents,
  onFillOpponents,
  onClose,
}: {
  book: RulebookPlay;
  /** Set on the screen over the story, which has a way out of its own. */
  over?: { line: string };
  onDo: (input: FightRequest) => Promise<boolean>;
  /** Brings opponents in from the rule book. Left out, the panel does not offer it. */
  onOpponents?: (input: OpponentsRequest) => Promise<boolean>;
  /** Asks an AI which of the book's stat blocks the latest of the story calls for. Left out, the panel does not offer it. */
  onFillOpponents?: () => Promise<OpponentsFilled>;
  onClose: () => void;
}) {
  const standing = book.standing ?? [];
  const fight = book.fight ?? null;
  const [working, setWorking] = useState(false);
  const ref = useRef<HTMLFormElement>(null);

  const alone = !over;
  useEffect(() => {
    // The screen over the story sees to both itself.
    if (!alone) return;
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, alone]);

  const send = (input: FightRequest): void => {
    setWorking(true);
    void onDo(input).then((ok) => {
      // What moves the fight on is a line in the story, and the story is where it is read.
      if (ok && over && ["start", "next", "play", "end"].includes(input.do)) onClose();
      else setWorking(false);
    });
  };
  const bring = onOpponents
    ? (input: OpponentsRequest): Promise<boolean> => {
        setWorking(true);
        return onOpponents(input).then((ok) => {
          setWorking(false);
          return ok;
        });
      }
    : undefined;

  return fight ? (
    <FightOn ref={ref} fight={fight} last={book.sides ?? {}} standing={standing} sheets={book.sheets} working={working} send={send} bring={bring} fill={onFillOpponents} onClose={alone ? onClose : undefined} />
  ) : (
    <FightStart ref={ref} ground={book.lastGround || STORY_GROUND} grounds={book.grounds ?? []} last={book.sides ?? {}} standing={standing} sheets={book.sheets} working={working} send={send} bring={bring} fill={onFillOpponents} onClose={alone ? onClose : undefined} line={over?.line ?? ""} />
  );
}

/** The people on each side, as the book's sums need them. A companion or a familiar is part of whoever it belongs to. */
function sides(people: readonly { personId: number; name: string; side: Side }[], sheets: Record<number, Sheet>): { withYou: Sided[]; againstYou: Sided[] } {
  const of = (side: Side): Sided[] => people.filter((p) => p.side === side && !sheets[p.personId]?.companion && !sheets[p.personId]?.familiar).map((p) => sidedOf(p.name, sheets[p.personId]));
  return { withYou: of("with"), againstYou: of("against") };
}

interface Chosen {
  inIt: boolean;
  /** Left out until it is known or said. */
  side: Side | undefined;
  surprised: boolean;
}

/** Before a fight: who is in it, on which side, and who is caught unawares. */
function FightStart({
  ref,
  last,
  standing,
  sheets,
  working,
  send,
  bring,
  fill,
  onClose,
  line,
  ground: before,
  grounds,
}: {
  /** The maps the world has of its own. */
  grounds: readonly OwnGround[];
  ref: Ref<HTMLFormElement>;
  /** The side each person was last on. */
  last: Record<number, Side>;
  standing: StandingView[];
  sheets: Record<number, Sheet>;
  working: boolean;
  send: (input: FightRequest) => void;
  bring: ((input: OpponentsRequest) => Promise<boolean>) | undefined;
  fill: (() => Promise<OpponentsFilled>) | undefined;
  /** Left out where the screen has a way out of its own. */
  onClose: (() => void) | undefined;
  /** The line the player has begun. */
  line: string;
  /** The map it is on unless another is picked: the last fight's, one drawn from the story, or "none". */
  ground: string;
}) {
  const [ground, setGround] = useState(before);
  /** How light it is there, once the player says. */
  const [light, setLight] = useState<LightPick | null>(null);
  /** Whether it is in the lair of whoever in it has one. */
  const [lair, setLair] = useState(false);
  const living = standing.filter((s) => s.standing.state !== "dead");
  /** Whose companion somebody is, when that person is here as well: they act in that one's turn, and come with them. */
  const holderOf = (s: StandingView): StandingView | undefined => living.find((x) => x.personId === sheets[s.personId]?.companion?.of);
  /** Whose familiar somebody is, when that person is here as well: it comes with them, on their side, and rolls for itself. */
  const servedBy = (s: StandingView): StandingView | undefined => living.find((x) => x.personId === sheets[s.personId]?.familiar?.of);
  const alive = living.filter((s) => !holderOf(s) && !servedBy(s));
  const [against] = useState(() => fillAgainst(living, line));
  const [chosen, setChosen] = useState<Record<number, Chosen>>({});
  const of = (s: StandingView): Chosen => {
    const said = chosen[s.personId];
    if (said) return said;
    const side = s.own ? "with" : against.includes(s.personId) ? "against" : sideGuess(sheets[s.personId], last[s.personId]);
    // Whoever nothing is known of stands by until they are ticked, as in a fight the narrator calls.
    return { inIt: side !== undefined, side, surprised: false };
  };
  const set = (s: StandingView, change: Partial<Chosen>): void => setChosen((c) => ({ ...c, [s.personId]: { ...of(s), ...change } }));
  const fighters = alive.filter((s) => of(s).inIt);
  const denned = fighters.filter((s) => hasLair(sheets[s.personId]));
  /** Those in it whose side nobody has said. */
  const unsaid = fighters.filter((s) => of(s).side === undefined);
  const ready = fighters.length >= 2 && unsaid.length === 0;
  const { withYou, againstYou } = sides(
    fighters.flatMap((s) => {
      const { side } = of(s);
      return side ? [{ personId: s.personId, name: s.name, side }] : [];
    }),
    sheets,
  );

  function submit(e: FormEvent): void {
    e.preventDefault();
    if (!ready) return;
    send({ do: "start", fighters: fighters.map((s) => ({ personId: s.personId, side: of(s).side!, surprised: of(s).surprised })), ground, ...(light && ground !== NO_MAP ? { light } : {}), ...(lair && denned.length > 0 ? { lair: true as const } : {}) });
  }

  if (alive.length < 2) {
    return (
      <form ref={ref} className={cx("form fight-form", onClose && "popover")} aria-label="Fight" onSubmit={(e) => e.preventDefault()}>
        <p className="muted">
          A fight needs two people in the scene who are alive. Bring someone in from the cast first{bring ? ", or bring opponents in from the rule book" : ""}.
        </p>
        {bring && <Opponents withYou={withYou} againstYou={againstYou} fightOn={false} working={working} onBring={bring} onFill={fill} />}
        {onClose && (
          <div className="row">
            <Button onClick={onClose}>Close</Button>
          </div>
        )}
      </form>
    );
  }

  const how = (
    <p className="muted">
      Everyone in a fight rolls Initiative, a Dexterity check with the bonus on their sheet, and acts in that order, one turn each in a round. The app rolls for
      everyone. Someone caught unawares rolls two dice and keeps the lower.
    </p>
  );
  const begin = (
    <Button look="primary" type="submit" disabled={working || !ready}>
      Roll Initiative
    </Button>
  );
  const namesOf = (side: Side): string => {
    const list = fighters.filter((s) => of(s).side === side).map((s) => s.name);
    return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
  };

  return (
    <form ref={ref} className={cx("form fight-form", onClose && "popover")} aria-label="Fight" onSubmit={submit}>
      {onClose && how}
      <div className="fight-setup" role="group" aria-label="Who is in the fight">
        {alive.map((s) => {
          const c = of(s);
          return (
            <div className="fight-setup-row" key={s.personId} data-fight-setup={s.name}>
              <label className="check">
                <input type="checkbox" checked={c.inIt} onChange={(e) => set(s, { inIt: e.target.checked })} />
                <span>{s.name}</span>
              </label>
              <select aria-label={`Side of ${s.name}`} value={c.side ?? ""} disabled={!c.inIt} onChange={(e) => set(s, { side: e.target.value as Side })}>
                {c.side === undefined && (
                  <option value="" disabled>
                    {c.inIt ? "Which side?" : "Not in it"}
                  </option>
                )}
                {SIDES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
              <label className="check">
                <input type="checkbox" aria-label={`${s.name} is surprised`} checked={c.surprised} disabled={!c.inIt} onChange={(e) => set(s, { surprised: e.target.checked })} />
                <span>Surprised</span>
              </label>
            </div>
          );
        })}
      </div>
      {living.map((s) => {
        const holder = holderOf(s);
        const served = servedBy(s);
        return holder ? (
          <p key={s.personId} className="fine" data-fight-led={s.name}>
            {s.name} comes with {holder.name} and acts in the same turn.
          </p>
        ) : (
          served &&
          of(served).inIt && (
            <p key={s.personId} className="fine" data-fight-familiar={s.name}>
              {s.name} comes with {served.name}, on their side, and rolls its own Initiative.
            </p>
          )
        );
      })}
      <Fold startsOpen={false} className="roll-fold" data-fight-ground>
        <summary>Where it is fought: {groundName(ground, grounds)}</summary>
        <GroundPick own={grounds} value={ground} onPick={setGround} disabled={working} />
      </Fold>
      {ground !== NO_MAP && (
        <Fold startsOpen={false} className="roll-fold" data-fight-light>
          <summary>How light it is: {light ? LIGHT_NAME[light].toLowerCase() : "as the story has it"}</summary>
          <LightPicks value={light} onPick={setLight} story disabled={working} />
        </Fold>
      )}
      {denned.length > 0 && (
        <label className="check" data-fight-lair>
          <input type="checkbox" checked={lair} disabled={working} onChange={(e) => setLair(e.target.checked)} />
          <span>It is fought in the lair of {listed(denned.map((s) => s.name))}, who can do more there</span>
        </label>
      )}
      {onClose && (
        <div className="row">
          {begin}
          <Button onClick={onClose}>Close</Button>
        </div>
      )}
      <HowHard withYou={withYou} againstYou={againstYou} />
      {bring && <Opponents withYou={withYou} againstYou={againstYou} fightOn={false} working={working} onBring={bring} onFill={fill} />}
      {!onClose && how}
      {!onClose && (
        <div className="roll-now">
          <div className="roll-now-what">
            <p data-fight-setup-now>{fighters.length < 2 ? "Tick who is in the fight, and say whose side they are on" : unsaid.length > 0 ? `Say whose side ${unsaid.map((s) => s.name).join(", ").replace(/, ([^,]*)$/, " and $1")} ${unsaid.length === 1 ? "is" : "are"} on` : `${namesOf("with") || "Nobody"} against ${namesOf("against") || "nobody"}`}</p>
          </div>
          {begin}
        </div>
      )}
    </form>
  );
}

/** While a fight is on: the order, whose turn it is, and what can be done about it. */
function FightOn({
  ref,
  fight,
  last,
  standing,
  sheets,
  working,
  send,
  bring,
  fill,
  onClose,
}: {
  ref: Ref<HTMLFormElement>;
  fight: FightState;
  last: Record<number, Side>;
  standing: StandingView[];
  sheets: Record<number, Sheet>;
  working: boolean;
  send: (input: FightRequest) => void;
  bring: ((input: OpponentsRequest) => Promise<boolean>) | undefined;
  fill: (() => Promise<OpponentsFilled>) | undefined;
  /** Left out where the screen has a way out of its own. */
  onClose: (() => void) | undefined;
}) {
  const now = fight.fighters.find((f) => f.personId === fight.turn);
  const stands = (personId: number): StandingView | undefined => standing.find((s) => s.personId === personId);
  const up = (personId: number): boolean => stands(personId)?.standing.state === "up";
  const sideDown = SIDES.find((side) => fight.fighters.some((f) => f.side === side.id) && !fight.fighters.some((f) => f.side === side.id && up(f.personId)));
  const outside = standing.filter((s) => s.standing.state !== "dead" && !fight.fighters.some((f) => f.personId === s.personId));
  const [joinerId, setJoinerId] = useState(0);
  const joiner = outside.find((s) => s.personId === joinerId) ?? outside[0];
  const [joinChosen, setJoinSide] = useState<Side | null>(null);
  const joinSide = joinChosen ?? (joiner ? sideGuess(sheets[joiner.personId], last[joiner.personId]) : undefined);
  const [joinSurprised, setJoinSurprised] = useState(false);
  // How the fight reads by the book: everyone in it, whether or not they are still standing.
  const { withYou, againstYou } = sides(fight.fighters, sheets);

  return (
    <form ref={ref} className={cx("form fight-form", onClose && "popover")} aria-label="Fight" onSubmit={(e) => e.preventDefault()}>
      <p className="fight-round" data-fight-round>
        Round {fight.round}
      </p>
      <ol className="fight-order" aria-label="The order they act in">
        {fight.fighters.map((f) => {
          const s = stands(f.personId);
          return (
            <li className="fight-row" key={f.personId} data-fighter={f.name} data-turn={f.personId === fight.turn ? "true" : undefined} data-side={f.side}>
              <span className="fight-name">{f.name}</span>
              <span className="fine fight-words">
                {SIDE_NAME[f.side]}. Initiative {f.total}. {s ? `${s.words[0]?.toUpperCase() ?? ""}${s.words.slice(1)}.` : "No longer here."}
              </span>
              <span className="fight-does">
                {!f.own && (
                  <Button look="quiet" small disabled={working} aria-label={`${f.name}: ${f.side === "with" ? "Now against you" : "Now with you"}`} onClick={() => send({ do: "side", personId: f.personId, side: f.side === "with" ? "against" : "with" })}>
                    {f.side === "with" ? "Now against you" : "Now with you"}
                  </Button>
                )}
                <Button look="quiet" small disabled={working} aria-label={`${f.name} is out of the fight`} onClick={() => send({ do: "leave", personId: f.personId })}>
                  Out of it
                </Button>
              </span>
            </li>
          );
        })}
      </ol>
      {now && (
        <p className="muted" data-fight-hint>
          {now.own
            ? "It is your turn. Make your move with Attack or Check, write it, and end your turn."
            : `It is ${now.name}'s turn. The app can play it: a companion of yours does what would help most, and an enemy attacks or casts their best spell at whoever struck them last. Or make their move yourself with Attack or Cast, and end their turn.`}
          {sideDown ? " Nobody on one side is still standing: end the fight when the story has." : ""}
        </p>
      )}
      <div className="row">
        <Button look="primary" disabled={working} onClick={() => send({ do: "next" })}>
          {now?.own ? "End your turn" : "End their turn"}
        </Button>
        {now && !now.own && (
          <Button disabled={working} onClick={() => send({ do: "play" })}>
            Play their turn
          </Button>
        )}
        <Button disabled={working} onClick={() => send({ do: "end" })}>
          End the fight
        </Button>
        {onClose && <Button onClick={onClose}>Close</Button>}
      </div>
      {joiner && (
        <details className="fight-join" data-fight-join>
          <summary>Someone joins the fight</summary>
          <div className="form-two">
            <Field label="Who joins">
              <select value={joiner.personId} onChange={(e) => {
                  setJoinerId(Number(e.target.value));
                  setJoinSide(null);
                }}>
                {outside.map((s) => (
                  <option key={s.personId} value={s.personId}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="On which side">
              <select value={joinSide ?? ""} onChange={(e) => setJoinSide(e.target.value as Side)}>
                {joinSide === undefined && (
                  <option value="" disabled>
                    Which side?
                  </option>
                )}
                {SIDES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="row">
            <label className="check">
              <input type="checkbox" checked={joinSurprised} onChange={(e) => setJoinSurprised(e.target.checked)} />
              <span>Surprised</span>
            </label>
            <Button disabled={working || !joinSide} onClick={() => joinSide && send({ do: "join", fighter: { personId: joiner.personId, side: joinSide, surprised: joinSurprised } })}>
              Roll their Initiative
            </Button>
          </div>
        </details>
      )}
      <HowHard withYou={withYou} againstYou={againstYou} />
      {bring && <Opponents withYou={withYou} againstYou={againstYou} fightOn working={working} onBring={bring} onFill={fill} />}
    </form>
  );
}

/** A line a fight left in the story: the words the narrator read, and the rolls for the player. */
export function FightLine({ roll, text }: { roll: DiceRoll; text: string }) {
  const fight = roll.fight;
  if (!fight) return <>{text}</>;
  const because = fightBecause(fight);
  const why = because.length > 0 && <span className="fine book-because"> {because.join(" ")}</span>;
  if (fight.type === "start") {
    return (
      <Told
        dice={
          <>
            <span className="book-numbers">
              {fight.fighters.map((f) => (
                <span key={f.personId}>{initiativeNumbers(f)} </span>
              ))}
            </span>
            {why}
          </>
        }
      >
        A fight begins.
        <ol className="fight-order" aria-label="The order they act in">
          {fight.fighters.map((f) => (
            <li key={f.personId} data-first={f.personId === fight.turn ? "" : undefined}>
              {f.name}
              {f.personId === fight.turn && <span className="fine"> goes first</span>}
            </li>
          ))}
        </ol>
        {fight.skipped.length > 0 && <p>{skippedWords(fight.skipped)}</p>}
        {roll.inspired && <p>{againWords(roll.inspired)}</p>}
        {roll.mended && <p data-mended>{mendWords(roll.mended)}</p>}
      </Told>
    );
  }
  const numbers = fightNumbers(fight);
  if (numbers) {
    return (
      <Told
        dice={
          <>
            <span className="book-numbers">{numbers}</span>
            {why}
          </>
        }
      >
        {text}
      </Told>
    );
  }
  const save = roll.book && roll.stood ? eventNumbers(roll.book, roll.stood) : "";
  // Whose turn it is stands out from what was said before it.
  const turn = fight.type === "turn" ? turnOf(fight.who) : "";
  const lead = turn !== "" && text.endsWith(turn) ? text.slice(0, -turn.length) : null;
  return (
    <>
      {lead === null ? (
        text
      ) : (
        <>
          {lead}
          <b>{turn}</b>
        </>
      )}
      {save && <span className="fine book-numbers"> {save}.</span>}
    </>
  );
}
