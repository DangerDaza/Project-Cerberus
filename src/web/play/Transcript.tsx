// The story itself: where each scene opens, what you wrote, what the narrator
// wrote, and the small events in between. It is laid out in rows, each
// speaker's face beside what they say. How bright a row is says how long ago
// it was written.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { speakersIn } from "../../shared/blocks.ts";
import { OLDEST_AGE } from "../../shared/keep.ts";
import { withoutGoodsTags } from "../../shared/rulebook-goods.ts";
import { withoutPlaceTag } from "../../shared/dungeon-make.ts";
import { withoutFightTag } from "../../shared/rulebook-call.ts";
import { foldFights } from "../../shared/rulebook-fight.ts";
import { withoutCheckTag } from "../../shared/rulebook-play.ts";
import { withoutSpellTags } from "../../shared/rulebook-spell-call.ts";
import { DODGE_WORDS } from "../../shared/rulebook-tell.ts";
import { colourOf, type ColourGround } from "../../shared/personcolour.ts";
import type { HeadMark } from "../../shared/rules.ts";
import { formatStoryTime } from "../../shared/time.ts";
import type { SceneDrawing, ScenePicture } from "../../shared/pictures.ts";
import type { LiveInfo, Person, PlayState, SceneInput, StoryMessage } from "../../shared/types.ts";
import { useApp, href } from "../App.tsx";
import { api } from "../api.ts";
import { FailureView } from "../forms.tsx";
import { count, cx, fitHeight } from "../lib.ts";
import { Face } from "../pictures.tsx";
import { CheckLine, useRulebook } from "../rulebook/Check.tsx";
import { AttackLine } from "../rulebook/Attack.tsx";
import { CastLine } from "../rulebook/Cast.tsx";
import { FightLine } from "../rulebook/Fight.tsx";
import { RestLine } from "../rulebook/Rest.tsx";
import { UseLine } from "../rulebook/Features.tsx";
import { BookLine } from "../rulebook/Full.tsx";
import { ScenePictureView, type PictureActions } from "../pictures/ScenePicture.tsx";
import { Button, Spinner, WordButton } from "../ui.tsx";
import { useReadingAloud } from "../voice/Listen.tsx";
import { firstDrawn, heldAfterMore, heldAtOpen, heldToShow } from "./earlier.ts";
import { clearFound, paintFound, placesIn } from "./found.ts";
import { ThoughtView } from "./Thought.tsx";
import { StoryText } from "./StoryText.tsx";

/** These must keep the same identity between draws, or every message is redrawn for every word that arrives. */
export interface TranscriptActions {
  regenerate: () => void;
  continueStory: () => void;
  undo: () => void;
  /** Asks, and then deletes a line and everything below it. */
  cut: (messageId: number) => void;
  saveEdit: (messageId: number, text: string) => Promise<boolean>;
  chooseVersion: (messageId: number, index: number) => void;
  /** Show the facts about one reply. */
  select: (messageId: number) => void;
  addNewFace: (name: string) => void;
  /** The picture under a reply. */
  picture: PictureActions;
}

/** Failures the player fixes in Settings, not by trying again. */
const SETTINGS_KINDS = new Set(["no_connection", "auth", "not_found", "unreachable", "bad_request"]);

const NO_MARKS: readonly HeadMark[] = [];

export const Transcript = memo(function Transcript({
  worldId,
  state,
  live,
  busy,
  editing,
  setEditing,
  actions,
  colours,
  show = null,
}: {
  worldId: string;
  state: PlayState;
  live: LiveInfo | null;
  busy: boolean;
  /** The message whose words are being changed by hand, if one is. */
  editing: number | null;
  setEditing: (id: number | null) => void;
  actions: TranscriptActions;
  /** The theme's colours, when the story is drawn as the Doom Scroll. Null when it is only the words. It must keep its identity between draws. */
  colours: ColourGround | null;
  /** A line that was looked for: it is brought into the window, and what the pattern finds in it is marked. */
  show?: { id: number; pattern: RegExp } | null;
}) {
  /** The line whose own few words (Edit, Facts) are showing, for a screen with nothing to hover with. */
  const [picked, setPicked] = useState<number | null>(null);
  const knownNames = useMemo(() => state.people.map((p) => p.name), [state.people]);
  const player = state.people.find((p) => p.id === state.story.playerId);
  const playerName = player?.name ?? "You";
  const sceneSeq = useMemo(() => new Map(state.scenes.map((s) => [s.id, s.seq])), [state.scenes]);
  const canAct = !busy && editing === null;
  // The opening of a story stays, so nothing before the first thing you did can be deleted.
  const stays = useMemo(() => {
    const first = state.messages.findIndex((m) => m.role === "player");
    return new Set((first < 0 ? state.messages : state.messages.slice(0, first)).map((m) => m.id));
  }, [state.messages]);
  // A fight that was told in short is that telling: the lines it stands for are folded away under it.
  const fold = useMemo(() => {
    const all = foldFights(state.messages, (m) => ({ scene: m.kind === "scene", dice: m.dice }));
    // Whoever the app brought in for a fight the narrator called came for that fight: their coming is folded away with it.
    for (const blows of all.blows.values()) {
      const start = blows[0];
      if (start?.dice?.fight?.type !== "start" || start.dice.fight.called === undefined) continue;
      for (let i = state.messages.indexOf(start) - 1; state.messages[i]?.kind === "cast"; i--) {
        all.hidden.add(state.messages[i]!);
        blows.unshift(state.messages[i]!);
      }
    }
    return all;
  }, [state.messages]);
  const messages = useMemo(() => (fold.hidden.size > 0 ? state.messages.filter((m) => !fold.hidden.has(m)) : state.messages), [state.messages, fold]);
  /** The replies that ended in a fight. One can be that call and not a word more. */
  const callers = useMemo(() => {
    const out = new Set<number>();
    let reply = 0;
    for (const m of state.messages) {
      if (m.role === "narrator") reply = m.id;
      if (m.dice?.fight?.type === "start" && m.dice.fight.called !== undefined) out.add(reply);
    }
    if (state.rulebook?.fightCall && state.lastNarratorId !== null) out.add(state.lastNarratorId);
    return out;
  }, [state.messages, state.rulebook?.fightCall, state.lastNarratorId]);
  // While a reply is read aloud, the line being read stays bright and the rest dims.
  const readingAloud = useReadingAloud();

  // How many replies have been written since each line. The newest reply is 0,
  // and so is whatever you wrote to get it. Past the few that are drawn in their
  // own way the count stops, so an old line is not drawn again for every new reply.
  const ages = useMemo(() => {
    const out = new Map<number, number>();
    let later = 0;
    for (let i = state.messages.length - 1; i >= 0; i--) {
      const m = state.messages[i]!;
      if (m.role === "narrator") out.set(m.id, Math.min(OLDEST_AGE, later++));
      else out.set(m.id, Math.min(OLDEST_AGE, Math.max(0, later - 1)));
    }
    return out;
  }, [state.messages]);

  // What the heads caused, reply by reply. A reply's list keeps its identity while nothing in it changed.
  const kept = useRef(new Map<number, { key: string; marks: HeadMark[] }>());
  const marksOf = useMemo(() => {
    const next = new Map<number, { key: string; marks: HeadMark[] }>();
    for (const mark of state.marks) {
      const entry = next.get(mark.messageId) ?? { key: "", marks: [] };
      entry.marks.push(mark);
      entry.key += `${mark.eventId}:${mark.head}:${mark.quote}\n`;
      next.set(mark.messageId, entry);
    }
    for (const [id, entry] of next) {
      const before = kept.current.get(id);
      if (before && before.key === entry.key) next.set(id, before);
    }
    kept.current = next;
    return next;
  }, [state.marks]);

  const pictureOf = useMemo(() => new Map(state.pictures.kept.map((p) => [p.messageId, p])), [state.pictures.kept]);
  const drawingOf = useMemo(() => new Map(state.pictures.drawing.map((p) => [p.messageId, p])), [state.pictures.drawing]);

  // A long story is drawn from its newest part. The rest waits behind "Show earlier".
  const total = messages.length;
  const [held, setHeld] = useState(() => {
    const at = show ? messages.findIndex((m) => m.id === show.id) : -1;
    return at >= 0 ? heldToShow(total, at) : heldAtOpen(total);
  });
  const from = firstDrawn(total, held);
  if (from !== held) setHeld(from);
  const drawn = useMemo(() => (from > 0 ? messages.slice(from) : messages), [messages, from]);
  const repliesBefore = useMemo(() => {
    let replies = 0;
    for (let i = 0; i < from; i++) if (messages[i]!.role === "narrator") replies++;
    return replies;
  }, [messages, from]);

  // Rows added above must not move the row being read. The first row already drawn is the mark:
  // wherever it stood on the screen, it stands there again once the earlier rows are above it.
  // (Measuring from the foot of the page instead is thrown off by a reply that is growing down there.)
  const inner = useRef<HTMLDivElement>(null);
  const place = useRef<{ row: Element; top: number } | null>(null);
  const showFrom = (next: number): void => {
    const row = inner.current?.querySelector(":scope > :not(.earlier)") ?? null;
    place.current = row ? { row, top: row.getBoundingClientRect().top } : null;
    setHeld(next);
  };
  useLayoutEffect(() => {
    const was = place.current;
    place.current = null;
    const page = inner.current?.closest(".story");
    if (page && was && was.row.isConnected) page.scrollTop += was.row.getBoundingClientRect().top - was.top;
  }, [from]);

  // A line that was looked for is brought into the window once, a third of the way down it,
  // and the words found are marked in it for as long as it is the line being shown.
  const broughtTo = useRef<object | null>(null);
  useLayoutEffect(() => {
    if (!show) return;
    const at = messages.findIndex((m) => m.id === show.id);
    if (at < 0) return;
    if (at < from) {
      setHeld(heldToShow(total, at));
      return;
    }
    const row = inner.current?.children[at - from + (from > 0 ? 1 : 0)];
    if (!row) return;
    const places = placesIn(row, show.pattern);
    paintFound(places);
    if (broughtTo.current !== show) {
      broughtTo.current = show;
      const page = row.closest(".story");
      if (page) {
        const to = (places[0] ?? row).getBoundingClientRect();
        page.scrollTop += to.top - page.getBoundingClientRect().top - page.clientHeight / 3;
      }
    }
    return clearFound;
  }, [show, from, total, messages]);

  return (
    // Whether a line may be changed right now is said once, here, and the stylesheet hides each line's
    // "Edit" from it. Told to every line instead, each reply would have every line of the story drawn
    // again twice: once when the narrator starts writing and once when it stops.
    <div className="transcript-inner" ref={inner} data-speaking={readingAloud ? "" : undefined} data-held={canAct ? undefined : ""}>
      {from > 0 && (
        <div className="beat earlier" data-earlier={from}>
          <span>
            {repliesBefore > 0
              ? `${count(repliesBefore)} earlier ${repliesBefore === 1 ? "reply is" : "replies are"} not shown`
              : "The start of this story is not shown"}
            , which keeps a long story quick.
          </span>
          <Button small onClick={() => showFrom(heldAfterMore(from))}>
            Show earlier
          </Button>
          <Button small onClick={() => showFrom(0)}>
            Show all
          </Button>
        </div>
      )}
      {drawn.map((m) => {
        const age = ages.get(m.id) ?? OLDEST_AGE;
        if (isTold(m)) return <DungeonTold key={m.id} message={m} age={age} worldId={worldId} people={state.people} knownNames={knownNames} colours={colours} />;
        if (m.role === "event") return <EventMessage key={m.id} message={m} seq={sceneSeq.get(m.sceneId) ?? 1} age={age} blows={fold.blows.get(m)} />;
        if (m.role === "player") {
          return (
            <PlayerMessage
              key={m.id}
              message={m}
              worldId={worldId}
              player={player}
              name={playerName}
              age={age}
              picked={picked === m.id}
              setPicked={setPicked}
              editing={editing === m.id}
              setEditing={setEditing}
              actions={actions}
              colours={colours}
            />
          );
        }
        return (
          <NarratorMessage
            key={m.id}
            message={m}
            liveText={live && live.messageId === m.id ? live.text : null}
            liveThought={live && live.messageId === m.id ? (live.thinking ?? "") : ""}
            worldId={worldId}
            people={state.people}
            knownNames={knownNames}
            marks={marksOf.get(m.id)?.marks ?? NO_MARKS}
            storyId={state.story.id}
            canDraw={state.pictures.on}
            picture={pictureOf.get(m.id)}
            drawing={drawingOf.get(m.id)}
            age={age}
            picked={picked === m.id}
            setPicked={setPicked}
            isLast={m.id === state.lastNarratorId}
            calledFight={callers.has(m.id)}
            canRewrite={m.id === state.lastNarratorId && state.canRewrite}
            editing={editing === m.id}
            // Only the latest reply has anything that is switched off while the narrator writes.
            canAct={m.id === state.lastNarratorId ? canAct : true}
            setEditing={setEditing}
            actions={actions}
            colours={colours}
            canCut={!stays.has(m.id)}
          />
        );
      })}
    </div>
  );
});

// ---- events ---------------------------------------------------------------------------

const endsSentence = (text: string): boolean => /[.!?\u2026]["'\u201D\u2019)]*$/u.test(text);
const sentence = (text: string): string => (endsSentence(text) ? text : `${text}.`);
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Where and when a scene opens, as one plain line: "Tuesday, 7:40 pm, rain. The kitchen at home." */
function sceneWords(scene: SceneInput | null, seq: number): string {
  const when = scene?.storyTime ? formatStoryTime(scene.storyTime, { short: true }) : "";
  const weather = scene?.weather.trim() ?? "";
  const place = scene?.place.trim() ?? "";
  const first = when && weather ? `${when}, ${lowerFirst(weather)}` : when || weather;
  const words = [first, place].filter(Boolean).map(sentence).join(" ");
  return words || `Scene ${seq}.`;
}

/** Something that happened in a dungeon, told as the rest of the story is: a row of the narrator's, or of whoever says it, with their face and their colour. */
export function DungeonTold({ message: m, age, worldId, people, knownNames, colours }: { message: StoryMessage; age: number; worldId: string; people: readonly Person[]; knownNames: readonly string[]; colours: ColourGround | null }) {
  const said = m.deed?.do === "say" ? m.deed.personId : 0;
  const who = people.find((p) => p.id === said)?.name;
  return (
    <article className="msg msg-narrator" data-age={age} data-deed={m.deed?.do}>
      <StoryText text={who ? `[${who}] ${m.text.slice(m.text.indexOf('"'))}` : m.text} worldId={worldId} people={people} knownNames={knownNames} colours={colours} />
    </article>
  );
}
/** Whether a line of a dungeon is told. That the party goes in, and comes out again, is only noted. */
export const isTold = (m: StoryMessage): boolean => m.deed !== undefined && m.deed.do !== "enter" && m.deed.do !== "leave";

export const EventMessage = memo(function EventMessage({ message: m, seq, age, blows }: { message: StoryMessage; seq: number; age: number; /** The lines a fight's short telling stands for. */ blows?: StoryMessage[] }) {
  if (m.kind === "scene") {
    return (
      <p className="beat scene-mark" role="separator" aria-label={`Scene ${seq}`}>
        {sceneWords(m.sceneStart, seq)}
      </p>
    );
  }
  if (m.kind === "dice" && m.dice?.check) {
    // A check made by the rule book: who rolled, against what, and how it came out.
    return (
      <p className="beat event-line check-line" data-age={age} data-check={m.dice.check.success ? "succeeded" : "failed"}>
        <CheckLine roll={m.dice} />
      </p>
    );
  }
  if (m.kind === "dice" && (m.dice?.cast || (m.dice?.held && !m.dice.book && !m.dice.attack))) {
    // A spell cast by the rule book, or someone letting go of the one they were concentrating on.
    return (
      <div className="beat event-line book-line" data-age={age} data-cast={m.dice.cast ? m.dice.cast.how : "stop"}>
        <CastLine roll={m.dice} text={m.text} />
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.rest) {
    // A Short Rest or a Long Rest, with what it did for each of the people who took it.
    return (
      <div className="beat event-line book-line" data-age={age} data-rest={m.dice.rest.kind}>
        <RestLine roll={m.dice} text={m.text} />
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.goods && !m.dice.use) {
    // Something changed hands by the player's own word.
    return (
      <div className="beat event-line book-line" data-age={age} data-goods>
        {m.text}
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.use && !m.dice.attack) {
    // A feature of someone's class, used: what it spent, what it rolled, and what it did. One that went with a hit
    // (a Warlock's Lifedrinker and the Hit Point Die it spent) is on the attack's own line, and is drawn with it.
    return (
      <div className="beat event-line book-line" data-age={age} data-use={m.dice.use.action}>
        <UseLine roll={m.dice} text={m.text} />
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.tell) {
    // What the player told the narrator they do in a fight, and its answer.
    const t = m.dice.tell;
    return (
      <div className="beat event-line fight-said" data-age={age} data-fight-told>
        {t.you && (
          <p className="fight-you">
            <b>{t.who}</b> {t.you}
          </p>
        )}
        {t.says && <p>{t.says}</p>}
        {(t.next ?? []).map((n) => (
          <p key={n.personId} className="fine">
            {n.who}&apos;s next attack has {n.way === "advantage" ? "Advantage" : "Disadvantage"}.
          </p>
        ))}
        {(t.guard ?? []).map((g) => (
          <p key={g.personId} className="fine">
            {g.who} is on guard until their next turn: {DODGE_WORDS.gives}.
          </p>
        ))}
        {t.slips && <p className="fine">{t.slips.who} moves with care, and gives nobody an opening this turn.</p>}
        {(t.missed ?? []).map((line) => (
          <p key={line} className="fine">
            Not done: {line}
          </p>
        ))}
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.talk) {
    // Something said in the middle of a fight, and what was called back.
    const said = [{ who: m.dice.talk.who, says: m.dice.talk.you }, ...m.dice.talk.answers];
    return (
      <div className="beat event-line fight-said" data-age={age} data-fight-said>
        {said.map((l, i) => (
          <p key={i}>
            <b>{l.who}</b> &ldquo;{l.says}&rdquo;
          </p>
        ))}
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.fight?.type === "end" && m.dice.fight.summary) {
    // The fight in short. It stands for every line of it, which are kept underneath for whoever wants them.
    return (
      <section className="beat msg fought" data-age={age} aria-label="How the fight went" data-fought={m.dice.fight.outcome}>
        <p>{m.dice.fight.summary}</p>
        {blows && blows.length > 0 && (
          <details>
            <summary>Blow by blow</summary>
            {blows.map((b) => (
              <EventMessage key={b.id} message={b} seq={seq} age={OLDEST_AGE} />
            ))}
          </details>
        )}
      </section>
    );
  }
  if (m.kind === "dice" && m.dice?.fight) {
    // Something that happened in a fight: it began, the turn passed, someone joined or left, it ended.
    return (
      <div className="beat event-line book-line" data-age={age} data-fight={m.dice.fight.type}>
        <FightLine roll={m.dice} text={m.text} />
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.attack) {
    // An attack rolled by the rule book, with what it did to the target when it hit.
    return (
      <div className="beat event-line book-line" data-age={age} data-attack={m.dice.attack.hit ? (m.dice.attack.crit ? "crit" : "hit") : "miss"}>
        <AttackLine roll={m.dice} text={m.text} />
      </div>
    );
  }
  if (m.kind === "dice" && m.dice?.book) {
    // Something the rule book did to someone's Hit Points.
    return (
      <div className="beat event-line book-line" data-age={age} data-book={m.dice.book.type}>
        <BookLine roll={m.dice} text={m.text} />
      </div>
    );
  }
  if (m.kind === "dice" && m.dice && !m.dice.words) {
    const d = m.dice;
    return (
      <p className="beat event-line" data-age={age}>
        {d.label && `${d.label}: `}d{d.sides} rolled <b>{d.rolled}</b>
        {d.bonus !== 0 && (
          <>
            {d.bonus > 0 ? ` plus ${d.bonus}` : ` minus ${Math.abs(d.bonus)}`}, total <b>{d.total}</b>
          </>
        )}
        .
      </p>
    );
  }
  return (
    <p className="beat event-line" data-age={age}>
      {m.text}
    </p>
  );
});

// ---- what you wrote ---------------------------------------------------------------------

/** A press on a line shows its own few words. A press on one of those words, or in a box, is not a press on the line. */
function pickOnPress(id: number, picked: boolean, setPicked: (id: number | null) => void) {
  return (e: React.MouseEvent<HTMLElement>): void => {
    if (e.target instanceof Element && e.target.closest("button, a, textarea, input")) return;
    if (window.getSelection()?.toString()) return;
    setPicked(picked ? null : id);
  };
}

const PlayerMessage = memo(function PlayerMessage({
  message: m,
  worldId,
  player,
  name,
  age,
  picked,
  setPicked,
  editing,
  setEditing,
  actions,
  colours,
}: {
  message: StoryMessage;
  worldId: string;
  /** Who the player is playing, for their face. */
  player: Person | undefined;
  name: string;
  age: number;
  picked: boolean;
  setPicked: (id: number | null) => void;
  editing: boolean;
  setEditing: (id: number | null) => void;
  actions: TranscriptActions;
  colours: ColourGround | null;
}) {
  const onEdit = (): void => setEditing(m.id);
  const onCancel = (): void => setEditing(null);
  const onSave = async (text: string): Promise<void> => {
    if (await actions.saveEdit(m.id, text)) setEditing(null);
  };
  return (
    <article
      className={cx("msg", "msg-player", picked && "msg-selected")}
      data-age={age}
      aria-label={`${name} (you)`}
      style={colours ? ({ "--who": colourOf(player, name, colours) } as CSSProperties) : undefined}
      onClick={colours ? undefined : pickOnPress(m.id, picked, setPicked)}
    >
      <div className="beat beat-say beat-you">
        <Face worldId={worldId} person={player} name={name} />
        <div className="beat-words">
          <div className="beat-name">
            {name} <span className="beat-role">you</span>
          </div>
          {editing ? <EditBox initial={m.text} onCancel={onCancel} onSave={onSave} /> : <p className="msg-player-text">{m.text}</p>}
          {m.note && <PrivateNote text={m.note} />}
        </div>
      </div>
      {!editing && !colours && (
        <div className="msg-tools">
          <WordButton className="msg-edit" word="Edit" label="Edit what you wrote" onClick={onEdit} />
        </div>
      )}
      {!editing && colours && (
        <Foot open={picked} onOpen={(on) => setPicked(on ? m.id : null)}>
          <WordButton className="msg-edit" word="Edit" label="Edit what you wrote" onClick={onEdit} />
          <WordButton className="msg-edit" word="Delete" label="Delete this and everything below it" onClick={() => actions.cut(m.id)} />
        </Foot>
      )}
    </article>
  );
});

/**
 * The buttons under a line in the Doom Scroll. What is pressed all the time
 * stands open, under the newest reply only; the rest is behind the three dots,
 * and opens and shuts by that button alone.
 */
function Foot({ open, onOpen, first, children }: { open: boolean; onOpen: (open: boolean) => void; first?: ReactNode; children: ReactNode }) {
  return (
    <div className="foot" data-lone={first || open ? undefined : ""}>
      {first}
      <button type="button" className="btn btn-quiet btn-small foot-more" aria-label="More for this line" title="More for this line" aria-expanded={open} onClick={() => onOpen(!open)}>
        {"\u22ef"}
      </button>
      {open && children}
    </div>
  );
}

function PrivateNote({ text, row = false }: { text: string; /** It stands as a row of its own, not inside someone's. */ row?: boolean }) {
  return (
    <p className={cx(row && "beat", "private-note")}>
      <span className="sr-only">Private note to the narrator: </span>
      {text}
    </p>
  );
}

function EditBox({
  initial,
  hint,
  onCancel,
  onSave,
}: {
  initial: string;
  hint?: string;
  onCancel: () => void;
  onSave: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // The box is as tall as its words, however they wrap, so the end of a long
  // reply is never hidden below its edge. It grows as more is written.
  useLayoutEffect(() => {
    if (box.current) fitHeight(box.current, 2);
  }, [text]);
  // The box opens where its words were. It takes the keyboard, and the page stays where it is.
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="edit-box">
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
        aria-label="Edit the text"
        rows={3}
      />
      {hint && <p className="fine">{hint}</p>}
      <div className="row">
        <Button
          look="primary"
          disabled={saving || !text.trim() || text === initial}
          onClick={() => {
            setSaving(true);
            void onSave(text).finally(() => setSaving(false));
          }}
        >
          Save
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

// ---- what the narrator wrote --------------------------------------------------------------

const NarratorMessage = memo(function NarratorMessage({
  message: m,
  liveText,
  liveThought,
  worldId,
  people,
  knownNames,
  marks,
  storyId,
  canDraw,
  picture,
  drawing,
  age,
  picked,
  setPicked,
  isLast,
  calledFight,
  canRewrite,
  editing,
  canAct,
  setEditing,
  actions,
  colours,
  canCut,
}: {
  message: StoryMessage;
  /** The words so far while this reply is being written, otherwise null. */
  liveText: string | null;
  /** What the narrator has thought so far while it writes, when that is shown. */
  liveThought: string;
  worldId: string;
  people: readonly Person[];
  knownNames: readonly string[];
  /** What the heads caused in this reply. */
  marks: readonly HeadMark[];
  storyId: number;
  /** Pictures are set up. */
  canDraw: boolean;
  picture: ScenePicture | undefined;
  /** Its picture is on its way, or could not be drawn. */
  drawing: SceneDrawing | undefined;
  age: number;
  picked: boolean;
  setPicked: (id: number | null) => void;
  isLast: boolean;
  /** Whether it ended by calling a fight. */
  calledFight: boolean;
  /** The latest reply, and its scene is still the current one. */
  canRewrite: boolean;
  editing: boolean;
  /** False while the narrator is writing or a line is being changed. Only the latest reply is told; the rest are always told true. */
  canAct: boolean;
  setEditing: (id: number | null) => void;
  actions: TranscriptActions;
  colours: ColourGround | null;
  /** Whether it can be deleted: the opening of a story stays. */
  canCut: boolean;
}) {
  const settings = href.settings();
  const { app } = useApp();
  const [thought, setThought] = useState(isLast && app.thinking.open);
  const onEdit = (): void => setEditing(m.id);
  const onCancel = (): void => setEditing(null);
  const onSave = async (text: string): Promise<void> => {
    if (await actions.saveEdit(m.id, text)) setEditing(null);
  };
  const v = m.variant;
  const writing = liveText !== null || v?.status === "writing";
  // Where the narrator may ask for a roll, its request is taken out of the reply when it is saved. It is not shown on the way either.
  const book = useRulebook();
  const asks = book?.narratorAsks === true;
  // The same goes for the line that calls a fight, in a world played the Full way.
  const fights = book?.standing !== undefined;
  const written = liveText !== null && fights ? withoutSpellTags(withoutFightTag(withoutPlaceTag(liveText))) : liveText;
  const text = written === null ? m.text : asks ? withoutCheckTag(withoutGoodsTags(written)) : written;
  const failure = v?.failure ?? null;
  const failed = v?.status === "failed";
  const stopped = v?.status === "stopped" && !writing;
  const stoppedEmpty = stopped && !text.trim();
  const newFaces = useMemo(
    () =>
      isLast && !writing && !failed
        ? speakersIn(text, knownNames).filter((s) => !knownNames.some((k) => k.toLowerCase() === s.toLowerCase()))
        : [],
    [isLast, writing, failed, text, knownNames],
  );

  /** Whether its versions stand in the row of buttons under it. */
  const inFoot = colours !== null && isLast && canRewrite;
  const newest = m.variantIndex >= m.variantCount - 1;
  /** What can be done to this one reply. */
  const tools = (
    <>
      {!failed && <WordButton className="msg-edit" word="Edit" label="Edit this reply" onClick={onEdit} />}
      {canDraw && !failed && !picture && !drawing && text.trim() && <WordButton word="Picture this" label="Picture this moment" onClick={() => actions.picture.draw(m.id)} />}
      {app.thinking.show && v && !v.edited && <WordButton word={thought ? "Hide thinking" : "Thinking"} label={thought ? "Hide what the narrator thought" : "Show what the narrator thought"} onClick={() => setThought(!thought)} />}
      <WordButton word="Facts" label="Show the facts about this reply" onClick={() => actions.select(m.id)} />
    </>
  );

  return (
    <article
      className={cx("msg", "msg-narrator", picked && "msg-selected")}
      data-age={age}
      aria-label="Narrator"
      aria-busy={writing}
      onClick={colours ? undefined : pickOnPress(m.id, picked, setPicked)}
    >
      {m.note && <PrivateNote text={m.note} row />}

      {app.thinking.show && thought && !editing && (writing || v) && (
        <ThoughtView worldId={worldId} storyId={storyId} messageId={m.id} versionId={v?.id ?? null} live={writing ? liveThought : null} />
      )}

      {editing ? (
        <div className="beat">
          <EditBox
            initial={m.text}
            hint={`Start a paragraph with a name in square brackets, like [${knownNames[0] ?? "Hanne Lund"}], to make that person speak. The narrator's own version is kept.`}
            onCancel={onCancel}
            onSave={onSave}
          />
        </div>
      ) : writing && !text.trim() ? (
        <div className="beat thinking">
          <Spinner label={liveThought ? "The narrator is thinking" : "The narrator is writing"} />
        </div>
      ) : text.trim() ? (
        <StoryText text={text} worldId={worldId} people={people} knownNames={knownNames} streaming={writing} marks={marks} listen={writing || failed ? undefined : m.id} colours={colours} />
      ) : stoppedEmpty ? (
        // Stopped before a word arrived: a row of its own says so, or the note
        // would hang under the line above as if that had been stopped.
        <div className="beat stopped-empty">Stopped before any words arrived.</div>
      ) : (
        // In a world played by the rule book, a reply can be a request for a roll and not a word more.
        (asks || fights) && !writing && !failed && (
          <div className="beat thinking muted" data-only-asked>
            {calledFight ? "It came to blows." : "The narrator stopped here and asked for a roll."}
          </div>
        )
      )}

      {failed && failure && !editing && (
        <div className="msg-failed">
          <FailureView failure={failure} />
          <div className="row">
            {canRewrite && (
              <Button look="primary" onClick={actions.regenerate} disabled={!canAct}>
                Try again
              </Button>
            )}
            {SETTINGS_KINDS.has(failure.kind) && <a href={`${settings}/connections`}>Open Settings</a>}
          </div>
        </div>
      )}

      {!writing && !editing && !failed && (
        <>
          {failure?.kind === "cut_off" && (
            <p className="cut-note">This reply hit the length limit and stops early. Press Continue to carry on from here.</p>
          )}
          {((m.variantCount > 1 && !inFoot) || (stopped && !stoppedEmpty) || v?.edited || newFaces.length > 0) && (
            <div className="msg-foot">
              {m.variantCount > 1 && !inFoot && (
                <span className="versions">
                  <span aria-live="polite">
                    Version {m.variantIndex + 1} of {m.variantCount}
                  </span>
                  <WordButton
                    word="Earlier"
                    label="Earlier version"
                    disabled={!canRewrite || !canAct || m.variantIndex === 0}
                    onClick={() => actions.chooseVersion(m.id, m.variantIndex - 1)}
                  />
                  <WordButton
                    word="Later"
                    label="Later version"
                    disabled={!canRewrite || !canAct || m.variantIndex >= m.variantCount - 1}
                    onClick={() => actions.chooseVersion(m.id, m.variantIndex + 1)}
                  />
                </span>
              )}
              {v?.edited && <span>Edited by you</span>}
              {stopped && !stoppedEmpty && <span>Stopped early</span>}
              {newFaces.map((name) => (
                <button key={name} type="button" className="chip" onClick={() => actions.addNewFace(name)}>
                  New face: {name}. Add them to this world
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {!writing && !editing && (picture || drawing) && (
        <ScenePictureView
          address={picture ? api.scenePictureUrl(worldId, storyId, picture.id) : ""}
          messageId={m.id}
          picture={picture}
          drawing={drawing}
          actions={actions.picture}
        />
      )}

      {!writing && !editing && !colours && <div className="msg-tools">{tools}</div>}
      {!writing && !editing && colours && (
        <Foot open={picked} onOpen={(on) => setPicked(on ? m.id : null)} first={isLast && !failed && canAct && <NewestWords message={m} versions={inFoot} actions={actions} />}>
          {tools}
          {canCut && <WordButton className="msg-edit" word="Delete" label="Delete this and everything below it" onClick={() => actions.cut(m.id)} />}
        </Foot>
      )}
    </article>
  );
});

/** What stands open under the newest reply: its versions, another one, and carrying it on. */
function NewestWords({ message: m, versions, actions }: { message: StoryMessage; versions: boolean; actions: TranscriptActions }) {
  const last = m.variantIndex >= m.variantCount - 1;
  return (
    <>
      {versions && (
        <>
          <span className="versions">
            <WordButton className="foot-step" word={"\u2039"} label="Earlier version" disabled={m.variantIndex === 0} onClick={() => actions.chooseVersion(m.id, m.variantIndex - 1)} />
            <span aria-live="polite">
              <span className="sr-only">
                Version {m.variantIndex + 1} of {m.variantCount}
              </span>
              <span className="foot-count" aria-hidden="true" data-count={`${m.variantIndex + 1}/${m.variantCount}`} />
            </span>
            {/* Past the last one is a new one, as in the Doom Scroll. */}
            <WordButton
              className="foot-step"
              word={"\u203a"}
              label={last ? "Write a new one" : "Later version"}
              onClick={() => (last ? actions.regenerate() : actions.chooseVersion(m.id, m.variantIndex + 1))}
            />
          </span>
          <Button look="quiet" small onClick={actions.regenerate}>
            Another version
          </Button>
        </>
      )}
      <Button look="quiet" small onClick={actions.continueStory}>
        Continue
      </Button>
    </>
  );
}
