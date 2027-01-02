// The play screen. The story is one column of words and the line you write
// on, and nothing else. Everything else a story has (who is here, what was
// remembered, what is owed, the two heads, settings) is one key away, on
// pages of its own, and the story keeps running behind them.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FullWord } from "../full.tsx";
import { spanWords } from "../../shared/time.ts";
import type { Person, PlayState, SinceScene, TakenBack } from "../../shared/types.ts";
import { sameSquare } from "../../shared/rulebook-map.ts";
import { api, ApiError } from "../api.ts";
import { useBargain } from "../bargain/useBargain.tsx";
import { Frame, go, href, PageError, useApp, worldPageOf, type IndexWord, type StorySection } from "../App.tsx";
import { ExtensionHost, ExtensionsPage, useExtensions } from "../extensions/Host.tsx";
import { PersonForm } from "../people/PersonForm.tsx";
import { QUEST_KIND_LABEL, type QuestsNow } from "../../shared/rules.ts";
import { patternFor } from "../../shared/find.ts";
import { parseBlocks } from "../../shared/blocks.ts";
import { inColour } from "../../shared/storylook.ts";
import { DungeonScreen } from "../dungeon/DungeonScreen.tsx";
import { themeOf } from "../../shared/theme-list.ts";
import { Changes } from "../screens/Changes.tsx";
import { Mystery } from "../screens/Mystery.tsx";
import { Find } from "../screens/Find.tsx";
import { Heard } from "../screens/Heard.tsx";
import { Memory } from "../screens/Memory.tsx";
import { askWords, Quests } from "../screens/Quests.tsx";
import { PromptLogSection } from "../screens/PromptLog.tsx";
import { WorldInStory } from "../screens/World.tsx";
import { atlasWords } from "../atlas/Atlas.tsx";
import { chapterWord } from "../atlas/chapters.ts";
import { Button, Loading, Modal, Notice } from "../ui.tsx";
import { SceneBehind } from "../scenes/SceneBehind.tsx";
import { CheckAskCard, RulebookContext } from "../rulebook/Check.tsx";
import { AttackForm } from "../rulebook/Attack.tsx";
import { CastForm } from "../rulebook/Cast.tsx";
import { FightCalled, FightForm, FightNow } from "../rulebook/Fight.tsx";
import { FightScreen, type FightActions } from "../rulebook/FightScreen.tsx";
import { Doors } from "../rulebook/doors/Doors.tsx";
import { RestForm } from "../rulebook/Rest.tsx";
import { InspireStrip } from "../rulebook/Inspire.tsx";
import { MendStrip } from "../rulebook/Mend.tsx";
import { FeaturesForm } from "../rulebook/Features.tsx";
import { GoodsAsk, GoodsForm } from "../rulebook/Goods.tsx";
import type { RulebookPlay } from "../../shared/rulebook-play.ts";
import { ExperienceForm } from "../rulebook/Experience.tsx";
import { HitPointsForm, OwnHitPoints } from "../rulebook/Full.tsx";
import { ReadingNotice, ReadingScope } from "../voice/Listen.tsx";
import { below, follows, glides, isAway, spotOf, type Spot } from "./away.ts";
import { CastColumn, CastRow, CastSheet, type CastOpen } from "./CastView.tsx";
import { Composer, type Act, type Draft } from "./Composer.tsx";
import { OverStory } from "../rulebook/Filled.tsx";
import { RollScreen } from "../rulebook/Roll.tsx";
import { Inspector, isLeaf } from "./Inspector.tsx";
import { LeftOffLines } from "./LeftOff.tsx";
import { NotesSection, ReplyFacts } from "./ReplyPanel.tsx";
import { EndScene, ScenePanel, type SceneActions } from "./ScenePanel.tsx";
import { TellingsList } from "./Tellings.tsx";
import { NowLine } from "./Tracker.tsx";
import { Now } from "../screens/Now.tsx";
import { Time } from "../screens/Time.tsx";
import { WordOfYou } from "../screens/WordOfYou.tsx";
import { Hour } from "../days/Hour.tsx";
import { noteStory } from "./left.ts";
import { Transcript, type TranscriptActions } from "./Transcript.tsx";
import { useDraft } from "./useDraft.ts";
import { usePlay } from "./usePlay.ts";
import { comfortNow, lessMotionNow, useComfort } from "../comfort.ts";
import { Said } from "./Said.tsx";

const EMPTY: Draft = { text: "", note: "" };

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What opens on a screen of its own over the story. */
type Over = "roll" | "attack" | "cast" | "hp" | "rest" | "fight" | "features" | "goods" | "experience";

/** Which of the last four a world has: a fight only when it is played the Full way. */
function partsOf(book: RulebookPlay): { id: Over; word: string }[] {
  const full = book.standing !== undefined;
  const all: [Over, string, boolean][] = [
    ["fight", "Fight", full],
    ["features", "Features", book.uses !== undefined],
    ["goods", "Belongings", book.goods !== undefined],
    ["experience", "Experience", book.experience !== undefined],
  ];
  return all.filter(([, , on]) => on).map(([id, word]) => ({ id, word }));
}

/** A story with the frames of its extensions beside it, which have to outlast every page of it. */
export function Play(props: PlayProps) {
  return (
    <ExtensionHost key={`${props.worldId}/${props.storyId}`} section={props.section}>
      <PlayPages {...props} />
    </ExtensionHost>
  );
}

interface PlayProps {
  worldId: string;
  storyId: number;
  /** Which of the story's other pages is showing. Null is the story itself. */
  section: StorySection | null;
  /** On a narrow screen: the list of those pages alone. */
  atIndex: boolean;
}

function PlayPages({
  worldId,
  storyId,
  section,
  atIndex,
}: PlayProps) {
  const { refreshApp, app } = useApp();
  const play = usePlay(worldId, storyId);
  const { state, live, busy, act } = play;
  const extensions = useExtensions();
  const { story: tellExtensions, beforeSend } = extensions;
  const changesMessages = extensions.list.some((x) => x.uses.includes("send"));
  /** A message is with an extension that may change it, and has not been sent yet. */
  const handed = useRef(false);
  const [handling, setHandling] = useState(false);
  useEffect(() => tellExtensions(state, busy), [tellExtensions, state, busy]);
  const comfort = useComfort();
  // The names the story's rows are split by. Reading aloud splits a reply the same way.
  const people = state?.people;
  const names = useMemo(() => (people ?? []).map((p) => p.name), [people]);
  const [draft, setDraft] = useDraft(worldId, storyId, state?.draft ?? null);
  /** The reply whose facts "The last reply" shows. Null is the newest. */
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [newFace, setNewFace] = useState<string | null>(null);
  /** Which screen of the rule book lies over the story. One at a time. */
  const [over, setOver] = useState<Over | null>(null);
  const closeOver = useCallback(() => setOver(null), []);
  const [ending, setEnding] = useState(false);
  /** Whether the list of tellings that were left is open over the story. */
  const [telling, setTelling] = useState(false);
  /** The line that is about to be deleted with everything below it, once that has been asked. */
  const [cutting, setCutting] = useState<number | null>(null);
  /** What Cast View has open over the story. */
  const [castOpen, setCastOpen] = useState<CastOpen>(null);
  const atStory = section === null;

  // How the story is drawn (Settings, The story page). As the Doom Scroll, each person has a colour of their own.
  const doom = inColour(app.storyLook);
  const { ground, evil, chaos } = themeOf(app.look);
  const theme = useMemo(() => ({ ground, evil, chaos }), [ground, evil, chaos]);
  const withCast = doom && app.storyLook.cast;
  // Who spoke last: in the reply being written once somebody has in it, or else in the newest there is.
  const newestText = state?.messages.findLast((m) => m.role === "narrator")?.text ?? "";
  const liveText = live?.text ?? "";
  const speaking = useMemo(() => {
    if (!withCast) return null;
    for (const text of [liveText, newestText]) {
      const said = text ? parseBlocks(text, { knownNames: names, streaming: text === liveText }).findLast((b) => b.type === "speech") : undefined;
      if (said?.type === "speech") return said.speaker;
    }
    return null;
  }, [withCast, liveText, newestText, names]);

  // The world's own pages offer the way back here.
  useEffect(() => noteStory(worldId, storyId), [worldId, storyId]);

  // Stay at the newest words unless the player has scrolled up to read.
  const scroller = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  /** Where the story stood when it was last looked at, to tell a scroll up from a page that grew shorter. */
  const spot = useRef<Spot>({ top: 0, most: 0 });
  const [away, setAway] = useState(false);
  /** A line that was looked for on "Find in the story", and the words it was found by. The story opens at it. */
  const [sought, setSought] = useState<{ id: number; query: string } | null>(null);
  /** The roll, by its line, that the narrator still owes a reply to: it waits while the roll can be mended or a die of it thrown again. */
  const [owedHere, setOwed] = useState(0);
  const soughtRef = useRef(sought);
  soughtRef.current = sought;
  const show = useMemo(() => {
    const pattern = sought ? patternFor(sought.query) : null;
    return sought && pattern ? { id: sought.id, pattern } : null;
  }, [sought]);
  const showFound = useCallback(
    (messageId: number, query: string): void => {
      // Let go of the newest words before the story is drawn, or it would be pulled straight back down to them.
      stick.current = false;
      setSought({ id: messageId, query });
      go(href.story(worldId, storyId));
    },
    [worldId, storyId],
  );
  const toBottom = useCallback((smooth: boolean): void => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth && !lessMotionNow() ? "smooth" : "instant" });
  }, []);
  // Coming back to the story from one of its other pages, it opens at its newest words, however far up
  // it was left. Said here, before the page is painted: the story is fetched afresh on the way back, but
  // when nothing in it has changed there is nothing new to draw, and nothing else would move the page.
  const wasAtStory = useRef(atStory);
  useLayoutEffect(() => {
    // Unless it is opening at a line that was looked for: then it stays where that line is.
    if (atStory && !wasAtStory.current && !soughtRef.current) stick.current = true;
    wasAtStory.current = atStory;
    if (stick.current) toBottom(false);
    const el = scroller.current;
    if (!el) return;
    spot.current = spotOf(el);
    // Words that arrive below a reader who has let go move the foot away without a scroll.
    if (!stick.current) setAway(isAway(el.scrollHeight, el.scrollTop, el.clientHeight));
  }, [state, live?.text, atStory, draft.text, toBottom]);

  // The box at the foot of the Doom Scroll grows and shrinks (a note, the faces over it). Whoever is at the newest words stays there.
  const loaded = state !== null;
  useEffect(() => {
    const dock = doom && atStory && loaded ? scroller.current?.querySelector(".dock") : null;
    if (!dock) return;
    const watch = new ResizeObserver(() => {
      if (stick.current) toBottom(false);
    });
    watch.observe(dock);
    return () => watch.disconnect();
  }, [doom, atStory, loaded, toBottom]);

  // The running total changes when a reply finishes.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) void refreshApp();
    wasBusy.current = busy;
  }, [busy, refreshApp]);

  useEffect(() => {
    if (state) document.title = `${state.story.title}, Cerberus`;
    return () => {
      document.title = "Cerberus";
    };
  }, [state]);

  // The other pages change things the story shows: who is here, what is owed.
  // So the story is fetched afresh whenever the page changes, and it comes back at its newest words.
  const { reload } = play;
  const lastSection = useRef<StorySection>("atlas");
  const firstPage = useRef(true);
  useEffect(() => {
    if (section !== null && section !== "fight" && section !== "dungeon" && !atIndex) lastSection.current = section;
    if (section === null && soughtRef.current) {
      // The story has opened at a line that was looked for. Where that leaves the reader is read off the page.
      const el = scroller.current;
      const up = el ? isAway(el.scrollHeight, el.scrollTop, el.clientHeight) : true;
      stick.current = !up;
      setAway(up);
    } else if (section === null) {
      stick.current = true;
      setAway(false);
    } else if (section !== "find") {
      // Anywhere but the list it was found from, the line looked for is let go: the story opens at its newest words again.
      setSought(null);
    }
    if (section === null) {
      // A finger that taps the line brings the keyboard up. Until then it stays down.
      if (window.matchMedia("(pointer: fine)").matches) line.current?.focus({ preventScroll: true });
    }
    if (firstPage.current) firstPage.current = false;
    else void reload();
  }, [section, atIndex, reload]);

  // A fight has a screen of its own. Where one begins while the story is being read, the story goes there, and
  // when it is over it comes back. A story opened with a fight already on stays where it was opened: the way there is on it.
  const fighting = state ? !!state.rulebook?.fight : null;
  const inDungeon = !!state?.dungeon?.now;
  /** The dungeon the story has brought them to, if they stand before one now. */
  const place = state?.dungeon?.ready[0];
  const wasFighting = useRef<boolean | null>(null);
  useEffect(() => {
    if (fighting === null) return;
    const was = wasFighting.current;
    wasFighting.current = fighting;
    if (fighting && was === false && (section === null || section === "dungeon")) {
      setOver(null);
      go(href.story(worldId, storyId, "fight"));
    }
    // At the fight's address with none on: it is over, or there never was one.
    // One that began on a dungeon's map goes back to it.
    if (!fighting && section === "fight") go(href.story(worldId, storyId, inDungeon ? "dungeon" : undefined));
  }, [fighting, inDungeon, section, worldId, storyId]);

  // A fight on a map is gone into through its doors, once: the first time its screen is opened. One that was open
  // already as the page began, or is gone back to, is simply there. Less motion asked for: no doors.
  const onMap = !!state?.rulebook?.map;
  const wentIn = useRef(section === "fight");
  const [doors, setDoors] = useState(false);
  useLayoutEffect(() => {
    if (fighting === null) return;
    if (!fighting) wentIn.current = false;
    if (section !== "fight") setDoors(false);
    if (!fighting || section !== "fight" || wentIn.current) return;
    wentIn.current = true;
    if (onMap && !lessMotionNow()) setDoors(true);
  }, [fighting, section, onMap]);
  const openDoors = useCallback(() => setDoors(false), []);

  const fightActions = useMemo<FightActions>(
    () => ({
      // A turn that has passed already was played by another device: what is wanted then is the fight as it stands.
      fight: (input) =>
        act(() =>
          api.bookFight(worldId, storyId, input).catch((err: unknown) => {
            if (err instanceof ApiError && err.status === 409 && "personId" in input && (input.do === "play" || input.do === "next")) return api.story(worldId, storyId);
            throw err;
          }),
        ),
      // Whoever is stopped on the way (a blow, a spell's area) is not where they were going, and what was to come after the walk does not.
      walk: async (input) => {
        let there = true;
        const ok = await act(async () => {
          const s = await api.bookWalk(worldId, storyId, input);
          const at = s.rulebook?.map?.stands.find((x) => x.personId === input.personId);
          there = !at || sameSquare(at, input.to);
          return s;
        });
        return ok && there;
      },
      attack: (input) => act(() => api.bookAttack(worldId, storyId, input)),
      cast: (input) => act(() => api.bookCast(worldId, storyId, input)),
      use: (input) => act(() => api.bookUse(worldId, storyId, input)),
      grab: (input) => act(() => api.bookGrab(worldId, storyId, input)),
      hp: (input) => act(() => api.bookHp(worldId, storyId, input)),
      answer: (input) => act(() => api.bookAnswer(worldId, storyId, input)),
      again: (input) => act(() => api.bookInspire(worldId, storyId, input)),
      mend: (input) => act(() => api.bookMend(worldId, storyId, input)),
      opponents: (input) => act(() => api.bookOpponents(worldId, storyId, input)),
      talk: (text) => act(() => api.bookFightTalk(worldId, storyId, text)),
      tell: (text) => act(() => api.bookFightTell(worldId, storyId, text)),
      back: () => act(() => api.bookFightBack(worldId, storyId)),
      finish: (outcome, words) => act(() => api.bookFightFinish(worldId, storyId, outcome, words)),
    }),
    [act, worldId, storyId],
  );

  // Once the story moves on, the line that was looked for is let go, and its mark with it.
  useEffect(() => {
    if (busy) setSought(null);
    if (busy) setOwed(0);
    // Experience is kept on the sheet, so its screen can stay while the narrator writes.
    if (busy) setOver((was) => (was === "experience" ? was : null));
  }, [busy]);

  /**
   * After a roll the narrator asked for: it writes on, or waits while the roll failed and something can still be done
   * about it at once (a die added, a die of it thrown again).
   */
  const carryOn = (after: PlayState | null): Promise<boolean> => {
    const failed = after?.messages.at(-1)?.dice?.check?.success === false;
    const waits = after?.rulebook?.mend?.[0]?.messageId ?? (failed ? after?.rulebook?.inspire?.[0]?.messageId : undefined);
    setOwed(waits ?? 0);
    return waits === undefined ? act(() => api.continueStory(worldId, storyId, "")) : Promise.resolve(true);
  };

  // Tab, from the line or from nowhere, is everything else. Any letter typed at nothing goes to the line.
  const ready = state !== null;
  useEffect(() => {
    if (!atStory || !ready) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const at = e.target instanceof HTMLElement ? e.target : null;
      const nowhere = !at || at === document.body || at === scroller.current;
      // With "find your way by keyboard" on (Settings, Comfort), Tab is left to move through the page as it does everywhere.
      const toElse = e.key === "Tab" && !e.shiftKey && (nowhere || at === line.current) && !comfortNow().way;
      const toLine = nowhere && e.key.length === 1;
      // Asked last, and only for a key that would do something: looking for an open dialog reads
      // the whole page, and a letter typed on the line of a long story should not pay for that.
      if ((!toElse && !toLine) || document.querySelector("dialog[open]")) return;
      if (toElse) {
        e.preventDefault();
        go(href.story(worldId, storyId, lastSection.current));
      } else {
        line.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [atStory, ready, worldId, storyId]);

  const lastFight = useRef<{ state: PlayState; book: RulebookPlay; fight: NonNullable<RulebookPlay["fight"]> } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const send = useCallback((): void => {
    const { text, note } = draftRef.current;
    stick.current = true;
    const go = (out: { text: string; note: string }): Promise<boolean> => act(() => api.send(worldId, storyId, out.text, out.note, section === "dungeon"));
    // Extensions that may have their moment with it first. With none, it goes at once.
    if (handed.current) return;
    handed.current = changesMessages;
    setHandling(changesMessages);
    void (changesMessages
      ? beforeSend({ text, note }).then((out) => {
          handed.current = false;
          setHandling(false);
          return go(out);
        })
      : go({ text, note })
    ).then((ok) => {
      if (ok) setDraft(EMPTY);
    });
  }, [act, beforeSend, changesMessages, worldId, storyId, section, setDraft]);

  /** Undo, or Delete when it is given a line. */
  const undoFrom = play.undo;
  const takeBack = useCallback(
    (from?: number, since?: number): Promise<TakenBack | null> =>
      undoFrom(from, since).then((restored) => {
        // Hand back what was written, unless something newer is already on the line.
        if (restored && (restored.text || restored.note) && !draftRef.current.text) {
          setDraft({ text: restored.text, note: restored.note || draftRef.current.note });
        }
        return restored;
      }),
    [undoFrom, setDraft],
  );

  const transcriptActions = useMemo<TranscriptActions>(
    () => ({
      regenerate: () => {
        stick.current = true;
        void act(() => api.regenerate(worldId, storyId));
      },
      continueStory: () => {
        stick.current = true;
        const note = draftRef.current.note;
        void act(() => api.continueStory(worldId, storyId, note)).then((ok) => {
          if (ok && note) setDraft({ ...draftRef.current, note: "" });
        });
      },
      undo: () => void takeBack(),
      cut: (messageId) => setCutting(messageId),
      saveEdit: (messageId, text) => act(() => api.editMessage(worldId, storyId, messageId, text)),
      chooseVersion: (messageId, index) => void act(() => api.chooseVersion(worldId, storyId, messageId, index)),
      select: (messageId) => {
        setSelectedId(messageId);
        go(href.story(worldId, storyId, "reply"));
      },
      addNewFace: (name) => setNewFace(name),
      picture: {
        draw: (messageId, ask) => void act(() => api.drawScene(worldId, storyId, messageId, ask ?? {})),
        stop: (messageId) => void act(() => api.stopScenePicture(worldId, storyId, messageId)),
        swap: (messageId) => void act(() => api.swapScenePicture(worldId, storyId, messageId)),
        remove: (messageId) => void act(() => api.removeScenePicture(worldId, storyId, messageId)),
      },
    }),
    // `takeBack` and `act` keep their identity, so this object does too.
    [act, takeBack, worldId, storyId, setDraft],
  );

  const bargain = useBargain({ worldId, storyId, offer: state?.bargain.offer ?? null, ready: atStory && !busy && editing === null, act });

  const closeTellings = useCallback(() => setTelling(false), []);
  // With nothing left to list, the list is shut, so that it does not open by itself the next time there is.
  const noTellings = (state?.tellings.length ?? 0) === 0;
  useEffect(() => {
    if (noTellings) setTelling(false);
  }, [noTellings]);

  // The way back from Undo. Undo handed what you wrote to the line; it is in the story again, so it comes off the line, unless you have changed it since.
  const redo = play.redo;
  const putBack = useCallback((): void => {
    stick.current = true;
    void redo().then((back) => {
      const now = draftRef.current;
      if (!back || !(back.text || back.note) || now.text !== back.text) return;
      setDraft({ text: "", note: now.note === back.note ? "" : now.note });
    });
  }, [redo, setDraft]);

  const sceneActions = useMemo<SceneActions>(
    () => ({
      updateScene: (scene) => act(() => api.updateScene(worldId, storyId, scene)),
      setCast: (member) => act(() => api.setCast(worldId, storyId, member)),
      endScene: (scene, castIds) => {
        stick.current = true;
        return act(() => api.endScene(worldId, storyId, scene, castIds));
      },
      reload: play.reload,
      conditions: {
        give: (personId, input) => act(() => api.giveCondition(worldId, personId, { ...input, storyId }).then(() => api.story(worldId, storyId))),
        end: (conditionId, reason) => act(() => api.endCondition(worldId, conditionId, reason, storyId).then(() => api.story(worldId, storyId))),
        remove: (conditionId) => act(() => api.removeCondition(worldId, conditionId).then(() => api.story(worldId, storyId))),
      },
      phases: {
        write: (personId, phases) => act(() => api.setPhases(worldId, personId, phases).then(() => api.story(worldId, storyId))),
        clear: (personId) => act(() => api.removePhases(worldId, personId).then(() => api.story(worldId, storyId))),
        moveOn: (arcId) => act(() => api.moveOn(worldId, storyId, arcId).then(() => api.story(worldId, storyId))),
        stay: (arcId) => act(() => api.stayPut(worldId, arcId).then(() => api.story(worldId, storyId))),
      },
      covers: {
        write: (personId, covers, skill) => act(() => api.setCovers(worldId, personId, covers, skill).then(() => api.story(worldId, storyId))),
        out: (coverId, reason) => act(() => api.truthOut(worldId, storyId, coverId, reason).then(() => api.story(worldId, storyId))),
        backIn: (coverId) => act(() => api.truthBackIn(worldId, coverId).then(() => api.story(worldId, storyId))),
      },
      track: {
        setLine: (input) => act(() => api.setTrackLine(worldId, storyId, input)),
        setLock: (input) => act(() => api.setTrackLock(worldId, storyId, input)),
        readBehind: () => act(() => api.readBehind(worldId, storyId)),
        stopBehind: () => act(() => api.stopReadingBehind(worldId, storyId)),
      },
    }),
    [act, play.reload, worldId, storyId],
  );

  if (play.loadError) {
    return <PageError message={play.loadError} onRetry={() => void play.reload()} nearer={{ to: href.world(worldId), word: "Open this story's world" }} />;
  }
  if (!state) {
    return (
      <main className="page page-alone">
        <Loading what="the story" />
      </main>
    );
  }

  const playerName = state.people.find((p) => p.id === state.story.playerId)?.name ?? "your character";
  // Sheets and a waiting roll, in a world played by the rule book. Null in every other world, and then none of it is drawn.
  const book = state.rulebook ?? null;
  // The roll the narrator waits on: one rolled here just now, or one the app threw by itself.
  const owed = owedHere || (book?.owed ?? 0);
  const lastNarrator = state.messages.find((m) => m.id === state.lastNarratorId) ?? null;
  const canAct = !busy && editing === null;
  // Said at the top of the window, over whatever part of the story is showing: a long
  // story's first line is far out of sight, and so was this when it stood there.
  const toasts = (play.notice || !play.connected) && (
    <div className="toasts">
      {!play.connected && <Notice kind="info">Lost touch with Cerberus. Trying again…</Notice>}
      {play.notice && <Notice onDismiss={play.clearNotice}>{play.notice}</Notice>}
    </div>
  );
  const newFaceForm = newFace !== null && (
    <PersonForm
      worldId={worldId}
      preset={{ name: newFace }}
      onClose={() => setNewFace(null)}
      onSaved={(person) => {
        setNewFace(null);
        // They were added from the story, so they are wanted in the scene now.
        void sceneActions.setCast({ personId: person.id, present: true, state: "" }).then((ok) => {
          if (!ok) void play.reload();
        });
      }}
    />
  );

  // ---- a fight ------------------------------------------------------------------

  // Once it is over the fight's last moment stays up until the red has covered it.
  const fightShown = book?.fight ?? null;
  if (fightShown) lastFight.current = { state, book: book!, fight: fightShown };
  if (section === "fight") {
    const shown = fightShown ? { state, book: book!, fight: fightShown } : lastFight.current;
    return shown ? (
      <RulebookContext.Provider value={shown.book}>
        <FightScreen worldId={worldId} {...shown} busy={busy || !fightShown} storyHref={href.story(worldId, storyId)} actions={fightActions} notices={toasts} shut={doors} />
        {doors && <Doors onOpen={openDoors} />}
      </RulebookContext.Provider>
    ) : (
      <main className="page page-alone">
        <Loading what="the story" />
      </main>
    );
  }

  // ---- a dungeon ----------------------------------------------------------------

  if (section === "dungeon") {
    return (
      <DungeonScreen
        worldId={worldId}
        state={state}
        live={live}
        busy={busy}
        colours={doom ? theme : null}
        storyHref={href.story(worldId, storyId)}
        fightHref={href.story(worldId, storyId, "fight")}
        draft={draft.text}
        onDraft={(text) => setDraft({ ...draft, text })}
        onSend={send}
        onStop={play.stop}
        onUndo={(since) => takeBack(undefined, since)}
        onPutBack={putBack}
        act={(input) => act(() => api.dungeon(worldId, storyId, input))}
        toStory={() => go(href.story(worldId, storyId))}
        notices={toasts}
      />
    );
  }

  // ---- the story ----------------------------------------------------------------

  if (section === null) {
    // How the player's character stands, and the way to a fight that is on.
    const standing = (
      <>
        {book?.standing && <OwnHitPoints standing={book.standing} acNow={book.acNow} />}
        {book?.fight && <FightNow fight={book.fight} to={href.story(worldId, storyId, "fight")} />}
        {inDungeon && !book?.fight && (
          <p className="row dungeon-on">
            <a className="btn btn-primary" href={href.story(worldId, storyId, "dungeon")}>
              Back to the map
            </a>
          </p>
        )}
        {!inDungeon && !book?.fight && !busy && place && (
          <p className="row dungeon-on">
            <a className="btn btn-primary" href={href.story(worldId, storyId, "dungeon")}>
              Go into {place.name}
            </a>
          </p>
        )}
      </>
    );
    const jump = away && (
          <button
            type="button"
            className="jump"
            aria-label="Jump to the newest words"
            title="Jump to the newest words"
            onClick={() => {
              const el = scroller.current;
              stick.current = true;
              setSought(null);
              toBottom(el ? glides(below(el.scrollHeight, el.scrollTop, el.clientHeight), el.clientHeight, busy) : false);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 5v13M6 12.5l6 6 6-6" />
            </svg>
          </button>
        );
    // What can be done next. On a phone only the ones marked `front` stay beside the line; the Composer puts the rest on a sheet.
    const inFight = Boolean(book?.standing && book.fight);
    const opener = (id: Over, word: string, part: Act["part"], more: Partial<Act> = {}): Act => ({ word, part, opens: true, disabled: busy, onPress: () => setOver(id), ...more });
    const rolls: Act[] = [
      opener("roll", "Roll", "Fight", { front: !inFight }),
      ...(book?.standing
        ? [opener("attack", "Attack", "Fight", { front: inFight }), opener("cast", "Cast", "Fight"), opener("hp", "Hit Points", "Fight"), opener("rest", "Rest", "Character")]
        : []),
      ...(book ? partsOf(book) : []).map(({ id, word }) =>
        opener(id, word, id === "fight" ? "Fight" : "Character", {
          front: id === "fight",
          // Experience is kept on the sheet, so it can be added while the narrator writes.
          disabled: busy && id !== "experience",
          ...(id === "features" || id === "experience" ? { mark: id } : {}),
        }),
      ),
    ];
    const acts: Act[] = [];
    const offer = (on: boolean, word: string, onPress: () => void, more: Partial<Act> = {}): void => {
      if (on && canAct) acts.push({ word, part: "Story", onPress, ...more });
    };
    // In the Doom Scroll these stand under the reply itself.
    if (!doom && lastNarrator && lastNarrator.variant?.status !== "failed") {
      offer(state.canRewrite, "Another version", transcriptActions.regenerate);
      offer(true, "Edit", () => setEditing(lastNarrator.id));
      offer(true, "Continue", transcriptActions.continueStory);
    }
    offer(!!place && !inDungeon && !book?.fight, "Go into a dungeon", () => go(href.story(worldId, storyId, "dungeon")), { opens: true });
    offer(state.canUndo && state.messages.length > 0, "Undo", transcriptActions.undo);
    offer(state.canRedo, "Put it back", putBack);
    offer(state.messages.some((m) => m.role === "narrator"), "End the scene", () => setEnding(true), {
      title: "Say where and when the next scene opens. The wider world moves when a scene ends.",
    });
    offer(state.tellings.length > 0, "Other tellings", () => setTelling(true), { opens: true });
    return (
      <RulebookContext.Provider value={book}>
      <div
        className="story pressable"
        ref={scroller}
        data-chat={app.storyLook.chat}
        data-doom={doom ? "" : undefined}
        data-with-cast={withCast ? "" : undefined}
        data-scene={app.storyLook.scene === "none" ? undefined : app.storyLook.scene}
        data-reading={away ? "" : undefined}
        onScroll={(e) => {
          const el = e.currentTarget;
          const now = spotOf(el);
          stick.current = follows(stick.current, spot.current, now);
          spot.current = now;
          setAway(!stick.current && isAway(el.scrollHeight, el.scrollTop, el.clientHeight));
        }}
      >
        {app.storyLook.scene !== "none" && <SceneBehind />}
        <div className="story-top">
          <FullWord />
          <a className="story-else" href={href.world(worldId, "atlas")}>
            Atlas
          </a>
          <a className="story-else" href={href.storyElse(worldId, storyId)}>
            Everything else
          </a>
        </div>
        {withCast && <CastColumn worldId={worldId} state={state} colours={theme} speaking={speaking} onOpen={setCastOpen} />}
        <main className="story-col">
          {/* For whoever has the page read out (Settings, Comfort): the story's name to arrive at, where that is switched on, and always a line that says when a reply starts and ends. */}
          {comfort.way && <h1 className="sr-only">{state.story.title}</h1>}
          <Said say={comfort.say} messages={state.messages} live={live} names={names} />
          <ReadingScope worldId={worldId} storyId={storyId} busy={busy} messages={state.messages} names={names} asked={play.asked}>
            <Transcript worldId={worldId} state={state} live={live} busy={busy} editing={editing} setEditing={setEditing} actions={transcriptActions} colours={doom ? theme : null} show={show} />
          </ReadingScope>
          <ReadingNotice />
          {state.quests.asking.length > 0 && (
            <QuestAsk asking={state.quests.asking} onAnswer={(offerId, yes) => act(() => api.answerQuest(worldId, storyId, offerId, yes))} />
          )}
          {book?.ask && canAct && (
            <CheckAskCard
              key={book.ask.id}
              state={state}
              book={book}
              ask={book.ask}
              onRoll={async (input, goOn) => {
                stick.current = true;
                // The roll is kept even if the narrator cannot carry on from it.
                let after: PlayState | null = null;
                const rolled = await act(async () => (after = await api.check(worldId, storyId, input)));
                // A roll that failed and can still be helped waits for the choice: the narrator carries on
                // once it is mended, thrown again or let stand.
                return rolled && goOn ? carryOn(after) : rolled;
              }}
              onSkip={() => act(() => api.skipCheckAsk(worldId, storyId, book.ask!.id))}
            />
          )}
          {book?.mend && canAct && (
            <MendStrip
              book={book}
              disabled={busy}
              onMend={(input) => {
                stick.current = true;
                const carry = owed === input.messageId;
                let after: PlayState | null = null;
                void act(async () => (after = await api.bookMend(worldId, storyId, input))).then((ok) => {
                  if (ok && carry) void carryOn(after);
                });
              }}
              {...(owed === book.mend[0]?.messageId
                ? {
                    onStand: () => {
                      stick.current = true;
                      setOwed(0);
                      void act(() => api.continueStory(worldId, storyId, ""));
                    },
                  }
                : {})}
            />
          )}
          {book?.inspire && canAct && (
            <InspireStrip
              book={book}
              own={state.story.playerId}
              disabled={busy}
              onAgain={(input) => {
                stick.current = true;
                const carry = owed === input.messageId;
                let after: PlayState | null = null;
                void act(async () => (after = await api.bookInspire(worldId, storyId, input))).then((ok) => {
                  if (ok && carry) void carryOn(after);
                });
              }}
              {...(owed === book.inspire[0]?.messageId && !book.mend
                ? {
                    onStand: () => {
                      stick.current = true;
                      setOwed(0);
                      void act(() => api.continueStory(worldId, storyId, ""));
                    },
                  }
                : {})}
            />
          )}
          {book?.fightCall && canAct && (
            <FightCalled
              key={book.fightCall.id}
              call={book.fightCall}
              onAnswer={(yes) => {
                stick.current = true;
                return act(() => api.bookFightCalled(worldId, storyId, book.fightCall!.id, yes));
              }}
            />
          )}
          {book?.goodsOffers?.[0] && canAct && (
            <GoodsAsk
              key={book.goodsOffers[0].id}
              offer={book.goodsOffers[0]}
              more={book.goodsOffers.length - 1}
              onAnswer={(yes) => act(() => api.answerGoods(worldId, storyId, book.goodsOffers![0]!.id, yes))}
            />
          )}
          {state.moved && canAct && (
            <SceneMoved
              key={`${state.scene.id} ${state.moved.to}`}
              moved={state.moved}
              onEnd={() => setEnding(true)}
              onStay={() => act(() => api.stayInScene(worldId, storyId))}
            />
          )}
          {state.sinceScene && !busy && (
            <SceneSince since={state.sinceScene} waiting={state.changes} people={state.people} memoryTo={href.story(worldId, storyId, "memory")} changesTo={href.changes(worldId, storyId)} />
          )}
          {bargain.recall && (
            <p className="waiting-line">
              <button type="button" className="btn btn-quiet btn-small" onClick={bargain.recall}>
                Something is still waiting in the smoke.
              </button>
            </p>
          )}
          {state.changes > 0 && (
            <p className="waiting-line">
              <a href={href.changes(worldId, storyId)} data-changes-link>
                {state.changes === 1 ? "One big change in the world is waiting for your answer." : `${state.changes} big changes in the world are waiting for your answer.`}
              </a>
            </p>
          )}
          {state.leftOff && (
            <LeftOffLines
              leftOff={state.leftOff}
              messages={state.messages}
              worldId={worldId}
              storyId={storyId}
              memoryTo={href.story(worldId, storyId, "memory")}
              questsTo={href.quests(worldId, storyId)}
            />
          )}
          {state.now && <NowLine now={state.now} to={href.story(worldId, storyId, "who")} />}
          {doom && standing}
          {handling && (
            <p className="fine" role="status">
              An extension is looking at your message before it goes.
            </p>
          )}
          <Composer
            inBox={doom}
            over={doom && jump}
            faces={withCast && <CastRow worldId={worldId} state={state} colours={theme} speaking={speaking} onOpen={setCastOpen} />}
            ref={line}
            draft={draft}
            onDraft={setDraft}
            busy={busy}
            onSend={send}
            onStop={play.stop}
            onIdeas={app.ideas ? async () => (await api.ideas(worldId, storyId)).ideas : undefined}
            playerName={playerName}
            rolls={rolls}
            acts={acts}
          />
          {!doom && standing}
        </main>
        {!doom && jump}
        <a className="hint" href={href.story(worldId, storyId, lastSection.current)}>
          {/* With "find my way by keyboard" on, Tab is not the key for this any more: the words alone are the way there. */}
          {!comfort.way && <span className="key">Tab</span>}
          <span>everything else</span>
        </a>
        {!over && !telling && toasts}
        {newFaceForm}
        {withCast && (
          <CastSheet
            open={castOpen}
            worldId={worldId}
            state={state}
            colours={theme}
            busy={busy}
            actions={sceneActions}
            onNew={() => {
              setCastOpen(null);
              setNewFace("");
            }}
            onOpen={setCastOpen}
          />
        )}
        {cutting !== null && canAct && (
          <CutAsk
            state={state}
            messageId={cutting}
            onClose={() => setCutting(null)}
            onCut={() => {
              setCutting(null);
              takeBack(cutting);
            }}
          />
        )}
        {telling && canAct && state.tellings.length > 0 && (
          <OverStory title="Other tellings" onClose={closeTellings} notices={toasts}>
            <TellingsList
              tellings={state.tellings}
              onClose={closeTellings}
              onGo={(id) => {
                stick.current = true;
                return act(() => api.goToTelling(worldId, storyId, id));
              }}
            />
          </OverStory>
        )}
        {over === "roll" && !busy && (
          <RollScreen
            state={state}
            book={book}
            onWhich={() => api.whichRoll(worldId, storyId, draft.text)}
            onRoll={(input) => {
              stick.current = true;
              return act(() => api.check(worldId, storyId, input));
            }}
            onDice={(label, sides, bonus) => {
              stick.current = true;
              return act(() => api.dice(worldId, storyId, label, sides, bonus));
            }}
            onClose={closeOver}
            notices={toasts}
          />
        )}
        {book?.standing && over === "attack" && !busy && (
          <OverStory title="Attack" onClose={closeOver} notices={toasts}>
            <AttackForm
              book={book}
              over={{ onWhich: () => api.whichAttack(worldId, storyId, draft.text) }}
              onClose={closeOver}
              onAttack={(input) => {
                stick.current = true;
                return act(() => api.bookAttack(worldId, storyId, input));
              }}
            />
          </OverStory>
        )}
        {book?.standing && over === "cast" && !busy && (
          <OverStory title="Cast" onClose={closeOver} notices={toasts}>
            <CastForm
              book={book}
              over={{ onWhich: () => api.whichCast(worldId, storyId, draft.text) }}
              onClose={closeOver}
              onCast={(input) => {
                stick.current = true;
                return act(() => api.bookCast(worldId, storyId, input));
              }}
            />
          </OverStory>
        )}
        {book?.standing && over === "hp" && !busy && (
          <OverStory title="Hit Points" onClose={closeOver} notices={toasts}>
            <HitPointsForm
              book={book}
              line={draft.text}
              onClose={closeOver}
              onChange={(input) => {
                stick.current = true;
                return act(() => api.bookHp(worldId, storyId, input));
              }}
            />
          </OverStory>
        )}
        {book?.standing && over === "rest" && !busy && (
          <OverStory title="Rest" onClose={closeOver} notices={toasts}>
            <RestForm
              book={book}
              line={draft.text}
              storyTime={state.scene.storyTime}
              onClose={closeOver}
              onRest={(input) => {
                stick.current = true;
                return act(() => api.bookRest(worldId, storyId, input));
              }}
            />
          </OverStory>
        )}
        {book?.standing && over === "fight" && !busy && (
          <OverStory title="Fight" onClose={closeOver} notices={toasts}>
            <FightForm
              book={book}
              over={{ line: draft.text }}
              onClose={closeOver}
              onDo={(input) => {
                stick.current = true;
                return act(() => api.bookFight(worldId, storyId, input));
              }}
              onOpponents={(input) => {
                stick.current = true;
                return act(() => api.bookOpponents(worldId, storyId, input));
              }}
              onFillOpponents={() => api.bookOpponentsFill(worldId, storyId)}
            />
          </OverStory>
        )}
        {book?.uses && over === "features" && !busy && (
          <OverStory title="Features" onClose={closeOver} notices={toasts}>
            <FeaturesForm
              book={book}
              over={{ line: draft.text }}
              onClose={closeOver}
              onUse={(input) => {
                stick.current = true;
                return act(() => api.bookUse(worldId, storyId, input));
              }}
            />
          </OverStory>
        )}
        {book?.goods && over === "goods" && !busy && (
          <OverStory title="Belongings" onClose={closeOver} notices={toasts}>
            <GoodsForm
              goods={book.goods}
              line={draft.text}
              onClose={closeOver}
              onChange={(input) => {
                stick.current = true;
                return act(() => api.changeGoods(worldId, storyId, input));
              }}
              onGather={(personId) => {
                stick.current = true;
                return act(() => api.gatherShots(worldId, storyId, personId));
              }}
            />
          </OverStory>
        )}
        {book?.experience && over === "experience" && (
          <OverStory title="Experience" onClose={closeOver} notices={toasts}>
            <ExperienceForm worldId={worldId} view={book.experience} onAdd={(input) => act(() => api.addExperience(worldId, storyId, input))} />
          </OverStory>
        )}
        {bargain.screen}
        {ending && <EndScene state={state} onClose={() => setEnding(false)} onEnd={sceneActions.endScene} />}
      </div>
      </RulebookContext.Provider>
    );
  }

  // ---- everything else ------------------------------------------------------------

  const at = (s: StorySection): string => href.story(worldId, storyId, s);
  const { quests } = state;
  const questNote =
    quests.open === 0 && quests.asking.length === 0
      ? undefined
      : `${quests.open} open${quests.asking.length > 0 ? ", one is waiting for your answer" : ""}`;
  const changeNote = state.changes > 0 ? `${plural(state.changes, "big change is", "big changes are")} waiting for your answer` : undefined;
  const word = (s: StorySection, text: string, note?: string): IndexWord => ({ to: at(s), word: text, current: section === s, note });
  const notes = { quests: questNote, changes: changeNote };
  const words: IndexWord[][] = [
    ...atlasWords(app, worldId, storyId, storyId, section ?? "", notes, [...(quests.asking.length > 0 ? ["quests"] : []), "changes"]),
    [{ to: at("sibyl"), word: "Sibyl", current: section === "sibyl" }],
    [
      word("who", "Who is here"),
      word("find", "Find in the story"),
      { to: at("reply"), word: "Prompt inspector", current: isLeaf(section) },
      // Listed only when there is one, so that nobody who never asked for it meets it.
      ...(extensions.list.length > 0 ? [word("extensions", "Extensions")] : []),
    ],
    [
      { to: href.settings(), word: "Settings" },
      { to: href.guide(), word: "Guide" },
      { to: href.world(worldId), word: "Leave the story" },
    ],
  ];
  const ofWorld = worldPageOf(section);
  const inAtlas = (ofWorld !== null && ofWorld !== "sibyl") || (section !== null && chapterWord(section) !== "");
  // On a narrow screen a page of the Atlas keeps the Atlas itself a press away.
  const near: IndexWord[] | undefined = inAtlas
    ? (["atlas", "people", "places"] as const).map((id) => ({ to: at(id), word: id === "atlas" ? "Atlas" : chapterWord(id), current: section === id }))
    : undefined;
  const shown = state.messages.find((m) => m.id === (selectedId ?? state.lastNarratorId)) ?? null;
  const shownIsLatest = shown?.id === state.lastNarratorId;

  return (
    <RulebookContext.Provider value={book}>
    <Frame name="Everything else" words={words} indexAt={href.storyElse(worldId, storyId)} atIndex={atIndex} back={href.story(worldId, storyId)} near={near} indexWord={near ? "More" : undefined} wide={section === "lore" || section === "web"}>
      {section === "who" && (
        <main className="page" aria-labelledby="page-title">
          <div className="page-head">
            <h1 id="page-title">Who is here</h1>
          </div>
          <ScenePanel state={state} busy={busy} actions={sceneActions} said={play.notice} />
        </main>
      )}
      {ofWorld && <WorldInStory worldId={worldId} storyId={storyId} section={ofWorld} notes={notes} stamp={`${state.messages.length} ${state.notes.state}`} />}
      {isLeaf(section) && (
        <Inspector leaf={section} at={at}>
      {section === "reply" && (
        <main className="page" aria-labelledby="page-title">
          <div className="page-head">
            <h1 id="page-title">{shownIsLatest || !shown ? "The last reply" : "An earlier reply"}</h1>
            {shown && !shownIsLatest && (
              <p>
                You picked a reply further back in the story.{" "}
                <button type="button" className="btn" onClick={() => setSelectedId(null)}>
                  Show the last one
                </button>
              </p>
            )}
          </div>
          <ReplyFacts worldId={worldId} storyId={storyId} message={shown} isLatest={shownIsLatest} writing={busy} />
        </main>
      )}
      {section === "log" && (
        <main className="page">
          <PromptLogSection open />
        </main>
      )}
      {section === "time" && <Time worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state}`} />}
        </Inspector>
      )}
      {section === "memory" && (
        <Memory
          worldId={worldId}
          // The note-taker reads a reply after it is written, so the list below is loaded again when its notes land.
          stamp={`${state.notes.state} ${state.notes.facts.map((f) => f.id).join(",")} ${state.notes.ended.map((f) => f.id).join(",")}`}
          first={<NotesSection notes={state.notes} writing={busy} onRetry={() => void act(() => api.retryNotes(worldId, storyId))} />}
        />
      )}
      {section === "quests" && <Quests worldId={worldId} storyId={storyId} onChanged={() => void play.reload()} />}
      {section === "heard" && <Heard worldId={worldId} storyId={storyId} />}
      {section === "now" && <Now worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state} ${state.scene.id} ${state.scene.storyTime} ${state.scene.place}`} onShow={showFound} />}
      {section === "hour" && <Hour worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state} ${state.scene.id} ${state.scene.storyTime} ${state.scene.place} ${state.cast.length}`} />}
      {section === "changes" && <Changes worldId={worldId} storyId={storyId} onChanged={() => void play.reload()} />}
      {section === "word" && <WordOfYou worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state} ${state.scene.id} ${state.scene.storyTime} ${state.scene.place} ${state.cast.length}`} />}
      {section === "mystery" && <Mystery worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state}`} />}
      {section === "find" && <Find worldId={worldId} storyId={storyId} state={state} onShow={showFound} />}
      {section === "extensions" && <ExtensionsPage />}
      {toasts}
    </Frame>
    </RulebookContext.Provider>
  );
}

/** Before a line is deleted with everything below it: what goes, and whether it can come back. */
function CutAsk({ state, messageId, onClose, onCut }: { state: PlayState; messageId: number; onClose: () => void; onCut: () => void }) {
  const at = state.messages.findIndex((m) => m.id === messageId);
  const message = state.messages[at];
  if (!message) return null;
  // A reply and what was written to get it are one: they come off together, whichever of them was pressed.
  const reply = message.role === "narrator";
  const pair = reply ? state.messages.slice(0, at).findLast((m) => m.role !== "event") : state.messages.slice(at + 1).find((m) => m.role !== "event");
  const paired = pair?.role === (reply ? "player" : "narrator");
  const below = state.messages.length - at - 1 - (!reply && paired ? 1 : 0);
  const what = reply ? (paired ? "This reply and what you wrote before it" : "This reply") : paired ? "What you wrote and the reply to it" : "What you wrote";
  return (
    <Modal
      title="Delete from here?"
      onClose={onClose}
      unsaved={false}
      footer={
        <>
          <Button look="danger" onClick={onCut}>
            Delete
          </Button>
          <Button onClick={onClose}>Keep</Button>
        </>
      }
    >
      <p>
        {what} will be deleted{below > 0 ? `, and the ${plural(below, "line", "lines")} below` : ""}.
      </p>
      <p className="muted">
        {message.sceneId !== state.scene.id
          ? "A newer scene has begun since, so this can't be put back."
          : "\u201cPut it back\u201d brings it back, one step at a time, until something else happens in the story."}
      </p>
    </Modal>
  );
}

/**
 * The story has come to another day and is still in the scene it began in.
 * The wider world waits for a scene to end, so it is offered, once a day.
 */
function SceneMoved({ moved, onEnd, onStay }: { moved: NonNullable<PlayState["moved"]>; onEnd: () => void; onStay: () => Promise<boolean> }) {
  const [sent, setSent] = useState(false);
  return (
    <section className="quest-ask scene-moved" aria-label="A new day in the story" data-scene-moved>
      <div className="quest-ask-head">
        <strong>End this scene?</strong>
      </div>
      <p className="quest-ask-text">
        It began on {moved.from}, and it is now {moved.to}. Ending it lets the rest of the world catch up.
      </p>
      <div className="row">
        <Button look="primary" onClick={onEnd} disabled={sent}>
          End the scene
        </Button>
        <Button
          disabled={sent}
          onClick={() => {
            setSent(true);
            void onStay().then((ok) => {
              if (!ok) setSent(false);
            });
          }}
        >
          Not yet
        </Button>
      </div>
    </section>
  );
}

/**
 * What the end of the last scene did, until the new one has something written
 * in it. Where nothing can be shown, the words are the same whatever has moved
 * out of sight.
 */
function SceneSince({ since, waiting, people, memoryTo, changesTo }: { since: SinceScene; waiting: number; people: readonly Person[]; memoryTo: string; changesTo: string }) {
  const quiet = since.news.length === 0 && since.turned.length === 0 && waiting === 0;
  return (
    <section className="leftoff" aria-label="Since the last scene" data-since-scene>
      <p className="leftoff-word">The last scene has ended{since.hours !== null && since.hours >= 0 ? `, ${spanWords(since.hours)} of story time after it began` : ""}.</p>
      {since.turned.map((t) => (
        <p key={t.personId}>
          {people.find((p) => p.id === t.personId)?.name ?? "Someone"} has moved on: {t.phase}.
        </p>
      ))}
      {since.news.length > 0 && (
        <>
          <p className="leftoff-word">Elsewhere, and on its way to you:</p>
          <ul className="leftoff-list">
            {since.news.map((n, i) => (
              <li key={i}>
                {n.what} {n.where}, {n.how}.
              </li>
            ))}
          </ul>
          {since.moreNews > 0 && (
            <p>
              <a href={changesTo}>{since.moreNews === 1 ? "And one more." : `And ${since.moreNews} more.`}</a>
            </p>
          )}
        </>
      )}
      {quiet && (
        <p>
          No news has reached you. The world moves by days on the story's clock, and what happens out of sight comes to you in the telling, if it would reach you.
        </p>
      )}
      {since.account && (
        <p>
          <a href={memoryTo}>What the scene came to is in Memory.</a>
        </p>
      )}
    </section>
  );
}

/**
 * The story has shown a debt, a promise or a goal finished, and nothing is
 * closed until this is answered. One at a time, the oldest first. It sits in
 * the column between the story and the line, so it never covers either.
 */
function QuestAsk({ asking, onAnswer }: { asking: QuestsNow["asking"]; onAnswer: (offerId: number, yes: boolean) => Promise<boolean> }) {
  const [sent, setSent] = useState<number | null>(null);
  const { quest, offer } = asking[0]!;
  const words = askWords(quest.kind, offer.how, offer.saidBy);
  const waiting = sent === offer.id;
  /** One answer at a time. If it did not go through, the words come back. */
  const answer = (yes: boolean): void => {
    setSent(offer.id);
    void onAnswer(offer.id, yes).then((ok) => {
      if (!ok) setSent(null);
    });
  };
  return (
    <section className="quest-ask" aria-label="A quest may be finished" data-ask={offer.id}>
      <div className="quest-ask-head">
        <strong>{words.question}</strong>
        <span className="badge">
          {QUEST_KIND_LABEL[quest.kind]}
          {asking.length > 1 && `, 1 of ${asking.length}`}
        </span>
      </div>
      <p className="quest-ask-text">{quest.text}</p>
      <blockquote className="fact-quote">{offer.quote}</blockquote>
      <div className="row">
        <Button look="primary" disabled={waiting} onClick={() => answer(true)}>
          {words.yes}
        </Button>
        <Button disabled={waiting} onClick={() => answer(false)}>
          Not yet
        </Button>
      </div>
    </section>
  );
}
