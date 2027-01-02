// A fight's own screen, in a world played the Full way. Both sides with how
// they stand, what has happened, and what the one whose turn it is can do:
// press a move, then press whom it is for. The enemies' turns are played by
// the app, one after another, slowly enough to follow. The server rolls and
// keeps everything; this only asks and shows.

import { STORM_DOES, STORM_TICK } from "../../shared/rulebook-storm.ts";
import { DOUSE, douseDoes, onFire } from "../../shared/rulebook-fire.ts";
import { COMPULSION, DRIVES, EYEBITE, sizeNow, sleepOf } from "../../shared/rulebook-mind.ts";
import { gapOf, heightOf, HIGHEST, LIFT_FEET, liftedAlready, liftedBy, flightOf, goesBy, passesOver } from "../../shared/rulebook-aloft.ts";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { UNARMED, attacksOf, damageWords, howOf, type Attack, type AttackRequest } from "../../shared/rulebook-attack.ts";
import { classStateOf, retaliates } from "../../shared/rulebook-classes.ts";
import type { InspireRequest } from "../../shared/rulebook-inspire.ts";
import type { OpponentsRequest } from "../../shared/rulebook-encounter.ts";
import { QUICK_ATTACK, chainTicks, chainWhy, hasChain, isInvested } from "../../shared/rulebook-familiar.ts";
import { OUTCOMES, TALK_MOST, ledBy, type FightRequest, type FightState, type Fighter, type Outcome, type Side } from "../../shared/rulebook-fight.ts";
import { solidSays, traitOf } from "../../shared/rulebook-traits.ts";
import { canRun, canSlip, castWhy, comesOut, hurtsSays, lastMoved, leapTo, spellFeet, standOf, strikePlan, waysOf, wayTo, type StrikePlan, type WalkRequest, type Way } from "../../shared/rulebook-board.ts";
import { coverOf, SQUARE_FEET, feetApart, freeNear, keyOf, overlap, sameSquare, squaresApart, wideOf, type AreaAt, type Square, type Stand } from "../../shared/rulebook-map.ts";
import { slowedBy, stanceOf, TELL_MOST } from "../../shared/rulebook-tell.ts";
import { isPhantasm, phantasmOf, struckAlready } from "../../shared/rulebook-phantasm.ts";
import { bodyOf } from "../../shared/rulebook-possess.ts";
import { SLIP_FEET, UNBOUND, outOfReach, outside, unboundOf, walksThere } from "../../shared/rulebook-wards.ts";
import { cutDoes, cutPress, webOn } from "../../shared/rulebook-web.ts";
import { STANCH, stanchDoes, woundOn } from "../../shared/rulebook-wound.ts";
import { isBead } from "../../shared/rulebook-bead.ts";
import { lostWhy } from "../../shared/rulebook-drops.ts";
import { GRABS, grabWhy, handsWhy, heldBy, holding, type Grab, type GrabRequest } from "../../shared/rulebook-grapple.ts";
import { HELP, HELP_DOES } from "../../shared/rulebook-help.ts";
import { BERRY_DOES, berryFrom, berryMay } from "../../shared/rulebook-berries.ts";
import { hasFeature } from "../../shared/rulebook-features.ts";
import { HIDE, hideCost, hideDoes } from "../../shared/rulebook-hide.ts";
import { SEARCH, searchDoes } from "../../shared/rulebook-search.ts";
import { READY, READY_DOES, readyNote } from "../../shared/rulebook-ready.ts";
import { ReadyChoices, type ReadyAsk } from "./ReadyChoices.tsx";
import { areaOf, hurtsDice, standsIn, steersBonus, walkCosts, walkShort } from "../../shared/rulebook-area.ts";
import { lampNamed, lampsOf } from "../../shared/rulebook-lamps.ts";
import { areaAt, areaCast, areaWords, bestArea, isAimed, isCaught, laidWhy, spellArea, spillArea, spillWhy, squaresIn } from "../../shared/rulebook-zone.ts";
import { spillOf } from "../../shared/rulebook-spills.ts";
import { INK } from "../../shared/rulebook-ink.ts";
import { spellLeaves } from "../../shared/rulebook-spell-leaves.ts";
import { breakButton, breakTakes, breakable, breakRule, breakSure, freeable, midst, mundane } from "../../shared/rulebook-breakfree.ts";
import { DETACH_FEET, clingsTo } from "../../shared/rulebook-clings.ts";
import { swallowedIn } from "../../shared/rulebook-swallow.ts";
import { SWAPS, canSwap, isCrossbow, isRangedWeapon, masteryOf, propertiesOf } from "../../shared/rulebook-mastery.ts";
import { attackCost, attacksWith, cantripCost, feetLeft, isLong, lastStriker, missing, noneWords, oneWords, slowWords, spellCost, strikeAtBlow, toldWords, turnsLeft, warcastCost } from "../../shared/rulebook-turn.ts";
import { commandHint } from "../../shared/rulebook-command.ts";
import { vitalsOf, type HpRequest, type StandingView } from "../../shared/rulebook-full.ts";
import { bookCondition, plainSheet, signed, tiredFeet, tiredWords, type RulebookPlay } from "../../shared/rulebook-play.ts";
import type { CastRequest, CastingView, SpellView } from "../../shared/rulebook-spells.ts";
import { OWN, SPARE, commandsQuick, strikeOrders, isAnswer, ownAnswers, ownGiven, ownShot, ownTicks, purseOf } from "../../shared/rulebook-subplay.ts";
import { GAZE_FEET, SPEED_ZERO, gazedBy, givenWords, lastingAmount, lastingOf, lastingSprint, type Given } from "../../shared/rulebook-lasting.ts";
import { takingHold } from "../../shared/rulebook-proof.ts";
import { quickOf } from "../../shared/rulebook-quick.ts";
import { heldWords, type MendRequest } from "../../shared/rulebook-mend.ts";
import { hitsNow } from "../../shared/rulebook-hits.ts";
import { SNEAK } from "../../shared/rulebook-sneak.ts";
import { giftTick, giftsLeft, hitDiceOf, startsOn, strikeTicks } from "../../shared/rulebook-strikes.ts";
import { casterScene, honedAttack, honedOn } from "../../shared/rulebook-spell-weapons.ts";
import { heatedBy, letGoOf } from "../../shared/rulebook-heat-metal.ts";
import { WAITS_KEEPS, goesOn, goesWords, type GoesOn } from "../../shared/rulebook-goes-on.ts";
import { droppedThisTurn, plainName } from "../../shared/rulebook-held.ts";
import { NO_META, distantRange, metaAsked } from "../../shared/rulebook-metamagic.ts";
import { cardOnWords, cardsOn, givenShort } from "../../shared/rulebook-short.ts";
import { SEEN_KEEPS } from "../../shared/rulebook-sight.ts";
import { kindKeeps, kindRule } from "../../shared/rulebook-kind.ts";
import { hitFor, noHitShort, onHit, onHitKeeps, wrongHit } from "../../shared/rulebook-on-hit.ts";
import type { ActionView, UseRequest } from "../../shared/rulebook-classes.ts";
import type { AnswerRequest } from "../../shared/rulebook-answers.ts";
import type { PlayState, StoryMessage } from "../../shared/types.ts";
import { EventMessage } from "../play/Transcript.tsx";
import { StoryText } from "../play/StoryText.tsx";
import { FullWord } from "../full.tsx";
import { cx } from "../lib.ts";
import { follows, spotOf, type Spot } from "../play/away.ts";
import { Face } from "../pictures.tsx";
import { useLayers } from "../leaving.tsx";
import { Button, Fold, Spinner } from "../ui.tsx";
import { useSidePanel } from "./sidePanel.ts";
import { AttackForm } from "./Attack.tsx";
import { CastForm } from "./Cast.tsx";
import { InspireStrip } from "./Inspire.tsx";
import { mendRequest, mendRows } from "./Mend.tsx";
import { CARRIED } from "../../shared/rulebook-carried.ts";
import { FeaturesForm } from "./Features.tsx";
import { FightForm } from "./Fight.tsx";
import { isDungeonGround } from "../../shared/dungeon.ts";
import { FightMap, GroundForm, LightForm, shortNames, type Lit, type Token } from "./FightMap.tsx";
import { useSpellWords } from "./spellWords.ts";
import { ChoiceSelect, EachChoice, choiceFor, choicesFor } from "./SpellChoice.tsx";
import { MASTERY_WORDS, selfCastWhy } from "../../shared/rulebook-picks.ts";

/** Whether a finger does the pressing. */
const FINGERS = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
/** The Metamagic options that ask something besides (who is kept safe, whose saving throw, which damage type): they are on the whole Cast form. */
const SAID: readonly string[] = ["careful-spell", "heightened-spell", "transmuted-spell"];
/** What was spilled and an octopus's ink lie where they were let go, and whoever let go of them keeps nothing up. */
const liesLoose = (g: Given): boolean => g.what === "lays" && (g.source === INK || spillOf(g.source) !== undefined);

/** How long a turn the app plays waits, so that the one before it can be read. */
const PLAY_AFTER_MS = 1000;
/** The first one waits for the red to be off the screen as well. */
const PLAY_FIRST_MS = 1900;
/** Somebody on the player's side waits a little longer: that is the time there is to take their turn over. */
const PARTY_AFTER_MS = 2200;

export interface FightActions {
  fight: (input: FightRequest) => Promise<boolean>;
  /** Somebody walks to a square, in a fight on a map. */
  walk: (input: WalkRequest) => Promise<boolean>;
  attack: (input: AttackRequest) => Promise<boolean>;
  cast: (input: CastRequest) => Promise<boolean>;
  use: (input: UseRequest) => Promise<boolean>;
  /** Somebody is grabbed or shoved in place of a blow, gets free, or is let go. */
  grab: (input: GrabRequest) => Promise<boolean>;
  /** Something happens to somebody's Hit Points that the screen asks for by itself: a berry of Goodberry eaten. */
  hp: (input: HpRequest) => Promise<boolean>;
  /** A Reaction that answers the hit that just landed. */
  answer: (input: AnswerRequest) => Promise<boolean>;
  again: (input: InspireRequest) => Promise<boolean>;
  /** A roll that just failed is mended: a Bardic Inspiration die added, or the saving throw made again. */
  mend: (input: MendRequest) => Promise<boolean>;
  opponents: (input: OpponentsRequest) => Promise<boolean>;
  talk: (text: string) => Promise<boolean>;
  tell: (text: string) => Promise<boolean>;
  back: () => Promise<boolean>;
  finish: (outcome: Outcome, words: string) => Promise<boolean>;
}

type Move = "attack" | "cast" | "lay" | "ready" | "features" | "carried" | "more" | "end" | "attack-form" | "cast-form" | "ground" | "light" | null;

/** The moves whose form stands where the log is. */
const FORMS: readonly Move[] = ["attack-form", "cast-form", "features", "carried", "more", "ground", "light"];

const SIDE_HEAD: Record<Side, string> = { with: "With you", against: "Against you" };

/** "Bloodied: badly hurt" is "Badly hurt" on a card. */
const cardWords = (s: StandingView | undefined): string => {
  if (!s) return "No longer here";
  const words = s.words.replace(/^(?:Bloodied|down): /, "");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const COVER_SAYS = { none: "", half: "Half Cover: their Armor Class counts 2 higher", "three-quarters": "Three-Quarters Cover: their Armor Class counts 5 higher", total: "Total Cover" } as const;

const listOf = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** What the map says of a blow or a shot, before it is made. */
const planWords = (p: StrikePlan, nameOf: (id: number) => string): string => {
  if (p.problem) return p.problem;
  const past = [...new Set((p.way?.past ?? []).map((x) => nameOf(x.personId)))];
  return [
    p.way ? `Walks ${p.way.feet} feet, then strikes` : p.aim.close ? "Within reach" : `${p.aim.feet} feet away`,
    COVER_SAYS[p.aim.cover],
    p.aim.longRange ? "long range: Disadvantage" : "",
    p.aim.drags ? "under water: Disadvantage" : "",
    p.crowded ? "an enemy is beside them: Disadvantage" : "",
  ]
    .filter(Boolean)
    .join(", ")
    .concat((p.way?.into.length ?? 0) > 0 ? `, by way of ${listOf([...new Set(p.way!.into.map((x) => areaOf(x.source)))])}` : "")
    .concat(p.hurt ? `, taking ${p.hurt} on the way` : "")
    .concat(past.length > 0 ? `. ${listOf(past)} may strike first, as they leave their reach.` : ".");
};

/** A turn passing with nothing more to say about it. The cards show whose turn it is. */
const onlyPasses = (m: StoryMessage): boolean => {
  const f = m.dice?.fight;
  return f?.type === "turn" && !f.fresh && f.skipped.length === 0 && !f.note && !m.dice?.book;
};

/** The lines of the fight that is on: everything since it began. */
function linesOf(messages: readonly StoryMessage[]): StoryMessage[] {
  const from = messages.findLastIndex((m) => m.dice?.fight?.type === "start");
  return from < 0 ? [] : messages.slice(from);
}

/** What each of the choices on the screen does, to read before one is pressed. Named once, however many of them there are. */
function WhatEachDoes({ words }: { words: readonly (readonly [name: string, does: string])[] }) {
  const each = [...new Map(words.filter(([, does]) => does.trim() !== ""))];
  if (each.length === 0) return null;
  return (
    <Fold startsOpen={false} className="roll-fold fight-told" data-fight-told>
      <summary>What {each.length === 1 ? each[0]![0] : "each one"} does</summary>
      <ul className="told-words">
        {each.map(([name, does]) => (
          <li key={name}>
            <b>{name}.</b> {does}
          </li>
        ))}
      </ul>
    </Fold>
  );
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
  shut = false,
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
  /** The doors stand before it (doors/Doors.tsx): nobody takes their turn until they are open. */
  shut?: boolean;
}) {
  const [move, setMove] = useState<Move>(null);
  const [working, setWorking] = useState<"" | "move" | "talk" | "tell" | "finish">("");
  const [line, setLine] = useState("");
  const [attackName, setAttackName] = useState("");
  /** The companion whose attack was pressed, or 0 for whoever has the turn. */
  const [petId, setPetId] = useState(0);
  /** What an Unarmed Strike is to do in place of harm, once pressed. */
  const [hands, setHands] = useState<"grapple" | "prone" | "push" | "help" | "">("");
  /** Push, Sap or Slow in place of the weapon's own mastery: a Fighter's Tactical Master. */
  const [swap, setSwap] = useState("");
  const [thrown, setThrown] = useState(false);
  const [extras, setExtras] = useState<Record<string, boolean>>({});
  /** The damage type of a tick that offers some, once another than the first was pressed. */
  const [kinds, setKinds] = useState<Record<string, string>>({});
  /** Whom a swing that carries on is for. */
  const [secondId, setSecondId] = useState(0);
  const [spellName, setSpellName] = useState("");
  /** Divine Intervention is pressed: the level of the Cleric spells it shows. */
  const [godLevel, setGodLevel] = useState<number | null>(null);
  const [slot, setSlot] = useState(0);
  const [byPoints, setByPoints] = useState(false);
  /** Whether the spell chosen goes on a spell slot though a casting without one is left. Null: as it usually does. */
  const [onSlot, setOnSlot] = useState<boolean | null>(null);
  const [turned, setTurned] = useState(false);
  const [storm, setStorm] = useState<boolean | null>(null);
  /** The Metamagic options pressed for the spell about to be cast. */
  const [metaOn, setMetaOn] = useState<string[]>([]);
  /** A Warlock's Gaze of Two Minds: the turn in which the casting goes out from the other's space. */
  const [throughOn, setThroughOn] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  // What a spell's words have its caster choose: Guidance's skill, Resistance's damage type, Hex's ability.
  const [chosen, setChosen] = useState("");
  const [each, setEach] = useState<Record<number, string>>({});
  const [words, setWords] = useState("");
  /** The turn the app could not play, so that it is not tried over and over. */
  const [stuck, setStuck] = useState("");
  /** The hit the player chose to take, by its line: the enemy's turn goes on. */
  const [taken, setTaken] = useState(0);
  /** The failed roll the player chose to let stand, by its line. */
  const [stood, setStood] = useState(0);
  /** On a map: who walks, the square that was pressed, whether they slip away first, and who was pressed. */
  const [walkerId, setWalkerId] = useState(0);
  const [spot, setSpot] = useState<Square | null>(null);
  const [slips, setSlips] = useState(false);
  const [mark, setMark] = useState(0);
  /** Where a spell's area was put, and whom of those in it the caster had it for, or not, against what it is for by itself. */
  const [point, setPoint] = useState<Square | null>(null);
  /** What somebody is about to lay on the map out of their pack, and where it goes until another place is pressed. */
  const [laying, setLaying] = useState<{ personId: number; action: string; spill: string; at: AreaAt } | null>(null);
  const [other, setOther] = useState<number[]>([]);
  /** The turn in which whoever jumped in a blink walks on instead of saying where they are. */
  const [stays, setStays] = useState("");
  /** The turn of a companion's that the player makes for them. */
  const [byHand, setByHand] = useState("");
  /** What was just taken back ends in a turn the player makes, whoever's it is. */
  const undone = useRef(false);
  const log = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  const standing = book.standing ?? [];
  const stands = (id: number): StandingView | undefined => standing.find((s) => s.personId === id);
  const dead = (id: number): boolean => stands(id)?.standing.state === "dead" || !stands(id);
  const up = (id: number): boolean => stands(id)?.standing.state === "up";
  const now = fight.fighters.find((f) => f.personId === fight.turn);
  const own = fight.fighters.find((f) => f.own);
  const mine = now?.side === "with";
  const canMove = mine && up(fight.turn);
  // Whoever gets up again by themselves (a Troll) is down and not beaten.
  const fallen = (side: Side): boolean => !fight.fighters.some((f) => f.side === side && (up(f.personId) || stands(f.personId)?.wakes));
  // A hit that a Reaction can still answer waits for the player, and nothing is over until it is answered or taken:
  // Shield may turn the very blow that would have ended the fight.
  const offer = book.answer;
  const waits = !!offer && taken !== offer.messageId;
  // So does a roll that failed and can still be mended: the saving throw made again may be the one that keeps them standing.
  const mends = book.mend ?? [];
  const mending = !waits && mends.length > 0 && stood !== mends[0]!.messageId;
  const over: Outcome | null = waits || mending ? null : fallen("against") ? "won" : fallen("with") ? "lost" : null;
  // A Legendary Action is no turn, but what is played for it is asked for once as a turn is (docs/rulebook.md R252).
  const turnKey = `${fight.round}/${fight.turn}${fight.again ? "/again" : ""}${fight.legend ? `/${fight.legend.after}` : ""}`;
  const lines = linesOf(state.messages);
  const shown = lines.filter((m) => !onlyPasses(m));
  /** The ways the last to move took, for the map. */
  const came = useMemo(() => (book.map ? lastMoved(lines.map((m) => m.dice)) : []), [book.map, state.messages]);
  const blows = useMemo(() => lines.flatMap((m) => (m.dice?.attack ? [{ id: m.id, by: m.dice.attack.personId, to: m.dice.attack.targetId }] : [])), [state.messages]);
  /** Where the last spell went off, until something else is done. What stays there is on the map by itself. */
  const struck = useMemo(() => {
    const last = lines.findLast((m) => m.dice?.cast || m.dice?.attack || m.dice?.tell?.moved)?.dice;
    return book.map && last?.cast && last.board?.area && !book.map.zones.some((z) => z.source === last.cast!.spell) ? squaresIn(book.map.ground, last.board.area) : null;
  }, [book.map, state.messages]);
  const stance = stanceOf(lines.map((m) => m.dice));
  /** What somebody has had of what is once a turn, since the turn that is on began. */
  const had = hitsNow(lines.map((m) => m.dice)).used;
  /** What a line of this fight left on somebody until a turn comes round. */
  // What a spell left by the minute comes from the server: it may have been cast before this fight began.
  // A condition their own sheet keeps off somebody counts for nothing here either (docs/rulebook.md R115).
  const sheetKeeps = (id: number): readonly string[] | undefined => book.sheets[id]?.vitals?.proof;
  const fought = takingHold(lastingOf(lines.map((m) => m.dice)), sheetKeeps);
  const lasting = book.lasting ? [...book.lasting, ...fought.filter((g) => g.minutes === undefined && g.what !== "eaten" && (!g.lasts || g.what === "hp-max"))] : fought;
  const held = busy || working !== "";
  const begun = lines[0]?.dice?.fight;
  const why = begun?.type === "start" ? (begun.why ?? "") : "";
  const before = lines[0] ? state.messages.slice(0, state.messages.indexOf(lines[0])).findLast((m) => m.role === "narrator") : undefined;

  // Whether whoever's turn it is has done something with it already: then the next thing is to end it.
  const lastTurn = lines.findLastIndex((m) => m.dice?.fight?.type === "turn" || m.dice?.fight?.type === "start");
  const acted = lines.slice(lastTurn + 1).some((m) => m.dice?.attack?.personId === fight.turn || m.dice?.cast?.personId === fight.turn || m.dice?.use);

  const act = useCallback((kind: "move" | "talk" | "tell" | "finish", run: () => Promise<boolean>): Promise<boolean> => {
    setWorking(kind);
    return run().then((ok) => {
      setWorking("");
      return ok;
    });
  }, []);

  /** Something the player does with the turn that is on. A companion's is theirs to make from then on. */
  const byPlayer = (run: () => Promise<boolean>): Promise<boolean> => {
    setByHand(turnKey);
    return act("move", run);
  };
  // A companion's turn that was begun already when the screen opened was begun by the player.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current && acted && !waits) setByHand(turnKey);
    opened.current = true;
    if (!undone.current) return;
    undone.current = false;
    setByHand(turnKey);
  }, [turnKey, state.messages, acted, waits]);

  // A new turn starts with nothing pressed.
  useEffect(() => {
    setMove(null);
    setPicked([]);
    setSpellName("");
    setGodLevel(null);
    setAttackName("");
    setPetId(0);
    setHands("");
    setThrown(false);
    setExtras({});
    setKinds({});
    setSecondId(0);
    setSlot(0);
    setMetaOn([]);
    setChosen("");
    setEach({});
    setWalkerId(0);
  }, [turnKey]);
  const unpress = useCallback((): void => {
    setSpot(null);
    setMark(0);
    setSlips(false);
    setPoint(null);
    setOther([]);
  }, []);
  // What was pressed on the map holds until something has happened.
  const happened = state.messages.at(-1)?.id ?? 0;
  useEffect(unpress, [happened, turnKey, unpress]);

  // What is left of each turn.
  const leftOf = turnsLeft(lines.map((m) => m.dice), sheetKeeps, (id) => traitOf(book.sheets[id] ?? {}, "reactive") !== undefined);
  /** Blows for a Reaction at an enemy who runs, or who moves away because a command told them to, whoever's turn it is. */
  const chances = [...stance.ran].flatMap(([gone, past]) =>
    fight.fighters.flatMap((f) => {
      const blow = attacksOf(book.sheets[f.personId] ?? plainSheet()).find((a) => a.reach !== "ranged");
      const at = stands(gone);
      return f.side === "with" && !book.sheets[f.personId]?.familiar && past.has(f.personId) && up(f.personId) && up(gone) && blow && at && leftOf(f.personId).reaction ? [{ by: f, blow, at: { personId: gone, name: at.name }, words: "as they run", tick: null }] : [];
    }),
  );
  // An enemy who follows a command moved out of somebody's reach in their own turn (docs/rulebook.md R104): the turn
  // waits for the blow that may follow them, or for the player to let them go.
  const flees = !mine && chances.some((c) => c.at.personId === fight.turn);

  // The enemies' turns. They wait while something is being said or written.
  const typing = line.trim() !== "";
  const { fight: ask } = actions;
  // Whoever fights beside the player takes their own turn, unless the player takes it over or has begun it for them.
  const decides = !!now && mine && !now.own && book.partyActs === true && byHand !== turnKey;
  const plays = !!now && (!mine || decides) && !over && !waits && !mending && !held && !typing && move === null && stuck !== turnKey && !flees && !shut;
  useEffect(() => {
    if (!plays) return;
    const timer = window.setTimeout(
      () => {
        first.current = false;
        void act("move", () => ask({ do: "play", personId: fight.turn })).then((ok) => {
          if (!ok) setStuck(turnKey);
        });
      },
      mine ? PARTY_AFTER_MS : first.current ? PLAY_FIRST_MS : PLAY_AFTER_MS,
    );
    return () => window.clearTimeout(timer);
  }, [plays, mine, turnKey, fight.turn, ask, act]);

  // The newest line stays in sight for as long as the log stands at its foot. Scrolled up to read, it is left alone.
  // A form that opens in the log's place is shown from its top, and the log comes back at its foot.
  const count = state.messages.length;
  const inForm = !held && FORMS.includes(move);
  const foot = useRef(true);
  const logSpot = useRef<Spot>({ top: 0, most: 0 });
  useLayoutEffect(() => {
    if (inForm && log.current) log.current.scrollTop = 0;
    foot.current = true;
  }, [inForm]);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el || inForm) return;
    if (foot.current) el.scrollTop = el.scrollHeight;
    logSpot.current = spotOf(el);
  }, [count, move, working, inForm]);

  // On a phone, in a fight on a map, what has happened is a panel beyond the right edge (docs/rulebook.md R191).
  const chatBox = useRef<HTMLDivElement>(null);
  const chat = useSidePanel(chatBox, () => !!book.map && !inForm && window.matchMedia("(max-width: 900px)").matches, ".fight-map");
  const { setOpen: setChat } = chat;
  const reading = chat.open && !!book.map && !inForm;
  // The phone's Back puts it away first.
  useLayers(reading ? 1 : 0, () => setChat(false));
  /** The newest line there was when the panel was last looked at. */
  const [seen, setSeen] = useState(() => state.messages.at(-1)?.id ?? 0);
  const newest = state.messages.at(-1)?.id ?? 0;
  useEffect(() => {
    if (reading) setSeen(newest);
  }, [reading, newest]);
  const unread = shown.filter((m) => m.id > seen).length;
  // The keyboard makes the panel shorter: the newest line stays in sight above it.
  useEffect(() => {
    const el = log.current;
    if (!el || !reading) return;
    const watch = new ResizeObserver(() => {
      if (foot.current) el.scrollTop = el.scrollHeight;
      logSpot.current = spotOf(el);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [reading]);
  // Once it is out of sight it goes back to its newest line, so that it comes in on that one.
  useLayoutEffect(() => {
    if (chat.near || inForm || !log.current) return;
    foot.current = true;
    log.current.scrollTop = log.current.scrollHeight;
    logSpot.current = spotOf(log.current);
  }, [chat.near, inForm]);
  // Whoever goes by the keys or by ear goes along with it.
  const wasReading = useRef(false);
  useLayoutEffect(() => {
    if (wasReading.current === reading) return;
    wasReading.current = reading;
    chatBox.current?.parentElement?.querySelector<HTMLElement>(reading ? "[data-chat-shut]" : "[data-chat-open]")?.focus({ preventScroll: true });
  }, [reading]);

  // Esc puts back whatever was pressed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (reading) return setChat(false);
      setMove(null);
      unpress();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [unpress, reading, setChat]);
  // A form that is done closes itself, and nothing that was opened since: the map's own is answered a moment after it is gone.
  const close = useCallback(() => setMove((now) => (now === move ? null : now)), [move]);

  // What answers a blow just taken: a Stone or a Storm Goliath's Reaction. It can put someone back on their feet, so it is there when all are down.
  const reactions = (book.uses ?? [])
    .filter((u) => fight.fighters.some((f) => f.personId === u.personId && f.side === "with"))
    .flatMap((u) => u.actions.filter((a) => (a.id === "stones-endurance" || a.id === "storms-thunder" || ownAnswers(classStateOf(book.sheets[u.personId] ?? plainSheet()), a.id)) && a.why === "" && !book.answer?.answers.some((x) => x.id === a.id && x.personId === u.personId))
        // One button for each of those it could be used on, and none when it asks for something else.
        .flatMap((a) => {
          const [ask, ...more] = a.asks;
          const on: (number | undefined)[] = !ask ? [undefined] : ask.kind === "target" && ask.only && more.length === 0 ? ask.only : [];
          return on.map((target) => ({ ...a, ...(target === undefined ? {} : { target, on: fight.fighters.find((f) => f.personId === target)?.name ?? "" }), personId: u.personId, who: u.name, own: u.own }));
        }));

  /**
   * A spell that answers what has just hurt somebody on the player's side: Hellish Rebuke, or one a subclass of the
   * world's own gives. One for whoever dealt it is a button for each it can have been, and is not here while the hit
   * itself still offers it.
   */
  const fled = fight.fighters
    .filter((f) => f.side === "with" && up(f.personId))
    .flatMap((f) => {
      const caster = (book.casting ?? []).find((c) => c.personId === f.personId);
      return (caster?.spells ?? []).flatMap((s) => {
        const lowest = Math.min(...(caster?.slots ?? []).filter((x) => x.left > 0 && x.level >= s.level).map((x) => x.level));
        const unpaid = (s.free ?? 0) > 0 && !s.way?.free;
        if (!s.way?.answers || !(s.way.free || unpaid || s.how === "will" || (s.how === "day" && s.left > 0) || Number.isFinite(lowest))) return [];
        if (book.answer?.answers.some((x) => x.name === s.name && x.personId === f.personId)) return [];
        return (s.way.at ?? [undefined]).map((at) => ({ who: f, spell: s, slot: s.way!.free || unpaid || s.how !== "slot" ? 0 : lowest, free: unpaid, at }));
      });
    });

  // ---- an attack ---------------------------------------------------------------------
  const sheet = book.sheets[fight.turn] ?? plainSheet();
  const attacks = attacksOf(sheet);
  // What is left of the turn, and what of it an attack would take.
  const left = leftOf(fight.turn);
  /** Whether whoever follows a command this turn has done so: the line that says it is there. */
  const obeyed = lines.slice(lastTurn + 1).some((m) => m.dice?.tell?.obeys?.personId === fight.turn);
  /** Blows that a Barbarian's Retaliation can still answer, whoever's turn it is. */
  const answers = over
    ? []
    : fight.fighters
        .filter((f) => f.side === "with" && up(f.personId) && retaliates(classStateOf(book.sheets[f.personId] ?? plainSheet())))
        .flatMap((f) => {
          const blow = attacksOf(book.sheets[f.personId] ?? plainSheet()).find((a) => a.reach !== "ranged");
          return blow ? leftOf(f.personId).hurtBy.filter(up).map((at) => ({ by: f, blow, at: fight.fighters.find((x) => x.personId === at)!, words: "", tick: null })).filter((x) => x.at) : [];
        });
  /** And those a subclass of the world's own gives, at somebody whose blow just missed them. */
  const ripostes = over
    ? []
    : fight.fighters
        .filter((f) => f.side === "with" && up(f.personId))
        .flatMap((f) => {
          const sheet = book.sheets[f.personId] ?? plainSheet();
          const view = (book.uses ?? []).find((u) => u.personId === f.personId);
          const blow = attacksOf(sheet).find((a) => a.reach !== "ranged");
          const tick = blow && ownTicks(classStateOf(sheet), purseOf(view), { how: "melee", bare: blow.name === UNARMED, used: view?.used ?? [] }).find((t) => t.when === "riposte");
          const missed = leftOf(f.personId).missedBy.filter(up);
          return blow && tick ? missed.map((at) => ({ by: f, blow, at: fight.fighters.find((x) => x.personId === at)!, words: "", tick })).filter((x) => x.at) : [];
        });
  /** And those that answer any attack, whomever it was made at. */
  const striker = over ? null : lastStriker(lines.map((m) => m.dice));
  const replies =
    striker && up(striker.by)
      ? fight.fighters
          .filter((f) => f.side === "with" && f.personId !== striker.by && up(f.personId))
          .flatMap((f) => {
            const sheet = book.sheets[f.personId] ?? plainSheet();
            const view = (book.uses ?? []).find((u) => u.personId === f.personId);
            const marks = lasting.filter((g) => g.by === f.personId && g.personId === striker.by).map((g) => g.what as string);
            const at = fight.fighters.find((x) => x.personId === striker.by);
            return attacksOf(sheet).flatMap((blow) => {
              const far = blow.reach === "ranged";
              const tick = ownTicks(classStateOf(sheet), purseOf(view), { how: far ? "ranged" : "melee", name: blow.name, bare: blow.name === UNARMED, used: view?.used ?? [], marks }).find((t) => t.when === "answer");
              return tick && at && !("problem" in strikeAtBlow(leftOf(f.personId), striker, f.personId, striker.by, tick.free === true)) ? [{ by: f, blow, at, words: "", tick }] : [];
            }).slice(0, 1);
          })
      : [];
  const openings = [...chances, ...answers, ...ripostes, ...replies];
  const map = book.map ?? null;
  const cannot = (a: (typeof attacks)[number]): string => {
    const cost = attackCost(left, true, sheet, a);
    return "problem" in cost ? cost.problem : handsWhy(sheet, lasting, fight.turn, a, howOf(a, thrown ? "ranged" : "melee")) || lostWhy(lasting, fight.turn, a, map && standOf(map, fight.turn));
  };
  /** Grabbing and shoving are Unarmed Strikes, and take of a turn what one of those does. */
  const barehanded = attackCost(left, true, sheet, { name: UNARMED, rider: "" });
  const noHands = "problem" in barehanded ? barehanded.problem : "";
  const grabs = GRABS.filter((g): g is (typeof GRABS)[number] & { id: "grapple" | "prone" | "push" } => g.id === "grapple" || g.id === "prone" || g.id === "push");
  /** The Help action against an enemy is no blow: it takes their action, and no hand (docs/rulebook.md R142). */
  const noHelp = missing(left, true, ["action"]);
  /** The Hide action, for whoever stands where they can hide: their action, a goblin's Bonus Action, or the one Haste gives when theirs is gone (docs/rulebook.md R143, R227). */
  const hides = hideCost(left, book.hide?.personId === fight.turn && book.hide.quick === true);
  const noHide = hides === "" ? "" : missing(left, true, [hides]);
  /** The Search action, while somebody against them is hidden: their own action, and not the one Haste gives (docs/rulebook.md R202). */
  const noSearch = missing(left, true, ["action"]);
  /**
   * A berry of Goodberry, for whoever holds one or has somebody on their side who does: "A creature can take a Bonus
   * Action to eat one berry" (docs/rulebook.md R145).
   */
  const berryOf = berryFrom(
    lasting,
    fight.turn,
    berryMay(
      fight.fighters.map((f) => f.personId),
      fight.fighters,
      fight.turn,
    ),
  );
  /** The Ready action (docs/rulebook.md R215): their own action, and not the one Haste gives. */
  const noReady = noSearch;
  const noBerry = missing(left, true, ["bonus"]);
  const eat = (personId: number, from: number): void =>
    void byPlayer(() => actions.hp({ personId, action: "berry", from })).then((ok) => {
      if (ok) setMove(null);
    });
  const grabbing = hands === "help" ? (noHelp ? "" : hands) : noHands ? "" : hands;
  const sized = (id: number) => {
    const own = { ...(book.sheets[id] ?? plainSheet()), ...((book.uses ?? []).some((u) => u.personId === id && u.on.some((o) => o.id === "large-form")) ? { size: "large" as const } : {}) };
    return { ...own, size: sizeNow(lasting, id, own.size ?? "medium") };
  };
  const grounded = (id: number): boolean => stance.prone.has(id) || lasting.some((g) => g.what === "prone" && g.personId === id);
  const canGrab = (f: Fighter): boolean => !!grabbing && (grabbing === "help" || !grabWhy(grabbing, sized(fight.turn), { sheet: sized(f.personId), name: f.name, personId: f.personId, prone: grounded(f.personId) }, lasting, fight.turn));
  const nameOf = (id: number): string => fight.fighters.find((f) => f.personId === id)?.name ?? "";
  /** Whose grip the one whose turn it is could try to get out of, and whom anyone on the player's side holds and could let go of at any time. */
  const grips = heldBy(lasting, fight.turn);
  const grasped = fight.fighters.filter((f) => f.side === "with").flatMap((f) => holding(lasting, f.personId).map((g) => ({ by: f, g })));
  /** And whom they cling to, which takes feet of their own to end (docs/rulebook.md R222). */
  const clung = clingsTo(lasting, fight.turn);
  /** And what swallowed them, which they can climb out of once it is dead (docs/rulebook.md R234). */
  const into = swallowedIn(lasting, fight.turn);
  const climb = into?.slain ? into : undefined;
  /** What lasts on somebody, in a few words. */
  const shortOf = (g: Given): string => (g.what === "attached" ? `${nameOf(g.by)} clings to them` : g.what === "swallowed" ? `inside ${nameOf(g.by)}${g.slain ? ", and can climb out" : ""}` : givenShort(g));
  const grab = (personId: number, targetId: number, does: Grab | "help" | "hide" | "search"): void =>
    void byPlayer(() => actions.grab({ personId, targetId, does })).then((ok) => {
      if (!ok) return;
      setMove(null);
      setHands("");
    });
  /** The Ready action (docs/rulebook.md R215), with what its choices say. */
  const getReady = (ask: ReadyAsk): void =>
    void byPlayer(() => actions.grab({ personId: fight.turn, targetId: fight.turn, does: "ready", ...ask })).then((ok) => {
      if (ok) setMove(null);
    });
  // Up in the air (docs/rulebook.md R159): whoever flies goes up and down on their feet, and whoever holds Levitate moves whom they have up.
  const floats = liftedBy(lasting, fight.turn);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const airWhy = (id: number, wings: boolean): string => (wings ? "" : liftedAlready(lines.map((m) => m.dice), fight.turn) ? "It has moved them this turn already." : id === fight.turn ? "" : missing(left, true, ["action"]));
  /** The heights they can be at after it, highest first. */
  const airTo = (id: number, wings: boolean): number[] => {
    const at = heightOf(lasting, id);
    const far = wings ? feetLeft(left, pinned ? 0 : Math.max(0, (flight?.feet ?? 0) - slowedBy(stance, fight.turn))) : LIFT_FEET;
    const out: number[] = [];
    for (let h = Math.min(HIGHEST, at + far); h >= Math.max(0, at - far); h--) if (h % 5 === 0 && h !== at) out.push(h);
    return out;
  };
  const toHeight = (id: number, feet: number): void =>
    void byPlayer(() => actions.grab({ personId: fight.turn, targetId: id, does: "height", feet })).then((ok) => {
      if (ok) setMove(null);
    });
  // The spells that rule a mind (docs/rulebook.md R162 to R166): a word to whoever they rule, the way a Compulsion points,
  // and a spell's sleep that somebody beside them shakes them out of.
  const ruled = lasting.filter((g) => g.what === "ruled" && g.by === fight.turn);
  const orderOf = (g: Given): string => (g.word === "fight" && g.foe !== undefined ? `at/${g.foe}` : (g.word ?? "fight"));
  const [biddings, setBiddings] = useState<Record<number, string>>({});
  const compelled = lasting.filter((g) => g.what === "charmed" && g.source === COMPULSION && g.by === fight.turn);
  const sleepers = fight.fighters.filter((f) => f.personId !== fight.turn && f.side === now?.side && sleepOf(lasting, f.personId) !== undefined);
  // Who is on fire: the one whose turn it is, and whoever of their side they could go to (docs/rulebook.md R219).
  const ablaze = fight.fighters.filter((f) => (f.personId === fight.turn || f.side === now?.side) && onFire(lasting, f.personId)).sort((a, b) => Number(b.personId === fight.turn) - Number(a.personId === fight.turn));
  const putOut = (targetId: number): void => void byPlayer(() => actions.grab({ personId: fight.turn, targetId, does: "douse" }));
  // Who bleeds from a wound that has to be stanched: the same people (docs/rulebook.md R262).
  const wounded = fight.fighters.flatMap((f) => (f.personId === fight.turn || f.side === now?.side ? [{ ...f, wound: woundOn(lasting, f.personId) }] : [])).filter((f) => f.wound).sort((a, b) => Number(b.personId === fight.turn) - Number(a.personId === fight.turn));
  const stanchWound = (targetId: number): void => void byPlayer(() => actions.grab({ personId: fight.turn, targetId, does: "stanch" }));
  // Who is stuck in a web that can be cut: the same people (docs/rulebook.md R225).
  const webbed = fight.fighters.flatMap((f) => (f.personId === fight.turn || f.side === now?.side ? [{ ...f, web: webOn(lasting, f.personId)?.web }] : [])).filter((f) => f.web).sort((a, b) => Number(b.personId === fight.turn) - Number(a.personId === fight.turn));
  const cutFree = (targetId: number): void => void byPlayer(() => actions.grab({ personId: fight.turn, targetId, does: "cut" }));
  const tellRuled = (targetId: number, told: string): void => {
    const at = told.startsWith("at/") ? Number(told.slice(3)) : undefined;
    void byPlayer(() => actions.grab({ personId: fight.turn, targetId, does: "order", word: at === undefined ? told : "fight", ...(at === undefined ? {} : { at }) }));
  };
  const wake = (targetId: number): void => void byPlayer(() => actions.grab({ personId: fight.turn, targetId, does: "wake" }));
  /** What a spell holds the one whose turn it is with, and whom of their side beside them they could free, where the spell lets another try (docs/rulebook.md R106). */
  const holds = breakable(lasting, fight.turn);
  /** What a try at it is, in the words of the book, and whose grip it is where somebody clings (docs/rulebook.md R222). */
  const pulls = (g: Given): string => (g.what === "attached" ? nameOf(g.by) : "");
  /** What they are in the middle of, and are to come out of (docs/rulebook.md R235). */
  const outOf = (g: Given): string => (midst(g) ? nameOf(g.by) : "");
  const triedBy = (g: Given, own = true): string => breakTakes(g, own);
  /** Freedom of Movement gets them out of a rope or a net for 5 feet of movement (docs/rulebook.md R270). */
  const slipsOut = (g: Given): boolean => loose && mundane(g.source);
  const frees = freeable(lasting, fight.fighters.filter((f) => f.side === now?.side && f.personId !== fight.turn).map((f) => f.personId));
  const breakOut = (personId: number, g: Given): void =>
    void byPlayer(() => actions.grab({ personId, targetId: g.personId, does: "break", by: g.by, source: g.source })).then((ok) => {
      if (ok) setMove(null);
    });
  /** The areas of spells that the one whose turn it is stands in, and the way out of one (docs/rulebook.md R107). */
  const areas = standsIn(lasting, fight.turn).filter((g) => g.out !== undefined);
  const getOut = (personId: number, g: Given, dash: boolean): void =>
    void byPlayer(() => actions.grab({ personId, targetId: personId, does: "leave", by: g.by, source: g.source, ...(dash ? { dash: true } : {}) })).then((ok) => {
      if (ok) setMove(null);
    });
  // spells/spell-descriptions/find-familiar: "A familiar can't attack, but it can take other actions as normal."
  const strikes = sheet.familiar ? [] : attacks.filter((a) => !cannot(a));
  const usesOfTurn = (book.uses ?? []).find((u) => u.personId === fight.turn);
  /** Who acts in this turn beside whoever has it, and why they cannot strike now, if they cannot: a strike left, or a word of their holder's that is still to be had. */
  const orders = strikeOrders(classStateOf(sheet)).flatMap((o) => usesOfTurn?.actions.filter((a) => a.id === o.action) ?? []);
  // A Warlock's familiar attacks in their turn, in place of one of their attacks or for their Bonus Action
  // (src/shared/rulebook-familiar.ts, docs/rulebook.md R92). Anyone else's familiar is not offered: it makes no attack.
  const served = hasChain(classStateOf(sheet)) ? fight.fighters.find((f) => book.sheets[f.personId]?.familiar?.of === fight.turn && up(f.personId)) : undefined;
  const invested = !!served && isInvested(classStateOf(sheet), book.sheets[served.personId]?.familiar);
  const pets = [
    ...ledBy(fight, fight.turn)
      .filter((f) => up(f.personId))
      .map((f) => ({ f, sheet: book.sheets[f.personId] ?? plainSheet(), left: leftOf(f.personId), chain: false, why: leftOf(f.personId).strikes > 0 || orders.some((a) => a.why === "") ? "" : (orders[0]?.why ?? "Nothing tells it to strike.") })),
    ...(served ? [{ f: served, sheet: book.sheets[served.personId] ?? plainSheet(), left: leftOf(served.personId), chain: true, why: chainWhy(left, leftOf(served.personId), { name: served.name, holder: nameOf(fight.turn), invested, attacks: Math.max(1, ...attacks.map((a) => attacksWith(sheet, a))) }) }] : []),
  ];
  const ready = pets.filter((p) => p.why === "");
  const pet = ready.find((p) => p.f.personId === petId) ?? (strikes.length === 0 ? ready[0] : undefined);
  const armed = pet ? attacksOf(pet.sheet) : strikes;
  const attack = armed.find((a) => a.name === attackName) ?? armed[0] ?? attacks[0]!;
  const blowSheet = pet?.sheet ?? sheet;
  const how = howOf(attack, thrown ? "ranged" : "melee");
  const spent = left.actions <= 0 && left.attacks <= 0 && left.blow === "";
  const loose = unboundOf(lasting, fight.turn) !== undefined;
  // A ghost in somebody's body goes as far as that body can (docs/rulebook.md R276).
  const body1 = bodyOf(lasting, fight.turn);
  const pinned = (outside(lasting, fight.turn) && !climb && !walksThere(lasting, fight.turn) && !body1) || (book.counted[body1?.personId ?? fight.turn] ?? []).some((c) => SPEED_ZERO.has(bookCondition(c)?.key ?? ""));
  // What Exhaustion takes off their Speed: 5 feet for each level (docs/rulebook.md R126).
  const tired = tiredFeet(book.counted[fight.turn] ?? []);
  const turnedOn = (book.uses ?? []).find((u) => u.personId === fight.turn)?.on.map((o) => o.id) ?? [];
  const walks = vitalsOf(sheet).speed - tired + (turnedOn.includes("large-form") ? 10 : 0) + ownGiven(classStateOf(sheet), turnedOn).speed + lastingAmount(lasting, fight.turn, "speed");
  // Whoever flies has the feet of that, as the app counts them (src/server/rulebook/used.ts).
  const flight = book.map?.ground.deep ? undefined : flightOf(lasting, fight.turn, vitalsOf(sheet).fly, turnedOn, vitalsOf(sheet).speed, walks - vitalsOf(sheet).speed);
  // Whoever has a Swim Speed where there is deep water goes by either, as the app counts them (src/server/rulebook/board.ts).
  const gaits = book.map?.walks.find((w) => w.personId === fight.turn)?.gaits;
  const pace = pinned ? 0 : Math.max(0, goesBy(walks, flight).speed - slowedBy(stance, fight.turn));
  const airs = [...(flight && !grounded(fight.turn) && floats?.personId !== fight.turn ? [{ id: fight.turn, wings: true }] : []), ...(floats ? [{ id: floats.personId, wings: false }] : [])];
  const feet = gaits ? Math.max(gaits.land[0], gaits.water[0]) : feetLeft(left, pace);
  /** Expeditious Retreat is on them and their Bonus Action is there: that takes the Dash action (docs/rulebook.md R144). */
  const sprint = left.bonus && (lastingSprint(lasting, fight.turn) || quickOf(sheet).dash);
  /** What the Dash action would make of it, for the way out of a spell's area. */
  const feetRunning = left.actions > 0 || sprint ? (gaits ? Math.max(gaits.land[1], gaits.water[1]) : feetLeft({ ...left, dashes: left.dashes + 1 }, pace)) : feet;
  /** A plan for a blow without what does not trouble it: the world's own rule, or a feat of theirs. */
  const passedBy = (p: StrikePlan): StrikePlan => {
    const { input } = ownShot(pet ? null : classStateOf(sheet), { close: false, longRange: p.aim.longRange, crowded: p.crowded === true, closeFree: book.shotsFree === true, cover: p.aim.cover }, { ranged: how === "ranged" && !grabbing, weapon: isRangedWeapon(attack), crossbow: isCrossbow(attack) });
    return { ...p, crowded: input.crowded && !input.closeFree, aim: { ...p.aim, longRange: input.longRange, cover: input.cover } };
  };
  /** Cleave gives one attack more, and never at who was just hit. */
  const reaches = (a: (typeof attacks)[number], target: number): boolean => !!pet || !("problem" in attackCost(left, true, sheet, a, target));
  const spellWords = useSpellWords();
  const caster: CastingView | undefined = (book.casting ?? []).find((c) => c.personId === fight.turn);
  // What goes with a familiar's attack is the Warlock's to tick, and nothing of their class's own goes with it.
  const ofOwn = pet?.chain ? [] : ownTicks(classStateOf(sheet), purseOf(usesOfTurn), { how, name: attack.name, bare: attack.name === UNARMED, props: propertiesOf(attack), deals: attack.damage[0]?.kind ?? "", used: usesOfTurn?.used ?? [], opening: fight.round === 1, held: caster?.holding ?? "", ...(pet ? { companion: true } : {}) }).filter((t) => !isAnswer(t.when));
  const ofChain = pet?.chain ? chainTicks(classStateOf(sheet), pet.sheet.familiar, { fighting: true, bonus: left.bonus, attack: (left.attacks > 0 || left.actions > 0) && pet.left.reaction, kinds: attack.damage.map((d) => d.kind) }) : [];
  const ticks = [...(pet ? [] : strikeTicks(classStateOf(sheet), usesOfTurn?.on.map((o) => o.id) ?? [], how, { attack: attack.name, fighting: true, ...casterScene(caster), gifts: giftsLeft(usesOfTurn), ...hitDiceOf(book, fight.turn) })), ...ofOwn, ...ofChain];
  /** Ticked from the start, for as long as this turn has not had it. */
  const starts = (t: { id: string; start: boolean; after?: string }): boolean => startsOn(t, had(fight.turn), (id) => extras[id] === true);
  const ticked = ticks.filter((t) => extras[t.id] ?? starts(t));
  const kindOf = (t: { id: string; kinds?: readonly string[] }): string => kinds[t.id] ?? t.kinds?.[0] ?? "";
  const swings = ofOwn.some((t) => t.second && ticked.includes(t));
  const besides = fight.fighters.filter((f) => f.side === "against" && up(f.personId));
  /** A Goliath's gift goes with a spell attack that hits as it does with a blow. */
  const gift = giftTick(classStateOf(sheet), giftsLeft(usesOfTurn));
  const giftOn = !!gift && (extras[gift.id] ?? gift.start);

  // ---- a spell -----------------------------------------------------------------------
  // A Ritual read from a Wizard's spellbook takes ten minutes longer than a turn has, so it is not offered here.
  // Divine Intervention, pressed: the Cleric spells of the level chosen, theirs or not (docs/rulebook.md R151).
  const divine = godLevel !== null && !!caster?.divine;
  const spells = divine ? caster!.divine!.filter((s) => s.level === godLevel) : (caster?.spells ?? []).filter((s) => !s.bookOnly && (s.lent !== "roll" || s.steers || s.going));
  const spell = spells.find((s) => s.name === spellName);
  const slotsFor = (s: SpellView): number[] => [...new Set((caster?.slots ?? []).filter((x) => x.left > 0 && x.level >= s.level).map((x) => x.level))].sort((a, b) => a - b);
  /** What it is cast for in place of a spell slot: pressed, or because no slot is there for it now. */
  const canPoints = (s: SpellView): boolean => !!s.points && s.points.left >= s.points.cost && !s.way?.free;
  const forPoints = (s: SpellView): boolean => canPoints(s) && (byPoints || left.slot || slotsFor(s).length === 0);
  /** A Hex or a Hunter's Mark they hold, with the creature it is on down: cast again, it only moves to a new one. */
  const movesNow = (s: SpellView): boolean => !divine && !!s.moves && caster?.holding === s.name && (caster.on ?? []).length > 0 && (caster.on ?? []).every((id) => ((book.standing ?? []).find((x) => x.personId === id)?.standing.hp ?? 0) === 0);
  /** A Moonbeam they hold: cast again, the beam moves onto whoever is pressed, for a Magic action (docs/rulebook.md R112). */
  const steersNow = (s: SpellView): boolean => !divine && !!s.steers && caster?.holding === s.name;
  /** A Heat Metal they hold: pressed again it deals its damage again, to whoever it is on, for a Bonus Action (docs/rulebook.md R167). */
  const repeatsNow = (s: SpellView): boolean => !divine && !!s.repeats && caster?.holding === s.name;
  /** A Flame Blade in their hand, a Spiritual Weapon about them: pressed again it strikes again (docs/rulebook.md R246). */
  const goingNow = (s: SpellView): GoesOn | undefined => (divine ? undefined : s.going);
  /** It is cast already, and pressing it is no new casting. */
  const castAlready = (s: SpellView): boolean => steersNow(s) || repeatsNow(s) || !!goingNow(s);
  const phantasm = phantasmOf(lasting, fight.turn);
  const heated = heatedBy(lasting, fight.turn);
  /** They have a casting of it without a spell slot, and it goes on that: one that is for several spells only when it is asked for, or with no slot to be had. */
  const canFree = (s: SpellView): boolean => s.how === "slot" && (s.free ?? 0) > 0 && !s.way?.free;
  const onFree = (s: SpellView): boolean => canFree(s) && (left.slot || slotsFor(s).length === 0 || !((s.name === spellName ? onSlot : null) ?? s.freeBy?.shared === true));
  const takesSlot = (s: SpellView): boolean => s.how === "slot" && !onFree(s) && !s.way?.free && !forPoints(s) && !movesNow(s) && !castAlready(s);
  /** Their cantrips of this turn: one of the attacks can be one of them, for some. */
  const hadCantrip = lines.slice(lastTurn + 1).some((m) => m.dice?.cast?.personId === fight.turn && m.dice.cast.how === "cantrip");
  /** A Sorcerer's Quickened Spell, pressed: a spell that takes an action is cast as a Bonus Action. */
  const quickFor = (s: SpellView): boolean => !!caster?.meta && metaOn.includes("quickened-spell") && /^action\b/i.test(s.castingTime) && !s.unfit?.["quickened-spell"];
  const castsNow = lines.slice(lastTurn + 1).flatMap((m) => (m.dice?.cast?.personId === fight.turn && m.dice.cast.how !== "again" ? [m.dice.cast] : []));
  /** A spell in place of attacks, for whoever a subclass of the world's own lets do that. */
  const instead = (s: SpellView): boolean => !divine && !left.quick && ((s.how === "cantrip" && cantripCost(left, sheet, s.castingTime, hadCantrip) !== null) || warcastCost(left, sheet, s.castingTime, s.level, takesSlot(s)) !== null);
  /** A ward turned this spell from somebody this turn (docs/rulebook.md R102): at somebody else it is the same casting, and takes nothing more. */
  const sameCast = (s: SpellView): boolean => !divine && left.turned?.kind === "spell" && left.turned.name === plainName(s.name);
  /** A spell cast as a blow lands, with no hit of theirs for it to go with just now: why (docs/rulebook.md R134). */
  const hitWaits = (s: SpellView): string => {
    const goes = movesNow(s) ? undefined : onHit(s.name);
    if (!goes) return "";
    const found = hitFor(lines.map((m) => m.dice ?? {}), fight.turn);
    if ("none" in found) return noHitShort(found.none);
    return wrongHit(s.name, goes, caster?.name ?? "they", found.hit);
  };
  /** A spell the turn has no room for, by its casting time and its slot, or by the other way they have to cast it. */
  const noTime = (s: SpellView): string => {
    // A Rage, armour they lack training with, a Beast's form: no new spell, as the server would say it.
    const barred = movesNow(s) || castAlready(s) ? "" : (caster?.barred ?? s.barred ?? "");
    if (barred) return barred;
    // Set off by what has just hurt them, it is a button of its own (docs/rulebook.md R148), and is for nobody else.
    if (s.way?.at) return "It is a Reaction, and its button is there now.";
    if (sameCast(s)) return "";
    // spells/spell-descriptions/moonbeam: "you can take a Magic action on later turns to move the Cylinder".
    if (steersNow(s)) return castsNow.some((c) => plainName(c.spell) === plainName(s.name)) ? `It moves on a later turn than the one it was cast in.` : missing(left, true, steersBonus(s.name) ? ["bonus"] : ["magic"]);
    const going = goingNow(s);
    if (going) return going.later && castsNow.some((c) => plainName(c.spell) === plainName(s.name)) ? "It strikes again on a later turn." : missing(left, true, [going.takes]);
    // spells/spell-descriptions/heat-metal: "you can take a Bonus Action on each of your later turns to deal this damage again".
    if (repeatsNow(s) && isBead(s.name)) return "";
    // spells/spell-descriptions/phantasmal-force: "On each of your turns, such a phantasm can deal 2d8 Psychic damage".
    if (repeatsNow(s) && isPhantasm(s.name)) return !phantasm ? "Nobody believes in it, so it hurts nobody." : struckAlready(lines.map((m) => m.dice), fight.turn) ? "It has hurt them this turn already." : "";
    // spells/spell-descriptions/eyebite: "On each of your turns until the spell ends, you can take a Magic action to target another creature".
    if (repeatsNow(s) && plainName(s.name) === EYEBITE) return missing(left, true, ["magic"]);
    if (repeatsNow(s)) return castsNow.some((c) => plainName(c.spell) === plainName(s.name)) ? "It does its damage again on a later turn." : heated && letGoOf(heated) ? `${heated.who} let go of it.` : missing(left, true, ["bonus"]);
    if (divine) return missing(left, true, ["magic"]);
    if (isLong(s.castingTime)) return "It takes too long for a fight.";
    const waiting = hitWaits(s);
    if (waiting) return waiting;
    // spells/spell-descriptions/hex: "you can take a Bonus Action on a later turn to curse a new creature".
    if (movesNow(s) && plainName(s.name) === "Hex" && (caster?.on ?? []).some((id) => droppedThisTurn(lines.map((m) => m.dice), id))) return "Hex moves on a later turn than the one its creature dropped in.";
    // classes/sorcerer/metamagic-options/quickened-spell: "You can't modify a spell in this way if you've already cast a
    // level 1+ spell on the current turn, nor can you cast a level 1+ spell on this turn after modifying a spell in this way."
    if (s.level >= 1 && castsNow.some((c) => c.meta?.some((x) => x.id === "quickened-spell"))) return "They quickened a spell this turn: no spell of level 1 or higher after that.";
    if (quickFor(s)) return castsNow.some((c) => c.level >= 1) ? "They cast a spell of level 1 or higher this turn: Quickened Spell is not for a spell after that." : missing(left, true, takesSlot(s) ? ["bonus", "slot"] : ["bonus"]);
    if (s.way?.costs) return missing(left, true, s.way.costs.filter((c) => c !== "slot" || takesSlot(s)));
    return instead(s) ? "" : missing(left, true, spellCost(left, s.castingTime, takesSlot(s)));
  };
  const noneLeft = (s: SpellView): boolean => !sameCast(s) && !castAlready(s) && ((s.how === "day" && s.left <= 0) || (takesSlot(s) && slotsFor(s).length === 0));
  const moving = !!spell && movesNow(spell);
  const steering = !!spell && steersNow(spell);
  const going = spell ? goingNow(spell) : undefined;
  const repeating = !!spell && (!!going || repeatsNow(spell));
  /** Eyebite turned on somebody else, who is one of the three as the first was (docs/rulebook.md R164). */
  const looking = repeating && plainName(spell.name) === EYEBITE;
  const needsChoice = !!spell?.choice && !moving && (!repeating || looking);
  const choiceNow = needsChoice ? choiceFor(spell.choice, chosen, picked) : "";
  const pointed = !!spell && !moving && !steering && !repeating && forPoints(spell);
  const free = !!spell && !moving && !steering && !repeating && onFree(spell) && !pointed;
  const bySlot = !!spell && takesSlot(spell);
  /** An invocation that casts it on its caster and on nobody else (docs/rulebook.md R255). */
  const onSelf = spell && !moving && !steering && !repeating ? (spell.onSelf ?? (free && spell.freeBy?.self ? spell.freeBy.feature : undefined)) : undefined;
  const levels = spell && bySlot ? slotsFor(spell) : [];
  const slotNow = levels.includes(slot) ? slot : (levels[0] ?? 0);
  const rolls = spell?.effect && (spell.effect.when === "cast" || going) ? spell.effect : null;
  /** A spell cast as a blow lands names nobody: it is for the one who was hit (docs/rulebook.md R134). */
  const strike = spell && !moving && !steering ? onHit(spell.name) : undefined;
  /** One press on somebody casts it: a spell attack goes at one person. Every other spell gathers whom it is for first. */
  const atOnce = !!rolls?.attack;
  /** The most creatures the spell's own words let one casting take, with the slot chosen. 0 where they give no number. */
  /** Call Lightning: as the story has it, until whoever casts says otherwise (docs/rulebook.md R272). */
  const inStorm = spell?.storm !== undefined && (repeating ? spell.storm : (storm ?? spell.storm));
  /** The type the damage of their spells can be instead, where this one does damage. */
  const turns = rolls && rolls.damage.length > 0 && !spell?.own ? caster?.turns : undefined;
  // A Sorcerer's Metamagic: the options that need nothing said are pressed here, the others on the whole form.
  const meta = caster?.meta && !moving && !steering && !repeating ? metaAsked(caster.meta, { ...NO_META, ids: metaOn }, { ...(spell?.unfit ? { unfit: spell.unfit } : {}), rolls: !!rolls || !spell, aimed: [], kinds: [] }) : null;
  const metaQuick = meta?.options.filter((o) => !SAID.includes(o.id)) ?? [];
  const metaIds = meta?.ids.filter((i) => !SAID.includes(i)) ?? [];
  const most = spell?.most ? spell.most + (spell.more && spell.level > 0 ? Math.max(0, slotNow - spell.level) + (metaIds.includes("twinned-spell") ? 1 : 0) : 0) : 0;

  // Gaze of Two Minds: they may cast from the space of whoever's senses they share, within 60 feet of each other.
  const eye = gazedBy(lasting, fight.turn);
  const [here1, there1] = eye ? [fight.turn, eye.personId].map((id) => book.map && standOf(book.map, id)) : [];
  const eyeWhy = !eye || Math.max(here1 && there1 ? feetApart(here1, there1) : 0, gapOf(lasting, fight.turn, eye.personId)) <= GAZE_FEET ? "" : `${eye.who} is more than ${GAZE_FEET} feet away.`;
  const through = !!eye && eyeWhy === "" && throughOn === turnKey;
  /** Whose space a spell goes out from. */
  const caster1 = through ? eye.personId : fight.turn;

  const castAt = (targets: number[], area?: Square): void => {
    if (!spell) return;
    void byPlayer(() =>
      actions.cast({
        personId: fight.turn,
        spell: spell.name,
        slot: bySlot ? slotNow : 0,
        targets,
        ...(area ? { area } : {}),
        ...(through ? { through: true } : {}),
        free,
        ...(divine ? { divine: true } : {}),
        ...(moving || steering || repeating ? { again: true } : {}),
        ...(choiceNow ? { choice: choiceNow, ...choicesFor(spell.choice, each, targets) } : {}),
        ...(pointed ? { points: true } : {}),
        ...(spell.storm !== undefined && !repeating ? { storm: inStorm } : {}),
        ...(turns && turned ? { turned: true } : {}),
        ...(atOnce && giftOn ? { gift: true } : {}),
        ...(metaIds.length > 0 ? { meta: metaIds } : {}),
      }),
    ).then((ok) => {
      if (ok) {
        setMove(null);
        setGodLevel(null);
        setMetaOn([]);
        setThroughOn("");
        // What was chosen was for that casting: the next one says its own.
        setChosen("");
        setEach({});
      }
      setPicked([]);
      setByPoints(false);
    });
  };

  /** Whoever was chosen for the rest of a swing, or the first other enemy who stands. On a map, the first who is close enough to it. */
  const secondOf = (first: number): { secondId?: number } => {
    const at = book.map?.stands.find((x) => x.personId === first);
    const near = (f: Fighter): boolean => !at || (book.map?.stands ?? []).some((x) => x.personId === f.personId && squaresApart(x, at) <= 1);
    const second = swings ? (besides.find((f) => f.personId === secondId && f.personId !== first) ?? besides.find((f) => f.personId !== first && near(f)) ?? besides.find((f) => f.personId !== first)) : undefined;
    return second ? { secondId: second.personId } : {};
  };

  // ---- the map ----------------------------------------------------------------------------
  /** What they could light, in a dark their own eyes are no use in. */
  const torch = map?.light?.pick === "dark" && !map.light.seers.includes(nameOf(fight.turn)) && lampsOf(lasting, fight.turn).length === 0 ? usesOfTurn?.actions.find((a) => !a.why && lampNamed(a.name) && a.takes === "bonus") : undefined;
  const walk = map?.walks.find((w) => w.personId === (walkerId || fight.turn)) ?? null;
  const placed = (id: number): Stand | undefined => (map ? standOf(map, id) : undefined);
  const blinks = !!walk && walk.blink !== undefined && stays !== turnKey;
  // What sends somebody elsewhere on the map leaves the map to be pressed: the list it was used from is out of the way.
  useEffect(() => {
    if (blinks) setMove((was) => (was === "features" ? null : was));
  }, [blinks]);
  const slipping = slips && !!walk && canSlip(walk);
  /** Their ways with their own feet, and with the Dash action where they can take it. */
  const ways = useMemo(() => {
    if (!map || !walk || walk.cannot) return null;
    const w = slipping ? { ...walk, strikers: [] } : walk;
    const runs = canRun(walk, slipping) && walk.dashed > walk.feet;
    return { w, own: waysOf(map.ground, w, walk.feet), run: runs ? waysOf(map.ground, w, walk.dashed) : null };
  }, [map, walk, slipping]);
  const feetFree = canMove && !over && !held && !waits && !mending && !left.told;
  const steps = feetFree && move === null && mark === 0;
  /**
   * The nearest square from which whoever walks is in somebody's space: among a swarm, or wherever a Trait of their own
   * lets them stop (docs/rulebook.md R243). A press on the square itself means whoever stands there.
   */
  const among = (id: number): (() => void) | undefined => {
    const to = placed(id);
    if (!feetFree || !to || !walk || blinks || walk.personId === id || overlap(walk.walker, to)) return undefined;
    const s = [...(ways?.own.any.values() ?? [])].filter((x) => !x.taken && !x.inside && x.from !== null && overlap({ ...x, size: walk.walker.size }, to)).sort((a, b) => a.feet - b.feet)[0];
    return s && (() => {
      setMove(null);
      setMark(0);
      setSpot({ x: s.x, y: s.y });
    });
  };
  const lit = useMemo(() => {
    const out = new Map<string, Lit>();
    if (!map || !walk || !steps) return out;
    if (blinks) {
      const me = walk.walker;
      for (let y = 0; y < map.ground.rows.length; y++)
        for (let x = 0; x < (map.ground.rows[0]?.length ?? 0); x++) {
          const to = { x, y, size: me.size };
          if (feetApart(me, to) > walk.blink!.feet || sameSquare(me, to) || !freeNear(map.ground, to, me.size, walk.others, (s) => sameSquare(s, to)) || !comesOut(map.ground, me, to, walk.blink!) || (!walk.blink!.unseen && coverOf(map.ground, me, to) === "total")) continue;
          out.set(keyOf(to), "blink");
        }
      return out;
    }
    for (const [reach, kind] of [[ways?.run?.any, "dash"], [ways?.own.any, "walk"]] as const) for (const [key, s] of reach ?? []) if (!s.taken && s.from !== null) out.set(key, kind);
    return out;
  }, [map, walk, steps, blinks, ways]);
  const own1 = spot && ways && !blinks ? wayTo(ways.own, ways.w, spot) : null;
  const far1 = spot && ways?.run && !blinks && !own1 ? wayTo(ways.run, ways.w, spot) : null;
  const goes: Way | null = own1 ?? far1;
  const walking = steps && !!spot && !!walk && (blinks ? lit.has(keyOf(spot)) : !!goes);
  const goThere = (): void => {
    if (!spot || !walk || !walking) return;
    void byPlayer(() => actions.walk({ personId: walk.personId, to: spot, ...(blinks ? { blink: true } : {}), ...(far1 ? { dash: true } : {}), ...(slipping && !blinks ? { slips: true } : {}) }));
  };

  /** A blow, a shot or a grip at somebody from the map as it stands. Null when the fight is on none. */
  const striker1 = pet?.f.personId ?? fight.turn;
  const strikeWalk = map?.walks.find((w) => w.personId === striker1) ?? null;
  const strikeWays = useMemo(() => (map && strikeWalk ? waysOf(map.ground, strikeWalk, strikeWalk.feet) : null), [map, strikeWalk]);
  const foes = new Set(fight.fighters.filter((f) => f.side === "against").map((f) => f.personId));
  const planOf = (target: number, a: { span: string }, by: "melee" | "ranged"): StrikePlan | null => {
    const to = placed(target);
    return map && strikeWalk && strikeWays && to ? strikePlan(map.ground, strikeWalk, strikeWays, to, a, by, foes, { target: nameOf(target) }, gapOf(lasting, striker1, target)) : null;
  };
  const HANDS = { span: "reach 5 ft." };
  const plan = mark && move === "attack" ? planOf(mark, grabbing ? HANDS : attack, grabbing ? "melee" : how) : null;
  /** Somebody is chosen to strike at. With what is in hand if that gets there, and otherwise with the first thing that does. */
  const choose = (id: number): void => {
    setSpot(null);
    setMark(id);
    setMove("attack");
    if (grabbing || pet || !planOf(id, attack, how)?.problem) return;
    for (const a of strikes)
      for (const far of a.reach === "either" ? [false, true] : [false]) {
        if (!reaches(a, id) || planOf(id, a, howOf(a, far ? "ranged" : "melee"))?.problem !== "") continue;
        setAttackName(a.name);
        setThrown(far);
        return;
      }
  };

  /** Why a spell does not get to somebody from where its caster stands. */
  const spellRange = spell?.far ? (metaIds.includes("distant-spell") ? (distantRange(spell.far.range) ?? spell.far.range) : spell.far.range) : "";
  // A spell with an area of its own: the squares say whom it catches, so it is the area that is aimed (docs/rulebook.md R132).
  const lay = map && move === "lay" && canMove && laying ? laying : null;
  const spill = lay ? spillOf(lay.spill) : undefined;
  const area = spill ? spillArea(spill) : map && move === "cast" && canMove && spell && !moving && !(repeating && isBead(spell.name)) && placed(fight.turn) ? areaCast(spell.name, bySlot ? slotNow : spell.asLevel || spell.level, choiceNow) : undefined;
  const heals = !!spell?.effect?.heal;
  const laid = useMemo((): { at: AreaAt; squares: Set<string>; why: string; most: number | null } | null => {
    const layer = map && lay && spill && standOf(map, lay.personId);
    if (map && layer && area) {
      const at = point ? areaAt(area, layer, point) : lay.at;
      const there = map.stands.filter((x) => stands(x.personId) && stands(x.personId)!.standing.state !== "dead");
      return { at, squares: squaresIn(map.ground, at), why: spillWhy(map.ground, layer, spill, at, there), most: spill.within };
    }
    const me = map && standOf(map, caster1);
    if (!map || !area || !me || !spell) return null;
    const most = area.self ? null : spellFeet(spellRange || "");
    const lies = steering ? lasting.find((g) => g.what === "lays" && g.by === fight.turn && g.source === spell.name)?.at : undefined;
    const alive = map.stands.filter((x) => stands(x.personId) && stands(x.personId)!.standing.state !== "dead" && !outOfReach(lasting, { id: caster1, name: "" }, { id: x.personId, name: "" }));
    const side = (x: Stand): Side | undefined => fight.fighters.find((f) => f.personId === x.personId)?.side;
    const [ours, theirs] = [alive.filter((x) => side(x) === now?.side), alive.filter((x) => side(x) !== now?.side)];
    /** Where nobody is in reach, it opens toward them: in front of its caster. */
    const ahead = (): AreaAt => {
      const to = theirs.sort((a, b) => squaresApart(me, a) - squaresApart(me, b))[0] ?? me;
      const far = Math.min(1, ((most ?? 15) / SQUARE_FEET) / Math.max(1, squaresApart(me, to)));
      return areaAt(area, me, { x: me.x + 0.5 + (to.x - me.x) * far, y: me.y + 0.5 + (to.y - me.y) * far });
    };
    // A sphere of fire on the ground is under whoever is up in the air.
    const low = area.rolls ? alive.filter((x) => heightOf(lasting, x.personId) === 0) : alive;
    const whyNot = (x: AreaAt): string => laidWhy(map.ground, me, area, x, most, lies, low);
    const at = point ? areaAt(area, me, point) : (lies ?? bestArea(map.ground, me, area, most, [], heals ? ours : theirs, heals ? theirs : ours, whyNot) ?? ahead());
    return { at, squares: squaresIn(map.ground, at), why: whyNot(at), most };
  }, [map, area, spell, spellRange, steering, heals, point, fight.turn, caster1, book, lay, spill]);
  /** Everyone alive in it, and whom of them it is for. */
  const within = !!swallowedIn(lasting, caster1);
  // Cast inside what swallowed them it goes off in there, and nothing outside is in it (docs/rulebook.md R234).
  const inIt = laid && map ? fight.fighters.filter((f) => !dead(f.personId) && !!placed(f.personId) && !outOfReach(lasting, { id: caster1, name: "" }, { id: f.personId, name: "" }) && (within ? !area?.self || f.personId !== caster1 : isCaught(laid.at, laid.squares, placed(f.personId)!, area?.rides ? 0 : caster1)) && !(area?.rolls && passesOver(lasting, spell?.name ?? "", f.personId))) : [];
  const meant = (f: Fighter): boolean => ((f.side === now?.side) === heals) !== other.includes(f.personId);
  const sparing = !!area?.choose && isAimed(area);
  const caughtIn = !area || spill ? [] : area.shape === "emanation" && !area.rides ? inIt.filter((f) => f.side !== now?.side) : sparing ? inIt.filter(meant) : inIt;
  /** One that stays may be put where nobody stands yet. */
  const mayBeEmpty = !!area && (!!area.stays || area.shape === "emanation" || !!spellLeaves(spell?.name ?? "")?.stands || (spellLeaves(spell?.name ?? "")?.leaves ?? []).some((l) => l.what === "within"));
  const areaStops = !area || !laid ? "" : spill ? laid.why : laid.why || (caughtIn.length === 0 && !mayBeEmpty ? (inIt.length > 0 ? "It is for nobody there. Press whom it is for." : "Nobody stands in it there.") : most > 0 && caughtIn.length > most ? `It is for ${most} at most. Press whom to leave out.` : "") || (needsChoice && !choiceNow && !spell!.choice!.none ? `Choose the ${spell!.choice!.what} first.` : "") || (meta?.problem ?? "");
  const layIt = (): void => {
    if (!lay || !laid || areaStops) return;
    void byPlayer(() => actions.use({ personId: lay.personId, action: lay.action, place: laid.at.from })).then((ok) => {
      if (!ok) return;
      unpress();
      setLaying(null);
      setMove(null);
    });
  };
  /** Something out of a pack is to be laid: the form makes room for the map. */
  const layFrom = (personId: number, a: ActionView): void => {
    const ask = a.asks.find((x) => x.kind === "place");
    if (ask?.kind !== "place") return;
    unpress();
    setLaying({ personId, action: a.id, spill: ask.spill, at: ask.at });
    setMove("lay");
  };
  const castArea = (): void => {
    if (lay) return layIt();
    if (laid && !areaStops) castAt(sparing ? caughtIn.map((f) => f.personId) : [], laid.at.to ?? laid.at.from);
  };
  const castProblem = (id: number): string => {
    if (onSelf && id !== caster1) return selfCastWhy(nameOf(caster1), onSelf, spell!.name);
    const [me, to] = [placed(caster1), placed(id)];
    return map && spell?.far && me && to ? castWhy(map.ground, me, to, spellRange, spell.far.area, nameOf(id), gapOf(lasting, caster1, id)) : "";
  };
  const castStops = move === "cast" && spell ? ((atOnce ? (mark ? [mark] : []) : picked).map(castProblem).find((x) => x !== "") ?? "") : "";
  const castWords = (id: number): string => {
    const [me, to] = [placed(caster1), placed(id)];
    if (!map || !me || !to) return "";
    const crowd = (strikeWalk?.others ?? []).some((o) => foes.has(o.personId) && !o.helpless && squaresApart(me, o) <= 1);
    return `${[`${feetApart(me, to)} feet away`, COVER_SAYS[coverOf(map.ground, me, to, (strikeWalk?.bodies ?? []).filter((b) => b.personId !== id))], crowd && !/^touch/i.test(spellRange) ? "an enemy is beside them: Disadvantage" : ""].filter(Boolean).join(", ")}.`;
  };
  /** The squares beyond what is being aimed: a spell's range, or a shot's normal range. */
  const dim = useMemo(() => {
    const out = new Set<string>();
    const me = map && standOf(map, lay ? lay.personId : move === "cast" ? caster1 : striker1);
    const said = spill ? `${spill.within} feet` : move === "cast" ? spellRange : move === "attack" && !grabbing && how === "ranged" ? (/range\s+(\d+)/i.exec(attack.span)?.[1] ?? "") + " feet" : "";
    const feet = said ? spellFeet(said) : null;
    if (!map || !me || feet === null) return out;
    map.ground.rows.forEach((row, y) => [...row].forEach((_, x) => feetApart(me, { x, y, size: "medium" }) > feet && out.add(`${x},${y}`)));
    return out;
  }, [map, striker1, caster1, move, spellRange, grabbing, how, attack.span, lay, spill]);

  const doStrike = (): void => {
    if (!mark || !map || !!plan?.problem) return;
    const to = plan?.way?.to;
    const target = mark;
    void byPlayer(async () => {
      if (to && !(await actions.walk({ personId: striker1, to }))) return false;
      if (grabbing) return actions.grab({ personId: fight.turn, targetId: target, does: grabbing });
      return actions.attack(blowAt(target));
    }).then((ok) => {
      if (!ok) return;
      setMove(null);
      setHands("");
    });
  };

  // ---- whom a press on somebody is for ---------------------------------------------------
  const blowAt = (target: number): AttackRequest => ({ personId: pet?.f.personId ?? fight.turn, targetId: target, attack: attack.name, how, extras: ticked.map((t) => (t.kinds ? `${t.id}:${kindOf(t)}` : t.id)), ...secondOf(target), ...(swap ? { mastery: swap } : {}) });
  const aim = (f: Fighter): (() => void) | undefined => {
    if (!canMove || held) return undefined;
    if (move === "attack" && grabbing) return f.side === "against" && !dead(f.personId) && canGrab(f) ? () => (map ? choose(f.personId) : grab(fight.turn, f.personId, grabbing)) : undefined;
    // With nothing pressed, a press on an enemy who stands is an attack with what is in hand.
    if (move === "attack" || (move === null && f.side === "against" && up(f.personId))) {
      if (f.personId === fight.turn || dead(f.personId) || (move === "attack" && f.side === "with") || !reaches(attack, f.personId)) return undefined;
      // On a map a press shows how it would go, and the button under it does it.
      if (map) return () => choose(f.personId);
      return () =>
        void byPlayer(() =>
          actions.attack(blowAt(f.personId)),
        ).then((ok) => {
          if (ok) setMove(null);
        });
    }
    if (lay && area) {
      const at = placed(f.personId);
      return at ? () => setPoint({ x: at.x + wideOf(at.size) / 2, y: at.y + wideOf(at.size) / 2 }) : undefined;
    }
    if (move === "cast" && spell) {
      // The dead are pressed only for a spell that is for them (Revivify).
      if (dead(f.personId) && !(spell.dead && stands(f.personId))) return undefined;
      // An area is put on whoever is pressed, and somebody in one that spares whom its caster likes is in or out of it by that.
      if (area) {
        const at = placed(f.personId);
        if (sparing && inIt.includes(f)) return () => setOther((o) => (o.includes(f.personId) ? o.filter((x) => x !== f.personId) : [...o, f.personId]));
        return at && isAimed(area) ? () => setPoint({ x: at.x + wideOf(at.size) / 2, y: at.y + wideOf(at.size) / 2 }) : undefined;
      }
      if (atOnce) return f.personId === fight.turn || meta?.problem ? undefined : () => (map ? setMark(f.personId) : castAt([f.personId]));
      if (strike) return undefined;
      // A spell for one creature moves to whoever is pressed; one for a few takes no more than its number.
      return () => setPicked((p) => (p.includes(f.personId) ? p.filter((x) => x !== f.personId) : most === 1 ? [f.personId] : most > 0 && p.length >= most ? p : [...p, f.personId]));
    }
    return undefined;
  };

  /** The line goes to the narrator, or to those beside the player. What was typed stays when nobody answers. */
  const say = (to: "tell" | "talk"): void => {
    const text = line.trim();
    if (!text || held) return;
    void act(to, () => actions[to](text)).then((ok) => {
      if (ok) setLine("");
    });
  };
  const finish = (outcome: Outcome): void => void act("finish", () => actions.finish(outcome, words));

  /** Whose moves are being chosen, or the player's own character meanwhile: whom they stand beside is on the cards, since moving away has a price. */
  const whom = mine ? now : own;
  const beside = (whom && stance.near.get(whom.personId)) ?? new Set<number>();
  const team = fight.fighters.filter((f) => f.side === "with" && !f.own && f.of === undefined && up(f.personId));
  const card = (f: Fighter): ReactNode => {
    const s = stands(f.personId);
    const press = aim(f);
    const share = s ? Math.max(0, Math.min(1, s.standing.hp / Math.max(1, s.max))) : 0;
    const place = stance.places.get(f.personId)?.place;
    const chosen = caughtIn.includes(f) || (move === "cast" && picked.includes(f.personId)) || mark === f.personId;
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
            {place && `, ${place}`}
            {grounded(f.personId) && ", on the ground"}
            {stance.hidden.has(f.personId) && ", hidden"}
            {stance.guard.has(f.personId) && up(f.personId) && ", guards themselves"}
            {(book.readied ?? [])
              .filter((r) => r.personId === f.personId)
              .map((r) => (
                <span key="ready" className="fighter-given" title={readyNote(r)} data-fighter-ready>
                  , ready
                </span>
              ))}
            {f.side === "against" && up(f.personId) && beside.has(f.personId) && !outside(lasting, f.personId) && !(whom && Math.abs(heightOf(lasting, whom.personId) - heightOf(lasting, f.personId)) > 5) && `, within reach${whom?.own ? "" : ` of ${whom?.name}`}`}
            {(book.bardic ?? [])
              .filter((d) => d.personId === f.personId)
              .map((d) => (
                <span key="bardic" className="fighter-given" title={heldWords(d)} data-bardic-die={d.sides}>
                  , holds a d{d.sides}
                </span>
              ))}
            {lasting
              // What they laid on the ground the map shows, and it is nothing on them (docs/rulebook.md R238).
              .filter((g) => g.personId === f.personId && g.what !== "prone" && !liesLoose(g))
              .map((g, i) => (
                <span key={i} className="fighter-given" title={givenWords(g)}>
                  , {shortOf(g)}
                  {g.what === "grappled" && g.escape !== undefined && ` by ${nameOf(g.by)}`}
                </span>
              ))}
            {/* A condition card on them, which no line of the fight left: given by hand or read from the story. */}
            {cardsOn(
              book.carded?.[f.personId] ?? [],
              new Set([...lasting.filter((g) => g.personId === f.personId).map((g) => g.what as string), ...(grounded(f.personId) ? ["prone"] : [])]),
            ).map((c) => (
              <span key={`card/${c.short}`} className="fighter-given" title={cardOnWords(f.name, c.name)} data-fighter-has={c.short}>
                , {c.short.replace(" ", "\u00a0")}
              </span>
            ))}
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
          <button type="button" {...shared} aria-pressed={map || (move === "cast" && !atOnce) ? chosen : undefined} onClick={press}>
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
  const whose = !now ? "" : now.own ? (fight.again ? "Your second turn" : "Your turn") : `${now.name}'s ${fight.again ? "second " : ""}turn`;
  const hint = ((): string => {
    if (busy) return "The narrator is still writing.";
    if (working === "finish") return "The fight is being told in short.";
    if (over === "won") return "Nobody against you is still standing.";
    if (over === "lost") return "Nobody on your side is still standing.";
    if (waits && offer) return `${offer.words} A Reaction can answer it.`;
    if (flees) return `${now?.name ?? "They"} moves out of reach. Strike as they go, or end their turn.`;
    if (fight.legend && !typing && stuck !== turnKey) return `A Legendary Action: ${fight.legend.name}.`;
    if (!mine) return typing ? "They wait until you have said it." : stuck === turnKey ? "The app could not play this turn." : "They make their move.";
    if (!canMove && decides) return "They are down.";
    if (!canMove) return now?.own ? "You are down. End your turn." : "They are down.";
    // spells/spell-descriptions/command: they "follow the command on its next turn", and the turn holds nothing else.
    if (left.told) return commandHint(left.told.word, now?.name ?? "", now?.own === true, obeyed, left.told.source);
    // spells/spell-descriptions/stinking-cloud: "the creature can't take an action or a Bonus Action."
    if (left.none) return `No action this turn. ${now?.own ? "You" : "They"} can still move.`;
    if (move === "attack" && grabbing) return mark ? "" : grabbing === "help" ? "Press the enemy to distract." : grabbing === "grapple" ? "Press whom to grab." : "Press whom to shove.";
    if (move === "attack") return mark ? "" : "Press whom to attack.";
    if (area) return "";
    if (castStops) return castStops;
    if (move === "cast" && spell && moving) return "The creature it is on is down. Press the one it moves to, then move it.";
    if (move === "cast" && spell && going) return `${atOnce ? "Press whom it strikes." : "Press everyone it comes down on."} ${goesWords(going)}`;
    if (move === "cast" && spell && repeating && isBead(spell.name)) return `Letting go of the bead explodes it, and costs nothing of the turn.${map ? "" : " Press everyone who is near it now, or nobody for whoever it was cast at."}`;
    if (move === "cast" && spell && repeating && isPhantasm(spell.name)) return phantasm ? `${phantasm.who} believes in what they see. If it could hurt them, it can now: 2d8 Psychic damage, for nothing of the turn.` : "Nobody believes in it.";
    if (move === "cast" && spell && looking) return "Press whom they look at next, and what it does to them. It takes the action, and whoever withstood this casting cannot be looked at again.";
    if (move === "cast" && spell && repeating) return heated ? `${spell.name} is on ${heated.who}'s ${heated.word}. It does its damage again for a Bonus Action.` : "Press whoever it is on.";
    if (move === "cast" && spell && steering) return spellArea(spell.name)?.rolls ? "Press whose space it rolls into first, then whoever else is within 5 feet of it, then move it." : `Press everyone ${areaOf(spell.name)} is on after the move, then move it.`;
    if (move === "cast" && spell && !atOnce && most > 0) {
      const many = most === 1 ? "the one it is for" : `whom it is for, ${most} at most`;
      return rolls || spell.named ? `Press ${many}, then cast it.` : `Press ${many}, or nobody for the caster alone, then cast it.`;
    }
    if (move === "cast" && spell && strike) return hitWaits(spell) ? "It waits for a hit of theirs." : "It is for the one who was hit: cast it.";
    if (move === "cast" && spell) return atOnce ? "Press whom to cast it at." : rolls ? "Press everyone it is for, then cast it." : "Press whom it is for, if anyone, then cast it.";
    if (move === "cast") return "Which spell?";
    if (move === "ready") return "What to do, and what to wait for.";
    if (spot) return "";
    if (blinks) return walk.blink!.leaps ? "Press the square they come down on." : walk.blink!.trees ? "Press the square they come out on." : "Press the square they are on now.";
    // spells/spell-descriptions/sanctuary: "either choose a new target or lose the attack or spell".
    if (left.turned) return left.turned.kind === "attack" ? `The attack with ${left.turned.name} was turned. Attack somebody else with it, or let it go.` : `${left.turned.name} was turned. Cast it at somebody else, or let it go.`;
    if (left.attacks > 0) return `${left.attacks === 1 ? "One more attack" : `${left.attacks} more attacks`} this turn. Press whom to attack.`;
    if (left.blow) return `One ${left.blow} more, with up to half their Speed to get there. Press whom to attack.`;
    if (left.strikes > 0) return `${left.strikes === 1 ? "One Unarmed Strike" : `${left.strikes} Unarmed Strikes`} left. Press whom to strike.`;
    const told = pets.find((p) => p.left.strikes > 0);
    if (told) return `${told.f.name} has ${told.left.strikes === 1 ? "a strike" : `${told.left.strikes} strikes`} left. Press whom to attack.`;
    if (spent && left.cleave && !left.cleaved && strikes.length > 0) return "Cleave: one more attack, at somebody beside who you hit.";
    if (spent && strikes.length === 0 && ready[0]) return `The action is used. ${ready[0].f.name} can still strike.`;
    if (spent) return strikes.length > 0 ? `The action is used. One more attack with ${attack.name} is there.` : "The action is used. End the turn, or do what is left of it.";
    if (acted) return "End the turn, or do something more with it.";
    if (decides) return typing ? "They wait until you have said it." : `${now?.name ?? "They"} decides what to do. Take over to choose for them.`;
    if (sheet.familiar) return "A familiar makes no attack. Let them decide, or end the turn.";
    if (map) return now?.own ? "Press a lit square to walk, or somebody to attack." : "Walk or strike for them, or let them decide.";
    return now?.own ? "What do you do?" : "Choose for them, or let them decide.";
  })();

  const pressed = (m: Move): (() => void) => () => {
    unpress();
    setMove(move === m ? null : m);
  };
  const endTurn = (primary: boolean): ReactNode => (
    <Button look={primary ? "primary" : undefined} disabled={held} onClick={() => void byPlayer(() => ask({ do: "next", personId: fight.turn }))} data-end-turn>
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
    if (waits && offer) {
      return (
        <div className="fight-choices" role="group" aria-label={offer.spell ? `Answer ${offer.spell}` : "Answer the hit"} data-fight-answer>
          {offer.answers.map((a) => (
            <button key={`${a.id}/${a.personId}/${a.amount ?? ""}/${a.at ?? ""}`} type="button" className="fight-choice" disabled={held} onClick={() => void act("move", () => actions.answer({ answer: a.id, personId: a.personId, ...(a.amount === undefined ? {} : { amount: a.amount }), ...(a.at === undefined ? {} : { at: a.at }) }))} data-answer={a.id}>
              <b>
                {a.personId === own?.personId ? a.name : `${a.who}: ${a.name}`}
                {a.paid ? `, ${a.paid}` : a.amount === undefined || a.id === "hellish-rebuke" ? "" : ` (${a.amount})`}
              </b>
              <span>{a.would}</span>
            </button>
          ))}
          <button type="button" className="fight-choice" disabled={held} onClick={() => setTaken(offer.messageId)} data-answer="none">
            <b>{offer.spell ? "Let it stand" : "Take the hit"}</b>
            <span>No Reaction is spent.</span>
          </button>
        </div>
      );
    }
    if (mending) {
      return (
        <div className="fight-choices" role="group" aria-label="A roll that failed" data-fight-mend>
          {mendRows(mends).flatMap((r) =>
            r.ways.map((o) => (
              <button key={`${o.personId}/${o.how}/${o.by ?? ""}/${r.words}`} type="button" className="fight-choice" disabled={held} onClick={() => void act("move", () => actions.mend(mendRequest(o)))} data-mend-how={o.how}>
                <b>{o.label}</b>
                <span>{r.words}</span>
              </button>
            )),
          )}
          <button type="button" className="fight-choice" disabled={held} onClick={() => setStood(mends[0]!.messageId)} data-mend-how="none">
            <b>Let it stand</b>
            <span>Nothing is spent.</span>
          </button>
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
      ) : flees ? (
        <div className="fight-moves">{endTurn(false)}</div>
      ) : null;
    }
    if (!canMove) return <div className="fight-moves">{endTurn(true)}</div>;
    // Whoever follows a command has nothing to choose: ending the turn does what the word says.
    if (left.told) return <div className="fight-moves">{endTurn(true)}</div>;
    return (
      <div className="fight-moves">
        <Button look={spent || (move !== null && move !== "attack") ? undefined : "primary"} disabled={held || (strikes.length === 0 && ready.length === 0)} aria-pressed={move === "attack"} onClick={pressed("attack")}>
          Attack
        </Button>
        {spells.length > 0 && (
          <Button disabled={held} aria-pressed={move === "cast"} onClick={pressed("cast")}>
            Cast
          </Button>
        )}
        {usesOfTurn?.actions.some((a) => a.feature !== CARRIED) && (
          <Button disabled={held} aria-pressed={move === "features"} onClick={pressed("features")}>
            Features
          </Button>
        )}
        {usesOfTurn?.actions.some((a) => a.feature === CARRIED) && (
          <Button disabled={held} aria-pressed={move === "carried"} onClick={pressed("carried")}>
            Items
          </Button>
        )}
        {book.hide?.personId === fight.turn && (
          <Button disabled={held || noHide !== ""} title={noHide || hideDoes(hides)} onClick={() => grab(fight.turn, fight.turn, "hide")} data-grab="hide">
            {HIDE}
          </Button>
        )}
        {book.search?.personId === fight.turn && (
          <Button disabled={held || noSearch !== ""} title={noSearch || searchDoes(book.search.whom)} onClick={() => grab(fight.turn, fight.turn, "search")} data-grab="search">
            {SEARCH}
          </Button>
        )}
        {book.ready?.personId === fight.turn && (
          <Button disabled={held || noReady !== ""} title={noReady || READY_DOES} aria-pressed={move === "ready"} onClick={pressed("ready")} data-grab="ready">
            {READY}
          </Button>
        )}
        {berryOf !== null && (
          <Button disabled={held || noBerry !== ""} title={noBerry || BERRY_DOES} onClick={() => eat(fight.turn, berryOf)} data-berry={berryOf}>
            Eat a berry
          </Button>
        )}
        {grips.map((g) => (
          <Button key={`${g.by}/${g.source}`} disabled={held || (loose ? feetLeft(left, walks) < SLIP_FEET : left.actions <= 0)} title={loose ? `${UNBOUND}: 5 feet of movement, and no roll` : `Their action: Athletics or Acrobatics against ${g.escape}`} onClick={() => grab(fight.turn, g.by, "escape")} data-grab="escape">
            {loose ? "Slip free of" : "Get free of"} {nameOf(g.by)}
          </Button>
        ))}
        {holds.map((g) => (
          <Button key={`break/${g.by}/${g.source}`} disabled={held || (slipsOut(g) ? feetLeft(left, walks) < SLIP_FEET : left.actions <= 0)} title={slipsOut(g) ? `${UNBOUND}: 5 feet of movement, and no roll` : `Their action: ${triedBy(g)}`} onClick={() => breakOut(fight.turn, g)} data-grab="break">
            {breakButton(g.source, pulls(g), outOf(g))}
          </Button>
        ))}
        {ruled.map((g) => {
          const told = biddings[g.personId] ?? orderOf(g);
          return (
            <span key={`rule/${g.personId}`} className="fight-air" data-rule={g.personId}>
              <select aria-label={`What ${nameOf(g.personId)} is to do`} value={told} disabled={held} onChange={(e) => setBiddings({ ...biddings, [g.personId]: e.target.value })}>
                <option value="fight">fight on our side</option>
                {fight.fighters.filter((x) => x.personId !== g.personId && x.personId !== fight.turn && x.side !== now?.side).map((x) => (
                  <option key={x.personId} value={`at/${x.personId}`}>
                    go for {x.name}
                  </option>
                ))}
                <option value="stay">stand still</option>
                <option value="leave">go away</option>
              </select>
              <Button disabled={held || told === orderOf(g)} title={told === orderOf(g) ? "That is what they are doing" : "It takes nothing of the turn"} onClick={() => tellRuled(g.personId, told)} data-grab="order">
                Tell {nameOf(g.personId)}
              </Button>
            </span>
          );
        })}
        {compelled[0] &&
          DRIVES.map((way) => (
            <Button key={`drive/${way}`} disabled={held || missing(left, true, ["bonus"]) !== ""} title={missing(left, true, ["bonus"]) || `A Bonus Action: ${compelled.map((g) => g.who).join(", ")} go that way as their next turn begins`} onClick={() => tellRuled(compelled[0]!.personId, way)} data-grab={`drive-${way}`}>
              {way === "away" ? "Send them away" : "Draw them near"}
            </Button>
          ))}
        {sleepers.map((x) => (
          <Button key={`wake/${x.personId}`} disabled={held || left.actions <= 0} title="Their action, from within 5 feet" onClick={() => wake(x.personId)} data-grab="wake">
            Shake {x.name} awake
          </Button>
        ))}
        {ablaze.map((x) => (
          <Button key={`douse/${x.personId}`} disabled={held || left.actions <= 0} title={douseDoes(x.personId === fight.turn)} onClick={() => putOut(x.personId)} data-grab="douse">
            {x.personId === fight.turn ? DOUSE : `Put out the fire on ${x.name}`}
          </Button>
        ))}
        {wounded.map((x) => (
          <Button key={`stanch/${x.personId}`} disabled={held || left.actions <= 0} title={stanchDoes(x.wound!.stanch ?? 0, x.personId === fight.turn)} onClick={() => stanchWound(x.personId)} data-grab="stanch">
            {x.personId === fight.turn ? STANCH : `Stanch the wound on ${x.name}`}
          </Button>
        ))}
        {webbed.map((x) => (
          <Button key={`cut/${x.personId}`} disabled={held || (left.actions <= 0 && left.attacks <= 0)} title={cutDoes(x.web!, x.personId === fight.turn)} onClick={() => cutFree(x.personId)} data-grab="cut">
            {cutPress(x.web!, x.personId === fight.turn ? "" : x.name)}
          </Button>
        ))}
        {torch && (
          <Button key="torch" disabled={held} title={`${torch.says}`} onClick={() => void act("move", () => actions.use({ personId: fight.turn, action: torch.id }))} data-grab="light">
            Light a {torch.name}
          </Button>
        )}
        {airs.map(({ id, wings }) => {
          const to = airTo(id, wings);
          const at = heightOf(lasting, id);
          const goal = to.includes(heights[id] ?? -1) ? heights[id]! : at === 0 ? (to.find((h) => h <= 30) ?? to[0]) : to.at(-1);
          const why = airWhy(id, wings);
          if (goal === undefined) return null;
          return (
            <span key={`air/${id}`} className="fight-air" data-air={id}>
              <select aria-label={`How high ${nameOf(id)} is to be`} value={goal} disabled={held || why !== ""} onChange={(e) => setHeights({ ...heights, [id]: Number(e.target.value) })}>
                {to.map((h) => (
                  <option key={h} value={h}>
                    {h === 0 ? "the ground" : `${h} feet up`}
                  </option>
                ))}
              </select>
              <Button disabled={held || why !== ""} title={why || (wings ? `${Math.abs(goal - at)} feet of movement` : id === fight.turn ? "Part of their move" : "Their action")} onClick={() => toHeight(id, goal)} data-grab="height">
                {wings ? "Fly there" : id === fight.turn ? "Float there" : `Move ${nameOf(id)} there`}
              </Button>
            </span>
          );
        })}
        {frees.map((g) => (
          <Button key={`free/${g.personId}/${g.by}/${g.source}`} disabled={held || left.actions <= 0} title={`Their action: ${triedBy(g, false)}, to free ${nameOf(g.personId)}${g.stings ? `. Reaching in does them ${hurtsDice(g.stings)} ${g.stings.kind} damage` : ""}`} onClick={() => breakOut(fight.turn, g)} data-grab="break-other">
            {outOf(g) ? breakButton(g.source, "", outOf(g), nameOf(g.personId)) : pulls(g) ? `Pull ${pulls(g)} off ${nameOf(g.personId)}` : `Free ${nameOf(g.personId)} of ${breakRule(g.source).is ?? g.source}`}
          </Button>
        ))}
        {(map ? [] : areas).map((g) => {
          const need = g.out ?? 0;
          const runs = feet < need && feetRunning >= need;
          // Spike Growth: the way out hurts, and the button says how much before it is pressed.
          const costs = `${g.flat ? "" : ": every foot there costs 1 extra"}${g.walks ? `${g.flat ? ":" : ", and"} ${walkCosts(g.walks, need, g.flat)}` : ""}`;
          const why = pinned ? "They cannot move now" : feet >= need ? `${need} feet of movement${costs}` : runs ? `The Dash action${sprint ? ", for their Bonus Action," : ""} and ${need} feet of movement${costs}` : `${need} feet of movement, and ${feet} are left this turn`;
          return (
            <Button key={`leave/${g.by}/${g.source}`} disabled={held || pinned || (feet < need && !runs)} title={why} onClick={() => getOut(fight.turn, g, runs)} data-grab={runs ? "leave-dash" : "leave"}>
              {runs ? `Dash out of ${areaOf(g.source)}` : `Leave ${areaOf(g.source)}`}
              {g.walks && ` (${walkShort(g.walks, need, g.flat)})`}
            </Button>
          );
        })}
        {(map ? [] : pets).flatMap((p) =>
          standsIn(lasting, p.f.personId)
            .filter((g) => g.out !== undefined)
            .map((g) => (
              <Button key={`leave/${p.f.personId}/${g.by}/${g.source}`} disabled={held} title={`${g.out} feet of ${p.f.name}'s movement${g.flat ? "" : ": every foot there costs 1 extra"}`} onClick={() => getOut(p.f.personId, g, false)} data-grab="companion-leave">
                {p.f.name}: leave {areaOf(g.source)}
              </Button>
            )),
        )}
        {commandsQuick(classStateOf(sheet)) &&
          pets.flatMap((p) =>
            breakable(lasting, p.f.personId).map((g) => (
              <Button key={`break/${p.f.personId}/${g.by}/${g.source}`} disabled={held || !left.bonus || p.left.actions <= 0} title={`A Bonus Action: ${breakSure(g.source, true) ? "no roll" : `${p.f.name} makes ${triedBy(g)}`}`} onClick={() => breakOut(p.f.personId, g)} data-grab="companion-break">
                {p.f.name}: {breakButton(g.source, pulls(g), outOf(g)).replace(/^(Pull|Get)/, (w) => w.toLowerCase())}
              </Button>
            )),
          )}
        {commandsQuick(classStateOf(sheet)) &&
          pets.flatMap((p) =>
            heldBy(lasting, p.f.personId).map((g) => (
              <Button key={`${p.f.personId}/${g.by}/${g.source}`} disabled={held || !left.bonus || p.left.actions <= 0} title={`A Bonus Action: ${p.f.name} rolls Athletics or Acrobatics against ${g.escape}`} onClick={() => grab(p.f.personId, g.by, "escape")} data-grab="companion-escape">
                {p.f.name}: get free of {nameOf(g.by)}
              </Button>
            )),
          )}
        {decides && (
          <Button disabled={held} onClick={() => setByHand(turnKey)} data-take-over>
            Take over
          </Button>
        )}
        {!now?.own && !acted && !decides && (
          <Button disabled={held} onClick={() => void act("move", () => ask({ do: "play", personId: fight.turn }))}>
            Let them decide
          </Button>
        )}
        {endTurn(spent)}
      </div>
    );
  })();

  /** What a pressed move needs to know before it is aimed. */
  // Magic Weapon on the weapon an attack is made with: its numbers are shown as the app will roll them.
  const spelt = (a: Attack): Pick<Attack, "bonus" | "damage"> => honedAttack(a, honedOn(lasting, fight.turn, a));
  const choices = ((): ReactNode => {
    if (move === "attack" && canMove) {
      return (
        <div className="fight-choices" role="group" aria-label="With what">
          {attacks.map((a) => (
            <button key={a.name} type="button" className="fight-choice" disabled={!strikes.includes(a)} title={cannot(a)} aria-pressed={!grabbing && !pet && a === attack} onClick={() => {
              setAttackName(a.name);
              setPetId(0);
              setHands("");
            }}>
              <b>{a.name}</b>
              <span data-attack-numbers>
                {signed(spelt(a).bonus)} to hit, {damageWords(spelt(a).damage)}
                {masteryOf(sheet, a) && `, ${masteryOf(sheet, a)}`}
                {mark !== 0 && planOf(mark, a, howOf(a, thrown ? "ranged" : "melee"))?.problem && ". Not from here"}
              </span>
            </button>
          ))}
          {pets.flatMap((p) =>
            attacksOf(p.sheet).map((a) => (
              <button key={`${p.f.personId}/${a.name}`} type="button" className="fight-choice" disabled={p.why !== ""} title={p.why} aria-pressed={!grabbing && p === pet && a === attack} onClick={() => { setAttackName(a.name); setPetId(p.f.personId); setHands(""); }} data-companion-attack={p.f.name}>
                <b>
                  {p.f.name}: {a.name}
                </b>
                <span>
                  {signed(a.bonus)} to hit, {damageWords(a.damage)}
                </span>
              </button>
            )),
          )}
          {grabs.map((g) => (
            <button key={g.id} type="button" className="fight-choice" disabled={noHands !== ""} title={noHands || g.does} aria-pressed={grabbing === g.id} onClick={() => setHands(grabbing === g.id ? "" : g.id)} data-grab={g.id}>
              <b>{g.name}</b>
              <span>{g.id === "grapple" ? "They cannot move away" : g.id === "prone" ? "To the ground" : "5 feet away"}</span>
            </button>
          ))}
          <button type="button" className="fight-choice" disabled={noHelp !== ""} title={noHelp || HELP_DOES} aria-pressed={grabbing === "help"} onClick={() => setHands(grabbing === "help" ? "" : "help")} data-grab="help">
            <b>{HELP}</b>
            <span>An ally's next attack on them</span>
          </button>
          {!grabbing && attack.reach === "either" && (
            <button type="button" className="fight-choice" aria-pressed={thrown} onClick={() => setThrown(!thrown)}>
              <b>From a distance</b>
              <span>Thrown or shot</span>
            </button>
          )}
          {(grabbing ? [] : ticks).map((t) => (
            <button key={t.id} type="button" className="fight-choice" title={t.says} aria-pressed={ticked.includes(t)} onClick={() => setExtras({ ...extras, [t.id]: !(extras[t.id] ?? starts(t)) })}>
              <b>{t.name}</b>
              <span>{t.kinds ? kindOf(t) : t.id === QUICK_ATTACK ? "For their Bonus Action" : t.id === gift?.id ? "From the giants" : t.id.startsWith(OWN) ? "From their subclass" : t.id === SNEAK ? "Advantage, or an ally beside them" : "From their class"}</span>
            </button>
          ))}
          {(grabbing ? [] : ticks)
            .filter((t) => t.kinds && ticked.includes(t))
            .map((t) => (
              <select key={t.id} aria-label={`${t.name}: the damage`} value={kindOf(t)} onChange={(e) => setKinds({ ...kinds, [t.id]: e.target.value })}>
                {t.kinds!.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            ))}
          {swings && besides.length > 1 && (
            <select aria-label="Who else the swing reaches" value={secondId} onChange={(e) => setSecondId(Number(e.target.value))} data-attack-second>
              <option value={0}>Then whoever is next</option>
              {besides.map((f) => (
                <option key={f.personId} value={f.personId}>
                  Then {f.name}
                </option>
              ))}
            </select>
          )}
          {canSwap(blowSheet) &&
            masteryOf(blowSheet, attack) &&
            SWAPS.map((m) => (
              <button key={m} type="button" className="fight-choice" aria-pressed={swap === m} onClick={() => setSwap(swap === m ? "" : m)}>
                <b>{m}</b>
                <span>Instead of {masteryOf(blowSheet, attack)}</span>
              </button>
            ))}
          <button type="button" className="fight-choice fight-choice-more" onClick={() => setMove("attack-form")}>
            {map ? "Knock them out, and the rest" : "Cover, range and the rest"}
          </button>
          <WhatEachDoes
            words={[
              ...[...new Set([...attacks.map((a) => masteryOf(sheet, a)), ...(canSwap(blowSheet) && masteryOf(blowSheet, attack) ? SWAPS : [])])].flatMap((m) => (m ? [[m, MASTERY_WORDS[m] ?? ""] as const] : [])),
              ...grabs.map((g) => [g.name, g.does] as const),
              [HELP, HELP_DOES] as const,
              ...ticks.map((t) => [t.name, t.says] as const),
            ]}
          />
        </div>
      );
    }
    if (move === "ready" && canMove && book.ready?.personId === fight.turn) {
      return <ReadyChoices key={`ready/${fight.turn}`} view={book.ready} who={nameOf(fight.turn)} foes={fight.fighters.filter((f) => f.side !== now?.side && !dead(f.personId))} held={held} why={noReady} onReady={getReady} />;
    }
    if (move === "cast" && canMove) {
      return (
        <div key="cast" className="fight-choices" role="group" aria-label="Which spell">
          {divine && (
            <div className="fight-cast">
              <select
                aria-label="Level of the spell"
                value={godLevel ?? 5}
                onChange={(e) => {
                  setGodLevel(Number(e.target.value));
                  setSpellName("");
                  setPicked([]);
                }}
                data-cast-divine-level
              >
                {[...new Set(caster!.divine!.map((s) => s.level))].map((l) => (
                  <option key={l} value={l}>
                    {l === 0 ? "Cantrips" : `Level ${l}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="fight-spells">
            {spells.map((s) => (
              <button
                key={s.name}
                type="button"
                className="fight-choice"
                disabled={noneLeft(s) || noTime(s) !== ""}
                aria-pressed={s === spell}
                title={noTime(s) || s.meta}
                onClick={() => {
                  setSpellName(s.name);
                  setPicked([]);
                  setPoint(null);
                  setOther([]);
                  setByPoints(false);
                  setOnSlot(null);
                }}
              >
                <b>{s.name}</b>
                <span>{noneLeft(s) ? "None left" : !movesNow(s) && !castAlready(s) && (caster?.barred || (s.barred && !s.reacts)) ? "Not now" : s.reacts || s.way?.at ? "Reaction" : noTime(s) ? (noTime(s) === hitWaits(s) ? "After a hit" : "Not this turn") : steersNow(s) ? "Move it" : goingNow(s) ? goingNow(s)!.card : repeatsNow(s) ? "Burn again" : s.quick ? "Bonus Action" : s.level === 0 ? "Cantrip" : `Level ${s.level}`}</span>
              </button>
            ))}
            {caster?.divine && (
              <button
                type="button"
                className="fight-choice"
                aria-pressed={divine}
                onClick={() => {
                  setGodLevel(divine ? null : 5);
                  setSpellName("");
                  setPicked([]);
                  setPoint(null);
                  setOther([]);
                }}
                data-cast-divine
              >
                <b>Divine Intervention</b>
                <span>{divine ? "Back to their own spells" : "Any Cleric spell to level 5, no slot"}</span>
              </button>
            )}
            <button type="button" className="fight-choice fight-choice-more" onClick={() => setMove("cast-form")}>
              Rituals and the rest
            </button>
          </div>
          {atOnce && gift && (
            <button type="button" className="fight-choice" title={gift.says} aria-pressed={giftOn} onClick={() => setExtras({ ...extras, [gift.id]: !giftOn })}>
              <b>{gift.name}</b>
              <span>From the giants</span>
            </button>
          )}
          {spell && canPoints(spell) && (
            <button type="button" className="fight-choice" aria-pressed={pointed} onClick={() => setByPoints(!byPoints)} data-cast-points>
              <b>
                For {spell.points!.cost} of {spell.points!.name}
              </b>
              <span>No spell slot, {spell.points!.left} left</span>
            </button>
          )}
          {spell && canFree(spell) && !moving && !steering && !repeating && !left.slot && slotsFor(spell).length > 0 && (
            <button type="button" className="fight-choice" aria-pressed={free} onClick={() => setOnSlot(free)} data-cast-free>
              <b>{spell.freeBy ? spell.freeBy.feature : "Without a spell slot"}</b>
              <span>{spell.freeBy?.self ? "On themselves, no spell slot" : spell.freeBy ? `No spell slot, once before ${spell.freeBy.back}` : `${spell.free} left`}</span>
            </button>
          )}
          {spell?.storm !== undefined && !repeating && (
            <button type="button" className="fight-choice" aria-pressed={inStorm} onClick={() => setStorm(!inStorm)} data-cast-storm>
              <b>{STORM_TICK}</b>
              <span>{STORM_DOES}</span>
            </button>
          )}
          {turns && (
            <button type="button" className="fight-choice" aria-pressed={turned} onClick={() => setTurned(!turned)} data-cast-turned>
              <b>{turns} damage</b>
              <span>In place of its own</span>
            </button>
          )}
          {eye && (
            <button type="button" className="fight-choice" disabled={eyeWhy !== ""} title={eyeWhy} aria-pressed={through} onClick={() => setThroughOn(through ? "" : turnKey)} data-cast-through>
              <b>From {eye.who}'s space</b>
              <span>Gaze of Two Minds</span>
            </button>
          )}
          {metaQuick.map((o) => (
            <button
              key={o.id}
              type="button"
              className="fight-choice"
              disabled={o.why !== ""}
              title={o.why || o.does}
              aria-pressed={metaIds.includes(o.id)}
              onClick={() => setMetaOn(metaOn.includes(o.id) ? metaOn.filter((i) => i !== o.id) : [...metaOn, o.id])}
              data-cast-metamagic={o.id}
            >
              <b>{o.name}</b>
              <span>{meta?.free === o.id ? "For nothing this turn" : `${o.cost} Sorcery Point${o.cost === 1 ? "" : "s"} of ${caster?.meta?.points ?? 0}`}</span>
            </button>
          ))}
          {meta && meta.options.some((o) => SAID.includes(o.id)) && (
            <button type="button" className="fight-choice fight-choice-more" onClick={() => setMove("cast-form")} data-cast-metamagic-more>
              {meta.options
                .filter((o) => SAID.includes(o.id))
                .map((o) => o.name.replace(/ Spell$/, ""))
                .join(", ")}{" "}
              Spell
            </button>
          )}
          {meta?.problem && (
            <p className="fine fight-keeps" data-cast-metamagic-problem>
              {meta.problem}
            </p>
          )}
          {spell && (levels.length > 1 || needsChoice || (!atOnce && !area)) && (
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
              {needsChoice && (
                <>
                  <ChoiceSelect choice={spell.choice!} value={choiceNow} onChange={setChosen} aimed={picked} empty={`Choose the ${spell.choice!.what}`} label={spell.choice!.ratings ? "The form they take" : `The ${spell.choice!.what} it is for`} />
                  <EachChoice choice={spell.choice!} each={each} onChange={setEach} aimed={picked} nameOf={nameOf} />
                </>
              )}
              {!atOnce && !area && (
                <Button look="primary" disabled={held || castStops !== "" || (!!strike && hitWaits(spell) !== "") || (!strike && !onSelf && (!!rolls || !!spell.named) && picked.length === 0 && !(repeating && (heated || isBead(spell.name) || isPhantasm(spell.name)))) || (moving ? picked.length !== 1 : !strike && most > 0 && picked.length > most) || (needsChoice && !choiceNow && !spell.choice!.none) || !!meta?.problem} onClick={() => castAt(strike ? [] : picked)}>
                  {moving || steering ? "Move" : going ? going.press : repeating ? (isBead(spell.name) ? "Explode" : isPhantasm(spell.name) ? "Strike with" : looking ? "Look again with" : "Burn again with") : "Cast"} {spell.name}
                </Button>
              )}
            </div>
          )}
          {(caster?.holding || caster?.ends) && (
            <div className="fight-spells" role="group" aria-label="End a spell" data-cast-enders>
              {[...(caster.holding ? [caster.holding] : []), ...(caster.ends ?? [])].map((name) => (
                <button key={name} type="button" className="fight-choice fight-choice-more" disabled={held} title="It takes nothing of the turn" onClick={() => void byPlayer(() => actions.cast({ personId: fight.turn, spell: "", ...(name === caster.holding ? { stop: true } : { dismiss: name }) }))} data-cast-ender={name}>
                  End {name}
                </button>
              ))}
            </div>
          )}
          {spell?.effect?.when === "later" && goesOn(spell.name)?.waits && !going && (
            <p className="fine fight-keeps" data-cast-waits>
              {WAITS_KEEPS}
            </p>
          )}
          {spell?.way && (
            <p className="fine fight-keeps" data-cast-way>
              {spell.way.says}
            </p>
          )}
          <WhatEachDoes
            words={[
              // What keeps them from it now comes first: on a phone there is no pointer to rest on the button.
              ...spells.map((s) => [s.name, `${!caster?.barred && s.barred && !s.reacts && !movesNow(s) && !castAlready(s) ? `Not now: ${s.barred} ` : ""}${s.meta} ${spellWords.get(s.name) ?? ""}`] as const),
              ...(atOnce && gift ? [[gift.name, gift.says] as const] : []),
              ...metaQuick.map((o) => [o.name, o.does] as const),
            ]}
          />
          {spell?.asks && !castAlready(spell) && !movesNow(spell) && (
            <p className="fine fight-keeps" data-cast-asks>
              It takes: {spell.asks}.
            </p>
          )}
          {spell?.keeps && (
            <p className="fine fight-keeps" data-cast-keeps>
              {spell.keeps}
            </p>
          )}
          {spell?.ends && (
            <p className="fine fight-keeps" data-cast-ends>
              {spell.ends}
            </p>
          )}
          {spell?.sees && (
            <p className="fine fight-keeps" data-cast-sees>
              {SEEN_KEEPS}
            </p>
          )}
          {spell && kindRule(spell.name) && (
            <p className="fine fight-keeps" data-cast-kind>
              {kindKeeps(kindRule(spell.name)!)}
            </p>
          )}
          {spell && strike && (
            <p className="fine fight-keeps" data-cast-strike>
              {onHitKeeps(strike, { level: spell.level, slot: bySlot ? slotNow : spell.level })}
            </p>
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
    if (move === "attack-form") return <AttackForm book={book} had={had} onAttack={actions.attack} onClose={close} />;
    if (move === "cast-form") return <CastForm book={book} onCast={actions.cast} onClose={close} />;
    if (move === "features") return <FeaturesForm key="own" book={book} only="own" onUse={actions.use} onClose={close} />;
    if (move === "carried") return <FeaturesForm key="carried" book={book} only="carried" onUse={actions.use} {...(map ? { onLay: layFrom } : {})} onClose={close} />;
    if (move === "ground") return <GroundForm worldId={worldId} ground={map?.ground} own={book.grounds ?? []} onDo={(ground) => actions.fight({ do: "map", ground })} onClose={close} />;
    if (move === "light") return <LightForm now={map?.light?.pick} seers={map?.light?.seers ?? []} onDo={(light) => actions.fight({ do: "light", light })} onClose={close} />;
    if (move === "more") return <FightForm book={book} onDo={actions.fight} onOpponents={actions.opponents} onClose={close} />;
    return null;
  })();

  // ---- the map, and what a press on it offers ---------------------------------------------
  const short = map ? shortNames(fight.fighters) : null;
  // Whoever has somebody's body is nowhere to be seen (docs/rulebook.md R276).
  const tokens: Token[] = fight.fighters.filter((f) => !bodyOf(lasting, f.personId)).map((f) => ({
    personId: f.personId,
    name: f.name,
    short: short?.get(f.personId) ?? "",
    side: f.side,
    turn: f.personId === fight.turn,
    down: !up(f.personId),
    marked: mark === f.personId || caughtIn.includes(f) || (move === "cast" && picked.includes(f.personId)),
  }));
  const pressPerson = (id: number): void => {
    const f = fight.fighters.find((x) => x.personId === id);
    if (!f || held) return;
    const press = aim(f);
    if (press) return press();
    setSpot(null);
    // Pressing whoever can walk now says it is they who do; anybody else is only looked at.
    if (move === null && canMove && map?.walks.some((w) => w.personId === id)) {
      setMark(0);
      setWalkerId(id);
    } else setMark(mark === id ? 0 : id);
  };
  const pressSquare = (to: Square): void => {
    if (held || !walk || !canMove) return;
    // A press beside everything puts back what was pressed.
    if (move === "attack" || mark) {
      setMove(null);
      setMark(0);
      return;
    }
    if (move === null) setSpot(spot && sameSquare(spot, to) ? null : to);
  };
  const looked = mark ? fight.fighters.find((f) => f.personId === mark) : undefined;
  const striking = looked && move === "attack" && canMove ? looked : undefined;
  const casting = looked && move === "cast" && atOnce && canMove && !!spell ? looked : undefined;
  const enter = (): void => {
    if (walking) goThere();
    else if (striking) doStrike();
    else if (casting && !castStops) castAt([casting.personId]);
    else if (area) castArea();
  };
  const forget = (
    <Button
      disabled={held}
      onClick={() => {
        unpress();
        if (move === "attack") setMove(null);
      }}
    >
      Cancel
    </Button>
  );
  /** What stands under the map in place of the moves, once something on it is pressed. */
  const offered = ((): ReactNode => {
    if (!map || form) return null;
    if (area && spill) {
      return (
        <div className="fight-offer" role="group" aria-label={`Where ${spill.area} ${spill.plain ? "goes" : "go"}`} data-map-aim>
          <p aria-live="polite">
            <b>{spill.name}</b> {spill.once ? "takes one square" : `cover${spill.plain ? "s" : ""} a ${spill.feet}-foot square`}, within {spill.within} feet of {nameOf(lay!.personId)}. {spill.plain ?? `Whoever comes onto it makes a Dexterity saving throw against ${spill.dc}, or they ${spill.risks}.`}
            {laid?.why ? <b data-map-wrong> {laid.why}</b> : inIt.length > 0 && ` ${listOf(inIt.map((f) => f.name))} ${inIt.length === 1 ? "stands" : "stand"} there already${spill.plain ? "" : `, and ${inIt.length === 1 ? "makes" : "make"} none for staying`}.`}
          </p>
          <p className="fine">Press where it goes, or drag it.{FINGERS && " Two fingers move the map."}</p>
          <div className="fight-moves">
            <Button
              disabled={held}
              onClick={() => {
                unpress();
                setLaying(null);
                setMove("carried");
              }}
            >
              Cancel
            </Button>
            <Button look="primary" disabled={held || areaStops !== ""} onClick={layIt} data-map-go>
              {spill.plain ? spill.button : `${spill.once ? "Set" : "Spread"} ${spill.area}`}
            </Button>
          </div>
        </div>
      );
    }
    if (area && spell) {
      const own = caughtIn.filter((f) => f.side === now?.side && !heals);
      const left = sparing ? inIt.filter((f) => !caughtIn.includes(f)) : [];
      return (
        <div className="fight-offer" role="group" aria-label={`Where ${spell.name} goes`} data-map-aim>
          <p aria-live="polite">
            <b>{spell.name}</b> is {areaWords(area)}. {laid?.why || (caughtIn.length > 0 ? `It ${heals ? "reaches" : "catches"} ${listOf(caughtIn.map((f) => f.name))}.` : areaStops || "Nobody stands in it now.")}
            {!laid?.why && own.length > 0 && <b data-map-own> {listOf(own.map((f) => (f.own ? "You" : f.name)))} {own.length === 1 && !own[0]!.own ? "is" : "are"} on your own side.</b>}
            {left.length > 0 && ` It leaves ${listOf(left.map((f) => f.name))} out.`}
            {caughtIn.length > 0 && !laid?.why && areaStops && ` ${areaStops}`}
          </p>
          {going && <p className="fine">{goesWords(going)}</p>}
          {isAimed(area) && (
            <p className="fine">
              {area.self ? "Press where it goes toward, or drag it round." : "Press where it goes, or drag it."}
              {sparing && " Press somebody in it to leave them out or take them in."}
              {FINGERS && " Two fingers move the map."}
            </p>
          )}
          <div className="fight-moves">
            <Button
              disabled={held}
              onClick={() => {
                unpress();
                setMove(null);
              }}
            >
              Cancel
            </Button>
            <Button look="primary" disabled={held || areaStops !== ""} onClick={castArea} data-map-go>
              {steering ? "Move" : going ? going.press : "Cast"} {spell.name}
            </Button>
          </div>
        </div>
      );
    }
    if (!looked === !spot) return null;
    if (spot) {
      const jump = blinks && walk?.blink?.leaps && walking ? leapTo(walk, spot) : null;
      const past = [...new Set(((jump ?? goes)?.past ?? []).map((x) => nameOf(x.personId)))];
      const who = walk ? nameOf(walk.personId) : "";
      const says = !walk || !steps
        ? "Nobody of yours can walk now."
        : blinks
          ? walking
            ? walk.blink!.leaps ? `${who} leaps ${feetApart(walk.walker, { ...spot, size: walk.walker.size })} feet.` : `${who} stands here now.`
            : walk.blink!.trees ? `They come out beside another tree, no more than ${walk.blink!.trees} feet from the one they stepped into.` : `${walk.blink!.leaps ? "They can come down" : "They can be"} anywhere within ${walk.blink!.feet} feet${walk.blink!.unseen ? "" : " that they can see"}.`
          : walk.cannot
            ? walk.cannot
            : !goes
              ? `Too far: ${walk.feet} feet are left${ways?.run ? `, and ${walk.dashed} with the Dash action${walk.sprint ? ", for their Bonus Action" : ""}` : ""}.`
              : `${who} walks ${goes.feet} feet${far1 ? ` with the Dash action${walk.sprint ? ", for their Bonus Action" : ""}` : ""}, and has ${(far1 ? walk.dashed : walk.feet) - goes.feet} left.${goes.into.length > 0 ? ` That way goes into ${listOf([...new Set(goes.into.map((x) => areaOf(x.source)))])}.` : ""}${goes.hurts.length > 0 ? ` On that way they take ${hurtsSays(walk.areas, goes.hurts)}.` : ""}${(own1 ? ways?.own : ways?.run)?.any.get(keyOf(spot))?.inside ? ` ${solidSays}` : ""}`;
      return (
        <div className="fight-offer" role="group" aria-label="Walk" data-map-walk>
          <p aria-live="polite">
            {says}
            {past.length > 0 && <b data-map-past> {listOf(past)} may strike as they leave their reach.</b>}
          </p>
          <div className="fight-moves">
            {forget}
            {!blinks && walk && canSlip(walk) && (past.length > 0 || slipping) && (
              <Button disabled={held} aria-pressed={slipping} title={`The Disengage action${walk.slinks || walk.hurry[0] === "bonus" ? ", for their Bonus Action" : ""}: nobody strikes as they leave`} onClick={() => setSlips(!slipping)} data-map-slips>
                Disengage first
              </Button>
            )}
            {walking && (
              <Button look="primary" disabled={held} onClick={goThere} data-map-go>
                {blinks ? (walk.blink!.leaps ? "Leap there" : "Stand here") : far1 ? "Dash there" : "Walk there"}
              </Button>
            )}
          </div>
        </div>
      );
    }
    if (striking) {
      const into = among(striking.personId);
      const verb = grabbing ? (grabbing === "help" ? "distract" : grabbing === "grapple" ? "grab" : "shove") : "attack";
      return (
        <div className="fight-offer" role="group" aria-label={`Attack ${striking.name}`} data-map-strike>
          <p aria-live="polite">
            <b>{striking.name}.</b> {plan ? planWords(passedBy(plan), nameOf) : ""}
          </p>
          <div className="fight-moves">
            {forget}
            <Button look="primary" disabled={held || !!plan?.problem} onClick={doStrike} data-map-go>
              {plan?.way ? `Walk up and ${verb}` : `${verb[0]!.toUpperCase()}${verb.slice(1)} ${striking.name}`}
            </Button>
            {into && (
              <Button onClick={into} data-map-among>
                Into their space
              </Button>
            )}
          </div>
        </div>
      );
    }
    if (casting && spell) {
      return (
        <div className="fight-offer" role="group" aria-label={`Cast at ${casting.name}`} data-map-cast>
          <p aria-live="polite">
            <b>{casting.name}.</b> {castStops || castWords(casting.personId)}
          </p>
          <div className="fight-moves">
            {forget}
            <Button look="primary" disabled={held || castStops !== ""} onClick={() => castAt([casting.personId])} data-map-go>
              {going ? going.press : "Cast"} {spell.name}
            </Button>
          </div>
        </div>
      );
    }
    if (!looked) return null;
    const [me, to] = [placed(fight.turn), placed(looked.personId)];
    const into = among(looked.personId);
    return (
      <div className="fight-offer" role="group" aria-label={looked.name} data-map-look>
        <p aria-live="polite">
          <b>{looked.name}.</b> {cardWords(stands(looked.personId))}
          {grounded(looked.personId) && ", on the ground"}
          {lasting.filter((g) => g.personId === looked.personId && g.what !== "prone" && !liesLoose(g)).map((g) => `, ${shortOf(g)}`)}
          {me && to && looked.personId !== fight.turn && `, ${feetApart(me, to)} feet from ${now?.own ? "you" : nameOf(fight.turn)}`}.
        </p>
        <div className="fight-moves">
          <Button onClick={unpress}>Close</Button>
          {into && (
            <Button onClick={into} data-map-among>
              Into their space
            </Button>
          )}
        </div>
      </div>
    );
  })();
  const shownWay: Way | null = walking && !blinks ? goes : striking ? (plan?.way ?? null) : null;
  const shooter = placed(casting ? fight.turn : striker1);
  const waiting = (working === "finish" || working === "talk" || working === "tell") && <Spinner label={working === "talk" ? "They are answering" : working === "tell" ? "The narrator is answering" : "Telling it"} />;
  const turnWords = over ? (over === "won" ? "It is over" : "You are beaten") : whose;
  const talk = (
    <form
      className="fight-talk"
      onSubmit={(e) => {
        e.preventDefault();
        say("tell");
      }}
    >
      <input
        type="text"
        aria-label="Tell the narrator what you do"
        placeholder="Tell the narrator what you do"
        maxLength={TELL_MOST}
        value={line}
        onChange={(e) => setLine(e.target.value)}
        disabled={working === "talk" || working === "tell" || working === "finish" || busy}
        enterKeyHint="send"
      />
      <Button type="submit" disabled={held || !line.trim()}>
        Tell
      </Button>
      {team.length > 0 && line.trim() !== "" && (
        <Button className="fight-call" disabled={held || line.trim().length > TALK_MOST} onClick={() => say("talk")}>
          Say it to your team instead
        </Button>
      )}
    </form>
  );

  return (
    <div className="fight pressable" data-fight-screen data-map={map ? "" : undefined} data-form={form ? "" : undefined} data-aiming={canMove && (move === "attack" || move === "cast" || move === "lay") ? "" : undefined} data-whose={over ? "over" : mine ? "with" : "against"} data-chat={reading ? "open" : undefined} {...chat.hands}>
      <header className="fight-top">
        <h1>{why ? why.charAt(0).toUpperCase() + why.slice(1) : "A fight"}</h1>
        <span className="fight-count">Round {fight.round}</span>
        <FullWord />
        <a href={storyHref}>The story</a>
      </header>
      <div className="fight-sides">
        {side("with")}
        {side("against")}
      </div>
      {map && (
        <FightMap
          map={map}
          tokens={tokens}
          focus={walk?.personId ?? own?.personId ?? fight.turn}
          lit={lit}
          dim={dim}
          way={shownWay}
          walker={shownWay ? ((striking ? strikeWalk : walk)?.walker ?? null) : null}
          spot={spot}
          aim={(striking && !plan?.way) || casting ? (shooter ? { from: { x: shooter.x + 0.5, y: shooter.y + 0.5 }, to: mark } : null) : null}
          aiming={area && laid ? { squares: laid.squares, point: laid.at.to ?? laid.at.from, wrong: laid.why !== "", people: sparing, ...(isAimed(area) && !held ? { onPoint: setPoint } : {}) } : null}
          struck={struck}
          came={came}
          blows={blows}
          dungeon={state.dungeon?.now ?? null}
          onSquare={pressSquare}
          onPerson={pressPerson}
          onEnter={enter}
          leave={chat.swiping}
        />
      )}
      {map && !form && (
        <button type="button" className="fight-chat-open" onClick={() => setChat(true)} data-chat-open>
          <span aria-hidden="true">{"\u2039"}</span> What has happened {unread > 0 && <b data-unread={unread}>{unread} new</b>}
        </button>
      )}
      <div className="fight-chat" ref={chatBox} data-fight-chat>
        {map && !form && (
          <header className="fight-chat-top">
            <b>{turnWords}</b> {waiting}
            <Button small onClick={() => setChat(false)} data-chat-shut>
              Back to the map
            </Button>
          </header>
        )}
        <div
          className="fight-log"
          ref={log}
          onScroll={(e) => {
            if (inForm || e.target !== e.currentTarget) return;
            const now = spotOf(e.currentTarget);
            foot.current = follows(foot.current, logSpot.current, now);
            logSpot.current = now;
          }}
        >
          {form ?? (
            <div role="log" aria-label="What has happened">
              {before && (
                <article className="msg msg-narrator" data-age="0">
                  <StoryText text={before.text} worldId={worldId} people={state.people} knownNames={state.people.map((p) => p.name)} />
                </article>
              )}
              {shown.map((m, i) =>
                m.role === "event" ? (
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
        {map && !form && chat.near && talk}
      </div>
      <main className="fight-does-now">
        <p className="fight-turn" aria-live="polite">
          <b data-fight-turn>{turnWords}</b> <span>{hint}</span>
          {waiting}
        </p>
        {canMove && !over && (
          <ul className="fight-left" aria-label="Left of this turn">
            {(
              [
                ["Action", left.attacks > 0 ? `${left.attacks} attack${left.attacks === 1 ? "" : "s"} left` : left.actions > 1 ? "two left" : "", spent],
                ["Bonus Action", "", !left.bonus],
                ["Move", `${feet} feet`, feet === 0],
                ["Reaction", "", !left.reaction],
              ] as const
            ).map(([name, more, used]) => (
              <li key={name} data-used={used ? "true" : undefined} data-left={name}>
                <span>{name}</span>
                {/* Taken from the turn (Stinking Cloud), not spent in it. */}
                {used ? (left.none && (name === "Action" || name === "Bonus Action") ? " none" : " used") : more && ` ${more}`}
              </li>
            ))}
            {left.one && <li data-left="one">{oneWords(left.one)}</li>}
            {tired > 0 && <li data-left="tired">{tiredWords(tired)}</li>}
            {left.slow && <li data-left="slow">{slowWords(left.slow)}</li>}
            {left.told && <li data-left="told">{toldWords(left.told)}</li>}
            {left.none && <li data-left="none">{noneWords(left.none)}</li>}
          </ul>
        )}
        {offered && !striking && !casting && !area ? null : choices}
        {offered}
        <InspireStrip book={book} own={own?.personId ?? null} disabled={held} onAgain={(input) => void act("move", () => actions.again(input))} />
        {move !== "end" && fled.length > 0 && (
          <div className="fight-moves" data-fight-escapes>
            {fled.map(({ who, spell: s, slot: level, free: unpaid, at }) => (
              <Button key={`${who.personId}/${s.name}/${at ?? ""}`} disabled={held} title={s.way!.says} onClick={() => void act("move", () => actions.cast({ personId: who.personId, spell: s.name, slot: level, targets: at === undefined ? [] : [at], free: unpaid }))}>
                {who.own ? `Cast ${s.name}` : `${who.name} casts ${s.name}`}
                {at !== undefined && ` at ${fight.fighters.find((f) => f.personId === at)?.name ?? "them"}`}
              </Button>
            ))}
          </div>
        )}
        {move !== "end" && reactions.length > 0 && (
          <div className="fight-moves" data-fight-reactions>
            {reactions.map((a) => (
              <Button key={`${a.personId}/${a.id}/${a.target ?? ""}`} disabled={held} title={a.says} onClick={() => void act("move", () => actions.use({ personId: a.personId, action: a.id, ...(a.target === undefined ? {} : { target: a.target }) }))}>
                {a.own ? a.name : `${a.who}: ${a.name}`}
                {a.target !== undefined && a.target !== a.personId && ` for ${a.on}`}
              </Button>
            ))}
          </div>
        )}
        {move !== "end" && !over && (grasped.length > 0 || (mine && (clung || climb))) && (
          <div className="fight-moves" data-grips>
            {mine && clung && (
              <Button disabled={held || (clung.ties !== "only" && feetLeft(left, walks) < DETACH_FEET)} title={`${DETACH_FEET} feet of movement`} onClick={() => grab(fight.turn, clung.personId, "release")} data-grab="release">
                {now.own ? `Let go of ${clung.who}` : `${now.name} lets go of ${clung.who}`}
              </Button>
            )}
            {mine && climb && (
              <Button disabled={held || feet < (climb.climbs ?? 0)} title={`${climb.climbs ?? 0} feet of movement`} onClick={() => grab(fight.turn, climb.by, "release")} data-grab="release" data-climb-out>
                {now.own ? `Climb out of ${nameOf(climb.by)}` : `${now.name} climbs out of ${nameOf(climb.by)}`} ({climb.climbs ?? 0} feet)
              </Button>
            )}
            {grasped.map(({ by, g }) => (
              <Button key={`${by.personId}/${g.personId}/${g.source}`} disabled={held} onClick={() => grab(by.personId, g.personId, "release")} data-grab="release">
                {by.own ? `Let go of ${g.who}` : `${by.name} lets go of ${g.who}`}
              </Button>
            ))}
          </div>
        )}
        {move !== "end" && openings.length > 0 && (
          <div className="fight-moves" data-strike-back>
            {openings.map(({ by, blow, at, words: how, tick }) => (
              <Button key={`${by.personId}/${at.personId}/${tick?.id ?? ""}`} disabled={held} title={tick?.says} onClick={() => void act("move", () => actions.attack({ personId: by.personId, targetId: at.personId, attack: blow.name, how: "melee", back: true, ...(tick ? { extras: [tick.id] } : {}) }))}>
                {by.own ? (how ? "Strike" : "Strike back") : `${by.name} strikes${how ? "" : " back"}`} at {at.name}
                {how && ` ${how}`}
                {tick && ` (${tick.name})`}
              </Button>
            ))}
          </div>
        )}
        {move !== "end" && (
          <WhatEachDoes
            words={[
              ...fled.map(({ spell: s }) => [s.name, s.way!.says] as const),
              ...reactions.map((a) => [a.name, a.says] as const),
              ...openings.flatMap(({ tick }) => (tick ? [[tick.name, tick.says] as const] : [])),
            ]}
          />
        )}
        {blinks && !offered && steps && (
          <div className="fight-moves">
            <Button disabled={held} onClick={() => setStays(turnKey)}>
              Stay where they were
            </Button>
          </div>
        )}
        {move !== "end" && !offered && moves}
        {talk}
        <div className="fight-less">
          <Button look="quiet" small disabled={held || !lines.some((m) => m.dice?.talk || m.dice?.tell || m.dice?.attack || m.dice?.cast || m.dice?.use || m.dice?.fight?.type === "turn")} onClick={() => {
            undone.current = true;
            void act("move", actions.back).then((ok) => {
              if (!ok) undone.current = false;
            });
          }}>
            Take it back
          </Button>
          <Button look="quiet" small disabled={held} aria-pressed={move === "more"} onClick={pressed("more")}>
            Who is in it
          </Button>
          {!over && !isDungeonGround(map?.ground) && (
            <Button look="quiet" small disabled={held} aria-pressed={move === "ground"} onClick={pressed("ground")}>
              {map ? "Change the map" : "Put it on a map"}
            </Button>
          )}
          {!over && map && (
            <Button look="quiet" small disabled={held} aria-pressed={move === "light"} onClick={pressed("light")}>
              Change the light
            </Button>
          )}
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
