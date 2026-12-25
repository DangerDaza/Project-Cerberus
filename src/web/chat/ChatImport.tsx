// A SillyTavern chat, brought in as a story: choose the file, see what it holds,
// say where the story stands, and bring it in. Under it, for stories that were
// brought in, the old lines that are not in memory yet, and the one button that
// has them read, after saying how many AI requests that is.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CHAT_LIMITS } from "../../shared/stchat.ts";
import type { ChatBrought, ChatLook, OldLines, OldLinesView } from "../../shared/stchat.ts";
import type { WorldDetail } from "../../shared/types.ts";
import { go, href, useSettingsHref } from "../App.tsx";
import { messageOf } from "../api.ts";
import { SceneFields } from "../screens/World.tsx";
import { Button, Field, Modal, Notice } from "../ui.tsx";
import { chatApi } from "./api.ts";

const count = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n.toLocaleString("en-GB")} ${many}`);

/** The line a chat stopped on is put where the story's page keeps what is being written (src/web/play/Play.tsx). */
function keepUnanswered(worldId: string, storyId: number, text: string): void {
  try {
    localStorage.setItem(`cerberus.draft.${worldId}.${storyId}`, JSON.stringify({ text, note: "" }));
  } catch {
    // Storage can be full or switched off. The line is still shown in what was said.
  }
}

export function ChatImport({ world, onChange }: { world: WorldDetail; onChange: (w: WorldDetail) => void }) {
  const chooser = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ file: File; look: ChatLook } | null>(null);
  const [old, setOld] = useState<OldLinesView | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setOld(await chatApi.oldLines(world.id));
    } catch {
      // The list of stories still stands without this.
    }
  }, [world.id]);

  // Asked afresh whenever the list of stories changes, so a deleted story's line goes with it.
  const stories = world.stories.map((s) => s.id).join(",");
  useEffect(() => {
    void refresh();
  }, [refresh, stories]);

  // While something is being read, how far it has come is asked for every second or two.
  const busy = old?.stories.some((s) => s.reading) ?? false;
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), 1500);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  async function choose(file: File | undefined): Promise<void> {
    if (!file) return;
    setReading(true);
    setError(null);
    try {
      if (file.size > CHAT_LIMITS.fileBytes) throw new Error("That file is too large to be a chat Cerberus can bring in.");
      setFound({ file, look: await chatApi.look(world.id, file) });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setReading(false);
      if (chooser.current) chooser.current.value = "";
    }
  }

  return (
    <div className="form" data-chat-import>
      <div className="row">
        <Button onClick={() => chooser.current?.click()} disabled={reading}>
          {reading ? "Reading the chat…" : "Bring in a SillyTavern chat"}
        </Button>
        <span className="fine">A chat's own file (.jsonl) becomes a story here, to carry on where it stopped.</span>
        <input ref={chooser} type="file" accept=".jsonl,.json,.txt,.png" hidden aria-label="A SillyTavern chat file" onChange={(e) => void choose(e.target.files?.[0])} />
      </div>
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {old && old.stories.length > 0 && <OldLinesList world={world} old={old} onOld={setOld} />}
      {found && (
        <BringIn
          world={world}
          file={found.file}
          look={found.look}
          onClose={() => setFound(null)}
          onBrought={(w) => {
            onChange(w);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

/** What the chat holds, the few things it cannot say for itself, and the button. */
function BringIn({ world, file, look: firstLook, onClose, onBrought }: { world: WorldDetail; file: File; look: ChatLook; onClose: () => void; onBrought: (w: WorldDetail) => void }) {
  const players = world.people.filter((p) => p.role === "player");
  const playable = players.length > 0 ? players : world.people;
  // Looked at again when the hidden lines are asked for, since they change every count.
  const [look, setLook] = useState(firstLook);
  // What was just ticked or unticked, until the file has been looked at that way.
  const [asked, setAsked] = useState<boolean | null>(null);
  const looking = asked !== null;
  const [title, setTitle] = useState(look.title);
  // 0 stands for someone new, named after the chat's own player.
  const [playerId, setPlayerId] = useState<number>(look.playerMatch ?? (look.playerName ? 0 : (playable[0]?.id ?? 0)));
  const [playerName, setPlayerName] = useState(look.playerName);
  const [scene, setScene] = useState({ place: "", storyTime: "", weather: "" });
  const [quotes, setQuotes] = useState(look.quotesAreTheirs);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ChatBrought | null>(null);

  const people = look.others.filter((o) => !o.teller);

  async function lookAgain(hidden: boolean): Promise<void> {
    setAsked(hidden);
    setError(null);
    try {
      setLook(await chatApi.look(world.id, file, hidden));
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setAsked(null);
    }
  }

  async function bring(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { brought, world: next } = await chatApi.bringIn(world.id, file, {
        title: title.trim() || look.title,
        playerId: playerId === 0 ? null : playerId,
        playerName: playerName.trim(),
        place: scene.place,
        storyTime: scene.storyTime,
        weather: scene.weather,
        quotesAreTheirs: people.length > 0 && quotes,
        withHidden: look.withHidden,
        perScene: CHAT_LIMITS.perScene.usual,
      });
      if (brought.unanswered) keepUnanswered(world.id, brought.storyId, brought.unanswered);
      onBrought(next);
      setDone(brought);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Modal
        title="The chat is a story now"
        onClose={onClose}
        footer={
          <>
            <Button onClick={onClose}>Stay here</Button>
            <Button look="primary" onClick={() => go(href.story(world.id, done.storyId))}>
              Open the story
            </Button>
          </>
        }
      >
        <div className="form" data-chat-brought role="status">
          <p>
            <b>{title.trim() || look.title}</b> holds {count(done.turns, "exchange", "exchanges")} in {count(done.scenes, "scene", "scenes")}. Undo takes them back one at a time, down to the first.
          </p>
          {done.withVersions > 0 && (
            <p>
              {count(done.withVersions, "reply came", "replies came")} with other versions, and every version is kept. Only the newest reply's versions can be switched between on the page for now.
            </p>
          )}
          {done.newPeople.length > 0 && (
            <p>
              New in this world, with a name and nothing else yet: {done.newPeople.join(", ")}. Give them a look and a voice on the <a href={href.world(world.id, "people")}>People</a> page.
            </p>
          )}
          {done.unanswered && <p>Your last line, which the chat never answered, is waiting in the story's message box, ready to send.</p>}
          <p className="fine">No AI was asked anything. Nothing in the old lines is in memory until you have them read, from the list of stories.</p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      wide
      title="Bring in a chat"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="chat-form" disabled={busy || looking || (playerId === 0 && !playerName.trim())}>
            {busy ? "Bringing it in…" : "Bring it in"}
          </Button>
        </>
      }
    >
      <form id="chat-form" className="form" onSubmit={(e) => void bring(e)}>
        <div data-chat-look>
          <p>
            This chat holds {count(look.replies, "reply", "replies")} and {count(look.mine, "line of yours", "lines of yours")}.
            {look.withVersions > 0 && ` ${count(look.withVersions, "reply has", "replies have")} other versions, and every version comes along.`}
            {look.hidden > 0 &&
              (look.withHidden
                ? ` ${count(look.hidden, "of them is", "of them are")} hidden from SillyTavern's AI, and ${look.hidden === 1 ? "comes" : "come"} in with the rest.`
                : ` ${count(look.hidden, "hidden line is", "hidden lines are")} left out, as SillyTavern leaves them out of what its AI is sent.`)}
            {look.own > 0 && ` ${count(look.own, "line of SillyTavern's own (a comment, a help text or a tool's) is", "lines of SillyTavern's own (comments, help texts or a tool's) are")} left out.`}
            {look.empty + look.broken > 0 && ` ${count(look.empty + look.broken, "line", "lines")} with no words, or that could not be read, ${look.empty + look.broken === 1 ? "is" : "are"} left out too.`}
          </p>
          {look.others.length > 0 && (
            <ul className="fine">
              {look.others.map((o) => (
                <li key={o.name}>
                  <b>{o.name}</b>, {count(o.lines, "reply", "replies")}.{" "}
                  {o.teller ? "Read as the narrator telling the story, not as a person." : o.personId !== null ? "Already someone in this world." : "New to this world: comes in with a name and nothing else."}
                </li>
              ))}
            </ul>
          )}
          {look.left.length > 0 && (
            <div data-chat-left>
              <p>What else the file holds, and what becomes of it:</p>
              <ul className="fine">
                {look.left.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          )}
          {look.hidden > 0 && (
            <label className="check">
              <input type="checkbox" checked={asked ?? look.withHidden} disabled={looking} onChange={(e) => void lookAgain(e.target.checked)} />
              <span>
                Bring in {look.hidden === 1 ? "the hidden line" : `the ${look.hidden.toLocaleString("en-GB")} hidden lines`} too
                <span className="field-hint" style={{ display: "block" }}>
                  People often hide the older part of a long chat to save room. If that is what these are, the story is missing its beginning without them.
                </span>
              </span>
            </label>
          )}
          {look.endsOnPlayer && <p className="fine">The chat stops on a line of yours that was never answered. It is left out of the story and put in the message box, ready to send.</p>}
        </div>

        <div className="form-two">
          <Field label="Title">
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={CHAT_LIMITS.title} autoFocus />
          </Field>
          <Field label="Who you play" hint="The narrator never speaks or acts for this person.">
            <select value={playerId} onChange={(e) => setPlayerId(Number(e.target.value))}>
              <option value={0}>Someone new{look.playerName ? `: ${look.playerName}` : ""}</option>
              {playable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {playerId === 0 && (
          <Field label="What they are called">
            <input type="text" value={playerName} onChange={(e) => setPlayerName(e.target.value)} maxLength={CHAT_LIMITS.name} />
          </Field>
        )}

        <p className="fine">A chat's file doesn't say where its story stands. Say it here, as far as you know it, and the narrator starts from there.</p>
        <SceneFields places={world.places} value={scene} onChange={setScene} />

        {people.length > 0 && (
          <label className="check">
            <input type="checkbox" checked={quotes} onChange={(e) => setQuotes(e.target.checked)} />
            <span>
              A paragraph that opens with a quotation mark is {people.length === 1 ? `${people[0]!.name} speaking` : "said by whoever the chat names over that reply"}
              <span className="field-hint" style={{ display: "block" }}>
                {people.length === 1 ? "Chats with one character are mostly written this way." : "In a group chat each reply is mostly written this way. One that never says whose it is will open with its writer's name."} Untick it if the replies tell a story with several people in it.
              </span>
            </span>
          </label>
        )}

        <p className="fine">
          A long chat is cut into scenes of {CHAT_LIMITS.perScene.usual} exchanges, so the narrator rereads the newest ones and is told the older ones in short. No AI is asked anything to bring a chat in.
        </p>
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}

/** Stories that were brought in and are not in memory yet: one line each, with the way to have them read. */
function OldLinesList({ world, old, onOld }: { world: WorldDetail; old: OldLinesView; onOld: (next: OldLinesView) => void }) {
  const settings = useSettingsHref();
  const [asking, setAsking] = useState<OldLines | null>(null);
  const [stopping, setStopping] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const titles = new Map(world.stories.map((s) => [s.id, s.title]));

  async function act(what: () => Promise<OldLinesView>): Promise<void> {
    setError(null);
    try {
      onOld(await what());
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <>
      {old.stories
        .filter((s) => titles.has(s.storyId))
        .map((s) => {
          const title = titles.get(s.storyId)!;
          const requests = s.replies + s.scenes;
          return (
            <Notice key={s.storyId} kind="info">
              <span data-old-lines={s.storyId}>
                {s.reading ? (
                  <>
                    Reading <b>{title}</b> into memory: {s.reading.done.toLocaleString("en-GB")} of {count(s.reading.of, "AI request", "AI requests")} done.{" "}
                    {stopping.includes(s.storyId) ? (
                      "Stopping once the request that is out has come back."
                    ) : (
                      <Button
                        small
                        onClick={() => {
                          setStopping([...stopping, s.storyId]);
                          void act(() => chatApi.stop(world.id, s.storyId));
                        }}
                      >
                        Stop
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    <b>{title}</b> was brought in from a chat. {count(s.replies, "reply", "replies")}
                    {s.scenes > 0 && ` and ${count(s.scenes, "finished scene", "finished scenes")}`} of it {requests === 1 ? "is" : "are"} not in memory yet, so nothing in {requests === 1 ? "it" : "them"} is remembered once the story has moved on.{" "}
                    {old.canTake ? (
                      <Button small onClick={() => setAsking(s)}>
                        Read them into memory
                      </Button>
                    ) : (
                      <>
                        Notes are switched off, or no AI is connected to take them. <a href={settings}>Settings</a> has both.
                      </>
                    )}
                  </>
                )}
              </span>
            </Notice>
          );
        })}
      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}
      {asking && (
        <Modal
          title={`Read ${titles.get(asking.storyId) ?? "the story"} into memory?`}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button onClick={() => setAsking(null)}>Not now</Button>
              <Button
                look="primary"
                onClick={() => {
                  const storyId = asking.storyId;
                  setAsking(null);
                  setStopping(stopping.filter((id) => id !== storyId));
                  void act(() => chatApi.read(world.id, storyId));
                }}
              >
                Read them: {count(asking.replies + asking.scenes, "AI request", "AI requests")}
              </Button>
            </>
          }
        >
          <div className="form" data-old-lines-ask>
            <p>
              This asks the AI that takes your notes <b>{count(asking.replies + asking.scenes, "time", "times")}</b>: once for each of {count(asking.replies, "reply", "replies")}
              {asking.scenes > 0 && `, and once for each of ${count(asking.scenes, "finished scene", "finished scenes")}, to write the short account the narrator is given in place of the whole scene`}.
            </p>
            <p>Each request costs what the notes for one reply cost you when you play. They go one at a time, oldest first, in the background, and you can play on meanwhile.</p>
            <p>You can stop it at any point. What was read by then stays read, and the rest waits here.</p>
          </div>
        </Modal>
      )}
    </>
  );
}
