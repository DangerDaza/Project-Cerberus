// A SillyTavern chat file, read into lines a story can be made of.
//
// A chat is a .jsonl file: one JSON record to a line. The first record says
// whose chat it is (`user_name`, `character_name`, `chat_metadata`). Every
// other record is one line of the chat: `name` (who wrote it), `is_user`,
// `is_system` (hidden from the AI and left out of SillyTavern's own text
// export), `mes` (the words), and for a reply that was asked for more than
// once `swipes` (every version) with `swipe_id` (the one showing).
//
// Everything here is pure and reads a text once from front to back: a chat
// is a file from outside, and nothing in it may hold the app up.

export const CHAT_LIMITS = {
  /** A chat of a few thousand replies with all their versions is some tens of megabytes. */
  fileBytes: 64 * 1024 * 1024,
  lines: 20_000,
  /** The most of one line that is kept. */
  text: 60_000,
  versions: 30,
  name: 80,
  title: 200,
  /** Exchanges to a scene, when a long chat is cut into scenes. */
  perScene: { least: 10, usual: 30, most: 200 },
  /** People added from one chat. A name beyond that stays a name over its lines. */
  people: 30,
} as const;

export interface ChatLine {
  /** Whether the player wrote it. */
  mine: boolean;
  /** The name the chat gives for who wrote it. */
  name: string;
  /** Every version the chat kept, as the chat holds them. One only for a line of the player's. */
  versions: string[];
  /** Which of `versions` was showing. */
  showing: number;
}

export interface ChatRead {
  /** Who the chat says the player was. */
  playerName: string;
  /** Who the chat says it was with. A group chat names its members on their lines instead. */
  characterName: string;
  lines: ChatLine[];
  /** Lines SillyTavern itself hides from the AI. Left out. */
  hidden: number;
  /** Records with no words. Left out. */
  empty: number;
  /** Lines of the file that are not a record at all. Left out. */
  broken: number;
}

export type ChatFile = { ok: true; chat: ChatRead } | { ok: false; why: string };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => v !== null && typeof v === "object" && !Array.isArray(v);

const NOT_A_CHAT = "That file is not a SillyTavern chat. A chat is a .jsonl file: one from SillyTavern's chats folder, or one saved with the chat's own Export button.";

/** A name as Cerberus can keep one: no square brackets, on one line, not too long. */
export function plainName(name: string): string {
  return name
    .replace(/[[\]\r\n\uE000\uE001]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAT_LIMITS.name)
    .trim();
}

/** The chat inside a file's text, or why it is none. */
export function readChatFile(text: string): ChatFile {
  const body = text.replace(/^\uFEFF/, "");
  const rows = body.split("\n");
  if (rows.length > CHAT_LIMITS.lines + 1) {
    return { ok: false, why: `That chat has more than ${CHAT_LIMITS.lines.toLocaleString("en-GB")} lines, which is more than Cerberus brings in as one story.` };
  }
  let header: Rec | null = null;
  let first = true;
  const chat: ChatRead = { playerName: "", characterName: "", lines: [], hidden: 0, empty: 0, broken: 0 };
  for (const row of rows) {
    const line = row.trim();
    if (!line) continue;
    let rec: unknown;
    try {
      rec = JSON.parse(line);
    } catch {
      // A whole file that is one JSON document, spread over many lines, is something else than a chat.
      if (first) return { ok: false, why: NOT_A_CHAT };
      chat.broken += 1;
      continue;
    }
    if (!isRec(rec)) {
      if (first) return { ok: false, why: NOT_A_CHAT };
      chat.broken += 1;
      continue;
    }
    if (first) {
      first = false;
      if (typeof rec.spec === "string" || isRec(rec.data) || "first_mes" in rec) {
        return { ok: false, why: "That file is a character card, not a chat. A card is brought in on the People page, and its lorebook on the Lorebooks page." };
      }
      if ("entries" in rec && !("mes" in rec)) return { ok: false, why: "That file is a lorebook, not a chat. A lorebook is brought in on the Lorebooks page." };
      // The record that says whose chat it is has no words of its own.
      if (typeof rec.mes !== "string" && ("chat_metadata" in rec || "user_name" in rec || "character_name" in rec)) {
        header = rec;
        continue;
      }
      if (typeof rec.mes !== "string") return { ok: false, why: NOT_A_CHAT };
    }
    if (rec.is_system === true) {
      chat.hidden += 1;
      continue;
    }
    const mes = typeof rec.mes === "string" ? rec.mes.slice(0, CHAT_LIMITS.text) : "";
    const mine = rec.is_user === true;
    let versions = [mes];
    let showing = 0;
    if (!mine && Array.isArray(rec.swipes)) {
      const all = rec.swipes.filter((s): s is string => typeof s === "string").map((s) => s.slice(0, CHAT_LIMITS.text));
      if (all.length > 1) {
        const at = typeof rec.swipe_id === "number" && Number.isInteger(rec.swipe_id) && rec.swipe_id >= 0 && rec.swipe_id < all.length ? rec.swipe_id : all.length - 1;
        // What was on the page is the line's own words, whatever its list of versions says.
        if (mes.trim()) all[at] = mes;
        // Too many versions: the newest are kept, and the one that was showing always.
        const from = Math.max(0, Math.min(at, all.length - CHAT_LIMITS.versions));
        versions = all.slice(from, from + CHAT_LIMITS.versions);
        showing = at - from;
      }
    }
    if (!versions.some((v) => v.trim())) {
      chat.empty += 1;
      continue;
    }
    chat.lines.push({ mine, name: plainName(typeof rec.name === "string" ? rec.name : ""), versions, showing });
  }
  if (chat.lines.length === 0) {
    return { ok: false, why: first ? NOT_A_CHAT : "That chat has no lines in it yet, so there is nothing to bring in." };
  }
  const said = (key: string): string => {
    const v = header?.[key];
    const name = typeof v === "string" ? plainName(v) : "";
    // SillyTavern writes "unused" where a newer chat no longer keeps the name.
    return name.toLowerCase() === "unused" ? "" : name;
  };
  chat.playerName = said("user_name") || chat.lines.find((l) => l.mine && l.name)?.name || "";
  chat.characterName = said("character_name") || chat.lines.find((l) => !l.mine && l.name)?.name || "";
  return { ok: true, chat };
}

// ---- a line's words, as a story holds them ---------------------------------------------

/** Names a chat gives to whoever tells the story, who is nobody in it. */
const TELLERS = new Set(["narrator", "the narrator", "system", "game master", "gamemaster", "gm", "dm", "dungeon master", "storyteller", "sillytavern system", "assistant"]);

/** Whether a name is that of a teller of the story and not of someone in it. */
export function isTeller(name: string): boolean {
  return TELLERS.has(name.trim().toLowerCase());
}

/** Blocks a reader of the chat never saw: the model's own thinking, and notes that tools hide inside a reply. */
const UNSEEN_BLOCKS = new Set(["think", "thinking", "reasoning", "scene", "items", "quests", "tracker", "trackers", "details", "style", "script"]);
/** The same, for marks that stand alone. */
const UNSEEN_SINGLES = new Set(["check", "save", "pic", "img", "hr"]);
const SPEAKS = new Set(["say", "font", "span"]);
const BREAKS = new Set(["p", "div", "blockquote", "ul", "ol", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "table", "center"]);

const OPEN = "\uE000";
const CLOSE = "\uE001";
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#34": '"', nbsp: " " };
const TAG_MOST = 400;

/**
 * Take the marks out of a line in one walk. Words stay; what a browser would
 * have drawn as emphasis stays as emphasis; a block nobody saw goes. Where a
 * mark names who is speaking (`<say name="…">`, or a coloured `<font name="…">`),
 * the name is handed back between two private letters for the caller to place.
 */
function withoutMarks(raw: string, speakers: boolean): string {
  const text = raw.replace(/[\uE000\uE001]/g, "");
  // Only the plain capitals are lowered, so that a place in this copy is the same place in the text.
  const low = text.replace(/[A-Z]+/g, (c) => c.toLowerCase());
  const noClose = new Set<string>();
  const open: { tag: string; named: boolean }[] = [];
  let out = "";
  let i = 0;
  while (i < text.length) {
    const lt = text.indexOf("<", i);
    if (lt < 0) {
      out += text.slice(i);
      break;
    }
    out += text.slice(i, lt);
    // A comment, whole.
    if (text.startsWith("<!--", lt)) {
      const end = noClose.has("!--") ? -1 : text.indexOf("-->", lt + 4);
      if (end < 0) {
        noClose.add("!--");
        out += "<";
        i = lt + 1;
      } else {
        i = end + 3;
      }
      continue;
    }
    // A mark is short. Looking no further than that keeps a line full of "<" from being read again and again.
    const near = text.slice(lt + 1, lt + 1 + TAG_MOST).indexOf(">");
    const gt = near < 0 ? -1 : lt + 1 + near;
    const inner = gt > 0 ? text.slice(lt + 1, gt) : "";
    const m = /^(\/?)([a-zA-Z][a-zA-Z0-9]*)(?=[\s/]|$)/.exec(inner);
    if (!m || inner.includes("<") || inner.includes("\n\n")) {
      // Not a mark: a "less than" in ordinary writing.
      out += "<";
      i = lt + 1;
      continue;
    }
    const closing = m[1] === "/";
    const tag = m[2]!.toLowerCase();
    i = gt + 1;
    if (UNSEEN_SINGLES.has(tag)) continue;
    if (UNSEEN_BLOCKS.has(tag)) {
      if (closing || inner.endsWith("/") || noClose.has(tag)) continue;
      const end = low.indexOf(`</${tag}`, i);
      if (end < 0) {
        // Never closed: only the mark goes, and nothing is looked for again.
        noClose.add(tag);
        continue;
      }
      const after = text.indexOf(">", end);
      i = after < 0 ? text.length : after + 1;
      continue;
    }
    if (tag === "br") out += "\n";
    else if (tag === "i" || tag === "em") out += "*";
    else if (tag === "b" || tag === "strong") out += "**";
    else if (tag === "li") out += closing ? "" : "\n- ";
    else if (BREAKS.has(tag)) out += "\n\n";
    else if (SPEAKS.has(tag)) {
      if (!closing) {
        const who = /\bname\s*=\s*(?:"([^"]{1,80})"|'([^']{1,80})'|([^\s"'>]{1,80}))/i.exec(inner);
        const name = speakers && who ? plainName(who[1] ?? who[2] ?? who[3] ?? "").slice(0, 60) : "";
        open.push({ tag, named: name !== "" });
        if (name) out += `\n\n${OPEN}${name}${CLOSE}`;
      } else {
        // The nearest one of its kind that is still open.
        let at = open.length - 1;
        while (at >= 0 && open[at]!.tag !== tag) at -= 1;
        if (at >= 0 && open.splice(at, 1)[0]!.named) out += "\n\n";
      }
    }
    // Any other mark goes, and its words stay.
  }
  return out.replace(/&(amp|lt|gt|quot|apos|#39|#34|nbsp);/g, (_, e: string) => ENTITIES[e] ?? "");
}

const tidy = (text: string): string =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Who a line names for the player and for its own writer, put in as their names. */
function named(text: string, playerName: string, name: string): string {
  // The names go in as they are written. Handed over as plain text, a name such as "$'" would copy the rest of the line in.
  return text.replace(/\{\{\s*user\s*\}\}|<USER>/gi, () => playerName).replace(/\{\{\s*char\s*\}\}|<BOT>/gi, () => name);
}

/** A line of the player's, as plain words. */
export function playerText(raw: string, by: { playerName: string; name: string }): string {
  return tidy(withoutMarks(named(raw.slice(0, CHAT_LIMITS.text), by.playerName, by.name), false));
}

export interface ReplyBy {
  /** Who the chat says wrote the reply. */
  name: string;
  playerName: string;
  /** Everyone the chat names, the player among them: a paragraph that opens with one of these and a colon is theirs. */
  names: readonly string[];
  /** Whether a paragraph that opens with a quotation mark is said by the reply's own writer. */
  quotesAreTheirs: boolean;
}

const LEADING_TAG = /^\[([^\]\n]{1,60})\]/;
const COLON = /^\*{0,2}([^:*\n]{1,60}?)\*{0,2}:\*{0,2}[ \t]+/;

/**
 * A reply, as the story's narrator would have written it: plain paragraphs,
 * and a paragraph that someone says opens with their name in square brackets.
 */
export function replyText(raw: string, by: ReplyBy): string {
  const plain = tidy(withoutMarks(named(raw.slice(0, CHAT_LIMITS.text), by.playerName, by.name), true));
  const known = new Map(by.names.filter(Boolean).map((n) => [n.toLowerCase(), n]));
  const speaker = by.quotesAreTheirs && by.name && !isTeller(by.name) ? by.name : "";
  const out: string[] = [];
  for (const paragraph of plain.split(/\n[ \t]*\n+/)) {
    let p = paragraph.trim();
    if (!p) continue;
    if (p.startsWith(OPEN)) {
      const end = p.indexOf(CLOSE);
      const name = end > 0 ? p.slice(1, end) : "";
      const rest = (end > 0 ? p.slice(end + 1) : p.slice(1)).replace(/[\uE000\uE001]/g, "").trim();
      if (rest) out.push(name ? `[${name}] ${rest}` : rest);
      continue;
    }
    p = p.replace(/[\uE000\uE001]/g, "");
    // Square brackets at the head of a paragraph are the narrator's own mark for who speaks. The chat's own become round ones.
    const tag = LEADING_TAG.exec(p);
    if (tag) p = `(${tag[1]})${p.slice(tag[0].length)}`;
    const colon = COLON.exec(p);
    const who = colon?.[1] ? known.get(colon[1].trim().toLowerCase()) : undefined;
    if (who && colon && p.length > colon[0].length) {
      out.push(`[${who}] ${p.slice(colon[0].length).trim()}`);
      continue;
    }
    if (speaker && /^["“]/.test(p)) {
      out.push(`[${speaker}] ${p}`);
      continue;
    }
    out.push(p);
  }
  return out.join("\n\n");
}

// ---- what the screen is shown, and what it sends back -----------------------------------

/** What a chat holds, shown before anything is brought in. */
export interface ChatLook {
  /** A title to start from: the file's own name. */
  title: string;
  playerName: string;
  /** Someone of this world with the player's name, if there is one. */
  playerMatch: number | null;
  /** Everyone else the chat names on a line, most lines first. */
  others: { name: string; lines: number; personId: number | null; teller: boolean }[];
  mine: number;
  replies: number;
  /** Replies the chat kept more than one version of. */
  withVersions: number;
  hidden: number;
  empty: number;
  broken: number;
  /** Whether the chat stops on a line of the player's that was never answered. */
  endsOnPlayer: boolean;
  /** Whether lines in quotation marks look like the reply's own writer speaking: one writer, and no teller. */
  quotesAreTheirs: boolean;
}

export interface ChatChoices {
  title: string;
  /** Someone of the world to play, or null for a new person named `playerName`. */
  playerId: number | null;
  playerName: string;
  place: string;
  storyTime: string;
  weather: string;
  quotesAreTheirs: boolean;
  /** Exchanges to a scene. */
  perScene: number;
}

/** What bringing a chat in did. */
export interface ChatBrought {
  storyId: number;
  /** Turns the story now has: its opening, and one for each exchange. */
  turns: number;
  scenes: number;
  /** People added to the world, with a name and nothing else. */
  newPeople: string[];
  withVersions: number;
  hidden: number;
  empty: number;
  /** A last line of the player's that had no answer. Left out of the story, and given back to send again. */
  unanswered: string;
}

/** Old lines of a story that no note has been taken on. */
export interface OldLines {
  storyId: number;
  replies: number;
  scenes: number;
  /** Set while they are being read. */
  reading: { done: number; of: number } | null;
}

export interface OldLinesView {
  /** Whether notes can be taken at all. */
  canTake: boolean;
  stories: OldLines[];
}
