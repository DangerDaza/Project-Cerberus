// Puts the narrator's prompt together, always in the same order:
//
//   1. the narrator's rules        (never change)
//   2. the world                   (changes when the world is edited)
//   3. the cast of this story, and (changes when someone new appears)
//      who else lives in the world
//   4. the story so far            (only ever grows)
//   5. for this reply only         (different every time)
//
// Anything that changes often comes after anything that changes rarely, so the
// unchanged start can be re-read by the AI at the cached price. The people who
// are not in the story yet stand after the cast for that reason: each time one
// of them walks in, both lists change, and nothing above them does. Part 5 holds
// what was recalled from memory for this moment, the phase each person is in,
// what some of them answer about one matter, what the people present must
// and cannot do for now together with the preset's rules for everyone, and the director's
// lines; later steps add to it (a note from the heads) without touching the
// order.
//
// A scene that has ended and has an account is sent as that account, not word
// for word. That is how a long story stays small enough to send. It is also how
// a person who has moved on to a new phase stops being outvoted by pages of
// their own earlier lines.

import { edited } from "../edited.ts";
import type { SceneEventData, CastEventData } from "../../shared/events.ts";
import { foldFights } from "../../shared/rulebook-fight.ts";
import { countsFromItsDay, formatStoryTime, isStoryDate, sameStoryDay } from "../../shared/time.ts";
import type { DiceRoll, Person, Place, Scene } from "../../shared/types.ts";
import { lengthLine, type WordRange } from "../../shared/replylength.ts";
import type { Prompt, PromptMessage, PromptPart } from "../ai/types.ts";
import { parseJson, type MessageRow } from "../db/worlddb.ts";
import { NARRATOR_RULES, WHO_SPEAKS } from "./rules.ts";

export interface PromptInput {
  world: { name: string; premise: string; style: string };
  /** The way of writing this world is set to, if any. */
  preset?: { name: string; text: string; /** Its rules for how people act and talk, read in one place with the conditions of those present. */ people?: readonly string[]; /** What it has the narrator read last, before this one reply. */ last?: string };
  people: Person[];
  places: Place[];
  /** Ids of everyone who has appeared in this story, in order of first appearance. */
  storyCastIds: number[];
  playerId: number;
  opening: string;
  /** The opening is in the story itself, word for word, so it is not told a second time. */
  openingTold?: boolean;
  scenes: Scene[];
  /** The story so far, oldest first, not including the reply being written. */
  history: MessageRow[];
  /** Who is in the scene right now. */
  presentIds: number[];
  /** What kind of reply this is. */
  action: "opening" | "send" | "continue";
  /** The player's private note for this reply, if any. */
  note: string;
  /** How long the reply should be. */
  length: WordRange;
  /** Finished scenes that are told in short, by scene id. Their messages are left out. */
  accounts?: ReadonlyMap<number, string>;
  /** A scene still going whose earlier part is told by its notes: the last message that is left out, and the notes (narrator/buffer.ts). */
  earlier?: ReadonlyMap<number, { through: number; text: string }>;
  /**
   * The people whose whole card goes with this reply (narrator/focus.ts). The
   * others of the story are a line each. Left out when there are few enough
   * for every card to be sent, which then stand in the part that is re-read
   * at the cached price.
   */
  focus?: readonly number[];
  /** What was recalled from memory for this reply. */
  memory?: MemoryLine[];
  /**
   * For a scene told in short: how many of its last spoken messages are still
   * sent word for word after the account, so the story flows into the next scene.
   */
  tails?: ReadonlyMap<number, number>;
  /** The phase each person present is in. Never an earlier or a later one. */
  now?: { text: string; shown: string };
  /** What some of the people present answer about one matter. Never what is really so. */
  says?: { text: string; shown: string };
  /** What can be found in this place, and what cannot be settled in it. */
  here?: { text: string; shown: string };
  /** Talk that someone present has heard and the player's character has not. Never whether it is so. */
  heard?: { text: string; shown: string };
  /** What the people here could know of the player's character from before this scene. Empty or left out when that is off, which then adds nothing. Nothing sealed. */
  word?: string;
  /** How the people here are tied, what they have on them, and who has a death to answer. Nothing sealed. */
  links?: string;
  /** How each of those in focus is with the player's character and with each other, as instructions. Nothing sealed, and never a number. */
  between?: string;
  /** What the people here lived through in other stories and remember. Nothing sealed. */
  brings?: string;
  /** What the player's character has judged about someone present, from a roll the app made. */
  insight?: { text: string; shown: string };
  /** What the people present must and cannot do for now, already decided by the app. */
  conditions?: { text: string; shown: string };
  /** Where the rules are read. Left out: "beside". The other two are only ever asked for by a comparison (npm run rules-test). */
  rulesAt?: RulesAt;
  /** In a world played by the rule book the Full way: who here is hurt, down or dead. */
  hurt?: string;
  /** In a world played by the rule book: what the people here have with them. */
  carried?: string;
  /** While a fight is on in such a world: the round, the order and whose turn it is. */
  fight?: string;
  /** While the party is in a dungeon that is walked on a map: where it stands, and what the map settles. */
  dungeon?: string;
  /** In such a world: who is concentrating on a spell, and what a spell just cast does, in the rule book's words. */
  spells?: string;
  /** One thing a head has chosen to happen in this reply, with the true thing it rests on. */
  happens?: string;
  /** What the story is trying to find out and what was made up in it before, when the truth file is on. Nothing sealed. */
  truth?: string;
  /** What has changed in the world outside this story and has reached this scene. */
  news?: { text: string; shown: string };
  /**
   * What the world's lorebooks say for this reply, already chosen and worded
   * (lore/lore.ts): what stays with the world's description, what is for
   * this reply only, and what is to be heard last.
   */
  lore?: { world: string; reply: string; last: string };
  /** What the tracker holds about the people here: what each is doing and how they look. Nothing sealed. */
  standing?: string;
  /** Where the people of this world would usually be at this hour, from the days written for them. Empty or left out when that is off, which then adds nothing. Nothing sealed. */
  hour?: string;
  /** Each person's own way of showing a moment, dealt for this reply. Empty or left out when fresh material is off, which then adds nothing. */
  fresh?: string;
  /** The last word on rolls before this reply, in a world played by the rule book whose narrator may ask for them. Empty or left out otherwise. */
  rolls?: string;
  /** How a world played by the rule book has its rolls made. Empty or left out in every other world, which then adds nothing. */
  rulebook?: string;
  /**
   * In such a world: what the people of this story are by their sheets, a
   * line each for those who have a class (class, level, weapons, spells).
   * Empty or left out when nobody has one, which then adds nothing.
   */
  sheets?: string;
}

/**
 * Where the narrator reads its rules.
 *
 *   beside  a preset's rules for people stand with the conditions of those present, near the end
 *   start   a preset's rules for people stand with its notes on style, near the start
 *   end     the whole story comes first, and every rule after it: the narrator's own, the notes on
 *           style, the rules for people and the conditions. None of it is re-read at the cached price
 */
export type RulesAt = "beside" | "start" | "end";

/** One line from memory, as the narrator is told it. */
export interface MemoryLine {
  text: string;
  /** Story time it became true. May be empty, or words. */
  since: string;
  /** Names of the people present who know it. */
  knownBy: string[];
  /** How many people are present, so "everyone here" can be said. */
  presentCount: number;
  /** Set when it comes from another story in the same world. */
  fromStory: string;
  /**
   * True when that other story is sealed: nobody may read it yet. The narrator
   * is still told the line, without the story's name, and no screen is shown it.
   */
  hidden?: boolean;
  /** The name of the person whose word it rests on, if the story only showed them saying it. */
  saidBy?: string;
  /** Story time of the scene the note was written in. Empty when it was written by hand or the scene has no date. */
  writtenOn?: string;
  /**
   * For a debt, a promise or a goal that the story has since shown over, while
   * nobody has ruled on it yet: the line of the story that showed it.
   */
  shownSince?: string;
  /**
   * For a debt, a promise or a goal that was asked about and answered no: the
   * line of the story that raised the question. It reads as an ending and was
   * ruled not to be one.
   */
  ruledOpen?: string;
}

/** Parts that are written for one reply and never saved into the story. */
export const FOR_THIS_REPLY = [
  "Continue",
  "Who matters now",
  "From the lorebooks",
  "From memory",
  "Right now",
  "As things stand",
  "At this hour",
  "What they say",
  "What is here",
  "What is going round",
  "What has changed",
  "Word of you",
  "How they are tied",
  "How they get on",
  "What they bring with them",
  "Insight",
  // The next two are read here only when a comparison puts every rule after the story (RulesAt).
  "The narrator's rules",
  "Notes on style",
  "Tags and conditions",
  "How they stand",
  "What they carry",
  "Fresh material",
  "The dungeon",
  "The fight",
  "Spells",
  "Lore to keep in mind",
  "The truth file",
  "What happens",
  "For this reply only",
];

function line(label: string, value: string): string {
  const v = value.trim();
  return v ? `${label}: ${v}\n` : "";
}

function personCard(p: Person, isPlayer: boolean): string {
  let out = isPlayer
    ? `## ${p.name} (the player's character; never write for them)\n`
    : `## ${p.name}\n`;
  out += line("Who", p.summary);
  out += line("Look", p.look);
  if (!isPlayer) {
    out += line("Voice", p.voice);
    if (p.sampleLines.trim()) {
      out += `Sample lines, for the sound of their voice only. Do not reuse them word for word:\n${p.sampleLines.trim()}\n`;
    }
    out += line("Wants", p.want);
    out += line("Will not", p.refuses);
  }
  out += line("Notes", p.notes);
  return out.trimEnd();
}

/** The notes on how to write: a preset's, then the world's own, which win. Empty when there are none. */
function stylePart(input: PromptInput): string {
  const people = input.rulesAt === "start" ? (input.preset?.people ?? []) : [];
  const preset = [input.preset?.text.trim() ?? "", ...people].filter(Boolean).join("\n");
  const style = input.world.style.trim();
  let out = "";
  // Named so the narrator's rules, which speak of "the notes on this world's style", point here.
  if (preset) out += `\n# Notes on this world's style\n${preset}\n`;
  if (style) out += preset ? `\nFor this world in particular, which wins where the two differ: ${style}\n` : `\nHow to write this world: ${style}\n`;
  return out;
}

function worldPart(input: PromptInput): string {
  let out = `# The world: ${input.world.name}\n\n${input.world.premise.trim()}\n`;
  if (input.rulesAt !== "end") out += stylePart(input);
  if (input.places.length > 0) {
    out += "\n# Places\n";
    for (const p of input.places) out += `- ${p.name}${p.description.trim() ? `: ${p.description.trim()}` : ""}\n`;
  }
  return out.trimEnd();
}

/** Everyone in the world who is not in this story yet. Empty when there is nobody left. */
function othersPart(input: PromptInput): string {
  const cast = new Set(input.storyCastIds);
  const others = input.people.filter((p) => !cast.has(p.id));
  if (others.length === 0) return "";
  let out = "# Other people in this world\nThey are not in this story yet. If the story needs someone, use one of them before inventing a stranger.\n";
  for (const p of others) out += `- ${p.name}${p.summary.trim() ? `: ${p.summary.trim()}` : ""}\n`;
  return out.trimEnd();
}

/** Someone in one line: who they are, what they want, and what they never do. */
function inALine(p: Person): string {
  const stop = (v: string): string => (/[.!?\u2026"\u201d]$/.test(v) ? v : `${v}.`);
  const bits = [p.summary.trim() && stop(p.summary.trim()), p.want.trim() && `Wants: ${stop(p.want.trim())}`, p.refuses.trim() && `Will not: ${stop(p.refuses.trim())}`].filter(Boolean);
  return `- ${p.name}${bits.length > 0 ? `: ${bits.join(" ")}` : ""}`.replace(/\s*\n\s*/g, " ");
}

/** The whole cards of those a reply is about. */
function focusPart(input: PromptInput): string {
  const cards = (input.focus ?? []).flatMap((id) => input.people.find((p) => p.id === id) ?? []).map((p) => personCard(p, false));
  return cards.length === 0 ? "" : `<focus>\nThe people this moment is about, in full. Anyone else who is here is in the cast, and is still here.\n\n${cards.join("\n\n")}\n</focus>`;
}

function castPart(input: PromptInput): string {
  const byId = new Map(input.people.map((p) => [p.id, p]));
  const cards: string[] = [];
  const player = byId.get(input.playerId);
  if (player) cards.push(personCard(player, true));
  if (input.focus) {
    const rest = input.storyCastIds.filter((id) => id !== input.playerId).flatMap((id) => byId.get(id) ?? []);
    cards.push(`## Everyone else in this story\nA line each. The cards of those this moment is about come with each reply.\n${rest.map(inALine).join("\n")}`);
    return `# The cast of this story\n\n${cards.join("\n\n")}`;
  }
  for (const id of input.storyCastIds) {
    const p = byId.get(id);
    if (p && id !== input.playerId) cards.push(personCard(p, false));
  }
  return `# The cast of this story\n\n${cards.join("\n\n")}`;
}

function names(ids: number[], input: PromptInput): string {
  const byId = new Map(input.people.map((p) => [p.id, p]));
  const list = ids
    .map((id) => {
      const p = byId.get(id);
      if (!p) return "";
      return id === input.playerId ? `${p.name} (the player)` : p.name;
    })
    .filter(Boolean);
  return list.length > 0 ? list.join(", ") : "nobody";
}

function whereAndWhen(s: { place: string; storyTime: string; weather: string }): string[] {
  const bits: string[] = [];
  if (s.place.trim()) bits.push(`Place: ${s.place.trim()}.`);
  if (s.storyTime.trim()) bits.push(`Time: ${formatStoryTime(s.storyTime)}.`);
  if (s.weather.trim()) bits.push(`Weather: ${s.weather.trim()}.`);
  return bits;
}

function sceneLine(scene: Scene, data: SceneEventData | null, input: PromptInput): string {
  // How the scene began, not how it stands now: this line is part of the saved
  // story and must read the same every time it is sent.
  const bits = whereAndWhen(data?.start ?? scene);
  if (data) bits.push(`Present: ${names(data.presentAtStart, input)}.`);
  return `<scene number="${scene.seq}">${bits.join(" ")}</scene>`;
}

/** If the player has moved the clock or the place since the scene began, where things stand now. */
function sceneNow(input: PromptInput): string {
  const scene = input.scenes.at(-1);
  if (!scene) return "";
  let start: SceneEventData["start"];
  for (const m of input.history) {
    if (m.kind !== "scene") continue;
    const data = parseJson<SceneEventData>(m.data);
    if (data?.sceneId === scene.id) start = data.start;
  }
  if (!start) return "";
  const same = start.place === scene.place && start.storyTime === scene.storyTime && start.weather === scene.weather;
  if (same) return "";
  const bits = whereAndWhen(scene);
  return bits.length > 0 ? `The scene has moved on since it began. Now: ${bits.join(" ")}` : "";
}

export function diceLine(d: DiceRoll): string {
  const bonus = d.bonus === 0 ? "" : d.bonus > 0 ? `, plus ${d.bonus}` : `, minus ${Math.abs(d.bonus)}`;
  const label = d.label.trim() ? `${d.label.trim()}: ` : "";
  return `${label}d${d.sides} rolled ${d.rolled}${bonus}, total ${d.total}`;
}

/** What one saved message looks like to the narrator, or null if it is not sent. */
function renderMessage(m: MessageRow, input: PromptInput): { role: "user" | "assistant"; part: PromptPart }[] {
  if (m.role === "narrator") {
    return m.text.trim() ? [{ role: "assistant", part: { label: "Narrator", text: m.text.trim() } }] : [];
  }
  if (m.role === "player") {
    return m.text.trim() ? [{ role: "user", part: { label: "Player", text: m.text.trim() } }] : [];
  }
  if (m.kind === "scene") {
    const data = parseJson<SceneEventData>(m.data);
    const scene = input.scenes.find((s) => s.id === (data?.sceneId ?? m.scene_id));
    if (!scene) return [];
    const out: { role: "user" | "assistant"; part: PromptPart }[] = [
      { role: "user", part: { label: `Scene ${scene.seq}`, text: sceneLine(scene, data, input) } },
    ];
    if (scene.seq === 1) {
      const opening = input.openingTold ? "The first reply is how it opens." : input.opening.trim() || "An ordinary moment in this place.";
      out.push({
        role: "user",
        part: { label: "Opening", text: `<opening>Begin the story here. ${opening}</opening>` },
      });
    }
    return out;
  }
  if (m.kind === "cast") {
    const data = parseJson<CastEventData>(m.data);
    // People the narrator brought in itself are already in its own words.
    if (!data || data.auto) return [];
    return [{ role: "user", part: { label: "Event", text: `<event>${m.text.trim()}</event>` } }];
  }
  if (m.kind === "dungeon") return [{ role: "user", part: { label: "In the dungeon", text: `<event>${m.text.trim()}</event>` } }];
  if (m.kind === "dice") {
    const fight = parseJson<DiceRoll>(m.data)?.fight;
    // A fight that was played out is told in short, and every line it stands for is left out (buildPrompt).
    if (fight?.type === "end" && fight.summary) return [{ role: "user", part: { label: "A fight, in short", text: `<fought>${m.text.trim()}</fought>` } }];
    return [{ role: "user", part: { label: "Dice", text: `<dice>${m.text.trim()}</dice>` } }];
  }
  return [];
}

/** An earlier scene, told by its account. */
function accountPart(scene: Scene, data: SceneEventData | null, account: string, input: PromptInput): PromptPart {
  const bits = whereAndWhen(data?.start ?? scene);
  if (data) bits.push(`Present: ${names(data.presentAtStart, input)}.`);
  return {
    label: `Scene ${scene.seq}, in short`,
    text: `<scene number="${scene.seq}" told="in short">${bits.join(" ")}\n${account.trim()}\n</scene>`,
  };
}

function memoryPart(input: PromptInput): PromptPart | null {
  const lines = input.memory ?? [];
  if (lines.length === 0) return null;
  const today = input.scenes.at(-1)?.storyTime ?? "";
  const render = (m: MemoryLine): string => {
    const bits: string[] = [];
    // "Next week" in a note written eight days ago is not next week any more. Such a
    // note is handed over with the day its words count from.
    const writtenOn = m.writtenOn?.trim() ?? "";
    if (isStoryDate(writtenOn) && !sameStoryDay(writtenOn, today) && countsFromItsDay(`${m.text} ${m.since}`)) {
      bits.push(`Written on ${formatStoryTime(writtenOn.slice(0, 10))}: its words that count from a day, such as "tomorrow" or "last week", count from that day.`);
    }
    if (m.since.trim()) bits.push(`Since ${formatStoryTime(m.since)}.`);
    if (m.hidden) bits.push("From another story in this world.");
    else if (m.fromStory.trim()) bits.push(`From another story in this world, "${m.fromStory.trim()}".`);
    if (m.saidBy?.trim()) bits.push(`${m.saidBy.trim()}'s word, not something the story has shown.`);
    if (m.knownBy.length === 0) bits.push("Nobody here knows this.");
    else if (m.knownBy.length >= m.presentCount) bits.push("Everyone here knows this.");
    else bits.push(`Here, only ${m.knownBy.join(" and ")} ${m.knownBy.length === 1 ? "knows" : "know"} this.`);
    if (m.shownSince?.trim()) bits.push(`Since then the story has shown: "${m.shownSince.trim().replace(/"/g, "'")}" Go by that.`);
    if (m.ruledOpen?.trim()) bits.push(`The story later had: "${m.ruledOpen.trim().replace(/"/g, "'")}" The player has ruled that this did not finish it. It still stands as written here.`);
    return `- ${m.text.trim()} (${bits.join(" ")})`;
  };
  const block = (ls: MemoryLine[]): string => (ls.length === 0 ? "" : `<memory>\n${ls.map(render).join("\n")}\n</memory>`);
  const part: PromptPart = { label: "From memory", text: block(lines) };
  // A line from a story nobody may read yet is sent and never shown.
  if (lines.some((m) => m.hidden)) part.shown = block(lines.filter((m) => !m.hidden));
  return part;
}

/**
 * How the people here act: what each of them must and cannot do for now, and
 * under it the preset's rules for everyone. They are read in one place, near
 * the end, so a general rule and the condition that overrules it never stand
 * a whole story apart. A person's own lines come first and are said to win,
 * because of two rules in one message that pull apart, an AI that is not told
 * which counts tends to keep to the one it read first.
 */
function peoplePart(input: PromptInput): PromptPart | null {
  const rules = input.rulesAt === "start" ? [] : (input.preset?.people ?? []);
  const own = input.conditions;
  if (rules.length === 0) {
    if (!own?.text) return null;
    return { label: "Tags and conditions", text: own.text, ...(own.shown !== own.text ? { shown: own.shown } : {}) };
  }
  // Made once for what is sent and once for what may be seen, each from its own
  // conditions, so that the heading cannot give away that something was left out.
  const render = (conditions: string): string => {
    const wins = [conditions ? "a line above about one person" : "", input.world.style.trim() ? "this world's own line on how to write it" : ""].filter(Boolean);
    const head = `Everyone here but the player's character${wins.length > 0 ? `. Where ${wins.join(" or ")} says otherwise, that wins` : ""}:`;
    const everyone = [head, ...rules.map((r) => `- ${r}`)].join("\n");
    const inner = conditions.replace(/^<conditions>\n/, "").replace(/\n<\/conditions>$/, "");
    return `<conditions>\n${inner ? `${inner}\n\n` : ""}${everyone}\n</conditions>`;
  };
  const text = render(own?.text ?? "");
  const shown = render(own?.shown ?? "");
  return { label: "Tags and conditions", text, ...(shown !== text ? { shown } : {}) };
}

function directorPart(input: PromptInput): PromptPart {
  const lines = [`Present now: ${names(input.presentIds, input)}.`];
  const now = sceneNow(input);
  if (now) lines.push(now);
  lines.push(lengthLine(input.length));
  // No page of Settings lists this one: it goes through edited() so that its test (tools/faces-test.ts) can play without it.
  lines.push(edited("who-speaks", WHO_SPEAKS));
  const last = input.preset?.last?.trim();
  if (last) lines.push(`On how to write, from this world's style notes:\n${last}`);
  if (input.rolls?.trim()) lines.push(input.rolls.trim());
  if (input.note.trim()) lines.push(`From the player, privately: ${input.note.trim()}`);
  return { label: "For this reply only", text: `<director>\n${lines.join("\n")}\n</director>` };
}

/** The label of the part that tells the narrator a world is played by the rule book. */
export const RULEBOOK_LABEL = "The rule book";

/** The label of the part that says what the people of the story are by their sheets. */
export const SHEETS_LABEL = "Their sheets";

/** The label of the narrator's rules, which says a request is for a reply in the story. */
export const NARRATOR_RULES_LABEL = "The narrator's rules";

export function buildPrompt(input: PromptInput): Prompt {
  const rules: PromptPart = { label: NARRATOR_RULES_LABEL, text: edited("narrator", NARRATOR_RULES) };
  const rulesLast = input.rulesAt === "end";
  const system: PromptPart[] = [
    ...(rulesLast ? [] : [rules]),
    { label: "The world", text: worldPart(input), cache: true },
    { label: "The cast", text: castPart(input) },
  ];
  // What the cast are by the rule book stands right under the cast: it changes
  // when someone goes up a level or takes up another weapon, about as rarely
  // as the cast itself, and so is read again at the cached price.
  if (input.sheets?.trim()) system.push({ label: SHEETS_LABEL, text: input.sheets.trim() });
  const others = othersPart(input);
  if (others) system.push({ label: "Other people", text: others });
  // Lore that is told with every reply stands between the world and the
  // cast. It carries no mark of its own: while it reads the same, the next
  // mark after it covers it, and when a book is changed the world above it is
  // still re-read at the cached price.
  if (input.lore?.world.trim()) system.splice(system.findIndex((p) => p.label === "The world") + 1, 0, { label: "The lorebooks", text: input.lore.world.trim() });
  // A world played by the rule book says so before the world itself: it changes
  // as rarely as the world does, and so is read again at the cached price.
  if (input.rulebook?.trim()) system.splice(system.findIndex((p) => p.label === "The world"), 0, { label: RULEBOOK_LABEL, text: input.rulebook.trim() });

  // The story so far. Neighbouring pieces from the same side are joined into one turn.
  const messages: PromptMessage[] = [];
  const push = (role: "user" | "assistant", part: PromptPart): void => {
    const last = messages.at(-1);
    if (last && last.role === role) last.parts.push(part);
    else messages.push({ role, parts: [part] });
  };
  const accounts = input.accounts ?? new Map<number, string>();
  let newestInShort: PromptPart | undefined;
  // The last few spoken messages of a scene told in short that are kept word for word.
  const kept = new Set<number>();
  for (const [sceneId, count] of input.tails ?? []) {
    if (!accounts.has(sceneId) || count <= 0) continue;
    const spoken = input.history.filter((m) => m.scene_id === sceneId && m.role !== "event" && m.text.trim());
    for (const m of spoken.slice(-count)) kept.add(m.id);
  }
  const { hidden } = foldFights(input.history, (m) => ({ scene: m.kind === "scene", dice: m.kind === "dice" ? parseJson<DiceRoll>(m.data) : null }));
  for (const m of input.history) {
    if (hidden.has(m)) continue;
    const cut = input.earlier?.get(m.scene_id);
    if (cut && m.kind !== "scene" && m.id <= cut.through) continue;
    const account = accounts.get(m.scene_id);
    if (account !== undefined) {
      // The account stands where the scene began; what was said in it is left out.
      if (m.kind === "scene") {
        const data = parseJson<SceneEventData>(m.data);
        const scene = input.scenes.find((s) => s.id === m.scene_id);
        if (scene && (data?.sceneId ?? m.scene_id) === m.scene_id) {
          newestInShort = accountPart(scene, data, account, input);
          push("user", newestInShort);
        }
      }
      if (!kept.has(m.id)) continue;
    }
    const told = renderMessage(m, input);
    // The notes stand where the scene began, in place of how it opened.
    for (const r of cut && m.kind === "scene" ? told.slice(0, 1) : told) push(r.role, r.part);
    if (cut && m.kind === "scene" && told.length > 0) {
      newestInShort = {
        label: "Earlier in this scene",
        text: cut.text ? `<earlier>\nWhat has happened in this scene before the part that follows, in short:\n${cut.text}\n</earlier>` : "<earlier>The beginning of this scene is left out here.</earlier>",
      };
      push("user", newestInShort);
    }
  }

  // Three marks, each where the AI can start re-reading at the cached price:
  //
  //   - on the world, for when someone new walks in and the cast changes;
  //   - on the newest scene told in short, for when a scene ends: the next one
  //     to be told in short comes right after it, and the ones before it read
  //     the same. Until there is one, this mark stands at the end of the cast
  //     and the people after it, which is where the story begins;
  //   - at the end of the saved story, which is sent again, unchanged, with
  //     the next reply.
  //
  // Claude takes four at most and refuses a request with more. The fourth is
  // left free, because a proxy between here and there may set one of its own.
  (newestInShort ?? system.at(-1)!).cache = true;
  const lastSaved = messages.at(-1)?.parts.at(-1);
  if (lastSaved) lastSaved.cache = true;

  // Instructions for this reply only. They are never saved into the story.
  if (input.action === "continue") {
    push("user", {
      label: "Continue",
      text: "<event>The player waits. Carry the scene on from where it stopped; the player's character does nothing new.</event>",
    });
  }
  const focus = input.focus ? focusPart(input) : "";
  if (focus) push("user", { label: "Who matters now", text: focus });
  // Lore before memory: what was written beforehand, then what the story showed since.
  if (input.lore?.reply.trim()) push("user", { label: "From the lorebooks", text: input.lore.reply.trim() });
  const memory = memoryPart(input);
  if (memory) push("user", memory);
  const phases = input.now;
  if (phases?.text) {
    const part: PromptPart = { label: "Right now", text: phases.text };
    if (phases.shown !== phases.text) part.shown = phases.shown;
    push("user", part);
  }
  if (input.standing?.trim()) {
    push("user", {
      label: "As things stand",
      text: `<standing>\nHow this place and the people here are at this moment, kept from what the story has shown so far. Carry on from it. The story may change any of it, and then it changes here too.\n${input.standing.trim()}\n</standing>`,
    });
  }
  if (input.hour?.trim()) push("user", { label: "At this hour", text: input.hour.trim() });
  const says = input.says;
  if (says?.text) {
    const part: PromptPart = { label: "What they say", text: says.text };
    if (says.shown !== says.text) part.shown = says.shown;
    push("user", part);
  }
  const here = input.here;
  if (here?.text) {
    const part: PromptPart = { label: "What is here", text: here.text };
    if (here.shown !== here.text) part.shown = here.shown;
    push("user", part);
  }
  const heard = input.heard;
  if (heard?.text) {
    const part: PromptPart = { label: "What is going round", text: heard.text };
    if (heard.shown !== heard.text) part.shown = heard.shown;
    push("user", part);
  }
  const news = input.news;
  if (news?.text) {
    const part: PromptPart = { label: "What has changed", text: news.text };
    if (news.shown !== news.text) part.shown = news.shown;
    push("user", part);
  }
  if (input.links?.trim()) push("user", { label: "How they are tied", text: input.links.trim() });
  if (input.between?.trim()) push("user", { label: "How they get on", text: input.between.trim() });
  if (input.brings?.trim()) push("user", { label: "What they bring with them", text: input.brings.trim() });
  if (input.word?.trim()) push("user", { label: "Word of you", text: input.word.trim() });
  const insight = input.insight;
  if (insight?.text) {
    const part: PromptPart = { label: "Insight", text: insight.text };
    if (insight.shown !== insight.text) part.shown = insight.shown;
    push("user", part);
  }
  if (rulesLast) {
    push("user", rules);
    const style = stylePart(input).trim();
    if (style) push("user", { label: "Notes on style", text: style });
  }
  const acts = peoplePart(input);
  if (acts) push("user", acts);
  if (input.hurt?.trim()) push("user", { label: "How they stand", text: input.hurt.trim() });
  if (input.carried?.trim()) push("user", { label: "What they carry", text: input.carried.trim() });
  if (input.fresh?.trim()) push("user", { label: "Fresh material", text: input.fresh.trim() });
  if (input.dungeon?.trim()) push("user", { label: "The dungeon", text: input.dungeon.trim() });
  if (input.fight?.trim()) push("user", { label: "The fight", text: input.fight.trim() });
  if (input.spells?.trim()) push("user", { label: "Spells", text: input.spells.trim() });
  if (input.lore?.last.trim()) push("user", { label: "Lore to keep in mind", text: input.lore.last.trim() });
  if (input.truth?.trim()) push("user", { label: "The truth file", text: input.truth.trim() });
  // Last before the director, so it is the freshest thing the narrator has read.
  if (input.happens?.trim()) push("user", { label: "What happens", text: input.happens.trim() });
  push("user", directorPart(input));

  return { system, messages };
}
