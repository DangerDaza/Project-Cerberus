// A fight's own screen, in a world played the Full way. Both sides with how
// they stand, what has happened, and what the one whose turn it is can do:
// press a move, then press whom it is for. The enemies' turns are played by
// the app, one after another, slowly enough to follow. The server rolls and
// keeps everything; this only asks and shows.

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { attacksOf, damageWords, howOf, type AttackRequest } from "../../shared/rulebook-attack.ts";
import { classStateOf } from "../../shared/rulebook-classes.ts";
import type { OpponentsRequest } from "../../shared/rulebook-encounter.ts";
import { OUTCOMES, TALK_MOST, type FightRequest, type FightState, type Fighter, type Outcome, type Side } from "../../shared/rulebook-fight.ts";
import type { StandingView } from "../../shared/rulebook-full.ts";
import { plainSheet, signed, type RulebookPlay } from "../../shared/rulebook-play.ts";
import type { CastRequest, CastingView, SpellView } from "../../shared/rulebook-spells.ts";
import { strikeTicks } from "../../shared/rulebook-strikes.ts";
import type { UseRequest } from "../../shared/rulebook-classes.ts";
import type { PlayState, StoryMessage } from "../../shared/types.ts";
import { EventMessage } from "../play/Transcript.tsx";
import { StoryText } from "../play/StoryText.tsx";
import { FullWord } from "../full.tsx";
import { cx } from "../lib.ts";
import { Face } from "../pictures.tsx";
import { Button, Spinner } from "../ui.tsx";
import { AttackForm } from "./Attack.tsx";
import { CastForm, HeldNote } from "./Cast.tsx";
import { FeaturesForm } from "./Features.tsx";
import { FightForm } from "./Fight.tsx";

/** How long a turn the app plays waits, so that the one before it can be read. */
const PLAY_AFTER_MS = 1000;
/** The first one waits for the red to be off the screen as well. */
const PLAY_FIRST_MS = 1900;

export interface FightActions {
  fight: (input: FightRequest) => Promise<boolean>;
  attack: (input: AttackRequest) => Promise<boolean>;
  cast: (input: CastRequest) => Promise<boolean>;
  use: (input: UseRequest) => Promise<boolean>;
  opponents: (input: OpponentsRequest) => Promise<boolean>;
  talk: (text: string) => Promise<boolean>;
  back: () => Promise<boolean>;
  finish: (outcome: Outcome, words: string) => Promise<boolean>;
}

type Move = "attack" | "cast" | "features" | "more" | "end" | "attack-form" | "cast-form" | null;

const SIDE_HEAD: Record<Side, string> = { with: "With you", against: "Against you" };

/** "Bloodied: badly hurt" is "Badly hurt" on a card. */
const cardWords = (s: StandingView | undefined): string => {
  if (!s) return "No longer here";
  const words = s.words.replace(/^(?:Bloodied|down): /, "");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A turn passing with nothing more to say about it. The cards show whose turn it is. */
const onlyPasses = (m: StoryMessage): boolean => {
  const f = m.dice?.fight;
  return f?.type === "turn" && !f.fresh && f.skipped.length === 0 && !f.note && !m.dice?.book;
};

/** An attack in as few words as it takes. The whole of the roll is in the story's own line, under "Blow by blow". */
function Blow({ message: m, newest }: { message: StoryMessage; newest: boolean }) {
  const roll = m.dice!;
  const a = roll.attack!;
  const die = a.mode === "advantage" ? Math.max(...a.dice) : a.mode === "disadvantage" ? Math.min(...a.dice) : (a.dice[0] ?? 0);
  const after = roll.stood?.after;
  const fell = after && after.state !== "up" && roll.stood?.before.state === "up" ? ` ${a.target} ${after.state === "dead" ? "is dead" : "goes down"}.` : "";
  return (
    <p className="beat event-line book-line" data-age={newest ? 0 : 1} data-attack={a.hit ? (a.crit ? "crit" : "hit") : "miss"}>
      <b>{a.who}</b> {a.hit ? (a.crit ? "lands a critical hit on" : "hits") : "misses"} <b>{a.target}</b> with {a.name}.{fell}
      <span className="fine book-numbers">
        {" "}
        Rolled {die}, {die + a.bonus - a.penalty} against {a.ac}.{a.hit && a.damage.length > 0 && ` ${a.damage.map((d) => `${d.total}${d.kind ? ` ${d.kind}` : ""}`).join(" and ")} damage.`}
      </span>
      <HeldNote roll={roll} />
    </p>
  );
}

/** The lines of the fight that is on: everything since it began. */
function linesOf(messages: readonly StoryMessage[]): StoryMessage[] {
  const from = messages.findLastIndex((m) => m.dice?.fight?.type === "start");
  return from < 0 ? [] : messages.slice(from);
}

export function FightScreen({
  worldId,
  state,
  book,
  fight,
  busy,
  storyHref,
  actions,
  notices,
}: {
  worldId: string;
  state: PlayState;
  book: RulebookPlay;
  fight: FightState;
  /** The narrator is writing: nothing can be done in the fight meanwhile. */
  busy: boolean;
  storyHref: string;
  actions: FightActions;
  notices: ReactNode;
}) {
  const [move, setMove] = useState<Move>(null);
  const [working, setWorking] = useState<"" | "move" | "talk" | "finish">("");
  const [line, setLine] = useState("");
  const [attackName, setAttackName] = useState("");
  const [thrown, setThrown] = useState(false);
  const [extras, setExtras] = useState<Record<string, boolean>>({});
  const [spellName, setSpellName] = useState("");
  const [slot, setSlot] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [words, setWords] = useState("");
  /** The turn the app could not play, so that it is not tried over and over. */
  const [stuck, setStuck] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  const standing = book.standing ?? [];
  const stands = (id: number): StandingView | undefined => standing.find((s) => s.personId === id);
  const up = (id: number): boolean => stands(id)?.standing.state === "up";
  const now = fight.fighters.find((f) => f.personId === fight.turn);
  const own = fight.fighters.find((f) => f.own);
  const mine = now?.side === "with";
  const canMove = mine && up(fight.turn);
  const fallen = (side: Side): boolean => !fight.fighters.some((f) => f.side === side && up(f.personId));
  const over: Outcome | null = fallen("against") ? "won" : fallen("with") ? "lost" : null;
  const turnKey = `${fight.round}/${fight.turn}`;
  const lines = linesOf(state.messages);
  const shown = lines.filter((m) => !onlyPasses(m));
  const held = busy || working !== "";
  const begun = lines[0]?.dice?.fight;
  const why = begun?.type === "start" ? (begun.why ?? "") : "";
  const before = lines[0] ? state.messages.slice(0, state.messages.indexOf(lines[0])).findLast((m) => m.role === "narrator") : undefined;

  // Whether whoever's turn it is has done something with it already: then the next thing is to end it.
  const lastTurn = lines.findLastIndex((m) => m.dice?.fight?.type === "turn" || m.dice?.fight?.type === "start");
  const acted = lines.slice(lastTurn + 1).some((m) => m.dice?.attack?.personId === fight.turn || m.dice?.cast?.personId === fight.turn || m.dice?.use);

  const act = useCallback((kind: "move" | "talk" | "finish", run: () => Promise<boolean>): Promise<boolean> => {
    setWorking(kind);
    return run().then((ok) => {
      setWorking("");
      return ok;
    });
  }, []);

  // A new turn starts with nothing pressed.
  useEffect(() => {
    setMove(null);
    setPicked([]);
    setSpellName("");
    setAttackName("");
    setThrown(false);
    setExtras({});
    setSlot(0);
  }, [turnKey]);

  // The enemies' turns. They wait while something is being said or written.
  const typing = line.trim() !== "";
  const { fight: ask } = actions;
  const plays = !!now && !mine && !over && !held && !typing && move === null && stuck !== turnKey;
  useEffect(() => {
    if (!plays) return;
    const timer = window.setTimeout(
      () => {
        first.current = false;
        void act("move", () => ask({ do: "play", personId: fight.turn })).then((ok) => {
          if (!ok) setStuck(turnKey);
        });
      },
      first.current ? PLAY_FIRST_MS : PLAY_AFTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [plays, turnKey, fight.turn, ask, act]);

  // The newest line is always in sight.
  const count = state.messages.length;
  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, move, working]);

  // Esc puts back whatever was pressed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !e.defaultPrevented) setMove(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const close = useCallback(() => setMove(null), []);

  // ---- an attack ---------------------------------------------------------------------
  const sheet = book.sheets[fight.turn] ?? plainSheet();
  const attacks = attacksOf(sheet);
  const attack = attacks.find((a) => a.name === attackName) ?? attacks[0]!;
  const how = howOf(attack, thrown ? "ranged" : "melee");
  const caster: CastingView | undefined = (book.casting ?? []).find((c) => c.personId === fight.turn);
  const usesOfTurn = (book.uses ?? []).find((u) => u.personId === fight.turn);
  const ticks = strikeTicks(classStateOf(sheet), usesOfTurn?.on.map((o) => o.id) ?? [], how, { attack: attack.name, holding: caster?.holding ?? "" });
  const ticked = ticks.filter((t) => extras[t.id] ?? t.start);

  // ---- a spell -----------------------------------------------------------------------
  const spells = caster?.spells ?? [];
  const spell = spells.find((s) => s.name === spellName);
  const slotsFor = (s: SpellView): number[] => [...new Set((caster?.slots ?? []).filter((x) => x.left > 0 && x.level >= s.level).map((x) => x.level))].sort((a, b) => a - b);
  const noneLeft = (s: SpellView): boolean => (s.how === "day" && s.left <= 0) || (s.how === "slot" && (s.free ?? 0) === 0 && slotsFor(s).length === 0);
  const free = !!spell && spell.how === "slot" && (spell.free ?? 0) > 0;
  const bySlot = !!spell && spell.how === "slot" && !free;
  const levels = spell && bySlot ? slotsFor(spell) : [];
  const slotNow = levels.includes(slot) ? slot : (levels[0] ?? 0);
  const rolls = spell?.effect && spell.effect.when === "cast" ? spell.effect : null;
  /** One press on somebody casts it: a spell attack goes at one person. Every other spell gathers whom it is for first. */
  const atOnce = !!rolls?.attack;

  const castAt = (targets: number[]): void => {
    if (!spell) return;
    void act("move", () => actions.cast({ personId: fight.turn, spell: spell.name, slot: bySlot ? slotNow : 0, targets, free })).then((ok) => {
      if (ok) setMove(null);
      setPicked([]);
    });
  };

  // ---- whom a press on somebody is for ---------------------------------------------------
  const dead = (id: number): boolean => stands(id)?.standing.state === "dead" || !stands(id);
  const aim = (f: Fighter): (() => void) | undefined => {
    if (!canMove || held) return undefined;
    // With nothing pressed, a press on an enemy who stands is an attack with what is in hand.
    if (move === "attack" || (move === null && f.side === "against" && !acted && up(f.personId))) {
      if (f.personId === fight.turn || dead(f.personId) || (move === "attack" && f.side === "with")) return undefined;
      return () =>
        void act("move", () =>
          actions.attack({ personId: fight.turn, targetId: f.personId, attack: attack.name, how, extras: ticked.map((t) => (t.kinds ? `${t.id}:${t.kinds[0]}` : t.id)) }),
        ).then((ok) => {
          if (ok) setMove(null);
        });
    }
    if (move === "cast" && spell) {
      if (dead(f.personId)) return undefined;
      if (atOnce) return f.personId === fight.turn ? undefined : () => castAt([f.personId]);
      return () => setPicked((p) => (p.includes(f.personId) ? p.filter((x) => x !== f.personId) : [...p, f.personId]));
    }
    return undefined;
  };

  const say = (e: FormEvent): void => {
    e.preventDefault();
    const text = line.trim();
    if (!text || held) return;
    void act("talk", () => actions.talk(text)).then((ok) => {
      if (ok) setLine("");
    });
  };
  const finish = (outcome: Outcome): void => void act("finish", () => actions.finish(outcome, words));

  const team = fight.fighters.filter((f) => f.side === "with" && !f.own && up(f.personId));
  const card = (f: Fighter): ReactNode => {
    const s = stands(f.personId);
    const press = aim(f);
    const share = s ? Math.max(0, Math.min(1, s.standing.hp / Math.max(1, s.max))) : 0;
    const chosen = move === "cast" && picked.includes(f.personId);
    const inside = (
      <>
        <Face worldId={worldId} person={state.people.find((p) => p.id === f.personId)} name={f.name} />
        <span className="fighter-body">
          <span className="fighter-name">{f.name}</span>
          <span className="fighter-bar" aria-hidden="true">
            <span style={{ width: `${share * 100}%` }} />
          </span>
          <span className="fighter-words">
            {cardWords(s)}
            {s && f.side === "with" && (
              <span className="fighter-hp">
                {" "}
                {s.standing.hp} of {s.max}
                {s.standing.temp > 0 && `, and ${s.standing.temp} more`}
              </span>
            )}
          </span>
        </span>
      </>
    );
    const shared = {
      className: cx("fighter", !up(f.personId) && "fighter-down"),
      "data-fighter-card": f.name,
      "data-turn": f.personId === fight.turn ? "true" : undefined,
      "data-aim": press ? "" : undefined,
    };
    return (
      <li key={f.personId}>
        {press ? (
          <button type="button" {...shared} aria-pressed={move === "cast" && !atOnce ? chosen : undefined} onClick={press}>
            {inside}
          </button>
        ) : (
          <div {...shared}>{inside}</div>
        )}
      </li>
    );
  };
  const side = (which: Side): ReactNode => (
    <section className="fight-side" data-side={which} aria-label={SIDE_HEAD[which]}>
      <h2>{SIDE_HEAD[which]}</h2>
      <ul>{fight.fighters.filter((f) => f.side === which).map(card)}</ul>
    </section>
  );

  // ---- the words over the buttons --------------------------------------------------------
  const whose = !now ? "" : now.own ? "Your turn" : `${now.name}'s turn`;
  const hint = ((): string => {
    if (busy) return "The narrator is still writing.";
    if (working === "finish") return "The fight is being told in short.";
    if (over === "won") return "Nobody against you is still standing.";
    if (over === "lost") return "Nobody on your side is still standing.";
    if (!mine) return typing ? "They wait until you have said it." : stuck === turnKey ? "The app could not play this turn." : "They make their move.";
    if (!canMove) return now?.own ? "You are down. End your turn." : "They are down.";
    if (move === "attack") return "Press whom to attack.";
    if (move === "cast" && spell) return atOnce ? "Press whom to cast it at." : rolls ? "Press everyone it is for, then cast it." : "Press whom it is for, if anyone, then cast it.";
    if (move === "cast") return "Which spell?";
    if (acted) return "End the turn, or do something more with it.";
    return now?.own ? "What do you do?" : "Choose for them, or let them decide.";
  })();

  const pressed = (m: Move): (() => void) => () => setMove(move === m ? null : m);
  const endTurn = (primary: boolean): ReactNode => (
    <Button look={primary ? "primary" : undefined} disabled={held} onClick={() => void act("move", () => ask({ do: "next", personId: fight.turn }))} data-end-turn>
      End turn
    </Button>
  );

  const moves = ((): ReactNode => {
    if (over) {
      return (
        <div className="fight-moves">
          <Button look="primary" disabled={held} onClick={() => finish(over)} data-fight-finish={over}>
            {over === "won" ? "Back to the story" : "See what comes of it"}
          </Button>
          <Button disabled={held} onClick={pressed("end")} aria-pressed={move === "end"}>
            Say how it ended
          </Button>
        </div>
      );
    }
    if (!mine) {
      return stuck === turnKey ? (
        <div className="fight-moves">
          <Button look="primary" disabled={held} onClick={() => setStuck("")}>
            Try again
          </Button>
          {endTurn(false)}
        </div>
      ) : null;
    }
    if (!canMove) return <div className="fight-moves">{endTurn(true)}</div>;
    return (
      <div className="fight-moves">
        <Button look={acted || (move !== null && move !== "attack") ? undefined : "primary"} disabled={held} aria-pressed={move === "attack"} onClick={pressed("attack")}>
          Attack
        </Button>
        {spells.length > 0 && (
          <Button disabled={held} aria-pressed={move === "cast"} onClick={pressed("cast")}>
            Cast
          </Button>
        )}
        {(usesOfTurn?.actions.length ?? 0) > 0 && (
          <Button disabled={held} aria-pressed={move === "features"} onClick={pressed("features")}>
            Features
          </Button>
        )}
        {!now?.own && !acted && (
          <Button disabled={held} onClick={() => void act("move", () => ask({ do: "play", personId: fight.turn }))}>
            Let them decide
          </Button>
        )}
        {endTurn(acted)}
      </div>
    );
  })();

  /** What a pressed move needs to know before it is aimed. */
  const choices = ((): ReactNode => {
    if (move === "attack" && canMove) {
      return (
        <div className="fight-choices" role="group" aria-label="With what">
          {attacks.map((a) => (
            <button key={a.name} type="button" className="fight-choice" aria-pressed={a === attack} onClick={() => setAttackName(a.name)}>
              <b>{a.name}</b>
              <span>
                {signed(a.bonus)} to hit, {damageWords(a.damage)}
              </span>
            </button>
          ))}
          {attack.reach === "either" && (
            <button type="button" className="fight-choice" aria-pressed={thrown} onClick={() => setThrown(!thrown)}>
              <b>From a distance</b>
              <span>Thrown or shot</span>
            </button>
          )}
          {ticks.map((t) => (
            <button key={t.id} type="button" className="fight-choice" title={t.says} aria-pressed={ticked.includes(t)} onClick={() => setExtras({ ...extras, [t.id]: !(extras[t.id] ?? t.start) })}>
              <b>{t.name}</b>
              <span>{t.kinds ? t.kinds[0] : "From their class"}</span>
            </button>
          ))}
          <button type="button" className="fight-choice fight-choice-more" onClick={() => setMove("attack-form")}>
            Cover, range and the rest
          </button>
        </div>
      );
    }
    if (move === "cast" && canMove) {
      return (
        <div className="fight-choices" role="group" aria-label="Which spell">
          {spells.map((s) => (
            <button
              key={s.name}
              type="button"
              className="fight-choice"
              disabled={noneLeft(s)}
              aria-pressed={s === spell}
              title={s.meta}
              onClick={() => {
                setSpellName(s.name);
                setPicked([]);
              }}
            >
              <b>{s.name}</b>
              <span>{noneLeft(s) ? "None left" : s.level === 0 ? "Cantrip" : `Level ${s.level}`}</span>
            </button>
          ))}
          <button type="button" className="fight-choice fight-choice-more" onClick={() => setMove("cast-form")}>
            Rituals and the rest
          </button>
          {spell && (levels.length > 1 || !atOnce) && (
            <div className="fight-cast">
              {levels.length > 1 && (
                <select aria-label="Spell slot" value={slotNow} onChange={(e) => setSlot(Number(e.target.value))}>
                  {levels.map((l) => (
                    <option key={l} value={l}>
                      Level {l} slot
                    </option>
                  ))}
                </select>
              )}
              {!atOnce && (
                <Button look="primary" disabled={held || (!!rolls && picked.length === 0)} onClick={() => castAt(picked)}>
                  Cast {spell.name}
                </Button>
              )}
            </div>
          )}
        </div>
      );
    }
    if (move === "end") {
      return (
        <div className="fight-end" role="group" aria-label="How it ended">
          <label className="field">
            <span className="field-label">How did it end? In your own words, or leave it empty</span>
            <textarea rows={2} maxLength={300} value={words} onChange={(e) => setWords(e.target.value)} disabled={held} />
          </label>
          <div className="fight-moves">
            {OUTCOMES.map((o) => (
              <Button key={o.id} disabled={held} onClick={() => finish(o.id)} data-fight-finish={o.id}>
                {o.label}
              </Button>
            ))}
          </div>
        </div>
      );
    }
    return null;
  })();

  const form = ((): ReactNode => {
    if (held) return null;
    if (move === "attack-form") return <AttackForm book={book} onAttack={actions.attack} onClose={close} />;
    if (move === "cast-form") return <CastForm book={book} onCast={actions.cast} onClose={close} />;
    if (move === "features") return <FeaturesForm book={book} onUse={actions.use} onClose={close} />;
    if (move === "more") return <FightForm book={book} onDo={actions.fight} onOpponents={actions.opponents} onClose={close} />;
    return null;
  })();

  return (
    <div className="fight pressable" data-fight-screen data-whose={over ? "over" : mine ? "with" : "against"}>
      <header className="fight-top">
        <h1>{why ? why.charAt(0).toUpperCase() + why.slice(1) : "A fight"}</h1>
        <span className="fight-count">Round {fight.round}</span>
        <FullWord />
        <a href={storyHref}>The story</a>
      </header>
      {side("with")}
      {side("against")}
      <div className="fight-log" ref={log}>
        {form ?? (
          <div role="log" aria-label="What has happened">
            {before && (
              <article className="msg msg-narrator" data-age="0">
                <StoryText text={before.text} worldId={worldId} people={state.people} knownNames={state.people.map((p) => p.name)} />
              </article>
            )}
            {shown.map((m, i) =>
              m.dice?.attack ? (
                <Blow key={m.id} message={m} newest={i === shown.length - 1} />
              ) : m.role === "event" ? (
                <EventMessage key={m.id} message={m} seq={1} age={i === shown.length - 1 ? 0 : 1} />
              ) : (
                <article key={m.id} className="msg msg-narrator" data-age="0">
                  <StoryText text={m.text} worldId={worldId} people={state.people} knownNames={state.people.map((p) => p.name)} />
                </article>
              ),
            )}
          </div>
        )}
      </div>
      <main className="fight-does-now">
        <p className="fight-turn" aria-live="polite">
          <b data-fight-turn>{over ? (over === "won" ? "It is over" : "You are beaten") : whose}</b> <span>{hint}</span>
          {(working === "finish" || working === "talk") && <Spinner label={working === "talk" ? "They are answering" : "Telling it"} />}
        </p>
        {choices}
        {move !== "end" && moves}
        {team.length > 0 && (
          <form className="fight-talk" onSubmit={say}>
            <input type="text" aria-label="Say something to your team" placeholder="Say something to your team" maxLength={TALK_MOST} value={line} onChange={(e) => setLine(e.target.value)} disabled={working === "talk" || working === "finish" || busy} enterKeyHint="send" />
            <Button type="submit" disabled={held || !line.trim()}>
              Say it
            </Button>
          </form>
        )}
        <div className="fight-less">
          <Button look="quiet" small disabled={held || !lines.some((m) => m.dice?.talk || m.dice?.attack || m.dice?.cast || m.dice?.use || m.dice?.fight?.type === "turn")} onClick={() => void act("move", actions.back)}>
            Take it back
          </Button>
          <Button look="quiet" small disabled={held} aria-pressed={move === "more"} onClick={pressed("more")}>
            Who is in it
          </Button>
          {!over && own && (
            <Button look="quiet" small disabled={held} aria-pressed={move === "end"} onClick={pressed("end")}>
              End the fight
            </Button>
          )}
        </div>
      </main>
      {notices}
    </div>
  );
}
