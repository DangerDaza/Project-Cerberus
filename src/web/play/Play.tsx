// The play screen. The story is one column of words and the line you write
// on, and nothing else. Everything else a story has (who is here, what was
// remembered, what is owed, the two heads, settings) is one key away, on
// pages of its own, and the story keeps running behind them.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FullWord } from "../full.tsx";
import { api } from "../api.ts";
import { Frame, go, href, PageError, useApp, type IndexWord, type StorySection } from "../App.tsx";
import { PersonForm } from "../forms.tsx";
import { QUEST_KIND_LABEL, type QuestsNow } from "../../shared/rules.ts";
import { patternFor } from "../../shared/find.ts";
import { Changes } from "../screens/Changes.tsx";
import { Find } from "../screens/Find.tsx";
import { Heard } from "../screens/Heard.tsx";
import { Memory } from "../screens/Memory.tsx";
import { askWords, Quests } from "../screens/Quests.tsx";
import { Settings } from "../screens/Settings.tsx";
import { Button, Loading, Notice } from "../ui.tsx";
import { CheckAskCard, CheckForm, RulebookContext } from "../rulebook/Check.tsx";
import { AttackForm } from "../rulebook/Attack.tsx";
import { CastForm } from "../rulebook/Cast.tsx";
import { FightForm, FightNow } from "../rulebook/Fight.tsx";
import { RestForm } from "../rulebook/Rest.tsx";
import { FeaturesForm } from "../rulebook/Features.tsx";
import { ExperienceForm } from "../rulebook/Experience.tsx";
import { HitPointsForm } from "../rulebook/Full.tsx";
import { ReadingNotice, ReadingScope } from "../voice/Listen.tsx";
import { below, glides, offersJump, placeOf } from "./away.ts";
import { Composer, type Draft } from "./Composer.tsx";
import { HeadsPanel } from "./HeadsPanel.tsx";
import { LeftOffLines } from "./LeftOff.tsx";
import { NotesSection, ReplyFacts } from "./ReplyPanel.tsx";
import { ScenePanel, type SceneActions } from "./ScenePanel.tsx";
import { TellingsList } from "./Tellings.tsx";
import { NowLine } from "./Tracker.tsx";
import { Now } from "../screens/Now.tsx";
import { Time } from "../screens/Time.tsx";
import { WordOfYou } from "../screens/WordOfYou.tsx";
import { Hour } from "../days/Hour.tsx";
import { Transcript, type TranscriptActions } from "./Transcript.tsx";
import { useDraft } from "./useDraft.ts";
import { usePlay } from "./usePlay.ts";
import { comfortNow, lessMotionNow, useComfort } from "../comfort.ts";
import { Said } from "./Said.tsx";

const EMPTY: Draft = { text: "", note: "" };

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export function Play({
  worldId,
  storyId,
  section,
  atIndex,
}: {
  worldId: string;
  storyId: number;
  /** Which of the story's other pages is showing. Null is the story itself. */
  section: StorySection | null;
  /** On a narrow screen: the list of those pages alone. */
  atIndex: boolean;
}) {
  const { refreshApp, app } = useApp();
  const play = usePlay(worldId, storyId);
  const { state, live, busy, act } = play;
  const comfort = useComfort();
  // The names the story's rows are split by. Reading aloud splits a reply the same way.
  const people = state?.people;
  const names = useMemo(() => (people ?? []).map((p) => p.name), [people]);
  const [draft, setDraft] = useDraft(worldId, storyId, state?.draft ?? null);
  /** The reply whose facts "The last reply" shows. Null is the newest. */
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [newFace, setNewFace] = useState<string | null>(null);
  /** The form that rolls a check is open. Only ever in a world played by the rule book. */
  const [checking, setChecking] = useState(false);
  const [hurting, setHurting] = useState(false);
  const [attacking, setAttacking] = useState(false);
  const [fighting, setFighting] = useState(false);
  const [casting, setCasting] = useState(false);
  const [resting, setResting] = useState(false);
  const [using, setUsing] = useState(false);
  /** The Experience part is open. In a world played by the rule book, Light or Full. */
  const [gaining, setGaining] = useState(false);
  // One part at a time: any other part opening puts the class features away.
  useEffect(() => {
    if (checking || hurting || attacking || fighting || casting || resting || gaining) setUsing(false);
  }, [checking, hurting, attacking, fighting, casting, resting, gaining]);
  /** Whether the list of tellings that were left is open under the line. */
  const [telling, setTelling] = useState(false);
  const atStory = section === null;

  // Stay at the newest words unless the player has scrolled up to read.
  const scroller = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const [away, setAway] = useState(false);
  /** More than a screen above the newest words. */
  const [far, setFar] = useState(false);
  /** A line that was looked for on "Find in the story", and the words it was found by. The story opens at it. */
  const [sought, setSought] = useState<{ id: number; query: string } | null>(null);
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
  }, [state, live?.text, atStory, draft.text, toBottom]);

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
  const lastSection = useRef<StorySection>("who");
  const firstPage = useRef(true);
  useEffect(() => {
    if (section !== null && !atIndex) lastSection.current = section;
    if (section === null && soughtRef.current) {
      // The story has opened at a line that was looked for. Where that leaves the reader is read off the page.
      const el = scroller.current;
      const place = el ? placeOf(el.scrollHeight, el.scrollTop, el.clientHeight) : { away: true, far: true };
      stick.current = !place.away;
      setAway(place.away);
      setFar(place.far);
    } else if (section === null) {
      stick.current = true;
      setAway(false);
      setFar(false);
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

  // Once the story moves on, the line that was looked for is let go, and its mark with it.
  useEffect(() => {
    if (busy) setSought(null);
  }, [busy]);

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

  const draftRef = useRef(draft);
  draftRef.current = draft;

  const send = useCallback((): void => {
    const { text, note } = draftRef.current;
    stick.current = true;
    void act(() => api.send(worldId, storyId, text, note)).then((ok) => {
      if (ok) setDraft(EMPTY);
    });
  }, [act, worldId, storyId, setDraft]);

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
      undo: () => {
        void play.undo().then((restored) => {
          // Hand back what was written, unless something newer is already on the line.
          if (restored && (restored.text || restored.note) && !draftRef.current.text) {
            setDraft({ text: restored.text, note: restored.note || draftRef.current.note });
          }
        });
      },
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
    // `play.undo` and `act` keep their identity, so this object does too.
    [act, play.undo, worldId, storyId, setDraft],
  );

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

  // ---- the story ----------------------------------------------------------------

  if (section === null) {
    return (
      <RulebookContext.Provider value={book}>
      <div
        className="story"
        ref={scroller}
        data-reading={away ? "" : undefined}
        onScroll={(e) => {
          const el = e.currentTarget;
          const place = placeOf(el.scrollHeight, el.scrollTop, el.clientHeight);
          stick.current = !place.away;
          setAway(place.away);
          setFar(place.far);
        }}
      >
        <div className="story-top">
          <FullWord />
          <a className="story-else" href={href.storyElse(worldId, storyId)}>
            Everything else
          </a>
        </div>
        <main className="story-col">
          {/* For whoever has the page read out (Settings, Comfort): the story's name to arrive at, and a line that says when a reply starts and ends. */}
          {comfort.way && <h1 className="sr-only">{state.story.title}</h1>}
          {comfort.say !== "nothing" && <Said say={comfort.say} messages={state.messages} live={live} names={names} />}
          <ReadingScope worldId={worldId} storyId={storyId} busy={busy} messages={state.messages} names={names} asked={play.asked}>
            <Transcript worldId={worldId} state={state} live={live} busy={busy} editing={editing} setEditing={setEditing} actions={transcriptActions} show={show} />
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
                const rolled = await act(() => api.check(worldId, storyId, input));
                return rolled && goOn ? act(() => api.continueStory(worldId, storyId, "")) : rolled;
              }}
              onSkip={() => act(() => api.skipCheckAsk(worldId, storyId, book.ask!.id))}
            />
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
          <Composer
            ref={line}
            draft={draft}
            onDraft={setDraft}
            busy={busy}
            onSend={send}
            onStop={play.stop}
            onRoll={(label, sides, bonus) => {
              stick.current = true;
              return act(() => api.dice(worldId, storyId, label, sides, bonus));
            }}
            onIdeas={app.ideas ? async () => (await api.ideas(worldId, storyId)).ideas : undefined}
            playerName={playerName}
            rolls={
              book && (
                <>
                  <Button
                    look="quiet"
                    small
                    aria-pressed={checking}
                    onClick={() => {
                      setChecking(!checking);
                      setGaining(false);
                      setHurting(false);
                      setAttacking(false);
                      setFighting(false);
                      setCasting(false);
                      setResting(false);
                    }}
                    disabled={busy}
                  >
                    Check
                  </Button>
                  {book?.standing && (
                    <Button
                      look="quiet"
                      small
                      aria-pressed={attacking}
                      onClick={() => {
                        setAttacking(!attacking);
                        setGaining(false);
                        setChecking(false);
                        setHurting(false);
                        setFighting(false);
                        setCasting(false);
                        setResting(false);
                      }}
                      disabled={busy}
                    >
                      Attack
                    </Button>
                  )}
                  {book?.standing && (
                    <Button
                      look="quiet"
                      small
                      aria-pressed={casting}
                      onClick={() => {
                        setCasting(!casting);
                        setGaining(false);
                        setResting(false);
                        setChecking(false);
                        setAttacking(false);
                        setHurting(false);
                        setFighting(false);
                      }}
                      disabled={busy}
                    >
                      Cast
                    </Button>
                  )}
                  {book?.standing && (
                    <Button
                      look="quiet"
                      small
                      aria-pressed={hurting}
                      onClick={() => {
                        setHurting(!hurting);
                        setGaining(false);
                        setChecking(false);
                        setAttacking(false);
                        setFighting(false);
                        setCasting(false);
                        setResting(false);
                      }}
                      disabled={busy}
                    >
                      Hit Points
                    </Button>
                  )}
                  {book?.standing && (
                    <Button
                      look="quiet"
                      small
                      aria-pressed={fighting}
                      onClick={() => {
                        setFighting(!fighting);
                        setGaining(false);
                        setChecking(false);
                        setAttacking(false);
                        setHurting(false);
                        setCasting(false);
                        setResting(false);
                      }}
                      disabled={busy}
                    >
                      Fight
                    </Button>
                  )}
                  {book?.standing && (
                    <Button
                      look="quiet"
                      small
                      aria-pressed={resting}
                      onClick={() => {
                        setResting(!resting);
                        setGaining(false);
                        setChecking(false);
                        setAttacking(false);
                        setHurting(false);
                        setFighting(false);
                        setCasting(false);
                      }}
                      disabled={busy}
                    >
                      Rest
                    </Button>
                  )}
                  {book?.uses && (
                    <Button
                      look="quiet"
                      small
                      aria-pressed={using}
                      onClick={() => {
                        setUsing(!using);
                        setGaining(false);
                        setChecking(false);
                        setAttacking(false);
                        setHurting(false);
                        setFighting(false);
                        setCasting(false);
                        setResting(false);
                      }}
                      disabled={busy}
                      data-features-open
                    >
                      Features
                    </Button>
                  )}
                  {book?.experience && (
                    <Button
                      look="quiet"
                      small
                      aria-pressed={gaining}
                      onClick={() => {
                        setGaining(!gaining);
                        setChecking(false);
                        setAttacking(false);
                        setHurting(false);
                        setFighting(false);
                        setCasting(false);
                        setResting(false);
                      }}
                      data-experience-open
                    >
                      Experience
                    </Button>
                  )}
                </>
              )
            }
          >
            {canAct && lastNarrator && lastNarrator.variant?.status !== "failed" && (
              <>
                {state.canRewrite && (
                  <Button look="quiet" small onClick={transcriptActions.regenerate}>
                    Another version
                  </Button>
                )}
                <Button look="quiet" small onClick={() => setEditing(lastNarrator.id)}>
                  Edit
                </Button>
                <Button look="quiet" small onClick={transcriptActions.continueStory}>
                  Continue
                </Button>
              </>
            )}
            {canAct && state.canUndo && state.messages.length > 0 && (
              <Button look="quiet" small onClick={transcriptActions.undo}>
                Undo
              </Button>
            )}
            {canAct && state.canRedo && (
              <Button look="quiet" small onClick={putBack}>
                Put it back
              </Button>
            )}
            {canAct && state.tellings.length > 0 && (
              <Button look="quiet" small aria-pressed={telling} onClick={() => setTelling(!telling)}>
                Other tellings
              </Button>
            )}
          </Composer>
          {telling && canAct && state.tellings.length > 0 && (
            <TellingsList
              tellings={state.tellings}
              onClose={closeTellings}
              onGo={(id) => {
                stick.current = true;
                return act(() => api.goToTelling(worldId, storyId, id));
              }}
            />
          )}
          {book?.fight && <FightNow fight={book.fight} />}
          {book?.standing && fighting && !busy && (
            <FightForm
              book={book}
              onClose={() => setFighting(false)}
              onDo={(input) => {
                stick.current = true;
                return act(() => api.bookFight(worldId, storyId, input));
              }}
              onOpponents={(input) => {
                stick.current = true;
                return act(() => api.bookOpponents(worldId, storyId, input));
              }}
            />
          )}
          {book?.experience && gaining && (
            <ExperienceForm worldId={worldId} view={book.experience} onClose={() => setGaining(false)} onAdd={(input) => act(() => api.addExperience(worldId, storyId, input))} />
          )}
          {book?.uses && using && !busy && (
            <FeaturesForm
              book={book}
              onClose={() => setUsing(false)}
              onUse={(input) => {
                stick.current = true;
                return act(() => api.bookUse(worldId, storyId, input));
              }}
            />
          )}
          {book?.standing && resting && !busy && (
            <RestForm
              book={book}
              onClose={() => setResting(false)}
              onRest={(input) => {
                stick.current = true;
                return act(() => api.bookRest(worldId, storyId, input));
              }}
            />
          )}
          {book?.standing && casting && !busy && (
            <CastForm
              book={book}
              onClose={() => setCasting(false)}
              onCast={(input) => {
                stick.current = true;
                return act(() => api.bookCast(worldId, storyId, input));
              }}
            />
          )}
          {book?.standing && attacking && !busy && (
            <AttackForm
              book={book}
              onClose={() => setAttacking(false)}
              onAttack={(input) => {
                stick.current = true;
                return act(() => api.bookAttack(worldId, storyId, input));
              }}
            />
          )}
          {book?.standing && hurting && !busy && (
            <HitPointsForm
              book={book}
              onClose={() => setHurting(false)}
              onChange={(input) => {
                stick.current = true;
                return act(() => api.bookHp(worldId, storyId, input));
              }}
            />
          )}
          {book && checking && !busy && (
            <CheckForm
              state={state}
              book={book}
              onClose={() => setChecking(false)}
              onRoll={(input) => {
                stick.current = true;
                return act(() => api.check(worldId, storyId, input));
              }}
            />
          )}
        </main>
        {offersJump({ away, far }, busy) && (
          <Button
            small
            className="jump"
            onClick={() => {
              const el = scroller.current;
              stick.current = true;
              setSought(null);
              toBottom(el ? glides(below(el.scrollHeight, el.scrollTop, el.clientHeight), el.clientHeight, busy) : false);
            }}
          >
            Jump to the newest words
          </Button>
        )}
        <a className="hint" href={href.story(worldId, storyId, lastSection.current)}>
          {/* With "find my way by keyboard" on, Tab is not the key for this any more: the words alone are the way there. */}
          {!comfort.way && <span className="key">Tab</span>}
          <span>everything else</span>
        </a>
        {toasts}
        {newFaceForm}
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
  // In four groups: where the story stands, what has been kept from it, what
  // works behind it, and the ways out.
  const words: IndexWord[][] = [
    [
      word("who", "Who is here"),
      word("now", "The world now"),
      // Listed only when it is switched on, so that nobody who never asked for it meets it.
      ...(app.days ? [word("hour", "At this hour")] : []),
      word("changes", "Big changes", changeNote),
    ],
    [
      word("memory", "Memory"),
      word("quests", "Owed and promised", questNote),
      word("heard", "What you have heard"),
      // Listed only when it is switched on, so that nobody who never asked for it meets it.
      ...(app.word ? [word("word", "Word of you")] : []),
      word("find", "Find in the story"),
    ],
    [word("heads", "The two heads"), word("reply", "The last reply"), word("time", "Time and cost")],
    [
      word("settings", "Settings"),
      { to: href.guide(), word: "Guide" },
      { to: href.world(worldId), word: "Leave the story" },
    ],
  ];
  const shown = state.messages.find((m) => m.id === (selectedId ?? state.lastNarratorId)) ?? null;
  const shownIsLatest = shown?.id === state.lastNarratorId;

  return (
    <RulebookContext.Provider value={book}>
    <Frame name="Everything else" words={words} indexAt={href.storyElse(worldId, storyId)} atIndex={atIndex} back={href.story(worldId, storyId)} split={section === "settings"}>
      {section === "who" && (
        <main className="page" aria-labelledby="page-title">
          <div className="page-head">
            <h1 id="page-title">Who is here</h1>
          </div>
          <ScenePanel state={state} busy={busy} actions={sceneActions} />
        </main>
      )}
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
      {section === "heads" && (
        <main className="page" aria-labelledby="page-title">
          <div className="page-head">
            <h1 id="page-title">The two heads</h1>
            <p>Evil turns what is written against the people in it. Chaos brings in what nobody planned. Where either one changed the story, those words are in its colour.</p>
          </div>
          <HeadsPanel worldId={worldId} storyId={storyId} heads={state.heads} act={act} />
        </main>
      )}
      {section === "now" && <Now worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state} ${state.scene.id} ${state.scene.storyTime} ${state.scene.place}`} onShow={showFound} />}
      {section === "hour" && <Hour worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state} ${state.scene.id} ${state.scene.storyTime} ${state.scene.place} ${state.cast.length}`} />}
      {section === "changes" && <Changes worldId={worldId} storyId={storyId} onChanged={() => void play.reload()} />}
      {section === "word" && <WordOfYou worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state} ${state.scene.id} ${state.scene.storyTime} ${state.scene.place} ${state.cast.length}`} />}
      {section === "find" && <Find worldId={worldId} storyId={storyId} state={state} onShow={showFound} />}
      {section === "time" && <Time worldId={worldId} storyId={storyId} stamp={`${state.messages.length} ${state.notes.state}`} />}
      {section === "settings" && <Settings />}
      {toasts}
    </Frame>
    </RulebookContext.Provider>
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
