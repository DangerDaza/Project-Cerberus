// A SillyTavern character card, read as a person for a world.
//
// A card is a JSON file, or a PNG picture with that JSON packed inside it.
// Cards come in three versions (the oldest keeps its fields at the top, the
// two newer ones under "data") and under a few older names for the same
// things. This reads any of them and lays the card out as a person: who they
// are, how they talk, a few lines in their voice. It decides nothing about
// the world: nothing is saved here, and the person can be changed before
// they are.
//
// What a card holds that a person has no place for (its first message, its
// scenario, what its maker wrote about it) goes into the person's own notes,
// which are never sent to any AI, so that nothing is lost and nothing is
// said to the narrator that the person did not choose.
//
// It runs in a browser as well as on the server, and never throws.

import { withoutNotes } from "./stnotes.ts";
import type { PersonInput } from "./types.ts";

export const CARD_LIMITS = { fileBytes: 12_000_000, name: 80, summary: 300, notes: 16000, lines: 6000, own: 20000 } as const;

export interface CardRead {
  person: PersonInput;
  /** How many entries the lorebook inside the card has. 0 when it carries none. */
  bookEntries: number;
  /** How many other first messages the card came with, besides the one kept in the notes. */
  greetings: number;
  /** Things worth saying to the person about what was read, each a plain sentence. */
  said: string[];
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG.every((b, i) => bytes[i] === b);
}

/** The card's JSON text out of a PNG, the newest version it carries, or null when the picture carries none. */
export function cardInPng(bytes: Uint8Array): string | null {
  if (!isPng(bytes)) return null;
  const found = new Map<string, string>();
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = ((bytes[at]! << 24) | (bytes[at + 1]! << 16) | (bytes[at + 2]! << 8) | bytes[at + 3]!) >>> 0;
    const type = String.fromCharCode(bytes[at + 4]!, bytes[at + 5]!, bytes[at + 6]!, bytes[at + 7]!);
    const start = at + 8;
    const end = start + length;
    if (end > bytes.length) break;
    if (type === "tEXt") {
      const zero = bytes.indexOf(0, start);
      if (zero > start && zero < end) {
        let word = "";
        for (let i = start; i < zero; i++) word += String.fromCharCode(bytes[i]!);
        word = word.toLowerCase();
        if (word === "chara" || word === "ccv3") {
          let packed = "";
          for (let i = zero + 1; i < end; i++) packed += String.fromCharCode(bytes[i]!);
          found.set(word, packed);
        }
      }
    }
    if (type === "IEND") break;
    at = end + 4;
  }
  const packed = found.get("ccv3") ?? found.get("chara");
  if (packed === undefined) return null;
  try {
    const raw = atob(packed.trim());
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return new TextDecoder("utf-8").decode(out);
  } catch {
    return null;
  }
}

/** The marks a card uses for its own character and for whoever talks to them, put into plain words. */
export function plainCardText(text: string, name: string): string {
  const named = text
    // The name is put in as it is written. Handed over as plain text, a name
    // such as "$'" would be read as an order to copy the rest of the text in,
    // and a card full of marks could then grow until the page stopped.
    .replace(/\{\{\s*char\s*\}\}|<BOT>/gi, () => name)
    .replace(/\{\{\s*user\s*\}\}|<USER>/gi, "the player's character");
  return withoutNotes(named)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * The card's example talk, as a few lines in the character's own voice. A
 * card writes them as a script ("{{char}}: ..." and "{{user}}: ..." under
 * "<START>"); only what the character says is kept, one line each.
 */
export function linesInVoice(examples: string, name: string): string {
  const out: string[] = [];
  let whose: "char" | "user" | null = null;
  const speaker = new RegExp(`^\\s*(\\{\\{\\s*char\\s*\\}\\}|<BOT>|${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})\\s*:\\s*`, "i");
  const other = /^\s*(\{\{\s*user\s*\}\}|<USER>|you)\s*:\s*/i;
  for (const raw of examples.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^<START>$/i.test(line)) {
      whose = null;
      continue;
    }
    if (other.test(line)) {
      whose = "user";
      continue;
    }
    const mine = speaker.exec(line);
    if (mine) {
      whose = "char";
      const said = line.slice(mine[0].length).trim();
      if (said) out.push(said);
      continue;
    }
    // A line with nobody's name carries on whoever spoke last.
    if (whose === "char" && out.length > 0) out[out.length - 1] += ` ${line}`;
  }
  return plainCardText(out.join("\n"), name);
}

/** The first sentence of a text, or as much of it as fits. */
export function firstSentence(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const end = /[.!?](?=\s|$)/.exec(flat);
  const one = end ? flat.slice(0, end.index + 1) : flat;
  if (one.length <= max) return one;
  const cut = one.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).trimEnd()}…`;
}

const fit = (text: string, max: number, said: string[], what: string): string => {
  if (text.length <= max) return text;
  said.push(`${what} was longer than Cerberus keeps and has been cut at ${max.toLocaleString("en")} characters. The whole of it is still in the card's own file.`);
  return text.slice(0, max).trimEnd();
};

/** Whether parsed JSON looks like a character card at all. */
export function looksLikeCard(parsed: unknown): boolean {
  if (!isRec(parsed)) return false;
  const inner = isRec(parsed.data) ? parsed.data : parsed;
  const name = str(inner.name) || str(inner.char_name);
  return !!name && ["description", "personality", "first_mes", "char_persona", "char_greeting", "mes_example", "scenario"].some((k) => k in inner);
}

/** A card, from its parsed JSON, as a person. Null when it is not a card. */
export function personFromCard(parsed: unknown): CardRead | null {
  if (!looksLikeCard(parsed)) return null;
  const top = parsed as Rec;
  const d = isRec(top.data) ? top.data : top;
  const said: string[] = [];

  const name = (str(d.name) || str(d.char_name)).slice(0, CARD_LIMITS.name);
  const plain = (v: unknown): string => plainCardText(str(v), name);
  const description = plain(d.description) || plain(d.char_persona);
  const personality = plain(d.personality);
  const scenario = plain(d.scenario) || plain(d.world_scenario);
  const first = plain(d.first_mes) || plain(d.char_greeting);
  const maker = plain(d.creator_notes) || plain(top.creatorcomment);
  const examples = str(d.mes_example) || str(d.example_dialogue);
  const others = Array.isArray(d.alternate_greetings) ? d.alternate_greetings.filter((g) => str(g)).length : 0;
  const book = isRec(d.character_book) && Array.isArray(d.character_book.entries) ? d.character_book.entries.length : 0;
  const tags = Array.isArray(d.tags) ? d.tags.map(str).filter(Boolean).slice(0, 30) : [];

  // A short personality line is the best one-line answer to who they are. Failing that, how the description opens.
  const summary = personality && personality.length <= 160 ? personality : firstSentence(description || personality, 200);
  const notes = [description, personality && personality !== summary ? `Their nature: ${personality}` : ""].filter(Boolean).join("\n\n");
  const own = [
    "Brought in from a SillyTavern character card.",
    maker && `What the card's maker wrote about it:\n${maker}`,
    scenario && `The card's scenario:\n${scenario}`,
    first && `The card's first message:\n${first}`,
    tags.length > 0 && `Tags: ${tags.join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  if (!description && !personality) said.push("The card says nothing about who they are, so only the name came over.");
  if (first || scenario) said.push("The card's first message and scenario are in your own notes at the bottom, which no AI reads. In Cerberus a story's opening is written when you begin the story.");
  if (others > 0) said.push(`The card has ${others} more first message${others === 1 ? "" : "s"}. ${others === 1 ? "It was" : "They were"} not brought in.`);
  if (book > 0) said.push(`The card carries a lorebook of ${book} ${book === 1 ? "entry" : "entries"}. It comes in with them as a lorebook of its own, in use for this person, and can be read, changed or deleted on the Lorebooks page.`);
  if (str(d.system_prompt) || str(d.post_history_instructions)) said.push("The card has instructions of its own for the AI. They were not brought in: how the narrator writes is a preset's work here.");

  return {
    person: {
      name,
      role: "cast",
      summary: summary.slice(0, CARD_LIMITS.summary),
      look: "",
      voice: "",
      sampleLines: fit(linesInVoice(examples, name), CARD_LIMITS.lines, said, "The card's example talk"),
      want: "",
      refuses: "",
      notes: fit(notes, CARD_LIMITS.notes, said, "The card's description"),
      privateNotes: own.slice(0, CARD_LIMITS.own),
    },
    bookEntries: book,
    greetings: others,
    said,
  };
}

export type CardFile = { ok: true; card: CardRead; picture: boolean } | { ok: false; why: string };

/** A file someone chose, read as a card. `picture` is true when the file itself is the character's picture. */
export function readCardFile(bytes: Uint8Array): CardFile {
  if (bytes.length > CARD_LIMITS.fileBytes) return { ok: false, why: "That file is too large to be a character card." };
  const picture = isPng(bytes);
  let text: string | null;
  if (picture) {
    text = cardInPng(bytes);
    if (text === null) return { ok: false, why: "That picture carries no character card. A card's picture is the PNG file SillyTavern exports, not a screenshot or a copy saved from a web page." };
  } else {
    try {
      text = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
    } catch {
      text = null;
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text ?? "");
  } catch {
    return { ok: false, why: "That file could not be read. A character card is a PNG picture or a JSON file from SillyTavern." };
  }
  const card = personFromCard(parsed);
  if (!card) return { ok: false, why: "That file is not a character card: it names nobody. If it is a lorebook, bring it in as one." };
  return { ok: true, card, picture };
}
