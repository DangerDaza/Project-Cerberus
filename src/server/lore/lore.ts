// What the narrator is told from the lorebooks, for one reply.
//
// This is where the books meet a story: which books are in use for it, what
// was just said, who is in the scene, what the story was told lately. The
// matching itself is in match.ts and decides nothing about wording; the
// wording the narrator reads is here.
//
// Lore and memory say different kinds of thing and must not quarrel:
//
//   - Lore is what was written about the world before a story began. It
//     says how things stand in general.
//   - Memory is what a story showed. It says what happened, and so what has
//     changed.
//
// So lore is handed over ahead of memory, and the narrator is told in so
// many words that where the story has moved on, the story is right. Lore
// never becomes a memory note, and a memory note never rewrites a book.
//
// Where an entry goes in the prompt (see LorePlace):
//
//   - with the world's description, if it is told every time to everyone
//     with nothing left to chance, so that part of the prompt stays the same
//     and is re-read at the cached price;
//   - with the things for this reply, ahead of memory, for everything found
//     by keyword or by meaning. The story so far is never rewritten to fit
//     an entry in, because that would have it paid for in full every time;
//   - last before the narrator writes, for the few things that must be
//     heard loudest.

import type { LoreEntry, LoreKind, LoreSince, LoreTouch, LoreTry, LoreTryInput, LoreTryLine, LoreView } from "../../shared/lore.ts";
import { formatStoryTime } from "../../shared/time.ts";
import { aboutTokens, entryName, isPattern } from "../../shared/lore.ts";
import type { Person } from "../../shared/types.ts";
import type { WorldDb } from "../db/worlddb.ts";
import type { Meaning } from "../memory/fingerprints.ts";
import { MEANING_STANDS_OUT, standingOut } from "../memory/meaning.ts";
import type { ActiveEntry } from "./loredb.ts";
import { loreOf } from "./loredb.ts";
import { fillMacros, readDecorators, varies } from "./macros.ts";
import type { Candidate, HeldWhy, ToldEntry } from "./match.ts";
import { canStayWithWorld, keyIn, matchLore, messagesNeeded } from "./match.ts";
import { LoreMeaning } from "./meaning.ts";
import { loreWords } from "./words.ts";

/** The moment a reply is written in, as far as the books care. */
export interface LoreMoment {
  storyId: number | null;
  playerId: number | null;
  /** How the story began, in the player's words. */
  opening: string;
  place: string;
  people: readonly Person[];
  presentIds: readonly number[];
  /** What was said before the reply, oldest first. Events are left out. */
  spoken: readonly { role: string; text: string }[];
  /** The player's private note for this reply. */
  note: string;
  kind: LoreKind;
  /** The turn the reply belongs to. What that turn was told before does not count as "lately". */
  turnId: number | null;
  /** The story's clock. A line that says what changed since is told once the clock has reached it. Empty when there is none. */
  storyTime?: string;
  world: { name: string; premise: string; style: string };
}

export interface LoreForReply {
  /** What goes where in the prompt. Empty where nothing is told there. */
  prompt: { world: string; reply: string; last: string };
  told: ToldEntry[];
  held: { id: number; bookId: number; why: HeldWhy }[];
  /** How many messages the story had. Timing counts from this. */
  count: number;
  tokens: number;
  budget: number;
  /** How many entries meaning alone brought in. */
  byMeaning: number;
}

const NOTHING: LoreForReply = { prompt: { world: "", reply: "", last: "" }, told: [], held: [], count: 0, tokens: 0, budget: 0, byMeaning: 0 };

function card(p: Person): string {
  return [p.name, p.summary, p.look, p.voice, p.want, p.refuses, p.notes].filter((s) => s.trim()).join("\n");
}

function listNames(names: string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Who knows an entry, as the narrator is told it. Nothing for what everybody knows. */
export function knowLine(e: Pick<LoreEntry, "known" | "knowerIds">, presentIds: readonly number[], nameOf: ReadonlyMap<number, string>): string {
  if (e.known === "all") return "";
  if (e.known === "none") return "(Nobody in the story knows this. It is for you alone: let it shape what happens, and let nobody say it.)";
  const here = presentIds.filter((id) => e.knowerIds.includes(id)).map((id) => nameOf.get(id) ?? "").filter(Boolean);
  if (here.length === 0) return "(Nobody here knows this.)";
  if (here.length >= presentIds.length) return "(Everyone here knows this. It is not common knowledge.)";
  return `(Here, only ${listNames(here)} ${here.length === 1 ? "knows" : "know"} this.)`;
}

/** What goes in front of the lines that say what a story has changed since the book was written. */
export const SINCE_HEAD = "Since that was written, the story has shown otherwise. These lines are newer, and are how things stand now:";

/** The lines under an entry, as the narrator is told them: the oldest first, each with its date where it has one. */
export function sinceBlock(lines: readonly Pick<LoreSince, "text" | "since">[]): string {
  if (lines.length === 0) return "";
  return [SINCE_HEAD, ...lines.map((l) => `- ${l.since.trim() ? `Since ${formatStoryTime(l.since)}: ` : ""}${l.text.trim()}`)].join("\n");
}

const WHY_TOLD: Record<ToldEntry["how"], (key: string | null) => string> = {
  always: () => "It is told with every reply.",
  key: (key) => `The keyword "${key ?? ""}" was said.`,
  meaning: () => "It means nearly what was said, though none of its keywords was.",
  other: (key) => `Another entry that is told says "${key ?? ""}".`,
  sticky: () => "It came up a little while ago and is still staying.",
  more: (key) => `The keyword "${key ?? ""}" was said further back, and too little else came up.`,
};

function whyHeld(why: HeldWhy, e: LoreEntry): string {
  switch (why) {
    case "chance":
      return `It came up, and its ${e.chance} in 100 chance fell the other way this time.`;
    case "group":
      return "It came up, and another entry of its group was kept in its place.";
    case "cooldown":
      return "It came up, and it is resting after the last time it was told.";
    case "delay":
      return `It came up, and the story is not yet ${e.delay} messages long.`;
    case "room":
      return "It came up, and there was no room left for it.";
    case "slow":
      return "One of its keywords is a pattern that took too long to run, so it was given up on and is not tried again until Cerberus is started again. A simpler pattern will not have this trouble.";
  }
}

export class Lore {
  readonly meaning: LoreMeaning;
  private readonly random: () => number;

  constructor(meaning: Meaning, random: () => number = Math.random) {
    this.meaning = new LoreMeaning(meaning);
    this.random = random;
  }

  /** A screen has opened a story of this world: have the entries' fingerprints ready. */
  warm(world: WorldDb): void {
    try {
      if (this.meaning.on() && loreOf(world).hasBooks()) void this.meaning.catchUp(world);
    } catch {
      // Getting ready must never stop anything.
    }
  }

  private candidates(
    active: readonly ActiveEntry[],
    m: LoreMoment,
    lastAt: ReadonlyMap<number, number>,
    nameOf: ReadonlyMap<number, string>,
    since: ReadonlyMap<number, readonly LoreSince[]>,
  ): Candidate[] {
    const user = m.playerId === null ? "" : (nameOf.get(m.playerId) ?? "");
    const others = m.presentIds.filter((id) => id !== m.playerId);
    return active.map(({ entry, book, forPeople, personOnly }, rank) => {
      // {{char}} is whoever the book belongs to. Failing that, the one other person in the scene.
      const owner = forPeople[0] ?? (others.length === 1 ? others[0] : undefined);
      const char = owner === undefined ? (book.origin === "card" ? book.name : "the character") : (nameOf.get(owner) ?? "the character");
      const names = { user: user || "the player's character", char };
      const { text: bare, force } = readDecorators(entry.content);
      const body = fillMacros(bare, names, this.random, `${m.storyId ?? 0}/${entry.id}`).trim();
      const know = body ? knowLine(entry, m.presentIds, nameOf) : "";
      const changed = body ? sinceBlock(since.get(entry.id) ?? []) : "";
      const text = [body, changed, know].filter(Boolean).join("\n");
      const noDice = (): number => 0;
      return {
        id: entry.id,
        bookId: entry.bookId,
        rank,
        fields: entry,
        keys: entry.keys.map((k) => fillMacros(k, names, noDice)),
        alsoKeys: entry.alsoKeys.map((k) => fillMacros(k, names, noDice)),
        text,
        tokens: aboutTokens(text),
        force,
        stable: canStayWithWorld(entry, { personOnly, varies: varies(entry.content), force }),
        lastAt: lastAt.get(entry.id) ?? null,
      };
    });
  }

  private run(world: WorldDb, m: LoreMoment, closeness: ReadonlyMap<number, number> | null): { result: LoreForReply; active: ActiveEntry[] } {
    const lore = loreOf(world);
    if (!lore.hasBooks()) return { result: NOTHING, active: [] };
    const active = lore.activeEntries(m.storyId, m.presentIds);
    const settings = lore.getSettings();
    const count = m.spoken.length;
    if (active.length === 0) return { result: { ...NOTHING, count, budget: settings.budget }, active };

    const nameOf = new Map(m.people.map((p) => [p.id, p.name]));
    const lastAt = m.storyId === null ? new Map<number, number>() : lore.lastFresh(m.storyId, m.turnId);
    const entries = this.candidates(active, m, lastAt, nameOf, lore.sinceInForce(m.storyTime ?? ""));

    // Entries that stand out as meaning nearly what was just said.
    let chosen = new Set<number>();
    if (closeness && settings.meaning !== "off" && settings.meaningLines > 0) {
      const eligible = new Map<number, number>();
      for (const { entry } of active) {
        if (entry.always || entry.onlyByOthers > 0) continue;
        if (settings.meaning === "marked" && !entry.byMeaning) continue;
        const c = closeness.get(entry.id);
        if (c !== undefined) eligible.set(entry.id, c);
      }
      chosen = new Set(standingOut(eligible, new Set(), { lines: settings.meaningLines, standsOut: MEANING_STANDS_OUT }));
    }

    const player = m.playerId === null ? undefined : m.people.find((p) => p.id === m.playerId);
    const playerName = player?.name ?? "";
    const needed = messagesNeeded(entries, settings, count);
    const messages = m.spoken
      .slice(count - needed)
      .reverse()
      .map((s) => (s.role === "player" && playerName ? `${playerName}: ${s.text}` : s.text));
    // The private note is part of what the player just said to the narrator.
    if (m.note.trim()) {
      if (messages.length > 0) messages[0] = `${messages[0]}\n${m.note.trim()}`;
      else messages.push(m.note.trim());
    }
    const present = m.presentIds.map((id) => m.people.find((p) => p.id === id)).filter((p) => p !== undefined);

    const matched = matchLore({
      entries,
      settings,
      messages,
      scene: [m.place, present.map((p) => p.name).join(", ")].filter((s) => s.trim()).join("\n"),
      player: player ? card(player) : "",
      cast: present.filter((p) => p.id !== m.playerId).map(card).join("\n\n"),
      world: [m.world.premise, m.world.style, m.opening].filter((s) => s.trim()).join("\n"),
      count,
      kind: m.kind,
      present: m.presentIds,
      meaning: chosen,
      random: this.random,
    });

    // The same words are said once, however many books hold them: a character's
    // file and a lorebook often carry copies of one another. The last of them
    // keeps its place, because later is heard louder. What is kept for last is
    // the exception: it is there to be heard again.
    const texts = (place: ToldEntry["place"]): string[] =>
      matched.told
        .filter((t) => t.place === place && t.text.trim())
        .map((t) => t.text.trim())
        .filter((text, i, all) => all.lastIndexOf(text) === i);
    const words = loreWords();
    const inWorld = texts("world");
    const inReply = texts("reply").filter((text) => !inWorld.includes(text));
    const atLast = texts("last");
    return {
      active,
      result: {
        prompt: {
          world: inWorld.length > 0 ? `${words.world}\n\n${inWorld.join("\n\n")}` : "",
          reply: inReply.length > 0 ? `<lore>\n${words.reply}\n\n${inReply.join("\n\n")}\n</lore>` : "",
          last: atLast.length > 0 ? `<lore>\n${words.last}\n\n${atLast.join("\n\n")}\n</lore>` : "",
        },
        told: matched.told,
        held: matched.held,
        count,
        tokens: matched.tokens,
        budget: settings.budget,
        byMeaning: matched.told.filter((t) => t.how === "meaning").length,
      },
    };
  }

  /**
   * What the books say for the reply about to be written. `recentText` is
   * what search by meaning was got ready for; if it was not ready in time,
   * keywords stand alone, as they would without it. Never throws: lore that
   * cannot be worked out is left out, and the reply is written without it.
   */
  forReply(world: WorldDb, m: LoreMoment, recentText: string): LoreForReply {
    try {
      const closeness = this.meaning.on() ? this.meaning.closeness(world, recentText) : null;
      return this.run(world, m, closeness).result;
    } catch (err) {
      console.error("The lorebooks could not be read for this reply:", err);
      return NOTHING;
    }
  }

  /** Write down what a reply was told, so that staying and resting can be counted from it. */
  record(world: WorldDb, storyId: number, turnId: number, lore: LoreForReply): void {
    try {
      if (lore.told.length === 0 && !loreOf(world).hasBooks()) return;
      loreOf(world).recordTold(
        storyId,
        turnId,
        lore.count,
        lore.told.map((t) => ({ entryId: t.id, how: t.how, tokens: t.tokens, fresh: t.fresh })),
      );
    } catch (err) {
      console.error("What the lorebooks told this reply could not be written down:", err);
    }
  }

  /** The moment a story is in now, with one more line said in it. For trying a line out. */
  private momentOf(world: WorldDb, storyId: number | null, text: string): LoreMoment {
    const people = world.listPeople();
    const input = world.getWorldInput();
    const story = storyId === null ? undefined : world.getStory(storyId);
    if (!story || story.sealed === 1) {
      return { storyId: null, playerId: null, opening: "", place: "", people, presentIds: [], spoken: [{ role: "player", text }], note: "", kind: "send", turnId: null, world: input };
    }
    const scene = world.listScenes(story.id).at(-1);
    const presentIds = scene
      ? world
          .listCast(scene.id)
          .filter((c) => c.present)
          .map((c) => c.personId)
      : [];
    const spoken = world
      .listMessages(story.id)
      .filter((msg) => msg.role !== "event")
      .map((msg) => ({ role: msg.role, text: msg.text }));
    return {
      storyId: story.id,
      playerId: story.player_id,
      opening: story.opening,
      place: scene?.place ?? "",
      people,
      presentIds,
      spoken: [...spoken, { role: "player", text }],
      note: "",
      kind: "send",
      turnId: null,
      storyTime: scene?.storyTime ?? "",
      world: input,
    };
  }

  /** Try a line against the books without playing anything. Nothing is written down. */
  async tryOut(world: WorldDb, input: LoreTryInput): Promise<LoreTry> {
    const text = input.text.trim();
    const m = this.momentOf(world, input.storyId, text);
    const closeness = this.meaning.on() && text ? await this.meaning.search(world, text) : null;
    const { result, active } = this.run(world, m, closeness);
    const byId = new Map(active.map((a) => [a.entry.id, a]));
    const line = (id: number, why: string, tokens: number): LoreTryLine | null => {
      const a = byId.get(id);
      return a ? { entryId: id, bookId: a.book.id, bookName: a.book.name, title: entryName(a.entry), why, tokens } : null;
    };
    return {
      told: result.told.map((t) => line(t.id, WHY_TOLD[t.how](t.key), t.tokens)).filter((l) => l !== null),
      held: result.held.flatMap((h) => {
        const a = byId.get(h.id);
        const l = a ? line(h.id, whyHeld(h.why, a.entry), a.entry.tokens) : null;
        return l ? [l] : [];
      }),
      tokens: result.tokens,
      budget: result.budget,
      meaning: closeness !== null,
    };
  }

  /**
   * Memory notes that speak of what an entry is about, so that a book and a
   * story that have come to disagree can be seen side by side. Found by the
   * entry's own keywords, in the words of the notes.
   */
  touches(world: WorldDb, entryId: number): LoreTouch[] {
    const entry = loreOf(world).requireEntry(entryId);
    const keys = entry.keys.filter((k) => !isPattern(k) && !k.includes("{{") && k.trim().length >= 3);
    if (keys.length === 0) return [];
    const out: LoreTouch[] = [];
    for (const f of world.memory.listFacts()) {
      if (f.removed || !f.live) continue;
      if (f.source && world.getStory(f.source.storyId)?.sealed === 1) continue;
      const raw = [f.text, ...f.about].join("\n");
      const hay = { raw, low: raw.toLowerCase() };
      if (!keys.some((k) => keyIn(k, hay, false, true))) continue;
      out.push({ factId: f.id, text: f.text, since: f.since, ended: f.ended !== null, storyTitle: f.source?.storyTitle ?? "" });
    }
    // The newest first: what changed last is what a book is most likely to be behind on.
    return out.reverse().slice(0, 12);
  }

  /** Everything the Lorebooks page needs to draw its first panel. */
  view(world: WorldDb): LoreView {
    const lore = loreOf(world);
    const stories = world.listStories();
    const newest = stories[0];
    const told = newest ? lore.toldLast(newest.id) : [];
    return {
      world: { id: world.id, name: world.getMeta("name") || world.id },
      books: lore.listBooks(),
      settings: lore.getSettings(),
      people: world.listPeople().map((p) => ({ id: p.id, name: p.name, role: p.role })),
      stories: stories.map((s) => ({ id: s.id, title: s.title })),
      gone: lore.gone(),
      meaningOn: this.meaning.on(),
      last: newest && told.length > 0 ? { storyId: newest.id, storyTitle: newest.title, told, tokens: told.reduce((sum, t) => sum + t.tokens, 0) } : null,
    };
  }
}
