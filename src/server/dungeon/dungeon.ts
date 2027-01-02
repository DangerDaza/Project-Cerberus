// A story's party in a dungeon: going in, walking, opening and looking, and coming out again (docs/decisions.md Du1).
//
// What matters is a line of the story, and how the dungeon stands is read from those lines (src/shared/dungeon.ts), so
// Undo and "Put it back" need nothing of their own here. Two things are kept beside the story: where the party stands,
// and the lines it may say. Walking asks no AI. The one request made here writes those lines as the party goes in.

import { DUNGEONS, dungeonOf } from "../../shared/dungeon-crypt.ts";
import {
  FIGURES,
  groundNow,
  PARTY_MOST,
  reaches,
  roomAt,
  runOf,
  wayTo,
  type Dungeon,
  type DungeonDeed,
  type DungeonRun,
  type DungeonView,
  type Figure,
  type Moment,
  type Pressed,
  type Walks,
} from "../../shared/dungeon.ts";
import type { WordRange } from "../../shared/replylength.ts";
import { solidAt, type Square } from "../../shared/rulebook-map.ts";
import { makeConnector } from "../ai/connect.ts";
import { aiOptions } from "../ai/inforce.ts";
import { estimateCostUsd } from "../ai/pricing.ts";
import type { AppDb } from "../db/appdb.ts";
import { parseJson, type MessageRow, type WorldDb } from "../db/worlddb.ts";
import { UserError } from "../errors.ts";
import { logAs } from "../promptlog.ts";
import { conditionLines, countsAt, listConditions } from "../rules/conditions.ts";
import { fightNow } from "../rulebook/fight.ts";
import { storyReader } from "../rulebook/filling.ts";
import { getSetting, sheetOf } from "../rulebook/light.ts";
import { takesHold } from "../rulebook/proof.ts";
import { useOf } from "../used.ts";
import { buildBanterPrompt, readBanter, type BanterAsk, type BanterLine } from "./stock.ts";

const BANTER_MS = 120_000;
/** How many squares are walked in quiet before somebody says something for no reason. */
const QUIET_FOR = 22;

const atKey = (storyId: number): string => `dungeon.at.${storyId}`;
const stockKey = (storyId: number): string => `dungeon.lines.${storyId}`;

interface Kept {
  /** The line of the story the party went in with. What was kept for another visit counts for nothing. */
  entered: number;
}
interface KeptAt extends Kept, Square {
  /** Squares walked since somebody last said something. */
  quiet: number;
}
interface KeptStock extends Kept {
  lines: BanterLine[];
}

const deedOf = (m: MessageRow): DungeonDeed | null => (m.kind === "dungeon" ? parseJson<DungeonDeed>(m.data) : null);

/** The visit that is on in these lines of a story, and the line it began with. */
function visitOf(messages: readonly MessageRow[]): { run: DungeonRun; entered: number; d: Dungeon } | null {
  const deeds = messages.flatMap((m) => {
    const deed = deedOf(m);
    return deed ? [{ id: m.id, deed }] : [];
  });
  const run = runOf(deeds.map((x) => x.deed), dungeonOf);
  const d = run && dungeonOf(run.dungeon);
  return run && d ? { run, d, entered: deeds.findLast((x) => x.deed.do === "enter")!.id } : null;
}

/** Whether the story's party is down in a dungeon. */
export const inDungeon = (world: WorldDb, storyId: number): boolean => visitOf(world.listMessages(storyId)) !== null;

const keptOf = <T extends Kept>(world: WorldDb, key: string, entered: number): T | null => {
  const kept = parseJson<T>(world.getMeta(key) || null);
  return kept?.entered === entered ? kept : null;
};

/** Where the party stands. Where that can no longer be (a door's opening was taken back), it is at the stairs. */
function standsAt(world: WorldDb, storyId: number, v: NonNullable<ReturnType<typeof visitOf>>): { at: Square; quiet: number } {
  const kept = keptOf<KeptAt>(world, atKey(storyId), v.entered);
  const ground = groundNow(v.d, v.run);
  const ok = kept && !solidAt(ground, kept) && wayTo(ground, v.d.begins, kept) !== null;
  return ok ? { at: { x: kept.x, y: kept.y }, quiet: kept.quiet } : { at: v.d.begins, quiet: 0 };
}

// ---- who walks as what -------------------------------------------------------------------------------------------

const BY_CLASS: Record<string, Figure> = {
  barbarian: "fighter", bard: "rogue", cleric: "cleric", druid: "druid", fighter: "fighter", monk: "rogue",
  paladin: "paladin", ranger: "ranger", rogue: "rogue", sorcerer: "warlock", warlock: "warlock", wizard: "warlock",
};
/** What somebody is walked as when another of the party has their figure already. */
const INSTEAD: Record<Figure, Figure> = { fighter: "paladin", paladin: "fighter", rogue: "ranger", ranger: "rogue", cleric: "druid", druid: "cleric", warlock: "cleric", tiefling: "warlock" };

function walksOf(world: WorldDb, ids: readonly number[]): Walks[] {
  const taken = new Set<Figure>();
  return ids.flatMap((id) => {
    const p = world.getPerson(id);
    if (!p) return [];
    const cls = sheetOf(world, id).character?.cls.replace(/^class:/, "") ?? "";
    const words = `${p.summary} ${p.look}`.toLowerCase();
    const wanted = /\btiefling\b/.test(words) ? "tiefling" : (BY_CLASS[cls] ?? FIGURES.find((f) => words.includes(f)) ?? "fighter");
    const figure = !taken.has(wanted) ? wanted : !taken.has(INSTEAD[wanted]) ? INSTEAD[wanted] : (FIGURES.find((f) => f !== "tiefling" && !taken.has(f)) ?? wanted);
    taken.add(figure);
    return [{ personId: id, name: p.name, figure }];
  });
}

// ---- what the screen and the narrator are given ------------------------------------------------------------------

/** Null in a world that is not played the Full way: a dungeon is walked by the same rules its fights will be. */
export function dungeonView(world: WorldDb, storyId: number): DungeonView | null {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  if (!story || !scene || getSetting(world).mode !== "full") return null;
  const v = visitOf(world.listMessages(storyId));
  if (v) {
    return { ready: [], could: [], now: { ...v.run, at: standsAt(world, storyId, v).at, walks: [story.player_id, ...v.run.party].flatMap((personId, i) => {
      const p = world.getPerson(personId);
      return p ? [{ personId, name: p.name, figure: v.run.figures[i] ?? "fighter" }] : [];
    }) } };
  }
  const here = world.listCast(scene.id).filter((c) => c.present && c.personId !== story.player_id).map((c) => c.personId);
  return { ready: DUNGEONS.map(({ id, name, about }) => ({ id, name, about })), could: walksOf(world, [story.player_id, ...here]).slice(1), now: null };
}

/** The words of an answer on the map: what is read beside it, and in bubbles over people's heads. */
const MAP_WORDS: WordRange = { minWords: 30, maxWords: 90 };
/** As the map has it, and never more than is asked for anywhere else. */
export const wordsOnMap = (usual: WordRange): WordRange => ({ minWords: Math.min(MAP_WORDS.minWords, usual.minWords), maxWords: Math.min(MAP_WORDS.maxWords, usual.maxWords) });

/** Whether the reply that comes next answers something said on the map, and not on the story's own page. */
export function saidOnMap(history: readonly MessageRow[]): boolean {
  const last = history.findLast((m) => m.role !== "event");
  return last?.role === "player" && parseJson<{ map?: boolean }>(last.data)?.map === true && visitOf(history) !== null;
}

/** What the narrator is told for a reply while the party is down there. Empty when it is not. */
export function dungeonLines(world: WorldDb, storyId: number, history: readonly MessageRow[]): string {
  const v = visitOf(history);
  const own = world.getPerson(world.getStory(storyId)?.player_id ?? 0);
  if (!v || !own) return "";
  const { d, run } = v;
  const room = roomAt(d, standsAt(world, storyId, v).at);
  const name = (id: string): string => d.rooms.find((r) => r.id === id)?.name ?? "";
  const ways = d.ways
    .filter((w) => room && w.joins.includes(room.id))
    .map((w) => {
      const door = d.doors.find((x) => x.id === w.door);
      const to = w.joins.find((j) => j !== room!.id)!;
      const beyond = run.rooms.includes(to) ? `to ${name(to)}` : "to somewhere they have not been";
      return door && !run.open.includes(door.id) ? `${door.name}, which is shut` : `an open way ${beyond}`;
    });
  const things = d.things.filter((t) => room && roomAt(d, t)?.id === room.id).map((t) => `${t.name}${t.act ? (run.used.includes(t.id) ? " (looked at already)" : " (not looked at yet)") : ""}`);
  const party = run.party.map((id) => world.getPerson(id)?.name ?? "").filter(Boolean);
  return [
    `<dungeon>`,
    `${own.name} is in a dungeon the player walks through on a map: ${d.name}. ${party.length > 0 ? `With them: ${party.join(", ")}. Nobody else came along.` : "They went in alone."} This is where they are, whatever the scene's place says.`,
    room ? `They stand in ${room.name}. ${room.found}` : "They stand in a passage between two rooms.",
    things.length > 0 ? `In it: ${things.join(", ")}.` : "",
    ways.length > 0 ? `Ways out of it: ${ways.join("; ")}.` : "",
    run.has.length > 0 ? `Found so far and carried: ${run.has.join(", ")}.` : "",
    `The map decides where they go and what is there. Do not move anyone to another room, open a door, take or find anything, or make up a room, a creature or a trap. What has not been looked at yet, they do not know. Leave the next step to the player.`,
    saidOnMap(history) ? `The player reads this beside the map, so be brief: one or two people answer, in a sentence or two each, and whoever has nothing to add says nothing.` : "",
    `</dungeon>`,
  ]
    .filter(Boolean)
    .join("\n");
}

// ---- what the player does ----------------------------------------------------------------------------------------

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const squareOf = (raw: unknown): Square => {
  const s = (raw && typeof raw === "object" ? raw : {}) as { x?: unknown; y?: unknown };
  if (!Number.isInteger(s.x) || !Number.isInteger(s.y)) throw new UserError("Say which square.");
  return { x: s.x as number, y: s.y as number };
};

/** One thing the player does with a dungeon: `enter`, `move`, `use` a door or a thing, or `leave`. */
export function dungeonDo(app: AppDb, world: WorldDb, storyId: number, raw: Record<string, unknown>, opts: { writing: boolean; changed: () => void }): void {
  const story = world.getStory(storyId);
  const scene = world.currentScene(storyId);
  if (!story || !scene) throw new UserError("That story doesn't exist in this world.", 404);
  if (getSetting(world).mode !== "full") throw new UserError("A dungeon needs a world played by the full rules. That is set on the world's Rule book page.", 409);
  if (opts.writing) throw new UserError("The narrator is still writing. Wait for it to finish, or press Stop.", 409);
  if (fightNow(world, storyId)) throw new UserError("A fight is on. Finish it first.", 409);
  const write = (deed: DungeonDeed, text: string): MessageRow => world.addMessage({ storyId, sceneId: scene.id, turnId: null, role: "event", kind: "dungeon", text, data: deed });
  const v = visitOf(world.listMessages(storyId));

  if (raw.do === "enter") {
    if (v) throw new UserError("You are in a dungeon already.", 409);
    const d = typeof raw.dungeon === "string" ? dungeonOf(raw.dungeon) : undefined;
    if (!d) throw new UserError("That dungeon doesn't exist.", 404);
    const here = new Set(world.listCast(scene.id).filter((c) => c.present).map((c) => c.personId));
    const party = [...new Set(Array.isArray(raw.party) ? raw.party : [])].filter((id): id is number => typeof id === "number" && id !== story.player_id && here.has(id));
    if (party.length > PARTY_MOST) throw new UserError(`At most ${PARTY_MOST} can come along.`);
    // As the page that asked who comes along showed them.
    const shown = walksOf(world, [story.player_id, ...here].filter((id, i, all) => all.indexOf(id) === i));
    const figures = [story.player_id, ...party].map((id) => shown.find((w) => w.personId === id)!.figure);
    const names = party.map((id) => world.getPerson(id)!.name);
    const own = world.getPerson(story.player_id)!.name;
    const listed = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
    world.db.transaction(() => {
      const entered = write({ do: "enter", dungeon: d.id, party, figures }, `${own} goes down into ${d.name}${listed ? ` with ${listed}` : " alone"}.`).id;
      const room = roomAt(d, d.begins);
      if (room) write({ do: "room", id: room.id }, room.found);
      world.setMeta(atKey(storyId), JSON.stringify({ entered, ...d.begins, quiet: 0 } satisfies KeptAt));
      world.setMeta(stockKey(storyId), "");
    });
    askLines(app, world, storyId, opts.changed);
    return;
  }

  if (!v) throw new UserError("You are not in a dungeon.", 409);
  const { d, run, entered } = v;
  const own = world.getPerson(story.player_id)!.name;
  if (raw.do === "leave") {
    write({ do: "leave" }, `${own} comes back up out of ${d.name}.`);
    return;
  }

  const stands = standsAt(world, storyId, v);
  const ground = groundNow(d, run);
  const keep = (at: Square, quiet: number): void => world.setMeta(atKey(storyId), JSON.stringify({ entered, x: at.x, y: at.y, quiet } satisfies KeptAt));
  // A restart, or a request that failed, leaves a party without its lines. They are asked for once more.
  askLines(app, world, storyId, opts.changed);

  /** Somebody of the party says one of their lines for this moment, if there is one left that nobody has said. */
  const speak = (when: Moment): boolean => {
    const lines = keptOf<KeptStock>(world, stockKey(storyId), entered)?.lines ?? [];
    const last = lines[run.said.at(-1) ?? -1]?.personId;
    const fits = lines.map((l, i) => ({ ...l, i })).filter((l) => l.when === when && !run.said.includes(l.i) && run.party.includes(l.personId));
    // Not the same one twice in a row, where somebody else has something to say.
    const line = fits.find((l) => l.personId !== last) ?? fits[0];
    const who = line && world.getPerson(line.personId);
    if (!line || !who) return false;
    write({ do: "say", line: line.i, personId: who.id }, `${who.name}: "${line.line}"`);
    return true;
  };
  /** Whether the thing that happened last was not somebody saying something. */
  const quietBefore = world.listMessages(storyId).flatMap((m) => deedOf(m) ?? []).at(-1)?.do !== "say";

  if (raw.do === "move") {
    const to = squareOf(raw.to);
    const way = solidAt(ground, to) ? null : wayTo(ground, stands.at, to);
    if (way === null) throw new UserError("There is no way there.", 409);
    const found = [...new Set(way.map((s) => roomAt(d, s)).filter((r) => r !== undefined))].filter((r) => !run.rooms.includes(r.id));
    world.db.transaction(() => {
      for (const r of found) write({ do: "room", id: r.id }, r.found);
      const walked = stands.quiet + way.length;
      // A room is worth a word. So is a long walk in silence.
      const when: Moment | null = found.length > 0 ? found.at(-1)!.mood : run.said.length === 0 && run.rooms.length === 1 ? "start" : walked >= QUIET_FOR ? "quiet" : null;
      const said = when !== null && speak(when);
      keep(to, said ? 0 : walked);
    });
    return;
  }

  if (raw.do === "use") {
    const door = d.doors.find((x) => x.id === raw.id && !run.open.includes(x.id));
    const thing = d.things.find((t) => t.id === raw.id && t.act);
    const p: Pressed | null = door ? { kind: "door", door } : thing ? { kind: "thing", thing } : null;
    if (!p) throw new UserError("There is nothing to do with that.", 409);
    if (!reaches(p, stands.at)) throw new UserError("Go closer first.", 409);
    world.db.transaction(() => {
      let when: Moment | null = null;
      if (door) {
        if (door.needs && !run.has.includes(door.needs)) {
          // Nothing happened, so nothing is written but what somebody says of it. The screen shows that it is shut.
          if (quietBefore) speak("locked");
          return;
        }
        write({ do: "open", id: door.id }, door.tells);
        when = "dark";
      } else if (!run.used.includes(thing!.id)) {
        write({ do: "use", id: thing!.id }, `${capital(thing!.name)}. ${thing!.act!.tells}`);
        when = thing!.act!.mood;
      }
      if (when && quietBefore && speak(when)) keep(stands.at, 0);
    });
    return;
  }
  throw new UserError("That can't be done in a dungeon.");
}

// ---- the party's lines -------------------------------------------------------------------------------------------

/** The visits whose lines have been asked for since the app started, and how often. */
const asked = new Map<string, number>();
const waiting = new Set<string>();

/** Asks for the party's lines in the background. Without them the party is quiet, and nothing else changes. */
function askLines(app: AppDb, world: WorldDb, storyId: number, changed: () => void): void {
  const v = visitOf(world.listMessages(storyId));
  if (!v || v.run.party.length === 0 || keptOf(world, stockKey(storyId), v.entered)) return;
  const key = `${world.id}/${storyId}/${v.entered}`;
  const times = asked.get(key) ?? 0;
  if (waiting.has(key) || times > 1) return;
  asked.set(key, times + 1);
  waiting.add(key);
  void writeLines(app, world, storyId, v.d, v.run.party)
    .then((lines) => {
      if (lines.length === 0) return;
      world.setMeta(stockKey(storyId), JSON.stringify({ entered: v.entered, lines } satisfies KeptStock));
      changed();
    })
    // The world may have been closed meanwhile. A quiet party is the worst that comes of any of it.
    .catch(() => {})
    .finally(() => waiting.delete(key));
}

async function writeLines(app: AppDb, world: WorldDb, storyId: number, d: Dungeon, party: readonly number[]): Promise<BanterLine[]> {
  const { row, model, effort } = storyReader(app, "No AI is set up.");
  const q = banterAsk(world, storyId, d, party);
  const used = useOf({ world, storyId, as: "dungeons" });
  const result = await makeConnector(row)
    .stream({ prompt: buildBanterPrompt(q), model, effort, maxTokens: 6000, signal: AbortSignal.timeout(BANTER_MS), options: aiOptions("noteTaker"), ...logAs(world, storyId, "dungeons") }, () => {})
    .catch((err: unknown) => {
      used(false, model, null);
      throw err;
    });
  const cost = estimateCostUsd(result.model || model, result.usage);
  if (cost) app.addCost(cost);
  const lines = result.problem === "refusal" ? [] : readBanter(result.text, q.party);
  used(lines.length > 0, result.model || model, result.usage);
  return lines;
}

function banterAsk(world: WorldDb, storyId: number, d: Dungeon, ids: readonly number[]): BanterAsk {
  const own = world.getPerson(world.getStory(storyId)?.player_id ?? 0);
  const party = ids.flatMap((id) => {
    const p = world.getPerson(id);
    return p ? [{ personId: id, name: p.name, who: p.summary, voice: p.voice, samples: p.sampleLines, want: p.want, refuses: p.refuses }] : [];
  });
  const time = world.currentScene(storyId)?.storyTime ?? "";
  const holds = takesHold(world, storyId);
  // As the player is shown them: nothing sealed is among these.
  const inForce = listConditions(world.rules.open).filter((c) => ids.includes(c.personId) && countsAt(c, storyId, time) && holds(c));
  return {
    name: own?.name ?? "the player's character",
    party,
    conditions: conditionLines(party.map((p) => ({ id: p.personId, name: p.name })), inForce, own?.id ?? 0).shown,
    place: { name: d.name, about: d.about },
    lately: world
      .listMessages(storyId)
      .filter((m) => m.role !== "event" && m.text.trim())
      .slice(-3)
      .map((m) => m.text),
  };
}
