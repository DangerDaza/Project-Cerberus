// A story as a file a person can keep: one Markdown document, readable as it
// stands and by any notes app. It is made from the same state the play screen
// is given, so it can hold only what the player has already been shown:
// the words of the story as they now read. No private notes to the narrator,
// no memory, nothing sealed, nothing a head did behind the page.
//
// The top of the file is a block of plain "name: value" lines (YAML front
// matter), which notes apps read as the file's properties.

import { drawnLabel, parseBlocks, type Block } from "./blocks.ts";
import { foldFights } from "./rulebook-fight.ts";
import { formatStoryTime } from "./time.ts";
import type { DiceRoll, PlayState, SceneInput, StoryMessage } from "./types.ts";

/** What the file is made from: the parts of the play screen's state that are the story itself. */
export type StoryForFile = Pick<PlayState, "world" | "story" | "people" | "messages">;

export interface StoryFileOptions {
  /** When the file was made, as local time: "2026-03-03T19:40:00". Left out of the file when empty. */
  savedAt?: string;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "3 March 2026" from "2026-03-03T19:40:00", or nothing when it is not a date. */
function dayInWords(savedAt: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(savedAt.trim());
  if (!m) return "";
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : "";
}

/** One line of text: every run of white space becomes one space. */
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** A value for the block at the top, in double quotes, so that a colon or a hash in a title cannot break it. */
function quoted(text: string): string {
  return `"${oneLine(text).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Story words as Markdown that reads the same as the words did.
 *
 * The narrator's own *emphasis* is Markdown already and is kept. Everything
 * else that Markdown or a notes app would take for an instruction is made
 * plain: a tag in angle brackets, a backtick, a "#word" (a tag in some notes
 * apps), "[[" (a link in some), and a line that opens like a heading, a list
 * or a quote. A line break inside a paragraph is kept as a line break.
 */
export function plainMarkdown(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      let s = line.trimEnd();
      s = s.replace(/\\/g, "\\\\");
      s = s.replace(/`/g, "\\`").replace(/</g, "\\<");
      s = s.replace(/#(?=\S)/g, "\\#");
      s = s.replace(/\[\[/g, "\\[\\[").replace(/\]\]/g, "\\]\\]");
      // An underscore that would open or close emphasis. One inside a word is left alone.
      s = s.replace(/(^|[^\p{L}\p{N}])_(?=\S)/gu, "$1\\_").replace(/(\S)_(?=$|[^\p{L}\p{N}])/gu, "$1\\_");
      // What would start a block: a heading, a quote, a list, a rule, a numbered list.
      s = s.replace(/^(\s*)(#{1,6}\s|>|[-+]\s|[-_*]{3,}\s*$|={3,}\s*$)/, "$1\\$2");
      s = s.replace(/^(\s*)\*(\s)/, "$1\\*$2");
      s = s.replace(/^(\s*\d{1,9})([.)]\s)/, "$1\\$2");
      // Four spaces or a tab at the start would make it a block of code.
      s = s.replace(/^(?: {4,}|\t+)/, "");
      return s;
    })
    .join("  \n");
}

/** Lines set off as a quote: something written inside the story, or a line of the player's own. */
function quote(lines: string[]): string {
  return lines.map((l) => (l === "" ? ">" : `> ${l}`)).join("\n");
}

const endsSentence = (text: string): boolean => /[.!?\u2026]["'\u201D\u2019)]*$/u.test(text);
const sentence = (text: string): string => (endsSentence(text) ? text : `${text}.`);
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** The heading a scene gets and the line under it: its place, then when it is and the weather. */
function sceneLines(scene: SceneInput | null, seq: number): string[] {
  const place = oneLine(scene?.place ?? "");
  const when = scene?.storyTime ? formatStoryTime(scene.storyTime) : "";
  const weather = oneLine(scene?.weather ?? "");
  const under = when && weather ? `${when}, ${lowerFirst(weather)}` : when || weather;
  const out = [`## ${plainMarkdown(place || `Scene ${seq}`)}`];
  if (under) out.push(`*${plainMarkdown(sentence(oneLine(under))).replace(/\*/g, "\\*")}*`);
  return out;
}

/** A roll as one plain sentence, for a roll that was saved without words of its own. */
function diceWords(d: DiceRoll): string {
  const total = d.bonus === 0 ? "" : `${d.bonus > 0 ? ` plus ${d.bonus}` : ` minus ${Math.abs(d.bonus)}`}, total ${d.total}`;
  return `${d.label ? `${d.label}: ` : ""}d${d.sides} rolled ${d.rolled}${total}.`;
}

/** A small thing that happened between replies, set in italics on a line of its own. */
function eventLine(text: string): string {
  const words = oneLine(text);
  return words ? `*${plainMarkdown(words).replace(/\*/g, "\\*")}*` : "";
}

function blockLines(b: Block): string {
  if (b.type === "speech") return `**${plainMarkdown(oneLine(b.speaker)).replace(/\*/g, "\\*")}:** ${plainMarkdown(b.text)}`;
  if (b.type === "drawn") return quote([`**${plainMarkdown(drawnLabel(b)).replace(/\*/g, "\\*")}**`, ...plainMarkdown(b.text).split("\n")]);
  return plainMarkdown(b.text);
}

/** Everyone who speaks in the story, in the order they first do, with the player's own character first. */
function voices(messages: readonly StoryMessage[], knownNames: readonly string[], player: string): string[] {
  const seen: string[] = player ? [player] : [];
  for (const m of messages) {
    if (m.role !== "narrator") continue;
    for (const b of parseBlocks(m.text, { knownNames })) {
      if (b.type === "speech" && !seen.some((s) => s.toLowerCase() === b.speaker.toLowerCase())) seen.push(b.speaker);
    }
  }
  return seen;
}

/**
 * The whole story as one Markdown document.
 *
 * Each scene is a heading with its time and weather under it. What the
 * narrator wrote stands as it was written, a speaker's name in bold before
 * what they say. A line of the player's own is set off as a quote under the
 * name of who they play. A message, letter, note or sign in the story is a
 * quote under the words that say what it is. Rolls and comings and goings are
 * one line in italics. A reply shows the version that is showing on screen.
 */
export function storyAsMarkdown(state: StoryForFile, opts: StoryFileOptions = {}): string {
  const knownNames = state.people.map((p) => p.name);
  const player = oneLine(state.people.find((p) => p.id === state.story.playerId)?.name ?? "");
  const title = oneLine(state.story.title) || "A story";
  const world = oneLine(state.world.name);
  const told = state.messages.filter((m) => m.role !== "event" && m.text.trim() !== "");
  const scenes = state.messages.filter((m) => m.kind === "scene").length;
  const replies = told.filter((m) => m.role === "narrator").length;
  const savedAt = (opts.savedAt ?? "").trim();
  const day = dayInWords(savedAt);

  const top = ["---", `title: ${quoted(title)}`];
  if (world) top.push(`world: ${quoted(world)}`);
  if (player) top.push(`player: ${quoted(player)}`);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(savedAt)) top.push(`saved: ${savedAt}`);
  top.push(`scenes: ${scenes}`, `replies: ${replies}`);
  const who = voices(state.messages, knownNames, player);
  if (who.length > 0) top.push("people:", ...who.map((n) => `  - ${quoted(n)}`));
  top.push("tags:", "  - cerberus", "---");

  const intro = [world ? `A story in the world of ${plainMarkdown(world)}` : "A story", player ? `, played as ${plainMarkdown(player)}` : "", ".", day ? ` Saved from Cerberus on ${day}.` : ""].join("");
  const parts: string[] = [top.join("\n"), `# ${plainMarkdown(title)}`, intro];

  let seq = 0;
  // A fight that was told in short is saved as it was told, without its rolls.
  const { hidden } = foldFights(state.messages, (m) => ({ scene: m.kind === "scene", dice: m.dice }));
  for (const m of state.messages) {
    if (hidden.has(m)) continue;
    if (m.role === "event") {
      if (m.kind === "scene") {
        seq += 1;
        parts.push(...sceneLines(m.sceneStart, seq));
      } else {
        const line = eventLine(m.text.trim() || (m.kind === "dice" && m.dice ? diceWords(m.dice) : ""));
        if (line) parts.push(line);
      }
      continue;
    }
    if (m.text.trim() === "") continue;
    if (m.role === "player") {
      const paragraphs = m.text
        .replace(/\r\n?/g, "\n")
        .split(/\n[ \t]*\n+/)
        .map((p) => p.trim())
        .filter(Boolean);
      const lines: string[] = [];
      paragraphs.forEach((p, i) => {
        const body = plainMarkdown(p).split("\n");
        if (i === 0) body[0] = `**${plainMarkdown(player || "You").replace(/\*/g, "\\*")}${player ? " (you)" : ""}:** ${body[0]}`;
        else lines.push("");
        lines.push(...body);
      });
      parts.push(quote(lines));
      continue;
    }
    for (const b of parseBlocks(m.text, { knownNames })) parts.push(blockLines(b));
  }
  return `${parts.join("\n\n")}\n`;
}

/**
 * The name the file is saved under: the story's title with whatever a file
 * name cannot hold taken out, and ".md" after it.
 */
export function storyFileName(title: string): string {
  const base = oneLine(title)
    // What Windows, macOS and Linux refuse in a file name, and control characters.
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // Windows drops a dot or a space at the end of a name.
    .replace(/[. ]+$/, "")
    .slice(0, 80)
    .trim();
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base);
  return `${base && !reserved ? base : "story"}.md`;
}
