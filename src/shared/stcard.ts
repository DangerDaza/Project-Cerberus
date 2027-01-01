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

import { ownPartOf, type PersonExtras } from "./personfile.ts";
import { whatBytesAre, whatItIs, whatTextIs } from "./stkind.ts";
import { marksLeft, withoutNotes } from "./stnotes.ts";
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
  /** Set when Cerberus itself made the file: what goes with them besides the boxes of their page. */
  own?: PersonExtras;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG.every((b, i) => bytes[i] === b);
}

/** The words of a PNG's text parts, by the name each goes under. The first of a name counts. */
export function textsInPng(bytes: Uint8Array): Map<string, string> {
  const found = new Map<string, string>();
  if (!isPng(bytes)) return found;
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
        if (!found.has(word)) {
          let packed = "";
          for (let i = zero + 1; i < end; i++) packed += String.fromCharCode(bytes[i]!);
          found.set(word, packed);
        }
      }
    }
    if (type === "IEND") break;
    at = end + 4;
  }
  return found;
}

/** Text packed as base64, or null when it is not that. Some tools write the web's two other letters, or break it into lines. */
function unpack(packed: string): string | null {
  try {
    const raw = atob(packed.replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, ""));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return new TextDecoder("utf-8").decode(out);
  } catch {
    return null;
  }
}

/**
 * The card inside a PNG, parsed. A picture can carry it twice, in the newer
 * form and in the older one: the newer counts, and where that one is damaged
 * the older is read. `carries` says whether there was a card at all, so that
 * a damaged one is not called missing.
 */
export function cardInPng(bytes: Uint8Array): { carries: boolean; parsed: unknown } {
  const texts = textsInPng(bytes);
  const packed = [texts.get("ccv3"), texts.get("chara")].filter((t) => t !== undefined);
  for (const one of packed) {
    try {
      const parsed: unknown = JSON.parse(unpack(one) ?? "");
      if (isRec(parsed)) return { carries: true, parsed };
    } catch {
      // The other one, if there is one.
    }
  }
  return { carries: packed.length > 0, parsed: undefined };
}

/** The marks a card uses for its own character and for whoever talks to them, put into plain words. */
export function plainCardText(text: string, name: string): string {
  const named = text
    // The name is put in as it is written. Handed over as plain text, a name
    // such as "$'" would be read as an order to copy the rest of the text in,
    // and a card full of marks could then grow until the page stopped.
    .replace(/\{\{\s*char(IfNotGroup)?\s*\}\}|<BOT>|<CHAR>|<CHARIFNOTGROUP>/gi, () => name)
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
  const speaker = new RegExp(`^\\s*(\\{\\{\\s*char\\s*\\}\\}|<BOT>|<CHAR>|${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})\\s*:\\s*`, "i");
  // Someone else: the player, or anyone a mark stands for.
  const other = /^\s*(\{\{[^{}]{1,40}\}\}|<USER>|you)\s*:\s*/i;
  // "<START>" begins a new example wherever it stands. SillyTavern itself writes the first line right behind it.
  for (const raw of examples.replace(/\r\n/g, "\n").replace(/<START>/gi, "\n<START>\n").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^<START>$/i.test(line)) {
      whose = null;
      continue;
    }
    const mine = speaker.exec(line);
    if (!mine && other.test(line)) {
      whose = "user";
      continue;
    }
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

/**
 * A card's fields, in one record. The two newer kinds keep them under
 * "data", and SillyTavern writes the oldest kind's beside them as well. What
 * "data" does not say at all is taken from there, as SillyTavern does.
 */
export function fieldsOf(parsed: Rec): Rec {
  if (!isRec(parsed.data)) return parsed;
  const said = Object.entries(parsed.data).filter(([, v]) => v !== undefined && v !== null);
  return { ...parsed, ...Object.fromEntries(said) };
}

/** Whether parsed JSON looks like a character card at all. */
export function looksLikeCard(parsed: unknown): boolean {
  if (!isRec(parsed)) return false;
  const d = fieldsOf(parsed);
  if (!str(d.name) && !str(d.char_name)) return false;
  if (typeof parsed.spec === "string" && parsed.spec.startsWith("chara_card")) return true;
  // A lorebook can have a name and a description too.
  if ("entries" in d) return false;
  return ["description", "personality", "first_mes", "char_persona", "char_greeting", "mes_example", "scenario"].some((k) => k in d);
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const listed = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** What a card carries that Cerberus has no use for, each in a few words. */
function noUseFor(d: Rec, extensions: Rec): string[] {
  const out: string[] = [];
  const scripts = listed(extensions.regex_scripts).length;
  if (scripts > 0) out.push(count(scripts, "regex script"));
  // The character's own picture is listed as well, and that one is used.
  const extras = listed(d.assets).filter((a) => isRec(a) && !(a.type === "icon" && (a.name === "main" || a.uri === "ccdefault:"))).length;
  const risu = isRec(extensions.risuai) ? listed(extensions.risuai.emotions).length + listed(extensions.risuai.additionalAssets).length : 0;
  if (extras + risu > 0) out.push(count(extras + risu, "more picture or sound", "more pictures or sounds"));
  const talks = Number(extensions.talkativeness ?? d.talkativeness ?? 0.5);
  // Half is what SillyTavern writes for everyone.
  if (Number.isFinite(talks) && talks !== 0.5) out.push("how readily they speak up in a group chat");
  return out;
}

/** A card, from its parsed JSON, as a person. Null when it is not a card. */
export function personFromCard(parsed: unknown): CardRead | null {
  if (!looksLikeCard(parsed)) return null;
  const d = fieldsOf(parsed as Rec);
  const extensions = isRec(d.extensions) ? d.extensions : {};
  const mine = ownPartOf(extensions);
  if (mine) return { person: mine.person, bookEntries: 0, greetings: 0, said: mine.said, own: mine.extras };
  const said: string[] = [];

  const wholeName = str(d.name) || str(d.char_name);
  const name = wholeName.slice(0, CARD_LIMITS.name).trim();
  if (wholeName.length > CARD_LIMITS.name) said.push(`The card's name was longer than Cerberus keeps, and was cut to its first ${CARD_LIMITS.name} letters.`);
  const plain = (v: unknown): string => plainCardText(str(v), name);
  const description = plain(d.description) || plain(d.char_persona);
  const personality = plain(d.personality);
  const scenario = plain(d.scenario) || plain(d.world_scenario);
  const first = plain(d.first_mes) || plain(d.char_greeting);
  const maker = plain(d.creator_notes) || plain(d.creatorcomment);
  const examples = str(d.mes_example) || str(d.example_dialogue);
  const others = listed(d.alternate_greetings).filter((g) => str(g)).length;
  const forGroups = listed(d.group_only_greetings).filter((g) => str(g)).length;
  const entries = isRec(d.character_book) ? d.character_book.entries : null;
  const book = Array.isArray(entries) ? entries.length : isRec(entries) ? Object.keys(entries).length : 0;
  const tied = str(extensions.world);
  const slipped = isRec(extensions.depth_prompt) ? plain(extensions.depth_prompt.prompt) : "";
  const nickname = str(d.nickname);
  const madeBy = [str(d.creator) && `Made by ${str(d.creator)}`, str(d.character_version) && `version ${str(d.character_version)}`].filter(Boolean).join(", ");
  const tags = listed(d.tags).map(str).filter(Boolean).slice(0, 30);

  const lines = linesInVoice(examples, name);
  // Example talk that never says who is speaking can't be told apart into theirs and the player's.
  const loose = lines ? "" : plainCardText(examples.replace(/<START>/gi, "\n"), name);

  // A short personality line is the best one-line answer to who they are. Failing that, how the description opens.
  const summary = personality && personality.length <= 160 ? personality : firstSentence(description || personality, 200);
  const notes = [description, personality && personality !== summary ? `Their nature: ${personality}` : ""].filter(Boolean).join("\n\n");
  const own = [
    "Brought in from a SillyTavern character card.",
    madeBy && `${madeBy}.`,
    nickname && `The card also calls them: ${nickname}`,
    maker && `What the card's maker wrote about it:\n${maker}`,
    scenario && `The card's scenario:\n${scenario}`,
    first && `The card's first message:\n${first}`,
    slipped && `The card's character's note:\n${slipped}`,
    loose && `The card's example talk:\n${loose}`,
    tags.length > 0 && `Tags: ${tags.join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  if (!description && !personality) said.push("The card says nothing about who they are, so only the name came over.");
  if (first || scenario) said.push("The card's first message and scenario are in your own notes at the bottom, which no AI reads. To open a story with the first message, bring the same card in under Story intros, on the Stories page.");
  if (slipped) said.push("The card has a character's note, which SillyTavern slips into the chat again and again. It is in your own notes too: if it says something about who they are, copy it up into the notes the narrator reads.");
  if (loose) said.push("The card's example talk doesn't mark which lines are theirs, so it is in your own notes and not among the lines in their voice.");
  if (others > 0) said.push(`The card has ${others} more first message${others === 1 ? "" : "s"}. ${others === 1 ? "It" : "They"} can be brought in under Story intros, on the Stories page.`);
  if (forGroups > 0) said.push(`The card has ${count(forGroups, "first message")} for group chats only. ${forGroups === 1 ? "It" : "They"} can be brought in under Story intros too.`);
  if (book > 0) said.push(`The card carries a lorebook of ${book} ${book === 1 ? "entry" : "entries"}. It comes in with them as a lorebook of its own, in use for this person, and can be read, changed or deleted on the Lorebooks page.`);
  else if (tied) said.push(`The card is tied to a lorebook called "${tied.slice(0, 120)}", which is not inside this file. To have it here, export it from SillyTavern's own list of lorebooks and bring that file in on the Lorebooks page.`);
  if (str(d.system_prompt) || str(d.post_history_instructions)) said.push("The card has instructions of its own for the AI. They were not brought in: how the narrator writes is a preset's work here.");
  const unused = noUseFor(d, extensions);
  if (unused.length > 0) said.push(`Also left out, because Cerberus has no use for it: ${unused.join(", ")}.`);
  const marks = marksLeft([notes, summary, lines].join("\n"));
  if (marks.length > 0) said.push(`Some of its words hold marks only SillyTavern fills in: ${marks.slice(0, 8).join(" ")}${marks.length > 8 ? " and more" : ""}. They are left as written, so put plain words in their place.`);

  return {
    person: {
      name,
      role: "cast",
      summary: summary.slice(0, CARD_LIMITS.summary),
      look: "",
      voice: "",
      sampleLines: fit(lines, CARD_LIMITS.lines, said, "The card's example talk"),
      want: "",
      refuses: "",
      notes: fit(notes, CARD_LIMITS.notes, said, "The card's description"),
      privateNotes: fit(own, CARD_LIMITS.own, said, "What goes in your own notes"),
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
  const notText = whatBytesAre(bytes);
  if (notText) return { ok: false, why: notText };
  const picture = isPng(bytes);
  let parsed: unknown;
  if (picture) {
    const inside = cardInPng(bytes);
    if (inside.parsed === undefined) {
      return {
        ok: false,
        why: inside.carries
          ? "That picture carries a character card, but the card is damaged and can't be read. Export the character from SillyTavern again."
          : "That picture carries no character card. A card's picture is the PNG file SillyTavern exports, not a screenshot or a copy saved from a web page.",
      };
    }
    parsed = inside.parsed;
  } else {
    const text = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, why: whatTextIs(text, "card") ?? "That file could not be read. A character card is a PNG picture or a JSON file from SillyTavern." };
    }
  }
  const card = personFromCard(parsed);
  if (!card) return { ok: false, why: whatItIs(parsed, "card") ?? "That file is not a character card: it names nobody. If it is a lorebook, bring it in as one." };
  return { ok: true, card, picture };
}
