// Story intros: ready-written beginnings a story can open with.
//
// SillyTavern keeps them on a character card: a first message, and any number
// of others to choose from. A world here keeps a list of them, brought in from
// a card or a plain text file, or written by hand. A story can open with one
// word for word, or have the narrator write its own beginning from it.
//
// An intro is kept as it was written, with the card's marks for the player and
// for its own character still in it. They are filled in for each story, since
// who is played is chosen there.
//
// It runs in a browser as well as on the server, and never throws.

import { CARD_LIMITS, cardInPng, fieldsOf, isPng, looksLikeCard } from "./stcard.ts";
import { plainName, replyText } from "./stchat.ts";
import { whatBytesAre, whatItIs, whatTextIs } from "./stkind.ts";
import { marksLeft, withoutNotes } from "./stnotes.ts";

export const INTRO_LIMITS = { fileBytes: CARD_LIMITS.fileBytes, title: 120, name: 80, text: 20_000, perWorld: 200 } as const;

/** An intro as it comes out of a file or a form. */
export interface IntroInput {
  title: string;
  /** As written, marks and all. */
  text: string;
  /** Whose card it came on. Empty for one from a text file or written by hand. */
  from: string;
}

/** An intro a world keeps. */
export interface Intro extends IntroInput {
  id: number;
  /** Intros brought in together share a number: they are other ways into the same beginning. */
  set: number;
}

export type IntroFile = { ok: true; intros: IntroInput[]; said: string[] } | { ok: false; why: string };

const text = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A file someone chose, read as intros: every first message of a card, or the whole of a plain text file. */
export function readIntroFile(bytes: Uint8Array, fileName: string): IntroFile {
  if (bytes.length > INTRO_LIMITS.fileBytes) return { ok: false, why: "That file is too large to hold an intro." };
  const notText = whatBytesAre(bytes);
  if (notText) return { ok: false, why: notText };
  let parsed: unknown;
  if (isPng(bytes)) {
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
    const words = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
    try {
      parsed = JSON.parse(words);
    } catch {
      const why = whatTextIs(words, "card");
      if (why) return { ok: false, why };
      if (words.includes("\u0000") || words.includes("\uFFFD")) return { ok: false, why: "That file is not plain text. An intro comes from a SillyTavern character card (PNG or JSON) or a text file (.txt or .md)." };
      const title = fileName.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]{1,6}$/i, "").replace(/[_\s]+/g, " ").trim();
      return kept([{ title: title || "An intro", text: text(words), from: "" }]);
    }
  }
  if (!looksLikeCard(parsed)) return { ok: false, why: whatItIs(parsed, "card") ?? "That file holds no intro. An intro comes from a SillyTavern character card (PNG or JSON) or a text file (.txt or .md)." };
  const d = fieldsOf(parsed as Record<string, unknown>);
  const from = plainName(text(d.name) || text(d.char_name)).slice(0, INTRO_LIMITS.name).trim();
  const listed = (v: unknown): string[] => (Array.isArray(v) ? v.map(text) : []);
  const all = [...new Set([text(d.first_mes) || text(d.char_greeting), ...listed(d.alternate_greetings), ...listed(d.group_only_greetings)])].filter((t) => withoutNotes(t).trim());
  if (all.length === 0) return { ok: false, why: `${from || "That character"}'s card has no first message, so there is no intro on it.` };
  return kept(all.map((t, i) => ({ title: all.length === 1 ? `${from}'s intro` : `${from}, intro ${i + 1}`, text: t, from })));
}

function kept(found: IntroInput[]): IntroFile {
  const long = found.filter((i) => i.text.length > INTRO_LIMITS.text).length;
  const said: string[] = [];
  if (long > 0) said.push(`${count(long, "intro was", "intros were")} longer than ${INTRO_LIMITS.text.toLocaleString("en")} characters and ${long === 1 ? "was" : "were"} cut there.`);
  const intros = found.map((i) => ({ ...i, title: i.title.slice(0, INTRO_LIMITS.title).trim(), text: i.text.slice(0, INTRO_LIMITS.text).trimEnd() }));
  // The two marks that are filled in when a story begins are no trouble.
  const marks = marksLeft(intros.map((i) => withoutNotes(i.text)).join("\n")).filter((m) => !/^\{\{(user|char)\}\}$/i.test(m));
  if (marks.length > 0) said.push(`Some of the words hold marks only SillyTavern fills in: ${marks.slice(0, 8).join(" ")}${marks.length > 8 ? " and more" : ""}. Change the intro to put plain words in their place.`);
  return { ok: true, intros, said };
}

/**
 * An intro as the narrator of a story would have written it, with the names
 * filled in. Where the card's own character is someone of the world, a
 * paragraph that opens with a quotation mark is theirs, as in SillyTavern.
 */
export function introWords(intro: IntroInput, by: { playerName: string; people: readonly string[] }): string {
  const known = by.people.find((n) => n.toLowerCase() === intro.from.toLowerCase());
  const same = known?.toLowerCase() === by.playerName.toLowerCase();
  return replyText(withoutNotes(intro.text), { name: known ?? intro.from, playerName: by.playerName, names: by.people, quotesAreTheirs: known !== undefined && !same });
}
