// A SillyTavern chat, brought in as a story of a world.
//
// The chat is read by src/shared/stchat.ts. Here its lines become a story as
// Cerberus keeps one: an opening, then a turn for every exchange (what the
// player wrote and the reply to it), so that Undo takes back one exchange at a
// time; every version the chat kept of a reply, with the one that was showing
// still showing; and scenes, because the narrator rereads the last two scenes
// in full and a chat of a thousand replies is far more than it can be sent.
// A scene that was brought in stands under a stand-in account until it is read.
//
// No AI is asked anything here. Notes for the old lines are taken only when
// asked for (Notes.catchUp), after the screen has said how many requests that is.

import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { SceneEventData } from "../shared/events.ts";
import { CHAT_LIMITS, plainName, playerText, readChatFile, replyText, tellersIn } from "../shared/stchat.ts";
import type { ChatBrought, ChatChoices, ChatLook, ChatRead, OldLinesView } from "../shared/stchat.ts";
import { isPng } from "../shared/stcard.ts";
import { whatBytesAre } from "../shared/stkind.ts";
import type { PersonInput, SceneInput } from "../shared/types.ts";
import type { WorldDb } from "./db/worlddb.ts";
import { UserError } from "./errors.ts";
import type { Notes } from "./memory/notes.ts";
import { STAND_INS_WITH_LINES, standInAccount, unreadSteps } from "./memory/unread.ts";

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The mark a brought-in story carries in its world's file. */
const broughtKey = (storyId: number): string => `brought:${storyId}`;

function titleFrom(fileName: string, chat: ChatRead): string {
  const base = fileName
    .replace(/^.*[\\/]/, "")
    .replace(/\.[a-z0-9]{1,6}$/i, "")
    .replace(/[_\s]+/g, " ")
    .trim();
  return (base || (chat.characterName ? `With ${chat.characterName}` : "A chat brought in")).slice(0, CHAT_LIMITS.title);
}

/** Everyone but the player that the chat names on a line, most lines first. */
function othersOf(chat: ChatRead): { name: string; lines: number }[] {
  const count = new Map<string, { name: string; lines: number }>();
  for (const l of chat.lines) {
    if (l.mine || !l.name) continue;
    const key = l.name.toLowerCase();
    const seen = count.get(key);
    if (seen) seen.lines += 1;
    else count.set(key, { name: l.name, lines: 1 });
  }
  return [...count.values()].sort((a, b) => b.lines - a.lines);
}

/** What a chat holds, set against the people of a world. Nothing is changed. */
export function lookAtChat(world: WorldDb, chat: ChatRead, fileName: string): ChatLook {
  const people = world.listPeople();
  const match = (name: string): number | null => people.find((p) => same(p.name, name))?.id ?? null;
  const tellers = tellersIn(chat);
  const others = othersOf(chat).map((o) => ({ ...o, personId: match(o.name), teller: tellers.has(o.name.toLowerCase()) }));
  const unknown = others.filter((o) => !o.teller && o.personId === null && !same(o.name, chat.playerName)).length;
  const left = [...chat.left];
  if (unknown > CHAT_LIMITS.people) left.push(`${unknown} people in it are new to this world. The ${CHAT_LIMITS.people} with the most lines are added to it, and the rest stay names in the story.`);
  const replies = chat.lines.filter((l) => !l.mine);
  return {
    title: titleFrom(fileName, chat),
    playerName: chat.playerName,
    playerMatch: chat.playerName ? match(chat.playerName) : null,
    others,
    mine: chat.lines.length - replies.length,
    replies: replies.length,
    withVersions: replies.filter((l) => l.versions.length > 1).length,
    hidden: chat.hidden,
    withHidden: chat.withHidden,
    own: chat.own,
    empty: chat.empty,
    broken: chat.broken,
    left,
    endsOnPlayer: chat.lines.at(-1)?.mine === true,
    quotesAreTheirs: others.some((o) => !o.teller),
  };
}

interface Unit {
  /** What the player wrote. Empty for the opening and for a reply that followed another. */
  player: string;
  versions: string[];
  showing: number;
}

/** The chat as exchanges: what the player wrote, if anything, and the reply to it. */
function unitsOf(chat: ChatRead, by: { playerName: string; names: string[]; quotesAreTheirs: boolean }): { units: Unit[]; unanswered: string; empty: number } {
  const units: Unit[] = [];
  const tellers = tellersIn(chat);
  const writers = othersOf(chat).filter((o) => !tellers.has(o.name.toLowerCase())).length;
  let waiting: string[] = [];
  let empty = 0;
  for (const line of chat.lines) {
    if (line.mine) {
      const text = playerText(line.versions[0] ?? "", { playerName: by.playerName, name: chat.characterName });
      if (text) waiting.push(text);
      else empty += 1;
      continue;
    }
    const versions: string[] = [];
    let showing = -1;
    line.versions.forEach((raw, i) => {
      const text = replyText(raw, { name: line.name, playerName: by.playerName, names: by.names, quotesAreTheirs: by.quotesAreTheirs && !line.teller, sayWhose: by.quotesAreTheirs && writers > 1 && !line.teller });
      if (!text) return;
      if (i === line.showing) showing = versions.length;
      versions.push(text);
    });
    if (versions.length === 0) {
      empty += 1;
      continue;
    }
    // Two lines of the player's in a row are one thing said before the reply came.
    units.push({ player: waiting.join("\n\n"), versions, showing: showing < 0 ? versions.length - 1 : showing });
    waiting = [];
  }
  return { units, unanswered: waiting.join("\n\n"), empty };
}

/** The exchanges, cut into scenes of about `perScene`. A short tail goes with the scene before it. */
function inScenes<T>(units: T[], perScene: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < units.length; i += perScene) out.push(units.slice(i, i + perScene));
  if (out.length > 1 && out.at(-1)!.length * 3 < perScene) out.at(-2)!.push(...out.pop()!);
  return out;
}

const blankPerson = (name: string, role: "player" | "cast"): PersonInput => ({ name, role, summary: "", look: "", voice: "", sampleLines: "", want: "", refuses: "", notes: "", privateNotes: "" });

/** Bring a chat in as a new story. All of it, or none: one failure leaves the world as it was. */
export function bringChatIn(world: WorldDb, chat: ChatRead, choices: ChatChoices): ChatBrought {
  const title = choices.title.trim().slice(0, CHAT_LIMITS.title);
  if (!title) throw new UserError("Give the story a title.");
  const perScene = Math.min(CHAT_LIMITS.perScene.most, Math.max(CHAT_LIMITS.perScene.least, Math.round(choices.perScene) || CHAT_LIMITS.perScene.usual));
  const scene: SceneInput = { place: choices.place.trim().slice(0, 200), storyTime: choices.storyTime.trim().slice(0, 40), weather: choices.weather.trim().slice(0, 120) };

  return world.db.transaction(() => {
    const people = world.listPeople();
    let player = choices.playerId === null ? undefined : world.getPerson(choices.playerId);
    if (choices.playerId !== null && !player) throw new UserError("Choose who you play.");
    const newPeople: string[] = [];
    if (!player) {
      const name = plainName(choices.playerName) || plainName(chat.playerName);
      if (!name) throw new UserError("Say what the one you play is called.");
      player = people.find((p) => same(p.name, name)) ?? world.createPerson(blankPerson(name, "player"));
      if (!people.includes(player)) newPeople.push(player.name);
    }

    // Everyone the chat names on a line is someone of the world, unless the name is that of a teller.
    const castIds: number[] = [];
    const names = [player.name, chat.playerName];
    const tellers = tellersIn(chat);
    for (const other of othersOf(chat)) {
      names.push(other.name);
      if (tellers.has(other.name.toLowerCase()) || same(other.name, player.name)) continue;
      let person = world.listPeople().find((p) => same(p.name, other.name));
      if (!person) {
        if (newPeople.length >= CHAT_LIMITS.people) continue;
        person = world.createPerson(blankPerson(other.name, "cast"));
        newPeople.push(person.name);
      }
      if (!castIds.includes(person.id)) castIds.push(person.id);
    }

    const { units, unanswered, empty } = unitsOf(chat, { playerName: player.name, names, quotesAreTheirs: choices.quotesAreTheirs });
    if (units.length === 0) throw new UserError("That chat has no reply in it yet, so there is no story to bring in.");

    const story = world.createStory(title, player.id, "");
    const present = [player.id, ...castIds];
    let turns = 0;
    let previous: number | null = null;
    for (const part of inScenes(units, perScene)) {
      if (previous !== null) world.setSceneStatus(previous, "ended");
      const made = world.createScene(story.id, scene);
      for (const id of present) world.setCastMember(made.id, id, true, "");
      const data: SceneEventData = { sceneId: made.id, prevSceneId: previous, presentAtStart: present, start: { place: made.place, storyTime: made.storyTime, weather: made.weather } };
      let first = true;
      for (const unit of part) {
        // The story's first turn is its opening, which Undo leaves standing.
        const opening = previous === null && first;
        const turn = world.createTurn(story.id, made.id, opening ? "opening" : unit.player ? "send" : "continue", "");
        if (first) world.addMessage({ storyId: story.id, sceneId: made.id, turnId: opening ? turn.id : null, role: "event", kind: "scene", data });
        first = false;
        if (unit.player) world.addMessage({ storyId: story.id, sceneId: made.id, turnId: turn.id, role: "player", text: unit.player });
        const message = world.addMessage({ storyId: story.id, sceneId: made.id, turnId: turn.id, role: "narrator" });
        const ids = unit.versions.map((text) => world.addVariant({ messageId: message.id, text, status: "done" }).id);
        world.activateVariant(message.id, ids[unit.showing] ?? ids.at(-1)!);
        turns += 1;
      }
      previous = made.id;
    }
    // Every scene but the last is over. Each stands under a stand-in until it is read into memory.
    const scenes = world.listScenes(story.id);
    const ended = scenes.filter((s) => s.status === "ended");
    ended.forEach((s, i) => {
      // Only the newest few say where they began and ended: the narrator is told every one of these with every reply.
      const withLines = i >= ended.length - STAND_INS_WITH_LINES;
      const spoken = withLines ? world.db.all<{ text: string }>("SELECT text FROM messages WHERE scene_id = ? AND role != 'event' AND TRIM(text) != '' ORDER BY id", s.id) : [];
      world.memory.setSceneNote(s.id, standInAccount(spoken[0]?.text ?? "", spoken.at(-1)?.text ?? ""), { runId: null, edited: false });
    });
    world.setMeta(broughtKey(story.id), JSON.stringify({ from: "sillytavern", at: new Date().toISOString(), turns }));
    world.touchStory(story.id);
    return {
      storyId: story.id,
      turns,
      scenes: scenes.length,
      newPeople,
      withVersions: units.filter((u) => u.versions.length > 1).length,
      hidden: chat.withHidden ? 0 : chat.hidden,
      empty: chat.empty + empty,
      unanswered,
    };
  });
}

/** The brought-in stories of a world that still have old lines to read. */
export function oldLines(world: WorldDb, notes: Notes): OldLinesView {
  const stories = [];
  for (const s of world.listStories()) {
    if (!world.getMeta(broughtKey(s.id))) continue;
    const steps = unreadSteps(world, s.id);
    const reading = notes.catchingUp(world, s.id);
    if (steps.length === 0 && !reading) continue;
    stories.push({ storyId: s.id, replies: steps.filter((x) => "turnId" in x).length, scenes: steps.filter((x) => "sceneId" in x).length, reading });
  }
  return { canTake: notes.canTake(), stories };
}

// ---- the addresses ------------------------------------------------------------------------

export interface ChatRouteDeps {
  world: (c: Context) => WorldDb;
  id: (c: Context, name: string) => number;
  notes: Notes;
  /** The whole of a world, as its page is given it. */
  fullWorld: (world: WorldDb) => unknown;
}

const TOO_LARGE = "That file is too large to be a chat Cerberus can bring in.";

async function chatIn(c: Context, hidden: boolean): Promise<{ chat: ChatRead; fileName: string }> {
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length > CHAT_LIMITS.fileBytes) throw new UserError(TOO_LARGE, 413);
  const notText = whatBytesAre(bytes) ?? (isPng(bytes) ? "That file is a picture, not a chat. If it is a character's picture, it is brought in on the People page." : null);
  if (notText) throw new UserError(notText);
  const read = readChatFile(Buffer.from(bytes).toString("utf8"), { hidden });
  if (!read.ok) throw new UserError(read.why);
  return { chat: read.chat, fileName: (c.req.query("name") ?? "").slice(0, 200) };
}

function choicesFrom(raw: string | undefined): ChatChoices {
  let b: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) b = parsed as Record<string, unknown>;
  } catch {
    throw new UserError("The request was not understood.");
  }
  const text = (key: string): string => (typeof b[key] === "string" ? (b[key] as string) : "");
  return {
    title: text("title"),
    playerId: typeof b.playerId === "number" && Number.isInteger(b.playerId) ? b.playerId : null,
    playerName: text("playerName"),
    place: text("place"),
    storyTime: text("storyTime"),
    weather: text("weather"),
    quotesAreTheirs: b.quotesAreTheirs === true,
    withHidden: b.withHidden === true,
    perScene: typeof b.perScene === "number" ? b.perScene : CHAT_LIMITS.perScene.usual,
  };
}

export function chatRoutes(hono: Hono, deps: ChatRouteDeps): void {
  const at = "/api/worlds/:world/chats";
  // Counted as it arrives, so a file past the limit is refused before it is held whole.
  const limit = bodyLimit({ maxSize: CHAT_LIMITS.fileBytes, onError: (c) => c.json({ error: TOO_LARGE }, 413) });
  hono.use(at, limit);
  hono.use(`${at}/*`, limit);

  /** What a chat file holds. Nothing is brought in. */
  hono.post(`${at}/look`, async (c) => {
    const w = deps.world(c);
    const { chat, fileName } = await chatIn(c, c.req.query("hidden") === "1");
    return c.json(lookAtChat(w, chat, fileName));
  });

  /** The chat file again, with what was chosen: it becomes a story. */
  hono.post(at, async (c) => {
    const w = deps.world(c);
    const choices = choicesFrom(c.req.query("choices"));
    const { chat } = await chatIn(c, choices.withHidden === true);
    const brought = bringChatIn(w, chat, choices);
    return c.json({ brought, world: deps.fullWorld(w) });
  });

  hono.get(`${at}/old-lines`, (c) => c.json(oldLines(deps.world(c), deps.notes)));

  hono.post(`${at}/old-lines/:story/read`, (c) => {
    const w = deps.world(c);
    const storyId = deps.id(c, "story");
    if (!w.listStories().some((s) => s.id === storyId) || !w.getMeta(broughtKey(storyId))) throw new UserError("That story was not brought in from a chat.", 404);
    deps.notes.catchUp(w, storyId);
    return c.json(oldLines(w, deps.notes));
  });

  hono.post(`${at}/old-lines/:story/stop`, (c) => {
    const w = deps.world(c);
    deps.notes.stopCatchUp(w, deps.id(c, "story"));
    return c.json(oldLines(w, deps.notes));
  });
}
