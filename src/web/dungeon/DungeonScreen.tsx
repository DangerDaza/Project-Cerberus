// A dungeon on its own screen: the map, and beside it (on a phone under it) what was found and said, with the line to
// talk on. Where nobody is in a dungeon yet, it asks which one, and who comes along.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { parseBlocks } from "../../shared/blocks.ts";
import { PARTY_MOST, roomAt, type Dungeon, type DungeonRequest } from "../../shared/dungeon.ts";
import type { ColourGround } from "../../shared/personcolour.ts";
import type { LiveInfo, PlayState, TakenBack } from "../../shared/types.ts";
import { fitHeight } from "../lib.ts";
import { follows, spotOf } from "../play/away.ts";
import { StoryText } from "../play/StoryText.tsx";
import { DungeonTold, EventMessage, isTold } from "../play/Transcript.tsx";
import { Button } from "../ui.tsx";
import { DungeonMap, type Bubble, type MapHandle } from "./DungeonMap.tsx";
import { planNow } from "./plan.ts";

/** How much of a reply fits over a head. The whole of it is in the chat. */
const BUBBLE_MOST = 110;
/** How long a bubble stays: a moment, and time to read it. */
const staysFor = (text: string): number => 4500 + text.length * 70;
const TOLD_MS = 7000;
/** How much of what Undo took back is shown. */
const TOOK_MOST = 90;

export interface DungeonScreenProps {
  worldId: string;
  state: PlayState;
  live: LiveInfo | null;
  busy: boolean;
  colours: ColourGround | null;
  storyHref: string;
  fightHref: string;
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  /** Takes the newest thing back that came after the line they went in with. */
  onUndo: (since: number) => Promise<TakenBack | null>;
  onPutBack: () => void;
  act: (input: DungeonRequest) => Promise<boolean>;
  /** Leaves for the story's own page. */
  toStory: () => void;
  notices: ReactNode;
}

export function DungeonScreen(props: DungeonScreenProps) {
  const now = props.state.dungeon?.now ?? null;
  return now ? <Inside {...props} now={now} d={planNow(now.plan)} /> : <GoingIn {...props} />;
}

// ---- before going in ---------------------------------------------------------------------------

function GoingIn({ state, busy, act, storyHref, notices }: DungeonScreenProps) {
  const view = state.dungeon;
  const [picked, setPicked] = useState(view?.ready[0]?.id ?? "");
  const [party, setParty] = useState<number[]>(() => (view?.could ?? []).slice(0, PARTY_MOST).map((w) => w.personId));
  const [going, setGoing] = useState(false);
  if (!view) {
    return (
      <main className="page page-alone">
        {notices}
        <h1>A dungeon</h1>
        <p>A dungeon needs a world played by the full rules. That is set on the world's Rule book page.</p>
        <a href={storyHref}>The story</a>
      </main>
    );
  }
  const only = view.ready.length === 1 ? view.ready[0]! : null;
  if (view.ready.length === 0) {
    return (
      <main className="page page-alone">
        {notices}
        <h1>No dungeon here</h1>
        <p>The story has not brought you to one just now. When it does, the way in stands under the story.</p>
        <a href={storyHref}>Back to the story</a>
      </main>
    );
  }
  const full = party.length >= PARTY_MOST;
  const told = (x: (typeof view.ready)[number]): string => `${/[.!?]$/.test(x.about) ? x.about : `${x.about}.`}${x.again ? " You were in there before, and it is as you left it." : ""}`.replace(/^\p{L}/u, (c) => c.toUpperCase());
  return (
    <main className="page page-alone dungeon-going">
      {notices}
      <h1>{only ? only.name : "Go into a dungeon"}</h1>
      {only && <p>{told(only)}</p>}
      <fieldset hidden={only !== null}>
        <legend>Which one</legend>
        {view.ready.map((x) => (
          <label key={x.id} className="dungeon-pick">
            <input type="radio" name="dungeon" checked={picked === x.id} onChange={() => setPicked(x.id)} />
            <span>
              <b>{x.name}</b>
              <small>{told(x)}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Who comes along, {PARTY_MOST} at most</legend>
        {view.could.length === 0 && <p className="fine">Nobody else is in the scene, so you would go alone. You can bring someone into the scene from the story first.</p>}
        {view.could.map((w) => {
          const on = party.includes(w.personId);
          return (
            <label key={w.personId} className="dungeon-pick">
              <input type="checkbox" checked={on} disabled={!on && full} onChange={() => setParty(on ? party.filter((id) => id !== w.personId) : [...party, w.personId])} />
              <img className="dungeon-who" src={`/dungeon/${w.figure}.png`} alt="" />
              <span>
                <b>{w.name}</b>
              </span>
            </label>
          );
        })}
      </fieldset>
      <p className="row">
        <Button
          look="primary"
          disabled={busy || going}
          onClick={() => {
            setGoing(true);
            void act({ do: "enter", dungeon: view.ready.find((x) => x.id === picked)?.id ?? view.ready[0]!.id, party }).then(() => setGoing(false));
          }}
        >
          Go in
        </Button>
        <a href={storyHref}>Back to the story</a>
      </p>
      {busy && <p className="fine">The narrator is still writing. You can go in when it has finished.</p>}
    </main>
  );
}

// ---- inside ------------------------------------------------------------------------------------

function Inside({ worldId, state, live, busy, colours, storyHref, fightHref, draft, onDraft, onSend, onStop, onUndo, onPutBack, act, toStory, notices, now, d }: DungeonScreenProps & { now: NonNullable<NonNullable<PlayState["dungeon"]>["now"]>; d: Dungeon }) {
  const map = useRef<MapHandle>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const names = useMemo(() => state.people.map((p) => p.name), [state.people]);
  const entered = state.messages.findLastIndex((m) => m.deed?.do === "enter");
  const lines = state.messages.slice(Math.max(0, entered)).filter((m) => m.id !== live?.messageId);
  const own = state.people.find((p) => p.id === state.story.playerId)?.name ?? "your character";

  // ---- the bubbles ------------------------------------------------------------------------
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const timers = useRef(new Map<string, number>());
  const drop = useCallback((id: string): void => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setBubbles((all) => all.filter((b) => b.id !== id));
  }, []);
  const show = useCallback((b: Bubble): void => {
    // One over each head: the newer one is what they say now.
    setBubbles((all) => [...all.filter((x) => x.personId !== b.personId), b]);
    timers.current.set(b.id, window.setTimeout(() => drop(b.id), staysFor(b.text)));
  }, [drop]);
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => window.clearTimeout(t));
  }, []);

  const newest = state.messages.at(-1)?.id ?? 0;
  const seen = useRef(newest);
  const said = useRef(busy ? "" : versionOf(state));
  useEffect(() => {
    for (const m of state.messages) {
      if (m.id <= seen.current || m.deed?.do !== "say") continue;
      show({ id: `line-${m.id}`, personId: m.deed.personId, text: m.text.replace(/^[^"]*"|"$/g, "") });
    }
    seen.current = newest;
    const version = versionOf(state);
    if (busy || live || version === said.current) return;
    said.current = version;
    // What the narrator had them say: the first of it over each head.
    const reply = state.messages.find((m) => m.id === state.lastNarratorId);
    const spoke = new Set<number>();
    for (const b of reply ? parseBlocks(reply.text, { knownNames: names }) : []) {
      if (b.type !== "speech") continue;
      const who = now.walks.find((w) => w.name.toLowerCase() === b.speaker.toLowerCase());
      if (!who || who.personId === state.story.playerId || spoke.has(who.personId)) continue;
      spoke.add(who.personId);
      const text = b.text.replace(/[*"“”]/g, "").trim();
      if (text) show({ id: `reply-${version}-${who.personId}`, personId: who.personId, text: text.length > BUBBLE_MOST ? `${text.slice(0, BUBBLE_MOST - 1).trimEnd()}…` : text });
    }
  }, [state, newest, busy, live, names, now.walks, show]);

  const [answers, setAnswers] = useState("");
  const [told, setTold] = useState("");
  useEffect(() => {
    if (!told) return;
    const t = window.setTimeout(() => setTold(""), TOLD_MS);
    return () => window.clearTimeout(t);
  }, [told]);

  // ---- taking back ------------------------------------------------------------------------
  // Only what came after they went in, one press at a time, and it says what came off.
  // The room they came down into was written with their going in, and goes with it.
  const came = state.messages[entered + 1];
  const began = (came?.deed?.do === "room" ? came : state.messages[entered])?.id ?? 0;
  const [taking, setTaking] = useState(false);
  function undo(): void {
    setTaking(true);
    void onUndo(began)
      .then((back) => {
        if (!back) return;
        const took = back.took.replace(/\s+/g, " ").trim();
        setTold(`Taken back: ${took.length > TOOK_MOST ? `${took.slice(0, TOOK_MOST - 1).trimEnd()}…` : took || "the last thing."}`);
      })
      .finally(() => setTaking(false));
  }

  // ---- the chat ---------------------------------------------------------------------------
  const foot = useRef(true);
  const was = useRef<ReturnType<typeof spotOf>>({ top: 0, most: 0 });
  const liveLength = live?.text.length ?? 0;
  useEffect(() => {
    const el = log.current;
    if (el && foot.current) el.scrollTop = el.scrollHeight;
  }, [newest, liveLength, busy]);
  useEffect(() => {
    if (box.current) fitHeight(box.current, 0);
  }, [draft]);
  function send(): void {
    if (busy || !draft.trim()) return;
    foot.current = true;
    setAnswers("");
    onSend();
  }

  const fighting = !!state.rulebook?.fight;
  const asks = !!state.rulebook?.ask;
  const room = roomAt(d, now.at);
  const lies = now.walks[0]?.down === true;
  const carried = now.walks.slice(1).filter((w) => w.down).map((w) => w.name.split(" ")[0]!);
  return (
    <div className="dungeon" data-dungeon={d.id}>
      <header className="dungeon-top">
        <h1>{d.name}</h1>
        <span className="dungeon-room" aria-live="polite">{room ? room.name : "a passage"}</span>
        {began > 0 && newest > began && !busy && (
          <Button small look="quiet" disabled={taking} onClick={undo}>
            Undo
          </Button>
        )}
        {state.canRedo && !busy && (
          <Button
            small
            look="quiet"
            disabled={taking}
            onClick={() => {
              setTold("");
              onPutBack();
            }}
          >
            Put it back
          </Button>
        )}
        <a href={storyHref}>Into the story</a>
      </header>
      <DungeonMap
        key={entered}
        ref={map}
        d={d}
        now={now}
        still={busy || fighting}
        bubbles={bubbles}
        onBubble={(b) => {
          setAnswers(now.walks.find((w) => w.personId === b.personId)?.name.split(" ")[0] ?? "");
          drop(b.id);
          box.current?.focus();
        }}
        onMove={(to) => act({ do: "move", to })}
        onUse={(id) => act({ do: "use", id })}
        onSearch={() => act({ do: "search" })}
        onTold={setTold}
        onLeave={() => void act({ do: "leave" }).then((ok) => ok && toStory())}
      />
      <section className="dungeon-chat" aria-label="What was found and said">
        <div
          className="dungeon-log"
          ref={log}
          role="log"
          tabIndex={0}
          onScroll={(e) => {
            const at = spotOf(e.currentTarget);
            foot.current = follows(foot.current, was.current, at);
            was.current = at;
          }}
        >
          {lines.map((m, i) => {
            const age = i === lines.length - 1 ? 0 : 1;
            if (isTold(m)) return <DungeonTold key={m.id} message={m} age={age} worldId={worldId} people={state.people} knownNames={names} colours={colours} />;
            if (m.role === "event") return <EventMessage key={m.id} message={m} seq={1} age={age} />;
            if (m.role === "player") {
              return (
                <article key={m.id} className="msg msg-player" data-age={age}>
                  <p className="msg-player-text">{m.text}</p>
                </article>
              );
            }
            return (
              <article key={m.id} className="msg msg-narrator" data-age={age}>
                <StoryText text={m.text} worldId={worldId} people={state.people} knownNames={names} colours={colours} />
                {m.variant?.status === "failed" && <p className="fine">That could not be answered. Open the story to see why, or try again there.</p>}
              </article>
            );
          })}
          {live && (
            <article className="msg msg-narrator" data-age={0}>
              <StoryText text={live.text} worldId={worldId} people={state.people} knownNames={names} colours={colours} streaming />
            </article>
          )}
        </div>
        {told && (
          <p className="dungeon-told" role="status">
            {told}
          </p>
        )}
        {!fighting && lies && (
          <p className="dungeon-told" data-lies>
            {own} is down, and the party goes nowhere until they are up again. <a href={storyHref}>Heal or rest in the story</a>
          </p>
        )}
        {!fighting && !lies && carried.length > 0 && (
          <p className="dungeon-told" data-lies>
            {listed(carried)} {carried.length > 1 ? "are" : "is"} down, and the others carry them. <a href={storyHref}>Heal or rest in the story</a>
          </p>
        )}
        {fighting ? (
          <p className="dungeon-told">
            A fight is on. <a href={fightHref}>To the fight</a>
          </p>
        ) : (
          asks &&
          !busy && (
            <p className="dungeon-told">
              The narrator asks for a roll. <a href={storyHref}>Roll it in the story</a>
            </p>
          )
        )}
        <form
          className="dungeon-say"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <textarea
            ref={box}
            rows={1}
            aria-label={`What ${own} does or says`}
            placeholder={answers ? `Answer ${answers}` : "Say or do something"}
            value={draft}
            enterKeyHint="send"
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") map.current?.focus();
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              send();
            }}
          />
          {busy ? <Button onClick={onStop}>Stop</Button> : <Button type="submit" disabled={!draft.trim()}>Say</Button>}
        </form>
      </section>
      {notices}
    </div>
  );
}

const listed = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

const versionOf = (state: PlayState): string => `${state.lastNarratorId}/${state.messages.find((m) => m.id === state.lastNarratorId)?.variant?.id ?? 0}`;
